import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  loadRollup,
  saveRollup,
  mergeDays,
  recordToDayStat,
  dayStatToRecord,
  type DayRecord,
} from "../src/rollup.js";
import { scan } from "../src/parse.js";
import { emptySrc, fromSrc, type DayStat, type Source } from "../src/sources.js";

function tmp(): string {
  return mkdtempSync(join(tmpdir(), "ccmap-"));
}

function dayStat(date: string, tokens: number, sessions = 1, source: Source = "claude"): DayStat {
  const s = new Set<string>();
  for (let i = 0; i < sessions; i++) s.add(`s${i}`);
  const src = emptySrc();
  src[source] = { tokens, cost: tokens / 1000, byModel: { [`${source}-m`]: tokens } };
  return fromSrc(date, src, s);
}
function rec(date: string, tokens: number, sessions = 1, source: Source = "claude"): DayRecord {
  return dayStatToRecord(dayStat(date, tokens, sessions, source));
}

// A record in the pre-0.2.0 shape: flat fields only, no per-engine split.
function legacyRec(date: string, tokens: number, sessions = 1): DayRecord {
  return {
    date,
    tokens,
    cost: tokens / 1000,
    sessions,
    bySource: { claude: tokens, codex: 0 },
    byModel: { "claude-opus-4-8": tokens },
  };
}

test("recordToDayStat reconstructs session count", () => {
  const d = recordToDayStat(rec("2026-01-01", 100, 3));
  assert.equal(d.sessions.size, 3);
  assert.equal(d.tokens, 100);
});

test("save/load rollup round-trips", () => {
  const path = join(tmp(), "history.json");
  const m = new Map<string, DayRecord>([["2026-01-01", rec("2026-01-01", 100, 2)]]);
  saveRollup(m, path);
  const loaded = loadRollup(path);
  assert.equal(loaded.get("2026-01-01")?.tokens, 100);
  assert.equal(loaded.get("2026-01-01")?.sessions, 2);
});

test("loadRollup tolerates a missing or corrupt file", () => {
  assert.equal(loadRollup(join(tmp(), "nope.json")).size, 0);
  const path = join(tmp(), "bad.json");
  writeFileSync(path, "{not json");
  assert.equal(loadRollup(path).size, 0);
});

test("mergeDays keeps the max-token record per date", () => {
  const live = new Map<string, DayStat>([
    ["2026-01-01", dayStat("2026-01-01", 100)], // live > stored → live wins
    ["2026-01-02", dayStat("2026-01-02", 30)], // live < stored → stored wins
  ]);
  const stored = new Map<string, DayRecord>([
    ["2026-01-01", rec("2026-01-01", 50)],
    ["2026-01-02", rec("2026-01-02", 80)],
    ["2025-12-31", rec("2025-12-31", 200)], // only in stored (pruned from logs) → survives
  ]);
  const merged = mergeDays(live, stored);
  assert.equal(merged.get("2026-01-01")?.tokens, 100);
  assert.equal(merged.get("2026-01-02")?.tokens, 80);
  assert.equal(merged.get("2025-12-31")?.tokens, 200);
});

test("scan persists days and they survive after raw logs are pruned", () => {
  const logDir = tmp();
  const emptyDir = tmp();
  const rollupPath = join(tmp(), "history.json");
  const projDir = join(logDir, "proj");
  mkdirSync(projDir, { recursive: true });
  const line = JSON.stringify({
    type: "assistant",
    timestamp: "2026-01-15T10:00:00.000Z",
    sessionId: "s1",
    requestId: "r1",
    message: { id: "m1", model: "claude-sonnet-4-6", usage: { input_tokens: 100, output_tokens: 50 } },
  });
  writeFileSync(join(projDir, "session.jsonl"), line + "\n");

  // first scan sees the live log and freezes it into the rollup
  const r1 = scan({ deepseekDir: emptyDir, claudeDir: logDir, codexDir: emptyDir, grokDir: emptyDir, rollupPath });
  assert.equal(r1.totalTokens, 150);
  const date = [...r1.days.keys()][0];
  assert.ok(date);

  // logs pruned: scan an empty dir — the day must still come from the rollup
  const r2 = scan({ deepseekDir: emptyDir, claudeDir: emptyDir, codexDir: emptyDir, grokDir: emptyDir, rollupPath });
  assert.ok(r2.days.has(date), "pruned day should survive in rollup");
  assert.equal(r2.totalTokens, 150);
});

test("scan without rollupPath stays pure (no merge, no persistence)", () => {
  const emptyDir = tmp();
  const r = scan({ deepseekDir: emptyDir, claudeDir: emptyDir, codexDir: emptyDir, grokDir: emptyDir });
  assert.equal(r.totalTokens, 0);
  assert.equal(r.days.size, 0);
});

test("dayStatToRecord drops session ids to a count", () => {
  const r = dayStatToRecord(dayStat("2026-01-01", 100, 4));
  assert.equal(r.sessions, 4);
  assert.equal(r.bySource.claude, 100);
});

test("mergeDays keeps each engine's best day, not just the bigger record", () => {
  // The day Claude's transcripts were pruned but Grok's survive: a whole-record
  // max would keep the stored Claude figure and throw the live Grok away.
  const live = new Map<string, DayStat>([["2026-01-01", dayStat("2026-01-01", 30, 1, "grok")]]);
  const stored = new Map<string, DayRecord>([["2026-01-01", rec("2026-01-01", 500, 2, "claude")]]);
  const merged = mergeDays(live, stored);
  const d = merged.get("2026-01-01")!;
  assert.equal(d.bySource.claude, 500);
  assert.equal(d.bySource.grok, 30);
  assert.equal(d.tokens, 530);
  assert.equal(d.sessions.size, 2);
});

test("mergeDays splits a pre-0.2.0 record so a new engine can merge into it", () => {
  const live = new Map<string, DayStat>([["2026-01-01", dayStat("2026-01-01", 30, 1, "grok")]]);
  const stored = new Map<string, DayRecord>([["2026-01-01", legacyRec("2026-01-01", 500, 2)]]);
  const d = mergeDays(live, stored).get("2026-01-01")!;
  assert.equal(d.bySource.claude, 500);
  assert.equal(d.bySource.grok, 30);
  assert.equal(d.byModel["claude-opus-4-8"], 500);
  assert.equal(d.byModel["grok-m"], 30);
});

test("a record round-trips through save/load with its engine split intact", () => {
  const path = join(tmp(), "history.json");
  const day = fromSrc(
    "2026-01-01",
    Object.assign(emptySrc(), {
      claude: { tokens: 100, cost: 1, byModel: { "claude-opus-5": 100 } },
      grok: { tokens: 40, cost: 2, byModel: { "grok-4.6-build": 40 } },
    }),
    new Set(["a"])
  );
  saveRollup(new Map([[day.date, dayStatToRecord(day)]]), path);
  const back = recordToDayStat(loadRollup(path).get("2026-01-01")!);
  assert.equal(back.tokens, 140);
  assert.equal(back.cost, 3);
  assert.equal(back.bySource.grok, 40);
  assert.equal(back.src.claude.byModel["claude-opus-5"], 100);
});

test("Cowork sessions are counted once, and only their transcripts are read", () => {
  const line = (id: string, n: number) => JSON.stringify({ type: "assistant", timestamp: "2026-07-01T12:00:00Z", sessionId: id, requestId: id, message: { id, model: "claude-opus-4-8", usage: { input_tokens: n, output_tokens: 0 } } }) + "\n";
  const put = (dir: string, name: string, text: string) => { mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, name), text); };
  const claudeDir = tmp(), coworkDir = tmp(), none = tmp();
  put(join(claudeDir, "p"), "a.jsonl", line("a", 100));
  const home = join(coworkDir, "account", "org", "local_1");
  put(join(home, ".claude", "projects", "p"), "b.jsonl", line("b", 20) + line("a", 100));
  put(join(home, ".claude", "projects", "p", "b", "subagents"), "agent-1.jsonl", line("c", 3));
  put(home, "audit.jsonl", line("d", 5000));
  put(join(home, "outputs"), "export.jsonl", line("e", 5000));
  put(join(coworkDir, "account", "org", "agent", "local_2", ".claude", "projects", "p"), "f.jsonl", line("f", 4));
  const only = { claudeDir, codexDir: none, grokDir: none, deepseekDir: none };
  assert.equal(scan({ ...only, coworkDir }).bySource.claude, 127);
  assert.equal(scan(only).bySource.claude, 100);
  assert.equal(scan({ ...only, coworkDir: join(none, "missing") }).bySource.claude, 100);
});

test("Cowork adds to days whose Claude Code logs are gone, and stays after its own logs go", () => {
  const empty = tmp(), coworkDir = tmp(), rollupPath = join(tmp(), "history.json");
  saveRollup(new Map([["2026-07-01", rec("2026-07-01", 100)]]), rollupPath);
  const logs = join(coworkDir, "a", "o", "local_1", ".claude", "projects", "p");
  mkdirSync(logs, { recursive: true });
  writeFileSync(join(logs, "a.jsonl"), JSON.stringify({ type: "assistant", timestamp: "2026-07-01T12:00:00", requestId: "r", message: { id: "m", model: "claude-opus-4-8", usage: { input_tokens: 150 } } }));
  const o = { claudeDir: empty, codexDir: empty, grokDir: empty, deepseekDir: empty, rollupPath };
  for (const dir of [coworkDir, coworkDir, empty]) {
    const r = scan({ ...o, coworkDir: dir });
    assert.equal(r.totalTokens, 250);
    assert.equal(r.bySource.claude, 250);
    assert.deepEqual({ ...r.byModel }, { "claude-m": 100, "claude-opus-4-8": 150 });
  }
});
