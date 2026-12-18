/**
 * Currency Wars 3.0, stage 2, defect 2: every summon and memosprite has one action path.
 *
 * 2.0.1 could deal a memosprite's damage twice. The move reader put the memosprite's skill into its owner's own turn
 * move (moves.ts), the owner dealt a summon's Follow-Up ATK, Counter and extra turn as their own, and at the same time
 * kits.ts named the summon and the squad fielded a helper for it on an ASSUMED share (fight/squad.ts). The Summon
 * Bond's generic helper and the named one that replaced it were both counted for Strength in Numbers, and Caught in
 * Recollection charged every named summon at the start, memosprite or not.
 *
 * Now a summon is one record on its owner's profile (`Profile.summons`, fight/summons.ts) and one actor in the fight.
 * The amounts below are worked out by hand in the comments, in flat fights (no spread, no Lucky Strike) against
 * walls that are never broken, from invented pages (STAGE2_SYNTHETIC) and the offline stage 2 roster.
 */
import { describe, expect, it } from "vitest";
import { readPack } from "../../../scripts/cw-coverage-input";
import { coverageOf } from "../currencywars/coverage";
import { simulateFight, type FightIn, type FighterIn, type FightOut } from "../currencywars/engine";
import { createKitSizeCache } from "../currencywars/fight/kitSize";
import { fieldSummons, measuredSummon, SUMMONS_ASSUMED } from "../currencywars/fight/summons";
import { kitEffect } from "../currencywars/kits";
import { MOVES_ASSUMED, moveSet } from "../currencywars/moves";
import { fieldOf, type CwCharInfo } from "../currencywars/parse";
import { profileFor, profileOf, profileSummary } from "../currencywars/profiles";
import { buildFight, teamPower, type RunState } from "../currencywars/run";
import type { CwPack } from "../currencywars/sim";
import { createRng } from "../warp/simulator";
import { at47, fa, fe, P47 } from "./fixtures/cw/packs";
import { STAGE2_PACK, STAGE2_SYNTHETIC } from "./fixtures/cw/roster-stage2";

const HP = MOVES_ASSUMED.statRatio.HP;
/** The typical attack given to the invented pages: 200% at one star. */
const TYPICAL = { turn: [2, 2.5, 3], ult: [3, 4, 5] };
const page = (name: string): CwCharInfo => STAGE2_SYNTHETIC[name];
const prof = (name: string, stars: 1 | 2 | 3, place: "on" | "off") => profileOf(page(name), name, stars, place, page(name).cost, TYPICAL);
const syn = (name: string, stars: 1 | 2 | 3, place: "on" | "off", hit: number, extra: Partial<FighterIn> = {}): FighterIn =>
  fa(name, hit, 0, { cost: page(name).cost, stars, place, maxHp: 1e6, profile: prof(name, stars, place), ...extra });
const roster = (name: string, place: "on" | "off", hit: number, extra: Partial<FighterIn> = {}): FighterIn => {
  const cost = STAGE2_PACK.characters.find((c) => c.name === name)!.cost;
  return fa(name, hit, 0, { cost, stars: 1, place, maxHp: 1e6, profile: profileFor(STAGE2_PACK, name, 1, place, cost), ...extra });
};
/** Walls: Boss-class Toughness (10 actions to break, more than any fight here makes on one of them), and no attack unless asked. */
const wall = (n: number, extra: Parameters<typeof fe>[2] = {}) => Array.from({ length: n }, (_, i) => fe(`W${i}`, 1e9, { atk: 0, spd: 50, boss: true, ...extra }));
const play = (allies: FighterIn[], enemies = wall(3), more: Partial<FightIn> = {}): FightOut =>
  simulateFight({ allies, enemies, limit: 200, reviveCost: 15, boss: false, flat: true, ...more }, createRng("summons"));
const r2 = (x: number) => Math.round(x * 100) / 100;
/** Every hit of one actor: [time, target, amount]. */
const hits = (out: FightOut, from: string) => out.events.filter((e) => e.kind === "hit" && e.from === from).map((e) => [r2(e.t), e.to, r2(e.amount!)]);
const summonsOf = (out: FightOut) => out.units!.filter((u) => u.summon).map((u) => [u.id, u.name, u.summon!.owner, u.summon!.kind, u.summon!.spd]);
const raw = (list: { raw: number; target: string; count: number }[] | undefined) => (list ?? []).map((h) => [h.raw, h.target, h.count]);

describe("one record per summon: what the page gives the summon is the summon's (defect 2)", () => {
  it("a summon's own action is the summon's; a Skill its owner uses stays the owner's, and no generic Follow-Up ATK or advance stands beside either", () => {
    const m = moveSet(page("Pet Keeper"), 1, "off");
    // "Use during action. … Pip deals …": the owner's Skill, on the owner's turns.
    expect(raw(m.turn)).toEqual([[2.4, "one", 1], [1.6, "adjacent", 1]]);
    expect(m.spdMult).toBe(1.6);
    // "When taking action, Pip launches Follow-Up ATK…": Pip's action, at Pip's stated SPD. Stage 1 made it a
    // Follow-Up ATK of the owner (after every second ally attack) and fielded "Pip" as a helper on an ASSUMED share.
    expect(m.followUp).toBeUndefined();
    expect(m.summons).toHaveLength(1);
    expect(m.summons![0]).toMatchObject({ name: "Pip", kind: "summon", arrives: "start", spd: { points: 120 }, gated: false, acts: "clock" });
    expect(m.summons![0].skills.map((k) => [k.name, k.when, raw(k.hits)])).toEqual([["Market", "turn", [[2.4, "one", 1], [1.6, "adjacent", 1]]]]);
    expect(moveSet(page("Pet Keeper"), 3, "off").summons![0].spd).toEqual({ points: 240 });
    const kit = kitEffect(page("Pet Keeper"), "Pet Keeper", 1, "off", 3);
    expect(kit.summons).toEqual([{ name: "Pip", kind: "summon", note: "Pet Keeper's summon" }]);
    // Neither "Pip launches Follow-Up ATK" nor "Pip's action advances by 50%" shapes how the owner fights.
    expect(kit.profile).toEqual({});
    const p = prof("Pet Keeper", 1, "off");
    expect(p.followUp).toBeUndefined();
    expect(p.advance).toBeUndefined();
    expect(p.summons!.map((s) => [s.name, s.kind, s.arrives, s.spd, s.spdFrom, s.share, s.abilities.map((a) => [a.id, a.path, a.trigger.on, a.trigger.scope])]))
      .toEqual([["Pip", "summon", "start", { points: 120 }, "page", undefined, [["helper:Market", "helper", "own-turn", "self"]]]]);
  });

  it("reads Hits Per Action, an action without a subject in the summoning row, and a sentence that goes on from the action", () => {
    const general = moveSet(page("Storm General"), 1, "on");
    expect(raw(general.turn)).toEqual([[1, "one", 1]]);
    expect(general.followUp).toBeUndefined();
    expect(general.summons![0]).toMatchObject({ name: "Thunder-Lord", kind: "summon", arrives: "start", spd: { points: 120 }, hitsPerAction: 3 });
    expect(raw(general.summons![0].skills[0].hits)).toEqual([[1.2, "random", 3]]);
    expect(kitEffect(page("Storm General"), "Storm General", 1, "on", 4).profile).toEqual({});
    const warden = moveSet(page("Mist Warden"), 1, "on");
    // Stage 1 played "Additionally deals … to one random enemy" once, as an entering-combat hit of the owner (the row
    // opens with "When entering combat"), and the action itself as the owner's Follow-Up ATK.
    expect(warden.entry).toBeUndefined();
    expect(warden.followUp).toBeUndefined();
    expect(warden.turn).toBeUndefined();
    expect(warden.summons![0]).toMatchObject({ name: "Ember", kind: "summon", arrives: "start", spd: { points: 90 } });
    expect(raw(warden.summons![0].skills[0].hits)).toEqual([[0.75, "all", 1], [0.75, "random", 1]]);
    // '"Ember" immediately launches its Talent's Follow-Up ATK' names the summon: no Follow-Up ATK for the owner.
    expect(kitEffect(page("Mist Warden"), "Mist Warden", 1, "on", 3).profile).toEqual({});
  });

  it("gives a summon's Counter to the summon, and keeps one ASSUMED share where the page lists no damage for it", () => {
    // Off-Field: "Svarog immediately uses Counter…" is Super Svarog's (the page names it by the last word of its name).
    const off = prof("Mech Ward", 1, "off");
    expect(off.counter).toBeUndefined();
    expect(off.moves!.counter).toBeUndefined();
    expect(raw(off.moves!.turn)).toEqual([[1.6, "all", 1]]);
    expect(off.summons!.map((s) => [s.name, s.share, s.abilities.map((a) => [a.id, a.path, a.trigger.on, a.counter])]))
      .toEqual([["Super Svarog", undefined, [["counter", "counter", "attacked", { every: 1, victim: "ally", victimFrom: "page", fallback: "none" }]]]]);
    // On-Field the page lists nothing for it: the single ASSUMED helper share at the ASSUMED SPD, and nothing else.
    // 'a "Mark of Counter"' is a state's name: the owner gets no typical Counter from it (stage 1 gave one).
    const on = prof("Mech Ward", 1, "on");
    expect(on.counter).toBeUndefined();
    expect(on.summons!.map((s) => [s.name, s.kind, s.share, s.spd, s.spdFrom, s.abilities.map((a) => a.id)]))
      .toEqual([["Super Svarog", "summon", SUMMONS_ASSUMED.helperShare[0], { points: SUMMONS_ASSUMED.helperSpd }, "ASSUMED", ["helper"]]]);
    expect(SUMMONS_ASSUMED.helperShare).toEqual([0.12, 0.16, 0.22, 0.3]);
    expect(prof("Flare Captain", 2, "on").summons!.map((s) => [s.name, s.share])).toEqual([["Blazer", 0.16]]);
    expect(profileSummary(prof("Flare Captain", 2, "on")).join(" · ")).toMatch(/Blazer \(summon · 110 SPD \(ASSUMED\) · ASSUMED share of its owner's offence \(the page lists no damage for it\)\)/);
    // Only a summon with listed hits is part of its owner's measured kit.
    expect([off.summons![0], on.summons![0]].map(measuredSummon)).toEqual([true, false]);
  });

  it("keeps a memosprite's stated values apart: the offline roster's ASSUMED Evey and an invented page with every number", () => {
    // Evernight in the offline roster: the supplied ASSUMED one-star values (200% SPD, 8 "Memoria", an extra turn at
    // 16), half of Evernight's Max HP, and two invented skills.
    const ever = profileFor(STAGE2_PACK, "Evernight", 1, "off", 1);
    expect(ever.summons!.map((s) => [s.name, s.kind, s.arrives, s.spd, s.spdFrom, s.hp])).toEqual([["Evey", "memosprite", "start", { share: 2 }, "page", 0.5]]);
    expect(moveSet(STAGE2_PACK.info!.Evernight, 1, "off", 1).summons![0].resource).toEqual({ name: "Memoria", gain: 8, need: 16 });
    // The invented page keeps a page's own numbers: 160%/200%/240% SPD by star, and the extra turn at 24, with the skill it names.
    const maiden = (stars: number) => moveSet(page("Dusk Maiden"), stars, "off").summons![0];
    expect([1, 2, 3].map((s) => maiden(s).spd)).toEqual([{ share: 1.6 }, { share: 2 }, { share: 2.4 }]);
    expect(maiden(1)).toMatchObject({ name: "Shade", kind: "memosprite", hp: 0.5, hpOf: "Maiden", resource: { name: "Memoria", gain: 8, need: 24, extraSkill: "Dew" } });
    expect(maiden(1).skills.map((k) => [k.name, k.when, k.spends])).toEqual([["Rain", "turn", undefined], ["Dew", "extra", "Memoria"]]);
    // Rain: 50% of Shade's Max HP, which is half its owner's. Dew: per point, to the primary target and to every other enemy.
    expect(maiden(1).skills[0].hits.map((h) => [r2(h.mult), h.target, h.per?.mode, h.per?.every])).toEqual([[r2(0.5 * 0.5 * HP), "one", undefined, undefined], [r2(0.1 * 0.5 * HP), "one", "held", 4]]);
    expect(maiden(1).skills[1].hits.map((h) => [r2(h.mult), h.target, h.per?.mode, h.per?.every])).toEqual([[r2(0.12 * 0.5 * HP), "one", "spent", 1], [r2(0.06 * 0.5 * HP), "others", "spent", 1]]);
    // The owner has no move of their own on either page: the typical attack, at their own SPD.
    expect(raw(prof("Dusk Maiden", 1, "off").moves!.turn)).toEqual([[2, "one", 1]]);
    expect(prof("Dusk Maiden", 1, "off").spdMult).toBeUndefined();
    // "immediately grants memosprite Shade an extra turn" is Shade's turn, not an advance for an ally (stage 1 played both).
    expect(kitEffect(page("Dusk Maiden"), "Dusk Maiden", 1, "off", 1).profile.advance).toBeUndefined();
  });

  it("fields a memosprite whose only listed damage cannot be played, without damage and without an ASSUMED share", () => {
    const p = prof("Grave Keeper", 1, "off");
    expect(raw(p.moves!.turn)).toEqual([[0.8, "one", 1]]);
    expect(p.summons!.map((s) => [s.name, s.kind, s.arrives, s.share, s.abilities.length])).toEqual([["Wyrm", "memosprite", "start", undefined, 0]]);
    expect(measuredSummon(p.summons![0])).toBe(false);
    const m = moveSet(page("Grave Keeper"), 1, "off");
    // The reason names what the page ties the row to: a count ("Newbud") the fight does not keep.
    const why = 'Wyrm uses it when "Newbud" reaches its limit, a count the fight does not keep';
    expect(m.summons![0].unplayed.map((u) => [u.name, u.why])).toEqual([["Sweep", why]]);
    expect(m.unread.map((u) => u.why)).toEqual([why]);
    expect(profileSummary(p).join(" · ")).toMatch(/Wyrm \(memosprite · .* · deals nothing: the damage the page lists for it is not played\)/);
  });

  it("fields one group memosprite for its named copies, leaves out the copies that need a count the fight does not keep, and nothing where every copy does", () => {
    const off = moveSet(page("Choir Lead"), 1, "off").summons!;
    expect(off).toHaveLength(1);
    expect(off[0]).toMatchObject({ name: "Summer Chorus", kind: "memosprite", arrives: "owner-move", hp: 0.7, spd: { share: 1.8 }, gated: true });
    expect(off[0].members!.map((x) => [x.name, x.arrives])).toEqual([["Alto", "owner-move"], ["Tenor", "state"], ["Bass", "state"]]);
    const def = prof("Choir Lead", 1, "off").summons![0];
    expect([def.members, def.absent!.map((x) => x.split(":")[0])]).toEqual([["Alto"], ["Tenor", "Bass"]]);
    // ASSUMED (SUMMONS_ASSUMED.gatedShare): it may act on half of its turns, the first included.
    expect(def.abilities.map((a) => [a.id, a.conditions])).toEqual([["helper:Quartet", [{ kind: "own-action", every: 2, at: 0 }]]]);
    // On-Field the page only has the copies that need the count: nothing is fielded, named or counted.
    const on = moveSet(page("Choir Lead"), 1, "on").summons!;
    expect(on.map((s) => [s.name, s.arrives])).toEqual([["Summer Chorus", "state"]]);
    expect(on[0].why).toMatch(/Vibes is 6 or higher, which the fight does not keep/);
    expect(kitEffect(page("Choir Lead"), "Choir Lead", 1, "on", 2).summons).toEqual([]);
    expect(prof("Choir Lead", 1, "on").summons).toBeUndefined();
  });

  it('keeps rows of the "Summon" Bond and Height visible and unplayed beside a kit that has a summon', () => {
    const info: CwCharInfo = { ...page("Storm General"), abilities: [{ group: "On Field", list: [...page("Storm General").abilities![0].list,
      { name: "Battalion", types: ["Summon (New)"], effect: 'When an ally squad\'s summon other than "Thunder-Lord" takes action, deals Lightning DMG equal to 50%/60%/70% of General\'s ATK to all enemies.' },
      { name: "Summit", types: ["Talent"], effect: "For every 1 point of Height, grants 4% additional damage." },
    ] }] };
    const m = moveSet(info, 1, "on");
    expect(m.unread.map((u) => u.why)).toEqual(['only with the "Summon" Bond active, which the reader does not check']);
    // Neither row gives the summon or its owner a move.
    expect(raw(m.summons![0].skills.flatMap((k) => k.hits))).toEqual([[1.2, "random", 3]]);
    expect(raw(m.turn)).toEqual([[1, "one", 1]]);
    const record = coverageOf({ ...STAGE2_PACK, characters: [{ name: "Storm General", cost: 4 }], info: { "Storm General": info }, strategies: [] });
    const status = (ability: string) => record.sentences.filter((s) => s.ability === ability).map((s) => [s.status, s.effects.map((x) => x.reason).join(" ")]);
    expect(status("Battalion")).toEqual([["not-played", expect.stringMatching(/Summon/)]]);
    expect(status("Summit")).toEqual([["not-played", "Height is not tracked."]]);
  });

  it("says in the coverage record who deals each sentence: the summon itself, the tally, the ASSUMED share, or nobody", () => {
    const reasons = (name: string, place: "on" | "off") => {
      const record = coverageOf({ ...STAGE2_PACK, characters: [{ name, cost: page(name).cost }], info: { [name]: page(name) }, strategies: [] });
      const view = record.characters[0].views.find((v) => v.place === place)!;
      expect(view.memoHits, name).toBe(false);
      return { summons: view.summons, text: view.sentences.flatMap((s) => s.effects.map((x) => `${s.ability}: ${x.status}: ${x.reason}`)).join("\n") };
    };
    const keeper = reasons("Pet Keeper", "off");
    expect(keeper.summons).toEqual(["Pip"]);
    expect(keeper.text).toMatch(/Market: partial: Fielded once, as an actor of its own: it arrives when the fight starts and deals what the page lists for it\./);
    expect(keeper.text).toMatch(/Market: partial: Dealt by Pip itself, on its own turns; its owner deals none of it\. ASSUMED: the main target is the weakest enemy\./);
    // The sentence that states its SPD is played (stage 2 first reported it NOT PLAYED), and its advance is not.
    expect(keeper.text).toMatch(/Market: partial: Pip takes its turns at the stated SPD for its owner's star\./);
    expect(keeper.text).toMatch(/Market: not-played: No demonstrated implementation of this clause/);
    const maiden = reasons("Dusk Maiden", "off").text;
    expect(maiden).toMatch(/Dew: partial: Dealt by Shade itself, on its extra turn; its owner deals none of it\. Its amounts are shares of its own Max HP, the stated share of its owner's\. The points it counts are the ones the fight keeps\./);
    expect(maiden).toMatch(/Rain: partial: Dealt by Shade itself, on its own turns;/);
    // Each stated value is claimed for the sentence it was read from, and only for what the fight does with it.
    expect(maiden).toMatch(/With Me: partial: Fielded once, as an actor of its own: it arrives when the fight starts and deals what the page lists for it\. It plays with the SPD and Max HP share this sentence states\./);
    expect(maiden).toMatch(/With Me: partial: At the end of each of Shade's turns its owner is given the stated 8 "Memoria", which the fight counts \(ASSUMED: an extra turn brings them too\)\./);
    expect(maiden).toMatch(/With Me: partial: With the stated 24 "Memoria" held when its turn ends, Shade takes an extra turn at once and uses "Dew"\. ASSUMED: at most 1 extra turn after each ordinary turn\./);
    expect(maiden).toMatch(/Dew: partial: All the "Memoria" held is used up when Shade uses this skill, and its hits are counted per point taken\./);
    const medic = reasons("Sky Medic", "off").text;
    expect(medic).toMatch(/Sky in Hand: partial: Little Cloud has no turns of its own \(the stated 0 SPD\): it acts only when the page says so\./);
    expect(medic).toMatch(/Sky in Hand: partial: Little Cloud uses "Showers" at the end of each of its owner's turns\. ASSUMED: once per turn of its owner;/);
    expect(medic).toMatch(/Rainbow: partial: Fielded once, as an actor of its own: it arrives with its owner's first turn move \(ASSUMED: the first use of the row that summons it\)/);
    // A stated value nothing uses is NOT PLAYED, with the reason: its Max HP sizes none of its damage.
    expect(medic).toMatch(/First Light: not-played: Little Cloud's Max HP is not used: it is never attacked, and nothing the fight plays for it is a share of its Max HP\./);
    // A Counter is said to be a Counter, with the readings it depends on, and the share for adjacent targets with its own.
    const siege = reasons("Siege Ward", "off").text;
    expect(siege).toMatch(/Promise: partial: Dealt by Golem itself, as its Counter at the attacker, after each attack on an ally \(ASSUMED: every attack is answered; the "Counter Charge" the page grants is not counted\); its owner deals none of it\. ASSUMED: the share for adjacent targets is taken of the hit's listed amount, for the enemies beside the one hit\./);
    expect(siege).not.toMatch(/on its own turns/);
    const marshal = reasons("Surge Marshal", "on").text;
    expect(marshal).toMatch(/Standard: partial: Volt-Lord takes its turns at the stated SPD for its owner's star\. It starts every action with the stated 2 Hits Per Action\./);
    expect(marshal).toMatch(/Standard: partial: Dealt by Volt-Lord itself, on its own turns; its owner deals none of it\. It lands the stated 2 Hits Per Action; later changes to that number are NOT PLAYED\. ASSUMED: the share for adjacent targets/);
    expect(marshal).not.toMatch(/the main target is the weakest enemy/);
    const fog = reasons("Fog Warden", "off").text;
    expect(fog).toMatch(/Mistscape: partial: Cinder repeats its own action right after each Ultimate of its owner, as an attack of its own/);
    // The same words in a Talent row with a condition the fight does not check are not claimed.
    expect(fog).toMatch(/Ward: not-played: No demonstrated implementation of this clause/);
    const choir = reasons("Choir Lead", "off").text;
    expect(choir).toMatch(/Borders: not-played: Not fielded: Tenor needs Lead's Vibes is 6 or higher, which the fight does not keep; Bass needs Vibes is 12 or higher, which the fight does not keep\./);
    expect(choir).toMatch(/Borders: partial: Summer Chorus takes its turns at the stated share of its owner's SPD, for its owner's star \(ASSUMED: of the SPD its owner plays at\)\. Its hits are sized from the stated share of its owner's Max HP\./);
    expect(choir).toMatch(/Quartet: partial: Dealt by Summer Chorus itself, on its own turns; .* ASSUMED: it may act on half of its turns \(the state it needs is not kept\)\./);
    expect(reasons("Choir Lead", "on").text).toMatch(/Borders: not-played: Summer Chorus is not fielded in this position: it needs Lead's Vibes is 6 or higher, which the fight does not keep\./);
    expect(reasons("Grave Keeper", "off").text).toMatch(/Sweep: not-played: Wyrm uses it when "Newbud" reaches its limit, a count the fight does not keep/);
    expect(reasons("Sky Medic", "off").text).toMatch(/Showers: partial: Dealt by Little Cloud itself from the fight's own healing: .* ASSUMED: the tally is the healing its owner and it give, as applied, without overheal\./);
    expect(reasons("Flare Captain", "on").text).toMatch(/Vista: partial: A named helper uses an ASSUMED damage share and speed\./);
    expect(reasons("Grave Keeper", "off").text).toMatch(/Palms: partial: Fielded once and counted as a summon\. It deals nothing: the damage the page lists for it is not played, and no ASSUMED share stands in\./);
    expect(reasons("Choir Lead", "on").summons).toEqual([]);
  });
});

describe("the fight: who deals what, and when (flat, hand-calculated)", () => {
  it("a summon with a stated SPD acts on its own clock, and its owner's Skill on the owner's", () => {
    const out = play([syn("Pet Keeper", 1, "off", 100)]);
    expect(summonsOf(out)).toEqual([["a1", "Pip", "a0", "summon", 120]]);
    // The owner acts at 160% SPD: every 62.5 Action Value. Skill: 240% to the target and 160% to the one beside it.
    expect(hits(out, "a0")).toEqual([[62.5, "e0", 240], [62.5, "e1", 160], [125, "e0", 240], [125, "e1", 160], [187.5, "e0", 240], [187.5, "e1", 160]]);
    // Pip has 120 SPD: every 83.33 Action Value. Its own action: 240% and 160%, sized from its owner's hit.
    expect(hits(out, "a1")).toEqual([[83.33, "e0", 240], [83.33, "e1", 160], [166.67, "e0", 240], [166.67, "e1", 160]]);
    expect(out.dealt).toEqual([1200, 800]);
    expect(out.events[0]).toMatchObject({ t: 0, kind: "summon", from: "a0", to: "a1", text: "Pet Keeper summons Pip" });
    // Each actor through its own effect: nothing of Pip's is dealt through one of its owner's.
    const effectOf = (from: string) => [...new Set(out.events.filter((e) => e.kind === "hit" && e.from === from).map((e) => e.effect))];
    expect(effectOf("a0")).toEqual(["a0:turn"]);
    expect(effectOf("a1")).toEqual(["a1:helper:Market"]);
    // At three stars: 240 SPD, every 41.67.
    expect(hits(play([syn("Pet Keeper", 3, "off", 100)]), "a1").slice(0, 2)).toEqual([[41.67, "e0", 432], [41.67, "e1", 288]]);
  });

  it("plays Hits Per Action as that many hits, and an action on all enemies with its extra hit", () => {
    const general = play([syn("Storm General", 1, "on", 100)]);
    expect(hits(general, "a0")).toEqual([[100, "e0", 100], [200, "e0", 100]]);
    // Thunder-Lord: 120 SPD, 3 hits of 120% on random enemies at 83.33 and 166.67.
    expect(hits(general, "a1").map(([t, , amount]) => [t, amount])).toEqual([[83.33, 120], [83.33, 120], [83.33, 120], [166.67, 120], [166.67, 120], [166.67, 120]]);
    expect(general.dealt).toEqual([200, 720]);
    const warden = play([syn("Mist Warden", 1, "on", 100)]);
    // Ember: 90 SPD, every 111.11. 75% to each of the three enemies and 75% more to a random one. Its second turn (222.22) is after the limit.
    expect(hits(warden, "a1").map(([t, to, amount]) => [t, to, amount]).slice(0, 3)).toEqual([[111.11, "e0", 75], [111.11, "e1", 75], [111.11, "e2", 75]]);
    expect(hits(warden, "a1")).toHaveLength(4);
    expect(hits(warden, "a1")[3].slice(0, 3).filter((x) => typeof x === "number")).toEqual([111.11, 75]);
    // The owner: the typical attack on their own turns, and nothing when combat starts.
    expect(hits(warden, "a0")).toEqual([[100, "e0", 200], [200, "e0", 200]]);
    expect(warden.dealt).toEqual([400, 300]);
  });

  it("lets the summon answer with its Counter, and its owner with none", () => {
    const out = play([fa("Front", 10, 0, { maxHp: 1e6 }), syn("Mech Ward", 1, "off", 100)], wall(2, { atk: 5, spd: 100 }));
    expect(summonsOf(out)).toEqual([["a2", "Super Svarog", "a1", "summon", 100]]);
    // Two enemies attack Front at 100 and at 200: four attacks, four Counters of 600% at the attacker.
    expect(out.events.filter((e) => e.kind === "counter").map((e) => [e.t, e.from, e.to])).toEqual([[100, "a2", "e0"], [100, "a2", "e1"], [200, "a2", "e0"], [200, "a2", "e1"]]);
    expect(hits(out, "a2")).toEqual([[100, "e0", 600], [100, "e1", 600], [200, "e0", 600], [200, "e1", 600]]);
    // The owner: the Skill (160% to all) on their two turns, through no Counter effect.
    expect(hits(out, "a1")).toEqual([[100, "e0", 160], [100, "e1", 160], [200, "e0", 160], [200, "e1", 160]]);
    expect(out.effects!.filter((x) => x.path === "counter").map((x) => x.owner)).toEqual(["a2"]);
    expect(out.dealt).toEqual([20, 640, 2400]);
  });

  it('deals "50% of the DMG dealt to the primary target to adjacent targets" beside each enemy a summon hits, at random or as a Counter', () => {
    // Read once, on the hit it belongs to: no hit of its own, and the kit's total counts it for the two neighbours.
    const lord = moveSet(page("Surge Marshal"), 1, "on").summons![0].skills[0].hits;
    expect(lord.map((h) => [h.raw, h.target, h.count, h.splash])).toEqual([[1.2, "random", 2, 0.5]]);
    expect(profileSummary(prof("Surge Marshal", 1, "on")).join(" · ")).toMatch(/Volt-Lord \(summon · 100 SPD\): each turn: 2 × 120% to a random enemy \(and 50% of it to the enemies beside the one hit\)/);
    // Volt-Lord: 100 SPD, 2 hits of 120% at 100 and at 200. Each lands on a drawn enemy of the row of four, and each
    // enemy standing beside that one takes 60% (50% of 120), right after it, in the same attack.
    const out = play([syn("Surge Marshal", 1, "on", 100)], wall(4));
    const mine = out.events.filter((e) => e.kind === "hit" && e.from === "a1");
    const row = ["e0", "e1", "e2", "e3"];
    let mains = 0;
    for (let i = 0; i < mine.length;) {
      const main = mine[i];
      expect([main.amount, main.t === 100 || main.t === 200]).toEqual([120, true]);
      const beside = [row[row.indexOf(main.to!) - 1], row[row.indexOf(main.to!) + 1]].filter(Boolean);
      expect(mine.slice(i + 1, i + 1 + beside.length).map((e) => [e.to, e.amount, e.t, e.attack])).toEqual(beside.map((to) => [to, 60, main.t, main.attack]));
      i += 1 + beside.length; mains++;
    }
    expect(mains).toBe(4);
    // With this seed: an end of the row (one neighbour) and then the other end, at both actions. 2 × (120 + 60) each.
    expect(hits(out, "a1")).toEqual([[100, "e3", 120], [100, "e2", 60], [100, "e0", 120], [100, "e1", 60], [200, "e0", 120], [200, "e1", 60], [200, "e0", 120], [200, "e1", 60]]);
    expect(out.dealt).toEqual([200, 720]);
    // A wave of one has nobody beside the target: the hit alone.
    expect(hits(play([syn("Surge Marshal", 1, "on", 100)], wall(1)), "a1")).toEqual([[100, "e0", 120], [100, "e0", 120], [200, "e0", 120], [200, "e0", 120]]);

    // As a Counter: 600% at the attacker and 300% to each enemy beside it (one for the ends of the row, two for the middle).
    const ward = play([fa("Front", 10, 0, { maxHp: 1e6 }), syn("Siege Ward", 1, "off", 100)], wall(3, { atk: 5, spd: 100 }), { limit: 150 });
    expect(summonsOf(ward)).toEqual([["a2", "Golem", "a1", "summon", 100]]);
    expect(ward.events.filter((e) => e.kind === "counter").map((e) => [e.t, e.from, e.to])).toEqual([[100, "a2", "e0"], [100, "a2", "e1"], [100, "a2", "e2"]]);
    expect(hits(ward, "a2")).toEqual([[100, "e0", 600], [100, "e1", 300], [100, "e1", 600], [100, "e0", 300], [100, "e2", 300], [100, "e2", 600], [100, "e1", 300]]);
    // Each Counter is one attack: its splash carries the Counter's attack id, and the owner has no Counter.
    const counters = ward.events.filter((e) => e.kind === "counter").map((e) => e.attack);
    expect(new Set(ward.events.filter((e) => e.kind === "hit" && e.from === "a2").map((e) => e.attack))).toEqual(new Set(counters));
    expect(ward.effects!.filter((x) => x.path === "counter").map((x) => x.owner)).toEqual(["a2"]);
  });

  it("has a summon repeat its action with its owner's Ultimate, as an attack of its own, and not for a sentence in another row", () => {
    const def = prof("Fog Warden", 1, "off").summons![0];
    expect(def.abilities.map((a) => [a.id, a.trigger.on, a.trigger.scope])).toEqual([["helper:Manifest", "own-turn", "self"], ["helper:Manifest:ultimate", "ultimate", "master"]]);
    // "After an enemy target attacks, if any on-field ally's HP is lower than 50%, Cinder immediately launches…" is a
    // Talent row with a condition the fight does not check: no ability comes from it (Mist Warden has only that row).
    expect(prof("Mist Warden", 1, "on").summons![0].abilities.map((a) => a.id)).toEqual(["helper:Censer"]);
    // The owner acts at 160% SPD (62.5, 125, 187.5, 250) and starts with half the Ultimate's 100 Energy, +30 a turn:
    // 110 at the third turn, so the Ultimate (200% to all) is cast at 187.5, before that turn's Skill (110% to all).
    const out = play([syn("Fog Warden", 1, "off", 100)], wall(2), { limit: 260 });
    expect(out.events.filter((e) => e.kind === "ultimate").map((e) => [e.t, e.from])).toEqual([[187.5, "a0"]]);
    expect(hits(out, "a0")).toEqual([[62.5, "e0", 110], [62.5, "e1", 110], [125, "e0", 110], [125, "e1", 110], [187.5, "e0", 200], [187.5, "e1", 200], [187.5, "e0", 110], [187.5, "e1", 110], [250, "e0", 110], [250, "e1", 110]]);
    // Cinder: 90 SPD, its own action (100% to all) at 111.11 and 222.22, and once more at 187.5 with the Ultimate.
    expect(hits(out, "a1")).toEqual([[111.11, "e0", 100], [111.11, "e1", 100], [187.5, "e0", 100], [187.5, "e1", 100], [222.22, "e0", 100], [222.22, "e1", 100]]);
    const mine = out.events.filter((e) => e.kind === "hit" && e.from === "a1");
    expect(mine.map((e) => e.effect)).toEqual(["a1:helper:Manifest", "a1:helper:Manifest", "a1:helper:Manifest:ultimate", "a1:helper:Manifest:ultimate", "a1:helper:Manifest", "a1:helper:Manifest"]);
    // After the Ultimate's own hits and before the turn move, under an attack id that is neither's.
    const order = out.events.filter((e) => e.kind === "hit" && e.t === 187.5).map((e) => e.effect);
    expect(order).toEqual(["a0:ultimate", "a0:ultimate", "a1:helper:Manifest:ultimate", "a1:helper:Manifest:ultimate", "a0:turn", "a0:turn"]);
    const ids = out.events.filter((e) => e.kind === "hit" && e.t === 187.5).map((e) => e.attack);
    expect(new Set(ids).size).toBe(3);
    // Its clock is left alone: the action with the Ultimate is not one of its turns.
    expect(out.turns!.filter((x) => x.id === "a1").map((x) => r2(x.t))).toEqual([111.11, 222.22]);
    expect(out.dealt).toEqual([1280, 600]);
  });

  it("deals the single ASSUMED share where the page lists nothing, from what the squad gives, and nothing without it", () => {
    // base 1000 (its owner's offence), one star: 12% per 100 Action Value, times the Summon Bond's 1.5, at 110 SPD:
    // 1000 × 0.12 × 1.5 × 100 / 110 = 163.64 per action, every 90.91.
    const out = play([syn("Flare Captain", 1, "on", 100, { summons: { base: 1000, mult: 1.5 } })]);
    expect(summonsOf(out)).toEqual([["a1", "Blazer", "a0", "summon", 110]]);
    expect(hits(out, "a1")).toEqual([[90.91, "e0", 163.64], [181.82, "e0", 163.64]]);
    expect(hits(out, "a0")).toEqual([[100, "e0", 100], [200, "e0", 100]]);
    // A hand-written input without the squad's figure: the helper is on the field and deals nothing (never a made-up amount).
    const bare = play([syn("Flare Captain", 1, "on", 100)]);
    expect(summonsOf(bare)).toEqual([["a1", "Blazer", "a0", "summon", 110]]);
    expect(bare.dealt).toEqual([200, 0]);
    expect(bare.events.filter((e) => e.from === "a1")).toEqual([]);
  });

  it("Evey of the offline roster: half her owner's Max HP, 200% SPD, 8 Memoria a turn, an extra turn at 16 that uses them all up on every enemy (ASSUMED values)", () => {
    const out = play([roster("Evernight", "off", 100)], wall(4), { limit: 160 });
    expect(summonsOf(out)).toEqual([["a1", "Evey", "a0", "memosprite", 200]]);
    // Evernight's own page lists no move of hers: the typical attack of the roster, on her own turns. Nothing of Evey's.
    const typical = profileFor(STAGE2_PACK, "Evernight", 1, "off", 1).moves!.turn![0].mult;
    expect(hits(out, "a0")).toEqual([[100, "e0", r2(100 * typical)]]);
    // Evey every 50. Rain: 50% of her Max HP = 0.5 × 0.5 × 2.2 × 100 = 55.
    // At 100 she holds 16: the extra turn's Dew uses up 16 points: 16 × 12% × 0.5 × 2.2 × 100 = 211.2 on the primary
    // target and 16 × 6% × 1.1 × 100 = 105.6 on each of the three others (all other targets, not the adjacent one).
    expect(hits(out, "a1")).toEqual([
      [50, "e0", 55],
      [100, "e0", 55], [100, "e0", 211.2], [100, "e1", 105.6], [100, "e2", 105.6], [100, "e3", 105.6],
      [150, "e0", 55], [150, "e0", 211.2], [150, "e1", 105.6], [150, "e2", 105.6], [150, "e3", 105.6],
    ]);
    // The points, as the fight kept them: +8 at the end of each of her turns (the extra one too), all used up by Dew.
    expect(out.events.filter((e) => e.kind === "resource").map((e) => [e.t, e.from, e.to, e.amount, e.stacks])).toEqual([
      [50, "a1", "a0", 8, 8], [100, "a1", "a0", 8, 16], [100, "a1", "a0", -16, 0], [100, "a1", "a0", 8, 8], [150, "a1", "a0", 8, 16], [150, "a1", "a0", -16, 0], [150, "a1", "a0", 8, 8],
    ]);
    expect(out.dealt[1]).toBeCloseTo(3 * 55 + 2 * (211.2 + 3 * 105.6), 9);
  });

  it("an invented memosprite with a page's own numbers: a skill counted from the points held, the extra turn at 24, every other enemy reached", () => {
    const out = play([syn("Dusk Maiden", 1, "off", 100)], wall(5), { limit: 260 });
    expect(summonsOf(out)).toEqual([["a1", "Shade", "a0", "memosprite", 160]]);
    // Shade: 160% of 100 SPD, every 62.5. Rain: 55, plus 10% × 0.5 × 2.2 × 100 = 11 per 4 points held at that moment.
    //  62.5: holds 0  → 55.            then 8.
    // 125:   holds 8  → 55 + 2 × 11.   then 16.
    // 187.5: holds 16 → 55 + 4 × 11.   then 24: the extra turn. Dew uses up 24: 24 × 13.2 = 316.8 and 24 × 6.6 = 158.4 on each of the four others. Then 8.
    // 250:   holds 8  → 55 + 22.       then 16.
    expect(hits(out, "a1")).toEqual([
      [62.5, "e0", 55],
      [125, "e0", 55], [125, "e0", 22],
      [187.5, "e0", 55], [187.5, "e0", 44], [187.5, "e0", 316.8], [187.5, "e1", 158.4], [187.5, "e2", 158.4], [187.5, "e3", 158.4], [187.5, "e4", 158.4],
      [250, "e0", 55], [250, "e0", 22],
    ]);
    expect(out.events.filter((e) => e.kind === "resource").map((e) => [e.t, e.amount, e.stacks])).toEqual([[62.5, 8, 8], [125, 8, 16], [187.5, 8, 24], [187.5, -24, 0], [187.5, 8, 8], [250, 8, 16]]);
    expect(out.events.filter((e) => e.kind === "boon").map((e) => [e.t, e.from, e.text])).toEqual([[187.5, "a1", "Shade takes an extra turn"]]);
    // The owner: the typical attack (200%) at 100 and 200, on their own clock.
    expect(hits(out, "a0")).toEqual([[100, "e0", 200], [200, "e0", 200]]);
    // Each skill through its own effect of the memosprite.
    expect([...new Set(out.events.filter((e) => e.kind === "hit" && e.from === "a1").map((e) => e.effect))]).toEqual(["a1:helper:Rain", "a1:helper:Dew"]);
    // Three stars: 240% SPD (every 41.67), and the three-star amounts: 90% × 0.5 × 2.2 × 100 = 99.
    expect(hits(play([syn("Dusk Maiden", 3, "off", 100)], wall(1), { limit: 60 }), "a1")).toEqual([[41.67, "e0", 99]]);
  });

  it("an extra turn never grants the next one: one per turn of its own, however many points a turn brings", () => {
    // 8 points a turn and an extra turn at 8: every turn's end reaches the threshold, and so does the extra turn's.
    const out = play([syn("Greedy Maiden", 1, "off", 100)], wall(1), { limit: 320 });
    const own = out.turns!.filter((x) => x.id === "a1").map((x) => x.t);
    // Three turns of its own (100, 200, 300), each followed at once by one extra turn: six turns, not an endless chain.
    expect(own).toEqual([100, 100, 200, 200, 300, 300]);
    expect(out.events.filter((e) => e.kind === "boon" && /takes an extra turn/.test(e.text ?? "")).map((e) => e.t)).toEqual([100, 200, 300]);
    // Rain 50 on each ordinary turn. Dew 10 per point: the first uses 8, the later ones 16 (8 from the extra turn's own end, 8 from the next turn).
    expect(hits(out, "a1")).toEqual([[100, "e0", 50], [100, "e0", 80], [200, "e0", 50], [200, "e0", 160], [300, "e0", 50], [300, "e0", 160]]);
    expect(out.events.filter((e) => e.kind === "resource").map((e) => [e.amount, e.stacks])).toEqual([[8, 8], [-8, 0], [8, 8], [8, 16], [-16, 0], [8, 8], [8, 16], [-16, 0], [8, 8]]);
    expect(out.events.at(-1)).toMatchObject({ kind: "end", t: 320 });
  });

  it("Little Ica's kind of skill: a share of the healing the fight really applied, half of the tally cleared, nothing while there is none", () => {
    // Two enemies hit Front for 1000 each at 66.67 and 133.33. The healer acts at 62.5, 125 and 187.5.
    const hurt = (stars: 1 | 2 | 3) => play([fa("Front", 10, 0, { maxHp: 50000 }), syn("Sky Medic", stars, "off", 100)], wall(2, { atk: 1000, spd: 150 }));
    const out = hurt(1);
    expect(summonsOf(out)).toEqual([["a2", "Little Cloud", "a1", "memosprite", 0]]);
    // It arrives with its owner's first move (the Skill that summons it), has 0 SPD and no turn of its own.
    expect(out.events.find((e) => e.kind === "summon")).toMatchObject({ t: 62.5, from: "a1", to: "a2" });
    expect(out.turns!.some((x) => x.id === "a2")).toBe(false);
    // ASSUMED (SUMMONS_ASSUMED.healing): the tally is the healing given as applied. Each heal could restore 12% of
    // 50,000 = 6,000 and restores the 2,000 that are missing: 2,000 is counted, not 6,000.
    expect(out.events.filter((e) => e.kind === "heal").map((e) => [e.t, e.from, e.to, e.amount])).toEqual([[125, "a1", "a0", 2000], [187.5, "a1", "a0", 2000]]);
    //  62.5: tally 0 → nothing.
    // 125:   tally 2000 → 20% = 400 to each enemy; half cleared → 1000.
    // 187.5: tally 1000 + 2000 = 3000 → 600 to each; → 1500.
    expect(hits(out, "a2")).toEqual([[125, "e0", 400], [125, "e1", 400], [187.5, "e0", 600], [187.5, "e1", 600]]);
    expect(out.events.filter((e) => e.from === "a2" && e.text).map((e) => e.text)).toEqual(["Little Cloud: 20% of the healing tally (2000)", "Little Cloud: 20% of the healing tally (3000)"]);
    // The repository's 20%/25%/35% by star. The owner acts at 200% and 240% SPD there: the first heal of 2,000 comes
    // at 100 (two stars) and at 83.33 (three stars).
    expect(hits(hurt(2), "a2").slice(0, 2)).toEqual([[100, "e0", 500], [100, "e1", 500]]);
    expect(hits(hurt(3), "a2").slice(0, 2)).toEqual([[83.33, "e0", 700], [83.33, "e1", 700]]);
    // Zero healing: nobody is hurt, nothing is healed, and the memosprite deals and writes nothing.
    const calm = play([fa("Front", 10, 0, { maxHp: 50000 }), syn("Sky Medic", 1, "off", 100)], wall(2));
    expect(calm.events.some((e) => e.kind === "heal")).toBe(false);
    expect(calm.dealt).toEqual([20, 300, 0]);
    expect(calm.events.filter((e) => e.from === "a2")).toEqual([]);
    // The owner's own attacks are theirs alone: one enemy each turn (stage 1 made them hit all enemies, from the memosprite's skill).
    expect(hits(calm, "a1")).toEqual([[62.5, "e0", 100], [125, "e0", 100], [187.5, "e0", 100]]);
  });

  it("Little Ica of the offline roster: on its own clock at its owner's SPD (ASSUMED: the page states none), from the same tally", () => {
    const out = play([roster("Hyacine", "off", 100), fa("Front", 10, 0, { maxHp: 50000 })], wall(3, { atk: 1000, spd: 150 }), { limit: 300 });
    expect(summonsOf(out)).toEqual([["a2", "Little Ica", "a0", "memosprite", 100]]);
    expect(out.events.find((e) => e.kind === "summon")).toMatchObject({ t: 100, from: "a0", to: "a2" });
    // Three enemies hit Front for 1000 each at 66.67, 133.33, 200 (after the squad) and 266.67.
    // Hyacine heals 3000 at 100, 3000 at 200 and, after the hits at 200 (600 each: Front's HP is lower) and 266.67, 4800 at 300.
    expect(out.events.filter((e) => e.kind === "heal").map((e) => [e.t, e.amount])).toEqual([[100, 3000], [200, 3000], [300, 4800]]);
    // Little Ica arrives at 100 and first acts at 200: tally 6000 → 1200 each, → 3000. At 300: 3000 + 4800 = 7800 → 1560 each.
    expect(hits(out, "a2")).toEqual([[200, "e0", 1200], [200, "e1", 1200], [200, "e2", 1200], [300, "e0", 1560], [300, "e1", 1560], [300, "e2", 1560]]);
    expect(hits(out, "a0")).toEqual([[100, "e0", 100], [200, "e0", 100], [300, "e0", 100]]);
  });
});

describe("arrival, absence and Caught in Recollection", () => {
  const recollection = { affixes: ["Caught in Recollection"] };

  it("a memosprite that comes with its owner's first move does nothing before it, acts on every second turn when it needs a state, and is charged when it arrives", () => {
    const out = play([syn("Choir Lead", 1, "off", 100)], wall(2), { ...recollection, limit: 220 });
    expect(summonsOf(out)).toEqual([["a1", "Summer Chorus", "a0", "memosprite", 288]]);
    // The owner acts at 160% SPD: 62.5 is their first move, and the moment the memosprite arrives.
    expect(out.events.slice(0, 2).map((e) => [e.t, e.kind, e.from, e.to, e.text])).toEqual([
      [62.5, "summon", "a0", "a1", "Choir Lead summons Summer Chorus"], [62.5, "boon", undefined, "a1", "Caught in Recollection: −5 Action Value"]]);
    expect(out.penalties).toEqual([{ t: 62.5, cause: "Caught in Recollection", amount: 5, actor: "a1" }]);
    // 180% of its owner's 160 SPD: 288, every 34.72. Turns at 97.22, 131.94, 166.67 and 201.39: it acts on the first and third.
    expect(out.turns!.filter((x) => x.id === "a1").map((x) => r2(x.t))).toEqual([97.22, 131.94, 166.67, 201.39]);
    // 200% of its own Max HP (70% of its owner's) to all enemies: 2 × 0.7 × 2.2 × 100 = 308.
    expect(hits(out, "a1")).toEqual([[97.22, "e0", 308], [97.22, "e1", 308], [166.67, "e0", 308], [166.67, "e1", 308]]);
    // One unit for the group: the copies that need 6 and 12 "Vibes" are not units and are not charged.
    expect(out.units!.filter((u) => u.side === "ally").map((u) => u.name)).toEqual(["Choir Lead", "Summer Chorus"]);
    expect(out.end).toBe(215);
  });

  it("charges a memosprite that arrives when combat starts at the start, and nothing for a summon that is no memosprite or for one that is never fielded", () => {
    const wyrm = play([syn("Grave Keeper", 1, "off", 100, { summons: { base: 1000, mult: 1 } })], wall(2), { ...recollection, limit: 150 });
    expect(summonsOf(wyrm)).toEqual([["a1", "Wyrm", "a0", "memosprite", 160]]);
    expect(wyrm.penalties).toEqual([{ t: 0, cause: "Caught in Recollection", amount: 5, actor: "a1" }]);
    expect(wyrm.end).toBe(145);
    // It is on the field and deals nothing, also with the squad's figure for an ASSUMED share at hand: it has none.
    expect(wyrm.dealt[1]).toBe(0);
    expect(wyrm.events.filter((e) => e.from === "a1")).toEqual([]);
    // Its owner: 80% of Max HP (0.8 × 2.2 × 100 = 176) at 62.5 and 125.
    expect(hits(wyrm, "a0")).toEqual([[62.5, "e0", 176], [125, "e0", 176]]);
    // "Pip" is a summon, not a memosprite: the affix reads "summons a memosprite". 2.0.1 charged 5 for it at the start.
    const pip = play([syn("Pet Keeper", 1, "off", 100)], wall(2), { ...recollection, limit: 150 });
    expect(pip.penalties ?? []).toEqual([]);
    expect(pip.end).toBe(150);
    // Nothing fielded: nothing charged.
    const none = play([syn("Choir Lead", 1, "on", 100)], wall(2), { ...recollection, limit: 150 });
    expect(summonsOf(none)).toEqual([]);
    expect(none.penalties ?? []).toEqual([]);
    // Two memosprites, two arrivals, each charged at its own moment.
    const both = play([syn("Grave Keeper", 1, "off", 100), syn("Choir Lead", 1, "off", 100)], wall(2), { ...recollection, limit: 150 });
    expect(both.penalties!.map((p) => [p.t, p.actor, p.amount])).toEqual([[0, "a2", 5], [62.5, "a3", 5]]);
    expect(both.end).toBe(140);
  });
});

describe("the squad: Summon Bond, Strength in Numbers and the assembled fight", () => {
  const names = ["Pet Keeper", "Storm General", "Mist Warden", "Mech Ward", "Flare Captain", "Dusk Maiden"];
  const pack = (bonds: ("Summon" | "Ingenious Artificer")[], members = names): CwPack => ({
    ...P47,
    characters: [...P47.characters, ...names.map((n) => ({ name: n, cost: page(n).cost }))],
    bonds: [...P47.bonds,
      ...(bonds.includes("Summon") ? [{ name: "Summon", category: "School" as const, summary: "", members, levels: [{ count: 1, tier: "bronze" as const, effect: '2 point(s) of "Summon Power."' }] }] : []),
      ...(bonds.includes("Ingenious Artificer") ? [{ name: "Ingenious Artificer", category: "School" as const, summary: "", members: ["Mech Ward"], levels: [{ count: 1, tier: "bronze" as const, effect: "x" }] }] : [])],
    info: { ...P47.info, ...Object.fromEntries(names.map((n) => [n, { ...page(n), field: "both" as const, onField: [100, 160, 220], offField: [100, 160, 220], hp: [1000, 1500, 2000] }])) },
  });
  const unit = (uid: number, name: string) => ({ uid, name, cost: P47.characters.find((c) => c.name === name)?.cost ?? page(name).cost, stars: 1 as const, items: [] });
  const board = (on: string[], off: string[], more: Partial<RunState> = {}): RunState => {
    const s = at47([], { plane: 0, node: 3, environment: null, ...more });
    on.forEach((n, i) => { s.on[i] = unit(i + 1, n); });
    off.forEach((n, i) => { s.off[i] = unit(i + 11, n); });
    return s;
  };
  const assemble = (s: RunState, p: CwPack) => { const squad = teamPower(s, p); return { squad, input: buildFight(s, p, squad, "Combat", () => 0.5).input }; };
  const allies = (out: FightOut) => out.units!.filter((u) => u.side === "ally").map((u) => u.name);

  it("a named kit summon stands in place of the Summon Bond's generic helper: one unit, with the Bond's Summon Power on what it deals", () => {
    const s = board(["Storm General", "Mist Warden", "Flare Captain"], ["Pet Keeper"]);
    const { squad, input } = assemble(s, pack(["Summon"]));
    // One entry per summon, each a kit's own; no "…'s summon" beside any of them.
    expect(squad.summons.map((m) => [m.name, m.bond, m.spd, m.kit?.mult])).toEqual([
      ["Thunder-Lord", "Storm General's kit", 120, 1.5], ["Ember", "Mist Warden's kit", 90, 1.5], ["Blazer", "Flare Captain's kit", 110, 1.5], ["Pip", "Pet Keeper's kit", 120, 1.5]]);
    // Summon Power 2: ×(1 + 0.25 × 2) (ASSUMED, SUMMONS_ASSUMED.bondPower), on listed hits and on the ASSUMED share alike.
    expect(SUMMONS_ASSUMED.bondPower).toBe(0.25);
    // The assembled input holds the four characters and no helper: the fight fields each summon from its owner's profile.
    expect(input.allies.map((a) => a.name)).toEqual(["Storm General", "Mist Warden", "Flare Captain", "Pet Keeper"]);
    expect(input.allies.every((a) => !a.summon && a.summons!.mult === 1.5)).toBe(true);
    expect(input.summoned).toBe(0);
    const out = simulateFight(input, createRng("squad"));
    expect(allies(out)).toEqual(["Storm General", "Mist Warden", "Flare Captain", "Pet Keeper", "Thunder-Lord", "Ember", "Blazer", "Pip"]);
    // What each is sized from: a summon with listed hits from its owner's hit, the ASSUMED share from its owner's offence.
    const fielded = fieldSummons(input.allies, () => 100);
    expect(fielded.map((f) => [f.def.name, f.owner])).toEqual([["Thunder-Lord", 0], ["Ember", 1], ["Blazer", 2], ["Pip", 3]]);
    expect(fielded[0].fighter.hit).toBeCloseTo(input.allies[0].hit * 1.5, 9);
    expect(fielded[3].fighter.hit).toBeCloseTo(input.allies[3].hit * 1.5, 9);
    expect(fielded[2].fighter.hit).toBeCloseTo(input.allies[2].summons!.base * 0.12 * 1.5 * 100 / 110, 9);
    // The display strength of a summon whose hits are listed is 0: it is part of its owner's Strength already.
    expect(squad.summons.map((m) => m.power > 0)).toEqual([false, false, true, false]);
    // Without the Bond: the same four summons, at ×1.
    const plain = assemble(s, pack([]));
    expect(plain.squad.summons.map((m) => [m.name, m.kit?.mult])).toEqual([["Thunder-Lord", 1], ["Ember", 1], ["Blazer", 1], ["Pip", 1]]);
    expect(fieldSummons(plain.input.allies, () => 100)[0].fighter.hit).toBeCloseTo(plain.input.allies[0].hit, 9);
    // A Bond member whose kit has no summon keeps the Bond's generic helper (one, as before).
    const mixed = assemble(board(["Storm General", "Welt"], []), pack(["Summon"], [...names, "Welt"]));
    expect(mixed.squad.summons.map((m) => [m.name, m.bond])).toEqual([["Welt's summon", "Summon"], ["Thunder-Lord", "Storm General's kit"]]);
    expect(allies(simulateFight(mixed.input, createRng("squad")))).toEqual(["Storm General", "Welt", "Welt's summon", "Thunder-Lord"]);
  });

  it("a kit's summon and a Bond's helper that are one summon under two names are fielded once", () => {
    // On-Field the page lists no damage for Super Svarog: the Bond's own Svarog acts, and the kit's ASSUMED share is
    // not stacked on it (2.0.1 fielded "Svarog" and "Super Svarog").
    const on = assemble(board(["Mech Ward"], []), pack(["Ingenious Artificer"]));
    expect(on.squad.summons.map((m) => [m.name, m.bond])).toEqual([["Svarog", "Ingenious Artificer"]]);
    expect(on.input.allies.map((a) => [a.name, a.profile?.summons])).toEqual([["Mech Ward", undefined], ["Svarog", undefined]]);
    expect(allies(simulateFight(on.input, createRng("squad")))).toEqual(["Mech Ward", "Svarog"]);
    // Off-Field the page gives Super Svarog its Counter: the kit's summon acts, and the Bond's helper is not added.
    const off = assemble(board(["Storm General"], ["Mech Ward"]), pack(["Ingenious Artificer"]));
    expect(off.squad.summons.map((m) => [m.name, m.bond])).toEqual([["Thunder-Lord", "Storm General's kit"], ["Super Svarog", "Mech Ward's kit"]]);
    expect(allies(simulateFight(off.input, createRng("squad")))).toEqual(["Storm General", "Mech Ward", "Thunder-Lord", "Super Svarog"]);
    // Without the Bond the On-Field summon is the kit's, on the one ASSUMED share.
    const alone = assemble(board(["Mech Ward"], []), pack([]));
    expect(alone.squad.summons.map((m) => [m.name, m.bond, m.power > 0])).toEqual([["Super Svarog", "Mech Ward's kit", true]]);
    expect(allies(simulateFight(alone.input, createRng("squad")))).toEqual(["Mech Ward", "Super Svarog"]);
  });

  it("Strength in Numbers counts each summon once", () => {
    const rule = { strategies: [{ name: "Strength in Numbers", rarity: "Silver" as const, effect: "", planes: [1] }] };
    const both = pack(["Summon", "Ingenious Artificer"]);
    // Three On-Field characters and four summons (Thunder-Lord, Ember, Svarog, Pip): 7, not more than 8: +15%.
    // 2.0.1 counted 4 kit summons, the Summon Bond's 4 generic helpers they replace and Svarog: 3 + 9 = 12, and gave +40%.
    const seven = teamPower(board(["Storm General", "Mist Warden", "Mech Ward"], ["Pet Keeper"], rule), both);
    expect(seven.summons.map((m) => m.name)).toEqual(["Svarog", "Thunder-Lord", "Ember", "Pip"]);
    expect(seven.rules!.squad.str).toBeCloseTo(0.15, 12);
    // A fourth On-Field character with a summon of their own: 4 + 5 = 9: +40%.
    const nine = teamPower(board(["Storm General", "Mist Warden", "Mech Ward", "Flare Captain"], ["Pet Keeper"], rule), both);
    expect(nine.summons.map((m) => m.name)).toEqual(["Svarog", "Thunder-Lord", "Ember", "Blazer", "Pip"]);
    expect(nine.rules!.squad.str).toBeCloseTo(0.4, 12);
    // A kit whose every named copy needs a count the fight does not keep adds no summon.
    const gated = pack([]);
    gated.characters.push({ name: "Choir Lead", cost: 2 });
    gated.info = { ...gated.info, "Choir Lead": { ...page("Choir Lead"), onField: [100, 160, 220], offField: [100, 160, 220], hp: [1000, 1500, 2000] } };
    expect(teamPower(board(["Choir Lead"], [], rule), gated).summons).toEqual([]);
  });

  it("Caught in Recollection in an assembled fight: charged for the memosprite when it arrives, and not for a summon", () => {
    const affix = { affixes: ["Caught in Recollection"] };
    const memo = assemble(board(["Welt"], ["Dusk Maiden"], affix), pack([]));
    expect(memo.input.affixes).toContain("Caught in Recollection");
    const out = simulateFight(memo.input, createRng("squad"));
    const shade = out.units!.find((u) => u.name === "Shade")!;
    expect(out.penalties).toEqual([{ t: 0, cause: "Caught in Recollection", amount: 5, actor: shade.id }]);
    // 2.0.1 charged 5 at the start for every named kit summon. Pip is no memosprite.
    const summon = assemble(board(["Welt"], ["Pet Keeper"], affix), pack([]));
    expect(summon.input.affixes).toContain("Caught in Recollection");
    expect(summon.input.summoned).toBe(0);
    const calm = simulateFight(summon.input, createRng("squad"));
    expect(calm.units!.some((u) => u.name === "Pip")).toBe(true);
    expect(calm.penalties ?? []).toEqual([]);
  });
});

// The whole roster, position by position and star by star: the offline stage 2 roster always, and the dated local
// snapshot when CW_PACK names one (it is not in the repository; without it this part of the audit is not run).
for (const [label, input] of [["offline roster", STAGE2_PACK], ...(process.env.CW_PACK ? [["snapshot", readPack(process.env.CW_PACK)] as const] : [])] as const) {
  it(`${label}: every position fields each of its summons once, under one name, and charges Caught in Recollection per memosprite that arrives`, () => {
    const owners: string[] = [];
    for (const c of input.characters) {
      const info = input.info?.[c.name];
      if (!info) continue;
      const field = fieldOf(info);
      for (const place of (field === "both" ? ["on", "off"] : [field ?? "on"]) as ("on" | "off")[]) for (const stars of [1, 2, 3, 4] as const) {
        const id = `${c.name}/${place}/${stars}`;
        const profile = profileFor(input, c.name, stars, place, c.cost);
        const moves = moveSet(info, stars, place, c.cost);
        const named = kitEffect(info, c.name, stars, place, c.cost).summons.map((s) => s.name);
        // One reader: what the kit names, what the profile fields and what the move reader found are the same list.
        expect((profile.summons ?? []).map((s) => s.name), id).toEqual(named);
        expect((moves.summons ?? []).filter((s) => s.arrives !== "state").map((s) => s.name), id).toEqual(named);
        // The owner's own moves carry nothing of a memosprite's.
        expect(moves.moves.filter((m) => m.kind === "memo" && !m.by), id).toEqual([]);
        const out = simulateFight({
          allies: [fa("Front", 100, 0, { maxHp: 1e5 }), fa(c.name, 100, 0, { cost: c.cost, stars: Math.min(stars, 3) as 1 | 2 | 3, place, maxHp: 1e5, profile, summons: { base: 500, mult: 1 } })],
          enemies: [0, 1, 2].map((k) => fe(`E${k}`, 1e7, { atk: 300, spd: 130 })), limit: 300, reviveCost: 15, boss: false, affixes: ["Caught in Recollection"],
        }, createRng(id));
        const fielded = out.units!.filter((u) => u.summon?.owner);
        expect(fielded.map((u) => [u.name, u.summon!.owner]), id).toEqual(named.map((n) => [n, "a1"]));
        expect(out.units!.filter((u) => u.side === "ally").map((u) => u.name), id).toEqual(["Front", c.name, ...named]);
        // Every hit of a summon goes through an effect of its own, and its owner's effects carry none of it.
        const effects = new Map(out.effects!.map((x) => [x.id, x.owner]));
        for (const e of out.events) if (e.kind === "hit" && e.effect) expect(effects.get(e.effect), `${id}: ${e.effect}`).toBe(e.from);
        const arrivals = out.events.filter((e) => e.kind === "summon");
        expect(new Set(arrivals.map((e) => e.to)).size, id).toBe(arrivals.length);
        const memosprites = arrivals.filter((e) => out.units!.find((u) => u.id === e.to)!.summon!.kind === "memosprite");
        expect((out.penalties ?? []).filter((p) => p.cause === "Caught in Recollection").map((p) => [p.t, p.actor]), id).toEqual(memosprites.map((e) => [e.t, e.to]));
        if (stars === 1 && named.length) owners.push(`${c.name} (${place}): ${named.join(", ")}`);
      }
    }
    if (label === "offline roster") expect(owners).toEqual(["Evernight (off): Evey", "Hyacine (off): Little Ica", "Castorice (off): Netherwing", "Robin • Summeretto (off): Summer Songbirds"]);
    else expect(owners.length).toBeGreaterThan(0);
  });
}

describe("kit sizing: a kit is measured once, with the summons whose damage its page lists", () => {
  const cache = createKitSizeCache(simulateFight);
  // One Boss-class wall, 190 Action Value, everyone at 100 SPD: each plain attacker acts once (1 × their hit).
  const ref = { limit: 190, spd: 0, boss: true };

  it("adds a summon's listed hits to its owner's kit, by hand", () => {
    const general = prof("Storm General", 1, "on");
    // The owner: one turn of 100%. Thunder-Lord (120 SPD): two actions of 3 × 120%. (1 + 7.2) / 1.
    expect(cache.profileFactor(general, ref)).toBeCloseTo(8.2, 9);
    expect(cache.profileFactor({ ...general, summons: undefined }, ref)).toBeCloseTo(1, 9);
    // Shade: turns at 62.5, 125 and 187.5: 0.55, 0.55 + 0.22, 0.55 + 0.44, then the extra turn's 24 × 0.132 on the one enemy.
    // The owner: one typical attack of 200%.
    expect(cache.profileFactor(prof("Dusk Maiden", 1, "off"), ref)).toBeCloseTo(2 + 0.55 * 3 + 0.66 + 24 * 0.132, 9);
  });

  it("leaves the ASSUMED share, the healing tally and a summon that deals nothing out of the measured kit", () => {
    for (const [name, place] of [["Flare Captain", "on"], ["Sky Medic", "off"], ["Grave Keeper", "off"]] as const) {
      const p = prof(name, 1, place);
      expect(p.summons!.map(measuredSummon), name).toEqual([false]);
      expect(cache.profileFactor(p, ref), name).toBe(cache.profileFactor({ ...p, summons: undefined }, ref));
    }
  });
});
