import { test } from "node:test";
import assert from "node:assert/strict";
import { BADGE_STYLES, badgeParams, renderBadge } from "../src/badge.js";
import { sampleData } from "../src/landing.js";

const params = (q: string) => badgeParams(new URLSearchParams(q), { border: false, rounded: false });

test("badge parameters fall back to the defaults", () => {
  assert.deepEqual(params(""), { style: "heatmap", metric: "tokens", theme: "claude", weeks: 26, anim: "none", lang: "en", border: false, rounded: false });
  const p = params("style=city&metric=cost&lang=zh-CN&weeks=999");
  assert.deepEqual([p.style, p.metric, p.lang, p.weeks], ["city", "cost", "zh", 214]);
  assert.deepEqual([params("style=x").style, params("weeks=x").weeks, params("lang=fr").lang], ["heatmap", 26, "en"]);
});

test("badge text is outlined, in the language asked for, at every width", () => {
  for (const style of BADGE_STYLES)
    for (const lang of ["en", "zh"])
      for (const weeks of [1, 12, 26, 53]) {
        const svg = renderBadge(sampleData(), params(`style=${style}&lang=${lang}&weeks=${weeks}`));
        assert.doesNotMatch(svg, /<text|NaN|Infinity|undefined/);
        assert.equal(/aria-label="[^"]*[一-鿿]/.test(svg), lang === "zh");
      }
});

test("the city badge keeps its towers inside the frame", () => {
  for (const weeks of [1, 12, 18, 26, 53, 214]) {
    const svg = renderBadge(sampleData(), params(`style=city&weeks=${weeks}`));
    const [, w, h] = svg.match(/viewBox="0 0 (\d+) (\d+)"/)!.map(Number);
    const city = svg.slice(svg.indexOf('<g transform="scale('));
    for (const [, d] of city.matchAll(/<path d="(M[^"]*)Z" fill="(?:url|#)/g)) {
      if (!/^M[\d.]+ [\d.]+L/.test(d)) continue; // glyph outlines
      for (const [, x, y] of d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)) {
        assert.ok(+x / 1.5 >= 0 && +x / 1.5 <= w, `${weeks} weeks: x ${x}`);
        assert.ok(+y / 1.5 >= 60 && +y / 1.5 <= h, `${weeks} weeks: y ${y} of ${h}`);
      }
    }
  }
});

test("animated badges stay still for readers who prefer reduced motion", () => {
  for (const q of ["anim=wave", "style=city&anim=wave"]) assert.match(renderBadge(sampleData(), params(q)), /prefers-reduced-motion:reduce/);
  assert.doesNotMatch(renderBadge(sampleData(), params("style=city")), /animation/);
});

test("long names are cut, not shrunk away", () => {
  const svg = renderBadge({ ...sampleData(), user: "a".repeat(39) }, params(""));
  assert.match(svg, /aria-label="@a+\.\.\."/);
});

test("unknown animations are off in both styles", () => {
  for (const style of BADGE_STYLES) assert.doesNotMatch(renderBadge(sampleData(), params(`style=${style}&anim=false`)), /animation/);
});

test("an empty history still renders", () => {
  const d = sampleData();
  const empty = { ...d, days: [], byModel: {}, totals: { ...d.totals, tokens: 0, cost: 0, streak: 0 } };
  for (const style of BADGE_STYLES) assert.doesNotMatch(renderBadge(empty, params(`style=${style}`)), /NaN|Infinity/);
});
