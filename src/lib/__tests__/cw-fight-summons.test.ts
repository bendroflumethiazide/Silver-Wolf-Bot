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
import { fieldSummons, measuredSummon, readSummons, SUMMONS_ASSUMED } from "../currencywars/fight/summons";
import { KIT_ACTIONS, kitEffect } from "../currencywars/kits";
import { MOVES_ASSUMED, moveSet } from "../currencywars/moves";
import { fieldOf, type CwCharInfo } from "../currencywars/parse";
import { profileFor, profileOf, profileSummary, typicalMoves } from "../currencywars/profiles";
import { buildFight, infoOf, teamPower, type RunState } from "../currencywars/run";
import type { CwPack } from "../currencywars/sim";
import { createRng } from "../warp/simulator";
import { at47, fa, fe, P47 } from "./fixtures/cw/packs";
import { atStage1 } from "./fixtures/cw/energy";
import { STAGE2_PACK, STAGE2_SYNTHETIC, TWIN_DRAGONS } from "./fixtures/cw/roster-stage2";

const HP = MOVES_ASSUMED.statRatio.HP;
/** The typical attack given to the invented pages: 200% at one star. */
const TYPICAL = { turn: [2, 2.5, 3], ult: [3, 4, 5] };
const page = (name: string): CwCharInfo => STAGE2_SYNTHETIC[name];
const prof = (name: string, stars: 1 | 2 | 3, place: "on" | "off") => profileOf(page(name), name, stars, place, page(name).cost, TYPICAL);
/**
 * A fighter that cannot fall (Max HP 1e6). `summons.hp` says that this Max HP is the one its hit is sized with, so a
 * summon's hit the page sizes from Max HP is the listed amount (SUMMONS_ASSUMED.hpDamage). A test that is about Max
 * HP gives its own figures.
 */
const sized = (extra: Partial<FighterIn>): Partial<FighterIn> => ({ maxHp: 1e6, ...extra, summons: { base: 0, mult: 1, hp: extra.maxHp ?? 1e6, ...extra.summons } });
const syn = (name: string, stars: 1 | 2 | 3, place: "on" | "off", hit: number, extra: Partial<FighterIn> = {}): FighterIn =>
  fa(name, hit, 0, { cost: page(name).cost, stars, place, profile: prof(name, stars, place), ...sized(extra) });
const roster = (name: string, place: "on" | "off", hit: number, extra: Partial<FighterIn> = {}): FighterIn => {
  const cost = STAGE2_PACK.characters.find((c) => c.name === name)!.cost;
  return fa(name, hit, 0, { cost, stars: 1, place, profile: profileFor(STAGE2_PACK, name, 1, place, cost), ...sized(extra) });
};
/** Walls: Boss-class Toughness (10 actions to break, more than any fight here makes on one of them), and no attack unless asked. */
const wall = (n: number, extra: Parameters<typeof fe>[2] = {}) => Array.from({ length: n }, (_, i) => fe(`W${i}`, 1e9, { atk: 0, spd: 50, boss: true, ...extra }));
const play = (allies: FighterIn[], enemies = wall(3), more: Partial<FightIn> = {}): FightOut =>
  simulateFight(atStage1({ allies, enemies, limit: 200, reviveCost: 15, boss: false, flat: true, ...more }), createRng("summons"));
const r2 = (x: number) => Math.round(x * 100) / 100;
/**
 * Evernight of the offline roster with another Talent, under her own name or another owner's. The Talent's sentences
 * are given one by one so that a test can leave any of them out. The stated values differ from the supplied ASSUMED
 * ones on purpose (160% SPD at one star, 6 points, an extra turn at 24): a test can tell which of the two was played.
 */
const TALENT = {
  bare: "When entering combat, summons memosprite Evey.",
  stated: "When entering combat, summons memosprite Evey, who initially has 160%/200%/240% of Evernight's SPD, and Max HP equal to 50% of Evernight's.",
  hpOnly: "When entering combat, summons memosprite Evey, with Max HP equal to 50% of Evernight's.",
  gain: 'At the end of the memosprite Evey\'s turn, Evernight is granted 6 "Memoria."',
  need: 'When Evernight has 24 or more "Memoria," immediately grants memosprite Evey an extra turn.',
  /** A Talent that lost the sentence summoning Evey: what is left still calls her "memosprite Evey", with 8 points and 24. */
  unsummoned: 'At the end of the memosprite Evey\'s turn, Evernight is granted 8 "Memoria." When Evernight has 24 or more "Memoria," immediately grants memosprite Evey an extra turn.',
};
const everPack = (talent: string, owner = "Evernight"): CwPack => {
  const page = STAGE2_PACK.info!.Evernight;
  const info: CwCharInfo = { ...page, abilities: page.abilities!.map((g) => ({ ...g, list: g.list.map((r) => (r.name === "With Me" ? { ...r, effect: talent } : r)) })) };
  return { ...STAGE2_PACK, characters: [{ name: owner, cost: 1 }], info: { [owner]: info }, strategies: [] };
};
/** The owner of such a page with a 100-point hit, and her profile's typical attack. */
const everIn = (talent: string, owner = "Evernight"): FighterIn =>
  fa(owner, 100, 0, { cost: 1, stars: 1, place: "off", profile: profileFor(everPack(talent, owner), owner, 1, "off", 1), ...sized({}) });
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

  it("Evey takes each supplied one-star value only for a sentence Evernight's page lacks; stated values and other owners keep their own", () => {
    const evey = (talent: string, stars = 1, owner = "Evernight") => moveSet(everPack(talent, owner).info![owner], stars, "off", 1, owner).summons![0];
    const skills = (s: ReturnType<typeof evey>) => s.skills.map((k) => [k.name, k.when, k.spends]);
    // Every sentence there: the page's own 160%/200%/240%, 6 points and 24 are played, and nothing is ASSUMED.
    const whole = evey(`${TALENT.stated} ${TALENT.gain} ${TALENT.need}`);
    expect([1, 2, 3].map((s) => evey(`${TALENT.stated} ${TALENT.gain} ${TALENT.need}`, s).spd)).toEqual([{ share: 1.6 }, { share: 2 }, { share: 2.4 }]);
    expect(whole).toMatchObject({ hp: 0.5, hpOf: "Evernight", resource: { name: "Memoria", gain: 6, need: 24 } });
    expect(whole.assumed).toBeUndefined();
    expect(skills(whole)).toEqual([["Rain", "turn", undefined], ["Dew", "extra", "Memoria"]]);
    // Only the extra-turn sentence is missing: the stated SPD and points stay, and the threshold alone is the supplied
    // 16. Until this version the page then had no extra turn, so the skill that "consumes all" was a move of every turn.
    const noNeed = evey(`${TALENT.stated} ${TALENT.gain}`);
    expect(noNeed).toMatchObject({ spd: { share: 1.6 }, hp: 0.5, resource: { name: "Memoria", gain: 6, need: 16 }, assumed: ["need"] });
    expect(skills(noNeed)).toEqual([["Rain", "turn", undefined], ["Dew", "extra", "Memoria"]]);
    // Only the points are missing: 8, with the page's own threshold.
    expect(evey(`${TALENT.stated} ${TALENT.need}`)).toMatchObject({ spd: { share: 1.6 }, resource: { name: "Memoria", gain: 8, need: 24 }, assumed: ["gain"] });
    // Only the SPD is missing: 200% at every star (the source gives one star only), with the page's Max HP and points.
    for (const stars of [1, 2, 3]) expect(evey(`${TALENT.hpOnly} ${TALENT.gain} ${TALENT.need}`, stars)).toMatchObject({ spd: { share: 2 }, hp: 0.5, resource: { gain: 6, need: 24 }, assumed: ["spd"] });
    // Nothing but the summoning: all four.
    const bare = evey(TALENT.bare);
    expect(bare).toMatchObject({ hp: 0.5, hpOf: "Evernight", spd: { share: 2 }, resource: { name: "Memoria", gain: 8, need: 16 }, assumed: ["hp", "spd", "gain", "need"] });
    expect(bare.said).toEqual({});
    expect(skills(bare)).toEqual([["Rain", "turn", undefined], ["Dew", "extra", "Memoria"]]);
    // The values are Evernight's Evey's. The same rows under another owner's name get the general rules, and so does
    // a reader that is told no owner: no SPD, no Max HP share, no points, and both skills on every turn.
    for (const other of [evey(TALENT.bare, 1, "Eve"), moveSet(everPack(TALENT.bare).info!.Evernight, 1, "off", 1).summons![0]]) {
      expect(other).toMatchObject({ name: "Evey", kind: "memosprite" });
      expect([other.spd, other.hp, other.resource, other.assumed]).toEqual([undefined, undefined, undefined, undefined]);
      expect(skills(other)).toEqual([["Rain", "turn", undefined], ["Dew", "turn", "Memoria"]]);
    }
    // What the fight is given, and what the card says: the SPD is marked ASSUMED and the note names the source.
    const def = profileFor(everPack(TALENT.bare), "Evernight", 1, "off", 1).summons![0];
    expect([def.spd, def.spdFrom, def.hp, def.assumed]).toEqual([{ share: 2 }, "ASSUMED", 0.5, ["hp", "spd", "gain", "need"]]);
    expect(def.note).toContain("200% of its owner's SPD (ASSUMED)");
    expect(def.note).toContain('8 "Memoria" at the end of its turn (ASSUMED)');
    expect(def.note).toContain('an extra turn at 16 "Memoria" (ASSUMED)');
    expect(def.note).toContain(`ASSUMED values: the page states none; from ${SUMMONS_ASSUMED.evey.source}`);
    expect(def.abilities.map((a) => a.id)).toEqual(["helper:Rain", "helper:Dew", "resource:Memoria", "extra-turn"]);
    expect(profileSummary(profileFor(everPack(TALENT.bare), "Evernight", 1, "off", 1)).join(" ")).toContain("hsr.nanoka.cc");
    const stated = profileFor(everPack(`${TALENT.stated} ${TALENT.gain}`), "Evernight", 1, "off", 1).summons![0];
    expect([stated.spd, stated.spdFrom, stated.assumed]).toEqual([{ share: 1.6 }, "page", ["need"]]);
    expect(stated.note).not.toContain("SPD (ASSUMED)");
    const full = profileFor(STAGE2_PACK, "Evernight", 1, "off", 1).summons![0];
    expect(full.assumed).toBeUndefined();
    expect(full.note).not.toMatch(/ASSUMED|nanoka/);
    const eve = profileFor(everPack(TALENT.bare, "Eve"), "Eve", 1, "off", 1).summons![0];
    expect([eve.spd, eve.spdFrom, eve.hp, eve.assumed, eve.abilities.map((a) => a.id)]).toEqual([{ share: SUMMONS_ASSUMED.unstatedSpd }, "ASSUMED", undefined, undefined, ["helper:Rain", "helper:Dew"]]);
    // The coverage record reads the same page the fight does, and claims no sentence for a value no sentence states.
    const view = coverageOf(everPack(`${TALENT.stated} ${TALENT.gain}`)).characters[0].views[0];
    expect(view.summons).toEqual(["Evey"]);
    const dew = view.sentences.filter((s) => s.ability === "Dew").flatMap((s) => s.effects.map((e) => e.reason)).join("\n");
    expect(dew).toContain("Dealt by Evey itself, on its extra turn; its owner deals none of it.");
    expect(view.sentences.flatMap((s) => s.effects).some((e) => e.claimId === "summon-extra-turn")).toBe(false);
    // The Max HP share of the reason is the supplied one where no sentence states it, and the stated one where one does.
    const rain = (talent: string) => coverageOf(everPack(talent)).characters[0].views[0].sentences.find((s) => s.ability === "Rain")!.effects[0].reason;
    expect(rain(`${TALENT.stated} ${TALENT.gain}`)).toContain("Its amounts are shares of its own Max HP, the stated share of its owner's.");
    expect(rain(TALENT.bare)).toContain(`Its amounts are shares of its own Max HP, which no sentence of the page states: ASSUMED 50% of its owner's (${SUMMONS_ASSUMED.evey.source}).`);
    expect(rain(TALENT.bare)).not.toContain("the stated share");
  });

  it("a page of Evernight's that lost the sentence summoning Evey still fields Evey: her name from the rest of the page, its 8 points and 24, and the supplied Max HP and SPD", () => {
    const info = (talent: string, owner = "Evernight") => everPack(talent, owner).info![owner];
    const evey = (talent: string, owner?: string) => moveSet(info(talent, owner ?? "Evernight"), 1, "off", 1, owner).summons!;
    // Until this version nothing summoned anyone on such a page, so the reader fielded a nameless "Memosprite": it had
    // none of Evey's values (Max HP 1, its owner's SPD), and "grants memosprite Evey an extra turn" named no fielded
    // summon, so the kit reader played it as an action advance for another ally.
    const lost = evey(TALENT.unsummoned, "Evernight");
    expect(lost).toHaveLength(1);
    expect(lost[0]).toMatchObject({ name: "Evey", kind: "memosprite", arrives: "start", sentence: "", hp: 0.5, hpOf: "Evernight", spd: { share: 2 }, resource: { name: "Memoria", gain: 8, need: 24 }, assumed: ["hp", "spd"] });
    // The points and the extra turn are the page's own sentences; the Max HP and the SPD have none.
    expect(Object.keys(lost[0].said).sort()).toEqual(["gain", "need"]);
    expect(lost[0].skills.map((k) => [k.name, k.when, k.spends])).toEqual([["Rain", "turn", undefined], ["Dew", "extra", "Memoria"]]);
    const kit = kitEffect(info(TALENT.unsummoned), "Evernight", 1, "off", 1);
    expect(kit.summons).toEqual([{ name: "Evey", kind: "memosprite", note: "Evernight's memosprite" }]);
    expect(kit.profile.advance).toBeUndefined();
    const def = profileFor(everPack(TALENT.unsummoned), "Evernight", 1, "off", 1).summons![0];
    expect([def.name, def.spd, def.spdFrom, def.hp, def.assumed]).toEqual(["Evey", { share: 2 }, "ASSUMED", 0.5, ["hp", "spd"]]);
    expect(def.note).toContain("no sentence of the page summons it: on the field from the start (ASSUMED)");
    expect(def.abilities.map((a) => [a.id, a.source])).toEqual([
      ["helper:Rain", "Evey: Rain"], ["helper:Dew", "Evey: Dew"],
      ["resource:Memoria", 'Evey: 8 "Memoria" at the end of its turn'], ["extra-turn", 'Evey: an extra turn at 24 "Memoria"']]);
    // The name is the page's, whoever reads it; the supplied values are for Evernight's Evey alone.
    for (const other of [evey(TALENT.unsummoned)[0], evey(TALENT.unsummoned, "Eve")[0]]) {
      expect(other).toMatchObject({ name: "Evey", kind: "memosprite", resource: { name: "Memoria", gain: 8, need: 24 } });
      expect([other.spd, other.hp, other.assumed]).toEqual([undefined, undefined, undefined]);
    }
    // No sentence of the Talent left at all: the Memosprite Skills size their damage "of Evey's Max HP". That names her
    // for a reader that knows the owner, and then all four values are the supplied ones.
    expect(evey("", "Evernight")[0]).toMatchObject({ name: "Evey", hp: 0.5, spd: { share: 2 }, resource: { name: "Memoria", gain: 8, need: 16 }, assumed: ["hp", "spd", "gain", "need"] });
    expect(evey("", "Eve")[0]).toMatchObject({ name: "Evey", kind: "memosprite" });
    expect(evey("", "Eve")[0].assumed).toBeUndefined();
    // Without an owner a stat's holder could be the owner herself, so nothing is named.
    expect(evey("")[0].name).toBe("Memosprite");
    // Nothing is guessed: two names, or a stat of the owner's, leave the memosprite unnamed.
    const rows = (...effects: string[]) => effects.map((effect, i) => ({ name: `Row ${i}`, types: ["Memosprite Skill"], effect }));
    expect(readSummons(rows("Deals DMG equal to 30% of Keeper's Max HP to all enemies."), 1, "Pet Keeper").map((x) => x.name)).toEqual(["Memosprite"]);
    expect(readSummons(rows("Deals DMG equal to 30% of Pip's Max HP to all enemies."), 1, "Pet Keeper").map((x) => x.name)).toEqual(["Pip"]);
    expect(readSummons(rows("Deals DMG equal to 30% of Pip's Max HP to all enemies.", "Deals DMG equal to 30% of Pop's ATK to all enemies."), 1, "Pet Keeper").map((x) => x.name)).toEqual(["Memosprite"]);
    expect(readSummons(rows("Use when memosprite Pip takes action. Deals DMG equal to 30% of Pop's ATK to all enemies."), 1, "Pet Keeper").map((x) => x.name)).toEqual(["Pip"]);
    expect(readSummons(rows("Use when memosprite Pip takes action.", "The memosprite Pop's SPD increases by 10%."), 1, "Pet Keeper").map((x) => x.name)).toEqual(["Memosprite"]);
    // A page that summons its memosprite is read as before: the sentence that summons it names it.
    expect(evey(TALENT.bare, "Evernight")[0]).toMatchObject({ name: "Evey", sentence: TALENT.bare });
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
    // 'Lead will not enter her turn until the "Fever" state ends': the group only acts in a state the fight does not
    // keep (it needs every copy on the field, and two need "Vibes"). It is fielded, because the Skill does summon
    // Alto, and its skill is NOT PLAYED: no schedule and no share stands in for the state. (The first stage 2 version
    // let it act on every second turn, the first included; 2.0.1 halved every hit.)
    const fever = 'only acts in the "Fever" state, which the fight does not keep';
    expect([off[0].gate, off[0].skills]).toEqual(["Fever", []]);
    expect(off[0].unplayed.map((u) => [u.name, u.why])).toEqual([["Quartet", `Summer Chorus ${fever}`]]);
    expect([def.abilities, def.waits, def.share]).toEqual([[], `it ${fever}`, undefined]);
    expect(measuredSummon(def)).toBe(false);
    expect(SUMMONS_ASSUMED).not.toHaveProperty("gatedShare");
    expect(moveSet(page("Choir Lead"), 1, "off").unread.map((u) => u.why)).toEqual([`Summer Chorus ${fever}`]);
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
    expect(maiden).toContain("Dew: partial: Dealt by Shade itself, on its extra turn; its owner deals none of it. Its amounts are shares of its own Max HP, the stated share of its owner's. ASSUMED: sized like any Max HP hit at the Max HP its owner's page gives, and in proportion to the Max HP its owner has in the fight. The points it counts are the ones the fight keeps.");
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
    expect(medic).toContain("First Light: not-played: Little Cloud's Max HP is shown and not used: it is never attacked, and nothing the fight plays for it is a share of its Max HP.");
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
    // A summon that only acts in a state the fight does not keep: fielded and counted, and every sentence about what
    // it would do there says NOT PLAYED with that reason. Nothing claims an assumed schedule.
    const fever = 'only acts in the "Fever" state, which the fight does not keep';
    expect(choir).toContain(`Strums: partial: Fielded once and counted as a summon: it arrives with its owner's first turn move. It deals nothing: the damage the page lists for it is not played, and no ASSUMED share stands in. It takes no turns: it ${fever}.`);
    expect(choir).toContain(`Borders: not-played: Summer Chorus takes no turns and deals nothing: it ${fever}. Its SPD and Max HP are not used.`);
    expect(choir).toContain(`Quartet: not-played: Summer Chorus ${fever}`);
    expect(choir).not.toContain("half of its turns");
    // Leaving when its owner is knocked down, not acting while its owner cannot, and advancing its owner's action.
    const bolt = reasons("Bolt General", "on").text;
    expect(bolt).toContain("Banner: partial: Bolt-Lord disappears the moment its owner takes a killing blow: it takes no further turn and answers nothing. ASSUMED: it is gone for the rest of the fight (the page names no way back after the revive).");
    expect(bolt).toContain("Banner: partial: Bolt-Lord's turn passes without an action while its owner is Frozen. ASSUMED: Frozen is the only state here that stops a character from acting.");
    expect(bolt).toContain("Resonance: partial: After each turn on which Bolt-Lord attacked, its owner's next turn comes sooner by the stated 50% of one interval of theirs. The Skill Point the sentence recovers is NOT PLAYED: fights have no Skill Point balance.");
    // A second row that summons the same memosprite is a second occasion for the one arrival, not "already there".
    const dawn = reasons("Dawn Medic", "off").text;
    expect(dawn).toContain("Rainbow: partial: Fielded once, as an actor of its own: it arrives with its owner's first turn move or first Ultimate, whichever is used first (ASSUMED: the first use of the row that summons it)");
    expect(dawn).toContain("Twilight: partial: Fielded once, as an actor of its own: it arrives with its owner's first turn move or first Ultimate, whichever is used first");
    expect(dawn).not.toContain("nothing is summoned a second time");
    expect(reasons("Choir Lead", "on").text).toMatch(/Borders: not-played: Summer Chorus is not fielded in this position: it needs Lead's Vibes is 6 or higher, which the fight does not keep\./);
    expect(reasons("Grave Keeper", "off").text).toMatch(/Sweep: not-played: Wyrm uses it when "Newbud" reaches its limit, a count the fight does not keep/);
    expect(reasons("Sky Medic", "off").text).toMatch(/Showers: partial: Dealt by Little Cloud itself from the fight's own healing: .* ASSUMED: the tally is the healing its owner and it give, as applied, without overheal\./);
    expect(reasons("Flare Captain", "on").text).toMatch(/Vista: partial: A named helper uses an ASSUMED damage share and speed\./);
    expect(reasons("Grave Keeper", "off").text).toContain("Palms: partial: Fielded once and counted as a summon: it arrives when the fight starts. It deals nothing: the damage the page lists for it is not played, and no ASSUMED share stands in.");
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

  it("Evey on a page that lacks a sentence: the stated values with the supplied one for the missing sentence, and no points used up on an ordinary turn", () => {
    const points = (out: FightOut) => out.events.filter((e) => e.kind === "resource").map((e) => [e.t, e.from, e.to, e.amount, e.stacks]);
    const extra = (out: FightOut) => out.events.filter((e) => e.kind === "boon" && /extra turn/.test(e.text ?? "")).map((e) => [e.t, e.from]);
    // The extra-turn sentence is missing. Stated: 160% SPD (a turn every 62.5), 6 points a turn. ASSUMED: the turn at 16.
    //  62.5: Rain 50% × 0.5 × 2.2 × 100 = 55. Then 6.
    // 125:   Rain 55. Then 12.
    // 187.5: Rain 55. Then 18, which is 16 or more: the extra turn. Dew uses up all 18: 18 × 12% × 1.1 × 100 = 237.6 on
    //        the primary target and 18 × 6% × 1.1 × 100 = 118.8 on each other enemy. Then 6.
    // Until this version the page had no extra turn at all, and Dew was a move of every turn: it took the 6 points of
    // the turn before on each ordinary turn after the first.
    const noNeed = play([everIn(`${TALENT.stated} ${TALENT.gain}`)], wall(3), { limit: 190 });
    expect(summonsOf(noNeed)).toEqual([["a1", "Evey", "a0", "memosprite", 160]]);
    expect(hits(noNeed, "a1")).toEqual([[62.5, "e0", 55], [125, "e0", 55], [187.5, "e0", 55], [187.5, "e0", 237.6], [187.5, "e1", 118.8], [187.5, "e2", 118.8]]);
    expect(points(noNeed)).toEqual([[62.5, "a1", "a0", 6, 6], [125, "a1", "a0", 6, 12], [187.5, "a1", "a0", 6, 18], [187.5, "a1", "a0", -18, 0], [187.5, "a1", "a0", 6, 6]]);
    expect(extra(noNeed)).toEqual([[187.5, "a1"]]);
    expect(noNeed.events.filter((e) => e.kind === "hit" && e.effect === "a1:helper:Dew").every((e) => e.t === 187.5)).toBe(true);
    // The SPD and both resource sentences are missing (the Max HP share is stated): 200% SPD, 8 points, the turn at 16.
    // That is the offline roster's Evey, hit for hit: a turn every 50, and from 100 on an extra turn that uses up 16.
    // Until this version she acted at her owner's SPD (the first turn at 100) and never held a point.
    const expected = [
      [50, "e0", 55],
      [100, "e0", 55], [100, "e0", 211.2], [100, "e1", 105.6], [100, "e2", 105.6], [100, "e3", 105.6],
      [150, "e0", 55], [150, "e0", 211.2], [150, "e1", 105.6], [150, "e2", 105.6], [150, "e3", 105.6],
    ];
    const ledger = [[50, "a1", "a0", 8, 8], [100, "a1", "a0", 8, 16], [100, "a1", "a0", -16, 0], [100, "a1", "a0", 8, 8], [150, "a1", "a0", 8, 16], [150, "a1", "a0", -16, 0], [150, "a1", "a0", 8, 8]];
    for (const talent of [TALENT.hpOnly, TALENT.bare]) {
      const out = play([everIn(talent)], wall(4), { limit: 160 });
      expect(summonsOf(out), talent).toEqual([["a1", "Evey", "a0", "memosprite", 200]]);
      expect(hits(out, "a1"), talent).toEqual(expected);
      expect(points(out), talent).toEqual(ledger);
      expect(extra(out), talent).toEqual([[100, "a1"], [150, "a1"]]);
      // Her unit has half her owner's Max HP, stated or ASSUMED.
      expect(out.units!.find((u) => u.id === "a1")!.maxHp).toBe(5e5);
    }
    // Only the SPD is missing: 200%, with the page's 6 points and its extra turn at 24, which 150 Action Value do not reach.
    const noSpd = play([everIn(`${TALENT.hpOnly} ${TALENT.gain} ${TALENT.need}`)], wall(2), { limit: 160 });
    expect(hits(noSpd, "a1")).toEqual([[50, "e0", 55], [100, "e0", 55], [150, "e0", 55]]);
    expect(points(noSpd)).toEqual([[50, "a1", "a0", 6, 6], [100, "a1", "a0", 6, 12], [150, "a1", "a0", 6, 18]]);
    expect(extra(noSpd)).toEqual([]);
    // The same bare page under another owner's name: none of the values. Her memosprite acts at its owner's SPD, holds
    // no points and takes no extra turn, and its Max HP hits stand on its owner's whole Max HP (no share is stated).
    const other = play([everIn(TALENT.bare, "Eve")], wall(2), { limit: 160 });
    expect(summonsOf(other)).toEqual([["a1", "Evey", "a0", "memosprite", 100]]);
    expect(hits(other, "a1")).toEqual([[100, "e0", r2(0.5 * HP * 100)]]);
    expect(points(other)).toEqual([]);
    expect(extra(other)).toEqual([]);
  });

  it("Evey on a page that lost the sentence summoning her: half her owner's Max HP and 200% SPD (ASSUMED), the page's 8 points and its extra turn at 24, and no ally's action advanced", () => {
    const friend = fa("Friend", 10, 0, { cost: 1, stars: 1, place: "off", ...sized({}) });
    const out = play([everIn(TALENT.unsummoned), friend], wall(4), { limit: 160 });
    // One memosprite, named, at 200% of Evernight's 100 SPD, with half of her 1e6 Max HP. Before: "Memosprite", 100 SPD, Max HP 1.
    expect(summonsOf(out)).toEqual([["a2", "Evey", "a0", "memosprite", 200]]);
    expect(out.units!.find((u) => u.id === "a2")!.maxHp).toBe(5e5);
    // Evey every 50. Rain: 50% of her Max HP = 0.5 × 0.5 × 2.2 × 100 = 55. She holds 8, 16, then 24 at 150: the page's
    // own threshold, so the extra turn comes at 150 and not at 100 (the supplied 16 is for a page without the sentence).
    // Dew uses up 24: 24 × 12% × 0.5 × 2.2 × 100 = 316.8 on the primary target, 24 × 6% × 1.1 × 100 = 158.4 on each other.
    expect(hits(out, "a2")).toEqual([
      [50, "e0", 55], [100, "e0", 55],
      [150, "e0", 55], [150, "e0", 316.8], [150, "e1", 158.4], [150, "e2", 158.4], [150, "e3", 158.4],
    ]);
    expect(out.events.filter((e) => e.kind === "resource").map((e) => [e.t, e.from, e.to, e.amount, e.stacks])).toEqual([
      [50, "a2", "a0", 8, 8], [100, "a2", "a0", 8, 16], [150, "a2", "a0", 8, 24], [150, "a2", "a0", -24, 0], [150, "a2", "a0", 8, 8]]);
    expect(out.events.filter((e) => e.kind === "boon" && /extra turn/.test(e.text ?? "")).map((e) => [e.t, e.from])).toEqual([[150, "a2"]]);
    // Evernight and her neighbour each act once, at 100: the extra turn is Evey's, and nobody else's action comes sooner.
    expect(out.turns!.filter((x) => x.id === "a0" || x.id === "a1").map((x) => [x.id, x.t])).toEqual([["a0", 100], ["a1", 100]]);
    expect(out.events.some((e) => e.kind === "boon" && /advances/.test(e.text ?? ""))).toBe(false);
    expect(everIn(TALENT.unsummoned).profile!.advance).toBeUndefined();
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

  it("the healing tally's attack takes the Summon Bond's multiplier on its damage only, and ends a Shutdown and Stalled on Repeat like any attack", () => {
    // The fight of the test above: Front is hit for 1000 twice before each of the healer's turns from the second on,
    // and is healed for the 2000 that are missing each time. Without anything: 400 to each enemy at 125, 600 at 187.5.
    const hurt = (extra: Partial<FighterIn> = {}, more: Partial<FightIn> = {}) => play([fa("Front", 10, 0, { maxHp: 50000 }), syn("Sky Medic", 1, "off", 100, extra)], wall(2, { atk: 1000, spd: 150 }), more);
    const said = (out: FightOut) => out.events.filter((e) => e.from === "a2" && e.text).map((e) => e.text);
    // Summon Power: ×1.25 on the damage (500 and 750). The tally (2000, then 1000 + 2000) and its half-clearing are
    // the healing's own and do not move. The first stage 2 version dealt 400 and 600 with the Bond too.
    const bond = hurt({ summons: { base: 0, mult: 1.25 } });
    expect(hits(bond, "a2")).toEqual([[125, "e0", 500], [125, "e1", 500], [187.5, "e0", 750], [187.5, "e1", 750]]);
    expect(said(bond)).toEqual(["Little Cloud: 20% of the healing tally (2000)", "Little Cloud: 20% of the healing tally (3000)"]);
    expect(bond.events.filter((e) => e.kind === "heal").map((e) => [e.t, e.amount])).toEqual([[125, 2000], [187.5, 2000]]);
    // Frontend Shutdown: its first attack deals 1 to each enemy, and that attack ends the Shutdown. The tally is
    // halved all the same (the attack was made), so the next one is 20% of 1000 + 2000. Before the fix every attack
    // of the fight dealt 1.
    const shut = hurt({}, { affixes: ["Frontend Shutdown"] });
    expect(hits(shut, "a2")).toEqual([[125, "e0", 1], [125, "e1", 1], [187.5, "e0", 600], [187.5, "e1", 600]]);
    // Stalled on Repeat: the seventh enemy action is at 266.67 (two enemies, every 66.67). The next attack of each
    // ally deals 1: for Little Cloud the one at 312.5. The one after it, at 375, is whole again.
    // Each enemy's third action (at 200) is its area attack at 60%: Front loses 600 + 600 there, and 2000 otherwise.
    //  125: 2000 → 400, tally 1000.   187.5: 3000 → 600, tally 1500.   250: 1500 + 1200 = 2700 → 540, tally 1350.
    //  312.5: 1350 + 2000 = 3350, stalled → 1 each, tally 1675 (halved: the attack was made).
    //  375: 1675 + 2000 = 3675 → 735. Before the fix the flag was never cleared and this one dealt 1 too.
    const stalled = hurt({}, { affixes: ["Stalled on Repeat"], limit: 380 });
    expect(stalled.events.filter((e) => /Stalled on Repeat/.test(e.text ?? "")).map((e) => r2(e.t))).toEqual([266.67]);
    expect(stalled.events.filter((e) => e.kind === "heal").map((e) => [e.t, e.amount])).toEqual([[125, 2000], [187.5, 2000], [250, 1200], [312.5, 2000], [375, 2000]]);
    expect(hits(stalled, "a2")).toEqual([
      [125, "e0", 400], [125, "e1", 400], [187.5, "e0", 600], [187.5, "e1", 600], [250, "e0", 540], [250, "e1", 540],
      [312.5, "e0", 1], [312.5, "e1", 1], [375, "e0", 735], [375, "e1", 735]]);
  });

  it("Evey's Max HP is half her owner's, and her hits sized from Max HP follow it whatever her owner's ATK hit is", () => {
    // Evernight costs 1: 1000 Max HP with no HP Amplification (ENGINE_ASSUMED.allyHp), which is what her hit is sized
    // with when the input says nothing else. Evey acts at 50 (200% SPD): 50% of her Max HP.
    const evernight = (maxHp: number, hit: number, summons?: FighterIn["summons"]) => {
      const out = play([fa("Front", 10, 0, { maxHp: 1e6 }), fa("Evernight", hit, 0, { cost: 1, stars: 1, place: "off", maxHp, profile: profileFor(STAGE2_PACK, "Evernight", 1, "off", 1), ...(summons && { summons }) })], wall(1), { limit: 60 });
      return { evey: out.units!.find((u) => u.name === "Evey")!.maxHp, first: hits(out, "a2")[0] };
    };
    // 0.5 × 0.5 × 2.2 × 100 = 55 at 1000 Max HP. Twice the Max HP with the same hit: twice the damage, and Evey has
    // 1000 Max HP instead of 500. The first stage 2 version gave Evey 1 Max HP and dealt 55 in both fights.
    expect(evernight(1000, 100)).toEqual({ evey: 500, first: [50, "e0", 55] });
    expect(evernight(2000, 100)).toEqual({ evey: 1000, first: [50, "e0", 110] });
    // The owner's ATK hit is the other factor, on its own: twice the hit at the same Max HP is also twice the damage.
    expect(evernight(1000, 200)).toEqual({ evey: 500, first: [50, "e0", 110] });
    expect(evernight(2000, 200)).toEqual({ evey: 1000, first: [50, "e0", 220] });
    expect(evernight(500, 100)).toEqual({ evey: 250, first: [50, "e0", 27.5] });
    // An input that says which Max HP the hit is sized with (the assembler does): only what is above it counts.
    expect(evernight(2000, 100, { base: 0, mult: 1, hp: 2000 })).toEqual({ evey: 1000, first: [50, "e0", 55] });
    expect(evernight(2600, 100, { base: 0, mult: 1, hp: 2000 })).toEqual({ evey: 1300, first: [50, "e0", 71.5] });
    // A summon's hit sized from ATK does not move with Max HP: Pip's 240% at 83.33 (120 SPD).
    const pip = (maxHp: number) => hits(play([fa("Pet Keeper", 100, 0, { cost: 3, stars: 1, place: "off", maxHp, profile: prof("Pet Keeper", 1, "off") })], wall(1), { limit: 90 }), "a1");
    expect(pip(1400)).toEqual([[83.33, "e0", 240]]);
    expect(pip(2800)).toEqual(pip(1400));
  });

  it("a summon that disappears when its owner is knocked down takes no further turn, and is not summoned again after the revive", () => {
    // Bolt-Lord (120 SPD) acts at 83.33 and would act at 166.67. The Brute hits for 600 at 100 and 200.
    const fight = (maxHp: number) => play([syn("Bolt General", 1, "on", 100, { maxHp })], [fe("Brute", 1e9, { atk: 600, spd: 100, boss: true })], { limit: 200 });
    const stands = fight(1e6);
    expect(stands.turns!.filter((x) => x.id === "a1").map((x) => r2(x.t))).toEqual([83.33, 166.67]);
    expect(stands.events.some((e) => e.kind === "dismiss")).toBe(false);
    // 500 Max HP: the hit at 100 is a killing blow. Bolt-Lord disappears with it, before the revive.
    const out = fight(500);
    expect(out.events.filter((e) => ["fall", "dismiss", "revive"].includes(e.kind)).map((e) => [e.t, e.kind, e.from, e.to, e.kind === "dismiss" ? e.text : undefined])).toEqual([
      [100, "fall", undefined, "a0", undefined], [100, "dismiss", "a0", "a1", "Bolt-Lord disappears: Bolt General was knocked down"], [100, "revive", undefined, "a0", undefined]]);
    // Its one action, before the fall: three hits of 120%. Nothing of it after 100: no turn, no hit, no event.
    expect(hits(out, "a1")).toEqual([[83.33, "e0", 120], [83.33, "e0", 120], [83.33, "e0", 120]]);
    expect(out.turns!.filter((x) => x.id === "a1").map((x) => r2(x.t))).toEqual([83.33]);
    expect(out.events.filter((e) => e.from === "a1" && e.t > 100)).toEqual([]);
    // The owner is back at full HP and goes on alone: no second "summon" event (the page summons it when entering combat).
    expect(out.events.filter((e) => e.kind === "summon").map((e) => e.t)).toEqual([0]);
    expect(hits(out, "a0").map((h) => h[0])).toEqual([83.33, 183.33]);
    expect(prof("Bolt General", 1, "on").summons![0]).toMatchObject({ leaves: "owner-down", needsOwner: true });
    // A page that does not say so keeps its summon through the fall (Thunder-Lord of Storm General).
    const general = play([syn("Storm General", 1, "on", 100, { maxHp: 500 })], [fe("Brute", 1e9, { atk: 600, spd: 100, boss: true })], { limit: 200 });
    expect(general.falls).toBe(1);
    expect(general.turns!.filter((x) => x.id === "a1").map((x) => r2(x.t))).toEqual([83.33, 166.67]);
  });

  it("a summon that cannot act while its owner cannot lets its turn pass while its owner is Frozen", () => {
    // Overheat Protection freezes an On-Field character who acts twice in a row when the draw is under 24%. The
    // General acts at 40 and 80 (250 SPD) before anyone else: the first draw (0) freezes him, later ones (0.5) do not.
    let draws = 0;
    const out = simulateFight({
      allies: [syn("Bolt General", 1, "on", 100, { spd: 1.5 })], enemies: [fe("Wall", 1e9, { atk: 0, spd: 20, boss: true })],
      limit: 170, reviveCost: 15, boss: false, flat: true, affixes: ["Overheat Protection"],
    }, () => (draws++ === 0 ? 0 : 0.5));
    // 83.33: Bolt-Lord's turn passes. 120: the General's Frozen turn passes. 160: he acts. 166.67: Bolt-Lord acts.
    expect(out.events.filter((e) => e.kind === "boon" && /Frozen|cannot act/.test(e.text ?? "")).map((e) => [r2(e.t), e.text])).toEqual([
      [83.33, "Bolt-Lord cannot act: Bolt General is unable to take action"], [120, "Bolt General is Frozen"]]);
    expect(hits(out, "a1").map((h) => h[0])).toEqual([166.67, 166.67, 166.67]);
    expect(hits(out, "a0").map((h) => h[0])).toEqual([40, 80, 160]);
  });

  it("a summon's action advances its owner's action by the stated share, and nobody else's", () => {
    // Bolt General (100 SPD) with Bolt-Lord (120 SPD: 83.33, 166.67, 250), beside a Partner at 80 SPD (125, 250).
    const out = play([syn("Bolt General", 1, "on", 100), fa("Partner", 100, -0.2, { maxHp: 1e6 })], wall(1), { limit: 260 });
    // 83.33: the General's turn was due at 100; 50% of his 100 would make it 50, which is past: he acts now. Then 183.33.
    // 166.67: 183.33 − 50 = 133.33 is past: now. Then 266.67.   250: 266.67 − 50 = 216.67 is past: now.
    expect(out.turns!.filter((x) => x.id === "a0").map((x) => r2(x.t))).toEqual([83.33, 166.67, 250]);
    expect(out.events.filter((e) => e.kind === "boon").map((e) => [r2(e.t), e.from, e.to, e.text])).toEqual([
      [83.33, "a2", "a0", "Bolt-Lord advances Bolt General's action by 50%"], [166.67, "a2", "a0", "Bolt-Lord advances Bolt General's action by 50%"], [250, "a2", "a0", "Bolt-Lord advances Bolt General's action by 50%"]]);
    // The Partner's turns are where their own SPD puts them. Stage 1 read the sentence as an advance for the
    // hardest-hitting other ally on each of the General's own turns (17.5% of a turn: 125 would have become 103.13).
    expect(out.turns!.filter((x) => x.id === "a1").map((x) => x.t)).toEqual([125, 250]);
    expect(prof("Bolt General", 1, "on").advance).toBeUndefined();
    expect(kitEffect(page("Bolt General"), "Bolt General", 1, "on", 4).profile.advance).toBeUndefined();
    // An advance that would not reach the present moment moves the turn by exactly the share: a slow General
    // (50 SPD, a turn every 200) due at 200 is due at 100 after Bolt-Lord's first action.
    const slow = play([syn("Bolt General", 1, "on", 100, { spd: -0.5 })], wall(1), { limit: 110 });
    expect(slow.turns!.map((x) => [x.id, r2(x.t)])).toEqual([["a1", 83.33], ["a0", 100]]);
    expect(profileSummary(prof("Bolt General", 1, "on")).join(" · ")).toContain("after it attacks: its owner's action advances by 50%");
  });
});

describe("arrival, absence and Caught in Recollection", () => {
  const recollection = { affixes: ["Caught in Recollection"] };

  it("a memosprite that comes with its owner's first move is charged when it arrives, and one that only acts in a state the fight does not keep never acts", () => {
    const out = play([syn("Choir Lead", 1, "off", 100)], wall(2), { ...recollection, limit: 220 });
    expect(summonsOf(out)).toEqual([["a1", "Summer Chorus", "a0", "memosprite", 288]]);
    // The owner acts at 160% SPD: 62.5 is their first move, and the moment the memosprite arrives.
    expect(out.events.slice(0, 2).map((e) => [e.t, e.kind, e.from, e.to, e.text])).toEqual([
      [62.5, "summon", "a0", "a1", "Choir Lead summons Summer Chorus"], [62.5, "boon", undefined, "a1", "Caught in Recollection: −5 Action Value"]]);
    expect(out.penalties).toEqual([{ t: 62.5, cause: "Caught in Recollection", amount: 5, actor: "a1" }]);
    // "Fever" starts when all three copies are on the field, and Tenor and Bass need 6 and 12 "Vibes", which the
    // fight does not keep: the state never starts, the group is never on the Action Order and its skill is never
    // used. The first stage 2 version had it deal 308 to each enemy at 97.22 and on every second turn after that.
    expect(out.turns!.filter((x) => x.id === "a1")).toEqual([]);
    expect(hits(out, "a1")).toEqual([]);
    expect(out.events.filter((e) => e.from === "a1")).toEqual([]);
    expect(out.dealt[1]).toBe(0);
    expect(out.effects!.filter((x) => x.owner === "a1" && x.path === "helper")).toEqual([]);
    // Its owner is not held back: a plain attack of 100 on each of their own turns.
    expect(hits(out, "a0")).toEqual([[62.5, "e0", 100], [125, "e0", 100], [187.5, "e0", 100]]);
    // One unit for the group: the copies that need 6 and 12 "Vibes" are not units and are not charged.
    expect(out.units!.filter((u) => u.side === "ally").map((u) => [u.name, u.maxHp])).toEqual([["Choir Lead", 1e6], ["Summer Chorus", 7e5]]);
    expect(out.end).toBe(215);
  });

  it("a memosprite that a Skill and an Ultimate both summon arrives with whichever is used first, once", () => {
    // A charged Ultimate: the Medic's first turn (62.5, at 160% SPD) opens with it, and its row summons Little Mist.
    const charged = (more: Partial<FightIn> = {}) => play([syn("Dawn Medic", 1, "off", 100, { energy: 100 })], [fe("Target", 250, { atk: 0, spd: 50 })], more);
    expect(prof("Dawn Medic", 1, "off").summons!.map((s) => [s.name, s.arrives, s.also])).toEqual([["Little Mist", "owner-move", ["owner-ultimate"]]]);
    const out = charged();
    // The Ultimate brings it in before its own hit (300 on a target of 250: the fight is won by it).
    expect(out.events.map((e) => [e.t, e.kind, e.from, e.to])).toEqual([
      [62.5, "ultimate", "a0", undefined], [62.5, "summon", "a0", "a1"], [62.5, "hit", "a0", "e0"], [62.5, "kill", undefined, "e0"], [62.5, "end", undefined, undefined]]);
    // Caught in Recollection with a countdown of 65: the arrival costs 5 at 62.5 and uses the countdown up before the
    // Ultimate deals anything. The first stage 2 version kept only the Skill as the occasion, so the Ultimate won the
    // fight before the memosprite arrived and the penalty was never charged.
    const caught = charged({ ...recollection, limit: 65 });
    expect(caught.penalties).toEqual([{ t: 62.5, cause: "Caught in Recollection", amount: 5, actor: "a1" }]);
    expect([caught.won, caught.dealt, caught.avLeft]).toEqual([false, [0, 0], 0]);
    expect(caught.events.filter((e) => e.kind === "hit")).toEqual([]);
    // Without a charged Ultimate the Skill is first. The Ultimate that follows later summons nothing again.
    const later = play([syn("Dawn Medic", 1, "off", 100)], wall(1), { ...recollection, limit: 400 });
    expect(later.events.filter((e) => e.kind === "summon").map((e) => [e.t, e.from, e.to])).toEqual([[62.5, "a0", "a1"]]);
    expect(later.events.filter((e) => e.kind === "ultimate").length).toBeGreaterThan(0);
    expect(later.penalties).toEqual([{ t: 62.5, cause: "Caught in Recollection", amount: 5, actor: "a1" }]);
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
  /** `pages`: further invented pages, or another page under a name (a member of the Summon Bond when `members` names it). */
  const pack = (bonds: ("Summon" | "Ingenious Artificer")[], members = names, pages: Record<string, CwCharInfo> = {}): CwPack => ({
    ...P47,
    characters: [...P47.characters, ...names.map((n) => ({ name: n, cost: page(n).cost })), ...Object.entries(pages).map(([name, c]) => ({ name, cost: c.cost }))],
    bonds: [...P47.bonds,
      ...(bonds.includes("Summon") ? [{ name: "Summon", category: "School" as const, summary: "", members, levels: [{ count: 1, tier: "bronze" as const, effect: '2 point(s) of "Summon Power."' }] }] : []),
      ...(bonds.includes("Ingenious Artificer") ? [{ name: "Ingenious Artificer", category: "School" as const, summary: "", members: ["Mech Ward"], levels: [{ count: 1, tier: "bronze" as const, effect: "x" }] }] : [])],
    info: { ...P47.info, ...Object.fromEntries([...names.map((n) => [n, page(n)] as const), ...Object.entries(pages)].map(([n, c]) => [n, { ...c, field: "both" as const, onField: [100, 160, 220], offField: [100, 160, 220], hp: [1000, 1500, 2000] }])) },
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

  it("Strength in Numbers: +15% always, and +25% in the fight only while On-Field characters and arrived memosprites are more than 8", () => {
    const rule = { strategies: [{ name: "Strength in Numbers", rarity: "Silver" as const, effect: "", planes: [1] }] };
    const both = pack(["Summon", "Ingenious Artificer"]);
    // "Increases the ally squad's On/Off-Field Strength by 15%. During Combat, when the sum of the ally squad's
    // on-field characters and memosprites exceeds 8, increases the squad's On/Off-Field Strength by 25%."
    // The squad's stats hold the 15%. The 25% is the fight's to give (FightIn.strengthInNumbers).
    const seven = teamPower(board(["Storm General", "Mist Warden", "Mech Ward"], ["Pet Keeper"], rule), both);
    expect(seven.summons.map((m) => m.name)).toEqual(["Svarog", "Thunder-Lord", "Ember", "Pip"]);
    expect(seven.rules!.squad.str).toBeCloseTo(0.15, 12);
    expect(seven.rules!.strengthInNumbers).toEqual({ over: 8, strength: 0.25 });
    // Four On-Field characters and five summons, none of them a memosprite: the sum is 4. 2.0.1 counted every summon
    // (and the Summon Bond's generic helpers twice), and the first stage 2 version still counted these five: 4 + 5 = 9
    // and +40% before the fight began. This test expected that +40%; it is corrected here.
    const s9 = board(["Storm General", "Mist Warden", "Mech Ward", "Flare Captain"], ["Pet Keeper"], rule);
    const nine = teamPower(s9, both);
    expect(nine.summons.map((m) => m.name)).toEqual(["Svarog", "Thunder-Lord", "Ember", "Blazer", "Pip"]);
    expect(nine.rules!.squad.str).toBeCloseTo(0.15, 12);
    const input = buildFight(s9, both, nine, "Combat", () => 0.5).input;
    expect(input.strengthInNumbers).toEqual({ over: 8, strength: 0.25 });
    const fought = simulateFight(input, createRng("squad"));
    expect(fought.units!.filter((u) => u.side === "ally" && u.summon).map((u) => u.name)).toEqual(["Svarog", "Thunder-Lord", "Ember", "Blazer", "Pip"]);
    expect(fought.units!.some((u) => u.summon?.kind === "memosprite")).toBe(false);
    expect(fought.events.some((e) => /Strength in Numbers/.test(e.text ?? ""))).toBe(false);
    // A kit whose every named copy needs a count the fight does not keep adds no summon.
    const gated = pack([]);
    gated.characters.push({ name: "Choir Lead", cost: 2 });
    gated.info = { ...gated.info, "Choir Lead": { ...page("Choir Lead"), onField: [100, 160, 220], offField: [100, 160, 220], hp: [1000, 1500, 2000] } };
    expect(teamPower(board(["Choir Lead"], [], rule), gated).summons).toEqual([]);
  });

  it("Strength in Numbers counts a memosprite from the moment it arrives, and neither an Off-Field character nor an ordinary summon", () => {
    // Six On-Field characters with +25% Strength of their own before the fight (1.25), so that +25% more is ×1.2 on
    // their hits. The first acts at 50 and 100; the others at 100. Three Off-Field owners behind them.
    const line = () => Array.from({ length: 6 }, (_, i) => fa(`Line ${i}`, 100, i ? 0 : 1, { maxHp: 1e6, initial: { strength: 1.25, dmg: 0 } }));
    const crowd = { strengthInNumbers: { over: 8, strength: 0.25 }, limit: 110 };
    const boons = (out: FightOut) => out.events.filter((e) => /Strength in Numbers/.test(e.text ?? "")).map((e) => [e.t, e.text]);
    // Shade is there from the start: 6 + 1 = 7. Little Cloud arrives with Sky Medic's first move at 62.5: 8, which is
    // not more than 8. Little Mist arrives with Dawn Medic's first move, also at 62.5: 9.
    const out = play([...line(), syn("Dusk Maiden", 1, "off", 100), syn("Sky Medic", 1, "off", 100), syn("Dawn Medic", 1, "off", 100)], wall(1), crowd);
    expect(out.events.filter((e) => e.kind === "summon").map((e) => [e.t, out.units!.find((u) => u.id === e.to)!.name])).toEqual([[0, "Shade"], [62.5, "Little Cloud"], [62.5, "Little Mist"]]);
    expect(boons(out)).toEqual([[62.5, "Strength in Numbers: 9 on-field characters and memosprites, +25% Strength"]]);
    // 50: before the ninth arrives, 100. From 62.5 on: 100 × (1 + 0.25 / 1.25) = 120.
    expect(hits(out, "a0")).toEqual([[50, "e0", 100], [100, "e0", 120]]);
    expect(hits(out, "a1")).toEqual([[100, "e0", 120]]);
    // Without the Strategy the same fight gives nothing.
    const plain = play([...line(), syn("Dusk Maiden", 1, "off", 100), syn("Sky Medic", 1, "off", 100), syn("Dawn Medic", 1, "off", 100)], wall(1), { limit: 110 });
    expect(hits(plain, "a0")).toEqual([[50, "e0", 100], [100, "e0", 100]]);
    // Two memosprites and Pip, a summon that is no memosprite: 6 + 2 = 8 with nine characters and three summoned
    // units in the fight. Not more than 8: nothing. The first stage 2 version counted Pip, before the fight began.
    const pip = play([...line(), syn("Dusk Maiden", 1, "off", 100), syn("Sky Medic", 1, "off", 100), syn("Pet Keeper", 1, "off", 100)], wall(1), crowd);
    expect(pip.units!.filter((u) => u.summon).map((u) => [u.name, u.summon!.kind])).toEqual([["Shade", "memosprite"], ["Little Cloud", "memosprite"], ["Pip", "summon"]]);
    expect(boons(pip)).toEqual([]);
    expect(hits(pip, "a0")).toEqual([[50, "e0", 100], [100, "e0", 100]]);
    // Nine on the field from the start (seven characters, Shade, and two more arriving at 62.5 make ten): the count
    // is taken when the fight starts as well, and said once.
    const early = play([...line(), fa("Line 6", 100, 0, { maxHp: 1e6 }), fa("Line 7", 100, 0, { maxHp: 1e6 }), syn("Dusk Maiden", 1, "off", 100), syn("Sky Medic", 1, "off", 100)], wall(1), crowd);
    expect(boons(early)).toEqual([[0, "Strength in Numbers: 9 on-field characters and memosprites, +25% Strength"]]);
    expect(hits(early, "a0")).toEqual([[50, "e0", 120], [100, "e0", 120]]);
  });

  it("Twin Dragons' Call: Dan Heng • Permansor Terrae fights with his own rows, Souldragon is his summon, and the Counter is Imbibitor Lunae's alone", () => {
    const DHIL = "Dan Heng • Imbibitor Lunae", PT = "Dan Heng • Permansor Terrae";
    const twins: CwPack = {
      ...P47, info: { ...P47.info, [DHIL]: { ...TWIN_DRAGONS, hp: [1000, 1500, 2000] } },
      bonds: [...P47.bonds, { name: "Twin Dragons' Call", members: [DHIL], category: "Faction", summary: "", levels: [{ count: 1, tier: "bronze", effect: "" }] }],
    };
    const { squad, input } = assemble(board([DHIL], []), twins);
    expect(squad.summons.map((m) => [m.name, m.bond])).toEqual([[PT, "Twin Dragons' Call"]]);
    const [lunae, terrae] = input.allies;
    expect(input.allies.map((a) => [a.name, a.place])).toEqual([[DHIL, "on"], [PT, "off"]]);
    // The page's first group is Imbibitor Lunae's: his Basic ATK and the 7-hit Counter after 5 attacks.
    expect(raw(lunae.profile!.moves!.counter)).toEqual([[6.4, "one", 7], [2.4, "others", 4]]);
    expect(lunae.profile!.summons).toBeUndefined();
    // The second is Permansor Terrae's: his Skill's 160% SPD, no Counter of any kind, and Souldragon. Until this
    // version he was given the page as it stood and read its first group: the same Counter, and no Souldragon.
    expect(terrae.profile!.spdMult).toBe(1.6);
    expect(terrae.profile!.counter).toBeUndefined();
    expect(terrae.profile!.moves?.counter).toBeUndefined();
    expect((terrae.profile!.abilities ?? []).some((a) => a.path === "counter")).toBe(false);
    expect(terrae.profile!.summons!.map((d) => [d.name, d.kind, d.arrives, d.spd, d.abilities.map((a) => [a.trigger.on, a.trigger.scope])])).toEqual([
      ["Souldragon", "summon", "owner-move", { points: 220 }, [["own-turn", "self"]]]]);
    // The assembled allies against two walls: a Brute that attacks every 25 (the only On-Field character is Imbibitor
    // Lunae: attacks at 25, 50, 75, 100 and 125) and one that never does.
    const out = simulateFight({ ...input, enemies: [fe("Brute", 1e12, { atk: 1, spd: 400, boss: true }), fe("Other", 1e12, { atk: 0, spd: 10, boss: true })], flat: true, limit: 200, affixes: [] }, createRng("twins"));
    expect(out.units!.filter((u) => u.side === "ally").map((u) => [u.id, u.name, u.summon?.owner, u.summon?.kind, u.summon?.spd])).toEqual([
      ["a0", DHIL, undefined, undefined, undefined], ["a1", PT, undefined, undefined, undefined], ["a2", "Souldragon", "a1", "summon", 220]]);
    // One Counter, Imbibitor Lunae's, with the fifth attack: 7 hits on the attacker, 4 on the other enemy.
    expect(out.events.filter((e) => e.kind === "counter").map((e) => [e.t, e.from, e.to, e.text])).toEqual([[125, "a0", "e0", `${DHIL} answers Brute after 5 attacks`]]);
    const lunaeHits = hits(out, "a0"), per = r2(lunae.hit * 6.4 / 7), others = r2(lunae.hit * 2.4 / 4);
    expect(lunaeHits.filter((h) => h[0] === 125)).toEqual([
      [125, "e0", per], [125, "e0", per], [125, "e0", per], [125, "e0", per], [125, "e1", others], [125, "e0", per], [125, "e1", others], [125, "e0", per], [125, "e1", others], [125, "e0", per], [125, "e1", others]]);
    // Permansor Terrae acts at 160% SPD (62.5, 125, 187.5) with one hit a turn and answers nothing.
    expect(hits(out, "a1").map((h) => [h[0], h[1]])).toEqual([[62.5, "e0"], [125, "e0"], [187.5, "e0"]]);
    // Souldragon arrives with his first move (the Skill that designates the Bondmate) and acts every 10000 / 220 from
    // there: 100% of his ATK to every enemy. The Additional DMG sized from the Bondmate's ATK is NOT PLAYED.
    expect(out.events.filter((e) => e.kind === "summon").map((e) => [e.t, e.from, e.to])).toEqual([[62.5, "a1", "a2"]]);
    expect(out.turns!.filter((x) => x.id === "a2").map((x) => r2(x.t))).toEqual([107.95, 153.41, 198.86]);
    const dragon = r2(terrae.hit);
    expect(hits(out, "a2")).toEqual([[107.95, "e0", dragon], [107.95, "e1", dragon], [153.41, "e0", dragon], [153.41, "e1", dragon], [198.86, "e0", dragon], [198.86, "e1", dragon]]);
    // A page without a group in his name gives him no rows: the typical moves, and still no Counter of his neighbour's.
    const flat: CwPack = { ...twins, info: { ...twins.info, [DHIL]: { ...twins.info![DHIL], abilities: [twins.info![DHIL].abilities![0]] } } };
    const alone = assemble(board([DHIL], []), flat).input.allies[1];
    expect(alone.name).toBe(PT);
    expect(alone.profile?.moves?.counter).toBeUndefined();
    expect(alone.profile?.summons).toBeUndefined();
  });

  it("the coverage record lists Dan Heng • Permansor Terrae as the fight fields him, and keeps Souldragon's played hit apart from what needs a Bondmate", () => {
    const DHIL = "Dan Heng • Imbibitor Lunae", PT = "Dan Heng • Permansor Terrae";
    const twins: CwPack = {
      ...P47, info: { ...P47.info, [DHIL]: { ...TWIN_DRAGONS, hp: [1000, 1500, 2000] } },
      bonds: [...P47.bonds, { name: "Twin Dragons' Call", members: [DHIL], category: "Faction", summary: "", levels: [{ count: 1, tier: "bronze", effect: "" }] }],
    };
    // The pack's roster does not list him, and the record listed the roster alone: he fought and was reported nowhere.
    expect(twins.characters.some((c) => c.name === PT)).toBe(false);
    const record = coverageOf(twins);
    const listed = record.characters.filter((c) => c.owner === PT);
    expect(listed).toHaveLength(1);
    expect(listed[0].missing).toBeUndefined();
    expect(listed[0].via).toBe(`Not in the roster: "Twin Dragons' Call" summons him Off-Field while ${DHIL} fights. His rows are the ability group named after him on ${DHIL}'s page.`);
    // The same character, position, cost and summon as the assembled fight's second ally.
    const terrae = assemble(board([DHIL], []), twins).input.allies[1];
    expect(listed[0].cost).toBe(terrae.cost);
    expect(listed[0].views.map((v) => [v.owner, v.place, v.cost, v.summons])).toEqual([[terrae.name, terrae.place, terrae.cost, terrae.profile!.summons!.map((d) => d.name)]]);
    expect(terrae.profile!.summons!.map((d) => d.name)).toEqual(["Souldragon"]);
    // His sentences are the page's second group, in page order; Imbibitor Lunae's own view holds the first group only.
    const view = listed[0].views[0];
    const rows = view.sentences.map((s) => [s.ability, s.status, s.effects.map((e) => [e.status, e.claimId])]);
    expect(rows).toEqual([
      ["Omnibus", "description", [["description", undefined]]],
      ["Omnibus", "partial", [["partial", "turn-speed"]]],
      ["Omnibus", "not-played", [["not-played", undefined]]],
      ["Omnibus", "not-played", [["not-played", undefined]]],
      ["Forms Unfold", "partial", [["partial", "summon"]]],
      // "When Souldragon takes action, dispels 1 debuff": NOT PLAYED. The kit reader counts a dispel as a stat for the
      // squad, and the kit of a character a Bond summons is not part of the squad's sum (the test after this one).
      ["Forms Unfold", "not-played", [["not-played", undefined]]],
      ["Forms Unfold", "partial", [["partial", "summon-action"], ["not-played", undefined]]],
    ]);
    const lunae = record.characters.find((c) => c.owner === DHIL)!;
    expect(lunae.views.map((v) => [v.place, v.summons, [...new Set(v.sentences.map((s) => s.ability))]])).toEqual([["on", [], ["Leap", "Chorus"]]]);
    // Souldragon's own hit and the Bondmate's Additional DMG are two effects of one sentence, each with its amount and
    // the sentence's target. Only the first is dealt (the assembled fight above: 100% of his ATK to every enemy).
    const [own, mate] = view.sentences[6].effects;
    expect(own).toMatchObject({ status: "partial", claimId: "summon-action", amount: "100%/200%/400%", target: "all enemies" });
    expect(own.clause).toBe("Additionally, launches a Follow-Up ATK that deals Physical DMG equal to 100%/200%/400% of Terrae's ATK to all enemies.");
    expect(own.reason).toBe("Dealt by Souldragon itself, on its own turns; its owner deals none of it. This is the hit sized from its owner's ATK alone; the Additional DMG sized from the Bondmate's ATK is the sentence's other effect, NOT PLAYED.");
    expect(mate).toMatchObject({ status: "not-played", amount: "100.0%/200.0%/400.0%", target: "all enemies" });
    expect(mate.clause).toBe("1 instance of Additional DMG of the corresponding Type equal to 100.0%/200.0%/400.0% of the Bondmate's ATK to all enemies.");
    expect(mate.reason).toBe('The fight makes no ally the "Bondmate", so there is no ATK to size this Additional DMG from. The hit sized from the owner\'s ATK in the same sentence is a separate effect.');
    // The other Bondmate sentences: designating one, and their attacks advancing Souldragon.
    expect(view.sentences[2].effects[0].reason).toBe('The fight makes no ally the "Bondmate": nobody is designated, and the ATK the sentence gives them is not given.');
    expect(view.sentences[3].effects[0].reason).toBe('The fight makes no ally the "Bondmate", so no attack of theirs advances the summon\'s action. It acts at its stated SPD alone.');
    // Summoning Souldragon is played, with what is ASSUMED about it said: it arrives with the Skill, for nobody in particular.
    expect(view.sentences[4].effects[0].reason).toBe('Fielded once, as an actor of its own: it arrives with its owner\'s first turn move (ASSUMED: the first use of the row that designates the "Bondmate"; the fight designates nobody, so it is summoned for no ally in particular) and deals what the page lists for it that needs no Bondmate. It plays with the SPD this sentence states.');
    // The counts: his seven sentences are in the totals once, and nothing else moved.
    const without = coverageOf({ ...twins, characters: [...twins.characters, { name: PT, cost: 5 }], info: { ...twins.info, [PT]: { ...TWIN_DRAGONS, field: "off", abilities: [] } } });
    expect(without.characters.find((c) => c.owner === PT)).toMatchObject({ views: [{ sentences: [] }], missing: "MISSING · no ability rows." });
    const mine = { played: 0, partial: 3, "not-played": 3, description: 1 };
    expect(view.sentences[5].effects[0].reason).toBe("Debuffs on allies are not kept, so nothing is dispelled. For one of the squad's own fighters the kit reader counts a dispel as a small ASSUMED mitigation for the squad; the kit of a character a Bond summons is not part of that sum (fight/squad.ts), so nothing stands in for it here.");
    expect(record.sentences.filter((s) => s.owner === PT)).toHaveLength(7);
    expect(record.sentences.length - without.sentences.length).toBe(7);
    for (const k of ["played", "partial", "not-played", "description"] as const) expect(record.counts[k] - without.counts[k], k).toBe(mine[k]);
    expect(record.characters).toHaveLength(twins.characters.length + 1);
    // A page without a group in his name: he is still listed, with the reason he has no sentences. Without Imbibitor
    // Lunae in the roster nobody summons him, and a pack that lists him with a page of his own reads that page.
    const flat = coverageOf({ ...twins, info: { ...twins.info, [DHIL]: { ...twins.info![DHIL], abilities: [twins.info![DHIL].abilities![0]] } } });
    expect(flat.characters.find((c) => c.owner === PT)).toMatchObject({ cost: 5, missing: "MISSING · no ability group in his name on that page: he fights with the typical moves.", views: [{ place: "off", sentences: [] }] });
    expect(flat.sentences.some((s) => s.owner === PT)).toBe(false);
    expect(coverageOf({ ...twins, characters: twins.characters.filter((c) => c.name !== DHIL) }).characters.some((c) => c.owner === PT)).toBe(false);
    const own4: CwPack = { ...twins, characters: [...twins.characters, { name: PT, cost: 4 }], info: { ...twins.info, [PT]: { ...page("Pet Keeper"), field: "off" } } };
    const paged = coverageOf(own4).characters.filter((c) => c.owner === PT);
    expect(paged.map((c) => [c.cost, c.via, c.views.map((v) => v.summons)])).toEqual([[4, undefined, [["Pip"]]]]);
    // His three unplayed base stats are his source's figures: ASSUMED for him, VERIFIED for the character whose page states them.
    const wiki = coverageOf({ ...twins, source: "Honkai: Star Rail Wiki (Fandom)", schema: 6, info: { ...twins.info, [DHIL]: { ...twins.info![DHIL], healing: [10, 20, 30], shield: [5, 6, 7], baseDmgAmp: 25 } } });
    const healing = (owner: string) => wiki.stats.find((s) => s.owner === owner && s.key === "healing")!;
    expect(healing(DHIL)).toMatchObject({ value: 10, provenance: "VERIFIED", status: "not-played" });
    expect(healing(PT)).toMatchObject({ value: 10, provenance: "ASSUMED", status: "not-played", source: `Honkai: Star Rail Wiki (Fandom) · ${DHIL}'s page; none is stated for him` });
  });

  it("Permansor Terrae's Shield: his Skill's is the one the fight plays; how Shields stack, Souldragon's dispel and Souldragon's Shield change no fight and are NOT PLAYED", () => {
    const DHIL = "Dan Heng • Imbibitor Lunae", PT = "Dan Heng • Permansor Terrae";
    // His group with the sentences of the real page about Shields (names shortened as in the fixture), each of which
    // a variant can leave out.
    const SHIELD = ', and the ability provides all on-field allies with a Shield that can offset DMG equal to 44.0%/66.0%/88.0% of Terrae\'s ATK plus 600/900/1,200 for 3 turn(s)';
    const STACKS = " When repeatedly receiving Terrae's Shield, the Shield Effect stacks, but it will not exceed 300% of the Shield Effect provided by the current Skill.";
    const DISPEL = " dispels 1 debuff(s) from all on-field allies and";
    const DRAGON = " provides all on-field allies with a Shield that can offset DMG equal to 21.0%/31.5%/42.0% of Terrae's ATK plus 300/450/600 for 3 turn(s).";
    const CAP = ' The Shield Effect from Terrae and "Souldragon" can be stacked, up to 300% of the Shield Effect provided by Terrae\'s Skill.';
    const HIT = TWIN_DRAGONS.abilities![1].list[1].effect.replace(/^.*(?=Additionally, launches)/s, "");
    expect(HIT).toMatch(/^Additionally, launches a Follow-Up ATK /);
    const twins = (cut: string[] = []): CwPack => {
      const has = (x: string) => (cut.includes(x) ? "" : x);
      const [skill, talent] = TWIN_DRAGONS.abilities![1].list;
      const group = { group: PT, list: [
        { ...skill, effect: `Use during action. Terrae acts at 160/200/240% SPD.\nDesignates one on-field ally character as the "Bondmate"${has(SHIELD)}.${has(STACKS)}` },
        { ...talent, effect: `When an ally target becomes a "Bondmate," Terrae summons "Souldragon" with an initial SPD of 220/280/340 for them.\nWhen "Souldragon" takes action,${has(DISPEL)}${has(DRAGON) || " nothing else happens."}${has(CAP)} ${HIT}` },
      ] };
      return {
        ...P47, info: { ...P47.info, [DHIL]: { ...TWIN_DRAGONS, hp: [1000, 1500, 2000], abilities: [TWIN_DRAGONS.abilities![0], group] } },
        bonds: [...P47.bonds, { name: "Twin Dragons' Call", members: [DHIL], category: "Faction", summary: "", levels: [{ count: 1, tier: "bronze", effect: "" }] }],
      };
    };
    // The assembled fight against a Brute whose attacks the Shields take: the second ally is Permansor Terrae.
    const fight = (cut: string[] = []) => {
      const { input } = assemble(board([DHIL], []), twins(cut));
      const out = simulateFight({ ...input, enemies: [fe("Brute", 1e12, { atk: 50, spd: 400, boss: true }), fe("Other", 1e12, { atk: 0, spd: 10, boss: true })], flat: true, limit: 200, affixes: [] }, createRng("twins"));
      return { terrae: input.allies[1], input, out };
    };
    const full = fight();
    expect(full.terrae.name).toBe(PT);
    // What is played: the ASSUMED share of each ally's Max HP (KIT_ACTIONS.shield), given by Permansor Terrae himself
    // at the start and after every third action of his (he acts at 62.5, 125 and 187.5). Souldragon (a2) gives none.
    expect(full.terrae.profile!.shield).toBe(KIT_ACTIONS.shield);
    const shields = (out: FightOut) => out.events.filter((e) => e.kind === "shield").map((e) => [e.t, e.from]);
    expect(shields(full.out)).toEqual([[0, "a1"], [187.5, "a1"]]);
    expect(full.out.units!.find((u) => u.id === "a2")!.name).toBe("Souldragon");
    // Leaving out how Shields stack, the dispel, Souldragon's own Shield, or all of them: the same fighters and the
    // same fight, event for event. (Until this version Souldragon's sentence also gave its owner the Shield, and the
    // record called each of these partly played.)
    for (const cut of [[STACKS, CAP], [DISPEL], [DRAGON], [STACKS, CAP, DISPEL, DRAGON]]) {
      const other = fight(cut);
      expect(other.input.allies.map((a) => ({ ...a, profile: { ...a.profile, moves: undefined } })), cut.join("|")).toEqual(full.input.allies.map((a) => ({ ...a, profile: { ...a.profile, moves: undefined } })));
      expect(other.out.events, cut.join("|")).toEqual(full.out.events);
      expect(other.out.dealt, cut.join("|")).toEqual(full.out.dealt);
    }
    // Leaving out his Skill's Shield is what changes the fight: nobody shields, although Souldragon's sentence stays.
    const bare = fight([SHIELD]);
    expect(bare.terrae.profile!.shield).toBeUndefined();
    expect(shields(bare.out)).toEqual([]);
    expect(bare.out.events).not.toEqual(full.out.events);
    // The record says the same, effect by effect.
    const view = coverageOf(twins()).characters.find((c) => c.owner === PT)!.views[0];
    const claim = (start: string) => { const e = view.sentences.flatMap((s) => s.effects).filter((x) => x.clause.startsWith(start)); expect(e, start).toHaveLength(1); return [e[0].status, e[0].claimId, e[0].reason]; };
    expect(claim("the ability provides all on-field allies with a Shield")).toEqual(["partial", "kit-approximation", "ASSUMED kit approximation · fights as: shields the squad"]);
    const NO_STACK = "Shields do not stack in the fight: a new Shield replaces a smaller one, and no cap is counted. The kit reader recognises the sentence and nothing reads what it notes.";
    expect(claim("When repeatedly receiving")).toEqual(["not-played", undefined, NO_STACK]);
    expect(claim("The Shield Effect from Terrae")).toEqual(["not-played", undefined, NO_STACK]);
    expect(claim('When "Souldragon" takes action, dispels')).toEqual(["not-played", undefined, "Debuffs on allies are not kept, so nothing is dispelled. For one of the squad's own fighters the kit reader counts a dispel as a small ASSUMED mitigation for the squad; the kit of a character a Bond summons is not part of that sum (fight/squad.ts), so nothing stands in for it here."]);
    expect(claim("provides all on-field allies with a Shield that can offset DMG equal to 21.0%")).toEqual(["not-played", undefined, "Souldragon gives no Shield: what a summon does on its own action is the summon's, and the fight plays no Shield for one. The Shield its owner's own sentence gives the squad is a separate effect (an ASSUMED share, on its owner's turns); the amount, the turns and the stacking stated here are not used."]);
    // The dispel and Souldragon's Shield are two effects of one sentence, each with its own target and amount.
    const both = view.sentences.find((s) => /dispels 1 debuff/.test(s.text))!;
    expect(both.effects.map((e) => [e.status, e.kind, e.amount])).toEqual([["not-played", "Talent", null], ["not-played", "Shield", "21.0%/31.5%/42.0%"]]);
    expect(both.status).toBe("not-played");
    expect(view.sentences.map((s) => s.status)).toEqual(["description", "partial", "partial", "not-played", "partial", "not-played", "not-played", "partial"]);
    // For one of the squad's own fighters the kit reader's dispel is an ASSUMED 2% mitigation for the squad, and that
    // does reach the fight: the same rows under a name the roster lists. It is what a Bond's character does not get.
    const listed = (cut: string[]): CwPack => { const t = twins(cut); return { ...t, characters: [...t.characters, { name: "Warden", cost: 5 }], info: { ...t.info, Warden: { ...t.info![DHIL], field: "off", offField: [100, 160, 220], abilities: [{ ...t.info![DHIL].abilities![1], group: "Off Field" }] } } }; };
    const mit = (cut: string[]) => { const b = board([], []); b.off[0] = { uid: 11, name: "Warden", cost: 5, stars: 1, items: [] }; return assemble(b, listed(cut)).squad.per[0].stats.mit; };
    expect(mit([]) - mit([DISPEL])).toBeCloseTo(0.02, 12);
    expect(full.terrae.mit).toBe(fight([DISPEL]).terrae.mit);
  });

  // The real page, when CW_PACK names the dated local snapshot (it is not in the repository; without it this is not run).
  it.runIf(!!process.env.CW_PACK)("snapshot: Twin Dragons' Call fields Permansor Terrae Off-Field, Souldragon is his summon and deals its hit to every enemy, and the record lists the same", () => {
    const DHIL = "Dan Heng • Imbibitor Lunae", PT = "Dan Heng • Permansor Terrae";
    const snap = readPack(process.env.CW_PACK!);
    expect(snap.characters.some((c) => c.name === PT)).toBe(false);
    const { squad, input } = assemble(board([DHIL], []), snap);
    expect(squad.summons.map((m) => [m.name, m.bond])).toEqual([[PT, "Twin Dragons' Call"]]);
    const terrae = input.allies[1];
    expect([terrae.name, terrae.place, terrae.cost]).toEqual([PT, "off", 5]);
    expect(terrae.profile!.summons!.map((d) => [d.name, d.kind, d.arrives, d.spd, d.spdFrom])).toEqual([["Souldragon", "summon", "owner-move", { points: 220 }, "page"]]);
    expect(terrae.profile!.moves?.counter).toBeUndefined();
    const out = simulateFight({ ...input, enemies: [fe("One", 1e12, { atk: 0, spd: 10, boss: true }), fe("Two", 1e12, { atk: 0, spd: 10, boss: true })], flat: true, limit: 200, affixes: [] }, createRng("twins"));
    expect(out.units!.filter((u) => u.side === "ally").map((u) => [u.id, u.name, u.summon?.owner, u.summon?.kind, u.summon?.spd])).toEqual([
      ["a0", DHIL, undefined, undefined, undefined], ["a1", PT, undefined, undefined, undefined], ["a2", "Souldragon", "a1", "summon", 220]]);
    // It arrives once, with his first turn, and acts every 10000 / 220 from there: 100% of his ATK to both enemies.
    const first = out.turns!.find((x) => x.id === "a1")!.t;
    expect(out.events.filter((e) => e.kind === "summon").map((e) => [e.t, e.from, e.to])).toEqual([[first, "a1", "a2"]]);
    const turns = out.turns!.filter((x) => x.id === "a2").map((x) => x.t);
    expect(turns.length).toBeGreaterThan(1);
    turns.forEach((t, k) => expect(t).toBeCloseTo(first + (k + 1) * 10000 / 220, 6));
    const dragon = r2(terrae.hit);
    expect(hits(out, "a2")).toEqual(turns.flatMap((t) => [[r2(t), "e0", dragon], [r2(t), "e1", dragon]]));
    const effects = new Map(out.effects!.map((x) => [x.id, x.owner]));
    for (const e of out.events) if (e.kind === "hit" && e.from === "a2") expect(effects.get(e.effect!)).toBe("a2");
    // The record: the same character, position, cost and summon, eleven sentences, and the hit apart from the Bondmate's.
    const record = coverageOf(snap);
    const listed = record.characters.filter((c) => c.owner === PT);
    expect(listed.map((c) => [c.cost, c.missing, c.views.map((v) => [v.place, v.cost, v.summons])])).toEqual([[5, undefined, [["off", 5, ["Souldragon"]]]]]);
    const mine = record.sentences.filter((s) => s.owner === PT);
    expect([...new Set(mine.map((s) => s.ability))]).toEqual(["Terra Omnibus", "Of Virtue, Forms Unfold"]);
    expect(mine.reduce((n, s) => ({ ...n, [s.status]: n[s.status] + 1 }), { played: 0, partial: 0, "not-played": 0, description: 0 })).toEqual({ played: 0, partial: 4, "not-played": 6, description: 1 });
    // Partly played: his SPD, the Skill's Shield (beside the Bondmate it designates), Souldragon's arrival and its hit.
    expect(mine.filter((s) => s.status === "partial").map((s) => s.effects.filter((e) => e.status === "partial").map((e) => e.claimId))).toEqual([["turn-speed"], ["kit-approximation"], ["summon"], ["summon-action"]]);
    // NOT PLAYED, as no fight is changed by them: how Shields stack (twice), Souldragon's dispel and Souldragon's Shield.
    expect(mine.filter((s) => /Shield Effect/.test(s.text)).map((s) => [s.status, s.effects[0].reason])).toEqual(Array(2).fill(["not-played", "Shields do not stack in the fight: a new Shield replaces a smaller one, and no cap is counted. The kit reader recognises the sentence and nothing reads what it notes."]));
    expect(mine.find((s) => /dispels 1 debuff/.test(s.text))!.effects.map((e) => [e.status, e.claimId, e.kind])).toEqual([["not-played", undefined, "Talent (Change)"], ["not-played", undefined, "Shield"]]);
    expect(terrae.profile!.shield).toBe(KIT_ACTIONS.shield);
    const hit = mine.find((s) => /launches a Follow-Up ATK/.test(s.text))!;
    expect(hit.effects.map((e) => [e.status, e.claimId, e.amount, e.target])).toEqual([["partial", "summon-action", "100%/200%/400%", "all enemies"], ["not-played", undefined, "100.0%/200.0%/400.0%", "all enemies"]]);
    const designates = mine.find((s) => /^Designates/.test(s.text))!;
    expect(designates.effects.map((e) => [e.status, e.claimId])).toEqual([["not-played", undefined], ["partial", "kit-approximation"]]);
    expect(mine.filter((s) => /Bondmate/.test(s.text) && s.status === "not-played").map((s) => s.effects[0].reason)).toEqual([
      'The fight makes no ally the "Bondmate", so nothing that depends on one is played.',
      'The fight makes no ally the "Bondmate", so no attack of theirs advances the summon\'s action. It acts at its stated SPD alone.',
    ]);
    expect(record.characters).toHaveLength(snap.characters.length + 1);
    expect(record.sentences).toHaveLength(Object.values(record.counts).reduce((a, b) => a + b));
  }, 60_000);

  it("rows of the Summon Bond change nothing in a fight, with the Bond active or without it", () => {
    // Night Warden's two "Summon (New)" rows say "restores HP for all on-field allies equal to 6%/8%/10%…" and "DMG
    // dealt by the ally squad increases by 20%/30%/40%". They are listed and not played. Before this version the kit
    // reader took the heal and the squad's DMG from them like from any other row, whether the Bond was active or not.
    const full = page("Night Warden");
    const kit = kitEffect(full, "Night Warden", 1, "on", 3);
    expect([kit.self, kit.squad, kit.profile, kit.summons]).toEqual([{}, {}, {}, []]);
    // "Woven" is two sentences (a full stop inside closing quotes ends the first), listed as the record lists them:
    // since the kit reader and the record share their sentence boundaries (abilities.ts sentencesOf) it is two lines.
    expect(kit.lines.map((l) => [l.ability, l.status])).toEqual([["Glaive", "strength"], ["Woven", "other"], ["Woven", "other"], ["Ablaze", "other"], ["Ablaze", "other"]]);
    expect(prof("Night Warden", 1, "on").heal).toBeUndefined();
    // The same page without those rows gives the same fight, sentence for sentence, with the Bond and without.
    const bare: CwCharInfo = { ...full, abilities: full.abilities!.map((g) => ({ ...g, list: g.list.filter((r) => !/^Summon\b/.test(r.types.join(" "))) })) };
    expect(bare.abilities!.flatMap((g) => g.list.map((r) => r.name))).toEqual(["Glaive"]);
    for (const bonds of [[], ["Summon" as const]]) {
      const fight = (info: CwCharInfo) => {
        const { squad, input } = assemble(board(["Night Warden", "Welt"], []), pack(bonds, [...names, "Night Warden"], { "Night Warden": info }));
        return { squad, input, out: simulateFight(input, createRng("squad")) };
      };
      const a = fight(full), b = fight(bare);
      // With the Bond, its generic helper stands for her (she has no summon of her own); without it, nobody.
      expect(a.squad.summons.map((m) => m.name)).toEqual(bonds.length ? ["Night Warden's summon"] : []);
      expect(b.squad.summons).toEqual(a.squad.summons);
      expect(a.input.allies).toEqual(b.input.allies);
      expect(a.squad.power).toBe(b.squad.power);
      expect(a.out.events).toEqual(b.out.events);
      expect(a.out.events.some((e) => e.kind === "heal")).toBe(false);
    }
  });

  it("a memosprite's Max HP and its hits sized from Max HP follow the Max HP another kit gives its owner", () => {
    // Sun Matron: "Increases the ally squad's Max HP by 30%". Dusk Maiden alone has 11,000 Max HP here (the pack's
    // 1,000% HP Amplification on the 1,000 a 1-Cost character starts from); beside Sun Matron she has 11,300.
    const p = pack([], names, { "Sun Matron": page("Sun Matron") });
    const run = (off: string[]) => {
      const { input } = assemble(board(["Welt"], off), p);
      const maiden = input.allies.find((a) => a.name === "Dusk Maiden")!;
      const out = simulateFight({ ...input, flat: true, enemies: wall(1), affixes: [], limit: 70 }, createRng("squad"));
      const shade = out.units!.find((u) => u.name === "Shade")!;
      return { hit: maiden.hit, maxHp: maiden.maxHp, sizedAt: maiden.summons!.hp, shade: shade.maxHp, first: out.events.find((e) => e.kind === "hit" && e.from === shade.id)! };
    };
    const alone = run(["Dusk Maiden"]), amped = run(["Dusk Maiden", "Sun Matron"]);
    expect([alone.maxHp, alone.sizedAt, alone.shade]).toEqual([11000, 11000, 5500]);
    expect([amped.maxHp, amped.sizedAt, amped.shade]).toEqual([11300, 11000, 5650]);
    // Her hit (ATK) is the same in both fights. Shade's Rain at 62.5: 50% of Shade's Max HP = 0.5 × 0.5 × 2.2 × her
    // hit at the Max HP her own page gives, and 11,300 / 11,000 of that beside Sun Matron. The first stage 2 version
    // gave Shade 1 Max HP and the same hit in both.
    expect(amped.hit).toBe(alone.hit);
    expect(alone.first.t).toBe(62.5);
    expect(alone.first.amount).toBeCloseTo(0.5 * 0.5 * HP * alone.hit, 9);
    expect(amped.first.amount).toBeCloseTo(0.5 * 0.5 * HP * alone.hit * 11300 / 11000, 9);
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
    // The characters of the coverage record: the roster, and the one a Bond summons who is not on it (Dan Heng •
    // Permansor Terrae), each read as the fight reads them.
    const joined = coverageOf(input).characters.filter((x) => x.via).map((x) => ({ name: x.owner, cost: x.cost }));
    for (const c of [...input.characters, ...joined]) {
      const info = infoOf(input, c.name);
      if (!info) continue;
      const field = fieldOf(info);
      for (const place of (field === "both" ? ["on", "off"] : [field ?? "on"]) as ("on" | "off")[]) for (const stars of [1, 2, 3, 4] as const) {
        const id = `${c.name}/${place}/${stars}`;
        const profile = profileOf(info, c.name, stars, place, c.cost, typicalMoves(input));
        const moves = moveSet(info, stars, place, c.cost, c.name);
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
    else {
      expect(owners.length).toBeGreaterThan(0);
      expect(owners).toContain("Dan Heng • Permansor Terrae (off): Souldragon");
    }
  }, 60_000);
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
