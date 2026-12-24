/**
 * Currency Wars 3.0, stage 1: one forward-only battle clock and who dealt what (defects 4 and 14).
 *
 * Every fight here is a hand-written FightIn played by simulateFight() alone; nothing of the run is involved.
 * The 2.0.1 timelines come from the frozen baseline and the saved 2.0.1 run (read only).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveExpress } from "../currencywars/fight/express";
import { describe, expect, it } from "vitest";
import { ENGINE_ASSUMED, simulateFight, type FightIn, type FightOut, type FighterIn } from "../currencywars/engine";
import { createClock, remainingAv } from "../currencywars/fight/clock";
import { allyId, createEffects, enemyId, type DamagePath } from "../currencywars/fight/effects";
import { buildOpposition, countdown, type NodeKind, type OppositionContext } from "../currencywars/fight/opposition";
import type { Hit } from "../currencywars/moves";
import { avLeftAt, hpAt, penaltyAt, turnOrder, turnsOf, type Timeline } from "../currencywars/timeline";
import { createRng } from "../warp/simulator";
import { fa, fe, waves5 } from "./fixtures/cw/packs";
import { atStage1 } from "./fixtures/cw/energy";

const DIR = fileURLToPath(new URL("./fixtures/cw/", import.meta.url));
const hit = (mult: number, target: Hit["target"], count = 1): Hit => ({ mult, target, count, stat: "ATK", raw: mult });
const play = (input: FightIn, seed: string): FightOut => simulateFight(atStage1(input), createRng(seed));
const brutes = (n: number, hp: number, atk: number, spd = 100) => Array.from({ length: n }, (_, i) => fe(`Brute ${i}`, hp, { atk, spd }));

/** Paths whose damage lands later than the attack that applied it. */
const DELAYED: DamagePath[] = ["dot", "burn"];

/** Everything that must hold for any fight the engine writes. */
function expectWellFormed(out: FightOut, input: FightIn, label: string): void {
  const ids = new Set(out.units.map((u) => u.id));
  const effects = new Map(out.effects.map((e) => [e.id, e]));
  expect(effects.size, `${label}: effect ids are unique`).toBe(out.effects.length);
  // Sequence and time.
  out.events.forEach((e, i) => {
    if (e.seq !== i) throw new Error(`${label}: event ${i} has sequence ${e.seq}`);
    if (i > 0 && e.t < out.events[i - 1].t) throw new Error(`${label}: time moves back at event ${i} (${out.events[i - 1].t} → ${e.t})`);
    if (!(e.t >= 0) || e.t > out.end) throw new Error(`${label}: event ${i} at ${e.t} is outside the fight (end ${out.end})`);
  });
  const last = out.events.at(-1)!;
  expect(last.kind, `${label}: the end event is last`).toBe("end");
  expect(last.t, label).toBe(out.end);
  expect(out.events.filter((e) => e.kind === "end"), `${label}: one end event`).toHaveLength(1);
  out.turns!.forEach((x, i, all) => {
    if (x.t > out.end || (i > 0 && x.t < all[i - 1].t)) throw new Error(`${label}: turn ${i} at ${x.t} is out of order or after the end (${out.end})`);
  });
  // Damage: a registered effect, an attack of the same owner, a known target, a real amount.
  const owners = new Map<number, string>();
  const moment = new Map<number, number>();
  for (const e of out.events) {
    if (e.kind !== "hit") continue;
    const effect = effects.get(e.effect ?? "");
    if (!effect) throw new Error(`${label}: damage from an unregistered effect ${e.effect}`);
    if (!Number.isInteger(e.attack) || e.attack! < 1) throw new Error(`${label}: damage from ${e.effect} has no attack id`);
    if (!e.to || !ids.has(e.to)) throw new Error(`${label}: damage from ${e.effect} has an unknown target ${e.to}`);
    if (typeof e.amount !== "number" || !Number.isFinite(e.amount) || e.amount < 0) throw new Error(`${label}: damage from ${e.effect} is ${e.amount}`);
    if (e.from !== effect.owner) throw new Error(`${label}: damage from ${effect.id} names ${e.from} as its actor, not its owner ${effect.owner}`);
    if (owners.has(e.attack!) && owners.get(e.attack!) !== effect.owner) throw new Error(`${label}: attack ${e.attack} is shared by two actors`);
    owners.set(e.attack!, effect.owner);
    // One use of a move happens at one moment; only what it leaves behind lands later.
    if (!DELAYED.includes(effect.path)) {
      if (moment.has(e.attack!) && moment.get(e.attack!) !== e.t) throw new Error(`${label}: attack ${e.attack} is spread over two moments`);
      moment.set(e.attack!, e.t);
    }
  }
  // The viewer's HP is the damage that was really taken: nobody is shown at 0 HP without a fall or a kill.
  const shown = new Map(out.units.map((u) => [u.id, u.maxHp]));
  for (const e of out.events) {
    if (!e.to) continue;
    if (e.kind === "hit") { const left = (shown.get(e.to) ?? 0) - e.amount!; if (out.units.find((u) => u.id === e.to)!.side === "ally" && e.effect!.endsWith(":burn") && left < 0.5) throw new Error(`${label}: a burn is recorded as taking ${e.to} to ${left} HP`); shown.set(e.to, left); }
    else if (e.kind === "revive") shown.set(e.to, e.amount ?? 0);
    else if (e.kind === "heal") shown.set(e.to, (shown.get(e.to) ?? 0) + (e.amount ?? 0));
  }
  // A win is the last kill: nothing is played between it and the end (no hit, HP cost, heal, shield, fall or penalty).
  if (out.won) {
    expect(out.events.at(-2)!.kind, `${label}: a win ends on its last kill`).toBe("kill");
    const lastKill = out.events.at(-2)!;
    const wave = Math.max(...out.units.filter((u) => u.side === "enemy").map((u) => u.wave ?? 1));
    expect(out.units.find((u) => u.id === lastKill.to)!.wave ?? 1, label).toBe(wave);
  }
  // The clock: the record, the engine's own sums and the reader agree.
  const charged = out.penalties.reduce((n, p) => n + p.amount, 0);
  expect(out.penalty, label).toBe(charged);
  expect(penaltyAt(out, out.end), label).toBe(charged);
  expect(out.avLeft, label).toBe(avLeftAt(out, out.end));
  expect(out.limit, label).toBe(input.limit);
  if (input.limit === null) {
    expect(out.avLeft, label).toBeNull();
    expect(charged, `${label}: nothing to take a penalty from`).toBe(0);
    return;
  }
  expect(out.avLeft, label).toBe(Math.max(0, input.limit - charged - out.end));
  expect(out.end, `${label}: the fight never outlasts its countdown`).toBeLessThanOrEqual(input.limit);
  if (!out.won) {
    expect(out.avLeft, `${label}: a fight lost to the clock ends with none left`).toBe(0);
    // Defect 4: 2.0.1 moved the end back to "limit − penalty" after a large penalty.
    expect(out.end, `${label}: the end is never before the moment the countdown ran out`).toBeGreaterThanOrEqual(input.limit - charged);
  }
  // Nothing happens once a penalty has used up the countdown, and nothing happens after the countdown has run out.
  let taken = 0;
  out.events.forEach((e, i) => {
    if (e.kind !== "end" && input.limit! - taken - e.t < 0) throw new Error(`${label}: event ${i} (${e.kind}) at ${e.t} comes after the countdown ran out`);
    taken += e.av ?? 0;
    if ((e.av ?? 0) > 0 && input.limit! - taken - e.t <= 0 && i !== out.events.length - 2) throw new Error(`${label}: event ${i} used up the countdown but ${out.events.length - 2 - i} more events follow before the end`);
  });
}

const FIGHT_AFFIXES = [
  "Speed Alternation", "Frontend Shutdown", "Backend Shutdown", "Emergency Hemostasis", "Get Out of Jail Free Card", "Lead by Example", "Hog the Stage",
  "Enervation", "Differential Treatment", "Rusting Treasury", "Caught in Recollection", "It's A Trap", "Lost Luck", "Blazing Vengeance", "Self-Defense",
  "Break and Rebuild", "Overheat Protection", "Prey on the Weak", "Extra Strike", "Heavy Footfall", "Magma Bombardment", "Cryogenic Hibernation",
  "Enemy Incoming", "Stalled on Repeat", "Carried by Inertia",
];

const WARP = resolveExpress({ express: 1, consumed: 0, enh: { fuel: 0, rail: 0, spd: 0 } }, [])!;
/** The Elation Bond's Aha at 2★, for hand-written fights. */
const BOND2 = { star: 2, strength: 0.16, dmg: 0.08, lucky: 0.08, luckyDmg: 0.08, spdAmp: 0 };
/** A squad that uses every part of the engine: kits, wiki moves, helpers, an Elation character and the Bond's Aha. */
const fullSquad = (): FighterIn[] => [
  fa("Ace", 900, 0.3, { maxHp: 900, lucky: 0.3, luckyDmg: 0.5, profile: { ult: { cost: 120, aoe: true }, dot: { share: 0.4, turns: 2 }, hpCost: 0.1 } }),
  fa("Echo", 500, 0.1, { maxHp: 700, profile: { followUp: { every: 2, mult: 0.8 }, counter: { mult: 0.6 }, taunt: true } }),
  fa("Glass", 300, 0, { maxHp: 250, stars: 1, items: 1 }),
  fa("Medic", 300, 0.2, { place: "off", profile: { heal: 0.2, shield: 0.2, advance: 0.2, energyGive: 10 } }),
  fa("Moves", 400, 0, { place: "off", profile: { moves: { entry: [hit(1, "all")], turn: [hit(0.6, "one", 3), hit(0.4, "adjacent")], ult: [hit(2, "split")], followUp: { hits: [hit(0.5, "random", 2)], every: 3, ownTurn: false }, counter: [hit(0.5, "one")], dot: { mult: 0.3, turns: 2 }, brokenHit: 1 }, ult: { cost: 100, aoe: false }, breaker: 2 } }),
  fa("Idle", 0, 0, { idle: true }),
  fa("Drone", 250, 0, { summon: { emoji: "🤖", bond: "Test Bond", spd: 250 } }),
  { ...fa("Train", 600, 0, { summon: { emoji: "🚂", bond: "Trailblaze Silver Rail", spd: 0 } }), express: WARP },
  fa("Aha", 0, 0, { summon: { emoji: "🎭", bond: "Elation", spd: 0, once: "bond:Elation" } }),
  fa("Sparxie", 350, 0.1, { lucky: 0.2, luckyDmg: 0.3 }),
];
/** Elation played by the engine (2.0.1 and the first tasks of this stage injected scripted hits and notes here). */
const SCRIPT: Pick<FightIn, "elation"> = { elation: { aha: 8, bond: BOND2, base: [0, 0, 0, 0, 0, 0, 0, 0, 0, 40000], ahaBase: 30000, cartridge: 1 } };
const SHAPES: { name: string; input: (affixes: string[]) => FightIn }[] = [
  { name: "waves", input: (affixes) => ({ allies: fullSquad(), enemies: [...waves5(6000).map((e) => ({ ...e, atk: 260, spd: 130 })), fe("Elite", 9000, { elite: true, wave: 2, atk: 320, spd: 120 })], limit: 300, reviveCost: 15, boss: false, affixes, idleItems: 4, summoned: 2, ...SCRIPT }) },
  { name: "boss", input: (affixes) => ({ allies: fullSquad(), enemies: [fe("Tyrant", 70000, { boss: true, phases: 3, atk: 380, spd: 140 })], limit: 360, reviveCost: 35, boss: true, affixes, idleItems: 4, summoned: 2, ...SCRIPT }) },
  { name: "short", input: (affixes) => ({ allies: fullSquad().slice(0, 3), enemies: [...brutes(3, 9000, 700, 170), fe("Time Assassin", 4000, { atk: 0, assassin: "time" }), fe("Squad Life Assassin", 4000, { atk: 0, assassin: "squad" })], limit: 110, reviveCost: 35, boss: false, affixes, summoned: 3 }) },
  { name: "open", input: (affixes) => ({ allies: fullSquad(), enemies: waves5(40000).map((e) => ({ ...e, atk: 300, spd: 110 })), limit: null, reviveCost: 15, boss: false, affixes, summoned: 1, ...SCRIPT }) },
];

describe("battle clock (fight/clock.ts)", () => {
  it("Action Value left is limit − elapsed − penalties, never below zero, and nothing for a fight without a limit", () => {
    expect(remainingAv(300, 0, 0)).toBe(300);
    expect(remainingAv(300, 120, 35)).toBe(145);
    expect(remainingAv(300, 290, 35)).toBe(0);
    expect(remainingAv(300, 300, 0)).toBe(0);
    expect(remainingAv(null, 120, 35)).toBeNull();
  });

  it("only moves forward, and stops the fight where a penalty uses up the countdown", () => {
    const clock = createClock(120, 6000);
    expect(clock.reach(40)).toBe(40);
    expect(clock.reach(25), "an earlier moment leaves the clock where it is").toBe(40);
    expect(clock.now).toBe(40);
    expect(clock.penalize("fall", 35, "a0")).toEqual({ t: 40, cause: "fall", amount: 35, actor: "a0" });
    expect([clock.remaining(), clock.spent]).toEqual([45, false]);
    // The very moment the countdown runs out is still in time; anything later is not.
    expect([clock.late(85), clock.late(85.001)]).toEqual([false, true]);
    clock.reach(70);
    clock.penalize("Time Assassin", 7, "e3");
    expect([clock.remaining(), clock.spent]).toEqual([8, false]);
    clock.penalize("fall", 35, "a1");
    expect([clock.remaining(), clock.spent, clock.penalty]).toEqual([0, true, 77]);
    // 2.0.1 set the time to "limit − penalty" (43) here.
    expect(clock.runOut(), "running out never moves the clock back").toBe(70);
    expect(clock.records.map((p) => p.cause)).toEqual(["fall", "Time Assassin", "fall"]);
  });

  it("records a waived penalty without charging it, and a zero penalty without stopping anything", () => {
    const clock = createClock(100, 6000);
    clock.reach(100);
    expect(clock.waive("fall", 35, "a0", "kit")).toEqual({ t: 100, cause: "fall", amount: 0, actor: "a0", waived: 35, reason: "kit" });
    clock.penalize("fall", 0, "a1");
    expect([clock.penalty, clock.remaining(), clock.spent]).toEqual([0, 0, false]);
    expect(clock.runOut()).toBe(100);
  });

  it("handles a fight without a limit explicitly: nothing left to count, penalties waived, the open horizon as its end", () => {
    const clock = createClock(null, 6000);
    clock.reach(500);
    expect(clock.penalize("fall", 15, "a0")).toEqual({ t: 500, cause: "fall", amount: 0, actor: "a0", waived: 15, reason: "no countdown" });
    expect([clock.remaining(), clock.penalty, clock.spent]).toEqual([null, 0, false]);
    expect([clock.late(6000), clock.late(6000.5)]).toEqual([false, true]);
    expect(clock.runOut()).toBe(6000);
  });
});

describe("effect ownership (fight/effects.ts)", () => {
  it("rejects a duplicate effect, an unknown owner and damage that cannot be attributed", () => {
    const fx = createEffects([allyId(0), allyId(1), enemyId(0)]);
    expect(fx.register("a0", "turn", "turn move")).toEqual({ id: "a0:turn", owner: "a0", path: "turn", source: "turn move" });
    expect(() => fx.register("a0", "turn", "turn move again")).toThrow(/already registered/);
    expect(() => fx.register("a9", "turn", "turn move")).toThrow(/unknown owner/);
    expect(() => createEffects(["a0", "a0"])).toThrow(/used twice/);
    const attack = fx.open("a0:turn");
    expect(fx.damage({ effect: "a0:turn", attack, from: "a0", to: "e0", amount: 10 })).toEqual({ effect: "a0:turn", attack });
    expect(() => fx.damage({ effect: "a0:ultimate", attack, from: "a0", to: "e0", amount: 10 })).toThrow(/not registered/);
    expect(() => fx.damage({ attack, from: "a0", to: "e0", amount: 10 })).toThrow(/no effect/);
    expect(() => fx.open("a1:turn")).toThrow(/not registered/);
    expect(() => fx.damage({ effect: "a0:turn", attack: 99, from: "a0", to: "e0", amount: 10 })).toThrow(/no known attack/);
    expect(() => fx.damage({ effect: "a0:turn", from: "a0", to: "e0", amount: 10 })).toThrow(/no known attack/);
    expect(() => fx.damage({ effect: "a0:turn", attack, from: "a0", to: "e7", amount: 10 })).toThrow(/unknown target/);
    fx.register("a1", "turn", "turn move");
    expect(() => fx.damage({ effect: "a1:turn", attack, from: "a1", to: "e0", amount: 10 }), "another actor's attack id").toThrow(/was not made by/);
    // Every instance names its actor, and the actor is the effect's owner.
    expect(() => fx.damage({ effect: "a0:turn", attack, to: "e0", amount: 10 }), "no actor").toThrow(/as its actor/);
    expect(() => fx.damage({ effect: "a0:turn", attack, from: "a1", to: "e0", amount: 10 }), "another actor's effect").toThrow(/as its actor/);
    expect(() => fx.damage({ effect: "a0:turn", attack, from: "e0", to: "e0", amount: 10 }), "the target named as the actor").toThrow(/as its actor/);
  });

  it("lets one actor own several effects, and one attack carry several hits, its Break DMG and its overkill", () => {
    const fx = createEffects(["a0", "e0", "e1"]);
    fx.register("a0", "turn", "turn move");
    fx.register("a0", "ultimate", "Ultimate");
    fx.register("a0", "break", "Weakness Break");
    fx.register("a0", "overkill", "overkill carried to the next enemy");
    fx.register("e0", "enemy", "attack");
    fx.register("e0", "enemy", "Self-Defense", "e0:self-defense");
    expect(fx.list().filter((e) => e.owner === "a0").map((e) => e.path)).toEqual(["turn", "ultimate", "break", "overkill"]);
    expect(fx.list().filter((e) => e.owner === "e0").map((e) => e.id)).toEqual(["e0:enemy", "e0:self-defense"]);
    const first = fx.open("a0:turn"), second = fx.open("a0:ultimate");
    expect(second).not.toBe(first);
    for (const effect of ["a0:turn", "a0:turn", "a0:break", "a0:overkill"]) expect(fx.damage({ effect, attack: first, from: "a0", to: "e1", amount: 5 }).attack).toBe(first);
    expect(() => fx.damage({ effect: "e0:enemy", attack: first, from: "e0", to: "a0", amount: 5 })).toThrow(/was not made by/);
    // An HP cost is damage its owner deals to itself.
    fx.register("a0", "self-cost", "HP cost of the turn move");
    expect(fx.damage({ effect: "a0:self-cost", attack: first, from: "a0", to: "a0", amount: 5 })).toEqual({ effect: "a0:self-cost", attack: first });
  });

  it("gives every use of a move its own attack id, shared by its hits, its Break DMG and its overkill", () => {
    // Four hits per turn against 3-Toughness enemies: the third turn breaks, and a kill carries its overkill on.
    const input: FightIn = { allies: [fa("Flurry", 700, 0, { profile: { moves: { turn: [hit(0.5, "one", 4)] } } }), fa("Crusher", 5000)], enemies: [fe("Wall", 60000), fe("Small", 900), fe("Next", 30000)], limit: 600, reviveCost: 15, boss: false, flat: true };
    const out = play(input, "ids");
    expectWellFormed(out, input, "ids");
    const hits = out.events.filter((e) => e.kind === "hit" && e.from?.startsWith("a"));
    const byAttack = new Map<number, typeof hits>();
    for (const e of hits) byAttack.set(e.attack!, [...(byAttack.get(e.attack!) ?? []), e]);
    const flurry = [...byAttack.values()].filter((g) => g[0].effect === "a0:turn");
    expect(flurry.length).toBeGreaterThan(2);
    expect(flurry.every((g) => g.filter((e) => e.effect === "a0:turn").length === 4), "four hits share one attack id").toBe(true);
    expect(new Set(flurry.map((g) => g[0].attack)).size, "each turn has its own id").toBe(flurry.length);
    // Crusher's first turn kills Small (the weakest) and the spare damage goes on under the same attack id.
    const carried = [...byAttack.values()].find((g) => g.some((e) => e.effect === "a1:overkill"))!;
    expect(carried.map((e) => e.effect)).toEqual(expect.arrayContaining(["a1:turn", "a1:overkill"]));
    expect(new Set(carried.map((e) => e.t)).size).toBe(1);
    const broke = out.events.find((e) => e.kind === "break")!;
    const breakDmg = out.events.find((e) => e.kind === "hit" && e.effect === `${broke.from}:break`)!;
    expect(breakDmg.attack).toBe(broke.attack);
    expect(byAttack.get(broke.attack!)!.some((e) => e.effect === `${broke.from}:turn`), "the Break DMG belongs to the attack that broke").toBe(true);
  });

  it("attributes every damage path to a registered effect of its owner", () => {
    const squad: FighterIn[] = [
      // Sparxie is an Elation character: she owns an Elation effect on top of her kit's.
      fa("Sparxie", 800, 0.2, { profile: { ult: { cost: 120, aoe: false }, dot: { share: 0.4, turns: 2 }, hpCost: 0.1 }, energy: 60 }),
      fa("Echo", 400, 0, { profile: { followUp: { every: 1, mult: 0.5 }, counter: { mult: 0.5 } } }),
      fa("Opener", 300, 0, { place: "off", profile: { moves: { entry: [hit(0.5, "all")] } } }),
      fa("Drone", 200, 0, { summon: { emoji: "🤖", bond: "Test Bond", spd: 200 } }),
      { ...fa("Train", 300, 0, { summon: { emoji: "🚂", bond: "Trailblaze Silver Rail", spd: 0 } }), express: WARP },
      fa("Aha", 0, 0, { summon: { emoji: "🎭", bond: "Elation", spd: 0, once: "bond:Elation" } }),
    ];
    // Warp now hits all enemies once. Leave Small for Drone's single-target overkill after Warp and entry.
    const input: FightIn = { allies: squad, enemies: [fe("Small", 550, { atk: 150, spd: 160 }), fe("Big", 90000, { atk: 150, spd: 160 }), fe("Other", 90000, { atk: 150, spd: 160 })], limit: 300, reviveCost: 15, boss: false, affixes: ["Magma Bombardment"], elation: { aha: 5, bond: BOND2, base: [8000, 0, 0, 0, 0, 0], ahaBase: 8000, cartridge: 1 } };
    const out = play(input, "paths");
    expectWellFormed(out, input, "paths");
    const effects = new Map(out.effects.map((e) => [e.id, e]));
    const seen = new Set(out.events.filter((e) => e.kind === "hit").map((e) => effects.get(e.effect!)!.path));
    const all: DamagePath[] = ["turn", "ultimate", "follow-up", "counter", "entry", "dot", "break", "overkill", "helper", "enemy", "burn", "self-cost", "elation", "express"];
    expect([...seen].sort()).toEqual([...all].sort());
    // Several effects on one actor; helpers and Aha own theirs. Aha's is the Elation Bond's one contribution.
    expect(out.effects.filter((e) => e.owner === "a0").map((e) => e.path)).toEqual(["turn", "ultimate", "self-cost", "dot", "break", "overkill", "elation"]);
    expect(effects.get("a3:helper")).toMatchObject({ owner: "a3", source: "Test Bond" });
    expect(effects.get("a4:express")).toMatchObject({ owner: "a4", source: "Trailblaze Silver Rail" });
    expect(out.effects.filter((e) => e.owner === "a5")).toEqual([{ id: "bond:Elation", owner: "a5", path: "elation", source: "Interplay of Tragicomedy" }]);
    expect(effects.get("e0:burn")).toMatchObject({ owner: "e0", source: "Magma Bombardment" });
    // Every damage event names its actor, the owner of its effect; 2.0.1 left burns and HP costs without one.
    const hits = out.events.filter((e) => e.kind === "hit");
    expect(hits.every((e) => e.from === effects.get(e.effect!)!.owner)).toBe(true);
    // A burn names the enemy whose attack set it, and lands on that attack's target.
    const burn = hits.find((e) => effects.get(e.effect!)!.path === "burn")!;
    const cause = hits.find((e) => e.attack === burn.attack && effects.get(e.effect!)!.path === "enemy")!;
    expect(burn.from).toMatch(/^e\d$/);
    expect([burn.from, cause.to]).toEqual([cause.from, burn.to]);
    expect(cause.t, "a burn lands after the enemy attack that set it").toBeLessThan(burn.t);
    // An HP cost names the character who paid it, as actor and as target.
    const cost = hits.find((e) => e.effect === "a0:self-cost")!;
    expect([cost.from, cost.to]).toEqual(["a0", "a0"]);
    expect(out.events.some((e) => e.kind === "hit" && e.effect === "a0:turn" && e.attack === cost.attack), "the HP cost belongs to that turn's attack").toBe(true);
    const tick = out.events.find((e) => e.kind === "hit" && e.effect === "a0:dot")!;
    expect(out.events.find((e) => e.kind === "hit" && e.attack === tick.attack && e.effect !== "a0:dot")!.t, "a DoT tick keeps the id of the attack that applied it").toBeLessThan(tick.t);
    // One use of an Elation Skill is one attack, however many hits it has ("all enemies" and 20 single hits).
    const skill = out.events.findIndex((e) => e.kind === "elation" && e.from === "a0");
    const used = out.events[skill + 1];
    expect(used).toMatchObject({ kind: "hit", effect: "a0:elation" });
    const wide = out.events.filter((e) => e.kind === "hit" && e.attack === used.attack);
    expect(wide.length).toBeGreaterThan(20);
    expect(new Set(wide.map((e) => e.effect))).toEqual(new Set(["a0:elation"]));
    expect(new Set(wide.map((e) => e.t)).size).toBe(1);
  });

  it("records the damage a burn really dealt once 1 HP is left, so the viewer's HP is the fight's", () => {
    // A 100 HP ally takes 95 at 250 (the enemy was Weakness Broken once, so it is late), then burns for 12 (12% of Max HP) on its next turns: only 4 can be taken, then nothing.
    const input: FightIn = { allies: [fa("Ember", 1, 1, { maxHp: 100 })], enemies: [fe("Torch", 1e6, { atk: 95, spd: 50 })], limit: 390, reviveCost: 15, boss: false, flat: true, affixes: ["Magma Bombardment"] };
    const out = play(input, "burn floor");
    expectWellFormed(out, input, "burn floor");
    const burns = out.events.filter((e) => e.kind === "hit" && e.effect === "e0:burn");
    // 2.0.1 and the first version of this task recorded 12 each time, and hpAt() then showed 0 HP for a character the engine kept at 1.
    expect(burns.map((e) => [e.from, e.to, e.amount])).toEqual([["e0", "a0", 4]]);
    expect(out.falls).toBe(0);
    expect(burns[0].t).toBe(300);
    expect(out.turns!.filter((x) => x.id === "a0" && x.t > 300).length, "one more burning turn takes nothing").toBe(1);
    expect(hpAt(out, burns[0].t).get("a0")).toBe(1);
    expect(hpAt(out, out.end).get("a0")).toBe(1);
  });
});

describe("one forward-only clock in the fight (defect 4)", () => {
  it("timestamps and sequence numbers never go back, over many seeds and affix sets", () => {
    const sets = [[], ...FIGHT_AFFIXES.map((a) => [a]), FIGHT_AFFIXES, FIGHT_AFFIXES.filter((_, i) => i % 2 === 0), FIGHT_AFFIXES.filter((_, i) => i % 2 === 1)];
    let fights = 0, spent = 0, ranOut = 0, won = 0;
    for (const shape of SHAPES) for (const [k, affixes] of sets.entries()) for (let seed = 0; seed < 12; seed++) {
      const label = `${shape.name} · ${affixes.length === 1 ? affixes[0] : `set ${k}`} · seed ${seed}`;
      const input = shape.input(affixes);
      const out = play(input, `tl:${shape.name}:${k}:${seed}`);
      expectWellFormed(out, input, label);
      fights++;
      if (out.won) won++;
      else if (out.limit !== null && out.end > out.limit - out.penalty) spent++;
      else ranOut++;
    }
    // The sweep reaches all three ways a fight ends.
    expect(fights).toBe(SHAPES.length * sets.length * 12);
    expect(Math.min(spent, ranOut, won)).toBeGreaterThan(10);
  }, 120_000); // Many seeded fights: about 2 s alone, up to 5 s when the whole suite runs in parallel (the default limit).

  it("stops at the current time when a penalty is larger than the time left", () => {
    // Two enemy attacks per 62.5 Action Value, each a killing blow costing 35 of a 120 countdown.
    const input: FightIn = { allies: [fa("Glass", 300, 0, { maxHp: 200 }), fa("Glass II", 300, 0, { maxHp: 200 })], enemies: brutes(2, 9000, 900, 160), limit: 120, reviveCost: 35, boss: false };
    const out = play(input, "cw3:engine:penalty");
    expectWellFormed(out, input, "penalty past the limit");
    const falls = out.events.filter((e) => e.kind === "fall");
    expect(out.falls).toBe(falls.length);
    expect(out.penalty).toBe(35 * out.falls);
    expect(out.won).toBe(false);
    // 2.0.1 ended this fight at 120 − 70 = 50, before the falls that caused it (58.9 and 63.4), and logged them after the end.
    expect(out.end).toBe(falls.at(-1)!.t);
    expect(out.end).toBeGreaterThan(120 - out.penalty);
    expect(out.avLeft).toBe(0);
    expect(out.events.slice(-3).map((e) => e.kind)).toEqual(["fall", "revive", "end"]);
    expect(out.events.at(-2)).toMatchObject({ av: 35, cause: "fall", t: out.end });
    expect(out.events.at(-1)!.text).toBe("Out of Action Value");
  });

  it("plays nothing that was still pending when the countdown is used up: no Counter, no rest of an AoE", () => {
    // The enemy has 500 HP and the Counter would kill it; the killing blow's penalty (100) is more than the time left.
    const counter: FightIn = { allies: [fa("Tank", 1000, -0.5, { maxHp: 50, profile: { counter: { mult: 1 } } })], enemies: [fe("Brute", 500, { atk: 600, spd: 200 })], limit: 80, reviveCost: 100, boss: false, flat: true };
    const out = play(counter, "pending");
    expectWellFormed(out, counter, "pending counter");
    expect(out.events.map((e) => e.kind)).toEqual(["hit", "fall", "revive", "end"]);
    // 2.0.1 let the Counter answer after the clock was gone, and the fight was won.
    expect([out.won, out.kills, out.end]).toEqual([false, 0, 50]);
    // With time left after the penalty the same Counter does answer, and wins.
    const paid = play({ ...counter, reviveCost: 15 }, "pending");
    expect(paid.won).toBe(true);
    expect(paid.events.some((e) => e.effect === "a0:counter")).toBe(true);
    expect(paid.avLeft).toBe(80 - 50 - 15);
    // A boss AoE (every third action): the first ally's fall uses up the clock, the second ally is never reached.
    const aoe: FightIn = { allies: [fa("One", 1, 0, { maxHp: 2000 }), fa("Two", 1, 0, { maxHp: 2000 })], enemies: [fe("Boss", 1e6, { boss: true, phases: 1, atk: 3000, spd: 400 })], limit: 100, reviveCost: 35, boss: false, flat: true };
    const wide = play(aoe, "aoe");
    expectWellFormed(wide, aoe, "pending AoE");
    const lastAttack = wide.events.filter((e) => e.kind === "hit").at(-1)!;
    expect(wide.events.filter((e) => e.kind === "hit" && e.attack === lastAttack.attack && e.t === wide.end)).toHaveLength(1);
  });

  it("charges repeated falls one by one, each with its cause, and the reader agrees at every moment", () => {
    const input: FightIn = { allies: [fa("Glass", 1, 0, { maxHp: 50 })], enemies: [fe("Brute", 1e6, { atk: 500, spd: 200 })], limit: 300, reviveCost: 35, boss: false };
    for (let seed = 0; seed < 20; seed++) {
      const out = play(input, `falls:${seed}`);
      expectWellFormed(out, input, `falls ${seed}`);
      expect(out.falls).toBeGreaterThanOrEqual(3);
      expect(out.penalties).toHaveLength(out.falls);
      expect(out.penalties.every((p) => p.cause === "fall" && p.amount === 35 && p.actor === "a0" && p.waived === undefined)).toBe(true);
      const revives = out.events.filter((e) => e.kind === "revive");
      expect(revives.map((e) => e.t)).toEqual(out.penalties.map((p) => p.t));
      revives.forEach((e, i) => {
        expect(e).toMatchObject({ av: 35, cause: "fall" });
        expect(avLeftAt(out, e.t)).toBe(Math.max(0, 300 - 35 * (i + 1) - e.t));
      });
      // Either the countdown ran out between two blows (end = limit − penalty) or a blow used it up (the fight stops at that blow).
      const lastBlow = out.events.filter((e) => e.kind === "fall").at(-1)!.t;
      expect(out.end === 300 - out.penalty || (out.end === lastBlow && out.end > 300 - out.penalty), `falls ${seed}: end ${out.end}, penalty ${out.penalty}`).toBe(true);
    }
  });

  it("records waived penalties (Blade), Time Assassins and Caught in Recollection with their causes", () => {
    const blade: FightIn = { allies: [fa("Blade", 1, 0, { maxHp: 50, profile: { noPenalty: true } })], enemies: [fe("Brute", 1e6, { atk: 500, spd: 200 })], limit: 300, reviveCost: 35, boss: false };
    const waived = play(blade, "k");
    expectWellFormed(waived, blade, "Blade");
    expect(waived.falls).toBeGreaterThan(3);
    expect(waived.penalty).toBe(0);
    expect(waived.penalties).toHaveLength(waived.falls);
    expect(waived.penalties.every((p) => p.cause === "fall" && p.amount === 0 && p.waived === 35 && p.reason === "kit")).toBe(true);
    expect(waived.events.filter((e) => e.kind === "revive").every((e) => e.av === 0 && e.waived === 35 && !/Action Value/.test(e.text ?? ""))).toBe(true);
    expect([waived.end, waived.avLeft]).toEqual([300, 0]);

    const assassin: FightIn = { allies: [fa("A", 1)], enemies: [fe("Wall", 1e6), fe("Time Assassin", 1e6, { assassin: "time", atk: 0 })], limit: 300, reviveCost: 15, boss: false, flat: true };
    const cut = play(assassin, "af");
    expectWellFormed(cut, assassin, "Time Assassin");
    expect(cut.penalties).toEqual([{ t: 100, cause: "Time Assassin", amount: 7, actor: "e1" }, { t: 200, cause: "Time Assassin", amount: 7, actor: "e1" }]);
    expect(cut.end).toBe(300 - 14);

    const recollection: FightIn = { allies: [fa("A", 1)], enemies: [fe("Wall", 1e6)], limit: 300, reviveCost: 15, boss: false, flat: true, affixes: ["Caught in Recollection"], summoned: 3 };
    const start = play(recollection, "r");
    expectWellFormed(start, recollection, "Caught in Recollection");
    // 2.0.1 took the 15 off without an event, so the battle viewer never showed it.
    expect(start.events[0]).toMatchObject({ t: 0, seq: 0, kind: "boon", av: 15, cause: "Caught in Recollection" });
    expect(start.penalties).toEqual([{ t: 0, cause: "Caught in Recollection", amount: 15, actor: undefined }]);
    expect([avLeftAt(start, 0), start.end, start.avLeft]).toEqual([285, 285, 0]);
    expect(play({ ...recollection, summoned: 0 }, "r").penalties).toEqual([]);
    // More penalty than countdown at the start: the fight is over before anyone acts.
    const none = play({ ...recollection, limit: 60, summoned: 20, allies: [fa("A", 1, 0, { profile: { shield: 0.2, moves: { entry: [hit(1, "all")] } } })] }, "r");
    expect(none.events.map((e) => e.kind)).toEqual(["boon", "end"]);
    expect([none.end, none.won, none.avLeft, none.turns]).toEqual([0, false, 0, []]);
  });

  it("an early win ends the fight for everyone: delayed and Frozen actors never take their pending turn", () => {
    // Glass stands in front and falls (Frozen by Cryogenic Hibernation, pushed back by Heavy Footfall and It's A Trap); Carry wins from behind.
    const input: FightIn = { allies: [fa("Glass", 50, 0, { maxHp: 500 }), fa("Carry", 9000, 0.6, { place: "off" })], enemies: brutes(4, 6000, 400, 180), limit: 600, reviveCost: 15, boss: false, affixes: ["It's A Trap", "Heavy Footfall", "Cryogenic Hibernation"] };
    let trapped = 0, frozenSeen = 0, frozenAtTheEnd = 0;
    for (let seed = 0; seed < 30; seed++) {
      const out = play(input, `early:${seed}`);
      expectWellFormed(out, input, `early win ${seed}`);
      expect(out.won, `seed ${seed}`).toBe(true);
      expect(out.end).toBeLessThan(600 - out.penalty);
      expect(out.avLeft).toBe(600 - out.penalty - out.end);
      expect(out.avLeft!).toBeGreaterThan(0);
      // The last kill, then the end: nothing in between and nothing after.
      expect(out.events.slice(-2).map((e) => e.kind)).toEqual(["kill", "end"]);
      expect(out.events.at(-2)!.t).toBe(out.end);
      expect(out.turns!.every((x) => x.t <= out.end)).toBe(true);
      expect(turnOrder(out, out.end).next).toEqual([]);
      const hp = hpAt(out, out.end);
      expect(out.units.filter((u) => u.side === "enemy").every((u) => hp.get(u.id) === 0)).toBe(true);
      expect(out.events.some((e) => e.kind === "fall"), `seed ${seed}`).toBe(true);
      if (out.events.some((e) => /is Frozen/.test(e.text ?? ""))) frozenSeen++;
      if (out.events.some((e) => /It's A Trap/.test(e.text ?? ""))) { trapped++; expect(out.events.find((e) => /It's A Trap/.test(e.text ?? ""))!.t).toBe(0); }
      // Glass's last fall left two Frozen turns; when the fight ends before both are spent, they are simply never taken.
      const lastFall = out.events.filter((e) => e.kind === "fall").at(-1)!;
      const frozenSince = out.events.filter((e) => /is Frozen/.test(e.text ?? "") && (e.seq ?? 0) > (lastFall.seq ?? 0)).length;
      if (frozenSince < 2) frozenAtTheEnd++;
    }
    // Some seeds trap Glass at the start, some show Glass Frozen on a turn, and most end with Frozen turns still pending.
    expect(trapped).toBeGreaterThan(3);
    expect(frozenSeen).toBeGreaterThan(3);
    expect(frozenAtTheEnd).toBeGreaterThan(3);
  });

  it("a fight without a limit has no countdown to run out: it ends on the last kill or at the open horizon", () => {
    const lost: FightIn = { allies: [fa("Glass", 10, 0, { maxHp: 100 })], enemies: [fe("Wall", 1e9, { atk: 400, spd: 60 })], limit: null, reviveCost: 15, boss: false };
    const open = play(lost, "open");
    expectWellFormed(open, lost, "open loss");
    expect([open.won, open.end, open.limit, open.avLeft]).toEqual([false, ENGINE_ASSUMED.openEnd, null, null]);
    expect(open.events.at(-1)!.text).toBe("Fight over");
    expect(open.falls).toBeGreaterThan(5);
    // Nothing to take a penalty from: every one is recorded as waived, and the revive says nothing about Action Value.
    expect(open.penalty).toBe(0);
    expect(open.penalties).toHaveLength(open.falls);
    expect(open.penalties.every((p) => p.amount === 0 && p.waived === 15 && p.reason === "no countdown")).toBe(true);
    expect(open.events.filter((e) => e.kind === "revive").every((e) => e.av === 0 && !/Action Value/.test(e.text ?? ""))).toBe(true);
    expect([avLeftAt(open, 0), avLeftAt(open, open.end)]).toEqual([null, null]);
    const winIn: FightIn = { ...lost, allies: [fa("Strong", 5000)], enemies: waves5(3000) };
    const win = play(winIn, "open");
    expectWellFormed(win, winIn, "open win");
    expect([win.won, win.avLeft]).toEqual([true, null]);
    expect(win.end).toBeLessThan(1000);
    // A boss fight without a limit never enters Ultimate Instant (there is no "less than 100 left").
    const boss = play({ allies: [fa("A", 100)], enemies: [fe("Boss", 1e9, { boss: true, phases: 2 })], limit: null, reviveCost: 15, boss: true, flat: true }, "open");
    expect(boss.events.some((e) => /Ultimate Instant/.test(e.text ?? ""))).toBe(false);
  });

  it("Ultimate Instant starts when the clock, penalties included, shows less than 100", () => {
    const input: FightIn = { allies: [fa("A", 1, 0, { maxHp: 1e9 })], enemies: [fe("Boss", 1e9, { boss: true, phases: 1, atk: 1 }), fe("Time Assassin", 1e9, { assassin: "time", atk: 0, spd: 400 })], limit: 300, reviveCost: 15, boss: true, flat: true };
    const out = play(input, "instant");
    expectWellFormed(out, input, "Ultimate Instant");
    const instant = out.events.find((e) => /Ultimate Instant/.test(e.text ?? ""))!;
    // The Time Assassin acts every 25 Action Value (−7 each): 300 − 6 × 7 − 150 = 108, then 300 − 7 × 7 − 175 = 76.
    expect(instant.t).toBe(175);
    expect(avLeftAt(out, 150)).toBe(108);
    expect(avLeftAt(out, instant.t)).toBeLessThan(100);
    expect(out.events.filter((e) => /Ultimate Instant/.test(e.text ?? ""))).toHaveLength(1);
  });

  it("same input and seed, same fight", () => {
    for (const shape of SHAPES) {
      const a = play(shape.input(["Heavy Footfall", "Magma Bombardment"]), "same"), b = play(shape.input(["Heavy Footfall", "Magma Bombardment"]), "same");
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    }
  });
});

describe("nothing is played after the fight is won", () => {
  const kinds = (out: FightOut) => out.events.map((e) => e.kind);

  it("an area attack stops when a Counter defeats the last enemy: the allies not reached yet are not hit", () => {
    // The boss acts every 25 Action Value; its third action (75) is an area attack. Each Counter deals 100 of its 250 HP.
    const input: FightIn = { allies: [fa("Guard", 100, -0.9, { maxHp: 1e6, profile: { counter: { mult: 1 }, taunt: true } }), fa("Glass", 1, -0.9, { maxHp: 50 })], enemies: [fe("Boss", 250, { boss: true, phases: 1, atk: 100, spd: 400 })], limit: 300, reviveCost: 35, boss: false, flat: true };
    let checked = 0;
    for (let seed = 0; seed < 40 && checked < 5; seed++) {
      const out = play(input, `aoe counter:${seed}`);
      expectWellFormed(out, input, `lethal Counter ${seed}`);
      // Seeds where the first two (single-target) attacks both went to Guard: Glass is untouched when the area attack starts.
      if (out.falls > 0 && out.events.find((e) => e.kind === "fall")!.t < 75) continue;
      checked++;
      // 2.0.1 and the first version of this task went on to hit Glass after the win: a fall, and 35 off a clock that had stopped.
      // Since stage 2 a "counter" event opens the Counter: who answers which enemy.
      expect(out.events.slice(-5).map((e) => [e.kind, e.from, e.to])).toEqual([["hit", "e0", "a0"], ["counter", "a0", "e0"], ["hit", "a0", "e0"], ["kill", undefined, "e0"], ["end", undefined, undefined]]);
      expect(out.events.some((e) => e.to === "a1" && e.t === 75), "Glass is never reached").toBe(false);
      expect([out.won, out.end, out.falls, out.penalty, out.avLeft]).toEqual([true, 75, 0, 0, 225]);
    }
    expect(checked).toBe(5);
  });

  it("a defeated enemy's area attack stops even when the fight goes on", () => {
    // The same area attack with a second enemy alive: the dead boss does not go on to hit Glass.
    const input: FightIn = { allies: [fa("Guard", 100, -0.9, { maxHp: 1e6, profile: { counter: { mult: 1 }, taunt: true } }), fa("Glass", 1, -0.9, { maxHp: 1e6 })], enemies: [fe("Boss", 250, { boss: true, phases: 1, atk: 100, spd: 400 }), fe("Wall", 1e6, { atk: 0, spd: 20 })], limit: 300, reviveCost: 35, boss: false, flat: true };
    let checked = 0;
    for (let seed = 0; seed < 60 && checked < 5; seed++) {
      const out = play(input, `aoe dead:${seed}`);
      expectWellFormed(out, input, `dead attacker ${seed}`);
      const kill = out.events.find((e) => e.kind === "kill")!;
      // Seeds where the boss dies during its area attack at 75, to the Counter that answers the hit on Guard.
      if (kill.t !== 75 || out.events.filter((e) => e.kind === "hit" && e.from === "e0" && e.to === "a0").length !== 3) continue;
      checked++;
      expect(out.events.some((e) => e.kind === "hit" && e.from === "e0" && (e.seq ?? 0) > kill.seq!), "no hit from the boss after its defeat").toBe(false);
      expect(out.events.some((e) => e.kind === "hit" && e.from === "e0" && e.to === "a1" && e.t === 75)).toBe(false);
      expect(out.won).toBe(false);
    }
    expect(checked).toBe(5);
  });

  it("an entry win ends at the actual kill with the whole countdown left", () => {
    const input: FightIn = { allies: [fa("Opener", 300, 0, { profile: { moves: { entry: [hit(1, "all")] } } })],
      enemies: [fe("Target", 10)], limit: 300, reviveCost: 15, boss: false };
    const o = play(input, "entry");
    expect(o.events.find((e) => e.kind === "kill")!.t).toBe(0);
    expect(o).toMatchObject({ end: 0, avLeft: 300, won: true });
    expectWellFormed(o, input, "entry");
  });

  it("a lethal Ultimate ends the turn: no turn move, no HP cost, no heal", () => {
    // Blood starts with a full Ultimate; every turn also costs 10% HP and heals. Scratch has taken damage to heal.
    const squad = (ultMult: number): FighterIn[] => [fa("Blood", 1000, 0, { maxHp: 2500, energy: 60, profile: { ult: { cost: 120, aoe: false, mult: ultMult }, hpCost: 0.1, heal: 0.1, shield: 0.1 } }), fa("Scratch", 1, -0.9, { maxHp: 1000 })];
    const input = (ultMult: number): FightIn => ({ allies: squad(ultMult), enemies: [fe("Last", 2000, { atk: 300, spd: 200 })], limit: 300, reviveCost: 15, boss: false, flat: true });
    const out = play(input(3), "lethal ultimate");
    expectWellFormed(out, input(3), "lethal Ultimate");
    // The enemy acts at 50 (a hit), Blood at 100: the Ultimate (3000) defeats it.
    // 2.0.1 and the first version of this task then paid the turn move's HP cost and healed: "… kill, hit, heal, end".
    expect(kinds(out).slice(-4)).toEqual(["ultimate", "hit", "kill", "end"]);
    expect(out.events.some((e) => e.effect === "a0:self-cost" || e.effect === "a0:turn" || e.kind === "heal")).toBe(false);
    expect([out.won, out.end, out.ultimates]).toEqual([true, 100, 1]);
    // The same turn when the Ultimate does not defeat it: the turn move follows, with its cost and the heal.
    const on = play(input(1), "lethal ultimate");
    expectWellFormed(on, input(1), "Ultimate, then the turn");
    const turn = on.events.filter((e) => e.t === 100).map((e) => e.effect ?? e.kind);
    expect(turn.slice(0, 5)).toEqual(["ultimate", "a0:ultimate", "a0:self-cost", "a0:turn", "kill"]);
    expect(on.won).toBe(true);
    expect(kinds(on).slice(-2)).toEqual(["kill", "end"]);
  });

  it("a lethal Follow-Up ATK ends the turn of the ally it answered: no heal follows", () => {
    // Lead's turn move leaves the enemy alive; Echo's Follow-Up ATK defeats it. Lead's heal and shield never come.
    const input: FightIn = { allies: [fa("Lead", 1000, 0, { profile: { heal: 0.2, shield: 0.2, energyGive: 10 } }), fa("Echo", 1000, -0.9, { place: "off", profile: { followUp: { every: 1, mult: 1 } } }), fa("Scratch", 1, -0.9, { maxHp: 1000 })], enemies: [fe("Last", 1800, { atk: 300, spd: 200 })], limit: 300, reviveCost: 15, boss: false, flat: true };
    const out = play(input, "lethal follow-up");
    expectWellFormed(out, input, "lethal Follow-Up");
    expect(out.events.slice(-4).map((e) => e.effect ?? e.kind)).toEqual(["a0:turn", "a1:follow-up", "kill", "end"]);
    expect(out.events.filter((e) => e.kind === "heal")).toEqual([]);
    expect(out.events.filter((e) => e.kind === "shield").every((e) => e.t === 0), "only the opening shield").toBe(true);
    expect([out.won, out.end]).toEqual([true, 100]);
    // A wave that is cleared mid-turn, with another to come, is not a win: the turn goes on and the heal is played.
    const waves: FightIn = { ...input, enemies: [fe("First", 1800, { atk: 300, spd: 200 }), fe("Second", 1e6, { wave: 2, atk: 0 })] };
    const more = play(waves, "lethal follow-up");
    expectWellFormed(more, waves, "wave cleared mid-turn");
    expect(more.events.filter((e) => e.t === 100).map((e) => e.effect ?? e.kind)).toEqual(["a0:turn", "a1:follow-up", "kill", "heal", "wave"]);
  });

  it("no HP cost is paid for a turn move that has nobody left to hit", () => {
    // The Ultimate clears wave 1; the turn move has no target until wave 2 arrives, so its cost is not paid.
    const input: FightIn = { allies: [fa("Blood", 1000, 0, { maxHp: 2500, energy: 60, profile: { ult: { cost: 120, aoe: false }, hpCost: 0.1 } })], enemies: [fe("First", 2500, { atk: 0 }), fe("Second", 1e6, { wave: 2, atk: 0 })], limit: 300, reviveCost: 15, boss: false, flat: true };
    const out = play(input, "no target");
    expectWellFormed(out, input, "no target");
    expect(out.events.filter((e) => e.t === 100).map((e) => e.effect ?? e.kind)).toEqual(["ultimate", "a0:ultimate", "kill", "wave"]);
    const costs = out.events.filter((e) => e.effect === "a0:self-cost");
    expect(costs.length).toBeGreaterThan(0);
    // Every HP cost that is paid belongs to an attack that hit.
    expect(costs.every((c) => out.events.some((e) => e.effect === "a0:turn" && e.attack === c.attack))).toBe(true);
  });
});

describe("a move that is not used is not counted", () => {
  // Caster acts every 100 Action Value and opens with an Ultimate (3,000). No enemy acts within the countdown.
  const caster = (profile: FighterIn["profile"] = {}) => fa("Caster", 1000, 0, { energy: 60, profile: { ult: { cost: 120, aoe: false }, ...profile } });
  /** Two waves: the Ultimate at 100 clears the first, so Caster's turn move at 100 has nobody to hit. */
  const twoWaves = (allies: FighterIn[]): FightIn => ({ allies, enemies: [fe("First", 2500, { atk: 0, spd: 20 }), fe("Second", 1e9, { wave: 2, atk: 0, spd: 20 })], limit: 450, reviveCost: 15, boss: false, flat: true });
  /** One wave that outlasts the Ultimate: Ultimate and turn move are both used at 100. */
  const oneWave = (allies: FighterIn[]): FightIn => ({ ...twoWaves(allies), enemies: [fe("Wall", 1e9, { atk: 0, spd: 20 })] });
  const followUps = (out: FightOut, id: string) => [...new Set(out.events.filter((e) => e.effect === `${id}:follow-up`).map((e) => e.t))];
  const ECHOES: { name: string; echo: (every: number) => FighterIn["profile"] }[] = [
    { name: "kit", echo: (every) => ({ followUp: { every, mult: 1 } }) },
    { name: "wiki move", echo: (every) => ({ moves: { followUp: { hits: [hit(1, "one")], every, ownTurn: false } } }) },
  ];

  for (const { name, echo } of ECHOES) {
    it(`a squadmate's Follow-Up ATK counts the attacks that were made, across a wave cleared by an Ultimate (${name})`, () => {
      const squad = (every: number) => [caster(), fa("Echo", 100, -0.9, { place: "off", profile: echo(every) })];
      // Attacks made: the Ultimate at 100, then a turn move at 200, 300 and 400.
      // Before, the turn move that was never used at 100 was counted too: every 2 answered at 300 only, every 3 at 200.
      const two = play(twoWaves(squad(2)), "counted"), three = play(twoWaves(squad(3)), "counted");
      expectWellFormed(two, twoWaves(squad(2)), `every 2 (${name})`);
      expectWellFormed(three, twoWaves(squad(3)), `every 3 (${name})`);
      expect(two.events.filter((e) => e.t === 100).map((e) => e.effect ?? e.kind)).toEqual(["ultimate", "a0:ultimate", "kill", "wave"]);
      expect(followUps(two, "a1")).toEqual([200, 400]);
      expect(followUps(three, "a1")).toEqual([300]);
      // Each answer follows an attack that was really made at that moment.
      for (const out of [two, three]) for (const t of followUps(out, "a1")) expect(out.events.some((e) => e.t === t && e.effect === "a0:turn")).toBe(true);
      // With no wave to clear, the Ultimate and the turn move at 100 are two attacks, as before.
      expect(followUps(play(oneWave(squad(2)), "counted"), "a1")).toEqual([100, 300]);
      expect(followUps(play(oneWave(squad(3)), "counted"), "a1")).toEqual([200]);
    });
  }

  it("a Follow-Up ATK charged by the character's own Skill gains no point from a turn move that was not used", () => {
    // "After using Skill … gains 1 point", a Follow-Up ATK at 2 points.
    const solo = () => [caster({ moves: { followUp: { hits: [hit(1, "one")], every: 1, ownTurn: true, ownEvery: 2 } } })];
    const out = play(twoWaves(solo()), "own points");
    expectWellFormed(out, twoWaves(solo()), "own points");
    // Turn moves used at 200, 300 and 400: the second point comes at 300. Before, the unused one at 100 counted: 200 and 400.
    expect(followUps(out, "a0")).toEqual([300]);
    // With the turn move used at 100 as well: 200 and 400.
    expect(followUps(play(oneWave(solo()), "own points"), "a0")).toEqual([200, 400]);
  });
});

describe("Ultimate Instant follows the clock, not the turn order", () => {
  it("a fall that brings the countdown under 100 doubles the Counter that answers it", () => {
    // 160 on the clock; the boss hits at 50 and the fall costs 35: 75 left. The Counter (100) must deal 200 to the 150 HP boss.
    const input: FightIn = { allies: [fa("Riposte", 100, -0.9, { maxHp: 50, profile: { counter: { mult: 1 } } })], enemies: [fe("Boss", 150, { boss: true, phases: 1, atk: 500, spd: 200 })], limit: 160, reviveCost: 35, boss: true, flat: true };
    const out = play(input, "instant counter");
    expectWellFormed(out, input, "Ultimate Instant before a Counter");
    // The first version of this task looked only before each scheduled action: the Counter dealt 100 and the fight was lost.
    // Since stage 2 a "counter" event opens the Counter (after Ultimate Instant, before its hit).
    expect(out.events.map((e) => e.kind)).toEqual(["hit", "fall", "revive", "ultimate", "counter", "hit", "kill", "end"]);
    expect(out.events[3]).toMatchObject({ t: 50, text: expect.stringMatching(/Ultimate Instant/) });
    expect(out.events[4]).toMatchObject({ t: 50, effect: "a0:counter", from: "a0", to: "e0", answers: out.events[0].attack, stacks: 1 });
    expect(out.events[5]).toMatchObject({ t: 50, effect: "a0:counter", from: "a0", to: "e0", amount: 150, attack: out.events[4].attack });
    expect(avLeftAt(out, 50)).toBe(75);
    expect([out.won, out.end, out.avLeft]).toEqual([true, 50, 75]);
    // With 15 for the fall, 95 is left: also under 100. With 5, 105 is left: the Counter deals 100 and the boss survives it.
    expect(play({ ...input, reviveCost: 15 }, "instant counter").won).toBe(true);
    const plain = play({ ...input, reviveCost: 5 }, "instant counter");
    expect(plain.events.find((e) => e.kind === "hit" && e.effect === "a0:counter")).toMatchObject({ t: 50, amount: 100 });
    expect(plain.events.filter((e) => /Ultimate Instant/.test(e.text ?? "")).every((e) => e.t > 50)).toBe(true);
    // A penalty that uses up the countdown ends the fight instead: no Ultimate Instant, no Counter.
    const gone = play({ ...input, reviveCost: 110 }, "instant counter");
    expect(gone.events.map((e) => e.kind)).toEqual(["hit", "fall", "revive", "end"]);
  });

  it("starts at the moment of the penalty that crossed the line, and from the start when the countdown is that short", () => {
    // A Time Assassin's cut is the moment the clock goes under 100.
    const input: FightIn = { allies: [fa("A", 1, 0, { maxHp: 1e9 })], enemies: [fe("Boss", 1e9, { boss: true, phases: 1, atk: 1, spd: 20 }), fe("Time Assassin", 1e9, { assassin: "time", atk: 0, spd: 200 })], limit: 160, reviveCost: 15, boss: true, flat: true };
    const out = play(input, "instant assassin");
    expectWellFormed(out, input, "Ultimate Instant on a Time Assassin's cut");
    // At 50: 160 − 50 = 110, then −7 = 103. At 100 the clock itself is under 100 before anyone acts.
    const cut = play({ ...input, limit: 156 }, "instant assassin");
    const at = (o: FightOut) => o.events.findIndex((e) => /Ultimate Instant/.test(e.text ?? ""));
    expect(out.events[at(out)].t).toBe(100);
    // 156 − 50 = 106, then −7 = 99: Ultimate Instant follows the cut at once, at 50.
    expect(cut.events[at(cut)].t).toBe(50);
    expect(cut.events[at(cut) - 1]).toMatchObject({ t: 50, av: 7, cause: "Time Assassin" });
    // A boss fight that starts with less than 100: on from the first event, so an entry move is doubled too.
    const short: FightIn = { allies: [fa("Opener", 100, 0, { profile: { moves: { entry: [hit(1, "one")] } } })], enemies: [fe("Boss", 1e9, { boss: true, phases: 1, atk: 1 })], limit: 90, reviveCost: 15, boss: true, flat: true };
    const early = play(short, "instant start");
    expectWellFormed(early, short, "Ultimate Instant from the start");
    expect(early.events[0]).toMatchObject({ t: 0, kind: "ultimate" });
    expect(early.events[1]).toMatchObject({ t: 0, effect: "a0:entry", amount: 200 });
  });

  it("is read when Aha's turn moves the clock, not only when a character acts", () => {
    // 160 on the clock, the character's first action at 100. Aha (SPD 160: 80 × (1 + 100% SPD Amplification)) acts at
    // 62.5, which leaves 97.5. This test used a scripted note at 70 until Elation moved onto the timeline; a note was
    // once written with 90 left and Ultimate Instant only started at the action at 100.
    const bond = { star: 1, strength: 0, dmg: 0, lucky: 0, luckyDmg: 0, spdAmp: 1 };
    const input: FightIn = { allies: [fa("A", 100, 0, { maxHp: 1e9 }), fa("Aha", 0, 0, { summon: { emoji: "🎭", bond: "Elation", spd: 0, once: "bond:Elation" } })], enemies: [fe("Boss", 1e9, { boss: true, phases: 1, atk: 1, spd: 20 })], limit: 160, reviveCost: 15, boss: true, flat: true,
      elation: { aha: 1, bond, base: [0, 0], ahaBase: 10000, cartridge: 1 } };
    const out = play(input, "instant aha");
    expectWellFormed(out, input, "Ultimate Instant at Aha's turn");
    expect(out.events.slice(0, 5).map((e) => [e.t, e.kind])).toEqual([[0, "punchline"], [62.5, "ultimate"], [62.5, "aha"], [62.5, "elation"], [62.5, "hit"]]);
    expect(out.events[1].text).toBe("Ultimate Instant: the squad deals 200% DMG");
    expect([avLeftAt(out, 62), avLeftAt(out, 62.5)]).toEqual([98, 97.5]);
    // Aha's first hit is already doubled: 100% × 10000 × the ASSUMED Elation scale (0.006) × 200%.
    expect(out.events[4]).toMatchObject({ effect: "bond:Elation", from: "a1", amount: 120 });
    expect(out.events.find((e) => e.effect === "a0:turn")).toMatchObject({ t: 100, amount: 200 });
    expect(out.events.filter((e) => /Ultimate Instant/.test(e.text ?? ""))).toHaveLength(1);
  });
});

describe("countdown affixes change only the clock (defect 14)", () => {
  const ctx = (kind: NodeKind, active: string[]): OppositionContext => ({
    kind, plane: 0, countdown: countdown(kind, [150, 180], active), boost: { atk: 0, hp: 0, spd: 0 },
    active, siphoned: 0, frenzied: false, companion: 1, weakened: 0, strength: 100, trotterMult: 1,
    opponent: { name: "Test", normals: ["A", "B"], elites: ["C"], bosses: ["D"] }, hardEncounter: false, lastCombat: kind === "Combat",
  });
  const hpOf = (c: OppositionContext) => buildOpposition(c, () => 0.25).enemies.map((e) => e.hp);
  // The wiki's text: Showdown Impending, Boss −30 and Encounter +20; Satisfying Brawl, Combat −30 and Boss +20.
  const AMOUNT: Record<string, Partial<Record<NodeKind, number>>> = {
    "Showdown Impending": { Boss: -30, Encounter: 20 },
    "Satisfying Brawl": { Combat: -30, Strategy: -30, Boss: 20 },
  };

  it("each one moves the limit by exactly its amount and leaves every enemy's HP as it was", () => {
    for (const [affix, amounts] of Object.entries(AMOUNT)) for (const kind of ["Combat", "Strategy", "Encounter", "Boss"] as NodeKind[]) {
      const plain = ctx(kind, []), changed = ctx(kind, [affix]);
      const want = amounts[kind] ?? 0;
      expect(changed.countdown, `${affix} at ${kind}`).toEqual({ base: plain.countdown!.base, affix: want, limit: plain.countdown!.limit + want });
      // 2.0.1 sized HP from the changed limit: a Boss under Showdown Impending had 330/360 of its HP.
      expect(hpOf(changed), `${affix} at ${kind}`).toEqual(hpOf(plain));
      expect(hpOf(plain).every((hp) => hp > 0)).toBe(true);
    }
    const both = ctx("Boss", ["Showdown Impending", "Satisfying Brawl"]);
    // Corrected in stage 2 (defect 10): this expected the doubled base, 360 and 350. The Boss value 180 is the whole countdown.
    expect(both.countdown).toEqual({ base: 180, affix: -10, limit: 170 });
    expect(hpOf(both)).toEqual(hpOf(ctx("Boss", [])));
  });

  it("a Reward node has no countdown and keeps its own HP size", () => {
    const reward = ctx("Reward", ["Showdown Impending", "Satisfying Brawl"]);
    expect(reward.countdown).toBeNull();
    expect(hpOf(reward)).toEqual(hpOf(ctx("Reward", [])));
  });
});

describe("reading timelines: 3.0 and 2.0.1", () => {
  interface Legacy { golden: { records: { scenarios: { name: string; fight: Timeline & { penalty: number } }[]; engine: { name: string; fight: Timeline & { penalty: number } }[] } } }
  const legacy = JSON.parse(readFileSync(join(DIR, "baseline-2.0.1.json"), "utf8")) as Legacy;
  const saved = JSON.parse(readFileSync(join(DIR, "saved-runs-2.0.1", "result-with-report.json"), "utf8")) as { last: { timeline: Timeline } };

  it("reads every 2.0.1 timeline, which has no sequence numbers, ids or causes", () => {
    const all: { name: string; tl: Timeline }[] = [...legacy.golden.records.scenarios, ...legacy.golden.records.engine].map((r) => ({ name: r.name, tl: r.fight }));
    all.push({ name: "saved run", tl: saved.last.timeline });
    expect(all.length).toBeGreaterThan(50);
    for (const { name, tl } of all) {
      expect(tl.events.some((e) => e.seq !== undefined || e.effect !== undefined || e.attack !== undefined), name).toBe(false);
      for (const t of [0, tl.end / 2, tl.end]) {
        const hp = hpAt(tl, t);
        for (const u of tl.units) { const x = hp.get(u.id)!; if (!(x >= 0 && x <= u.maxHp)) throw new Error(`${name}: ${u.name} has ${x} HP at ${t}`); }
        const order = turnOrder(tl, t);
        expect(order.next.every((x) => x.t > t && x.t <= tl.end), name).toBe(true);
        const left = avLeftAt(tl, t);
        if (tl.limit === null) expect(left, name).toBeNull();
        else expect(left, name).toBe(Math.max(0, tl.limit - penaltyAt(tl, t) - t));
      }
      expect(avLeftAt(tl, 0), name).toBe(tl.limit);
      expect(turnsOf(tl).length, name).toBeGreaterThan(0);
    }
  });

  it("reads a 2.0.1 fight that was rewound, and the same fight as 3.0 plays it", () => {
    const old = legacy.golden.records.engine.find((r) => r.name === "engine-penalty-past-limit")!.fight;
    // As 2.0.1 left it: the end (50) is before the falls that caused it, and the end event is not the last one.
    expect(old.end).toBe(50);
    expect(old.events.at(-1)!.kind).not.toBe("end");
    expect(old.events.some((e) => e.t > old.end)).toBe(true);
    expect(avLeftAt(old, old.end)).toBe(70);
    expect(hpAt(old, old.end).get("a0")).toBeGreaterThan(0);
    const now = play({ allies: [fa("Glass", 300, 0, { maxHp: 200 }), fa("Glass II", 300, 0, { maxHp: 200 })], enemies: brutes(2, 9000, 900, 160), limit: 120, reviveCost: 35, boss: false }, "cw3:engine:penalty");
    // The same blows at the same moments; only the end is where the fight really stopped.
    const blows = (tl: Timeline) => tl.events.filter((e) => e.kind === "fall").map((e) => Math.round(e.t));
    expect(blows(now)).toEqual(blows(old));
    expect(now.events.every((e) => e.t <= now.end)).toBe(true);
    expect([avLeftAt(now, now.end), now.avLeft]).toEqual([0, 0]);
  });

  it("the readers need neither sequence numbers nor recorded turns", () => {
    const out = play(SHAPES[0].input(["Heavy Footfall"]), "strip");
    const bare: Timeline = { units: out.units, end: out.end, limit: out.limit, won: out.won, kills: out.kills, events: out.events.map((e) => ({ t: e.t, kind: e.kind, from: e.from, to: e.to, amount: e.amount, text: e.text, lucky: e.lucky, punchline: e.punchline, av: e.av })) };
    for (const t of [0, out.end / 3, out.end]) {
      expect([...hpAt(bare, t)]).toEqual([...hpAt(out, t)]);
      expect(avLeftAt(bare, t)).toBe(avLeftAt(out, t));
      expect(penaltyAt(bare, t)).toBe(penaltyAt(out, t));
    }
    expect(turnsOf(bare).length).toBeGreaterThan(0);
    expect(turnsOf(bare).every((x, i, all) => i === 0 || all[i - 1].t <= x.t)).toBe(true);
    expect(turnOrder(bare, out.end).next).toEqual([]);
  });

  it("the final Action Value counts penalties, where 2.0.1's settlement used limit − end", () => {
    // Won with falls: what is left is less than limit − end by exactly the penalties.
    const input: FightIn = { allies: [fa("Glass", 50, 0, { maxHp: 500 }), fa("Carry", 9000, 0.6, { place: "off" })], enemies: brutes(4, 6000, 400, 180), limit: 600, reviveCost: 15, boss: false };
    const won = play(input, "settle");
    expect([won.won, won.falls > 0]).toEqual([true, true]);
    expect(avLeftAt(won, won.end)).toBe(600 - won.end - 15 * won.falls);
    expect(avLeftAt(won, won.end)!).toBeLessThan(600 - won.end);
    // Lost to the clock: nothing is left, though limit − end is the whole penalty.
    const lost = play({ ...input, allies: [input.allies[0]], reviveCost: 35 }, "settle");
    expect([lost.won, avLeftAt(lost, lost.end)]).toEqual([false, 0]);
    expect(600 - lost.end).toBeGreaterThanOrEqual(35);
  });
});
