import { SOURCES } from "./sources.js";
import { animCss, badgeFrame, badgeHeader, badgeWidth, mix, ramp, resolveTheme, wordmark, type Theme } from "./render.js";
import { qrMatrix } from "./qr.js";
import { voxels } from "./voxel.js";
import { STRINGS, type Lang, type Strings } from "./i18n.js";
import { escapeXml, fitSize, text, textMask, textWidth } from "./text.js";
import {
  ENGINE_LABELS, addDays, calendar, cleanData, daysBetween, leveler, rankFor, viewOf, weekday,
  type ReportData, type ReportDay, type View,
} from "./stats.js";

// Share cards: three designs, each in a wide (1200×630, link previews) and a
// portrait (1080×1440, feeds and stories) layout. Output is plain SVG with all
// text outlined, so it rasterizes identically with or without fonts.

export const CARD_STYLES = ["skyline", "mosaic", "receipt"] as const;
export type CardStyle = (typeof CARD_STYLES)[number];
export const CARD_SHAPES = ["wide", "portrait"] as const;
export type CardShape = (typeof CARD_SHAPES)[number];
export const CARD_SIZE: Record<CardShape, [number, number]> = { wide: [1200, 630], portrait: [1080, 1440] };

export interface CardOptions {
  style?: CardStyle;
  shape?: CardShape;
  theme?: string;
  period?: string;
  lang?: Lang;
  origin?: string;
  weeks?: number; // skyline window; default adapts to how much history there is
  published?: boolean; // false: no report page exists, so link to the site itself
  now?: Date;
}

export const isCardStyle = (v: unknown): v is CardStyle => (CARD_STYLES as readonly unknown[]).includes(v);

interface Ctx {
  W: number; H: number;
  c: Theme;
  v: View;
  d: ReportData;
  user: string;
  url: string; // without scheme, for print
  href: string; // what the QR code opens
  opts: CardOptions;
  L: Strings;
  tips?: boolean; // add hover titles (report page only)
  rise?: boolean; // towers grow in one after another
  wide: boolean;
  dark: boolean;
  ink: string; // ramp colour with the most contrast against the background
}

const P = (n: number) => String(Math.round(n * 10) / 10);

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
}

// ---- shared pieces --------------------------------------------------------

function qr(url: string, x: number, y: number, size: number, paper = "#ffffff"): string {
  const m = qrMatrix(url, 1);
  const unit = size / (m.length + 4); // two quiet modules each side
  let d = "";
  m.forEach((row, r) =>
    row.forEach((on, col) => {
      if (on) d += `M${(x + (col + 2) * unit).toFixed(2)} ${(y + (r + 2) * unit).toFixed(2)}h${unit.toFixed(2)}v${unit.toFixed(2)}h-${unit.toFixed(2)}z`;
    })
  );
  return `<rect x="${P(x)}" y="${P(y)}" width="${size}" height="${size}" fill="${paper}"/><path d="${d}" fill="#0a0a0a" shape-rendering="crispEdges"/>`;
}

// The rank icon in the place of an 8×8 grid of `px` squares.
function sprite(rows: string[], x: number, y: number, px: number, c: Theme, accent: string): string {
  const s = px * 8, dark = luminance(c.bg) < 0.5;
  const art = voxels(rows, { X: accent, o: ramp(c, 0.5), "#": c.sub }, dark ? shadowOf(c, dark) : c.text);
  return `<g transform="translate(${P(x + s * 0.52)} ${P(y + s / 2)}) scale(${(s * 0.13).toFixed(3)})">${art}</g>`;
}

// Figures in a row, each over its caption.
function figures(x: number, y: number, gap: number, size: number, items: [string, string][], c: Theme): string {
  let cx = x, out = "";
  for (const [value, caption] of items) {
    const cap = size * 0.5;
    out += text(cx, y, value, { face: "display", size, fill: c.text }) + text(cx, y + size * 0.78, caption, { size: cap, fill: c.sub });
    cx += Math.max(textWidth(value, { face: "display", size }), textWidth(caption, { size: cap })) + gap;
  }
  return out;
}

// Who this is about and their rank, at the top of a card: icon, then two lines.
function identity(k: Ctx, x: number, y: number, s: number, fit: number): string {
  const { idx, tier } = rankFor(k.d.totals.tokens), left = x + s * 1.2;
  return (
    sprite(tier.sprite, x, y, s / 8, k.c, k.ink) +
    text(left, y + s * 0.42, k.L.card.kicker(k.user), { face: "monoBold", size: s * 0.42, fit: fit - s * 1.2, fill: k.c.text }) +
    text(left, y + s * 0.9, k.L.card.rank(k.L.ranks[idx]), { size: s * 0.34, fit: fit - s * 1.2, fill: k.c.sub })
  );
}

// What ccmap is and where to get it, at the bottom of a card.
function pitch(k: Ctx, x: number, y: number, s: number, fit: number): string {
  const { c, L } = k;
  return (
    text(x, y, L.card.invite, { face: "monoBold", size: s, fit, fill: c.text }) +
    text(x, y + s * 1.35, L.card.about, { size: s * 0.8, fit, fill: c.sub }) +
    text(x, y + s * 2.5, k.url, { size: s * 0.8, fit, fill: c.sub })
  );
}

function coreFigures({ v, L }: Ctx): [string, string][] {
  return [
    [L.money(v.cost), v.unpricedTokens ? L.card.partialCost : L.card.cost],
    streakFigure(v, L),
    [String(v.activeDays), L.card.active],
  ];
}
const streakFigure = (v: View, L: Strings): [string, string] =>
  v.period === "all" ? [L.days(v.streak), L.card.current] : [L.days(v.longest), L.card.longest];

const heading = ({ v, L }: Ctx): string => (v.period === "all" ? L.card.tokens : L.card.tokens + L.card.sep + L.period(v.period));

// ---- skyline --------------------------------------------------------------
// One tower per day, weeks running left to right. Height and colour both follow
// the day's tokens on a square-root scale, so ordinary days stay visible next
// to a record one.

// Where the city starts. A handful of stray early days followed by a long gap
// would leave half the plot vacant, so a lead-in worth under 1% of all tokens
// is left outside the window (the printed totals still include it).
function startOfRun(days: ReportDay[], last: string): string {
  const active = days.filter((x) => x.tokens > 0).sort((a, b) => a.date.localeCompare(b.date));
  const total = active.reduce((s, x) => s + x.tokens, 0);
  let start = active[0]?.date ?? last, before = 0;
  for (let i = 1; i < active.length; i++) {
    before += active[i - 1].tokens;
    if (before > total * 0.01) break;
    if (daysBetween(active[i - 1].date, active[i].date) > 28) start = active[i].date;
  }
  return start;
}

interface Plan { x: number; y: number; width: number; tall: number; slope: number; depth: number; clear: [number, number]; top: number; quiet?: boolean } // clear: towers left of x stay below y; top: highest label position; quiet: no peak label

// The days a skyline shows: whole weeks, Sunday first, ending with the period.
function cityDays(k: Ctx): { weeks: number; days: ReportDay[] } {
  const { v, d } = k;
  const last = v.to;
  const first = startOfRun(d.days, last);
  const span = v.period === "all" ? daysBetween(first, last) + 1 : v.days.length;
  const weeks = k.opts.weeks ?? Math.max(k.wide ? 24 : 16, Math.min(k.wide ? 53 : 30, Math.ceil(span / 7) + 1));
  const start = addDays(last, -((weeks - 1) * 7 + weekday(last)));
  return { weeks, days: calendar(d.days, start, last) };
}

const STEPS = 12; // tower colours
const VEIL = 0.78; // how far days outside the period fade into the background

const groundOf = (c: Theme, dark: boolean) => mix(c.bg, c.sub, dark ? 0.16 : 0.2);
// Shade toward the cold end of the ramp: black turns the yellow towers olive.
const shadowOf = (c: Theme, dark: boolean) => (dark ? mix(c.scale[0], c.bg, 0.3) : c.scale[3]);
const shadeOf = (dark: boolean): [number, number] => (dark ? [0.08, 0.5] : [0, 0.32]); // lit side, shaded side
// Roof, then top, middle and foot of a side.
function towerColors(c: Theme, dark: boolean, s: number): [string, string, string, string] {
  return [
    mix(ramp(c, s / STEPS + (dark ? 0.12 : -0.08)), "#ffffff", dark ? 0.14 : 0.22),
    ramp(c, s / STEPS), ramp(c, (s / STEPS) * 0.45), mix(c.scale[0], c.bg, dark ? 0.35 : 0),
  ];
}

function skyline(k: Ctx, plan: Plan): string {
  const { c, v, dark } = k;
  const { weeks, days } = cityDays(k);

  // Week vector runs right and slightly down, day vector left and down.
  const wx = plan.width / (weeks + 7 * plan.depth), wy = wx * plan.slope;
  const dx = -wx * plan.depth, dy = wx * plan.depth * 0.62;
  const ox = plan.x - 7 * dx, oy = plan.y;
  const pt = (w: number, q: number, h = 0): [number, number] => [ox + w * wx + q * dx, oy + w * wy + q * dy - h];
  const poly = (pts: [number, number][], fill: string) => `<path d="M${pts.map(([x, y]) => `${P(x)} ${P(y)}`).join("L")}Z" fill="${fill}"/>`;

  const max = Math.max(1, ...days.map((x) => x.tokens));
  const labelSize = k.wide ? 17 : 22, labelLift = k.wide ? 34 : 46;
  // Lower the whole city, if needed, until nothing pokes into the headline.
  let tall = plan.tall;
  days.forEach((day, i) => {
    const [x, y] = pt(Math.floor(i / 7), i % 7);
    if (day.tokens > 0 && x - wx < plan.clear[0]) tall = Math.min(tall, (y - plan.clear[1]) / Math.sqrt(day.tokens / max));
    // Leave room for the label above the peak.
    if (!plan.quiet && day.date === v.peak?.date) tall = Math.min(tall, (y - plan.top - labelSize * 1.2 - labelLift) / Math.sqrt(day.tokens / max));
  });
  const used = new Set<number>();
  const ground = groundOf(c, dark);
  const pad = 0.09;
  let tiles = "", towers = "";
  const tops: [number, number, number][] = []; // left, right, top of every tower
  let peak: { x: number; y: number; day: ReportDay } | null = null;
  // Paint back to front: earlier weeks first, then Sunday to Saturday.
  days.forEach((day, i) => {
    const w = Math.floor(i / 7), q = i % 7;
    const a = [w + pad, q + pad], b = [w + 1 - pad, q + 1 - pad];
    if (day.tokens <= 0) {
      tiles += poly([pt(a[0], a[1]), pt(b[0], a[1]), pt(b[0], b[1]), pt(a[0], b[1])], ground);
      return;
    }
    const t = Math.sqrt(day.tokens / max);
    const h = Math.max(3, t * tall);
    tops.push([pt(a[0], b[1])[0], pt(b[0], a[1])[0], pt(a[0], a[1], h)[1]]);
    const s = Math.max(1, Math.round(t * STEPS));
    const dim = day.date < v.from; // outside the requested period
    used.add(dim ? -s : s);
    const id = dim ? `d${s}` : s, veil = (hex: string) => (dim ? mix(hex, c.bg, VEIL) : hex);
    const g =
      poly([pt(a[0], b[1]), pt(b[0], b[1]), pt(b[0], b[1], h), pt(a[0], b[1], h)], `url(#f${id})`) +
      poly([pt(b[0], b[1]), pt(b[0], a[1]), pt(b[0], a[1], h), pt(b[0], b[1], h)], `url(#s${id})`) +
      poly([pt(a[0], a[1], h), pt(b[0], a[1], h), pt(b[0], b[1], h), pt(a[0], b[1], h)], veil(towerColors(c, dark, s)[0]));
    towers += k.rise ? `<g class="g" style="animation-delay:${(i * 0.006).toFixed(2)}s">${g}</g>` : k.tips ? `<g class="tw"><title>${k.L.dayTip(k.L.longDate(day.date), k.L.fmt(day.tokens), k.L.money(day.cost), !!day.unpricedTokens)}</title>${g}</g>` : g;
    if (!dim && v.peak && day.date === v.peak.date) {
      const [x, y] = pt(w + 0.5, q + 0.5, h);
      peak = { x, y, day };
    }
  });
  const shadow = shadowOf(c, dark), [lit, shaded] = shadeOf(dark);
  let defs = "";
  for (const key of used) {
    const s = Math.abs(key), id = key < 0 ? `d${s}` : s;
    const [, top, mid, foot] = towerColors(c, dark, s);
    const stops = (shade: number) =>
      [top, mid, foot]
        .map((hex, i) => `<stop offset="${i * 0.5}" stop-color="${mix(mix(hex, shadow, shade), c.bg, key < 0 ? VEIL : 0)}"/>`)
        .join("");
    defs += `<linearGradient id="f${id}" x1="0" y1="0" x2="0" y2="1">${stops(lit)}</linearGradient><linearGradient id="s${id}" x1="0" y1="0" x2="0" y2="1">${stops(shaded)}</linearGradient>`;
  }
  let callout = "";
  if (peak && !plan.quiet) {
    const { x, y, day } = peak as { x: number; y: number; day: ReportDay };
    const size = labelSize;
    let ty = y - labelLift;
    const label = k.L.shortDate(day.date) + k.L.card.colon + k.L.fmt(day.tokens);
    const room = textWidth(label, { face: "monoBold", size }) + 14;
    // Label to the left of the pole, unless that runs into the headline.
    const flip = x + room < k.W - 30 && (x - room < 30 || (x - room < plan.clear[0] && ty - size * 1.5 < plan.clear[1]));
    // Lift the label over neighbouring towers, but not into the wordmark.
    const [from, to] = flip ? [x, x + room] : [x - room, x];
    const roof = Math.min(...tops.filter((t) => t[1] > from && t[0] < to).map((t) => t[2]));
    ty = Math.min(ty, Math.max(roof - size * 1.5, plan.top + size * 1.2));
    const tx = flip ? x + 14 : x - 14, anchor = flip ? "start" : "end";
    callout =
      `<path d="M${P(x)} ${P(y - 4)}V${P(ty - size)}" stroke="${c.text}" stroke-width="1.5"/>` +
      text(tx, ty - size * 0.25, label, { face: "monoBold", size, fill: c.text, anchor }) +
      text(tx, ty + size * 1.0, k.L.card.busiest, { size: size * 0.88, fill: c.sub, anchor });
  }
  return `<defs>${defs}</defs>${tiles}${towers}${callout}`;
}

function heatKey(x: number, y: number, cell: number, k: Ctx, size: number): string {
  const { c, L } = k;
  const w = textWidth(L.card.less, { size });
  return (
    text(x, y, L.card.less, { size, fill: c.sub }) +
    c.scale.map((f, i) => `<rect x="${P(x + w + 10 + i * (cell + 4))}" y="${P(y - cell + 2)}" width="${cell}" height="${cell}" fill="${f}"/>`).join("") +
    text(x + w + 14 + 4 * (cell + 4), y, L.card.more, { size, fill: c.sub })
  );
}

function skylineCard(k: Ctx): string {
  const { W, H, c, v, ink, wide } = k;
  const glow = `<defs><radialGradient id="glow" cx="${wide ? 0.78 : 0.62}" cy="${wide ? 0.75 : 0.58}" r="0.62"><stop offset="0" stop-color="${c.scale[1]}" stop-opacity="${k.dark ? 0.34 : 0.14}"/><stop offset="1" stop-color="${c.scale[0]}" stop-opacity="0"/></radialGradient></defs><rect width="${W}" height="${H}" fill="url(#glow)"/>`;
  const big = k.L.fmt(v.tokens);
  if (wide) {
    const size = fitSize(big, 150, 600, { face: "display" });
    const base = 118 + size * 0.687;
    const bw = textWidth(big, { face: "display", size });
    // A short history has wide weeks and so a deep city: keep it right of the figures.
    const x = 40 + Math.max(0, 53 - cityDays(k).weeks) * 12.4;
    return (
      glow +
      skyline(k, { x, y: 314, width: 1160 - x, tall: 330, slope: 0.18, depth: 0.62, clear: [64 + bw + textWidth(heading(k), { size: 24 }), base + 18], top: 84 }) +
      identity(k, 50, 30, 56, 700) +
      wordmark(W - 52, 74, 32, c, ink, "end") +
      text(46, base, big, { face: "display", size, fill: c.text }) +
      text(46 + bw + 18, base, heading(k), { size: 24, fill: c.sub }) +
      figures(52, 482, 44, 32, coreFigures(k), c) +
      pitch(k, 52, 552, 22, 560) +
      heatKey(W - 208, 604, 14, k, 15)
    );
  }
  const size = fitSize(big, 270, W - 140, { face: "display" });
  return (
    glow +
    skyline(k, { x: 44, y: 620, width: 992, tall: 450, slope: 0.42, depth: 0.95, clear: [72 + textWidth(heading(k), { size: 34 }) + 20, 172 + size * 0.687 + 76], top: 130 }) +
    identity(k, 70, 50, 84, 680) +
    wordmark(W - 72, 106, 42, c, ink, "end") +
    text(62, 172 + size * 0.687, big, { face: "display", size, fill: c.text }) +
    text(72, 172 + size * 0.687 + 54, heading(k), { size: 34, fill: c.sub }) +
    figures(72, 1172, 56, 46, coreFigures(k), c) +
    pitch(k, 72, 1282, 32, 720) +
    heatKey(72, 1410, 18, k, 20) +
    qr(k.href, W - 72 - 164, 1234, 164)
  );
}

// ---- mosaic ---------------------------------------------------------------
// The total, drawn as a heatmap: the cells inside the digits replay the daily
// history from the first day (left) to the latest (right).

function mosaicField(k: Ctx, lines: string[], rows: number, top: number, height: number, margin: number): string {
  const { W, c, v } = k;
  const masks = lines.map((l) => textMask(l, rows));
  const widest = Math.max(...masks.map((m) => m[0].length));
  const pitch = W / Math.max(Math.round(W / (k.wide ? 15 : 18)), widest + margin * 2);
  const cols = Math.ceil(W / pitch), fieldRows = Math.ceil(height / pitch);
  const gap = Math.max(1.5, pitch * 0.14), cell = pitch - gap;
  const lineGap = Math.round(rows * 0.32);
  const block = lines.length * rows + (lines.length - 1) * lineGap;
  const r0 = Math.round((fieldRows - block) / 2);
  const lit = new Map<string, number>();
  let left = cols, right = 0;
  masks.forEach((m, l) => {
    const c0 = Math.round((cols - m[0].length) / 2);
    m.forEach((row, r) =>
      row.forEach((on, i) => {
        if (!on) return;
        lit.set(`${c0 + i},${r0 + l * (rows + lineGap) + r}`, l);
        left = Math.min(left, c0 + i);
        right = Math.max(right, c0 + i);
      })
    );
  });
  const active = v.days.filter((x) => x.tokens > 0);
  const max = Math.max(1, ...active.map((x) => x.tokens));
  const rank = new Map([...active].sort((a, b) => a.tokens - b.tokens).map((x, i) => [x, (i + 1) / active.length]));
  const empty = mix(c.bg, c.sub, k.dark ? 0.11 : 0.15);
  // Stable per-cell scatter, so one column mixes neighbouring days.
  const noise = (a: number, b: number) => {
    const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const by = new Map<string, string>();
  for (let r = 0; r < fieldRows; r++)
    for (let i = 0; i < cols; i++) {
      let fill = empty;
      if (lit.has(`${i},${r}`)) {
        const pos = (i - left + noise(i, r) * 3) / Math.max(1, right - left + 3);
        const day = active[Math.min(active.length - 1, Math.floor(pos * active.length))];
        const t = day ? (Math.sqrt(day.tokens / max) + rank.get(day)!) / 2 : 0;
        fill = ramp(c, Math.round((0.28 + 0.72 * t) * 16) / 16); // floor keeps every digit legible
      }
      by.set(fill, (by.get(fill) ?? "") + `M${P(i * pitch + gap / 2)} ${P(top + r * pitch + gap / 2)}h${P(cell)}v${P(cell)}h-${P(cell)}z`);
    }
  return [...by].map(([fill, d]) => `<path fill="${fill}" d="${d}"/>`).join("");
}

function mosaicCard(k: Ctx): string {
  const { W, c, v, ink } = k;
  const big = k.L.fmt(v.tokens);
  // The digits carry no unit, so the first figure repeats them with one.
  const facts: [string, string][] = [[big, heading(k)], ...coreFigures(k).slice(0, 2)];
  if (k.wide)
    return (
      mosaicField(k, [big], 20, 0, 450, 4) +
      `<rect y="450" width="${W}" height="180" fill="${c.bg}"/>` +
      identity(k, 50, 464, 52, 500) +
      pitch(k, 52, 558, 20, 490) +
      figures(W - 52 - 560, 516, 40, 30, facts, c) +
      heatKey(W - 52 - 560, 592, 14, k, 15) +
      wordmark(W - 52, 594, 28, c, ink, "end")
    );
  // Split "72.5B" over two lines so the digits fill the tall format.
  const m = big.match(/^(\d+)(\.\d+)?(\D?)$/);
  const lines = m && (m[2] || m[3]) ? [m[1], `${m[2] ?? ""}${m[3]}`] : [big];
  return (
    mosaicField(k, lines, 22, 0, 1060, 4) +
    `<rect y="1060" width="${W}" height="380" fill="${c.bg}"/>` +
    identity(k, 70, 1092, 84, 660) +
    wordmark(W - 72, 1140, 42, c, ink, "end") +
    figures(72, 1240, 48, 40, facts, c) +
    pitch(k, 72, 1332, 28, 720) +
    heatKey(W - 72 - 164, 1412, 14, k, 15) +
    qr(k.href, W - 72 - 164, 1216, 164)
  );
}

// ---- receipt --------------------------------------------------------------

const PAPER = "#f8f7f3", INK = "#1a1820", FADED = "#66626e";

function receiptItems({ v, L }: Ctx, max: number): [string, number][] {
  const rows: [string, number][] = v.byModel
    ? Object.entries(v.byModel)
    : SOURCES.map((s) => [ENGINE_LABELS[s], v.bySource[s]]);
  const sorted = rows.filter((r) => r[1] > 0).sort((a, b) => b[1] - a[1]);
  if (sorted.length <= max) return sorted;
  const rest = sorted.slice(max - 1);
  return [...sorted.slice(0, max - 1), [L.card.moreModels(rest.length), rest.reduce((s, r) => s + r[1], 0)]];
}

function receiptPaper(k: Ctx, w: number, h: number, opts: { size: number; items: number; qr: boolean }): string {
  const { v, d, user, L } = k;
  const s = opts.size, m = s * 1.9, line = s * 1.62;
  const tooth = w / Math.round(w / (s * 0.95));
  let edge = "M0 0";
  for (let x = 0; x < w - 0.01; x += tooth) edge += `L${P(x + tooth / 2)} ${P(-tooth / 2)}L${P(x + tooth)} 0`;
  edge += `V${P(h)}`;
  for (let x = w; x > 0.01; x -= tooth) edge += `L${P(x - tooth / 2)} ${P(h + tooth / 2)}L${P(x - tooth)} ${P(h)}`;
  let y = s * 3.1;
  const mid = (str: string, o: Partial<Parameters<typeof text>[3]> = {}) => text(w / 2, y, str, { size: s, fill: INK, anchor: "middle", ...o });
  const row = (a: string, b: string, bold = false) => {
    const face = bold ? "monoBold" : "mono", room = w - m * 2 - textWidth(b, { face, size: s }) - s;
    return text(m, y, a, { face, size: fitSize(a, s, room, { face }), fill: INK }) + text(w - m, y, b, { face, size: s, fill: INK, anchor: "end" });
  };
  const rule = () => `<path d="M${P(m)} ${P(y - s * 0.35)}H${P(w - m)}" stroke="${INK}" stroke-width="${P(s * 0.09)}" stroke-dasharray="${P(s * 0.45)} ${P(s * 0.3)}"/>`;
  let out = `<path d="${edge}Z" fill="${PAPER}" stroke="${mix(PAPER, INK, 0.16)}" stroke-width="1.5"/>`;
  out += mid(L.card.receipt, { face: "display", size: fitSize(L.card.receipt, s * 2.1, w - m * 2, { face: "display" }) });
  y += line * 1.15;
  out += mid(`@${user}`, { face: "monoBold", fit: w - m * 2 });
  y += line;
  const span = `${v.from} ${L.card.to} ${v.to}`;
  out += mid(span, { fill: FADED, size: s * 0.92 });
  y += line * 1.1;
  out += rule();
  y += line;
  for (const [name, n] of receiptItems(k, opts.items)) {
    out += row(name, k.L.fmt(n));
    y += line;
  }
  out += rule();
  y += line;
  out += row(L.card.rowTokens, k.L.fmt(v.tokens));
  y += line;
  out += row(L.card.rowActive, String(v.activeDays));
  y += line;
  if (v.sessions) {
    out += row(L.card.rowSessions, v.sessions.toLocaleString("en-US"));
    y += line;
  }
  y += s * 1.7;
  const total = L.money(v.cost), ts = fitSize(total, s * 2.5, w * 0.56, { face: "display" });
  out += text(m, y, v.unpricedTokens ? L.card.partialTotal : L.card.total, { face: "monoBold", size: s, fill: INK }) + text(w - m, y, total, { face: "display", size: ts, fill: INK, anchor: "end" });
  y += line * 0.95;
  out += text(w - m, y, L.card.atList, { size: s * 0.86, fill: FADED, anchor: "end" });
  y += line * 0.9;
  // Barcode: one bar per day, the latest on the right, width by activity.
  const foot = h - s * 1.5;
  const bars = calendar(d.days, addDays(v.to, -59), v.to);
  const level = leveler(bars.map((b) => b.tokens));
  const bw = opts.qr ? w - m * 2 - s * 9 : w - m * 2, unit = bw / 60;
  const bh = Math.max(s * 1.6, foot - y - (opts.qr ? s * 1.8 : s * 1.9));
  const top = opts.qr ? foot - s * 8.2 : y;
  const barH = opts.qr ? s * 6 : bh;
  let code = "";
  bars.forEach((b, i) => {
    const l = level(b.tokens);
    if (l >= 0) code += `M${P(m + i * unit)} ${P(top)}h${P(unit * (0.24 + 0.2 * l))}v${P(barH)}h-${P(unit * (0.24 + 0.2 * l))}z`;
  });
  out += `<path d="${code}" fill="${INK}"/>`;
  if (opts.qr) {
    out += text(m, foot, L.card.last60, { size: s * 0.86, fill: FADED });
    out += qr(k.href, w - m - s * 8.2, foot - s * 8.2, Math.round(s * 8.4), PAPER);
  } else out += text(w / 2, foot, L.card.last60bars, { size: s * 0.86, fill: FADED, anchor: "middle" });
  return out;
}

function receiptCard(k: Ctx): string {
  const { W, H, c, v, ink, wide } = k;
  // Backdrop: thermal bands, the theme ramp laid out as a wall of heat.
  const n = wide ? 24 : 30;
  let bands = "";
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
// the half behind the headline stays near the background colour
    const fill = t < 0.5 ? mix(c.bg, c.scale[0], t * (k.dark ? 1.2 : 0.5)) : ramp(c, (t - 0.5) * 2);
    bands += wide
      ? `<rect x="${P((W / n) * i)}" width="${P(W / n + 0.6)}" height="${H}" fill="${fill}"/>`
      : `<rect y="${P((H / n) * i)}" width="${W}" height="${P(H / n + 0.6)}" fill="${fill}"/>`;
  }
  if (wide) {
    const total = k.L.money(v.cost), size = fitSize(total, 150, 600, { face: "display" });
    const base = 96 + size * 0.687 + 52;
    return (
      bands +
      identity(k, 54, 44, 60, 600) +
      text(50, base, total, { face: "display", size, fill: c.text }) +
      text(56, base + 62, v.unpricedTokens ? k.L.card.partialAtList : k.L.card.estAtList, { size: 24, fill: c.sub }) +
      figures(56, base + 152, 48, 38, [[k.L.fmt(v.tokens), heading(k)], streakFigure(v, k.L)], c) +
      wordmark(56, 500, 30, c, ink) +
      pitch(k, 56, 542, 22, 560) +
      `<g transform="translate(744 34) rotate(3.2)">${receiptPaper(k, 384, 640, { size: 15.5, items: 7, qr: false })}</g>`
    );
  }
  const hot = luminance(c.scale[3]) > 0.45 ? INK : PAPER; // on the hottest band
  return (
    bands +
    identity(k, 70, 48, 84, 680) +
    wordmark(W - 72, 102, 42, c, ink, "end") +
    `<g transform="translate(196 186) rotate(-2.2 344 570)">${receiptPaper(k, 688, 1140, { size: 25, items: 9, qr: true })}</g>` +
    text(W / 2, 1386, k.L.card.invite, { face: "monoBold", size: 30, fit: W - 144, anchor: "middle", fill: hot }) +
    text(W / 2, 1418, k.L.card.about, { size: 20, fit: W - 144, anchor: "middle", fill: hot })
  );
}

// ---- entry points ---------------------------------------------------------

function context(input: ReportData, opts: CardOptions, W: number, H: number): Ctx {
  const d = cleanData(input, opts.now);
  const c = resolveTheme(opts.theme ?? "thermal");
  const v = viewOf(d, opts.period, opts.now);
  const user = d.user || "you";
  const host = (opts.origin || "https://ccmap.fim.ai").replace(/\/$/, "");
  const href = opts.published === false ? host : `${host}/u/${encodeURIComponent(user)}`;
  const dark = luminance(c.bg) < 0.5;
  const ink = [...c.scale].sort((a, b) => Math.abs(luminance(b) - luminance(c.bg)) - Math.abs(luminance(a) - luminance(c.bg)))[0];
  return { W, H, c, v, d, user, href, url: href.replace(/^https?:\/\//, ""), opts, L: STRINGS[opts.lang ?? "en"], wide: W > H, dark, ink };
}

// The skyline on its own, with a tooltip per day, for the report page.
export function renderSkyline(d: ReportData, opts: CardOptions = {}): string {
  const W = 1120, H = 430;
  const k = { ...context(d, opts, W, H), tips: true };
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${k.L.cityLabel}">${skyline(k, { x: 6, y: 170, width: 1108, tall: 320, slope: 0.17, depth: 0.62, clear: [W, 56], top: 0 })}</svg>`;
}

// The skyline as a README badge, as wide as the heatmap badge of the same span.
// Drawn at 1.5x and scaled down, which keeps the peak label at a readable size.
export function renderCityBadge(d: ReportData, o: { theme: string; weeks: number; lang: Lang; anim: string; border: boolean; rounded: boolean }): string {
  const Z = 1.5, w = badgeWidth(o.weeks), W = w * Z, width = W - 32 * Z;
  // The height follows from the city: header, peak label, towers, sloping ground.
  const slope = 0.17, depth = 0.62, quiet = o.weeks < 18; // too narrow for the label
  const unit = width / (o.weeks + 7 * depth);
  const clear = (quiet ? 68 : 102) * Z, tall = Math.min(190, width * 0.3);
  const k = { ...context(d, { theme: o.theme, lang: o.lang, weeks: o.weeks }, W, W), wide: true, rise: o.anim !== "none" };
  const { days } = cityDays(k), max = Math.max(1, ...days.map((x) => x.tokens));
  const drop = (week: number, day: number) => unit * (week * slope + day * depth * 0.62);
  // Set the ground so that the highest roof touches `clear`.
  const y = clear + Math.max(0, ...days.map((x, i) => Math.sqrt(x.tokens / max) * tall - drop(Math.floor(i / 7), i % 7)));
  const h = Math.ceil((y + drop(o.weeks, 7)) / Z) + 16;
  const city = skyline(k, { x: 16 * Z, y, width, tall, slope, depth, clear: [W, clear], top: 62 * Z, quiet });
  const t = k.d.totals;
  return badgeFrame(w, h, k.c, o, `${k.rise ? animCss("rise") : ""}${badgeHeader(w, k.c, k.L, { user: d.user, tokens: t.tokens, cost: t.cost, partial: !!t.unpricedTokens, streak: t.streak })}<g transform="scale(${(1 / Z).toFixed(5)})">${city}</g>`);
}

// Input for the turning version of the same city, see city.ts.
export function citySpec(d: ReportData, opts: CardOptions = {}) {
  const k = context(d, opts, 1120, 430);
  const { c, v, dark } = k;
  const { weeks, days } = cityDays(k);
  const max = Math.max(1, ...days.map((x) => x.tokens));
  const at = v.peak ? days.findIndex((x) => x.date === v.peak!.date) : -1;
  return {
    weeks, bg: c.bg, text: c.text, sub: c.sub, veil: VEIL,
    ground: groundOf(c, dark), shadow: shadowOf(c, dark), shade: shadeOf(dark),
    steps: Array.from({ length: STEPS }, (_, i) => towerColors(c, dark, i + 1)),
    cells: days.map((x, i) => [Math.floor(i / 7), i % 7, x.tokens > 0 ? Math.max(0.01, +Math.sqrt(x.tokens / max).toFixed(3)) : 0, x.date < v.from ? 1 : 0]),
    peak: at < 0 ? null : [Math.floor(at / 7), at % 7],
    label: v.peak ? k.L.shortDate(v.peak.date) + k.L.card.colon + k.L.fmt(v.peak.tokens) : "",
  };
}

export function renderCard(d: ReportData, opts: CardOptions = {}): string {
  const shape = opts.shape ?? "wide", style = opts.style ?? "skyline";
  const [W, H] = CARD_SIZE[shape];
  const k = context(d, opts, W, H);
  const { c, v, user } = k;
  const body = style === "mosaic" ? mosaicCard(k) : style === "receipt" ? receiptCard(k) : skylineCard(k);
  const title = k.L.cardTitle(user, k.L.fmt(v.tokens), k.L.money(v.cost), v);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img"><title>${escapeXml(title)}</title><rect width="${W}" height="${H}" fill="${c.bg}"/>${body}<rect x="1" y="1" width="${W - 2}" height="${H - 2}" fill="none" stroke="${c.border}" stroke-width="2"/></svg>`;
}
