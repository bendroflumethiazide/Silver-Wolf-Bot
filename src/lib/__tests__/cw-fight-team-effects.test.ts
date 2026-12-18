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
import { damageFactor } from "../currencywars/combat";
import { coverageOf } from "../currencywars/coverage";
import { profileFactor, simulateFight, type FightIn, type FightOut, type FighterIn, type Profile } from "../currencywars/engine";
import { assembleFight } from "../currencywars/fight/assemble";
import type { OppositionContext } from "../currencywars/fight/opposition";
import { resolveSquad, type SquadContext } from "../currencywars/fight/squad";
import { createTeamEffects, describeTeamEffect, readTeamEffects, TEAM_ASSUMED, teamAmount, type TeamEffectDef } from "../currencywars/fight/teamEffects";
import { KIT_ASSUMED, kitEffect, teamReading } from "../currencywars/kits";
import type { CwAbility, CwCharInfo } from "../currencywars/parse";
import { profileFor, profileOf, profileSummary } from "../currencywars/profiles";
import type { CwPack } from "../currencywars/sim";
import { createRng } from "../warp/simulator";
import { readPack } from "../../../scripts/cw-coverage-input";
import { fa, fe } from "./fixtures/cw/packs";
import { STAGE2_PACK } from "./fixtures/cw/roster-stage2";

const flat = (allies: FightIn["allies"], enemies: FightIn["enemies"], limit: number, more: Partial<FightIn> = {}): FightIn => ({ allies, enemies, limit, reviveCost: 15, boss: false, flat: true, ...more });
const play = (input: FightIn, seed = "team") => simulateFight(input, createRng(seed));
/** [time, amount] of every hit from one unit (to one unit, through one effect), in order. */
const hits = (out: FightOut, from: string, to?: string, effect?: string) => out.events.filter((e) => e.kind === "hit" && e.from === from && (!to || e.to === to) && (!effect || e.effect === effect)).map((e) => [e.t, Math.round(e.amount! * 1e6) / 1e6]);
const feed = (out: FightOut, about: RegExp) => out.events.filter((e) => e.kind === "boon" && about.test(e.text ?? "")).map((e) => `${e.t} ${e.text}`);
const r6 = (x: number) => Math.round(x * 1e6) / 1e6;

/** A character of the offline roster with the kit their fixture page gives them. */
const kit = (name: string, stars: 1 | 2 | 3, place: "on" | "off", hit: number, extra: Partial<FighterIn> = {}): FighterIn => {
  const cost = STAGE2_PACK.characters.find((c) => c.name === name)!.cost;
  return fa(name, hit, 0, { cost, stars, place, maxHp: 1e9, brk: -1, profile: profileFor(STAGE2_PACK, name, stars, place, cost), ...extra });
};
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
  it("reads each priority effect from the offline pages, with its owner's star, chance, stacks and end", () => {
    const of = (name: string, stars: number, place: "on" | "off") => teamReading(STAGE2_PACK.info![name], name, stars, place, STAGE2_PACK.characters.find((c) => c.name === name)!.cost);
    expect(of("Black Swan", 1, "off").effects).toMatchObject([{ name: "Loom of Fate's Caprice", triggers: [{ on: "always" }], holder: "owner", changes: [{ stat: "dmg-taken", who: "enemies", amount: 0.2 }], status: "played", assumed: [] }]);
    expect(of("Black Swan", 3, "off").effects[0].changes[0].amount).toBe(0.3);
    const cipher = of("Cipher", 2, "off").effects;
    expect(cipher.map((e) => e.name)).toEqual(["Weaken", "The Hospitable Dolosian"]);
    expect(cipher[0]).toMatchObject({ triggers: [{ on: "turn-move" }], chance: 1.2, holder: "enemies", status: "partial",
      changes: [{ stat: "enemy-dmg-dealt", who: "holder", amount: 0.12 }, { stat: "dmg-taken", who: "holder", amount: 0.25 }] });
    expect(cipher[0].turns).toBeUndefined();
    expect(cipher[1]).toMatchObject({ triggers: [{ on: "always" }], changes: [{ stat: "dmg-taken", who: "enemies", amount: 0.4 }], status: "played" });
    expect(of("Hysilens", 3, "off").effects).toMatchObject([{ triggers: [{ on: "turn-move" }], chance: 1, holder: "enemies", turns: 3, changes: [{ stat: "dmg-taken", who: "holder", amount: 0.25 }] }]);
    const aria = of("Robin", 2, "on").effects;
    expect(aria).toMatchObject([{ name: "Aria", triggers: [{ on: "entry" }], holder: "owner", turns: 3, changes: [{ stat: "dmg-dealt", who: "squad", amount: 0.7 }], status: "partial" }]);
    // The countdown is the page's own sentence, so it is not among the ASSUMED readings of this effect.
    expect(aria[0].assumed).toEqual(["amplification", "squad"]);
    expect(aria[0].sentences).toHaveLength(3);
    expect(aria[0].reason).toContain('the page does not say when Robin uses the Skill again, so no later "Aria" is played');
    expect(of("Mydei", 3, "off").effects).toMatchObject([{ triggers: [{ on: "always" }], changes: [{ stat: "dmg-dealt", who: "slot-1", amount: 0.45 }], unless: { bond: "Counter" } }]);
    const roast = of("Jiaoqiu", 2, "on").effects;
    expect(roast).toMatchObject([{ name: "Ashen Roast", triggers: [{ on: "hit" }], chance: 1, holder: "enemy-hit", stacks: 5, turns: 2,
      changes: [{ stat: "dmg-taken", who: "holder", amount: 0.15, perStack: 0.05 }, { stat: "dmg-taken", who: "holder", amount: 0.15, perStack: 0.05, damage: "dot" }] }]);
    expect(roast[0].sentences).toHaveLength(4);
    // A star the list does not reach keeps its last value; a card line says what is played.
    expect(teamAmount("15%/20%/25%/30%", 4)).toBe(0.3);
    expect(teamAmount("12.0%/15.0%/18.0%", 4)).toBe(0.18);
    expect(describeTeamEffect(cipher[0])).toBe("Weaken (each turn move, 120% base chance): all enemies standing: 12% less DMG dealt · all enemies standing: 25% more DMG received");
    expect(profileSummary(profileFor(STAGE2_PACK, "Robin", 1, "on", 2))).toContain("Aria (entering combat, 3 turns): the squad: 50% more DMG dealt");
  });

  it("plays nothing for a sentence whose trigger the page does not give, and says why", () => {
    // The one-sentence rows the offline roster had before: an amount, and no word about when.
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
    // With the trigger: "Use when taking action" is one too.
    expect(readTeamEffects([row("Row", "Skill", "Use when taking action.\nHas a 100% base chance to increase the DMG received by all enemies by 15%/20%/25%/30%, lasting for 3 turn(s).")], 4, "Someone").effects)
      .toMatchObject([{ triggers: [{ on: "turn-move" }], turns: 3, changes: [{ amount: 0.3 }] }]);
  });

  it("gives the squad no stat for a sentence it plays, and none for DEF reduction or a Skill Point move", () => {
    for (const [name, place] of [["Black Swan", "off"], ["Cipher", "off"], ["Hysilens", "off"], ["Robin", "on"], ["Mydei", "off"], ["Jiaoqiu", "on"]] as const) {
      const cost = STAGE2_PACK.characters.find((c) => c.name === name)!.cost;
      for (const stars of [1, 2, 3]) {
        const k = kitEffect(STAGE2_PACK.info![name], name, stars, place, cost);
        expect(k.squad, `${name} ${stars}★`).toEqual({});
        // Its sentences are the team reader's ("team"), and the generic shapes are not read from them (no "stacks build up").
        expect(k.lines.filter((l) => l.parts?.some((p) => p.reach === "team")).length, name).toBeGreaterThan(0);
        expect(k.profile.ramp, name).toBeUndefined();
      }
    }
    // Before stage 2: 30% × the assumed uptime as DMG Amplification for everyone, all fight long.
    const old = page("off", [row("Hospitable", "Talent", "Increases DMG taken by all enemies by 30%/40%/50%.")]);
    expect(kitEffect(old, "Thief", 1, "off", 2).squad.dmg).toBeUndefined();
    expect(0.3 * KIT_ASSUMED.uptime).toBeCloseTo(0.18, 12);
    // DEF reduction and DEF ignore: recognised by nothing, worth nothing (they were half their amount × the uptime).
    const def = page("off", [
      row("Decay", "Skill", "Use during action.\nDeals Wind DMG equal to 100%/125%/180% of Decay's ATK to one designated enemy. At the same time, there is a 100% base chance of reducing the DEF of the enemy target and the adjacent targets by 16.0%/20.0%/24.0%, lasting for 3 turn(s)."),
      row("Loom", "Talent", 'DMG from "Arcana" ignores 20% of the target\'s DEF.'),
      row("Wilt", "Talent", 'Enemy targets in the "Wilt" state have their DEF reduced by 20.0%/27.0%/34.0%.'),
    ]);
    const k = kitEffect(def, "Decay", 1, "off", 2);
    expect(k.squad).toEqual({});
    expect(k.lines.filter((l) => /DEF/.test(l.text)).map((l) => l.effect ?? "")).toEqual(["", "", ""]);
    // "…when using more than 3 points, the Enhanced Basic ATK will deal DMG to all enemies": no Skill Points, so no attacks on all enemies.
    const sp = page("on", [row("Leap", "Talent", "(3-Star only) Dan can use additional Skill Points to enhance his Basic ATK, and when using more than 3 points, the Enhanced Basic ATK will deal DMG to all enemies.")]);
    expect(kitEffect(sp, "Dan", 1, "on", 2).profile.aoe).toBeUndefined();
    expect(profileOf(sp, "Dan", 1, "on", 2).aoe).toBeUndefined();
  });

  it("sizes a kit without its team effects: the owner's own hits are not made smaller by what the effect adds", () => {
    const withEffects = profileFor(STAGE2_PACK, "Cipher", 1, "off", 3);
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

describe("Cipher: Weaken at 120% and both of its changes", () => {
  // 1★. Talent: all enemies take 30% more. Skill ("Use during action", 160% SPD: turns at 62.5, 125, 187.5): Weaken,
  // −10% DMG dealt and +20% DMG received. Quick attacks every 20; the enemies every 40 and every 20.
  const quick = () => plain("Quick", 100, 4);
  const foes = () => [fe("First", 550, { atk: 100, spd: 250 }), fe("Second", 1e6, { atk: 100, spd: 500, wave: 2 })];
  const fight = (withCipher: boolean) => flat([quick(), ...(withCipher ? [kit("Cipher", 1, "off", 0)] : [])], foes(), 150);

  it("before and after the Skill, on a new wave, and what the Weakened enemy deals", () => {
    const out = play(fight(true));
    expect(hits(out, "a0", "e0")).toEqual([
      [20, 130], [40, 130], [60, 130],   // the Talent alone: 100 × 1.3
      [80, 150],                         // Weakened at 62.5: 100 × (1 + 0.3 + 0.2)
      [100, 10],                         // 150 on the 10 HP left
    ]);
    // Second arrives at 100, not Weakened: the Talent alone, until Cipher's Skill at 125.
    expect(hits(out, "a0", "e1")).toEqual([[120, 130], [140, 150]]);
    // First attacks at 40 (100) and, Weakened, at 80 (100 × 0.9). Second at 120 (100) and, Weakened, at 140 (90).
    expect(hits(out, "e0", "a0")).toEqual([[40, 100], [80, 90]]);
    expect(hits(out, "e1", "a0")).toEqual([[120, 100], [140, 90]]);
    expect(feed(out, /Weaken|Dolosian/)).toEqual(["0 Cipher: The Hospitable Dolosian", "62.5 Cipher: Weaken on 1 enemy", "125 Cipher: Weaken on 1 enemy"]);
  });

  it("without Cipher every amount is the plain one, and 120% draws nothing", () => {
    const base = play(fight(false));
    expect(hits(base, "a0", "e0")).toEqual([[20, 100], [40, 100], [60, 100], [80, 100], [100, 100], [120, 50]]);
    // First is defeated at 120 by Quick, who acts before it: its attacks are those at 40 and 80.
    expect(hits(base, "e0", "a0")).toEqual([[40, 100], [80, 100]]);
    // The same fight on two seeds is the same fight: nothing of Weaken is rolled (one On-Field target, flat).
    const a = play(fight(true), "one"), b = play(fight(true), "two");
    expect(a.events).toEqual(b.events);
    let draws = 0;
    simulateFight(flat([plain("Quick", 100, 4), kit("Cipher", 1, "off", 0)], [dummy("Still")], 150), () => { draws++; return 0.5; });
    expect(draws).toBe(0);
  });

  it("a knocked-down ally changes nothing of it, and a Self-Defense strike back is Weakened too", () => {
    // Self-Defense: an enemy hit by an On-Field character strikes back for 100% of its ATK.
    const squad = () => [plain("Quick", 100, 4, { maxHp: 1e6 }), kit("Cipher", 1, "off", 0)];
    const out = play(flat(squad(), [fe("Guard", 1e6, { atk: 100, spd: 20 })], 90, { affixes: ["Self-Defense"] }));
    expect(hits(out, "e0", "a0").map(([t, n]) => [t, n])).toEqual([[20, 100], [40, 100], [60, 100], [80, 90]]);
  });
});

describe("Hysilens: 100% base chance, three turns", () => {
  // 1★: +15% DMG received for 3 turns, from her Skill at 62.5, 125, 187.5.
  const squad = (withHer: boolean) => [plain("Quick", 100, 4), ...(withHer ? [kit("Hysilens", 1, "off", 0)] : [])];

  it("ends after three of the enemy's turns and comes back with the next Skill", () => {
    // The enemy has a turn every 10: 70, 80 and 90 after the Skill at 62.5; 130, 140 and 150 after the one at 125.
    const out = play(flat(squad(true), [fe("Fast", 1e6, { atk: 1, spd: 1000 })], 170));
    expect(hits(out, "a0", "e0")).toEqual([
      [20, 100], [40, 100], [60, 100],
      [80, 115],             // on: 100 × 1.15 (Quick acts before the enemy's turn at 80)
      [100, 100], [120, 100], // it ended at 90
      [140, 115],            // on again from 125
      [160, 100],            // ended at 150
    ]);
    expect(feed(out, /Overtone/)).toEqual([
      "62.5 Hysilens: Overtone Hum: Chorus After Dark Tides on 1 enemy (3 turns)", "90 Fast: Overtone Hum: Chorus After Dark Tides ends",
      "125 Hysilens: Overtone Hum: Chorus After Dark Tides on 1 enemy (3 turns)", "150 Fast: Overtone Hum: Chorus After Dark Tides ends",
    ]);
    expect(hits(play(flat(squad(false), [fe("Fast", 1e6, { atk: 1, spd: 1000 })], 170)), "a0", "e0").map(([, n]) => n)).toEqual([100, 100, 100, 100, 100, 100, 100, 100]);
  });

  it("used again before it ends, the three turns start again and the amount is not doubled", () => {
    // The enemy has a turn every 40. From 62.5: turns at 80 and 120 leave one; the Skill at 125 makes it three again,
    // so it is still on at 180 (without the refresh it would have ended at 160).
    const out = play(flat(squad(true), [fe("Slow", 1e6, { atk: 1, spd: 250 })], 190));
    expect(hits(out, "a0", "e0")).toEqual([[20, 100], [40, 100], [60, 100], [80, 115], [100, 115], [120, 115], [140, 115], [160, 115], [180, 115]]);
    expect(feed(out, /ends/)).toEqual([]);
  });

  it("an enemy of the next wave has it from the next use only", () => {
    const out = play(flat(squad(true), [fe("First", 300, { atk: 1, spd: 20 }), dummy("Second", 1e6, 2)], 150));
    // First: 100, 100, 100 → defeated at 60, before the first Skill. Second: plain until the Skill at 62.5.
    expect(hits(out, "a0")).toEqual([[20, 100], [40, 100], [60, 100], [80, 115], [100, 115], [120, 115], [140, 115]]);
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

describe("Robin: Aria for the squad, three of her turns", () => {
  // 1★: +50% DMG dealt by the ally squad. Robin's turns are at 100, 200, 300; Aria ends at the start of the third.
  const robin = () => kit("Robin", 1, "on", 0);
  const drone = (): FighterIn => ({ ...plain("Drone", 30, 0), summon: { emoji: "x", bond: "Test", spd: 100 } });

  it("adds to the DMG Amplification a character already has, for On-Field and Off-Field characters, and ends", () => {
    const squad = (withRobin: boolean) => [
      ...(withRobin ? [robin()] : []),
      plain("Bare", 100, 0),                                              // no DMG Amplification of their own
      plain("Geared", 100, 0, { initial: { strength: 1, dmg: 0.5 } }),    // +50% from equipment, already in the 100
      plain("Back", 100, 0, { place: "off", initial: { strength: 1.4, dmg: 1 } }),
      drone(),
    ];
    const out = play(flat(squad(true), [dummy("Wall")], 330));
    // damageFactor(0.5) = 1 + 0.5 / 1.125 = 1.4444…: a character with none gets that, not ×1.5.
    const bare = r6(100 * damageFactor(0.5));
    // With 50% already: damageFactor(1) / damageFactor(0.5) = 1.8 / 1.4444… = 1.246153…, not ×1.5 on top.
    const geared = r6(100 * damageFactor(1) / damageFactor(0.5));
    const back = r6(100 * damageFactor(1.5) / damageFactor(1));
    expect([bare, geared, back]).toEqual([144.444444, 124.615385, 116.161616]);
    expect(hits(out, "a1")).toEqual([[100, bare], [200, bare], [300, 100]]);
    expect(hits(out, "a2")).toEqual([[100, geared], [200, geared], [300, 100]]);
    expect(hits(out, "a3")).toEqual([[100, back], [200, back], [300, 100]]);
    // A Bond's helper has no DMG Amplification to add to: unchanged.
    expect(hits(out, "a4")).toEqual([[100, 30], [200, 30], [300, 30]]);
    expect(feed(out, /Aria/)).toEqual(["0 Robin: Aria (3 turns)", "300 Robin: Aria ends"]);
    // Owner removal: without Robin every hit is the plain one, from the first to the last.
    const base = play(flat(squad(false), [dummy("Wall")], 330));
    for (const id of ["a0", "a1", "a2"]) expect(hits(base, id).map(([, n]) => n)).toEqual([100, 100, 100]);
  });

  it("no static bonus remains: after the third turn the squad deals what it deals without her", () => {
    const out = play(flat([robin(), plain("Bare", 100, 4)], [dummy("Wall")], 420));
    const amounts = hits(out, "a1");
    // Bare attacks every 20. Robin's third turn is at 300 and she stands before Bare: from 300 on it is 100.
    expect(amounts.filter(([t]) => t < 300).every(([, n]) => n === 144.444444)).toBe(true);
    expect(amounts.filter(([t]) => t >= 300).map(([, n]) => n)).toEqual([100, 100, 100, 100, 100, 100, 100]);
    // The old conversion was a stat for the whole fight: 50% × the assumed uptime of 0.6 for everyone. No such stat is left.
    expect(kitEffect(STAGE2_PACK.info!.Robin, "Robin", 1, "on", 2).squad).toEqual({});
  });

  it("is on for the entering-combat moves of the squad, and a summon follows its owner", () => {
    const opener: Profile = { moves: { turn: [{ mult: 1, target: "one", count: 1, stat: "ATK", raw: 1 }], entry: [{ mult: 0.5, target: "one", count: 1, stat: "ATK", raw: 0.5 }] } };
    const out = play(flat([robin(), plain("Opener", 100, 0, { profile: opener })], [dummy("Wall")], 50));
    expect(hits(out, "a1")).toEqual([[0, r6(50 * damageFactor(0.5))]]);
  });
});

describe("Mydei: the on-field Slot 1's DMG Amplification", () => {
  // 1★: +15%. damageFactor(0.15) = 1 + 0.15 / 1.0375 = 1.144578…
  const mydei = () => kit("Mydei", 1, "off", 0);
  const up = r6(100 * damageFactor(0.15));
  const amounts = (allies: FighterIn[]) => { const out = play(flat(allies, [dummy("Wall")], 110)); return allies.map((_, i) => hits(out, `a${i}`).map(([, n]) => n)); };

  it("goes to the character in Slot 1 and to nobody else, wherever Mydei stands in the list", () => {
    expect(up).toBe(114.457831);
    expect(amounts([plain("One", 100, 0, { slot: 1 }), plain("Two", 100, 0, { slot: 2 }), plain("Rear", 100, 0, { place: "off" }), mydei()])).toEqual([[up], [100], [100], [0]]);
    // Slot changes: the same two characters the other way round.
    expect(amounts([plain("One", 100, 0, { slot: 2 }), plain("Two", 100, 0, { slot: 1 }), mydei()])).toEqual([[100], [up], [0]]);
    // An empty Slot 1 gives it to nobody.
    expect(amounts([plain("One", 100, 0, { slot: 2 }), plain("Two", 100, 0, { slot: 3 }), mydei()])).toEqual([[100], [100], [0]]);
    // An input that names no place: its first On-Field character.
    expect(amounts([mydei(), plain("Rear", 100, 0, { place: "off" }), plain("One", 100, 0), plain("Two", 100, 0)])).toEqual([[0], [100], [up], [100]]);
    // Without Mydei: plain.
    expect(amounts([plain("One", 100, 0, { slot: 1 }), plain("Two", 100, 0, { slot: 2 })])).toEqual([[100], [100]]);
  });

  it("combines with the equipment of the character in Slot 1 as one more piece would", () => {
    // 60% DMG Amplification from equipment is in the 100 already: damageFactor(0.75) / damageFactor(0.6), not × 1.15.
    const geared = r6(100 * damageFactor(0.75) / damageFactor(0.6));
    expect(geared).toBe(107.218045);
    expect(amounts([plain("One", 100, 0, { slot: 1, initial: { strength: 1.25, dmg: 0.6 } }), mydei()])[0]).toEqual([geared]);
  });
});

describe("the squad and the assembler: places, initial stats, the Counter Bond", () => {
  const pack: CwPack = {
    ...STAGE2_PACK,
    characters: [...STAGE2_PACK.characters, { name: "Pilot", cost: 2 }, { name: "Wing", cost: 2 }],
    info: { ...STAGE2_PACK.info, Pilot: { cost: 2, field: "both", roles: [], bonds: [], onField: [100], offField: [80], hp: [0] }, Wing: { cost: 2, field: "both", roles: [], bonds: [], onField: [100], offField: [80], hp: [0] } },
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
    const { squad, input } = assemble(context([{ u: unit(1, "Pilot", ["Lens"]), place: "on" }, { u: unit(2, "Wing"), place: "on" }, { u: unit(3, "Mydei"), place: "off" }]));
    expect(squad.express).toBeNull();
    expect(squad.rules).toBeNull();
    expect(input.allies.map((a) => [a.name, a.initial, a.slot])).toEqual([
      ["Pilot", { strength: 1, dmg: 0.6 }, 1], ["Wing", { strength: 1, dmg: 0 }, 2], ["Mydei", { strength: 1, dmg: 0 }, undefined],
    ]);
    // Until stage 2 `initial` was passed only with the Astral Express, the Quintet Joint or a timed rule: Mydei's 15%
    // would then have been applied to a Pilot with no DMG Amplification at all (× 1.1446 instead of × 1.0721).
    const base = { ...input, allies: input.allies.slice(0, 2) };
    expect(firstHit(input, "a0") / firstHit(base, "a0")).toBeCloseTo(damageFactor(0.75) / damageFactor(0.6), 12);
    expect(firstHit(input, "a0") / firstHit(base, "a0")).not.toBeCloseTo(damageFactor(0.15), 3);
    // Wing, in Slot 2, is not changed.
    expect(firstHit(input, "a1")).toBe(firstHit(base, "a1"));
  });

  it("no static bonus is left in a character's stats or displayed power", () => {
    const stat = (placed: SquadContext["placed"]) => resolveSquad(pack, context(placed)).per.find((p) => p.name === "Pilot")!;
    const alone = stat([{ u: unit(1, "Pilot", ["Lens"]), place: "on" }]);
    for (const partner of ["Mydei", "Black Swan", "Cipher", "Hysilens"]) {
      const withThem = stat([{ u: unit(1, "Pilot", ["Lens"]), place: "on" }, { u: unit(3, partner), place: "off" }]);
      expect(withThem.stats, partner).toEqual(alone.stats);
      expect(withThem.power, partner).toBe(alone.power);
      expect(withThem.offense, partner).toBe(alone.offense);
    }
    const robin = stat([{ u: unit(1, "Pilot", ["Lens"]), place: "on" }, { u: unit(3, "Robin"), place: "on" }]);
    expect([robin.stats, robin.power]).toEqual([alone.stats, alone.power]);
  });

  it("the place on the board decides Slot 1: the caller's place, an empty first place, a swap", () => {
    const slots = (placed: SquadContext["placed"]) => assemble(context(placed)).input.allies.map((a) => [a.name, a.slot]);
    // Without places: the position among the On-Field entries.
    expect(slots([{ u: unit(3, "Mydei"), place: "off" }, { u: unit(2, "Wing"), place: "on" }, { u: unit(1, "Pilot"), place: "on" }])).toEqual([["Mydei", undefined], ["Wing", 1], ["Pilot", 2]]);
    // With the board's places (run.ts): the first place is empty, so nobody is in Slot 1.
    expect(slots([{ u: unit(2, "Wing"), place: "on", slot: 2 }, { u: unit(1, "Pilot"), place: "on", slot: 4 }, { u: unit(3, "Mydei"), place: "off" }])).toEqual([["Wing", 2], ["Pilot", 4], ["Mydei", undefined]]);
    const amount = (placed: SquadContext["placed"], id: string) => firstHit(assemble(context(placed)).input, id);
    const plainHit = amount([{ u: unit(2, "Wing"), place: "on", slot: 1 }], "a0");
    expect(amount([{ u: unit(2, "Wing"), place: "on", slot: 1 }, { u: unit(3, "Mydei"), place: "off" }], "a0") / plainHit).toBeCloseTo(damageFactor(0.15), 12);
    expect(amount([{ u: unit(2, "Wing"), place: "on", slot: 2 }, { u: unit(3, "Mydei"), place: "off" }], "a0")).toBe(plainHit);
  });

  it('while the "Counter" Bond is active the Slot 1 bonus is left out, as the page says', () => {
    const level = { count: 2, effect: "Counter King joins the fight.", tier: "silver" } as const;
    const counter = { name: "Counter", category: "School", members: ["Mydei", "Wing"], summary: "", levels: [level] } as CwPack["bonds"][number];
    const placed: SquadContext["placed"] = [{ u: unit(2, "Wing"), place: "on" }, { u: unit(3, "Mydei"), place: "off" }];
    const off = assemble(context(placed)).input.allies.find((a) => a.name === "Mydei")!;
    expect(off.profile!.effects!.map((e) => e.name)).toEqual(["Master is King"]);
    const on = assemble(context(placed, [{ bond: counter, count: 2, active: level, next: null, tier: "silver" }])).input.allies.find((a) => a.name === "Mydei")!;
    expect(on.profile!.effects).toBeUndefined();
    // A Bond that is only touched (no tier) is not active.
    const touched = assemble(context(placed, [{ bond: counter, count: 1, active: null, next: level, tier: null }])).input.allies.find((a) => a.name === "Mydei")!;
    expect(touched.profile!.effects).toHaveLength(1);
  });
});

describe("Jiaoqiu: Ashen Roast, one stack and the stacks the page states", () => {
  // 1★: 12% DMG received and a further 12% for DoT at one stack; each further stack 4% and 4%; five at most; 2 turns.
  // Jiaoqiu's turns are at 100, 200, 300…; her page lists no move, so her turn attack is the fight's own (100 here).
  const jiaoqiu = () => kit("Jiaoqiu", 1, "on", 100);

  it("puts a stack on the enemy she hits, after the hit; other enemies and the hit itself take nothing", () => {
    // Quick attacks every 20. The enemy never acts, so the stack does not count down.
    const out = play(flat([jiaoqiu(), plain("Quick", 100, 4)], [dummy("Main", 1e6), dummy("Other", 2e6)], 330));
    // Her own hit that inflicts the stack is dealt before it: 100, then 100 × 1.12, then × 1.16.
    expect(hits(out, "a0", "e0")).toEqual([[100, 100], [200, 112], [300, 116]]);
    const quick = hits(out, "a1", "e0");
    expect(quick.filter(([t]) => t < 100).every(([, n]) => n === 100)).toBe(true);
    // Jiaoqiu stands first: at 100 her hit lands, then the stack, then Quick's hit at the same moment.
    expect(quick.filter(([t]) => t >= 100 && t < 200).map(([, n]) => n)).toEqual([112, 112, 112, 112, 112]);
    expect(quick.filter(([t]) => t >= 200 && t < 300).map(([, n]) => n)).toEqual([116, 116, 116, 116, 116]);
    expect(quick.filter(([t]) => t >= 300).map(([, n]) => n)).toEqual([120, 120]);
    expect(hits(out, "a1", "e1")).toEqual([]);
    expect(feed(out, /Ashen/)).toEqual(["100 Jiaoqiu: Ashen Roast ×1 on Main (2 turns)", "200 Jiaoqiu: Ashen Roast ×2 on Main (2 turns)", "300 Jiaoqiu: Ashen Roast ×3 on Main (2 turns)"]);
    expect(out.events.filter((e) => e.kind === "boon" && /Ashen/.test(e.text ?? "")).map((e) => [e.to, e.stacks])).toEqual([["e0", 1], ["e0", 2], ["e0", 3]]);
  });

  it("a DoT tick takes the additional part as well, and the stack ends after two of the enemy's turns", () => {
    const burner: Profile = { moves: { turn: [{ mult: 1, target: "one", count: 1, stat: "ATK", raw: 1 }], dot: { mult: 0.5, turns: 2 } } };
    // The enemy has a turn every 80 (80, 160, 240, 320). Burner (every 100) leaves a DoT of 50 a tick for 2 turns.
    const out = play(flat([jiaoqiu(), plain("Burner", 100, 0, { profile: burner })], [fe("Main", 1e6, { atk: 1, spd: 125 })], 330));
    // Stack at 100 (2 turns): the enemy's turns at 160 and 240 count it down; it ends at 240, after that turn's DoT.
    // Stack again at 200: a second stack, and two turns again: 240 and 320.
    expect(hits(out, "a1", "e0", "a1:dot")).toEqual([
      [160, 62],             // 50 × (1 + 0.12 + 0.12)
      [240, 66], [240, 66],  // two DoTs (from 100 and 200), two stacks: 50 × (1 + 0.16 + 0.16)
      [320, 70], [320, 70],  // the DoTs from 200 and 300; three stacks from 300: 50 × (1 + 0.2 + 0.2)
    ]);
    expect(hits(out, "a1", "e0", "a1:turn")).toEqual([[100, 112], [200, 116], [300, 120]]);
  });

  it("ends when she stops hitting: two of the enemy's turns after the last stack", () => {
    // The enemy has a turn every 125: one turn (125) after the stack at 100 leaves one more.
    const out = play(flat([jiaoqiu(), plain("Quick", 100, 4)], [fe("Main", 1e6, { atk: 1, spd: 80 })], 190));
    // Stack at 100. The enemy's turn at 125 leaves one turn. Quick: 112 from 100 on.
    expect(hits(out, "a1", "e0").filter(([t]) => t >= 100).every(([, n]) => n === 112)).toBe(true);
    const long = play(flat([kit("Jiaoqiu", 1, "on", 100, { spd: -0.75 }), plain("Quick", 100, 4)], [fe("Main", 1e6, { atk: 1, spd: 250 })], 590));
    // Slowed to a turn every 400: stack at 400. The enemy has a turn every 40: the one at 400 comes after her hit at
    // the same moment and counts, and the one at 440 ends it. Quick (before the enemy at 440): 112 at 400, 420 and 440.
    const q = hits(long, "a1", "e0");
    expect(q.filter(([t]) => t < 400).every(([, n]) => n === 100)).toBe(true);
    expect(q.filter(([t]) => t >= 400 && t <= 440).map(([, n]) => n)).toEqual([112, 112, 112]);
    expect(q.filter(([t]) => t > 440).map(([, n]) => n)).toEqual([100, 100, 100, 100, 100, 100, 100]);
    expect(feed(long, /Ashen/)).toEqual(["400 Jiaoqiu: Ashen Roast ×1 on Main (2 turns)", "440 Main: Ashen Roast ends"]);
  });

  it("without the page's sentence for further stacks, one stack's amounts are all that is played", () => {
    const one = page("on", [row("Finesse", "Talent", 'When Cook hits an enemy with Basic ATK, Skill or Ultimate, there is a 100% base chance to inflict 1 stack of "Roast" on them. At 1 stack, increases DMG received by the enemy by 12.0%/15.0%/18.0% and DoT received by an additional 12.0%/15.0%/18.0%.\n"Roast" is capped at 5 stack(s) and lasts for 2 turn(s).')], 3);
    const read = teamReading(one, "Cook", 1, "on", 3).effects[0];
    expect(read.stacks).toBeUndefined();
    expect(read.changes.map((c) => c.perStack)).toEqual([undefined, undefined]);
    expect(read.reason).toContain("the page states no amount for further stacks, so one stack's amounts are all that is played");
    const out = play(flat([paged("Cook", one, 1, 100), plain("Quick", 100, 4)], [dummy("Main")], 330));
    expect(hits(out, "a0", "e0")).toEqual([[100, 100], [200, 112], [300, 112]]);
    expect(hits(out, "a1", "e0").filter(([t]) => t >= 100).every(([, n]) => n === 112)).toBe(true);
  });

  it("is not also a ramp of her own damage, and a fight without her is plain", () => {
    expect(profileFor(STAGE2_PACK, "Jiaoqiu", 1, "on", 3).ramp).toBeUndefined();
    const base = play(flat([plain("Quick", 100, 4)], [dummy("Main")], 130));
    expect(hits(base, "a0").every(([, n]) => n === 100)).toBe(true);
  });
});

describe("Castorice, Sparkle and Evernight: the clauses the same parts play", () => {
  // The wiki's sentences for the rows that hold them (HSR Wiki, read 2026-12-18); names and the moves around them are scaffolding.
  const griever = page("off", [
    row("Palms", "Talent", "When an on-field ally target suffers HP loss, DMG dealt by Griever and Wyrm increases by 20%/30%/40%. This effect can stack up to 3 time(s), lasting for 3 turn(s)."),
  ], 3);
  const jester = page("on", [
    row("Faces", "Ultimate", 'Then, grants all allies "Cipher" for 3 turn(s). Additionally, grants Jester "Riddle," increasing DMG taken by all enemies by (6%/12%/18%/24% + 6% × Height), lasting for 3 turn(s).'),
  ]);
  const maiden = page("off", [
    row("With Me", "Talent", 'When entering combat, summons memosprite Shade, who initially has 200% of Maiden\'s SPD, and Max HP equal to 50% of Maiden\'s. At the end of the memosprite Shade\'s turn, Maiden is granted 8 "Memoria." When Maiden has 16 or more "Memoria," immediately grants memosprite Shade an extra turn and uses "Dew."'),
    row("Rain", "Memosprite Skill", "Use when memosprite takes action.\nDeals Ice DMG equal to 50%/62%/90% of Shade's Max HP to one enemy target."),
    row("Dew", "Memosprite Skill", 'Consumes all "Memoria" to launch an attack. For each point of "Memoria" consumed, deals Ice DMG equal to 12.0%/15.0%/21.6% of Shade\'s Max HP to the primary target. After use, Maiden\'s and Shade\'s HP are restored to Max HP. Moreover, Maiden will remain in the "Darkest Riddle" state throughout this combat, during which the DMG received by all enemies increases by 10%/20%/30%/40%, and the DMG dealt by both Maiden and Shade increases by 60%/80%/100%/120%.'),
  ], 1);

  it("Castorice: a stack for each HP loss of an On-Field ally, three at most, for three of her turns", () => {
    expect(teamReading(griever, "Griever", 2, "off", 3).effects).toMatchObject([{ triggers: [{ on: "hp-loss", onField: true }], holder: "owner", stacks: 3, turns: 3, changes: [{ stat: "dmg-dealt", who: "holder", amount: 0.3, perStack: 0.3 }] }]);
    // Griever (1★, 20% a stack) has a turn every 100. The enemy hits the Front every 40: at 40, 80, 120, 160.
    const out = play(flat([plain("Front", 100, 0, { maxHp: 1e9 }), paged("Griever", griever, 1, 100, { initial: { strength: 1, dmg: 0.4 } })], [fe("Main", 1e6, { atk: 10, spd: 250 })], 170));
    // At 100: two stacks (40, 80) → +40% on the 40% she has: damageFactor(0.8) / damageFactor(0.4).
    expect(hits(out, "a1", "e0")).toEqual([[100, r6(100 * damageFactor(0.8) / damageFactor(0.4))]]);
    // The Front, who loses the HP, deals what they always deal.
    expect(hits(out, "a0", "e0")).toEqual([[100, 100]]);
    expect(feed(out, /Palms/)).toEqual(["40 Griever: Palms ×1 (3 turns)", "80 Griever: Palms ×2 (3 turns)", "120 Griever: Palms ×3 (3 turns)", "160 Griever: Palms ×3 (3 turns)"]);
    const quiet = play(flat([plain("Front", 100, 0, { maxHp: 1e9, profile: { hpCost: 0.5 } }), paged("Griever", griever, 1, 100)], [dummy("Main")], 100));
    // An HP cost paid by an On-Field ally is a loss too: the Front pays at 100, before Griever's turn at the same moment.
    expect(feed(quiet, /Palms/)).toEqual(["100 Griever: Palms ×1 (3 turns)"]);
    expect(hits(quiet, "a1", "e0")).toEqual([[100, r6(100 * damageFactor(0.2))]]);
  });

  it("Castorice: the stacks end after three of her turns without a new loss", () => {
    // One enemy attack at 50 (SPD 200), then the enemy is defeated by the Front's big hit at 100; a second wave never attacks.
    const out = play(flat([plain("Front", 500, 0, { maxHp: 1e9 }), paged("Griever", griever, 1, 100)], [fe("Biter", 500, { atk: 10, spd: 200 }), dummy("Wall", 1e9, 2)], 430));
    // Stack at 50. Her turns at 100, 200 and 300 count it down: on for her hits at 100 and 200, off from 300.
    // damageFactor(0.2) = 1 + 0.2 / 1.05 = 1.190476…
    expect(hits(out, "a1", "e1")).toEqual([[100, 119.047619], [200, 119.047619], [300, 100], [400, 100]]);
    expect(feed(out, /Palms/)).toEqual(["50 Griever: Palms ×1 (3 turns)", "300 Griever: Palms ends"]);
  });

  it("Sparkle: Riddle with each Ultimate for three of her turns, at the stated amount without Height", () => {
    const read = teamReading(jester, "Jester", 2, "on", 2).effects;
    expect(read).toMatchObject([{ name: "Riddle", triggers: [{ on: "ultimate" }], holder: "owner", turns: 3, changes: [{ stat: "dmg-taken", who: "enemies", amount: 0.12 }], status: "partial" }]);
    expect(read[0].reason).toContain("NOT PLAYED: the further 6% × Height");
    // 1★: 6%. With her Energy full at the start the Ultimate is cast on her first turn (100).
    const out = play(flat([paged("Jester", jester, 1, 0, { energy: 100 }), plain("Quick", 100, 4)], [dummy("Wall")], 430));
    const q = hits(out, "a1", "e0");
    expect(q.filter(([t]) => t < 100).every(([, n]) => n === 100)).toBe(true);
    // Her turns at 200 and 300 count it down to one; the next Ultimate at 300 makes it three again, and 6% it stays.
    expect(q.filter(([t]) => t >= 100).every(([, n]) => n === 106)).toBe(true);
    expect(feed(out, /Riddle/)).toEqual(["100 Jester: Riddle (3 turns)", "300 Jester: Riddle (3 turns)"]);
    // With an Ultimate of 400 Energy (half of it at the start, the other half given here; 30 a turn after that) she
    // casts once in this time: her turns at 200, 300 and 400 count it down, and it ends.
    const dear = page("on", jester.abilities![0].list, 2, 400);
    const once = play(flat([paged("Jester", dear, 1, 0, { energy: 200 }), plain("Quick", 100, 4)], [dummy("Wall")], 450));
    expect(feed(once, /Riddle/)).toEqual(["100 Jester: Riddle (3 turns)", "400 Jester: Riddle ends"]);
    const late = hits(once, "a1", "e0");
    expect(late.filter(([t]) => t >= 100 && t < 400).every(([, n]) => n === 106)).toBe(true);
    expect(late.filter(([t]) => t < 100 || t >= 400).every(([, n]) => n === 100)).toBe(true);
  });

  it("Evernight: from the memosprite's skill to the end of the fight, for every enemy, herself and her memosprite", () => {
    const read = teamReading(maiden, "Maiden", 1, "off", 1);
    expect(read.effects).toMatchObject([{ name: "Darkest Riddle", triggers: [{ on: "ability", name: "Dew" }], holder: "owner", changes: [{ stat: "dmg-taken", who: "enemies", amount: 0.1 }, { stat: "dmg-dealt", who: "holder", amount: 0.6 }] }]);
    expect(read.effects[0].turns).toBeUndefined();
    const squad = () => [plain("Other", 100, 4), paged("Maiden", maiden, 1, 100, { summons: { base: 0, mult: 1, hp: 1e9 } })];
    // A boss's Toughness (10) outlasts the memosprite's hits here, so no Weakness Break comes into the amounts.
    const out = play(flat(squad(), [fe("Wall", 1e9, { atk: 1, spd: 20, boss: true })], 260));
    const at = out.events.findIndex((e) => e.kind === "boon" && /Darkest Riddle/.test(e.text ?? ""));
    expect(out.events[at].text).toBe("Maiden: Darkest Riddle");
    const amounts = (id: string, list: FightOut["events"]) => list.filter((e) => e.kind === "hit" && e.from === id).map((e) => r6(e.amount!));
    const before = (id: string) => amounts(id, out.events.slice(0, at));
    const after = (id: string) => amounts(id, out.events.slice(at + 1));
    // Another character: plain before, 10% more received after.
    expect(new Set(before("a0"))).toEqual(new Set([100]));
    expect(new Set(after("a0"))).toEqual(new Set([110]));
    // Maiden herself: 60% more dealt and 10% more received.
    expect(new Set(before("a1"))).toEqual(new Set([100]));
    expect(new Set(after("a1"))).toEqual(new Set([r6(100 * damageFactor(0.6) * 1.1)]));
    // "Dew" is used again and again (100, 150, 200, 250): the state is on already, is told once and never ends.
    expect(out.events.filter((e) => e.kind === "resource" && /uses up/.test(e.text ?? "")).length).toBeGreaterThan(1);
    expect(feed(out, /Darkest Riddle/)).toEqual([`${out.events[at].t} Maiden: Darkest Riddle`]);
  });

  it("a row the fight never uses gives nothing, and a state with no way in is never on", () => {
    const keeper = page("off", [
      row("Palms", "Talent", 'When entering combat, summons Wyrm. "Newbud" cap is fixed at 120,000. When "Newbud" reaches its maximum limit, Wyrm uses "Sweep" and disappears after use, then Wyrm is summoned again.'),
      row("Sweep", "Memosprite Talent", "Deals 6 instance(s) of DMG, with each instance dealing Quantum DMG equal to 100.0%/125.0%/180.0% of Keeper's Max HP to one random enemy, and increasing DMG received by all enemies by 15.0%/25.0%/40.0%, lasting for 2 turn(s)."),
    ], 3);
    const read = teamReading(keeper, "Keeper", 1, "off", 3);
    expect(read.effects).toEqual([]);
    expect([...read.unplayed.values()][0]).toContain('The fight does not use "Sweep"');
    const night = page("on", [row("Voices", "Talent", 'When Night is in the "Darkest Riddle" state, DMG received by all enemy targets additionally increases by 10%/20%/30%/40%.')], 1);
    const on = teamReading(night, "Night", 1, "on", 1);
    expect(on.effects).toEqual([]);
    expect([...on.unplayed.values()][0]).toContain('No row of this page puts Night into the "Darkest Riddle" state');
    // The offline Castorice's memosprite does use its row every turn: the increase follows each use, for two turns.
    const cast = teamReading(STAGE2_PACK.info!.Castorice, "Castorice", 1, "off", 3).effects;
    expect(cast).toMatchObject([{ triggers: [{ on: "ability", name: "Netherwing" }], holder: "enemies", turns: 2, changes: [{ stat: "dmg-taken", who: "holder", amount: 0.15 }] }]);
  });
});

describe("the coverage record: every effect has its status and its reason", () => {
  const record = coverageOf(STAGE2_PACK);
  const of = (owner: string, part: string) => record.sentences.filter((s) => s.owner === owner && s.text.includes(part));

  it("claims the played effects for the sentences they were read from, and nothing by an average", () => {
    const swan = of("Black Swan", "Increases DMG taken")[0];
    expect(swan.status).toBe("played");
    expect(swan.effects[0]).toMatchObject({ claimId: "team-effect", status: "played" });
    expect(swan.effects[0].reason).toContain("Every enemy of every wave takes 20% more DMG");
    expect(of("Cipher", "Increases DMG taken")[0].status).toBe("played");
    const weaken = of("Cipher", "Weaken")[0];
    expect(weaken.status).toBe("partial");
    expect(weaken.effects.map((e) => [e.status, e.claimId])).toEqual([["partial", "team-effect"], ["partial", "team-effect"]]);
    expect(weaken.effects[0].reason).toContain("it deals 10% less DMG and takes 20% more");
    expect(weaken.effects[0].reason).toContain(TEAM_ASSUMED.noDuration);
    expect(of("Hysilens", "100% base chance")[0].effects[0].reason).toContain(TEAM_ASSUMED.resistance);
    // Robin: the Skill's sentence, its countdown and the Talent that gives it on entering combat are one effect.
    expect(record.sentences.filter((s) => s.owner === "Robin").map((s) => [s.status, s.effects[0].claimId])).toEqual([["partial", "team-effect"], ["partial", "team-effect"], ["partial", "team-effect"]]);
    const mydei = record.sentences.filter((s) => s.owner === "Mydei");
    expect(mydei.map((s) => s.status)).toEqual(["partial", "not-played"]);
    expect(mydei[0].effects[0].reason).toContain(TEAM_ASSUMED.slot1);
    expect(mydei[1].effects[0].reason).toBe('While the "Counter" Bond is active the squad leaves the Slot 1 increase out, as this sentence says. NOT PLAYED: the increase it names instead, which no rule of the fight applies.');
    // Jiaoqiu: four sentences, six clauses ("… and DoT received by an additional …" is a clause of its own).
    const roast = record.sentences.filter((s) => s.owner === "Jiaoqiu");
    expect(roast.map((s) => [s.status, s.effects.length])).toEqual([["partial", 1], ["partial", 2], ["partial", 2], ["partial", 1]]);
    expect(roast.flatMap((s) => s.effects).every((e) => e.claimId === "team-effect")).toBe(true);
    // No sentence of these six characters is an "ASSUMED kit approximation" any more.
    for (const owner of ["Black Swan", "Cipher", "Hysilens", "Robin", "Mydei", "Jiaoqiu"])
      expect(record.sentences.filter((s) => s.owner === owner).flatMap((s) => s.effects).filter((e) => e.claimId === "kit-approximation"), owner).toEqual([]);
  });

  it("lists what stays NOT PLAYED: Skill Points, Height, the Summon Bond's rows, a state with no way in", () => {
    expect(of("Hysilens", "recovers 1 Skill Points")[0]).toMatchObject({ status: "not-played" });
    expect(of("Hysilens", "recovers 1 Skill Points")[0].effects[0].reason).toBe("Fights have no Skill Point balance.");
    const pack: CwPack = { ...STAGE2_PACK, characters: [{ name: "Jester", cost: 2 }, { name: "Night", cost: 1 }, { name: "Singer", cost: 2 }, { name: "Decay", cost: 1 }], info: {
      Jester: page("on", [row("Faces", "Ultimate", 'Recovers 6 Skill Point(s) for allies. Additionally, grants Jester "Riddle," increasing DMG taken by all enemies by (6%/12%/18%/24% + 6% × Height), lasting for 3 turn(s).'), row("Tall", "Talent", "Increases the ally squad's DMG dealt by 4% × Height.")]),
      Night: page("on", [row("Voices", "Talent", 'When Night is in the "Darkest Riddle" state, DMG received by all enemy targets additionally increases by 10%/20%/30%/40%.'), row("Woven", "Summon (New)", 'Takes effect only when the "Summon" Bond is active: DMG dealt by the ally squad increases by 20%/30%/40%.')], 1),
      Singer: page("on", [row("Zone", "Talent", "When the ally squad deals DMG within the Zone, they ignore a percentage of enemy targets' DEF equal to (5.0%/6.0%/7.0%/8.0% + Vibes × 0.15%/0.20%/0.25%/0.30%).")]),
      Decay: page("off", [row("Bind", "Talent", 'While in the "Balefire Bind" state, the target\'s DEF decreases by 30% and DMG received increases by 50%/60%/80%.'), row("Loom", "Talent", 'DMG from "Arcana" ignores 20% of the target\'s DEF.')], 1),
    } };
    const rec = coverageOf(pack);
    const one = (owner: string, part: string) => rec.sentences.find((s) => s.owner === owner && s.text.includes(part))!;
    expect(one("Jester", "Recovers 6").effects[0]).toMatchObject({ status: "not-played", reason: "Fights have no Skill Point balance." });
    // The stated amount of Riddle is played and the Height part is named as not played; a sentence that is Height alone is NOT PLAYED.
    expect(one("Jester", "Riddle").status).toBe("partial");
    expect(one("Jester", "Riddle").effects[0].reason).toContain("NOT PLAYED: the further 6% × Height");
    expect(one("Jester", "4% × Height").effects[0]).toMatchObject({ status: "not-played", reason: "Height is not tracked." });
    expect(one("Night", "Darkest Riddle").effects[0].status).toBe("not-played");
    expect(one("Night", "Darkest Riddle").effects[0].reason).toContain("so the state is never on here");
    expect(one("Night", "Summon").effects[0]).toMatchObject({ status: "not-played", reason: "The conditional Summon Bond row has no verified execution path." });
    // Vibes: a DEF ignore that grows with a count the fight does not keep. Nothing stands in for it.
    expect(one("Singer", "Vibes").effects[0]).toMatchObject({ status: "not-played", reason: "Enemy DEF reduction is not simulated." });
    expect(kitEffect(pack.info!.Singer, "Singer", 1, "on", 2).squad).toEqual({});
    // A clause with a DEF reduction beside an increase the kit reader still averages says both.
    const bind = one("Decay", "Balefire").effects[0];
    expect(bind.status).toBe("partial");
    expect(bind.reason).toBe("ASSUMED kit approximation · enemy vulnerability. NOT PLAYED: the DEF reduction in the same clause (a fight has no DEF, and nothing stands in for it).");
    expect(one("Decay", "Arcana").effects[0]).toMatchObject({ status: "not-played", reason: "Enemy DEF reduction is not simulated." });
    expect(kitEffect(pack.info!.Decay, "Decay", 1, "off", 1).squad).toEqual({ dmg: 0.5 * KIT_ASSUMED.uptime });
  });
});

/** The wiki snapshot, when one is given (CW_PACK=<file>): the real pages give exactly these effects. */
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
        // A sentence the team reader plays, or names as NOT PLAYED, is worth no stat to the squad at an assumed uptime.
        for (const l of kitEffect(info, c.name, 1, place, c.cost).lines) {
          if (t.unplayed.has(l.text)) expect(l.parts?.filter((p) => p.reach === "squad") ?? [], `${c.name}: ${l.text}`).toEqual([]);
          if (t.effects.some((e) => e.sentences.includes(l.text))) expect(l.parts?.map((p) => p.reach), `${c.name}: ${l.text}`).toEqual(["team"]);
        }
      }
    }
    expect(found.sort()).toEqual([
      "Black Swan off: Loom of Fate's Caprice (always): all enemies: 20% more DMG received [played]",
      "Castorice off: Desolation Across Palms (when an ally loses HP, up to 3 stacks, 3 turns): its owner: 20% (+20% per further stack) more DMG dealt [partial]",
      "Castorice on: Desolation Across Palms (when an ally loses HP, up to 3 stacks, 3 turns): its owner: 20% (+20% per further stack) more DMG dealt [partial]",
      "Cipher off: The Hospitable Dolosian (always): all enemies: 30% more DMG received [played]",
      "Cipher off: Weaken (each turn move, 120% base chance): all enemies standing: 10% less DMG dealt · all enemies standing: 20% more DMG received [partial]",
      'Evernight off: Darkest Riddle (after "Dream, Dissolving, as Dew"): all enemies: 10% more DMG received · its owner: 60% more DMG dealt [partial]',
      "Hysilens off: Overtone Hum: Chorus After Dark Tides (each turn move, 100% base chance, 3 turns): all enemies standing: 15% more DMG received [partial]",
      "Jiaoqiu on: Ashen Roast (on hit, 100% base chance, up to 5 stacks, 2 turns): each enemy hit: 12% (+4% per further stack) more DMG received · each enemy hit: 12% (+4% per further stack) more DoT received [partial]",
      "Mydei off: Master is King (always): On-Field Slot 1: 15% more DMG dealt [partial]",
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
});
