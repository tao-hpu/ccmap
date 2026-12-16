import { renderCityBadge } from "./cards.js";
import { parseLang, type Lang } from "./i18n.js";
import { renderSVG } from "./render.js";
import { SOURCES, type DayStat } from "./sources.js";
import type { ReportData } from "./stats.js";

// The README badge, from a stored or local payload. Shared by both servers and
// the CLI, so a query string and the matching flags give the same picture.

export const BADGE_STYLES = ["heatmap", "city"] as const;
export type BadgeStyle = (typeof BADGE_STYLES)[number];

export interface BadgeOptions {
  style: BadgeStyle;
  metric: "tokens" | "cost";
  theme: string;
  weeks: number;
  anim: string;
  lang: Lang;
  border: boolean;
  rounded: boolean;
}

export const MAX_WEEKS = 214; // what the 1,500 stored days cover
export const clampWeeks = (v: unknown): number => Math.max(1, Math.min(MAX_WEEKS, Math.floor(Number(v)) || 26));

export const BADGE_ANIMS = ["none", "ember", "wave", "cascade"];
const knownAnim = (v: string | null): string => (v && BADGE_ANIMS.includes(v) ? v : "none");

// Unknown values fall back to the defaults. Borders differ per server, so the
// caller decides on them.
export function badgeParams(q: URLSearchParams, frame: { border: boolean; rounded: boolean }): BadgeOptions {
  return {
    style: q.get("style") === "city" ? "city" : "heatmap",
    metric: q.get("metric") === "cost" ? "cost" : "tokens",
    // Badges from before `style` and `lang` existed keep their colours.
    theme: q.get("theme") || (q.has("style") || q.has("lang") ? "thermal" : "claude"),
    weeks: clampWeeks(q.get("weeks") || 26),
    anim: knownAnim(q.get("anim")),
    lang: parseLang(q.get("lang")) ?? "en",
    ...frame,
  };
}

export function daysToMap(d: ReportData): Map<string, DayStat> {
  const m = new Map<string, any>();
  for (const x of d.days)
    m.set(x.date, {
      date: x.date, tokens: x.tokens, cost: x.cost, unpricedTokens: x.unpricedTokens,
      bySource: Object.fromEntries(SOURCES.map((s) => [s, x[s] ?? 0])),
      byModel: {}, sessions: { size: x.sessions ?? 0 },
    });
  return m;
}

export function renderBadge(d: ReportData, o: BadgeOptions): string {
  if (o.style === "city") return renderCityBadge(d, { ...o, anim: knownAnim(o.anim) });
  const t = d.totals;
  return renderSVG(daysToMap(d), { totalTokens: t.tokens, totalCost: t.cost, streak: t.streak, unpricedTokens: t.unpricedTokens }, { ...o, user: d.user });
}
