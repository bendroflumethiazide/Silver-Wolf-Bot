/**
 * Currency Wars 3.0, stage 2: team buffs and enemy debuffs with real timing and recipients (fight/teamEffects.ts).
 *
 * Every fight here is flat (no spread, no Lucky Strike), so each amount is worked out by hand in the comment beside
 * it. Times: an ally with SPD Amplification s has a turn every 10000 / (100 × (1 + s)) Action Value (0 → 100, 1 → 50,
 * 4 → 20), an Off-Field kit that "acts at 160% SPD" every 62.5, an enemy with SPD v every 10000 / v. At the same
 * moment the allies act first, in the input's order, then the enemies.
 *
 * Amounts. An enemy's "DMG received" increase multiplies the hit by 1 + the sum of the increases on it. An ally's
 * "DMG dealt" / "DMG Amplification" increase d is added to the DMG Amplification a the character starts with
 * (`FighterIn.initial.dmg`) and converted by combat.ts's damageFactor(x) = 1 + x / (1 + x / 4): the hit is multiplied
 * by damageFactor(a + d) / damageFactor(a).
 */
import { describe, expect, it } from "vitest";
import { sentencesOf } from "../currencywars/abilities";
import { damageFactor } from "../currencywars/combat";
import { coverageOf } from "../currencywars/coverage";
import { profileFactor, simulateFight, type FightIn, type FightOut, type FighterIn, type Profile } from "../currencywars/engine";
import { assembleFight } from "../currencywars/fight/assemble";
import type { OppositionContext } from "../currencywars/fight/opposition";
import { infoOf, resolveSquad, type SquadContext } from "../currencywars/fight/squad";
import { createTeamEffects, describeTeamEffect, readTeamEffects, TEAM_ASSUMED, teamAmount, type TeamEffectDef } from "../currencywars/fight/teamEffects";
import { heightOnly, KIT_ACTIONS, KIT_ASSUMED, kitEffect, teamReading } from "../currencywars/kits";
import { MOVES_ASSUMED, limitOfUses, moveSet } from "../currencywars/moves";
import type { CwAbility, CwCharInfo } from "../currencywars/parse";
import { profileFor, profileOf, profileSummary, shapePlayed, typicalMoves } from "../currencywars/profiles";
import type { CwPack } from "../currencywars/sim";
import { createRng } from "../warp/simulator";
import { readPack } from "../../../scripts/cw-coverage-input";
import { fa, fe } from "./fixtures/cw/packs";
import { atStage1 } from "./fixtures/cw/energy";
import { STAGE2_PACK, STAGE2_SYNTHETIC } from "./fixtures/cw/roster-stage2";

const flat = (allies: FightIn["allies"], enemies: FightIn["enemies"], limit: number, more: Partial<FightIn> = {}): FightIn => ({ allies, enemies, limit, reviveCost: 15, boss: false, flat: true, ...more });
const play = (input: FightIn, seed = "team") => simulateFight(atStage1(input), createRng(seed));
/** [time, amount] of every hit from one unit (to one unit, through one effect), in order. */
const hits = (out: FightOut, from: string, to?: string, effect?: string) => out.events.filter((e) => e.kind === "hit" && e.from === from && (!to || e.to === to) && (!effect || e.effect === effect)).map((e) => [e.t, Math.round(e.amount! * 1e6) / 1e6]);
const feed = (out: FightOut, about: RegExp) => out.events.filter((e) => e.kind === "boon" && about.test(e.text ?? "")).map((e) => `${e.t} ${e.text}`);
const r6 = (x: number) => Math.round(x * 1e6) / 1e6;

/** A character of the offline roster with the kit their fixture page gives them. */
const kit = (name: string, stars: 1 | 2 | 3, place: "on" | "off", hit: number, extra: Partial<FighterIn> = {}): FighterIn => {
  const cost = STAGE2_PACK.characters.find((c) => c.name === name)!.cost;
  return fa(name, hit, 0, { cost, stars, place, maxHp: 1e9, brk: -1, profile: profileFor(STAGE2_PACK, name, stars, place, cost), ...extra });
};
/**
 * An invented page of the fixtures (STAGE2_SYNTHETIC), read like any character's. The pages of the offline roster for
 * the characters this task is about are one sentence each and state no trigger, so nothing is played for them; the
 * sentence forms with a trigger, stacks and a duration are exercised on invented owners, states and amounts. The real
 * pages are read from a local snapshot only (the last test of this file, CW_PACK).
 */
const made = (name: string, stars: 1 | 2 | 3, hit: number, extra: Partial<FighterIn> = {}): FighterIn => {
  const info = STAGE2_SYNTHETIC[name];
  const place = info.field === "off" ? "off" : "on";
  return fa(name, hit, 0, { cost: info.cost, stars, place, maxHp: 1e9, brk: -1, profile: profileOf(info, name, stars, place, info.cost), ...extra });
};
const madeReading = (name: string, stars: number) => { const info = STAGE2_SYNTHETIC[name]; return teamReading(info, name, stars, info.field === "off" ? "off" : "on", info.cost); };
/** A page written out here: one ability group for one position. */
const row = (name: string, type: string, effect: string): CwAbility => ({ name, types: [type], effect });
const page = (place: "on" | "off", list: CwAbility[], cost = 2, energy = 100): CwCharInfo => ({
  cost, field: place, roles: [], bonds: [], hp: [0, 0, 0], onField: place === "on" ? [100, 160, 220] : [], offField: place === "off" ? [100, 160, 220] : [],
  abilities: [{ group: place === "on" ? "On Field" : "Off Field", list }],
  summaries: [{ name: "x", types: [], desc: "", energy: list.some((a) => a.types.includes("Ultimate")) ? energy : undefined }],
});
const paged = (name: string, info: CwCharInfo, stars: 1 | 2 | 3, hit: number, extra: Partial<FighterIn> = {}): FighterIn => {
  const place = info.field === "off" ? "off" : "on";
  return fa(name, hit, 0, { cost: info.cost, stars, place, maxHp: 1e9, brk: -1, profile: profileOf(info, name, stars, place, info.cost), ...extra });
};
/**
 * An attacker with a plain turn attack: `hit` DMG at the weakest enemy, every `10000 / (100 × (1 + spd))`. Break Effect
 * of −100% here and for the kits above: their hits take no Toughness, so no Weakness Break (its Break DMG, its 10% more
 * DMG received and its delay) comes into the amounts. The one test of Break DMG below uses an attacker without it.
 */
const plain = (name: string, hit: number, spd: number, extra: Partial<FighterIn> = {}) => fa(name, hit, spd, { maxHp: 1e9, brk: -1, ...extra });
/** An enemy that never acts in the time a test looks at. */
const dummy = (name: string, hp = 1e9, wave = 1) => fe(name, hp, { atk: 1, spd: 20, wave });

describe("the reader: an effect needs the page's own trigger", () => {
  it("reads each sentence form with its owner's star, chance, stacks and end", () => {
    const of = (name: string, stars: number, place: "on" | "off") => teamReading(STAGE2_PACK.info![name], name, stars, place, STAGE2_PACK.characters.find((c) => c.name === name)!.cost);
    expect(of("Black Swan", 1, "off").effects).toMatchObject([{ name: "Loom of Fate's Caprice", triggers: [{ on: "always" }], holder: "owner", changes: [{ stat: "dmg-taken", who: "enemies", amount: 0.2 }], status: "played", assumed: [] }]);
    expect(of("Black Swan", 3, "off").effects[0].changes[0].amount).toBe(0.3);
    const thief = madeReading("Coin Thief", 2).effects;
    expect(thief.map((e) => e.name)).toEqual(["Weaken", "Open House"]);
    expect(thief[0]).toMatchObject({ triggers: [{ on: "turn-move" }], chance: 1.2, holder: "enemies", status: "partial",
      changes: [{ stat: "enemy-dmg-dealt", who: "holder", amount: 0.24 }, { stat: "dmg-taken", who: "holder", amount: 0.15 }] });
    expect(thief[0].turns).toBeUndefined();
    expect(thief[1]).toMatchObject({ triggers: [{ on: "always" }], changes: [{ stat: "dmg-taken", who: "enemies", amount: 0.5 }], status: "played" });
    expect(madeReading("Brine Singer", 3).effects).toMatchObject([{ triggers: [{ on: "turn-move" }], chance: 1, holder: "enemies", turns: 3, changes: [{ stat: "dmg-taken", who: "holder", amount: 0.18 }] }]);
    const encore = madeReading("Hall Diva", 2).effects;
    expect(encore).toMatchObject([{ name: "Encore", triggers: [{ on: "entry" }], holder: "owner", turns: 3, changes: [{ stat: "dmg-dealt", who: "squad", amount: 0.6 }], status: "partial" }]);
    // The countdown is the page's own sentence, so it is not among the ASSUMED readings of this effect. That the state
    // is on before the squad's entering-combat attacks is one (TEAM_ASSUMED.entry).
    expect(encore[0].assumed).toEqual(["amplification", "squad", "entry"]);
    expect(encore[0].reason).toContain(TEAM_ASSUMED.entry);
    expect(encore[0].sentences).toHaveLength(3);
    expect(encore[0].reason).toContain('the page does not say when Hall Diva uses the Skill again, so no later "Encore" is played');
    expect(madeReading("Pit King", 3).effects).toMatchObject([{ triggers: [{ on: "always" }], changes: [{ stat: "dmg-dealt", who: "slot-1", amount: 0.5 }], unless: { bond: "Counter" } }]);
    const scald = madeReading("Ember Cook", 2).effects;
    expect(scald).toMatchObject([{ name: "Scald", triggers: [{ on: "hit" }], chance: 1.5, holder: "enemy-hit", stacks: 4, turns: 2,
      changes: [{ stat: "dmg-taken", who: "holder", amount: 0.14, perStack: 0.06 }, { stat: "dmg-taken", who: "holder", amount: 0.14, perStack: 0.06, damage: "dot" }] }]);
    expect(scald[0].sentences).toHaveLength(4);
    // A star the list does not reach keeps its last value; a card line says what is played.
    expect(teamAmount("15%/20%/25%/30%", 4)).toBe(0.3);
    expect(teamAmount("12.0%/15.0%/18.0%", 4)).toBe(0.18);
    expect(describeTeamEffect(thief[0])).toBe("Weaken (each turn move, 120% base chance): all enemies standing: 24% less DMG dealt · all enemies standing: 15% more DMG received");
    expect(profileSummary(profileOf(STAGE2_SYNTHETIC["Hall Diva"], "Hall Diva", 1, "on", 2))).toContain("Encore (entering combat, 3 turns): the squad: 40% more DMG dealt");
  });

  it("the card line names what restricts an effect: the Bond that switches it off, and whose HP loss counts", () => {
    // Until the review the Slot 1 increase read "always" although the squad leaves it out while the "Counter" Bond is
    // active, and an effect only an On-Field ally's HP loss applies read "when an ally loses HP".
    expect(describeTeamEffect(madeReading("Pit King", 1).effects[0])).toBe('Crown (always, except while the "Counter" Bond is active): On-Field Slot 1: 20% more DMG dealt');
    expect(describeTeamEffect(madeReading("Griever Vale", 1).effects[0])).toBe("Palms (when an On-Field ally loses HP, up to 4 stacks, 2 turns): its owner: 10% (+10% per further stack) more DMG dealt");
    // The one-sentence row of the offline roster has no "instead" sentence: no exception to name. The other wording of
    // the HP loss ("When allies lose HP") is anybody's.
    expect(describeTeamEffect(teamReading(STAGE2_PACK.info!.Mydei, "Mydei", 1, "off", 2).effects[0])).toBe("Master is King (always): On-Field Slot 1: 15% more DMG dealt");
    const any = readTeamEffects([row("Palms", "Talent", "When allies lose HP, the DMG dealt by Griever and Wyrm increases by 5%/15%/25%, stacking up to 5 time(s) and lasting for 2 turn(s).")], 1, "Griever").effects[0];
    expect(describeTeamEffect(any)).toBe("Palms (when an ally loses HP, up to 5 stacks, 2 turns): its owner: 5% (+5% per further stack) more DMG dealt");
    expect(profileSummary(profileOf(STAGE2_SYNTHETIC["Pit King"], "Pit King", 1, "off", 2)).join("\n")).toContain('except while the "Counter" Bond is active');
  });

  it("plays nothing for a sentence whose trigger the page does not give, and says why", () => {
    // The one-sentence rows of the offline roster: an amount, and no word about when.
    const read = (type: string, effect: string) => readTeamEffects([row("Row", type, effect)], 1, "Someone");
    const skill = read("Skill", "Has a 100% base chance to increase the DMG received by all enemies by 15%/20%/25%/30%, lasting for 3 turn(s).");
    expect(skill.effects).toEqual([]);
    expect([...skill.unplayed.values()]).toEqual(['"Row" does not say when it is used (no "Use during action"), so nothing in the fight applies it.']);
    expect(read("Skill", "Has a 120% base chance to Weaken all enemies, reducing their DMG dealt by 10%/12%/15% and increasing their DMG received by 20%/25%/30%.").effects).toEqual([]);
    const aria = read("Skill", 'Gains "Aria": Increase DMG dealt by the ally squad by 50%/70%/90%/110%, lasting for 3 turn(s).');
    expect(aria.effects).toEqual([]);
    expect([...aria.unplayed.values()][0]).toContain('No sentence of the page gives its owner "Aria" at a moment the fight has');
    const stack = read("Talent", "At 1 stack, increases DMG received by the enemy by 12.0%/15.0%/18.0% and DoT received by an additional 12.0%/15.0%/18.0%.");
    expect(stack.effects).toEqual([]);
    expect([...stack.unplayed.values()]).toEqual(["No sentence of the page says how an enemy gets a stack, so the fight never puts one on."]);
    // The same amount in a row of another kind is not this effect, and an unconditional sentence needs to be a Talent's.
    expect(read("Ultimate", "Increases DMG taken by all enemy targets by 20%/25%/30%/35%.").effects).toEqual([]);
    expect(read("Summon (New)", "Increases DMG taken by all enemy targets by 20%/25%/30%/35%.").effects).toEqual([]);
    // A sentence with a condition in front is not the unconditional one.
    expect(read("Talent", "While the Zone lasts, increases DMG taken by all enemy targets by 20%/25%/30%/35%.").effects).toEqual([]);
    // NOT PLAYED is the whole of it: the kit reader gives the squad no stat at an assumed uptime for such a sentence.
    for (const [type, effect] of [
      ["Skill", "Has a 100% base chance to increase the DMG received by all enemies by 15%/20%/25%/30%, lasting for 3 turn(s)."],
      ["Skill", "Has a 120% base chance to Weaken all enemies, reducing their DMG dealt by 10%/12%/15% and increasing their DMG received by 20%/25%/30%."],
      ["Skill", 'Gains "Aria": Increase DMG dealt by the ally squad by 50%/70%/90%/110%, lasting for 3 turn(s).'],
      ["Talent", "At 1 stack, increases DMG received by the enemy by 12.0%/15.0%/18.0% and DoT received by an additional 12.0%/15.0%/18.0%."],
    ]) {
      const k = kitEffect(page("off", [row("Row", type, effect)]), "Someone", 1, "off", 2);
      expect([k.squad, k.self, k.lines.map((l) => l.status)], effect).toEqual([{}, {}, ["other"]]);
    }
    // The roster's pages themselves: nothing for four of them, and the two unconditional Talent sentences are effects.
    for (const [name, place] of [["Cipher", "off"], ["Hysilens", "off"], ["Robin", "on"], ["Jiaoqiu", "on"]] as const) {
      const cost = STAGE2_PACK.characters.find((c) => c.name === name)!.cost;
      const t = teamReading(STAGE2_PACK.info![name], name, 1, place, cost);
      expect([t.effects.length, t.unplayed.size], name).toEqual([0, 1]);
      expect(profileFor(STAGE2_PACK, name, 1, place, cost).effects, name).toBeUndefined();
      expect(kitEffect(STAGE2_PACK.info![name], name, 1, place, cost).squad, name).toEqual({});
    }
    expect(teamReading(STAGE2_PACK.info!.Mydei, "Mydei", 1, "off", 2).effects).toMatchObject([{ triggers: [{ on: "always" }], changes: [{ stat: "dmg-dealt", who: "slot-1", amount: 0.15 }], status: "partial" }]);
    // With the trigger: "Use when taking action" is one too.
    expect(readTeamEffects([row("Row", "Skill", "Use when taking action.\nHas a 100% base chance to increase the DMG received by all enemies by 15%/20%/25%/30%, lasting for 3 turn(s).")], 4, "Someone").effects)
      .toMatchObject([{ triggers: [{ on: "turn-move" }], turns: 3, changes: [{ amount: 0.3 }] }]);
  });

  it("gives the squad no stat for a sentence it plays, and none for DEF reduction or a Skill Point move", () => {
    for (const name of ["Black Swan", "Coin Thief", "Brine Singer", "Hall Diva", "Pit King", "Ember Cook"]) {
      const info = STAGE2_SYNTHETIC[name] ?? STAGE2_PACK.info![name];
      const place = info.field === "off" ? "off" : "on";
      for (const stars of [1, 2, 3]) {
        const k = kitEffect(info, name, stars, place, info.cost);
        expect(k.squad, `${name} ${stars}★`).toEqual({});
        // Its sentences are the team reader's ("team"), and the generic shapes are not read from them (no "stacks build up").
        expect(k.lines.filter((l) => l.parts?.some((p) => p.reach === "team")).length, name).toBeGreaterThan(0);
        expect(k.profile.ramp, name).toBeUndefined();
      }
    }
    // Before stage 2: 40% × the assumed uptime as DMG Amplification for everyone, all fight long.
    const old = page("off", [row("Open House", "Talent", "Increases DMG taken by all enemies by 40%/50%/60%.")]);
    expect(kitEffect(old, "Thief", 1, "off", 2).squad.dmg).toBeUndefined();
    expect(0.4 * KIT_ASSUMED.uptime).toBeCloseTo(0.24, 12);
    // DEF reduction and DEF ignore: recognised by nothing, worth nothing (they were half their amount × the uptime).
    const def = page("off", [
      row("Decay", "Skill", "Use during action. Deals Wind DMG equal to 90%/110%/130% of Decay's ATK to one designated enemy. There is a 100% base chance of reducing the DEF of the enemy target by 10%/14%/18%, lasting for 3 turn(s)."),
      row("Loom", "Talent", `DMG from "Rot" ignores 15% of the target's DEF.`),
      row("Wither", "Talent", `Enemy targets in the "Wither" state have their DEF reduced by 12%/16%/20%.`),
    ]);
    const k = kitEffect(def, "Decay", 1, "off", 2);
    expect(k.squad).toEqual({});
    expect(k.lines.filter((l) => /DEF/.test(l.text)).map((l) => l.effect ?? "")).toEqual(["", "", ""]);
    // A move that reaches all enemies only by spending Skill Points: no Skill Points, so no attacks on all enemies.
    const sp = page("on", [row("Leap", "Talent", "By spending 2 more Skill Points, Dan's Basic ATK will deal DMG to all enemies.")]);
    expect(kitEffect(sp, "Dan", 1, "on", 2).profile.aoe).toBeUndefined();
    expect(profileOf(sp, "Dan", 1, "on", 2).aoe).toBeUndefined();
  });

  it("sizes a kit without its team effects: the owner's own hits are not made smaller by what the effect adds", () => {
    const withEffects = profileOf(STAGE2_SYNTHETIC["Coin Thief"], "Coin Thief", 1, "off", 3);
    const without: Profile = { ...withEffects };
    delete without.effects;
    expect(withEffects.effects).toHaveLength(2);
    const ref = { limit: 300, spd: 0, boss: true } as const;
    expect(profileFactor(withEffects, ref)).toBe(profileFactor(without, ref));
    // A profile that holds only team effects is a plain attacker.
    expect(profileFactor(profileFor(STAGE2_PACK, "Black Swan", 1, "off", 1), ref)).toBe(1);
  });
});

describe("the state: chance, stacks, countdown", () => {
  const def = (over: Partial<TeamEffectDef>): TeamEffectDef => ({ id: "x", name: "X", source: "Row", sentences: [], triggers: [{ on: "turn-move" }], holder: "enemies", changes: [{ stat: "dmg-taken", who: "holder", amount: 0.2 }], status: "partial", reason: "", assumed: [], ...over });
  const store = (rolls: number[], standing = ["e0", "e1"]) => {
    let drawn = 0;
    const s = createTeamEffects({ rng: () => rolls[drawn++] ?? 0.999, standing: () => standing, slot1: () => "a1" });
    return { s, drawn: () => drawn };
  };

  it("a base chance under 100% is one seeded draw per enemy; under the chance lands, at it or over does not", () => {
    const { s, drawn } = store([0.5999, 0.6]);
    s.add("a0", def({ chance: 0.6 }));
    const done = s.fire("a0", { on: "turn-move" });
    expect(done.map((x) => [x.holder, x.landed])).toEqual([["e0", true], ["e1", false]]);
    expect(drawn()).toBe(2);
    expect([s.taken("e0", false), s.taken("e1", false)]).toEqual([0.2, 0]);
    // 100% and 120%: certain, and no draw at all (TEAM_ASSUMED.resistance).
    for (const chance of [1, 1.2, undefined]) {
      const sure = store([0.999999, 0.999999]);
      sure.s.add("a0", def({ ...(chance !== undefined && { chance }) }));
      expect(sure.s.fire("a0", { on: "turn-move" }).every((x) => x.landed)).toBe(true);
      expect(sure.drawn()).toBe(0);
    }
    // A state its owner gains: one draw per use.
    const own = store([0.3, 0.7]);
    own.s.add("a0", def({ chance: 0.5, holder: "owner", changes: [{ stat: "dmg-dealt", who: "squad", amount: 0.5 }] }));
    expect(own.s.fire("a0", { on: "turn-move" }).map((x) => x.landed)).toEqual([true]);
    expect(own.s.fire("a0", { on: "turn-move" }).map((x) => x.landed)).toEqual([false]);
    expect(own.drawn()).toBe(2);
    expect(TEAM_ASSUMED.resistance).toContain("no Effect RES");
  });

  it("the same effect again starts its turns again and does not add; different effects add; stacks stop at the cap", () => {
    const { s } = store([]);
    s.add("a0", def({ turns: 3 }));
    s.add("a1", def({ id: "y", turns: 2, changes: [{ stat: "dmg-taken", who: "holder", amount: 0.15 }, { stat: "enemy-dmg-dealt", who: "holder", amount: 0.1 }] }));
    s.fire("a0", { on: "turn-move" });
    expect(s.tick("e0")).toEqual([]);
    expect(s.list().find((x) => x.holder === "e0")!.left).toBe(2);
    s.fire("a0", { on: "turn-move" });
    expect(s.list().find((x) => x.holder === "e0")!.left).toBe(3);
    expect(s.taken("e0", false)).toBe(0.2);
    s.fire("a1", { on: "turn-move" });
    expect(s.taken("e0", false)).toBeCloseTo(0.35, 12);
    expect(s.weakened("e0")).toBe(0.1);
    // a1's lasts 2 of e0's turns, a0's 3: each ends on its own count. e1's turns count nothing for e0.
    s.tick("e1"); s.tick("e1"); s.tick("e1");
    expect(s.taken("e0", false)).toBeCloseTo(0.35, 12);
    expect(s.tick("e0")).toEqual([]);
    expect(s.tick("e0").map((x) => x.id)).toEqual(["a1:y"]);
    expect([s.taken("e0", false), s.weakened("e0")]).toEqual([0.2, 0]);
    expect(s.tick("e0").map((x) => x.id)).toEqual(["a0:x"]);
    expect(s.taken("e0", false)).toBe(0);
    // Stacks: 12% at one, 4% more for each further one, five at most; a DoT takes its own part as well.
    const st = store([]);
    st.s.add("a0", def({ id: "roast", triggers: [{ on: "hit" }], holder: "enemy-hit", stacks: 5, turns: 2, changes: [{ stat: "dmg-taken", who: "holder", amount: 0.12, perStack: 0.04 }, { stat: "dmg-taken", who: "holder", amount: 0.12, perStack: 0.04, damage: "dot" }] }));
    const seen: number[][] = [];
    for (let k = 0; k < 7; k++) { st.s.fire("a0", { on: "hit" }, ["e0"]); seen.push([st.s.list()[0].stacks, r6(st.s.taken("e0", false)), r6(st.s.taken("e0", true))]); }
    expect(seen).toEqual([[1, 0.12, 0.24], [2, 0.16, 0.32], [3, 0.2, 0.4], [4, 0.24, 0.48], [5, 0.28, 0.56], [5, 0.28, 0.56], [5, 0.28, 0.56]]);
    expect(st.s.taken("e1", false)).toBe(0);
    // An enemy that is hit and no longer stands gets nothing; an effect cannot be given twice.
    expect(st.s.fire("a0", { on: "hit" }, ["e9"])).toEqual([]);
    expect(() => st.s.add("a0", def({ id: "roast" }))).toThrow(/twice/);
  });

  it("recipients: the holder, every enemy, the squad, Slot 1", () => {
    const { s } = store([]);
    s.add("a0", def({ id: "aura", triggers: [{ on: "always" }], holder: "owner", changes: [{ stat: "dmg-taken", who: "enemies", amount: 0.3 }] }));
    s.add("a0", def({ id: "aria", triggers: [{ on: "entry" }], holder: "owner", turns: 3, changes: [{ stat: "dmg-dealt", who: "squad", amount: 0.5 }] }));
    s.add("a2", def({ id: "king", triggers: [{ on: "always" }], holder: "owner", changes: [{ stat: "dmg-dealt", who: "slot-1", amount: 0.15 }] }));
    s.add("a3", def({ id: "own", triggers: [{ on: "hp-loss", onField: true }], holder: "owner", stacks: 3, turns: 3, changes: [{ stat: "dmg-dealt", who: "holder", amount: 0.2, perStack: 0.2 }] }));
    expect(s.listens("a3", "hp-loss")).toBe(true);
    expect(s.listens("a3", "hit")).toBe(false);
    // Nothing is on until something applies it.
    expect([s.taken("e0", false), s.dealt("a1")]).toEqual([0, 0]);
    for (const id of ["a0", "a2"]) s.fire(id, { on: "always" });
    s.fire("a0", { on: "entry" });
    // An Off-Field ally's loss does not count for "an on-field ally target"; an On-Field ally's does.
    expect(s.fire("a3", { on: "hp-loss", onField: false })).toEqual([]);
    s.fire("a3", { on: "hp-loss", onField: true });
    s.fire("a3", { on: "hp-loss", onField: true });
    // Every enemy, standing or not yet (a later wave); a1 is in Slot 1; a3 has two stacks of its own.
    expect([s.taken("e0", false), s.taken("e7", true)]).toEqual([0.3, 0.3]);
    expect([s.dealt("a0"), s.dealt("a1"), s.dealt("a2"), s.dealt("a3")].map(r6)).toEqual([0.5, 0.65, 0.5, 0.9]);
    // Aria counts down on its owner's turns only.
    s.tick("a1"); s.tick("a1"); s.tick("a1");
    expect(s.dealt("a0")).toBe(0.5);
    s.tick("a0"); s.tick("a0");
    expect(s.tick("a0").map((x) => x.id)).toEqual(["a0:aria"]);
    expect([s.dealt("a0"), s.dealt("a1")].map(r6)).toEqual([0, 0.15]);
  });
});

describe("Black Swan: every enemy takes more DMG, all fight long", () => {
  // 1★: "Increases DMG taken by all enemy targets by 20%".
  const swan = () => kit("Black Swan", 1, "off", 50);
  const foes = () => [fe("Small", 50, { atk: 1, spd: 20 }), fe("Big", 1e6, { atk: 80, spd: 125 }), dummy("Later", 1e6, 2)];

  it("exact amounts with and without her, a carried overkill that takes nothing twice, and allies who take no more", () => {
    const front = () => plain("Front", 100, 0);
    const without = play(flat([front()], foes(), 150));
    // t = 80: Big hits Front for 80. t = 100: Front's 100 defeats Small (50), and the 50 left go on to Big as they are.
    expect(hits(without, "a0")).toEqual([[100, 50], [100, 50]]);
    expect(hits(without, "e1", "a0")).toEqual([[80, 80]]);
    const out = play(flat([front(), swan()], foes(), 150));
    // 100 × 1.2 = 120 on Small: 50 are applied and 70 are left. The carry is those 70, not 70 × 1.2 = 84.
    expect(hits(out, "a0")).toEqual([[100, 50], [100, 70]]);
    expect(out.events.find((e) => e.kind === "hit" && e.from === "a0" && e.to === "e1")!.effect).toBe("a0:overkill");
    // Her own hit takes it too: 50 × 1.2 = 60.
    expect(hits(out, "a1")).toEqual([[100, 60]]);
    // What enemies deal is not changed.
    expect(hits(out, "e1", "a0")).toEqual([[80, 80]]);
    expect(feed(out, /Loom/)).toEqual(["0 Black Swan: Loom of Fate's Caprice"]);
  });

  it("an enemy of a later wave takes it from its first hit", () => {
    const out = play(flat([plain("Front", 100, 0), swan()], [fe("First", 100, { atk: 1, spd: 20 }), dummy("Second", 1e6, 2)], 250));
    // t = 100: 120 defeats First (100 applied) and Second arrives; her 50 × 1.2 = 60 is its first hit. t = 200: 120 and 60.
    expect(hits(out, "a0")).toEqual([[100, 100], [200, 120]]);
    expect(hits(out, "a1")).toEqual([[100, 60], [200, 60]]);
  });

  it("Break DMG and the hits on a broken enemy take it as well", () => {
    // A normal enemy's Weakness breaks at the third hit: Break DMG of 55% of the hit then, and 10% more DMG received
    // until its next turn. Her 20% multiplies both: 55 × 1.2 = 66 and 100 × 1.1 × 1.2 = 132.
    const run = (withSwan: boolean) => play(flat([fa("Breaker", 100, 4, { maxHp: 1e9 }), ...(withSwan ? [swan()] : [])], [dummy("Target")], 90));
    expect(hits(run(false), "a0")).toEqual([[20, 100], [40, 100], [60, 100], [60, 55], [80, 110]]);
    expect(hits(run(true), "a0")).toEqual([[20, 120], [40, 120], [60, 120], [60, 66], [80, 132]]);
  });

  it("a DoT tick and a helper's strike take it", () => {
    const dot: Profile = { moves: { turn: [{ mult: 1, target: "one", count: 1, stat: "ATK", raw: 1 }], dot: { mult: 0.5, turns: 2 } } };
    const squad = (withSwan: boolean) => [plain("Burner", 100, 0, { profile: dot }), { ...plain("Drone", 30, 0), summon: { emoji: "x", bond: "Test", spd: 100 } }, ...(withSwan ? [swan()] : [])];
    const foe = () => [fe("Target", 1e6, { atk: 1, spd: 250 })];
    const base = play(flat(squad(false), foe(), 130)), out = play(flat(squad(true), foe(), 130));
    // Burner's hit at 100; the DoT (50 a tick) at the enemy's turn at 120; the helper's 30 at 100.
    expect(hits(base, "a0", "e0", "a0:turn")).toEqual([[100, 100]]);
    expect(hits(out, "a0", "e0", "a0:turn")).toEqual([[100, 120]]);
    expect(hits(base, "a0", "e0", "a0:dot")).toEqual([[120, 50]]);
    expect(hits(out, "a0", "e0", "a0:dot")).toEqual([[120, 60]]);
    expect(hits(base, "a1")).toEqual([[100, 30]]);
    expect(hits(out, "a1")).toEqual([[100, 36]]);
  });
});

describe("Weaken at 120% and both of its changes", () => {
  // Coin Thief (invented), 1★. Talent: all enemies take 40% more. Skill ("Use during action", 160% SPD: turns at 62.5,
  // 125, 187.5): Weaken, −20% DMG dealt and +10% DMG received. Quick attacks every 20; the enemies every 40 and every 20.
  const quick = () => plain("Quick", 100, 4);
  const thief = () => made("Coin Thief", 1, 0);
  const foes = () => [fe("First", 600, { atk: 100, spd: 250 }), fe("Second", 1e6, { atk: 100, spd: 500, wave: 2 })];
  const fight = (withThief: boolean) => flat([quick(), ...(withThief ? [thief()] : [])], foes(), 150);

  it("before and after the Skill, on a new wave, and what the Weakened enemy deals", () => {
    const out = play(fight(true));
    expect(hits(out, "a0", "e0")).toEqual([
      [20, 140], [40, 140], [60, 140],   // the Talent alone: 100 × 1.4
      [80, 150],                         // Weakened at 62.5: 100 × (1 + 0.4 + 0.1)
      [100, 30],                         // 150 on the 30 HP left
    ]);
    // Second arrives at 100, not Weakened: the Talent alone, until the Skill at 125.
    expect(hits(out, "a0", "e1")).toEqual([[120, 140], [140, 150]]);
    // First attacks at 40 (100) and, Weakened, at 80 (100 × 0.8). Second at 120 (100) and, Weakened, at 140 (80).
    expect(hits(out, "e0", "a0")).toEqual([[40, 100], [80, 80]]);
    expect(hits(out, "e1", "a0")).toEqual([[120, 100], [140, 80]]);
    expect(feed(out, /Weaken|Open House/)).toEqual(["0 Coin Thief: Open House", "62.5 Coin Thief: Weaken on 1 enemy", "125 Coin Thief: Weaken on 1 enemy"]);
  });

  it("without its owner every amount is the plain one, and 120% draws nothing", () => {
    const base = play(fight(false));
    expect(hits(base, "a0", "e0")).toEqual([[20, 100], [40, 100], [60, 100], [80, 100], [100, 100], [120, 100]]);
    // First is defeated at 120 by Quick, who acts before it: its attacks are those at 40 and 80.
    expect(hits(base, "e0", "a0")).toEqual([[40, 100], [80, 100]]);
    // The same fight on two seeds is the same fight: nothing of Weaken is rolled (one On-Field target, flat).
    const a = play(fight(true), "one"), b = play(fight(true), "two");
    expect(a.events).toEqual(b.events);
    let draws = 0;
    simulateFight(flat([plain("Quick", 100, 4), thief()], [dummy("Still")], 150), () => { draws++; return 0.5; });
    expect(draws).toBe(0);
  });

  it("a knocked-down ally changes nothing of it, and a Self-Defense strike back is Weakened too", () => {
    // Self-Defense: an enemy hit by an On-Field character strikes back for 100% of its ATK.
    const squad = () => [plain("Quick", 100, 4, { maxHp: 1e6 }), thief()];
    const out = play(flat(squad(), [fe("Guard", 1e6, { atk: 100, spd: 20 })], 90, { affixes: ["Self-Defense"] }));
    expect(hits(out, "e0", "a0").map(([t, n]) => [t, n])).toEqual([[20, 100], [40, 100], [60, 100], [80, 80]]);
  });
});

describe("a 100% base chance, three turns", () => {
  // Brine Singer (invented), 1★: +10% DMG received for 3 turns, from the Skill at 62.5, 125, 187.5.
  const squad = (withHer: boolean) => [plain("Quick", 100, 4), ...(withHer ? [made("Brine Singer", 1, 0)] : [])];

  it("ends after three of the enemy's turns and comes back with the next Skill", () => {
    // The enemy has a turn every 10: 70, 80 and 90 after the Skill at 62.5; 130, 140 and 150 after the one at 125.
    const out = play(flat(squad(true), [fe("Fast", 1e6, { atk: 1, spd: 1000 })], 170));
    expect(hits(out, "a0", "e0")).toEqual([
      [20, 100], [40, 100], [60, 100],
      [80, 110],             // on: 100 × 1.1 (Quick acts before the enemy's turn at 80)
      [100, 100], [120, 100], // it ended at 90
      [140, 110],            // on again from 125
      [160, 100],            // ended at 150
    ]);
    expect(feed(out, /Undertow/)).toEqual([
      "62.5 Brine Singer: Undertow on 1 enemy (3 turns)", "90 Fast: Undertow ends",
      "125 Brine Singer: Undertow on 1 enemy (3 turns)", "150 Fast: Undertow ends",
    ]);
    expect(hits(play(flat(squad(false), [fe("Fast", 1e6, { atk: 1, spd: 1000 })], 170)), "a0", "e0").map(([, n]) => n)).toEqual([100, 100, 100, 100, 100, 100, 100, 100]);
  });

  it("used again before it ends, the three turns start again and the amount is not doubled", () => {
    // The enemy has a turn every 40. From 62.5: turns at 80 and 120 leave one; the Skill at 125 makes it three again,
    // so it is still on at 180 (without the refresh it would have ended at 160).
    const out = play(flat(squad(true), [fe("Slow", 1e6, { atk: 1, spd: 250 })], 190));
    expect(hits(out, "a0", "e0")).toEqual([[20, 100], [40, 100], [60, 100], [80, 110], [100, 110], [120, 110], [140, 110], [160, 110], [180, 110]]);
    expect(feed(out, /ends/)).toEqual([]);
  });

  it("an enemy of the next wave has it from the next use only", () => {
    const out = play(flat(squad(true), [fe("First", 300, { atk: 1, spd: 20 }), dummy("Second", 1e6, 2)], 150));
    // First: 100, 100, 100 → defeated at 60, before the first Skill. Second: plain until the Skill at 62.5.
    expect(hits(out, "a0")).toEqual([[20, 100], [40, 100], [60, 100], [80, 110], [100, 110], [120, 110], [140, 110]]);
  });
});

describe("a base chance under 100%, in a fight", () => {
  const gamble = page("off", [row("Gamble", "Skill", "Use during action. Gambler acts at 160%/200%/240% SPD.\nHas a 60% base chance to increase the DMG received by all enemies by 20%/25%/30%, lasting for 3 turn(s).")]);
  const squad = () => [plain("Quick", 100, 4), paged("Gambler", gamble, 1, 0)];

  it("lands under the chance and not at it: one draw per enemy standing, from the fight's own generator", () => {
    // Nothing else draws in this fight (flat, no enemy acts). First Skill at 62.5: draws for Left and Right.
    const run = (rolls: number[]) => { let k = 0; const out = simulateFight(flat(squad(), [dummy("Left", 2e6), dummy("Right", 1e6)], 110), () => rolls[k++] ?? 0.999); return { out, drawn: k }; };
    const both = run([0.5999, 0.5999]);
    expect(both.drawn).toBe(2);
    // Quick hits the weakest (Right): 100 before, 120 after.
    expect(hits(both.out, "a0", "e1")).toEqual([[20, 100], [40, 100], [60, 100], [80, 120], [100, 120]]);
    expect(feed(both.out, /Gamble/)).toEqual(["62.5 Gambler: Gamble on 2 enemies (3 turns)"]);
    const one = run([0.5999, 0.6]);
    expect(hits(one.out, "a0", "e1")).toEqual([[20, 100], [40, 100], [60, 100], [80, 100], [100, 100]]);
    expect(feed(one.out, /Gamble/)).toEqual(["62.5 Gambler: Gamble on 1 of 2 enemies (3 turns)"]);
    // The other way round: Right has it and Left has not.
    expect(hits(run([0.6, 0.5999]).out, "a0", "e1").map(([, n]) => n)).toEqual([100, 100, 100, 120, 120]);
  });

  it("is the same on the same seed and differs between seeds", () => {
    const fight = () => flat(squad(), [dummy("Only")], 400);
    const amounts = (seed: string) => hits(play(fight(), seed), "a0", "e0").map(([, n]) => n);
    expect(amounts("seed-a")).toEqual(amounts("seed-a"));
    const seen = new Set(["seed-a", "seed-b", "seed-c", "seed-d", "seed-e", "seed-f"].map((s) => amounts(s).join()));
    expect(seen.size).toBeGreaterThan(1);
    for (const s of seen) expect(s.split(",").every((n) => n === "100" || n === "120")).toBe(true);
  });
});

describe("a state for the squad from entering combat, three of its owner's turns", () => {
  // Hall Diva (invented), 1★: "Encore", +40% DMG dealt by the ally squad. Her turns are at 100, 200, 300; it ends at
  // the start of the third.
  const diva = () => made("Hall Diva", 1, 0);
  const drone = (): FighterIn => ({ ...plain("Drone", 30, 0), summon: { emoji: "x", bond: "Test", spd: 100 } });

  it("adds to the DMG Amplification a character already has, for On-Field and Off-Field characters, and ends", () => {
    const squad = (withHer: boolean) => [
      ...(withHer ? [diva()] : []),
      plain("Bare", 100, 0),                                              // no DMG Amplification of their own
      plain("Geared", 100, 0, { initial: { strength: 1, dmg: 0.5 } }),    // +50% from equipment, already in the 100
      plain("Back", 100, 0, { place: "off", initial: { strength: 1.4, dmg: 1 } }),
      drone(),
    ];
    const out = play(flat(squad(true), [dummy("Wall")], 330));
    // damageFactor(0.4) = 1 + 0.4 / 1.1 = 1.3636…: a character with none gets that, not ×1.4.
    const bare = r6(100 * damageFactor(0.4));
    // With 50% already: damageFactor(0.9) / damageFactor(0.5) = 1.7346… / 1.4444… = 1.2009…, not ×1.4 on top.
    const geared = r6(100 * damageFactor(0.9) / damageFactor(0.5));
    const back = r6(100 * damageFactor(1.4) / damageFactor(1));
    expect([bare, geared, back]).toEqual([136.363636, 120.094192, 113.168724]);
    expect(hits(out, "a1")).toEqual([[100, bare], [200, bare], [300, 100]]);
    expect(hits(out, "a2")).toEqual([[100, geared], [200, geared], [300, 100]]);
    expect(hits(out, "a3")).toEqual([[100, back], [200, back], [300, 100]]);
    // A Bond's helper has no DMG Amplification to add to: unchanged.
    expect(hits(out, "a4")).toEqual([[100, 30], [200, 30], [300, 30]]);
    expect(feed(out, /Encore/)).toEqual(["0 Hall Diva: Encore (3 turns)", "300 Hall Diva: Encore ends"]);
    // Owner removal: without her every hit is the plain one, from the first to the last.
    const base = play(flat(squad(false), [dummy("Wall")], 330));
    for (const id of ["a0", "a1", "a2"]) expect(hits(base, id).map(([, n]) => n)).toEqual([100, 100, 100]);
  });

  it("no static bonus remains: after the third turn the squad deals what it deals without her", () => {
    const out = play(flat([diva(), plain("Bare", 100, 4)], [dummy("Wall")], 420));
    const amounts = hits(out, "a1");
    // Bare attacks every 20. Her third turn is at 300 and she stands before Bare: from 300 on it is 100.
    expect(amounts.filter(([t]) => t < 300).every(([, n]) => n === 136.363636)).toBe(true);
    expect(amounts.filter(([t]) => t >= 300).map(([, n]) => n)).toEqual([100, 100, 100, 100, 100, 100, 100]);
    // The old conversion was a stat for the whole fight: 40% × the assumed uptime of 0.6 for everyone. No such stat is left.
    expect(kitEffect(STAGE2_SYNTHETIC["Hall Diva"], "Hall Diva", 1, "on", 2).squad).toEqual({});
  });

  it("is on for the entering-combat attacks of the squad, whoever is listed first", () => {
    const opener: Profile = { moves: { turn: [{ mult: 1, target: "one", count: 1, stat: "ATK", raw: 1 }], entry: [{ mult: 0.5, target: "one", count: 1, stat: "ATK", raw: 0.5 }] } };
    const open = (allies: FighterIn[]) => { const out = play(flat(allies, [dummy("Wall")], 50)); return out.events.filter((e) => e.kind === "hit" && out.units.find((u) => u.id === e.from)?.name?.startsWith("Opener")).map((e) => [out.units.find((u) => u.id === e.from)!.name, e.t, r6(e.amount!)]); };
    const up = r6(50 * damageFactor(0.4));
    expect(up).toBe(68.181818);
    // Listed after her: the state is on when the entry attack is dealt.
    expect(open([diva(), plain("Opener", 100, 0, { profile: opener })])).toEqual([["Opener", 0, up]]);
    // Listed before her: the same. Until the review each character's entry state and entry attack were played
    // together in board order, so this attack was dealt before "Encore" was on (50, and 68.18 with the two swapped).
    expect(open([plain("Opener", 100, 0, { profile: opener }), diva()])).toEqual([["Opener", 0, up]]);
    // On both sides of her, with identical stats: identical opening hits.
    expect(open([plain("Opener A", 100, 0, { profile: opener }), diva(), plain("Opener B", 100, 0, { profile: opener })])).toEqual([["Opener A", 0, up], ["Opener B", 0, up]]);
    // Without her: the plain 50, in either place.
    expect(open([plain("Opener", 100, 0, { profile: opener }), plain("Other", 100, 0)])).toEqual([["Opener", 0, 50]]);
    // The feed tells the state before the first entry attack.
    const out = play(flat([plain("Opener", 100, 0, { profile: opener }), diva()], [dummy("Wall")], 50));
    const told = out.events.findIndex((e) => e.kind === "boon" && /Encore/.test(e.text ?? "")), dealt = out.events.findIndex((e) => e.kind === "hit");
    expect(told).toBeGreaterThanOrEqual(0);
    expect(told).toBeLessThan(dealt);
    expect(TEAM_ASSUMED.entry).toContain("before any entering-combat attack");
  });
});

describe("the on-field Slot 1's DMG Amplification", () => {
  // Pit King (invented), 1★: +20%. damageFactor(0.2) = 1 + 0.2 / 1.05 = 1.190476…
  const king = () => made("Pit King", 1, 0);
  const up = r6(100 * damageFactor(0.2));
  const amounts = (allies: FighterIn[]) => { const out = play(flat(allies, [dummy("Wall")], 110)); return allies.map((_, i) => hits(out, `a${i}`).map(([, n]) => n)); };

  it("goes to the character in Slot 1 and to nobody else, wherever its owner stands in the list", () => {
    expect(up).toBe(119.047619);
    expect(amounts([plain("One", 100, 0, { slot: 1 }), plain("Two", 100, 0, { slot: 2 }), plain("Rear", 100, 0, { place: "off" }), king()])).toEqual([[up], [100], [100], [0]]);
    // Slot changes: the same two characters the other way round.
    expect(amounts([plain("One", 100, 0, { slot: 2 }), plain("Two", 100, 0, { slot: 1 }), king()])).toEqual([[100], [up], [0]]);
    // An empty Slot 1 gives it to nobody.
    expect(amounts([plain("One", 100, 0, { slot: 2 }), plain("Two", 100, 0, { slot: 3 }), king()])).toEqual([[100], [100], [0]]);
    // An input that names no place: its first On-Field character.
    expect(amounts([king(), plain("Rear", 100, 0, { place: "off" }), plain("One", 100, 0), plain("Two", 100, 0)])).toEqual([[0], [100], [up], [100]]);
    // Without its owner: plain.
    expect(amounts([plain("One", 100, 0, { slot: 1 }), plain("Two", 100, 0, { slot: 2 })])).toEqual([[100], [100]]);
  });

  it("combines with the equipment of the character in Slot 1 as one more piece would", () => {
    // 60% DMG Amplification from equipment is in the 100 already: damageFactor(0.8) / damageFactor(0.6), not × 1.2.
    const geared = r6(100 * damageFactor(0.8) / damageFactor(0.6));
    expect(geared).toBe(109.52381);
    expect(amounts([plain("One", 100, 0, { slot: 1, initial: { strength: 1.25, dmg: 0.6 } }), king()])[0]).toEqual([geared]);
  });
});

describe("the squad and the assembler: places, initial stats, the Counter Bond", () => {
  const INVENTED = ["Pit King", "Coin Thief", "Brine Singer", "Hall Diva", "Spire Seer", "Tempo Keeper"];
  const pack: CwPack = {
    ...STAGE2_PACK,
    characters: [...STAGE2_PACK.characters, { name: "Pilot", cost: 2 }, { name: "Wing", cost: 2 }, ...INVENTED.map((name) => ({ name, cost: STAGE2_SYNTHETIC[name].cost }))],
    info: { ...STAGE2_PACK.info, ...Object.fromEntries(INVENTED.map((name) => [name, STAGE2_SYNTHETIC[name]])), Pilot: { cost: 2, field: "both", roles: [], bonds: [], onField: [100], offField: [80], hp: [0] }, Wing: { cost: 2, field: "both", roles: [], bonds: [], onField: [100], offField: [80], hp: [0] } },
    equipment: { basic: [{ name: "Lens", tags: [], stats: "DMG Amplification 60%" }], advanced: [] },
  };
  const unit = (uid: number, name: string, items: string[] = []) => ({ uid, name, cost: pack.characters.find((c) => c.name === name)!.cost, stars: 1 as const, items });
  const context = (placed: SquadContext["placed"], touched: SquadContext["touched"] = []): SquadContext => ({
    placed, touched, bondContext: { nodes: 1, storeLevel: 3, isBasic: (item) => item === "Lens" },
    boss: false, av: 300, aha: null, ahaItems: [], holders: new Set<number>(), store: { on: 0, off: 0, dmg: 0, spd: 0, mit: 0, lucky: 0 },
    express: { express: 0, consumed: 0, enh: { fuel: 0, rail: 0, spd: 0 } }, robot: null,
    whimsy: 0, advantage: {}, battlePrep: false, plotBondCategory: "Plot Armor", rollCall7: false,
  });
  const opposition = (): OppositionContext => ({
    kind: "Combat", plane: 0, countdown: { base: 300, affix: 0, limit: 300 }, boost: { atk: 0, hp: 0, spd: 0 },
    active: [], siphoned: 0, frenzied: false, companion: 1, weakened: 0, strength: 100, trotterMult: 1,
    opponent: { name: "Test", normals: ["A", "B"], elites: ["C"], bosses: ["D", "E"] }, hardEncounter: false, lastCombat: false,
  });
  /** A unit's first hit in the assembled fight, with one enemy that no hit defeats in place of the encounter's. */
  const firstHit = (input: FightIn, id: string) => simulateFight({ ...input, enemies: [dummy("Wall")], flat: true }, createRng("slot")).events.find((e) => e.kind === "hit" && e.from === id)!.amount!;
  const assemble = (ctx: SquadContext) => { const squad = resolveSquad(pack, ctx); return { squad, input: assembleFight({ squad, opposition: opposition(), rank: 1, actionRecovery: false, idleItems: 0 }, () => 0).input }; };

  it("every character that fights gets their initial Strength and DMG Amplification, with no Express, Quintet or timed rule", () => {
    const { squad, input } = assemble(context([{ u: unit(1, "Pilot", ["Lens"]), place: "on" }, { u: unit(2, "Wing"), place: "on" }, { u: unit(3, "Pit King"), place: "off" }]));
    expect(squad.express).toBeNull();
    expect(squad.rules).toBeNull();
    expect(input.allies.map((a) => [a.name, a.initial, a.slot])).toEqual([
      ["Pilot", { strength: 1, dmg: 0.6 }, 1], ["Wing", { strength: 1, dmg: 0 }, 2], ["Pit King", { strength: 1, dmg: 0 }, undefined],
    ]);
    // Until stage 2 `initial` was passed only with the Astral Express, the Quintet Joint or a timed rule: the 20% for
    // Slot 1 would then have been applied to a Pilot with no DMG Amplification at all (× 1.1905 instead of × 1.0952).
    const base = { ...input, allies: input.allies.slice(0, 2) };
    expect(firstHit(input, "a0") / firstHit(base, "a0")).toBeCloseTo(damageFactor(0.8) / damageFactor(0.6), 12);
    expect(firstHit(input, "a0") / firstHit(base, "a0")).not.toBeCloseTo(damageFactor(0.2), 3);
    // Wing, in Slot 2, is not changed.
    expect(firstHit(input, "a1")).toBe(firstHit(base, "a1"));
  });

  it("no static bonus is left in a character's stats or displayed power", () => {
    const stat = (placed: SquadContext["placed"]) => resolveSquad(pack, context(placed)).per.find((p) => p.name === "Pilot")!;
    const alone = stat([{ u: unit(1, "Pilot", ["Lens"]), place: "on" }]);
    for (const partner of ["Pit King", "Mydei", "Black Swan", "Coin Thief", "Brine Singer"]) {
      const withThem = stat([{ u: unit(1, "Pilot", ["Lens"]), place: "on" }, { u: unit(3, partner), place: "off" }]);
      expect(withThem.stats, partner).toEqual(alone.stats);
      expect(withThem.power, partner).toBe(alone.power);
      expect(withThem.offense, partner).toBe(alone.offense);
    }
    const diva = stat([{ u: unit(1, "Pilot", ["Lens"]), place: "on" }, { u: unit(3, "Hall Diva"), place: "on" }]);
    expect([diva.stats, diva.power]).toEqual([alone.stats, alone.power]);
  });

  it("Height: the stated amount beside it is the kit reader's ASSUMED stat and the record says so; Height alone gives nothing", () => {
    // Spire Seer (invented), 1★. "Foresight": DMG dealt by the ally squad increases by 20% + Height × 5%. "Vantage":
    // the ally squad's DMG dealt by 4% × Height. One page for each, to tell what each gives the squad.
    const rows = STAGE2_SYNTHETIC["Spire Seer"].abilities![0].list;
    const only = (name: string) => page("off", rows.filter((r) => r.name === name), 3);
    const seers: CwPack = { ...pack, characters: [...pack.characters, { name: "Seer A", cost: 3 }, { name: "Seer B", cost: 3 }], info: { ...pack.info, "Seer A": only("Foresight"), "Seer B": only("Vantage") } };
    const stat = (partner?: string) => resolveSquad(seers, context([{ u: unit(1, "Pilot", ["Lens"]), place: "on" }, ...(partner ? [{ u: { uid: 3, name: partner, cost: 3, stars: 1 as const, items: [] }, place: "off" as const }] : [])])).per.find((p) => p.name === "Pilot")!;
    const alone = stat();
    // The assembled stats: the stated 20% at the assumed uptime, and nothing for the 5% a point of Height.
    expect(stat("Seer A").stats.dmg - alone.stats.dmg).toBeCloseTo(0.2 * KIT_ASSUMED.uptime, 12);
    expect(kitEffect(seers.info!["Seer A"], "Seer A", 1, "off", 3).squad).toEqual({ dmg: 0.2 * KIT_ASSUMED.uptime });
    expect(kitEffect(seers.info!["Seer A"], "Seer A", 3, "off", 3).squad).toEqual({ dmg: 0.4 * KIT_ASSUMED.uptime });
    // Height alone: until the review the 4% beside "× Height" was read as a stated amount (0.024 for the squad).
    expect(stat("Seer B").stats).toEqual(alone.stats);
    expect(stat("Seer B").power).toBe(alone.power);
    expect(kitEffect(seers.info!["Seer B"], "Seer B", 1, "off", 3).squad).toEqual({});
    expect([heightOnly(rows[0].effect), heightOnly(rows[1].effect), heightOnly("For every 1 point of Height, each stack adds 3% DMG.")]).toEqual([false, true, true]);
    // A ramp of the character's own damage is not read from a sentence that is Height alone either.
    expect(kitEffect(page("off", [row("Tall", "Talent", "For every 1 point of Height, each stack adds 3% DMG.")]), "Someone", 1, "off", 2).profile.ramp).toBeUndefined();
    // The record: partly played with the base named, and NOT PLAYED, each as the assembled stats above are.
    const rec = coverageOf({ ...seers, characters: [{ name: "Seer A", cost: 3 }, { name: "Seer B", cost: 3 }] });
    const a = rec.sentences.find((x) => x.owner === "Seer A")!, b = rec.sentences.find((x) => x.owner === "Seer B")!;
    expect(a.effects.map((e) => [e.status, e.claimId])).toEqual([["partial", "kit-approximation"]]);
    expect(a.effects[0].reason).toBe("ASSUMED kit approximation · squad DMG, from the amount the sentence states without Height, at the assumed uptime of 60%. NOT PLAYED: the part that grows with Height (Height is not tracked, so it counts as 0), and anything else in the sentence.");
    expect(b.effects.map((e) => [e.status, e.reason])).toEqual([["not-played", "Height is not tracked."]]);
  });

  it("Vibes: healing or a Shield in a sentence's condition is nobody's heal or Shield, and the record names Vibes", () => {
    // Tempo Keeper (invented): "When an ally provides healing or a Shield, Keeper gains 2 Vibes, capped at 40."
    const info = STAGE2_SYNTHETIC["Tempo Keeper"];
    const k = kitEffect(info, "Tempo Keeper", 1, "off", 2);
    expect([k.profile.shield, k.profile.heal, k.squad, k.self]).toEqual([undefined, undefined, {}, {}]);
    expect(k.lines.map((l) => l.parts ?? [])).toEqual([[], []]);
    // Until the review the words alone gave the squad an ASSUMED Shield and heal from this sentence.
    expect([KIT_ACTIONS.shield, KIT_ACTIONS.heal]).toEqual([0.18, 0.12]);
    // A sentence that does give them still does: the condition is what is left out, not the reader.
    const giver = kitEffect(page("off", [row("Care", "Talent", "When an ally provides healing, Carer grants all allies a Shield and restores HP for all allies.")]), "Carer", 1, "off", 2);
    expect([giver.profile.shield, giver.profile.heal]).toEqual([KIT_ACTIONS.shield, KIT_ACTIONS.heal]);
    const plainGiver = kitEffect(page("off", [row("Care", "Talent", "Provides all allies with a Shield.")]), "Carer", 1, "off", 2);
    expect(plainGiver.profile.shield).toBe(KIT_ACTIONS.shield);
    // In an assembled fight: nobody is shielded or healed by her, and the attacked ally takes the hit in full.
    const assembled = assemble(context([{ u: unit(1, "Pilot"), place: "on" }, { u: unit(3, "Tempo Keeper"), place: "off" }])).input;
    expect(assembled.allies.find((a) => a.name === "Tempo Keeper")!.profile).toMatchObject({});
    expect([assembled.allies.find((a) => a.name === "Tempo Keeper")!.profile?.shield, assembled.allies.find((a) => a.name === "Tempo Keeper")!.profile?.heal]).toEqual([undefined, undefined]);
    const out = simulateFight({ ...assembled, enemies: [fe("Biter", 1e9, { atk: 50, spd: 200 })], flat: true, limit: 210 }, createRng("vibes"));
    expect(out.events.filter((e) => e.kind === "heal" || e.kind === "shield")).toEqual([]);
    const rec = coverageOf({ ...pack, characters: [{ name: "Tempo Keeper", cost: 2 }] });
    expect(rec.sentences.map((x) => [x.status, x.effects[0].claimId, x.effects[0].reason])).toEqual([
      ["not-played", undefined, "Vibes is not counted: the fight keeps no such count, so nothing that gives it, spends it, is set off by it or grows with it is played."],
      ["not-played", undefined, "Vibes is not counted: the fight keeps no such count, so nothing that gives it, spends it, is set off by it or grows with it is played."],
    ]);
  });

  it("the place on the board decides Slot 1: the caller's place, an empty first place, a swap", () => {
    const slots = (placed: SquadContext["placed"]) => assemble(context(placed)).input.allies.map((a) => [a.name, a.slot]);
    // Without places: the position among the On-Field entries.
    expect(slots([{ u: unit(3, "Mydei"), place: "off" }, { u: unit(2, "Wing"), place: "on" }, { u: unit(1, "Pilot"), place: "on" }])).toEqual([["Mydei", undefined], ["Wing", 1], ["Pilot", 2]]);
    // With the board's places (run.ts): the first place is empty, so nobody is in Slot 1.
    expect(slots([{ u: unit(2, "Wing"), place: "on", slot: 2 }, { u: unit(1, "Pilot"), place: "on", slot: 4 }, { u: unit(3, "Mydei"), place: "off" }])).toEqual([["Wing", 2], ["Pilot", 4], ["Mydei", undefined]]);
    const amount = (placed: SquadContext["placed"], id: string) => firstHit(assemble(context(placed)).input, id);
    const plainHit = amount([{ u: unit(2, "Wing"), place: "on", slot: 1 }], "a0");
    expect(amount([{ u: unit(2, "Wing"), place: "on", slot: 1 }, { u: unit(3, "Pit King"), place: "off" }], "a0") / plainHit).toBeCloseTo(damageFactor(0.2), 12);
    expect(amount([{ u: unit(2, "Wing"), place: "on", slot: 2 }, { u: unit(3, "Pit King"), place: "off" }], "a0")).toBe(plainHit);
    // The roster's own one-sentence row (Mydei, 15%) is the same effect, without the Bond exception its page adds.
    expect(amount([{ u: unit(2, "Wing"), place: "on", slot: 1 }, { u: unit(3, "Mydei"), place: "off" }], "a0") / plainHit).toBeCloseTo(damageFactor(0.15), 12);
  });

  it('while the "Counter" Bond is active the Slot 1 bonus is left out, as the page says', () => {
    const level = { count: 2, effect: "Counter King joins the fight.", tier: "silver" } as const;
    const counter = { name: "Counter", category: "School", members: ["Pit King", "Wing"], summary: "", levels: [level] } as CwPack["bonds"][number];
    const placed: SquadContext["placed"] = [{ u: unit(2, "Wing"), place: "on" }, { u: unit(3, "Pit King"), place: "off" }];
    const off = assemble(context(placed)).input.allies.find((a) => a.name === "Pit King")!;
    expect(off.profile!.effects!.map((e) => e.name)).toEqual(["Crown"]);
    const active = assemble(context(placed, [{ bond: counter, count: 2, active: level, next: null, tier: "silver" }])).input;
    const on = active.allies.find((a) => a.name === "Pit King")!;
    expect(on.profile!.effects).toBeUndefined();
    // Keep the Bond's own stats fixed. Restore only the Slot 1 effect that the condition removed.
    const restored = { ...active, allies: active.allies.map(a => a === on ? { ...a, profile: { ...a.profile, effects: off.profile!.effects } } : a) };
    expect(firstHit(restored, "a0") / firstHit(active, "a0")).toBeCloseTo(damageFactor(0.2), 12);
    // A Bond that is only touched (no tier) is not active.
    const touched = assemble(context(placed, [{ bond: counter, count: 1, active: null, next: level, tier: null }])).input.allies.find((a) => a.name === "Pit King")!;
    expect(touched.profile!.effects).toHaveLength(1);
  });
});

describe("a stack on each enemy hit: one stack and the stacks the page states", () => {
  // Ember Cook (invented), 1★: "Scald" at a 150% base chance (certain, so nothing is drawn), 10% DMG received and a
  // further 10% for DoT at one stack; each further stack 5% and 5%; four at most; 2 turns. Her turns are at 100, 200, 300…; her page lists no move, so her turn attack is the
  // fight's own (100 here).
  const cook = (extra: Partial<FighterIn> = {}) => made("Ember Cook", 1, 100, extra);
  const rowOf = (...keep: RegExp[]) => { const r = STAGE2_SYNTHETIC["Ember Cook"].abilities![0].list[0]; return page("on", [{ ...r, effect: r.effect.split(/(?<=[.!])\s+|\n/).filter((x) => keep.some((k) => k.test(x))).join(" ") }], 3); };
  const HIT = /^When Cook hits/, ONE = /^At 1 stack/, MORE = /^Then, each subsequent stack/, CAP = /is capped at/;

  it("puts a stack on the enemy she hits, after the hit; other enemies and the hit itself take nothing", () => {
    // Quick attacks every 20. The enemy never acts, so the stack does not count down.
    const out = play(flat([cook(), plain("Quick", 100, 4)], [dummy("Main", 1e6), dummy("Other", 2e6)], 330));
    // Her own hit that inflicts the stack is dealt before it: 100, then 100 × 1.1, then × 1.15.
    expect(hits(out, "a0", "e0")).toEqual([[100, 100], [200, 110], [300, 115]]);
    const quick = hits(out, "a1", "e0");
    expect(quick.filter(([t]) => t < 100).every(([, n]) => n === 100)).toBe(true);
    // She stands first: at 100 her hit lands, then the stack, then Quick's hit at the same moment.
    expect(quick.filter(([t]) => t >= 100 && t < 200).map(([, n]) => n)).toEqual([110, 110, 110, 110, 110]);
    expect(quick.filter(([t]) => t >= 200 && t < 300).map(([, n]) => n)).toEqual([115, 115, 115, 115, 115]);
    expect(quick.filter(([t]) => t >= 300).map(([, n]) => n)).toEqual([120, 120]);
    expect(hits(out, "a1", "e1")).toEqual([]);
    expect(feed(out, /Scald/)).toEqual(["100 Ember Cook: Scald ×1 on Main (2 turns)", "200 Ember Cook: Scald ×2 on Main (2 turns)", "300 Ember Cook: Scald ×3 on Main (2 turns)"]);
    expect(out.events.filter((e) => e.kind === "boon" && /Scald/.test(e.text ?? "")).map((e) => [e.to, e.stacks])).toEqual([["e0", 1], ["e0", 2], ["e0", 3]]);
  });

  it("stops at the stated cap of four", () => {
    // 100, then one more stack with each of her hits: 10%, 15%, 20%, 25%, and 25% from then on.
    const out = play(flat([cook()], [dummy("Main", 1e6)], 730));
    expect(hits(out, "a0", "e0").map(([, n]) => n)).toEqual([100, 110, 115, 120, 125, 125, 125]);
  });

  it("a DoT tick takes the additional part as well, and the stack ends after two of the enemy's turns", () => {
    const burner: Profile = { moves: { turn: [{ mult: 1, target: "one", count: 1, stat: "ATK", raw: 1 }], dot: { mult: 0.5, turns: 2 } } };
    // The enemy has a turn every 80 (80, 160, 240, 320). Burner (every 100) leaves a DoT of 50 a tick for 2 turns.
    const out = play(flat([cook(), plain("Burner", 100, 0, { profile: burner })], [fe("Main", 1e6, { atk: 1, spd: 125 })], 330));
    // Stack at 100 (2 turns): the enemy's turns at 160 and 240 count it down; it ends at 240, after that turn's DoT.
    // Stack again at 200: a second stack, and two turns again: 240 and 320.
    expect(hits(out, "a1", "e0", "a1:dot")).toEqual([
      [160, 60],             // 50 × (1 + 0.1 + 0.1)
      [240, 65], [240, 65],  // two DoTs (from 100 and 200), two stacks: 50 × (1 + 0.15 + 0.15)
      [320, 70], [320, 70],  // the DoTs from 200 and 300; three stacks from 300: 50 × (1 + 0.2 + 0.2)
    ]);
    expect(hits(out, "a1", "e0", "a1:turn")).toEqual([[100, 110], [200, 115], [300, 120]]);
  });

  it("ends when she stops hitting: two of the enemy's turns after the last stack", () => {
    // The enemy has a turn every 125: one turn (125) after the stack at 100 leaves one more.
    const out = play(flat([cook(), plain("Quick", 100, 4)], [fe("Main", 1e6, { atk: 1, spd: 80 })], 190));
    // Stack at 100. The enemy's turn at 125 leaves one turn. Quick: 110 from 100 on.
    expect(hits(out, "a1", "e0").filter(([t]) => t >= 100).every(([, n]) => n === 110)).toBe(true);
    const long = play(flat([cook({ spd: -0.75 }), plain("Quick", 100, 4)], [fe("Main", 1e6, { atk: 1, spd: 250 })], 590));
    // Slowed to a turn every 400: stack at 400. The enemy has a turn every 40: the one at 400 comes after her hit at
    // the same moment and counts, and the one at 440 ends it. Quick (before the enemy at 440): 110 at 400, 420 and 440.
    const q = hits(long, "a1", "e0");
    expect(q.filter(([t]) => t < 400).every(([, n]) => n === 100)).toBe(true);
    expect(q.filter(([t]) => t >= 400 && t <= 440).map(([, n]) => n)).toEqual([110, 110, 110]);
    expect(q.filter(([t]) => t > 440).map(([, n]) => n)).toEqual([100, 100, 100, 100, 100, 100, 100]);
    expect(feed(long, /Scald/)).toEqual(["400 Ember Cook: Scald ×1 on Main (2 turns)", "440 Main: Scald ends"]);
  });

  it("without the page's sentence for further stacks, one stack's amounts are all that is played", () => {
    const one = rowOf(HIT, ONE, CAP);
    const read = teamReading(one, "Cook", 1, "on", 3);
    expect(read.effects[0].stacks).toBeUndefined();
    expect(read.effects[0].turns).toBe(2);
    expect(read.effects[0].changes.map((c) => c.perStack)).toEqual([undefined, undefined]);
    expect(read.effects[0].reason).toContain("the page states no amount for further stacks, so one stack's amounts are all that is played");
    expect(read.unplayed.size).toBe(0);
    const out = play(flat([paged("Cook", one, 1, 100), plain("Quick", 100, 4)], [dummy("Main")], 330));
    expect(hits(out, "a0", "e0")).toEqual([[100, 100], [200, 110], [300, 110]]);
    expect(hits(out, "a1", "e0").filter(([t]) => t >= 100).every(([, n]) => n === 110)).toBe(true);
  });

  it("with the growth sentence and no cap: one stack still, the growth is NOT PLAYED and is no ramp of her own damage", () => {
    // The partial page of the review: how a stack is inflicted, one stack's amounts and what each further stack adds,
    // without the sentence that caps the stacks and gives the duration.
    const info = rowOf(HIT, ONE, MORE);
    const growth = STAGE2_SYNTHETIC["Ember Cook"].abilities![0].list[0].effect.split(/(?<=[.!])\s+|\n/).find((x) => MORE.test(x))!;
    const read = teamReading(info, "Cook", 1, "on", 3);
    expect(read.effects).toMatchObject([{ name: "Scald", triggers: [{ on: "hit" }], holder: "enemy-hit", status: "partial" }]);
    expect([read.effects[0].stacks, read.effects[0].turns, read.effects[0].changes.map((c) => c.perStack)]).toEqual([undefined, undefined, [undefined, undefined]]);
    expect(read.effects[0].sentences).not.toContain(growth);
    expect(read.effects[0].reason).toContain("the page states an amount for further stacks and no cap on them, so one stack's amounts are all that is played");
    expect(read.effects[0].assumed).toContain("noDuration");
    expect(read.unplayed.get(growth)).toBe(`NOT PLAYED: the page states what each further stack of "Scald" adds and not how many stacks there can be (no '"Scald" is capped at …' sentence), so no stack after the first is counted and nothing stands in for this amount.`);
    // The kit: the growth sentence shapes nothing. Until the review it fell through to the generic reader, which took
    // "stack increases DMG" for a ramp of the character's own damage (+12% a turn: 100, 125.44 and 138.88 on this page's
    // model, where 100, 110 and 110 are stated).
    const k = kitEffect(info, "Cook", 1, "on", 3);
    expect(k.profile.ramp).toBeUndefined();
    expect([k.lines.find((l) => l.text === growth)!.parts, k.lines.find((l) => l.text === growth)!.effect]).toEqual([undefined, undefined]);
    expect(profileOf(info, "Cook", 1, "on", 3).ramp).toBeUndefined();
    const out = play(flat([paged("Cook", info, 1, 100), plain("Quick", 100, 4)], [dummy("Main")], 330));
    expect(hits(out, "a0", "e0")).toEqual([[100, 100], [200, 110], [300, 110]]);
    expect(hits(out, "a1", "e0").filter(([t]) => t >= 100).every(([, n]) => n === 110)).toBe(true);
    // The record says the same: the growth sentence NOT PLAYED for the missing cap, the other two partly played.
    const rec = coverageOf({ ...STAGE2_PACK, characters: [{ name: "Cook", cost: 3 }], info: { Cook: info } });
    expect(rec.sentences.map((x) => x.status)).toEqual(["partial", "partial", "not-played"]);
    expect(rec.sentences[2].effects.every((e) => e.status === "not-played" && /not how many stacks there can be/.test(e.reason))).toBe(true);
    expect(rec.sentences.flatMap((x) => x.effects).filter((e) => e.claimId === "kit-approximation")).toEqual([]);
  });

  it("without the amount for one stack nothing is played, and no sentence about the stack is a ramp", () => {
    for (const keep of [[HIT], [HIT, MORE], [HIT, MORE, CAP], [MORE]]) {
      const info = rowOf(...keep);
      const read = teamReading(info, "Cook", 1, "on", 3);
      expect(read.effects, String(keep)).toEqual([]);
      expect(read.unplayed.size, String(keep)).toBe(keep.length);
      expect([...read.unplayed.values()].every((why) => why.includes("gives no amount for one stack")), String(keep)).toBe(true);
      const k = kitEffect(info, "Cook", 1, "on", 3);
      expect([k.profile.ramp, k.squad], String(keep)).toEqual([undefined, {}]);
      expect(k.lines.every((l) => !l.parts), String(keep)).toBe(true);
    }
  });

  it("without the sentence that inflicts the stack nothing is played: 100, 100, 100, and no sentence about the stack is a ramp", () => {
    // The page of the second review: one stack's amounts, what each further stack adds and the cap, and no sentence
    // that says how an enemy gets a stack. No effect is made. Until that review only the "At 1 stack" sentence was
    // named NOT PLAYED: the growth sentence fell through to the generic kit reader, which took "each subsequent stack
    // increases DMG" for a ramp of the character's own damage, and her turn hits were 100, 112, 124.
    const NO_TRIGGER = "NOT PLAYED: no sentence of the page says how an enemy gets a stack, so the fight never puts one on, and nothing stands in for what this sentence states about the stack.";
    for (const keep of [[ONE, MORE, CAP], [ONE, MORE], [ONE, CAP], [ONE]]) {
      const info = rowOf(...keep);
      const read = teamReading(info, "Cook", 1, "on", 3);
      expect(read.effects, String(keep)).toEqual([]);
      // Every sentence left on the page is named, each once: the amount with the reason the roster's one-sentence row
      // has, the growth and the cap with theirs.
      expect([...read.unplayed].map(([sen, why]) => [ONE.test(sen), why]), String(keep)).toEqual(keep.map((k) => (k === ONE
        ? [true, "No sentence of the page says how an enemy gets a stack, so the fight never puts one on."] : [false, NO_TRIGGER])));
      const k = kitEffect(info, "Cook", 1, "on", 3);
      expect([k.profile.ramp, k.profile.effects, k.squad], String(keep)).toEqual([undefined, undefined, {}]);
      expect(k.lines.map((l) => [l.parts, l.effect]), String(keep)).toEqual(keep.map(() => [undefined, undefined]));
      expect(profileOf(info, "Cook", 1, "on", 3).ramp, String(keep)).toBeUndefined();
      // Three of her turns and sixteen hits of Quick's, all at the plain amount: nothing is on the enemy and nothing grows.
      const out = play(flat([paged("Cook", info, 1, 100), plain("Quick", 100, 4)], [dummy("Main")], 330));
      expect(hits(out, "a0", "e0"), String(keep)).toEqual([[100, 100], [200, 100], [300, 100]]);
      expect(hits(out, "a1", "e0").map(([, n]) => n), String(keep)).toEqual(Array(16).fill(100));
      expect(feed(out, /Scald/), String(keep)).toEqual([]);
      // The record: every sentence NOT PLAYED for the missing trigger, and none an "ASSUMED kit approximation".
      const rec = coverageOf({ ...STAGE2_PACK, characters: [{ name: "Cook", cost: 3 }], info: { Cook: info } });
      expect(rec.sentences.map((x) => x.status), String(keep)).toEqual(keep.map(() => "not-played"));
      expect(rec.sentences.flatMap((x) => x.effects).every((e) => e.claimId === undefined && /says how an enemy gets a stack/.test(e.reason)), String(keep)).toBe(true);
    }
    // A cap sentence in a row that says nothing else about a stack is not this reader's: it names nothing as NOT PLAYED.
    expect(teamReading(rowOf(CAP), "Cook", 1, "on", 3)).toEqual({ effects: [], unplayed: new Map() });
    // Growth and cap with neither the amount nor the trigger: both are named, for the missing amount.
    const bare = teamReading(rowOf(MORE, CAP), "Cook", 1, "on", 3);
    expect([bare.effects, bare.unplayed.size, [...bare.unplayed.values()].every((why) => why.includes("gives no amount for one stack"))]).toEqual([[], 2, true]);
    expect(kitEffect(rowOf(MORE, CAP), "Cook", 1, "on", 3).profile.ramp).toBeUndefined();
  });

  it("is not also a ramp of her own damage, and a fight without her is plain", () => {
    expect(profileOf(STAGE2_SYNTHETIC["Ember Cook"], "Ember Cook", 1, "on", 3).ramp).toBeUndefined();
    const base = play(flat([plain("Quick", 100, 4)], [dummy("Main")], 130));
    expect(hits(base, "a0").every(([, n]) => n === 100)).toBe(true);
  });
});

describe("HP-loss stacks, a state from the Ultimate, a state for the rest of the fight", () => {
  // Invented pages in the sentence forms of three more clauses the same parts play (owners, states and amounts are
  // scaffolding; the rows around them are the fixtures' own).
  const griever = page("off", [STAGE2_SYNTHETIC["Griever Vale"].abilities![0].list.find((r) => r.name === "Palms")!], 3);
  const jester = page("on", [STAGE2_SYNTHETIC["Jester Mask"].abilities![0].list.find((r) => r.name === "Faces")!]);
  const maiden = page("off", STAGE2_SYNTHETIC["Maiden Night"].abilities![0].list.map((r) => (r.name === "With Me" ? { ...r, effect: r.effect.replace("160%/200%/240% of", "200% of") } : r)), 1);

  it("a stack for each HP loss of an On-Field ally, four at most, for two of its owner's turns", () => {
    expect(teamReading(griever, "Griever", 2, "off", 3).effects).toMatchObject([{ triggers: [{ on: "hp-loss", onField: true }], holder: "owner", stacks: 4, turns: 2, changes: [{ stat: "dmg-dealt", who: "holder", amount: 0.2, perStack: 0.2 }] }]);
    // Griever (1★, 10% a stack) has a turn every 100. The enemy hits the Front every 40: at 40, 80, 120, 160, 200, 240.
    const out = play(flat([plain("Front", 100, 0, { maxHp: 1e9 }), paged("Griever", griever, 1, 100, { initial: { strength: 1, dmg: 0.4 } })], [fe("Main", 1e6, { atk: 10, spd: 250 })], 250));
    // At 100: two stacks (40, 80) → +20% on the 40% she has: damageFactor(0.6) / damageFactor(0.4). At 200: the cap of
    // four (120, 160, and no fifth from the loss at 200) → +40%: damageFactor(0.8) / damageFactor(0.4).
    expect(hits(out, "a1", "e0")).toEqual([[100, r6(100 * damageFactor(0.6) / damageFactor(0.4))], [200, r6(100 * damageFactor(0.8) / damageFactor(0.4))]]);
    expect([r6(100 * damageFactor(0.6) / damageFactor(0.4)), r6(100 * damageFactor(0.8) / damageFactor(0.4))]).toEqual([111.594203, 122.222222]); // (1 + 0.6 / 1.15) / (1 + 0.4 / 1.1) and (1 + 0.8 / 1.2) / (1 + 0.4 / 1.1)
    // The Front, who loses the HP, deals what they always deal.
    expect(hits(out, "a0", "e0")).toEqual([[100, 100], [200, 100]]);
    // Each loss starts the two turns again, so her turns at 100 and 200 never end it; the fifth and sixth loss add no stack.
    expect(feed(out, /Palms/)).toEqual(["40 Griever: Palms ×1 (2 turns)", "80 Griever: Palms ×2 (2 turns)", "120 Griever: Palms ×3 (2 turns)", "160 Griever: Palms ×4 (2 turns)", "200 Griever: Palms ×4 (2 turns)", "240 Griever: Palms ×4 (2 turns)"]);
    const quiet = play(flat([plain("Front", 100, 0, { maxHp: 1e9, profile: { hpCost: 0.5 } }), paged("Griever", griever, 1, 100)], [dummy("Main")], 100));
    // An HP cost paid by an On-Field ally is a loss too: the Front pays at 100, before Griever's turn at the same moment.
    expect(feed(quiet, /Palms/)).toEqual(["100 Griever: Palms ×1 (2 turns)"]);
    expect(hits(quiet, "a1", "e0")).toEqual([[100, r6(100 * damageFactor(0.1))]]);
    // An Off-Field ally's HP cost is no loss of "an on-field ally target": no stack.
    const rear = play(flat([plain("Front", 100, 0, { maxHp: 1e9 }), plain("Rear", 100, 0, { place: "off", maxHp: 1e9, profile: { hpCost: 0.5 } }), paged("Griever", griever, 1, 100)], [dummy("Main")], 100));
    expect(feed(rear, /Palms/)).toEqual([]);
    expect(hits(rear, "a2", "e0")).toEqual([[100, 100]]);
  });

  it("the stacks end after two of its owner's turns without a new loss", () => {
    // One enemy attack at 50 (SPD 200), then the enemy is defeated by the Front's big hit at 100; a second wave never attacks.
    const out = play(flat([plain("Front", 500, 0, { maxHp: 1e9 }), paged("Griever", griever, 1, 100)], [fe("Biter", 500, { atk: 10, spd: 200 }), dummy("Wall", 1e9, 2)], 430));
    // Stack at 50. Her turns at 100 and 200 count it down: on for her hit at 100, off from 200.
    // damageFactor(0.1) = 1 + 0.1 / 1.025 = 1.097560…
    expect(hits(out, "a1", "e1")).toEqual([[100, 109.756098], [200, 100], [300, 100], [400, 100]]);
    expect(feed(out, /Palms/)).toEqual(["50 Griever: Palms ×1 (2 turns)", "200 Griever: Palms ends"]);
  });

  it("a state with each Ultimate for three of its owner's turns, at the stated amount without Height", () => {
    const read = teamReading(jester, "Jester", 2, "on", 2).effects;
    expect(read).toMatchObject([{ name: "Enigma", triggers: [{ on: "ultimate" }], holder: "owner", turns: 3, changes: [{ stat: "dmg-taken", who: "enemies", amount: 0.1 }], status: "partial" }]);
    expect(read[0].reason).toContain("NOT PLAYED: the further 5% × Height");
    // 1★: 5%. With her Energy full at the start the Ultimate is cast on her first turn (100).
    const out = play(flat([paged("Jester", jester, 1, 0, { energy: 100 }), plain("Quick", 100, 4)], [dummy("Wall")], 430));
    const q = hits(out, "a1", "e0");
    expect(q.filter(([t]) => t < 100).every(([, n]) => n === 100)).toBe(true);
    // Her turns at 200 and 300 count it down to one; the next Ultimate at 300 makes it three again, and 5% it stays.
    expect(q.filter(([t]) => t >= 100).every(([, n]) => n === 105)).toBe(true);
    expect(feed(out, /Enigma/)).toEqual(["100 Jester: Enigma (3 turns)", "300 Jester: Enigma (3 turns)"]);
    // With an Ultimate of 400 Energy (half of it at the start, the other half given here; 30 a turn after that) she
    // casts once in this time: her turns at 200, 300 and 400 count it down, and it ends.
    const dear = page("on", jester.abilities![0].list, 2, 400);
    const once = play(flat([paged("Jester", dear, 1, 0, { energy: 200 }), plain("Quick", 100, 4)], [dummy("Wall")], 450));
    expect(feed(once, /Enigma/)).toEqual(["100 Jester: Enigma (3 turns)", "400 Jester: Enigma ends"]);
    const late = hits(once, "a1", "e0");
    expect(late.filter(([t]) => t >= 100 && t < 400).every(([, n]) => n === 105)).toBe(true);
    expect(late.filter(([t]) => t < 100 || t >= 400).every(([, n]) => n === 100)).toBe(true);
  });

  it("from the memosprite's skill to the end of the fight, for every enemy, its owner and the memosprite", () => {
    const read = teamReading(maiden, "Maiden", 1, "off", 1);
    expect(read.effects).toMatchObject([{ name: "Deep Dusk", triggers: [{ on: "ability", name: "Dew" }], holder: "owner", changes: [{ stat: "dmg-taken", who: "enemies", amount: 0.08 }, { stat: "dmg-dealt", who: "holder", amount: 0.5 }] }]);
    expect(read.effects[0].turns).toBeUndefined();
    const squad = () => [plain("Other", 100, 4), paged("Maiden", maiden, 1, 100, { summons: { base: 0, mult: 1, hp: 1e9 } })];
    // A boss's Toughness (10) outlasts the memosprite's hits here, so no Weakness Break comes into the amounts.
    const out = play(flat(squad(), [fe("Wall", 1e9, { atk: 1, spd: 20, boss: true })], 260));
    const at = out.events.findIndex((e) => e.kind === "boon" && /Deep Dusk/.test(e.text ?? ""));
    expect(out.events[at].text).toBe("Maiden: Deep Dusk");
    const amounts = (id: string, list: FightOut["events"]) => list.filter((e) => e.kind === "hit" && e.from === id).map((e) => r6(e.amount!));
    const before = (id: string) => amounts(id, out.events.slice(0, at));
    const after = (id: string) => amounts(id, out.events.slice(at + 1));
    // Another character: plain before, 8% more received after.
    expect(new Set(before("a0"))).toEqual(new Set([100]));
    expect(new Set(after("a0"))).toEqual(new Set([108]));
    // Maiden herself: 50% more dealt and 8% more received: 100 × damageFactor(0.5) × 1.08 = 156.
    expect(new Set(before("a1"))).toEqual(new Set([100]));
    expect(new Set(after("a1"))).toEqual(new Set([r6(100 * damageFactor(0.5) * 1.08)]));
    // "Dew" is used again and again (100, 150, 200, 250): the state is on already, is told once and never ends.
    expect(out.events.filter((e) => e.kind === "resource" && /uses up/.test(e.text ?? "")).length).toBeGreaterThan(1);
    expect(feed(out, /Deep Dusk/)).toEqual([`${out.events[at].t} Maiden: Deep Dusk`]);
  });

  it("a row the fight never uses gives nothing, and a state with no way in is never on", () => {
    const keeper = page("off", [
      row("Palms", "Talent", 'When entering combat, summons Wyrm. "Newbud" cap is fixed at 120,000. When "Newbud" reaches its maximum limit, Wyrm uses "Sweep" and disappears after use, then Wyrm is summoned again.'),
      row("Sweep", "Memosprite Talent", "Deals 6 instance(s) of DMG, with each instance dealing Quantum DMG equal to 100.0%/125.0%/180.0% of Keeper's Max HP to one random enemy, and increasing DMG received by all enemies by 12.0%/18.0%/24.0%, lasting for 2 turn(s)."),
    ], 3);
    const read = teamReading(keeper, "Keeper", 1, "off", 3);
    expect(read.effects).toEqual([]);
    expect([...read.unplayed.values()][0]).toContain('The fight does not use "Sweep"');
    const night = page("on", [row("Voices", "Talent", 'When Night is in the "Deep Dusk" state, DMG received by all enemy targets additionally increases by 8%/16%/24%.')], 1);
    const on = teamReading(night, "Night", 1, "on", 1);
    expect(on.effects).toEqual([]);
    expect([...on.unplayed.values()][0]).toContain('No row of this page puts Night into the "Deep Dusk" state');
    // Neither is worth a stat to the squad at an assumed uptime.
    expect([kitEffect(keeper, "Keeper", 1, "off", 3).squad, kitEffect(night, "Night", 1, "on", 1).squad]).toEqual([{}, {}]);
    // The offline Castorice's memosprite does use its row every turn: the increase follows each use, for two turns.
    const cast = teamReading(STAGE2_PACK.info!.Castorice, "Castorice", 1, "off", 3).effects;
    expect(cast).toMatchObject([{ triggers: [{ on: "ability", name: "Netherwing" }], holder: "enemies", turns: 2, changes: [{ stat: "dmg-taken", who: "holder", amount: 0.15 }] }]);
  });
});

describe("the coverage record: every effect has its status and its reason", () => {
  const record = coverageOf(STAGE2_PACK);
  const of = (owner: string, part: string) => record.sentences.filter((s) => s.owner === owner && s.text.includes(part));
  const INVENTED = ["Coin Thief", "Brine Singer", "Hall Diva", "Pit King", "Ember Cook"];
  const made = coverageOf({ ...STAGE2_PACK, characters: INVENTED.map((name) => ({ name, cost: STAGE2_SYNTHETIC[name].cost })), info: Object.fromEntries(INVENTED.map((name) => [name, STAGE2_SYNTHETIC[name]])) });
  const madeOf = (owner: string, part: string) => made.sentences.filter((s) => s.owner === owner && s.text.includes(part));

  it("the offline roster: the two unconditional sentences are effects, and a row without a trigger is NOT PLAYED, by no average", () => {
    const swan = of("Black Swan", "Increases DMG taken")[0];
    expect(swan.status).toBe("played");
    expect(swan.effects[0]).toMatchObject({ claimId: "team-effect", status: "played" });
    expect(swan.effects[0].reason).toContain("Every enemy of every wave takes 20% more DMG");
    const mydei = record.sentences.filter((s) => s.owner === "Mydei");
    expect(mydei.map((s) => [s.status, s.effects[0].claimId])).toEqual([["partial", "team-effect"]]);
    expect(mydei[0].effects[0].reason).toContain(TEAM_ASSUMED.slot1);
    // The one-sentence rows state an amount and no trigger: NOT PLAYED, with the reason, and no kit approximation.
    expect(of("Cipher", "Weaken")[0].effects.map((e) => [e.status, e.reason])).toEqual(Array(2).fill(["not-played", '"Hey, Jackpot for the Taking" does not say when it is used (no "Use during action"), so nothing in the fight applies it.']));
    expect(of("Hysilens", "100% base chance")[0].effects[0]).toMatchObject({ status: "not-played", reason: '"Overtone Hum: Chorus After Dark Tides" does not say when it is used (no "Use during action"), so nothing in the fight applies it.' });
    expect(of("Robin", "Aria")[0].effects[0].status).toBe("not-played");
    expect(of("Robin", "Aria")[0].effects[0].reason).toContain('No sentence of the page gives its owner "Aria" at a moment the fight has');
    expect(of("Jiaoqiu", "At 1 stack")[0].effects.map((e) => [e.status, e.reason])).toEqual(Array(2).fill(["not-played", "No sentence of the page says how an enemy gets a stack, so the fight never puts one on."]));
    for (const owner of ["Black Swan", "Cipher", "Hysilens", "Robin", "Mydei", "Jiaoqiu"])
      expect(record.sentences.filter((s) => s.owner === owner).flatMap((s) => s.effects).filter((e) => e.claimId === "kit-approximation"), owner).toEqual([]);
  });

  it("claims the played effects for the sentences they were read from, and nothing by an average", () => {
    expect(madeOf("Coin Thief", "Increases DMG taken")[0].status).toBe("played");
    const weaken = madeOf("Coin Thief", "Weaken")[0];
    expect(weaken.status).toBe("partial");
    expect(weaken.effects.map((e) => [e.status, e.claimId])).toEqual([["partial", "team-effect"], ["partial", "team-effect"]]);
    expect(weaken.effects[0].reason).toContain("it deals 20% less DMG and takes 10% more");
    expect(weaken.effects[0].reason).toContain(TEAM_ASSUMED.noDuration);
    expect(madeOf("Brine Singer", "100% base chance")[0].effects[0].reason).toContain(TEAM_ASSUMED.resistance);
    // The Skill's sentence, its countdown and the Talent that gives the state on entering combat are one effect.
    expect(made.sentences.filter((s) => s.owner === "Hall Diva").map((s) => [s.status, s.effects[0].claimId])).toEqual([["partial", "team-effect"], ["partial", "team-effect"], ["partial", "team-effect"]]);
    const king = made.sentences.filter((s) => s.owner === "Pit King");
    expect(king.map((s) => [s.status, s.effects[0].claimId])).toEqual([["partial", "team-effect"], ["partial", "team-effect"]]);
    expect(king[0].effects[0].reason).toContain(TEAM_ASSUMED.slot1);
    expect(king[1].effects[0].reason).toBe('While the "Counter" Bond is active the squad leaves the Slot 1 increase out, as this sentence says. NOT PLAYED: the increase it names instead, which no rule of the fight applies.');
    // The stack: four sentences, six clauses ("… and DoT received by an additional …" is a clause of its own).
    const scald = made.sentences.filter((s) => s.owner === "Ember Cook");
    expect(scald.map((s) => [s.status, s.effects.length])).toEqual([["partial", 1], ["partial", 2], ["partial", 2], ["partial", 1]]);
    expect(scald.flatMap((s) => s.effects).every((e) => e.claimId === "team-effect")).toBe(true);
    // No sentence of these pages is an "ASSUMED kit approximation".
    expect(made.sentences.flatMap((s) => s.effects).filter((e) => e.claimId === "kit-approximation")).toEqual([]);
  });

  it("lists what stays NOT PLAYED: Skill Points, Height, the Summon Bond's rows, a state with no way in", () => {
    expect(of("Hysilens", "recovers 1 Skill Points")[0]).toMatchObject({ status: "not-played" });
    expect(of("Hysilens", "recovers 1 Skill Points")[0].effects[0].reason).toBe("Fights have no Skill Point balance.");
    const pack: CwPack = { ...STAGE2_PACK, characters: [{ name: "Jester", cost: 2 }, { name: "Night", cost: 1 }, { name: "Singer", cost: 2 }, { name: "Decay", cost: 1 }], info: {
      Jester: page("on", [row("Faces", "Ultimate", 'Recovers 2 Skill Point(s) for allies. Additionally, grants Jester "Enigma," increasing DMG taken by all enemies by (5%/10%/15% + 5% × Height), lasting for 3 turn(s).'), row("Tall", "Talent", "Increases the ally squad's DMG dealt by 4% × Height.")]),
      Night: page("on", [row("Voices", "Talent", 'When Night is in the "Deep Dusk" state, DMG received by all enemy targets additionally increases by 8%/16%/24%.'), row("Woven", "Summon (New)", 'Takes effect only when the "Summon" Bond is active: DMG dealt by the ally squad increases by 20%/30%/40%.')], 1),
      Singer: page("on", [row("Zone", "Talent", "Within the Zone, the ally squad ignores (4%/6%/8% + Vibes × 0.2%) of enemy targets' DEF.")]),
      Decay: page("off", [row("Bind", "Talent", `While in the "Rot" state, the target's DEF decreases by 20% and DMG received increases by 30%/40%/50%.`), row("Loom", "Talent", `DMG from "Blight" ignores 15% of the target's DEF.`)], 1),
    } };
    const rec = coverageOf(pack);
    const one = (owner: string, part: string) => rec.sentences.find((s) => s.owner === owner && s.text.includes(part))!;
    expect(one("Jester", "Recovers 2").effects[0]).toMatchObject({ status: "not-played", reason: "Fights have no Skill Point balance." });
    // The stated amount of Riddle is played and the Height part is named as not played; a sentence that is Height alone is NOT PLAYED.
    expect(one("Jester", "Enigma").status).toBe("partial");
    expect(one("Jester", "Enigma").effects[0].reason).toContain("NOT PLAYED: the further 5% × Height");
    expect(one("Jester", "4% × Height").effects[0]).toMatchObject({ status: "not-played", reason: "Height is not tracked." });
    expect(kitEffect(pack.info!.Jester, "Jester", 1, "on", 2).squad).toEqual({});
    expect(one("Night", "Deep Dusk").effects[0].status).toBe("not-played");
    expect(one("Night", "Deep Dusk").effects[0].reason).toContain("so the state is never on here");
    expect(one("Night", "Summon").effects[0]).toMatchObject({ status: "not-played", reason: "The conditional Summon Bond row has no verified execution path." });
    // Vibes: a DEF ignore that grows with a count the fight does not keep. Nothing stands in for it.
    expect(one("Singer", "Vibes").effects[0]).toMatchObject({ status: "not-played", reason: "Enemy DEF reduction is not simulated." });
    expect(kitEffect(pack.info!.Singer, "Singer", 1, "on", 2).squad).toEqual({});
    // A clause with a DEF reduction beside an increase the kit reader still averages says both.
    const bind = one("Decay", "Rot").effects[0];
    expect(bind.status).toBe("partial");
    expect(bind.reason).toBe("ASSUMED kit approximation · enemy vulnerability. NOT PLAYED: the DEF reduction in the same clause (a fight has no DEF, and nothing stands in for it).");
    expect(one("Decay", "Blight").effects[0]).toMatchObject({ status: "not-played", reason: "Enemy DEF reduction is not simulated." });
    expect(kitEffect(pack.info!.Decay, "Decay", 1, "off", 1).squad).toEqual({ dmg: 0.3 * KIT_ASSUMED.uptime });
  });
});

describe("one set of sentence boundaries for the kit reader, the team effects and the record", () => {
  // A full stop inside closing quotes ends a sentence ('… base "Tempo." While …' is two). The record always listed the
  // two apart; until stage 2's second review the kit reader and the team effects read them as one line, so the record
  // found no kit line for either sentence, and words of both were read together.
  const pages: Record<string, CwCharInfo> = {
    // An averaged squad buff in the second sentence of such a pair.
    Warden: page("on", [row("Vow", "Talent", 'Warden has 15% base "Tempo." While Warden is in the "Still Water" state, DMG dealt by the ally squad increases by 30%/45%/60%.')], 3),
    // A stack named in the first sentence and an amount of damage in the second: neither says the damage grows.
    Sage: page("on", [row("Keys", "Talent", 'For every 2 time(s) Sage uses the Skill, Sage gains 1 stack of "Cipher Key." For every 4 stack(s), deals Additional DMG equal to 50%/60%/70% of Sage\'s ATK to one random enemy.')], 3),
  };
  const packOf = (info: Record<string, CwCharInfo>): CwPack => ({ ...STAGE2_PACK, characters: Object.keys(info).map((name) => ({ name, cost: info[name].cost })), info });
  /**
   * Every sentence the record lists is one kit line of the same row with the same text, in the same order: for each
   * character, position and cost the record has (a character a Bond brings in is read through `infoOf`, as the fight does).
   */
  const sameSentences = (pack: CwPack) => {
    const rec = coverageOf(pack);
    const views = new Map<string, { owner: string; place: "on" | "off"; cost: number; listed: string[] }>();
    for (const s of rec.sentences) {
      const key = `${s.owner}|${s.place}|${s.cost}`;
      if (!views.has(key)) views.set(key, { owner: s.owner, place: s.place, cost: s.cost, listed: [] });
      views.get(key)!.listed.push(`${s.ability}: ${s.text}`);
    }
    for (const [key, v] of views)
      expect(v.listed, key).toEqual(kitEffect(infoOf(pack, v.owner), v.owner, 1, v.place, v.cost).lines.map((l) => `${l.ability}: ${l.text}`));
    return rec.sentences.length;
  };

  it("a squad buff after a quoted full stop is its own line: claimed for its sentence, and not for the one before", () => {
    const k = kitEffect(pages.Warden, "Warden", 1, "on", 3);
    expect(k.lines.map((l) => [/Tempo/.test(l.text), l.parts])).toEqual([[true, undefined], [false, [{ effect: "squad DMG", reach: "squad" }]]]);
    expect(k.squad).toEqual({ dmg: 0.3 * KIT_ASSUMED.uptime });
    const rec = coverageOf(packOf({ Warden: pages.Warden }));
    // Until the review both read NOT PLAYED while the squad fought with 30% × the assumed uptime.
    expect(rec.sentences.map((s) => [s.status, s.effects.map((e) => [e.claimId, e.reason])])).toEqual([
      ["not-played", [[undefined, "No demonstrated implementation of this clause. Strength alone is insufficient evidence."]]],
      ["partial", [["kit-approximation", "ASSUMED kit approximation · squad DMG"]]],
    ]);
    // The claim is that sentence's: without it the squad has nothing, and without the first sentence it has the same.
    const only = (keep: RegExp) => page("on", [row("Vow", "Talent", pages.Warden.abilities![0].list[0].effect.split(/(?<=\.")\s+/).filter((x) => keep.test(x)).join(" "))], 3);
    expect(kitEffect(only(/Tempo/), "Warden", 1, "on", 3).squad).toEqual({});
    expect(kitEffect(only(/Still Water/), "Warden", 1, "on", 3).squad).toEqual({ dmg: 0.3 * KIT_ASSUMED.uptime });
  });

  it("a stack in one sentence and damage in the next are not a ramp of the character's own damage", () => {
    // Read as one line, "1 stack of" beside "Additional DMG … ATK" was the generic ramp (+12% a turn: 100, 112, 124).
    const k = kitEffect(pages.Sage, "Sage", 1, "on", 3);
    expect(k.lines).toHaveLength(2);
    expect(k.lines.flatMap((l) => l.parts ?? []).filter((p) => p.effect === "fights as: stacks build up")).toEqual([]);
    expect([k.profile.ramp, profileOf(pages.Sage, "Sage", 1, "on", 3).ramp]).toEqual([undefined, undefined]);
    // Her turn attack is the same on each of her turns. (What the second sentence deals is the move reader's.)
    const out = play(flat([paged("Sage", pages.Sage, 1, 100)], [dummy("Main")], 330));
    const turns = hits(out, "a0", "e0", "a0:turn");
    expect(turns.map(([t]) => t)).toEqual([100, 200, 300]);
    expect(new Set(turns.map(([, n]) => n)).size).toBe(1);
  });

  it("every sentence the record lists is one line of the kit reader, for the offline roster and the invented pages", () => {
    expect(sameSentences(STAGE2_PACK)).toBe(coverageOf(STAGE2_PACK).sentences.length);
    expect(sameSentences(packOf(STAGE2_SYNTHETIC))).toBeGreaterThan(0);
    expect(sameSentences(packOf(pages))).toBe(4);
  });

  it.skipIf(!process.env.CW_PACK)("on the wiki snapshot: every sentence has its line, and the two cases of the review", () => {
    const pack = readPack(process.env.CW_PACK!);
    expect(sameSentences(pack)).toBeGreaterThan(1000);
    // Jingliu: the sentence that raises the squad's DMG while she is in her state shares a wiki line with the one
    // before it, behind a quoted full stop. It is the kit's 60% × the assumed uptime, and the record says so of that
    // sentence and of no other in the row.
    const rec = coverageOf(pack);
    for (const place of ["on", "off"] as const) {
      const info = pack.info!.Jingliu;
      const SQUAD_DMG = /DMG dealt by the ally squad/;
      const listed = rec.sentences.filter((s) => s.owner === "Jingliu" && s.place === place && s.effects.some((e) => e.claimId === "kit-approximation" && /squad DMG/.test(e.reason)));
      expect(listed.map((s) => [SQUAD_DMG.test(s.text), s.status]), place).toEqual([[true, "partial"]]);
      expect(listed[0].effects.filter((e) => SQUAD_DMG.test(e.clause)).map((e) => [e.status, e.claimId, e.reason]), place).toEqual([["partial", "kit-approximation", "ASSUMED kit approximation · squad DMG"]]);
      const whole = kitEffect(info, "Jingliu", 1, place, info.cost).squad.dmg ?? 0;
      const cut: CwCharInfo = { ...info, abilities: info.abilities!.map((g) => ({ ...g, list: g.list.map((r) => ({ ...r, effect: r.effect.replace(/\s*When Jingliu enters[^.]*DMG dealt by the ally squad[^.]*\./, "") })) })) };
      expect(JSON.stringify(cut), place).not.toBe(JSON.stringify(info));
      expect(whole - (kitEffect(cut, "Jingliu", 1, place, info.cost).squad.dmg ?? 0), place).toBeCloseTo(0.6 * KIT_ASSUMED.uptime, 12);
    }
    // Anaxa, On-Field: a stack in one sentence and Additional DMG in the next gave him the generic ramp. No sentence
    // of his page is one now, and nothing on it says "stacks build up".
    const anaxa = pack.info!.Anaxa;
    expect(profileOf(anaxa, "Anaxa", 1, "on", anaxa.cost).ramp).toBeUndefined();
    expect(kitEffect(anaxa, "Anaxa", 1, "on", anaxa.cost).lines.flatMap((l) => l.parts ?? []).filter((p) => p.effect === "fights as: stacks build up")).toEqual([]);
  }, 60_000);
});

describe("a generic fallback the page's own numbered move replaces is in no fight, and the record does not claim it", () => {
  // The kit reader gives a character a generic Follow-Up ATK, Counter, DoT or area attack from the words of a sentence
  // (kits.ts KitShape), and profiles.ts drops that piece when the page gives the move its own numbers. Until stage 2's
  // third review the record claimed every such sentence as an "ASSUMED kit approximation", whether the piece was still
  // in the profile or not: a sentence about a point gained after an ally's Follow-Up ATK, and one about whom a
  // Follow-Up ATK is aimed at next, read partly played beside a numbered Follow-Up ATK, though removing either changed
  // no fight. All pages here are invented, in the sentence forms the readers know.
  const POINT = 'Each time an on-field ally holding "Marker" launches a Follow-Up ATK, Gambler gains 2 point(s) of "Ante."';
  const AIM = "Should its target fall first, the Follow-Up ATK is launched at another enemy instead.";
  const NUMBERED = "After an on-field ally attacks, Gambler launches a Follow-Up ATK, dealing Ice DMG equal to 80%/100%/120% of Gambler's ATK to one random enemy.";
  const TICK = "Each time the Zone's Wind DoT is triggered, Venom regenerates 1 Energy.";
  const pages: Record<string, CwCharInfo> = {
    // A Follow-Up ATK with the page's own numbers, and two sentences that only name a Follow-Up ATK.
    Gambler: page("off", [row("Stacked Deck", "Talent", `${NUMBERED} ${AIM}`), row("Side Bet", "Talent", POINT)], 4),
    // The same point sentence on a page that gives no Follow-Up ATK its numbers: the generic one is what the fight has.
    Onlooker: page("off", [row("Jab", "Skill", "Deals Ice DMG equal to 100%/120%/140% of Onlooker's ATK to one designated enemy."), row("Side Bet", "Talent", POINT.replace("Gambler", "Onlooker"))], 4),
    // A DoT with the page's own numbers, and a sentence that only names a DoT.
    Venom: page("on", [row("Sting", "Skill", "Deals Wind DMG equal to 100%/120%/140% of Venom's ATK to one designated enemy."), row("Miasma", "Talent", `At the start of each turn, enemies with Wind Shear take Wind DoT equal to 50%/60%/70% of Venom's ATK, lasting for 2 turn(s). ${TICK}`)], 2),
    // An Ultimate with listed hits on all enemies, in a sentence that also heals: the heal is the kit's, the area is the hits'.
    Blaze: page("on", [row("Flare", "Ultimate", "Deals Fire DMG equal to 200%/250%/300% of Blaze's ATK to all enemies, and restores HP for all on-field allies equal to 4% of Blaze's Max HP.")], 3),
    // A note about the character's own stat beside a stat for the squad.
    Cantor: page("on", [row("Hymn", "Skill", 'The "Chosen" have their SPD increased by 20%/26%/32%, and when the "Chosen" exists, the ally squad\'s CRIT DMG increased by an amount equal to 24%/30%/36%.')], 2),
  };
  const packOf = (info: Record<string, CwCharInfo>): CwPack => ({ ...STAGE2_PACK, characters: Object.keys(info).map((name) => ({ name, cost: info[name].cost })), info });
  const without = (info: CwCharInfo, sentence: string): CwCharInfo => ({ ...info, abilities: info.abilities!.map((g) => ({ ...g, list: g.list.map((r) => ({ ...r, effect: r.effect.split(sentence).join(" ").replace(/\s+/g, " ").trim() })) })) });
  const claims = (pack: CwPack, owner: string) => coverageOf(pack).sentences.filter((x) => x.owner === owner).map((x) => [x.status, x.effects.map((e) => [e.status, e.claimId, e.reason])]);
  const FOLLOW_UP_DROPPED = "Recognised by the kit reader and not played: fights as: Follow-Up ATK (a generic fallback the fight does not use: the Follow-Up ATK the page gives numbers for is the one played, with its own trigger).";
  /**
   * The review's own check, for a whole pack: take a sentence the record claims as a kit approximation out of its
   * page, and what the fight is assembled from (the profile with the pack's typical moves, and the kit's squad stats)
   * must differ. One case is allowed: a piece the finished profile still has and another sentence of the same kit
   * sets as well (a kit has one "heals the squad", however many of its sentences heal). Returns the sentences that
   * are claimed and change nothing.
   */
  const claimedForNothing = (pack: CwPack, stars = 1) => {
    const typ = typicalMoves(pack);
    const bad: string[] = [];
    let checked = 0;
    for (const ch of coverageOf(pack, stars).characters) for (const v of ch.views) {
      const info = infoOf(pack, v.owner)!;
      const inputs = (i: CwCharInfo) => JSON.stringify([profileOf(i, v.owner, stars, v.place, v.cost, typ), kitEffect(i, v.owner, stars, v.place, v.cost).squad]);
      const whole = inputs(info), k = kitEffect(info, v.owner, stars, v.place, v.cost), profile = profileOf(info, v.owner, stars, v.place, v.cost, typ);
      for (const x of v.sentences) {
        if (!x.effects.some((e) => e.claimId === "kit-approximation")) continue;
        checked++;
        const cut: CwCharInfo = { ...info, abilities: info.abilities!.map((g) => ({ ...g, list: g.list.map((r) => (r.name === x.ability ? { ...r, effect: r.effect.split(x.text).join(" ").replace(/\s+/g, " ").trim() } : r)) })) };
        if (inputs(cut) !== whole) continue;
        const line = k.lines.find((l) => l.ability === x.ability && l.text === x.text);
        const shared = (line?.parts ?? []).some((part) => part.reach === "profile" && !!part.shape && shapePlayed(profile, part.shape) && k.lines.some((l) => l !== line && l.parts?.some((q) => q.shape === part.shape)));
        if (!shared) bad.push(`${x.id}: ${x.effects.map((e) => e.reason).join(" | ")}`);
      }
    }
    return { bad, checked };
  };

  it("a sentence that only names a Follow-Up ATK is NOT PLAYED beside a numbered one: with or without it the fight is the same", () => {
    const pack = packOf(pages), typ = typicalMoves(pack), info = pages.Gambler;
    // The kit reader makes the generic piece of all three sentences; the finished profile has the numbered one only.
    const k = kitEffect(info, "Gambler", 1, "off", 4);
    expect(k.lines.map((l) => l.parts)).toEqual([0, 1, 2].map(() => [{ effect: "fights as: Follow-Up ATK", reach: "profile", shape: "followUp" }]));
    expect(k.profile.followUp).toEqual(KIT_ACTIONS.followUp);
    const profile = profileOf(info, "Gambler", 1, "off", 4, typ);
    expect([profile.followUp, profile.moves?.followUp?.hits.map((h) => h.raw), shapePlayed(profile, "followUp")]).toEqual([undefined, [0.8], false]);
    // The record: the numbered sentence is the Follow-Up ATK that is played; the two others are NOT PLAYED, with the reason.
    expect(claims(pack, "Gambler")).toEqual([
      ["partial", [["partial", "follow-up", "Only the selected follow-up runs, with an estimated trigger unless explicitly specified."]]],
      ["not-played", [["not-played", undefined, FOLLOW_UP_DROPPED]]],
      ["not-played", [["not-played", undefined, FOLLOW_UP_DROPPED]]],
    ]);
    // Taken out of the page one at a time and both together: the same profile, the same squad stats, the same fight.
    const fight = (i: CwCharInfo) => play(flat([plain("Striker", 100, 0), fa("Gambler", 50, 0, { cost: 4, stars: 1, place: "off", maxHp: 1e9, brk: -1, profile: profileOf(i, "Gambler", 1, "off", 4, typ) })], [dummy("Main")], 630));
    const whole = fight(info);
    for (const cut of [without(info, POINT), without(info, AIM), without(without(info, POINT), AIM)]) {
      expect(JSON.stringify(cut)).not.toBe(JSON.stringify(info));
      expect(profileOf(cut, "Gambler", 1, "off", 4, typ)).toEqual(profile);
      expect(kitEffect(cut, "Gambler", 1, "off", 4).squad).toEqual(k.squad);
      expect(fight(cut).events).toEqual(whole.events);
    }
    // What the fight has is the numbered Follow-Up ATK, 80% of 50, after every second attack of the ally: nothing at
    // the generic 80% after every third.
    expect(hits(whole, "a1", "e0", "a1:follow-up")).toEqual([[200, 40], [400, 40], [600, 40]]);
    // Without the numbered sentence the two others are all the page has, and then the generic piece is the fight's.
    const bare = without(info, NUMBERED);
    expect(profileOf(bare, "Gambler", 1, "off", 4, typ).followUp).toEqual(KIT_ACTIONS.followUp);
  });

  it("the same sentence on a page with no numbered Follow-Up ATK is the kit's ASSUMED approximation, and the fight has it", () => {
    const pack = packOf(pages), typ = typicalMoves(pack), info = pages.Onlooker;
    const profile = profileOf(info, "Onlooker", 1, "off", 4, typ);
    expect([profile.followUp, profile.moves?.followUp, shapePlayed(profile, "followUp")]).toEqual([KIT_ACTIONS.followUp, undefined, true]);
    expect(claims(pack, "Onlooker")).toEqual([
      ["played", [["played", "turn-one-atk", "One turn hit at the listed ATK multiplier per selected target."]]],
      ["partial", [["partial", "kit-approximation", "ASSUMED kit approximation · fights as: Follow-Up ATK"]]],
    ]);
    const fight = (i: CwCharInfo) => play(flat([plain("Striker", 100, 0), fa("Onlooker", 50, 0, { cost: 4, stars: 1, place: "off", maxHp: 1e9, brk: -1, profile: profileOf(i, "Onlooker", 1, "off", 4, typ) })], [dummy("Main")], 630));
    // The generic Follow-Up ATK: 80% of 50 after every third attack of the ally. Without the sentence there is none.
    expect(hits(fight(info), "a1", "e0", "a1:follow-up")).toEqual([[300, 40], [600, 40]]);
    const cut = without(info, pages.Onlooker.abilities![0].list[1].effect);
    expect(profileOf(cut, "Onlooker", 1, "off", 4, typ).followUp).toBeUndefined();
    expect(hits(fight(cut), "a1", "e0", "a1:follow-up")).toEqual([]);
  });

  it("a DoT and an Ultimate with listed numbers: the sentence that only names the DoT is NOT PLAYED, and the area is the hits'", () => {
    const pack = packOf(pages), typ = typicalMoves(pack);
    const venom = profileOf(pages.Venom, "Venom", 1, "on", 2, typ);
    expect([venom.dot, venom.moves?.dot, shapePlayed(venom, "dot")]).toEqual([undefined, { mult: 0.5, turns: 2 }, false]);
    expect(claims(pack, "Venom").slice(2)).toEqual([["not-played", [["not-played", undefined, "Recognised by the kit reader and not played: fights as: DoT (a generic fallback the fight does not use: the DoT the page gives numbers for is the one played)."]]]]);
    expect(profileOf(without(pages.Venom, TICK), "Venom", 1, "on", 2, typ)).toEqual(venom);
    // The Ultimate: its hits are the page's ("to all enemies" is each hit's target). The healing in the same
    // sentence is the kit's ASSUMED piece and stays claimed; the generic "Ultimate hits all enemies" is named as unused.
    const blaze = profileOf(pages.Blaze, "Blaze", 1, "on", 3, typ);
    expect([blaze.heal, blaze.moves?.ult?.map((h) => [h.raw, h.target]), shapePlayed(blaze, "ultAoe"), shapePlayed(blaze, "heal")]).toEqual([KIT_ACTIONS.heal, [[2, "all"]], false, true]);
    expect(claims(pack, "Blaze")).toEqual([["partial", [
      ["partial", "compiled-damage", "Damage is compiled, but the condition, timing or target has no complete behavioral check."],
      ["partial", "kit-approximation", "ASSUMED kit approximation · fights as: heals the squad. NOT PLAYED: fights as: Ultimate hits all enemies (a generic fallback the fight does not use: the Ultimate is played from the hits its page lists, each with its own targets)."],
    ]]]);
    // Every piece the fight reads whenever the profile has it; the four fallbacks only while no numbered move replaced them.
    const p: Profile = { aoe: true, dot: { ...KIT_ACTIONS.dot }, followUp: { ...KIT_ACTIONS.followUp }, counter: { ...KIT_ACTIONS.counter }, ult: { cost: 100, aoe: true } };
    expect((["aoe", "dot", "followUp", "counter", "ultAoe", "ramp", "heal"] as const).map((shape) => shapePlayed(p, shape))).toEqual([true, true, true, true, true, false, false]);
    expect(shapePlayed({ ult: { cost: 100, aoe: true }, moves: { ult: [{ mult: 2, target: "all", count: 1, stat: "ATK", raw: 2 }] } }, "ultAoe")).toBe(false);
    expect(shapePlayed({ ult: { cost: 100, aoe: false } }, "ultAoe")).toBe(false);
  });

  it("the claim names the effects that reach the fight, and not the reader's note on the character's own stat", () => {
    const k = kitEffect(pages.Cantor, "Cantor", 1, "on", 2);
    // The reader notes the SPD of the "Chosen" as the character's own (counted in their Strength): no part, no stat.
    expect(k.lines.map((l) => [l.effect, l.parts])).toEqual([["squad CRIT DMG; self SPD", [{ effect: "squad CRIT DMG", reach: "squad" }]]]);
    expect(k.squad).toEqual({ dmg: 0.24 * KIT_ASSUMED.critDmgWeight * KIT_ASSUMED.uptime });
    expect(k.self).toEqual({});
    // Until the review the reason read "squad CRIT DMG; self SPD".
    expect(claims(packOf(pages), "Cantor")).toEqual([["partial", [["partial", "kit-approximation", "ASSUMED kit approximation · squad CRIT DMG"]]]]);
  });

  it("no sentence of the offline roster or of the invented pages is claimed for a piece the fight does not have", () => {
    expect(claimedForNothing(packOf(pages))).toEqual({ bad: [], checked: 3 });
    expect(claimedForNothing(STAGE2_PACK).bad).toEqual([]);
    expect(claimedForNothing(packOf(STAGE2_SYNTHETIC)).bad).toEqual([]);
    // No reason of a kit approximation names a dropped piece as played.
    for (const pack of [packOf(pages), STAGE2_PACK, packOf(STAGE2_SYNTHETIC)]) for (const e of coverageOf(pack).sentences.flatMap((x) => x.effects))
      if (e.claimId === "kit-approximation") expect(e.reason.split("NOT PLAYED")[0], e.id).not.toMatch(/; (?:self |Follow-Up ATK(?:;|$))|· (?:self |Follow-Up ATK(?:;|$))/);
  });

  // The fourth review. A numbered Follow-Up ATK whose sentence the clause split parts in two: the clause that launches
  // it states no amount, and the clause with the amounts does not say what launches it. The fallback rule above read
  // the first as a dropped generic Follow-Up ATK and marked it NOT PLAYED, although it is that clause that makes the
  // hits a Follow-Up ATK answering the squad's attacks. Invented pages, in the two sentence forms the review named.
  // The wording and every number are this file's own: no sentence here is a wiki page's with the names changed (the
  // fifth review found two that were). What the readers need is kept and nothing else: a clause that launches a
  // Follow-Up ATK joined to its amounts by "and deals", and a limit said as "N of which is regained" or "N time(s) per turn".
  const LAUNCH = "Whenever another member of the squad attacks an enemy, Lurker at once launches Follow-Up ATK and deals";
  const REGAIN = "It can be launched up to 3 time(s), 1 of which is regained each time Lurker's turn ends.";
  const WALTZ = 'Each time another "Partner" attacks an enemy, Dancer launches Follow-Up ATK and deals';
  const PER_TURN = "Dancer can launch it 1/2/3 time(s) per turn.";
  const chasers: Record<string, CwCharInfo> = {
    Lurker: page("on", [row("Ambush", "Talent", `${LAUNCH} Ice DMG equal to 220%/280%/340% of Lurker's ATK to all enemies. ${REGAIN}`)], 5),
    // A second, weaker Follow-Up ATK in another row: each row's is an ability of its own, launched by its own count.
    Dancer: page("on", [
      row("Last Waltz", "Talent", `${WALTZ} 4 instance(s) of DMG, each dealing Fire DMG equal to 45% of Dancer's ATK to one random enemy. ${PER_TURN}`),
      row("Aside", "Talent", "Whenever another member of the squad attacks an enemy, Dancer launches Follow-Up ATK and deals Fire DMG equal to 15% of Dancer's ATK to one random enemy."),
    ], 5),
  };
  const TRIGGER = (uses: string) => `Launches the Follow-Up ATK the fight plays for this page: after each attack by another squad member (their turn move, or an Ultimate that deals damage), at most ${uses} between two of its owner's turns (the limit is the row's own sentence on it). ASSUMED: every such attack counts. Who the page says must attack or be attacked (a named state, a chosen target) is not checked, and attacks by summons, Follow-Up ATKs and Counters are not counted.`;
  const LIMIT = (uses: string) => `Limits the Follow-Up ATK the fight plays for this page: it is launched at most ${uses} between two of its owner's turns, and by every attack that counts until then. ASSUMED: a turn is its owner's own, and the uses come back when that turn ends.`;
  const REGAINED = " ASSUMED: the uses regained each turn are the limit. The larger number the page starts it with is NOT PLAYED.";
  const SELECTED = "Only the selected follow-up runs, with an estimated trigger unless explicitly specified.";
  /** The page with the words that launch the Follow-Up ATK taken out, and what they launched left as a plain sentence. */
  const unlaunched = (info: CwCharInfo, launch: string): CwCharInfo => ({ ...info, abilities: info.abilities!.map((g) => ({ ...g, list: g.list.map((r) => ({ ...r, effect: r.effect.replace(launch, "Deals") })) })) });
  /** An ally with a turn every 50 beside the owner, who has one every 100: the owner's Follow-Up ATK hits, as [time, amount]. */
  const chased = (name: string, info: CwCharInfo, stars: 1 | 2 | 3, typ: ReturnType<typeof typicalMoves>, enemies: FightIn["enemies"]) =>
    hits(play(flat([plain("Striker", 100, 1), fa(name, 100, 0, { cost: info.cost, stars, place: "on", maxHp: 1e9, brk: -1, profile: profileOf(info, name, stars, "on", info.cost, typ) })], enemies, 260)), "a1", undefined, "a1:follow-up");

  it("the clause that launches the numbered Follow-Up ATK is partly played, with its limit: without it nothing is launched", () => {
    const pack = packOf(chasers), typ = typicalMoves(pack), info = chasers.Lurker;
    // The kit line knows the generic pieces only, and the finished profile has neither: the claim is not theirs.
    const profile = profileOf(info, "Lurker", 1, "on", 5, typ);
    expect(kitEffect(info, "Lurker", 1, "on", 5).lines[0].parts?.map((p) => [p.shape, shapePlayed(profile, p.shape!)])).toEqual([["aoe", false], ["followUp", false]]);
    expect(profile.moves?.followUp).toMatchObject({ every: 1, cap: 1, ownTurn: false, hits: [{ raw: 2.2, target: "all", count: 1 }] });
    // Clause by clause: what launches it, then its amounts; and the sentence that limits it.
    expect(claims(pack, "Lurker")).toEqual([
      ["partial", [["partial", "follow-up-trigger", TRIGGER("1 time")], ["partial", "follow-up", SELECTED]]],
      ["partial", [["partial", "follow-up-limit", LIMIT("1 time") + REGAINED]]],
    ]);
    const first = coverageOf(pack).sentences.find((x) => x.owner === "Lurker")!;
    expect(first.effects.map((e) => e.clause)).toEqual(["Whenever another member of the squad attacks an enemy, Lurker at once launches Follow-Up ATK", "deals Ice DMG equal to 220%/280%/340% of Lurker's ATK to all enemies."]);
    // The fight. Striker attacks at 50, 100, 150, 200 and 250, Lurker has a turn at 100 and 200, and at the same moment
    // Striker is first. 220% of 100 to both enemies after the attack at 50; the one use is spent, so the attack at 100
    // launches nothing; Lurker's turn at 100 gives it back for 150, and the turn at 200 for 250. The 3 uses the page
    // starts with are NOT PLAYED: with them the attack at 100 would be answered too.
    const two = [dummy("Left"), dummy("Right")];
    expect(chased("Lurker", info, 1, typ, two)).toEqual([[50, 220], [50, 220], [150, 220], [150, 220], [250, 220], [250, 220]]);
    expect(chased("Lurker", info, 2, typ, two).map(([, n]) => n)).toEqual(Array(6).fill(280));
    // Without the clause the page has no Follow-Up ATK at all, numbered or generic, and nothing answers Striker.
    const cut = unlaunched(info, LAUNCH);
    expect(JSON.stringify(cut)).not.toBe(JSON.stringify(info));
    const bare = profileOf(cut, "Lurker", 1, "on", 5, typ);
    expect([bare.moves?.followUp, bare.followUp]).toEqual([undefined, undefined]);
    expect(chased("Lurker", cut, 1, typ, two)).toEqual([]);
    // Without the limit: no uses are counted, and the reader waits for its ASSUMED number of attacks (100 and 200).
    const free = without(info, REGAIN);
    expect(profileOf(free, "Lurker", 1, "on", 5, typ).moves?.followUp).toMatchObject({ every: MOVES_ASSUMED.followUpEvery, cap: undefined });
    expect(chased("Lurker", free, 1, typ, [dummy("Main")])).toEqual([[100, 220], [200, 220]]);
  });

  it("a limit listed by star is the owner's star's, and a second row's Follow-Up ATK is launched beside the first, by its own count", () => {
    const pack = packOf(chasers), typ = typicalMoves(pack), info = chasers.Dancer;
    // Until the review a limit listed by star was read as its last number at every star (3 here, at one star too). A
    // star past the list keeps its last value.
    expect([1, 2, 3, 4].map((stars) => [limitOfUses(PER_TURN, stars)?.uses, profileOf(info, "Dancer", stars, "on", 5, typ).moves?.followUp?.cap])).toEqual([[1, 1], [2, 2], [3, 3], [3, 3]]);
    expect([limitOfUses(REGAIN, 1), limitOfUses("Up to 4 time(s), 2 of which can be regained.", 1), limitOfUses("Dancer answers once per turn.", 3), limitOfUses("It can only be triggered once.", 3), limitOfUses("Deals DMG 3 time(s).", 1)]).toEqual([
      { uses: 1, said: "1 of which is regained", regained: true }, { uses: 2, said: "2 of which can be regained", regained: true },
      { uses: 1, said: "once per turn", regained: false }, { uses: 1, said: "only be triggered once", regained: false }, null]);
    // The page has two rows that each list a Follow-Up ATK, and each is an ability of its own. This test said the
    // second row's was NOT PLAYED ("only the strongest Follow-Up ATK on the page is played") and that it launched
    // nothing: the defect the second review of the damage clauses found (moves.ts dropped every row but one). Both
    // rows are claimed for their own row now, each with its own count and limit.
    const ROW = (s: string) => s.replace("for this page", "for this row (each row's is an ability of its own)");
    const ROW_LIMIT = (s: string) => s.replace("for this page", "for this row");
    const EACH = "Each of the 2 rows of this page that list a Follow-Up ATK runs its own, with its own count and limit and an estimated trigger unless explicitly specified.";
    const UNCOUNTED = "Launches the Follow-Up ATK the fight plays for this row (each row's is an ability of its own): after every 2 attacks by another squad member (their turn move, or an Ultimate that deals damage). ASSUMED: every such attack counts. Who the page says must attack or be attacked (a named state, a chosen target) is not checked, and attacks by summons, Follow-Up ATKs and Counters are not counted. ASSUMED: the number of attacks, which the page does not give.";
    expect(MOVES_ASSUMED.followUpEvery).toBe(2);
    expect(claims(pack, "Dancer")).toEqual([
      ["partial", [["partial", "follow-up-trigger", ROW(TRIGGER("1 time"))], ["partial", "follow-up", EACH]]],
      ["partial", [["partial", "follow-up-limit", ROW_LIMIT(LIMIT("1 time"))]]],
      // The second row's clause has the same words; it launches that row's own Follow-Up ATK, with no limit of its own.
      ["partial", [["partial", "follow-up-trigger", UNCOUNTED], ["partial", "follow-up", EACH]]],
    ]);
    expect(coverageOf(pack, 2).sentences.filter((x) => x.owner === "Dancer").slice(0, 2).map((x) => x.effects.map((e) => e.reason))).toEqual([[ROW(TRIGGER("2 times")), EACH], [ROW_LIMIT(LIMIT("2 times"))]]);
    const dancer = profileOf(info, "Dancer", 1, "on", 5, typ);
    expect(dancer.moves?.followUps).toEqual([expect.objectContaining({ name: "Aside", every: MOVES_ASSUMED.followUpEvery, ownTurn: false, hits: [expect.objectContaining({ raw: 0.15 })] })]);
    expect(dancer.moves?.followUps?.[0].cap).toBeUndefined();
    expect(moveSet(info, 1, "on", 5, "Dancer").unread).toEqual([]);
    // One star: four hits of 45% of 100 after the attack at 50, none at 100 (the use is spent), again at 150 and 250.
    const four = (t: number) => [0, 1, 2, 3].map(() => [t, 45]);
    expect(chased("Dancer", info, 1, typ, [dummy("Main")])).toEqual([...four(50), ...four(150), ...four(250)]);
    // The second row's, through its own effect: 15% of 100 after every second attack of Striker's (100 and 200), with
    // no limit, whatever the first row's limit has left.
    const aside = (stars: 1 | 2) => hits(play(flat([plain("Striker", 100, 1), fa("Dancer", 100, 0, { cost: 5, stars, place: "on", maxHp: 1e9, brk: -1, profile: profileOf(info, "Dancer", stars, "on", 5, typ) })], [dummy("Main")], 260)), "a1", undefined, "a1:follow-up:2");
    expect(aside(1)).toEqual([[100, 15], [200, 15]]);
    // Two stars: two uses between her turns, so every attack of Striker's is answered.
    expect(chased("Dancer", info, 2, typ, [dummy("Main")])).toEqual([50, 100, 150, 200, 250].flatMap(four));
    expect(aside(2).map(([t]) => t)).toEqual([100, 200]);
    // Without the launching clause of the selected one, the weaker row is all the page has, at its ASSUMED count.
    const cut = unlaunched(info, WALTZ);
    expect(profileOf(cut, "Dancer", 1, "on", 5, typ).moves?.followUp).toMatchObject({ every: MOVES_ASSUMED.followUpEvery, cap: undefined, hits: [{ raw: 0.15 }] });
    expect(chased("Dancer", cut, 1, typ, [dummy("Main")])).toEqual([[100, 15], [200, 15]]);
  });

  it.skipIf(!process.env.CW_PACK)("on the wiki snapshot: Kafka's and The Dahlia's launching clauses, and the five limit sentences", () => {
    const pack = readPack(process.env.CW_PACK!), typ = typicalMoves(pack);
    const rec = coverageOf(pack);
    const launching = (owner: string, place: "on" | "off") => rec.sentences.filter((x) => x.owner === owner && x.place === place && x.effects.some((e) => e.claimId === "follow-up-trigger"));
    // The review's two: the clause that launches it, then the clause with its amounts. Kafka's has a third effect.
    for (const [owner, uses, amounts] of [["Kafka", "1 time", [[50, 300], [50, 300]]], ["The Dahlia", "1 time", [0, 1, 2, 3, 4].map(() => [50, 30])]] as const) {
      const info = pack.info![owner], found = launching(owner, "on");
      expect(found.map((x) => x.status), owner).toEqual(["partial"]);
      const dot = owner === "Kafka" ? " Also: ASSUMED kit approximation · fights as: DoT. The kit reader takes it from this clause as well. Another sentence of the page gives the same, and either is enough for it." : "";
      expect(found[0].effects.slice(0, 2).map((e) => [e.status, e.claimId, e.reason]), owner).toEqual([["partial", "follow-up-trigger", TRIGGER(uses)], ["partial", "follow-up", SELECTED + dot]]);
      expect(found[0].effects[0].clause, owner).toMatch(/launches Follow-Up ATK$/);
      // The review's fight: an ally's attack at 50 is answered at once (Kafka: 300% of 100 to both enemies; The
      // Dahlia: five hits of 30% of 100 at one enemy).
      const enemies = owner === "Kafka" ? [dummy("Left"), dummy("Right")] : [dummy("Main")];
      expect(chased(owner, info, 1, typ, enemies).filter(([t]) => t === 50), owner).toEqual(amounts);
      // Taken out of the page, with the rest of the sentence left: the numbered Follow-Up ATK is gone. Kafka's page
      // then has none. The Dahlia's row still names a Follow-Up ATK in its last sentence, so the kit reader's generic
      // one is no longer replaced: 80% of 100 after Striker's third attack, which is not what the page lists.
      const cut = unlaunched(info, found[0].effects[0].clause + " and deals");
      expect(JSON.stringify(cut), owner).not.toBe(JSON.stringify(info));
      const bare = profileOf(cut, owner, 1, "on", info.cost, typ);
      expect([bare.moves?.followUp, bare.followUp], owner).toEqual([undefined, owner === "Kafka" ? undefined : KIT_ACTIONS.followUp]);
      expect(chased(owner, cut, 1, typ, enemies), owner).toEqual(owner === "Kafka" ? [] : [[150, 80]]);
    }
    // No other clause of the roster is claimed as one that launches a Follow-Up ATK, at any star.
    for (const stars of [1, 2, 3, 4]) expect(coverageOf(pack, stars).sentences.filter((x) => x.effects.some((e) => e.claimId === "follow-up-trigger")).map((x) => `${x.owner} ${x.place}`), `${stars} stars`).toEqual(["The Dahlia on", "Kafka on"]);
    // The limit sentences: each belongs to the row of the Follow-Up ATK the fight plays, the limit is the one the
    // profile has, and without the sentence the profile is another (no limit, and the reader's ASSUMED count).
    const limits = rec.sentences.filter((x) => x.effects.some((e) => e.claimId === "follow-up-limit"));
    // Corrected with the damage clauses (stage 2, task 8): Cipher's Off-Field limit sentence was the fifth here. Her
    // Follow-Up ATK is now the page's own (launched when the "Patron" is attacked, fight/damageAbilities.ts), so the
    // sentence is claimed by that reader, and the limit is the ability's own cap.
    expect(limits.map((x) => `${x.owner} ${x.place}`).sort()).toEqual(["Feixiao on", "Kafka on", "The Dahlia off", "The Dahlia on"]);
    const patron = rec.sentences.filter((x) => x.owner === "Cipher" && x.place === "off" && x.effects.some((e) => e.claimId === "mark-follow-up"));
    expect(patron.map((x) => x.status)).toEqual(["partial", "partial"]);
    expect(profileOf(pack.info!.Cipher, "Cipher", 1, "off", pack.info!.Cipher.cost, typ).abilities?.find((a) => a.id === "follow-up")).toMatchObject({ caps: { betweenOwnTurns: 1 }, conditions: [{ kind: "struck", mark: "Patron" }] });
    for (const x of limits) {
      const info = pack.info![x.owner], name = `${x.owner} ${x.place}`;
      expect([x.status, x.effects.map((e) => e.reason)], name).toEqual(["partial", [LIMIT("1 time") + (x.owner === "Kafka" ? REGAINED : "")]]);
      expect(profileOf(info, x.owner, 1, x.place, info.cost, typ).moves?.followUp, name).toMatchObject({ every: 1, cap: 1, ownTurn: false });
      const cut = without(info, x.text);
      expect(JSON.stringify(cut), name).not.toBe(JSON.stringify(info));
      expect(profileOf(cut, x.owner, 1, x.place, info.cost, typ).moves?.followUp?.cap, name).toBeUndefined();
    }
    // The Dahlia's limit is listed by star, in both positions: 1, 2, 2, and the last value at four stars.
    for (const place of ["on", "off"] as const) expect([1, 2, 3, 4].map((stars) => profileOf(pack.info!["The Dahlia"], "The Dahlia", stars, place, pack.info!["The Dahlia"].cost, typ).moves?.followUp?.cap), place).toEqual([1, 2, 2, 2]);
  }, 60_000);

  it.skipIf(!process.env.CW_PACK)("on the wiki snapshot: the review's three sentences, Sunday's squad CRIT DMG sentence, and the whole roster at every star", () => {
    const pack = readPack(process.env.CW_PACK!);
    const rec = coverageOf(pack);
    // Sentences are named by their row and place in it, and never written out here.
    const at = (owner: string, place: "on" | "off", ability: string, n: number) => rec.sentences.filter((x) => x.owner === owner && x.place === place && x.ability === ability)[n - 1];
    const typ = typicalMoves(pack);
    for (const [owner, place, ability, n] of [["Aventurine", "off", "Shot Loaded Right", 5], ["Tribbie", "on", "Busy as Tribbie", 4], ["Tribbie", "off", "Busy as Tribbie", 4]] as const) {
      const x = at(owner, place, ability, n), info = pack.info![owner];
      // Corrected with the damage clauses (stage 2, task 8): Tribbie's sentence is one of the page's own Follow-Up
      // ATK now (fight/damageAbilities.ts), and that reader says why nothing of it is played. It is NOT PLAYED as before.
      const why = owner === "Tribbie" ? "A Follow-Up ATK that finds no enemy standing is not launched and is not kept for the next wave: the fight has no launch that waits for a target." : FOLLOW_UP_DROPPED;
      expect([x.status, x.effects.map((e) => [e.claimId, e.reason])], `${owner} ${place}`).toEqual(["not-played", [[undefined, why]]]);
      // The review's check: without the sentence the profile and the squad's stats are the same.
      const cut = without(info, x.text);
      expect(JSON.stringify(cut), owner).not.toBe(JSON.stringify(info));
      expect(profileOf(cut, owner, 1, place, info.cost, typ), `${owner} ${place}`).toEqual(profileOf(info, owner, 1, place, info.cost, typ));
      expect(kitEffect(cut, owner, 1, place, info.cost).squad, `${owner} ${place}`).toEqual(kitEffect(info, owner, 1, place, info.cost).squad);
      // Each of them has a Follow-Up ATK with numbers of its own, which is the one the fight plays.
      const played = profileOf(info, owner, 1, place, info.cost, typ);
      expect(played.moves?.followUp ?? played.abilities?.find((a) => a.id === "follow-up" && a.path === "follow-up"), `${owner} ${place}`).toBeDefined();
    }
    // Sunday's sentence on the squad's CRIT DMG, On-Field: the squad stat, and no SPD of "The Beatified".
    const beatified = rec.sentences.filter((x) => x.owner === "Sunday" && x.place === "on" && x.effects.some((e) => e.claimId === "kit-approximation" && /squad CRIT DMG/.test(e.reason)));
    expect(beatified.map((x) => x.effects.map((e) => e.reason))).toEqual([["ASSUMED kit approximation · squad CRIT DMG"]]);
    // The roster: at every star, a sentence claimed as a kit approximation changes what the fight is assembled from.
    const counts = [1, 2, 3, 4].map((stars) => { const r = claimedForNothing(pack, stars); expect(r.bad, `${stars} stars`).toEqual([]); return r.checked; });
    // 188 plus Kafka's second DoT sentence, minus the weaker grants on Huohuo and Tribbie.
    // A 5 Energy fallback cannot contribute beside a 10 Energy grant on the same page.
    expect(counts).toEqual([187, 187, 187, 187]);
  }, 60_000);

  // The fifth review. Two invented pages of this file were a wiki page's sentences with the names changed and the
  // page's own amounts, and one sentence of the roster's team pages was a page's word for word. An invented sentence
  // has to be the fixture's own: held against the snapshot, it differs from every sentence of every page in a stated
  // number, or in its wording beyond the names. Sentences the roster had before this task (the offline roster and the
  // invented pages above the team pages) are not judged here, in their own words or under another invented name.
  // No sentence of a page is written out: the two expected below are the fixture's, and the reason is beside them.
  it.skipIf(!process.env.CW_PACK)("on the wiki snapshot: no invented sentence is a page's sentence under other names", () => {
    const pack = readPack(process.env.CW_PACK!);
    const TEAM = ["Brine Singer", "Odds Reader", "Coin Thief", "Hall Diva", "Pit King", "Ember Cook", "Griever Vale", "Jester Mask", "Maiden Night", "Spire Seer", "Tempo Keeper"];
    const of = (info: Record<string, CwCharInfo>) => Object.values(info).flatMap((c) => (c.abilities ?? []).flatMap((g) => g.list.flatMap((r) => sentencesOf(r.effect))));
    const numbers = (s: string) => (s.match(/\d[\d.,/%]*/g) ?? []).map((n) => n.replace(/[.,]+$/, "")).join(" ");
    const words = (s: string) => (s.toLowerCase().match(/\d[\d.,/%]*|[a-z]+/g) ?? []).map((w) => (/^\d/.test(w) ? "#" : w));
    /** The words two sentences share in order, as a share of both (2 × longest common subsequence / their lengths). */
    const alike = (a: string[], b: string[]) => {
      let row = new Array<number>(b.length + 1).fill(0);
      for (const x of a) { const next = [0]; b.forEach((y, j) => next.push(x === y ? row[j] + 1 : Math.max(row[j + 1], next[j]))); row = next; }
      return (2 * row[b.length]) / (a.length + b.length);
    };
    /** The same sentence under other names: every stated number the same, and four words in five shared in order. */
    const same = (a: string, b: string) => numbers(a) === numbers(b) && alike(words(a), words(b)) >= 0.8;
    const real = of(pack.info!);
    const had = [...of(STAGE2_PACK.info!), ...of(Object.fromEntries(Object.entries(STAGE2_SYNTHETIC).filter(([name]) => !TEAM.includes(name))))];
    const mine = [...new Set([...of(Object.fromEntries(TEAM.map((name) => [name, STAGE2_SYNTHETIC[name]]))), ...of(pages), ...of(chasers)])].filter((s) => s.split(" ").length >= 5);
    expect(mine.length).toBeGreaterThan(40);
    expect(mine.filter((s) => !had.some((h) => same(s, h)) && real.some((r) => same(s, r)))).toEqual([
      // The two the reader leaves no room in: fight/teamEffects.ts reads each as a whole sentence, neither states an
      // amount, and the owner and the state are invented. Kept for the offline entry and countdown tests.
      "This duration decreases by 1 at the start of Diva's every turn.",
      'When entering combat, gains the Skill\'s "Encore" effect.',
    ]);
    // The check finds what the review found: a page's own sentences under an invented name are the same sentence,
    // and with one number changed they are not.
    for (const owner of ["Kafka", "The Dahlia", "Castorice"]) {
      const named = of({ [owner]: pack.info![owner] }).filter((s) => s.includes(owner) && /\d/.test(s) && s.split(" ").length >= 8);
      expect(named.length, owner).toBeGreaterThan(2);
      for (const s of named) {
        const renamed = s.split(owner).join("Somebody");
        expect(real.some((r) => same(renamed, r)), owner).toBe(true);
        expect(same(renamed.replace(/\d+/, (n) => String(Number(n) + 1)), s), owner).toBe(false);
      }
    }
  });
});

/**
 * The wiki snapshot, when one is given (CW_PACK=<file>): the real pages give exactly these effects. No sentence of a
 * page is written out here: the pages are read from the local file, and what is compared is what the reader made of
 * them. This is where the real characters are checked; the tests above run on invented pages.
 */
describe.skipIf(!process.env.CW_PACK)("the wiki snapshot's pages", () => {
  it("reads team effects for the nine characters in scope and for nobody else", () => {
    const pack = readPack(process.env.CW_PACK!);
    const found: string[] = [];
    const unplayed: string[] = [];
    for (const c of pack.characters) {
      const info = pack.info?.[c.name];
      if (!info) continue;
      for (const place of (info.field === "both" ? ["on", "off"] : [info.field]) as ("on" | "off")[]) {
        const t = teamReading(info, c.name, 1, place, c.cost);
        for (const e of t.effects) found.push(`${c.name} ${place}: ${describeTeamEffect(e)} [${e.status}]`);
        for (const why of t.unplayed.values()) unplayed.push(`${c.name} ${place}: ${why}`);
        // A sentence the team reader plays, or names as NOT PLAYED, is worth nothing else: no stat, no generic shape.
        for (const l of kitEffect(info, c.name, 1, place, c.cost).lines) {
          if (t.unplayed.has(l.text)) expect(l.parts ?? [], `${c.name}: ${l.text}`).toEqual([]);
          if (t.effects.some((e) => e.sentences.includes(l.text))) expect(l.parts?.map((p) => p.reach), `${c.name}: ${l.text}`).toEqual(["team"]);
          if (heightOnly(l.text)) expect(l.parts ?? [], `${c.name}: ${l.text}`).toEqual([]);
        }
      }
    }
    expect(found.sort()).toEqual([
      "Black Swan off: Loom of Fate's Caprice (always): all enemies: 20% more DMG received [played]",
      "Castorice off: Desolation Across Palms (when an On-Field ally loses HP, up to 3 stacks, 3 turns): its owner: 20% (+20% per further stack) more DMG dealt [partial]",
      "Castorice on: Desolation Across Palms (when an ally loses HP, up to 3 stacks, 3 turns): its owner: 20% (+20% per further stack) more DMG dealt [partial]",
      "Cipher off: The Hospitable Dolosian (always): all enemies: 30% more DMG received [played]",
      "Cipher off: Weaken (each turn move, 120% base chance): all enemies standing: 10% less DMG dealt · all enemies standing: 20% more DMG received [partial]",
      'Evernight off: Darkest Riddle (after "Dream, Dissolving, as Dew"): all enemies: 10% more DMG received · its owner: 60% more DMG dealt [partial]',
      "Hysilens off: Overtone Hum: Chorus After Dark Tides (each turn move, 100% base chance, 3 turns): all enemies standing: 15% more DMG received [partial]",
      "Jiaoqiu on: Ashen Roast (on hit, 100% base chance, up to 5 stacks, 2 turns): each enemy hit: 12% (+4% per further stack) more DMG received · each enemy hit: 12% (+4% per further stack) more DoT received [partial]",
      'Mydei off: Master is King (always, except while the "Counter" Bond is active): On-Field Slot 1: 15% more DMG dealt [partial]',
      "Robin on: Aria (entering combat, 3 turns): the squad: 50% more DMG dealt [partial]",
      "Sparkle on: Riddle (each Ultimate, 3 turns): all enemies: 6% more DMG received [partial]",
    ]);
    expect(unplayed.sort()).toEqual([
      'Castorice off: The fight does not use "Wings Sweep the Ruins" (the page ties it to a count the fight does not keep), so the increase of DMG received it brings is never applied.',
      `Evernight on: No row of this page puts Evernight into the "Darkest Riddle" state (the Off-Field page does, through its memosprite's skill), so the state is never on here.`,
      'Mydei off: While the "Counter" Bond is active the squad leaves the Slot 1 increase out, as this sentence says. NOT PLAYED: the increase it names instead, which no rule of the fight applies.',
    ]);
    expect(kitEffect(pack.info!.Cipher, "Cipher", 1, "off", 3).squad).toEqual({});
    expect(kitEffect(pack.info!["Black Swan"], "Black Swan", 1, "off", 1).squad).toEqual({});
  });

  it("Cipher herself in a fight: her Talent from the start, Weaken from her Skill, both of its changes, by star", () => {
    // The claim that her Talent is played, on her own page (the tests above use Coin Thief's invented amounts). She is
    // Off-Field and her page gives her SPD by star (160/200/240%): her first Skill is at 62.5, 50 and 41.67. Sweep hits
    // every enemy for 100 every 20; the enemies (a turn every 40) hit Sweep for 100. At 1, 2 and 3 stars the Talent is
    // 30/40/50% more DMG received, and Weaken 10/12/15% less DMG dealt and 20/25/30% more DMG received:
    //   1★  130 before her Skill, 150 after, and a Weakened enemy deals 90
    //   2★  140, 165, 88        3★  150, 180, 85
    const pack = readPack(process.env.CW_PACK!);
    const info = pack.info!.Cipher;
    const cipher = (stars: 1 | 2 | 3, hit = 0) => fa("Cipher", hit, 0, { cost: info.cost, stars, place: "off", maxHp: 1e9, brk: -1, profile: profileOf(info, "Cipher", stars, "off", info.cost) });
    const sweep = () => plain("Sweep", 100, 4, { profile: { moves: { turn: [{ mult: 1, target: "all", count: 1, stat: "ATK", raw: 1 }] } } });
    const pair = () => [fe("First", 1e6, { atk: 100, spd: 250 }), fe("Second", 1e6, { atk: 100, spd: 250 })];
    for (const [stars, skillAt, before, after, dealt] of [[1, 62.5, 130, 150, 90], [2, 50, 140, 165, 88], [3, 41.666667, 150, 180, 85]] as const) {
      const out = play(flat([sweep(), cipher(stars)], pair(), 150));
      for (const foe of ["e0", "e1"]) {
        // Sweep's seven hits, at 20 to 140: the Talent alone before her first Skill, and Weakened as well after it.
        expect(hits(out, "a0", foe), `${stars}★ ${foe}`).toEqual([20, 40, 60, 80, 100, 120, 140].map((t) => [t, t < skillAt ? before : after]));
        // The enemy's attacks: at 40 it is not Weakened yet, at 80 and 120 it is.
        expect(hits(out, foe, "a0"), `${stars}★ ${foe}`).toEqual([[40, 100], [80, dealt], [120, dealt]]);
      }
      // One line for the Talent at the start and one for the first Weaken; a later Skill changes nothing and says nothing.
      expect(out.events.filter((e) => e.kind === "boon" && /Weaken|Hospitable/.test(e.text ?? "")).map((e) => [r6(e.t), e.text]), `${stars}★`)
        .toEqual([[0, "Cipher: The Hospitable Dolosian"], [skillAt, "Cipher: Weaken on 2 enemies"]]);
    }
    // Without her every amount is the plain one.
    const base = play(flat([sweep()], pair(), 150));
    for (const foe of ["e0", "e1"]) {
      expect(hits(base, "a0", foe).map(([, n]) => n)).toEqual(Array(7).fill(100));
      expect(hits(base, foe, "a0").map(([, n]) => n)).toEqual([100, 100, 100]);
    }
    // Her own hits take both as well. Her page's Skill is 200% of ATK to all enemies, and Weaken is on before its
    // hits (TEAM_ASSUMED.order): 100 × 2 × 1.5 on each enemy at 62.5 and 125.
    const own = play(flat([cipher(1, 100)], pair(), 150));
    for (const foe of ["e0", "e1"]) expect(hits(own, "a0", foe, "a0:turn")).toEqual([[62.5, 300], [125, 300]]);
    // An enemy of the next wave has the Talent from its first hit and Weaken from her next Skill only (125).
    const quick = () => plain("Quick", 100, 4);
    const waves = play(flat([quick(), cipher(1)], [fe("First", 600, { atk: 100, spd: 250 }), fe("Second", 1e6, { atk: 100, spd: 500, wave: 2 })], 150));
    expect(hits(waves, "a0", "e0")).toEqual([[20, 130], [40, 130], [60, 130], [80, 150], [100, 60]]);   // 540 of 600, then the 60 left
    expect(hits(waves, "a0", "e1")).toEqual([[120, 130], [140, 150]]);
    expect(hits(waves, "e1", "a0")).toEqual([[120, 100], [140, 90]]);
    expect(feed(waves, /Weaken/)).toEqual(["62.5 Cipher: Weaken on 1 enemy", "125 Cipher: Weaken on 1 enemy"]);
    // 120% is certain: nothing of it is drawn (Sweep's attack on every enemy picks no target either).
    let draws = 0;
    simulateFight(flat([sweep(), cipher(1)], [dummy("Still")], 150), () => { draws++; return 0.5; });
    expect(draws).toBe(0);
  });

  it("the review's cases on the real pages: entry order, a page without its cap, Vibes, Height", () => {
    const pack = readPack(process.env.CW_PACK!);
    const real = (name: string, place: "on" | "off", hit: number, info = pack.info![name]) => fa(name, hit, 0, { cost: info.cost, stars: 1, place, maxHp: 1e9, brk: -1, profile: profileOf(info, name, 1, place, info.cost) });
    // Robin's "Aria" is on for the entering-combat attack of a character listed before her, as for one listed after.
    const opener: Profile = { moves: { turn: [{ mult: 1, target: "one", count: 1, stat: "ATK", raw: 1 }], entry: [{ mult: 0.5, target: "one", count: 1, stat: "ATK", raw: 0.5 }] } };
    const first = (allies: FighterIn[]) => { const out = play(flat(allies, [dummy("Wall")], 50)); return r6(out.events.find((e) => e.kind === "hit" && out.units.find((u) => u.id === e.from)?.name === "Opener")!.amount!); };
    const up = r6(50 * damageFactor(0.5));
    expect([first([plain("Opener", 100, 0, { profile: opener }), real("Robin", "on", 0)]), first([real("Robin", "on", 0), plain("Opener", 100, 0, { profile: opener })])]).toEqual([up, up]);
    // Jiaoqiu's page without the sentence that caps the stacks: one stack's amounts and no ramp (100, 112, 112).
    const page = pack.info!.Jiaoqiu;
    const without = (gone: RegExp): CwCharInfo => ({ ...page, abilities: page.abilities!.map((g) => ({ ...g, list: g.list.map((r) => ({ ...r, effect: r.effect.split(/(?<=[.!])\s+|\n/).filter((x) => !gone.test(x)).join(" ") })) })) });
    const capless = without(/is capped at \d+ stack/);
    expect(JSON.stringify(capless)).not.toBe(JSON.stringify(page));
    expect(profileOf(capless, "Jiaoqiu", 1, "on", page.cost).ramp).toBeUndefined();
    const out = play(flat([real("Jiaoqiu", "on", 100, capless), plain("Quick", 100, 4)], [dummy("Main")], 330));
    // (Her Ultimate at 300 is another attack; the turn attack is the one the review measured.)
    expect(hits(out, "a0", "e0", "a0:turn")).toEqual([[100, 100], [200, 112], [300, 112]]);
    // Her page without the sentence that inflicts the stack (the second review): no effect, and the growth sentence
    // left on the page is no ramp of her own damage. Her turn hits were 100, 112, 124; Quick's are plain too.
    const triggerless = without(/hits an enemy with Basic ATK, Skill or Ultimate/);
    expect(JSON.stringify(triggerless)).not.toBe(JSON.stringify(page));
    const none = teamReading(triggerless, "Jiaoqiu", 1, "on", page.cost);
    expect([none.effects, none.unplayed.size, [...none.unplayed.values()].every((why) => /says how an enemy gets a stack/.test(why))]).toEqual([[], 3, true]);
    expect(profileOf(triggerless, "Jiaoqiu", 1, "on", page.cost).ramp).toBeUndefined();
    const still = play(flat([real("Jiaoqiu", "on", 100, triggerless), plain("Quick", 100, 4)], [dummy("Main")], 330));
    expect(hits(still, "a0", "e0", "a0:turn")).toEqual([[100, 100], [200, 100], [300, 100]]);
    expect(hits(still, "a1", "e0").map(([, n]) => n)).toEqual(Array(16).fill(100));
    // Robin • Summeretto: no Shield and no heal from the sentence that counts her Vibes, in either position.
    const summer = pack.info!["Robin • Summeretto"];
    for (const place of ["on", "off"] as const) {
      const k = kitEffect(summer, "Robin • Summeretto", 1, place, summer.cost);
      expect([k.profile.shield, k.profile.heal], place).toEqual([undefined, undefined]);
    }
    const rec = coverageOf(pack);
    const vibes = rec.sentences.filter((x) => x.owner === "Robin • Summeretto" && /gains (?:Vibes by 1 point|1 Vibes)/.test(x.text));
    expect(vibes.map((x) => [x.place, x.status, x.effects[0].reason])).toEqual((["on", "off"] as const).map((place) => [place, "not-played", "Vibes is not counted: the fight keeps no such count, so nothing that gives it, spends it, is set off by it or grows with it is played."]));
    // Height beside a stated amount: the assembled squad stat is the stated amount at the assumed uptime, and the
    // record says partly played. (Fu Xuan's other 0.06 is mitigation from another sentence.)
    expect(kitEffect(pack.info!["Fu Xuan"], "Fu Xuan", 1, "off", pack.info!["Fu Xuan"].cost).squad.dmg).toBeCloseTo(0.1 * KIT_ASSUMED.uptime, 12);
    const tribbie = kitEffect(pack.info!.Tribbie, "Tribbie", 1, "on", pack.info!.Tribbie.cost).squad;
    expect([tribbie.luckyDmg, tribbie.dmg]).toEqual([0.15 * KIT_ASSUMED.uptime, 0.24 * 0.8 * KIT_ASSUMED.uptime]);
    const tall = rec.sentences.filter((x) => /\bHeight\b/.test(x.text) && x.effects.some((e) => e.claimId === "kit-approximation"));
    expect(tall.map((x) => `${x.owner} ${x.place}`)).toEqual(["Fu Xuan off", "Tribbie on", "Tribbie off"]);
    for (const x of tall) expect(x.effects.find((e) => /\bHeight\b/.test(e.clause))!.reason, x.owner).toContain("NOT PLAYED: the part that grows with Height");
    // Every other sentence that names Height is NOT PLAYED, and the kit reader made nothing of it that reaches a fight.
    for (const x of rec.sentences.filter((y) => /\bHeight\b/.test(y.text) && !tall.includes(y) && y.owner !== "Sparkle")) {
      expect(x.status, `${x.owner}: ${x.text}`).toBe("not-played");
      const k = kitEffect(pack.info![x.owner], x.owner, 1, x.place, x.cost);
      expect(k.lines.find((l) => l.text === x.text)?.parts ?? [], `${x.owner}: ${x.text}`).toEqual([]);
    }
  });
});
