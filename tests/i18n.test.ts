import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../server/src/index.js";
import { CARD_SHAPES, CARD_STYLES, renderCard } from "../src/cards.js";
import { STRINGS, parseLang, preferredLang } from "../src/i18n.js";
import { iconFile, iconLinks } from "../src/icon.js";
import { renderHome, renderMissing, renderSampleBadge, sampleData } from "../src/landing.js";
import { renderReport } from "../src/report.js";
import { TIERS, type ReportData } from "../src/stats.js";
import { FACES } from "../src/text.js";

const HAN = /[　-鿿＀-￯]/;

test("languages are read from links, headers and locale names", () => {
  assert.deepEqual(["zh", "zh-CN", "zh_CN.UTF-8", "EN-us", "zhx", "fr", "", null].map(parseLang), ["zh", "zh", "zh", "en", null, null, null, null]);
  assert.equal(preferredLang("zh-CN,zh;q=0.9,en;q=0.8"), "zh");
  assert.equal(preferredLang("en-US,en;q=0.9,zh;q=0.8"), "en");
  assert.equal(preferredLang("fr,en;q=0.3,zh;q=0.7"), "zh");
  assert.equal(preferredLang("zh;q=0,en;q=0.1"), "en");
  assert.equal(preferredLang("fr"), "en");
  assert.equal(preferredLang(undefined), "en");
});

test("Chinese counts use 万 and 亿 without a jump between them", () => {
  const f = STRINGS.zh.fmt;
  assert.deepEqual([0, 9999, 10_000, 526_000, 52_600_000, 99_990_000, 99_999_999, 1e8, 720e6, 3.18e9, 72.5e9].map(f),
    ["0", "9999", "1万", "52.6万", "5260万", "9999万", "1亿", "1亿", "7.2亿", "31.8亿", "725亿"]);
});

// A character without an outline would be printed as "?".
test("every character on a Chinese card has an outline", () => {
  const base = sampleData();
  const variants: ReportData[] = TIERS.map((t) => ({ ...base, totals: { ...base.totals, tokens: t.min + 12345 } }));
  variants.push({ ...base, totals: { ...base.totals, unpricedTokens: 5 }, byModel: Object.fromEntries(Array.from({ length: 14 }, (_, i) => [`m${i}`, 1e6])) });
  const known = new Set(Object.values(FACES).flatMap((f) => Object.keys(f.g)));
  for (const d of variants)
    for (const style of CARD_STYLES)
      for (const shape of CARD_SHAPES)
        for (const period of ["all", "30d", "2026"]) {
          const svg = renderCard(d, { style, shape, period, lang: "zh" });
          for (const [, label] of svg.matchAll(/aria-label="([^"]*)"/g))
            for (const ch of label) assert.ok(known.has(ch), `${ch} in "${label}"`);
        }
  for (const ch of "亿万天") for (const f of Object.values(FACES)) assert.ok(f.g[ch], ch);
  for (const s of [...STRINGS.zh.ranks, STRINGS.zh.card.total, STRINGS.zh.card.partialTotal]) for (const ch of s) assert.ok(FACES.monoBold.g[ch], ch);
  for (const ch of STRINGS.zh.card.receipt) assert.ok(FACES.display.g[ch], ch);
});

test("each page is in one language", () => {
  const strip = (html: string) => html.replace(/<style>[\s\S]*?<\/style>/g, "").replace(/<a class="btn" href="[^"]*" hreflang[^>]*>[^<]*<\/a>/, "");
  const o = { share: true, origin: "https://example.test" };
  const en = strip(renderReport(sampleData(), o)).replace(/<script>[\s\S]*<\/script>/, "");
  assert.doesNotMatch(en, HAN);
  assert.doesNotMatch(strip(renderHome("https://example.test", true)), HAN);
  const zh = strip(renderReport(sampleData(), { ...o, lang: "zh" })).replace(/<script>[\s\S]*<\/script>/, "");
  assert.match(zh, /<html lang="zh-CN">/);
  for (const word of [" tokens", "active day", "streak", "estimate", "Copy", "Period", "Rank"]) assert.ok(!zh.includes(word), word);
  assert.match(renderMissing("bob", "zh"), /bob 还没有发布报告/);
});

test("links keep a language only when it was asked for, previews always name it", () => {
  const o = { share: true, origin: "https://example.test", lang: "zh" as const, png: true };
  const auto = renderReport(sampleData(), o), fixed = renderReport(sampleData(), { ...o, langFixed: true });
  assert.match(auto, /href="\?period=30d"/);
  assert.match(fixed, /href="\?period=30d&amp;lang=zh"/);
  for (const html of [auto, fixed]) {
    assert.match(html, /og:image" content="https:\/\/example\.test\/u\/sample\.png\?lang=zh&amp;v=/);
    assert.match(html, /href="\?lang=en" hreflang="en"/);
  }
});

test("a chosen language survives leaving the page", () => {
  const o = { share: true, origin: "https://example.test" };
  const html = renderReport(sampleData(), { ...o, lang: "en", langFixed: true });
  assert.ok(html.includes('LANG="en",PNG=false'));
  assert.ok(html.includes('class="mark" href="/?lang=en"'));
  assert.ok(html.includes('og:url" content="https://example.test/u/sample?lang=en"'));
  assert.ok(renderReport(sampleData(), o).includes('LANG="",PNG=false'));
  assert.ok(renderHome("https://example.test", true, "zh", true).includes("trim())+'?lang=zh'"));
  assert.ok(renderHome("https://example.test", true, "zh").includes('og:url" content="https://example.test/?lang=zh"'));
  assert.ok(renderMissing("bob", "zh", true).includes('class="mark" href="/?lang=zh"'));
});

test("the Worker follows the reader's language, and a link overrides it", async () => {
  const env = { USERS: { get: async () => JSON.stringify(sampleData()), put: async () => {} } } as never;
  const get = async (path: string, accept: string) => (await worker.fetch(new Request(`https://example.test${path}`, { headers: { "accept-language": accept } }), env));
  const res = await get("/u/sample", "zh-CN");
  assert.equal(res.headers.get("vary"), "Accept-Language");
  assert.match(await res.text(), /<html lang="zh-CN">/);
  assert.match(await (await get("/u/sample?lang=en", "zh-CN")).text(), /<html lang="en">/);
  assert.match(await (await get("/", "zh-CN")).text(), /<html lang="zh-CN">/);
  // Images do not depend on the header: every reader of a shared link sees the same one.
  assert.doesNotMatch(await (await get("/u/sample.svg?card=skyline", "zh-CN")).text(), HAN);
  assert.match(await (await get("/u/sample.svg?card=skyline&lang=zh", "en")).text(), HAN);
});

test("the home page shows README code and a sample badge", () => {
  const text = (html: string) => html.replace(/<style>[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, "");
  assert.ok(text(renderHome("https://example.test", true)).includes("![my coding heatmap](https://example.test/u/YOUR_NAME.svg?style=city)"));
  assert.ok(text(renderHome("https://example.test", true, "zh")).includes("https://example.test/u/YOUR_NAME.svg?style=city&amp;lang=zh"));
  const size = renderSampleBadge(new URLSearchParams("style=city"), { border: false, rounded: false }).match(/ width="396" height="\d+"/)?.[0];
  assert.ok(size);
  assert.ok(renderHome("https://example.test", true).includes(`/sample-badge.svg?style=city"${size} `));
});

test("every icon a page links to is served, and saved reports need no server", async () => {
  const hrefs = [...iconLinks(true).matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(hrefs.length, 3);
  for (const h of hrefs) {
    const r = await worker.fetch(new Request("https://example.test" + h), {} as any);
    assert.equal(r.status, 200, h);
    assert.match(r.headers.get("content-type")!, /^image\//);
  }
  assert.equal(iconFile("/other"), null);
  assert.match(renderReport(sampleData(), {}), /<link rel="icon" href="data:image\/svg\+xml,/);
});
