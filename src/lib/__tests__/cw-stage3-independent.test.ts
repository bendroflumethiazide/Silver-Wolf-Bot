/**
 * Independent stage 3b check. See docs/CURRENCY_WARS_STAGE3_CHECKS.md.
 * CW_INDEPENDENT=1 and CW_PACK select the expensive run. CW_CHECK_WRITE=1 records
 * the aggregate only. With no CW_CHECK_INPUT directory the plain cohorts are
 * replayed here too, so the check does not depend on ignored files.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import {
  CURRENT, keyOf, playRun, RANKS, seedsOf, summarize, wilson, type Results, type RunRow,
} from "../../../scripts/cw-calibrate";
import { readPack } from "../../../scripts/cw-coverage-input";
import {
  buildFight, fightTrial, nodeContextOf, nodeKind, nodeKinds, RULES, teamPower, type RunState,
} from "../currencywars/run";
import type { CwPack } from "../currencywars/sim";
import { createRng } from "../warp/simulator";
import { SCENARIOS, SP } from "./fixtures/cw/scenarios";

const SHA = "a3f088c3fd64e565494836eac202e75af1ee0bc5895fe3ba27191afe73d141af";
const REVISION = "c7529fd";
const OUTPUT = new URL("./fixtures/cw/calibration-stage3-check.json", import.meta.url);
const POLICIES = ["arranged", "unarranged"] as const;
type Policy = typeof POLICIES[number];
const SEEDS = seedsOf("v0-v99");
const TRIALS = 40;
const DRAWS = 5000;
const label = (policy: Policy) => `v100-${policy}-${REVISION}`;
const round = (x: number) => Math.round(x * 1e4) / 1e4;

// Replace exactly this slot on a private layout. Moving to the actual Boss
// index would also change progression, weakness flags and Frenzy. On the
// original side preserve even an Encounter played as Combat below A2.
function atKind(s: RunState, kind: "Combat" | "Boss"): RunState {
  const layout = RULES.planes.map((_, p) => [...nodeKinds(p, s)]);
  if (nodeKind(s) !== kind) layout[s.plane][s.node] = kind;
  return { ...s, layout };
}

function side(s: RunState, pack: CwPack, kind: "Combat" | "Boss") {
  const state = atKind(s, kind);
  const squad = teamPower(state, pack);
  return {
    state, squad,
    win: (seed: string, known?: boolean) => fightTrial(state, pack, squad, kind, seed, known).won,
  };
}

type Source = "ordinary" | "elite" | "boss";
interface Pair {
  plane: number;
  source: Source;
  combatWins: number;
  bossWins: number;
  noTrotterWins: number;
  bossOnly: number;
  combatOnly: number;
}

function paired(s: RunState, pack: CwPack): Pair {
  const combat = side(s, pack, "Combat"), boss = side(s, pack, "Boss");
  const elite = nodeContextOf(combat.state).enemies.elite > 0;
  const source = nodeKind(s) === "Boss" ? "boss" : elite ? "elite" : "ordinary";
  const pair: Pair = { plane: s.plane, source, combatWins: 0, bossWins: 0, noTrotterWins: 0, bossOnly: 0, combatOnly: 0 };
  for (let i = 0; i < TRIALS; i++) {
    const seed = `paired:${s.rank}:${s.seed}:${s.plane}:${s.node}:${s.tick}:${i}`;
    const c = combat.win(seed), b = boss.win(seed);
    pair.combatWins += +c;
    pair.bossWins += +b;
    pair.noTrotterWins += +combat.win(seed, false);
    pair.bossOnly += +(b && !c);
    pair.combatOnly += +(c && !b);
  }
  return pair;
}

// Each inner array is a single seeded run. Resample whole runs with
// replacement, preserving both sides, trial repetitions and every visit.
// Recompute the ratio in each draw because runs contribute unequal counts.
function comparison(groups: Pair[][]) {
  const blocks = groups.filter(g => g.length).map(g => ({
    n: g.length * TRIALS, diff: g.reduce((n, p) => n + p.bossWins - p.combatWins, 0),
  }));
  const pairs = groups.flat();
  const trials = pairs.length * TRIALS;
  const sum = (key: "combatWins" | "bossWins" | "noTrotterWins" | "bossOnly" | "combatOnly") =>
    pairs.reduce((n, p) => n + p[key], 0);
  const bossWins = sum("bossWins"), combatWins = sum("combatWins"), noTrotterWins = sum("noTrotterWins");
  const points = (diff: number) => trials ? round(100 * diff / trials) : null;
  let cluster95: number[] | null = null;
  if (blocks.length > 1 && blocks.some(b => b.diff * trials !== (bossWins - combatWins) * b.n)) {
    const rng = createRng("cw-stage3b:run-bootstrap");
    const draws = Array.from({ length: DRAWS }, () => {
      let n = 0, diff = 0;
      for (let i = 0; i < blocks.length; i++) {
        const block = blocks[Math.floor(rng() * blocks.length)];
        n += block.n;
        diff += block.diff;
      }
      return 100 * diff / n;
    }).sort((a, b) => a - b);
    cluster95 = [0.025, 0.975].map(q => round(draws[Math.ceil(DRAWS * q) - 1]));
  }
  return {
    runs: blocks.length, boards: pairs.length, trials, combatWins, bossWins,
    bossOnly: sum("bossOnly"), combatOnly: sum("combatOnly"),
    differencePoints: points(bossWins - combatWins), cluster95,
    noTrotterWins, withoutTrottersPoints: points(bossWins - noTrotterWins),
  };
}

function cell(rows: RunRow[], groups: Pair[][]) {
  const { runs, completed, cleared, clearRate, wilson95, nonReward, bossVsCombat } = summarize(rows);
  const planes = Object.fromEntries(RULES.planes.map((_, plane) => {
    const id = `P${plane + 1}`;
    const observed = bossVsCombat[id];
    const onPlane = groups.map(g => g.filter(p => p.plane === plane));
    const from = (source: Source) => comparison(onPlane.map(g => g.filter(p => p.source === source)));
    const all = comparison(onPlane);
    const count = (kind: "boss" | "combat", reached = false) => {
      const { fights, wins } = observed?.[reached ? "reachedBoss" : "all"][kind] ?? { fights: 0, wins: 0 };
      return { fights, wins };
    };
    const combat = count("combat"), boss = count("boss");
    expect(all.boards).toBe(combat.fights + boss.fights);
    const trotters = rows.flatMap(r => r.fights).filter(f => f.plane === plane && f.kind === "Combat" && f.trotter).length;
    return [id, {
      observed: { combat, boss, trotters, reachedBoss: { runs: observed?.reachedBoss.runs ?? 0, combat: count("combat", true), boss } },
      paired: { all, ordinary: from("ordinary"), elite: from("elite"), boss: from("boss") },
    }];
  }));
  return { seeds: "v0-v99", runs, completed, cleared, clearRate, wilson95, nonReward, planes };
}

async function measure(pack: CwPack, rank: string, policy: Policy) {
  const input = process.env.CW_CHECK_INPUT;
  const keys = SEEDS.map(seed => keyOf(label(policy), policy, rank, seed));
  const reference: Results | undefined = input ? JSON.parse(readFileSync(resolve(input, `${policy}-${rank}.json`), "utf8")) : undefined;
  if (reference) {
    expect(reference.pack.sha256).toBe(SHA);
    expect(Object.keys(reference.runs).sort()).toEqual([...keys].sort());
  }
  const rows: RunRow[] = [], groups: Pair[][] = [];
  for (const [index, seed] of SEEDS.entries()) {
    const plain = reference ? reference.runs[keys[index]] : playRun(CURRENT, pack, seed, rank, policy).row;
    const pairs: Pair[] = [];
    const { row } = playRun({
      ...CURRENT,
      battle(s, data) {
        const kind = nodeKind(s);
        if (kind === "Combat" || kind === "Boss") {
          const pair = paired(s, data);
          if (!index && !pairs.length) expect(paired(s, data)).toEqual(pair);
          pairs.push(pair);
        }
        return CURRENT.battle(s, data);
      },
    }, pack, seed, rank, policy);
    expect(row, keys[index]).toEqual(plain);
    expect(row.phase).toBe("over");
    expect(["cleared", "defeated"]).toContain(row.result);
    rows.push(row);
    groups.push(pairs);
    // Let the test worker service messages between synchronous simulations.
    if (index % 5 === 4) await new Promise(resolve => setTimeout(resolve, 0));
  }
  expect(rows.map(r => r.seed)).toEqual(SEEDS);
  const summary = cell(rows, groups);
  console.log(label(policy), rank, summary.completed, summary.cleared);
  return summary;
}

it("changes only the current layout slot, resolves both squads and replays without altering the run", () => {
  const state = SCENARIOS.find(s => s.name === "main-twin-dragons")!.state();
  const s: RunState = {
    ...state, plane: 2, node: 0, rank: "A6-1", frenzy: [[], [], [0]],
    layout: RULES.planes.map(k => [...k]), affixes: ["Showdown Impending"],
    strategies: [{ name: "Precise Demolition", rarity: "Silver", planes: [1, 2, 3], effect: "" }],
  };
  const before = structuredClone(s);
  const combat = side(s, SP, "Combat"), boss = side(s, SP, "Boss");
  expect(combat.state).toEqual(s);
  const expected = structuredClone(s);
  expected.layout![2][0] = "Boss";
  expect(boss.state).toEqual(expected);
  expect([combat.squad.rules?.enemyMult, boss.squad.rules?.enemyMult]).toEqual([0.8, 0.5]);
  const setup = (test: ReturnType<typeof side>) => buildFight(test.state, SP, test.squad, nodeKind(test.state), () => 0.5);
  const c = setup(combat), b = setup(boss);
  expect([c.input.limit, b.input.limit, c.frenzied, b.frenzied]).toEqual([100, 120, true, true]);
  expect([c.node.enemies.elite, b.node.enemies.boss, b.node.plan.phases]).toEqual([0, 1, 3]);
  const last = { ...s, node: s.layout![2].length - 1 };
  expect(nodeContextOf(atKind(last, "Combat")).enemies.elite).toBe(2);
  expect(nodeContextOf(atKind({ ...s, node: 3 }, "Combat")).enemies.elite).toBe(2);
  const encounter = { ...s, rank: "A0-1", node: 4 };
  expect(atKind(encounter, "Combat")).toEqual(encounter);
  const ordinary = paired(s, SP);
  expect(ordinary.source).toBe("ordinary");
  expect(paired(s, SP)).toEqual(ordinary);
  expect(paired(last, SP).source).toBe("boss");
  expect(paired({ ...s, node: 3 }, SP).source).toBe("elite");
  expect(s).toEqual(before);
});

it("weights boards equally but resamples all boards and trials of one seed together", () => {
  const wins: Pair = { plane: 0, source: "ordinary", combatWins: 0, bossWins: TRIALS, noTrotterWins: 0, combatOnly: 0, bossOnly: TRIALS };
  const loses = { ...wins, combatWins: TRIALS, bossWins: 0, bossOnly: 0, combatOnly: TRIALS };
  expect(comparison([[wins, wins], [], [loses]])).toMatchObject({
    runs: 2, boards: 3, trials: 120, differencePoints: 33.3333, cluster95: [-100, 100],
  });
  expect(comparison([[wins, loses]])).toMatchObject({ runs: 1, cluster95: null, differencePoints: 0 });
  expect(comparison([[]])).toMatchObject({ boards: 0, cluster95: null, differencePoints: null });
});

it.runIf(process.env.CW_INDEPENDENT === "1" && !!process.env.CW_PACK)(
  "checks all independent v seeds and pairs every prepared Combat and Boss board", async () => {
    const file = process.env.CW_PACK!;
    expect(createHash("sha256").update(readFileSync(file)).digest("hex")).toBe(SHA);
    const pack = readPack(file);
    expect(pack.characters).toHaveLength(60);
    const table: Record<string, Record<string, Awaited<ReturnType<typeof measure>>>> = {};
    for (const policy of POLICIES) {
      table[policy] = {};
      for (const rank of RANKS) table[policy][rank] = await measure(pack, rank, policy);
    }
    const result = {
      format: 1, revision: REVISION, pack: { sha256: SHA, version: pack.version, characters: pack.characters.length },
      labels: POLICIES.map(label), trialsPerBoard: TRIALS, bootstrapDraws: DRAWS,
      about: "Independent v0-v99, corrected scripts/cw-calibrate.ts player. Clear intervals are 95% Wilson fractions. Character Ultimates and AV exclude Reward. Observed fights are settled results. Each original Combat or Boss board is replayed both ways before settlement. Subgroups identify the original node. Differences are Boss minus Combat in percentage points. cluster95 resamples whole runs and is null without between-run variation. noTrotterWins is the same Combat trials with Trotters off. See docs/CURRENCY_WARS_STAGE3_CHECKS.md.",
      table,
    };
    if (process.env.CW_CHECK_WRITE === "1") writeFileSync(OUTPUT, JSON.stringify(result, null, 1) + "\n");
    else expect(result).toEqual(JSON.parse(readFileSync(OUTPUT, "utf8")));
  }, 3_000_000,
);

it("accounts for both policies, all ten cohorts and every paired trial in the independent record", () => {
  const result = JSON.parse(readFileSync(OUTPUT, "utf8"));
  expect(result).toMatchObject({
    revision: REVISION, pack: { sha256: SHA, characters: 60 }, labels: POLICIES.map(label),
    trialsPerBoard: TRIALS, bootstrapDraws: DRAWS,
  });
  expect(Object.keys(result.table)).toEqual(POLICIES);
  for (const policy of POLICIES) {
    const ranks: Record<string, ReturnType<typeof cell>> = result.table[policy];
    expect(Object.keys(ranks)).toEqual(RANKS);
    for (const row of Object.values(ranks)) {
      expect(row).toMatchObject({
        seeds: "v0-v99", runs: 100, completed: 100, clearRate: row.cleared / 100,
        wilson95: wilson(row.cleared, 100).map(round),
      });
      expect(Object.keys(row.planes)).toEqual(["P1", "P2", "P3"]);
      for (const { observed, paired } of Object.values(row.planes)) {
        expect(observed.reachedBoss.boss).toEqual(observed.boss);
        expect(observed.reachedBoss.combat.fights).toBeLessThanOrEqual(observed.combat.fights);
        expect(paired.boss.boards).toBe(observed.boss.fights);
        expect(paired.ordinary.boards + paired.elite.boards).toBe(observed.combat.fights);
        for (const key of ["boards", "combatWins", "bossWins", "noTrotterWins", "bossOnly", "combatOnly"] as const) {
          expect(paired.all[key]).toBe(paired.ordinary[key] + paired.elite[key] + paired.boss[key]);
        }
        for (const group of Object.values(paired)) {
          const diff = group.bossWins - group.combatWins;
          expect(group.trials).toBe(group.boards * TRIALS);
          expect(group.bossOnly - group.combatOnly).toBe(diff);
          expect(group.differencePoints).toBe(group.trials ? round(100 * diff / group.trials) : null);
          if (group.runs < 2) expect(group.cluster95).toBeNull();
        }
      }
    }
  }
});
