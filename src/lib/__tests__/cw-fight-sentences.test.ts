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
import { DAMAGE_ASSUMED, DAMAGE_NOT_PLAYED, DAMAGE_STAT_RATIO } from "../currencywars/fight/damageAbilities";
import type { OppositionContext } from "../currencywars/fight/opposition";
import { resolveSquad, type SquadContext } from "../currencywars/fight/squad";
import { MOVES_ASSUMED, moveSet } from "../currencywars/moves";
import type { CwAbility, CwCharInfo } from "../currencywars/parse";
import { profileOf, profileSummary, TYPICAL_KIT, typicalKitReason, typicalMoves } from "../currencywars/profiles";
import { combatRules, RULE_INFO, SETBACKS_ASSUMED } from "../currencywars/rules";
import type { CwPack } from "../currencywars/sim";
import { createRng } from "../warp/simulator";
import { readPack } from "../../../scripts/cw-coverage-input";
import { fa, fe } from "./fixtures/cw/packs";
import { STAGE2_PACK } from "./fixtures/cw/roster-stage2";
import { DAMAGE_PAGES } from "./fixtures/cw/scenarios-stage2";

const flat = (allies: FightIn["allies"], enemies: FightIn["enemies"], limit: number, more: Partial<FightIn> = {}): FightIn => ({ allies, enemies, limit, reviveCost: 15, boss: false, flat: true, ...more });
const play = (input: FightIn, seed = "sentences") => simulateFight(input, createRng(seed));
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
const paged = (name: string, info: CwCharInfo, stars: 1 | 2 | 3, extra: Partial<FighterIn> = {}): FighterIn =>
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
  const PER = "This effect triggers up to 1 time(s) per character.";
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

  it("is launched by an On-Field character's Ultimate with the points held, once per character until the owner's own Ultimate", () => {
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

  it("a character's second Ultimate does not launch it again; another character's does; an Off-Field one's never", () => {
    // Caster holds 400 Energy: Ultimates at 100, 200, 300 and 400. Rocketeer starts at 0 and casts nothing before 450.
    const greedy = play(flat([caster("Caster", { energy: 350 }), paged("Rocketeer", rocketeer, 1, { energy: -50 })], foes(), 450));
    expect(greedy.events.filter((e) => e.kind === "ultimate" && e.from === "a0").map((e) => e.t)).toEqual([100, 200, 300, 400]);
    expect([...new Set(through(greedy, "a1:follow-up").map(([t]) => t))]).toEqual([100]);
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
    expect(fu).toMatchObject({ trigger: { on: "ally-ultimate", scope: "others", count: 1 }, conditions: [{ kind: "actor-place", place: "on" }], caps: { perActor: 1 }, spends: "Fuse Parts" });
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
    expect(recorded("Trapper", trapper, 'After "Lure" is attacked')).toEqual(["partial", "mark-follow-up"]);
    expect(recorded("Trapper", trapper, 'Whenever "Appetite"')).toEqual(["not-played", undefined]);
    // Without the sentence on the Charge it starts with, the Follow-Up ATK is never launched, and the record says so.
    const bare = page("off", [row("Grudge", "Talent", BAIT)]);
    expect(claimsOf("Trapper", bare)[BAIT]).toEqual({ status: "not-played", reason: "The page gives no sentence on the Charge this Follow-Up ATK starts with, so it is never launched." });
    expect(profile("Trapper", bare).abilities).toBeUndefined();
    expect(profileSummary(profile("Trapper", bare)).join(" | ")).not.toMatch(/Follow-Up ATK/);
    // With the Charge and without a sentence on which enemy has the mark, no attack ever reaches one: nothing either.
    const unmarked = page("off", [row("Grudge", "Talent", `${CHARGE} ${BAIT}`)]);
    expect(claimsOf("Trapper", unmarked)[BAIT]).toEqual({ status: "not-played", reason: 'The page gives no sentence on which enemy is the "Lure", so no attack ever reaches one and the Follow-Up ATK is never launched.' });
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
  const PER_TURN = "This effect can trigger up to 1 time per turn, and this trigger count resets at the start of Ledger's turn.";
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

  it("the Follow-Up ATK answers an attack on the marked enemy by another squad member, once between her turns", () => {
    // One enemy, so it has the mark. Striker (a0) has a turn every 50; Ledger (a1) every 100, after Striker.
    const out = play(flat([plain("Striker", 1), paged("Ledger", ledger, 1, { energy: -50 })], [dummy("Wall")], 260));
    // 50: launched. 100: Striker again before her turn, no use left. 150: launched again (her turn at 100 gave it back).
    expect(through(out, "a1:follow-up")).toEqual([[50, "e0", 50], [150, "e0", 50], [250, "e0", 50]]);
    // Her own Skill reaches the marked enemy too, and launches nothing: "other members".
    expect(out.events.filter((e) => e.kind === "hit" && e.effect === "a1:follow-up" && e.t === 100)).toEqual([]);
    // "Follow-Up ATK gains 6 Energy": 0 + 6 + 30 + 6 + 30 + 6 = 78 by 250, so no Ultimate before 260.
    expect(out.events.filter((e) => e.kind === "ultimate")).toEqual([]);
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
    expect(recorded("Smith", smith, "The team member with the most equipment")).toEqual(["not-played", undefined]);
    // Nothing is given to anyone: a character with three pieces beside the owner deals what they deal without it.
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

describe("why a character fights with the typical kit", () => {
  it("a page that only changes the normal kit says so, in the record and for the card", () => {
    const pack = STAGE2_PACK, info = pack.info!.Acheron;
    const why = typicalKitReason(info, "Acheron", 1, "on", 4);
    expect(why).toEqual({ kind: "changes", text: TYPICAL_KIT.changes });
    expect(why!.text).toMatch(/modifies the normal kit without giving its damage amounts/);
    expect(why!.text).toMatch(/not Currency Wars data, so none is used/);
    expect(coverageOf(pack).characters.find((c) => c.owner === "Acheron")!.views[0].typical).toBe(TYPICAL_KIT.changes);
    // She fights with the typical moves: nothing of a normal kit is in her profile.
    const p = profileOf(info, "Acheron", 1, "on", 4, typicalMoves(pack));
    expect(p.moves).toBeUndefined();
    expect(p.abilities).toBeUndefined();
  });

  it("is told from the page's wording, for anyone: abilities of the normal kit by name, one of its Traces, or a Strength with no amount", () => {
    const named = page("on", [row("Rain", "Talent", 'When Wanderer uses "Old Blade" and "Last Step" to deal DMG, there is a chance to deal more.')]);
    const trace = page("on", [row("Sky", "Talent", 'The number of allies required by the Trace "The Deep" will also take benched characters into account.')]);
    const healer = page("on", [row("Mend", "Skill", "Restores HP for all on-field allies.")]);
    expect(typicalKitReason(named, "Wanderer", 1, "on", 2)?.kind).toBe("changes");
    expect(typicalKitReason(trace, "Wanderer", 1, "on", 2)?.kind).toBe("changes");
    expect(typicalKitReason(healer, "Wanderer", 1, "on", 2)).toEqual({ kind: "missing", text: TYPICAL_KIT.missing });
    // A row of the page's own is no ability of the normal kit.
    const own = page("on", [row("Old Blade", "Talent", 'When Wanderer uses "Old Blade" to deal DMG, there is a chance to deal more.')]);
    expect(typicalKitReason(own, "Wanderer", 1, "on", 2)?.kind).toBe("missing");
    // A page with numbers the fight plays has no such reason.
    const numbers = page("on", [row("Cut", "Skill", "Deals Wind DMG equal to 90%/110%/160% of Wanderer's ATK to one designated enemy.")]);
    expect(typicalKitReason(numbers, "Wanderer", 1, "on", 2)).toBeUndefined();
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
    // Evaluated and NOT PLAYED, each with its own reason: Mortenax Blade's state for the most equipped character (both
    // positions), Rappa's Break DMG at the third hit, Castorice's Joint ATK.
    const why = (owner: string, reason: string) => rec.sentences.filter((x) => x.owner === owner && x.status === "not-played" && x.effects.some((e) => e.reason === reason)).map((x) => x.place);
    expect(why("Mortenax Blade", DAMAGE_NOT_PLAYED.mostEquipped("Blade Quenching"))).toEqual(["on", "off"]);
    expect(why("Rappa", DAMAGE_NOT_PLAYED.breakRider)).toEqual(["off"]);
    expect(why("Castorice", DAMAGE_NOT_PLAYED.jointAttack)).toEqual(["on"]);
    // Tribbie's Follow-Up ATK kept for enemies that arrive later: NOT PLAYED in both positions (no invented page holds the sentence).
    expect(why("Tribbie", "A Follow-Up ATK that finds no enemy standing is not launched and is not kept for the next wave: the fight has no launch that waits for a target.")).toEqual(["on", "off"]);
    // Acheron: the typical kit, with the reason.
    expect(typicalKitReason(pack.info!.Acheron, "Acheron", 1, "on", pack.info!.Acheron.cost)?.kind).toBe("changes");
    // Every roster view still assembles and fights: no ability id is defined twice, at any star.
    for (const c of pack.characters) for (const place of ["on", "off"] as const) for (const stars of [1, 4]) {
      const p = profileOf(pack.info?.[c.name], c.name, stars, place, c.cost, typ);
      expect(() => play(flat([fa(c.name, 100, 0, { cost: c.cost, place, maxHp: 1e9, profile: p, energy: 400 }), plain("Mate", 0, { profile: { ult: { cost: 100, aoe: false } }, energy: 400 })], [dummy("Wall"), dummy("Other", 5e8)], 250)), `${c.name} ${place} ${stars}★`).not.toThrow();
    }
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
      // an amount of DMG: there is no number of the fixture's own to give it. Seven have an invented owner or state.
      // Four have none to invent and use a wording of the form that no page has ("her Ultimate", "their Ultimate",
      // "time(s)", no "And"). "Overflow DMG will not be recorded." was in the repository's documents before this task.
      // Without them the mark, the record, the points and the two limits could only be tested with the snapshot.
      "After using her Ultimate, resets the recorded value to 0.",
      "Overflow DMG will not be recorded.",
      'The "Debtor" state only takes effect on the most recent target.',
      'The "Lure" state only takes effect on the most recently applied target.',
      "This True DMG is distributed evenly among all targets of this ability.",
      "This effect can trigger up to 1 time per turn, and this trigger count resets at the start of Ledger's turn.",
      "This effect triggers up to 1 time(s) per character.",
      "This value will be reset and re-accumulated after their Ultimate has been used.",
      'When Ledger uses Skill or when there are no enemy targets in the "Debtor" state on the field, Ledger immediately causes one enemy target with the highest Max HP on the field to become the "Debtor."',
      'When Ledger uses her Ultimate, she causes the primary target of her Ultimate to become "Debtor."',
      'When there is no "Lure" on the field, Trapper immediately makes the enemy target with the lowest HP on the field become the "Lure."',
      `When using the Talent's Follow-Up ATK, consumes all "Fuse Parts."`,
    ]);
    // None of the twelve states an amount, and every other sentence of the pages has a number no page gives it.
    expect(mine.filter((s) => real.some((r) => same(s, r))).filter((s) => /\d+(?:\.\d+)?%/.test(s))).toEqual([]);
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
