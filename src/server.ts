// ccmap badge service — standalone Node http server.
//
// A direct port of the Cloudflare Worker (server/src/index.ts) to plain Node:
// zero runtime deps, JSON-file storage instead of KV. Same routes, same
// trust-on-first-use auth (client mints a secret; we only ever store its sha256).
//
//   POST /api/claim   { user, key }      -> bind a name to sha256(key) (first-claim-wins)
//   POST /api/push    Bearer <key>       -> store per-day aggregates for the holder
//   GET  /                               -> home page
//   GET  /u/:user.svg                    -> heatmap badge (?card=skyline|mosaic|receipt for a share card)
//   GET  /u/:user.png                    -> share card as PNG (?card=badge for the badge)
//   GET  /u/:user[.html]                 -> shareable HTML report
//   GET  /health                         -> ok
//
// Run:  CCMAP_DATA=/var/lib/ccmap/data.json PORT=3006 node dist/server.js
import { createServer, IncomingMessage, ServerResponse } from "node:http";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, renameSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { badgeParams, renderBadge } from "./badge.js";
import { iconFile } from "./icon.js";
import { badgeWidth } from "./render.js";
import { renderReport } from "./report.js";
import { CARD_SIZE, isCardStyle, renderCard } from "./cards.js";
import { parseLang, preferredLang } from "./i18n.js";
import { cardParams, renderHome, renderMissing, renderSampleBadge, renderSampleCard } from "./landing.js";
import { svgToPng } from "./raster.js";
import { MAX_DAYS, stored } from "./stats.js";

const PORT = Number(process.env.PORT || 3006);
const DATA = process.env.CCMAP_DATA || "./ccmap-data.json";
// Optional invite gate: if set, /api/claim requires header `x-invite: <secret>`.
const INVITE = process.env.PUSH_SECRET || "";

const USER_RE = /^[a-zA-Z0-9_-]{1,39}$/;

// Added sources and unpriced counts are optional for older clients and records.
interface PushDay {
  date: string;
  tokens: number;
  cost: number;
  claude: number;
  codex: number;
  grok?: number;
  deepseek?: number;
  unpricedTokens?: number;
  sessions: number;
  models?: Record<string, number>;
}
interface PushPayload {
  v: string;
  user: string;
  generatedAt: string;
  totals: { tokens: number; cost: number; streak: number; unpricedTokens?: number; bySource: { claude: number; codex: number; grok?: number; deepseek?: number } };
  byModel: Record<string, number>;
  days: PushDay[];
}

// ---- storage: a flat key->string map, persisted atomically to one JSON file ----
const store: Record<string, string> = (() => {
  try {
    return JSON.parse(readFileSync(DATA, "utf8"));
  } catch {
    return {};
  }
})();

let writeTimer: NodeJS.Timeout | null = null;
function flush(): void {
  if (writeTimer) {
    clearTimeout(writeTimer);
    writeTimer = null;
  }
  try {
    mkdirSync(dirname(DATA), { recursive: true });
  } catch {}
  const tmp = `${DATA}.tmp`;
  writeFileSync(tmp, JSON.stringify(store));
  renameSync(tmp, DATA); // atomic swap
}
function persist(): void {
  // debounce: batch bursts of writes into one fsync within 200ms
  if (writeTimer) return;
  writeTimer = setTimeout(flush, 200);
}
// never lose the last write on a clean shutdown (systemd stop, Ctrl-C)
for (const sig of ["SIGTERM", "SIGINT"] as const) {
  process.on(sig, () => {
    flush();
    process.exit(0);
  });
}
function kvGet(k: string): string | undefined {
  return store[k];
}
function kvPut(k: string, v: string): void {
  store[k] = v;
  persist();
}

function sha256(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}

// ---- tiny http helpers ----
function send(res: ServerResponse, status: number, body: string | Uint8Array, headers: Record<string, string> = {}): void {
  res.writeHead(status, fresh(res, headers));
  res.end(body);
}
// A server run on your own machine changes as you work on it, so browsers must ask again.
function fresh(res: ServerResponse, headers: Record<string, string>): Record<string, string> {
  return /^(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(res.req.headers.host ?? "") ? { ...headers, "cache-control": "no-store" } : headers;
}
function json(res: ServerResponse, data: unknown, status = 200): void {
  send(res, status, JSON.stringify(data), { "content-type": "application/json" });
}
function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let buf = "";
    req.on("data", (c) => {
      buf += c;
      if (buf.length > 1_000_000) reject(new Error("too large")); // 1MB cap
    });
    req.on("end", () => resolve(buf));
    req.on("error", reject);
  });
}
function bearer(req: IncomingMessage): string {
  const a = (req.headers["authorization"] as string) || "";
  return a.startsWith("Bearer ") ? a.slice(7) : "";
}

// ---- handlers ----
async function handleClaim(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (INVITE && req.headers["x-invite"] !== INVITE) return json(res, { error: "invite required" }, 403);
  let body: { user?: string; key?: string };
  try {
    body = JSON.parse(await readBody(req));
  } catch {
    return json(res, { error: "invalid json" }, 400);
  }
  const user = (body.user || "").trim();
  const key = body.key || "";
  if (!USER_RE.test(user)) return json(res, { error: "invalid user (use a-z 0-9 _ -, 1-39 chars)" }, 400);
  if (key.length < 16) return json(res, { error: "key too short" }, 400);
  const hash = sha256(key);
  const existing = kvGet(`auth:${user}`);
  if (existing && existing !== hash) return json(res, { error: "username taken" }, 409);
  if (!existing) kvPut(`auth:${user}`, hash);
  json(res, { ok: true, user, badge: `/u/${user}.svg`, claimed: !existing });
}

async function handlePush(req: IncomingMessage, res: ServerResponse): Promise<void> {
  let p: PushPayload;
  try {
    p = JSON.parse(await readBody(req));
  } catch {
    return json(res, { error: "invalid json" }, 400);
  }
  if (!p.user || !USER_RE.test(p.user)) return json(res, { error: "invalid user" }, 400);
  const expected = kvGet(`auth:${p.user}`);
  if (!expected) return json(res, { error: "user not claimed — run `ccmap login` first" }, 403);
  if (sha256(bearer(req)) !== expected) return json(res, { error: "bad token" }, 401);
  if (!Array.isArray(p.days)) return json(res, { error: "missing days" }, 400);
  p.days = p.days.slice(-MAX_DAYS);
  kvPut(`user:${p.user}`, JSON.stringify(p));
  json(res, { ok: true, user: p.user, days: p.days.length, badge: `/u/${p.user}.svg` });
}

const SVG_HEADERS = {
  "content-type": "image/svg+xml; charset=utf-8",
  "cache-control": "public, max-age=300",
  "access-control-allow-origin": "*",
};
// Private: pages differ by Accept-Language, which shared caches may ignore.
const HTML_HEADERS = { "content-type": "text/html; charset=utf-8", "cache-control": "private, max-age=300", vary: "Accept-Language" };

function handleBadge(user: string, url: URL, res: ServerResponse, origin: string): void {
  if (!USER_RE.test(user)) return send(res, 400, "bad user");
  const raw = kvGet(`user:${user}`);
  if (!raw) return send(res, 404, "not found");
  const p = stored(raw, user);
  if (isCardStyle(url.searchParams.get("card"))) {
    const svg = renderCard({ user, totals: p.totals, byModel: p.byModel, days: p.days }, { ...cardParams(url.searchParams), origin });
    return send(res, 200, svg, SVG_HEADERS);
  }
  // Default: no border, square corners (?border=true / ?rounded=true to add).
  const q = url.searchParams;
  send(res, 200, renderBadge(p, badgeParams(q, { border: q.get("border") === "true", rounded: q.get("rounded") === "true" })), SVG_HEADERS);
}

// Build the public origin, honoring the reverse proxy's X-Forwarded-Proto so
// social tags get https:// (the backend itself only sees http).
function originOf(req: IncomingMessage, url: URL): string {
  const proto = ((req.headers["x-forwarded-proto"] as string) || "").split(",")[0].trim() || url.protocol.replace(":", "");
  return `${proto}://${req.headers.host || url.host}`;
}

// Rasterizing takes ~100 ms of CPU; link-preview crawlers ask for the same card
// several times in a burst, so keep the most recent ones.
const PNG_CACHE = new Map<string, Uint8Array>();
const PNG_CACHE_MAX = 64;

async function sendPng(res: ServerResponse, key: string, width: number, svg: () => string): Promise<void> {
  let png = PNG_CACHE.get(key);
  if (!png) {
    png = await svgToPng(svg(), width);
    if (PNG_CACHE.size >= PNG_CACHE_MAX) PNG_CACHE.delete(PNG_CACHE.keys().next().value!);
    PNG_CACHE.set(key, png);
  }
  res.writeHead(200, fresh(res, { "content-type": "image/png", "cache-control": "public, max-age=300", "access-control-allow-origin": "*" }));
  res.end(png);
}

// Social networks can't render SVG, so rasterize the card.
async function handlePng(req: IncomingMessage, user: string, url: URL, res: ServerResponse): Promise<void> {
  if (!USER_RE.test(user)) return send(res, 400, "bad user");
  const raw = kvGet(`user:${user}`);
  if (!raw) return send(res, 404, "not found");
  const p = stored(raw, user);
  const badge = url.searchParams.get("card") === "badge";
  const o = cardParams(url.searchParams);
  const origin = originOf(req, url);
  // `v` only busts remote caches; leave it out so it can't split ours.
  const q = url.searchParams;
  const b = { ...badgeParams(q, { border: q.get("border") === "true", rounded: q.get("rounded") === "true" }), anim: "none" };
  const key = JSON.stringify([user, p.generatedAt, new Date().toDateString(), badge ? b : o, origin]);
  try {
    await sendPng(res, key, badge ? Math.min(1200, badgeWidth(b.weeks) * 3) : CARD_SIZE[o.shape][0], () =>
      badge
        ? renderBadge(p, b)
        : renderCard({ user, totals: p.totals, byModel: p.byModel, days: p.days }, { ...o, origin })
    );
  } catch (e) {
    console.error(`png failed for ${user}: ${(e as Error).message}`);
    // rasterizer unavailable: degrade to the SVG so the route never hard-fails
    const to = new URLSearchParams(badge ? { theme: b.theme, style: b.style, weeks: String(b.weeks), metric: b.metric, lang: b.lang, ...(b.border ? { border: "true" } : {}), ...(b.rounded ? { rounded: "true" } : {}) } : { card: o.style, shape: o.shape, theme: o.theme, period: o.period, lang: o.lang });
    res.writeHead(302, { location: `/u/${encodeURIComponent(user)}.svg?${to}` });
    res.end();
  }
}

const langFixed = (url: URL) => !!parseLang(url.searchParams.get("lang"));
const langOf = (req: IncomingMessage, url: URL) => parseLang(url.searchParams.get("lang")) ?? preferredLang(req.headers["accept-language"]);

function handleReport(req: IncomingMessage, user: string, url: URL, res: ServerResponse): void {
  const lang = langOf(req, url);
  if (!USER_RE.test(user)) return send(res, 400, "bad user");
  const raw = kvGet(`user:${user}`);
  if (!raw) return send(res, 404, renderMissing(user, lang, langFixed(url)), { ...HTML_HEADERS, "cache-control": "no-store" });
  const p = stored(raw, user);
  const q = url.searchParams;
  const html = renderReport(
    { user, totals: p.totals, byModel: p.byModel, days: p.days },
    { theme: q.get("theme") || undefined, period: q.get("period") || undefined, card: q.get("card") || undefined, origin: originOf(req, url), share: true, cacheBust: q.get("v") || undefined, lang, langFixed: langFixed(url), png: true }
  );
  send(res, 200, html, HTML_HEADERS);
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const path = url.pathname;
    const method = req.method === "HEAD" ? "GET" : req.method || "GET"; // node drops the body

    if (method === "POST" && path === "/api/claim") return await handleClaim(req, res);
    if (method === "POST" && path === "/api/push") return await handlePush(req, res);

    const pngM = path.match(/^\/u\/([^/]+)\.png$/);
    if (method === "GET" && pngM) return await handlePng(req, decodeURIComponent(pngM[1]), url, res);

    const m = path.match(/^\/u\/([^/]+)\.svg$/);
    if (method === "GET" && m) return handleBadge(decodeURIComponent(m[1]), url, res, originOf(req, url));

    const h = path.match(/^\/u\/([^/]+?)(?:\.html)?$/);
    if (method === "GET" && h) return handleReport(req, decodeURIComponent(h[1]), url, res);

    const icon = method === "GET" ? iconFile(path) : null;
    if (icon) return send(res, 200, icon.body, { "content-type": icon.type, "cache-control": "public, max-age=86400" });

    if (path === "/health") return send(res, 200, "ok");
    if (method === "GET" && path === "/") return send(res, 200, renderHome(originOf(req, url), true, langOf(req, url), langFixed(url)), HTML_HEADERS);
    if (method === "GET" && path === "/sample-badge.svg") return send(res, 200, renderSampleBadge(url.searchParams, { border: false, rounded: false }), SVG_HEADERS);
    if (method === "GET" && path === "/sample.svg") return send(res, 200, renderSampleCard(url.searchParams, originOf(req, url)), SVG_HEADERS);
    if (method === "GET" && path === "/sample.png") {
      const o = cardParams(url.searchParams), origin = originOf(req, url);
      return await sendPng(res, JSON.stringify(["sample", new Date().toDateString(), o, origin]), CARD_SIZE[o.shape][0], () => renderSampleCard(url.searchParams, origin));
    }
    send(res, 404, "not found");
  } catch (e) {
    send(res, 500, "internal error");
  }
});

server.listen(PORT, () => {
  console.log(`ccmap server on :${PORT} · data=${DATA}${INVITE ? " · invite-gated" : ""}`);
});
