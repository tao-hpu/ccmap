import { SOURCES, type DayStat } from "./sources.js";
import { text, textWidth } from "./text.js";
import { STRINGS, type Lang, type Strings } from "./i18n.js";

export interface RenderOptions {
  weeks?: number; // how many weeks back to show
  metric?: "tokens" | "cost"; // what the color intensity represents
  user?: string; // shown as @user
  header?: boolean; // false: the bare grid, for the report page
  theme?: string; // named theme, see THEMES
  border?: boolean; // draw the card border (default false; ?border=true to add)
  rounded?: boolean; // round the card + cell corners (default false = square; ?rounded=true)
  lang?: Lang;
  anim?: string; // "none" | "ember" | "wave" | "cascade"
}

// CSS animation injected into the SVG. Works as an <img> in GitHub READMEs
// (SMIL/CSS animate; only <script> is stripped — so autonomous motion is fine).
export function animCss(anim: string): string {
  const css = keyframes(anim);
  return css && css.replace("</style>", "@media(prefers-reduced-motion:reduce){.g{animation:none}}</style>");
}
function keyframes(anim: string): string {
  switch (anim) {
    case "wave":
      return `<style>.g{animation:cmw 2.6s ease-in-out infinite}@keyframes cmw{0%,100%{opacity:1}50%{opacity:.45}}</style>`;
    case "ember":
      return `<style>.g{transform-box:fill-box;transform-origin:center;animation:cme 1.9s ease-in-out infinite}@keyframes cme{0%,100%{opacity:.72}50%{opacity:1;filter:brightness(1.35)}}</style>`;
    case "cascade":
      return `<style>.g{transform-box:fill-box;transform-origin:center;animation:cmc .55s cubic-bezier(.2,.8,.2,1) both}@keyframes cmc{from{transform:scale(0);opacity:0}to{transform:scale(1);opacity:1}}</style>`;
    case "rise":
      return `<style>.g{transform-box:fill-box;transform-origin:50% 100%;animation:cmr .7s cubic-bezier(.2,.8,.2,1) both}@keyframes cmr{from{transform:scaleY(0)}to{transform:scaleY(1)}}</style>`;
    default:
      return "";
  }
}

export interface Theme {
  bg: string;
  text: string;
  sub: string;
  empty: string;
  scale: string[]; // 4 colors, low -> high
  border: string;
}

// Named theme registry. Add palettes here and they're instantly usable as ?theme=<name>.
export const THEMES: Record<string, Theme> = {
  // House style: a thermal-camera ramp, cold violet to white-hot yellow
  thermal: {
    bg: "#0c0a14", text: "#f6f2ff", sub: "#a59db8", empty: "#191524",
    scale: ["#4b1d78", "#b92e6f", "#f4722b", "#ffd447"], border: "#2c2540",
  },
  "thermal-light": {
    bg: "#f7f6fa", text: "#17131f", sub: "#645c73", empty: "#e9e6f0",
    scale: ["#f5b82e", "#ee6a2c", "#bd2a6b", "#451a70"], border: "#d9d4e4",
  },
  "github-dark": {
    bg: "#0d1117", text: "#c9d1d9", sub: "#8b949e", empty: "#161b22",
    scale: ["#0e4429", "#006d32", "#26a641", "#39d353"], border: "#30363d",
  },
  "github-light": {
    bg: "#ffffff", text: "#24292f", sub: "#57606a", empty: "#ebedf0",
    scale: ["#9be9a8", "#40c463", "#30a14e", "#216e39"], border: "#d0d7de",
  },
  "codex-light": {
    bg: "#FFFFFF", text: "#191C1F", sub: "#8E8F90", empty: "#F4F4F4",
    scale: ["#D2DDF3", "#A9C0E7", "#7398D9", "#2C67C5"], border: "#D9DEE5",
  },
  "codex-dark": {
    bg: "#191C1F", text: "#F4F4F4", sub: "#A0A4A8", empty: "#292E33",
    scale: ["#23416D", "#265494", "#2C67C5", "#7398D9"], border: "#3B424A",
  },
  "tokyo-night": {
    bg: "#1a1b27", text: "#c0caf5", sub: "#a9b1d6", empty: "#23243a",
    scale: ["#0f3d4a", "#1f6f7a", "#2db3a3", "#41dcc4"], border: "#2a2e45",
  },
  dracula: {
    bg: "#282a36", text: "#f8f8f2", sub: "#6272a4", empty: "#3a3d52",
    scale: ["#1d4d33", "#2e8a52", "#41c97a", "#50fa7b"], border: "#44475a",
  },
  nord: {
    bg: "#2e3440", text: "#eceff4", sub: "#9aa5b8", empty: "#3b4252",
    scale: ["#3b5a52", "#4f8a76", "#74b39b", "#a3be8c"], border: "#434c5e",
  },
  // Anthropic / Claude brand: coral on warm charcoal
  claude: {
    bg: "#1f1e1d", text: "#faf9f5", sub: "#b0aba1", empty: "#2d2b28",
    scale: ["#5e3a2e", "#9c5640", "#d97757", "#ee9a78"], border: "#3a3633",
  },
  "claude-light": {
    bg: "#faf9f5", text: "#1f1e1d", sub: "#6b6862", empty: "#ece7dd",
    scale: ["#f0c9b6", "#e3a184", "#d97757", "#bc5739"], border: "#e5ded2",
  },
};

// Shorthand names select the light variant when a theme family has one.
const THEME_ALIASES: Record<string, string> = {
  dark: "github-dark",
  light: "github-light",
  codex: "codex-light",
};

// Blend two #rrggbb colors (t=0 gives a, 1 gives b).
export function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (sh: number) => Math.round(((pa >> sh) & 255) * (1 - t) + ((pb >> sh) & 255) * t);
  return `#${((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1)}`;
}

// A theme's four-step scale as a continuous ramp, t in 0..1.
export function ramp(c: Theme, t: number): string {
  const x = Math.max(0, Math.min(1, t)) * (c.scale.length - 1);
  const i = Math.min(c.scale.length - 2, Math.floor(x));
  return mix(c.scale[i], c.scale[i + 1], x - i);
}

// Registry name behind an alias or an unknown name.
export const themeName = (name: string): string => {
  const own = (o: object, key: string) => Object.prototype.hasOwnProperty.call(o, key); // not "constructor"
  const key = own(THEME_ALIASES, name) ? THEME_ALIASES[name] : name;
  return own(THEMES, key) ? key : "github-dark";
};

export function resolveTheme(name?: string): Theme {
  return THEMES[themeName(name ?? "")];
}

const CELL = 11;
const GAP = 3;
const STEP = CELL + GAP;

function dateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const P = (n: number) => String(Math.round(n * 10) / 10);

export function wordmark(x: number, y: number, size: number, c: Theme, accent: string, anchor: "start" | "end" = "start"): string {
  const dot = size * 0.3, gap = size * 0.1;
  const a = textWidth("cc", { face: "display", size }), b = textWidth("map", { face: "display", size });
  const x0 = anchor === "end" ? x - (a + b + dot + gap * 2) : x;
  return (
    text(x0, y, "cc", { face: "display", size, fill: c.text }) +
    `<rect x="${P(x0 + a + gap)}" y="${P(y - size * 0.4)}" width="${P(dot)}" height="${P(dot)}" fill="${accent}"/>` +
    text(x0 + a + dot + gap * 2, y, "map", { face: "display", size, fill: c.text })
  );
}

// ---- badge frame, shared by the heatmap and city badges ---------------------
export const PAD = 16;
export const badgeWidth = (weeks: number) => PAD * 2 + weeks * STEP;

// Background and border. All text inside is outlined, so a badge looks the same
// in a browser, on GitHub and as a PNG.
export function badgeFrame(W: number, H: number, c: Theme, o: { border?: boolean; rounded?: boolean }, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="${o.rounded ? 8 : 0}" fill="${c.bg}"${o.border ? ` stroke="${c.border}"` : ""}/>
  ${body}
</svg>`;
}

// Lead figure with its unit, then the other figures; wordmark and name on the right.
export function badgeHeader(
  W: number, c: Theme, L: Strings,
  o: { user?: string; tokens: number; cost: number; partial: boolean; streak: number; metric?: "tokens" | "cost" }
): string {
  const cost = L.money(o.cost), tokens = L.fmt(o.tokens);
  const byCost = o.metric === "cost", costName = o.partial ? L.card.partialCost : L.card.cost;
  const [lead, unit] = byCost ? [cost, costName] : [tokens, L.card.tokens];
  const rest = `${byCost ? `${tokens} ${L.card.tokens}` : L.card.badgeCost(cost, o.partial)} · ${L.card.badgeStreak(o.streak)}`;
  const size = 28, room = W - PAD * 2, right = W - PAD;
  // Below about 20 weeks only the figures fit.
  const wide = room > 250;
  // Long names shrink a little, then lose their end.
  let name = wide && o.user ? `@${o.user}` : "";
  const nameRoom = room * 0.36, nameWidth = (s: string) => textWidth(s, { face: "monoBold", size: 9 });
  if (nameWidth(name) > nameRoom) {
    while (name && nameWidth(`${name}...`) > nameRoom) name = name.slice(0, -1);
    name += "...";
  }
  const left = wide ? room * 0.6 : room;
  const lw = textWidth(lead, { face: "display", size }), uw = textWidth(unit, { size: 11 });
  const k = Math.min(1, (left - 7) / (lw + uw));
  return (
    text(PAD - 1, 35, lead, { face: "display", size: size * k, fill: c.text }) +
    text(PAD - 1 + lw * k + 7, 35, unit, { size: 11 * k, fill: c.sub }) +
    text(PAD, 53, rest, { size: 11, fit: left, fill: c.sub }) +
    (wide ? wordmark(right, 28, 15, c, c.scale[3], "end") + (name ? text(right, 53, name, { face: "monoBold", size: 11, fit: nameRoom, anchor: "end", fill: c.text }) : "") : "")
  );
}

// Render a GitHub-style contribution heatmap as a standalone SVG string.
export function renderSVG(
  days: Map<string, DayStat>,
  totals: { totalTokens: number; totalCost: number; streak: number; unpricedTokens?: number },
  opts: RenderOptions = {}
): string {
  const weeks = opts.weeks ?? 26;
  const L = STRINGS[opts.lang ?? "en"];
  const metric = opts.metric ?? "tokens";
  const c = resolveTheme(opts.theme);
  const cellR = opts.rounded ? 2 : 0; // default: square corners

  // build grid ending today; columns = weeks, align so last column ends on today's weekday
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const end = new Date(today);
  // start = Sunday of (weeks-1) weeks ago
  const start = new Date(today);
  start.setDate(start.getDate() - (weeks - 1) * 7 - today.getDay());

  // gather values for scaling (nonzero)
  const vals: number[] = [];
  const cur = new Date(start);
  while (cur <= end) {
    const ds = days.get(dateKey(cur));
    const v = ds ? (metric === "cost" ? ds.cost : ds.tokens) : 0;
    if (v > 0) vals.push(v);
    cur.setDate(cur.getDate() + 1);
  }
  vals.sort((a, b) => a - b);
  // quartile thresholds
  const q = (p: number) => (vals.length ? vals[Math.min(vals.length - 1, Math.floor(p * vals.length))] : 0);
  const t1 = q(0.25), t2 = q(0.5), t3 = q(0.75);

  function level(v: number): number {
    if (v <= 0) return -1;
    if (v <= t1) return 0;
    if (v <= t2) return 1;
    if (v <= t3) return 2;
    return 3;
  }

  const header = opts.header !== false;
  const padX = header ? PAD : 0;
  const padTop = header ? 80 : 18;
  const padBottom = header ? PAD - GAP : 0;
  const W = header ? badgeWidth(weeks) : weeks * STEP - GAP;
  const H = padTop + 7 * STEP + padBottom;

  const anim = opts.anim ?? "none";
  const cells: string[] = [];
  const cur2 = new Date(start);
  let col = 0;
  let row = cur2.getDay();
  let order = 0;
  while (cur2 <= end) {
    const key = dateKey(cur2);
    const ds = days.get(key);
    const v = ds ? (metric === "cost" ? ds.cost : ds.tokens) : 0;
    const lv = level(v);
    const fill = lv < 0 ? c.empty : c.scale[lv];
    const x = padX + col * STEP;
    const y = padTop + row * STEP;
    let tip = key;
    if (ds && ds.tokens > 0) {
      const split = SOURCES.filter((s) => (ds.bySource?.[s] ?? 0) > 0).map((s) => `${s} ${L.fmt(ds.bySource[s])}`).join(" / ");
      tip = L.heat.tip(key, L.fmt(ds.tokens), L.money(ds.cost), !!ds.unpricedTokens, split, ds.sessions?.size ?? 0);
    }
    // cascade animates every cell (the grid "grows in"); wave/ember only lit cells
    const animated = anim === "cascade" ? true : anim !== "none" && lv >= 0;
    let delay = 0;
    if (anim === "wave") delay = col * 0.06;
    else if (anim === "ember") delay = (col + row) * 0.09;
    else if (anim === "cascade") delay = order * 0.012;
    const attr = animated ? ` class="g" style="animation-delay:${delay.toFixed(2)}s"` : "";
    cells.push(
      `<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="${cellR}" fill="${fill}"${attr}><title>${tip}</title></rect>`
    );
    order++;
    row++;
    if (row > 6) {
      row = 0;
      col++;
    }
    cur2.setDate(cur2.getDate() + 1);
  }

  // month labels along the top
  const monthLabels: string[] = [];
  const cur3 = new Date(start);
  let lastMonth = -1;
  let lastLabelCol = -3;
  let cc = 0;
  while (cur3 <= end) {
    if (cur3.getDay() === 0) {
      if (cur3.getMonth() !== lastMonth && cc - lastLabelCol >= 3) {
        lastMonth = cur3.getMonth();
        lastLabelCol = cc;
        const x = padX + cc * STEP;
        monthLabels.push(
          text(Math.min(x, W - textWidth(L.monthName(dateKey(cur3)), { size: 10 })), padTop - 6, L.monthName(dateKey(cur3)), { size: 10, fill: c.sub })
        );
      }
      cc++;
    }
    cur3.setDate(cur3.getDate() + 1);
  }

  const top = header
    ? badgeHeader(W, c, L, { user: opts.user, tokens: totals.totalTokens, cost: totals.totalCost, partial: !!totals.unpricedTokens, streak: totals.streak, metric })
    : "";
  return badgeFrame(W, H, c, opts, [animCss(anim), top, ...monthLabels, ...cells].filter(Boolean).join("\n  "));
}
