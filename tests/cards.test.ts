import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import worker from "../server/src/index.js";
import { CARD_SHAPES, CARD_SIZE, CARD_STYLES, citySpec, renderCard, renderSkyline } from "../src/cards.js";
import { CITY_JS } from "../src/city.js";
import { sampleData } from "../src/landing.js";
import { svgToPng } from "../src/raster.js";
import { renderReport } from "../src/report.js";
import { addDays, cleanData, longestStreak, parsePeriod, viewOf, type ReportData, type ReportDay } from "../src/stats.js";
import { textWidth } from "../src/text.js";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const NOW = new Date("2026-12-16T04:00:00Z");
const day = (date: string, tokens: number): ReportDay => ({ date, tokens, cost: tokens / 1e6, claude: tokens });
const data = (days: ReportDay[], user = "alice"): ReportData => {
  const tokens = days.reduce((s, d) => s + d.tokens, 0);
  return { user, days, totals: { tokens, cost: tokens / 1e6, streak: 1, bySource: { claude: tokens } } };
};

test("every card draws its text as outlines and rasterizes at the right size", async () => {
  for (const style of CARD_STYLES)
    for (const shape of CARD_SHAPES) {
      const svg = renderCard(sampleData(), { style, shape, now: NOW });
      assert.doesNotMatch(svg, /<text|font-family|<image|NaN|undefined/, `${style} ${shape}`);
      const png = Buffer.from(await svgToPng(svg, CARD_SIZE[shape][0]));
      assert.equal(png.subarray(1, 4).toString(), "PNG");
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], CARD_SIZE[shape]);
    }
});

test("cards and reports survive empty, single-day and malformed data", () => {
  const malformed = {
    user: "x",
    totals: { tokens: "<b>", cost: null, streak: "1", bySource: {} },
    byModel: { "</script><img>": 4 },
    days: [null, { date: "<img>", tokens: 1 }, { date: "2026-02-31", tokens: 1 }, { date: "9999-01-01", tokens: 1 }, { date: "2026-12-16", tokens: "900", cost: "x" }],
  } as unknown as ReportData;
  assert.deepEqual(cleanData(malformed, NOW).days.map((d) => [d.date, d.tokens, d.cost]), [["2026-12-16", 900, 0]]);
  for (const d of [data([]), data([day("2026-12-16", 1234)]), malformed]) {
    for (const style of CARD_STYLES)
      for (const shape of CARD_SHAPES) assert.doesNotMatch(renderCard(d, { style, shape, now: NOW }), /NaN|Infinity|undefined|<img>/);
    assert.doesNotMatch(renderReport(d, { share: true, origin: "https://example.test", now: NOW }).replace(/base64,[^)]*/g, ""), /NaN|Infinity|<img>/);
  }
});

test("a theme named like an object property falls back", () => {
  for (const theme of ["constructor", "toString", "nope"]) assert.match(renderCard(data([day("2026-12-16", 5)]), { theme, now: NOW }), /^<svg/);
});

test("Chinese shows yuan, English dollars, and every card says what ccmap is", () => {
  const d = { ...data([day("2026-12-16", 5e6)]), totals: { ...data([day("2026-12-16", 5e6)]).totals, cost: 1000 } };
  const page = (lang: "en" | "zh") => renderReport(d, { share: true, origin: "https://example.test", now: NOW, lang });
  assert.match(page("zh"), /¥6,700<\/dd>/);
  assert.match(page("zh"), /折合 \$1,000/);
  assert.match(page("en"), /\$1,000<\/dd>/);
  assert.doesNotMatch(page("en"), /¥\d/);
  // Rank comes before the share studio.
  assert.ok(page("zh").indexOf('class="rank-now"') < page("zh").indexOf('class="facts"'));
});

test("periods cover calendar days and compare with the period before", () => {
  assert.equal(parsePeriod(undefined), "all");
  assert.equal(parsePeriod("week"), "7d");
  assert.equal(parsePeriod("2026"), "2026");
  assert.equal(parsePeriod("3x"), null);
  assert.equal(parsePeriod("2099"), null);

  const d = data([day("2026-12-03", 100), day("2026-12-10", 50), day("2026-12-16", 150)]);
  const week = viewOf(d, "7d", NOW);
  assert.deepEqual([week.from, week.to, week.days.length, week.activeDays], ["2026-12-10", "2026-12-16", 7, 2]);
  assert.equal(week.tokens, 200);
  assert.equal(week.change, 100);
});

test("the longest streak stops at a missing day", () => {
  const run = (start: string, n: number) => Array.from({ length: n }, (_, i) => day(addDays(start, i), 1));
  assert.equal(longestStreak([...run("2026-02-27", 4), ...run("2026-03-04", 2)]), 4);
  assert.equal(longestStreak([]), 0);
});

test("letter widths follow the font size", () => {
  assert.ok(textWidth("72.5B", { face: "display", size: 100 }) > 0);
  assert.equal(textWidth("ab", { size: 20 }), 2 * textWidth("ab", { size: 10 }));
});

test("the Worker serves cards, the home page and a not-found page", async () => {
  const d = sampleData();
  const env = { USERS: { get: async (k: string) => (k === "user:sample" ? JSON.stringify(d) : null), put: async () => {} } } as never;
  const get = (path: string) => worker.fetch(new Request("https://example.test" + path), env);
  for (const path of ["/u/sample.svg?card=mosaic&shape=portrait", "/sample.svg?card=receipt"]) {
    const r = await get(path);
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-type") ?? "", /^image\/svg/);
    assert.doesNotMatch(await r.text(), /<text/);
  }
  assert.match(await (await get("/")).text(), /ccmap card/);
  const missing = await get("/u/nobody");
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get("cache-control"), "no-store");
  assert.match(await missing.text(), /ccmap push --user nobody/);
});

test("ccmap card writes a file and rejects unknown options", () => {
  const home = mkdtempSync(join(tmpdir(), "ccmap-card-"));
  const run = (...args: string[]) =>
    spawnSync(process.execPath, [join(ROOT, "node_modules/tsx/dist/cli.mjs"), join(ROOT, "src/cli.ts"), "card", ...args], {
      cwd: home, encoding: "utf8", env: { ...process.env, HOME: home, USERPROFILE: home, DSH_HOME: join(home, ".dsh") },
    });
  assert.equal(run("--style", "receipt", "--out", "r.svg").status, 0);
  assert.match(readFileSync(join(home, "r.svg"), "utf8"), /^<svg/);
  assert.equal(run().status, 0);
  assert.ok(readdirSync(home).includes("ccmap-skyline.png"));
  assert.equal(run("--style", "receipt", "--period", "2099").status, 1);
  assert.equal(run("--style", "nope").status, 1);
  assert.equal(run("--period", "3x").status, 1);
});

test("badges escape what a name's owner uploaded", async () => {
  const d: any = sampleData();
  d.totals.streak = "<script>alert(1)</script>";
  const env = { USERS: { get: async () => JSON.stringify(d), put: async () => {} } } as never;
  const svg = await (await worker.fetch(new Request("https://example.test/u/sample.svg"), env)).text();
  assert.doesNotMatch(svg, /<script/);
});

test("the share panel follows the page's period and theme", () => {
  const html = renderReport(sampleData(), { share: true, origin: "https://example.test", period: "year", theme: "dark" });
  assert.match(html, /<option value="year"[^>]* selected>365 days/);
  assert.match(html, /<option selected>github-dark/);
});

test("a saved default theme does not override the report's own default", () => {
  const home = mkdtempSync(join(tmpdir(), "ccmap-theme-"));
  mkdirSync(join(home, ".ccmap"));
  writeFileSync(join(home, ".ccmap", "config.json"), JSON.stringify({ theme: "claude" }));
  const run = (...args: string[]) => {
    const r = spawnSync(process.execPath, [join(ROOT, "node_modules/tsx/dist/cli.mjs"), join(ROOT, "src/cli.ts"), ...args, "--out", "r.html"], {
      cwd: home, encoding: "utf8", env: { ...process.env, HOME: home, USERPROFILE: home, DSH_HOME: join(home, ".dsh") },
    });
    assert.equal(r.status, 0, r.stderr);
    return readFileSync(join(home, "r.html"), "utf8");
  };
  assert.match(run("report"), /--bg:#0c0a14/);
  assert.match(run("report", "--theme", "claude"), /--bg:#1f1e1d/);
});

test("the turning city has the towers of the still one, in the same order", () => {
  const d = data([day("2026-11-02", 400), day("2026-12-10", 100), day("2026-12-12", 1600), day("2026-12-15", 900)]);
  const opts = { period: "30d", now: NOW };
  const spec = citySpec(d, opts);
  const titles = [...renderSkyline(d, opts).matchAll(/<title>(\w+ \d+, \d+):/g)].map((m) => m[1]);
  // The last cell is the period's last day, so every cell has a date.
  const last = viewOf(d, "30d", NOW).to;
  const dates = spec.cells.flatMap((c, i) => (c[2] > 0 ? [addDays(last, i - spec.cells.length + 1)] : []));
  assert.deepEqual(dates, ["2026-11-02", "2026-12-10", "2026-12-12", "2026-12-15"]);
  assert.deepEqual(titles, ["Nov 2, 2026", "Dec 10, 2026", "Dec 12, 2026", "Dec 15, 2026"]);
  assert.deepEqual(spec.cells.filter((c) => c[2] > 0).map((c) => [c[2], c[3]]), [[0.5, 1], [0.25, 0], [1, 0], [0.75, 0]]);
  assert.equal(spec.cells[spec.peak![0] * 7 + spec.peak![1]][2], 1);
  assert.equal(citySpec(data([]), { now: NOW }).peak, null);
});

test("the turning city's script parses and ships with the report", () => {
  assert.doesNotThrow(() => new Function(CITY_JS));
  const html = renderReport(sampleData());
  assert.match(html, /const CITY=\{"weeks":/);
  assert.match(html, /aria-label="Daily tokens as a skyline/); // still there without scripts
});
