/**
 * Currency Wars 3.0, stage 3, defect 1: Ultimates on the corrected countdowns (fight/energy.ts GENERIC_ENERGY).
 *
 * - Short fights that the stage 1 values (start at half the cost, 30 per action, 10 per hit taken) fail: a STAGE2_PACK
 *   squad at a First Plane Combat node at A0-1 casts an Ultimate, and does not on the stage 1 set.
 * - Exact boundaries of the generic values for several costs, with and without incoming hits, and the values a
 *   character states (a gain per action, an explicit zero included, a gain per attack, equipment Energy) winning over
 *   them; the Ultimate is still checked at the start of a turn, before the action.
 * - The same seed gives the same fight and the same run; FightIn.genericEnergy is absent from every fight the run
 *   assembles, and absent means GENERIC_ENERGY.
 *
 * Gated measurement (CW_ENERGY_INPUTS=<out.json>): the inputs the generic values are chosen from, on the calibration
 * player's real fights (scripts/cw-calibrate.ts, policy "arranged"): every listed Ultimate cost of a fighting
 * character, how many actions and incoming hits each gets before the fight ends, by node kind and countdown.
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { apiOf, CURRENT, playRun, RANKS, seedsOf, type RunApi } from "../../../scripts/cw-calibrate";
import { abilityCard } from "../currencywars/abilities";
import { simulateFight, type FightIn, type FightOut, type Profile } from "../currencywars/engine";
import { energyCostOf, GENERIC_ENERGY } from "../currencywars/fight/energy";
import { battle, buildFight, chooseEnvironment, newRun, nodeKind, nodeKinds, step, teamPower, type RunState } from "../currencywars/run";
import { createRng } from "../warp/simulator";
import { STAGE1_ENERGY } from "./fixtures/cw/energy";
import { fa, fe } from "./fixtures/cw/packs";
import { STAGE2_PACK } from "./fixtures/cw/roster-stage2";

const ultimates = (out: FightOut, from?: string) => out.events.filter((e) => e.kind === "ultimate" && !!e.from && (!from || e.from === from));

describe("the generic Energy of stage 3 (defect 1)", () => {
  it("states each value with its arithmetic, ASSUMED", () => {
    expect(GENERIC_ENERGY).toMatchObject({
      start: { value: 0.8, status: "ASSUMED", source: expect.stringMatching(/0\.5 \+ 30\/100 = 0\.8/) },
      perAction: { value: 60, status: "ASSUMED", source: expect.stringMatching(/30 × 2 = 60/) },
      perHitTaken: { value: 20, status: "ASSUMED", source: expect.stringMatching(/10 × 2 = 20/) },
    });
  });
});

describe("a STAGE2_PACK squad at a First Plane Combat node at A0-1 casts an Ultimate", () => {
  const P = STAGE2_PACK;
  const unit = (uid: number, name: string) => ({ uid, name, cost: P.characters.find((c) => c.name === name)!.cost, stars: 1 as const, items: [] as string[] });
  const pad = <T,>(list: T[], n: number): (T | null)[] => [...list, ...Array<null>(n).fill(null)].slice(0, n);
  /** Feixiao and Topaz & Numby, the two On-Field holders of a listed Ultimate (cost 100), at P1's first Combat node. */
  function board(): RunState {
    const s = chooseEnvironment(newRun(P, "cw3:energy", "A0-1"), P, 0);
    return { ...s, phase: "prep", plane: 0, node: nodeKinds(0, s).indexOf("Combat"), level: 5, on: pad([unit(1, "Feixiao"), unit(2, "Topaz & Numby")], 4), off: pad([], 6), bench: Array(9).fill(null), bag: [] };
  }
  /** The fight battle() plays, assembled again from the same tick, with the generic Energy given or not. */
  function replay(s0: RunState, trotter: boolean, genericEnergy?: FightIn["genericEnergy"]) {
    const [s1, rng] = step(s0);
    const { input } = buildFight(s1, P, teamPower(s1, P), nodeKind(s1), rng, trotter);
    return { input, out: simulateFight(genericEnergy ? { ...input, genericEnergy } : input, rng) };
  }

  it("casts in the run's own fight, and the same fight on the stage 1 values casts none", () => {
    const s0 = board();
    expect([nodeKind(s0), s0.plane, s0.rank]).toEqual(["Combat", 0, "A0-1"]);
    const report = battle(s0, P).last!;
    const tl = report.timeline as FightOut;
    expect(tl.limit).toBe(150);
    // Topaz & Numby (a1) at her first turn: 80 at the start and 20 from an enemy's hit before it fill the 100.
    expect(ultimates(tl).map((e) => [e.from, Math.round(e.t)])).toEqual([["a1", 100]]);
    const now = replay(s0, !!report.trotter);
    expect(now.input.genericEnergy).toBeUndefined();
    expect(JSON.stringify(now.out.events)).toBe(JSON.stringify(tl.events));
    // On the stage 1 set: 50 at the start, 10 from the hit, 30 from the one action the countdown leaves room for.
    expect(ultimates(replay(s0, !!report.trotter, STAGE1_ENERGY).out)).toEqual([]);
  });

  it("replays: the same board gives the same fight, and the same seed the same run", () => {
    expect(JSON.stringify(battle(board(), P))).toBe(JSON.stringify(battle(board(), P)));
    const run = () => JSON.stringify(playRun(CURRENT, P, "s7", "A0-1", "arranged"));
    expect(run()).toBe(run());
  });
});

describe("exact boundaries of the generic Energy, and what a character states winning over it", () => {
  /** When the one ally first casts: an enemy that never acts (spd 0) or hits it `hits` times before its turn at 100. */
  const fight = (profile: Profile, energy = 0, hits = 0, more: Partial<FightIn> = {}) => simulateFight({
    allies: [fa("Caster", 1, 0, { energy, profile, maxHp: 1e9 })],
    enemies: [fe("Enemy", 1e9, { spd: hits ? 100 * hits + 25 : 0, atk: 1 })],
    limit: 500, reviveCost: 15, boss: false, flat: true, ...more,
  }, () => 0.5);
  const first = (...a: Parameters<typeof fight>) => ultimates(fight(...a), "a0")[0]?.t;
  const ult = (cost: number): Profile => ({ ult: { cost, aoe: false } });

  it("starts at 0.8 of the cost: one point either side of the start, for costs of 100, 160 and 480", () => {
    // 80 + 20 = 100; 128 + 32 = 160; 384 + 96 = 480. Below it the first action's 60 decides.
    expect([first(ult(100), 19), first(ult(100), 20)]).toEqual([200, 100]);
    expect([first(ult(160), 31), first(ult(160), 32)]).toEqual([200, 100]);
    expect([first(ult(480), 95), first(ult(480), 96)]).toEqual([200, 100]);
  });

  it("gains 60 per action: one point either side of the second turn", () => {
    // 384 + 60 = 444: 36 more fill 480 after one action; with 35, 479, so the third turn (300) casts.
    expect([first(ult(480)), first(ult(480), 35), first(ult(480), 36)]).toEqual([300, 300, 200]);
    // 80 + 60 ≥ 100 and 128 + 60 ≥ 160: from nothing more, the second turn.
    expect([first(ult(100)), first(ult(160))]).toEqual([200, 200]);
  });

  it("gains 20 per incoming hit, before the turn the hits came before", () => {
    // Cost 120 (96 at the start): one hit gives 116, two give 136.
    expect([first(ult(120), 0, 0), first(ult(120), 0, 1), first(ult(120), 0, 2)]).toEqual([200, 200, 100]);
    expect([first(ult(120), 3, 1), first(ult(120), 4, 1)]).toEqual([200, 100]);
    // Cost 100 (80): one hit is enough.
    expect(first(ult(100), 0, 1)).toBe(100);
  });

  it("checks the Ultimate at the start of the turn, before the action", () => {
    const out = fight(ult(100), 20);
    const at100 = out.events.filter((e) => e.t === 100 && e.from === "a0");
    expect(at100[0].kind).toBe("ultimate");
    expect(at100.slice(1).some((e) => e.kind === "hit")).toBe(true);
  });

  it("a stated gain per action replaces the generic 60, an explicit zero included", () => {
    // 80, then 10 per action: 90, 100, so the third turn casts (the generic 60 would cast on the second).
    expect(first({ ...ult(100), energyPerAction: 10 })).toBe(300);
    // A stated zero gains nothing per action: only the start and incoming hits fill it.
    expect(first({ ...ult(100), energyPerAction: 0 })).toBeUndefined();
    expect([first({ ...ult(100), energyPerAction: 0 }, 19), first({ ...ult(100), energyPerAction: 0 }, 20)]).toEqual([undefined, 100]);
    expect(first({ ...ult(100), energyPerAction: 0 }, 0, 1)).toBe(100);
  });

  it("a stated gain per attack is the only gain of the move", () => {
    // 80, then 10 per attack and not the 60: 90, 100, the third turn.
    expect(first({ ...ult(100), energyPerAttack: 10 })).toBe(300);
  });

  it("FightIn.genericEnergy absent is GENERIC_ENERGY, and a stated set is the one played", () => {
    const values = { start: GENERIC_ENERGY.start.value, perAction: GENERIC_ENERGY.perAction.value, perHitTaken: GENERIC_ENERGY.perHitTaken.value };
    for (const [energy, hits] of [[0, 0], [19, 0], [0, 1], [35, 2]]) {
      expect(JSON.stringify(fight(ult(480), energy, hits, { genericEnergy: values }).events)).toBe(JSON.stringify(fight(ult(480), energy, hits).events));
    }
    // The stage 1 set: 50 at the start, 30 per action, so cost 100 casts on the third turn from nothing (50, 80, 110).
    expect(ultimates(fight(ult(100), 0, 0, { genericEnergy: STAGE1_ENERGY }), "a0")[0].t).toBe(300);
  });

  it("replays: the same input and seed give the same fight", () => {
    const input: FightIn = { allies: [fa("A", 300, 0.2, { profile: ult(100) }), fa("B", 200, 0, { profile: ult(160) })], enemies: [fe("X", 5000, { atk: 50 }), fe("Y", 5000, { atk: 50, spd: 130 })], limit: 300, reviveCost: 15, boss: false };
    const play = () => JSON.stringify(simulateFight(input, createRng("energy")));
    expect(play()).toBe(play());
  });
});

/**
 * What the Energy of a fight is made of, read from its timeline (engine.ts): an own turn on which the character acts
 * (a Frozen turn is recorded as a turn but gives no action and no Energy), and an enemy attack that reaches them
 * (`hurt`, effect "<enemy>:enemy"; a Burn tick and a Self-Defense strike back are enemy damage that gives none).
 */
export const actionTimes = (tl: Pick<FightOut, "turns" | "events" | "end">, id: string): number[] => {
  const frozen = tl.events.filter((e) => e.kind === "boon" && e.to === id && / is Frozen$/.test(e.text ?? "")).map((e) => e.t);
  return (tl.turns ?? []).filter((x) => x.id === id && x.t <= tl.end).map((x) => x.t).filter((t) => { const k = frozen.indexOf(t); if (k < 0) return true; frozen.splice(k, 1); return false; });
};
export const energyHitTimes = (tl: Pick<FightOut, "events">, id: string): number[] =>
  tl.events.filter((e) => e.kind === "hit" && e.to === id && !!e.from && e.effect === `${e.from}:enemy`).map((e) => e.t);
/** The casts the generic Energy gives a holder with no stated gain, from those two counts alone (a turn checks first). */
function castsFrom(actions: number[], hits: number[], cost: number, start: number, g: { perAction: number; perHitTaken: number }) {
  const room = Math.max(400, cost);
  const points = [...actions.map((t) => ({ t, act: true })), ...hits.map((t) => ({ t, act: false }))].sort((a, b) => a.t - b.t || Number(b.act) - Number(a.act));
  let energy = start; const casts: number[] = [];
  for (const p of points) {
    if (p.act && energy >= cost) { casts.push(p.t); energy -= cost; }
    energy = Math.min(room, energy + (p.act ? g.perAction : g.perHitTaken));
  }
  return casts;
}

describe("the measurement counts actions and Energy-granting hits, not every turn and every enemy hit", () => {
  const G = { perAction: GENERIC_ENERGY.perAction.value, perHitTaken: GENERIC_ENERGY.perHitTaken.value };
  const naive = (tl: FightOut, id: string) => ({
    turns: (tl.turns ?? []).filter((x) => x.id === id).map((x) => x.t),
    hits: tl.events.filter((e) => e.kind === "hit" && e.to === id && !!e.from?.startsWith("e")).map((e) => e.t),
  });
  it("a Frozen turn is no action (Cryogenic Hibernation after a fall)", () => {
    // Each second enemy hit fells the Holder (1000 HP, Burn on top); revived, it is Frozen for two turns.
    const out = simulateFight({
      allies: [fa("Holder", 1, 0, { maxHp: 1000, profile: { ult: { cost: 480, aoe: false } } })], enemies: [fe("Brute", 1e9, { atk: 300, spd: 130 })],
      limit: 600, reviveCost: 0, boss: false, flat: true, affixes: ["Cryogenic Hibernation", "Magma Bombardment", "Self-Defense"],
    }, () => 0.5);
    expect([actionTimes(out, "a0"), naive(out, "a0").turns]).toEqual([[100, 600], [100, 200, 300, 400, 500, 600]]);
    // Its hits at 77, 154, …, 538 give Energy; the Burn ticks and the strikes back beside them do not.
    expect([energyHitTimes(out, "a0").length, naive(out, "a0").hits.length]).toEqual([7, 14]);
    // 384 at the start: full at 154, and cast on the first turn it acts on again (600). Every turn counted: 200.
    const real = ultimates(out, "a0").map((e) => e.t);
    expect(real).toEqual([600]);
    expect(castsFrom(actionTimes(out, "a0"), energyHitTimes(out, "a0"), 480, 384, G)).toEqual(real);
    expect(castsFrom(naive(out, "a0").turns, naive(out, "a0").hits, 480, 384, G)[0]).toBe(200);
  });
  it("a Burn tick and a Self-Defense strike back give no Energy", () => {
    // A stated zero per action: only hits fill the 96 missing from 384, which takes five attacks (77 … 385). No Weakness
    // Break (it would delay the Brute), and the fight stops before the Burn has worn the Holder down to a fall.
    const out = simulateFight({
      allies: [fa("Holder", 1, 0, { maxHp: 1e6, brk: -1, profile: { ult: { cost: 480, aoe: false }, energyPerAction: 0 } })], enemies: [fe("Brute", 1e9, { atk: 1, spd: 130 })],
      limit: 420, reviveCost: 0, boss: false, flat: true, affixes: ["Magma Bombardment", "Self-Defense"],
    }, () => 0.5);
    const real = ultimates(out, "a0").map((e) => e.t);
    expect(real).toEqual([400]);
    expect(actionTimes(out, "a0")).toEqual(naive(out, "a0").turns);
    expect(castsFrom(actionTimes(out, "a0"), energyHitTimes(out, "a0"), 480, 384, { ...G, perAction: 0 })).toEqual(real);
    // Counting every enemy hit, the Burn ticks and the strikes back beside the attacks would have filled it a turn early.
    expect(castsFrom(naive(out, "a0").turns, naive(out, "a0").hits, 480, 384, { ...G, perAction: 0 })[0]).toBe(300);
  });
});

interface Seen { name: string; place: string; kind: string; limit: number | null; end: number; cost: number; listed: boolean; perAction?: number; perAttack?: number; start: number; turns: number; actions: number; hits: number; otherHits: number; casts: number }

/** Every fighting character of every fight the player plays, with what the fight gave them. */
function observe(run: RunApi, seeds: string[], ranks: readonly string[]): Seen[] {
  const seen: Seen[] = [];
  const api: RunApi = {
    ...run,
    battle: (s, pack) => {
      const kind = nodeKind(s);
      // Who fights and with which kit: today's assembly (the Energy values do not enter it but through the kit sizing,
      // which changes hits only). The fight itself is the one `run` plays.
      const allies = kind === "Reward" ? [] : buildFight(s, pack, teamPower(s, pack), kind, () => 0.5).input.allies;
      const after = run.battle(s, pack);
      const tl = after.last?.timeline as FightOut | undefined;
      if (!tl || after.tick === s.tick || tl.limit === null) return after;
      allies.forEach((f, i) => {
        if (f.summon || f.idle || f.express || f.robot || f.quintet) return;
        const id = `a${i}`;
        const p = f.profile ?? {};
        const hits = energyHitTimes(tl, id).length;
        seen.push({
          name: f.name, place: f.place, kind, limit: tl.limit, end: tl.end,
          cost: p.ult?.cost ?? 0, listed: energyCostOf(abilityCard(pack.info?.[f.name], f.place === "off" ? "off" : "on", f.cost)?.energy) !== undefined, perAction: p.energyPerAction, perAttack: p.energyPerAttack, start: f.energy ?? 0,
          turns: (tl.turns ?? []).filter((x) => x.id === id && x.t <= tl.end).length,
          actions: actionTimes(tl, id).length,
          hits, otherHits: tl.events.filter((e) => e.kind === "hit" && e.to === id && !!e.from?.startsWith("e")).length - hits,
          casts: tl.events.filter((e) => e.kind === "ultimate" && e.from === id).length,
        });
      });
      return after;
    },
  };
  for (const rank of ranks) for (const seed of seeds) playRun(api, STAGE2_PACK, seed, rank, "arranged");
  return seen;
}

/** The run functions of another copy of the code (CW_ENERGY_CODE=<dir of currencywars/>), as cw-calibration.test.ts loads them. */
async function codeFrom(dir: string | undefined): Promise<RunApi> {
  if (!dir) return CURRENT;
  const mod = (file: string) => import(/* @vite-ignore */ pathToFileURL(resolve(dir, file)).href);
  const [run, plotArmor, escapade, items] = await Promise.all([mod("run.ts"), mod("plotArmor.ts"), mod("escapade.ts"), mod("specialItems.ts")]);
  return apiOf(run, plotArmor, escapade, items);
}

const OUT = process.env.CW_ENERGY_INPUTS;
describe.runIf(!!OUT)("Energy inputs on the calibration player's fights (CW_ENERGY_INPUTS)", () => {
  it("records costs, actions and incoming hits by node kind", async () => {
    const seen = observe(await codeFrom(process.env.CW_ENERGY_CODE), seedsOf(process.env.CW_ENERGY_SEEDS ?? "s0-s99"), RANKS);
    expect(seen.length).toBeGreaterThan(0);
    writeFileSync(resolve(OUT!), JSON.stringify(seen));
  }, 1_800_000);
});
