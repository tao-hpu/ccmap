import { renderSVG } from "../../src/render.js";
import { renderReport } from "../../src/report.js";
import { isCardStyle, renderCard } from "../../src/cards.js";
import { parseLang, preferredLang, type Lang } from "../../src/i18n.js";
import { cardParams, renderHome, renderMissing, renderSampleCard } from "../../src/landing.js";
import { MAX_DAYS, stored, type ReportData } from "../../src/stats.js";

export interface Env {
  USERS: KVNamespace;
  // Optional invite gate: if set, /api/claim requires header `x-invite: <PUSH_SECRET>`.
  // Leave unset for a fully open service (anyone can `ccmap login`).
  PUSH_SECRET?: string;
}

async function sha256hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function bearer(req: Request): string {
  const a = req.headers.get("authorization") || "";
  return a.startsWith("Bearer ") ? a.slice(7) : "";
}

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

const USER_RE = /^[a-zA-Z0-9_-]{1,39}$/;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

// Build the Map shape renderSVG expects from a stored payload.
function daysToMap(p: ReportData): Map<string, any> {
  const m = new Map<string, any>();
  for (const d of p.days) {
    m.set(d.date, {
      date: d.date,
      tokens: d.tokens,
      cost: d.cost,
      unpricedTokens: d.unpricedTokens,
      bySource: { claude: d.claude, codex: d.codex, grok: d.grok ?? 0, deepseek: d.deepseek ?? 0 },
      byModel: {},
      sessions: new Set(),
    });
  }
  return m;
}

// Claim a username. Stores sha256(key) under auth:<user>. Idempotent for the holder.
async function handleClaim(req: Request, env: Env): Promise<Response> {
  if (env.PUSH_SECRET && req.headers.get("x-invite") !== env.PUSH_SECRET) {
    return json({ error: "invite required" }, 403);
  }
  let body: { user?: string; key?: string };
  try {
    body = (await req.json()) as any;
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  const user = (body.user || "").trim();
  const key = body.key || "";
  if (!USER_RE.test(user)) return json({ error: "invalid user (use a-z 0-9 _ -, 1-39 chars)" }, 400);
  if (key.length < 16) return json({ error: "key too short" }, 400);
  const hash = await sha256hex(key);
  const existing = await env.USERS.get(`auth:${user}`);
  if (existing && existing !== hash) return json({ error: "username taken" }, 409);
  if (!existing) await env.USERS.put(`auth:${user}`, hash);
  return json({ ok: true, user, badge: `/u/${user}.svg`, claimed: !existing });
}

async function handlePush(req: Request, env: Env): Promise<Response> {
  let p: PushPayload;
  try {
    p = (await req.json()) as PushPayload;
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  if (!p.user || !USER_RE.test(p.user)) return json({ error: "invalid user" }, 400);
  // per-user auth: bearer key must hash to the stored claim
  const expected = await env.USERS.get(`auth:${p.user}`);
  if (!expected) return json({ error: "user not claimed — run `ccmap login` first" }, 403);
  if ((await sha256hex(bearer(req))) !== expected) return json({ error: "bad token" }, 401);
  if (!Array.isArray(p.days)) return json({ error: "missing days" }, 400);
  // store; cap days to keep value small
  p.days = p.days.slice(-MAX_DAYS);
  await env.USERS.put(`user:${p.user}`, JSON.stringify(p));
  return json({
    ok: true,
    user: p.user,
    days: p.days.length,
    badge: `/u/${p.user}.svg`,
  });
}

const SVG_HEADERS = {
  "content-type": "image/svg+xml; charset=utf-8",
  "cache-control": "public, max-age=300",
  "access-control-allow-origin": "*",
};
// Private: pages differ by Accept-Language, which shared caches may ignore.
const HTML_HEADERS = { "content-type": "text/html; charset=utf-8", "cache-control": "private, max-age=300", vary: "Accept-Language" };

async function handleBadge(user: string, url: URL, env: Env): Promise<Response> {
  if (!USER_RE.test(user)) return new Response("bad user", { status: 400 });
  const raw = await env.USERS.get(`user:${user}`);
  if (!raw) return new Response("not found", { status: 404 });
  const p = stored(raw, user);
  if (isCardStyle(url.searchParams.get("card"))) {
    const svg = renderCard({ user, totals: p.totals, byModel: p.byModel, days: p.days }, { ...cardParams(url.searchParams), origin: url.origin });
    return new Response(svg, { headers: SVG_HEADERS });
  }

  const metric = (url.searchParams.get("metric") as "tokens" | "cost") || "tokens";
  const theme = url.searchParams.get("theme") || "claude";
  const weeks = Number(url.searchParams.get("weeks") || 26);
  const hideBorder = url.searchParams.get("hide_border") === "true";
  const anim = url.searchParams.get("anim") || "none";

  const svg = renderSVG(
    daysToMap(p),
    { totalTokens: p.totals.tokens, totalCost: p.totals.cost, streak: p.totals.streak, unpricedTokens: p.totals.unpricedTokens },
    { metric, theme, weeks, anim, border: !hideBorder, title: `${user} · coding heatmap` }
  );
  return new Response(svg, { headers: SVG_HEADERS });
}

const langFixed = (url: URL) => !!parseLang(url.searchParams.get("lang"));
const langOf = (req: Request, url: URL) => parseLang(url.searchParams.get("lang")) ?? preferredLang(req.headers.get("accept-language"));

async function handleReport(user: string, url: URL, env: Env, lang: Lang): Promise<Response> {
  if (!USER_RE.test(user)) return new Response("bad user", { status: 400 });
  const raw = await env.USERS.get(`user:${user}`);
  if (!raw) return new Response(renderMissing(user, lang, langFixed(url)), { status: 404, headers: { ...HTML_HEADERS, "cache-control": "no-store" } });
  const p = stored(raw, user);
  const q = url.searchParams;
  const html = renderReport(
    { user, totals: p.totals, byModel: p.byModel, days: p.days },
    { theme: q.get("theme") || undefined, period: q.get("period") || undefined, card: q.get("card") || undefined, origin: url.origin, share: true, cacheBust: q.get("v") || undefined, lang, langFixed: langFixed(url) }
  );
  return new Response(html, { headers: HTML_HEADERS });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;

    if (req.method === "POST" && path === "/api/claim") return handleClaim(req, env);
    if (req.method === "POST" && path === "/api/push") return handlePush(req, env);

    const m = path.match(/^\/u\/([^/]+)\.svg$/);
    if (req.method === "GET" && m) return handleBadge(decodeURIComponent(m[1]), url, env);

    // HTML report: /u/<user> or /u/<user>.html
    const h = path.match(/^\/u\/([^/]+?)(?:\.html)?$/);
    if (req.method === "GET" && h) return handleReport(decodeURIComponent(h[1]), url, env, langOf(req, url));

    if (req.method === "GET" && path === "/") return new Response(renderHome(url.origin, false, langOf(req, url), langFixed(url)), { headers: HTML_HEADERS });
    if (req.method === "GET" && path === "/sample.svg") return new Response(renderSampleCard(url.searchParams, url.origin), { headers: SVG_HEADERS });
    return new Response("not found", { status: 404 });
  },
};
