/**
 * The calibration player (scripts/cw-calibrate.ts), offline, and its gated runner.
 *
 * Offline: the player replays from its seed, plays the fixtures' buying policy unchanged, counts Ultimates and the
 * countdown left as the fight records them, and keeps runs that did not finish apart from finished ones.
 *
 * Gated runner (never part of a normal run; it reads a local snapshot and writes only under .cw-data or CW_CALIBRATE_OUT):
 *   CW_CALIBRATE=<snapshot.json>          the dated wiki snapshot (never copied into the repository);
 *                                         CW_CALIBRATE=STAGE2_PACK plays the offline fixture roster instead
 *   CW_CAL_RANKS=A0-1,A2-1                ranks (default A0-1,A2-1,A4-1,A6-1,A8-1)
 *   CW_CAL_SEEDS=s0-s99                   seeds (default s0-s99)
 *   CW_CAL_POLICIES=arranged,unarranged   policies (default arranged,unarranged; also passive)
 *   CW_CAL_CODE=<dir>                     a currencywars source folder to play instead of the current code
 *                                         (for 2.0.1: its src/lib/currencywars extracted from the v2.0.1 tag)
 *   CW_CAL_LABEL=now                      the code's name in the results (default "now", or the folder's name)
 *   CW_CALIBRATE_OUT=<results.json>       results file (default .cw-data/calibration-results.json). Runs already in
 *                                         it are skipped, so a stopped batch resumes; `<out>.table.json` gets the summary.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import {
  apiOf, avLeftOf, CURRENT, keyOf, playRun, PLAYER_RULES, POLICIES, RANKS, runBatch, seedsOf, summarize, tableOf, ultimatesOf, wilson,
  type Policy, type Results, type RunApi, type RunRow,
} from "../../../scripts/cw-calibrate";
import { readPack } from "../../../scripts/cw-coverage-input";
import { battle, type RunState } from "../currencywars/run";
import { autoplay, PACK } from "./fixtures/cw/packs";
import { STAGE2_PACK } from "./fixtures/cw/roster-stage2";

describe("calibration player", () => {
  it("replays the same run from the same pack, seed, rank and policy", () => {
    for (const policy of ["arranged", "unarranged"] as const) {
      const a = playRun(CURRENT, STAGE2_PACK, "s1", "A0-1", policy);
      const b = playRun(CURRENT, STAGE2_PACK, "s1", "A0-1", policy);
      expect(JSON.stringify(b.state)).toBe(JSON.stringify(a.state));
      expect(b.row).toEqual(a.row);
      expect(a.row.phase).toBe("over");
      expect(a.row.fights.length).toBeGreaterThan(5);
    }
  }, 60_000);

  it("plays the fixtures' policy unchanged: unarranged is autoplay(), passive is autoplay(…, false)", () => {
    for (const seed of ["s2", "s3"]) {
      const fights: RunState[] = [];
      const want = autoplay(seed, "A0-1", true, (after) => fights.push(after));
      const got = playRun(CURRENT, PACK, seed, "A0-1", "unarranged");
      expect(got.row.choices).toBe(0); // No pending choice on PACK, so taking the first one changes nothing here.
      expect(JSON.stringify(got.state)).toBe(JSON.stringify(want));
      expect(got.row.fights.map((f) => f.won)).toEqual(fights.map((s) => s.last!.won));
      expect(JSON.stringify(playRun(CURRENT, PACK, seed, "A0-1", "passive").state)).toBe(JSON.stringify(autoplay(seed, "A0-1", false)));
    }
  }, 60_000);

  it("arranged differs from unarranged only by autoArrange before each fight", () => {
    const seen: string[] = [];
    const spy: RunApi = { ...CURRENT, autoArrange: (s, p) => { seen.push(`${s.plane}-${s.node}`); return CURRENT.autoArrange(s, p); } };
    const { row } = playRun(spy, STAGE2_PACK, "s4", "A0-1", "arranged");
    expect(seen.length).toBe(row.fights.length);
    const none: string[] = [];
    playRun({ ...CURRENT, autoArrange: (s) => { none.push("x"); return s; } }, STAGE2_PACK, "s4", "A0-1", "unarranged");
    expect(none).toEqual([]);
  }, 60_000);
});

describe("counting Ultimates and the countdown left", () => {
  type Report = NonNullable<RunState["last"]>;
  const tl = (events: Record<string, unknown>[], limit: number | null) => ({ units: [], events, end: 0, limit, won: true, kills: 0 }) as unknown as Report["timeline"];
  const report = (x: Record<string, unknown>) => x as unknown as Report;

  it("counts casts by a character, never Ultimate Instant, from a report with or without `combat`", () => {
    const events = [
      { t: 10, kind: "ultimate", from: "a0", text: "" },
      { t: 60, kind: "ultimate", text: "Ultimate Instant: the squad deals 200% DMG" },
      { t: 70, kind: "ultimate", from: "a2", text: "" },
      { t: 90, kind: "end", text: "" },
    ];
    expect(ultimatesOf(report({ timeline: tl(events, 150) }))).toBe(2);
    expect(ultimatesOf(report({ timeline: tl(events, 150), combat: { ultimates: 5 } }))).toBe(5);
    expect(ultimatesOf(report({ timeline: tl(events, 150), combat: { ultimates: 0 } }))).toBe(0);
  });

  it("takes penalties off the countdown left, stops at the end event, and gives null without a countdown", () => {
    const events = [{ t: 20, kind: "fall", av: 15, text: "" }, { t: 100, kind: "end", text: "" }, { t: 130, kind: "hit", av: 50, text: "" }];
    expect(avLeftOf(report({ timeline: tl(events, 150) }))).toBe(35);
    expect(avLeftOf(report({ timeline: tl([{ t: 160, kind: "end", av: 20, text: "" }], 150) }))).toBe(0);
    expect(avLeftOf(report({ timeline: tl(events, null) }))).toBeNull();
    expect(avLeftOf(report({ timeline: tl(events, 150), combat: { avLeft: 12 } }))).toBe(12);
    // A 2.0.1 report keeps the whole fight output: its penalty total also holds charges no event carries.
    expect(avLeftOf(report({ timeline: { ...tl(events, 150), end: 100, penalty: 25 } }))).toBe(25);
  });

  it("the timeline reading agrees with the fight's own counts on real fights", () => {
    let checked = 0;
    const api: RunApi = { ...CURRENT, battle: (x, p) => {
      const after = battle(x, p);
      const r = after.last!;
      const legacy = { ...r, combat: undefined };
      expect(ultimatesOf(legacy)).toBe(r.combat!.ultimates);
      expect(avLeftOf(legacy)).toBe(r.timeline!.limit === null ? null : r.combat!.avLeft);
      checked++;
      return after;
    } };
    expect(playRun(api, STAGE2_PACK, "s6", "A0-1", "arranged").row.phase).toBe("over");
    expect(checked).toBeGreaterThan(5);
  }, 60_000);
});

describe("summaries", () => {
  const row = (over: Partial<RunRow>): RunRow => ({ seed: "x", rank: "A0-1", policy: "arranged", result: null, phase: "over", plane: 0, node: 0, hp: 0, choices: 0, fights: [], ...over });

  it("keeps incomplete runs apart: they count as runs but never as completed or cleared", () => {
    const s = summarize([
      row({ seed: "a", result: "cleared", fights: [{ plane: 0, kind: "Combat", won: true, ults: 2, avLeft: 30, limit: 150 }, { plane: 0, kind: "Reward", won: true, ults: 0, avLeft: null, limit: null }] }),
      row({ seed: "b", result: "defeated", fights: [{ plane: 0, kind: "Combat", won: false, ults: 1, avLeft: 0, limit: 150 }, { plane: 0, kind: "Boss", won: false, ults: 0, avLeft: 0, limit: 180 }] }),
      row({ seed: "c", phase: "prep", fights: [] }),
    ]);
    expect([s.runs, s.completed, s.cleared]).toEqual([3, 2, 1]);
    expect(s.clearRate).toBe(0.3333);
    expect(s.fights).toMatchObject({ fights: 4, wins: 2, ultimatesPerFight: 0.75 });
    expect(s.nonReward).toMatchObject({ fights: 3, wins: 1, ultimatesPerFight: 1, avLeftPerFight: 10, limitPerFight: 160 });
    expect(s.byKind.Combat).toMatchObject({ fights: 2, winRate: 0.5, ultimatesPerFight: 1.5, avLeftPerFight: 15 });
    expect(s.byKind.Reward).toMatchObject({ fights: 1, avLeftPerFight: null });
    expect(s.byPlaneAndKind["P1 Boss"]).toMatchObject({ fights: 1, wins: 0 });
  });

  it("a run whose fight cannot start stops there, incomplete", () => {
    const stuck: RunApi = { ...CURRENT, battle: (s) => s };
    const { row: r } = playRun(stuck, STAGE2_PACK, "s0", "A0-1", "passive");
    expect(r.phase).not.toBe("over");
    expect(r.result).toBeNull();
    expect(r.fights).toEqual([]);
    expect(summarize([r])).toMatchObject({ runs: 1, completed: 0, cleared: 0 });
  });

  it("95% Wilson intervals", () => {
    const close = ([a, b]: [number, number], [c, d]: [number, number]) => { expect(a).toBeCloseTo(c, 4); expect(b).toBeCloseTo(d, 4); };
    close(wilson(50, 100), [0.4038, 0.5962]);
    close(wilson(0, 100), [0, 0.037]);
    close(wilson(100, 100), [0.963, 1]);
    close(wilson(99, 100), [0.9455, 0.9982]);
    expect(wilson(0, 0)).toEqual([0, 1]);
  });

  it("seed lists, keys, resumable batches and the table", () => {
    expect(seedsOf("s0-s3")).toEqual(["s0", "s1", "s2", "s3"]);
    expect(seedsOf("s8-11,v2")).toEqual(["s8", "s9", "s10", "s11", "v2"]);
    expect(seedsOf("tune0-tune2")).toEqual(["tune0", "tune1", "tune2"]);
    const results: Results = { format: 1, pack: { sha256: "fixture", version: "4.7", characters: 0 }, runs: {} };
    let saves = 0;
    const opts = { ranks: ["A0-1"], seeds: ["s0", "s1"], policies: ["passive"] as Policy[] };
    expect(runBatch(CURRENT, "now", PACK, results, opts, () => saves++)).toBe(2);
    expect(saves).toBe(2);
    expect(Object.keys(results.runs)).toEqual([keyOf("now", "passive", "A0-1", "s0"), keyOf("now", "passive", "A0-1", "s1")]);
    // A second call with the same runs present plays nothing: the batch resumes where it stopped.
    expect(runBatch(CURRENT, "now", PACK, results, opts, () => saves++)).toBe(0);
    expect(tableOf(results).now.passive["A0-1"]).toMatchObject({ seeds: "s0…s1 (2)", runs: 2, completed: 2 });
  }, 60_000);
});

// --------------------------------------------------------------------------------------------- the gated runner

/**
 * CW_CAL_SUMMARY=<target.json> with CW_CAL_INPUTS=<results.json>,… writes the committed summary: each results file's
 * table under its snapshot hash (STAGE2_PACK for the offline roster), with the player's rules. Only derived numbers.
 */
const SUMMARY = process.env.CW_CAL_SUMMARY;
describe.runIf(!!SUMMARY)("calibration summary (CW_CAL_SUMMARY)", () => {
  it("writes the summary of the listed results files", () => {
    const inputs = list(process.env.CW_CAL_INPUTS, []);
    if (!inputs.length) throw Error("Set CW_CAL_INPUTS to the results files");
    const rosters: Record<string, unknown> = {};
    for (const file of inputs) {
      const r = JSON.parse(readFileSync(resolve(file), "utf8")) as Results;
      rosters[r.pack.sha256] = { pack: r.pack, table: tableOf(r) };
    }
    const doc = { format: 1, about: process.env.CW_CAL_ABOUT ?? "", player: PLAYER_RULES, rosters };
    writeFileSync(resolve(SUMMARY!), JSON.stringify(doc, null, 1) + "\n");
  });
});

const SNAPSHOT = process.env.CW_CALIBRATE;
const list = (v: string | undefined, fallback: readonly string[]) => (v ? v.split(",").map((x) => x.trim()).filter(Boolean) : [...fallback]);

async function codeFrom(dir: string | undefined): Promise<{ api: RunApi; label: string }> {
  if (!dir) return { api: CURRENT, label: process.env.CW_CAL_LABEL ?? "now" };
  const root = resolve(dir);
  const run = await import(/* @vite-ignore */ pathToFileURL(resolve(root, "run.ts")).href);
  const plotArmor = await import(/* @vite-ignore */ pathToFileURL(resolve(root, "plotArmor.ts")).href);
  return { api: apiOf(run, plotArmor), label: process.env.CW_CAL_LABEL ?? basename(root) };
}

describe.runIf(!!SNAPSHOT)("calibration on a local snapshot (CW_CALIBRATE)", () => {
  it("plays the requested cohorts and writes the results and their table", async () => {
    // CW_CALIBRATE=STAGE2_PACK plays the offline roster with pages, for when no snapshot is available.
    const offline = SNAPSHOT === "STAGE2_PACK";
    const pack = offline ? STAGE2_PACK : readPack(SNAPSHOT!);
    const sha256 = offline ? "STAGE2_PACK" : createHash("sha256").update(readFileSync(SNAPSHOT!)).digest("hex");
    const outFile = resolve(process.env.CW_CALIBRATE_OUT ?? ".cw-data/calibration-results.json");
    mkdirSync(dirname(outFile), { recursive: true });
    const results: Results = existsSync(outFile) ? JSON.parse(readFileSync(outFile, "utf8")) : { format: 1, pack: { sha256, version: pack.version, characters: pack.characters.length }, runs: {} };
    if (results.pack.sha256 !== sha256) throw Error(`${outFile} holds runs on snapshot ${results.pack.sha256}, not ${sha256}: use another CW_CALIBRATE_OUT`);
    const { api, label } = await codeFrom(process.env.CW_CAL_CODE);
    const policies = list(process.env.CW_CAL_POLICIES, ["arranged", "unarranged"]) as Policy[];
    for (const p of policies) if (!POLICIES.includes(p)) throw Error(`Unknown policy ${p}`);
    const opts = { ranks: list(process.env.CW_CAL_RANKS, RANKS), seeds: seedsOf(process.env.CW_CAL_SEEDS ?? "s0-s99"), policies };
    let count = 0;
    const save = (r: Results, force = false) => {
      if (!force && ++count % 5) return;
      writeFileSync(`${outFile}.tmp`, JSON.stringify(r));
      renameSync(`${outFile}.tmp`, outFile);
    };
    const started = performance.now();
    const played = runBatch(api, label, pack, results, opts, save);
    save(results, true);
    const seconds = (performance.now() - started) / 1000;
    writeFileSync(`${outFile}.table.json`, JSON.stringify({ pack: results.pack, table: tableOf(results) }, null, 1));
    console.log(`${label}: played ${played} runs in ${seconds.toFixed(1)} s (${played ? (seconds / played).toFixed(2) : "-"} s per run) → ${outFile}`);
  }, 7_200_000);
});
