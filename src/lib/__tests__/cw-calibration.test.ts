/**
 * The calibration player (scripts/cw-calibrate.ts), offline, and its gated runner.
 *
 * Offline: the player replays from its seed, counts only what the game accepted, starts fights only from preparation
 * with nothing pending, counts Ultimates and the countdown left as the fight records them, and keeps runs that did not
 * finish apart from finished ones.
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
  apiOf, avLeftOf, CURRENT, keyOf, mergeResults, playFrom, playRun, PLAYER_RULES, POLICIES, prepareWith, RANKS, runBatch, seedsOf, summarize, tableOf,
  ultimatesOf, handlingOf, wilson, type Policy, type Results, type RunApi, type RunRow,
} from "../../../scripts/cw-calibrate";
import { readPack } from "../../../scripts/cw-coverage-input";
import { battle, openOre, type RunState } from "../currencywars/run";
import type { CwPack } from "../currencywars/sim";
import { at47, autoplay, P47, PACK, prepare } from "./fixtures/cw/packs";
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

  it("passive buys nothing: it is the fixtures' autoplay(…, false)", () => {
    for (const seed of ["s2", "s3"]) expect(JSON.stringify(playRun(CURRENT, PACK, seed, "A0-1", "passive").state)).toBe(JSON.stringify(autoplay(seed, "A0-1", false)));
  }, 60_000);

  it("arranged fights the board autoArrange made; unarranged never calls it", () => {
    let arranged: RunState | null = null, fights = 0;
    const spy: RunApi = {
      ...CURRENT,
      autoArrange: (s, p) => (arranged = CURRENT.autoArrange(s, p)),
      battle: (s, p) => { expect(s).toBe(arranged); fights++; return CURRENT.battle(s, p); },
    };
    expect(playRun(spy, STAGE2_PACK, "s4", "A0-1", "arranged").row.fights.length).toBe(fights);
    expect(fights).toBeGreaterThan(5);
    const none: string[] = [];
    playRun({ ...CURRENT, autoArrange: (s) => { none.push("x"); return s; } }, STAGE2_PACK, "s4", "A0-1", "unarranged");
    expect(none).toEqual([]);
  }, 60_000);

  it("starts every fight from preparation with nothing pending, and finishes the run (whole runs, both rosters)", () => {
    for (const [pack, seeds] of [[STAGE2_PACK, ["s0", "s1", "s2", "s3"]], [P47, ["s0", "s1", "s2"]]] as const) for (const seed of seeds) for (const policy of ["arranged", "unarranged"] as const) {
      const seen: string[] = [];
      const spy: RunApi = { ...CURRENT, battle: (s, p) => { seen.push(`${s.phase}:${s.choices?.length ?? 0}`); return CURRENT.battle(s, p); } };
      const { row } = playRun(spy, pack, seed, "A0-1", policy);
      expect(row.phase).toBe("over");
      expect(new Set(seen)).toEqual(new Set(["prep:0"]));
    }
  }, 120_000);
});

// Regressions from the review of the first version: each failed in it, and each holds the fixtures' prepare() up
// against the calibration player, as the fixture stays as it is for the cohorts it pins.
describe("the buying policy counts what the game accepted", () => {
  const GEAR = ["Folding Knife", "Roller Skates"];

  it("a starting wrench at the front of the bag no longer stops equipment from being handed out", () => {
    const s = at47(["Kafka", "Welt"], { gold: 0, bag: ["Precision Disassembly Wrench", ...GEAR] });
    expect(prepare(s, P47).bag).toEqual(s.bag); // The fixtures' policy: the wrench is refused, and nothing else is tried.
    const out = prepareWith(CURRENT, s, P47);
    expect(out.bag).toEqual(["Precision Disassembly Wrench"]);
    expect([...out.on].flatMap((u) => u?.items ?? []).length).toBeGreaterThan(0);
    // The wrench is kept, not used: it would take equipment off again.
    expect(handlingOf(CURRENT, "Precision Disassembly Wrench")).toBe("keep");
    expect(handlingOf(CURRENT, "Disassembly Wrench")).toBe("keep");
  });

  it("an ore that pays only equipment is opened and its equipment kept", () => {
    const states = Array.from({ length: 200 }, (_, k) => at47([], { seed: `ore${k}`, gold: 0, bag: ["Prismatic Crystal Ore"] }));
    const s = states.find((x) => { const n = openOre(x, P47, 0); return n.tick !== x.tick && n.bag.length >= x.bag.length && n.gold === x.gold; });
    expect(s).toBeDefined();
    const opened = openOre(s!, P47, 0);
    expect(prepare(s!, P47).bag).toEqual(s!.bag); // The fixtures' policy throws such an opening away.
    const out = prepareWith(CURRENT, s!, P47);
    expect(out.stats.oresOpened).toBe((s!.stats.oresOpened ?? 0) + 1);
    expect(out.bag).toEqual(opened.bag);
    expect(out.bag.some((x) => /Crystal Ore/.test(x))).toBe(false);
  });

  it("a refused Experience purchase ends the buying (Struggle Protocol at 6 HP), and Struggle Protocol buys down to it", () => {
    let calls = 0;
    const counted: RunApi = { ...CURRENT, buyXp: (x, p) => { if (++calls > 50) throw Error("Experience bought in a loop"); return CURRENT.buyXp(x, p); } };
    const struggle = (hp: number) => at47(["Kafka"], { level: 3, gold: 50, hp, shop: [], strategies: [{ name: "Struggle Protocol" } as never] });
    const stuck = prepareWith(counted, struggle(6), P47);
    expect([stuck.level, stuck.hp, calls]).toEqual([3, 6, 1]);
    calls = 0;
    const paid = prepareWith(counted, struggle(30), P47);
    expect(paid.hp).toBeLessThanOrEqual(6);
    expect(paid.hp).toBeGreaterThan(0);
    expect(paid.gold).toBe(50);
    expect(calls).toBeLessThan(50);
  });

  it("Experience is bought with the pack, so Promotion Quota works", () => {
    const seen: unknown[] = [];
    const spy: RunApi = { ...CURRENT, buyXp: (x, p) => { seen.push(p); return CURRENT.buyXp(x, p); } };
    const s = at47(["Kafka"], { level: 3, gold: 20, strategies: [{ name: "Promotion Quota" } as never] });
    const out = prepareWith(spy, s, P47);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((p) => p === P47)).toBe(true);
    expect(out.log.some((l) => l.startsWith("Promotion Quota:"))).toBe(true);
  });

  it("the 4-gold reserve is checked against the full price of a 2-star offer", () => {
    const cost = P47.characters.find((c) => c.name === "Welt")!.cost;
    const offer = (gold: number) => at47(["Kafka"], { gold, shop: [{ name: "Welt", cost, stars: 2 }] });
    const short = prepareWith(CURRENT, offer(3 * cost + 3), P47);
    expect(short.gold).toBe(3 * cost + 3);
    expect(short.shop[0]).not.toBeNull();
    const enough = prepareWith(CURRENT, offer(3 * cost + 4), P47);
    expect(enough.gold).toBe(4);
    expect([...enough.on, ...enough.off, ...enough.bench].some((u) => u?.name === "Welt" && u.stars === 2)).toBe(true);
  });

  /** Plays from a prepared state up to its first fight, then ends the run there. */
  const toFirstFight = (pack: CwPack, s: RunState) => {
    const seen: RunState[] = [];
    const spy: RunApi = { ...CURRENT, battle: (x) => { seen.push(x); return { ...x, phase: "over" }; } };
    return { ...playFrom(spy, pack, s, "unarranged"), seen };
  };

  it("a Good Fortune Token's choice, opened while preparing, is taken before the fight", () => {
    const adv = P47.equipment!.advanced;
    expect(adv.length).toBeGreaterThanOrEqual(2);
    const TP: CwPack = { ...P47, equipment: { ...P47.equipment!, advanced: adv.map((a, i) => (i < 2 ? { ...a, users: [...a.users, "Kafka"] } : a)) } };
    const s = at47(["Kafka"], { gold: 0, bag: ["Good Fortune Token"] });
    expect(prepareWith(CURRENT, s, TP).choices).toHaveLength(1); // Preparing opens it, after the choice loop ran.
    const { state, seen, choices } = toFirstFight(TP, s);
    expect(choices).toBe(1);
    expect(seen).toHaveLength(1);
    expect([seen[0].phase, seen[0].choices?.length ?? 0]).toEqual(["prep", 0]);
    expect(state.on[0]!.items).toContain(adv[0].name);
  });

  it("an Imagenae Plot Armor used while preparing is resolved before the fight", () => {
    const s = at47(["Sparxie", "Evanescia"], { gold: 0, bag: ["Phantasmoon: Plot Armor"] });
    expect(prepareWith(CURRENT, s, P47).phase).toBe("plotArmor");
    const { state, seen } = toFirstFight(P47, s);
    expect(seen).toHaveLength(1);
    expect(seen[0].phase).toBe("prep");
    expect(state.bag).not.toContain("Phantasmoon: Plot Armor");
    expect(state.plotArmor?.holders.some((h) => h.uid === 500)).toBe(true);
  });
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

  it("Boss against Combat by plane: over all runs, and only over the runs that reached that plane's Boss", () => {
    const f = (plane: number, kind: string, won: boolean) => ({ plane, kind, won, ults: 0, avLeft: 0, limit: 150 });
    const s = summarize([
      // Reaches the Plane 1 Boss and wins it; one Combat won, one lost; a Strategy fight is not Combat.
      row({ seed: "a", fights: [f(0, "Combat", true), f(0, "Combat", false), f(0, "Strategy", false), f(0, "Boss", true), f(1, "Combat", true)] }),
      // Falls before the Plane 1 Boss: its Combat fights count in "all" only.
      row({ seed: "b", fights: [f(0, "Combat", false), f(0, "Combat", false)] }),
      // Reaches the Plane 1 Boss and loses it.
      row({ seed: "c", fights: [f(0, "Combat", true), f(0, "Boss", false)] }),
    ]);
    expect(Object.keys(s.bossVsCombat)).toEqual(["P1", "P2"]);
    const p1 = s.bossVsCombat.P1;
    expect(p1.all.combat).toMatchObject({ fights: 5, wins: 2, winRate: 0.4 });
    expect(p1.all.boss).toMatchObject({ fights: 2, wins: 1, winRate: 0.5 });
    expect(p1.reachedBoss.runs).toBe(2);
    expect(p1.reachedBoss.combat).toMatchObject({ fights: 3, wins: 2, winRate: 0.6667 });
    expect(p1.reachedBoss.boss).toEqual(p1.all.boss);
    expect(p1.reachedBoss.combat.wilson95).toEqual(wilson(2, 3).map((x) => Math.round(x * 1e4) / 1e4));
    // Plane 2: one Combat fight and no Boss reached, so the matched view is empty.
    expect(s.bossVsCombat.P2.all.combat).toMatchObject({ fights: 1, wins: 1 });
    expect(s.bossVsCombat.P2.reachedBoss).toMatchObject({ runs: 0, combat: { fights: 0, winRate: null }, boss: { fights: 0, winRate: null } });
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

  it("merges results files of one snapshot run by run, and refuses two that disagree", () => {
    const file = (sha256: string, runs: Record<string, RunRow>): Results => ({ format: 1, pack: { sha256, version: "4.7", characters: 0 }, runs });
    const a = row({ seed: "s0", result: "cleared" }), b = row({ seed: "s1" });
    const merged = mergeResults([file("x", { k0: a }), file("x", { k1: b, k0: a }), file("y", { k0: b })]);
    expect(merged.map((m) => [m.pack.sha256, Object.keys(m.runs).sort()])).toEqual([["x", ["k0", "k1"]], ["y", ["k0"]]]);
    expect(() => mergeResults([file("x", { k0: a }), file("x", { k0: b })])).toThrow(/disagree on k0/);
  });
});

// --------------------------------------------------------------------------------------------- the gated runner

/**
 * CW_CAL_SUMMARY=<target.json> with CW_CAL_INPUTS=<results.json>,… writes the committed summary: the runs of the files
 * on one snapshot merged (mergeResults: disjoint batches add up, a disagreeing duplicate is an error), each snapshot's
 * table under its hash (STAGE2_PACK for the offline roster), with the player's rules. Only derived numbers.
 */
const SUMMARY = process.env.CW_CAL_SUMMARY;
describe.runIf(!!SUMMARY)("calibration summary (CW_CAL_SUMMARY)", () => {
  it("writes the summary of the listed results files", () => {
    const inputs = list(process.env.CW_CAL_INPUTS, []);
    if (!inputs.length) throw Error("Set CW_CAL_INPUTS to the results files");
    const rosters: Record<string, unknown> = {};
    for (const r of mergeResults(inputs.map((file) => JSON.parse(readFileSync(resolve(file), "utf8")) as Results))) rosters[r.pack.sha256] = { pack: r.pack, table: tableOf(r) };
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
  const mod = (file: string) => import(/* @vite-ignore */ pathToFileURL(resolve(root, file)).href);
  const [plotArmor, escapade, items] = await Promise.all([mod("plotArmor.ts"), mod("escapade.ts"), mod("specialItems.ts")]);
  return { api: apiOf(run, plotArmor, escapade, items), label: process.env.CW_CAL_LABEL ?? basename(root) };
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
