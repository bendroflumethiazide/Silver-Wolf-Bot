import { describe, expect, it } from "vitest";
import { bondEffect } from "../currencywars/combat";
import { battle, buildFight, nodeKind, step, teamPower, type RunState } from "../currencywars/run";
import { ENGINE_ASSUMED, simulateFight, type FighterIn, type FightIn, type FightOut } from "../currencywars/engine";
import { resolveExpress, type Express } from "../currencywars/fight/express";
import { expressSummary } from "../currencywars/timeline";
import { emptyTsr, TSR_ASSUMED } from "../currencywars/trailblazeStore";
import { SCENARIOS, SP, EXPRESS_ITEM } from "./fixtures/cw/scenarios";
import { fa, fe } from "./fixtures/cw/packs";

const board = (name: string) => SCENARIOS.find((x) => x.name === name)!.state();
function assembled(state: RunState) {
  const [s, rng] = step(state);
  const squad = teamPower(s, SP);
  return { squad, input: buildFight(s, SP, squad, nodeKind(s), rng).input };
}
const setup = (level: number, spd = 0, whistles: number[] = [], rail = 1) =>
  resolveExpress({ express: level, consumed: 100, enh: { fuel: 2, rail, spd } }, whistles)!;
const train = (express: Express, hit = 10) => fa("Astral Express", hit, 0, {
  express, summon: { emoji: "🚂", spd: express.spd, once: "store:express", bond: "Trailblaze Silver Rail" },
});
// Boss Toughness keeps Weakness Break vulnerability out of the stat-window checks.
const walls = () => [fe("Left", 1e8, { atk: 0, boss: true }), fe("Right", 1e8, { atk: 0, boss: true })];
const play = (allies: FighterIn[], extra: Partial<FightIn> = {}) => simulateFight({
  allies, enemies: walls(), limit: 100, boss: false, flat: true, reviveCost: 15, ...extra,
}, () => 0.5);
const hits = (o: FightOut, id: string) => o.events.filter((e) => e.kind === "hit" && e.effect === id);
const crashes = (o: FightOut) => o.events.filter((e) => e.kind === "collision");
const times = (o: FightOut) => crashes(o).map((e) => e.t);
const turns = (o: FightOut, id: string) => o.turns!.filter((e) => e.id === id).map((e) => e.t);

describe("Express configuration and played attacks (defect 12)", () => {
  it("resolves the tier, consumed Power, enhancements and Whistles without a clock", () => {
    expect(resolveExpress(emptyTsr(), [])).toBeNull();
    expect(setup(0, 0, [1], 0)).toMatchObject({ spd: 0, mult: 250, whistles: [1], railCap: 2 });
    expect(setup(1, 2)).toMatchObject({ spd: 0, mult: 250 });
    expect(setup(2, 2, [0, 3])).toMatchObject({ level: 2, spd: 700, mult: 500, consumed: 100, fuel: 10, railCap: 6 });
    expect(setup(3)).toMatchObject({ spd: 300, mult: 650 });
    expect(setup(4, 1)).toMatchObject({ spd: 1199, mult: 5500 });
    const full = { ...emptyTsr(), express: 3, consumed: 100, expressMult: 2 };
    expect(resolveExpress(full, [])!.share).toBeCloseTo(13 * TSR_ASSUMED.expressPer100);
    expect(resolveExpress({ ...full, express: 4, consumed: 5000 }, [])!.share).toBe(TSR_ASSUMED.expressCap);
  });

  it("registers one contribution even when Warp and a Whistle use it", () => {
    const a = train(setup(1, 0, [0]));
    const o = play([fa("Pilot", 100, 0, { profile: { ult: { cost: 40, aoe: false } }, energy: 20 }), a]);
    expect(times(o)).toEqual([0, 100]);
    expect(o.effects.filter((e) => e.path === "express").map((e) => e.id)).toEqual(["store:express"]);
    expect(() => play([a, a])).toThrow(/already registered/);
  });

  it("Warp wins at zero, keeps the whole clock and earns Fuel even on a killing collision", () => {
    const o = play([train(setup(1))], { enemies: [fe("A", 9), fe("B", 8)] });
    expect(o).toMatchObject({ won: true, end: 0, avLeft: 100 });
    expect(times(o)).toEqual([0]);
    expect(hits(o, "store:express").map((e) => e.amount)).toEqual([9, 8]);
    expect(expressSummary(o)).toEqual({ collisions: 1, fuel: 10, rail: 0 });
    expect(o.events.at(-2)!.kind).toBe("kill");
    const spent = play([train(setup(1))], { limit: 5, affixes: ["Caught in Recollection"], summoned: 1 });
    expect(times(spent)).toEqual([]);
    expect(expressSummary(spent).fuel).toBe(0);
  });

  it.each([[2, 0, 300], [3, 1, 500], [4, 0, 999], [4, 2, 1399]])("Forward %i with %i SPD boosts uses the actual clock and one attack per wave-wide collision", (level, boosts, spd) => {
    const o = play([train(setup(level, boosts))], { flat: false });
    const expected = Array.from({ length: Math.floor(spd / 100) }, (_, i) => (i + 1) * 10000 / spd);
    expect(times(o)).toEqual(expected);
    expect(turns(o, "a0")).toEqual(expected);
    expect(new Set(crashes(o).map((e) => e.attack)).size).toBe(expected.length);
    for (const c of crashes(o)) {
      expect(c).toMatchObject({ effect: "store:express", from: "a0" });
      const group = hits(o, "store:express").filter((e) => e.attack === c.attack);
      expect(group.map((e) => [e.t, e.to])).toEqual([[c.t, "e0"], [c.t, "e1"]]);
      expect(group.every((e) => e.from === "a0")).toBe(true);
    }
  });

  it("drops defeated targets and waits for the next action to hit the new wave", () => {
    const o = play([train(setup(2))], { enemies: [fe("A", 4), fe("B", 16), fe("C", 8, { wave: 2 })] });
    expect(crashes(o).map((c) => hits(o, "store:express").filter((h) => h.attack === c.attack).map((h) => h.to)))
      .toEqual([["e0", "e1"], ["e1"], ["e2"]]);
    expect(o.events.filter((e) => e.kind === "wave").map((e) => e.t)).toEqual([20000 / 300]);
    expect(times(play([train(setup(2))], { limit: 33 }))).toEqual([]);
  });

  it("Whistle follows only the wearer's actual Ultimate, without moving scheduled turns", () => {
    const wearer = fa("Pilot", 100, 1, { profile: { ult: { cost: 40, aoe: false, mult: 1 }, energyPerAction: 40 }, energy: 20 });
    const other = { ...wearer, name: "Other" };
    const o = play([wearer, other, train(setup(2, 0, [0], 0))]);
    expect(times(o)).toEqual([10000 / 300, 50, 20000 / 300, 100, 100]);
    expect(crashes(o).filter((c) => c.wearer).map((e) => [e.t, e.wearer])).toEqual([[50, "a0"], [100, "a0"]]);
    expect(turns(o, "a2")).toEqual([10000 / 300, 20000 / 300, 100]);
    const whistle = train(setup(0, 0, [0], 0));
    const solo = play([wearer, whistle]);
    expect(times(solo)).toEqual([50, 100]);
    expect(hits(solo, "a0:ultimate").map((e) => e.amount)).toEqual([100, 130]);
    expect(hits(solo, "a0:turn").map((e) => e.amount)).toEqual([130, 160]);
    expect(hits(solo, "a0:ultimate")[0].seq).toBeLessThan(crashes(solo)[0].seq!);
    expect(times(play([{ ...wearer, energy: 0 }, whistle], { limit: 51 }))).toEqual([]);
    expect(times(play([wearer, whistle], { enemies: [fe("A", 50)] }))).toEqual([]);
    const wave = play([wearer, whistle], { enemies: [fe("A", 50), fe("B", 1000, { wave: 2 })] });
    expect(times(wave)).toEqual([100]);
    const echo = fa("Echo", 200, 0, { profile: { followUp: { every: 1, mult: 1 } } });
    const tied = play([wearer, echo, whistle], { enemies: [fe("A", 140)] });
    expect(times(tied)).toEqual([50]);
    expect(hits(tied, "store:express")[0].seq).toBeLessThan(hits(tied, "a1:follow-up")[0].seq!);
  });

  it("Light Rail is additive with existing Strength, applies after each collision and stops at the cap", () => {
    const hero = fa("Pilot", 150, 3, { initial: { strength: 1.5, dmg: 0 } });
    const o = play([hero, train(setup(2))]);
    expect(hits(o, "a0:turn").map((e) => Math.round(e.amount!))).toEqual([150, 180, 210, 210]);
    expect(hits(o, "store:express").map((e) => e.amount)).toEqual([10, 10, 10, 10, 10, 10]);
    expect(o.events.filter((e) => e.kind === "rail").map((e) => e.stacks)).toEqual([1, 2]);
    for (const e of o.events.filter((x) => x.kind === "rail")) {
      expect(hits(o, "store:express").filter((x) => x.attack === e.attack).at(-1)!.seq).toBeLessThan(e.seq!);
    }
  });

  it("Light Rail reaches character Elation damage, without boosting the train itself", () => {
    const hero = fa("Sparxie", 100, -0.5, { place: "off" });
    const aha = fa("Aha", 0, 0, { summon: { emoji: "🎭", bond: "Elation", spd: 0 } });
    const run = (rail: number) => play([hero, train(setup(1, 0, [], rail)), aha], { limit: 120,
      elation: { aha: 2, bond: null, base: [1000, 0, 0], ahaBase: 1000, cartridge: 1 } });
    const plain = run(0), boosted = run(1);
    expect(hits(boosted, "store:express").map((h) => h.amount)).toEqual([10, 10]);
    const before = hits(plain, "a0:elation"), after = hits(boosted, "a0:elation");
    expect(before).toHaveLength(22);
    expect(after).toHaveLength(22);
    after.forEach((h, i) => expect(h.amount).toBeCloseTo(before[i].amount! * 1.3, 9));
  });

  it("sizes each target from eligible ordinary hits only, with no countdown or SPD divisor", () => {
    const s = board("express-forward2-fuel-rail");
    const { input } = assembled(s);
    const ex = input.allies.find((a) => a.express)!;
    const ordinary = input.allies.filter((a) => !a.idle && !a.summon).reduce((n, a) => n + a.hit, 0);
    const expected = ordinary * (250 + 2.5 * 90) / 100 * TSR_ASSUMED.expressPer100;
    expect(ex.hit).toBeCloseTo(expected, 9);
    const boosted = assembled({ ...s, tsr: { ...s.tsr!, enh: { ...s.tsr!.enh, spd: 2 } } }).input;
    expect(boosted.allies.find((a) => a.express)!.hit).toBe(ex.hit);
    const o = play(input.allies, { limit: 34 });
    expect(hits(o, "store:express")).toHaveLength(2);
    for (const h of hits(o, "store:express")) expect(h.amount).toBeCloseTo(expected, 9);
    const whistle = board("express-whistle");
    expect(teamPower(whistle, SP).per[1].offense).toBe(teamPower({ ...whistle, on: whistle.on.map((x) => x && { ...x, items: [] }) }, SP).per[1].offense);
    expect(teamPower(whistle, SP).express!.whistles).toEqual([1]);
  });
});

describe("Express settlement from the played timeline", () => {
  it("counts one crash per attack and pays exactly once, including an early win and a Whistle", () => {
    const base = board("express-forward2-early-win");
    const after = battle(base, SP);
    const early = after.last!.timeline! as FightOut;
    expect(early.won).toBe(true);
    expect(times(early)).toEqual([10000 / 300, 20000 / 300]); // the old report claimed nine
    expect(after.last!.express).toEqual({ collisions: 2, fuel: 10, rail: 2 });
    const boss = board("express-forward2-boss");
    // Rebuilt in stage 2 (defect 10). The Second Plane Boss countdown is 150 Action Value, not the doubled 300, and a
    // character at base SPD takes its first turn near 100: Welt (120 Energy, starting at 60) no longer reaches his
    // Ultimate on Positive Energy alone, and the old board cast none, so it had no Whistle left to check. Tactical
    // Eyepiece's Energy on a Boss node (45) lets him cast on that first turn. Two boards keep both cases the old one
    // covered: two stars win right after the Whistle (three crashes, three Light Rail grants), one star lasts the whole
    // countdown (five crashes, Light Rail stopped at its cap of four).
    const energy = { strategies: [{ name: "Tactical Eyepiece", effect: "", rarity: "Silver" as const, planes: [1, 2, 3] }],
      environment: { name: "Positive Energy", effect: "" } };
    let whistles = 0;
    for (const [stars, won, crashed, rail] of [[2, true, 3, [1, 2, 3]], [1, false, 5, [1, 2, 3, 4]]] as const) {
      const on = boss.on.map((u, i) => u && { ...u, stars, items: i === 0 ? [EXPRESS_ITEM] : [] });
      const off = boss.off.map((u) => u && { ...u, stars });
      for (const fuel of [0, 1, 3]) for (const tick of [0, 1, 2]) {
        const s = { ...boss, tick, on, off, ...energy, tsr: { ...boss.tsr!, enh: { ...boss.tsr!.enh, fuel } } };
        const next = battle(s, SP);
        const tl = next.last!.timeline! as FightOut;
        expect([tl.limit, tl.won]).toEqual([150, won]);
        const events = crashes(tl);
        const attacks = new Set(hits(tl, "store:express").map((e) => e.attack));
        expect(events.map((e) => e.attack)).toEqual([...attacks]);
        expect(attacks.size).toBe(crashed);
        const worn = events.filter((c) => c.wearer);
        expect(worn).toHaveLength(1);
        for (const e of worn) {
          whistles++;
          expect(e.wearer).toBe("a0");
          expect(tl.events.some((x) => x.kind === "ultimate" && x.from === e.wearer && x.t === e.t && x.seq! < e.seq!)).toBe(true);
        }
        const expected = 5 * fuel * attacks.size;
        const grants = tl.events.filter((e) => e.kind === "rail");
        expect(grants.map((e) => e.stacks)).toEqual(rail);
        expect(next.last!.express).toEqual({ collisions: attacks.size, rail: grants.length, fuel: expected });
        // Four Trailblaze Silver Rail members give 45 TP after combat.
        expect(next.tsr!.tp - s.tsr.tp).toBe(45 + expected);
        expect(next.tsr!.earned - s.tsr.earned).toBe(45 + expected);
        expect(next.tsr!.consumed).toBe(s.tsr.consumed);
      }
    }
    expect(whistles).toBe(18);
  });

  it("a Whistle on a non-caster earns nothing, even when another ally casts", () => {
    // Rebuilt in stage 2 (defect 10): on the scenario's own node (150 Action Value) nobody casts any more, so the
    // refusal had nothing to refuse. The same board at the First Plane Boss, with Energy, has Welt cast at about 95.
    const s = { ...board("express-whistle-only"), node: 8, environment: { name: "Positive Energy", effect: "" },
      strategies: [{ name: "Tactical Eyepiece", effect: "", rarity: "Silver" as const, planes: [1, 2, 3] }] };
    expect(s.on.concat(s.off).filter((u) => u?.items.includes(EXPRESS_ITEM)).map((u) => u!.name)).toEqual(["Himeko • Nova"]);
    const next = battle(s, SP);
    const tl = next.last!.timeline! as FightOut;
    expect(tl.limit).toBe(180);
    expect(tl.events.some((e) => e.kind === "ultimate" && e.from === "a0")).toBe(true);
    expect(tl.events.some((e) => e.kind === "ultimate" && e.from === "a1")).toBe(false);
    expect(times(tl)).toEqual([]);
    expect(next.last!.express).toEqual({ collisions: 0, fuel: 0, rail: 0 });
  });

  it("keeps the open Reward fight without combat-phase income or Fuel", () => {
    const s = { ...board("express-forward2-fuel-rail"), plane: 0, node: 0 };
    const next = battle(s, SP);
    expect(next.last!.kind).toBe("Reward");
    expect(next.last!.timeline!.limit).toBeNull();
    expect(next.last!.express!.collisions).toBeGreaterThan(0);
    expect(next.last!.express!.fuel).toBe(0);
    expect(next.tsr!.tp).toBe(s.tsr!.tp);
    expect(next.tsr!.earned).toBe(s.tsr!.earned);
  });
});

describe("Robot and Quintet take real turns", () => {
  it.each([["main-belobog-robot", 150, 400], ["main-quintet-level2", 200, 300], ["main-summons-dot-quintet", 400, 2400]] as const)(
    "%s hits the whole wave once per action and stops on a win", (name, spd, mult) => {
      const { input, squad } = assembled(board(name));
      const helper = input.allies.find((a) => a.robot || a.quintet)!;
      expect(helper.summon!.spd).toBe(spd);
      const base = helper.robot ? input.allies.filter((a) => !a.summon && !a.idle).reduce((n, a) => n + a.hit, 0)
        : squad.per.reduce((n, p) => n + p.offense, 0) * ENGINE_ASSUMED.dmgScale;
      expect(helper.hit).toBeCloseTo(base * (mult / 100) * 0.01, 8);
      const long = play([helper], { limit: 200 });
      const short = play([helper], { limit: 200, enemies: [fe("A", 1), fe("B", 1)] });
      expect(turns(long, "a0")).toEqual(Array.from({ length: spd / 50 }, (_, i) => (i + 1) * 10000 / spd));
      expect(turns(short, "a0")).toEqual([10000 / spd]);
      for (const o of [long, short]) {
        const h = hits(o, "a0:helper");
        expect(new Set(h.map((e) => e.attack)).size).toBe(turns(o, "a0").length);
        for (const t of turns(o, "a0")) expect(h.filter((e) => e.t === t).map((e) => e.to)).toEqual(["e0", "e1"]);
        expect(o.events.at(-1)!.kind).toBe("end");
      }
      expect(hits(long, "a0:helper").every((e) => e.amount === helper.hit)).toBe(true);
      expect(short.events.at(-2)!.kind).toBe("kill");
    });

  it("Robot advances the character who actually dealt most damage", () => {
    const robot = assembled(board("main-belobog-robot")).input.allies.find((a) => a.robot)!;
    const o = play([fa("Slow", 500), fa("Fast", 50, 1), robot], { limit: 90 });
    expect(turns(o, "a1")).toEqual([50, 10000 / 150]);
    expect(turns(o, "a0")).toEqual([]);
    expect(o.events.find((e) => e.kind === "boon")).toMatchObject({ from: "a2", to: "a1", t: 10000 / 150 });
  });

  it("the Bond text cannot also grant a permanent copy of the Quintet attack bonus", () => {
    const data = SP.bonds.find((b) => b.name === "High-Cloud Quintet")!;
    const bond = { ...data, summary: "The ally squad gains 5% DMG Mitigation and after each attack gains 10% DMG Amplification." };
    const active = { ...data.levels[0], effect: "Gain 10% DMG Amplification per attack." };
    const fx = bondEffect(SP, { bond, active, count: 2, tier: "bronze", next: null },
      { placed: [], nodes: 1, isBasic: () => false, boss: false, storeLevel: 3 });
    expect(fx.squad).toEqual({ mit: 0.05 });
    expect(fx.members).toEqual({});
    expect(fx.summons[0].quintet?.amp).toBe(0.1);
  });

  it("Quintet grants DMG only after attacking, including a tie, up to six times", () => {
    const q = assembled(board("main-quintet-level2")).input.allies.find((a) => a.quintet)!;
    const o = play([fa("Pilot", 100, 1, { profile: { breaker: 0 } }), q], { limit: 400 });
    expect(o.events.filter((e) => e.kind === "quintet").map((e) => e.stacks)).toEqual([1, 2, 3, 4, 5, 6]);
    const h = hits(o, "a0:turn");
    expect(h).toHaveLength(8);
    h.forEach((e, i) => {
      const dmg = 0.1 * Math.min(i, 6);
      expect(e.amount).toBeCloseTo(100 * (1 + dmg / (1 + dmg / 4)), 8);
    });
  });
});

describe("combat rule windows use elapsed AV", () => {
  it("Delayed Returns starts exactly at 60 AV, even with an opening penalty", () => {
    const state = board("express-warp");
    const { input, squad } = assembled({ ...state, environment: { name: "Delayed Returns", effect: "" } });
    expect(input.delayedReturns).toBe(true);
    expect(squad.rules!.squad.dmg).toBeUndefined();
    const o = play([fa("Pilot", 100, 4)], { delayedReturns: input.delayedReturns, limit: 110, summoned: 2, affixes: ["Caught in Recollection"] });
    const h = hits(o, "a0:turn");
    expect(h.map((e) => e.t)).toEqual([20, 40, 60, 80, 100]);
    expect(h.map((e) => e.amount)).toEqual([100, 100, ...Array(3).fill(100 * (1 + 0.4 / 1.1))]);
  });

  it("Early Push advances only the first turn and loses 1% Strength per AV until 60", () => {
    const state = board("express-warp");
    const { input, squad } = assembled({ ...state, environment: { name: "Early Push", effect: "" } });
    expect(input.earlyPush).toBe(true);
    expect(squad.rules!.squad).toEqual({});
    const o = play([fa("Pilot", 100, 4)], { earlyPush: input.earlyPush });
    const h = hits(o, "a0:turn");
    expect(h.map((e) => e.t)).toEqual([12, 32, 52, 72, 92]);
    expect(h.map((e) => Math.round(e.amount!))).toEqual([148, 128, 108, 100, 100]);
  });
});

// Task 7 began with a review of the Express, Robot and Quintet damage code against the four damage rules it corrects
// (targets, Lucky Strike, Get Out of Jail Free Card, overkill). The review confirmed no defect there; these fights are
// its evidence, and pin how a helper's hit behaves under each rule.
describe("task 7 review: helper hits under the targeting, Lucky Strike, protection and overkill rules", () => {
  const quiet = { atk: 0, spd: 20 } as const;
  const helpers = (): FighterIn[] => [
    train(setup(2), 100),
    assembled(board("main-belobog-robot")).input.allies.find((a) => a.robot)!,
    assembled(board("main-quintet-level2")).input.allies.find((a) => a.quintet)!,
  ];

  it("a collision reaches the enemies alive when it starts, once each, and carries no overkill", () => {
    const o = play([train(setup(2), 1000)], { enemies: [fe("A", 100, quiet), fe("B", 5000, quiet), fe("C", 300, quiet)] });
    const own = hits(o, "store:express");
    expect(crashes(o).map((c) => own.filter((h) => h.attack === c.attack).map((h) => [h.to, h.amount])))
      .toEqual([[["e0", 100], ["e1", 1000], ["e2", 300]], [["e1", 1000]], [["e1", 1000]]]);
    // The 900 left over from A and the 700 from C go nowhere: a collision is one hit per enemy, not a single-target hit.
    expect(o.events.some((e) => e.effect?.endsWith(":overkill"))).toBe(false);
    expect(o.dealt[0]).toBe(3400);
  });

  it("no helper has a Lucky Strike Rate (ASSUMED): no strike on any roll, and no roll for one", () => {
    for (const helper of helpers()) {
      expect(helper.lucky, helper.name).toBe(0);
      let rolls = 0;
      // Every roll is 0: a fighter with any rate at all would strike on every hit.
      const o = simulateFight({ allies: [helper], enemies: [fe("Left", 1e8, { ...quiet, boss: true }), fe("Right", 1e8, { ...quiet, boss: true })], limit: 100, boss: false, flat: false, reviveCost: 15 }, () => { rolls++; return 0; });
      const own = o.events.filter((e) => e.kind === "hit" && e.from === "a0");
      expect(own.length, helper.name).toBeGreaterThan(1);
      expect(own.some((e) => e.lucky), helper.name).toBe(false);
      for (const e of own) expect(e.amount, helper.name).toBeCloseTo(helper.hit * (1 - ENGINE_ASSUMED.variance), 9);
      // Two rolls place the wave's two enemies on the clock (startWave); after them, one per hit: its spread.
      expect(rolls, helper.name).toBe(2 + own.length);
    }
  });

  it("Get Out of Jail Free Card holds against the collision that triggers it; the next collision is another attack", () => {
    const o = play([train(setup(2), 2000)], { enemies: [fe("Guard", 1000, quiet)], affixes: ["Get Out of Jail Free Card"] });
    const own = hits(o, "store:express");
    expect(own.map((e) => [e.t, e.amount])).toEqual([[10000 / 300, 900], [20000 / 300, 100]]);
    expect(own[0].attack).not.toBe(own[1].attack);
    // Anything else the first collision did to the Guard (Break DMG) took nothing.
    expect(o.events.filter((e) => e.kind === "hit" && e.attack === own[0].attack && e !== own[0]).every((e) => e.amount === 0)).toBe(true);
    expect(o).toMatchObject({ won: true, end: 20000 / 300 });
  });

  it("a Whistle collision is a separate attack from the Ultimate it follows: at the same moment, it can defeat the held enemy", () => {
    const wearer = fa("Pilot", 2000, 1, { profile: { ult: { cost: 40, aoe: false, mult: 1 }, energyPerAction: 40 }, energy: 20 });
    const o = play([wearer, train(setup(0, 0, [0], 0), 150)], { enemies: [fe("Guard", 1000, quiet)], affixes: ["Get Out of Jail Free Card"] });
    const ult = hits(o, "a0:ultimate"), crash = hits(o, "store:express");
    expect(ult.map((e) => [e.t, e.amount])).toEqual([[50, 900]]);
    expect(crash.map((e) => [e.t, e.amount])).toEqual([[50, 100]]);
    expect(crash[0].attack).not.toBe(ult[0].attack);
    expect(o.events.filter((e) => e.kind === "boon" && /Get Out of Jail Free Card/.test(e.text ?? ""))).toHaveLength(1);
    expect(o).toMatchObject({ won: true, end: 50 });
  });

  it("Lead by Example (ASSUMED as in 2.0.1): a helper is not ranked and its hits are neither cut nor raised", () => {
    // The Express out-damages the Pilot a hundred times over, and the Pilot is still "the ally ranked first": 75%.
    const o = play([fa("Pilot", 10), train(setup(2, 0, [], 0), 1000)], { affixes: ["Lead by Example"] });
    expect(hits(o, "store:express")).toHaveLength(6);
    expect(hits(o, "store:express").every((e) => e.amount === 1000)).toBe(true);
    expect(hits(o, "a0:turn").map((e) => e.amount)).toEqual([7.5]);
  });
});
