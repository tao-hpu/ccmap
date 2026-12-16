import { mix, ramp, renderSVG, resolveTheme, themeName, type Theme } from "./render.js";
import { SOURCES, type Source } from "./sources.js";
import { CARD_STYLES, citySpec, isCardStyle, renderCard, renderSkyline, type CardStyle } from "./cards.js";
import { CITY_JS } from "./city.js";
import { VOXEL_BOX, VOXEL_JS, voxels, type VoxelFills } from "./voxel.js";
import { daysToMap } from "./badge.js";
import { embedSection, SHARE_JS, studioSection, type StudioPeriod } from "./share.js";
import { FONT_CSS } from "./webfonts.js";
import { STRINGS, type Lang, type Strings } from "./i18n.js";
import { escapeXml as esc } from "./text.js";
import {
  ENGINE_LABELS, TIERS, addDays, calendar, cleanData, lastDayOf, money, rankFor, viewOf, weekday,
  type ReportData, type ReportDay, type Tier, type View,
} from "./stats.js";

export type { ReportData } from "./stats.js";

// Display order for the engines. Colours come from the active theme's scale, so
// a new engine stays coherent across every theme.
export type EngineKey = Source;
const ENGINES: { key: EngineKey; label: string }[] = SOURCES.map((key) => ({ key, label: ENGINE_LABELS[key] }));

// A theme's scale is four steps of one hue, so only its ends read as clearly
// different colours. Hand those to the engines the user actually leans on —
// biggest gets the brightest step, second gets the darkest, the rest fill in —
// and derive it once from lifetime totals so the same engine keeps the same
// colour in every chart on the page.
const SLOT_ORDER = [3, 1, 2, 0];
function enginePalette(
  src: ReportData["totals"]["bySource"],
  c: ReturnType<typeof resolveTheme>
): Record<Source, string> {
  const ranked = [...SOURCES].sort((a, b) => (src[b] ?? 0) - (src[a] ?? 0));
  const out = {} as Record<Source, string>;
  ranked.forEach((key, i) => (out[key] = c.scale[SLOT_ORDER[i] ?? 0]));
  return out;
}

export interface ReportOptions {
  theme?: string;
  origin?: string; // public base URL, for OG tags and embeds
  share?: boolean; // include the share and embed sections (hosted report only)
  weeks?: number; // heatmap span for the portrait card
  period?: string; // "all", "7d", "30d", "90d", "year" or a calendar year
  lang?: Lang;
  langFixed?: boolean; // the URL named the language: keep it in links to this page
  png?: boolean; // this server can rasterize cards
  card?: string; // share card design used for the link preview
  cacheBust?: string; // appended to og:image so X/Slack refetch a fresh card
  now?: Date;
}

export const DEFAULT_THEME = "thermal";
export const DEFAULT_CARD: CardStyle = "skyline";

// Bump when the card designs change, so platforms drop their cached image even
// for links that carry no cache-bust tag of their own.
const CARD_REV = "3";
const GITHUB = "https://github.com/tao-hpu/ccmap";
const INSTALL = "npm i -g @tao-hpu/ccmap";

export function renderSocialCard(d: ReportData, opts: ReportOptions = {}): string {
  return renderCard(d, { ...opts, style: isCardStyle(opts.card) ? opts.card : DEFAULT_CARD, shape: "wide" });
}
export function renderPortraitCard(d: ReportData, opts: ReportOptions = {}): string {
  return renderCard(d, { ...opts, style: isCardStyle(opts.card) ? opts.card : DEFAULT_CARD, shape: "portrait" });
}

// Interactive hover layer — always included (works with or without the customizer).
const TOOLTIP_JS = `
(function(){
  var tip=document.getElementById('tip');
  if(!tip)return;
  // Promote every chart <title> to a data-tip on its parent and drop the native
  // <title> (kills the slow grey browser tooltip), then drive one styled box.
  document.querySelectorAll('[data-chart] svg title').forEach(function(t){
    if(t.parentNode){t.parentNode.setAttribute('data-tip',t.textContent);t.parentNode.removeChild(t);}
  });
  var prev=null;
  function setCross(el){
    document.querySelectorAll('.crosshair').forEach(function(g){g.style.opacity=0;});
    if(el&&el.classList.contains('band')){
      var svg=el.ownerSVGElement,g=svg&&svg.querySelector('.crosshair');
      if(g){
        var cx=el.getAttribute('data-cx'),cy=el.getAttribute('data-cy');
        var ln=g.querySelector('line'),ci=g.querySelector('circle');
        ln.setAttribute('x1',cx);ln.setAttribute('x2',cx);
        ci.setAttribute('cx',cx);ci.setAttribute('cy',cy);
        g.style.opacity=1;
      }
    }
  }
  function clear(){if(prev){prev.classList.remove('cm-active');prev=null;}setCross(null);tip.classList.remove('on');}
  function move(e){
    var el=e.target.closest?e.target.closest('[data-tip]'):null;
    if(el!==prev){if(prev)prev.classList.remove('cm-active');if(el)el.classList.add('cm-active');prev=el;setCross(el);}
    if(!el){tip.classList.remove('on');return;}
    tip.textContent=el.getAttribute('data-tip');
    tip.classList.add('on');
    var pad=14,w=tip.offsetWidth,h=tip.offsetHeight,x=e.clientX+pad,y=e.clientY+pad;
    if(x+w>window.innerWidth)x=e.clientX-w-pad;
    if(y+h>window.innerHeight)y=e.clientY-h-pad;
    tip.style.left=x+'px';tip.style.top=y+'px';
  }
  document.addEventListener('mousemove',move);
  document.addEventListener('mouseleave',clear);
})();
`;

// Stacked bars, one per calendar day, one band per engine.
function dailyChart(
  L: Strings,
  tail: ReportDay[],
  palette: Record<Source, string>
): string {
  const used = ENGINES.filter((e) => tail.some((d) => (d[e.key] ?? 0) > 0));
  const stack = used.length ? used : [ENGINES[0]];
  const max = Math.max(1, ...tail.map((d) => stack.reduce((sum, e) => sum + (d[e.key] ?? 0), 0)));
  const W = 760, H = 160, pad = 8, plot = H - 12;
  const bw = (W - pad * 2) / Math.max(1, tail.length);
  const bars = tail
    .map((d, i) => {
      const x = pad + i * bw;
      const w = (bw - 2).toFixed(1);
      const split = stack.map((e) => `${e.key} ${L.fmt(d[e.key] ?? 0)}`).join(L.card.sep);
      const title = `<title>${L.dayTip(d.date, L.fmt(d.tokens), L.money(d.cost), !!d.unpricedTokens)}${L.card.sep}${split}</title>`;
      let y = H - 4;
      let r = "";
      // bottom-up, so the first engine in ENGINES caps the bar
      for (const e of [...stack].reverse()) {
        const h = ((d[e.key] ?? 0) / max) * plot;
        if (h <= 0.3) continue;
        y -= h;
        r += `<rect class="bar" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w}" height="${h.toFixed(1)}" fill="${palette[e.key]}">${title}</rect>`;
      }
      return r;
    })
    .join("");
  const legend = `<div class="legend">${stack
    .map((e) => `<span><i style="background:${palette[e.key]}"></i>${e.label}</span>`)
    .join("")}</div>`;
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" preserveAspectRatio="none" style="display:block">${bars}</svg>${legend}`;
}

// Donut chart for a small set of proportions. parts: [label, value, color].
// Only chart engines the user actually ran — an always-present 0% slice reads
// as a broken chart rather than an unused tool.
function engineParts(
  src: ReportData["totals"]["bySource"],
  palette: Record<Source, string>
): [string, number, string][] {
  const used = ENGINES.filter((e) => (src[e.key] ?? 0) > 0);
  const shown = used.length ? used : [ENGINES[0]];
  return shown.map((e) => [e.label, src[e.key] ?? 0, palette[e.key]]);
}

function engineSplitLabel(L: Strings, src: ReportData["totals"]["bySource"]): string {
  const used = ENGINES.filter((e) => (src[e.key] ?? 0) > 0).map((e) => e.label);
  return used.length > 1 && L.report.vs ? used.join(L.report.vs) : L.report.split;
}

function sharePercent(value: number, total: number): string {
  const pct = (value / total) * 100;
  // Keep small, nonzero shares distinct from unused engines and full circles.
  if (pct > 0 && pct < 0.1) return "<0.1%";
  if (pct > 99.9 && pct < 100) return ">99.9%";
  return `${Number(pct.toFixed(1))}%`;
}

function donut(L: Strings, parts: [string, number, string][], c: ReturnType<typeof resolveTheme>): string {
  const total = parts.reduce((s, p) => s + p[1], 0) || 1;
  const D = 200, cx = D / 2, cy = D / 2, r = 78, sw = 30;
  const point = (fraction: number): string => {
    const angle = fraction * 2 * Math.PI - Math.PI / 2;
    return `${cx + r * Math.cos(angle)} ${cy + r * Math.sin(angle)}`;
  };
  let off = 0;
  const rings = parts
    .map(([label, v, color]) => {
      if (v <= 0) return "";
      const title = `<title>${esc(label)}: ${esc(sharePercent(v, total))} · ${L.fmt(v)}</title>`;
      const style = `class="arc" fill="none" stroke="${color}" stroke-width="${sw}"`;
      // A full circle needs its own shape: an SVG arc with identical endpoints is empty.
      if (v === total) return `<circle ${style} cx="${cx}" cy="${cy}" r="${r}">${title}</circle>`;
      const start = point(off / total);
      off += v;
      const end = point(off === total ? 0 : off / total);
      // Open arcs avoid the tiny wrapped dash at a closed circle's seam, which can
      // produce spikes when the browser strokes a very short segment.
      return `<path ${style} stroke-linecap="butt" d="M ${start} A ${r} ${r} 0 ${v / total > 0.5 ? 1 : 0} 1 ${end}">${title}</path>`;
    })
    .join("");
  const top = parts.slice().sort((a, b) => b[1] - a[1])[0];
  const topPct = sharePercent(top[1], total);
  const legend = parts
    .map(([label, v, color]) => `<span><i style="background:${color}"></i>${esc(label)} · ${esc(sharePercent(v, total))} · ${L.fmt(v)}</span>`)
    .join("");
  return `<div class="donut"><svg viewBox="0 0 ${D} ${D}" width="${D}" height="${D}" style="max-width:100%">${rings}<text x="${cx}" y="${cy - 4}" text-anchor="middle" font-size="26" font-weight="800" fill="${c.text}">${esc(topPct)}</text><text x="${cx}" y="${cy + 20}" text-anchor="middle" font-size="14" fill="${c.sub}">${esc(top[0])}</text></svg><div class="donut-legend">${legend}</div></div>`;
}

// Cumulative token total over the whole window — an area/line trajectory.
function cumulativeArea(L: Strings, days: ReportDay[], c: ReturnType<typeof resolveTheme>): string {
  if (!days.length) return "";
  let acc = 0;
  const pts = days.map((d) => { acc += d.tokens; return { date: d.date, c: acc, day: d.tokens }; });
  const max = pts[pts.length - 1].c || 1;
  const W = 760, H = 150, padB = 2, padT = 8, plot = H - padB - padT, n = pts.length;
  const X = (i: number) => (n <= 1 ? 0 : (i / (n - 1)) * (W - 2)) + 1;
  const Y = (v: number) => padT + (1 - v / max) * plot;
  let line = "M" + X(0).toFixed(1) + "," + Y(pts[0].c).toFixed(1);
  for (let i = 1; i < n; i++) line += " L" + X(i).toFixed(1) + "," + Y(pts[i].c).toFixed(1);
  const area = line + " L" + X(n - 1).toFixed(1) + "," + (H - padB) + " L" + X(0).toFixed(1) + "," + (H - padB) + " Z";
  const labels: string[] = [];
  let lastM = "", lastX = -1e9;
  pts.forEach((p, i) => {
    const m = p.date.slice(0, 7);
    const x = X(i);
    if (m !== lastM && x - lastX >= W / 7 && x < W - 40) { lastM = m; lastX = x; labels.push(`<span style="left:${((x / W) * 100).toFixed(1)}%">${L.monthName(p.date)}</span>`); }
    else if (m !== lastM) lastM = m;
  });
  // A crosshair (dashed guide line + marker dot) that JS snaps to the hovered day.
  const crosshair = `<g class="crosshair"><line x1="0" y1="${padT}" x2="0" y2="${(H - padB).toFixed(1)}"/><circle cx="0" cy="0" r="4.5"/></g>`;
  // Invisible full-height hit bands (one per day) so the whole curve is hoverable.
  const bandW = (W - 2) / Math.max(1, n);
  const bands = pts
    .map((p, i) => {
      const bx = Math.max(0, X(i) - bandW / 2);
      const tip = L.report.runningTip(p.date, L.fmt(p.c), p.day > 0 ? L.fmt(p.day) : "");
      return `<rect class="band" data-cx="${X(i).toFixed(1)}" data-cy="${Y(p.c).toFixed(1)}" x="${bx.toFixed(1)}" y="${padT}" width="${bandW.toFixed(1)}" height="${(plot).toFixed(1)}" fill="transparent" pointer-events="all"><title>${tip}</title></rect>`;
    })
    .join("");
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block"><path d="${area}" fill="${c.scale[2]}" opacity="0.16" pointer-events="none"/><path d="${line}" fill="none" stroke="${c.scale[3]}" stroke-width="2" pointer-events="none"/><circle cx="${X(n - 1).toFixed(1)}" cy="${Y(pts[n - 1].c).toFixed(1)}" r="3.5" fill="${c.scale[3]}" pointer-events="none"/>${crosshair}${bands}</svg><div class="ticks" aria-hidden="true">${labels.join("")}</div>`;
}


// Which models ran when: one row per model, one column per week, shaded by the
// model's share of that week. Needs per-day model counts, which older clients
// do not send.
function modelEras(L: Strings, days: ReportDay[], c: ReturnType<typeof resolveTheme>): string {
  const withModels = days.filter((d) => d.models && d.tokens > 0);
  if (withModels.length < 8) return "";
  const last = days[days.length - 1].date;
  const first = withModels[0].date;
  const start = addDays(first, -weekday(first));
  const weeks: { date: string; total: number; by: Record<string, number> }[] = [];
  for (let k = start; k <= last; k = addDays(k, 7)) weeks.push({ date: k, total: 0, by: {} });
  const shown = weeks.slice(-53);
  const index = new Map(shown.map((w) => [w.date, w]));
  const totals: Record<string, number> = {};
  for (const d of withModels) {
    const w = index.get(addDays(d.date, -weekday(d.date)));
    if (!w) continue;
    for (const [m, n] of Object.entries(d.models!)) {
      w.by[m] = (w.by[m] ?? 0) + n;
      w.total += n;
      totals[m] = (totals[m] ?? 0) + n;
    }
  }
  const firstWeek = (m: string) => shown.findIndex((w) => w.by[m]);
  const models = Object.entries(totals).sort((a, b) => b[1] - a[1]).slice(0, 10).map((e) => e[0])
    .sort((a, b) => firstWeek(a) - firstWeek(b));
  if (models.length < 2) return "";
  const empty = mix(c.bg, c.sub, 0.12);
  const rows = models.map((m) => {
    const cells = shown.map((w) => {
      const share = w.total ? (w.by[m] ?? 0) / w.total : 0;
      const fill = share < 0.005 ? empty : ramp(c, Math.sqrt(share));
      const tip = share ? ` data-tip="${esc(L.report.eraTip(m, L.shortDate(w.date), sharePercent(w.by[m], w.total), L.fmt(w.by[m])))}"` : "";
      return `<i style="background:${fill}"${tip}></i>`;
    }).join("");
    return `<div class="era"><span title="${esc(m)}">${esc(m)}</span><div style="grid-template-columns:repeat(${shown.length},minmax(0,1fr))">${cells}</div></div>`;
  }).join("");
  let prev = "", lastCol = -9;
  const axis = shown.map((w, i) => {
    const name = L.monthName(w.date);
    if (name === prev) return "";
    prev = name;
    if (i - lastCol < Math.max(4, shown.length / 7)) return "";
    lastCol = i;
    return `<b style="grid-column:${i + 1}/span 4">${name}</b>`;
  }).join("");
  return `<section><h2>${L.report.eras}</h2><p class="lead">${L.report.erasLead}</p>
    <div class="eras">${rows}<div class="era axis"><span></span><div style="grid-template-columns:repeat(${shown.length},minmax(0,1fr))">${axis}</div></div></div></section>`;
}

function weekdayBars(L: Strings, days: ReportDay[], c: ReturnType<typeof resolveTheme>): string {
  const names = L.report.weekdays;
  const sum = names.map(() => 0), active = names.map(() => 0);
  for (const d of days) {
    const i = (weekday(d.date) + 6) % 7;
    sum[i] += d.tokens;
    if (d.tokens > 0) active[i]++;
  }
  const avg = sum.map((v, i) => (active[i] ? v / active[i] : 0));
  const max = Math.max(1, ...avg);
  return `<div class="week">${names.map((n, i) => `<div data-tip="${L.report.weekdayTip(n, L.fmt(avg[i]), active[i])}"><em>${avg[i] ? L.fmt(avg[i]) : ""}</em><i style="height:${((avg[i] / max) * 150).toFixed(0)}px;background:${avg[i] === max ? c.scale[2] : mix(c.bg, c.scale[2], 0.45)}"></i><span>${n}</span></div>`).join("")}</div>`;
}

function modelBars(L: Strings, v: View): string {
  if (!v.byModel) return "";
  const items = Object.entries(v.byModel).filter((m) => m[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 10);
  if (!items.length) return "";
  const top = items[0][1];
  return `<section><h2>${L.report.models}</h2><div class="models">${items.map(([m, n]) =>
    `<div class="model" data-tip="${esc(L.report.modelTip(m, n.toLocaleString("en-US")))}"><span>${esc(m)}</span><div><i style="width:${Math.max(0.4, (n / top) * 100).toFixed(1)}%"></i></div><b>${L.fmt(n)}</b><em>${esc(sharePercent(n, v.tokens || 1))}</em></div>`).join("")}</div></section>`;
}

const lum = (h: string) => { const n = parseInt(h.slice(1), 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255); };
const isLight = (c: Theme) => parseInt(c.bg.slice(1, 3), 16) > 128;
const accentOf = (c: Theme, light: boolean) => (light ? c.scale[2] : c.scale[3]);
const inkOn = (color: string) => (lum(color) > 140 ? "#14101c" : "#ffffff");

const rankFills = (c: Theme): VoxelFills => ({ X: c.scale[2], o: c.scale[1], "#": c.sub });
// Dark themes shade toward their coldest colour, light ones toward the text.
const rankShadow = (c: Theme, light: boolean) => (light ? c.text : mix(c.scale[0], c.bg, 0.3));

function rankIcon(t: Tier, fills: VoxelFills, shadow: string, size: number): string {
  return `<svg viewBox="${VOXEL_BOX}" width="${size}" height="${size}" aria-hidden="true">${voxels(t.sprite, fills, shadow)}</svg>`;
}

function rankParts(L: Strings, tokens: number, c: Theme, light: boolean): { now: string; ladder: string } {
  const { idx, tier, next } = rankFor(tokens), R = L.report;
  const line = next
    ? R.next(L.fmt(next.min - tokens), L.ranks[idx + 1])
    : R.top(L.fmt(tier.min));
  const fills = rankFills(c), shadow = rankShadow(c, light);
  // On the highlighted tile the icon takes the tile's text colour.
  const accent = accentOf(c, light), onAccent = inkOn(accent);
  const solid = { X: onAccent, o: mix(onAccent, c.scale[1], 0.45), "#": onAccent };
  const now = `<div class="rank-now">${rankIcon(tier, fills, shadow, 132)}<div><h2>${R.rank(L.ranks[idx])}</h2><p class="lead">${line}</p></div></div>`;
  const ladder = `<ol class="ladder">${TIERS.map((t, i) =>
    `<li class="${i === idx ? "cur" : i < idx ? "done" : ""}"${i === idx ? ' aria-current="true"' : ""}>${i === idx ? rankIcon(t, solid, accent, 56) : rankIcon(t, fills, shadow, 56)}<b>${L.ranks[i]}</b><span>${i ? L.fmt(t.min) : "0"}</span></li>`).join("")}</ol>`;
  return { now, ladder };
}

function periodsOf(L: Strings, d: ReportData, current: string, now?: Date): StudioPeriod[] {
  const years = [...new Set(d.days.filter((x) => x.tokens > 0).map((x) => x.date.slice(0, 4)))].sort().reverse();
  const offered = ["all", ...years, "90d", "30d", "7d"];
  if (!offered.includes(current)) offered.splice(1, 0, current); // reached by URL: "year", or a year without activity
  return offered.map((value) => {
    const v = viewOf(d, value, now);
    return { value, label: L.report.option(value), text: L.share.text(L.fmt(v.tokens), v) };
  });
}

// Light/dark counterpart of a theme, for the header switch.
const COUNTERPART: Record<string, string> = {
  thermal: "thermal-light", "thermal-light": "thermal", claude: "claude-light", "claude-light": "claude",
  codex: "codex-dark", "codex-light": "codex-dark", "codex-dark": "codex-light",
  "github-dark": "github-light", "github-light": "github-dark", dark: "light", light: "dark",
};

export function pageStyle(theme: string): string {
  const c = resolveTheme(theme);
  const light = isLight(c);
  // Buttons need 4.5:1 text: pick the label colour per theme.
  const accent = accentOf(c, light);
  return `${FONT_CSS}
  :root{color-scheme:${light ? "light" : "dark"};--bg:${c.bg};--fg:${c.text};--sub:${light ? mix(c.sub, c.text, 0.35) : c.sub};--raise:${c.empty};--line:${c.border};--accent:${accent};--on-accent:${inkOn(accent)};--hot:${c.scale[2]}}
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:var(--fg);font:400 16px/1.55 'CM Text','PingFang SC','Microsoft YaHei','Noto Sans SC',system-ui,sans-serif;-webkit-font-smoothing:antialiased}
  .wrap{max-width:1120px;margin:0 auto;padding:0 28px 72px}
  a{color:inherit} a:focus-visible,button:focus-visible,select:focus-visible,summary:focus-visible,input:focus-visible,input:focus-visible+span{outline:2px solid var(--accent);outline-offset:2px}
  h1,h2,.num{font-family:'CM Display','PingFang SC','Microsoft YaHei','Noto Sans SC',system-ui,sans-serif;font-weight:800;letter-spacing:-.01em}
  h2{font-size:26px;line-height:1.2;margin:0 0 18px}
  .lead{color:var(--sub);margin:-10px 0 22px;max-width:65ch}
  section{margin-top:76px}
  header{display:flex;align-items:center;gap:24px;min-height:72px}
  .mark{font:800 22px/1 'CM Display','PingFang SC','Microsoft YaHei','Noto Sans SC',system-ui,sans-serif;text-decoration:none;margin-right:auto;white-space:nowrap}
  .mark i{display:inline-block;width:.3em;height:.3em;margin:0 .09em .16em;background:var(--accent)}
  .btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 18px;border:1px solid var(--line);background:transparent;color:var(--fg);font:600 15px/1 'CM Text','PingFang SC','Microsoft YaHei','Noto Sans SC',system-ui,sans-serif;text-decoration:none;white-space:nowrap;cursor:pointer;transition:border-color .15s,background .15s}
  .btn:hover{border-color:var(--fg)} .btn:active{transform:translateY(1px)} .btn[hidden]{display:none}
  .btn.primary{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}
  .btn svg{width:16px;height:16px;fill:currentColor}
  code,pre{font:500 13px/1.5 'CM Mono',ui-monospace,Menlo,monospace}
  pre{margin:0;padding:12px 14px;background:var(--bg);border:1px solid var(--line);overflow-x:auto;scrollbar-width:thin}
  select{min-height:40px;background:var(--bg);color:var(--fg);border:1px solid var(--line);border-radius:0;padding:0 10px;font:500 15px 'CM Text','PingFang SC','Microsoft YaHei','Noto Sans SC',system-ui,sans-serif}
  footer{display:flex;flex-wrap:wrap;gap:8px 24px;margin-top:88px;padding-top:24px;border-top:1px solid var(--line);color:var(--sub);font-size:14px}
  @media(max-width:720px){.wrap{padding:0 18px 56px}section{margin-top:56px}h2{font-size:22px}}
  @media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}`;
}

export const wordmark = (href = GITHUB) => `<a class="mark" href="${href}" aria-label="ccmap">cc<i></i>map</a>`;

export function installBox(L: Strings, id = "cta-cmd"): string {
  return `<div class="install"><code id="${id}">${INSTALL}</code><button onclick="copy('${id}',this)">${L.js.copy}</button></div>`;
}
export const INSTALL_CSS = `.install{display:inline-flex;max-width:100%;border:1px solid var(--line);background:var(--bg)}
  .install code{padding:12px 16px;overflow-x:auto;white-space:nowrap}
  .install button{border:0;border-left:1px solid var(--line);background:none;color:var(--accent);font:600 14px 'CM Text','PingFang SC','Microsoft YaHei','Noto Sans SC',system-ui,sans-serif;padding:0 16px;cursor:pointer}`;

const REPORT_CSS = `${INSTALL_CSS}
  nav{display:flex;gap:20px;font-size:15px;font-weight:600}
  nav a{color:var(--sub);text-decoration:none;padding:6px 0;border-bottom:2px solid transparent;white-space:nowrap}
  nav a:hover{color:var(--fg)} nav a[aria-current]{color:var(--fg);border-color:var(--accent)}
  .hero{padding-top:36px}
  .hero h1{font:600 18px/1.3 'CM Text','PingFang SC','Microsoft YaHei','Noto Sans SC',system-ui,sans-serif;margin:0 0 8px}
  .total{display:flex;align-items:baseline;flex-wrap:wrap;gap:0 18px}
  .total .num{font-size:clamp(72px,15vw,168px);line-height:.95;letter-spacing:-.03em}
  .total span{font-size:22px;color:var(--sub)}
  .city{margin:-8px -10px 0} .city svg{display:block;width:100%;height:auto}
  .city canvas{display:block;width:100%;cursor:grab;touch-action:pan-y pinch-zoom;-webkit-user-select:none;user-select:none} .city canvas.held{cursor:grabbing} .city canvas:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
  .city-bar{display:flex;align-items:center;justify-content:flex-end;gap:14px;margin:6px 10px 18px;font-size:14px;color:var(--sub)}
  .tw.cm-active{filter:brightness(1.35)}
  .facts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:28px 24px;margin:12px 0 0}
  .facts div{min-width:0} .facts dd{margin:0;font:800 28px/1.15 'CM Display','PingFang SC','Microsoft YaHei','Noto Sans SC',system-ui,sans-serif;letter-spacing:-.01em} .facts dt{color:var(--sub);font-size:14px;margin-top:4px}
  .facts div{display:flex;flex-direction:column-reverse;justify-content:flex-end}
  .scroll{overflow-x:auto;scrollbar-width:thin} .scroll svg{display:block;min-width:720px;width:100%;height:auto}
  .heat svg rect.cm-active{stroke:var(--fg);stroke-width:1.4px;paint-order:stroke}
  .two{display:grid;grid-template-columns:3fr 2fr;gap:56px} .two>*{min-width:0}
  .bar.cm-active{filter:brightness(1.25)}
  .arc{transition:stroke-width .12s ease} .arc.cm-active{stroke-width:38}
  .donut{display:flex;align-items:center;gap:28px;flex-wrap:wrap}
  .donut svg text{font-family:'CM Display','PingFang SC','Microsoft YaHei','Noto Sans SC',system-ui,sans-serif}
  .donut-legend,.legend{display:flex;flex-wrap:wrap;gap:8px 20px;font-size:14px;color:var(--sub)}
  .donut-legend{flex-direction:column}
  .donut-legend span,.legend span{display:flex;align-items:center;gap:8px}
  .donut-legend i,.legend i{width:12px;height:12px;flex:none} .legend{margin-top:12px}
  .crosshair{opacity:0} .crosshair line{stroke:var(--sub);stroke-dasharray:3 3} .crosshair circle{fill:var(--accent);stroke:var(--bg);stroke-width:2}
  .week{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px;align-items:end}
  .week div{display:flex;flex-direction:column;justify-content:flex-end;gap:6px;height:210px;font-size:14px;color:var(--sub);text-align:center}
  .week i{display:block} .week em{font:500 12px 'CM Mono',monospace} .week .cm-active{color:var(--fg)}
  .eras{display:grid;gap:3px}
  .era{display:grid;grid-template-columns:190px minmax(0,1fr);gap:16px;align-items:center}
  .era>span{font:500 13px 'CM Mono',monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .era>div{display:grid;gap:2px} .era i{height:22px} .era i.cm-active{outline:2px solid var(--fg)}
  .era.axis b{font-weight:400;font-size:13px;color:var(--sub)}
  .models{display:grid;gap:10px}
  .model{display:grid;grid-template-columns:190px minmax(0,1fr) 72px 56px;gap:16px;align-items:center;font-size:14px}
  .model span{font:500 13px 'CM Mono',monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .model i{display:block;height:14px;background:var(--hot)} .model.cm-active i{filter:brightness(1.2)}
  .model b,.model em{text-align:right;font:500 13px 'CM Mono',monospace} .model em{color:var(--sub)}
  .ladder{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:2px}
  .ladder li{display:flex;flex-direction:column;align-items:flex-start;gap:8px;padding:16px 12px;background:var(--raise);font-size:13px;line-height:1.25}
  .ladder b{font-weight:600} .ladder span{color:var(--sub);font:500 12px 'CM Mono',monospace;margin-top:auto}
  .ladder li:not(.cur):not(.done) svg{filter:grayscale(1);opacity:.4} .ladder li:not(.cur):not(.done) b{color:var(--sub)}
  .ladder .cur{background:var(--accent);color:var(--on-accent)} .ladder .cur span{color:inherit}
  .hero-top{display:flex;align-items:center;justify-content:space-between;gap:20px 40px} .hero-top>:first-child{min-width:0} @media(max-width:900px){.hero-top{flex-wrap:wrap}} .hero .ladder{margin-top:44px}
  .rank-now{display:flex;align-items:center;gap:16px} .rank-now>div{max-width:230px} .rank-now h2{font-size:21px;margin:0 0 6px} .rank-now .lead{margin:0;font-size:15px;line-height:1.4} .rank-now svg{flex:none;-webkit-user-select:none;user-select:none;margin-left:-12px} .ladder svg{margin:-6px 0 -2px -7px}
  .studio-grid{display:grid;grid-template-columns:minmax(0,3fr) minmax(300px,2fr);gap:36px;align-items:start}
  .stage{display:flex;align-items:center;justify-content:center;background:var(--raise);padding:24px;min-height:380px}
  .stage img{display:block;width:100%;aspect-ratio:1200/630} .stage img[data-shape=portrait]{width:min(100%,400px);aspect-ratio:3/4}
  .panel{display:grid;grid-template-columns:minmax(0,1fr);gap:20px;min-width:0} fieldset{border:0;margin:0;padding:0;min-width:0} legend,.field{font-size:14px;font-weight:600;padding:0} legend{margin-bottom:8px}
  .seg{display:flex} .seg label{flex:1;margin-left:-1px} .seg label:first-child{margin-left:0}
  .seg input{position:absolute;opacity:0} .seg span{display:flex;align-items:center;justify-content:center;min-height:44px;border:1px solid var(--line);font-size:15px;font-weight:600;cursor:pointer}
  .seg input:checked+span{background:var(--fg);border-color:var(--fg);color:var(--bg)}
  .pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px} .field{display:grid;gap:8px} .field select{width:100%}
  .actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px} .actions .btn{padding:0 8px} .actions .btn[hidden]+.btn:last-child,.actions #card-share:not([hidden])~#weibo{grid-column:1/-1}
  .snip{min-width:0}
  .ticks{position:relative;height:20px;margin-top:4px;font-size:13px;color:var(--sub)} .ticks span{position:absolute}
  .snip-h{display:flex;align-items:center;gap:12px;font-size:14px;color:var(--sub);margin-bottom:8px} .snip-h span{flex:1}
  .snip-h button{border:0;background:none;color:var(--accent);font:600 14px 'CM Text','PingFang SC','Microsoft YaHei','Noto Sans SC',system-ui,sans-serif;cursor:pointer;padding:6px 0}
  .embed{margin-top:36px;border-top:1px solid var(--line);border-bottom:1px solid var(--line)} .embed summary{cursor:pointer;padding:18px 0;font-weight:600} .embed .snip{margin:20px 0}
  .ctl{display:flex;flex-wrap:wrap;gap:12px 22px;margin:8px 0 20px;font-size:14px} .ctl label{display:flex;align-items:center;gap:8px} .preview{display:block;max-width:100%}
  .cta{display:flex;flex-wrap:wrap;gap:24px 48px;align-items:center;justify-content:space-between;background:var(--raise);padding:36px}
  .cta h2{margin:0 0 6px} .cta p{margin:0;color:var(--sub);max-width:52ch}
  .tip{position:fixed;z-index:10;pointer-events:none;background:var(--fg);color:var(--bg);padding:7px 10px;font-size:13px;line-height:1.4;opacity:0;max-width:300px} .tip.on{opacity:1}
  @media(max-width:900px){.two,.studio-grid{grid-template-columns:minmax(0,1fr)}.ladder{grid-template-columns:repeat(4,minmax(0,1fr))}.stage{min-height:0}}
  @media(max-width:720px){
    header{flex-wrap:wrap;gap:8px 16px;padding:14px 0} nav{order:3;width:100%;overflow-x:auto;gap:18px}
    .facts{grid-template-columns:repeat(2,minmax(0,1fr))} .facts dd{font-size:23px}
    .era{grid-template-columns:104px minmax(0,1fr);gap:8px} .era>div{gap:1px} .era>span,.model span{font-size:11px}
    .model{grid-template-columns:104px minmax(0,1fr) 54px;gap:10px} .model em{display:none}
    .stage{padding:12px} .cta{padding:24px}
  }`;

export function renderReport(input: ReportData, opts: ReportOptions = {}): string {
  const d = cleanData(input, opts.now);
  const theme = opts.theme ?? DEFAULT_THEME;
  const c = resolveTheme(theme);
  const lang = opts.lang ?? "en", L = STRINGS[lang], R = L.report;
  const user = d.user ?? "anon";
  const v = viewOf(d, opts.period, opts.now);
  const card = isCardStyle(opts.card) ? opts.card : DEFAULT_CARD;
  const palette = enginePalette(d.totals.bySource, c);
  const periods = periodsOf(L, d, v.period, opts.now);

  // Query string for this page with some parameters swapped; defaults omitted.
  const query = (o: { theme?: string; period?: string; card?: string; lang?: Lang; v?: string }) => {
    const q = new URLSearchParams();
    const t = o.theme ?? theme, p = o.period ?? v.period, k = o.card ?? card;
    if (k !== DEFAULT_CARD) q.set("card", k);
    if (t !== DEFAULT_THEME) q.set("theme", t);
    if (p !== "all") q.set("period", p);
    if (o.lang) q.set("lang", o.lang);
    if (o.v) q.set("v", o.v);
    const s = q.toString(); // `size` needs Node 18.16
    return s ? `?${s}` : "";
  };

  const heat = renderSVG(daysToMap(d), { totalTokens: d.totals.tokens, totalCost: d.totals.cost, streak: d.totals.streak }, { theme, lang, weeks: 53, header: false });

  const longest = Math.max(v.streak, viewOf(d, "all", opts.now).longest); // stored days can be cut short
  const last = lastDayOf(d.days, opts.now);
  const month = calendar(d.days, addDays(last, -29), last);
  const facts: [string, string][] = [
    [R.cost(money(v.cost), !!v.unpricedTokens), L.money(v.cost)],
    [L.card.current, L.days(v.streak)],
    [L.card.longest, L.days(longest)],
    [L.card.active, String(v.activeDays)],
    [R.perDay, L.fmt(v.activeDays ? v.tokens / v.activeDays : 0)],
    ...(v.peak ? [[R.busiest(L.shortDate(v.peak.date)), L.fmt(v.peak.tokens)] as [string, string]] : []),
    ...(v.sessions ? [[R.sessions, v.sessions.toLocaleString("en-US")] as [string, string]] : []),
    ...(v.change !== null ? [[R.change(v.days.length), `${v.change >= 0 ? "+" : "-"}${Math.abs(v.change).toFixed(0)}%`] as [string, string]] : []),
  ];

  const rank = rankParts(L, d.totals.tokens, c, isLight(c));
  const pageUrl = `${opts.origin}/u/${encodeURIComponent(user)}`;
  // A language the reader asked for stays in every link. One taken from the browser
  // stays out of links within the site, and Chinese is named in links that leave
  // it, because preview crawlers state no preference and would get English.
  const inside = opts.langFixed ? lang : undefined, outside = lang === "en" ? inside : lang;
  // X and most chat apps need a raster image; the Node server rasterizes it.
  const image = `${pageUrl}.png${query({ lang: outside, v: opts.cacheBust || CARD_REV })}`;
  const title = L.title(user, L.fmt(v.tokens), v);
  const desc = R.desc(L.money(v.cost), v);
  const og = !opts.origin ? "" : `<meta property="og:type" content="website">
<meta property="og:url" content="${esc(pageUrl + query({ lang: outside }))}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta name="twitter:card" content="${opts.png ? "summary_large_image" : "summary"}">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">${!opts.png ? "" : `
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(title)}">
<meta name="twitter:image" content="${esc(image)}">`}`;

  const other = COUNTERPART[theme];
  const controls = !opts.share ? "" : `<nav aria-label="${R.navPeriod}">${periods.map((p) => `<a href="${esc(query({ period: p.value, lang: inside }) || "?")}"${p.value === v.period ? ' aria-current="page"' : ""}>${p.label}</a>`).join("")}</nav>${
    other ? `<a class="btn" href="${esc(query({ theme: other, lang: inside }) || "?")}">${parseInt(c.bg.slice(1, 3), 16) > 128 ? R.dark : R.light}</a>` : ""}<a class="btn" href="${esc(query({ lang: L.other.lang }))}" hreflang="${L.other.lang}" lang="${L.other.lang}">${L.other.label}</a>`;

  return `<!doctype html><html lang="${L.locale}"><head>
<meta charset="utf-8"><link rel="icon" href="data:,"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(R.pageTitle(user))}</title>
<meta name="description" content="${esc(desc)}">
${og}
<style>${pageStyle(theme)}
${REPORT_CSS}</style></head><body><div class="wrap">
  <header>${wordmark(opts.share ? (inside ? `/?lang=${inside}` : "/") : GITHUB)}${controls}</header>
  <main>
  <div class="hero">
    <div class="hero-top"><div><h1>@${esc(user)}</h1>
    <div class="total"><div class="num">${L.fmt(v.tokens)}</div><span>${R.total(L.period(v.period))}</span></div></div>
    ${rank.now}</div>
    <div class="city" data-chart>${renderSkyline(d, { theme, lang, period: v.period, now: opts.now })}</div>
    <dl class="facts">${facts.map(([k, n]) => `<div><dt>${k}</dt><dd>${n}</dd></div>`).join("")}</dl>
    ${v.unpricedTokens ? `<p class="lead" style="margin:20px 0 0">${R.unpriced(L.fmt(v.unpricedTokens))}</p>` : ""}
    ${rank.ladder}
  </div>

  ${opts.share ? studioSection({ theme: themeName(theme), style: card, period: v.period, periods, lang, L, esc }) : ""}

  <section><h2>${R.year}</h2><div class="scroll heat" data-chart>${heat}</div>${opts.share ? embedSection(L) : ""}</section>

  ${modelEras(L, calendar(d.days, v.from, v.to), c)}
  ${modelBars(L, v)}

  <section class="two">
    <div><h2>${R.last30}</h2><div data-chart>${dailyChart(L, month, palette)}</div></div>
    <div><h2>${engineSplitLabel(L, v.bySource)}</h2><div data-chart>${donut(L, engineParts(v.bySource, palette), c)}</div></div>
  </section>

  <section class="two">
    <div><h2>${R.running}</h2><div data-chart>${cumulativeArea(L, v.days, c)}</div></div>
    <div><h2>${R.weekday}</h2>${weekdayBars(L, v.days, c)}</div>
  </section>

  ${opts.share ? `<section class="cta"><div><h2>${R.ctaTitle}</h2><p>${R.cta}</p></div>${installBox(L)}</section>` : ""}
  </main>
  <div id="tip" class="tip" role="status"></div>
  <footer><a href="${GITHUB}">GitHub</a><a href="https://www.npmjs.com/package/@tao-hpu/ccmap">npm</a>${opts.origin ? `<a href="${esc(pageUrl)}.svg${lang === "zh" ? "?lang=zh" : ""}">${R.badge}</a>` : ""}<span>${R.disclaimer}</span></footer>
</div>
<script>const T=${js(L.js)};${opts.share ? `const BASE=${js(opts.origin || "https://YOUR-CCMAP-HOST")},USER=${js(user)},LANG=${js(outside ?? "")},PNG=${!!opts.png};${SHARE_JS}` : ""}const CITY=${js(citySpec(d, { theme, lang, period: v.period, now: opts.now }))};${CITY_JS}const RANK=${js({ rows: rankFor(d.totals.tokens).tier.sprite, fills: rankFills(c), shadow: rankShadow(c, isLight(c)) })};${VOXEL_JS}${TOOLTIP_JS}</script>
</body></html>`;
}

// JSON that is safe inside an inline <script>.
function js(v: unknown): string {
  return JSON.stringify(v).replace(/</g, "\\u003c");
}
