/**
 * Currency Wars 3.0, stage 2: damage clauses with a typed handler (fight/damageAbilities.ts) and Strength Through
 * Setbacks. Each played clause is played here in a flat fight (no spread, no Lucky Strike) and its amount, target,
 * owner and time are checked against numbers worked out by hand in the comment beside them.
 *
 * Times: an ally with no SPD Amplification has a turn every 100 Action Value, one with +100% every 50. At the same
 * moment the allies act first, in the input's order, then the enemies. An Ultimate costs 100 Energy on these pages; a
 * character starts with half of it, gains 30 per turn and 10 per hit taken (fight/energy.ts), so `energy: 50` on top
 * casts it on the first turn.
 * Amounts: a hit of "X% of ATK" is X% of the fighter's `hit` (100 here). "X% of Max HP" is 2.2 × X% of it
 * (MOVES_ASSUMED.statRatio). Break Effect of −100% keeps Weakness Break out of the amounts.
 *
 * Every page here is invented: the sentence forms are the ones the 4.7 pages use, with other names and other numbers.
 * The real pages are read from a local snapshot only (the last block, CW_PACK), and none of their text is written here.
 */
import { describe, expect, it } from "vitest";
import { sentencesOf } from "../currencywars/abilities";
import { bondEffect } from "../currencywars/combat";
import { coverageOf } from "../currencywars/coverage";
import { profileFactor, simulateFight, type FightIn, type FightOut, type FighterIn, type Profile } from "../currencywars/engine";
import { assembleFight } from "../currencywars/fight/assemble";
import { compileAbilities } from "../currencywars/fight/abilities";
import { conditionalHit, DAMAGE_ASSUMED, DAMAGE_NOT_PLAYED, DAMAGE_STAT_RATIO, ENEMY_HP_HIT, STATE_HIT, uncountedHit } from "../currencywars/fight/damageAbilities";
import type { OppositionContext } from "../currencywars/fight/opposition";
import { resolveSquad, type SquadContext } from "../currencywars/fight/squad";
import { readElationPage } from "../currencywars/fight/elationAbilities";
import { kitEffect } from "../currencywars/kits";
import { MOVES_ASSUMED, moveEnergyOf, moveSet, unplayableHit } from "../currencywars/moves";
import type { CwAbility, CwCharInfo } from "../currencywars/parse";
import { profileOf, profileSummary, TYPICAL_KIT, typicalKitReason, typicalMoves } from "../currencywars/profiles";
import { combatRules, RULE_INFO, SETBACKS_ASSUMED } from "../currencywars/rules";
import type { CwPack } from "../currencywars/sim";
import { createRng } from "../warp/simulator";
import { readPack } from "../../../scripts/cw-coverage-input";
import { fa, fe } from "./fixtures/cw/packs";
import { atStage1 } from "./fixtures/cw/energy";
import { STAGE2_PACK } from "./fixtures/cw/roster-stage2";
import { DAMAGE_PAGES } from "./fixtures/cw/scenarios-stage2";

const flat = (allies: FightIn["allies"], enemies: FightIn["enemies"], limit: number, more: Partial<FightIn> = {}): FightIn => ({ allies, enemies, limit, reviveCost: 15, boss: false, flat: true, ...more });
const play = (input: FightIn, seed = "sentences") => simulateFight(atStage1(input), createRng(seed));
const r6 = (x: number) => Math.round(x * 1e6) / 1e6;
/** [time, amount] of every hit from one unit (to one unit, through one effect), in order. */
const hits = (out: FightOut, from: string, to?: string, effect?: string) => out.events.filter((e) => e.kind === "hit" && e.from === from && (!to || e.to === to) && (!effect || e.effect === effect)).map((e) => [e.t, r6(e.amount!)]);
/** [time, target, amount] of every hit through one effect. */
const through = (out: FightOut, effect: string) => out.events.filter((e) => e.kind === "hit" && e.effect === effect).map((e) => [e.t, e.to, r6(e.amount!)]);
const feed = (out: FightOut, about: RegExp) => out.events.filter((e) => (e.kind === "boon" || e.kind === "resource") && about.test(e.text ?? "")).map((e) => `${e.t} ${e.text}`);
const row = (name: string, type: string, effect: string): CwAbility => ({ name, types: [type], effect });
const page = (place: "on" | "off", list: CwAbility[], cost = 2, energy = 100): CwCharInfo => ({
  cost, field: place, roles: [], bonds: [], hp: [0, 0, 0], onField: place === "on" ? [100, 160, 220] : [], offField: place === "off" ? [100, 160, 220] : [],
  abilities: [{ group: place === "on" ? "On Field" : "Off Field", list }],
  summaries: [{ name: "x", types: [], desc: "", energy: list.some((a) => a.types.includes("Ultimate")) ? energy : undefined }],
});
const placeOf = (info: CwCharInfo) => (info.field === "off" ? "off" : "on");
const profile = (name: string, info: CwCharInfo, stars = 1) => profileOf(info, name, stars, placeOf(info), info.cost);
const paged = (name: string, info: CwCharInfo, stars: 1 | 2 | 3 | 4, extra: Partial<FighterIn> = {}): FighterIn =>
  fa(name, 100, 0, { cost: info.cost, stars, place: placeOf(info), maxHp: 1e9, brk: -1, profile: profile(name, info, stars), ...extra });
const plain = (name: string, spd = 0, extra: Partial<FighterIn> = {}) => fa(name, 100, spd, { maxHp: 1e9, brk: -1, ...extra });
/** An enemy that never acts in the time a test looks at. */
const dummy = (name: string, hp = 1e9) => fe(name, hp, { atk: 1, spd: 10 });
const packOf = (info: Record<string, CwCharInfo>): CwPack => ({ ...STAGE2_PACK, characters: Object.keys(info).map((name) => ({ name, cost: info[name].cost })), info });
const claimsOf = (name: string, info: CwCharInfo, stars = 1) => moveSet(info, stars, placeOf(info), info.cost, name).damage?.claims ?? {};
/** The record's status and claim for the sentence that starts with `start`. */
const recorded = (name: string, info: CwCharInfo, start: string) => {
  const s = coverageOf(packOf({ [name]: info })).sentences.filter((x) => x.text.startsWith(start));
  expect(s, start).toHaveLength(1);
  return [s[0].status, ...new Set(s[0].effects.map((e) => e.claimId))];
};

describe("a hit sized from the Skill's own multiplier", () => {
  const SKILL = "Use during action. Deals Ice DMG equal to 80%/100%/144% of Skimmer's ATK to all enemies, and additionally deals 2 instances of DMG, with each instance dealing Ice DMG equal to 80%/100%/144% of Skimmer's ATK to one random enemy.";
  const EXTRA = "When using Skill, additionally deals 1 instance of Additional DMG equal to 150% of the Skill's DMG multiplier to the enemy target.";
  const skimmer = page("off", [row("Glide", "Skill", `${SKILL} ${EXTRA}`)]);

  it("is the page the seeded record fights on (fixtures/cw/scenarios-stage2.ts)", () => expect(DAMAGE_PAGES.Skimmer).toEqual(skimmer));

  it("lands once after the Skill's hits, at 150% of the listed multiplier, on the move's main target, in the Skill's attack", () => {
    for (const [stars, each, extra] of [[1, 80, 120], [2, 100, 150], [3, 144, 216]] as const) {
      const out = play(flat([paged("Skimmer", skimmer, stars)], [dummy("Big"), dummy("Small", 5e8)], 150));
      const mine = out.events.filter((e) => e.kind === "hit" && e.from === "a0");
      // One turn at 100: 80 to both, two more 80s at random enemies, then 150% × 80% × 100 = 120 at the weakest (Small).
      expect(mine.map((e) => r6(e.amount!)), `${stars}★`).toEqual([each, each, each, each, extra]);
      expect([mine[4].t, mine[4].to], `${stars}★`).toEqual([100, "e1"]);
      expect(new Set(mine.map((e) => `${e.effect}#${e.attack}`)).size, `${stars}★`).toBe(1);
      expect(mine[0].effect).toBe("a0:turn");
    }
    expect(claimsOf("Skimmer", skimmer)[EXTRA]).toMatchObject({ status: "partial", claimId: "skill-multiplier-extra" });
    expect(claimsOf("Skimmer", skimmer)[EXTRA].reason).toContain(DAMAGE_ASSUMED.skillExtraTarget);
    expect(recorded("Skimmer", skimmer, "When using Skill")).toEqual(["partial", "skill-multiplier-extra"]);
    expect(moveSet(skimmer, 1, "off", 2, "Skimmer").unread).toEqual([]);
  });

  it("is NOT PLAYED where the Skill lists two multipliers: the page does not say which one it is a share of", () => {
    const two = page("off", [row("Glide", "Skill", `${SKILL.replace("with each instance dealing Ice DMG equal to 80%/100%/144%", "with each instance dealing Ice DMG equal to 40%/50%/72%")} ${EXTRA}`)]);
    expect(claimsOf("Skimmer", two)[EXTRA]).toEqual({ status: "not-played", reason: "The Skill lists more than one multiplier, and the page does not say which one this is a share of." });
    const out = play(flat([paged("Skimmer", two, 1)], [dummy("Big"), dummy("Small", 5e8)], 150));
    expect(hits(out, "a0").map(([, n]) => n)).toEqual([80, 80, 40, 40]);
    expect(recorded("Skimmer", two, "When using Skill")).toEqual(["not-played", undefined]);
  });
});

describe("damage by the equipment worn", () => {
  const OWN = "When equipped with 1/2/3 or more pieces of equipment, Forgehand's Follow-Up ATK deals DMG equal to 110%/140%/190% of the original DMG.";
  const OTHERS = "When other allies in the squad are equipped with 1/2/3 or more pieces of equipment, they deal DMG equal to 104%/112%/125% of the original DMG.";
  const forgehand = page("off", [row("Anvil", "Talent", `${OWN} ${OTHERS}`)]);
  const one = () => [dummy("Wall")];

  it("is the page the seeded record fights on (fixtures/cw/scenarios-stage2.ts)", () => expect(DAMAGE_PAGES.Forgehand).toEqual(forgehand));

  it("every other character deals the value for the pieces they wear, DoT included; the owner and a helper do not", () => {
    const p = profile("Forgehand", forgehand);
    expect(p.gear).toEqual({ own: [1.1, 1.4, 1.9], others: [1.04, 1.12, 1.25] });
    // The three values are thresholds, not stars: the same at 3★.
    expect(profile("Forgehand", forgehand, 3).gear).toEqual(p.gear);
    const wearing = (items?: number) => plain("Ally", 0, items === undefined ? {} : { items });
    const amount = (items?: number) => hits(play(flat([paged("Forgehand", forgehand, 1, { items: 3 }), wearing(items)], one(), 150)), "a1")[0][1];
    expect([undefined, 0, 1, 2, 3, 6].map(amount)).toEqual([100, 100, 104, 112, 125, 125]);
    // A DoT of an ally with two pieces: 50 a tick × 1.12 = 56, when the enemy's turn starts at 125.
    const dot = play(flat([paged("Forgehand", forgehand, 1), plain("Poisoner", 0, { items: 2, profile: { dot: { share: 0.5, turns: 2 } } })], [fe("Wall", 1e9, { atk: 1, spd: 80 })], 150));
    expect(through(dot, "a1:dot")).toEqual([[125, "e0", 56]]);
    // A helper wears nothing, whatever its entry says; the owner's own turn attack is not "other allies".
    const helper = play(flat([paged("Forgehand", forgehand, 1, { items: 3 }), fa("Drone", 100, 0, { items: 3, summon: { emoji: "x", bond: "Test", spd: 100 } })], one(), 150));
    expect(hits(helper, "a1").map(([, n]) => n)).toEqual([100]);
    expect(hits(helper, "a0", undefined, "a0:turn").map(([, n]) => n)).toEqual([100]);
  });

  it("the owner's Follow-Up ATK deals the value for the pieces the owner wears", () => {
    // The page lists no Follow-Up ATK amounts, so the one played is the kit reader's generic one: 80% of the hit after
    // every third attack by another squad member (ASSUMED, kits.ts). Three allies attack at 100.
    const fu = (items?: number) => through(play(flat([paged("Forgehand", forgehand, 1, items === undefined ? {} : { items }), plain("A"), plain("B"), plain("C")], one(), 150)), "a0:follow-up");
    expect(fu()).toEqual([[100, "e0", 80]]);
    expect([0, 1, 2, 3, 5].map((n) => fu(n)[0][2])).toEqual([80, 88, 112, 152, 152]);
    expect(claimsOf("Forgehand", forgehand)[OWN]).toMatchObject({ status: "partial", claimId: "gear-threshold" });
    expect(claimsOf("Forgehand", forgehand)[OWN].reason).toContain("the kit reader's generic Follow-Up ATK");
    expect(claimsOf("Forgehand", forgehand)[OTHERS].reason).toContain(DAMAGE_ASSUMED.gear);
    expect(recorded("Forgehand", forgehand, "When other allies")).toEqual(["partial", "gear-threshold"]);
  });

  it("is no part of the kit that is sized: the reference fight has no equipment", () => {
    const p = profile("Forgehand", forgehand), bare: Profile = { ...p };
    delete bare.gear;
    const ref = { limit: 300, spd: 0, boss: true } as const;
    expect(profileFactor(p, ref)).toBe(profileFactor(bare, ref));
  });
});

describe("every DoT on the enemy deals damage at once", () => {
  const BURST = "If the enemy target is in a DoT state, all the DoTs they currently take will instantly deal DMG equal to 130%/160%/190% of the original DMG.";
  const tidecaller = page("off", [
    row("Ebb", "Skill", "Use during action. Deals Physical DMG equal to 100%/125%/180% of Tidecaller's ATK to one designated enemy."),
    row("Flood", "Ultimate", `Use at max Energy. Deals Physical DMG equal to 200%/250%/360% of Tidecaller's ATK to all enemies. ${BURST}`),
  ]);
  const poisoner = () => plain("Poisoner", 0, { profile: { dot: { share: 0.5, turns: 3 } } });

  it("is the page the seeded record fights on (fixtures/cw/scenarios-stage2.ts)", () => expect(DAMAGE_PAGES.Tidecaller).toEqual(tidecaller));

  it("the DoT's own owner deals it, under the attack that applied it, and its turns are left alone", () => {
    // Poisoner (a0) attacks at 100, 200, …: each attack leaves a DoT of 50 for 3 enemy turns. Tidecaller (a1) casts
    // at 100 and again at 500 (0 + 4 × 30 = 120 Energy after four turns). The enemy's turns are at 250, 500 and 750.
    const out = play(flat([poisoner(), paged("Tidecaller", tidecaller, 1, { energy: 50 })], [fe("Wall", 1e9, { atk: 1, spd: 40 })], 760));
    const first = out.events.find((e) => e.kind === "hit" && e.from === "a0" && e.effect === "a0:turn")!;
    const ofFirst = out.events.filter((e) => e.kind === "hit" && e.effect === "a0:dot" && e.attack === first.attack);
    // The first DoT: 130% × 50 = 65 at once at 100; its ticks at 250, 500 and 750 are all still there (3 turns); the
    // second Ultimate, at 500 before the enemy's turn, makes it deal 65 once more.
    expect(ofFirst.map((e) => [e.t, r6(e.amount!)])).toEqual([[100, 65], [250, 50], [500, 65], [500, 50], [750, 50]]);
    expect(ofFirst.every((e) => e.from === "a0" && e.to === "e0")).toBe(true);
    // The Ultimate itself: 200 to the enemy, as Tidecaller's, in an attack of its own.
    const ult = out.events.filter((e) => e.kind === "hit" && e.effect === "a1:ultimate");
    expect(ult.map((e) => [e.t, r6(e.amount!)])).toEqual([[100, 200], [500, 200]]);
    expect(ult[0].attack).not.toBe(first.attack);
    // At 500 five DoTs are on the enemy (from 100 to 500): each deals 65 at once.
    expect(out.events.filter((e) => e.kind === "hit" && e.effect === "a0:dot" && e.t === 500 && r6(e.amount!) === 65)).toHaveLength(5);
    expect(feed(out, /deal.* at once/)).toEqual(["100 Tidecaller: 1 DoT deals 130% at once", "500 Tidecaller: 5 DoTs deal 130% at once"]);
    // Nothing of it is Tidecaller's damage: 2 Ultimates of 200 and 7 Skills of 100.
    expect(r6(out.dealt[1])).toBe(2 * 200 + 7 * 100);
  });

  it("uses the share of the owner's star, and deals nothing with no DoT on the enemy", () => {
    const at2 = play(flat([poisoner(), paged("Tidecaller", tidecaller, 2, { energy: 50 })], [fe("Wall", 1e9, { atk: 1, spd: 40 })], 150));
    expect(through(at2, "a0:dot")).toEqual([[100, "e0", 80]]);
    const alone = play(flat([paged("Tidecaller", tidecaller, 1, { energy: 50 })], [dummy("Wall")], 150));
    expect(alone.events.filter((e) => e.kind === "hit").map((e) => [e.effect, r6(e.amount!)])).toEqual([["a0:ultimate", 200], ["a0:turn", 100]]);
    expect(feed(alone, /at once/)).toEqual([]);
  });

  it("the sentence gives its owner no DoT of their own, and the record says what is played", () => {
    expect(profile("Tidecaller", tidecaller).dot).toBeUndefined();
    expect(profile("Tidecaller", tidecaller).moves?.ultAfter).toEqual([{ kind: "dot-burst", share: 1.3 }]);
    expect(claimsOf("Tidecaller", tidecaller)[BURST].reason).toContain(DAMAGE_ASSUMED.dotBurst);
    expect(recorded("Tidecaller", tidecaller, "If the enemy target is in a DoT state")).toEqual(["partial", "dot-burst"]);
    // A position that casts no Ultimate plays none of it.
    const noCost = page("off", [row("Flood", "Talent", BURST)]);
    expect(claimsOf("Tidecaller", noCost)[BURST]).toEqual({ status: "not-played", reason: "It belongs to an Ultimate, and this position casts none with an Energy cost." });
  });
});

describe("a Follow-Up ATK after an ally's Ultimate, points spent on extra hits, and a Zone's Additional DMG", () => {
  const FU = "After on-field ally characters use Ultimate, Rocketeer launches Follow-Up ATK, dealing Quantum DMG equal to 15.0%/20.0%/30.0% of Rocketeer's Max HP to all enemies.";
  // An invented limit: the reader takes the number the sentence states (the 4.7 page that has the form states another).
  const PER = "This effect triggers up to 2 time(s) per character.";
  const RESET = 'After Rocketeer uses Ultimate, resets the trigger count for on-field ally characters and gains 5/7/9 "Fuse Parts."';
  const GAIN = 'After any target in the ally squad attacks, Rocketeer gains 1 "Fuse Parts," up to a max of 9/12/15.';
  const START = 'When entering combat, Rocketeer gains 4/6/8 "Fuse Parts."';
  const SPEND = 'When using the Talent\'s Follow-Up ATK, consumes all "Fuse Parts."';
  const ROCKET = 'For every 2 "Fuse Parts" consumed, fires 1 extra Rocket, dealing Quantum DMG equal to 5.0%/7.0%/10.0% of Rocketeer\'s Max HP to one random enemy.';
  const ZONE = "After the enemy is hit by an ally squad member's attack, for every 1 target hit, deals 1 instance of Quantum Additional DMG equal to 10.0%/12.5%/18.0% of Rocketeer's Max HP to the target that has the highest HP among the hit targets.";
  const rocketeer = page("off", [
    row("Workshop", "Ultimate", `Use at max Energy. The Talent's Follow-Up ATK regenerates 6 Energy. Activates a Zone and deals Quantum DMG equal to 20%/25%/36% of Rocketeer's Max HP to all enemies. ${ZONE}`),
    row("Busy", "Talent", `${FU} ${PER} ${RESET}`),
    row("Parts", "Talent", `${GAIN} ${START} ${SPEND} ${ROCKET}`),
  ]);
  /** An On-Field character with a 100-Energy Ultimate of 300 at the weakest enemy. */
  const caster = (name: string, extra: Partial<FighterIn> = {}) => plain(name, 0, { profile: { ult: { cost: 100, aoe: false } }, energy: 50, ...extra });
  const foes = () => [dummy("Big"), dummy("Small", 9e8)];

  it("is the page the seeded record fights on (fixtures/cw/scenarios-stage2.ts)", () => expect(DAMAGE_PAGES.Rocketeer).toEqual(rocketeer));

  it("is launched by an On-Field character's Ultimate with the points held, and again after the owner's own Ultimate", () => {
    // Caster (a0) casts at 100 and, with 30 Energy a turn, again at 500. Rocketeer (a1) starts with 50 Energy: 56
    // after the Follow-Up ATK, 86, 116 after her turns at 100 and 200, so her own Ultimate is at 300.
    const out = play(flat([caster("Caster"), paged("Rocketeer", rocketeer, 1)], foes(), 560));
    // Entering combat: 4 points. Caster's Ultimate at 100 is an attack: 5. The Follow-Up ATK uses up all 5: 15% Max HP
    // = 0.15 × 2.2 × 100 = 33 to both, then 2 rockets (5 / 2, one point lost) of 5% = 11 at random enemies.
    const fu = out.events.filter((e) => e.kind === "hit" && e.effect === "a1:follow-up");
    expect(fu.filter((e) => e.t === 100).map((e) => r6(e.amount!))).toEqual([33, 33, 11, 11]);
    expect(new Set(fu.filter((e) => e.t === 100).map((e) => e.attack)).size).toBe(1);
    expect(feed(out, /Fuse Parts/).slice(0, 3)).toEqual(['0 Rocketeer: +4 "Fuse Parts" (4)', '100 Rocketeer: +1 "Fuse Parts" (5)', '100 Rocketeer uses up 5 "Fuse Parts"']);
    // Her Ultimate at 300: 20% Max HP = 44 to both, and 5 points on top of the 4 gained since (Caster's and her own
    // turn moves at 100 and 200): 9, the most she can hold.
    expect(through(out, "a1:ultimate")).toEqual([[300, "e0", 44], [300, "e1", 44]]);
    expect(feed(out, /Fuse Parts/).filter((x) => x.startsWith("300 "))).toEqual(['300 Rocketeer: +1 "Fuse Parts" (5)', '300 Rocketeer: +4 "Fuse Parts" (9)']);
    // Caster's second Ultimate, at 500, launches it again: her own Ultimate gave the use back. 9 points: 4 rockets.
    expect(fu.filter((e) => e.t === 500).map((e) => r6(e.amount!))).toEqual([33, 33, 11, 11, 11, 11]);
    expect([...new Set(fu.map((e) => e.t))]).toEqual([100, 500]);
    // "The Talent's Follow-Up ATK regenerates 6 Energy": 50 + 6 + 30 + 30 = 116 is what brings her Ultimate to 300.
    expect(out.events.filter((e) => e.kind === "ultimate" && e.from === "a1").map((e) => e.t)).toEqual([300]);
  });

  it("a character's third Ultimate does not launch it again (the page's 2 per character); another character's does; an Off-Field one's never", () => {
    // Caster holds 400 Energy: Ultimates at 100, 200, 300 and 400. Rocketeer starts at 0 and casts nothing before 450.
    const greedy = play(flat([caster("Caster", { energy: 350 }), paged("Rocketeer", rocketeer, 1, { energy: -50 })], foes(), 450));
    expect(greedy.events.filter((e) => e.kind === "ultimate" && e.from === "a0").map((e) => e.t)).toEqual([100, 200, 300, 400]);
    // The page states 2 per character: the Ultimates at 100 and 200 launch it, the ones at 300 and 400 do not.
    expect([...new Set(through(greedy, "a1:follow-up").map(([t]) => t))]).toEqual([100, 200]);
    expect(new Set(greedy.events.filter((e) => e.kind === "hit" && e.effect === "a1:follow-up").map((e) => e.attack)).size).toBe(2);
    // The limit is the sentence's own number: with 1, only the first; with 3, the first three; without the sentence, all four.
    const limited = (n: string | null) => page("off", rocketeer.abilities![0].list.map((r) => ({ ...r, effect: n === null ? r.effect.replace(` ${PER}`, "") : r.effect.replace(PER, PER.replace("2", n)) })));
    const times = (info: CwCharInfo) => [...new Set(through(play(flat([caster("Caster", { energy: 350 }), paged("Rocketeer", info, 1, { energy: -50 })], foes(), 450)), "a1:follow-up").map(([t]) => t))];
    expect([times(limited("1")), times(limited("3")), times(limited(null))]).toEqual([[100], [100, 200, 300], [100, 200, 300, 400]]);
    expect([limited("1"), limited("3"), limited(null)].map((info) => profile("Rocketeer", info).abilities!.find((a) => a.id === "follow-up")!.caps)).toEqual([{ perActor: 1 }, { perActor: 3 }, undefined]);
    // Two casters: one Follow-Up ATK each, both at 100. An Off-Field caster launches none.
    const two = play(flat([caster("One"), caster("Two"), paged("Rocketeer", rocketeer, 1, { energy: -50 })], foes(), 150));
    expect(new Set(two.events.filter((e) => e.kind === "hit" && e.effect === "a2:follow-up").map((e) => e.attack)).size).toBe(2);
    const off = play(flat([caster("Backliner", { place: "off" }), plain("Front"), paged("Rocketeer", rocketeer, 1, { energy: -50 })], foes(), 150));
    expect(off.events.filter((e) => e.kind === "ultimate").map((e) => e.from)).toEqual(["a0"]);
    expect(through(off, "a2:follow-up")).toEqual([]);
  });

  it("the Zone: after her first Ultimate, one hit per enemy an attack reached, on the one with the most HP among them", () => {
    const out = play(flat([caster("Caster"), paged("Rocketeer", rocketeer, 1)], foes(), 450));
    const zone = through(out, "a1:zone");
    // Nothing before her Ultimate at 300. That Ultimate reached both enemies: two hits of 10% Max HP = 22, both on Big
    // (the one with more HP). Her turn move at 300 and Caster's at 400 reach Small alone: one hit each, on Small.
    expect(zone.filter(([t]) => (t as number) < 300)).toEqual([]);
    expect(zone).toEqual([[300, "e0", 22], [300, "e0", 22], [300, "e1", 22], [400, "e1", 22], [400, "e1", 22]]);
    expect(out.effects.find((e) => e.id === "a1:zone")).toMatchObject({ owner: "a1", path: "additional", source: "Zone Additional DMG" });
    // Each attack's hits are one attack of the Zone's own, not the attack that set them off.
    const first = out.events.filter((e) => e.kind === "hit" && e.effect === "a1:zone" && e.t === 300);
    expect(new Set(first.slice(0, 2).map((e) => e.attack)).size).toBe(1);
    expect(first[2].attack).not.toBe(first[0].attack);
    // The Zone's instance is no hit of the Ultimate's cast.
    expect(profile("Rocketeer", rocketeer).moves?.ult?.map((h) => [h.raw, h.target])).toEqual([[0.2, "all"]]);
  });

  it("reads each sentence with the value for the owner's star, and the record claims each for what is played", () => {
    const p2 = profile("Rocketeer", rocketeer, 2);
    const fu = p2.abilities!.find((a) => a.id === "follow-up")!;
    expect(fu).toMatchObject({ trigger: { on: "ally-ultimate", scope: "others", count: 1 }, conditions: [{ kind: "actor-place", place: "on" }], caps: { perActor: 2 }, spends: "Fuse Parts" });
    expect(fu.effects).toEqual([
      { kind: "hits", hits: [{ mult: r6(0.2 * 2.2), target: "all", count: 1, stat: "HP", raw: 0.2 }, { mult: r6(0.07 * 2.2), target: "random", count: 1, stat: "HP", raw: 0.07, per: { resource: "Fuse Parts", every: 2, mode: "spent", each: 1, separate: true } }] },
      { kind: "energy", amount: 6, to: "self" },
    ].map((x) => (x.kind === "hits" ? { ...x, hits: x.hits!.map((h) => ({ ...h, mult: expect.closeTo(h.mult, 9) })) } : x)));
    expect(p2.abilities!.filter((a) => a.id.startsWith("points")).map((a) => a.effects[0])).toEqual([{ kind: "resource", name: "Fuse Parts", amount: 6, max: 12 }, { kind: "resource", name: "Fuse Parts", amount: 1, max: 12 }]);
    expect(p2.moves?.ultAfter).toEqual([{ kind: "resource", name: "Fuse Parts", amount: 7, max: 12 }]);
    expect(p2.followUp).toBeUndefined();
    expect(p2.moves?.followUp).toBeUndefined();
    const claims = claimsOf("Rocketeer", rocketeer);
    expect([FU, PER, RESET, GAIN, START, SPEND, ROCKET, ZONE].map((s) => [claims[s]?.status, claims[s]?.claimId])).toEqual([
      ["partial", "ultimate-follow-up"], ["partial", "ultimate-follow-up-limit"], ["partial", "ultimate-follow-up-reset"],
      ["partial", "points-attack"], ["partial", "points-entry"], ["partial", "points-spend"], ["partial", "points-hits"], ["partial", "zone-additional"],
    ]);
    expect(claims[ZONE].reason).toContain(DAMAGE_ASSUMED.zone);
    expect(recorded("Rocketeer", rocketeer, "For every 2")).toEqual(["partial", "points-hits"]);
    expect(profileSummary(profile("Rocketeer", rocketeer)).join(" | ")).toContain('one 5% hit on a random enemy per 2 "Fuse Parts" used up');
  });
});

describe("a mark, a Charge spent on a Follow-Up ATK at it, and an enhanced one after the Ultimate", () => {
  const LOWEST = 'When there is no "Lure" on the field, Trapper immediately makes the enemy target with the lowest HP on the field become the "Lure."';
  const ALREADY = 'If the target is already the "Lure," additionally deals Lightning DMG equal to 50%/60%/90% of Trapper\'s ATK to it.';
  const CHARGE = "Trapper starts with 1 Charge, up to a max of 2.";
  const BAIT = 'After "Lure" is attacked by an on-field ally target, Trapper regenerates a fixed amount of 7 Energy, then consumes 1 Charge to launch a Follow-Up ATK against "Lure," dealing Lightning DMG equal to 120%/150%/216% of Trapper\'s ATK.';
  const ENHANCED = "If this Follow-Up ATK is enhanced, it does not consume Charge, deals Lightning DMG equal to 90%/110%/160% of Trapper's ATK to all enemy targets, and additionally deals 1 instance of Lightning DMG equal to 60%/75%/108% of Trapper's ATK to all enemies at the end.";
  const VIA_ULT = "Then, immediately launches 1 instance of enhanced Talent's Follow-Up ATK against them, and Trapper gains 2 Charge.";
  const STACKS = 'Whenever "Appetite" reaches 3 stack(s) or more, consumes 3 stack(s) of "Appetite" to additionally deal 1 instance of Lightning DMG equal to 70%/85%/125% of Trapper\'s ATK to all enemy targets, until "Appetite" becomes lower than 3 stack(s).';
  const trapper = page("off", [
    row("Snare", "Skill", `Use during action. Makes one designated enemy become the "Lure" and deals Lightning DMG equal to 200%/250%/360% of Trapper's ATK to it. ${ALREADY} ${LOWEST} The "Lure" state only takes effect on the most recently applied target.`),
    row("Feast", "Ultimate", `Use at max Energy. Follow-Up ATK regenerates 4 Energy. Deals Lightning DMG equal to 150%/180%/270% of Trapper's ATK to all enemy targets. ${VIA_ULT} ${STACKS}`),
    row("Grudge", "Talent", `${CHARGE} ${BAIT} ${ENHANCED}`),
  ]);
  const foes = () => [dummy("Big"), dummy("Small", 9e8)];

  it("is the page the seeded record fights on (fixtures/cw/scenarios-stage2.ts)", () => expect(DAMAGE_PAGES.Trapper).toEqual(trapper));

  it("an On-Field character's attack on the marked enemy gives 7 Energy, then a Follow-Up ATK for a Charge, at that enemy", () => {
    // The enemy with the lowest HP (Small) has the mark from the start. Striker (a0) attacks it at 100, 200, …
    // Trapper (a1): 50 Energy, +7 and +4 at 100 (Striker's attack, then the Follow-Up ATK), +30 a turn, +7 at 200 and
    // 300: 61, 91, 98, 128, 135 → the Ultimate at 300.
    const out = play(flat([plain("Striker"), paged("Trapper", trapper, 1)], foes(), 450));
    expect(feed(out, /becomes the "Lure"/)).toEqual(['0 Trapper: Small becomes the "Lure"']);
    expect(feed(out, /Charge/)).toEqual(['0 Trapper: +1 "Charge" (1)', '100 Trapper uses 1 "Charge" (0 left)', '300 Trapper: +2 "Charge" (2)', '400 Trapper uses 1 "Charge" (1 left)']);
    // One Charge at the start: a Follow-Up ATK of 120 at 100, none at 200 and 300, and again at 400 with the Ultimate's Charge.
    expect(through(out, "a1:follow-up")).toEqual([[100, "e1", 120], [400, "e1", 120]]);
    // The Skill: 200 at the weakest enemy, and 50 more because that enemy already had the mark.
    expect(hits(out, "a1", undefined, "a1:turn").slice(0, 2)).toEqual([[100, 200], [100, 50]]);
    // The Ultimate at 300: 150 to both; then the enhanced Follow-Up ATK as an attack of its own: 90 to both, 60 to both.
    expect(through(out, "a1:ultimate")).toEqual([[300, "e0", 150], [300, "e1", 150]]);
    expect(through(out, "a1:follow-up:enhanced")).toEqual([[300, "e0", 90], [300, "e1", 90], [300, "e0", 60], [300, "e1", 60]]);
    expect(out.events.filter((e) => e.kind === "ultimate" && e.from === "a1").map((e) => e.t)).toEqual([300]);
    // "Appetite" is not counted: its instance is in no Ultimate.
    expect(profile("Trapper", trapper).moves?.ult?.map((h) => [h.raw, h.target])).toEqual([[1.5, "all"]]);
  });

  it("an attack that does not reach the marked enemy, or comes from an Off-Field character, gives nothing", () => {
    // An attack on every enemy but the main one: Big alone, and Small has the mark.
    const around: Profile = { moves: { turn: [{ mult: 1, target: "others", count: 1, stat: "ATK", raw: 1 }] } };
    const miss = play(flat([plain("Striker", 0, { profile: around }), paged("Trapper", trapper, 1)], foes(), 250));
    expect(hits(miss, "a0").map((x) => x[1])).toEqual([100, 100]);
    expect(through(miss, "a1:follow-up")).toEqual([]);
    // Without the 7 and the 4 Energy she is at 50 + 30 + 30 = 110 after two turns.
    const off = play(flat([plain("Backliner", 0, { place: "off" }), paged("Trapper", trapper, 1)], foes(), 250));
    expect(through(off, "a1:follow-up")).toEqual([]);
    expect(feed(off, /uses 1 "Charge"/)).toEqual([]);
  });

  it("the mark passes to the enemy with the lowest HP the moment its holder is defeated", () => {
    // Small has 150 HP: Striker's 100, then the Follow-Up ATK's 120 defeats it, and Big gets the mark at once.
    const out = play(flat([plain("Striker"), paged("Trapper", trapper, 1)], [dummy("Big"), dummy("Small", 150)], 250));
    expect(feed(out, /becomes the "Lure"/)).toEqual(['0 Trapper: Small becomes the "Lure"', '100 Trapper: Big becomes the "Lure"']);
    // Her Skill at 100 is at Big, which has the mark already: 200 and 50.
    expect(hits(out, "a1", "e0", "a1:turn").slice(0, 2)).toEqual([[100, 200], [100, 50]]);
    // At 200 Striker attacks Big, the marked enemy: no Charge is left, so only the Energy is given.
    expect(through(out, "a1:follow-up")).toEqual([[100, "e1", 50]]);
  });

  it("the record claims each sentence for what is played, and nothing for the stacks", () => {
    const claims = claimsOf("Trapper", trapper);
    expect([BAIT, CHARGE, LOWEST, ALREADY, ENHANCED, VIA_ULT, STACKS, "Follow-Up ATK regenerates 4 Energy."].map((s) => [claims[s]?.status, claims[s]?.claimId])).toEqual([
      ["partial", "mark-follow-up"], ["partial", "charge"], ["partial", "mark"], ["partial", "mark-extra"], ["partial", "enhanced-follow-up"], ["partial", "enhanced-follow-up"], ["not-played", undefined], ["partial", "follow-up-energy"],
    ]);
    expect(claims[STACKS].reason).toBe('"Appetite" is not counted: the fight keeps no such stacks, so the instances they pay for are never dealt.');
    expect(profile("Trapper", trapper).marks).toEqual({ Lure: "lowest-hp" });
    // The sentence is two clauses, each with its own claim (third review): the Energy, and the Follow-Up ATK for Charge.
    expect(recorded("Trapper", trapper, 'After "Lure" is attacked')).toEqual(["partial", "mark-energy", "mark-follow-up"]);
    expect(recorded("Trapper", trapper, 'Whenever "Appetite"')).toEqual(["not-played", undefined]);
    // The sentence alone: no sentence says which enemy has the mark, so no attack ever reaches one. Neither clause is
    // played, the record says so, and no general Follow-Up ATK stands in.
    const NO_MARK = 'No sentence of the page that this position plays says which enemy is the "Lure", so no enemy ever has it: no attack reaches one. Neither the Energy nor the Follow-Up ATK is played.';
    const bare = page("off", [row("Grudge", "Talent", BAIT)]);
    expect(claimsOf("Trapper", bare)[BAIT]).toEqual({ status: "not-played", reason: NO_MARK });
    expect(profile("Trapper", bare).abilities).toBeUndefined();
    expect(profileSummary(profile("Trapper", bare)).join(" | ")).not.toMatch(/Follow-Up ATK/);
    // With the Charge and still without the mark: nothing either.
    const unmarked = page("off", [row("Grudge", "Talent", `${CHARGE} ${BAIT}`)]);
    expect(claimsOf("Trapper", unmarked)[BAIT]).toEqual({ status: "not-played", reason: NO_MARK });
    expect(claimsOf("Trapper", unmarked)[CHARGE].status).toBe("not-played");
    expect(profile("Trapper", unmarked).abilities).toBeUndefined();
    const idle = play(flat([plain("Striker"), paged("Trapper", unmarked, 1)], foes(), 250));
    expect(idle.events.filter((e) => e.kind === "resource" || e.effect === "a1:follow-up")).toEqual([]);
  });
});

describe("an Ultimate that adds a share of the HP its owner has lost", () => {
  const MAIN = "Consumes HP equal to 10% of Max HP, deals Wind DMG to one enemy equal to 100%/125%/180% of his Max HP plus 50%/60%/90% of the tally of Reaver's HP loss in the current battle.";
  const ADJ = "At the same time, deals Wind DMG to adjacent targets equal to 40.0%/50.0%/72.0% of his Max HP plus 20%/25%/36% of the tally of his HP loss in the current battle.";
  const CAP = "The tally of Reaver's HP loss in the current battle is capped at 30%/40%/60% of his Max HP.";
  const RESET = "This value will be reset and re-accumulated after their Ultimate has been used.";
  const reaver = page("on", [row("Verdict", "Ultimate", `${MAIN} ${ADJ} ${CAP} ${RESET}`)]);
  /** Left and Right never act; Middle (the weakest, so the main target) hits Reaver for `atk` at 100, 200, … */
  const line = (atk: number) => [dummy("Left"), fe("Middle", 9e8, { atk, spd: 100 }), dummy("Right")];
  const fight = (atk: number, stars: 1 | 2 | 3 = 1) => play(flat([paged("Reaver", reaver, stars, { maxHp: 1000, energy: 50 })], line(atk), 450));

  it("is the page the seeded record fights on (fixtures/cw/scenarios-stage2.ts)", () => expect(DAMAGE_PAGES.Reaver).toEqual(reaver));

  it("costs 10% of Max HP, counts that and the HP enemies take, and starts again after each Ultimate", () => {
    const out = fight(60);
    // At 100: the cost is 100 HP, so the tally is 10% of Max HP. Main: (100% + 50% × 0.1) of Max HP = 1.05 × 2.2 × 100
    // = 231. Beside it: (40% + 20% × 0.1) × 2.2 × 100 = 92.4 each.
    expect(through(out, "a0:ultimate").filter(([t]) => t === 100)).toEqual([[100, "e1", 231], [100, "e0", 92.4], [100, "e2", 92.4]]);
    expect(out.events.filter((e) => e.kind === "hit" && e.effect === "a0:ultimate:self-cost").map((e) => [e.t, e.from, e.to, e.amount])).toEqual([[100, "a0", "a0", 100], [400, "a0", "a0", 100]]);
    // 30 Energy a turn and 10 per hit taken: 40, 80, 120 → the next Ultimate at 400. Since the first: three hits of 60
    // and the cost of 100 = 280 HP, 28% of Max HP. Main: (1 + 0.5 × 0.28) × 220 = 250.8. Beside: (0.4 + 0.2 × 0.28) × 220 = 100.32.
    expect(through(out, "a0:ultimate").filter(([t]) => t === 400)).toEqual([[400, "e1", 250.8], [400, "e0", 100.32], [400, "e2", 100.32]]);
    // The cost and the hits are one attack.
    const at400 = out.events.filter((e) => e.kind === "hit" && e.t === 400 && /^a0:ultimate/.test(e.effect ?? ""));
    expect(new Set(at400.map((e) => e.attack)).size).toBe(1);
    // The sentence makes the turn move no HP-spending move: it is the plain attack.
    expect(profile("Reaver", reaver).hpCost).toBeUndefined();
    expect(hits(out, "a0", undefined, "a0:turn")[0]).toEqual([100, 100]);
  });

  it("counts the tally up to the cap for the owner's star", () => {
    // Hits of 100: 300 + the cost of 100 = 40% of Max HP at 400, counted as 30%: (1 + 0.5 × 0.3) × 220 = 253, (0.4 + 0.2 × 0.3) × 220 = 101.2.
    expect(through(fight(100), "a0:ultimate").filter(([t]) => t === 400)).toEqual([[400, "e1", 253], [400, "e0", 101.2], [400, "e2", 101.2]]);
    // At 2★ the cap is 40%: (1.25 + 0.6 × 0.4) × 220 = 327.8 and (0.5 + 0.25 × 0.4) × 220 = 132.
    expect(through(fight(100, 2), "a0:ultimate").filter(([t]) => t === 400)).toEqual([[400, "e1", 327.8], [400, "e0", 132], [400, "e2", 132]]);
  });

  it("is NOT PLAYED for a position that uses the Ultimate at low HP and lists no Energy cost", () => {
    const low = page("off", [row("Verdict", "Ultimate", `Use when HP is below 2% of Max HP. ${MAIN.replace("Consumes HP equal to 10% of Max HP, d", "D")} ${ADJ} ${CAP} ${RESET}`)], 2, 0);
    const claims = claimsOf("Reaver", low);
    expect(Object.values(claims).map((c) => c.status)).toEqual(["not-played", "not-played", "not-played", "not-played"]);
    expect(Object.values(claims)[0].reason).toContain("a moment the fight does not have");
    // The threshold is the page's own number. Until the second review the reason was an ordinary quoted string and
    // showed the code of the placeholder instead of the 2.
    expect(Object.values(claims)[0].reason).toBe("This position's Ultimate has no Energy cost: the page uses it when HP falls below 2% of Max HP, a moment the fight does not have (a killing blow revives the character at full HP). The Ultimate is not cast, so its damage from the HP-loss tally is not dealt.");
    expect(Object.values(claims).some((c) => c.reason.includes("${"))).toBe(false);
    expect(profile("Reaver", low).moves?.ult).toBeUndefined();
    expect(profile("Reaver", low).ult).toBeUndefined();
  });

  it("the record claims the four sentences, with the readings it stands on", () => {
    const claims = claimsOf("Reaver", reaver);
    expect([MAIN, ADJ, CAP, RESET].map((s) => [claims[s].status, claims[s].claimId])).toEqual(Array(4).fill(["partial", "hp-loss-tally"]));
    expect(claims[MAIN].reason).toContain(DAMAGE_ASSUMED.hpLoss);
    expect(claims[MAIN].reason).toContain(DAMAGE_ASSUMED.hpCost);
    expect(recorded("Reaver", reaver, "The tally of Reaver's HP loss")).toEqual(["partial", "hp-loss-tally"]);
    expect(profileSummary(profile("Reaver", reaver)).join(" | ")).toContain("100% Max HP + 50% of the HP-loss tally to one enemy");
    expect(DAMAGE_STAT_RATIO).toEqual(MOVES_ASSUMED.statRatio);
  });
});

describe("a record of the squad's damage, dealt as True DMG by the Ultimate", () => {
  const HIGHEST = 'When Ledger uses Skill or when there are no enemy targets in the "Debtor" state on the field, Ledger immediately causes one enemy target with the highest Max HP on the field to become the "Debtor."';
  const BY_ULT = 'When Ledger uses her Ultimate, she causes the primary target of her Ultimate to become "Debtor."';
  const FU = 'After the "Debtor" gets attacked by other members of the ally squad, Ledger immediately launches Follow-Up ATK against all enemies, dealing Quantum DMG equal to 50%/60%/90% of Ledger\'s ATK.';
  // An invented limit, like the one per character above.
  const PER_TURN = "This effect can trigger up to 2 times per turn, and this trigger count resets at the start of Ledger's turn.";
  const RECORD = 'Ledger will record 30%/36%/48% of the non-True DMG dealt by ally squad to the "Debtor," and 10%/12%/16% of the non-True DMG dealt by ally squad to enemy targets other than the "Debtor."';
  const TALLY_ONE = "Then, deals True DMG equal to 20% of the current tally kept by Talent to the one designated enemy.";
  const TALLY_ALL = "Moreover, deals Quantum DMG equal to 100%/125%/180% of Ledger's ATK alongside True DMG equal to 60% of the current tally kept by Talent to all enemies.";
  const ledger = page("off", [
    row("Audit", "Skill", "Use during action. Deals Quantum DMG equal to 100%/125%/180% of Ledger's ATK to all enemies."),
    row("Collection", "Ultimate", `Use at max Energy. Follow-Up ATK gains 6 Energy. Deals Quantum DMG equal to 200%/250%/360% of Ledger's ATK to one designated enemy. ${TALLY_ONE} ${TALLY_ALL} This True DMG is distributed evenly among all targets of this ability.`),
    row("Books", "Talent", `${HIGHEST} ${BY_ULT} The "Debtor" state only takes effect on the most recent target. ${FU} ${PER_TURN} ${RECORD} Overflow DMG will not be recorded. After using her Ultimate, resets the recorded value to 0.`),
  ]);

  it("is the page the seeded record fights on (fixtures/cw/scenarios-stage2.ts)", () => expect(DAMAGE_PAGES.Ledger).toEqual(ledger));

  it("records each instance by who has the mark, deals 20% of it to the Ultimate's target and 60% shared, then starts again", () => {
    // Big has the highest Max HP: the mark. Striker (a0) hits Small, the weakest: 10% of 100 each turn. Ledger's Skill
    // hits both: 30% of 100 on Big and 10% on Small. Her Energy: 50, 80, 110 → the Ultimate at 300.
    const out = play(flat([plain("Striker"), paged("Ledger", ledger, 1)], [dummy("Big"), dummy("Small", 5e8)], 450));
    expect(feed(out, /becomes the "Debtor"/)[0]).toBe('0 Ledger: Big becomes the "Debtor"');
    // Recorded before the Ultimate: Striker 3 × 10, her Skills 2 × 40 = 110. The Ultimate's 200 at Small: + 20 = 130;
    // 20% of 130 = 26 True DMG at Small. Its 100 at both: + 30 + 10 = 170; 60% of 170 = 102, 51 each.
    const ult = out.events.filter((e) => e.kind === "hit" && e.effect === "a1:ultimate");
    expect(ult.map((e) => [e.t, e.to, r6(e.amount!)])).toEqual([[300, "e1", 200], [300, "e1", 26], [300, "e0", 100], [300, "e1", 100], [300, "e0", 51], [300, "e1", 51]]);
    expect(new Set(ult.map((e) => e.attack)).size).toBe(1);
    // "When … uses her Ultimate … the primary target … become[s] "Debtor"", and her Skill right after gives it back to
    // the enemy with the highest Max HP.
    expect(feed(out, /becomes the "Debtor"/).slice(1)).toEqual(['300 Ledger: Small becomes the "Debtor"', '300 Ledger: Big becomes the "Debtor"']);
    // The record started again: her Skill at 300 hit Small while it had the mark (30) and Big (10); Striker's 100 at
    // 400 is on Small without it (10); her Skill at 400 adds 40: 90 by the end, and nothing of it was dealt yet.
    expect(out.events.filter((e) => e.kind === "hit" && e.effect === "a1:ultimate" && e.t > 300)).toEqual([]);
  });

  it("the True DMG takes no modifier, and what is past the enemy's HP is not recorded", () => {
    // Tiny has 30 HP: Striker's 100 at 100 applies 30 (recorded: 3) and carries 70 to Big as it is (not recorded).
    // Ledger's Skill at 100: Big 100 → 30. Her Energy is full at the start: the Ultimate comes first at 100.
    const out = play(flat([plain("Striker"), paged("Ledger", ledger, 1, { energy: 50 })], [dummy("Big"), dummy("Tiny", 30)], 150));
    // At her Ultimate the record is 3. Its 200 at Big (the only enemy left, with the mark): + 60 = 63; 20% = 12.6.
    // Its 100: + 30 = 93; 60% of 93 = 55.8 for the one enemy standing.
    expect(through(out, "a1:ultimate")).toEqual([[100, "e0", 200], [100, "e0", 12.6], [100, "e0", 100], [100, "e0", 55.8]]);
    // An enemy that takes 50% more DMG takes the hits at 150% and the True DMG as it is.
    const soft: Profile = { effects: [{ name: "Soft", sentences: [], triggers: [{ on: "always" }], holder: "enemies", changes: [{ stat: "dmg-taken", who: "enemies", amount: 0.5 }], status: "played", reason: "", assumed: [] } as never] };
    // (Ledger is first in the order, so her Ultimate comes before anything else is recorded.)
    const more = play(flat([paged("Ledger", ledger, 1, { energy: 50 }), plain("Softener", 0, { place: "off", hit: 0, profile: soft })], [dummy("Big")], 150));
    // 300 at Big: recorded 30% of 300 = 90, True DMG 18. Then 150: + 45 = 135, True DMG 81.
    expect(through(more, "a0:ultimate")).toEqual([[100, "e0", 300], [100, "e0", 18], [100, "e0", 150], [100, "e0", 81]]);
  });

  it("the Follow-Up ATK answers an attack on the marked enemy by another squad member, as often between her turns as the page states", () => {
    // One enemy, so it has the mark. Two Strikers (a0, a1) have a turn every 50; Ledger (a2) every 100, after them.
    const out = play(flat([plain("Striker", 1), plain("Second", 1), paged("Ledger", ledger, 1, { energy: -50 })], [dummy("Wall")], 260));
    // 50: both attacks are answered (the page's 2 per turn). 100: the Strikers attack before her turn, and no use is
    // left. Her turn at 100 gives both back: 150 twice, nothing at 200, 250 twice.
    expect(through(out, "a2:follow-up")).toEqual([50, 50, 150, 150, 250, 250].map((t) => [t, "e0", 50]));
    expect(new Set(out.events.filter((e) => e.kind === "hit" && e.effect === "a2:follow-up").map((e) => e.attack)).size).toBe(6);
    // Her own Skill reaches the marked enemy too, and launches nothing: "other members".
    expect(out.events.filter((e) => e.kind === "hit" && e.effect === "a2:follow-up" && e.t === 100)).toEqual([]);
    // "Follow-Up ATK gains 6 Energy": 0 + 12 + 30 + 12 + 30 + 12 = 96 by 250, so no Ultimate before 260.
    expect(out.events.filter((e) => e.kind === "ultimate")).toEqual([]);
    // The limit is the sentence's own number: with 1, one of the two attacks at 50, 150 and 250; without it, all ten.
    const limited = (n: string | null) => page("off", ledger.abilities![0].list.map((r) => ({ ...r, effect: n === null ? r.effect.replace(` ${PER_TURN}`, "") : r.effect.replace(PER_TURN, PER_TURN.replace("2 times", `${n} time(s)`)) })));
    const times = (info: CwCharInfo) => through(play(flat([plain("Striker", 1), plain("Second", 1), paged("Ledger", info, 1, { energy: -150 })], [dummy("Wall")], 260)), "a2:follow-up").map(([t]) => t);
    expect([times(limited("1")), times(limited("3")), times(limited(null))]).toEqual([[50, 150, 250], [50, 50, 100, 150, 150, 200, 250, 250], [50, 50, 100, 100, 150, 150, 200, 200, 250, 250]]);
    expect([limited("1"), limited("3"), limited(null)].map((info) => profile("Ledger", info).abilities!.find((a) => a.id === "follow-up")!.caps)).toEqual([{ betweenOwnTurns: 1 }, { betweenOwnTurns: 3 }, undefined]);
  });

  it("is not part of the kit that is sized, and the record claims each sentence", () => {
    const p = profile("Ledger", ledger), bare: Profile = { ...p };
    delete bare.record;
    const ref = { limit: 300, spd: 0, boss: true } as const;
    expect(p.record).toEqual({ mark: "Debtor", marked: 0.3, others: 0.1 });
    expect(profileFactor(p, ref)).toBe(profileFactor(bare, ref));
    expect(p.marks).toEqual({ Debtor: "highest-max-hp" });
    const claims = claimsOf("Ledger", ledger);
    expect([HIGHEST, BY_ULT, FU, PER_TURN, RECORD, TALLY_ONE, TALLY_ALL, "Overflow DMG will not be recorded.", "After using her Ultimate, resets the recorded value to 0."].map((s) => [claims[s]?.status, claims[s]?.claimId])).toEqual([
      ["partial", "mark"], ["partial", "mark"], ["partial", "mark-follow-up"], ["partial", "mark-follow-up"], ["partial", "damage-record"], ["partial", "damage-record"], ["partial", "damage-record"], ["partial", "damage-record"], ["partial", "damage-record"],
    ]);
    expect(claims[RECORD].reason).toContain(DAMAGE_ASSUMED.record);
    // The mark by the Ultimate: its timing is an assumption and is stated as one, with nothing claimed about the
    // record that the fight does not do (the Ultimate's own hits ARE recorded before the record is dealt).
    expect(claims[BY_ULT].reason).toBe(`After the Ultimate, the enemy it was aimed at has the "Debtor", if it still stands. ASSUMED (the page says "when … uses" and gives no order): ${DAMAGE_ASSUMED.markByUltimate}.`);
    expect(DAMAGE_ASSUMED.markByUltimate).toBe("the mark is given after the Ultimate's damage, so the Ultimate's own hits are recorded at the share its target had before the cast");
    expect(recorded("Ledger", ledger, "Then, deals True DMG")).toEqual(["partial", "damage-record"]);
  });
});

describe("damage clauses that were evaluated and stay NOT PLAYED", () => {
  it("each says exactly what the fight lacks, and nothing of it changes the kit", () => {
    const TEMPER = 'The team member with the most equipment gains "Tempering," increasing their DMG dealt by 40%/50%/70% + 4%/5%/7% × ally squad\'s equipment count, and after attacking, additionally deals Additional DMG of the corresponding Type to the target equal to 90%/110%/160% of Smith\'s Max HP + 9.0%/11.0%/16.0% of Smith\'s Max HP × ally squad\'s equipment count.';
    const THIRD = 'When Dancer next launches the third hit of "Fan Step," additionally deals Break DMG equal to 150%/190%/270% of Dancer\'s Imaginary Break DMG to all enemies.';
    const JOINT = "Consumes 10% of the current HP of all allies (except Wyrm). Keeper and Wyrm launch Joint ATK on the targets, dealing Quantum DMG equal to 30.0%/40.0%/55.0% and 50.0%/60.0%/90.0% of Keeper's Max HP to all enemies.";
    const smith = page("on", [row("Forge", "Talent", TEMPER)]);
    expect(claimsOf("Smith", smith)[TEMPER]).toEqual({ status: "not-played", reason: DAMAGE_NOT_PLAYED.mostEquipped("Tempering") });
    expect(DAMAGE_NOT_PLAYED.mostEquipped("Tempering")).toMatch(/^"Tempering" is not kept: .*None of it is played\.$/);
    // Corrected in Task B's second review. The assertion here read ["not-played", undefined]: true of the damage reader
    // and of a fight played from the profile (below). But the kit reader still makes "squad DMG" of the sentence's
    // "increasing their DMG dealt by…", and fight/squad.ts adds that stat for every fighter of an assembled squad
    // (cw-coverage-claims.test.ts plays that fight). The record now says so; the damage reader's reason stands beside it.
    expect(recorded("Smith", smith, "The team member with the most equipment")).toEqual(["partial", "kit-approximation"]);
    // In a fight played from the profile nothing is given to anyone: a character with three pieces beside the owner deals what they deal without it.
    const out = play(flat([paged("Smith", smith, 1, { items: 1 }), plain("Geared", 0, { items: 3 })], [dummy("Wall")], 150));
    expect(hits(out, "a1").map(([, n]) => n)).toEqual([100]);
    expect(out.events.filter((e) => e.kind === "boon")).toEqual([]);
    const dancer = page("off", [row("Fan Step", "Basic ATK", "Use during action. Deals Imaginary DMG equal to 120%/150%/216% of Dancer's ATK to one designated enemy."), row("Gauge", "Talent", THIRD)]);
    expect(claimsOf("Dancer", dancer)[THIRD]).toEqual({ status: "not-played", reason: DAMAGE_NOT_PLAYED.breakRider });
    expect(hits(play(flat([paged("Dancer", dancer, 1)], [dummy("Wall")], 350)), "a0").map(([, n]) => n)).toEqual([120, 120, 120]);
    const keeper = page("on", [row("Touch", "Skill", "Deals Quantum DMG equal to 70%/85%/125% of Keeper's Max HP to one designated enemy."), row("Embrace", "Skill", JOINT)]);
    const joint = Object.entries(claimsOf("Keeper", keeper)).filter(([text]) => /Joint ATK/.test(text));
    expect(joint.map(([, c]) => c)).toEqual([{ status: "not-played", reason: DAMAGE_NOT_PLAYED.jointAttack }]);
    // The ordinary Skill is the turn move: 70% of Max HP = 0.7 × 2.2 × 100.
    expect(hits(play(flat([paged("Keeper", keeper, 1)], [dummy("Wall")], 150)), "a0").map(([, n]) => n)).toEqual([154]);
  });
});

describe("Strength Through Setbacks: the Counter King's Counter grows with the attacks received", () => {
  /** A Counter of 100 at the attacker after each attack on the character themselves. */
  const counters: Profile = { moves: { counter: [{ mult: 1, target: "one", count: 1, stat: "ATK", raw: 1 }], counterRule: { every: 1, victim: "self", victimFrom: "page", fallback: "none" } } };
  const king = () => plain("King", 0, { profile: counters });
  /** One enemy that attacks at 100, 200, … (after the allies' turns) for 10. */
  const foe = () => [fe("Brute", 1e9, { atk: 10, spd: 100 })];
  const answers = (out: FightOut, id = "a0") => through(out, `${id}:counter`).map(([t, , n]) => [t, n]);

  it("adds 5% of the Counter's listed DMG per attack received, counted before the Counter that answers it", () => {
    const without = play(flat([king()], foe(), 450));
    expect(answers(without)).toEqual([[100, 100], [200, 100], [300, 100], [400, 100]]);
    const out = play(flat([king()], foe(), 450, { setbacks: { king: 0, per: 0.05, cap: 99 } }));
    expect(answers(out)).toEqual([[100, 105], [200, 110], [300, 115], [400, 120]]);
    expect(feed(out, /Strength Through Setbacks/)).toEqual([
      "100 Strength Through Setbacks ×1: King's Counter deals +5%", "200 Strength Through Setbacks ×2: King's Counter deals +10%",
      "300 Strength Through Setbacks ×3: King's Counter deals +15%", "400 Strength Through Setbacks ×4: King's Counter deals +20%",
    ]);
    // Nothing else of the Counter King's grows: the turn move is 100 throughout.
    expect(hits(out, "a0", undefined, "a0:turn").map(([, n]) => n)).toEqual([100, 100, 100, 100]);
  });

  it("stops at the cap, and every fight starts from nothing", () => {
    const capped = play(flat([king()], foe(), 650, { setbacks: { king: 0, per: 0.05, cap: 3 } }));
    expect(answers(capped).map(([, n]) => n)).toEqual([105, 110, 115, 115, 115, 115]);
    expect(feed(capped, /Strength Through Setbacks/)).toHaveLength(3);
    const input = flat([king()], foe(), 250, { setbacks: { king: 0, per: 0.05, cap: 99 } });
    expect(answers(play(input))).toEqual(answers(play(input)));
    expect(answers(play(input))[0]).toEqual([100, 105]);
  });

  it("counts attacks on the Counter King only, and multiplies the Counter King's Counter only", () => {
    // The Counter King is Off-Field here (no attack reaches them): the On-Field character's Counter stays 100.
    const other = play(flat([king(), plain("Bench", 0, { place: "off", profile: counters })], foe(), 350, { setbacks: { king: 1, per: 0.05, cap: 99 } }));
    expect(answers(other)).toEqual([[100, 100], [200, 100], [300, 100]]);
    expect(feed(other, /Strength Through Setbacks/)).toEqual([]);
    // A Counter King without a Counter collects the stacks and nothing is multiplied.
    const none = play(flat([plain("King")], foe(), 250, { setbacks: { king: 0, per: 0.05, cap: 99 } }));
    expect(feed(none, /Strength Through Setbacks/)).toHaveLength(2);
    expect(none.events.filter((e) => e.kind === "hit" && e.from === "a0").map((e) => r6(e.amount!))).toEqual([100, 100]);
    // A Shield that takes the whole attack does not make it miss: the stack is counted.
    const shielded = play(flat([plain("King", 0, { profile: { ...counters, shield: 0.5 } })], foe(), 150, { setbacks: { king: 0, per: 0.05, cap: 99 } }));
    expect(shielded.events.filter((e) => e.kind === "hit" && e.to === "a0").map((e) => e.amount)).toEqual([0]);
    expect(answers(shielded)).toEqual([[100, 105]]);
  });

  describe("who the Counter King is (fight/assemble.ts)", () => {
    const pack: CwPack = {
      ...STAGE2_PACK,
      characters: [...STAGE2_PACK.characters, ...["Pilot", "Wing", "Brawler"].map((name) => ({ name, cost: 2 }))],
      info: { ...STAGE2_PACK.info, ...Object.fromEntries(["Pilot", "Wing", "Brawler"].map((name) => [name, { cost: 2, field: "both", roles: [], bonds: [], onField: [100], offField: [80], hp: [0] } as CwCharInfo])) },
      equipment: { basic: [{ name: "Lens", tags: [], stats: "DMG Amplification 60%" }, { name: "Strap", tags: [], stats: "HP 10%" }], advanced: [] },
    };
    const level = { count: 2, effect: "Counter King joins the fight.", tier: "silver" } as const;
    const counter = { name: "Counter", category: "School", members: ["Wing", "Brawler", "Pilot"], summary: "", levels: [level] } as CwPack["bonds"][number];
    const active: SquadContext["touched"] = [{ bond: counter, count: 2, active: level, next: null, tier: "silver" }];
    const unit = (uid: number, name: string, items: string[] = []) => ({ uid, name, cost: 2, stars: 1 as const, items });
    const context = (placed: SquadContext["placed"], touched: SquadContext["touched"], rules: string[]): SquadContext => ({
      placed, touched, bondContext: { nodes: 1, storeLevel: 3, isBasic: () => true },
      boss: false, av: 300, aha: null, ahaItems: [], holders: new Set<number>(), store: { on: 0, off: 0, dmg: 0, spd: 0, mit: 0, lucky: 0 },
      express: { express: 0, consumed: 0, enh: { fuel: 0, rail: 0, spd: 0 } }, robot: null,
      whimsy: 0, advantage: {}, battlePrep: false, plotBondCategory: "Plot Armor", rollCall7: false,
      ...(rules.length && { resolveRules: (units, _bonds, _summons, promotions) => combatRules(rules, { units, av: 300, boss: false, bonds: 0, sharedBonds: 0, summons: 0, enemyStar: 1, since: () => 0 } as never, promotions) }),
    });
    const opposition = (): OppositionContext => ({
      kind: "Combat", plane: 0, countdown: { base: 300, affix: 0, limit: 300 }, boost: { atk: 0, hp: 0, spd: 0 },
      active: [], siphoned: 0, frenzied: false, companion: 1, weakened: 0, strength: 100, trotterMult: 1,
      opponent: { name: "Test", normals: ["A", "B"], elites: ["C"], bosses: ["D", "E"] }, hardEncounter: false, lastCombat: false,
    });
    const setbacks = (placed: SquadContext["placed"], touched = active, rules = ["Strength Through Setbacks"]) => {
      const input = assembleFight({ squad: resolveSquad(pack, context(placed, touched, rules)), opposition: opposition(), rank: 1, actionRecovery: false, idleItems: 0 }, () => 0).input;
      return input.setbacks && { ...input.setbacks, king: input.allies[input.setbacks.king].name };
    };

    it("the On-Field Counter character with the most equipment, while the Bond is active and the rule is owned", () => {
      const placed: SquadContext["placed"] = [{ u: unit(1, "Wing", ["Lens"]), place: "on" }, { u: unit(2, "Brawler", ["Lens", "Strap"]), place: "on" }, { u: unit(3, "Pilot", ["Lens", "Strap", "Lens"]), place: "off" }];
      // Pilot wears the most and is Off-Field: not the Counter King. Brawler is.
      expect(setbacks(placed)).toEqual({ king: "Brawler", per: 0.05, cap: 99 });
      // A tie goes to the first in board order (ASSUMED).
      expect(setbacks([{ u: unit(1, "Wing", ["Lens"]), place: "on" }, { u: unit(2, "Brawler", ["Strap"]), place: "on" }])?.king).toBe("Wing");
      // Not a member of the Bond: never the Counter King, however much they wear.
      expect(setbacks([{ u: unit(1, "Wing"), place: "on" }, { u: unit(4, "Black Swan", ["Lens", "Strap"]), place: "on" }])?.king).toBe("Wing");
      // No Counter King: the Bond is not active, no member is On-Field, or the rule is not owned.
      expect(setbacks(placed, [])).toBeUndefined();
      expect(setbacks(placed, [{ bond: counter, count: 1, active: null, next: level, tier: null }])).toBeUndefined();
      expect(setbacks([{ u: unit(1, "Wing", ["Lens"]), place: "off" }, { u: unit(2, "Brawler"), place: "off" }, { u: unit(4, "Black Swan"), place: "on" }])).toBeUndefined();
      expect(setbacks(placed, active, [])).toBeUndefined();
    });

    it("the rule's own numbers and the readings it stands on are in one place", () => {
      expect(combatRules(["Strength Through Setbacks"], { units: [], av: 300, boss: false, bonds: 0, sharedBonds: 0, summons: 0, enemyStar: 1, since: () => 0 } as never, new Map()).setbacks).toEqual({ per: 0.05, cap: 99 });
      expect(RULE_INFO["Strength Through Setbacks"].approx).toMatch(/ASSUMED/);
      expect(Object.keys(SETBACKS_ASSUMED)).toEqual(["cap", "growth", "attack", "order", "tie", "bond"]);
    });
  });
});

describe("each row's Counter and Follow-Up ATK is an ability of its own (second review)", () => {
  const RIPOSTE = "After Duelist is attacked, launches a Counter, dealing Physical DMG equal to 60%/75%/108% of Duelist's ATK to the attacker.";
  const RECKONING = "After Duelist is attacked for a total of 2 times, launches a Counter, dealing Physical DMG equal to 150%/190%/270% of Duelist's ATK to the attacker.";
  const duelist = page("on", [row("Riposte", "Talent", RIPOSTE), row("Reckoning", "Talent", RECKONING)]);
  /** One enemy that attacks at 100, 200, … (after the allies' turns) for 10. */
  const brute = () => [fe("Brute", 1e9, { atk: 10, spd: 100 })];

  it("is the page the seeded record fights on (fixtures/cw/scenarios-stage2.ts)", () => expect(DAMAGE_PAGES.Duelist).toEqual(duelist));

  it("two Counter rows with thresholds of one and two attacks both answer, each by its own count and through its own effect", () => {
    const p = profile("Duelist", duelist);
    expect(p.moves?.counter?.map((h) => h.raw)).toEqual([0.6]);
    expect(p.moves?.counterRule).toMatchObject({ every: 1, victim: "self" });
    expect(p.moves?.counters).toEqual([{ name: "Reckoning", hits: [expect.objectContaining({ raw: 1.5, target: "one" })], rule: { every: 2, victim: "self", victimFrom: "page", fallback: "none" } }]);
    const out = play(flat([paged("Duelist", duelist, 1)], brute(), 450));
    // The first row's Counter answers every attack: 60 at 100, 200, 300 and 400. The second row's answers every
    // second one: 150 at 200 and 400. Until the review the page's second Counter was dropped: nothing dealt 150.
    expect(through(out, "a0:counter")).toEqual([100, 200, 300, 400].map((t) => [t, "e0", 60]));
    expect(through(out, "a0:counter:2")).toEqual([200, 400].map((t) => [t, "e0", 150]));
    expect(out.effects.filter((e) => e.path === "counter").map((e) => [e.id, e.owner, e.source])).toEqual([["a0:counter", "a0", "Counter"], ["a0:counter:2", "a0", "Counter: Reckoning"]]);
    // Each answer is an attack of its own, and each says which attack it answers and how many it counted.
    const answers = out.events.filter((e) => e.kind === "counter");
    expect(answers.map((e) => [e.t, e.effect, e.stacks])).toEqual([[100, "a0:counter", 1], [200, "a0:counter", 1], [200, "a0:counter:2", 2], [300, "a0:counter", 1], [400, "a0:counter", 1], [400, "a0:counter:2", 2]]);
    expect(new Set(answers.map((e) => e.attack)).size).toBe(6);
    expect(answers[1].answers).toBe(answers[2].answers);
    // At 2★ each row has its own value for the star.
    const two = play(flat([paged("Duelist", duelist, 2)], brute(), 250));
    expect([through(two, "a0:counter").map((x) => x[2]), through(two, "a0:counter:2").map((x) => x[2])]).toEqual([[75, 75], [190]]);
    // The card and the record say both.
    expect(profileSummary(p).filter((x) => x.startsWith("Counter"))).toEqual([
      "Counter (after each attack on this character, at the attacker): 60% to one enemy",
      'Counter "Reckoning" (after 2 attacks on this character, at the attacker): 150% to one enemy',
    ]);
    const rec = coverageOf(packOf({ Duelist: duelist })).sentences;
    expect(rec.map((x) => [x.status, x.effects.at(-1)!.claimId])).toEqual([["partial", "counter"], ["partial", "counter"]]);
    expect(rec[1].effects.at(-1)!.reason).toContain("The Counter answers attack 2 on its owner at the attacker");
    expect(rec[1].effects.at(-1)!.reason).toContain("one of the 2 Counters this page lists in rows of their own");
    expect(moveSet(duelist, 1, "on", 2, "Duelist").unread).toEqual([]);
  });

  it("Strength Through Setbacks multiplies each of the Counter King's Counters, and two versions in one row stay one Counter", () => {
    const out = play(flat([paged("Duelist", duelist, 1)], brute(), 250, { setbacks: { king: 0, per: 0.05, cap: 99 } }));
    // One stack at 100, two at 200: 60 × 1.05, then 60 × 1.1 and 150 × 1.1.
    expect([through(out, "a0:counter").map((x) => x[2]), through(out, "a0:counter:2").map((x) => x[2])]).toEqual([[63, 66], [165]]);
    // Two Counter sentences of ONE row are versions of one ability (MOVES_ASSUMED.versions): the first is played.
    const versions = page("on", [row("Riposte", "Talent", `${RIPOSTE} ${RECKONING}`)]);
    expect(profile("Duelist", versions).moves?.counters).toBeUndefined();
    expect(moveSet(versions, 1, "on", 2, "Duelist").unread).toEqual([{ text: RECKONING, why: "another version of this row's Counter: the first one of a row is played" }]);
    const one = play(flat([paged("Duelist", versions, 1)], brute(), 250));
    expect(one.events.filter((e) => e.kind === "hit" && e.from === "a0" && e.effect !== "a0:turn").map((e) => [e.effect, r6(e.amount!)])).toEqual([["a0:counter", 60], ["a0:counter", 60]]);
    expect(MOVES_ASSUMED.versions).toMatch(/per row/);
  });

  const ECHO = "Whenever another member of the squad attacks an enemy, Chaser launches Follow-Up ATK, dealing Ice DMG equal to 40%/50%/72% of Chaser's ATK to one designated enemy.";
  const VOLLEY = "Whenever another member of the squad attacks an enemy, Chaser launches Follow-Up ATK, dealing Ice DMG equal to 25%/30%/45% of Chaser's ATK to all enemies.";
  const chaser = page("on", [row("Echo", "Talent", `${ECHO} Echo is launched no more than 1 time(s) per turn.`), row("Volley", "Talent", `${VOLLEY} Volley is launched no more than 3 time(s) per turn.`)]);

  it("is the page the seeded record fights on (fixtures/cw/scenarios-stage2.ts), for the Follow-Up ATKs too", () => expect(DAMAGE_PAGES.Chaser).toEqual(chaser));

  it("two Follow-Up ATK rows with separate limits both launch, each up to its own limit between the owner's turns", () => {
    const p = profile("Chaser", chaser);
    // The stronger row is the ability "follow-up" (as the strongest of a page was); the other row keeps its own.
    expect(p.moves?.followUp).toMatchObject({ every: 1, cap: 3, ownTurn: false, hits: [{ raw: 0.25, target: "all" }] });
    expect(p.moves?.followUps).toEqual([expect.objectContaining({ name: "Echo", every: 1, cap: 1, ownTurn: false, hits: [expect.objectContaining({ raw: 0.4, target: "one" })] })]);
    // Two Strikers (a0, a1) have a turn every 50; Chaser (a2) every 100, after them.
    const out = play(flat([plain("Striker", 1), plain("Second", 1), paged("Chaser", chaser, 1)], [dummy("Wall")], 260));
    // "Echo", once between her turns: the first attack at 50, 150 and 250. "Volley", three times: both attacks at 50
    // and the first at 100; her turn at 100 gives the uses back. Until the review "Echo" launched nothing.
    expect(through(out, "a2:follow-up:2")).toEqual([50, 150, 250].map((t) => [t, "e0", 40]));
    expect(through(out, "a2:follow-up")).toEqual([50, 50, 100, 150, 150, 200, 250, 250].map((t) => [t, "e0", 25]));
    expect(out.effects.filter((e) => e.path === "follow-up").map((e) => [e.id, e.source])).toEqual([["a2:follow-up", "Follow-Up ATK"], ["a2:follow-up:2", "Follow-Up ATK: Echo"]]);
    const launches = out.events.filter((e) => e.kind === "hit" && e.from === "a2" && /follow-up/.test(e.effect ?? ""));
    expect(new Set(launches.map((e) => e.attack)).size).toBe(11);
    expect(profileSummary(p).filter((x) => x.startsWith("Follow-Up ATK"))).toEqual([
      "Follow-Up ATK (up to 3 between own turns): 25% to all enemies",
      'Follow-Up ATK "Echo" (up to 1 between own turns): 40% to one enemy',
    ]);
    // The record: each row's launching clause, amounts and limit are claimed for that row's own ability.
    const rec = coverageOf(packOf({ Chaser: chaser })).sentences;
    expect(rec.map((x) => [x.ability, x.status, x.effects.map((e) => e.claimId)])).toEqual([
      ["Echo", "partial", ["follow-up"]], ["Echo", "partial", ["follow-up-limit"]],
      ["Volley", "partial", ["follow-up"]], ["Volley", "partial", ["follow-up-limit"]],
    ]);
    expect([rec[0], rec[2]].map((x) => x.effects[0].reason)).toEqual(Array(2).fill("Each of the 2 rows of this page that list a Follow-Up ATK runs its own, with its own count and limit and an estimated trigger unless explicitly specified."));
    expect(rec[1].effects[0].reason).toContain("Limits the Follow-Up ATK the fight plays for this row: it is launched at most 1 time between two of its owner's turns");
    expect(rec[3].effects[0].reason).toContain("Limits the Follow-Up ATK the fight plays for this row: it is launched at most 3 times between two of its owner's turns");
    // A launching clause the record splits from its amounts is claimed for its own row too.
    const split = page("on", chaser.abilities![0].list.map((r) => ({ ...r, effect: r.effect.replace("launches Follow-Up ATK, dealing", "launches Follow-Up ATK and deals") })));
    const parts = coverageOf(packOf({ Chaser: split })).sentences.filter((x) => /launches/.test(x.text));
    expect(parts.map((x) => [x.ability, x.effects.map((e) => e.claimId)])).toEqual([["Echo", ["follow-up-trigger", "follow-up"]], ["Volley", ["follow-up-trigger", "follow-up"]]]);
    expect(parts[0].effects[0].reason).toContain("for this row (each row's is an ability of its own)");
    expect(parts[0].effects[0].reason).toContain("at most 1 time between two of its owner's turns");
    expect(parts[1].effects[0].reason).toContain("at most 3 times between two of its owner's turns");
    expect(profile("Chaser", split).moves?.followUps?.map((x) => x.name)).toEqual(["Echo"]);
    expect(moveSet(chaser, 1, "on", 2, "Chaser").unread).toEqual([]);
  });

  it("a part of another row's Follow-Up ATK is no ability beside it, and two versions in one row stay one Follow-Up ATK", () => {
    // The hit for the points, in the word the fixture had from the start ("Bolt") and in the 4.7 pages' own ("Rocket").
    // The third review's version of this test changed the fixture from "Bolt" to "Rocket", the one word the typed
    // reader's form knew, and so hid that any other word was a hit of every ordinary turn again, for no points at all
    // (the fourth review found it). Both cases are held now: what the page calls the hit is not part of the form.
    const ORPHAN = "It is a part of the Talent's Follow-Up ATK (one more hit for the points that attack consumes). Points are counted only for a Follow-Up ATK the page launches after an ally's Ultimate, and no sentence launches one in this position. Nothing else deals it: it is no attack of its own and no hit of another move.";
    for (const word of ["Bolt", "Rocket"]) {
      const PART = `For every 2 "Sparks" consumed, fires 1 extra ${word}, dealing Ice DMG equal to 12%/15%/20% of Chaser's ATK to one random enemy.`;
      const rows = [row("Echo", "Talent", ECHO), row("Sparks", "Talent", `When using the Talent's Follow-Up ATK, consumes all "Sparks." ${PART}`)];
      const parts = page("on", rows);
      expect(conditionalHit(PART), word).toBe(true);
      expect(profile("Chaser", parts).moves?.followUps, word).toBeUndefined();
      expect(profile("Chaser", parts).moves?.followUp?.hits.map((h) => h.raw), word).toEqual([0.4]);
      expect(moveSet(parts, 1, "on", 2, "Chaser").moves.map((m) => m.text), word).toEqual([ECHO]);
      expect(moveSet(parts, 1, "on", 2, "Chaser").unread, word).toEqual([{ text: PART, why: ORPHAN }]);
      expect(recorded("Chaser", parts, "For every 2"), word).toEqual(["not-played", undefined]);
      // In a fight, with a Skill of her own: 245 with each turn and nothing else. With "Bolt" the turn at 100 was
      // followed by a hit of 12 on a random enemy, with no "Sparks" gained, held or used up.
      const fights = page("on", [row("Hum", "Skill", "Use during action. Deals Ice DMG equal to 245%/306%/441% of Chaser's ATK to one designated enemy."), ...rows]);
      expect(profile("Chaser", fights).moves?.turn?.map((h) => [h.raw, h.target, h.count]), word).toEqual([[2.45, "one", 1]]);
      const out = play(flat([paged("Chaser", fights, 1)], [dummy("Wall"), dummy("Second", 9e8)], 250));
      expect(out.events.filter((e) => e.kind === "hit").map((e) => [e.t, e.effect, e.to, r6(e.amount!)]), word).toEqual([[100, "a0:turn", "e1", 245], [200, "a0:turn", "e1", 245]]);
      expect(feed(out, /Sparks/), word).toEqual([]);
    }
    // The same price in other words ("deals … to all enemies"): no form of the typed reader's, and no hit of the
    // Skill it stands in either. The record says that nothing counts the points for it.
    const PAID = 'For every 2 "Sparks" consumed, deals Ice DMG equal to 12%/15%/20% of Chaser\'s ATK to all enemies.';
    const paid = page("on", [row("Hum", "Skill", `Use during action. Deals Ice DMG equal to 245%/306%/441% of Chaser's ATK to one designated enemy. ${PAID}`)]);
    expect(profile("Chaser", paid).moves?.turn?.map((h) => [h.raw, h.target, h.count])).toEqual([[2.45, "one", 1]]);
    expect(claimsOf("Chaser", paid)[PAID]).toEqual({ status: "not-played", reason: 'Damage paid for with the "Sparks" a move consumes, in words this reader has no hit for: the one form it deals is one more hit on one random enemy for the points a Follow-Up ATK after an ally\'s Ultimate uses up. The "Sparks" are not counted for it, so it is never dealt: it is no hit of any move.' });
    expect(moveSet(paid, 1, "on", 2, "Chaser").unread.map((u) => u.text)).toEqual([PAID]);
    const versions = page("on", [row("Echo", "Talent", `${ECHO} ${VOLLEY}`)]);
    expect(profile("Chaser", versions).moves?.followUps).toBeUndefined();
    expect(moveSet(versions, 1, "on", 2, "Chaser").unread).toEqual([{ text: ECHO, why: "another version of this row's Follow-Up ATK: the strongest one of a row is played" }]);
  });
});

describe("a Shutdown and Stalled on Repeat cut the whole attack, whatever it is made of (second review)", () => {
  it("every part of an Ultimate made of hits and True DMG deals 1 DMG at most, and the attack after it is whole", () => {
    const ledger = DAMAGE_PAGES.Ledger;
    // Striker (a0, On-Field) attacks first at 100: 100 at Small, 10 recorded (Big has the mark). Ledger (a1, Off-Field)
    // has her Ultimate at once: it is her first attack, the one Backend Shutdown cuts. Its hit on Small: 1. True DMG
    // of 20% of the record (10.1): 2.02, cut to 1. Its hit on both: 1 each. True DMG of 60% of 10.5, shared: 3.15
    // each, cut to 1. Until the review only the first hit was cut: 1, 2.02, 100, 100, 15.03, 15.03.
    const out = play(flat([plain("Striker"), paged("Ledger", ledger, 1, { energy: 50 })], [dummy("Big"), dummy("Small", 5e8)], 150, { affixes: ["Backend Shutdown"] }));
    const ult = out.events.filter((e) => e.kind === "hit" && e.effect === "a1:ultimate");
    expect(ult.map((e) => [e.t, e.to, r6(e.amount!)])).toEqual([[100, "e1", 1], [100, "e1", 1], [100, "e0", 1], [100, "e1", 1], [100, "e0", 1], [100, "e1", 1]]);
    expect(new Set(ult.map((e) => e.attack)).size).toBe(1);
    // The Skill that follows in the same turn is her next attack: whole again, 100 to both.
    expect(through(out, "a1:turn")).toEqual([[100, "e0", 100], [100, "e1", 100]]);
    // The On-Field Striker was never cut.
    expect(hits(out, "a0").map(([, n]) => n)).toEqual([100]);
    // The same fight without the affix, for the amounts the cut replaced.
    const free = play(flat([plain("Striker"), paged("Ledger", ledger, 1, { energy: 50 })], [dummy("Big"), dummy("Small", 5e8)], 150));
    // 200 at Small (record 10 + 20); 20% of 30; 100 at both (30 for Big, 10 for Small: 70); 60% of 70, shared.
    expect(through(free, "a1:ultimate").map((x) => x[2])).toEqual([200, 6, 100, 100, 21, 21]);
  });

  it("Stalled on Repeat cuts the same Ultimate whole, and a Follow-Up ATK set off by a cut Ultimate is an attack of its own", () => {
    // Stalled on Repeat after seven enemy actions: seven enemies with a turn at 50, before Ledger's first turn, and
    // at 100 after the squad's.
    const pests = () => [dummy("Big"), ...Array.from({ length: 7 }, (_, i) => fe(`Pest ${i + 1}`, 5e8 + i, { atk: 1, spd: 200 }))];
    const out = play(flat([paged("Ledger", DAMAGE_PAGES.Ledger, 1, { energy: 50, maxHp: 1e9 }), plain("Front")], pests(), 110, { affixes: ["Stalled on Repeat"] }));
    expect(feed(out, /Stalled on Repeat/)).toEqual([50, 100].map((t) => `${t} Stalled on Repeat: the squad's next attacks deal 1 DMG`));
    const ult = out.events.filter((e) => e.kind === "hit" && e.effect === "a0:ultimate");
    // One hit on its target, then one hit on each of the eight enemies, with True DMG from what those 1-DMG hits
    // recorded: every instance is 1 DMG or less.
    expect(ult.length).toBeGreaterThanOrEqual(9);
    expect(ult.every((e) => e.amount! <= 1)).toBe(true);
    expect(ult.filter((e) => !/True DMG/.test(e.text ?? "")).map((e) => r6(e.amount!))).toEqual(Array(9).fill(1));
    expect(new Set(ult.map((e) => e.attack)).size).toBe(1);
    // Her Skill after it is whole: 100 to each of the eight. Front's first attack since the affix is cut: each
    // character's own next attack is.
    expect(through(out, "a0:turn").map((x) => x[2])).toEqual(Array(8).fill(100));
    expect(through(out, "a1:turn")).toEqual([[100, "e1", 1]]);
    // Trapper alone, Off-Field, under Backend Shutdown: her Ultimate (150 to both) is cut to 1 each. The enhanced
    // Follow-Up ATK it launches is another attack, with its own id: 90 and 60 to both, whole.
    const trapper = play(flat([paged("Trapper", DAMAGE_PAGES.Trapper, 1, { energy: 50 })], [dummy("Big"), dummy("Small", 9e8)], 150, { affixes: ["Backend Shutdown"] }));
    expect(through(trapper, "a0:ultimate")).toEqual([[100, "e0", 1], [100, "e1", 1]]);
    expect(through(trapper, "a0:follow-up:enhanced").map((x) => x[2])).toEqual([90, 90, 60, 60]);
  });
});

describe("a hit that needs a state or stacks is in no move, whatever else the page lists (second review)", () => {
  const cut = (info: CwCharInfo, from: string, to: string): CwCharInfo => { const out = { ...info, abilities: info.abilities!.map((g) => ({ ...g, list: g.list.map((r) => ({ ...r, effect: r.effect.replace(from, to) })) })) }; expect(JSON.stringify(out)).not.toBe(JSON.stringify(info)); return out; };
  const foes = () => [dummy("Big"), dummy("Small", 9e8)];

  it("a Zone's Additional DMG without the sentence that activates the Zone is dealt by nothing", () => {
    // The page of the tests above with the activation taken out: the Ultimate still deals its own 20% of Max HP.
    const info = cut(DAMAGE_PAGES.Rocketeer, "Activates a Zone and deals", "Deals");
    const zone = Object.keys(claimsOf("Rocketeer", info)).find((s) => /highest HP among the hit targets/.test(s))!;
    expect(claimsOf("Rocketeer", info)[zone]).toEqual({ status: "not-played", reason: "No sentence of its row activates a Zone, so none is ever up and its Additional DMG is never dealt. It is no hit of the row's move either." });
    expect(profile("Rocketeer", info).moves?.ult?.map((h) => [h.raw, h.target])).toEqual([[0.2, "all"]]);
    expect(profile("Rocketeer", info).abilities?.map((a) => a.id)).toEqual(["follow-up", "points:entry", "points:attack"]);
    // Her Ultimate at 300 (see the fight above): 44 to both, and nothing else. Until the review the Zone's 22 was a
    // hit of this Ultimate, on its main target, while the record called the sentence NOT PLAYED.
    const out = play(flat([plain("Caster", 0, { profile: { ult: { cost: 100, aoe: false } }, energy: 50 }), paged("Rocketeer", info, 1)], foes(), 450));
    expect(through(out, "a1:ultimate")).toEqual([[300, "e0", 44], [300, "e1", 44]]);
    expect(out.events.filter((e) => e.kind === "hit" && e.from === "a1" && r6(e.amount!) === 22)).toEqual([]);
    expect(out.effects.some((e) => e.id === "a1:zone")).toBe(false);
    expect(recorded("Rocketeer", info, "After the enemy is hit by an ally squad member's attack")).toEqual(["not-played", undefined]);
    expect(moveSet(info, 1, "off", 2, "Rocketeer").unread.map((u) => u.text)).toEqual([zone]);
    // A page whose only sentence is the Zone's hit has no Ultimate hit at all from it.
    const alone = page("off", [row("Workshop", "Ultimate", `Use at max Energy. ${zone}`)]);
    expect(moveSet(alone, 1, "off", 2, "Rocketeer").ult).toBeUndefined();
    expect(moveSet(alone, 1, "off", 2, "Rocketeer").from.ult).toBe(false);
  });

  it("an instance paid for with stacks the fight does not count is dealt by nothing, with or without the Follow-Up ATK's sentence", () => {
    const BAIT = DAMAGE_PAGES.Trapper.abilities![0].list.map((r) => r.effect).join(" ").match(/After "Lure" is attacked[^.]*\./)![0];
    const info = cut(DAMAGE_PAGES.Trapper, ` ${BAIT}`, "");
    const stacks = Object.keys(claimsOf("Trapper", info)).find((s) => s.startsWith('Whenever "Appetite"'))!;
    expect(claimsOf("Trapper", info)[stacks]).toEqual({ status: "not-played", reason: '"Appetite" is not counted: the fight keeps no such stacks, so the instances they pay for are never dealt.' });
    expect(profile("Trapper", info).moves?.ult?.map((h) => [h.raw, h.target])).toEqual([[1.5, "all"]]);
    // Alone, with her Ultimate at 100: 150 to both. Until the review the 70 for the stacks was dealt to every enemy
    // with each Ultimate of a page without the sentence that launches the Follow-Up ATK.
    const out = play(flat([paged("Trapper", info, 1, { energy: 50 })], foes(), 150));
    expect(through(out, "a0:ultimate")).toEqual([[100, "e0", 150], [100, "e1", 150]]);
    expect(out.events.filter((e) => e.kind === "hit" && r6(e.amount!) === 70)).toEqual([]);
    expect(recorded("Trapper", info, 'Whenever "Appetite"')).toEqual(["not-played", undefined]);
    // The sentence alone in an Ultimate's row: still nothing.
    const alone = page("off", [row("Feast", "Ultimate", `Use at max Energy. ${stacks}`)]);
    expect(moveSet(alone, 1, "off", 2, "Trapper").ult).toBeUndefined();
    expect(claimsOf("Trapper", alone)[stacks].status).toBe("not-played");
  });
});

describe("a clause that marks an enemy or activates a Zone has its own claim beside the damage of its sentence (second review)", () => {
  const clauses = (name: string, info: CwCharInfo, start: string, stars = 1) => {
    const s = coverageOf(packOf({ [name]: info }), stars).sentences.filter((x) => x.text.startsWith(start));
    expect(s, start).toHaveLength(1);
    return s[0].effects.map((e) => [e.clause.split(" ").slice(0, 3).join(" "), e.status, e.claimId]);
  };
  const reasonOf = (name: string, info: CwCharInfo, start: string) => coverageOf(packOf({ [name]: info })).sentences.find((x) => x.text.startsWith(start))!.effects[0].reason;

  it("the Skill's mark and the Ultimate's Zone are partly played; the damage beside them keeps the claim ordinary damage has", () => {
    const trapper = DAMAGE_PAGES.Trapper, rocketeer = DAMAGE_PAGES.Rocketeer;
    expect(clauses("Trapper", trapper, "Makes one designated enemy")).toEqual([["Makes one designated", "partial", "mark"], ["deals Lightning DMG", "partial", "compiled-damage"]]);
    expect(reasonOf("Trapper", trapper, "Makes one designated enemy")).toBe(`After the Skill's hits the enemy the Skill was aimed at has the "Lure", if it still stands, and the enemy that had it before does not. ASSUMED: ${DAMAGE_ASSUMED.markBySkill}.`);
    expect(clauses("Rocketeer", rocketeer, "Activates a Zone")).toEqual([["Activates a Zone", "partial", "zone-activation"], ["deals Quantum DMG", "partial", "compiled-damage"]]);
    expect(reasonOf("Rocketeer", rocketeer, "Activates a Zone")).toContain("The Ultimate activates the Zone as it is cast, before its own hits");
    expect(reasonOf("Rocketeer", rocketeer, "Activates a Zone")).toContain(DAMAGE_ASSUMED.zone);
    // The mark is played as the claim says. Trapper alone against two enemies: Small (the lowest HP) has the mark at
    // the start and is the Skill's target, so the first Skill already deals its further hit.
    const out = play(flat([paged("Trapper", trapper, 1, { energy: -50 })], [dummy("Big"), dummy("Small", 9e8)], 150));
    expect(hits(out, "a0", "e1", "a0:turn")).toEqual([[100, 200], [100, 50]]);
    // Without the sentence that gives the mark to the enemy with the lowest HP, the Skill's clause is what marks: nobody
    // has it before the first Skill (200, no further hit), and that Skill's target has it for the second (200 and 50).
    const LOWEST = trapper.abilities![0].list[0].effect.match(/When there is no "Lure"[^.]*\."/)![0];
    const bySkill = page("off", trapper.abilities![0].list.map((r) => ({ ...r, effect: r.effect.replace(` ${LOWEST}`, "") })));
    expect(JSON.stringify(bySkill)).not.toBe(JSON.stringify(trapper));
    const marked = play(flat([paged("Trapper", bySkill, 1, { energy: -50 })], [dummy("Big"), dummy("Small", 9e8)], 250));
    expect(feed(marked, /becomes the "Lure"/)).toEqual(['100 Trapper: Small becomes the "Lure"']);
    expect(hits(marked, "a0", "e1", "a0:turn")).toEqual([[100, 200], [200, 200], [200, 50]]);
    expect(clauses("Trapper", bySkill, "Makes one designated enemy")[0]).toEqual(["Makes one designated", "partial", "mark"]);
  });

  it("neither is claimed where the fight does not play it", () => {
    // The Skill is not the turn move (two Skills on the page): it marks nobody.
    const two = page("off", [...DAMAGE_PAGES.Trapper.abilities![0].list, row("Other", "Skill", "Use during action. Deals Lightning DMG equal to 10%/20%/30% of Trapper's ATK to one designated enemy.")]);
    expect(clauses("Trapper", two, "Makes one designated enemy")[0]).toEqual(["Makes one designated", "not-played", undefined]);
    expect(profile("Trapper", two).moves?.turnAfter).toBeUndefined();
    // No Energy cost on the card: no Ultimate, no Zone.
    const free = page("off", DAMAGE_PAGES.Rocketeer.abilities![0].list, 2, 0);
    expect(clauses("Rocketeer", free, "Activates a Zone")[0]).toEqual(["Activates a Zone", "not-played", undefined]);
    expect(profile("Rocketeer", free).abilities?.some((a) => a.id === "zone")).toBe(false);
  });
});

describe("a value the page does not list for the owner's star is ASSUMED, and said to be (second review)", () => {
  const rocketeer = DAMAGE_PAGES.Rocketeer;
  const START = rocketeer.abilities![0].list[2].effect.match(/When entering combat[^.]*\."/)![0];
  const GAIN = rocketeer.abilities![0].list[2].effect.match(/After any target in the ally squad attacks[^.]*\./)![0];
  const NOTE = ` ASSUMED at 4 stars: ${DAMAGE_ASSUMED.fourthStar}.`;
  const starting = (claims: ReturnType<typeof claimsOf>, start: string) => claims[Object.keys(claims).find((s) => s.startsWith(start))!];

  it("a list of three at four stars: its last value is used, the claim says so, and the hit carries the label", () => {
    const at3 = claimsOf("Rocketeer", rocketeer, 3), at4 = claimsOf("Rocketeer", rocketeer, 4);
    expect(at3[START].reason).toBe('Gained once when the fight starts: the listed 8 "Fuse Parts", never more than 15.');
    expect(at4[START].reason).toBe(`Gained once when the fight starts: the last listed 8 "Fuse Parts", never more than 15.${NOTE}`);
    expect(at3[GAIN].reason).toContain("never more than the 15 listed for this star.");
    expect(at4[GAIN].reason).toContain("never more than the 15 the page last lists.");
    expect(at4[GAIN].reason.endsWith(NOTE)).toBe(true);
    expect(starting(at3, "After on-field ally characters use Ultimate").reason).toContain("at every enemy for the listed amount");
    expect(starting(at4, "After on-field ally characters use Ultimate").reason).toContain("at every enemy for the last listed amount");
    expect(Object.values(at3).some((c) => /ASSUMED at \d stars/.test(c.reason))).toBe(false);
    // Every claim of a value by star says so at four stars; the ones with no such value do not.
    expect(Object.values(at4).filter((c) => c.reason.endsWith(NOTE)).map((c) => c.claimId).sort()).toEqual(["points-attack", "points-entry", "points-hits", "ultimate-follow-up", "ultimate-follow-up-reset", "zone-additional"]);
    const p4 = profile("Rocketeer", rocketeer, 4), fu = p4.abilities!.find((a) => a.id === "follow-up")!, zone = p4.abilities!.find((a) => a.id === "zone")!;
    expect(fu.effects.flatMap((x) => (x.kind === "hits" ? x.hits.map((h) => [h.raw, h.fourthSource]) : []))).toEqual([[0.3, "ASSUMED third star"], [0.1, "ASSUMED third star"]]);
    expect(zone.effects.map((x) => (x.kind === "struck-hits" ? [x.hit.raw, x.hit.fourthSource] : []))).toEqual([[0.18, "ASSUMED third star"]]);
    // No label below four stars: the page lists those values.
    expect(profile("Rocketeer", rocketeer, 3).abilities!.find((a) => a.id === "follow-up")!.effects.flatMap((x) => (x.kind === "hits" ? x.hits.map((h) => h.fourthSource) : []))).toEqual([undefined, undefined]);
    // The record says it for the four-star view.
    const rec4 = coverageOf(packOf({ Rocketeer: rocketeer }), 4).sentences.find((x) => x.text === START)!;
    expect(rec4.effects.map((e) => e.reason)).toEqual([at4[START].reason]);
    // The fight at four stars starts with the third-star 8 points.
    const out = play(flat([paged("Rocketeer", rocketeer, 4), plain("Front")], [dummy("Wall")], 50));
    expect(feed(out, /Fuse Parts/)).toEqual(['0 Rocketeer: +8 "Fuse Parts" (8)']);
  });

  it("a list of four at four stars is the page's own: the fourth value, called listed, with no fallback", () => {
    const four = page("off", rocketeer.abilities![0].list.map((r) => ({ ...r, effect: r.effect.replace("4/6/8", "4/6/8/11").replace("9/12/15", "9/12/15/20").replace("15.0%/20.0%/30.0%", "15.0%/20.0%/30.0%/42.0%") })));
    const at4 = claimsOf("Rocketeer", four, 4);
    expect(starting(at4, "When entering combat").reason).toBe('Gained once when the fight starts: the listed 11 "Fuse Parts", never more than 20.');
    expect(starting(at4, "After on-field ally characters use Ultimate").reason).toContain("at every enemy for the listed amount");
    expect(starting(at4, "After on-field ally characters use Ultimate").reason).not.toContain("ASSUMED at 4 stars");
    const hitsOf = profile("Rocketeer", four, 4).abilities!.find((a) => a.id === "follow-up")!.effects.flatMap((x) => (x.kind === "hits" ? x.hits.map((h) => [h.raw, h.fourthSource]) : []));
    // The rockets' list still has three values on this page: that hit alone is inherited.
    expect(hitsOf).toEqual([[0.42, "page"], [0.1, "ASSUMED third star"]]);
    // One value alone is the same at every star, and no fallback: the 1 point per attack.
    expect(profile("Rocketeer", four, 4).abilities!.find((a) => a.id === "points:attack")!.effects).toEqual([{ kind: "resource", name: "Fuse Parts", amount: 1, max: 20 }]);
    const out = play(flat([paged("Rocketeer", four, 4), plain("Front")], [dummy("Wall")], 50));
    expect(feed(out, /Fuse Parts/)).toEqual(['0 Rocketeer: +11 "Fuse Parts" (11)']);
    // A Skill's own multiplier (the move reader's hit) carries its label to the instance sized from it.
    const skimmer = DAMAGE_PAGES.Skimmer, extra = Object.keys(claimsOf("Skimmer", skimmer, 4))[0];
    expect(profile("Skimmer", skimmer, 4).moves!.turn!.slice(-1)[0]).toMatchObject({ raw: expect.closeTo(1.44 * 1.5, 9), fourthSource: "ASSUMED third star" });
    expect(claimsOf("Skimmer", skimmer, 4)[extra].reason).toContain("the multiplier the Skill is played with at this star (144%)");
    expect(claimsOf("Skimmer", skimmer, 4)[extra].reason.endsWith(NOTE)).toBe(true);
    expect(claimsOf("Skimmer", skimmer, 3)[extra].reason).toContain("the multiplier the Skill lists for this star (144%)");
  });
});

describe("why a character fights with a kit of typical size, and what that kit really is", () => {
  it("a page that only changes the normal kit says so, and says the moves the fight plays for it", () => {
    const pack = STAGE2_PACK, info = pack.info!.Acheron;
    const why = typicalKitReason(info, "Acheron", 1, "on", 4)!;
    expect([why.kind, why.why]).toEqual(["changes", TYPICAL_KIT.changes]);
    expect(why.text).toBe(`${TYPICAL_KIT.changes} ${TYPICAL_KIT.sized} ${why.moves}`);
    expect(why.text).toMatch(/modifies the normal kit without giving its damage amounts/);
    expect(why.text).toMatch(/not Currency Wars data, so none is used/);
    // Nothing of another page's moves is claimed: the first version said the turn move and the Ultimate were the
    // medians of the pages that list amounts, and the fight had neither.
    expect(why.text).toMatch(/No move and no amount of another page is used/);
    expect(why.text).not.toMatch(/typical ones|median of the pages/);
    expect(coverageOf(pack).characters.find((c) => c.owner === "Acheron")!.views[0].typical).toBe(why.text);
    const p = profileOf(info, "Acheron", 1, "on", 4, typicalMoves(pack));
    expect([p.moves, p.abilities, p.ult]).toEqual([undefined, undefined, undefined]);
  });

  it("the fight is the one the explanation describes: a generic hit each turn, and an Ultimate only for an Energy cost on the card", () => {
    const CHANGES = 'When Wanderer uses "Old Blade" and "Last Step" to deal DMG, there is a chance to deal more.';
    const carded = (energy: number | undefined): CwCharInfo => ({ ...page("on", [row("Rain", "Talent", CHANGES)]), summaries: [{ name: "x", types: [], desc: "", energy }] });
    const fight = (info: CwCharInfo, limit: number) => play(flat([paged("Wanderer", info, 1, { energy: 400 })], [dummy("Big"), dummy("Small", 5e8)], limit));
    // A card that lists a count (7): no Energy cost, so no Ultimate, whatever Energy the character holds.
    const counted = carded(7), why = typicalKitReason(counted, "Wanderer", 1, "on", 2)!;
    expect(why.kind).toBe("changes");
    expect(why.moves).toBe("Each turn is one generic hit on the weakest enemy. No Ultimate is cast: the card lists 7, which is not an Energy cost (a cost is 40 to 480; a smaller number is a count the fight does not keep), and nothing else on the page triggers one.");
    const out = fight(counted, 450);
    expect(out.events.filter((e) => e.kind === "hit" && e.from === "a0").map((e) => [e.t, e.to, e.effect, r6(e.amount!)])).toEqual([100, 200, 300, 400].map((t) => [t, "e1", "a0:turn", 100]));
    expect(out.events.filter((e) => e.kind === "ultimate")).toEqual([]);
    expect(profile("Wanderer", counted).ult).toBeUndefined();
    // No number on the card: the same fight, and the text says that instead.
    expect(typicalKitReason(carded(undefined), "Wanderer", 1, "on", 2)!.moves).toBe("Each turn is one generic hit on the weakest enemy. No Ultimate is cast: the card lists no Energy cost, and nothing else on the page triggers one.");
    expect(fight(carded(undefined), 250).events.filter((e) => e.kind === "ultimate")).toEqual([]);
    // An Energy cost on the card: the generic Ultimate, worth three ordinary hits, at the weakest enemy.
    const costed = carded(100);
    expect(typicalKitReason(costed, "Wanderer", 1, "on", 2)!.moves).toBe("Each turn is one generic hit on the weakest enemy. An Ultimate is cast at the card's 100 Energy: the generic one, worth 3 ordinary hits (ASSUMED), on the weakest enemy.");
    const cast = fight(costed, 150);
    expect(cast.events.filter((e) => e.kind === "hit" && e.from === "a0").map((e) => [e.t, e.to, e.effect, r6(e.amount!)])).toEqual([[100, "e1", "a0:ultimate", 300], [100, "e1", "a0:turn", 100]]);
  });

  it("is told from the page's wording, for anyone: abilities of the normal kit by name, one of its Traces, or a Strength with no amount", () => {
    const named = page("on", [row("Rain", "Talent", 'When Wanderer uses "Old Blade" and "Last Step" to deal DMG, there is a chance to deal more.')]);
    const trace = page("on", [row("Sky", "Talent", 'The number of allies required by the Trace "The Deep" will also take benched characters into account.')]);
    const healer = page("on", [row("Mend", "Skill", "Restores HP for all on-field allies.")]);
    expect(typicalKitReason(named, "Wanderer", 1, "on", 2)?.kind).toBe("changes");
    expect(typicalKitReason(trace, "Wanderer", 1, "on", 2)?.kind).toBe("changes");
    expect(typicalKitReason(healer, "Wanderer", 1, "on", 2)).toMatchObject({ kind: "missing", why: TYPICAL_KIT.missing });
    // A row of the page's own is no ability of the normal kit.
    const own = page("on", [row("Old Blade", "Talent", 'When Wanderer uses "Old Blade" to deal DMG, there is a chance to deal more.')]);
    expect(typicalKitReason(own, "Wanderer", 1, "on", 2)?.kind).toBe("missing");
    // A page with numbers the fight plays has no such reason.
    const numbers = page("on", [row("Cut", "Skill", "Deals Wind DMG equal to 90%/110%/160% of Wanderer's ATK to one designated enemy.")]);
    expect(typicalKitReason(numbers, "Wanderer", 1, "on", 2)).toBeUndefined();
  });
});

describe("each clause is played by what the page gives for it, and by nothing in its place (third review)", () => {
  const cut = (info: CwCharInfo, from: string, to = ""): CwCharInfo => { const out = { ...info, abilities: info.abilities!.map((g) => ({ ...g, list: g.list.map((r) => ({ ...r, effect: r.effect.replace(from, to) })) })) }; expect(JSON.stringify(out), from).not.toBe(JSON.stringify(info)); return out; };
  const add = (info: CwCharInfo, ...rows: CwAbility[]): CwCharInfo => ({ ...info, abilities: info.abilities!.map((g) => ({ ...g, list: [...g.list, ...rows] })) });
  const sentence = (info: CwCharInfo, start: string) => { const s = info.abilities![0].list.flatMap((r) => sentencesOf(r.effect)).filter((x) => x.startsWith(start)); expect(s, start).toHaveLength(1); return s[0]; };
  const reasons = (name: string, info: CwCharInfo, start: string) => { const s = coverageOf(packOf({ [name]: info })).sentences.filter((x) => x.text.startsWith(start)); expect(s, start).toHaveLength(1); return s[0].effects.map((e) => [e.status, e.reason]); };
  const caster = (name: string, extra: Partial<FighterIn> = {}) => plain(name, 0, { profile: { ult: { cost: 100, aoe: false } }, energy: 50, ...extra });
  const foes = () => [dummy("Big"), dummy("Small", 9e8)];
  const chases = (out: FightOut) => out.effects.filter((e) => e.path === "follow-up").map((e) => e.id).sort();
  const wide: Profile = { moves: { turn: [{ mult: 1, target: "all", count: 1, stat: "ATK", raw: 1 }] } };
  const T = DAMAGE_PAGES.Trapper, R = DAMAGE_PAGES.Rocketeer, L = DAMAGE_PAGES.Ledger;
  const ECHO = sentence(DAMAGE_PAGES.Chaser, "Whenever another member of the squad attacks an enemy, Chaser launches Follow-Up ATK, dealing Ice DMG equal to 40%");
  const VOLLEY = sentence(DAMAGE_PAGES.Chaser, "Whenever another member of the squad attacks an enemy, Chaser launches Follow-Up ATK, dealing Ice DMG equal to 25%");
  const echo = row("Echo", "Talent", ECHO), volley = row("Volley", "Talent", VOLLEY);

  // 1. Until the review both got the id "follow-up", and simulateFight threw: effect "a1:follow-up" is already registered.
  it("a Follow-Up ATK with a trigger of the page's own and an ordinary one beside it are two abilities, each launched by its own trigger", () => {
    // The mark, the Charge and the enhanced Follow-Up ATK, with an ordinary Follow-Up ATK row added to the page.
    const trapper = add(T, echo);
    expect(profile("Trapper", trapper).abilities!.map((a) => a.id)).toEqual(["charge:start", "mark:energy", "follow-up", "follow-up:enhanced"]);
    // The ordinary row, Off-Field: after every second attack by an ally (the move reader's estimated trigger).
    expect(profile("Trapper", trapper).moves?.followUp).toMatchObject({ every: 2, hits: [{ raw: 0.4, target: "one" }] });
    const a = play(flat([plain("Striker"), paged("Trapper", trapper, 1)], foes(), 450));
    expect(chases(a)).toEqual(["a1:follow-up", "a1:follow-up:2", "a1:follow-up:enhanced"]);
    // The ordinary one: Striker's second and fourth attack, at 200 and 400. Each launch gives her the page's 4 Energy
    // ("Follow-Up ATK regenerates 4 Energy"), like the page's own. Her Energy (cost 100, starts at 50): at 100, 7 for
    // the attack on the marked enemy, 4 for the Follow-Up ATK for her Charge and 30 for her turn: 91. At 200, 7 for
    // the attack and 4 for the ordinary Follow-Up ATK: 102, so her Ultimate is cast on her turn at 200. Until the
    // fourth review the ordinary row gave no Energy: 98 at 200, and the Ultimate at 300 (this test expected that).
    expect(a.events.filter((e) => e.kind === "ultimate").map((e) => [e.t, e.from])).toEqual([[200, "a1"]]);
    expect(through(a, "a1:follow-up:enhanced")).toEqual([[200, "e0", 90], [200, "e1", 90], [200, "e0", 60], [200, "e1", 60]]);
    // The one for a Charge: Striker's attack on the marked enemy at 100, and at 300 and 400 with the Ultimate's two.
    expect(through(a, "a1:follow-up")).toEqual([[100, "e1", 120], [300, "e1", 120], [400, "e1", 120]]);
    expect(through(a, "a1:follow-up:2")).toEqual([[200, "e1", 40], [400, "e1", 40]]);
    // Each launch is an attack of its own.
    expect(new Set(a.events.filter((e) => e.kind === "hit" && /^a1:follow-up/.test(e.effect ?? "")).map((e) => e.attack)).size).toBe(6);
    // The Energy is an effect of every Follow-Up ATK the fight compiles for the page, whichever reader launches it.
    expect(compileAbilities(profile("Trapper", trapper), { ultMult: 1 }).filter((x) => x.path === "follow-up").map((x) => [x.id, x.effects.map((e) => (e.kind === "energy" ? `${e.amount} Energy to ${e.to}` : e.kind))])).toEqual([
      ["follow-up:2", ["hits", "4 Energy to self"]], ["follow-up", ["hits", "4 Energy to self"]], ["follow-up:enhanced", ["hits", "4 Energy to self"]],
    ]);

    // The Follow-Up ATK after an Ultimate, with the same row: Caster casts at 100 and 500.
    const b = play(flat([caster("Caster"), paged("Rocketeer", add(R, echo), 1)], foes(), 560));
    expect(chases(b)).toEqual(["a1:follow-up", "a1:follow-up:2"]);
    expect([...new Set(through(b, "a1:follow-up").map(([t]) => t))]).toEqual([100, 500]);
    expect(through(b, "a1:follow-up").filter(([t]) => t === 100).map(([, , n]) => n)).toEqual([33, 33, 11, 11]);
    // Caster's attacks: Ultimate and turn move at 100, turn moves at 200, 300 and 400, Ultimate and turn move at 500.
    // Every second one: the turn move at 100, the one at 300, the Ultimate at 500.
    expect(through(b, "a1:follow-up:2")).toEqual([[100, "e1", 40], [300, "e1", 40], [500, "e1", 40]]);

    // The Follow-Up ATK after an attack on the marked enemy, with the same row. Striker attacks Small, and Big has the
    // mark: the page's own is not launched, the ordinary one is after the second attack.
    const ledger = add(L, echo);
    const c = play(flat([plain("Striker"), paged("Ledger", ledger, 1, { energy: -50 })], [dummy("Big"), dummy("Small", 5e8)], 250));
    expect(chases(c)).toEqual(["a1:follow-up", "a1:follow-up:2"]);
    expect(through(c, "a1:follow-up")).toEqual([]);
    expect(through(c, "a1:follow-up:2")).toEqual([[200, "e1", 40]]);
    // An attack that reaches Big launches the page's own after each attack (50 to both), and the ordinary one as before.
    const d = play(flat([plain("Striker", 0, { profile: wide }), paged("Ledger", ledger, 1, { energy: -50 })], [dummy("Big"), dummy("Small", 5e8)], 250));
    expect(through(d, "a1:follow-up")).toEqual([[100, "e0", 50], [100, "e1", 50], [200, "e0", 50], [200, "e1", 50]]);
    expect(through(d, "a1:follow-up:2").map(([t, , n]) => [t, n])).toEqual([[200, 40]]);

    // Two ordinary rows beside the page's own: three ids, and the enhanced one keeps its own.
    const three = add(T, echo, volley);
    const e = play(flat([plain("Striker"), paged("Trapper", three, 1)], foes(), 250));
    expect(e.effects.filter((x) => x.path === "follow-up").map((x) => [x.id, x.source]).sort()).toEqual([
      ["a1:follow-up", "Follow-Up ATK"], ["a1:follow-up:2", "Follow-Up ATK"], ["a1:follow-up:3", "Follow-Up ATK: Echo"], ["a1:follow-up:enhanced", "enhanced Follow-Up ATK"],
    ]);
    expect(through(e, "a1:follow-up")).toEqual([[100, "e1", 120]]);
    expect(through(e, "a1:follow-up:2")).toEqual([[200, "e0", 25], [200, "e1", 25]]);
    expect(through(e, "a1:follow-up:3")).toEqual([[200, "e1", 40]]);
    expect(new Set(e.effects.map((x) => x.id)).size).toBe(e.effects.length);
  });

  // 2. A page with a DoT of its own, a Zone's DoT and a DoT sized from the enemy's Max HP.
  describe("a Zone's DoT and a DoT sized from the enemy's HP are no DoT of the kit", () => {
    const BURST = "If the enemy target is in a DoT state, all the DoTs they currently take will instantly deal DMG equal to 120%/140%/170% of the original DMG.";
    const ZONE_DOT = "For every 1 instance of DoT taken by an enemy target within the Zone, Siren deals Physical DoT equal to 70.0%/90.0%/130.0% of her ATK to them.";
    const STATE = "While in the Wind Shear/Burn/Shock state, at the start of each turn, the enemy target takes Wind/Fire/Lightning DoT equal to 30.0% of Siren's ATK, lasting for 2 turn(s).";
    const BLEED = "While in the Bleed state, at the start of each turn, the enemy target takes Physical DoT equal to 15.0% of their Max HP, up to 30.0% of Siren's ATK, lasting for 2 turn(s).";
    const HUM = row("Hum", "Skill", "Use during action. Deals Physical DMG equal to 100%/125%/180% of Siren's ATK to one designated enemy.");
    const siren = page("off", [
      HUM,
      row("Maelstrom", "Ultimate", `Use at max Energy. Siren deploys a Zone that reduces enemy targets' ATK by 10.0%, and deals Physical DMG equal to 200%/250%/360% of Siren's ATK to one designated enemy. ${BURST} ${ZONE_DOT} This damage triggers at the start of each turn or after a single attack by the ally squad, up to 6 time(s).`),
      row("Serenade", "Talent", `${STATE} ${BLEED}`),
    ]);
    /** An enemy with a turn at 250, 500 and 750. */
    const wall = (name = "Wall") => fe(name, 1e9, { atk: 1, spd: 40 });
    const poisoner = () => plain("Poisoner", 0, { profile: { dot: { share: 0.5, turns: 3 } } });
    const dotHits = (out: FightOut, t: number, amount: number) => out.events.filter((e) => e.kind === "hit" && /:dot$/.test(e.effect ?? "") && e.t === t && r6(e.amount!) === amount);

    it("is the page the seeded record fights on (fixtures/cw/scenarios-stage2.ts)", () => expect(DAMAGE_PAGES.Siren).toEqual(siren));

    it("the kit's DoT is the one its Talent states for a state: not the Zone's, and not the one sized from the enemy's Max HP", () => {
      for (const info of [siren, { ...siren, field: "on" as const, onField: siren.offField, offField: [], abilities: [{ group: "On Field", list: siren.abilities![0].list }] }]) {
        const p = profile("Siren", info);
        // Until the review the Zone's 70% was the kit's DoT, applied by every attack with no Zone and no DoT counted.
        expect(p.moves?.dot).toEqual({ mult: 0.3, turns: 2 });
        expect(p.dot).toBeUndefined();
        expect(p.moves?.ult?.map((h) => [h.raw, h.target])).toEqual([[2, "one"]]);
        expect(p.moves?.ultAfter).toEqual([{ kind: "dot-burst", share: 1.2 }]);
        expect(profileSummary(p)).toContain("DoT 30% for 2 turns");
      }
      const claims = claimsOf("Siren", siren);
      expect(claims[ZONE_DOT]).toEqual({ status: "not-played", reason: DAMAGE_NOT_PLAYED.zoneDot });
      expect(claims[BURST].reason).toContain(DAMAGE_ASSUMED.dotBurst);
      expect(DAMAGE_ASSUMED.dotBurst).toContain("a DoT this Ultimate's own attack applies is not included");
      expect(recorded("Siren", siren, "For every 1 instance of DoT")).toEqual(["not-played", undefined]);
      expect(reasons("Siren", siren, "While in the Bleed state")).toEqual([["not-played", ENEMY_HP_HIT]]);
      expect(recorded("Siren", siren, "While in the Wind Shear")).toEqual(["partial", "compiled-damage"]);
      expect(moveSet(siren, 1, "off", 2, "Siren").unread).toEqual([{ text: BLEED, why: ENEMY_HP_HIT }]);
    });

    it("with no DoT on the enemy, the Ultimate sets off nothing: the DoT its own attack applies is not one the enemy had", () => {
      // Siren alone, her Energy full at her first turn: the Ultimate comes before anything else has hit the enemy.
      const out = play(flat([paged("Siren", siren, 1, { energy: 50 })], [wall()], 760));
      const ults = out.events.filter((e) => e.kind === "hit" && e.effect === "a0:ultimate");
      expect(ults.map((e) => [e.t, r6(e.amount!)])).toEqual([[100, 200], [400, 200], [700, 200]]);
      // At 100: the Ultimate's 200 and the Skill's 100. Until the review the DoT that Ultimate had just applied was
      // set off at once (for 120% of the Zone's 70).
      expect(out.events.filter((e) => e.kind === "hit" && e.t === 100).map((e) => [e.effect, r6(e.amount!)])).toEqual([["a0:ultimate", 200], ["a0:turn", 100]]);
      expect(feed(out, /at once/)).toEqual(["400 Siren: 4 DoTs deal 120% at once", "700 Siren: 5 DoTs deal 120% at once"]);
      // Her DoT: 30 for 2 enemy turns from each of her attacks. At 400 the four from 100 (two), 200 and 300 are on the
      // enemy (its only turn so far was at 250): 120% × 30 = 36 each, and nothing for the Ultimate's own.
      expect(dotHits(out, 400, 36)).toHaveLength(4);
      expect(dotHits(out, 400, 36).some((e) => e.attack === ults[1].attack)).toBe(false);
      // That DoT is there all the same: it ticks at the enemy's turn at 500, and the Ultimate at 700 sets it off.
      expect(dotHits(out, 500, 30).some((e) => e.attack === ults[1].attack)).toBe(true);
      expect(dotHits(out, 700, 36).some((e) => e.attack === ults[1].attack)).toBe(true);
      expect(dotHits(out, 700, 36).some((e) => e.attack === ults[2].attack)).toBe(false);
      // An Ultimate on all enemies: the same, on each of them.
      const all = cut(siren, "of Siren's ATK to one designated enemy. If", "of Siren's ATK to all enemies. If");
      const both = play(flat([paged("Siren", all, 1, { energy: 50 })], [wall(), wall("Second")], 150));
      expect(both.events.filter((e) => e.kind === "hit").map((e) => [e.effect, e.to, r6(e.amount!)])).toEqual([["a0:ultimate", "e0", 200], ["a0:ultimate", "e1", 200], ["a0:turn", "e0", 100]]);
      expect(feed(both, /at once/)).toEqual([]);
    });

    it("with DoTs on the enemy, each is set off as its owner's under the attack that applied it", () => {
      // Poisoner (a0) attacks first at 100: a DoT of 50 for 3 turns. Siren's Ultimate at 100 sets that one off (60).
      const out = play(flat([poisoner(), paged("Siren", siren, 1, { energy: 50 })], [wall()], 760));
      const first = out.events.find((e) => e.kind === "hit" && e.effect === "a0:turn")!;
      const ults = out.events.filter((e) => e.kind === "hit" && e.effect === "a1:ultimate");
      expect(ults.map((e) => e.t)).toEqual([100, 500]);
      expect(out.events.filter((e) => e.kind === "hit" && e.t === 100).map((e) => [e.effect, r6(e.amount!), e.attack === first.attack])).toEqual([["a0:turn", 100, true], ["a1:ultimate", 200, false], ["a0:dot", 60, true], ["a1:turn", 100, false]]);
      // At 500 (before the enemy's turn): Poisoner's five (100 to 500, one tick so far of three) and Siren's five (two
      // from 100 and one from 200 with one tick of two left, and those from 300 and 400): 60 and 36 each. Not her own.
      expect(feed(out, /at once/)).toEqual(["100 Siren: 1 DoT deals 120% at once", "500 Siren: 10 DoTs deal 120% at once"]);
      expect(out.events.filter((e) => e.kind === "hit" && e.t === 500 && e.effect === "a0:dot" && r6(e.amount!) === 60)).toHaveLength(5);
      const mine = out.events.filter((e) => e.kind === "hit" && e.t === 500 && e.effect === "a1:dot" && r6(e.amount!) === 36);
      expect(mine).toHaveLength(5);
      expect(mine.some((e) => e.attack === ults[1].attack)).toBe(false);
      expect(mine.every((e) => e.from === "a1" && e.to === "e0")).toBe(true);
    });

    it("alone on a page, neither the Zone's DoT nor the DoT sized from the enemy's Max HP gives the kit a DoT", () => {
      const zone = page("off", [HUM, row("Maelstrom", "Ultimate", `Use at max Energy. ${ZONE_DOT}`)]);
      const bleed = page("off", [HUM, row("Serenade", "Talent", BLEED)]);
      // The whole page without the sentence on the states: what is left of its DoTs is those two.
      const rest = cut(siren, `${STATE} `);
      for (const info of [zone, bleed, rest]) {
        expect(profile("Siren", info).moves?.dot).toBeUndefined();
        expect(profile("Siren", info).dot).toBeUndefined();
        expect(profileSummary(profile("Siren", info)).join(" | ")).not.toMatch(/\bDoT \d/);
      }
      expect(claimsOf("Siren", zone)[ZONE_DOT]).toEqual({ status: "not-played", reason: DAMAGE_NOT_PLAYED.zoneDot });
      expect(moveSet(bleed, 1, "off", 2, "Siren").unread).toEqual([{ text: BLEED, why: ENEMY_HP_HIT }]);
      expect(recorded("Siren", bleed, "While in the Bleed state")).toEqual(["not-played", undefined]);
      // No DoT ticks, and no Ultimate sets one off.
      const out = play(flat([paged("Siren", rest, 1, { energy: 50 })], [wall()], 560));
      expect(out.events.filter((e) => e.kind === "hit" && /:dot$/.test(e.effect ?? ""))).toEqual([]);
      expect(feed(out, /at once/)).toEqual([]);
      expect(out.events.filter((e) => e.kind === "hit" && e.effect === "a0:ultimate").length).toBeGreaterThan(1);
    });
  });

  // Found with point 2: once the Bleed sized from the enemy's Max HP was no DoT of the kit, the kit reader's DoT of
  // typical size (kits.ts KIT_ACTIONS.dot) stood in for it on a page that only inflicts that state.
  it("a state whose DoT the page sizes from the enemy's HP gives the kit no DoT of typical size in its place", () => {
    const HIT = "Use during action. Deals Physical DMG equal to 100%/125%/180% of Medic's ATK to one designated enemy.";
    const INFLICT = "There is a 90%/100%/120% base chance to inflict Bleed on hit targets.";
    const BLEEDING = "While Bleeding, the enemy target takes Physical DoT equal to 8.0% of their Max HP at the start of each turn.";
    const medic = page("off", [row("Lancet", "Skill", `${HIT} ${INFLICT} ${BLEEDING} This DMG will not exceed 500%/600%/900% of Medic's ATK, lasting for 3 turn(s).`)]);
    const p = profile("Medic", medic);
    expect([p.dot, p.moves?.dot]).toEqual([undefined, undefined]);
    expect(p.moves?.turn?.map((h) => [h.raw, h.target])).toEqual([[1, "one"]]);
    expect(profileSummary(p).join(" | ")).not.toMatch(/DoT/);
    // The enemy has a turn at 250 and 500: nothing ticks on it.
    const out = play(flat([paged("Medic", medic, 1, { energy: -50 })], [fe("Wall", 1e9, { atk: 1, spd: 40 })], 560));
    expect(out.events.filter((e) => e.kind === "hit" && e.from === "a0").map((e) => [e.effect, r6(e.amount!)])).toEqual(Array(5).fill(["a0:turn", 100]));
    expect(reasons("Medic", medic, "While Bleeding")).toEqual([["not-played", ENEMY_HP_HIT]]);
    expect(recorded("Medic", medic, "There is a 90%")).toEqual(["not-played", undefined]);
    // The same sentence on a page that states no size for the state keeps the kit reader's generic DoT, as before.
    const unsized = page("off", [row("Lancet", "Skill", `${HIT} ${INFLICT}`)]);
    expect(profile("Medic", unsized).dot).toEqual({ share: 0.4, turns: 2 });
    // And one that inflicts a second state, whose DoT is not sized from the enemy's HP, keeps it for that state.
    const twoStates = page("off", [row("Lancet", "Skill", `${HIT} There is a 90%/100%/120% base chance to inflict Bleed or Burn on hit targets. ${BLEEDING}`)]);
    expect(profile("Medic", twoStates).dot).toEqual({ share: 0.4, turns: 2 });
  });

  // 3. Until the review such an amount was a hit of every Skill at 60% of its size (MOVES_ASSUMED.conditional, removed).
  it("damage for enemies in a state the fight does not keep is in no move, and the record says so", () => {
    const K = DAMAGE_PAGES.Skimmer;
    const ALREADY = "When Skimmer hits an enemy target that is already Slowed, she further deals 1 instance of Ice Additional DMG equal to 60%/75%/110% of her ATK to all Slowed enemy targets.";
    const SLOWED = "When Skimmer hits a Slowed enemy target, she deals 1 instance of Ice Additional DMG equal to 60%/75%/110% of her ATK to all Slowed enemy targets.";
    for (const s of [ALREADY, SLOWED]) {
      const info = add(K, row("Drag", "Talent", s));
      expect(profile("Skimmer", info).moves).toEqual(profile("Skimmer", K).moves);
      // The Skill as the page without the sentence plays it: 80 to both, two more of 80, and 120 on the main target.
      const out = play(flat([paged("Skimmer", info, 1, { energy: -50 })], foes(), 150));
      expect(hits(out, "a0").map(([, n]) => n)).toEqual([80, 80, 80, 80, 120]);
      expect(moveSet(info, 1, "off", 2, "Skimmer").unread).toEqual([{ text: s, why: STATE_HIT }]);
      expect(reasons("Skimmer", info, "When Skimmer hits")).toEqual([["not-played", STATE_HIT]]);
      expect(moveSet(info, 4, "off", 2, "Skimmer").moves.some((m) => m.text === s)).toBe(false);
    }
    // One sentence with an amount for all enemies and a further one for the enemies another unit has marked: the
    // first is the Skill's hit, the second is no hit, and each clause of the record has its own claim.
    const MIXED = 'Each volley deals Ice DMG equal to 70%/90%/130% of Skimmer\'s ATK to all enemies, and additionally deals Ice DMG equal to 35%/45%/65% of Skimmer\'s ATK to enemies marked by Drone with a "Beacon."';
    const salvo = page("off", [row("Salvo", "Skill", `Use during action. ${MIXED}`)]);
    expect(profile("Skimmer", salvo).moves?.turn?.map((h) => [h.raw, h.target, h.count])).toEqual([[0.7, "all", 1]]);
    expect(hits(play(flat([paged("Skimmer", salvo, 1, { energy: -50 })], foes(), 150)), "a0").map(([, n]) => n)).toEqual([70, 70]);
    expect(reasons("Skimmer", salvo, "Each volley deals")).toEqual([["partial", "Damage is compiled, but the condition, timing or target has no complete behavioral check."], ["not-played", STATE_HIT]]);
    expect(STATE_HIT).toContain("nothing stands in for it");
  });

  // 4. Until the review the hit for the points was launched as an attack of its own after every second ally attack.
  it("a part of a Follow-Up ATK is dealt by nothing when no sentence launches that Follow-Up ATK", () => {
    const FU = sentence(R, "After on-field ally characters use Ultimate"), SPEND = sentence(R, "When using the Talent's Follow-Up ATK"), ROCKET = sentence(R, "For every 2");
    const GAIN = sentence(R, "After any target in the ally squad attacks"), START = sentence(R, "When entering combat");
    const info = cut(R, `${FU} `);
    const p = profile("Rocketeer", info);
    expect(p.abilities!.map((a) => a.id)).toEqual(["zone"]);
    // Neither the move reader's Follow-Up ATK nor the kit reader's of typical size stands in.
    expect(p.moves?.followUp).toBeUndefined();
    expect(p.followUp).toBeUndefined();
    expect(profileSummary(p).join(" | ")).not.toMatch(/Follow-Up ATK/);
    expect(moveSet(info, 1, "off", 2, "Rocketeer").moves.map((m) => m.kind)).toEqual(["ultimate"]);
    const out = play(flat([caster("Caster"), paged("Rocketeer", info, 1)], foes(), 560));
    expect(out.events.filter((e) => e.kind === "hit" && /follow-up/.test(e.effect ?? ""))).toEqual([]);
    expect(out.events.filter((e) => e.kind === "hit" && e.from === "a1" && r6(e.amount!) === 11)).toEqual([]);
    expect(feed(out, /Fuse Parts/)).toEqual([]);
    // What the page does give is played as before: her Ultimate at 300 and the Zone from then on.
    expect(through(out, "a1:ultimate")).toEqual([[300, "e0", 44], [300, "e1", 44]]);
    expect(through(out, "a1:zone").slice(0, 3)).toEqual([[300, "e0", 22], [300, "e0", 22], [300, "e1", 22]]);
    // The record names the missing trigger for each sentence.
    const none = "Points are counted only for a Follow-Up ATK the page launches after an ally's Ultimate, and no sentence launches one in this position";
    const claims = claimsOf("Rocketeer", info);
    expect([ROCKET, SPEND, GAIN, START, "The Talent's Follow-Up ATK regenerates 6 Energy."].map((s) => claims[s])).toEqual([
      { status: "not-played", reason: `It is a part of the Talent's Follow-Up ATK (one more hit for the points that attack consumes). ${none}. Nothing else deals it: it is no attack of its own and no hit of another move.` },
      { status: "not-played", reason: `It is about the points the Talent's Follow-Up ATK consumes. ${none}, so no points are consumed.` },
      { status: "not-played", reason: `The points are spent on the Talent's Follow-Up ATK alone. ${none}, so they are not counted.` },
      { status: "not-played", reason: `The points are spent on the Talent's Follow-Up ATK alone. ${none}, so they are not counted.` },
      { status: "not-played", reason: "No Follow-Up ATK of this page is launched in this position, so no Energy is gained for one." },
    ]);
    expect(recorded("Rocketeer", info, "For every 2")).toEqual(["not-played", undefined]);
    // The hit for the points alone on a page: no move at all.
    const alone = page("off", [row("Parts", "Talent", ROCKET)]);
    expect(moveSet(alone, 1, "off", 2, "Rocketeer").moves).toEqual([]);
    expect(profile("Rocketeer", alone).followUp).toBeUndefined();
    // With the launching sentence and without the one that says the Follow-Up ATK consumes the points: the Follow-Up
    // ATK is launched (33 to both) and no hit is dealt for points.
    const unspent = play(flat([caster("Caster"), paged("Rocketeer", cut(R, `${SPEND} `), 1)], foes(), 150));
    expect(through(unspent, "a1:follow-up")).toEqual([[100, "e0", 33], [100, "e1", 33]]);
    expect(feed(unspent, /Fuse Parts/)).toEqual([]);
  });

  // 5. Until the review the enhanced sentence and the hit on an already marked enemy were read only beside the
  // sentence that launches the Follow-Up ATK for a Charge; without it the general reader played both on its own terms.
  it("the mark, the hit on an enemy that already has it and the enhanced Follow-Up ATK do not depend on the charged one", () => {
    const BAIT = sentence(T, 'After "Lure" is attacked'), CHARGE = sentence(T, "Trapper starts with 1 Charge"), LOWEST = sentence(T, 'When there is no "Lure"'), ALREADY = sentence(T, 'If the target is already the "Lure,"');
    const VIA_ULT = sentence(T, "Then, immediately launches 1 instance of enhanced");
    const noBait = cut(T, ` ${BAIT}`);
    const p = profile("Trapper", noBait);
    expect(p.abilities!.map((a) => a.id)).toEqual(["follow-up:enhanced"]);
    expect(p.marks).toEqual({ Lure: "lowest-hp" });
    expect(p.moves?.followUp).toBeUndefined();
    expect(p.followUp).toBeUndefined();
    // Two Strikers (a0, a1) attack the marked enemy at 100, 200, …; Trapper (a2) has 50 Energy and 30 a turn: her
    // Ultimate is at 300. The enhanced Follow-Up ATK follows that Ultimate and nothing else: until the review it was
    // launched after every fifth attack by an ally, with no Ultimate.
    const out = play(flat([plain("Striker"), plain("Second"), paged("Trapper", noBait, 1)], foes(), 560));
    expect(out.events.filter((e) => e.kind === "ultimate" && e.from === "a2").map((e) => e.t)).toEqual([300]);
    expect(through(out, "a2:follow-up:enhanced")).toEqual([[300, "e0", 90], [300, "e1", 90], [300, "e0", 60], [300, "e1", 60]]);
    // With no Energy at the start there is no Ultimate before 350, and none of it after six attacks by the Strikers.
    const late = play(flat([plain("Striker"), plain("Second"), paged("Trapper", noBait, 1, { energy: -50 })], foes(), 350));
    expect(late.events.filter((e) => e.kind === "hit" && e.from !== "a2")).toHaveLength(6);
    expect(late.events.filter((e) => e.kind === "hit" && /follow-up/.test(e.effect ?? ""))).toEqual([]);
    // The mark is given as the page says, and the Skill's further hit is dealt to the enemy that already has it.
    expect(feed(out, /becomes the "Lure"/)).toEqual(['0 Trapper: Small becomes the "Lure"']);
    expect(hits(out, "a2", "e1", "a2:turn").slice(0, 2)).toEqual([[100, 200], [100, 50]]);
    // No Charge is counted, and nothing is launched for one.
    expect(feed(out, /Charge/)).toEqual([]);
    expect(through(out, "a2:follow-up")).toEqual([]);
    const claims = claimsOf("Trapper", noBait);
    expect([claims[ALREADY].claimId, claims[LOWEST].claimId, claims[VIA_ULT].claimId]).toEqual(["mark-extra", "mark", "enhanced-follow-up"]);
    expect(claims[CHARGE]).toEqual({ status: "not-played", reason: "The Follow-Up ATK the Charge is spent on is never launched in this position, so no Charge is counted." });
    expect(claims[VIA_ULT].reason).toBe("After the Ultimate's own hits: one enhanced Follow-Up ATK as an attack of its own. NOT PLAYED: the Charge it gives, which nothing spends in this position.");

    // Without a sentence that gives the mark: the hit on an enemy that "already" has it is never dealt (until the
    // review it was a hit of every Skill), no Energy is gained and nothing is launched at a marked enemy.
    const noMark = cut(cut(T, ` ${LOWEST}`), 'Makes one designated enemy become the "Lure" and deals', "Deals");
    const q = profile("Trapper", noMark);
    expect(q.marks).toBeUndefined();
    expect(q.abilities!.map((a) => a.id)).toEqual(["follow-up:enhanced"]);
    expect(q.moves?.turn?.map((h) => [h.raw, h.target, h.ifMark])).toEqual([[2, "one", undefined]]);
    const bare = play(flat([plain("Striker"), plain("Second"), paged("Trapper", noMark, 1)], foes(), 560));
    expect(hits(bare, "a2", undefined, "a2:turn").map(([, n]) => n)).toEqual([200, 200, 200, 200, 200]);
    expect(bare.events.filter((e) => e.kind === "hit" && e.from === "a2" && r6(e.amount!) === 50)).toEqual([]);
    expect(feed(bare, /Lure|Charge/)).toEqual([]);
    expect(through(bare, "a2:follow-up")).toEqual([]);
    // 50 + 30 + 30 Energy: the Ultimate at 300, where the whole page (7 Energy per attack on the marked enemy) has it at 200.
    expect(bare.events.filter((e) => e.kind === "ultimate" && e.from === "a2").map((e) => e.t)).toEqual([300]);
    expect(claimsOf("Trapper", noMark)[ALREADY]).toEqual({ status: "not-played", reason: 'No sentence of the page that this position plays says which enemy is the "Lure", so no enemy ever has it and the hit is never dealt. It is no hit of the Skill without the mark either.' });
    expect(claimsOf("Trapper", noMark)[BAIT].status).toBe("not-played");
    expect(moveSet(noMark, 1, "off", 2, "Trapper").unread.map((u) => u.text)).toContain(ALREADY);
  });

  // 6. Until the review the whole sentence was called NOT PLAYED on a page without the Charge, while its Energy was given.
  it("the Energy for an attack on the marked enemy and the Follow-Up ATK for a Charge are two clauses, each played or not on its own", () => {
    const CHARGE = sentence(T, "Trapper starts with 1 Charge");
    const energy = 'After an On-Field character\'s attack reaches the enemy that has the "Lure", the owner gains the listed 7 Energy, whether or not a Follow-Up ATK follows. ASSUMED: a character\'s turn move or damaging Ultimate; Follow-Up ATKs, Counters, DoT and summons\' attacks are not counted.';
    // The whole page: both clauses are played. Two Strikers attack the marked enemy at 100, 200, …: 50 + 7 + 7 + 30
    // (and 4 for the Follow-Up ATK) Energy after 100, and two more attacks at 200 make the Ultimate at 200.
    const full = play(flat([plain("Striker"), plain("Second"), paged("Trapper", T, 1)], foes(), 560));
    expect(full.events.filter((e) => e.kind === "ultimate" && e.from === "a2").map((e) => e.t)).toEqual([200, 400]);
    expect(through(full, "a2:follow-up").map(([t, , n]) => [t, n])).toEqual([[100, 120], [300, 120], [300, 120], [500, 120], [500, 120]]);
    expect(reasons("Trapper", T, 'After "Lure" is attacked').map(([status]) => status)).toEqual(["partial", "partial"]);
    expect(reasons("Trapper", T, 'After "Lure" is attacked')[0][1]).toBe(energy);
    // Without the sentence on the Charge: the Energy is given all the same (50 + 14 + 30 = 94 after 100, 108 with the
    // two attacks at 200: the Ultimate at 200), and no Follow-Up ATK is launched for a Charge nobody holds.
    const noCharge = cut(T, `${CHARGE} `);
    expect(profile("Trapper", noCharge).abilities!.map((a) => a.id)).toEqual(["mark:energy", "follow-up:enhanced"]);
    const out = play(flat([plain("Striker"), plain("Second"), paged("Trapper", noCharge, 1)], foes(), 560));
    expect(out.events.filter((e) => e.kind === "ultimate" && e.from === "a2").map((e) => e.t)).toEqual([200, 400]);
    expect(through(out, "a2:follow-up")).toEqual([]);
    expect(feed(out, /Charge/)).toEqual([]);
    expect(through(out, "a2:follow-up:enhanced").map(([t]) => t)).toEqual([200, 200, 200, 200, 400, 400, 400, 400]);
    // The record: the first clause is played and has its claim, the second is not and says why.
    expect(recorded("Trapper", noCharge, 'After "Lure" is attacked')).toEqual(["partial", "mark-energy", undefined]);
    expect(reasons("Trapper", noCharge, 'After "Lure" is attacked')).toEqual([
      ["partial", energy],
      ["not-played", "The page gives no sentence on the Charge the owner starts with and may hold in this position, so the Follow-Up ATK that consumes Charge is never launched. Nothing else launches it."],
    ]);
    expect(profileSummary(profile("Trapper", noCharge)).join(" | ")).toContain('7 Energy each time an On-Field character\'s attack reaches the "Lure" (the Follow-Up ATK for Charge is not launched');
    // (Without the mark there is no Energy from it, and the Ultimate of the same squad is at 300: the test above.)
  });

  // 7. Until the review the mark and this Follow-Up ATK were read only on a page with the sentence on the record;
  // without it the general reader launched the Follow-Up ATK after any ally attack, marked enemy or not.
  it("a Follow-Up ATK after an attack on the marked enemy needs the mark, and not the record", () => {
    const RECORD = sentence(L, "Ledger will record"), HIGHEST = sentence(L, "When Ledger uses Skill or"), BY_ULT = sentence(L, "When Ledger uses her Ultimate");
    const FU = sentence(L, 'After the "Debtor" gets attacked'), PER_TURN = sentence(L, "This effect can trigger up to 2 times per turn");
    const TALLY_ONE = sentence(L, "Then, deals True DMG"), TALLY_ALL = sentence(L, "Moreover, deals Quantum DMG");
    const two = () => [dummy("Big"), dummy("Small", 5e8)];
    const noRecord = cut(L, ` ${RECORD}`);
    const p = profile("Ledger", noRecord);
    expect(p.abilities!.map((a) => a.id)).toEqual(["follow-up"]);
    expect(p.marks).toEqual({ Debtor: "highest-max-hp" });
    expect(p.record).toBeUndefined();
    // Striker (a0, a turn every 50) attacks Small, and Big has the mark: nothing is launched.
    const miss = play(flat([plain("Striker", 1), paged("Ledger", noRecord, 1, { energy: -150 })], two(), 260));
    expect(feed(miss, /becomes the "Debtor"/)).toEqual(['0 Ledger: Big becomes the "Debtor"']);
    expect(hits(miss, "a0", "e1")).toHaveLength(5);
    expect(miss.events.filter((e) => e.kind === "hit" && /follow-up/.test(e.effect ?? ""))).toEqual([]);
    // An attack that reaches Big: 50 to both after each one.
    const reach = play(flat([plain("Striker", 1, { profile: wide }), paged("Ledger", noRecord, 1, { energy: -150 })], two(), 260));
    expect(through(reach, "a1:follow-up")).toEqual([50, 100, 150, 200, 250].flatMap((t) => [[t, "e0", 50], [t, "e1", 50]]));
    // And as often between her turns as the page states: two Strikers, one enemy (see the whole page's test).
    const often = play(flat([plain("Striker", 1), plain("Second", 1), paged("Ledger", noRecord, 1, { energy: -150 })], [dummy("Wall")], 260));
    expect(through(often, "a2:follow-up")).toEqual([50, 50, 150, 150, 250, 250].map((t) => [t, "e0", 50]));
    // The record: the Follow-Up ATK is claimed; the True DMG is not played, and the ordinary amount beside it is.
    const claims = claimsOf("Ledger", noRecord);
    const noTally = "No sentence of the page says what is recorded for this position, so there is no tally and no True DMG is dealt from one.";
    expect([claims[FU].claimId, claims[PER_TURN].claimId, claims[HIGHEST].claimId]).toEqual(["mark-follow-up", "mark-follow-up", "mark"]);
    expect(claims[TALLY_ONE]).toEqual({ status: "not-played", reason: noTally });
    expect(claims[TALLY_ALL]).toEqual({ status: "partial", claimId: "compiled-damage", reason: `The listed amount to every enemy is a hit of the Ultimate, read like any other of its hits. NOT PLAYED: the True DMG beside it. ${noTally}` });
    expect(p.moves?.ult?.map((h) => [h.raw, h.target])).toEqual([[2, "one"], [1, "all"]]);
    // Her Ultimate (Energy full at her first turn) deals those two amounts and no True DMG.
    const cast = play(flat([paged("Ledger", noRecord, 1, { energy: 50 })], two(), 150));
    expect(through(cast, "a0:ultimate")).toEqual([[100, "e1", 200], [100, "e0", 100], [100, "e1", 100]]);

    // Without a sentence that gives the mark: the Follow-Up ATK is never launched, by the page's trigger or by a
    // schedule of the simulator's own, and the record says so.
    const noMark = cut(cut(L, `${HIGHEST} `), `${BY_ULT} `);
    const q = profile("Ledger", noMark);
    expect([q.abilities, q.marks, q.record, q.moves?.followUp, q.followUp]).toEqual([undefined, undefined, undefined, undefined, undefined]);
    const idle = play(flat([plain("Striker", 1, { profile: wide }), paged("Ledger", noMark, 1, { energy: -150 })], two(), 260));
    expect(idle.events.filter((e) => e.kind === "hit" && e.from === "a1").map((e) => [e.effect, r6(e.amount!)])).toEqual(Array(4).fill(["a1:turn", 100]));
    expect(feed(idle, /./)).toEqual([]);
    const none = claimsOf("Ledger", noMark);
    expect(none[FU]).toEqual({ status: "not-played", reason: 'No sentence of the page that this position plays says which enemy is the "Debtor", so no enemy ever has it: no attack reaches one and the Follow-Up ATK is never launched. It is no Follow-Up ATK on a schedule of the simulator\'s own either.' });
    expect(none[PER_TURN]).toEqual({ status: "not-played", reason: "The Follow-Up ATK it limits is never launched in this position." });
    expect(none[RECORD]).toEqual({ status: "not-played", reason: "Nothing the fight plays for this position deals damage from the record." });
    expect(none["Follow-Up ATK gains 6 Energy."]).toEqual({ status: "not-played", reason: "No Follow-Up ATK of this page is launched in this position, so no Energy is gained for one." });
    // The ordinary amount of the sentence with the True DMG is a hit of the Ultimate here too, and is claimed as one.
    expect(none[TALLY_ALL]).toMatchObject({ status: "partial", claimId: "compiled-damage" });
    expect(q.moves?.ult?.map((h) => [h.raw, h.target])).toEqual([[2, "one"], [1, "all"]]);
  });

  // The seven points as one rule, over every page of the fixture and every page with one of its sentences taken out.
  it("with any one sentence of a page missing: no fight fails, no id is used twice, and a sentence with a trigger of its own is in no move and has a claim", () => {
    let seen = 0, conditional = 0;
    for (const [name, whole] of Object.entries(DAMAGE_PAGES)) {
      const rows = whole.abilities![0].list;
      const variants: CwCharInfo[] = [whole];
      rows.forEach((r, i) => sentencesOf(r.effect).forEach((_, k, list) => {
        const effect = list.filter((__, j) => j !== k).join(" ");
        variants.push({ ...whole, abilities: [{ ...whole.abilities![0], list: rows.map((x, j) => (j === i ? { ...x, effect } : x)).filter((x) => x.effect) }] });
      }));
      for (const info of variants) {
        const label = `${name}: ${JSON.stringify(info.abilities![0].list.map((r) => r.effect.length))}`;
        const set = moveSet(info, 1, placeOf(info), info.cost, name);
        const texts = info.abilities![0].list.flatMap((r) => sentencesOf(r.effect));
        for (const s of texts.filter(conditionalHit)) {
          conditional++;
          expect(set.moves.some((m) => m.text === s), `${label}: a move of "${s.slice(0, 40)}…"`).toBe(false);
          expect(set.damage?.claims[s] ?? set.damage?.clauseClaims?.find((c) => c.text === s), `${label}: no claim for "${s.slice(0, 40)}…"`).toBeDefined();
        }
        const out = play(flat([plain("Striker"), caster("Caster"), paged(name, info, 1, { energy: 50 })], foes(), 350));
        expect(new Set(out.effects.map((e) => e.id)).size, label).toBe(out.effects.length);
        // A Follow-Up ATK that the page's own reader refuses is not replaced by the kit reader's of typical size.
        if (set.damage?.ownsFollowUp) expect(profile(name, info).followUp, label).toBeUndefined();
        seen++;
      }
    }
    // 96 pages (the fixture's own and each with one sentence out), with 124 such sentences between them. (79 and 110
    // until the fourth review added the page with two rows that each launch a Follow-Up ATK after an Ultimate; 87
    // pages until the fifth added the page that states the Energy of its Basic ATK and of its Follow-Up ATK, none of
    // whose eight sentences has a trigger of its own in this sense.)
    expect([seen, conditional]).toEqual([96, 124]);
  });
});

describe.skipIf(!process.env.CW_PACK)("on the wiki snapshot", () => {
  it("the seven pages: what each is played with, and what stays NOT PLAYED", () => {
    const pack = readPack(process.env.CW_PACK!), typ = typicalMoves(pack);
    const of = (name: string, place: "on" | "off", stars = 1) => profileOf(pack.info![name], name, stars, place, pack.info![name].cost, typ);
    const ids = (p: Profile) => (p.abilities ?? []).map((a) => a.id);
    const rec = coverageOf(pack);
    const claimed = (owner: string, place: "on" | "off", id: string) => rec.sentences.filter((x) => x.owner === owner && x.place === place && x.effects.some((e) => e.claimId === id)).length;
    // Welt, Off-Field: one more hit of 120% × 100% on one enemy.
    expect(of("Welt", "off").moves!.turn!.slice(-1)[0]).toMatchObject({ raw: 1.2, target: "one", count: 1 });
    expect(of("Welt", "off", 4).moves!.turn!.slice(-1)[0].raw).toBeCloseTo(1.2 * 2.8, 9);
    // Yunli: the owner's Follow-Up ATK in both positions; other allies Off-Field only.
    expect(of("Yunli", "on").gear).toEqual({ own: [1.2, 1.5, 2] });
    expect(of("Yunli", "off").gear).toEqual({ own: [1.2, 1.5, 2], others: [1.05, 1.1, 1.2] });
    // Hysilens, Off-Field: the burst after her Ultimate, by star.
    expect([1, 2, 3, 4].map((s) => of("Hysilens", "off", s).moves!.ultAfter)).toEqual([1.5, 1.8, 2.1, 2.4].map((share) => [{ kind: "dot-burst", share }]));
    // Tribbie: the Follow-Up ATK after an Ultimate with its rockets in both positions; the Zone Off-Field only.
    expect(ids(of("Tribbie", "on"))).toEqual(["follow-up", "points:entry", "points:attack"]);
    expect(ids(of("Tribbie", "off"))).toEqual(["follow-up", "points:entry", "points:attack", "zone"]);
    expect(of("Tribbie", "on").abilities![0].trigger.scope).toBe("others");
    expect(of("Tribbie", "off", 3).abilities![2].effects).toEqual([{ kind: "resource", name: "Rocket Components", amount: 1, max: 30 }]);
    // Ashveil, Off-Field: the "Bait", the Charge, both Follow-Up ATKs; the "Gluttony" instance is in no Ultimate.
    expect(ids(of("Ashveil", "off"))).toEqual(["charge:start", "mark:energy", "follow-up", "follow-up:enhanced"]);
    expect(of("Ashveil", "off").marks).toEqual({ Bait: "lowest-hp" });
    expect(of("Ashveil", "off").moves!.ult!.map((h) => [h.raw, h.target])).toEqual([[3, "all"]]);
    // Blade: On-Field the Ultimate with the tally; Off-Field nothing of it (no Energy cost, used at low HP).
    expect(of("Blade", "on").moves!.ult!.map((h) => [h.raw, h.target, h.plus?.raw, h.plus?.cap])).toEqual([[1.5, "one", 1.2, 0.9], [0.6, "adjacent", 0.6, 0.9]]);
    expect(of("Blade", "on").moves!.ultBefore).toEqual([{ kind: "hp-cost", share: 0.2, of: "max" }]);
    expect(of("Blade", "off").ult).toBeUndefined();
    expect(rec.sentences.filter((x) => x.owner === "Blade" && x.place === "off" && /tally of/.test(x.text)).map((x) => x.status)).toEqual(["not-played", "not-played", "not-played"]);
    // Cipher, Off-Field: the "Patron", the record and the Ultimate that releases it.
    expect(of("Cipher", "off").record).toEqual({ mark: "Patron", marked: 0.2, others: 0.1 });
    expect(of("Cipher", "off").moves!.ultPlay!.map((x) => x.kind)).toEqual(["hits", "tally", "hits", "tally"]);
    // The record: every clause above is claimed by its sentence.
    expect([claimed("Welt", "off", "skill-multiplier-extra"), claimed("Yunli", "off", "gear-threshold"), claimed("Hysilens", "off", "dot-burst"), claimed("Tribbie", "off", "zone-additional"),
      claimed("Tribbie", "on", "points-hits"), claimed("Ashveil", "off", "mark-follow-up"), claimed("Blade", "on", "hp-loss-tally"), claimed("Cipher", "off", "damage-record")]).toEqual([1, 2, 1, 1, 1, 1, 4, 6]);
    // Neither the equipment state nor the third-hit Break DMG is played. Each sentence also supplies a
    // separate approximation. Check both parts, including the original reason for the unsupported effect.
    for (const place of ["on", "off"] as const) {
      const name = "Mortenax Blade", info = pack.info![name];
      const clause = rec.sentences.find(s => s.owner === name && s.place === place && s.text.includes("most equipment"))!;
      expect(clause.effects[0]).toMatchObject({ status: "partial", claimId: "kit-approximation", reason: expect.stringContaining(DAMAGE_NOT_PLAYED.mostEquipped("Blade Quenching")) });
      expect(clause.effects[0].reason).toContain("squad DMG");
      const cut = { ...info, abilities: info.abilities!.map(g => ({ ...g, list: g.list.map(a => ({ ...a, effect: a.effect.replace(clause.text, "") })) })) };
      const bonus = (page: CwCharInfo) => kitEffect(page, name, 1, place, info.cost).squad.dmg ?? 0;
      expect(bonus(info) - bonus(cut)).toBeCloseTo((0.5 + 0.3) / 3, 12);
    }
    const rider = rec.sentences.find(s => s.owner === "Rappa" && s.text.includes("third hit"))!;
    expect(rider.place).toBe("off");
    expect(rider.effects[0]).toMatchObject({ status: "partial", claimId: "kit-approximation", reason: expect.stringContaining(DAMAGE_NOT_PLAYED.breakRider) });
    expect(rider.effects[0].reason).toContain("breaks Toughness faster");
    expect(of("Rappa", "off").breaker).toBe(2);
    const why = (owner: string, reason: string) => rec.sentences.filter((x) => x.owner === owner && x.status === "not-played" && x.effects.some((e) => e.reason === reason)).map((x) => x.place);
    expect(why("Castorice", DAMAGE_NOT_PLAYED.jointAttack)).toEqual(["on"]);
    // Tribbie's Follow-Up ATK kept for enemies that arrive later: NOT PLAYED in both positions (no invented page holds the sentence).
    expect(why("Tribbie", "A Follow-Up ATK that finds no enemy standing is not launched and is not kept for the next wave: the fight has no launch that waits for a target.")).toEqual(["on", "off"]);
    // Acheron: the typical kit, with the reason, and the fight the reason describes. Her card lists 9, which is no
    // Energy cost: with 400 Energy held she makes four generic attacks in 450 of Action Value and casts no Ultimate.
    const acheron = typicalKitReason(pack.info!.Acheron, "Acheron", 1, "on", pack.info!.Acheron.cost)!;
    expect(acheron.kind).toBe("changes");
    expect(acheron.text).toContain("Each turn is one generic hit on the weakest enemy. No Ultimate is cast: the card lists 9, which is not an Energy cost");
    expect(acheron.text).not.toMatch(/typical ones|median of the pages/);
    expect([of("Acheron", "on").moves, of("Acheron", "on").abilities, of("Acheron", "on").ult]).toEqual([undefined, undefined, undefined]);
    const lone = play(flat([fa("Acheron", 100, 0, { cost: pack.info!.Acheron.cost, place: "on", maxHp: 1e9, brk: -1, profile: of("Acheron", "on"), energy: 400 })], [dummy("Big"), dummy("Small", 5e8)], 450));
    expect(lone.events.filter((e) => e.kind === "hit" && e.from === "a0").map((e) => [e.t, e.to, e.effect, r6(e.amount!)])).toEqual([100, 200, 300, 400].map((t) => [t, "e1", "a0:turn", 100]));
    expect(lone.events.filter((e) => e.kind === "ultimate")).toEqual([]);
    // The clauses that mark an enemy and activate a Zone are claimed beside the damage of their sentences.
    const clausesOf = (owner: string, start: string) => rec.sentences.filter((x) => x.owner === owner && x.place === "off" && x.text.startsWith(start)).map((x) => x.effects.map((e) => [e.status, e.claimId]));
    expect(clausesOf("Ashveil", "Makes one designated enemy become the")).toEqual([[["partial", "mark"], ["partial", "compiled-damage"]]]);
    expect(clausesOf("Tribbie", "Activates a Zone")).toEqual([[["partial", "zone-activation"], ["partial", "compiled-damage"]]]);
    // Four stars: a page that lists three values has its last one used, and its claims say so; a page that lists four
    // (Welt, Off-Field) has its own fourth value and no such note.
    const at4 = coverageOf(pack, 4).sentences;
    const noted = (owner: string, place: "on" | "off", from = at4) => from.filter((x) => x.owner === owner && x.place === place && x.effects.some((e) => /ASSUMED at 4 stars/.test(e.reason))).length;
    expect([noted("Tribbie", "off"), noted("Ashveil", "off"), noted("Cipher", "off"), noted("Blade", "on"), noted("Hysilens", "off"), noted("Welt", "off")].map((n) => n > 0)).toEqual([true, true, true, true, false, false]);
    expect(["Tribbie", "Ashveil", "Cipher", "Blade", "Welt"].map((o) => noted(o, "off", rec.sentences) + noted(o, "on", rec.sentences))).toEqual([0, 0, 0, 0, 0]);
    expect(of("Tribbie", "off", 4).abilities!.find((a) => a.id === "follow-up")!.effects.flatMap((x) => (x.kind === "hits" ? x.hits.map((h) => h.fourthSource) : []))).toEqual(["ASSUMED third star", "ASSUMED third star"]);
    expect(of("Welt", "off", 4).moves!.turn!.slice(-1)[0].fourthSource).toBe("page");
    // No reason of the record shows the code of a placeholder, and Blade's Off-Field one shows the page's threshold.
    expect([...rec.sentences, ...at4].flatMap((x) => x.effects).filter((e) => e.reason.includes("${"))).toEqual([]);
    expect(rec.sentences.filter((x) => x.owner === "Blade" && x.place === "off" && /tally of/.test(x.text)).every((x) => x.effects.every((e) => /when HP falls below \d+% of Max HP/.test(e.reason)))).toBe(true);
    // Every roster view still assembles and fights: no ability id is defined twice, at any star.
    for (const c of pack.characters) for (const place of ["on", "off"] as const) for (const stars of [1, 4]) {
      const p = profileOf(pack.info?.[c.name], c.name, stars, place, c.cost, typ);
      expect(() => play(flat([fa(c.name, 100, 0, { cost: c.cost, place, maxHp: 1e9, profile: p, energy: 400 }), plain("Mate", 0, { profile: { ult: { cost: 100, aoe: false } }, energy: 400 })], [dummy("Wall"), dummy("Other", 5e8)], 250)), `${c.name} ${place} ${stars}★`).not.toThrow();
    }
  }, 60_000);

  // Third review, on the pages themselves. No sentence of a page is written out: each is found by a few of its words.
  it("third review: no DoT from a Zone or from the enemy's HP, no hit for enemies in a state, and a page with a sentence missing still fights", () => {
    const pack = readPack(process.env.CW_PACK!), typ = typicalMoves(pack);
    const of = (name: string, place: "on" | "off", stars = 1) => profileOf(pack.info![name], name, stars, place, pack.info![name].cost, typ);
    const rec = coverageOf(pack);
    const said = (owner: string, place: "on" | "off", about: RegExp) => rec.sentences.filter((x) => x.owner === owner && x.place === place && about.test(x.text)).map((x) => x.effects.map((e) => [e.status, e.reason]));
    const turnOf = (name: string, place: "on" | "off") => of(name, place).moves!.turn!.map((h) => [r6(h.raw), h.target, h.count]);
    // Hysilens: the DoT her Talent states for three of the four states, in both positions. Until the review the
    // Zone's DoT was the kit's (Off-Field), and the Bleed's share of the enemy's Max HP was read as a share of her own.
    expect([of("Hysilens", "on").moves?.dot, of("Hysilens", "off").moves?.dot]).toEqual([{ mult: 0.25, turns: 2 }, { mult: 0.25, turns: 2 }]);
    expect([of("Hysilens", "on").dot, of("Hysilens", "off").dot]).toEqual([undefined, undefined]);
    expect(said("Hysilens", "off", /within the Zone/)).toEqual([[["not-played", DAMAGE_NOT_PLAYED.zoneDot]]]);
    expect([said("Hysilens", "on", /Bleed state/), said("Hysilens", "off", /Bleed state/)]).toEqual(Array(2).fill([[["not-played", ENEMY_HP_HIT]]]));
    // Off-Field with her Energy full: the first Ultimate, at 62.5, finds no DoT and sets off nothing; the second, at
    // 125, sets off the two her attacks at 62.5 applied, and not its own.
    const solo = play(flat([fa("Hysilens", 100, 0, { cost: pack.info!.Hysilens.cost, place: "off", maxHp: 1e9, brk: -1, profile: of("Hysilens", "off"), energy: 400 })], [fe("Wall", 1e9, { atk: 1, spd: 40 })], 130));
    expect(solo.events.filter((e) => e.kind === "hit" && e.t === 62.5).map((e) => e.effect)).toEqual(["a0:ultimate", "a0:turn"]);
    expect(feed(solo, /at once/)).toEqual(["125 Hysilens: 2 DoTs deal 150% at once"]);
    const second = solo.events.filter((e) => e.kind === "hit" && e.effect === "a0:ultimate")[1];
    expect(solo.events.filter((e) => e.kind === "hit" && e.effect === "a0:dot" && e.t === 125).some((e) => e.attack === second.attack)).toBe(false);
    // Welt: the amount for Slowed enemies is in no turn move, in either position.
    expect([turnOf("Welt", "on"), turnOf("Welt", "off")]).toEqual([[[0.72, "all", 1], [0.72, "random", 4]], [[1, "all", 1], [1, "random", 4], [1.2, "one", 1]]]);
    expect([said("Welt", "on", /Slowed enemy targets/), said("Welt", "off", /Slowed enemy targets/)]).toEqual(Array(2).fill([[["not-played", STATE_HIT]]]));
    // Clara: the amount for all enemies is the Skill's hit; the one for marked enemies is not, and its clause says so.
    expect([turnOf("Clara", "on"), turnOf("Clara", "off")]).toEqual([[[0.8, "all", 1]], [[1.6, "all", 1]]]);
    for (const place of ["on", "off"] as const) expect(said("Clara", place, /marked (?:by|with)/).map((c) => [c[0][0], c[1]])).toEqual([["partial", ["not-played", STATE_HIT]]]);
    // Natasha: her Bleed is sized from the enemy's Max HP. No DoT of the page, and none of typical size for it.
    expect([of("Natasha", "off").dot, of("Natasha", "off").moves?.dot, of("Natasha", "on").dot]).toEqual([undefined, undefined, undefined]);
    expect(said("Natasha", "off", /of their Max HP/)).toEqual([[["not-played", ENEMY_HP_HIT]]]);
    // Every sentence of the roster with a trigger, state or price of its own, and every amount the fight cannot size.
    expect(rec.sentences.filter((x) => conditionalHit(x.text)).map((x) => [x.owner, x.place, x.status])).toEqual([
      ["Hysilens", "off", "not-played"], ["Cipher", "off", "partial"], ["Tribbie", "on", "partial"], ["Tribbie", "on", "partial"], ["Tribbie", "off", "partial"], ["Tribbie", "off", "partial"], ["Tribbie", "off", "partial"],
      ["Ashveil", "off", "partial"], ["Ashveil", "off", "not-played"], ["Ashveil", "off", "partial"], ["Ashveil", "off", "partial"],
    ]);
    // "uncounted": the amounts the fourth review added, which hang on stacks, a draw or a designation no fight counts
    // (the test after this one).
    expect(rec.sentences.filter((x) => unplayableHit(x.text)).map((x) => [x.owner, x.place, uncountedHit(x.text) ? "uncounted" : unplayableHit(x.text) === ENEMY_HP_HIT ? "enemy HP" : "state"])).toEqual([
      ["Anaxa", "on", "uncounted"], ["Welt", "on", "state"], ["Welt", "off", "state"], ["Hysilens", "on", "enemy HP"], ["Hysilens", "off", "enemy HP"], ["Natasha", "off", "enemy HP"], ["Jingliu", "off", "uncounted"],
      ["Aventurine", "on", "uncounted"], ["Aventurine", "off", "uncounted"], ["Serval", "on", "uncounted"], ["Serval", "on", "uncounted"], ["Clara", "on", "state"], ["Clara", "off", "state"], ["Jade", "off", "uncounted"],
    ]);
    // Each of those pages with any one sentence taken out: it still assembles and fights, no id is used twice, a
    // sentence with a trigger of its own is in no move and has a claim, and no Follow-Up ATK of typical size stands
    // in for one the page's own reader refuses.
    let seen = 0;
    for (const name of ["Tribbie", "Ashveil", "Cipher", "Hysilens", "Welt", "Clara", "Natasha", "Blade", "Yunli"]) {
      const whole = pack.info![name];
      whole.abilities!.forEach((g, gi) => g.list.forEach((r, ri) => sentencesOf(r.effect).forEach((_, k, list) => {
        const effect = list.filter((__, j) => j !== k).join(" ");
        const info: CwCharInfo = { ...whole, abilities: whole.abilities!.map((x, i) => (i !== gi ? x : { ...x, list: x.list.map((y, j) => (j === ri ? { ...y, effect } : y)).filter((y) => y.effect) })) };
        for (const place of ["on", "off"] as const) {
          const label = `${name} ${place}, without sentence ${k + 1} of "${r.name}" (${g.group})`;
          const set = moveSet(info, 1, place, whole.cost, name), p = profileOf(info, name, 1, place, whole.cost, typ);
          for (const s of info.abilities!.flatMap((x) => x.list).flatMap((y) => sentencesOf(y.effect)).filter(conditionalHit)) expect(set.moves.some((m) => m.text === s), label).toBe(false);
          if (set.damage?.ownsFollowUp) expect(p.followUp, label).toBeUndefined();
          const out = play(flat([plain("Striker"), plain("Caster", 0, { profile: { ult: { cost: 100, aoe: false } }, energy: 50 }), fa(name, 100, 0, { cost: whole.cost, place, maxHp: 1e9, brk: -1, profile: p, energy: 400 })], [dummy("Big"), dummy("Small", 9e8)], 250));
          expect(new Set(out.effects.map((e) => e.id)).size, label).toBe(out.effects.length);
          seen++;
        }
      })));
    }
    expect(seen).toBeGreaterThan(200);
  }, 60_000);

  // Fourth review, on the pages themselves. No sentence of a page is written out: each is found by a few of its words.
  it("fourth review: an amount that hangs on stacks, a draw or a designation is in no move and no DoT, and a Follow-Up ATK gives the page's Energy", () => {
    const pack = readPack(process.env.CW_PACK!), typ = typicalMoves(pack);
    const of = (name: string, place: "on" | "off", stars = 1) => profileOf(pack.info![name], name, stars, place, pack.info![name].cost, typ);
    const rec = coverageOf(pack);
    /** Per sentence found: its status, and for each of its effects whether the reason is the one `uncountedHit` gives. */
    const said = (owner: string, place: "on" | "off", about: RegExp) => rec.sentences.filter((x) => x.owner === owner && x.place === place && about.test(x.text)).map((x) => [x.status, ...x.effects.map((e) => e.reason === uncountedHit(x.text))]);
    const turnOf = (name: string, place: "on" | "off") => of(name, place).moves!.turn!.map((h) => [r6(h.raw), h.target, h.count]);
    const three = () => [fe("Wall", 1e9, { atk: 1, spd: 40 }), fe("Second", 9e8, { atk: 1, spd: 40 }), fe("Third", 9.5e8, { atk: 1, spd: 40 })];
    const lone = (name: string, place: "on" | "off", limit: number) => play(flat([fa(name, 100, 0, { cost: pack.info![name].cost, place, maxHp: 1e9, brk: -1, profile: of(name, place) })], three(), limit));
    // Jingliu, Off-Field: the Skill's two amounts of her Max HP and nothing else. Until the review every attack also
    // dealt the amount the page gives only to an attack that brings her stacks to 0: 220 more to each enemy it reached.
    expect(turnOf("Jingliu", "off")).toEqual([[3, "one", 1], [1.5, "adjacent", 1]]);
    expect(through(lone("Jingliu", "off", 70), "a0:turn")).toEqual([[62.5, "e1", 660], [62.5, "e0", 330], [62.5, "e2", 330]]);
    expect(said("Jingliu", "off", /reduces .+ to 0, additionally deals/)).toEqual([["not-played", true]]);
    // Serval: the DoT the page states for Shock, for the 2 turns the reader gives a DoT. Until the review the kit's DoT
    // was the amount of the hits counted from her stacks, for the 3 turns of the state those hits inflict: 520 at
    // the first enemy turn. Her turns at 100 and 200; the enemies' at 250: one tick of 416 from each of her attacks.
    expect([of("Serval", "on").moves?.dot, of("Serval", "on").dot, of("Serval", "on").ramp]).toEqual([{ mult: 4.16, turns: MOVES_ASSUMED.dotTurns }, undefined, undefined]);
    expect(lone("Serval", "on", 260).events.filter((e) => e.kind === "hit" && e.from === "a0").map((e) => [e.t, e.effect, e.to, r6(e.amount!)])).toEqual([
      [100, "a0:turn", "e1", 240], [100, "a0:turn", "e0", 120], [100, "a0:turn", "e2", 120], [200, "a0:turn", "e1", 240], [200, "a0:turn", "e0", 120], [200, "a0:turn", "e2", 120], [250, "a0:dot", "e1", 416], [250, "a0:dot", "e1", 416],
    ]);
    expect([said("Serval", "on", /a number of times equal to the number of/), said("Serval", "on", /each stack causes the enemy target to take/)]).toEqual([[["not-played", true]], [["not-played", true]]]);
    // Anaxa: the one amount of his page is dealt for every so many stacks. Nothing of the page is a number of the
    // fight now, and his card says that he fights with a kit of typical size.
    expect(of("Anaxa", "on").moves).toBeUndefined();
    expect(typicalKitReason(pack.info!.Anaxa, "Anaxa", 1, "on", pack.info!.Anaxa.cost)?.kind).toBe("missing");
    expect(said("Anaxa", "on", /^For every \d+ stack/)).toEqual([["not-played", true]]);
    // Aventurine: the typical attack alone in both positions. Until the review a share of the amount behind the draw
    // rode on every turn.
    expect([turnOf("Aventurine", "on"), turnOf("Aventurine", "off")]).toEqual(Array(2).fill([[r6(typ.turn[0]), "one", 1]]));
    expect([said("Aventurine", "on", /chance to (?:directly )?trigger/), said("Aventurine", "off", /chance to (?:directly )?trigger/)]).toEqual(Array(2).fill([["not-played", true]]));
    // Jade: the Additional DMG after the attacks of the character she designates was her own turn move on every enemy.
    // Her turn is her Basic ATK's two amounts now.
    expect(turnOf("Jade", "off")).toEqual([[3.2, "one", 1], [1.6, "adjacent", 1]]);
    expect(said("Jade", "off", /attacks, deals \d+ instance/)).toEqual([["not-played", true, true]]);
    // Every such sentence of the roster: in no move of its page, and NOT PLAYED in the record with every effect.
    const uncounted = rec.sentences.filter((x) => uncountedHit(x.text));
    expect(uncounted).toHaveLength(7);
    for (const x of uncounted) {
      expect(moveSet(pack.info![x.owner], 1, x.place as "on" | "off", pack.info![x.owner].cost, x.owner).moves.some((m) => m.text === x.text), x.owner).toBe(false);
      expect([x.status, ...new Set(x.effects.map((e) => e.status))], x.owner).toEqual(["not-played", "not-played"]);
    }
    // The Energy a page gives for a Follow-Up ATK, on the pages whose Follow-Up ATK the move reader launches: an effect
    // of the ability, and claimed by its sentence. Until the review only the typed reader's Follow-Up ATKs gave it.
    const energyOf = (name: string) => [of(name, "off").moves?.followUp?.energy, compileAbilities(of(name, "off"), { ultMult: 1 }).filter((a) => a.path === "follow-up").map((a) => a.effects.map((e) => (e.kind === "energy" ? `${e.amount} to ${e.to}` : e.kind))),
      rec.sentences.filter((x) => x.owner === name && x.place === "off" && x.effects.some((e) => e.claimId === "follow-up-energy")).length];
    expect(["The Dahlia", "Aventurine", "Jade"].map(energyOf)).toEqual([[30, [["hits", "30 to self"]], 1], [10, [["hits", "10 to self"]], 1], [30, [["hits", "30 to self"]], 1]]);
    // The pages of the typed reader are as they were: one Follow-Up ATK after an Ultimate, with its points.
    expect((of("Tribbie", "off").abilities ?? []).map((a) => [a.id, a.caps, a.spends]).filter((a) => String(a[0]).startsWith("follow-up"))).toEqual([["follow-up", { perActor: 1 }, "Rocket Components"]]);
  });

  // Fifth review, on the pages themselves. No sentence of a page is written out: each is found by a few of its words.
  it("fifth review: the Energy a page states for its Basic ATK or its Skill is the turn's, wherever its sentence stands, beside the Energy of its Follow-Up ATK", () => {
    const pack = readPack(process.env.CW_PACK!), typ = typicalMoves(pack);
    const kit = (info: CwCharInfo, name: string) => profileOf(info, name, 1, "off", info.cost, typ);
    const rec = coverageOf(pack);
    const claim = (owner: string, about: RegExp) => rec.sentences.filter((x) => x.owner === owner && x.place === "off" && about.test(x.text)).map((x) => [x.status, ...x.effects.map((e) => e.claimId)]);
    // Jade's page states her Follow-Up ATK's Energy and then her Basic ATK's in her Ultimate's row. The word "Basic"
    // of the second begins before the 60th character of the row and ends after it: the window the old reader looked
    // through cut it, so her Basic ATK gave the generic 30.
    const J = pack.info!.Jade;
    const ultRow = J.abilities!.flatMap((g) => g.list).find((r) => /Ultimate/.test(r.types.join(" ")) && /Basic ATK regenerates/.test(r.effect))!;
    const [fu, basic] = [/^Follow-Up ATK regenerates \d+ Energy\.$/, /^Basic ATK regenerates \d+ Energy\.$/].map((re) => sentencesOf(ultRow.effect).find((s) => re.test(s))!);
    expect(ultRow.effect.indexOf(fu)).toBeLessThan(ultRow.effect.indexOf(basic));
    expect([ultRow.effect.indexOf(basic) < 60, ultRow.effect.indexOf(basic) + "Basic".length > 60]).toEqual([true, true]);
    const edit = (f: (s: string) => string): CwCharInfo => ({ ...J, abilities: J.abilities!.map((g) => ({ ...g, list: g.list.map((r) => ({ ...r, effect: f(r.effect) })) })) });
    const swapped = edit((s) => s.replace(`${fu} ${basic}`, `${basic} ${fu}`)), noBasic = edit((s) => s.replace(` ${basic}`, "")), noFu = edit((s) => s.replace(` ${fu}`, ""));
    for (const x of [swapped, noBasic, noFu]) expect(JSON.stringify(x)).not.toBe(JSON.stringify(J));
    // 20 for each Basic ATK and 30 for each Follow-Up ATK, in either order of the two sentences; each alone without the other.
    expect([J, swapped, noBasic, noFu].map((info) => [kit(info, "Jade").energyPerAction, kit(info, "Jade").moves?.followUp?.energy])).toEqual([[20, 30], [20, 30], [undefined, 30], [20, undefined]]);
    expect([claim("Jade", /^Basic ATK regenerates/), claim("Jade", /^Follow-Up ATK regenerates/)]).toEqual([[["partial", "energy-action"]], [["partial", "follow-up-energy"]]]);
    // In a flat fight: she acts at 160% SPD (a turn every 62.5), her Ultimate costs 140 and she starts with 70.
    // 20 a turn is 150 after her fourth turn at 250: the Ultimate opens her fifth, at 312.5. (30 a turn was 160 after
    // her third: the Ultimate at 250 that the review found.) Her Follow-Up ATK comes with every eighth attack of the
    // other character (the reading of her Charge, not changed here).
    const cast = (info: CwCharInfo, spd: number) => play(flat([plain("Striker", spd), fa("Jade", 100, 0, { cost: info.cost, stars: 1, place: "off", maxHp: 1e9, brk: -1, profile: kit(info, "Jade") })], [dummy("Wall")], 760));
    const ults = (out: FightOut) => out.events.filter((e) => e.kind === "ultimate").map((e) => e.t);
    // Beside a character who attacks every 100, no Follow-Up ATK comes before 800: 10 left after the Ultimate and
    // seven turns of 20 are 150 after her turn at 687.5, and the second Ultimate opens the one at 750.
    expect([ults(cast(J, 0)), hits(cast(J, 0), "a1", undefined, "a1:follow-up")]).toEqual([[312.5, 750], []]);
    // Beside one who attacks every 50, his eighth attack at 400 launches it, and it gives 30: 10 + 2 × 20 + 30 + 3 × 20
    // is 140 after her turn at 562.5, and the second Ultimate opens the one at 625.
    expect([ults(cast(J, 1)), hits(cast(J, 1), "a1", undefined, "a1:follow-up").map(([t]) => t)]).toEqual([[312.5, 625], [400]]);
    expect(ults(cast(swapped, 1))).toEqual([312.5, 625]);
    // Without the Follow-Up ATK's sentence its launch gives nothing (750 again); without the Basic ATK's, the generic
    // 30 a turn: 160 after her third turn, then 20 + 3 × 30 + 30 after the one at 375, then 10 + 5 × 30 after 687.5.
    expect([ults(cast(noFu, 1)), ults(cast(noBasic, 1))]).toEqual([[312.5, 750], [250, 437.5, 750]]);
    // The three other pages whose sentence was not read. Aventurine's Skill sentence stands behind his Follow-Up
    // ATK's in the same way (his 30 is what the generic gain happens to be). Yao Guang's names her Basic ATKs in the
    // plural, and Natasha's puts the amount first: neither wording was read at all.
    expect(["Aventurine", "Yao Guang", "Natasha"].map((name) => kit(pack.info![name], name).energyPerAction)).toEqual([30, 20, 30]);
    expect([claim("Aventurine", /^Skill regenerates \d+ Energy/), claim("Yao Guang", /^Basic ATKs regenerate \d+ Energy/), claim("Natasha", /^Regenerates \d+ Energy after using Basic ATK/)]).toEqual(Array(3).fill([["partial", "energy-action"]]));
    // Yao Guang starts with 90 of 180 and acts at 160% SPD: 20 a turn is 190 after her fifth turn at 312.5, so her
    // Ultimate opens the sixth, at 375. (With the generic 30 it opened the fourth, at 250.)
    const yao = play(flat([plain("Striker", 1), fa("Yao Guang", 100, 0, { cost: pack.info!["Yao Guang"].cost, stars: 1, place: "off", maxHp: 1e9, brk: -1, profile: kit(pack.info!["Yao Guang"], "Yao Guang") })], [dummy("Wall")], 400));
    expect(ults(yao)).toEqual([375]);
    // Every page that states such a gain states it for the move its turn is: none is left on the generic gain beside
    // a sentence of its own, and none states a gain for both moves.
    let stating = 0;
    for (const c of pack.characters) for (const place of ["on", "off"] as const) {
      const info = pack.info![c.name];
      if (!info) continue;
      const m = moveSet(info, 1, place, info.cost, c.name);
      if (!m.energyStated) continue;
      stating++;
      expect(Object.keys(m.energyStated), `${c.name} ${place}`).toHaveLength(1);
      expect(m.energy, `${c.name} ${place}`).toBe(m.turnKind ? m.energyStated[m.turnKind] : m.energyStated.skill ?? m.energyStated.basic);
      expect(m.energy, `${c.name} ${place}`).toBeGreaterThan(0);
    }
    expect(stating).toBeGreaterThan(15);
  });

  // The invented pages of this task (DAMAGE_PAGES, the pages the tests above and the seeded record fight on) are the
  // fixture's own: held against the snapshot, a sentence differs from every sentence of every page in a stated number,
  // or in its wording beyond the names (the rule and the measure of cw-fight-team-effects.test.ts: the same numbers and
  // four words in five shared in order are the same sentence). Sentences the repository had before this task are not
  // judged. No sentence of a page is written out here: the ones expected below are the fixture's.
  it("no invented sentence of the damage pages is a page's sentence under other names", () => {
    const pack = readPack(process.env.CW_PACK!);
    const of = (info: Record<string, CwCharInfo>) => Object.values(info).flatMap((c) => (c.abilities ?? []).flatMap((g) => g.list.flatMap((r) => sentencesOf(r.effect))));
    const numbers = (s: string) => (s.match(/\d[\d.,/%]*/g) ?? []).map((n) => n.replace(/[.,]+$/, "")).join(" ");
    const words = (s: string) => (s.toLowerCase().match(/\d[\d.,/%]*|[a-z]+/g) ?? []).map((w) => (/^\d/.test(w) ? "#" : w));
    const alike = (a: string[], b: string[]) => {
      let row = new Array<number>(b.length + 1).fill(0);
      for (const x of a) { const next = [0]; b.forEach((y, j) => next.push(x === y ? row[j] + 1 : Math.max(row[j + 1], next[j]))); row = next; }
      return (2 * row[b.length]) / (a.length + b.length);
    };
    const same = (a: string, b: string) => numbers(a) === numbers(b) && alike(words(a), words(b)) >= 0.8;
    const real = of(pack.info!), had = of(STAGE2_PACK.info!);
    const mine = [...new Set(of(DAMAGE_PAGES))].filter((s) => s.split(" ").length >= 5);
    expect(mine.length).toBeGreaterThan(40);
    expect(mine.filter((s) => !had.some((h) => same(s, h)) && real.some((r) => same(s, r))).sort()).toEqual([
      // The ones the reader leaves no room in. fight/damageAbilities.ts reads each as a whole sentence, and none states
      // a number at all: there is none of the fixture's own to give it. Seven have an invented owner or state. Three
      // have none to invent and use a wording of the form that no page has ("her Ultimate", "their Ultimate", no
      // "And"). Six were in the repository's documents before this task in their page's own words (the two "most
      // recent" sentences, the three that say who gets the mark, and "Overflow DMG will not be recorded.").
      // Without them the mark, the record and the points could only be tested with the snapshot.
      // The two sentences that limit a Follow-Up ATK ("up to N time(s) per character", "up to N time(s) per turn")
      // were in this list until the second review, with the page's own 1: they state a number, the reader takes
      // whatever number they state, and the fixture now gives them its own (2), which the tests above play.
      "After using her Ultimate, resets the recorded value to 0.",
      "Overflow DMG will not be recorded.",
      'The "Debtor" state only takes effect on the most recent target.',
      'The "Lure" state only takes effect on the most recently applied target.',
      "This True DMG is distributed evenly among all targets of this ability.",
      "This value will be reset and re-accumulated after their Ultimate has been used.",
      'When Ledger uses Skill or when there are no enemy targets in the "Debtor" state on the field, Ledger immediately causes one enemy target with the highest Max HP on the field to become the "Debtor."',
      'When Ledger uses her Ultimate, she causes the primary target of her Ultimate to become "Debtor."',
      'When there is no "Lure" on the field, Trapper immediately makes the enemy target with the lowest HP on the field become the "Lure."',
      `When using the Talent's Follow-Up ATK, consumes all "Fuse Parts."`,
    ]);
    // None of the ten states a number (the "0" of the reset is the record's empty value, not an amount of the page's),
    // and every other sentence of the pages has a number no page gives it.
    const like = mine.filter((s) => real.some((r) => same(s, r)));
    expect(like.filter((s) => /\d/.test(s.replace("resets the recorded value to 0", "")))).toEqual([]);
    // The check finds a page's own sentence under another name, and does not once a number is changed.
    for (const owner of ["Tribbie", "Cipher", "Blade"]) {
      const named = of({ [owner]: pack.info![owner] }).filter((s) => s.includes(owner) && /\d/.test(s) && s.split(" ").length >= 8);
      expect(named.length, owner).toBeGreaterThan(2);
      for (const s of named) {
        const renamed = s.split(owner).join("Somebody");
        expect(real.some((r) => same(renamed, r)), owner).toBe(true);
        expect(same(renamed.replace(/\d+/, (n) => String(Number(n) + 1)), s), owner).toBe(false);
      }
    }
  });

  it("Astropolis Merchant Guild: the same Lucky Strike Rate and Lucky Strike DMG, 2% per star of its characters, doubled from level 3; nothing for the squad", () => {
    const pack = readPack(process.env.CW_PACK!), bond = pack.bonds.find((b) => b.name === "Astropolis Merchant Guild")!;
    expect(bond.levels.map((l) => l.count)).toEqual([1, 2, 3, 4, 5, 6]);
    for (const level of bond.levels) {
      const placed = bond.members.slice(0, level.count).map((name, i) => ({ uid: i + 1, name, cost: 2, stars: (i % 3) + 1, items: [], place: "on" as const, base: 100 }));
      const fx = bondEffect(pack, { bond, count: level.count, active: level, next: null, tier: level.tier }, { placed, nodes: 1, isBasic: () => false, boss: false, storeLevel: 3 });
      const want = 0.02 * placed.reduce((n, u) => n + u.stars, 0) * (level.count >= 3 ? 2 : 1);
      expect(Object.keys(fx.members).sort(), `level ${level.count}`).toEqual(["lucky", "luckyDmg"]);
      expect(fx.members.lucky, `level ${level.count}`).toBeCloseTo(want, 9);
      expect(fx.members.luckyDmg, `level ${level.count}`).toBeCloseTo(want, 9);
      expect(fx.squad, `level ${level.count}`).toEqual({});
      expect(fx.summons).toEqual([]);
    }
  });
});

describe("every row that launches a Follow-Up ATK is read on its own, and an amount that hangs on a count is counted or not dealt (fourth review)", () => {
  const cut = (info: CwCharInfo, from: string, to = ""): CwCharInfo => { const out = { ...info, abilities: info.abilities!.map((g) => ({ ...g, list: g.list.map((r) => ({ ...r, effect: r.effect.replace(from, to) })) })) }; expect(JSON.stringify(out), from).not.toBe(JSON.stringify(info)); return out; };
  const add = (info: CwCharInfo, ...rows: CwAbility[]): CwCharInfo => ({ ...info, abilities: info.abilities!.map((g) => ({ ...g, list: [...g.list, ...rows] })) });
  const sentence = (info: CwCharInfo, start: string) => { const s = info.abilities![0].list.flatMap((r) => sentencesOf(r.effect)).filter((x) => x.startsWith(start)); expect(s, start).toHaveLength(1); return s[0]; };
  const reasons = (name: string, info: CwCharInfo, start: string) => { const s = coverageOf(packOf({ [name]: info })).sentences.filter((x) => x.text.startsWith(start)); expect(s, start).toHaveLength(1); return s[0].effects.map((e) => [e.status, e.reason]); };
  const caster = (name: string, extra: Partial<FighterIn> = {}) => plain(name, 0, { profile: { ult: { cost: 100, aoe: false } }, energy: 50, ...extra });
  const foes = () => [dummy("Big"), dummy("Small", 9e8)];
  const times = (out: FightOut, effect: string) => [...new Set(through(out, effect).map(([t]) => t))];
  const fus = (info: CwCharInfo) => profile("Rocketeer", info).abilities!.filter((a) => a.path === "follow-up").map((a) => [a.id, a.source, a.trigger.on, a.caps, a.spends]);
  const R = DAMAGE_PAGES.Rocketeer;
  // A second row of the same form with its own amount and its own limit. Every name and number is invented.
  const VOLLEY = "After on-field ally characters use Ultimate, Rocketeer launches Follow-Up ATK, dealing Quantum DMG equal to 8.0%/10.0%/14.0% of Rocketeer's Max HP to all enemies.";
  const BARRAGE = `${VOLLEY} This effect triggers up to 3 time(s) per character.`;
  const two = add(R, row("Barrage", "Talent", BARRAGE));

  // 1. Until the review only the first such sentence of a page was read: the second row launched nothing, and the
  // record called its sentence unrecognised.
  it("two rows that each launch a Follow-Up ATK after an ally's Ultimate are two abilities, each with its own amount, limit and effect", () => {
    // The points stay with the row whose own sentence gives them (its reset "…and gains 5 "Fuse Parts"").
    expect(fus(two)).toEqual([
      ["follow-up", "Follow-Up ATK", "ally-ultimate", { perActor: 2 }, "Fuse Parts"],
      ["follow-up:2", "Follow-Up ATK: Barrage", "ally-ultimate", { perActor: 3, perActorKept: true }, undefined],
    ]);
    expect(profile("Rocketeer", two).abilities!.map((a) => a.id)).toEqual(["follow-up", "points:entry", "points:attack", "follow-up:2", "zone"]);
    // Caster holds 400 Energy: Ultimates at 100, 200, 300 and 400. Rocketeer casts none in this time.
    const out = play(flat([caster("Caster", { energy: 350 }), paged("Rocketeer", two, 1, { energy: -150 })], foes(), 450));
    expect(out.events.filter((e) => e.kind === "ultimate").map((e) => [e.t, e.from])).toEqual([[100, "a0"], [200, "a0"], [300, "a0"], [400, "a0"]]);
    // The first row, 2 per character: at 100 and 200. 15% of Max HP is 33 to both; then one 11 per 2 "Fuse Parts":
    // 4 from the start and 1 for Caster's Ultimate at 100 (two hits), and 1 each for Caster's turn move, her own and
    // Caster's Ultimate by 200 (one hit).
    expect(through(out, "a1:follow-up").map(([t, , n]) => [t, n])).toEqual([[100, 33], [100, 33], [100, 11], [100, 11], [200, 33], [200, 33], [200, 11]]);
    // The second row, 3 per character: at 100, 200 and 300, and not at 400. 8% of Max HP is 17.6 to both, and no hit
    // for points.
    expect(through(out, "a1:follow-up:2")).toEqual([100, 200, 300].flatMap((t) => [[t, "e0", 17.6], [t, "e1", 17.6]]));
    // Each launch is an attack of its own, through its own effect.
    expect(out.effects.filter((e) => e.path === "follow-up").map((e) => [e.id, e.source])).toEqual([["a1:follow-up", "Follow-Up ATK"], ["a1:follow-up:2", "Follow-Up ATK: Barrage"]]);
    expect(new Set(out.events.filter((e) => e.kind === "hit" && /^a1:follow-up/.test(e.effect ?? "")).map((e) => e.attack)).size).toBe(5);
    // The card and the record: each sentence for its own row.
    expect(profileSummary(profile("Rocketeer", two)).filter((x) => x.startsWith("Follow-Up ATK"))).toEqual([
      "Follow-Up ATK after an On-Field character's Ultimate (2 per character until their own Ultimate): 15% Max HP to all enemies, then one 5% hit on a random enemy per 2 \"Fuse Parts\" used up",
      "Follow-Up ATK \"Barrage\" after an On-Field character's Ultimate (3 per character): 8% Max HP to all enemies",
    ]);
    const rec = coverageOf(packOf({ Rocketeer: two })).sentences.filter((x) => x.ability === "Busy" || x.ability === "Barrage");
    expect(rec.map((x) => [x.ability, x.status, [...new Set(x.effects.map((e) => e.claimId))]])).toEqual([
      ["Busy", "partial", ["ultimate-follow-up"]], ["Busy", "partial", ["ultimate-follow-up-limit"]], ["Busy", "partial", ["ultimate-follow-up-reset"]],
      ["Barrage", "partial", ["ultimate-follow-up"]], ["Barrage", "partial", ["ultimate-follow-up-limit"]],
    ]);
    const claims = claimsOf("Rocketeer", two);
    expect(claims[VOLLEY].reason).toContain("Each of the 2 sentences of this page that launch a Follow-Up ATK after an Ultimate is an ability of its own, with its own count per character.");
    expect(claims["This effect triggers up to 3 time(s) per character."].reason).toBe("Each character's Ultimates launch it at most 3 time(s); the count is kept per character and does not come back: no sentence of this row resets it.");
    expect(claims["This effect triggers up to 2 time(s) per character."].reason).toBe("Each character's Ultimates launch it at most 2 time(s); the count is kept per character and comes back only with the owner's own Ultimate.");
    expect(moveSet(two, 1, "off", 2, "Rocketeer").unread).toEqual([]);
  });

  it("each row's count per character comes back with the owner's Ultimate only where that row says so", () => {
    // Caster's Ultimates at 100, 200, 300 and 400. Rocketeer starts with 20 Energy (cost 100): 6 for each Follow-Up ATK
    // and 30 for each turn make 74 before her turn at 200 and 110 before her turn at 300, where she casts her
    // Ultimate, after Caster's third. (Without the 6 for the second row's Follow-Up ATKs she would hold 92 there.)
    const ults = (info: CwCharInfo) => play(flat([caster("Caster", { energy: 350 }), paged("Rocketeer", info, 1, { energy: -30 })], foes(), 450));
    const out = ults(two);
    expect(out.events.filter((e) => e.kind === "ultimate").map((e) => [e.t, e.from])).toEqual([[100, "a0"], [200, "a0"], [300, "a0"], [300, "a1"], [400, "a0"]]);
    // The first row: Caster's two at 100 and 200, none at 300, and again at 400: her Ultimate started the count again
    // (its row says so).
    expect(times(out, "a1:follow-up")).toEqual([100, 200, 400]);
    // The second row has no such sentence: Caster has had its three by 300, and her Ultimate gives nothing back.
    expect(times(out, "a1:follow-up:2")).toEqual([100, 200, 300]);
    // With a reset sentence of its own, the second row's count starts again too: once more at 400. The points that
    // sentence names are not counted (no sentence says what consumes them), and its claim says so.
    const OWN = 'After Rocketeer uses Ultimate, resets the trigger count for on-field ally characters and gains 1 "Embers."';
    const resets = add(R, row("Barrage", "Talent", `${BARRAGE} ${OWN}`));
    expect(fus(resets).map((x) => x[3])).toEqual([{ perActor: 2 }, { perActor: 3 }]);
    expect(times(ults(resets), "a1:follow-up:2")).toEqual([100, 200, 300, 400]);
    expect(times(ults(resets), "a1:follow-up")).toEqual([100, 200, 400]);
    expect(feed(ults(resets), /Embers/)).toEqual([]);
    expect(claimsOf("Rocketeer", resets)[OWN]).toEqual({ status: "partial", reason: "After each Ultimate of the owner the counts per character start again. The points the sentence gives are NOT PLAYED: the page's other sentences do not count them.", claimId: "ultimate-follow-up-reset" });
    expect(claimsOf("Rocketeer", resets)["This effect triggers up to 3 time(s) per character."].reason).toBe("Each character's Ultimates launch it at most 3 time(s); the count is kept per character and comes back only with the owner's own Ultimate.");
  });

  it("points go to the Follow-Up ATK whose row says so, and to none where the page does not say which", () => {
    const SPEND = sentence(R, "When using the Talent's Follow-Up ATK"), ROCKET = sentence(R, "For every 2"), RESET = sentence(R, "After Rocketeer uses Ultimate");
    const GAIN = sentence(R, "After any target in the ally squad attacks"), START = sentence(R, "When entering combat");
    // The sentence that a Follow-Up ATK consumes the points, in the second row: that row's Follow-Up ATK consumes them.
    const moved = add(cut(cut(R, ` ${SPEND}`), ` ${ROCKET}`), row("Barrage", "Talent", `${BARRAGE} ${SPEND} ${ROCKET}`));
    expect(fus(moved).map((x) => [x[0], x[4]])).toEqual([["follow-up", undefined], ["follow-up:2", "Fuse Parts"]]);
    const a = play(flat([caster("Caster"), paged("Rocketeer", moved, 1, { energy: -150 })], foes(), 150));
    // At 100: the first row's 33 to both and no more; the second row's 17.6 to both and two hits of 11 for 5 points.
    expect(through(a, "a1:follow-up").map(([, , n]) => n)).toEqual([33, 33]);
    expect(through(a, "a1:follow-up:2").map(([, , n]) => n)).toEqual([17.6, 17.6, 11, 11]);
    expect(feed(a, /uses up/)).toEqual(['100 Rocketeer uses up 5 "Fuse Parts"']);
    expect(claimsOf("Rocketeer", moved)[ROCKET]).toMatchObject({ status: "partial", claimId: "points-hits" });
    // Two rows, the sentence in the row of neither, and no row that gives the points: the page does not say which
    // Follow-Up ATK consumes them. Both are launched, and no points are counted.
    const unclear = add(cut(R, ` ${RESET}`), row("Barrage", "Talent", BARRAGE));
    expect(fus(unclear).map((x) => [x[0], x[3], x[4]])).toEqual([["follow-up", { perActor: 2, perActorKept: true }, undefined], ["follow-up:2", { perActor: 3, perActorKept: true }, undefined]]);
    expect(profile("Rocketeer", unclear).abilities!.map((x) => x.id)).toEqual(["follow-up", "follow-up:2", "zone"]);
    const b = play(flat([caster("Caster"), paged("Rocketeer", unclear, 1, { energy: -150 })], foes(), 150));
    expect([through(b, "a1:follow-up").map(([, , n]) => n), through(b, "a1:follow-up:2").map(([, , n]) => n)]).toEqual([[33, 33], [17.6, 17.6]]);
    expect(feed(b, /Fuse Parts/)).toEqual([]);
    const WHY = 'The page launches 2 Follow-Up ATKs after an ally\'s Ultimate. The sentence that says a Follow-Up ATK consumes the "Fuse Parts" is in the row of none of them, and no one row of theirs gives these points: the page does not say which one consumes them, so they are not counted and no hit is dealt for them.';
    const claims = claimsOf("Rocketeer", unclear);
    expect([GAIN, START, SPEND].map((s) => claims[s])).toEqual(Array(3).fill({ status: "not-played", reason: WHY }));
    expect(claims[ROCKET]).toEqual({ status: "not-played", reason: `${WHY} It is no hit of any other move either.` });
    expect(reasons("Rocketeer", unclear, "For every 2")).toEqual([["not-played", `${WHY} It is no hit of any other move either.`]]);
  });

  // 3. Until the review a Follow-Up ATK row of the move reader's had no Energy effect, also beside one of this
  // reader's on a page whose record said that every Follow-Up ATK gives it (the test of the third review above).
  it("the Energy a page gives for a Follow-Up ATK is gained with every one its amounts launch, from either reader", () => {
    const ECHO = "Whenever another member of the squad attacks an enemy, Chaser launches Follow-Up ATK, dealing Ice DMG equal to 40%/50%/72% of Chaser's ATK to one designated enemy. Echo is launched no more than 1 time(s) per turn.";
    const VOLLEYS = "Whenever another member of the squad attacks an enemy, Chaser launches Follow-Up ATK, dealing Ice DMG equal to 25%/30%/45% of Chaser's ATK to all enemies. Volley is launched no more than 3 time(s) per turn.";
    const TEMPO = "Follow-Up ATK regenerates 7 Energy.";
    const rows = [row("Echo", "Talent", ECHO), row("Volley", "Talent", VOLLEYS), row("Crescendo", "Ultimate", "Use at max Energy. Deals Ice DMG equal to 100%/125%/180% of Chaser's ATK to all enemies.")];
    const without = page("on", rows), withIt = page("on", [...rows, row("Tempo", "Talent", TEMPO)]);
    const p = profile("Chaser", withIt);
    expect([p.moves?.followUp?.energy, p.moves?.followUps?.map((x) => x.energy)]).toEqual([7, [7]]);
    expect([profile("Chaser", without).moves?.followUp?.energy, profile("Chaser", without).moves?.followUps?.map((x) => x.energy)]).toEqual([undefined, [undefined]]);
    expect(compileAbilities(p, { ultMult: 1 }).filter((x) => x.path === "follow-up").map((x) => [x.id, x.effects.map((e) => (e.kind === "energy" ? `${e.amount} Energy to ${e.to}` : e.kind))])).toEqual([
      ["follow-up", ["hits", "7 Energy to self"]], ["follow-up:2", ["hits", "7 Energy to self"]],
    ]);
    expect(compileAbilities(profile("Chaser", without), { ultMult: 1 }).filter((x) => x.path === "follow-up").map((x) => x.effects.map((e) => e.kind))).toEqual([["hits"], ["hits"]]);
    // Striker (a0) has a turn every 50, Chaser (a1) every 100 and starts with no Energy (cost 100). Between two of her
    // turns "Volley" launches twice and "Echo" once: 21 Energy, beside the 30 of her own turn. Before her turn at 200
    // she has 30 + 2 × 21 = 72; before her turn at 300, 2 × 30 + 3 × 21 = 123: her Ultimate. The 23 left and two more
    // rounds of 51 are 125 before her turn at 500: her second. Without the sentence: 30 a turn, 90 before her turn at
    // 400 and 120 before the one at 500.
    const cast = (info: CwCharInfo) => play(flat([plain("Striker", 1), paged("Chaser", info, 1, { energy: -50 })], [dummy("Wall")], 520)).events.filter((e) => e.kind === "ultimate").map((e) => [e.t, e.from]);
    expect([cast(withIt), cast(without)]).toEqual([[[300, "a1"], [500, "a1"]], [[500, "a1"]]]);
    // The record and the card say it for the rows that give it.
    expect(claimsOf("Chaser", withIt)[TEMPO]).toEqual({ status: "partial", reason: "Each Follow-Up ATK this page launches gives its owner the listed 7 Energy.", claimId: "follow-up-energy" });
    expect(recorded("Chaser", withIt, "Follow-Up ATK regenerates")).toEqual(["partial", "follow-up-energy"]);
    expect(profileSummary(p).filter((x) => x.startsWith("Follow-Up ATK"))).toEqual([
      "Follow-Up ATK (up to 3 between own turns): 25% to all enemies, then 7 Energy for its owner",
      'Follow-Up ATK "Echo" (up to 1 between own turns): 40% to one enemy, then 7 Energy for its owner',
    ]);
    // A page with the sentence and no Follow-Up ATK amounts: nothing is launched from its amounts, and nothing is claimed.
    const none = page("on", [row("Hum", "Skill", "Use during action. Deals Ice DMG equal to 100%/125%/180% of Chaser's ATK to one designated enemy."), row("Tempo", "Talent", TEMPO)]);
    expect(moveSet(none, 1, "on", 2, "Chaser").damage).toBeUndefined();
    expect(recorded("Chaser", none, "Follow-Up ATK regenerates")).toEqual(["not-played", undefined]);
  });

  // 1, for the other two typed Follow-Up ATKs. Until the review a second row of either form launched nothing.
  it("a second row with a Follow-Up ATK at a marked enemy, for a Charge or after an attack on it, is an ability of its own too", () => {
    const SPITE = `After "Lure" is attacked by an on-field ally target, Trapper regenerates a fixed amount of 3 Energy, then consumes 1 Charge to launch a Follow-Up ATK against "Lure," dealing Lightning DMG equal to 70%/90%/130% of Trapper's ATK.`;
    const spite = add(DAMAGE_PAGES.Trapper, row("Spite", "Talent", SPITE));
    const launched = (info: CwCharInfo) => profile("Trapper", info).abilities!.filter((a) => a.path === "follow-up" || a.id.startsWith("mark:energy")).map((a) => [a.id, a.source, a.spend]);
    expect(launched(spite)).toEqual([
      ["mark:energy", 'Energy when the "Lure" is attacked', undefined], ["follow-up", "Follow-Up ATK", { name: "Charge", amount: 1 }],
      ["mark:energy:2", 'Energy when the "Lure" is attacked', undefined], ["follow-up:2", "Follow-Up ATK: Spite", { name: "Charge", amount: 1 }],
      ["follow-up:enhanced", "enhanced Follow-Up ATK", undefined],
    ]);
    // Both rows take from the one Charge the page gives its owner (1 at the start, 2 with her Ultimate). Small has the
    // mark. Striker's attack at 50: the first row's Follow-Up ATK takes the Charge, and none is left for the second
    // row's. Her Ultimate at 300 gives 2: after Striker's attack at 350 each row's takes one.
    const fights = (info: CwCharInfo) => play(flat([plain("Striker", 1), paged("Trapper", info, 1, { energy: -50 })], [dummy("Big"), dummy("Small", 5e8)], 420));
    const out = fights(spite);
    expect(out.events.filter((e) => e.kind === "ultimate").map((e) => [e.t, e.from])).toEqual([[300, "a1"]]);
    expect(through(out, "a1:follow-up")).toEqual([[50, "e1", 120], [350, "e1", 120]]);
    expect(through(out, "a1:follow-up:2")).toEqual([[350, "e1", 70]]);
    expect(feed(out, /Charge/)).toEqual(['0 Trapper: +1 "Charge" (1)', '50 Trapper uses 1 "Charge" (0 left)', '300 Trapper: +2 "Charge" (2)', '350 Trapper uses 1 "Charge" (1 left)', '350 Trapper uses 1 "Charge" (0 left)']);
    // The page without the row: the first row's alone, at 350 and again at 400.
    expect(through(fights(DAMAGE_PAGES.Trapper), "a1:follow-up")).toEqual([[50, "e1", 120], [350, "e1", 120], [400, "e1", 120]]);
    // The record has both clauses of each row's sentence, and the card names the second row.
    expect(coverageOf(packOf({ Trapper: spite })).sentences.filter((x) => /Charge to launch/.test(x.text)).map((x) => [x.ability, x.effects.map((e) => [e.status, e.claimId])])).toEqual([
      ["Grudge", [["partial", "mark-energy"], ["partial", "mark-follow-up"]]], ["Spite", [["partial", "mark-energy"], ["partial", "mark-follow-up"]]],
    ]);
    expect(profileSummary(profile("Trapper", spite)).filter((x) => x.includes('"Spite"'))).toEqual([`Follow-Up ATK "Spite" at the "Lure" after an On-Field character's attack reaches it, for 1 Charge (the same Charge): 70% to that enemy`]);
    // A sentence on the Charge with other numbers in the second row: one Charge is counted, the first row's, and the
    // second sentence says so. The fight is the same.
    const STOCK = "Trapper starts with 2 Charge, up to a max of 5.";
    const stocked = add(DAMAGE_PAGES.Trapper, row("Spite", "Talent", `${STOCK} ${SPITE}`));
    expect(launched(stocked)).toEqual(launched(spite));
    expect(feed(fights(stocked), /Charge/)).toEqual(feed(out, /Charge/));
    expect(claimsOf("Trapper", stocked)[STOCK]).toEqual({ status: "not-played", reason: "Another sentence of the page already says what Charge the owner starts with and may hold, and that one is the one counted: every Follow-Up ATK that consumes Charge takes from it." });
    expect(claimsOf("Trapper", stocked)["Trapper starts with 1 Charge, up to a max of 2."]).toMatchObject({ status: "partial", claimId: "charge" });

    // After an attack on a marked enemy: the fixture's row is limited to 2 between its owner's turns, the second row
    // has no limit. Two attackers at 50 and at 100 on the one enemy, which has the mark; her own turn follows at 100.
    const INTEREST = `After the "Debtor" gets attacked by other members of the ally squad, Ledger immediately launches Follow-Up ATK against all enemies, dealing Quantum DMG equal to 35%/45%/65% of Ledger's ATK.`;
    const interest = add(DAMAGE_PAGES.Ledger, row("Interest", "Talent", INTEREST));
    expect(profile("Ledger", interest).abilities!.filter((a) => a.path === "follow-up").map((a) => [a.id, a.source, a.caps])).toEqual([["follow-up", "Follow-Up ATK", { betweenOwnTurns: 2 }], ["follow-up:2", "Follow-Up ATK: Interest", undefined]]);
    const b = play(flat([plain("Striker", 1), plain("Second", 1), paged("Ledger", interest, 1, { energy: -150 })], [dummy("Wall")], 120));
    expect(through(b, "a2:follow-up")).toEqual([[50, "e0", 50], [50, "e0", 50]]);
    expect(through(b, "a2:follow-up:2")).toEqual([[50, "e0", 35], [50, "e0", 35], [100, "e0", 35], [100, "e0", 35]]);
    expect(coverageOf(packOf({ Ledger: interest })).sentences.filter((x) => /gets attacked by other/.test(x.text)).map((x) => [x.ability, x.effects.map((e) => [e.status, e.claimId])])).toEqual([["Books", [["partial", "mark-follow-up"]]], ["Interest", [["partial", "mark-follow-up"]]]]);
  });

  // 4, 5. Until the review each of these was dealt without its condition: the first as a hit of every Skill, the
  // second as the kit's DoT for three turns, the third beside it, the fourth at a tenth of its amount with every turn
  // move, and the last as its owner's own turn move on every enemy. (The sentence "For every 5 stack(s) … deals 1
  // instance" is held in currencywars-run.test.ts, where an older test expected it once with every attack.)
  describe("an amount whose occurrence or count hangs on something no fight counts is in no move, and nothing stands in for it", () => {
    const SKILL = "Use during action. Deals Ice DMG equal to 100%/125%/180% of Diver's ATK to one designated enemy.";
    const EMPTIED = 'If this attack reduces "Tide" to 0, additionally deals Ice DMG equal to 90%/110%/160% of Diver\'s ATK to all attack targets.';
    const HIT = "Deals Lightning DMG equal to 100%/125%/180% of Rocker's ATK to one designated enemy.";
    const PER_STACK = 'Then, additionally deals DMG a number of times equal to the number of "Amp" stacks, with each hit dealing Lightning DoT equal to 300%/375%/540% of Rocker\'s ATK to one random enemy, and inflicting the "Feedback" state on the attacked enemy target, lasting for 3 turn(s).';
    const SHOCK = "While in the Shock state, enemy targets take Lightning DoT equal to 40%/50%/72% of Rocker's ATK at the start of each turn.";
    const STATE_STACKS = 'While in the "Feedback" state, each stack causes the enemy target to take Lightning DoT equal to 20%/25%/36% of Rocker\'s ATK at the start of each turn, stacking up to 50 time(s).';
    const CHANCE = 'For every 4% Lucky Strike Rate, there is a 1% chance to directly trigger "Jackpot," dealing Imaginary DMG equal to 900%/1,100%/1,600% of Gambler\'s DEF to all enemy targets.';
    const HOLDER = 'After the "Enforcer" attacks, deals 1 instance of Quantum Additional DMG equal to 120%/150%/216% of Broker\'s ATK to each enemy target hit, and consumes 3% of the "Enforcer"\'s Max HP.';
    const wall = () => [fe("Wall", 1e9, { atk: 1, spd: 40 })];
    const hitsOf = (out: FightOut) => out.events.filter((e) => e.kind === "hit" && e.from === "a0").map((e) => [e.t, e.effect, e.to, r6(e.amount!)]);

    it("says why for each form, and only for a sentence that lists an amount", () => {
      for (const s of [EMPTIED, PER_STACK, STATE_STACKS, CHANCE, HOLDER]) { expect(uncountedHit(s), s).toEqual(expect.any(String)); expect(unplayableHit(s), s).toBe(uncountedHit(s)); }
      expect(uncountedHit(EMPTIED)).toBe('It is dealt only by an attack that brings "Tide" to 0. The fight does not count "Tide", so which attacks do is not known: the amount is in no move and nothing stands in for it.');
      // An ordinary amount, an ordinary DoT of a state, and a sentence about stacks that deals nothing: none of them.
      for (const s of [SKILL, SHOCK, "For every 5 stack(s), after Diver uses his Skill to attack, his CRIT DMG increases by 10%."]) expect(unplayableHit(s), s).toBeUndefined();
    });

    it("a hit only for an attack that empties a state is no hit of the Skill it stands in", () => {
      const withIt = page("off", [row("Plunge", "Skill", `${SKILL} ${EMPTIED}`)]), without = page("off", [row("Plunge", "Skill", SKILL)]);
      expect(profile("Diver", withIt).moves?.turn?.map((h) => [h.raw, h.target, h.count])).toEqual([[1, "one", 1]]);
      // The page with the sentence fights exactly as the page without it: 100 at the weaker enemy with each turn.
      const out = play(flat([paged("Diver", withIt, 1, { energy: -50 })], [dummy("Big"), dummy("Small", 9e8)], 250));
      expect(hitsOf(out)).toEqual([[100, "a0:turn", "e1", 100], [200, "a0:turn", "e1", 100]]);
      expect(hitsOf(play(flat([paged("Diver", without, 1, { energy: -50 })], [dummy("Big"), dummy("Small", 9e8)], 250)))).toEqual(hitsOf(out));
      expect(moveSet(withIt, 1, "off", 2, "Diver").unread).toEqual([{ text: EMPTIED, why: uncountedHit(EMPTIED) }]);
      expect(reasons("Diver", withIt, "If this attack")).toEqual([["not-played", uncountedHit(EMPTIED)]]);
    });

    it("hits counted from stacks and a DoT per stack are no DoT of the kit; the ordinary DoT of the same row is", () => {
      const full = page("on", [row("Riff", "Skill", `Use during action. ${HIT} ${PER_STACK} ${SHOCK} ${STATE_STACKS}`)]);
      // The DoT is the one the page states for the state: 40% for the reader's 2 turns. Until the review it was the
      // 300% of the hits counted from stacks, for the 3 turns of the state those hits inflict.
      expect(profile("Rocker", full).moves?.dot).toEqual({ mult: 0.4, turns: MOVES_ASSUMED.dotTurns });
      // Nothing else of the two sentences reaches the fight: no ramp for their "stacks" either.
      expect(profile("Rocker", full).ramp).toBeUndefined();
      // Her turns at 100 and 200 (100 each); the Wall's turn at 250: one tick of 40 from each of her two attacks.
      const out = play(flat([paged("Rocker", full, 1, { energy: -50 })], wall(), 260));
      expect(hitsOf(out)).toEqual([[100, "a0:turn", "e0", 100], [200, "a0:turn", "e0", 100], [250, "a0:dot", "e0", 40], [250, "a0:dot", "e0", 40]]);
      expect(moveSet(full, 1, "on", 2, "Rocker").unread).toEqual([{ text: PER_STACK, why: uncountedHit(PER_STACK) }, { text: STATE_STACKS, why: uncountedHit(STATE_STACKS) }]);
      expect([reasons("Rocker", full, "Then, additionally deals DMG a number of times"), reasons("Rocker", full, 'While in the "Feedback" state')]).toEqual([[["not-played", uncountedHit(PER_STACK)]], [["not-played", uncountedHit(STATE_STACKS)]]]);
      // Without the ordinary DoT sentence there is no DoT at all: none of the page's, and none of typical size.
      const bare = page("on", [row("Riff", "Skill", `Use during action. ${HIT} ${PER_STACK} ${STATE_STACKS}`)]);
      expect([profile("Rocker", bare).moves?.dot, profile("Rocker", bare).dot, profile("Rocker", bare).ramp]).toEqual([undefined, undefined, undefined]);
      expect(hitsOf(play(flat([paged("Rocker", bare, 1, { energy: -50 })], wall(), 260)))).toEqual([[100, "a0:turn", "e0", 100], [200, "a0:turn", "e0", 100]]);
    });

    it("an amount behind a draw sized from a stat is no share of the turn move", () => {
      const ante = row("Ante", "Skill", "Use during action. Deals Imaginary DMG equal to 100%/125%/180% of Gambler's DEF to one designated enemy.");
      const withIt = page("on", [ante, row("Jackpot", "Talent", `When Gambler uses his Ultimate, he places a Wager. ${CHANCE}`)]);
      // 100% of DEF alone. Until the review a tenth of the 900% rode on every turn.
      expect(profile("Gambler", withIt).moves?.turn?.map((h) => [h.raw, h.target, h.count])).toEqual([[1, "one", 1]]);
      expect(moveSet(withIt, 1, "on", 2, "Gambler").unread).toEqual([{ text: CHANCE, why: uncountedHit(CHANCE) }]);
      expect(reasons("Gambler", withIt, "For every 4%")).toEqual([["not-played", uncountedHit(CHANCE)]]);
    });

    it("Additional DMG after the attacks of a character the page designates is not its owner's turn move", () => {
      const use = 'Use at the start of combat. Designates one on-field ally to become the "Enforcer" until the end of combat.';
      const withIt = page("off", [row("Contract", "Skill", `${use} ${HOLDER}`)]);
      const set = moveSet(withIt, 1, "off", 2, "Broker");
      // No move at all: until the review the amount was the owner's own turn move, on every enemy, with each turn.
      expect([set.turn, set.moves, set.from]).toEqual([undefined, [], { turn: false, ult: false, followUp: false }]);
      expect(set.unread).toEqual([{ text: HOLDER, why: uncountedHit(HOLDER) }]);
      expect(reasons("Broker", withIt, 'After the "Enforcer" attacks')[0]).toEqual(["not-played", uncountedHit(HOLDER)]);
    });
  });
});

// Fifth review. Until it the reader searched a row once for "Skill|Basic ATK|this ability regenerates N Energy" and
// kept the find only when "Skill" or "Basic" stood in the row's types or in the first 60 characters of its text. A
// page that states its Follow-Up ATK's Energy before its Basic ATK's, in its Ultimate's row, has the word "Basic" end
// past the 60th character: the Basic ATK then gave the generic 30 and the Ultimate came early (Jade: at 250 and not at
// 312.5 Action Value).
describe("the Energy a page states for its Skill or its Basic ATK is read sentence by sentence, wherever it stands (fifth review)", () => {
  const FU_GAIN = "Follow-Up ATK regenerates 12 Energy.", BASIC_GAIN = "Basic ATK regenerates 15 Energy.";
  const TALLY = "Use during action. Deals Quantum DMG equal to 90%/115%/165% of Appraiser's ATK to one designated enemy.";
  const DEALS = "Deals Quantum DMG equal to 210%/260%/380% of Appraiser's ATK to all enemies.";
  const SEIZURE = "Whenever another member of the squad attacks an enemy, Appraiser launches Follow-Up ATK, dealing Quantum DMG equal to 35%/45%/65% of Appraiser's ATK to all enemies. Seizure is launched no more than 1 time(s) per turn.";
  const built = (ult: string, ...more: CwAbility[]) => page("off", [row("Tally", "Basic ATK", TALLY), row("Foreclosure", "Ultimate", ult), row("Seizure", "Talent", SEIZURE), ...more]);
  const appraiser = built(`Use at max Energy. ${FU_GAIN} ${BASIC_GAIN} ${DEALS}`);
  const swapped = built(`Use at max Energy. ${BASIC_GAIN} ${FU_GAIN} ${DEALS}`);
  const apart = built(`Use at max Energy. ${DEALS}`, row("Dividend", "Talent", `${FU_GAIN} ${BASIC_GAIN}`));
  const noBasic = built(`Use at max Energy. ${FU_GAIN} ${DEALS}`), noFu = built(`Use at max Energy. ${BASIC_GAIN} ${DEALS}`);
  const reasonsOf = (info: CwCharInfo, start: string) => coverageOf(packOf({ Appraiser: info })).sentences.filter((x) => x.text.startsWith(start)).map((x) => [x.status, ...x.effects.map((e) => e.reason)]);

  it("is the page the seeded record fights on (fixtures/cw/scenarios-stage2.ts)", () => expect(DAMAGE_PAGES.Appraiser).toEqual(appraiser));

  it("the Basic ATK's gain and the Follow-Up ATK's gain are each read, in either order of their sentences and from any row", () => {
    // The page's order is the one the old reader lost: its 60 characters end inside the word "Basic".
    expect(appraiser.abilities![0].list[1].effect.slice(0, 60)).toMatch(/ Basi$/);
    const read = (info: CwCharInfo) => {
      const m = moveSet(info, 1, "off", 2, "Appraiser"), p = profile("Appraiser", info);
      return [m.energy, m.energyMove, m.turnKind, m.followUp?.energy, p.energyPerAction,
        compileAbilities(p, { ultMult: 1 }).filter((a) => a.path === "follow-up").flatMap((a) => a.effects.flatMap((e) => (e.kind === "energy" ? [`${e.amount} to ${e.to}`] : [])))];
    };
    expect([read(appraiser), read(swapped), read(apart)]).toEqual(Array(3).fill([15, "basic", "basic", 12, 15, ["12 to self"]]));
    // Either gain without the other: the one sentence gives the one gain, and takes nothing from the other move.
    expect(read(noBasic)).toEqual([undefined, undefined, "basic", 12, undefined, ["12 to self"]]);
    expect(read(noFu)).toEqual([15, "basic", "basic", undefined, 15, []]);
  });

  it("each Basic ATK gives its 15 Energy and each Follow-Up ATK its 12: the Ultimate comes on the turn those fill it", () => {
    const fights = (info: CwCharInfo) => play(flat([plain("Striker", 1), paged("Appraiser", info, 1, { energy: -50 })], [dummy("Wall")], 820));
    const cast = (info: CwCharInfo) => fights(info).events.filter((e) => e.kind === "ultimate").map((e) => [e.t, e.from]);
    // Striker (a0) attacks every 50, Appraiser (a1) has her turn every 100 and starts with no Energy (cost 100). Her
    // Follow-Up ATK is launched once between two of her turns, by Striker's attack at 50, 150, 250…
    expect(through(fights(appraiser), "a1:follow-up").filter(([t]) => Number(t) <= 320)).toEqual([[50, "e0", 35], [150, "e0", 35], [250, "e0", 35]]);
    expect(hits(fights(appraiser), "a1", "e0", "a1:turn").filter(([t]) => t <= 320)).toEqual([[100, 90], [200, 90], [300, 90]]);
    // Before her turn at 100 × k she has had k Follow-Up ATKs and k - 1 turns: 12k + 15(k - 1). That is 93 at 400 and
    // 120 at 500: her first Ultimate. The 20 left and three more rounds of 27 are 101 before her turn at 800.
    expect(cast(appraiser)).toEqual([[500, "a1"], [800, "a1"]]);
    // The order of the two sentences changes nothing, and neither does a row of their own.
    expect([cast(swapped), cast(apart)]).toEqual([cast(appraiser), cast(appraiser)]);
    // Without the Basic ATK's sentence a turn gives the generic 30 (what the old reader played for the page as it
    // is): 12k + 30(k - 1) is 138 at 400, then 38 + 2 × 42 at 600 and 22 + 2 × 42 at 800.
    expect(cast(noBasic)).toEqual([[400, "a1"], [600, "a1"], [800, "a1"]]);
    // Without the Follow-Up ATK's sentence its launches give nothing: 15 a turn is 105 before her turn at 800.
    expect(cast(noFu)).toEqual([[800, "a1"]]);
  });

  it("the record claims each gain by its own sentence, and says what is not checked", () => {
    for (const info of [appraiser, swapped, apart]) {
      expect(recorded("Appraiser", info, "Basic ATK regenerates")).toEqual(["partial", "energy-action"]);
      expect(recorded("Appraiser", info, "Follow-Up ATK regenerates")).toEqual(["partial", "follow-up-energy"]);
    }
    expect(reasonsOf(appraiser, "Basic ATK regenerates")).toEqual([["partial", "The listed gain is given with every turn. The Basic ATK it names is the turn move the page gives amounts for. Whether the move was used on that turn is not checked."]]);
    expect(reasonsOf(appraiser, "Follow-Up ATK regenerates")).toEqual([["partial", "Each Follow-Up ATK this page launches gives its owner the listed 12 Energy."]]);
  });

  it("every wording the pages use for it is read, and a gain of another move is not", () => {
    const of = (s: string, types = "Ultimate") => { const g = moveEnergyOf(s, types); return g ? [g.move, g.amount] : undefined; };
    expect(["Skill regenerates 25 Energy.", "After use, Skill regenerates 25 Energy.", "Basic ATK regenerates 15 Energy.", "Basic ATKs regenerate 15 Energy.", "Regenerates 15 Energy after using Basic ATK.", "Regenerates 25 Energy after using Skill."].map((s) => of(s)))
      .toEqual([["skill", 25], ["skill", 25], ["basic", 15], ["basic", 15], ["basic", 15], ["skill", 25]]);
    // "This ability" is the move of its row: the Skill's in a Skill row, the Basic ATK's in a Basic ATK row, and no
    // turn move's in any other.
    expect(["Skill", "Skill (Change)", "Basic ATK (Change)", "Ultimate", "Talent", "Memosprite Skill", "Elation Skill"].map((types) => of("This ability regenerates 15 Energy.", types)))
      .toEqual([["skill", 15], ["skill", 15], ["basic", 15], undefined, undefined, undefined, undefined]);
    // Not a turn move's: a Follow-Up ATK's (read by fight/damageAbilities.ts), another kind of Skill's or Basic ATK's,
    // a gain somebody has after a Skill, and a list by star.
    for (const s of [FU_GAIN, "The Talent's Follow-Up ATK regenerates 12 Energy.", "Memosprite Skill regenerates 15 Energy.", "Elation Skill regenerates 15 Energy.", "Enhanced Basic ATK regenerates 15 Energy.",
      "After an ally uses their Skill, Appraiser regenerates 15 Energy.", "Skill regenerates 10/15/25 Energy.", "Regenerates 15 Energy after using Ultimate."]) expect(of(s), s).toBeUndefined();
  });

  it("a gain stated for the move that is not the turn move is not given, and one on a page without a turn move is ASSUMED to be the turn's", () => {
    // The page's amounts make the Skill the turn move, and the page states the Basic ATK's gain alone: the turn gives
    // the generic 30. Alone, from no Energy: 120 before her turn at 500, then 20 + 3 × 30 before the one at 800. (With
    // the 15 it would be one Ultimate, at 800.)
    const skilled = page("off", [row("Audit", "Skill", TALLY), row("Foreclosure", "Ultimate", `Use at max Energy. ${BASIC_GAIN} ${DEALS}`)]);
    const m = moveSet(skilled, 1, "off", 2, "Appraiser");
    expect([m.turnKind, m.energyStated, m.energy, m.energyMove, profile("Appraiser", skilled).energyPerAction]).toEqual(["skill", { basic: 15 }, undefined, undefined, undefined]);
    const cast = (info: CwCharInfo, limit: number) => play(flat([paged("Appraiser", info, 1, { energy: -50 })], [dummy("Wall")], limit)).events.filter((e) => e.kind === "ultimate").map((e) => e.t);
    expect(cast(skilled, 820)).toEqual([500, 800]);
    expect(reasonsOf(skilled, "Basic ATK regenerates")).toEqual([["not-played", "The page states this gain for the Basic ATK. The turn move the fight plays from the page's amounts is the Skill, so the gain is not given."]]);
    // No amounts for a turn move, and a gain for each move: the Skill's is the turn's (ASSUMED) and the Basic ATK's is
    // not given. 25 a turn: 100 before her turn at 500 and again before the one at 900 (30 a turn would be 500 and 800).
    const bare = page("off", [row("Foreclosure", "Ultimate", `Use at max Energy. Skill regenerates 25 Energy. ${BASIC_GAIN} ${DEALS}`)]);
    const b = moveSet(bare, 1, "off", 2, "Appraiser");
    expect([b.turnKind, b.energyStated, b.energy, b.energyMove, profile("Appraiser", bare).energyPerAction]).toEqual([undefined, { skill: 25, basic: 15 }, 25, "skill", 25]);
    expect(cast(bare, 920)).toEqual([500, 900]);
    expect(reasonsOf(bare, "Skill regenerates")).toEqual([["partial", "The listed gain is given with every turn. The page gives no amounts for a turn move, so the Skill it names is ASSUMED to be the turn move."]]);
    expect(reasonsOf(bare, "Basic ATK regenerates")).toEqual([["not-played", "The page states this gain for the Basic ATK. The page gives no amounts for a turn move and states a gain for the Skill as well: that one is given with every turn, and this one is not."]]);
  });

  it("an Elation page's fixed gain per attack names the Basic ATK when that is the move the other gain is stated for", () => {
    const gain = "Regenerates a fixed 12 Energy and gains 2/5/7 Punchline after using an attack.";
    const reason = (energyMove?: "Skill" | "Basic ATK") => readElationPage([row("Gain", "Talent", gain)], 1, { ultimate: true, followUp: false, skillEnergy: 15, ...(energyMove && { energyMove }) })!.claims.find((c) => c.claimId === "elation-attack-energy")!.reason;
    expect(reason("Basic ATK")).toMatch(/The page also states that the Basic ATK regenerates 15 Energy: a turn move that is used gives both \(27\)/);
    expect(reason()).toMatch(/The page also states that the Skill regenerates 15 Energy: a turn move that is used gives both \(27\)/);
    // Through a page: the Basic ATK's gain beside the fixed gain per attack.
    const info = page("off", [row("Tally", "Basic ATK", TALLY), row("Gain", "Talent", gain), row("Foreclosure", "Ultimate", `Use at max Energy. ${BASIC_GAIN} ${DEALS}`)]);
    const p = profile("Appraiser", info);
    expect([p.energyPerAction, p.energyPerAttack]).toEqual([15, 12]);
    expect(p.elation!.claims.find((c) => c.claimId === "elation-attack-energy")!.reason).toMatch(/also states that the Basic ATK regenerates 15 Energy: a turn move that is used gives both \(27\)/);
  });
});
