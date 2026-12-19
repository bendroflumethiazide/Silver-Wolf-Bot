/**
 * Currency Wars 3.0, stage 2: the shared ability dispatcher, Counters (defect 1) and "all other" targets (defect 9).
 *
 * Every fight here is flat (no spread, no Lucky Strike) unless it says otherwise, with enemy SPDs chosen so the order
 * of the attacks is known: an enemy with SPD s attacks every 10000 / s Action Value, and an ally with SPD
 * Amplification −0.9 has its first turn at 1000, after everything a test looks at.
 */
import { describe, expect, it } from "vitest";
import { kitSizeCacheSize, profileFactor, resetKitSizeCache, simulateFight, type FightIn, type FightOut, type Profile } from "../currencywars/engine";
import { ABILITY_ASSUMED, abilityCostId, abilityEffectId, compileAbilities, createAbilities, DEFAULT_COUNTER } from "../currencywars/fight/abilities";
import type { AbilityCause, AbilityDef } from "../currencywars/fight/abilityTypes";
import { neighbours, reach, reached, targetOf, TARGET_WORDS } from "../currencywars/fight/targets";
import { counterRuleAt, counterRuleOf, describeCounter, describeHits, hitsTotal, MOVES_ASSUMED, readHits, settleRiders, type Hit } from "../currencywars/moves";
import { profileFor, profileOf, profileSummary } from "../currencywars/profiles";
import { createRng } from "../warp/simulator";
import { fa, fe } from "./fixtures/cw/packs";
import { STAGE2_PACK, STAGE2_SYNTHETIC } from "./fixtures/cw/roster-stage2";
import { stable } from "./fixtures/cw/scenarios";

const DAN = "Dan Heng • Imbibitor Lunae";
const hit = (mult: number, target: Hit["target"], count = 1): Hit => ({ mult, target, count, stat: "ATK", raw: mult });
const dan = (stars: 1 | 2 | 3 = 1) => profileFor(STAGE2_PACK, DAN, stars, "on", 5);
/** An ally who does not act in the time a test looks at. */
const still = (name: string, profile: Profile | undefined, extra: Parameters<typeof fa>[3] = {}) => fa(name, 100, -0.9, { maxHp: 1e9, profile, ...extra });
const flat = (allies: FightIn["allies"], enemies: FightIn["enemies"], limit: number, more: Partial<FightIn> = {}): FightIn => ({ allies, enemies, limit, reviveCost: 15, boss: false, flat: true, ...more });
const play = (input: FightIn, seed = "abilities") => simulateFight(input, createRng(seed));
const counters = (out: FightOut, from?: string) => out.events.filter((e) => e.kind === "counter" && (!from || e.from === from));
const hitsOf = (out: FightOut, attack: number) => out.events.filter((e) => e.kind === "hit" && e.attack === attack);
/** The distinct enemy attacks that reached an ally, in order. */
const attacksOn = (out: FightOut, ally: string) => [...new Set(out.events.filter((e) => e.kind === "hit" && e.from!.startsWith("e") && e.to === ally).map((e) => e.attack!))];

// Fast attacks at 40, 80, 120, 160, 200…; Slow attacks at 100, 200, 300. Slow is listed first, so it is e0.
const pair = () => [fe("Slow", 1e9, { atk: 10, spd: 100 }), fe("Fast", 1e9, { atk: 10, spd: 250 })];

describe("Counters: the count (defect 1)", () => {
  it("reads the rule from the page: five attacks on the character himself, at the attacker", () => {
    const p = dan();
    expect(p.moves!.counterRule).toEqual({ every: 5, victim: "self", victimFrom: "page", fallback: "none" });
    expect(profileSummary(p)).toContain("Counter (after 5 attacks on this character, at the attacker): 640% over 7 hits to one enemy · 240% over 4 hits (from hit 4) to all other enemies");
    const def = compileAbilities(p, { ultMult: 3 }).find((d) => d.id === "counter")!;
    expect(def).toMatchObject({ source: "Counter", path: "counter", trigger: { on: "attacked", scope: "self", count: 5 }, target: { main: "attacker", fallback: "none" } });
    // Other wordings. A sentence that names no victim keeps the stage 1 convention, marked as ASSUMED.
    expect(counterRuleOf("After being attacked, Svarog deals a Counter to the attacker.")).toEqual({ every: 1, victim: "self", victimFrom: "page", fallback: "none" });
    expect(counterRuleOf("When an ally is attacked, launches a Counter against the attacker.")).toMatchObject({ every: 1, victim: "ally", victimFrom: "page" });
    expect(counterRuleOf("After on-field allies are attacked 3 times, launches a Counter.")).toMatchObject({ every: 3, victim: "ally", victimFrom: "page" });
    expect(counterRuleOf("Launches a Counter that deals DMG.")).toEqual(DEFAULT_COUNTER);
    expect(DEFAULT_COUNTER).toEqual({ every: 1, victim: "ally", victimFrom: "ASSUMED", fallback: "none" });
    // Yunli's own wording is followed: a sentence of its own in the row.
    expect(counterRuleOf("Launches a Counter.", "Launches a Counter. If there is no target to Counter, Counters a random enemy target.").fallback).toBe("random");
    expect(describeCounter({ every: 1, victim: "ally", victimFrom: "ASSUMED", fallback: "random" })).toBe("after each attack on an ally, at the attacker (a random enemy when there is none)");
  });

  it("four attacks do nothing; the fifth is answered, at once, at its attacker", () => {
    const input = (limit: number) => flat([still(DAN, dan())], pair(), limit);
    // Attacks at 40, 80, 100, 120: four. Stage 1 answered every one of them, at the weakest enemy.
    const four = play(input(150));
    expect(attacksOn(four, "a0")).toHaveLength(4);
    expect(counters(four)).toHaveLength(0);
    expect(four.events.some((e) => e.effect === "a0:counter")).toBe(false);
    // The fifth, at 160, is Fast's.
    const five = play(input(170));
    const on = attacksOn(five, "a0");
    expect(on).toHaveLength(5);
    const [c] = counters(five);
    expect(counters(five)).toHaveLength(1);
    expect(c).toMatchObject({ t: 160, from: "a0", to: "e1", effect: "a0:counter", answers: on[4], stacks: 5, text: `${DAN} answers Fast after 5 attacks` });
    // It follows the attack it answers directly: the hit on him, then the Counter.
    const at = five.events.indexOf(c);
    expect(five.events[at - 1]).toMatchObject({ kind: "hit", from: "e1", to: "a0", attack: on[4] });
    expect(five.events[at + 1]).toMatchObject({ kind: "hit", from: "a0", to: "e1", attack: c.attack, effect: "a0:counter", text: `${DAN}: Counter` });
  });

  it("deals the listed amounts over seven hits at the attacker, and from the fourth also to every other enemy, in order", () => {
    const out = play(flat([still(DAN, dan())], [...pair(), fe("Third", 1e9, { atk: 10, spd: 20 })], 170));
    const [c] = counters(out);
    const hits = hitsOf(out, c.attack!);
    // Hits 1 to 3 on the attacker alone; hits 4 to 7 each followed by one hit on every other enemy, in line-up order.
    expect(hits.map((h) => h.to)).toEqual(["e1", "e1", "e1", "e1", "e0", "e2", "e1", "e0", "e2", "e1", "e0", "e2", "e1", "e0", "e2"]);
    expect(hits.every((h) => h.from === "a0" && h.effect === "a0:counter" && h.t === 160)).toBe(true);
    // ASSUMED (MOVES_ASSUMED.hitSequence): the listed 640% and 240% are totals. One 100%-of-ATK hit is 100 here.
    expect(MOVES_ASSUMED.hitSequence).toBe("total");
    for (const h of hits) expect(h.amount).toBeCloseTo(h.to === "e1" ? 640 / 7 : 240 / 4, 9);
    const sum = (to: string) => hits.filter((h) => h.to === to).reduce((n, h) => n + h.amount!, 0);
    expect([sum("e1"), sum("e0"), sum("e2")].map((x) => Math.round(x * 1e6) / 1e6)).toEqual([640, 240, 240]);
    // At two stars the page's second values: 800% and 300%.
    const two = play(flat([still(DAN, dan(2))], pair(), 170));
    const hits2 = hitsOf(two, counters(two)[0].attack!);
    expect(hits2.filter((h) => h.to === "e1").reduce((n, h) => n + h.amount!, 0)).toBeCloseTo(800, 6);
    expect(hits2.filter((h) => h.to === "e0").reduce((n, h) => n + h.amount!, 0)).toBeCloseTo(300, 6);
  });

  it("starts the count again after the Counter: the tenth attack is the next one answered", () => {
    // Attacks 6 to 10 come at 200 (Slow, then Fast), 240, 280 and 300 (Slow).
    const out = play(flat([still(DAN, dan())], pair(), 330));
    const on = attacksOn(out, "a0");
    expect(on.length).toBe(11);
    expect(counters(out).map((c) => [c.t, c.to, c.answers, c.stacks])).toEqual([[160, "e1", on[4], 5], [300, "e0", on[9], 5]]);
    expect(ABILITY_ASSUMED.counter.reset).toBe("when used");
  });

  it("keeps attacks on other allies out of the count, and counts every attack for a Counter that watches the squad", () => {
    // Not flat: whom each attack goes to is drawn. Guard takes some of them.
    const input: FightIn = { allies: [still(DAN, dan()), still("Guard", undefined)], enemies: pair(), limit: 900, reviveCost: 15, boss: false };
    const out = play(input, "unrelated allies");
    const mine = attacksOn(out, "a0"), theirs = attacksOn(out, "a1");
    expect(theirs.length).toBeGreaterThan(5);
    expect(mine.length).toBeGreaterThan(9);
    // Exactly every fifth attack on Dan, whatever happened to Guard in between.
    expect(counters(out).map((c) => c.answers)).toEqual(mine.filter((_, i) => i % 5 === 4));
    for (const c of counters(out)) expect(theirs).not.toContain(c.answers);
    // The same fight with a Counter whose page names no victim (ASSUMED: any ally): every attack is answered, on either ally.
    const squad = play({ ...input, allies: [still("Riposte", { counter: { mult: 1 } }), still("Guard", undefined)] }, "unrelated allies");
    const all = [...new Set(squad.events.filter((e) => e.kind === "hit" && e.from!.startsWith("e")).map((e) => e.attack!))];
    expect(counters(squad).map((c) => c.answers)).toEqual(all);
    expect(attacksOn(squad, "a1").length).toBeGreaterThan(5);
  });

  it("counts an attack once however many allies it reaches", () => {
    // A boss: single attacks at 50 and 100, an area attack at 150 that reaches both allies with one attack id, and so on.
    const rule = { every: 3, victim: "ally" as const, victimFrom: "page" as const, fallback: "none" as const };
    const out = play(flat([still("Riposte", { counter: { mult: 1, rule } }), still("Guard", undefined)], [fe("Boss", 1e9, { boss: true, phases: 1, atk: 10, spd: 200 })], 320));
    const attacks = [...new Set(out.events.filter((e) => e.kind === "hit" && e.from === "e0").map((e) => e.attack!))];
    expect(attacks).toHaveLength(6);
    const area = attacks.filter((id) => out.events.filter((e) => e.kind === "hit" && e.attack === id).length === 2);
    expect(area).toEqual([attacks[2], attacks[5]]);
    // Third and sixth attack. Counting the area attack once per ally would answer the fifth instead of the sixth.
    expect(counters(out).map((c) => [c.answers, c.stacks])).toEqual([[attacks[2], 3], [attacks[5], 3]]);
    expect(ABILITY_ASSUMED.counter.perAttack).toBe(1);
  });

  it("an Off-Field owner whose page counts attacks on themself counts the squad's (ASSUMED), an On-Field one only their own", () => {
    const self = { every: 1, victim: "self" as const, victimFrom: "page" as const, fallback: "none" as const };
    const off = play(flat([still("Front", undefined), still("Back", { counter: { mult: 1, rule: self } }, { place: "off" })], pair(), 130));
    expect(attacksOn(off, "a1")).toHaveLength(0);
    expect(counters(off, "a1").length).toBe(attacksOn(off, "a0").length);
    expect(ABILITY_ASSUMED.counter.offFieldSelf).toBe("squad");
    // Both On-Field (not flat, the target is drawn): Back's Counter answers the attacks on Back and no other.
    const on = play({ ...flat([still("Front", { taunt: true }), still("Back", { counter: { mult: 1, rule: self } })], pair(), 400), flat: false }, "on-field self");
    expect(attacksOn(on, "a0").length).toBeGreaterThan(0);
    expect(counters(on, "a1").map((c) => c.answers)).toEqual(attacksOn(on, "a1"));
  });
});

describe("Counters: whom they hit (defect 1)", () => {
  it("the typical Counter and a listed one both hit the attacker, not the weakest enemy", () => {
    // Weak is the weakest enemy and never attacks in time; Brute attacks at 50.
    const enemies = [fe("Weak", 500, { atk: 10, spd: 10 }), fe("Brute", 1e9, { atk: 10, spd: 200 })];
    for (const profile of [{ counter: { mult: 1 } }, { moves: { turn: [hit(1, "one")], counter: [hit(1, "one")] } }] as Profile[]) {
      const out = play(flat([still("Riposte", profile)], enemies, 60));
      const [c] = counters(out);
      expect(c).toMatchObject({ t: 50, from: "a0", to: "e1", stacks: 1, text: "Riposte answers Brute" });
      // Stage 1 sent this hit to Weak (e0).
      expect(hitsOf(out, c.attack!).map((h) => [h.to, h.amount])).toEqual([["e1", 100]]);
    }
    // A listed Counter's "adjacent" hits are the attacker's neighbours.
    const row = [fe("A", 1e9, { atk: 10, spd: 10 }), fe("B", 1e9, { atk: 10, spd: 10 }), fe("C", 1e9, { atk: 10, spd: 200 }), fe("D", 900, { atk: 10, spd: 10 })];
    const out = play(flat([still("Parry", { moves: { turn: [hit(1, "one")], counter: [hit(1.2, "one"), hit(0.4, "adjacent")] } })], row, 60));
    expect(hitsOf(out, counters(out)[0].attack!).map((h) => [h.to, Math.round(h.amount!)])).toEqual([["e2", 120], ["e1", 40], ["e3", 40]]);
  });

  it("with the attacker already defeated a Counter is not used, unless the page gives a fallback", () => {
    // Small attacks at 50 and has 50 HP: the first Counter to its attack defeats it. Wall stands beside it.
    const enemies = () => [fe("Small", 50, { atk: 10, spd: 200 }), fe("Wall", 1e9, { atk: 10, spd: 10 })];
    const listed = (fallback: "none" | "random"): Profile => ({ moves: { turn: [hit(1, "one")], counter: [hit(1, "one")], counterRule: { every: 1, victim: "ally", victimFrom: "page", fallback } } });
    const squad = (second: "none" | "random") => flat([still("First", listed("none")), still("Second", listed(second))], enemies(), 60);
    const plain = play(squad("none"));
    expect(counters(plain).map((c) => [c.from, c.to])).toEqual([["a0", "e0"]]);
    expect(plain.events.filter((e) => e.kind === "kill").map((e) => e.to)).toEqual(["e0"]);
    // Nothing of Second's Counter: no event, no hit, no attack id used.
    expect(plain.events.some((e) => e.effect === "a1:counter")).toBe(false);
    expect(ABILITY_ASSUMED.counter.defeatedAttacker).toBe("none");
    // "If there is no target to Counter, Counters a random enemy target": the one enemy left.
    const yunli = play(squad("random"));
    expect(counters(yunli).map((c) => [c.from, c.to, c.text])).toEqual([["a0", "e0", "First answers Small"], ["a1", "e1", "Second answers with no attacker left: Wall"]]);
    expect(hitsOf(yunli, counters(yunli)[1].attack!).map((h) => [h.from, h.to, h.amount])).toEqual([["a1", "e1", 100]]);
    // Both Counters answer the same enemy attack, each through its own effect.
    expect(new Set(counters(yunli).map((c) => c.answers)).size).toBe(1);
    // The fallback is the only number a Counter draws, and only then.
    const draws = (input: FightIn) => { let n = 0; const r = createRng("draws"); simulateFight(input, () => { n++; return r(); }); return n; };
    expect(draws(squad("random")) - draws(squad("none"))).toBe(1);
    // When the Counter itself wins the fight nothing follows it.
    const last = play(flat([still("First", listed("none")), still("Second", listed("random"))], [fe("Small", 50, { atk: 10, spd: 200 })], 60));
    expect(last.won).toBe(true);
    expect(counters(last)).toHaveLength(1);
    expect(last.events.at(-1)!.kind).toBe("end");
  });

  it("a Counter does not answer after a fall has used up the countdown", () => {
    const out = play(flat([fa("Glass", 100, -0.9, { maxHp: 5, profile: { counter: { mult: 1 } } })], [fe("Brute", 1e9, { atk: 100, spd: 200 })], 60, { reviveCost: 110 }));
    expect(out.events.map((e) => e.kind)).toEqual(["hit", "fall", "revive", "end"]);
  });
});

describe('"all other targets" is not "adjacent" (defect 9)', () => {
  it("reads every wording of it, apart from adjacent and from all", () => {
    for (const s of [" to all other targets.", " to other enemy targets.", " to all enemy targets except the primary target.", " to all other enemies.", " to other enemies.", " to enemies other than the main target.", " to all enemies except for the designated target."]) expect(targetOf(s, ""), s).toBe("others");
    expect(targetOf(" to adjacent targets.", "")).toBe("adjacent");
    expect(targetOf(" to all enemies.", "")).toBe("all");
    expect(targetOf(" to all enemy targets.", "")).toBe("all");
    expect(targetOf(" to one designated enemy and its adjacent targets.", "")).toBe("one");
    expect(targetOf(" to the primary target, and Ice ", "")).toBe("one");
    expect(targetOf(" to a random enemy.", "")).toBe("random");
    const dew = readHits("For each point consumed, deals Ice DMG equal to 12% of Evey's Max HP to the primary target, and Ice DMG equal to 6% of Evey's Max HP to other enemy targets.", 1)[0].hits;
    expect(dew.map((h) => [h.raw, h.target])).toEqual([[0.12, "one"], [0.06, "others"]]);
    const hanya = readHits("Deals Physical DMG equal to 400% of Hanya's ATK to one designated enemy, deals Physical DMG equal to 200% of Hanya's ATK to other enemy targets.", 1)[0].hits;
    expect(hanya.map((h) => [h.raw, h.target])).toEqual([[4, "one"], [2, "others"]]);
    expect(TARGET_WORDS.others).toBe("all other enemies");
    expect(describeHits([hit(1, "one"), hit(0.5, "others")])).toBe("100% to one enemy · 50% to all other enemies");
  });

  it("totals: every enemy but one, where adjacent is at most two", () => {
    expect([1, 2, 3, 4, 5].map((n) => reach("others", n))).toEqual([0, 1, 2, 3, 4]);
    expect([1, 2, 3, 4, 5].map((n) => reach("adjacent", n))).toEqual([0, 1, 2, 2, 2]);
    expect([1, 3, 5].map((n) => reach("all", n))).toEqual([1, 3, 5]);
    const others = [hit(1, "one"), hit(0.5, "others")], adjacent = [hit(1, "one"), hit(0.5, "adjacent")];
    expect([1, 3, 5].map((n) => hitsTotal(others, n))).toEqual([1, 2, 3]);
    expect([1, 3, 5].map((n) => hitsTotal(adjacent, n))).toEqual([1, 2, 2]);
    expect(neighbours(["a", "b", "c"], "a")).toEqual(["b"]);
    expect(neighbours(["a", "b", "c"], "b")).toEqual(["a", "c"]);
    const line = [1, 2, 3, 4].map((hp) => ({ hp }));
    expect(reached("others", { living: line, main: line[1], linked: [], draw: () => { throw new Error("no draw"); } })).toEqual([line[0], line[2], line[3]]);
  });

  it("in a fight: the end of a row, the middle of a wide wave and a wave of three", () => {
    const who = (target: Hit["target"], hps: number[]) => {
      const out = play(flat([fa("Sweep", 100, 0, { profile: { moves: { turn: [hit(1, "one"), hit(0.5, target)] } } })], hps.map((hp, i) => fe(`E${i}`, hp, { atk: 0, spd: 1 })), 100.5));
      const hits = out.events.filter((e) => e.kind === "hit" && e.effect === "a0:turn");
      expect(new Set(hits.map((h) => h.attack)).size).toBe(1);
      return hits.map((h) => [h.to, h.amount]);
    };
    const big = 1e6;
    // The main target (the weakest) stands at the end of a row of five.
    expect(who("others", [900, big, big, big, big])).toEqual([["e0", 100], ["e1", 50], ["e2", 50], ["e3", 50], ["e4", 50]]);
    expect(who("adjacent", [900, big, big, big, big])).toEqual([["e0", 100], ["e1", 50]]);
    // In the middle of a wave of five.
    expect(who("others", [big, big, 900, big, big])).toEqual([["e2", 100], ["e0", 50], ["e1", 50], ["e3", 50], ["e4", 50]]);
    expect(who("adjacent", [big, big, 900, big, big])).toEqual([["e2", 100], ["e1", 50], ["e3", 50]]);
    // Only in a wave of three with the main target in the middle are the two the same.
    expect(who("others", [big, 900, big])).toEqual(who("adjacent", [big, 900, big]));
    // Alone: nobody else to reach.
    expect(who("others", [900])).toEqual([["e0", 100]]);
  });

  it("the fixture pages: Evernight's Dew reaches every other enemy, and a rider on an unlisted Ultimate is not played as the Ultimate", () => {
    // Corrected for defect 2: the three hits were expected in Evernight's own turn move. They are Evey's (her
    // memosprite's) skills; the wording under test, "other enemy targets", is read the same there.
    const ever = profileFor(STAGE2_PACK, "Evernight", 1, "off", 1);
    expect(ever.moves!.turn!.map((h) => [h.target, h.stat])).toEqual([["one", "ATK"]]); // the typical attack: her page lists no move of her own
    expect(ever.summons![0].abilities.filter((a) => a.path === "helper").flatMap((a) => a.effects).flatMap((x) => (x.kind === "hits" ? x.hits.map((h) => h.target) : []))).toEqual(["one", "one", "others"]);
    // Feixiao's page lists only what each hit of her Ultimate adds "to all enemy targets except the primary target".
    // Stage 1 played that as the whole Ultimate, on all enemies. It rides on hits the page does not list: not played.
    const fei = profileFor(STAGE2_PACK, "Feixiao", 1, "on", 3);
    expect(fei.moves).toBeUndefined();
    expect(fei.ult).toEqual({ cost: 100, aoe: false });
  });

  it("measures an all-other kit as larger than an adjacent one against a wave, and the same against a boss", () => {
    const kit = (target: Hit["target"]): Profile => ({ moves: { turn: [hit(1, "one"), hit(0.5, target)] } });
    const wave = { limit: 300, spd: 0, boss: false }, boss = { limit: 300, spd: 0, boss: true };
    // The reference wave is three equal enemies: the main target is the first, so adjacent reaches one and others two.
    // (Not exactly 2 and 1.5 of a plain attacker: Weakness Breaks and their Break DMG are part of the reference fight.)
    const others = profileFactor(kit("others"), wave), adjacent = profileFactor(kit("adjacent"), wave);
    expect(others).toBeGreaterThan(1.9);
    expect(adjacent).toBeGreaterThan(1.3);
    expect(adjacent).toBeLessThan(1.6);
    expect(others - adjacent).toBeGreaterThan(0.4);
    expect(profileFactor(kit("others"), boss)).toBe(profileFactor(kit("adjacent"), boss));
  });
});

describe("hit sequences", () => {
  it("joins a rider to the hits before it, and leaves one with nothing to ride on as a plain hit", () => {
    const main: Hit = { mult: 6.4 / 7, target: "one", count: 7, stat: "ATK", raw: 6.4, total: true };
    const rider: Hit = { mult: 2.4, target: "others", count: 1, stat: "ATK", raw: 2.4, total: true, from: 4 };
    const joined = settleRiders([main, rider]);
    expect(joined[1]).toMatchObject({ count: 4, from: 4, total: true });
    expect(joined[1].mult * 4).toBeCloseTo(2.4, 12);
    expect(settleRiders(joined)).toEqual(joined);
    // A carrier with fewer hits than the rider asks for, or none at all: one hit after the others, as stage 1 played it.
    expect(settleRiders([hit(1, "one", 2), rider])[1]).toEqual({ mult: 2.4, target: "others", count: 1, stat: "ATK", raw: 2.4 });
    expect(settleRiders([rider])[0].from).toBeUndefined();
    // "From the 4th hit onward" is the same rider.
    const read = readHits("From the 4th hit onward, simultaneously deals Imaginary DMG equal to 90% of Dan's ATK to all other targets.", 1)[0].hits;
    expect(read).toEqual([{ mult: 0.9, target: "others", count: 1, stat: "ATK", raw: 0.9, total: true, from: 4 }]);
  });

  it("a wave that falls part-way ends the sequence", () => {
    // 640 over 7 hits at an attacker with 300 HP: it falls on the fourth hit, with nobody else in the wave.
    const out = play(flat([still(DAN, dan())], [fe("Fast", 300, { atk: 10, spd: 250 }), fe("Later", 1e9, { atk: 10, spd: 100, wave: 2 })], 210));
    const [c] = counters(out);
    expect(c).toMatchObject({ t: 200, to: "e0" });
    const hits = hitsOf(out, c.attack!);
    expect(hits.map((h) => h.to)).toEqual(["e0", "e0", "e0", "e0"]);
    expect(hits.reduce((n, h) => n + h.amount!, 0)).toBeCloseTo(300, 9);
    expect(out.events.filter((e) => e.kind === "kill")).toHaveLength(1);
  });
});

describe("Follow-Up ATKs through the dispatcher: caps and timing", () => {
  const chaser: Profile = { moves: { turn: [hit(1, "one")], followUp: { hits: [hit(0.8, "one")], every: 1, ownTurn: false, cap: 2 } } };
  const wall = () => [fe("Wall", 1e9, { atk: 0, spd: 1 })];

  it("answers ally attacks at the moment they are made, at most its uses between two own turns", () => {
    // Chaser acts every 400 (first at 400). Three allies act every 100: three ally attacks per 100.
    const out = play(flat([fa("Chaser", 100, -0.75, { profile: chaser }), fa("A", 100), fa("B", 100), fa("C", 100)], wall(), 450));
    const fu = out.events.filter((e) => e.kind === "hit" && e.effect === "a0:follow-up");
    // Two uses before the own turn at 400 (to the first two ally attacks, at 100), none for the rest; the turn recharges them.
    expect(fu.map((e) => e.t)).toEqual([100, 100, 400, 400]);
    expect(new Set(fu.map((e) => e.attack)).size).toBe(4);
    // 80% of a 100 hit; 10% more on a Weakness Broken target.
    for (const e of fu) expect([80, 88]).toContain(Math.round(e.amount!));
    // Each follows the attack that triggered it: A's turn hit, then the Follow-Up ATK.
    const first = out.events.indexOf(fu[0]);
    expect(out.events[first - 1]).toMatchObject({ kind: "hit", from: "a1", effect: "a1:turn", t: 100 });
    // The uses at 400 answer A's and B's attacks at 400: Chaser's own turn (first in board order) has recharged them.
    const own = out.events.findIndex((e) => e.kind === "hit" && e.effect === "a0:turn");
    expect(out.events[own].t).toBe(400);
    expect(out.events.indexOf(fu[2])).toBeGreaterThan(own);
  });

  it("an own-turn Follow-Up ATK comes with every second own turn, the typical one after every third ally attack", () => {
    const builder: Profile = { moves: { turn: [hit(1, "one")], followUp: { hits: [hit(1.5, "all")], every: 1, ownTurn: true, ownEvery: 2 } } };
    const out = play(flat([fa("Builder", 100, 0, { profile: builder }), fa("Third", 100, -0.9, { profile: { followUp: { every: 3, mult: 0.8 } } })], wall(), 450));
    // 150% to all enemies (one here); the Wall is Weakness Broken by 400, so that one deals 10% more.
    expect(out.events.filter((e) => e.kind === "hit" && e.effect === "a0:follow-up").map((e) => [e.t, Math.round(e.amount!)])).toEqual([[200, 150], [400, 165]]);
    // Builder's attacks at 100, 200, 300, 400: the third at 300.
    expect(out.events.filter((e) => e.kind === "hit" && e.effect === "a1:follow-up").map((e) => e.t)).toEqual([300]);
  });
});

describe("abilities as data: ids, effects and hooks", () => {
  it("compiles a kit in a fixed order, as plain data, with the stage 1 effect ids", () => {
    const p: Profile = { ult: { cost: 100, aoe: true }, hpCost: 0.2, heal: 0.1, shield: 0.2, energyGive: 10, advance: 0.2, counter: { mult: 0.5 }, moves: { turn: [hit(1, "one")], followUp: { hits: [hit(1, "one")], every: 2, ownTurn: false, cap: 1 }, entry: [hit(0.5, "all")] } };
    const defs = compileAbilities(p, { ultMult: 3 });
    expect(defs.map((d) => d.id)).toEqual(["turn", "ultimate", "follow-up", "counter", "entry", "shield:start", "energy", "heal", "shield", "advance"]);
    expect(defs.filter((d) => d.path).map((d) => abilityEffectId("a0", d))).toEqual(["a0:turn", "a0:ultimate", "a0:follow-up", "a0:counter", "a0:entry"]);
    expect(JSON.parse(JSON.stringify(defs))).toEqual(defs);
    expect(defs.find((d) => d.id === "entry")).toMatchObject({ once: true, trigger: { on: "entry", scope: "self", count: 1 } });
    expect(defs.find((d) => d.id === "follow-up")).toMatchObject({ trigger: { on: "ally-attack", scope: "others", count: 2 }, caps: { betweenOwnTurns: 1 } });
    expect(defs.find((d) => d.id === "shield")).toMatchObject({ conditions: [{ kind: "own-action", every: 3, at: 2 }] });
    expect(defs.find((d) => d.id === "turn")!.effects.map((e) => e.kind)).toEqual(["hp-cost", "hits"]);
    // A helper keeps only the opening shield of a profile.
    expect(compileAbilities(p, { ultMult: 3, helper: true }).map((d) => d.id)).toEqual(["shield:start"]);
    // The registry lists them in the order stage 1 registered its paths.
    const out = play(flat([fa("Kit", 100, 0, { profile: p })], [fe("Wall", 1e9, { atk: 0, spd: 1 })], 10));
    expect(out.effects.filter((e) => e.owner === "a0").map((e) => [e.id, e.source])).toEqual([["a0:turn", "turn move"], ["a0:ultimate", "Ultimate"], ["a0:follow-up", "Follow-Up ATK"], ["a0:counter", "Counter"], ["a0:entry", "entering combat"], ["a0:self-cost", "HP cost of the turn move"], ["a0:break", "Weakness Break"], ["a0:overkill", "overkill carried to the next enemy"]]);
  });

  it("two abilities of one character deal through two effects, and two characters never share one", () => {
    // A second Counter written out in full: after every second attack on the character, 300% at the attacker.
    const second: AbilityDef = { id: "counter:second", source: "Second Counter", path: "counter", trigger: { on: "attacked", scope: "self", count: 2 }, target: { main: "attacker", fallback: "none" }, effects: [{ kind: "hits", hits: [hit(3, "one")] }] };
    const both: Profile = { counter: { mult: 1 }, abilities: [second] };
    const out = play(flat([still("Both", both), still("Other", { counter: { mult: 1 } }, { place: "off" })], [fe("Fast", 1e9, { atk: 10, spd: 250, elite: true })], 90));
    expect(out.effects.filter((e) => e.path === "counter").map((e) => [e.id, e.owner, e.source])).toEqual([["a0:counter", "a0", "Counter"], ["a0:counter:second", "a0", "Second Counter"], ["a1:counter", "a1", "Counter"]]);
    // Attacks at 40 and 80. The first Counter answers both, the second only the second, the squadmate's both.
    const by = (effect: string) => counters(out).filter((c) => c.effect === effect).map((c) => c.t);
    expect([by("a0:counter"), by("a0:counter:second"), by("a1:counter")]).toEqual([[40, 80], [80], [40, 80]]);
    const sums = new Map<string, number>();
    for (const e of out.events) if (e.kind === "hit" && out.effects.find((x) => x.id === e.effect)!.path === "counter") sums.set(e.effect!, (sums.get(e.effect!) ?? 0) + e.amount!);
    expect(Object.fromEntries(sums)).toEqual({ "a0:counter": 200, "a0:counter:second": 300, "a1:counter": 200 });
    // Every Counter is its own attack, and every hit names the owner of its effect.
    expect(new Set(counters(out).map((c) => c.attack)).size).toBe(5);
    for (const e of out.events) if (e.kind === "hit") expect(out.effects.find((x) => x.id === e.effect)!.owner).toBe(e.from);
    // An id cannot be used twice by one character.
    expect(() => play(flat([still("Twice", { counter: { mult: 1 }, abilities: [{ ...second, id: "counter" }] })], [fe("Fast", 1e9, { atk: 10, spd: 250 })], 90))).toThrow(/already registered|defined twice/);
  });

  it("a timed modifier lasts the stated turns of its holder", () => {
    // After the first own move: enemies take 50% more DMG for 2 of their turns. The Wall's turns start at 150, 300, 450…
    const mark: AbilityDef = { id: "mark", source: "Mark", trigger: { on: "own-move", scope: "self", count: 1 }, once: true, duration: 2, effects: [{ kind: "modifier", stat: "dmg-taken", value: 0.5, to: "enemies" }] };
    const out = play(flat([fa("Marker", 100, 0, { profile: { moves: { turn: [hit(1, "one")] }, abilities: [mark] } })], [fe("Wall", 1e9, { atk: 0, spd: 10000 / 150, elite: true })], 520));
    const turnHits = out.events.filter((e) => e.kind === "hit" && e.effect === "a0:turn").map((e) => [e.t, Math.round(e.amount!)]);
    // 100: before the mark. 200 and 300: marked (at 300 the ally acts before the Wall). 400, 500: it ended at the Wall's second turn start.
    expect(turnHits).toEqual([[100, 100], [200, 150], [300, 150], [400, 100], [500, 100]]);
    expect(out.events.filter((e) => /: Mark$|mark ends$/.test(e.text ?? "")).map((e) => [e.t, e.kind, e.text])).toEqual([[100, "boon", "Marker: Mark"], [300, "boon", "Wall: a0:mark ends"]]);
    expect(ABILITY_ASSUMED.modifier.countsAt).toBe("the holder's turn start");
  });

  it("the dispatcher: board order, counts, caps, once, one count per attack, hooks after the abilities", () => {
    const log: string[] = [];
    const def = (id: string, on: AbilityCause["on"], scope: AbilityDef["trigger"]["scope"], count: number, more: Partial<AbilityDef> = {}): AbilityDef => ({ id, source: id, trigger: { on, scope, count }, effects: [], ...more });
    const ab = createAbilities([
      { id: "a0", place: "on", abilities: [def("fu", "ally-attack", "others", 2, { caps: { betweenOwnTurns: 1 } }), def("guard", "attacked", "self", 2), def("open", "fight-start", "self", 1, { once: true })] },
      { id: "a1", place: "on", abilities: [def("watch", "attacked", "squad", 1), def("back", "attacked", "self", 1)] },
    ], { play: (owner, d, cause, counted) => { log.push(`${owner}:${d.id}<${cause.actor}#${counted}`); return true; }, holds: () => true, ended: () => false });
    ab.on("attacked", (n) => log.push(`heard attacked ${n.actor}>${n.victim}@${n.attack}`));
    ab.on("heal", (n) => log.push(`heard heal ${n.to} ${n.amount}`));
    ab.emit({ on: "fight-start", actor: "a0" }); ab.emit({ on: "fight-start", actor: "a0" });
    expect(log.splice(0)).toEqual(["a0:open<a0#1"]);
    // One attack reaching both allies: one count each, in board order; the listeners hear each ally it reached.
    ab.emit({ on: "attacked", actor: "e0", victim: "a0", attack: 7 });
    ab.emit({ on: "attacked", actor: "e0", victim: "a1", attack: 7 });
    expect(log.splice(0)).toEqual(["a1:watch<e0#1", "heard attacked e0>a0@7", "a1:back<e0#1", "heard attacked e0>a1@7"]);
    expect(ab.state("a0", "guard")).toMatchObject({ count: 1, uses: 0, lastAttack: 7 });
    ab.emit({ on: "attacked", actor: "e1", victim: "a0", attack: 8 });
    expect(log.splice(0)).toEqual(["a0:guard<e1#2", "a1:watch<e1#1", "heard attacked e1>a0@8"]);
    expect(ab.state("a0", "guard")).toMatchObject({ count: 0, uses: 1 });
    // A capped Follow-Up ATK: every second attack by someone else, one use until the owner's turn recharges it.
    for (let i = 0; i < 5; i++) ab.emit({ on: "ally-attack", actor: "a1" });
    ab.emit({ on: "ally-attack", actor: "a0" });
    expect(log.splice(0)).toEqual(["a0:fu<a1#2"]);
    expect(ab.state("a0", "fu")).toMatchObject({ count: 3, left: 0, uses: 1 });
    ab.recharge("a0");
    ab.emit({ on: "ally-attack", actor: "a1" });
    expect(log.splice(0)).toEqual(["a0:fu<a1#4"]);
    ab.signal({ event: "heal", actor: "a1", to: "a0", amount: 12 });
    ab.signal({ event: "summon", actor: "a2" });
    expect(log.splice(0)).toEqual(["heard heal a0 12"]);
    expect(() => createAbilities([{ id: "a0", place: "on", abilities: [def("x", "attacked", "self", 0)] }], { play: () => true, holds: () => true, ended: () => false })).toThrow(/at least 1/);
    expect(() => createAbilities([{ id: "a0", place: "on", abilities: [def("x", "attacked", "self", 1), def("x", "entry", "self", 1)] }], { play: () => true, holds: () => true, ended: () => false })).toThrow(/defined twice/);
  });

  it("plays the opening shield and the turn-end support in the stage 1 order", () => {
    const out = play(flat([fa("Front", 100, 0, { maxHp: 1000 }), fa("Keeper", 100, 0, { place: "off", support: 0.5, profile: { heal: 0.1, shield: 0.2, energyGive: 10, advance: 0.2 } })], [fe("Brute", 1e9, { atk: 300, spd: 125 })], 250));
    const support = out.events.filter((e) => e.kind === "shield" || e.kind === "heal");
    expect(support[0]).toMatchObject({ t: 0, kind: "shield", from: "a1" });
    expect(support.slice(1).every((e) => e.kind === "heal" && e.from === "a1" && e.to === "a0")).toBe(true);
    expect(support.length).toBeGreaterThan(1);
  });
});

describe("after review: the end of the fight, one attack per activation, costs and entering-combat rows", () => {
  const weak = { main: "weakest", fallback: "weakest" } as const;
  /** Everything a fight wrote after its last kill. */
  const afterLastKill = (out: FightOut) => out.events.slice(out.events.map((e) => e.kind).lastIndexOf("kill") + 1).map((e) => e.kind);
  /** Heals, shields and boons in order: time, kind, giver and the amount (a heal's; the other two carry none). */
  const support = (out: FightOut) => out.events.filter((e) => e.kind === "heal" || e.kind === "shield" || e.kind === "boon").map((e) => [e.t, e.kind, e.from, Math.round(e.amount ?? 0)]);
  // Support after the character's own move: a heal, a shield, Energy and a timed modifier.
  const mend: AbilityDef = { id: "mend", source: "Mend", trigger: { on: "own-move", scope: "self", count: 1 }, duration: 2, effects: [{ kind: "heal", share: 0.5 }, { kind: "shield", share: 0.2 }, { kind: "energy", amount: 10 }, { kind: "modifier", stat: "dmg-dealt", value: 0.5, to: "squad" }] };

  it("nothing follows the hit that wins the fight: not an own-move ability, not the rest of the ability that won", () => {
    // The turn move costs 30% of 1000 HP and deals 160: the only enemy falls. The first version then played Mend,
    // which healed the 300 HP back, shielded and marked the squad before the fight's end was written.
    const edge = (abilities: AbilityDef[], more: Profile = {}) => [fa("Edge", 100, 0, { maxHp: 1000, profile: { hpCost: 0.3, abilities, ...more } })];
    const won = play(flat(edge([mend]), [fe("Last", 120, { atk: 0, spd: 1 })], 300));
    expect(won.won).toBe(true);
    expect(won.events.filter((e) => e.kind === "hit").map((e) => [e.effect, Math.round(e.amount!)])).toEqual([["a0:self-cost", 300], ["a0:turn", 120]]);
    expect(afterLastKill(won)).toEqual(["end"]);
    expect(support(won)).toEqual([]);
    // The same squad with a second wave still to come: the fight is not decided, so Mend is played (the test above is not empty).
    const more = play(flat(edge([mend]), [fe("First", 120, { atk: 0, spd: 1 }), fe("Second", 1e9, { atk: 0, spd: 1, wave: 2, elite: true })], 150));
    expect(support(more)).toEqual([[100, "heal", "a0", 300], [100, "shield", "a0", 0], [100, "boon", "a0", 0]]);
    // An ability that wins with its first effect: the heal and the shield listed after the hits are not played.
    const finisher: AbilityDef = { id: "finisher", source: "Finisher", path: "follow-up", trigger: { on: "own-move", scope: "self", count: 1 }, target: weak, effects: [{ kind: "hits", hits: [hit(5, "one")] }, { kind: "heal", share: 0.5 }, { kind: "shield", share: 0.2 }] };
    const last = play(flat(edge([finisher], { moves: { turn: [hit(0.1, "one")] } }), [fe("Last", 400, { atk: 0, spd: 1, elite: true })], 300));
    expect(last.won).toBe(true);
    expect(last.events.filter((e) => e.kind === "hit").map((e) => [e.effect, Math.round(e.amount!)])).toEqual([["a0:self-cost", 300], ["a0:turn", 10], ["a0:finisher", 390]]);
    expect(afterLastKill(last)).toEqual(["end"]);
    expect(support(last)).toEqual([]);
    // Against an enemy that survives it, the same ability goes on to its heal and its shield.
    const on = play(flat(edge([finisher], { moves: { turn: [hit(0.1, "one")] } }), [fe("Wall", 1e9, { atk: 0, spd: 1, elite: true })], 150));
    expect(support(on)).toEqual([[100, "heal", "a0", 300], [100, "shield", "a0", 0]]);
  });

  it("nothing follows a winning Counter or a winning entering-combat move: reactive and opening abilities stop too", () => {
    // Reactive: the Counter to the first attack defeats the only enemy. Balm (a heal after every attack on the
    // character) is listed after the Counter and was played after the kill.
    const balm: AbilityDef = { id: "balm", source: "Balm", trigger: { on: "attacked", scope: "self", count: 1 }, effects: [{ kind: "heal", share: 0.5 }] };
    const guard = (hp: number) => play(flat([still("Guard", { counter: { mult: 10 }, abilities: [balm] }, { maxHp: 1000 }), still("Friend", { counter: { mult: 10 } }, { place: "off" })], [fe("Biter", hp, { atk: 100, spd: 250, elite: true })], 60));
    const won = guard(500);
    expect(won.won).toBe(true);
    expect(counters(won).map((c) => c.from)).toEqual(["a0"]);
    expect(afterLastKill(won)).toEqual(["end"]);
    expect(support(won)).toEqual([]);
    // The enemy survives: Balm heals what the attack took, and the squadmate's Counter answers as well.
    const lived = guard(1e9);
    expect(counters(lived).map((c) => c.from)).toEqual(["a0", "a1"]);
    expect(support(lived)).toEqual([[40, "heal", "a0", 100]]);
    // Opening: the entering-combat hit defeats the only enemy. Ward (a shield on entering combat) and the second
    // character's entering-combat hit were played after it.
    const ward: AbilityDef = { id: "ward", source: "Ward", trigger: { on: "entry", scope: "self", count: 1 }, once: true, effects: [{ kind: "shield", share: 0.2 }] };
    const opener = (hp: number) => play(flat([still("Opener", { moves: { turn: [hit(1, "one")], entry: [hit(5, "all")] }, abilities: [ward] }), still("Second", { moves: { turn: [hit(1, "one")], entry: [hit(1, "all")] } })], [fe("Sentry", hp, { atk: 0, spd: 1, elite: true })], 60));
    const opened = opener(400);
    expect(opened.won).toBe(true);
    expect(opened.events.filter((e) => e.kind === "hit").map((e) => e.effect)).toEqual(["a0:entry"]);
    expect(afterLastKill(opened)).toEqual(["end"]);
    expect(support(opened)).toEqual([]);
    const stood = opener(1e9);
    expect(stood.events.filter((e) => e.kind === "hit").map((e) => e.effect)).toEqual(["a0:entry", "a1:entry"]);
    expect(support(stood).map((x) => x[1])).toEqual(["shield"]);
    // The dispatcher itself: once the host says the fight is decided it counts nothing and plays nothing, and an
    // ability that decides it is the last one played for that event. The listeners still hear the event.
    let ended = false;
    const log: string[] = [];
    const def = (id: string): AbilityDef => ({ id, source: id, trigger: { on: "own-move", scope: "self", count: 1 }, effects: [] });
    const ab = createAbilities([{ id: "a0", place: "on", abilities: [def("first"), def("winner"), def("after")] }], { play: (_o, d) => { log.push(d.id); if (d.id === "winner") ended = true; return true; }, holds: () => true, ended: () => ended });
    ab.on("own-move", () => log.push("heard"));
    ab.emit({ on: "own-move", actor: "a0" });
    expect(log.splice(0)).toEqual(["first", "winner", "heard"]);
    expect(ab.state("a0", "after")).toMatchObject({ count: 0, uses: 0 });
    ab.emit({ on: "own-move", actor: "a0" });
    expect(log.splice(0)).toEqual(["heard"]);
    expect(ab.state("a0", "first")).toMatchObject({ count: 0, uses: 1 });
  });

  it("one activation of a damaging ability is one attack, with the HP it costs, whatever its path or trigger", () => {
    const hitsAt = (out: FightOut, t: number) => out.events.filter((e) => e.kind === "hit" && e.t === t).map((e) => [e.effect, e.from, e.to, Math.round(e.amount!), e.attack]);
    // A Follow-Up ATK written out in full: 10% of current HP, then 200% and 50% to one enemy. The first version
    // opened an attack only for the turn move and for Counters: the cost was skipped and each hit had its own attack.
    const chase: AbilityDef = { id: "chase", source: "Chase", path: "follow-up", trigger: { on: "own-move", scope: "self", count: 1 }, target: weak, effects: [{ kind: "hp-cost", share: 0.1 }, { kind: "hits", hits: [hit(2, "one")] }, { kind: "attack", mult: 0.5, aoe: false }] };
    const chaser: Profile = { moves: { turn: [hit(1, "one")] }, abilities: [chase] };
    const out = play(flat([fa("Chaser", 100, 0, { maxHp: 1000, profile: chaser })], [fe("Wall", 1e9, { atk: 0, spd: 1, elite: true })], 150));
    expect(out.effects.filter((e) => e.owner === "a0").map((e) => [e.id, e.path, e.source])).toEqual([["a0:turn", "turn", "turn move"], ["a0:chase", "follow-up", "Chase"], ["a0:chase:self-cost", "self-cost", "HP cost of Chase"], ["a0:break", "break", "Weakness Break"], ["a0:overkill", "overkill", "overkill carried to the next enemy"]]);
    const first = hitsAt(out, 100);
    const [turnAt, chaseAt] = [first[0][4], first[1][4]];
    expect(first).toEqual([["a0:turn", "a0", "e0", 100, turnAt], ["a0:chase:self-cost", "a0", "a0", 100, chaseAt], ["a0:chase", "a0", "e0", 200, chaseAt], ["a0:chase", "a0", "e0", 50, chaseAt]]);
    expect(chaseAt).not.toBe(turnAt);
    expect(abilityCostId("a0", chase)).toBe("a0:chase:self-cost");
    expect(abilityCostId("a0", { id: "turn" })).toBe("a0:self-cost");
    // With no enemy standing in the wave a damaging ability is not used, so nothing is paid for it: the turn move
    // clears the first wave, and Chase waits for the next turn.
    const waves = play(flat([fa("Chaser", 100, 0, { maxHp: 1000, profile: chaser })], [fe("Small", 50, { atk: 0, spd: 1 }), fe("Wall", 1e9, { atk: 0, spd: 1, wave: 2, elite: true })], 250));
    expect(hitsAt(waves, 100).map((h) => h[0])).toEqual(["a0:turn"]);
    expect(ABILITY_ASSUMED.use.emptyWave).toBe("not used");
    expect(hitsAt(waves, 200).map((h) => [h[0], h[3]])).toEqual([["a0:turn", 100], ["a0:chase:self-cost", 100], ["a0:chase", 200], ["a0:chase", 50]]);
    // A second ability on the character's own turn with a cost of its own. The first version recorded every cost
    // under "<actor>:self-cost", which is only registered for a kit with `hpCost`: this fight threw.
    const rite: AbilityDef = { id: "rite", source: "Rite", path: "turn", trigger: { on: "own-turn", scope: "self", count: 1 }, target: weak, effects: [{ kind: "hp-cost", share: 0.2 }, { kind: "hits", hits: [hit(3, "one")] }] };
    const ritual = play(flat([fa("Ritual", 100, 0, { maxHp: 1000, profile: { moves: { turn: [hit(1, "one")] }, abilities: [rite] } })], [fe("Wall", 1e9, { atk: 0, spd: 1, elite: true })], 150));
    const second = hitsAt(ritual, 100);
    expect(second.map((h) => h.slice(0, 4))).toEqual([["a0:turn", "a0", "e0", 100], ["a0:rite:self-cost", "a0", "a0", 200], ["a0:rite", "a0", "e0", 300]]);
    expect(second[1][4]).toBe(second[2][4]);
    expect(second[1][4]).not.toBe(second[0][4]);
    expect(ritual.effects.some((e) => e.id === "a0:self-cost")).toBe(false);
    // The turn move's own cost keeps the stage 1 effect beside another ability's, and a cost on an ability that
    // deals no damage is an attack of its own under the cost's effect.
    const pact: AbilityDef = { id: "pact", source: "Pact", trigger: { on: "turn-end", scope: "self", count: 1 }, effects: [{ kind: "hp-cost", share: 0.5 }, { kind: "shield", share: 0.2 }] };
    const both = play(flat([fa("Pledged", 100, 0, { maxHp: 1000, profile: { hpCost: 0.2, abilities: [pact] } })], [fe("Wall", 1e9, { atk: 0, spd: 1, elite: true })], 150));
    expect(both.effects.filter((e) => e.path === "self-cost").map((e) => [e.id, e.source])).toEqual([["a0:self-cost", "HP cost of the turn move"], ["a0:pact:self-cost", "HP cost of Pact"]]);
    const third = hitsAt(both, 100);
    expect(third.map((h) => h.slice(0, 4))).toEqual([["a0:self-cost", "a0", "a0", 200], ["a0:turn", "a0", "e0", 140], ["a0:pact:self-cost", "a0", "a0", 400]]);
    expect(third[0][4]).toBe(third[1][4]);
    expect(third[2][4]).not.toBe(third[1][4]);
    expect(both.events.filter((e) => e.kind === "shield").map((e) => [e.t, e.from])).toEqual([[100, "a0"]]);
  });

  it("two entering-combat rows of a page are two abilities: their own sources, effects and attacks", () => {
    const name = "Double Entry";
    const info = STAGE2_SYNTHETIC[name];
    const p = profileOf(info, name, 1, "on", 2);
    // The page's rows keep their names and their own hits. The first version put them in one list: both rows dealt
    // through "a0:entry", as one attack.
    expect(p.moves!.entryRows!.map((r) => [r.name, r.hits.map((h) => [h.mult, h.target, h.count])])).toEqual([["Overture", [[0.6, "all", 1]]], ["Prelude", [[1.5, "one", 1]]]]);
    expect(p.moves!.entry!.map((h) => [h.mult, h.target])).toEqual([[0.6, "all"], [1.5, "one"]]);
    const defs = compileAbilities(p, { ultMult: 3 }).filter((d) => d.path === "entry");
    expect(defs.map((d) => [d.id, d.source, d.once, d.trigger.on])).toEqual([["entry", "entering combat: Overture", true, "entry"], ["entry:2", "entering combat: Prelude", true, "entry"]]);
    expect(profileSummary(p).filter((s) => s.startsWith("entering combat"))).toEqual(["entering combat (Overture): 60% to all enemies", "entering combat (Prelude): 150% to one enemy"]);
    const fight = (profile: Profile) => play(flat([still(name, profile)], [fe("Big", 1e9, { atk: 0, spd: 1, elite: true }), fe("Small", 1e8, { atk: 0, spd: 1, elite: true })], 60));
    const out = fight(p);
    expect(out.effects.filter((e) => e.path === "entry").map((e) => [e.id, e.owner, e.source])).toEqual([["a0:entry", "a0", "entering combat: Overture"], ["a0:entry:2", "a0", "entering combat: Prelude"]]);
    const opening = out.events.filter((e) => e.kind === "hit" && e.t === 0);
    const [one, two] = [opening[0].attack, opening[2].attack];
    expect(opening.map((e) => [e.effect, e.to, Math.round(e.amount!), e.attack])).toEqual([["a0:entry", "e0", 60, one], ["a0:entry", "e1", 60, one], ["a0:entry:2", "e1", 150, two]]);
    expect(two).not.toBe(one);
    // Each is used once: nothing else of either follows in the fight.
    expect(out.events.filter((e) => e.kind === "hit" && (e.effect === "a0:entry" || e.effect === "a0:entry:2"))).toHaveLength(3);
    // A page with one such row is the one stage 1 ability, under the id and the source it always had.
    const single = profileOf({ ...info, abilities: info.abilities!.map((g) => ({ ...g, list: g.list.filter((r) => r.name !== "Prelude") })) }, name, 1, "on", 2);
    expect(single.moves!.entryRows).toBeUndefined();
    expect(single.moves!.entry!.map((h) => [h.mult, h.target])).toEqual([[0.6, "all"]]);
    expect(fight(single).effects.filter((e) => e.path === "entry").map((e) => [e.id, e.source])).toEqual([["a0:entry", "entering combat"]]);
    expect(profileSummary(single).filter((s) => s.startsWith("entering combat"))).toEqual(["entering combat: 60% to all enemies"]);
  });

  it("an Ultimate card that names every enemy except the primary target is not an all-enemy Ultimate", () => {
    // profiles.ts read the card's description with /all enem|all targets/ alone. Feixiao's fixture sentence stands in
    // for a card here: the real card description was not available to check.
    const base = STAGE2_PACK.info!.Feixiao;
    const card = (desc: string) => profileOf({ ...base, summaries: base.summaries!.map((s) => ({ ...s, desc })) }, "Feixiao", 1, "on", 3);
    const others = card('When Feixiao promotes to "Cloud Marshal," each hit of the Ultimate evolves to deal additional Wind DMG equal to 60%/66%/72% of her ATK to all enemy targets except the primary target.');
    expect(others.ult).toMatchObject({ cost: 100, aoe: false });
    expect(profileSummary(others).some((s) => /all enemies/.test(s))).toBe(false);
    expect(card("Deals Wind DMG to all other enemy targets.").ult).toMatchObject({ aoe: false });
    // A card that does name every enemy still is one.
    const all = card("Deals Wind DMG to all enemies.");
    expect(all.ult).toMatchObject({ cost: 100, aoe: true });
    expect(profileSummary(all).some((s) => /\(all enemies\)/.test(s))).toBe(true);
  });
});

describe("after the second review: a use is spent by a real use, and an Off-Field Counter says what it counts", () => {
  const weak = { main: "weakest", fallback: "weakest" } as const;
  const dealt = (out: FightOut, effect: string) => out.events.filter((e) => e.kind === "hit" && e.effect === effect).map((e) => [e.t, Math.round(e.amount!)]);
  // Striker attacks at 100, 200, 300…: the first wave's only enemy, then the Wall of the second. The Owner of the
  // ability under test has no turn before 1000, so nothing recharges in the time a test looks at.
  const twoWaves = (profile: Profile, small: number, limit: number) =>
    play(flat([fa("Striker", 100, 0, { maxHp: 1e9 }), still("Owner", profile)], [fe("Small", small, { atk: 0, spd: 1 }), fe("Wall", 1e9, { atk: 0, spd: 1, wave: 2, elite: true })], limit));
  const chase = (every: number): Profile => ({ moves: { turn: [hit(1, "one")], followUp: { hits: [hit(0.8, "one")], every, ownTurn: false, cap: 1 } } });

  it("a capped Follow-Up ATK whose trigger cleared the wave keeps its use for the next wave", () => {
    // The attack at 100 defeats the first wave: the Follow-Up ATK comes due with nobody to hit. The first version
    // spent its one use there, so the attack at 200 on the second wave went unanswered until the owner's turn.
    const out = twoWaves(chase(1), 50, 350);
    expect(out.events.filter((e) => e.kind === "wave").map((e) => e.t)).toEqual([100]);
    expect(dealt(out, "a1:follow-up")).toEqual([[200, 80]]);
    // The cap itself holds: one use between two own turns, so the attack at 300 is not answered, and against one
    // wave the use is spent at 100.
    expect(dealt(play(flat([fa("Striker", 100, 0, { maxHp: 1e9 }), still("Owner", chase(1))], [fe("Wall", 1e9, { atk: 0, spd: 1, elite: true })], 350)), "a1:follow-up")).toEqual([[100, 80]]);
    // The events counted are spent all the same (ASSUMED, as stage 1 and as for a Counter whose attacker is gone):
    // "after every second attack", due at 200 on an empty wave, is due again after two more attacks, at 400.
    expect(ABILITY_ASSUMED.use.notUsed).toBe("count spent; a capped use and the once flag are kept");
    const second = twoWaves(chase(2), 150, 450);
    expect(second.events.filter((e) => e.kind === "wave").map((e) => e.t)).toEqual([200]);
    expect(dealt(second, "a1:follow-up")).toEqual([[400, 80]]);
  });

  it("a one-time ability that comes due on an empty wave is still to come, and is used once", () => {
    // Reactive: once, after a squadmate's attack. The first version set the once flag at 100 and the shot was lost.
    const shot: AbilityDef = { id: "shot", source: "Opening Shot", path: "follow-up", trigger: { on: "ally-attack", scope: "others", count: 1 }, once: true, target: weak, effects: [{ kind: "hits", hits: [hit(3, "one")] }] };
    const out = twoWaves({ abilities: [shot] }, 50, 450);
    expect(dealt(out, "a1:shot")).toEqual([[200, 300]]);
    // On the character's own move, with an HP cost: nothing is paid at 100, where the turn move cleared the wave.
    const flourish: AbilityDef = { id: "flourish", source: "Flourish", path: "follow-up", trigger: { on: "own-move", scope: "self", count: 1 }, once: true, target: weak, effects: [{ kind: "hp-cost", share: 0.1 }, { kind: "hits", hits: [hit(2, "one")] }] };
    const solo = play(flat([fa("Solo", 100, 0, { maxHp: 1000, profile: { moves: { turn: [hit(1, "one")] }, abilities: [flourish] } })], [fe("Small", 50, { atk: 0, spd: 1 }), fe("Wall", 1e9, { atk: 0, spd: 1, wave: 2, elite: true })], 450));
    expect(dealt(solo, "a0:turn").map((x) => x[0])).toEqual([100, 200, 300, 400]);
    expect(dealt(solo, "a0:flourish:self-cost")).toEqual([[200, 100]]);
    expect(dealt(solo, "a0:flourish")).toEqual([[200, 200]]);
    // A one-time Counter whose attacker another Counter has already defeated: not used (the documented policy), and
    // still there for the next attack.
    const riposte: AbilityDef = { id: "riposte", source: "Riposte", path: "counter", trigger: { on: "attacked", scope: "squad", count: 1 }, once: true, target: { main: "attacker", fallback: "none" }, effects: [{ kind: "attack", mult: 1, aoe: false }] };
    // Weak attacks at 40 and falls to the first Counter; Tough attacks at 100 and 200.
    const fight = play(flat([still("Guard", { counter: { mult: 10 } }), still("Second", { abilities: [riposte] }, { place: "off" })], [fe("Weak", 50, { atk: 10, spd: 250 }), fe("Tough", 1e9, { atk: 10, spd: 100, elite: true })], 250));
    expect(counters(fight, "a0").map((c) => [c.t, c.to])).toEqual([[40, "e0"], [100, "e1"], [200, "e1"]]);
    expect(counters(fight, "a1").map((c) => [c.t, c.to, c.effect])).toEqual([[100, "e1", "a1:riposte"]]);
  });

  it("the dispatcher gives back the use and the once flag of an ability its host did not use, and keeps the count spent", () => {
    let used = false;
    const log: string[] = [];
    const capped: AbilityDef = { id: "capped", source: "capped", trigger: { on: "ally-attack", scope: "others", count: 2 }, caps: { betweenOwnTurns: 1 }, effects: [] };
    const single: AbilityDef = { id: "single", source: "single", trigger: { on: "ally-attack", scope: "others", count: 1 }, once: true, effects: [] };
    const ab = createAbilities([{ id: "a0", place: "on", abilities: [capped, single] }], { play: (_o, d) => { log.push(d.id); return used; }, holds: () => true, ended: () => false });
    const attack = () => ab.emit({ on: "ally-attack", actor: "a1" });
    // Not used: both come due and are played, neither is spent; the count of two starts again.
    attack(); attack();
    expect(log.splice(0)).toEqual(["single", "capped", "single"]);
    expect(ab.state("a0", "capped")).toEqual({ count: 0, left: 1, uses: 0, done: false, lastAttack: 0 });
    expect(ab.state("a0", "single")).toEqual({ count: 0, left: Infinity, uses: 0, done: false, lastAttack: 0 });
    // Used: the once flag is set and the one use is taken.
    used = true;
    attack(); attack();
    expect(log.splice(0)).toEqual(["single", "capped"]);
    expect(ab.state("a0", "capped")).toMatchObject({ count: 0, left: 0, uses: 1 });
    expect(ab.state("a0", "single")).toMatchObject({ uses: 1, done: true });
    // Held back by the cap, the count is kept; after the owner's turn it is due at the next attack.
    attack(); attack();
    expect(log.splice(0)).toEqual([]);
    expect(ab.state("a0", "capped")).toMatchObject({ count: 2, left: 0, uses: 1 });
    ab.recharge("a0");
    attack();
    expect(log.splice(0)).toEqual(["capped"]);
    expect(ab.state("a0", "capped")).toMatchObject({ count: 0, left: 0, uses: 2 });
  });

  it("an Off-Field kit whose page counts attacks on the character says that it counts the squad's, and plays that", () => {
    // The rule as the page reads, and as each position plays it.
    const page = { every: 2, victim: "self", victimFrom: "page", fallback: "none" } as const;
    expect(counterRuleAt(page, "on")).toBe(page);
    expect(counterRuleAt(page, "off")).toEqual({ every: 2, victim: "ally", victimFrom: "off-field", fallback: "none" });
    const allies = { every: 1, victim: "ally", victimFrom: "page", fallback: "random" } as const;
    expect(counterRuleAt(allies, "off")).toBe(allies);
    expect(ABILITY_ASSUMED.counter.offFieldSelf).toBe("squad");
    // The same rows On-Field and Off-Field. The first version said "on this character" for both, while the fight
    // counted the squad's attacks for the Off-Field owner.
    const on = profileOf(STAGE2_SYNTHETIC["Twin Riders"], "Twin Riders", 1, "on", 3);
    const off = profileOf(STAGE2_SYNTHETIC["Rear Riders"], "Rear Riders", 1, "off", 3);
    expect(on.moves!.counterRule).toEqual(page);
    expect(off.moves!.counterRule).toEqual({ every: 2, victim: "ally", victimFrom: "off-field", fallback: "none" });
    const card = (p: Profile) => profileSummary(p).filter((s) => s.startsWith("Counter")).map((s) => s.replace(/\): .*$/, ")"));
    expect(card(on)).toEqual(["Counter (after 2 attacks on this character, at the attacker)"]);
    expect(card(off)).toEqual(["Counter (after 2 attacks on any ally (ASSUMED for an Off-Field owner: the page counts attacks on this character), at the attacker)"]);
    const scope = (p: Profile) => compileAbilities(p, { ultMult: 3 }).find((d) => d.id === "counter")!.trigger;
    expect([scope(on), scope(off)]).toEqual([{ on: "attacked", scope: "self", count: 2 }, { on: "attacked", scope: "squad", count: 2 }]);
    // What the card says is what the fight does: Off-Field, every second attack on the ally in front is answered.
    const out = play(flat([still("Front", undefined), still("Rear Riders", off, { place: "off" })], pair(), 130));
    const onFront = attacksOn(out, "a0");
    expect(onFront).toHaveLength(4);
    expect(attacksOn(out, "a1")).toHaveLength(0);
    expect(counters(out, "a1").map((c) => [c.answers, c.stacks])).toEqual([[onFront[1], 2], [onFront[3], 2]]);
    // The typical Counter of a page without numbers carries the same reading.
    const guard = profileOf(STAGE2_SYNTHETIC["Rear Guard"], "Rear Guard", 1, "off", 2);
    expect(guard.counter!.rule).toEqual({ every: 1, victim: "ally", victimFrom: "off-field", fallback: "none" });
    expect(profileSummary(guard)).toContain("Counter (after each attack on any ally (ASSUMED for an Off-Field owner: the page counts attacks on this character), at the attacker)");
    expect(describeCounter({ every: 1, victim: "ally", victimFrom: "page", fallback: "none" })).toBe("after each attack on an ally, at the attacker");
  });
});

describe("the kit cache and the ability data", () => {
  it("measures a Counter kit the same cold, warm, in either order and after other kits, and keys on its rule", () => {
    const refs = [{ limit: 300, spd: 0, boss: false }, { limit: 300, spd: 0, boss: true }, { limit: 300, spd: 0, boss: false, enemySpd: 400 }];
    const every = (n: number): Profile => ({ counter: { mult: 1, rule: { every: n, victim: "ally", victimFrom: "page", fallback: "none" } } });
    const kits = [dan(), dan(2), every(1), every(2), { counter: { mult: 1 } } as Profile];
    const measure = (order: number[]) => order.map((i) => refs.map((r) => profileFactor(kits[i], r)));
    resetKitSizeCache();
    const cold = measure([0, 1, 2, 3, 4]);
    const size = kitSizeCacheSize();
    expect(size).toBe(15);
    expect(measure([0, 1, 2, 3, 4])).toEqual(cold);
    expect(kitSizeCacheSize()).toBe(size);
    resetKitSizeCache();
    expect(measure([4, 3, 2, 1, 0]).reverse()).toEqual(cold);
    resetKitSizeCache();
    for (let i = 0; i < 40; i++) profileFactor({ ult: { cost: 100, aoe: false } }, { limit: 200, spd: 100 + i / 1000, boss: false });
    expect(measure([0, 1, 2, 3, 4])).toEqual(cold);
    // The rule is part of the key and of the result: a Counter to every attack is worth more than one to every second.
    const fast = refs[2];
    expect(profileFactor(every(1), fast)).toBeGreaterThan(profileFactor(every(2), fast));
    // A whole fight is the same from a cold and a warm cache, and with the kit's data cloned.
    const input = flat([still(DAN, dan())], pair(), 330);
    const first = stable(play(input));
    resetKitSizeCache();
    expect(stable(play(structuredClone(input)))).toBe(first);
  });
});
