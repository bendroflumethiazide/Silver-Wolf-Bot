/**
 * Currency Wars 3.0, stage 1: who a hit reaches and how much of it lands (defects 6, 8, 9 and 10).
 *
 * Every fight here is played by simulateFight() with a random source the test controls. Flat fights skip spread
 * and Lucky Strike rolls but can still draw targets. A "random" move gets a written list of picks.
 * Expected amounts are worked out by hand in the comments from the inputs; only ASSUMED constants are read from code.
 */
import { describe, expect, it } from "vitest";
import { ENGINE_ASSUMED, simulateFight, type EnemyIn, type FighterIn, type FightIn, type FightOut } from "../currencywars/engine";
import type { Hit } from "../currencywars/moves";
import { buildFight, nodeKind, step, teamPower, type RunState } from "../currencywars/run";
import { BASE_LUCKY, BASE_LUCKY_RATE, characterStats } from "../currencywars/stats";
import { hpAt, type TlEvent } from "../currencywars/timeline";
import { emptyTsr } from "../currencywars/trailblazeStore";
import { createRng } from "../warp/simulator";
import { fa, fe } from "./fixtures/cw/packs";
import { SCENARIOS, SP } from "./fixtures/cw/scenarios";

const hit = (mult: number, target: Hit["target"], count = 1): Hit => ({ mult, target, count, stat: "ATK", raw: mult });
/** An enemy that never gets a turn in these fights (SPD 20: its first action is at 500). */
const QUIET = { atk: 0, spd: 20 } as const;
const JAIL = "Get Out of Jail Free Card";

/** For fights with no random choices left, including target picks. */
const never = (): number => { throw new Error("a flat fight asked for a random number"); };
/** A written list of rolls, in order; one more than written fails the test. */
const rolls = (...list: number[]) => { let i = 0; return () => { if (i >= list.length) throw new Error(`roll ${i + 1} was not expected`); return list[i++]; }; };
/** Every roll is `r`; `count()` says how many were asked for. */
const fixed = (r: number) => { let n = 0; return Object.assign(() => { n++; return r; }, { count: () => n }); };

const fight = (allies: FighterIn[], enemies: EnemyIn[], more: Partial<FightIn> = {}): FightIn => ({ allies, enemies, limit: 150, reviveCost: 15, boss: false, flat: true, ...more });
const hits = (out: FightOut, effect: string) => out.events.filter((e) => e.kind === "hit" && e.effect === effect);
/** Target and DMG of each hit of one effect, in order. */
const landed = (out: FightOut, effect: string) => hits(out, effect).map((e) => [e.to, e.amount]);
const kinds = (out: FightOut, t: number) => out.events.filter((e) => e.t === t).map((e) => (e.kind === "hit" ? `${e.effect} ${e.to} ${e.amount}` : e.kind === "boon" || e.kind === "kill" ? `${e.kind} ${e.to}` : e.kind));
/** The hit spread for one roll, written out: ±10% around the hit. */
const spreadOf = (r: number) => 1 - ENGINE_ASSUMED.variance + r * 2 * ENGINE_ASSUMED.variance;
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

const scenario = (name: string): RunState => SCENARIOS.find((s) => s.name === name)!.state();
function assembled(s0: RunState) {
  const [s1, rng] = step(s0);
  const tp = teamPower(s1, SP);
  return { tp, input: buildFight(s1, SP, tp, nodeKind(s1), rng).input };
}

// --------------------------------------------------------------------------------------------- defect 6

describe("defect 6: a move's targets are fixed before it deals damage", () => {
  const blast = (moves: Hit[], hitSize = 100) => fa("Blast", hitSize, 0, { profile: { moves: { turn: moves } } });
  /** 200% to one enemy, then 50% to the enemies beside it. */
  const BLAST = [hit(2, "one"), hit(0.5, "adjacent")];

  it("a killing main hit keeps its linked targets, in a wave of two and in a wave of three", () => {
    // Two: A (100 HP) is the weakest, so the main target; the 200 defeats it. B stood beside it and takes the 50.
    // 2.0.1 looked for neighbours among the living after the kill: B had become the main target and had none.
    const two = simulateFight(fight([blast(BLAST)], [fe("A", 100, QUIET), fe("B", 1000, QUIET)]), never);
    expect(landed(two, "a0:turn")).toEqual([["e0", 100], ["e1", 50]]);
    expect(new Set(hits(two, "a0:turn").map((e) => e.attack)).size).toBe(1);
    expect(kinds(two, 100)).toEqual(["a0:turn e0 100", "kill e0", "a0:turn e1 50"]);

    // Three: B in the middle is the main target. Both neighbours take the 50 (2.0.1: only C).
    const three = simulateFight(fight([blast(BLAST)], [fe("A", 1000, QUIET), fe("B", 100, QUIET), fe("C", 1000, QUIET)]), never);
    expect(landed(three, "a0:turn")).toEqual([["e1", 100], ["e0", 50], ["e2", 50]]);

    // At an end of the line there is one neighbour, and a main target that survives changes nothing.
    const edge = simulateFight(fight([blast(BLAST)], [fe("A", 1000, QUIET), fe("B", 1000, QUIET), fe("C", 100, QUIET)]), never);
    expect(landed(edge, "a0:turn")).toEqual([["e2", 100], ["e1", 50]]);
    const alive = simulateFight(fight([blast(BLAST)], [fe("A", 2000, QUIET), fe("B", 500, QUIET), fe("C", 2000, QUIET)]), never);
    expect(landed(alive, "a0:turn")).toEqual([["e1", 200], ["e0", 50], ["e2", 50]]);
  });

  it("a defeated neighbour is skipped and never replaced", () => {
    // A 30, B 20 (main), C 1000, D 1000. 100% to one enemy, then 50% to the adjacent enemies, twice.
    // B falls to the main hit. First round: A (30 left of its 50) and C. Second round: A is down, so only C.
    // D was never beside B and is not brought in for A.
    const out = simulateFight(fight([blast([hit(1, "one"), hit(0.5, "adjacent", 2)])], [fe("A", 30, QUIET), fe("B", 20, QUIET), fe("C", 1000, QUIET), fe("D", 1000, QUIET)]), never);
    expect(landed(out, "a0:turn")).toEqual([["e1", 20], ["e0", 30], ["e2", 50], ["e2", 50]]);
    expect(out.events.some((e) => e.kind === "hit" && e.to === "e3")).toBe(false);
  });

  it("hits that choose on purpose still choose per hit: single-target hits go on, random and all-enemy hits read the living", () => {
    // ASSUMED (as in 2.0.1): a single-target hit whose target is down goes on to the weakest enemy left.
    const chain = simulateFight(fight([blast([hit(1, "one", 3)])], [fe("A", 100, QUIET), fe("B", 1000, QUIET)]), never);
    expect(landed(chain, "a0:turn")).toEqual([["e0", 100], ["e1", 100], ["e1", 100]]);
    // …but the linked neighbours stay those of the first main target. A falls, the second hit goes on to B, and the
    // adjacent hit reaches B (it stood beside A); C never stood beside A. 2.0.1 gave the 50 to C.
    const kept = simulateFight(fight([blast([hit(1, "one", 2), hit(0.5, "adjacent")])], [fe("A", 100, QUIET), fe("B", 1000, QUIET), fe("C", 1000, QUIET)]), never);
    expect(landed(kept, "a0:turn")).toEqual([["e0", 100], ["e1", 100], ["e1", 50]]);

    // "Random": one pick per hit among the living. Picks 0.9, 0.9 → the third of three (C); 0.1 → the first (A, which
    // falls); 0.4 → the first of the two left (B).
    const random = simulateFight(fight([blast([hit(1, "random", 4)])], [fe("A", 100, QUIET), fe("B", 1000, QUIET), fe("C", 1000, QUIET)]), rolls(0.9, 0.9, 0.1, 0.4));
    expect(landed(random, "a0:turn")).toEqual([["e2", 100], ["e2", 100], ["e0", 100], ["e1", 100]]);

    // "All enemies" and "shared evenly" read the living when they land: A is gone, B and C take 50% each, and then
    // 100% shared by the two of them.
    const wide = simulateFight(fight([blast([hit(2, "one"), hit(0.5, "all"), hit(1, "split")])], [fe("A", 100, QUIET), fe("B", 1000, QUIET), fe("C", 1000, QUIET)]), never);
    expect(landed(wide, "a0:turn")).toEqual([["e0", 100], ["e1", 50], ["e2", 50], ["e1", 50], ["e2", 50]]);
  });
});

// --------------------------------------------------------------------------------------------- defect 8

describe("defect 8: the base 5% Lucky Strike Rate is in the resolved rate, once", () => {
  const WALL = () => [fe("Wall", 1e9, QUIET)];
  /** Lucky flags of one character's turn-move hits in a fight where every roll is `r`. */
  const struck = (input: FightIn, ally: number, r: number) => hits(simulateFight({ ...input, enemies: WALL(), limit: 300 }, fixed(r)), `a${ally}:turn`).map((e) => !!e.lucky);

  it("the resolved rate is the character sheet's: 5% and equipment for a character, none for a helper, the Bond's Aha included", () => {
    // Kafka and Feixiao wear two Lucky Clovers (10% each); Welt, Natasha and Luocha wear none.
    const { tp, input } = assembled(scenario("main-lucky-items"));
    expect(BASE_LUCKY).toBe(BASE_LUCKY_RATE / 100);
    expect(BASE_LUCKY).toBe(0.05);
    const rates = input.allies.map((a) => Math.round(a.lucky * 1e9) / 1e9);
    expect(rates).toEqual([0.25, 0.25, 0.05, 0.05, 0.05]);
    expect(tp.per.map((p) => Math.round(p.lucky * 1e9) / 1e9)).toEqual(rates);
    // The same number the character sheet shows.
    const sheet = (name: string, items: string[]) => characterStats(SP, name, 1, items).find((r) => r.key === "luckyRate")!.total;
    expect(sheet("Kafka", ["Lucky Clover", "Lucky Clover"])).toBe(25);
    expect(sheet("Welt", [])).toBe(5);

    // Helpers: the Express, the Belobog Robot and the Quintet Joint have no sheet and no rate; an idle unit has none.
    for (const name of ["express-forward2-fuel-rail", "main-belobog-robot", "main-quintet-level2", "main-summons-dot-quintet"]) {
      const helpers = assembled(scenario(name)).input.allies.filter((a) => a.summon);
      expect(helpers.length, name).toBeGreaterThan(0);
      expect(helpers.map((a) => a.lucky), name).toEqual(helpers.map(() => 0));
    }
    const idle = assembled(scenario("main-wrong-placement"));
    expect(idle.input.allies.filter((a) => a.idle).length).toBeGreaterThan(0);
    for (const a of idle.input.allies) expect(a.lucky).toBe(a.idle ? 0 : BASE_LUCKY);
    // The Bond's Aha is a helper without a sheet too: THEIR resolved rate is 0, with no base 5%.
    const elation = assembled(scenario("elation-bond5-aha2")).input;
    expect(elation.allies[elation.elation!.aha]).toMatchObject({ name: "Aha", lucky: 0 });
  });

  it("the Bond's Aha strikes at the Bond's listed rate alone: no base 5% for a helper without a character sheet", () => {
    // 2★ Aha with a Lucky Strike Rate piece: the Bond lists 8% and the equipment adds 10%, 18% in all. Every roll is
    // the same number, against a wall, so each of THEIR hits is decided by it. The first version of task 7 (and
    // 2.0.1) added a character's 5%: at 23%, a roll of 0.2 made every one of THEIR hits a Lucky Strike.
    const { input } = assembled(scenario("elation-bond5-aha2"));
    expect(input.elation!.bond!.lucky).toBeCloseTo(0.18, 12);
    const aha = `a${input.elation!.aha}`;
    const ahaHits = (r: number, affixes: string[] = []) => simulateFight({ ...input, affixes, enemies: [fe("Wall", 1e12, QUIET)] }, fixed(r)).events.filter((e) => e.kind === "hit" && e.from === aha);
    expect(ahaHits(0.1799).length).toBeGreaterThan(6);
    expect(ahaHits(0.1799).every((e) => e.lucky === true && e.effect === "bond:Elation")).toBe(true);
    expect(ahaHits(0.1801).some((e) => e.lucky)).toBe(false);
    expect(ahaHits(0.2).some((e) => e.lucky)).toBe(false);
    // Lost Luck takes the whole 18%: never, even on the lowest roll.
    expect(ahaHits(0, ["Lost Luck"]).length).toBeGreaterThan(6);
    expect(ahaHits(0, ["Lost Luck"]).some((e) => e.lucky)).toBe(false);
  });

  it("rolls on both sides of 5% for an assembled character, and of 25% with equipment", () => {
    const { input } = assembled(scenario("main-lucky-items"));
    // Welt (index 2) has the base rate alone. 2.0.1 gave him 0%: no roll was ever made for him.
    expect(struck(input, 2, 0.0499).length).toBeGreaterThan(1);
    expect(struck(input, 2, 0.0499).every(Boolean)).toBe(true);
    expect(struck(input, 2, 0.0501).some(Boolean)).toBe(false);
    // Kafka (index 0): 5% + 2 × 10%.
    expect(struck(input, 0, 0.2499).every(Boolean)).toBe(true);
    expect(struck(input, 0, 0.2501).some(Boolean)).toBe(false);
    // Lost Luck takes 25%: Kafka is at 0% and never strikes; nobody is below 0%.
    const lost = { ...input, affixes: [...(input.affixes ?? []), "Lost Luck"] };
    for (const i of [0, 2]) expect(struck(lost, i, 0).some(Boolean)).toBe(false);
    // A third Lucky Clover under Lost Luck: 5% + 3 × 10% − 25% = 10% (2.0.1: 30% − 25% = 5%).
    const s = scenario("main-lucky-items");
    const three = assembled({ ...s, affixes: ["Lost Luck"], on: s.on.map((u) => (u?.name === "Kafka" ? { ...u, items: [...u.items, "Lucky Clover"] } : u)) }).input;
    expect(three.affixes).toContain("Lost Luck");
    expect(three.allies[0].lucky).toBeCloseTo(0.35, 12);
    expect(struck(three, 0, 0.0999).every(Boolean)).toBe(true);
    expect(struck(three, 0, 0.1001).some(Boolean)).toBe(false);
    // Guaranteed: 75% bought in the Trailblaze Store makes Kafka's sheet rate 5% + 20% + 75% = 100%, and the highest
    // roll there is still strikes (2.0.1: 95%, so this roll missed). Welt is at 80%.
    const sure = assembled({ ...scenario("main-lucky-items"), tsr: { ...emptyTsr(), stats: { lucky: 75 } } }).input;
    expect(sure.allies[0].lucky).toBeCloseTo(1, 12);
    expect(struck(sure, 0, 0.9999).length).toBeGreaterThan(1);
    expect(struck(sure, 0, 0.9999).every(Boolean)).toBe(true);
    expect([struck(sure, 2, 0.7999).every(Boolean), struck(sure, 2, 0.8001).some(Boolean)]).toEqual([true, false]);
  });

  it("a rule that reads a character's Lucky Strike Rate reads the sheet's rate, base 5% included", () => {
    // Overflowing Luck: +12% Lucky Strike Rate, and every 1% over 100% becomes 3% Lucky Strike DMG. Kafka's sheet
    // says 5% + 20% + 75% (Store) = 100%, so the rule's whole 12% overflows: +36% Lucky Strike DMG. 2.0.1 read the
    // bonuses alone (95%): 7% over, +21%. Welt (5% + 75% + 12% = 92%) overflows nothing.
    const s = { ...scenario("main-lucky-items"), tsr: { ...emptyTsr(), stats: { lucky: 75 } } };
    const plain = assembled(s).input.allies;
    const ruled = assembled({ ...s, environment: { name: "Overflowing Luck", effect: "" } }).input.allies;
    expect(ruled[0].lucky - plain[0].lucky).toBeCloseTo(0.12, 12);
    expect(ruled[0].luckyDmg - plain[0].luckyDmg).toBeCloseTo(0.36, 12);
    expect(ruled[2].lucky).toBeCloseTo(0.92, 12);
    expect(ruled[2].luckyDmg).toBe(plain[2].luckyDmg);
  });

  it("the engine rolls exactly the rate it is given: Lucky Strike DMG, Lost Luck, the 0–100% clamp, and no roll at 0%", () => {
    const hero = (lucky: number, luckyDmg = 0) => [fa("Hero", 100, 0, { lucky, luckyDmg })];
    const first = (lucky: number, r: number, affixes: string[] = [], luckyDmg = 0) => hits(simulateFight(fight(hero(lucky, luckyDmg), WALL(), { flat: false, affixes }), fixed(r)), "a0:turn")[0];
    // 5%: a strike deals (2 + Lucky Strike DMG) × the hit; the spread is the same roll here.
    expect(first(0.05, 0.0499, [], 0.5).lucky).toBe(true);
    expect(first(0.05, 0.0499, [], 0.5).text).toMatch(/Lucky Strike/);
    expect(first(0.05, 0.0499, [], 0.5).amount).toBeCloseTo(100 * spreadOf(0.0499) * 2.5, 9);
    expect(first(0.05, 0.0501, [], 0.5).lucky).toBe(false);
    expect(first(0.05, 0.0501, [], 0.5).amount).toBeCloseTo(100 * spreadOf(0.0501), 9);
    // Equipment: 5% + 10%.
    expect([first(0.15, 0.1499).lucky, first(0.15, 0.1501).lucky]).toEqual([true, false]);
    // Lost Luck: 5% + 30% − 25% = 10%. The base alone becomes 0%, not −20%.
    expect([first(0.35, 0.0999, ["Lost Luck"]).lucky, first(0.35, 0.1001, ["Lost Luck"]).lucky]).toEqual([true, false]);
    expect(first(0.05, 0, ["Lost Luck"]).lucky).toBe(false);
    // Guaranteed: 100% or more always strikes; over 100% is 100%, and Lost Luck comes off before the clamp (120% → 95%).
    expect([first(1, 0.9999).lucky, first(1.3, 0.9999).lucky]).toEqual([true, true]);
    expect([first(1.2, 0.9499, ["Lost Luck"]).lucky, first(1.2, 0.9501, ["Lost Luck"]).lucky]).toEqual([true, false]);
    // A fighter with no rate (a helper) is not rolled for: one roll fewer per hit than a fighter with any rate.
    const count = (lucky: number, affixes: string[] = []) => { const rng = fixed(0.99); const out = simulateFight(fight(hero(lucky), WALL(), { flat: false, affixes, limit: 300 }), rng); return [rng.count(), hits(out, "a0:turn").length]; };
    const [none, turns] = count(0), [some] = count(0.05);
    expect(turns).toBe(3);
    expect(some - none).toBe(turns);
    expect(count(0.05, ["Lost Luck"])[0]).toBe(none);
  });

  it("a flat reference fight stays flat: no roll and no spread, whatever the rate", () => {
    const out = simulateFight(fight([fa("Hero", 100, 0, { lucky: 1, luckyDmg: 1 })], WALL(), { limit: 300 }), never);
    expect(landed(out, "a0:turn")).toEqual([["e0", 100], ["e0", 100], ["e0", 100]]);
    expect(out.events.some((e) => e.lucky)).toBe(false);
  });

  it("Elation rolls the same resolved rate and adds no 5% of its own; a forced result is not rolled again", () => {
    // Sparxie's resolved rate is the base 5%. Her Elation Skill rolls once per hit (elation.ts).
    const input = (lucky: number): FightIn => ({
      allies: [fa("Sparxie", 100, -0.5, { place: "off", lucky }), fa("Aha", 0, 0, { summon: { emoji: "🎭", bond: "Elation", spd: 0 } })],
      enemies: WALL(), limit: 150, reviveCost: 15, boss: false, flat: false,
      elation: { aha: 1, bond: null, base: [10000, 0], ahaBase: 10000, cartridge: 1 },
    });
    const skill = (lucky: number, r: number) => hits(simulateFight(input(lucky), fixed(r)), "a0:elation");
    const under = skill(BASE_LUCKY, 0.0499), over = skill(BASE_LUCKY, 0.0501);
    expect(under.length).toBeGreaterThan(1);
    expect(over).toHaveLength(under.length);
    expect(under.every((e) => e.lucky === true)).toBe(true);
    // Counted twice it would be 10%, and this roll would strike.
    expect(over.some((e) => e.lucky)).toBe(false);
    // Elation adds nothing for a fighter whose resolved rate is 0%, and draws no roll for one: as in the engine, the
    // fight's random numbers are the same with or without a 0% rate. One roll per Elation hit is the whole difference
    // (first version of task 7: the roll was drawn at 0% as well, and the two counts were equal).
    expect(skill(0, 0.0001).some((e) => e.lucky)).toBe(false);
    const drawn = (lucky: number, affixes: string[] = []) => { const rng = fixed(0.99); const out = simulateFight({ ...input(lucky), affixes }, rng); return [rng.count(), hits(out, "a0:elation").length]; };
    const [none, played] = drawn(0), [some] = drawn(BASE_LUCKY);
    expect(played).toBe(under.length);
    expect(some - none).toBe(played);
    // Lost Luck leaves the base 5% at 0%: no roll either.
    expect(drawn(BASE_LUCKY, ["Lost Luck"])[0]).toBe(none);
    // The engine takes the result as given: the strike's ×2 is in the hit once, with this fight's own spread.
    under.forEach((e, i) => expect(e.amount! / over[i].amount!).toBeCloseTo((2 * spreadOf(0.0499)) / spreadOf(0.0501), 9));
  });
});

// --------------------------------------------------------------------------------------------- defect 9

describe("defect 9: Get Out of Jail Free Card holds for the whole attack that triggered it", () => {
  const guard = (more: Partial<EnemyIn> = {}) => [fe("Guard", 1000, { ...QUIET, ...more })];

  it("later hits of the same attack cannot defeat, and a separate attack at the same moment can", () => {
    // Three hits of 600 on 1000 HP. The second would leave −200: the card sets the enemy to 100 (10%). The third is
    // the same attack and takes nothing (2.0.1: it defeated the enemy). Echo's Follow-Up ATK is another attack.
    const hero = fa("Hero", 100, 0, { profile: { moves: { turn: [hit(6, "one", 3)] } } });
    const echo = fa("Echo", 150, -0.9, { place: "off", profile: { followUp: { every: 1, mult: 1 } } });
    const out = simulateFight(fight([hero, echo], guard(), { affixes: [JAIL] }), never);
    expect(kinds(out, 100)).toEqual(["a0:turn e0 600", "boon e0", "a0:turn e0 300", "a0:turn e0 0", "a1:follow-up e0 100", "kill e0", "end"]);
    const own = hits(out, "a0:turn"), other = hits(out, "a1:follow-up");
    expect(new Set(own.map((e) => e.attack)).size).toBe(1);
    expect(other[0].attack).not.toBe(own[0].attack);
    expect(other[0].t).toBe(own[0].t);
    expect(out).toMatchObject({ won: true, end: 100, kills: 1 });
    // Without the affix the second hit finishes it.
    expect(landed(simulateFight(fight([hero, echo], guard()), never), "a0:turn")).toEqual([["e0", 600], ["e0", 400]]);
  });

  it("Execute triggers the card and cannot finish the enemy it holds", () => {
    // Two hits of 950 by a character who executes under 12%. The first leaves 50 (5%): Execute would finish it, so
    // the card triggers and sets 100 (10%). 10% is under 12% as well, but the second hit is the same attack.
    // 2.0.1: Execute defeated the enemy at once, and the card was never used.
    const hero = fa("Reaper", 100, 0, { profile: { execute: 0.12, moves: { turn: [hit(9.5, "one", 2)] } } });
    const out = simulateFight(fight([hero], guard(), { affixes: [JAIL], limit: 250 }), never);
    expect(kinds(out, 100)).toEqual(["boon e0", "a0:turn e0 900", "a0:turn e0 0"]);
    // The next turn is another attack: the card is used up, and it defeats.
    expect(kinds(out, 200)).toEqual(["a0:turn e0 100", "kill e0", "end"]);
    expect(out.events.filter((e) => e.kind === "boon")).toHaveLength(1);
  });

  it("Execute from above 10% sets HP to exactly 10% on activation, so a separate attack can win", () => {
    // 890 leaves 110, inside the 12% Execute range. Execute would kill, so the card sets 100.
    // The old lower-bound check left 110 instead, and the next attack left 5 at timeout.
    const hero = fa("Reaper", 890, 0, { profile: { execute: 0.12 } });
    const out = simulateFight(fight([hero, fa("Closer", 105, -0.3)], guard(), { affixes: [JAIL] }), never);
    expect(hpAt(out, 110).get("e0")).toBe(100);
    expect(out.events.filter((e) => e.kind === "boon")).toHaveLength(1);
    expect(out.events.filter((e) => e.kind === "hit").map((e) => [e.effect, e.amount]))
      .toEqual([["a0:turn", 900], ["a1:turn", 100]]);
    expect(out).toMatchObject({ won: true, kills: 1, dealt: [900, 100] });
  });

  it("Break DMG of that attack is held too", () => {
    // 995 leaves 5 HP (0.5%): the card sets 100. The same attack breaks the enemy's Weakness (breaker ×3) and its
    // Break DMG on the broken enemy takes nothing (2.0.1: it defeated the enemy).
    const hero = fa("Breaker", 995, 0, { profile: { breaker: 3 } });
    const out = simulateFight(fight([hero], guard(), { affixes: [JAIL], limit: 250 }), never);
    expect(kinds(out, 100)).toEqual(["boon e0", "a0:turn e0 900", "break", "a0:break e0 0"]);
    expect(hits(out, "a0:break")[0].attack).toBe(hits(out, "a0:turn")[0].attack);
    expect(hpAt(out, 150).get("e0")).toBe(100);
    expect(kinds(out, 200)).toEqual(["a0:turn e0 100", "kill e0", "end"]);
  });

  it("carried overkill is part of the attack: it triggers the next enemy's card and stops there; once per enemy", () => {
    // 100: A (100 HP) uses its card and is left with 10. 200: A falls, 1990 carries to B, whose card leaves it 100.
    // 300: B falls. Each enemy has one card, and nothing carries out of an enemy that was held.
    const out = simulateFight(fight([fa("Hero", 2000)], [fe("A", 100, QUIET), fe("B", 1000, QUIET)], { affixes: [JAIL], limit: 300 }), never);
    expect(kinds(out, 100)).toEqual(["boon e0", "a0:turn e0 90"]);
    expect(kinds(out, 200)).toEqual(["a0:turn e0 10", "kill e0", "boon e1", "a0:overkill e1 900"]);
    expect(hits(out, "a0:overkill")[0].attack).toBe(hits(out, "a0:turn")[1].attack);
    expect(kinds(out, 300)).toEqual(["a0:turn e1 100", "kill e1", "end"]);
  });

  /** Everything ally 0 dealt: [time, effect, DMG]. (The Guard has turns in the DoT fights: its ATK is 0, and the one roll it asks for picks its target.) */
  const own = (out: FightOut) => out.events.filter((e) => e.kind === "hit" && e.from === "a0").map((e) => [e.t, e.effect, e.amount]);

  it("a DoT tick carries the id of the attack that applied it and is held like every other hit of that attack", () => {
    // 100: 995 leaves the Guard on its card's 100 and a DoT of 20% (199) for 2 of the Guard's turns (SPD 400: every
    // 25). The ticks at 100 and 125 carry the id of the attack that triggered the card and take nothing. 200:
    // Poison's next turn is another attack, and it defeats. (The first version of task 7 read a tick as outside the
    // attack, and this test said so: the first tick defeated the Guard with the triggering attack's id.)
    const hero = fa("Poison", 995, 0, { profile: { dot: { share: 0.2, turns: 2 } } });
    const out = simulateFight(fight([hero], guard({ spd: 400 }), { affixes: [JAIL], limit: 260 }), fixed(0));
    expect(own(out)).toEqual([[100, "a0:turn", 900], [100, "a0:dot", 0], [125, "a0:dot", 0], [200, "a0:turn", 100]]);
    const [first, tick1, tick2, second] = out.events.filter((e) => e.kind === "hit" && e.from === "a0");
    expect([tick1.attack, tick2.attack]).toEqual([first.attack, first.attack]);
    expect(second.attack).not.toBe(first.attack);
    expect(hpAt(out, 150).get("e0")).toBe(100);
    expect(out.events.filter((e) => e.kind === "boon")).toHaveLength(1);
    expect(out).toMatchObject({ won: true, end: 200, kills: 1 });
    // Without the card the first tick finishes the Guard: 5 HP are left after the 995.
    expect(own(simulateFight(fight([hero], guard({ spd: 400 })), fixed(0)))).toEqual([[100, "a0:turn", 995], [100, "a0:dot", 5]]);
  });

  it("a DoT tick can trigger the card: the later ticks of that attack are held with it", () => {
    // 100: 500, and a DoT of 60% (300) for 3 turns; the first tick leaves 200. 125: the second would leave −100: the
    // card triggers on the tick and sets 100. 150: the third tick is the same attack and takes nothing.
    // The first version of task 7 held the triggering tick alone: the third tick defeated the Guard.
    const hero = fa("Poison", 500, 0, { profile: { dot: { share: 0.6, turns: 3 } } });
    const out = simulateFight(fight([hero], guard({ spd: 400 }), { affixes: [JAIL], limit: 190 }), fixed(0));
    expect(own(out)).toEqual([[100, "a0:turn", 500], [100, "a0:dot", 300], [125, "a0:dot", 100], [150, "a0:dot", 0]]);
    expect(new Set(out.events.filter((e) => e.kind === "hit" && e.from === "a0").map((e) => e.attack)).size).toBe(1);
    expect(kinds(out, 125).slice(0, 2)).toEqual(["boon e0", "a0:dot e0 100"]);
    expect(out.events.filter((e) => e.kind === "boon")).toHaveLength(1);
    expect(hpAt(out, 180).get("e0")).toBe(100);
    expect(out).toMatchObject({ won: false, kills: 0 });
    // A separate attack defeats: with 10 more Action Value, Poison's turn at 200 does.
    const longer = simulateFight(fight([hero], guard({ spd: 400 }), { affixes: [JAIL], limit: 200 }), fixed(0));
    expect(own(longer).slice(4)).toEqual([[200, "a0:turn", 100]]);
    expect(longer).toMatchObject({ won: true, kills: 1 });
  });

  it("the HP the card sets is recorded: the viewer and the share cleared follow the fight", () => {
    // 100: 950 leaves 50 (5%: over 1%, no card). 200: the next 950 would defeat: the card SETS 100, which is 50 more
    // than the enemy had. The hit took nothing and the 50 is recorded as healing (2.0.1 recorded neither: the viewer
    // showed 50 HP and the share cleared said 95% for an enemy that had 100 of its 1000 left).
    const out = simulateFight(fight([fa("Hero", 950)], guard(), { affixes: [JAIL], limit: 250 }), never);
    expect(kinds(out, 200)).toEqual(["boon e0", "a0:turn e0 0", "heal"]);
    expect(out.events.find((e) => e.kind === "heal")).toMatchObject({ to: "e0", amount: 50 });
    expect(hpAt(out, 150).get("e0")).toBe(50);
    expect(hpAt(out, 250).get("e0")).toBe(100);
    expect(out.cleared).toBeCloseTo(0.9, 12);
    expect(out.dealt[0]).toBe(950);
  });

  it("only the hit that triggers the card sets HP to 10%: a held tick gives nothing back after another attack", () => {
    // 100: Poison's 995 triggers the card: 100 HP, and a DoT of 20% for 2 of the Guard's turns (SPD 250: every 40).
    // 111.1: Chip (SPD 90) is another attack and takes 60: 40 HP. 120: the tick carries the id of Poison's attack and
    // is held: it takes nothing, and the Guard stays on its 40. 133.3: Finisher (SPD 75) deals 50 and wins.
    // Before the second review the tick "set" 10% again: 60 HP of healing the card gives once, Finisher's 50 left 50
    // and the fight was lost at 150.
    const poison = fa("Poison", 995, 0, { profile: { dot: { share: 0.2, turns: 2 } } });
    const squad = () => [poison, fa("Chip", 60, -0.1), fa("Finisher", 50, -0.25)];
    const out = simulateFight(fight(squad(), guard({ spd: 250 }), { affixes: [JAIL] }), fixed(0));
    const taken = out.events.filter((e) => e.kind === "hit" && e.to === "e0");
    expect(taken.map((e) => [Math.round(e.t), e.effect, e.amount])).toEqual([[100, "a0:turn", 900], [111, "a1:turn", 60], [120, "a0:dot", 0], [133, "a2:turn", 40]]);
    // The tick is the held attack; Chip's and Finisher's are others.
    expect(taken[2].attack).toBe(taken[0].attack);
    expect(new Set(taken.map((e) => e.attack)).size).toBe(3);
    expect(out.events.filter((e) => e.kind === "heal")).toEqual([]);
    expect(out.events.filter((e) => e.kind === "boon")).toHaveLength(1);
    expect(hpAt(out, 115).get("e0")).toBe(40);
    expect(hpAt(out, 125).get("e0")).toBe(40);
    expect(out).toMatchObject({ won: true, kills: 1 });
    expect(out.cleared).toBe(1);
    // The held attack still cannot defeat from under the floor: without Finisher the second tick (160) takes nothing
    // either, and the Guard ends the fight on the 40 HP Chip left it.
    const two = simulateFight(fight(squad().slice(0, 2), guard({ spd: 250 }), { affixes: [JAIL], limit: 190 }), fixed(0));
    expect(two.events.filter((e) => e.kind === "hit" && e.to === "e0").map((e) => [Math.round(e.t), e.effect, e.amount])).toEqual([[100, "a0:turn", 900], [111, "a1:turn", 60], [120, "a0:dot", 0], [160, "a0:dot", 0]]);
    expect(two.events.filter((e) => e.kind === "heal")).toEqual([]);
    expect(hpAt(two, 180).get("e0")).toBe(40);
    expect(two).toMatchObject({ won: false, kills: 0 });
    expect(two.cleared).toBeCloseTo(0.96, 12);
  });
});

// --------------------------------------------------------------------------------------------- defect 10

describe("defect 10: overkill carries what the hit really had left, once", () => {
  /** Everything one attack dealt, in order: [effect path, target, DMG]. */
  const attackOf = (out: FightOut, first: TlEvent) => out.events.filter((e) => e.kind === "hit" && e.attack === first.attack).map((e) => [e.effect!.split(":")[1], e.to, round6(e.amount!)]);
  /** Each carry is no more than what was left before it: the hit's whole size minus everything applied so far. */
  function expectBounded(out: FightOut, size: number): void {
    const first = hits(out, "a0:turn")[0];
    const all = out.events.filter((e) => e.kind === "hit" && e.attack === first.attack);
    let left = size;
    for (const e of all) { expect(e.amount!).toBeLessThanOrEqual(left + 1e-9); left -= e.amount!; }
    // Nothing is lost while there is an enemy to take it, and nothing is made.
    expect(all.reduce((n, e) => n + e.amount!, 0)).toBeCloseTo(size, 6);
  }
  const line = () => [fe("A", 500, QUIET), fe("B", 600, QUIET), fe("C", 700, QUIET), fe("D", 5000, QUIET)];

  it("several kills in a row under Lead by Example, a Lucky Strike and Ultimate Instant", () => {
    // Every roll is 0.5: the spread is exactly ×1. Hero (hit 1000) is the squad's top dealer: ×0.75. A boss fight
    // with 150 Action Value: a turn in its last 100 is inside Ultimate Instant, ×2. Lucky Strike Rate 100%, DMG +50%:
    // ×2.5. The hit is 1000 × 0.75 × 2 × 2.5 = 3750. A takes 500 (3250 left), B 600 (2650), C 700 (1950), D the 1950.
    // 2.0.1: the leftover was taken from the bare 1000 (500), then ×0.75 ×2 again: 750 → B, and nothing after.
    const hero = fa("Hero", 1000, 0, { lucky: 1, luckyDmg: 0.5 });
    const out = simulateFight(fight([hero], line(), { flat: false, boss: true, affixes: ["Lead by Example"] }), fixed(0.5));
    const main = hits(out, "a0:turn")[0];
    expect(main.t).toBeGreaterThan(50);
    expect(attackOf(out, main)).toEqual([["turn", "e0", 500], ["overkill", "e1", 600], ["overkill", "e2", 700], ["overkill", "e3", 1950]]);
    expect(main.lucky).toBe(true);
    // The carry is the same strike going on: not a second Lucky Strike, and not rolled for.
    expect(hits(out, "a0:overkill").some((e) => e.lucky)).toBe(false);
    expectBounded(out, 1000 * 0.75 * 2 * 2.5);
    expect(out.kills).toBe(3);
    // Attribution and totals agree: the events are what the fight counted.
    expect(out.dealt[0]).toBeCloseTo(3750, 6);
    expect(out.cleared).toBeCloseTo(3750 / 6800, 9);

    // Not the top dealer: ×1.1. 1000 × 1.1 × 2 × 2.5 = 5500 → 500, 600, 700 and 3700.
    const top = fa("Top", 9000, -0.9, { place: "off" });
    const other = simulateFight(fight([hero, top], line(), { flat: false, boss: true, affixes: ["Lead by Example"] }), fixed(0.5));
    expect(attackOf(other, hits(other, "a0:turn")[0])).toEqual([["turn", "e0", 500], ["overkill", "e1", 600], ["overkill", "e2", 700], ["overkill", "e3", 3700]]);
    expectBounded(other, 1000 * 1.1 * 2 * 2.5);
  });

  it("the spread, the fight's and the squad's modifiers are in the leftover once", () => {
    // Spread: a roll of 0.9 is ×1.08. 1000 × 1.08 = 1080 → A 500, B 580 (2.0.1: 500 × 1.08 = 540).
    const spread = simulateFight(fight([fa("Hero", 1000)], line(), { flat: false }), fixed(0.9));
    expect(spread.events.some((e) => e.lucky)).toBe(false);
    expect(attackOf(spread, hits(spread, "a0:turn")[0])).toEqual([["turn", "e0", 500], ["overkill", "e1", 580]]);
    // Rusting Treasury with 10 idle pieces: enemies take 60%. 1000 × 0.6 = 600 → A 500, B 100 (2.0.1: 500 × 0.6 = 300).
    const rust = simulateFight(fight([fa("Hero", 1000)], line(), { affixes: ["Rusting Treasury"], idleItems: 10 }), never);
    expect(attackOf(rust, hits(rust, "a0:turn")[0])).toEqual([["turn", "e0", 500], ["overkill", "e1", 100]]);
    // A carry that defeats nobody ends the chain, and a hit that defeats nobody carries nothing.
    const none = simulateFight(fight([fa("Hero", 400)], line()), never);
    expect(attackOf(none, hits(none, "a0:turn")[0])).toEqual([["turn", "e0", 400]]);
  });

  it("every leftover above zero is carried: 1 DMG, less than 1 DMG, and past the eighth enemy", () => {
    // 2 DMG into two enemies with 1 HP each: the first takes 1 and the 1 left over defeats the second. The first
    // version of task 7 (as 2.0.1) dropped a leftover of 1 or less: the second enemy lived and the fight was lost.
    const pair = () => [fe("A", 1, QUIET), fe("B", 1, QUIET)];
    const two = simulateFight(fight([fa("Hero", 2)], pair()), never);
    expect(attackOf(two, hits(two, "a0:turn")[0])).toEqual([["turn", "e0", 1], ["overkill", "e1", 1]]);
    expect(two).toMatchObject({ won: true, end: 100, kills: 2 });
    expectBounded(two, 2);
    // 1.5 DMG: half a point is left over, and it lands.
    const half = simulateFight(fight([fa("Hero", 1.5)], pair()), never);
    expect(attackOf(half, hits(half, "a0:turn")[0])).toEqual([["turn", "e0", 1], ["overkill", "e1", 0.5]]);
    expect(hpAt(half, 120).get("e1")).toBe(0.5);
    expectBounded(half, 1.5);
    // Exactly enough leaves nothing: no carry event of 0 DMG.
    const exact = simulateFight(fight([fa("Hero", 1)], pair()), never);
    expect(attackOf(exact, hits(exact, "a0:turn")[0])).toEqual([["turn", "e0", 1]]);
    // Twelve enemies with 1 HP and 12 DMG: the chain does not stop at the eighth.
    const many = simulateFight(fight([fa("Hero", 12)], Array.from({ length: 12 }, (_, i) => fe(`E${i}`, 1, QUIET))), never);
    expect(attackOf(many, hits(many, "a0:turn")[0])).toEqual(Array.from({ length: 12 }, (_, i) => [i ? "overkill" : "turn", `e${i}`, 1]));
    expect(many).toMatchObject({ won: true, end: 100, kills: 12 });
    expectBounded(many, 12);
  });

  it("ASSUMED: a carry does not Execute, so it never deals more than the hit had left", () => {
    // Reaper executes under 12%. Her 1000 defeats A (500 HP) with 500 left over. B has 550: the 500 leaves it 50,
    // which is 9% of its HP. 2.0.1 executed B with the carry: an overkill hit of 550 out of a leftover of 500.
    const reaper = () => fa("Reaper", 1000, 0, { profile: { execute: 0.12 } });
    const out = simulateFight(fight([reaper()], [fe("A", 500, QUIET), fe("B", 550, QUIET), fe("C", 5000, QUIET)], { limit: 250 }), never);
    expect(attackOf(out, hits(out, "a0:turn")[0])).toEqual([["turn", "e0", 500], ["overkill", "e1", 500]]);
    expectBounded(out, 1000);
    expect(hpAt(out, 150).get("e1")).toBe(50);
    // Her next turn is a hit of her own: B falls to it and the 950 left goes on to C.
    expect(kinds(out, 200)).toEqual(["a0:turn e1 50", "kill e1", "a0:overkill e2 950"]);
    // A hit of her own still executes: 1000 leaves 100 of 1100 (9%), and the enemy is finished.
    const own = simulateFight(fight([reaper()], [fe("B", 1100, QUIET)]), never);
    expect(landed(own, "a0:turn")).toEqual([["e0", 1100]]);
    expect(own).toMatchObject({ won: true, kills: 1 });
  });

  it("a hit a Shutdown or Stalled on Repeat cut to 1 DMG carries what is left of that 1 DMG", () => {
    // Two enemies with 0.5 HP each, and a hit of 1000 cut to 1 DMG: the first takes 0.5 and the 0.5 left over defeats
    // the second. Before the second review a cut hit carried nothing: the second enemy lived and the fight was lost.
    const halves = (more: Partial<EnemyIn> = {}) => [fe("A", 0.5, { ...QUIET, ...more }), fe("B", 0.5, { ...QUIET, ...more })];
    const won = [["turn", "e0", 0.5], ["overkill", "e1", 0.5]];
    const front = simulateFight(fight([fa("Hero", 1000)], halves(), { affixes: ["Frontend Shutdown"] }), never);
    expect(attackOf(front, hits(front, "a0:turn")[0])).toEqual(won);
    expect(front).toMatchObject({ won: true, end: 100, kills: 2 });
    const back = simulateFight(fight([fa("Hero", 1000, 0, { place: "off" })], halves(), { affixes: ["Backend Shutdown"] }), never);
    expect(attackOf(back, hits(back, "a0:turn")[0])).toEqual(won);
    expect(back).toMatchObject({ won: true, end: 100, kills: 2 });
    // The affix is what cut the hit: on the other side of the field the 1000 lands whole (0.5 each, the rest lost).
    const free = simulateFight(fight([fa("Hero", 1000, 0, { place: "off" })], [fe("A", 600, QUIET), fe("B", 600, QUIET)], { affixes: ["Frontend Shutdown"] }), never);
    expect(attackOf(free, hits(free, "a0:turn")[0])).toEqual([["turn", "e0", 600], ["overkill", "e1", 400]]);

    // Stalled on Repeat: the two enemies (SPD 500, ATK 0) have acted 7 times by 80, so Hero's attack at 100 deals 1.
    const stalled = simulateFight(fight([fa("Hero", 1000)], halves({ spd: 500 }), { affixes: ["Stalled on Repeat"] }), fixed(0));
    const note = stalled.events.find((e) => e.kind === "boon" && /^Stalled on Repeat/.test(e.text ?? ""))!;
    const first = hits(stalled, "a0:turn")[0];
    expect(note.t).toBe(80);
    expect(first.t).toBe(100);
    expect(attackOf(stalled, first)).toEqual(won);
    expect(stalled).toMatchObject({ won: true, end: 100, kills: 2 });

    // With no target modifiers the cut hit is worth 1 DMG in all. 0.4, 0.4 and the 0.2 that is left.
    const three = () => [fe("A", 0.4, QUIET), fe("B", 0.4, QUIET), fe("C", 5, QUIET)];
    const bounded = simulateFight(fight([fa("Hero", 1000)], three(), { affixes: ["Frontend Shutdown"], limit: 250 }), never);
    expect(attackOf(bounded, hits(bounded, "a0:turn")[0])).toEqual([["turn", "e0", 0.4], ["overkill", "e1", 0.4], ["overkill", "e2", 0.2]]);
    expectBounded(bounded, 1);
    expect(hpAt(bounded, 150).get("e2")).toBeCloseTo(4.8, 9);
    // Rusting Treasury (10 idle pieces: enemies take 60%) is in the cut hit once: 0.6 → 0.4 and 0.2.
    const rust = simulateFight(fight([fa("Hero", 1000)], three(), { affixes: ["Frontend Shutdown", "Rusting Treasury"], idleItems: 10 }), never);
    expect(attackOf(rust, hits(rust, "a0:turn")[0])).toEqual([["turn", "e0", 0.4], ["overkill", "e1", 0.2]]);
    expectBounded(rust, 0.6);
    // A broken target takes 10% extra once. The cut hit is worth 1.1 and carries just 0.6.
    const breaker = fa("Breaker", 0, 0.3, { place: "off", profile: { breaker: 3 } });
    const broken = simulateFight(fight([breaker, fa("Hero", 500)], [fe("A", 0.5, QUIET), fe("B", 2, QUIET)], { affixes: ["Frontend Shutdown"] }), never);
    expect(attackOf(broken, hits(broken, "a1:turn")[0])).toEqual([["turn", "e0", 0.5], ["overkill", "e1", 0.6]]);
    // The Shutdown is used up by that attack: the next turn's hit is whole again.
    expect(kinds(bounded, 200)).toEqual(["a0:turn e2 4.8", "kill e2", "end"]);
  });
});

// --------------------------------------------------------------------------------------------- the whole, over many fights

describe("damage attribution and totals agree, over many seeded fights", () => {
  it("events, per-ally totals and the viewer's HP are one account; a held enemy is never defeated by the attack that triggered its card", () => {
    const squads: (() => FighterIn[])[] = [
      () => [fa("Reaper", 900, 0.2, { lucky: 0.3, luckyDmg: 0.5, profile: { execute: 0.12 } }), fa("Blast", 300, 0, { lucky: 0.05, profile: { moves: { turn: [hit(1.5, "one", 2), hit(0.6, "adjacent")], ult: [hit(2, "split")] }, ult: { cost: 100, aoe: false }, breaker: 2 } }), fa("Poison", 400, 0.1, { place: "off", lucky: 0.05, profile: { dot: { share: 0.4, turns: 2 }, followUp: { every: 3, mult: 0.8 } } })],
      () => [fa("Solo", 2500, 0.4, { lucky: 0.6, luckyDmg: 1 }), fa("Wide", 500, 0, { lucky: 0.05, profile: { aoe: true, ult: { cost: 90, aoe: true } } })],
      // A slow character whose DoT does most of the work: enemies get turns (and ticks) between her attacks, so a
      // card is often still holding against the attack whose DoT is ticking.
      () => [fa("Poison", 700, -0.4, { lucky: 0.05, profile: { dot: { share: 0.6, turns: 3 } } })],
      // The same with a fast, weak second attacker: her hits take a held enemy under its 10% between Poison's ticks,
      // and those ticks must then leave it where it is.
      () => [fa("Poison", 700, -0.4, { lucky: 0.05, profile: { dot: { share: 0.6, turns: 3 } } }), fa("Chip", 25, 1.5, { place: "off", lucky: 0.05 })],
    ];
    const waves: (() => EnemyIn[])[] = [
      () => Array.from({ length: 6 }, (_, i) => fe(`Grunt ${i}`, 600 + 350 * i, { atk: 60, spd: 110, wave: i < 3 ? 1 : 2 })),
      () => [fe("Elite", 9000, { elite: true, atk: 90, spd: 130 }), fe("Add", 500, { atk: 40, spd: 90 }), fe("Add", 700, { atk: 40, spd: 90 })],
      () => [fe("Boss", 30000, { boss: true, atk: 120, spd: 120 })],
    ];
    const affixSets = [[JAIL], [JAIL, "Lead by Example", "Lost Luck"], [JAIL, "Rusting Treasury"], ["Lead by Example"], []];
    let fights = 0, cards = 0, overkills = 0, won = 0, held = 0, heldTicks = 0, raised = 0, heldUnder = 0;
    for (const [si, squad] of squads.entries()) for (const [wi, wave] of waves.entries()) for (const affixes of affixSets) for (let k = 0; k < 8; k++) {
      const label = `squad ${si}, wave ${wi}, [${affixes.join(", ")}] #${k}`;
      const input = fight(squad(), wave(), { flat: false, limit: 260, boss: wi === 2, affixes, idleItems: 4 });
      const out = simulateFight(input, createRng(`damage:${label}`));
      fights++; if (out.won) won++;
      const max = new Map(out.units.map((u) => [u.id, u.maxHp]));
      const shown = new Map(max);
      const dealt = input.allies.map(() => 0);
      /** Enemy id → the attack its card is holding against. */
      const holding = new Map<string, number>();
      out.events.forEach((e, i) => {
        if (e.kind === "boon" && /Get Out of Jail Free Card$/.test(e.text ?? "")) {
          cards++;
          if (holding.has(e.to!)) throw new Error(`${label}: ${e.to} used its card twice`);
          // The hit that follows the note is the one that triggered it.
          const trigger = out.events[i + 1];
          if (trigger.kind !== "hit" || trigger.to !== e.to) throw new Error(`${label}: no hit follows the card of ${e.to}`);
          holding.set(e.to!, trigger.attack!);
        }
        /** The note of this enemy's card comes right before the hit that triggered it. */
        const triggered = (j: number) => { const b = out.events[j - 1]; return b?.kind === "boon" && b.to === out.events[j].to && /Get Out of Jail Free Card$/.test(b.text ?? ""); };
        if (e.kind === "heal" && e.to?.startsWith("e")) {
          // The only HP an enemy gets back in these fights is what its card sets, once, on the hit that triggered it.
          const hitBefore = out.events[i - 1];
          if (hitBefore?.kind !== "hit" || hitBefore.to !== e.to || !triggered(i - 1)) throw new Error(`${label}: ${e.to} is healed without a card being triggered`);
          raised++;
          shown.set(e.to, shown.get(e.to)! + e.amount!);
        }
        if (e.kind !== "hit" || !e.to?.startsWith("e")) return;
        if (e.effect!.endsWith(":overkill")) overkills++;
        dealt[Number(e.from!.slice(1))] += e.amount!;
        const prev = shown.get(e.to)!;
        const left = prev - e.amount!;
        shown.set(e.to, left);
        if (left < -1e-6) throw new Error(`${label}: ${e.to} is shown at ${left} HP`);
        const next = out.events[i + 1];
        if (holding.get(e.to) === e.attack) {
          // While the card holds (every hit with the id of the attack that triggered it, DoT ticks included): the hit
          // that triggered it leaves the enemy at 10% of Max HP (the HP the card gives back is the healing recorded
          // right after it). Every later hit of that attack leaves the enemy at 10% too, or, when another attack has
          // taken it lower in between, exactly where it was: it takes nothing and gives nothing back.
          const floor = max.get(e.to)! * 0.1;
          const set = left + (next?.kind === "heal" && next.to === e.to ? next.amount! : 0);
          const want = triggered(i) ? floor : Math.min(prev, floor);
          held++; if (e.effect!.endsWith(":dot")) heldTicks++;
          if (!triggered(i) && prev < floor - 1e-6) heldUnder++;
          if (triggered(i) && Math.abs(set - floor) > 1e-6) throw new Error(`${label}: ${e.to} used its card but has ${set} HP instead of ${floor}`);
          if (set < want - 1e-6) throw new Error(`${label}: ${e.to} went under its card's floor (${set} for ${want}) during attack ${e.attack}`);
          if (!triggered(i) && set > prev + 1e-6) throw new Error(`${label}: ${e.to} was raised to ${set} by a later hit of attack ${e.attack}`);
        }
        // A defeat is recorded exactly when the events have taken all the HP.
        const killed = next?.kind === "kill" && next.to === e.to;
        if (killed !== left <= 1e-6) throw new Error(`${label}: ${e.to} ${killed ? "is defeated with" : "is alive with"} ${left} HP shown`);
      });
      dealt.forEach((n, i) => expect(out.dealt[i], `${label}: ally ${i}`).toBeCloseTo(n, 6));
      // The same seed gives the same fight.
      if (k === 0) expect(simulateFight(input, createRng(`damage:${label}`)).events).toEqual(out.events);
    }
    expect(fights).toBe(480);
    // The sweep reaches what it is about.
    expect(cards).toBeGreaterThan(100);
    expect(held).toBeGreaterThan(cards);
    expect(heldTicks).toBeGreaterThan(0);
    // Cards that raised an enemy to 10%, and held hits that met an enemy another attack had taken under 10%.
    expect(raised).toBeGreaterThan(0);
    expect(heldUnder).toBeGreaterThan(0);
    expect(overkills).toBeGreaterThan(100);
    expect(won).toBeGreaterThan(20);
    expect(won).toBeLessThan(fights);
  });
});
