import { badgeParams, renderBadge } from "./badge.js";
import { iconLinks } from "./icon.js";
import { SOURCES } from "./sources.js";
import { CARD_STYLES, CARD_SHAPES, isCardStyle, renderCard, type CardShape } from "./cards.js";
import { DEFAULT_THEME, INSTALL_CSS, installBox, pageStyle, wordmark } from "./report.js";
import { addDays, lastDayOf, type ReportData, type ReportDay } from "./stats.js";
import { STRINGS, parseLang, type Lang, type Strings } from "./i18n.js";
import { escapeXml as esc } from "./text.js";

// Home page and "no such report" page, shared by the Node server and the Worker.

// Card options from a query string. Unknown values fall back to the defaults.
export function cardParams(q: URLSearchParams) {
  const card = q.get("card"), shape = q.get("shape"), weeks = Number(q.get("weeks"));
  return {
    style: isCardStyle(card) ? card : CARD_STYLES[0],
    shape: ((CARD_SHAPES as readonly (string | null)[]).includes(shape) ? shape : "wide") as CardShape,
    theme: q.get("theme") || DEFAULT_THEME,
    period: q.get("period") || "all",
    lang: parseLang(q.get("lang")) ?? "en",
    weeks: weeks === 26 || weeks === 53 ? weeks : undefined,
  };
}

// Invented usage for the home page, so it never shows a real person's numbers.
export function sampleData(now = new Date()): ReportData {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const last = lastDayOf([], now), days: ReportDay[] = [], byModel: Record<string, number> = {};
  for (let i = 299; i >= 0; i--) {
    const date = addDays(last, -i), weekend = [0, 6].includes(new Date(date + "T00:00:00Z").getUTCDay());
    const growth = 0.25 + 0.75 * ((300 - i) / 300);
    if (rnd() < (weekend ? 0.45 : 0.06)) continue;
    const tokens = Math.round(growth * (weekend ? 0.4 : 1) * (4e6 + 22e6 * rnd() ** 2.4 + (rnd() > 0.96 ? 40e6 : 0)));
    const claude = Math.round(tokens * (0.55 + 0.3 * rnd())), codex = tokens - claude;
    const models = { [i > 120 ? "claude-sonnet-5" : "claude-opus-5-5"]: claude, [i > 170 ? "gpt-5.5" : "gpt-6.2-sol"]: codex };
    for (const [m, n] of Object.entries(models)) byModel[m] = (byModel[m] ?? 0) + n;
    days.push({ date, tokens, cost: tokens * 0.9e-6, claude, codex, sessions: 2 + Math.floor(rnd() * 9), models });
  }
  let streak = 0;
  for (let k = last; days.some((d) => d.date === k); k = addDays(k, -1)) streak++;
  const sum = (f: (d: ReportDay) => number) => days.reduce((s, d) => s + f(d), 0);
  return {
    user: "sample", byModel, days,
    totals: { tokens: sum((d) => d.tokens), cost: sum((d) => d.cost), streak, bySource: Object.fromEntries(SOURCES.map((s) => [s, sum((d) => d[s] ?? 0)])) },
  };
}

export function renderSampleCard(q: URLSearchParams, origin: string): string {
  return renderCard(sampleData(), { ...cardParams(q), origin, published: false });
}

const COPY_JS = `function copy(id,b){function say(t){b.textContent=t;setTimeout(function(){b.textContent=T.copy},1600)}if(!navigator.clipboard)return say(T.copyFailed);navigator.clipboard.writeText(document.getElementById(id).textContent).then(function(){say(T.copied)},function(){say(T.copyFailed)})}`;
const form = (H: Strings["home"], q: string) => `<form class="find" onsubmit="location.href='/u/'+encodeURIComponent(this.name.value.trim())+'${q}';return false"><label for="name">${H.find}</label><div><input id="name" name="name" placeholder="${H.username}" required pattern="[A-Za-z0-9_\\-]{1,39}" autocapitalize="none" autocomplete="off" spellcheck="false"><button class="btn">${H.open}</button></div></form>`;

// The badge the README code on the home page produces, drawn from the sample data.
export function renderSampleBadge(q: URLSearchParams, frame: { border: boolean; rounded: boolean }): string {
  return renderBadge(sampleData(), badgeParams(q, frame));
}

// README code for a name typed on the page. It stays YOUR_NAME until the whole name is valid.
const embed = (L: Strings, origin: string, lang: Lang) => {
  const H = L.home, S = L.share, tail = `.svg?style=city${lang === "en" ? "" : `&amp;lang=${lang}`}`, url = `${esc(origin)}/u/<span class="who">YOUR_NAME</span>${tail}`;
  const size = renderSampleBadge(new URLSearchParams("style=city"), { border: false, rounded: false }).match(/ width="\d+" height="\d+"/)?.[0] ?? "";
  const snippet = (id: string, label: string, code: string) =>
    `<div class="snip"><div class="snip-h"><span>${label}</span><button onclick="copy('${id}',this)">${S.copy}</button></div><pre><code id="${id}">${code}</code></pre></div>`;
  return `<section id="embed"><h2>${H.embed}</h2><p class="lead">${H.embedLead("<code>ccmap push --user &lt;name&gt;</code>")}</p>
<div class="embed"><img src="/sample-badge.svg?style=city${lang === "en" ? "" : `&amp;lang=${lang}`}"${size} alt="${H.embedAlt}">
<div><div class="find"><label for="who">${H.embedName}</label><div><input id="who" placeholder="${H.username}" pattern="[A-Za-z0-9_\\-]{1,39}" autocapitalize="none" autocomplete="off" spellcheck="false" oninput="who(this)"></div></div>
${snippet("e-md", S.markdown, `![my coding heatmap](${url})`)}
${snippet("e-url", S.imageUrl, url)}</div></div></section>`;
};
const WHO_JS = `function who(i){var v=i.value&&i.checkValidity()?i.value:'YOUR_NAME';document.querySelectorAll('.who').forEach(function(e){e.textContent=v})}`;

const CSS = `${INSTALL_CSS}
  .hero{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:56px;align-items:center;padding:48px 0 0}
  .hero h1{font-size:clamp(38px,5vw,60px);line-height:1.04;letter-spacing:-.025em;margin:0 0 20px}
  .hero p{font-size:18px;color:var(--sub);margin:0 0 28px;max-width:44ch}
  img{display:block;width:100%;height:auto}
  figure{margin:0} figcaption{color:var(--sub);font-size:14px;margin-top:10px}
  .cards{display:grid;grid-template-columns:minmax(0,56fr) minmax(0,49fr);gap:20px;align-items:start} .cards>div{display:grid;gap:20px}
  .steps{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:14px 32px;margin:0} .steps dt code{color:var(--accent);font-size:15px} .steps dd{margin:0;color:var(--sub)}
  .two{display:grid;grid-template-columns:3fr 2fr;gap:56px}
  .two p{color:var(--sub);max-width:60ch;margin:0 0 14px}
  .find label{display:block;font-weight:600;margin-bottom:8px} .find div{display:flex}
  .find input{flex:1;min-width:0;min-height:44px;padding:0 14px;border:1px solid var(--line);border-right:0;border-radius:0;background:var(--bg);color:var(--fg);font:500 16px 'CM Text',system-ui,sans-serif} .find input::placeholder{color:var(--sub);opacity:1}
  .embed{display:grid;grid-template-columns:minmax(0,396px) minmax(0,1fr);gap:48px;align-items:start;margin-top:28px} .embed>div{display:grid;gap:22px;min-width:0} .embed .find{max-width:420px} .embed .find input{border-right:1px solid var(--line)} .embed .find input:invalid{border-color:#e5484d}
  .snip{min-width:0} .snip-h{display:flex;align-items:center;gap:12px;font-size:14px;color:var(--sub);margin-bottom:8px} .snip-h span{flex:1} .snip-h button{border:0;background:none;color:var(--accent);font:600 14px 'CM Text',system-ui,sans-serif;cursor:pointer;padding:6px 0}
  @media(max-width:860px){.hero,.two,.cards,.embed{grid-template-columns:minmax(0,1fr);gap:36px}.hero{padding-top:20px}.cards{gap:24px}.steps{grid-template-columns:minmax(0,1fr);gap:4px}.steps dd{margin-bottom:14px}}`;

// `q`: "?lang=.." when the reader asked for a language, so links keep it.
function page(L: Strings, q: string, title: string, desc: string, head: string, body: string): string {
  return `<!doctype html><html lang="${L.locale}"><head><meta charset="utf-8">${iconLinks(true)}<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><meta name="description" content="${desc}">${head}
<style>${pageStyle(DEFAULT_THEME)}${CSS}</style></head><body><div class="wrap">
<header>${wordmark(`/${q}`)}<a class="btn" href="?lang=${L.other.lang}" hreflang="${L.other.lang}" lang="${L.other.lang}">${L.other.label}</a><a class="btn" href="https://github.com/tao-hpu/ccmap">GitHub</a></header>
${body}
<footer><a href="${L.home.docsUrl}">${L.home.docs}</a><a href="https://www.npmjs.com/package/@tao-hpu/ccmap">npm</a><span>${L.home.license}</span></footer>
</div><script>const T=${JSON.stringify(L.js)};${COPY_JS}${WHO_JS}</script></body></html>`;
}

// `png`: whether this backend can rasterize (the Worker cannot).
export function renderHome(origin: string, png: boolean, lang: Lang = "en", fixed = false): string {
  const L = STRINGS[lang], H = L.home, keep = fixed ? `?lang=${lang}` : "", q = lang === "en" ? "" : `&amp;lang=${lang}`;
  const image = `${esc(origin)}/sample.png${q && `?lang=${lang}`}`;
  const og = `<meta property="og:title" content="${H.title}"><meta property="og:description" content="${H.desc}"><meta property="og:url" content="${esc(origin)}/${lang === "en" ? keep : `?lang=${lang}`}">${
    png ? `<meta property="og:image" content="${image}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${image}">` : ""}`;
  return page(L, keep, H.title, H.desc, og, `<main>
<div class="hero"><div><h1>${H.h1}</h1><p>${H.lead}</p>${installBox(L)}</div>
<figure><img src="/sample.svg?card=skyline${q}" width="1200" height="630" alt="${H.skylineAlt}"></figure></div>
<section><h2>${H.more}</h2><div class="cards">
<div><figure><img src="/sample.svg?card=mosaic${q}" width="1200" height="630" alt="${H.mosaicAlt}"><figcaption>${H.mosaic}</figcaption></figure>
<figure><img src="/sample.svg?card=skyline&amp;theme=thermal-light&amp;period=30d${q}" width="1200" height="630" alt="${H.lightAlt}"><figcaption>${H.light}</figcaption></figure></div>
<figure><img src="/sample.svg?card=receipt&amp;shape=portrait${q}" width="1080" height="1440" alt="${H.receiptAlt}"><figcaption>${H.receipt}</figcaption></figure>
</div><p class="lead" style="margin:20px 0 0">${H.sample}</p></section>
<section><h2>${H.commands}</h2><dl class="steps">
<dt><code>ccmap scan</code></dt><dd>${H.scan}</dd>
<dt><code>ccmap card</code></dt><dd>${H.card}</dd>
<dt><code>ccmap push</code></dt><dd>${H.push}</dd></dl></section>
${embed(L, origin, lang)}
<section class="two"><div><h2>${H.privacy}</h2><p>${H.privacyPush}</p><p>${H.privacyRest}</p></div>${form(H, keep)}</section></main>`);
}

export function renderMissing(user: string, lang: Lang = "en", fixed = false): string {
  const L = STRINGS[lang], H = L.home, keep = fixed ? `?lang=${lang}` : "";
  return page(L, keep, H.missingTitle, H.missingDesc, '<meta name="robots" content="noindex">', `<main><section><h2>${H.missing(esc(user))}</h2><p class="lead">${H.missingHint(`<code>ccmap push --user ${esc(user)}</code>`)}</p>${installBox(L)}</section><section style="max-width:420px">${form(H, keep)}</section></main>`);
}
