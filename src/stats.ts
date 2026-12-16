import { SOURCES, type Source } from "./sources.js";

// Everything the report page and the share cards derive from a push payload.
// No `node:` imports: the Cloudflare Worker bundles this file too.

export interface ReportDay extends Partial<Record<Source, number>> {
  date: string;
  tokens: number;
  cost: number;
  unpricedTokens?: number;
  sessions?: number;
  models?: Record<string, number>; // tokens per model; absent from older clients
}

export interface ReportData {
  user?: string;
  // Older clients and stored payloads omit newly added source fields.
  totals: { tokens: number; cost: number; unpricedTokens?: number; streak: number; bySource: Partial<Record<Source, number>> };
  byModel: Record<string, number>;
  days: ReportDay[];
}

export const ENGINE_LABELS: Record<Source, string> = { claude: "Claude", codex: "Codex", grok: "Grok", deepseek: "DeepSeek Harness" };

// Stored payloads come from anyone who claimed a name, so nothing in them is
// trusted: drop days without a plausible date and force every count to a number.
export function cleanData(d: ReportData, now = new Date()): ReportData {
  const num = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : 0);
  const counts = (o: unknown) => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k, num(v)]));
  const limit = addDays(toKey(now.getTime()), 2);
  const days = (d.days ?? [])
    .filter((x) => x && /^\d{4}-\d\d-\d\d$/.test(x.date) && x.date >= "2020-01-01" && x.date <= limit && !isNaN(toMs(x.date)) && toKey(toMs(x.date)) === x.date)
    .map((x) => {
      const day: ReportDay = { date: x.date, tokens: num(x.tokens), cost: num(x.cost), sessions: num(x.sessions) };
      if (x.unpricedTokens) day.unpricedTokens = num(x.unpricedTokens);
      if (x.models) day.models = counts(x.models);
      for (const s of SOURCES) if (x[s] !== undefined) day[s] = num(x[s]);
      return day;
    })
    .sort((a, b) => a.date.localeCompare(b.date));
  const t = d.totals ?? ({} as ReportData["totals"]);
  return {
    user: d.user, days, byModel: counts(d.byModel),
    totals: { tokens: num(t.tokens), cost: num(t.cost), streak: num(t.streak), bySource: counts(t.bySource), ...(t.unpricedTokens ? { unpricedTokens: num(t.unpricedTokens) } : {}) },
  };
}

// Days a server keeps per user, about four years. Reports offer every calendar
// year they find, so cutting a year short would understate it.
export const MAX_DAYS = 1500;

// A stored push payload, safe to render.
export function stored(raw: string, user: string): ReportData & { user: string; generatedAt?: string } {
  const p = JSON.parse(raw);
  return { ...cleanData(p), user, generatedAt: p.generatedAt };
}

export function fmt(n: number): string {
  if (n >= 1e9) return (n / 1e9).toFixed(n >= 1e10 ? 1 : 2) + "B";
  if (n >= 1e6) return (n / 1e6).toFixed(1) + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(1) + "k";
  return String(Math.round(n));
}

export function money(n: number): string {
  return "$" + (n >= 100 ? Math.round(n).toLocaleString("en-US") : n.toFixed(2));
}

// ---- calendar -------------------------------------------------------------
// Days are plain YYYY-MM-DD keys in the uploader's timezone; arithmetic runs in
// UTC so a DST change can never skip or repeat a day.
const DAY = 86_400_000;
const toMs = (key: string) => Date.parse(key + "T00:00:00Z");
const toKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (key: string, n: number) => toKey(toMs(key) + n * DAY);
export const daysBetween = (a: string, b: string) => Math.round((toMs(b) - toMs(a)) / DAY);
export const weekday = (key: string) => new Date(toMs(key)).getUTCDay(); // 0 = Sunday

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const monthName = (key: string) => MONTHS[Number(key.slice(5, 7)) - 1];
export const shortDate = (key: string) => `${monthName(key)} ${Number(key.slice(8, 10))}`;

// "Today", unless the uploader's clock is already on a later date than ours.
export function lastDayOf(days: ReportDay[], now = new Date()): string {
  const local = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return days.reduce((max, d) => (d.date > max ? d.date : max), local);
}

// One entry per calendar day in [from, to]; idle days are zero-filled.
export function calendar(days: ReportDay[], from: string, to: string): ReportDay[] {
  const by = new Map(days.map((d) => [d.date, d]));
  const out: ReportDay[] = [];
  for (let k = from; k <= to; k = addDays(k, 1)) out.push(by.get(k) ?? { date: k, tokens: 0, cost: 0 });
  return out;
}

// ---- periods --------------------------------------------------------------
export const PERIODS = ["all", "7d", "30d", "90d", "year"] as const;
const ALIASES: Record<string, string> = { week: "7d", month: "30d", quarter: "90d", "365d": "year" };
const SPAN: Record<string, number> = { "7d": 7, "30d": 30, "90d": 90, year: 365 };

// Accepts the names above, their aliases, or a calendar year such as "2026".
export function parsePeriod(v?: string | null): string | null {
  if (!v) return "all";
  const p = ALIASES[v] ?? v;
  // Half a day ahead, for time zones already in the next year.
  const latest = new Date(Date.now() + DAY / 2).getUTCFullYear();
  return (PERIODS as readonly string[]).includes(p) || (/^20\d\d$/.test(p) && +p <= latest) ? p : null;
}

export interface View {
  period: string;
  label: string;
  from: string;
  to: string;
  tokens: number;
  cost: number;
  unpricedTokens: number;
  sessions: number;
  bySource: Record<Source, number>;
  byModel: Record<string, number> | null; // null when the days carry no model split
  activeDays: number;
  streak: number; // current streak, regardless of period
  longest: number;
  peak: ReportDay | null;
  change: number | null; // % vs the preceding period of equal length
  days: ReportDay[]; // zero-filled, from..to
}

export function longestStreak(days: ReportDay[]): number {
  let best = 0, run = 0, prev = "";
  for (const d of [...days].sort((a, b) => a.date.localeCompare(b.date))) {
    if (d.tokens <= 0) continue;
    run = prev && daysBetween(prev, d.date) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d.date;
  }
  return best;
}

export function viewOf(d: ReportData, periodIn = "all", now = new Date()): View {
  const period = parsePeriod(periodIn) ?? "all";
  const last = lastDayOf(d.days, now);
  const first = d.days.reduce((min, x) => (x.tokens > 0 && x.date < min ? x.date : min), last);
  let from = first, to = last, label = "all time";
  if (SPAN[period]) {
    from = addDays(last, 1 - SPAN[period]);
    label = `last ${SPAN[period]} days`;
  } else if (period !== "all") {
    from = `${period}-01-01`;
    to = last < `${period}-12-31` ? last : `${period}-12-31`;
    label = period;
  }
  if (from > to) from = to;
  const days = calendar(d.days, from, to);
  const active = days.filter((x) => x.tokens > 0);
  const sum = (f: (x: ReportDay) => number | undefined) => active.reduce((s, x) => s + (f(x) ?? 0), 0);
  const all = period === "all";

  const bySource = {} as Record<Source, number>;
  for (const s of SOURCES) bySource[s] = all ? d.totals.bySource[s] ?? 0 : sum((x) => x[s]);

  let byModel: Record<string, number> | null = all ? d.byModel : null;
  if (!all && active.length && active.every((x) => x.models)) {
    byModel = {};
    for (const x of active) for (const [m, v] of Object.entries(x.models!)) byModel[m] = (byModel[m] ?? 0) + v;
  }

  const tokens = all ? d.totals.tokens : sum((x) => x.tokens);
  let change: number | null = null;
  if (SPAN[period] && first <= addDays(from, -SPAN[period])) {
    const prev = calendar(d.days, addDays(from, -SPAN[period]), addDays(from, -1)).reduce((s, x) => s + x.tokens, 0);
    if (prev > 0) change = ((tokens - prev) / prev) * 100;
  }
  return {
    period, label, from, to, tokens, bySource, byModel, change, days,
    cost: all ? d.totals.cost : sum((x) => x.cost),
    unpricedTokens: (all ? d.totals.unpricedTokens : sum((x) => x.unpricedTokens)) ?? 0,
    sessions: sum((x) => x.sessions),
    activeDays: active.length,
    streak: d.totals.streak,
    longest: longestStreak(active),
    peak: active.reduce<ReportDay | null>((p, x) => (!p || x.tokens > p.tokens ? x : p), null),
  };
}

// Quartile heat level of a value among the active days: -1 idle, 0..3.
export function leveler(values: number[]): (v: number) => number {
  const s = values.filter((v) => v > 0).sort((a, b) => a - b);
  const q = (p: number) => (s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0);
  const [a, b, c] = [q(0.25), q(0.5), q(0.75)];
  return (v) => (v <= 0 ? -1 : v <= a ? 0 : v <= b ? 1 : v <= c ? 2 : 3);
}

// ---- ranks ----------------------------------------------------------------
// Rule-based tier from lifetime tokens. Each tier carries an 8×8 pixel sprite
// (`.` transparent, `X` accent, `o` shade, `#` outline).
export interface Tier { min: number; title: string; sprite: string[] }
export const TIERS: Tier[] = [
  { min: 0, title: "Curious Tinkerer", sprite: ["....X...", "..X.X.X.", ".X..X..X", "..X.X.X.", "....X...", "....X...", "...XXX..", "..#####."] },
  { min: 20e6, title: "Prompt Apprentice", sprite: ["..X..X..", ".XXXXXX.", ".X.XX.X.", "XXX..XXX", "XXX..XXX", ".X.XX.X.", ".XXXXXX.", "..X..X.."] },
  { min: 100e6, title: "Power User", sprite: ["....XX..", "...XX...", "..XXX...", ".XXXXX..", "...XXo..", "..XX....", ".XX.....", ".X......"] },
  { min: 500e6, title: "Token Wizard", sprite: ["...X....", "...XX...", "..X.X...", "..X.XX..", ".X...X..", ".X.o.X..", ".Xo.oX..", "..XXX..."] },
  { min: 2e9, title: "Token Titan", sprite: ["X..X..X.", "X..X..X.", "Xo.X.oX.", "XXXXXXXX", "Xo.X.oX.", "XXXXXXXX", ".XXXXXX.", ".X#XX#X."] },
  { min: 8e9, title: "Singularity", sprite: ["...XX...", "...XX...", "XX.XX.XX", ".XXXXXX.", "..oXXo..", ".XX..XX.", "XX....XX", "X......X"] },
  { min: 32e9, title: "Event Horizon", sprite: ["..XXXX..", ".Xo..oX.", "Xo....oX", "X......X", "X......X", "Xo....oX", ".Xo..oX.", "..XXXX.."] },
  { min: 128e9, title: "Big Bang", sprite: ["X..XX..X", ".X.XX.X.", "..oXXo..", "XXXooXXX", "XXXooXXX", "..oXXo..", ".X.XX.X.", "X..XX..X"] },
];

export function rankFor(tokens: number): { idx: number; tier: Tier; next: Tier | null } {
  let idx = 0;
  TIERS.forEach((t, i) => { if (tokens >= t.min) idx = i; });
  return { idx, tier: TIERS[idx], next: TIERS[idx + 1] ?? null };
}
