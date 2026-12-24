// @vitest-environment jsdom
/**
 * Currency Wars 3.0, stage 2, defect 5: Trailblazer (Elation) and Evanescia.
 *
 * Until this task the app said the Elation engine played their Elation effects and the engine had no kit for either.
 * Their effects are now typed abilities read from their own page for the position they stand in
 * (fight/elationAbilities.ts) and played by the fight's Elation state (elation.ts), and what is not played says so.
 *
 * Four levels, each on its own:
 * - the page reader on the offline fixture (roster-stage2.ts ELATION_PACK) and on rows written here;
 * - the Elation state driven by hand, with a host that only records (exact amounts, recipients, gates, caps, draws);
 * - whole fights played by simulateFight() (timing, Energy, the forced Skill's count);
 * - what the coverage record, the kit lines, the data check, the move reader and the preparation panel say.
 * Expected amounts are written out from the listed multipliers; only the ASSUMED constants are read from the code.
 * The fixture's synthetic amounts are test scaffolding, not evidence for either character. The real pages are read
 * only with CW_PACK set (a local snapshot, never committed).
 */
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ElationPanel } from "../../components/currencywars/Elation";
import { readPack } from "../../../scripts/cw-coverage-input";
import { catalogOf } from "../currencywars/catalog";
import { coverageOf } from "../currencywars/coverage";
import { createElation, ELATION_ASSUMED, ELATION_KITS, elationPageOf, elationPlayedSentences, elationPrep, type AhaState, type ElationAlly, type ElationHost, type ElationIn } from "../currencywars/elation";
import { simulateFight, type EnemyIn, type FighterIn, type FightIn, type FightOut, type Profile } from "../currencywars/engine";
import { ELATION_PAGE_ASSUMED, ELATION_PAGE_SOURCES, elationAttackEnergy, readElationPage, type ElationAbility, type ElationPage } from "../currencywars/fight/elationAbilities";
import { ENERGY_ASSUMED, energyCostOf, energyRoom } from "../currencywars/fight/energy";
import { kitEffect } from "../currencywars/kits";
import { moveSet } from "../currencywars/moves";
import type { CwAbility } from "../currencywars/parse";
import { profileFor, profileOf } from "../currencywars/profiles";
import type { CwPack } from "../currencywars/sim";
import { createRng } from "../warp/simulator";
import { fa, fe } from "./fixtures/cw/packs";
import { atStage1, STAGE1_ENERGY } from "./fixtures/cw/energy";
import { ELATION_PACK as pack, STAGE2_PACK } from "./fixtures/cw/roster-stage2";

const TB = "Trailblazer (Elation)", EV = "Evanescia";
const SCALE = ELATION_ASSUMED.damageScale;
const AOE = ELATION_ASSUMED.aoeTargets;
/** The wiki's Punchline multiplier, written out here on purpose. */
const pm = (p: number) => 1 + (5 * p) / (p + 240);
/** One Elation hit: listed percent × targets counted × base × the ASSUMED scale × Elation × the Punchline multiplier. */
const amount = (pct: number, points: number, o: { all?: boolean; base?: number; elation?: number } = {}) => (pct / 100) * (o.all ? AOE : 1) * (o.base ?? 10000) * SCALE * (o.elation ?? 1) * pm(points);
const costOf = (name: string) => pack.characters.find((c) => c.name === name)!.cost;
const pageOf = (name: string, stars: number, place: "on" | "off") => elationPageOf(pack.info![name], name, stars, place, costOf(name))!;
const kinds = (page: ElationPage | undefined) => (page?.abilities ?? []).map((a) => a.kind);
const ability = <K extends ElationAbility["kind"]>(page: ElationPage, kind: K, on?: string) => page.abilities.find((a) => a.kind === kind && (!on || ("on" in a && a.on === on))) as Extract<ElationAbility, { kind: K }> | undefined;
const row = (name: string, type: string, effect: string): CwAbility => ({ name, types: [type], effect });
const HAS = { ultimate: true, followUp: true };

// --------------------------------------------------------------------------------------------- the page reader

describe("defect 5: Elation abilities are read from the page of the position, by wording and star", () => {
  it("Trailblazer (Elation), On-Field: the gated Skill at 30/37/54%, the fixed 10 Energy and 3 Punchline, the aura by star", () => {
    for (const [stars, pct, aura] of [[1, 30, 20], [2, 37, 40], [3, 54, 80]] as const) {
      const page = pageOf(TB, stars, "on");
      expect(ability(page, "gated-hit", "skill")).toEqual({ kind: "gated-hit", on: "skill", hits: [{ pct, target: "all", count: 1 }], counts: "highest" });
      expect(ability(page, "attack-gain")).toEqual({ kind: "attack-gain", energy: 10, punchline: 3 });
      expect(ability(page, "aura")).toEqual({ kind: "aura", elation: aura, dealt: aura });
      // No Elation Skill row On-Field: a Talent names the Skill, so the character takes part and has no Skill to play.
      expect(page.skill).toBe("named");
      expect(kinds(page).sort()).toEqual(["attack-gain", "aura", "gated-hit"]);
      // The profile gives the fixed Energy per attack. No Ultimate is read On-Field in the fixture, as on no On-Field row.
      const p = profileFor(pack, TB, stars, "on", 3);
      expect(p.energyPerAttack).toBe(10);
      expect(p.energyPerAction).toBeUndefined();
      expect(p.elation).toBe(page);
    }
  });

  it("Trailblazer (Elation), Off-Field: the Ultimate's 5 Punchline and forced Skill, by position and not On-Field", () => {
    for (const [stars, fixed, banger] of [[1, 20, 15], [2, 30, 22], [3, 40, 32]] as const) {
      const page = pageOf(TB, stars, "off");
      expect(ability(page, "move-gain", "ultimate")).toEqual({ kind: "move-gain", on: "ultimate", punchline: 5, banger: 0 });
      expect(ability(page, "forced-skill")).toEqual({ kind: "forced-skill", banger: 20, punchline: fixed });
      expect(ability(page, "move-gain", "skill")).toEqual({ kind: "move-gain", on: "skill", punchline: 0, banger });
      expect(page.skill).toBe("listed");
    }
    // The Ultimate's abilities are the Off-Field page's. The On-Field page has no such row, and so no such ability.
    expect(kinds(pageOf(TB, 1, "on"))).not.toContain("forced-skill");
    expect(pageOf(TB, 1, "on").abilities.some((a) => a.kind === "move-gain")).toBe(false);
  });

  it("keeps both sources for the forced Skill and plays what the page it is given states", () => {
    const S = ELATION_PAGE_SOURCES.forcedSkill;
    expect(S.wiki).toMatchObject({ banger: 20, punchline: [20, 30, 40] });
    expect(S.unofficial).toMatchObject({ banger: 10, punchline: [20] });
    expect(S.fallback).toBe("wiki");
    expect(S.unresolved).toMatch(/10 or 20 Certified Banger/);
    // The offline fixture states the wiki's values (the repository's quotation of the page).
    expect([1, 2, 3].map((s) => ability(pageOf(TB, s, "off"), "forced-skill"))).toEqual(S.wiki.punchline.map((punchline) => ({ kind: "forced-skill", banger: S.wiki.banger, punchline })));
    // A page that states the unofficial values is played with those: 10 Certified Banger, 20 Punchline at every star.
    const other = (stars: number) => readElationPage([row("Ult", "Ultimate", 'If the target has Elation Skill, they additionally gain 10 point(s) of "Certified Banger" and immediately use their Elation Skill 1 time, taking into account a fixed amount of 20 Punchline.')], stars, HAS)!;
    expect([1, 2, 3, 4].map((s) => ability(other(s), "forced-skill"))).toEqual([1, 2, 3, 4].map(() => ({ kind: "forced-skill", banger: 10, punchline: 20 })));
  });

  it("Evanescia: the gated Skill, Ultimate and Master Fox amounts by position, at the 480 Energy her card lists", () => {
    // The Skill's Elation DMG is for the enemy the Skill attacked, and the Ultimate's second amount for the enemy the
    // Ultimate attacked at random: "attacked", not a single enemy the fight would choose again.
    for (const [stars, skill, all, one, fox, own] of [[1, 22, 32, 36, 28, 140], [2, 27, 40, 45, 35, 175], [3, 39, 58, 65, 50, 252]] as const) {
      const page = pageOf(EV, stars, "off");
      expect(ability(page, "gated-hit", "skill")).toEqual({ kind: "gated-hit", on: "skill", hits: [{ pct: skill, target: "attacked", count: 1 }], counts: "own" });
      expect(ability(page, "gated-hit", "ultimate")).toEqual({ kind: "gated-hit", on: "ultimate", hits: [{ pct: all, target: "all", count: 1 }, { pct: one, target: "attacked", count: 1 }], counts: "own", floor: "max-energy" });
      expect(ability(page, "gated-hit", "follow-up")).toEqual({ kind: "gated-hit", on: "follow-up", hits: [{ pct: fox, target: "all", count: 1 }], counts: "own" });
      expect(ability(page, "elation-skill")).toEqual({ kind: "elation-skill", hits: [{ pct: own, target: "all", count: 1 }], banger: 5 });
      expect(ability(page, "energy-banger")).toEqual({ kind: "energy-banger", toBanger: true, toEnergy: true, cap: 100 });
      expect(ability(page, "move-gain", "skill")).toEqual({ kind: "move-gain", on: "skill", punchline: 4, banger: 0 });
      expect(page.skill).toBe("listed");
      expect(profileFor(pack, EV, stars, "off", 2).ult).toMatchObject({ cost: 480 });
    }
    // On-Field her page has no Ultimate row, and her card lists the same 480 Energy: the fight casts an Ultimate at
    // that cost, so it keeps her Energy, converts it, and plays what the page gives to the Ultimate. (The first
    // version of this task read no number above 400 as a cost: no Ultimate, no Energy and no conversion On-Field.)
    for (const [stars, skill, all, one] of [[1, 18, 26, 30], [2, 22, 33, 38], [3, 31, 47, 54]] as const) {
      const page = pageOf(EV, stars, "on");
      expect(page.abilities).toEqual([
        { kind: "gated-hit", on: "skill", hits: [{ pct: skill, target: "attacked", count: 1 }], counts: "own" },
        { kind: "gated-hit", on: "ultimate", hits: [{ pct: all, target: "all", count: 1 }, { pct: one, target: "attacked", count: 1 }], counts: "own", floor: "max-energy" },
        { kind: "energy-banger", toBanger: true, toEnergy: true, cap: 100 },
      ]);
      expect(page.skill).toBe("named");
      expect(profileFor(pack, EV, stars, "on", 2).ult).toEqual({ cost: 480, aoe: false });
    }
    const on = pageOf(EV, 1, "on").claims;
    expect(on.filter((c) => c.status === "not-played").map((c) => c.reason)).toEqual([expect.stringMatching(/names Elation DMG without an amount, and none is made up/), expect.stringMatching(/lists no Elation Skill with an amount/)]);
    expect(on.find((c) => c.claimId === "elation-max-energy")!.reason).toMatch(/Max Energy is the Energy cost the fight casts the Ultimate at, the number the character's card lists\.$/);
    // The reasons say whom the two hits are for, and what is not settled about several enemies struck at random.
    expect(on.find((c) => c.claimId === "elation-gated-skill")!.reason).toMatch(/ASSUMED: it goes to the enemy the turn move was aimed at, when it still stands; nobody when it does not \(it is not moved to another enemy\)\.$/);
    expect(on.find((c) => c.part === "randomly attacked")!.reason).toMatch(/draws no number for this\. ASSUMED, because the page does not say whether each enemy struck at random takes it: it is dealt once, to the last enemy a random hit of that Ultimate struck that still stands; without a random hit, the enemy the Ultimate was aimed at; nobody when none stands\.$/);
  });

  it("which card numbers are an Energy cost is one rule, and 480 is one", () => {
    expect(ENERGY_ASSUMED.cost).toEqual({ min: 40, max: 480 });
    // Charges and "Newbud" are no Energy: the numbers other cards list beside these (8, 9, 12, 24 and 120,000).
    expect([8, 24, 39, 40, 160, 400, 480, 481, 120000, undefined].map(energyCostOf)).toEqual([undefined, undefined, undefined, 40, 160, 400, 480, undefined, undefined, undefined]);
    // A character can hold the simulator's 400, or the cost of their own Ultimate when a card lists more.
    expect([100, 400, 480].map(energyRoom)).toEqual([400, 400, 480]);
    // Without a cost on the card (the stage 2 roster's shorter On-Field page) nothing is cast, no Energy is kept, and
    // what the page gives to an Ultimate or turns into Energy is NOT PLAYED, each with that reason.
    expect(profileFor(STAGE2_PACK, EV, 1, "on", 2).ult).toBeUndefined();
    const bare = readElationPage(pack.info![EV].abilities!.find((g) => g.group === "On Field")!.list, 1, { ultimate: false, followUp: false })!;
    expect(bare.abilities).toEqual([{ kind: "gated-hit", on: "skill", hits: [{ pct: 18, target: "attacked", count: 1 }], counts: "own" }]);
    const not = bare.claims.filter((c) => c.status === "not-played").map((c) => c.reason);
    expect(not.filter((r) => /casts no Ultimate for this position/.test(r))).toHaveLength(2);
    expect(not.some((r) => /keeps Energy only for a position that casts an Ultimate/.test(r))).toBe(true);
  });

  it("the conversion as separate sentences: one bound for both directions, and a bound alone converts nothing", () => {
    // Evanescia's page states the two directions and the bound as three sentences (the unofficial page as one). These
    // are the tests' own wordings of the first two, and another number for the third.
    const toBanger = 'Energy Evanescia gains also gives her the same amount of "Certified Banger."';
    const toEnergy = '"Certified Banger" Evanescia gains also gives her the same amount of Energy.';
    const bound = 'The "Certified Banger" gained through this method in a single instance cannot exceed 80 points.';
    const read = (...sentences: string[]) => readElationPage([row("Evermore", "Talent", sentences.join(" "))], 1, HAS);
    const whole = read(toBanger, toEnergy, bound)!;
    expect(whole.abilities).toEqual([{ kind: "energy-banger", toBanger: true, toEnergy: true, cap: 80 }]);
    expect(whole.claims.map((c) => [c.status, c.claimId])).toEqual([["partial", "elation-energy-banger"], ["partial", "elation-banger-energy"], ["partial", "elation-banger-cap"]]);
    // The bound's reason says what it bounds, and that the second direction is the unofficial page's reading.
    expect(whole.claims[2].reason).toBe('One gain of Energy gives at most the listed 80 Certified Banger, and one gain of Certified Banger gives at most 80 Energy. The page\'s sentence bounds the Certified Banger. That the same number bounds the Energy is ASSUMED from the unofficial page (hsr.nanoka.cc/currency/role/150502, 4.7.55: the two "feed each other, at most 100 at a time").');
    expect(ELATION_PAGE_ASSUMED.conversionCap).toMatch(/^the page's number, for the Certified Banger one gain of Energy gives and for the Energy one gain of Certified Banger gives$/);
    // One direction alone: that direction, with the bound, and no word about the other.
    const oneWay = read(toBanger, bound)!;
    expect(oneWay.abilities).toEqual([{ kind: "energy-banger", toBanger: true, toEnergy: false, cap: 80 }]);
    expect(oneWay.claims[1]).toMatchObject({ status: "partial", reason: "One gain of Energy gives at most the listed 80 Certified Banger." });
    // The order of the sentences does not matter: the bound is settled once the row is read.
    expect(read(bound, toEnergy)!.abilities).toEqual([{ kind: "energy-banger", toBanger: false, toEnergy: true, cap: 80 }]);
    expect(read(bound, toEnergy)!.claims[0]).toMatchObject({ status: "partial", claimId: "elation-banger-cap" });
    // An incomplete page: the bound with nothing to bound. No ability, so no kit and no Elation fight, and the
    // sentence is NOT PLAYED. (It gave an ability with both directions off, a "partly played" claim and an Aha.)
    const alone = read(bound)!;
    expect(alone.abilities).toEqual([]);
    expect(alone.claims).toEqual([{ text: bound, status: "not-played", reason: "No sentence of this position's page that turns Energy into Certified Banger, or the reverse, was read, so there is nothing for this bound to limit." }]);
    expect(elationPrep([{ name: "Half", stars: 1, spd: 100, page: alone }], null, 300).active).toBe(false);
    // The same through a whole page, beside an ordinary Ultimate at an Energy cost: the profile has no ability to
    // play, the character starts no Aha, and the coverage record claims nothing for the sentence.
    const info = { ...pack.info![EV], field: "on" as const, offField: [], abilities: [{ group: "On Field", list: [row("Strike", "Ultimate", "Deals Physical DMG equal to 210%/260%/380% of Half's ATK to one designated enemy."), row("Evermore", "Talent", bound)] }] };
    const half = profileOf(info, "Half", 1, "on", 2);
    expect(half.ult).toMatchObject({ cost: 480 });
    expect(half.elation!.abilities).toEqual([]);
    expect(elationPrep([{ name: "Half", stars: 1, spd: 100, page: half.elation }], null, 300).active).toBe(false);
    const covered = coverageOf({ ...pack, characters: [{ name: "Half", cost: 2 }], info: { Half: info }, strategies: [] }).sentences.flatMap((s) => s.effects).find((e) => /cannot exceed 80 points/.test(e.clause))!;
    expect(covered).toMatchObject({ status: "not-played", reason: expect.stringMatching(/nothing for this bound to limit/) });
    expect(covered.claimId).toBeUndefined();
  });

  it("the Energy claim names every gain the page states for the move", () => {
    const gain = "Regenerates a fixed 12 Energy and gains 2/5/7 Punchline after using an attack.";
    const reason = (has: { ultimate: boolean; followUp: boolean; skillEnergy?: number }) => readElationPage([row("Gain", "Talent", gain)], 1, has)!.claims.find((c) => c.claimId === "elation-attack-energy")!.reason;
    expect(reason(HAS)).toMatch(/in place of the generic gain per action\. The page states no other gain for the move\. ASSUMED/);
    // A page that also states a gain for the Skill (the wiki's Off-Field Trailblazer does): both are named, with the sum.
    expect(reason({ ...HAS, skillEnergy: 25 })).toMatch(/in place of the generic gain per action\. The page also states that the Skill regenerates 25 Energy: a turn move that is used gives both \(37\), and an Ultimate the fixed 12 alone\. ASSUMED/);
    expect(reason({ ...HAS, skillEnergy: 25 })).not.toMatch(/no other gain/);
    // Through the page itself: a Skill row that states its Energy is what the reader is told, and what the profile gives.
    const info = { ...pack.info![TB], abilities: pack.info![TB].abilities!.map((g) => (g.group === "Off Field" ? { ...g, list: [...g.list, row("Storm", "Skill", "Skill regenerates 25 Energy.")] } : g)) };
    expect(profileOf(info, TB, 1, "off", 3).energyPerAction).toBe(25);
    expect(profileOf(info, TB, 1, "off", 3).energyPerAttack).toBe(10);
    expect(elationPageOf(info, TB, 1, "off", 3)!.claims.find((c) => c.claimId === "elation-attack-energy")!.reason).toMatch(/also states that the Skill regenerates 25 Energy: a turn move that is used gives both \(35\)/);
    expect(pageOf(TB, 1, "off").claims.find((c) => c.claimId === "elation-attack-energy")!.reason).toMatch(/The page states no other gain for the move\./);
  });

  it("the SPD a page states for the Off-Field Skill is read in both wordings the pages use", () => {
    // The Trailblazer's Off-Field page says "takes action at", most pages "acts at". Only the second was read, so the
    // Off-Field Trailblazer acted at 100% SPD, and Aha's SPD was worked out from that. (Other numbers than the page's.)
    const withPace = (sentence: string) => ({ ...pack.info![TB], abilities: pack.info![TB].abilities!.map((g) => (g.group === "Off Field" ? { ...g, list: [row("Pace", "Skill", sentence), ...g.list] } : g)) });
    for (const sentence of ["The Trailblazer takes action at 150%/190%/230% SPD.", "The Trailblazer acts at 150%/190%/230% SPD."]) {
      const info = withPace(sentence);
      expect([1, 2, 3].map((s) => profileOf(info, TB, s, "off", 3).spdMult)).toEqual([1.5, 1.9, 2.3]);
      expect(kitEffect(info, TB, 2, "off", 3).lines.find((l) => l.text === sentence)).toMatchObject({ effect: "acts at 190% SPD" });
      const covered = coverageOf({ ...pack, characters: [{ name: TB, cost: 3 }], info: { [TB]: info }, strategies: [] }).sentences.flatMap((s) => s.effects).find((e) => e.clause === sentence)!;
      expect(covered).toMatchObject({ status: "partial", claimId: "turn-speed" });
      // In a fight: a turn every 10,000 / 150, and Aha at 80 + 150 / 5 = 110 SPD.
      const out = play(elFight([fa("Front", 0, 0, { maxHp: 1e9, idle: true }), fighter(TB, 1, "off", 0, profileOf(info, TB, 1, "off", 3))], { limit: 180 }));
      expect(out.events.filter((e) => e.effect === "a1:turn").map((e) => Math.round(e.t! * 100) / 100)).toEqual([66.67, 133.33]);
      expect(at(out, "aha")[0].t).toBeCloseTo(10000 / 110, 9);
    }
    expect(profileFor(pack, TB, 1, "off", 3).spdMult).toBeUndefined();
  });

  it("makes up no amount: a star the page lists no value for is NOT PLAYED, and a listed fourth value is used", () => {
    // Trailblazer (Elation)'s lists end at three stars.
    const four = pageOf(TB, 4, "on");
    expect(kinds(four)).toEqual(["attack-gain"]);
    expect(four.claims.filter((c) => /lists no amount for this star/.test(c.reason)).map((c) => c.status)).toEqual(["not-played", "not-played"]);
    expect(ability(pageOf(TB, 4, "off"), "forced-skill")).toBeUndefined();
    // A list that ends before the star leaves that amount out and nothing else: the fixed Energy of the same sentence
    // is one number for every star and is still given (it was dropped with the Punchline, and the generic gain came back).
    const listed = (stars: number) => readElationPage([row("Gain", "Talent", "Regenerates a fixed 12 Energy and gains 2/5/7 Punchline after using an attack.")], stars, HAS)!;
    expect(listed(3).abilities).toEqual([{ kind: "attack-gain", energy: 12, punchline: 7 }]);
    expect(listed(4).abilities).toEqual([{ kind: "attack-gain", energy: 12, punchline: 0 }]);
    expect(listed(4).claims.map((c) => [c.part, c.status, c.claimId])).toEqual([["Energy", "partial", "elation-attack-energy"], ["Punchline", "not-played", undefined]]);
    expect(listed(4).claims[1].reason).toMatch(/lists no amount for this star/);
    expect(elationAttackEnergy(listed(4))).toBe(12);
    // Evanescia's Elation Skill lists a fourth value; her synthetic riders do not.
    const ev = pageOf(EV, 4, "off");
    expect(ability(ev, "elation-skill")).toEqual({ kind: "elation-skill", hits: [{ pct: 392, target: "all", count: 1 }], banger: 5 });
    expect(ev.abilities.some((a) => a.kind === "gated-hit")).toBe(false);
  });

  it("reads wording, not names or Elation words: no form, no ability and no claim", () => {
    // Elation words in sentences that are none of the forms.
    expect(readElationPage([row("Loose", "Talent", 'Gains 999 Punchline. Has a chance to gain "Certified Banger" when Aha laughs. Deals Fire Elation DMG equal to 50% to the enemy with the highest HP.')], 1, HAS)).toBeUndefined();
    // The riders count only under the row's own "while holding" line.
    expect(readElationPage([row("No gate", "Talent", "Using her Skill deals 18%/22%/31% Physical Elation DMG to the attacked enemy target.")], 1, HAS)).toBeUndefined();
    // The same sentence under another name is the same ability: the reader never sees who the character is.
    const any = readElationPage([row("Gate", "Talent", 'While Someone holds "Certified Banger":\nUsing her Skill deals 18%/22%/31% Physical Elation DMG to the attacked enemy target.')], 2, HAS)!;
    expect(any.abilities).toEqual([{ kind: "gated-hit", on: "skill", hits: [{ pct: 22, target: "attacked", count: 1 }], counts: "own" }]);
    // A character of the table keeps the table's kit: no page abilities are read for them.
    expect(ELATION_KITS["Yao Guang"]).toBeTruthy();
    expect(elationPageOf(pack.info!["Yao Guang"], "Yao Guang", 2, "off", 3)).toBeUndefined();
  });
});

// --------------------------------------------------------------------------------------------- the state on its own

interface Dealt { ally: number; amount: number; all: boolean; lucky: boolean; text: string; attack: number; aim?: string }
interface Note { kind: string; ally?: number; text: string; punchline?: number }
const member = (name: string, stars: number, place: "on" | "off", more: Partial<ElationAlly> = {}): ElationAlly => ({ name, cost: 3, stars, place, lucky: 0, luckyDmg: 0, ...more });
const holder = (name: string, stars: number, place: "on" | "off", more: Partial<ElationAlly> = {}) => member(name, stars, place, { page: pageOf(name, stars, place), ...more });
const AHA_ALLY: ElationAlly = { name: "Aha", cost: 5, stars: 1, place: "on", lucky: 0, luckyDmg: 0, helper: true };

/** The Elation state of a fight with a host that records what it is asked to do and decides nothing. */
function bench(members: ElationAlly[], o: { bond?: AhaState | null; base?: number[]; roll?: () => number; flat?: boolean; maxEnergy?: number[]; onAttack?: () => void } = {}) {
  const allies = [...members, AHA_ALLY];
  const setup: ElationIn = { aha: members.length, bond: o.bond ?? null, base: [...members.map((_, i) => o.base?.[i] ?? 10000), 0], ahaBase: 10000, cartridge: 1 };
  const hits: Dealt[] = [], notes: Note[] = [], energy: { ally: number; n: number }[] = [];
  // `aim`: whether the enemy the ally's last turn move ("skill") or Ultimate attacked still stands (the engine keeps it).
  const state = { live: true, targets: true, attacks: 0, rolls: 0, aim: { skill: true, ultimate: true } };
  const host: ElationHost = {
    rng: () => { state.rolls++; return (o.roll ?? (() => 0.99))(); },
    flat: !!o.flat, luckyCut: 0, smirk: 0,
    live: () => state.live,
    targets: () => state.targets,
    aimed: (_ally, move) => state.aim[move],
    attack(ally) {
      if (!state.live || !state.targets) return null;
      const attack = ++state.attacks;
      o.onAttack?.();
      return {
        hit(n, h) {
          if (!state.live || !state.targets || (h.aim && !state.aim[h.aim])) return 0;
          hits.push({ ally, amount: n, all: !!h.all, lucky: !!h.lucky, text: typeof h.text === "function" ? h.text(!!h.lucky) : h.text, attack, ...(h.aim && { aim: h.aim }) });
          return n;
        },
        end() {},
      };
    },
    note: (e) => { if (!state.live) throw new Error(`a note was written after the fight ended: ${e.text}`); notes.push(e); },
    turn: () => undefined,
    dispel: () => [],
    amplify: () => undefined,
    // As the engine does: every Energy gain is told to the Elation state, the ones the state itself gives too.
    energize: (ally, n) => { energy.push({ ally, n }); el.energized(ally, n); },
    maxEnergy: (i) => o.maxEnergy?.[i] ?? 0,
  };
  const el = createElation(setup, allies, () => 100, host);
  const said = (kind: string) => notes.filter((n) => n.kind === kind).map((n) => n.text);
  const by = (ally: number) => hits.filter((h) => h.ally === ally);
  /** The squad's Punchline after the last note that states it. */
  const punchline = () => [...notes].reverse().find((n) => n.kind === "punchline")?.punchline;
  return { el, hits, notes, energy, state, said, by, punchline };
}

describe("defect 5, Trailblazer (Elation) in the Elation state", () => {
  it("On-Field: the gated Skill hits all enemies at the listed percent, counting the highest Certified Banger in the squad", () => {
    for (const [stars, pct, aura] of [[1, 30, 20], [2, 37, 40], [3, 54, 80]] as const) {
      const b = bench([holder(TB, stars, "on"), member("Pearl", 2, "off")]);
      b.el.start();
      // Both start with 20 Certified Banger. Pearl's move gives her 15 more: she holds 35, the Trailblazer 20.
      b.el.acted(1);
      b.el.acted(0);
      expect(b.by(0)).toHaveLength(1);
      const hit = b.by(0)[0];
      // 35 is counted, not the Trailblazer's own 20. Elation: the aura's, for an Elation member.
      expect(hit.amount).toBeCloseTo(amount(pct, 35, { all: true, elation: 1 + aura / 100 }), 9);
      expect(hit.amount).not.toBeCloseTo(amount(pct, 20, { all: true, elation: 1 + aura / 100 }), 3);
      expect(hit).toMatchObject({ all: true, lucky: false, text: `${TB} · Elation DMG with the Skill (35 Certified Banger counted)` });
      // The attack's Punchline comes after the Skill, once. The state gives no Energy: that is the profile's fixed gain.
      expect(b.said("punchline").slice(-1)).toEqual([`${TB} (attack): +3 Punchline (5)`]);
      expect(b.energy).toEqual([]);
      expect(b.state.rolls).toBe(0);
    }
  });

  it("the gate is the Trailblazer's own Certified Banger, which lasts 2 of their turns", () => {
    const b = bench([holder(TB, 1, "on"), member("Pearl", 2, "off")]);
    b.el.start();
    b.el.acted(1);
    for (let i = 0; i < 4; i++) b.el.acted(0);
    // Two turns with the 20 from the start. Then none of their own, while Pearl still holds hers: no hit.
    expect(b.by(0)).toHaveLength(2);
    // The Punchline of an attack needs no Certified Banger: four attacks, four gains.
    expect(b.said("punchline").filter((t) => t.startsWith(`${TB} (attack): +3 Punchline`))).toHaveLength(4);
    // An Aha Instant gives the participants Certified Banger again: the next Skill is gated open.
    b.el.instant();
    b.el.acted(0);
    expect(b.by(0)).toHaveLength(3);
  });

  it("draws one Lucky Strike roll for a hit that is played and none for one that is not", () => {
    const roll = { n: 0 };
    const b = bench([holder(TB, 1, "on", { lucky: 0.5, luckyDmg: 0.2 })], { roll: () => (roll.n++ === 0 ? 0.1 : 0.9) });
    b.el.start();
    b.el.acted(0);
    expect(b.state.rolls).toBe(1);
    expect(b.by(0)[0]).toMatchObject({ lucky: true, text: `${TB} · Elation DMG with the Skill (20 Certified Banger counted) (Lucky Strike!)` });
    expect(b.by(0)[0].amount).toBeCloseTo(amount(30, 20, { all: true, elation: 1.2 }) * 2.2, 9);
    // Nobody left to hit: the Skill adds nothing and draws nothing. The attack's Punchline is still gained.
    b.state.targets = false;
    b.el.acted(0);
    expect(b.state.rolls).toBe(1);
    expect(b.by(0)).toHaveLength(1);
    expect(b.punchline()).toBe(1 + 3 + 3);
    // The fight is over: nothing is played or written (the bench throws on a note).
    b.state.live = false;
    b.el.acted(0);
    b.el.ultimate(0);
    b.el.followedUp(0);
    b.el.energized(0, 30);
    expect(b.state.rolls).toBe(1);
  });

  it("That Smile Hits Different: Elation for the squad's Elation members, DMG dealt for the others, in both positions", () => {
    for (const place of ["on", "off"] as const) for (const [stars, aura] of [[1, 0.2], [2, 0.4], [3, 0.8]] as const) {
      const squad = [holder(TB, stars, place), member("Kafka", 2, "on"), member("Sparxie", 2, "off"), member("Bystander", 2, "on", { idle: true })];
      const b = bench(squad);
      // DMG dealt: the squad's characters without an Elation kit. Not the holder, not an Elation member, not an idle
      // unit, not Aha.
      expect([0, 1, 2, 3, 4].map((i) => b.el.dealt(i))).toEqual([0, aura, 0, 0, 0]);
      // Elation: Sparxie's Certified Banger hit (75% at 2 stars, her 20 from the start) is larger by exactly the aura.
      b.el.start();
      b.el.acted(2);
      const plain = bench([member("Kafka", 2, "on"), member("Sparxie", 2, "off")]);
      plain.el.start();
      plain.el.acted(1);
      expect(plain.by(1)[0].amount).toBeCloseTo(amount(75, 20), 9);
      expect(b.by(2)[0].amount).toBeCloseTo(amount(75, 20, { elation: 1 + aura }), 9);
      expect(plain.el.dealt(0)).toBe(0);
    }
  });

  it("Off-Field Ultimate: 5 Punchline, then one On-Field ally gains 20 Certified Banger and uses their Elation Skill once with the fixed Punchline", () => {
    for (const [stars, fixed, aura] of [[1, 20, 0.2], [2, 30, 0.4], [3, 40, 0.8]] as const) {
      // Sparxie and Pearl are On-Field with an Elation Skill; Yao Guang, with the largest base, is Off-Field.
      const b = bench([holder(TB, stars, "off", { hasUltimate: true }), member("Sparxie", 2, "on"), member("Pearl", 2, "on"), member("Yao Guang", 2, "off")], { base: [10000, 10000, 5000, 99999] });
      b.el.start();
      expect(b.punchline()).toBe(4);
      b.el.ultimate(0);
      // 5 for the Ultimate and 3 for the attack it is. The forced Skill counts the fixed amount and uses none up.
      expect(b.said("punchline").slice(-2)).toEqual([`${TB} (Ultimate): +5 Punchline (9)`, `${TB} (attack): +3 Punchline (12)`]);
      expect(b.punchline()).toBe(12);
      expect(b.said("banger")).toEqual([`${TB} (Ultimate): +20 Certified Banger → Sparxie.`]);
      expect(b.said("elation")).toEqual(["Sparxie: Elation Skill (forced by an Ultimate)"]);
      expect(b.said("aha")).toEqual([]);
      // Sparxie's Skill at 2 stars: 62.5% to all enemies, then 20 hits of 31.2%, as one attack. Nobody else hits.
      // Her Elation: the aura's, and Yao Guang's Zone for the squad (24% × (1 + 120.5%) at 2 stars).
      const elation = 1 + aura + 0.24 * (1 + 1.205);
      expect(b.hits.map((h) => h.ally)).toEqual(Array.from({ length: 21 }, () => 1));
      expect(new Set(b.hits.map((h) => h.attack)).size).toBe(1);
      expect(b.hits[0].amount).toBeCloseTo(amount(62.5, fixed, { all: true, elation }), 9);
      for (const h of b.hits.slice(1)) expect(h.amount).toBeCloseTo(amount(31.2, fixed, { elation }), 9);
      // The 20 are hers now: her own move's Certified Banger hit counts 40 (20 from the start), and Pearl got none.
      b.el.acted(1);
      expect(b.by(1).slice(-1)[0].amount).toBeCloseTo(amount(75, 40, { elation }), 9);
      // One cast, one Skill.
      b.el.ultimate(0);
      expect(b.said("elation")).toHaveLength(2);
      expect(b.said("banger")).toHaveLength(2);
    }
  });

  it("an Ultimate the fight plays without damage is no attack: its 5 Punchline, and none for an attack", () => {
    const b = bench([holder(TB, 1, "off"), member("Sparxie", 2, "on")]);
    b.el.start();
    b.el.ultimate(0);
    expect(b.said("punchline").slice(-1)).toEqual([`${TB} (Ultimate): +5 Punchline (7)`]);
  });

  it("designates nobody without an On-Field ally whose Elation Skill the fight can play, and uses no Skill on an empty wave", () => {
    // Only Off-Field Skill users, and an On-Field Evanescia whose page names a Skill and lists none.
    const none = bench([holder(TB, 1, "off", { hasUltimate: true }), member("Yao Guang", 2, "off"), holder(EV, 1, "on")]);
    none.el.start();
    none.el.ultimate(0);
    expect(none.said("elation")).toEqual([]);
    expect(none.said("banger")).toEqual([]);
    expect(none.hits).toEqual([]);
    expect(none.punchline()).toBe(3 + 5 + 3);
    // Nobody to hit: the ally is given the Certified Banger and the Skill is not used, now or later. No draw.
    const empty = bench([holder(TB, 1, "off", { hasUltimate: true }), member("Sparxie", 2, "on", { lucky: 0.5 })]);
    empty.el.start();
    empty.state.targets = false;
    empty.el.ultimate(0);
    expect(empty.said("banger")).toEqual([`${TB} (Ultimate): +20 Certified Banger → Sparxie.`]);
    expect(empty.said("elation")).toEqual([]);
    expect(empty.hits).toEqual([]);
    expect(empty.state.rolls).toBe(0);
    empty.state.targets = true;
    empty.el.attacked(0);
    expect(empty.said("elation")).toEqual([]);
  });

  it("a forced Skill cannot set off another: not from inside itself, and not through a target that can force one too", () => {
    const forcing: ElationPage = { skill: "none", aha: false, abilities: [{ kind: "forced-skill", banger: 20, punchline: 20 }], claims: [] };
    const both: ElationPage = { skill: "listed", aha: false, claims: [], abilities: [{ kind: "forced-skill", banger: 20, punchline: 20 }, { kind: "elation-skill", hits: [{ pct: 100, target: "all", count: 1 }], banger: 0 }] };
    // The target's page can force a Skill as well. Being forced is not casting an Ultimate: one grant, one Skill.
    const chain = bench([member("Caller", 1, "off", { page: forcing }), member("Echo", 1, "on", { page: both }), member("Sparxie", 2, "on")], { base: [10000, 20000, 10000] });
    chain.el.start();
    chain.el.ultimate(0);
    expect(chain.said("elation")).toEqual(["Echo: Elation Skill (forced by an Ultimate)"]);
    expect(chain.said("banger")).toEqual(["Caller (Ultimate): +20 Certified Banger → Echo."]);
    expect(chain.hits.map((h) => [h.ally, h.amount])).toEqual([[1, amount(100, 20, { all: true, base: 20000 })]]);
    // An Ultimate reported while the forced Skill is being played (it never is by the engine) starts no second one.
    let again = 0;
    const re = bench([member("Caller", 1, "off", { page: forcing }), member("Echo", 1, "on", { page: both })], { onAttack: () => { if (again++ < 3) re.el.ultimate(0); } });
    re.el.start();
    re.el.ultimate(0);
    expect(re.said("elation")).toHaveLength(1);
    expect(re.said("banger")).toHaveLength(1);
    expect(re.hits).toHaveLength(1);
  });

  it("Off-Field: their own Elation Skill in an Aha Instant, before the participants with a known Participant ID", () => {
    const b = bench([member("Yao Guang", 2, "off"), holder(TB, 1, "off")]);
    b.el.start();
    b.el.instant();
    expect(b.said("elation")).toEqual([`${TB}: Elation Skill`, "Yao Guang: Elation Skill"]);
    // Six hits of 25% and a final 80% shared once (not counted for two targets). Yao Guang's Zone and the aura are in
    // the Trailblazer's Elation: 24% × (1 + 120.5%) for the squad, and 20%.
    const elation = 1 + 0.24 * (1 + 1.205) + 0.2;
    const mine = b.by(1);
    expect(mine.map((h) => h.all)).toEqual([false, false, false, false, false, false, true]);
    for (const h of mine.slice(0, 6)) expect(h.amount).toBeCloseTo(amount(25, 2, { elation }), 9);
    expect(mine[6].amount).toBeCloseTo(amount(80, 2, { elation }), 9);
    expect(b.said("banger").slice(-1)).toEqual([`Certified Banger 2 → ${TB}, Yao Guang (2 turns).`]);
  });
});

describe("defect 5, Evanescia in the Elation state", () => {
  it("Off-Field: Energy gives as much Certified Banger, at most 100 at a time, and what one gives is never turned back", () => {
    const b = bench([holder(EV, 1, "off"), member("Kafka", 2, "on")], { maxEnergy: [100] });
    b.el.start();
    // The 20 Certified Banger of the start give 20 Energy. That Energy is told back to the state and gives none.
    expect(b.energy).toEqual([{ ally: 0, n: 20 }]);
    expect(b.said("banger")).toEqual([]);
    b.el.energized(0, 30);
    b.el.energized(0, 250);
    expect(b.said("banger")).toEqual([`${EV}: +30 Certified Banger from 30 Energy.`, `${EV}: +100 Certified Banger from 250 Energy.`]);
    // Certified Banger from Energy gives no Energy back.
    expect(b.energy).toEqual([{ ally: 0, n: 20 }]);
    // Another character's Energy is their own, and no Energy is none.
    b.el.energized(1, 30);
    b.el.energized(0, 0);
    expect(b.said("banger")).toHaveLength(2);
    // She holds 20 + 30 + 100: her Skill's Elation DMG counts 150, to the enemy the Skill attacked, and her Skill's 4
    // Punchline follows.
    b.el.acted(0);
    expect(b.by(0).map((h) => [h.all, h.aim, h.text])).toEqual([[false, "skill", `${EV} · Elation DMG with the Skill (150 Certified Banger counted)`]]);
    expect(b.by(0)[0].amount).toBeCloseTo(amount(22, 150), 9);
    expect(b.said("punchline").slice(-1)).toEqual([`${EV} (Skill): +4 Punchline (5)`]);
  });

  it("the bound holds in both directions: Certified Banger above it gives only that much Energy", () => {
    // An Aha Instant that counts 111 Punchline gives her 111 Certified Banger, and 100 Energy for it, not 111. (With
    // the bound on one direction only, the page's separate sentences gave 111 Energy.)
    const b = bench([holder(EV, 1, "off")], { maxEnergy: [480] });
    b.el.start();
    b.el.instant(111);
    // 20 at the start, 5 for her Elation Skill, then the Instant's 111.
    expect(b.energy).toEqual([{ ally: 0, n: 20 }, { ally: 0, n: 5 }, { ally: 0, n: 100 }]);
    expect(b.said("banger").slice(-1)).toEqual([`Certified Banger 111 → ${EV} (2 turns).`]);
    // The Certified Banger itself is not cut: her next Skill counts 20 + 5 + 111.
    b.el.acted(0);
    expect(b.by(0).slice(-1)[0].text).toBe(`${EV} · Elation DMG with the Skill (136 Certified Banger counted)`);
    // The page's own three sentences, in the tests' wording and with a bound of 80: 80 both ways.
    const separate = readElationPage([row("Evermore", "Talent", 'Energy Evanescia gains also gives her the same amount of "Certified Banger." "Certified Banger" Evanescia gains also gives her the same amount of Energy. The "Certified Banger" gained through this method in a single instance cannot exceed 80 points.')], 1, HAS)!;
    const s = bench([member(EV, 1, "off", { page: separate })], { maxEnergy: [480] });
    s.el.start();
    // No Elation Skill is named on this page: she is a member and no participant, so the start gives her nothing.
    expect(s.energy).toEqual([]);
    s.el.energized(0, 250);
    expect(s.said("banger")).toEqual([`${EV}: +80 Certified Banger from 250 Energy.`]);
    expect(s.energy).toEqual([]);
    // One direction only: Certified Banger from Energy, and no Energy for Certified Banger.
    const oneWay = readElationPage([row("Evermore", "Talent", 'Energy Evanescia gains also gives her the same amount of "Certified Banger."'), row("Skill", "Elation Skill", "Deals Physical Elation DMG equal to 50% to all enemies.")], 1, HAS)!;
    const w = bench([member(EV, 1, "off", { page: oneWay })], { maxEnergy: [480] });
    w.el.start();
    w.el.instant(111);
    expect(w.energy).toEqual([]);
    w.el.energized(0, 250);
    expect(w.said("banger").slice(-1)).toEqual([`${EV}: +250 Certified Banger from 250 Energy.`]);
  });

  it("the Ultimate counts her Certified Banger or the Energy cost of the Ultimate, whichever is more, in both positions", () => {
    for (const [place, all, one] of [["off", 32, 36], ["on", 26, 30]] as const) for (const [cost, counted] of [[100, 150], [480, 480]] as const) {
      const b = bench([holder(EV, 1, place, { hasUltimate: true })], { maxEnergy: [cost] });
      b.el.start();
      b.el.energized(0, 30);
      b.el.energized(0, 100);
      b.el.ultimate(0);
      // One attack: the amount for all enemies, then the amount for the enemy the Ultimate attacked at random.
      expect(b.hits.map((h) => [h.all, h.aim])).toEqual([[true, undefined], [false, "ultimate"]]);
      expect(new Set(b.hits.map((h) => h.attack)).size).toBe(1);
      expect(b.hits[0].amount).toBeCloseTo(amount(all, counted, { all: true }), 9);
      expect(b.hits[1].amount).toBeCloseTo(amount(one, counted), 9);
      if (place === "on") continue;
      // Master Fox's Follow-Up ATK: her own Certified Banger, no floor.
      b.el.followedUp(0);
      expect(b.hits[2]).toMatchObject({ all: true, text: `${EV} · Elation DMG with the Follow-Up ATK (150 Certified Banger counted)` });
      expect(b.hits[2].amount).toBeCloseTo(amount(28, 150, { all: true }), 9);
    }
  });

  it("a hit for the enemy a move attacked is not moved to another enemy, and draws nothing when that enemy is down", () => {
    const roll = { n: 0 };
    const b = bench([holder(EV, 1, "off", { hasUltimate: true, lucky: 0.5 })], { maxEnergy: [480], roll: () => { roll.n++; return 0.9; } });
    b.el.start();
    // The enemy the Ultimate attacked at random no longer stands: the amount for all enemies is dealt, with its one
    // Lucky Strike roll, and the second amount is neither dealt nor rolled for.
    b.state.aim.ultimate = false;
    b.el.ultimate(0);
    expect(b.hits.map((h) => [h.all, h.aim])).toEqual([[true, undefined]]);
    expect(roll.n).toBe(1);
    // The enemy the Skill attacked is down: its Elation DMG is not used at all. No attack is opened and nothing drawn.
    b.state.aim.skill = false;
    const attacks = b.state.attacks;
    b.el.acted(0);
    expect(b.hits).toHaveLength(1);
    expect(b.state.attacks).toBe(attacks);
    expect(roll.n).toBe(1);
    // The Skill's Punchline does not depend on it.
    expect(b.said("punchline").slice(-1)).toEqual([`${EV} (Skill): +4 Punchline (5)`]);
    // Standing again: one hit each, one roll each.
    b.state.aim = { skill: true, ultimate: true };
    b.el.acted(0);
    expect(b.hits.slice(-1)[0]).toMatchObject({ all: false, aim: "skill" });
    expect(roll.n).toBe(2);
  });

  it("without Certified Banger of her own nothing is added: the Skill, the Ultimate with its floor, the Follow-Up ATK", () => {
    const b = bench([holder(EV, 1, "off", { hasUltimate: true })], { maxEnergy: [400] });
    b.el.start();
    b.el.acted(0);
    b.el.acted(0);
    expect(b.by(0)).toHaveLength(2);
    // The 20 of the start have run out and no Energy was gained.
    b.el.acted(0);
    b.el.ultimate(0);
    b.el.followedUp(0);
    expect(b.by(0)).toHaveLength(2);
    // The Skill's own Punchline needs no Certified Banger.
    expect(b.said("punchline").filter((t) => t.startsWith(`${EV} (Skill): +4 Punchline`))).toHaveLength(3);
  });

  it("Off-Field: her Elation Skill in an Aha Instant, first in the order, with its 5 Certified Banger", () => {
    const b = bench([member("Yao Guang", 2, "off"), holder(EV, 1, "off")]);
    b.el.start();
    b.el.instant();
    expect(b.said("elation")).toEqual([`${EV}: Elation Skill`, "Yao Guang: Elation Skill"]);
    const mine = b.by(1);
    expect(mine).toHaveLength(1);
    expect(mine[0].all).toBe(true);
    expect(mine[0].amount).toBeCloseTo(amount(140, 2, { all: true, elation: 1 + 0.24 * (1 + 1.205) }), 9);
    expect(b.said("banger")).toEqual([`${EV}: +5 Certified Banger (Elation Skill).`, `Certified Banger 2 → ${EV}, Yao Guang (2 turns).`]);
    // Every gain of Certified Banger gave as much Energy: 20 at the start, 5 for the Skill, 2 after the Instant.
    expect(b.energy).toEqual([{ ally: 1, n: 20 }, { ally: 1, n: 5 }, { ally: 1, n: 2 }]);
  });

  it("On-Field: the Skill's and the Ultimate's Elation DMG and the conversion, and she takes part in the Instant with no Skill of her own to play", () => {
    const b = bench([holder(EV, 1, "on", { hasUltimate: true })], { maxEnergy: [480] });
    b.el.start();
    expect(b.punchline()).toBe(1);
    // The conversion is her On-Field page's too, now that the fight keeps her Energy there: 20 Energy for the start's
    // Certified Banger, and 30 Certified Banger for 30 Energy.
    expect(b.energy).toEqual([{ ally: 0, n: 20 }]);
    b.el.energized(0, 30);
    expect(b.said("banger")).toEqual([`${EV}: +30 Certified Banger from 30 Energy.`]);
    b.el.acted(0);
    expect(b.by(0).map((h) => [h.amount, h.aim])).toEqual([[amount(18, 50), "skill"]]);
    // The Ultimate: 26% to all enemies and 30% to the enemy it attacked, counting the 480 it was cast at (she holds 50).
    b.el.ultimate(0);
    expect(b.by(0).slice(1).map((h) => [h.all, h.aim])).toEqual([[true, undefined], [false, "ultimate"]]);
    expect(b.by(0)[1].amount).toBeCloseTo(amount(26, 480, { all: true }), 9);
    expect(b.by(0)[2].amount).toBeCloseTo(amount(30, 480), 9);
    // No Follow-Up ATK with listed numbers On-Field in this fixture: nothing rides on one.
    b.el.followedUp(0);
    expect(b.by(0)).toHaveLength(3);
    // The Instant: she is a participant (no Let There Be Laughter), uses no Skill and is given the Certified Banger.
    b.el.instant();
    expect(b.said("elation")).toEqual([]);
    expect(b.said("laughter")).toEqual([]);
    expect(b.hits).toHaveLength(3);
    expect(b.said("banger").slice(-1)).toEqual([`Certified Banger 1 → ${EV} (2 turns).`]);
    expect(b.energy.slice(-1)).toEqual([{ ally: 0, n: 1 }]);
    // Her next Skill counts what she still holds: the start's 20 and the 30 from Energy, each with one turn left, and
    // the Instant's 1.
    b.el.acted(0);
    expect(b.by(0)[3].amount).toBeCloseTo(amount(18, 51), 9);
  });
});

describe("defect 5: who makes a fight an Elation fight", () => {
  const spd = 100;
  it("either character alone does, when their page gives them Elation abilities; a name or a word alone does not", () => {
    for (const name of [TB, EV]) for (const place of ["on", "off"] as const) {
      const prep = elationPrep([{ name, stars: 1, spd, page: pageOf(name, 1, place) }], null, 300);
      // Aha keeps time (the Aha Instant's clock), with no Elation Bond. The character is the one participant, and
      // their place in the order is marked as not known.
      expect(prep).toMatchObject({ active: true, participants: [name], unknownId: [name], punchlineStart: 1, bond: null });
      expect(prep.ahaSpd).toBeCloseTo(80 + spd / 5, 9);
    }
    // No page (a pack without character data, as in the Astral Express scenarios): the name does nothing.
    for (const name of [TB, EV]) expect(elationPrep([{ name, stars: 1, spd }], null, 300).active).toBe(false);
    // A page whose only Elation sentences are NOT PLAYED gives no kit either.
    const words = readElationPage([row("Summary", "Talent", 'While holding "Certified Banger", Skill and Ultimate add Elation DMG.')], 1, HAS)!;
    expect(words.abilities).toEqual([]);
    expect(elationPrep([{ name: EV, stars: 1, spd, page: words }], null, 300).active).toBe(false);
  });

  it("the stage 2 roster's own shorter pages are read the same way, and a summary alone gives Evanescia no kit", () => {
    const of = (name: string, place: "on" | "off") => elationPageOf(STAGE2_PACK.info![name], name, 1, place, costOf(name));
    expect(kinds(of(TB, "on")).sort()).toEqual(["attack-gain", "aura", "gated-hit"]);
    // No sentence there names an Elation Skill: the abilities make the character a member, and no participant.
    expect(of(TB, "on")!.skill).toBe("none");
    expect(elationPrep([{ name: TB, stars: 1, spd, page: of(TB, "on") }], null, 300)).toMatchObject({ active: true, participants: [] });
    expect(kinds(of(TB, "off")).sort()).toEqual(["forced-skill", "move-gain"]);
    // On-Field that roster has only her summary and the conversion: nothing to play, so no kit and no Aha.
    expect(of(EV, "on")).toMatchObject({ skill: "none", abilities: [] });
    expect(elationPrep([{ name: EV, stars: 1, spd, page: of(EV, "on") }], null, 300).active).toBe(false);
    expect(kinds(of(EV, "off"))).toEqual(["elation-skill"]);
  });

  it("stands before the known Participant IDs, and leaves the table's order and Pearl's and Sparkle's fights as they were", () => {
    const prep = elationPrep([{ name: "Pearl", stars: 2, spd }, { name: EV, stars: 1, spd, page: pageOf(EV, 1, "off") }, { name: "Yao Guang", stars: 2, spd }, { name: TB, stars: 1, spd, page: pageOf(TB, 1, "off") }], null, 300);
    expect(prep.participants).toEqual([EV, TB, "Pearl", "Yao Guang"]);
    expect(prep.unknownId).toEqual([EV, TB]);
    // Without them nothing is marked and nothing moved.
    const before = elationPrep([{ name: "Pearl", stars: 2, spd }, { name: "Yao Guang", stars: 2, spd }], null, 300);
    expect(before.participants).toEqual(["Pearl", "Yao Guang"]);
    expect(before.unknownId).toBeUndefined();
    expect(elationPrep([{ name: "Sparkle", stars: 2, spd }], null, 300)).toMatchObject({ active: true, participants: [], punchlineStart: 0 });
  });
});

// --------------------------------------------------------------------------------------------- whole fights

const play = (input: FightIn, seed = "elation-characters"): FightOut => simulateFight(atStage1(input), createRng(seed));
const ahaActor = (): FighterIn => fa("Aha", 0, 0, { summon: { emoji: "🎭", bond: "Elation", spd: 0 } });
/** A wall that never acts within the fights below (SPD 20: its first action is at 500) and is not Weakness Broken early. */
const WALL = (): EnemyIn[] => [fe("Wall", 1e12, { atk: 1, spd: 20, boss: true, phases: 1 })];
function elFight(members: FighterIn[], o: { limit?: number; flat?: boolean; enemies?: EnemyIn[] } = {}): FightIn {
  return {
    allies: [...members, ahaActor()], enemies: o.enemies ?? WALL(), limit: o.limit ?? 490, reviveCost: 15, boss: false, flat: o.flat ?? true,
    elation: { aha: members.length, bond: null, base: [...members.map(() => 10000), 0], ahaBase: 10000, cartridge: 1 },
  };
}
const fighter = (name: string, stars: 1 | 2 | 3, place: "on" | "off", spd: number, profile: Profile = profileFor(pack, name, stars, place, costOf(name))): FighterIn => fa(name, 100, spd, { cost: costOf(name), stars, place, maxHp: 1e9, profile });
const at = (out: FightOut, kind: string, from?: string) => out.events.filter((e) => e.kind === kind && (!from || e.from === from));
const text = (out: FightOut, pattern: RegExp) => out.events.filter((e) => pattern.test(e.text ?? ""));

describe("defect 5, in whole fights", () => {
  it("the fixed 10 Energy per attack is the only Energy of the move: the generic gain per action is not added again", () => {
    // On-Field, with the 160 Energy the character's card lists (the fixture page has no Energy cost On-Field).
    const profile: Profile = { ...profileFor(pack, TB, 1, "on", 3), ult: { cost: 160, aoe: false } };
    const out = play(elFight([fighter(TB, 1, "on", 4, profile)]));
    // SPD ×5: a turn every 20. Energy starts at half the cost (80). Ten per attack: full after 8 turns, cast with the
    // 9th. The Ultimate is an attack (10) and so is the turn move after it (10): 14 more turns, cast with the 24th.
    // `play` plays the stage 1 generic set (fixtures/cw/energy.ts), whose gain per action this arithmetic uses.
    expect(STAGE1_ENERGY.perAction).toBe(30);
    expect(at(out, "ultimate", "a0").map((e) => e.t)).toEqual([180, 480]);
    // With the generic 30 added on top of the 10 it would have been full after 2 turns and cast with the 3rd (60).
    const turns = out.turns!.filter((x) => x.id === "a0").length;
    expect(turns).toBe(24);
    // 3 Punchline after every attack: each turn move and each Ultimate.
    expect(text(out, new RegExp(`^${TB.replace(/[()]/g, "\\$&")} \\(attack\\): \\+3 Punchline`))).toHaveLength(turns + 2);
    // The same kit without the page's fixed gain gets the generic 30: full after 3 turns, cast with the 4th. That is
    // the comparison that shows the 10 replaced the 30 and was not added to it.
    const generic = play(elFight([fighter(TB, 1, "on", 4, { ult: { cost: 160, aoe: false } })]));
    expect(at(generic, "ultimate", "a0").map((e) => e.t).slice(0, 2)).toEqual([80, 180]);
  });

  it("a gain per action the page states as well is given beside the fixed 10, and the generic gain is still not added", () => {
    // The wiki's Off-Field page states both: its Skill regenerates 30 Energy, and each attack a fixed 10. A page that
    // says so gives 40 with the turn move and 10 with the Ultimate. The generic 30 (ASSUMED) is no third gain.
    const profile: Profile = { ...profileFor(pack, TB, 1, "off", 3), energyPerAction: 30 };
    const out = play(elFight([fa("Front", 100, 0, { maxHp: 1e9 }), fighter(TB, 1, "off", 4, profile)]));
    // Cost 100, 50 at the start, a turn every 20. 90, 130: cast with the 3rd turn (60). Then 30 + 10 + 40 = 80, 120:
    // cast with the 5th (100); 70, 110: the 7th (140); 60, 100: the 9th (180).
    expect(at(out, "ultimate", "a1").map((e) => e.t).slice(0, 4)).toEqual([60, 100, 140, 180]);
    // With the generic 30 on top (70 a turn) the first cast would have come with the 2nd turn (40).
  });

  it("Evanescia holds the 480 Energy her card lists, and Energy the cap cuts gives only as much Certified Banger as was kept", () => {
    // Cost 480, above the simulator's 400: her own cost is her cap. 240 at the start, 205 more from the fighter's own
    // input, and 20 for the Certified Banger of the start make 465. Her first turn's 30 Energy: 15 are kept.
    expect(profileFor(pack, EV, 1, "off", costOf(EV)).ult!.cost).toBe(480);
    const ev = { ...fighter(EV, 1, "off", 4), energy: 205 };
    const out = play(elFight([fa("Front", 100, 0, { maxHp: 1e9 }), ev]));
    const converted = text(out, /Certified Banger from \d+ Energy\.$/);
    expect([converted[0].t, converted[0].text]).toEqual([20, `${EV}: +15 Certified Banger from 15 Energy.`]);
    // Full at 480: the Ultimate is cast with her next turn. With a cap of 400 she could never have reached her cost.
    expect(at(out, "ultimate", "a1")[0].t).toBe(40);
    // Its Elation DMG counts at least that Max Energy.
    expect(text(out, /Elation DMG with the Ultimate \(480 Certified Banger counted\)/).filter((e) => e.t === 40)).toHaveLength(2);
  });

  it("Aha's SPD in the fight is the preparation screen's, for both characters in both positions", () => {
    for (const name of [TB, EV]) for (const place of ["on", "off"] as const) {
      // 160 SPD, alone. Aha: 80 + 160 / 5 = 112, so the first Aha Instant comes after 10,000 / 112 = 89.29.
      const profile = profileFor(pack, name, 1, place, costOf(name));
      const prep = elationPrep([{ name, stars: 1, spd: 160, page: profile.elation }], null, 300);
      expect(prep.ahaSpd).toBeCloseTo(112, 9);
      const out = play(elFight([fighter(name, 1, place, 0.6, profile)], { limit: 300 }));
      const instants = at(out, "aha");
      expect(instants).toHaveLength(3);
      instants.forEach((e, k) => expect(e.t).toBeCloseTo(((k + 1) * 10000) / prep.ahaSpd, 9));
      expect(instants[0].t).toBeCloseTo(89.2857, 3);
      expect(instants[0].text).toMatch(/^Aha acts \(SPD 112\)/);
      expect(out.units!.find((u) => u.name === "Aha")!.summon!.spd).toBe(112);
      // The fight used to leave a character with a page's kit out of the sum: Aha at 80 SPD, the first Instant at 125.
      expect(instants[0].t).not.toBeCloseTo(125, 0);
    }
  });

  it("the Energy a page states for the Skill is the Skill's: a turn on which the Skill is not used gives none", () => {
    // Off-Field, full at the start, a turn every 50, and an Ultimate that clears the first wave: the turn move of
    // that turn has nobody to attack and is not used. The page's Skill gives 30 Energy and each attack a fixed 10.
    const waves = (): EnemyIn[] => [fe("Weak", 10, { atk: 1, spd: 20 }), fe("Wall", 1e12, { atk: 1, spd: 20, wave: 2 })];
    const base = profileFor(pack, TB, 1, "off", 3);
    const run = (profile: Profile) => play(elFight([fa("Front", 0, 0, { maxHp: 1e9 }), { ...fighter(TB, 1, "off", 1, profile), energy: 80 }], { enemies: waves(), limit: 480 }));
    const out = run({ ...base, energyPerAction: 30, ult: { ...base.ult!, cost: 160 } });
    // The first turn: the Ultimate, and no turn move. The next turn moves are from 100 on.
    expect(out.events.filter((e) => e.effect === "a1:turn").map((e) => e.t).slice(0, 2)).toEqual([100, 150]);
    // 10 for the Ultimate as an attack. Then 40 a turn: 50, 90, 130, 170 after the turn at 250, so the second cast is
    // with the turn at 300. With 30 for the Skill that was never used it came at 250.
    expect(at(out, "ultimate", "a1").map((e) => e.t)).toEqual([50, 300]);
    // Evanescia Off-Field, when her page states the Skill's Energy as the wiki's does (30) and no gain per attack:
    // that Energy becomes Certified Banger, and the turn at 50 on which only the Ultimate was used gives neither.
    const ev = play(elFight([fa("Front", 0, 0, { maxHp: 1e9 }), { ...fighter(EV, 1, "off", 1, { ...profileFor(pack, EV, 1, "off", costOf(EV)), energyPerAction: 30 }), energy: 240 }], { enemies: waves(), limit: 160 }));
    expect(at(ev, "ultimate", "a1").map((e) => e.t)).toEqual([50]);
    expect(ev.events.filter((e) => e.effect === "a1:turn").map((e) => e.t)).toEqual([100, 150]);
    expect(text(ev, /Certified Banger from 30 Energy\.$/).map((e) => e.t)).toEqual([100, 150]);
    // A kit outside this task is as stage 1 left it: its stated gain, like the generic one (ASSUMED, per action), is
    // given with every turn. 30 at 50 makes 180 after the turn at 300: cast at 350, with or without a stated gain.
    expect(at(run({ ult: { cost: 160, aoe: false }, energyPerAction: 30 }), "ultimate", "a1").map((e) => e.t)).toEqual([50, 350]);
    expect(at(run({ ult: { cost: 160, aoe: false } }), "ultimate", "a1").map((e) => e.t)).toEqual([50, 350]);
  });

  it("the Ultimate's second Elation amount goes to an enemy the Ultimate really attacked at random, with no draw of its own", () => {
    // Three enemies that all stand, the weakest first. Her Ultimate: all enemies, then three hits at random.
    const three = (): EnemyIn[] => [fe("Low", 1e9, { atk: 1, spd: 20 }), fe("Mid", 2e9, { atk: 1, spd: 20 }), fe("High", 3e9, { atk: 1, spd: 20 })];
    const profile = profileFor(pack, EV, 1, "off", costOf(EV));
    const counted = (p: Profile, seed: string) => {
      const draw = createRng(seed);
      let draws = 0;
      const out = simulateFight(elFight([fa("Front", 0, 0, { maxHp: 1e9 }), { ...fighter(EV, 1, "off", 1, p), energy: 240 }], { enemies: three(), limit: 60 }), () => { draws++; return draw(); });
      return { out, draws };
    };
    // The same page without that second amount: what the fight draws without it.
    const without: Profile = { ...profile, elation: { ...profile.elation!, abilities: profile.elation!.abilities.map((a) => (a.kind === "gated-hit" && a.on === "ultimate" ? { ...a, hits: a.hits.filter((h) => h.target !== "attacked") } : a)) } };
    const recipients: string[] = [];
    for (const seed of ["s0", "s1", "s2", "s3"]) {
      const { out, draws } = counted(profile, seed);
      const mine = out.events.filter((e) => e.kind === "hit" && e.from === "a1" && e.t === 50);
      // The Ultimate: 150% to each of the three, then 110% three times at random.
      const ult = mine.filter((e) => e.effect === "a1:ultimate");
      expect(ult.map((e) => Math.round(e.amount! * 1e6) / 1e6)).toEqual([150, 150, 150, 110, 110, 110]);
      const random = ult.slice(3).map((e) => e.to!);
      // Its Elation DMG, one attack: the amount for all enemies shared by the three, then the second amount once.
      const rider = mine.filter((e) => e.effect === "a1:elation" && e.attack === mine.find((x) => /Elation DMG with the Ultimate/.test(x.text ?? ""))!.attack);
      expect(rider.map((e) => e.to)).toEqual(["e0", "e1", "e2", random[2]]);
      expect(rider[3].amount).toBeCloseTo(amount(36, 480), 9);
      expect(rider[0].amount).toBeCloseTo(amount(32, 480, { all: true }) / 3, 9);
      recipients.push(rider[3].to!);
      // No number is drawn for it: the fight without that amount draws exactly as many.
      expect(counted(without, seed).draws).toBe(draws);
      expect(counted(without, seed).out.events.filter((e) => e.t === 50 && e.effect === "a1:elation" && /with the Ultimate/.test(e.text ?? ""))).toHaveLength(1);
    }
    // Different enemies in different fights, and not the weakest each time (the first version always hit "Low", e0).
    expect(new Set(recipients).size).toBeGreaterThan(1);
    expect(recipients.some((to) => to !== "e0")).toBe(true);
  });

  it("Elation DMG for the enemy a move attacked is not moved to another enemy when the move defeats it", () => {
    // Off-Field: her Skill (300% to one enemy) defeats the weakest enemy. The Skill's Elation DMG was for that enemy:
    // it is not dealt, and the wall takes none of it. Her next Skill attacks the wall, and its Elation DMG follows.
    const off = play(elFight([fa("Front", 0, 0, { maxHp: 1e9 }), fighter(EV, 1, "off", 0)], { enemies: [fe("Weak", 250, { atk: 1, spd: 20 }), fe("Wall", 1e12, { atk: 1, spd: 20 })], limit: 250 }));
    expect(off.events.find((e) => e.effect === "a1:turn" && e.t === 100)).toMatchObject({ to: "e0", amount: 250 });
    expect(off.events.some((e) => e.kind === "fall" || (e.to === "e0" && e.t! > 100))).toBe(false);
    const skill = text(off, /Elation DMG with the Skill/);
    expect(skill.map((e) => [e.t, e.to])).toEqual([[200, "e1"]]);
    // On-Field: the typical Ultimate has no random hit and is aimed at one enemy, which it defeats. The amount for
    // all enemies reaches the wall; the amount for the enemy the Ultimate attacked is not dealt.
    const on = play(elFight([{ ...fighter(EV, 1, "on", 0), energy: 240 }], { enemies: [fe("Weak", 50, { atk: 1, spd: 20 }), fe("Wall", 1e12, { atk: 1, spd: 20 })], limit: 150 }));
    expect(at(on, "ultimate", "a0").map((e) => e.t)).toEqual([100]);
    expect(on.events.find((e) => e.effect === "a0:ultimate")).toMatchObject({ to: "e0", t: 100 });
    expect(text(on, /Elation DMG with the Ultimate/).map((e) => [e.to, e.amount])).toEqual([["e1", amount(26, 480, { all: true })]]);
    // With the enemy still standing it takes the second amount, after the first: the same enemy the Ultimate hit.
    const both = play(elFight([{ ...fighter(EV, 1, "on", 0), energy: 240 }], { enemies: [fe("Low", 1e9, { atk: 1, spd: 20 }), fe("Wall", 1e12, { atk: 1, spd: 20 })], limit: 150 }));
    expect(both.events.find((e) => e.effect === "a0:ultimate")).toMatchObject({ to: "e0" });
    expect(text(both, /Elation DMG with the Ultimate/).map((e) => [e.to, e.amount])).toEqual([["e0", amount(26, 480, { all: true }) / 2], ["e0", amount(30, 480)]]);
  });

  it("On-Field: the Skill's Elation DMG follows the turn move while the Trailblazer holds Certified Banger, and Kafka deals more", () => {
    const out = play(elFight([fighter(TB, 1, "on", 4), fa("Kafka", 100, 0, { maxHp: 1e9 })]));
    const first = out.events.filter((e) => e.t === 20);
    // Turn move, the Elation DMG it adds (30% to all enemies, counted for two, with the 20 from the start and the
    // aura's 20% Elation), then the attack's Punchline.
    expect(first.map((e) => e.kind)).toEqual(["hit", "hit", "punchline"]);
    expect(first[0]).toMatchObject({ effect: "a0:turn", amount: 100 });
    expect(first[1]).toMatchObject({ effect: "a0:elation", text: `${TB} · Elation DMG with the Skill (20 Certified Banger counted)` });
    expect(first[1].amount).toBeCloseTo(amount(30, 20, { all: true, elation: 1.2 }), 9);
    expect(first[2].text).toBe(`${TB} (attack): +3 Punchline (4)`);
    // Aha acts at 80 + 500 / 5 = 180 SPD, because the Trailblazer counts for THEIR SPD in the fight as on the
    // preparation screen: an Instant every 55.6. (This test had the first Instant at 125, Aha at 80 SPD: the fight
    // left a character with a page's kit out of that sum.)
    const instants = at(out, "aha").map((e) => e.t);
    expect(instants.slice(0, 2).map((t) => Math.round(t * 100) / 100)).toEqual([55.56, 111.11]);
    // Certified Banger lasts two of the Trailblazer's turns: the start's for 20 and 40, the first Instant's for 60 and
    // 80. The turn at 100 adds nothing, and after the second Instant the turns at 120 and 140 do again.
    expect(out.events.filter((e) => e.effect === "a0:elation" && e.t <= 160).map((e) => e.t)).toEqual([20, 40, 60, 80, 120, 140]);
    // Kafka is no Elation member: 20% DMG dealt, added to the DMG bonuses she has (none here): 1 + 0.2 / (1 + 0.2 / 4).
    expect(out.events.find((e) => e.effect === "a1:turn")!.amount).toBeCloseTo(100 * (1 + 0.2 / 1.05), 9);
    // The Trailblazer's own damage has no such bonus, and Aha's is not an "other member's".
    expect(out.events.filter((e) => e.effect === "a0:turn" && e.t < 100).every((e) => e.amount === 100)).toBe(true);
  });

  it("Off-Field: each Ultimate gives 5 Punchline and forces exactly one Elation Skill of the On-Field ally, outside any Aha Instant", () => {
    const out = play(elFight([fa("Sparxie", 100, 0, { stars: 2, maxHp: 1e9 }), fighter(TB, 1, "off", 4)]));
    // Cost 100, half at the start, 10 per attack: cast with the 6th turn, then every 9th (the Ultimate and the move
    // after it are 20 of the 100).
    const casts = at(out, "ultimate", "a1").map((e) => e.t);
    expect(casts).toEqual([120, 300, 480]);
    const forced = text(out, /forced by an Ultimate/);
    expect(forced.map((e) => [e.t, e.kind, e.from, e.text])).toEqual(casts.map((t) => [t, "elation", "a0", "Sparxie: Elation Skill (forced by an Ultimate)"]));
    expect(text(out, /\(Ultimate\): \+5 Punchline/).map((e) => e.t)).toEqual(casts);
    expect(text(out, /\(Ultimate\): \+20 Certified Banger → Sparxie\./).map((e) => e.t)).toEqual(casts);
    // The forced Skill is one attack of Sparxie's, 21 Elation hits, and nothing of an Aha Instant stands between the
    // cast and it (the sequence below has no "aha" event).
    for (const t of casts) {
      const i = out.events.findIndex((e) => e.t === t && /forced by an Ultimate/.test(e.text ?? ""));
      const hits = out.events.slice(i + 1, i + 22);
      expect(hits.every((e) => e.kind === "hit" && e.effect === "a0:elation")).toBe(true);
      expect(new Set(hits.map((e) => e.attack)).size).toBe(1);
      expect(out.events[i + 22].effect).not.toBe("a0:elation");
      // The order at the cast: the Ultimate, its Punchline, the attack's Punchline, the grant, the Skill.
      const cast = out.events.findIndex((e) => e.t === t && e.kind === "ultimate" && e.from === "a1");
      expect(out.events.slice(cast, i + 1).map((e) => e.kind)).toEqual(["ultimate", "hit", "punchline", "punchline", "banger", "elation"]);
    }
    // The squad's Punchline is not used up by a forced Skill: the next note continues from it.
    const k = out.events.findIndex((e) => e.t === 120 && /\(attack\): \+3 Punchline/.test(e.text ?? ""));
    const after = out.events.slice(k + 1).find((e) => e.kind === "punchline")!;
    expect(/: \+(\d+) Punchline \((\d+)\)$/.exec(after.text!)!.slice(1).map(Number).reduce((gain, total) => total - gain)).toBe(out.events[k].punchline);
  });

  it("Evanescia Off-Field: Energy becomes Certified Banger once per gain, and her Skill, Ultimate and Master Fox add Elation DMG", () => {
    // 150 Energy of the fighter's own beside the 240 of the start (half of 480), so that an Ultimate is cast in time.
    const out = play(elFight([fa("Front", 100, 0, { maxHp: 1e9 }), { ...fighter(EV, 1, "off", 0), energy: 150 }]));
    // Her own turns, by their turn hits (the fight's turn list also holds each Elation Skill used in an Instant).
    const turns = [...new Set(out.events.filter((e) => e.effect === "a1:turn").map((e) => e.t))];
    expect(turns).toEqual([100, 200, 300, 400]);
    // The fixture page states no Energy for her Skill, so each turn gives the generic 30 (ASSUMED), and each such
    // gain gives 30 Certified Banger. Nothing else does: the Energy her Certified Banger gives (the start, each
    // Instant, each Elation Skill) is never turned back into Certified Banger.
    const converted = text(out, /Certified Banger from \d+ Energy\.$/);
    expect(converted.map((e) => [e.t, e.text])).toEqual(turns.map((t) => [t, `${EV}: +30 Certified Banger from 30 Energy.`]));
    // Her Elation Skill in every Aha Instant, with its 5 Certified Banger.
    const instants = at(out, "aha").map((e) => e.t);
    expect(instants.length).toBeGreaterThan(0);
    expect(text(out, new RegExp(`^${EV}: Elation Skill$`)).map((e) => e.t)).toEqual(instants);
    expect(text(out, /\+5 Certified Banger \(Elation Skill\)\.$/).map((e) => e.t)).toEqual(instants);
    // Each Ultimate is followed by its Elation DMG, counting at least the Energy cost it was cast at (480).
    const casts = at(out, "ultimate", "a1").map((e) => e.t);
    expect(casts.length).toBeGreaterThan(0);
    const ult = text(out, /Elation DMG with the Ultimate \((\d+) Certified Banger counted\)/);
    // Two hits each: to all enemies, and to the enemy the Ultimate attacked at random (the one wall here).
    expect(ult.map((e) => e.t)).toEqual(casts.flatMap((t) => [t, t]));
    for (const e of ult) expect(Number(/\((\d+) Certified Banger/.exec(e.text!)![1])).toBeGreaterThanOrEqual(480);
    // Master Fox's Follow-Up ATK (launched by the squad's attacks) is followed by its Elation DMG, once each.
    const fox = [...new Set(out.events.filter((e) => e.effect === "a1:follow-up").map((e) => e.attack))];
    expect(fox.length).toBeGreaterThan(0);
    expect(text(out, /Elation DMG with the Follow-Up ATK/)).toHaveLength(fox.length);
    // The Skill's own: one Elation hit and 4 Punchline per turn move.
    expect(text(out, /Elation DMG with the Skill/).map((e) => e.t)).toEqual(turns);
    expect(text(out, /\(Skill\): \+4 Punchline/).map((e) => e.t)).toEqual(turns);
  });

  it("is the same fight for the same seed, with one Punchline ledger from start to end", () => {
    const input = () => elFight([fa("Sparxie", 100, 0, { stars: 2, maxHp: 1e9, lucky: 0.3 }), fighter(TB, 2, "off", 1), fighter(EV, 2, "off", 0.5), fa("Kafka", 120, 0.2, { maxHp: 1e9, lucky: 0.2 })], { flat: false, enemies: [fe("Left", 4e5, { atk: 50, spd: 120 }), fe("Right", 4e5, { atk: 50, spd: 90 }), fe("Late", 6e5, { atk: 50, spd: 100, wave: 2 })], limit: 400 });
    const a = play(input(), "cw3:s5"), b = play(input(), "cw3:s5");
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(play(input(), "cw3:s5-other"))).not.toBe(JSON.stringify(a));
    let p: number | null = null;
    for (const e of a.events) {
      if (e.kind !== "punchline") continue;
      const gain = /: \+(\d+) Punchline \((\d+)\)$/.exec(e.text ?? "");
      if (p === null) expect(e.text).toMatch(/^Battle start: /);
      else if (gain) expect(e.punchline).toBe(p + Number(gain[1]));
      else expect(e.punchline).toBe(0);
      p = e.punchline!;
    }
    expect(a.events.findIndex((e) => e.kind === "end")).toBe(a.events.length - 1);
  });
});

// --------------------------------------------------------------------------------------------- what the app says

describe("defect 5: the app says what is played and what is not, for both characters in both positions", () => {
  const record = coverageOf(pack);
  const sentences = (owner: string, place: "on" | "off") => record.sentences.filter((s) => s.owner === owner && s.place === place);
  const claims = (owner: string, place: "on" | "off") => sentences(owner, place).flatMap((s) => s.effects.map((e) => [e.status, e.claimId ?? null] as const));

  it("claims each typed ability for its own sentence, and nothing for a word or a name", () => {
    expect(claims(TB, "on")).toEqual([
      ["partial", "elation-gated-skill"], ["partial", "elation-highest-banger"],
      ["partial", "elation-attack-energy"], ["partial", "elation-attack-punchline"],
      ["partial", "elation-aura-elation"], ["partial", "elation-aura-dealt"],
      ["partial", "reader-input"],
    ]);
    expect(claims(TB, "off")).toEqual([
      ["partial", "compiled-damage"], ["partial", "elation-move-banger"],
      ["partial", "elation-move-punchline"],
      ["not-played", null], ["not-played", null],
      ["partial", "elation-forced-banger"], ["partial", "elation-forced-skill"],
      ["partial", "elation-attack-energy"], ["partial", "elation-attack-punchline"],
      ["partial", "elation-gated-skill"], ["partial", "elation-highest-banger"],
      ["partial", "elation-aura-elation"], ["partial", "elation-aura-dealt"],
      ["partial", "elation-skill-page"], ["partial", "elation-skill-page"],
    ]);
    // On-Field her card's 480 Energy is a cost the fight casts an Ultimate at: the conversion and what the page gives
    // to the Ultimate are claimed there too (they were NOT PLAYED while the simulator read no cost above 400).
    expect(claims(EV, "on").filter(([, id]) => id?.startsWith("elation-"))).toEqual([
      ["partial", "elation-energy-banger"], ["partial", "elation-gate"], ["partial", "elation-gated-skill"], ["partial", "elation-gated-ultimate"], ["partial", "elation-gated-ultimate"], ["partial", "elation-max-energy"],
    ]);
    expect(claims(EV, "off").filter(([, id]) => id?.startsWith("elation-")).map(([, id]) => id)).toEqual([
      "elation-move-punchline", "elation-energy-banger", "elation-gate", "elation-gated-skill", "elation-gated-ultimate", "elation-gated-ultimate", "elation-max-energy", "elation-gated-follow-up", "elation-skill-page", "elation-skill-banger",
    ]);
    // No Elation effect is "played" outright (each rests on something ASSUMED and says what), and no reason says the
    // engine plays a thing because of what it is called.
    for (const owner of [TB, EV]) for (const s of record.sentences.filter((x) => x.owner === owner)) for (const e of s.effects) {
      if (/Elation|Punchline|Certified Banger/.test(e.clause)) expect(e.status, e.clause).not.toBe("played");
      expect(e.reason).not.toMatch(/played by the Elation engine/);
      expect(e.reason).not.toMatch(/No Elation handler/);
    }
  });

  it("names the unsupported effects as NOT PLAYED, each with its own reason", () => {
    const why = (owner: string, place: "on" | "off", part: RegExp) => sentences(owner, place).flatMap((s) => s.effects).find((e) => part.test(e.clause))!;
    // The CRIT DMG of the Off-Field Ultimate, and its dispel.
    expect(why(TB, "off", /CRIT DMG/)).toMatchObject({ status: "not-played", reason: expect.stringMatching(/^A fight has no CRIT DMG, and nothing stands in for it/) });
    expect(why(TB, "off", /^dispels/)).toMatchObject({ status: "not-played", reason: expect.stringMatching(/dispels nothing/) });
    // On-Field Evanescia: the summary without an amount. (The Ultimate's Elation DMG and the conversion are played
    // there at the 480 Energy her card lists; a position whose card lists no cost has them NOT PLAYED, which the
    // reader test above shows on the same rows and the stage 2 roster's shorter page on its own.)
    expect(why(EV, "on", /add Elation DMG/)).toMatchObject({ status: "not-played", reason: expect.stringMatching(/without an amount/) });
    const bare = coverageOf(STAGE2_PACK).sentences.filter((s) => s.owner === EV && s.place === "on").flatMap((s) => s.effects);
    expect(bare.find((e) => /feed each other/.test(e.clause))).toMatchObject({ status: "not-played", reason: expect.stringMatching(/keeps Energy only for a position that casts an Ultimate/) });
    // The Talent that names an Elation Skill the position's page does not list.
    expect(why(TB, "on", /can gain 100% of Aha/)).toMatchObject({ status: "partial", claimId: "reader-input", reason: expect.stringMatching(/lists no Elation Skill with an amount/) });
    // A fight shows the same: On-Field Evanescia's Ultimate and Energy do nothing for Elation (the state test above),
    // and no event of a fight with the Off-Field Trailblazer changes anyone's CRIT DMG or dispels anything.
    const out = play(elFight([fa("Sparxie", 100, 0, { stars: 2, maxHp: 1e9 }), fighter(TB, 1, "off", 4)]));
    expect(out.events.some((e) => /CRIT|dispel/i.test(e.text ?? "") && e.from === "a1")).toBe(false);
  });

  it("kit lines: an Elation line is a sentence the engine plays something of, for these two and for the table's characters", () => {
    for (const owner of [TB, EV]) for (const place of ["on", "off"] as const) {
      const kit = kitEffect(pack.info![owner], owner, 1, place, costOf(owner));
      const played = elationPlayedSentences(pack.info![owner], owner, 1, place, costOf(owner));
      expect(played.size).toBeGreaterThan(0);
      // Every Elation line is a played sentence. A played sentence is an Elation line, or, when the rest of it is the
      // character's ATK damage, a line that names the Elation part beside what the damage was read as.
      for (const l of kit.lines.filter((x) => x.status === "elation")) expect(played.has(l.text), l.text).toBe(true);
      for (const sen of played) {
        const l = kit.lines.find((x) => x.text === sen)!;
        if (l.status === "elation") expect(l.effect).toMatch(/^Elation engine: a typed ability read from (?:part of )?this sentence$/);
        else expect([l.status, l.effect]).toEqual(["modelled", "fights as: hits all enemies; Elation engine: a typed ability read from part of this sentence"]);
      }
      // A sentence the reader names as NOT PLAYED is no Elation line.
      const not = pageOf(owner, 1, place).claims.filter((c) => c.status === "not-played").map((c) => c.text);
      for (const l of kit.lines) if (not.includes(l.text) && !played.has(l.text)) expect(l.status).not.toBe("elation");
    }
    // The membership rule is gone for the table too: Yao Guang's listed Elation Skill is an Elation line, and a
    // sentence with Elation words that nothing plays is not (until now every such sentence of a table member was).
    const yao = { ...pack.info!["Yao Guang"], abilities: [{ group: "Off Field", list: [...pack.info!["Yao Guang"].abilities![0].list, row("Loose", "Talent", "Gains 999 Punchline when Aha laughs.")] }] };
    const lines = kitEffect(yao, "Yao Guang", 1, "off", 3).lines;
    const played = elationPlayedSentences(yao, "Yao Guang", 1, "off", 3);
    expect(played.size).toBeGreaterThan(0);
    expect(lines.filter((l) => l.status === "elation").map((l) => l.text)).toEqual(lines.filter((l) => played.has(l.text) && l.status !== "modelled").map((l) => l.text));
    expect(lines.some((l) => l.status === "elation")).toBe(true);
    expect(lines.find((l) => l.text === "Gains 999 Punchline when Aha laughs.")!.status).not.toBe("elation");
  });

  it("the Elation DMG sentence no longer makes the character's own attacks hit every enemy", () => {
    // Until this task "to all enemies" in the sentence about the Skill's Elation DMG gave the On-Field Trailblazer an
    // ordinary attack on all enemies.
    expect(profileFor(pack, TB, 1, "on", 3).aoe).toBeUndefined();
    expect(kitEffect(pack.info![TB], TB, 1, "on", 3).profile.aoe).toBeUndefined();
    // No sentence the Elation reader answers for whole shapes a generic move, in either position of either character.
    for (const owner of [TB, EV]) for (const place of ["on", "off"] as const) {
      for (const l of kitEffect(pack.info![owner], owner, 1, place, costOf(owner)).lines) if (l.status === "elation") expect(l.effect, l.text).not.toMatch(/fights as/);
    }
  });

  it("move explanations and the data check claim nothing by keyword or membership", () => {
    const lone: CwPack = { ...pack, characters: [{ name: "Word", cost: 2 }, { name: TB, cost: 3 }, { name: "Sparkle", cost: 2 }], info: {
      // Elation words, a damage sentence, no form the Elation engine plays.
      Word: { ...pack.info![EV], field: "on", offField: [], abilities: [{ group: "On Field", list: [row("Loose", "Talent", "Deals Fire Elation DMG equal to 50%/60%/70% of Punchline to one random enemy.")] }] },
      // The Trailblazer with the On-Field page alone: Elation sentences with typed abilities and no ATK numbers.
      [TB]: { ...pack.info![TB], field: "on", offField: [], abilities: pack.info![TB].abilities!.filter((g) => g.group === "On Field") },
      // A character of the table whose page here has no sentence the engine plays.
      Sparkle: { ...pack.info![EV], field: "on", offField: [], abilities: [{ group: "On Field", list: [row("Loose", "Talent", "Deals Quantum Elation DMG equal to 50%/60%/70% to one random enemy.")] }] },
    }, strategies: [] };
    const unread = moveSet(lone.info!.Word, 1, "on", 2, "Word").unread;
    expect(unread).toHaveLength(1);
    expect(unread[0].why).toMatch(/^Elation DMG, which is no move of the move reader/);
    expect(unread[0].why).not.toMatch(/played by/);
    const notes = catalogOf(lone).notes.map((n) => n.text);
    const said = notes.find((n) => /Elation engine plays the Elation sentences it has a handler for/.test(n))!;
    // The Trailblazer is named there for the typed abilities of their page. "Word" and Sparkle are not: one has only
    // words and the other only the membership, and both sentences are counted as not played.
    expect(said.startsWith(`${TB}: `)).toBe(true);
    expect(notes.some((n) => /is played by the Elation engine/.test(n))).toBe(false);
    expect(notes.some((n) => /^Word, Sparkle: the page has damage sentences, but none in a form the reader plays/.test(n))).toBe(true);
    expect(catalogOf(lone).counts.unread).toBe(2);
    // Sparkle is in the engine's own table, which is played whatever the page says: the check says so apart, ties it
    // to no sentence, and names neither the character with words alone nor the one with a page of typed abilities.
    const own = notes.filter((n) => /the Elation engine plays its own kit for/.test(n));
    expect(own).toEqual(["Sparkle: the Elation engine plays its own kit for this character (the table in the simulator, not the page), and no sentence of the page is tied to what it plays; the roster audit marks the page's Elation sentences NOT PLAYED."]);
    // A table member with a sentence the rule claims is not in that note: the claimed sentence is what the check names.
    const claimed = catalogOf({ ...lone, characters: [{ name: "Sparkle", cost: 2 }], info: { Sparkle: { ...lone.info!.Sparkle, abilities: [{ group: "On Field", list: [row("Loose", "Ultimate", "Gains 10/20/30/40 Punchline.")] }] } } }).notes.map((n) => n.text);
    expect(claimed.some((n) => /plays its own kit/.test(n))).toBe(false);
    expect(claimed.some((n) => /^Sparkle: no ATK-based numbers\. The Elation engine plays the Elation sentences it has a handler for/.test(n))).toBe(true);
    // The coverage record agrees: NOT PLAYED, with no handler.
    const cov = coverageOf(lone).sentences.filter((s) => s.owner !== TB);
    expect(cov.map((s) => s.status)).toEqual(["not-played", "not-played"]);
  });

  it("the preparation panel marks a participant whose Participant ID is not known", () => {
    vi.stubGlobal("React", React);
    try {
      const prep = elationPrep([{ name: "Yao Guang", stars: 2, spd: 100 }, { name: EV, stars: 1, spd: 100, page: pageOf(EV, 1, "off") }], null, 300);
      render(React.createElement(ElationPanel, { pack, prep, star: 0, items: [], ahaStats: null }));
      expect(screen.getByText(`1. ${EV} (ID unknown, place assumed)`)).toBeTruthy();
      expect(screen.getByText("2. Yao Guang")).toBeTruthy();
    } finally {
      cleanup();
      vi.unstubAllGlobals();
    }
  });
});

// --------------------------------------------------------------------------------------------- the real pages

describe.skipIf(!process.env.CW_PACK)("defect 5, on the wiki snapshot (CW_PACK)", () => {
  const wiki = process.env.CW_PACK ? readPack(process.env.CW_PACK) : pack;
  const real = (name: string, stars: number, place: "on" | "off") => elationPageOf(wiki.info![name], name, stars, place, wiki.characters.find((c) => c.name === name)!.cost)!;

  it("Trailblazer (Elation): the page's values by star and position", () => {
    for (const [stars, punchline, pct, aura, banger, fixed, hit, last] of [[1, 3, 30, 20, 20, 20, 30, 90], [2, 4, 37, 40, 25, 30, 37, 112], [3, 6, 54, 80, 35, 40, 54, 162]] as const) {
      const on = real(TB, stars, "on"), off = real(TB, stars, "off");
      expect(on.skill).toBe("named");
      expect(ability(on, "attack-gain")).toEqual({ kind: "attack-gain", energy: 10, punchline });
      expect(ability(on, "gated-hit", "skill")).toEqual({ kind: "gated-hit", on: "skill", hits: [{ pct, target: "all", count: 1 }], counts: "highest" });
      expect(ability(on, "aura")).toEqual({ kind: "aura", elation: aura, dealt: aura });
      expect(kinds(on).sort()).toEqual(["attack-gain", "aura", "gated-hit"]);
      expect(off.skill).toBe("listed");
      expect(ability(off, "move-gain", "skill")).toEqual({ kind: "move-gain", on: "skill", punchline: 0, banger });
      expect(ability(off, "move-gain", "ultimate")).toEqual({ kind: "move-gain", on: "ultimate", punchline: 5, banger: 0 });
      expect(ability(off, "forced-skill")).toEqual({ kind: "forced-skill", banger: ELATION_PAGE_SOURCES.forcedSkill.wiki.banger, punchline: fixed });
      expect(ability(off, "gated-hit", "skill")).toEqual({ kind: "gated-hit", on: "skill", hits: [{ pct, target: "all", count: 1 }], counts: "highest" });
      expect(ability(off, "aura")).toEqual({ kind: "aura", elation: aura, dealt: aura });
      expect(ability(off, "elation-skill")).toEqual({ kind: "elation-skill", hits: [{ pct: hit, target: "one", count: 8 }, { pct: last, target: "split", count: 1 }], banger: 0 });
      expect(ability(off, "attack-gain")).toMatchObject({ kind: "attack-gain", energy: 10 });
      expect(ELATION_PAGE_SOURCES.forcedSkill.wiki.punchline[stars - 1]).toBe(fixed);
    }
    const cost = wiki.characters.find((c) => c.name === TB)!.cost;
    for (const place of ["on", "off"] as const) expect(profileFor(wiki, TB, 1, place, cost).energyPerAttack).toBe(10);
    expect(profileFor(wiki, TB, 1, "on", cost).aoe).toBeUndefined();
    // Off-Field the page states the Skill's Energy as well as the fixed gain per attack, and the claim names both.
    // On-Field it states the fixed gain alone.
    expect(profileFor(wiki, TB, 1, "off", cost).energyPerAction).toBe(30);
    expect(profileFor(wiki, TB, 1, "on", cost).energyPerAction).toBeUndefined();
    const energy = (place: "on" | "off") => real(TB, 1, place).claims.find((c) => c.claimId === "elation-attack-energy")!.reason;
    expect(energy("off")).toMatch(/The page also states that the Skill regenerates 30 Energy: a turn move that is used gives both \(40\), and an Ultimate the fixed 10 alone\./);
    expect(energy("off")).not.toMatch(/no other gain/);
    expect(energy("on")).toMatch(/The page states no other gain for the move\./);
  });

  it("the real pages in a fight: Aha's SPD as prepared, the Skill's Energy only with a Skill, the bound both ways", () => {
    const costs: Record<string, number> = { [TB]: wiki.characters.find((c) => c.name === TB)!.cost, [EV]: wiki.characters.find((c) => c.name === EV)!.cost };
    const fightOf = (name: string, place: "on" | "off", spd: number, o: { energy?: number; enemies?: EnemyIn[]; limit?: number } = {}) => {
      const profile = profileFor(wiki, name, 1, place, costs[name]);
      const input = elFight([fa("Front", 0, 0, { maxHp: 1e9, idle: true }), { ...fa(name, 100, spd, { cost: costs[name], stars: 1, place, maxHp: 1e9, profile }), ...(o.energy && { energy: o.energy }) }], { enemies: o.enemies, limit: o.limit ?? 300 });
      return { profile, out: play(input) };
    };
    // Evanescia alone Off-Field, at the 160% SPD her page states: Aha at 80 + 160 / 5 = 112, the first Instant at 89.29.
    // The Trailblazer Off-Field (160% too) the same. On-Field, at 100 SPD: 100, and the first Instant at 100.
    for (const [name, place, spd] of [[EV, "off", 160], [TB, "off", 160], [EV, "on", 100], [TB, "on", 100]] as const) {
      const { profile, out } = fightOf(name, place, 0);
      expect((profile.spdMult ?? 1) * 100).toBeCloseTo(spd, 9);
      const prep = elationPrep([{ name, stars: 1, spd, page: profile.elation }], null, 300);
      expect(prep.ahaSpd).toBeCloseTo(80 + spd / 5, 9);
      expect(at(out, "aha")[0].t).toBeCloseTo(10000 / prep.ahaSpd, 9);
    }
    // The Off-Field Trailblazer, full at the start (160), an Ultimate that clears the first wave and a turn every 50
    // (200 SPD with the page's 160%): Ultimates at 50 and 300. The Skill's 30 Energy is not given for the turn at 50.
    const waves: EnemyIn[] = [fe("Weak", 10, { atk: 1, spd: 20 }), fe("Wall", 1e12, { atk: 1, spd: 20, wave: 2 })];
    const tb = fightOf(TB, "off", 0.25, { energy: 80, enemies: waves, limit: 480 });
    expect(tb.profile).toMatchObject({ energyPerAttack: 10, energyPerAction: 30 });
    expect(at(tb.out, "ultimate", "a1").map((e) => e.t)).toEqual([50, 300]);
    const ev = fightOf(EV, "off", 0.25, { energy: 240, enemies: waves, limit: 160 });
    expect(ev.profile.energyPerAttack).toBeUndefined();
    expect(ev.profile.energyPerAction).toBe(30);
    expect(at(ev.out, "ultimate", "a1").map(e => e.t)).toEqual([50]);
    expect(text(ev.out, /Certified Banger from 30 Energy\.$/).map(e => e.t)).toEqual([100, 150]);
    const rows = coverageOf(wiki).sentences;
    for (const [name, out] of [[TB, tb.out], [EV, ev.out]] as const) {
      expect([...new Set(out.events.filter(e => e.effect === "a1:turn").map(e => e.t))].slice(0, 2)).toEqual([100, 150]);
      const gains = rows.filter(s => s.owner === name && s.place === "off").flatMap(s => s.effects).filter(e => e.claimId === "energy-action");
      expect(gains).toMatchObject([{ status: "partial", reason: expect.stringMatching(/only.*Skill.*used/) }]);
    }
    // Evanescia's page: three sentences for the conversion. An Instant that counts 111 Punchline gives 111 Certified
    // Banger and 100 Energy, in both positions.
    for (const place of ["on", "off"] as const) {
      const b = bench([member(EV, 1, place, { page: real(EV, 1, place), hasUltimate: true })], { maxEnergy: [480] });
      b.el.start();
      const before = b.energy.length;
      b.el.instant(111);
      expect(b.said("banger").slice(-1)).toEqual([`Certified Banger 111 → ${EV} (2 turns).`]);
      expect(b.energy.slice(before).slice(-1)).toEqual([{ ally: 0, n: 100 }]);
      b.el.energized(0, 250);
      expect(b.said("banger").slice(-1)).toEqual([`${EV}: +100 Certified Banger from 250 Energy.`]);
    }
  });

  it("the real Off-Field Ultimate: its second Elation amount goes to the last enemy its five random hits struck", () => {
    const cost = wiki.characters.find((c) => c.name === EV)!.cost;
    const profile = profileFor(wiki, EV, 1, "off", cost);
    const recipients: string[] = [];
    for (const seed of ["s0", "s1", "s2", "s3", "s4", "s5"]) {
      const three: EnemyIn[] = [fe("Low", 1e9, { atk: 1, spd: 20 }), fe("Mid", 2e9, { atk: 1, spd: 20 }), fe("High", 3e9, { atk: 1, spd: 20 })];
      const out = play(elFight([fa("Front", 0, 0, { maxHp: 1e9, idle: true }), { ...fa(EV, 100, 0, { cost, stars: 1, place: "off", maxHp: 1e9, profile }), energy: 240 }], { enemies: three, limit: 70 }), seed);
      const cast = at(out, "ultimate", "a1")[0].t;
      const mine = out.events.filter((e) => e.kind === "hit" && e.from === "a1" && e.t === cast);
      const ult = mine.filter((e) => e.effect === "a1:ultimate");
      // 160% to each of the three, then five hits of 120% at random.
      expect(ult).toHaveLength(8);
      const random = ult.slice(3).map((e) => e.to!);
      const rider = mine.filter((e) => e.effect === "a1:elation" && e.attack === mine.find((x) => /Elation DMG with the Ultimate/.test(x.text ?? ""))!.attack);
      expect(rider.map((e) => e.to)).toEqual(["e0", "e1", "e2", random[4]]);
      expect(rider[3].amount).toBeCloseTo(amount(35, 480), 9);
      recipients.push(rider[3].to!);
    }
    expect(new Set(recipients).size).toBeGreaterThan(1);
  });

  it("Evanescia: the page's values by position, and what the page leaves the fight without", () => {
    const cost = wiki.characters.find((c) => c.name === EV)!.cost;
    for (const stars of [1, 2, 3]) {
      const on = real(EV, stars, "on"), off = real(EV, stars, "off");
      expect(on.skill).toBe("named");
      // Both of her cards list 480 Energy, and the fight casts her Ultimate at that cost in both positions. (This test
      // required that no Ultimate was cast On-Field: the simulator read no card number above 400 as an Energy cost,
      // and Off-Field cast her Ultimate at a made-up 120.)
      expect(wiki.info![EV].summaries!.map((s) => s.energy)).toEqual([480, 480]);
      expect(profileFor(wiki, EV, stars, "on", cost).ult).toMatchObject({ cost: 480 });
      expect(profileFor(wiki, EV, stars, "off", cost).ult).toMatchObject({ cost: 480 });
      // The same abilities in both positions (On-Field her page lists no Elation Skill and no Punchline for the Skill).
      for (const page of [on, off]) {
        expect(ability(page, "gated-hit", "skill")).toMatchObject({ counts: "own", hits: [{ target: "attacked", count: 1 }] });
        expect(ability(page, "gated-hit", "ultimate")).toMatchObject({ counts: "own", floor: "max-energy", hits: [{ target: "all", count: 1 }, { target: "attacked", count: 1 }] });
        expect(ability(page, "gated-hit", "follow-up")).toMatchObject({ counts: "own", hits: [{ target: "all" }] });
        // Three sentences on the page: both directions, and one bound for both.
        expect(ability(page, "energy-banger")).toEqual({ kind: "energy-banger", toBanger: true, toEnergy: true, cap: 100 });
        expect(page.claims.filter((c) => c.claimId && /^elation-(?:energy-banger|banger-energy|banger-cap)$/.test(c.claimId)).map((c) => [c.status, c.claimId])).toEqual([["partial", "elation-energy-banger"], ["partial", "elation-banger-energy"], ["partial", "elation-banger-cap"]]);
      }
      expect(kinds(on).sort()).toEqual(["energy-banger", "gated-hit", "gated-hit", "gated-hit"]);
      expect(off.skill).toBe("listed");
      expect(ability(off, "elation-skill")).toMatchObject({ hits: [{ pct: [140, 175, 252][stars - 1], target: "all", count: 1 }], banger: 5 });
    }
    expect(ability(real(EV, 1, "on"), "gated-hit", "skill")!.hits[0].pct).toBe(16);
    expect(ability(real(EV, 1, "on"), "gated-hit", "ultimate")!.hits.map((h) => h.pct)).toEqual([24, 28]);
    expect(ability(real(EV, 1, "off"), "gated-hit", "ultimate")!.hits.map((h) => h.pct)).toEqual([30, 35]);
    // Nothing of either page is NOT PLAYED for want of an Ultimate or of Energy any more.
    for (const place of ["on", "off"] as const) expect(real(EV, 1, place).claims.some((c) => /casts no Ultimate for this position|keeps Energy only for a position/.test(c.reason))).toBe(false);
  });

  it("no page of the snapshot gives another character Elation abilities by accident, and every reading agrees with the profile", () => {
    const holders: string[] = [];
    for (const c of wiki.characters) {
      const info = wiki.info?.[c.name];
      if (!info) continue;
      for (const place of ["on", "off"] as const) for (const stars of [1, 2, 3]) {
        const page = elationPageOf(info, c.name, stars, place, c.cost);
        if (!page) continue;
        if (page.abilities.length && !holders.includes(c.name)) holders.push(c.name);
        const p = profileFor(wiki, c.name, stars, place, c.cost);
        // What needs an Ultimate is an ability only where the profile casts one.
        const needs = page.abilities.some((a) => a.kind === "forced-skill" || a.kind === "energy-banger" || ("on" in a && a.on === "ultimate"));
        if (needs) expect(p.ult, `${c.name} ${place} ${stars}`).toBeTruthy();
      }
    }
    expect(holders.sort()).toEqual([EV, TB]);
  });
});
