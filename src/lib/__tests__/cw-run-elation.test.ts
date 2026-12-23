import { describe, expect, it } from "vitest";
import { elationSummary } from "../currencywars/timeline";
import { simulateFight, type FighterIn, type FightIn, type FightOut } from "../currencywars/engine";
import { ahaStar, equipAha, promoteAeonAha, placedBondStates, battle, teamPower, settle } from "../currencywars/run";
import { ahaSpeed, elationPrep, PUNCHLINE } from "../currencywars/elation";
import { type CwPack } from "../currencywars/sim";
import { createRng } from "../warp/simulator";
import { at47, fa, fe, STR } from "./fixtures/cw/packs";
import { PE } from "./fixtures/cw/run-subjects";

// --------------------------------------------------------------------------------------------- Elation: Aha Instant, Punchline, Certified Banger, Lucky Strike

// These fights are played by the battle engine. Until stage 1 of 3.0 this block tested a forecast (simulateElation)
// that ran before the fight; the same subjects are asserted here on the fight's own events. The Elation state on its
// own, the fight-level rules and settlement are tested in cw-fight-elation.test.ts.
const AHA2 = { star: 2, strength: 0.16, dmg: 0.08, lucky: 0.08, luckyDmg: 0.08, spdAmp: 0 };
const eu = (name: string, stars = 2, place: "on" | "off" = "off", extra: Partial<FighterIn> = {}): FighterIn => fa(name, 400, 0, { stars: stars as FighterIn["stars"], place, ...extra });
/** A fight for an Elation squad: `team`, then the Aha actor (the Elation Bond's Aha when `aha` is given). */
const elationFight = (team: FighterIn[], aha: typeof AHA2 | null, extra: Partial<FightIn> = {}): FightIn => ({
  allies: [...team, fa("Aha", 0, 0, { summon: { emoji: "🎭", bond: "Elation", spd: 0, ...(aha ? { once: "bond:Elation" } : {}) } })],
  enemies: [fe("Wall", 1e9, { atk: 1 })], limit: 300, reviveCost: 15, boss: false,
  elation: { aha: team.length, bond: aha, base: [...team.map(() => 4000), 0], ahaBase: 4000, cartridge: 1 }, ...extra,
});
const elationHitsOf = (out: FightOut) => { const ids = new Set(out.effects.filter((x) => x.path === "elation").map((x) => x.id)); return out.events.filter((e) => e.kind === "hit" && ids.has(e.effect ?? "")); };

describe("Elation combat", () => {
  it("uses the wiki formulas: Punchline multiplier and Aha's SPD", () => {
    expect(PUNCHLINE.mult(0)).toBe(1);
    expect(PUNCHLINE.mult(240)).toBe(3.5);
    expect(ahaSpeed([150, 120, 100, 80], 0, 0)).toBe(80 + 30 + 12 + 5 + 2);
    expect(ahaSpeed([100], 30, 0.5)).toBe((80 + 20 + 30) * 1.5);
  });

  it("played in the fight: nothing happens without Elation characters or Aha", () => {
    expect(elationPrep([{ name: "Kafka", stars: 2, spd: 100 }], null, 150).active).toBe(false);
    const out = simulateFight({ allies: [fa("Kafka", 400)], enemies: [fe("Wall", 1e9, { atk: 1 })], limit: 150, reviveCost: 15, boss: false }, createRng("x"));
    expect(out.events.some((e) => ["aha", "elation", "punchline", "banger", "laughter", "ore", "mmr"].includes(e.kind))).toBe(false);
    expect(out.effects.some((x) => x.path === "elation")).toBe(false);
    expect(elationSummary(out)).toBeNull();
  });

  it("played in the fight: Aha Instant with Elation Skills in Participant ID order, Aha at 199, Aeon ★ Aha last; Punchline grows during it", () => {
    const team = [eu("Silver Wolf LV.999", 2, "on"), eu("Sparxie"), eu("Pearl"), eu("Yao Guang"), eu("Aeon ★ Aha", 1, "on")];
    const out = simulateFight(elationFight(team, AHA2), createRng("order"));
    expect(elationSummary(out)!.instants).toBeGreaterThan(0);
    const first = out.events.find((e) => e.kind === "aha")!;
    const instant = out.events.filter((e) => e.t === first.t && e.seq! > first.seq!);
    const name = (id?: string) => out.units.find((u) => u.id === id)!.name;
    expect(instant.filter((e) => e.kind === "elation").map((e) => name(e.from))).toEqual(["Pearl", "Yao Guang", "Sparxie", "Aha", "Silver Wolf LV.999", "Aeon ★ Aha"]);
    // Silver Wolf LV.999 (999) acts after Aha gained Punchline in the same Instant, so her hits count more Punchline than Sparxie's.
    const punchlineAt = (who: string) => { const skill = instant.find((e) => e.kind === "elation" && name(e.from) === who)!; return [first, ...instant].filter((e) => (e.kind === "punchline" || e.kind === "aha") && e.seq! < skill.seq!).at(-1)!.punchline!; };
    expect(punchlineAt("Silver Wolf LV.999")).toBe(punchlineAt("Sparxie") + 20);
    // Aeon ★ Aha deals True DMG from the Instant's total.
    expect(instant.some((e) => e.kind === "hit" && name(e.from) === "Aeon ★ Aha" && /True DMG/.test(e.text ?? ""))).toBe(true);
  });

  it("played in the fight: after an Instant, Certified Banger for participants, Punchline consumed, then +1 per Elation character", () => {
    const out = simulateFight(elationFight([eu("Sparxie"), eu("Pearl"), eu("Yao Guang")], AHA2), createRng("banger"));
    const banger = out.events.find((e) => e.kind === "banger")!;
    expect(banger.text).toMatch(/Certified Banger \d+ → Pearl, Yao Guang, Sparxie \(2 turns\)/);
    const consumed = out.events.find((e) => e.kind === "punchline" && e.punchline === 0)!;
    expect(consumed.seq).toBe(banger.seq! + 1);
    const after = out.events[consumed.seq! + 1];
    expect(after).toMatchObject({ kind: "punchline", punchline: 3, t: consumed.t });
    expect(elationSummary(out)!.punchlineStart).toBe(3);
  });

  it("played in the fight: Lucky Strike is rolled per hit, separately from Punchline", () => {
    const lone = (lucky: number, aha: typeof AHA2 | null) => simulateFight(elationFight([eu("Sparxie", 2, "off", { lucky })], aha), createRng("lucky"));
    const sure = lone(0.95, AHA2);
    // Without the Bond's Aha (whose own hits roll the Bond's rate), a -100% rate never strikes.
    const never = lone(-1, null);
    expect(elationSummary(sure)!.luckyStrikes).toBeGreaterThan(10);
    expect(elationHitsOf(sure).filter((e) => e.lucky).length).toBe(elationSummary(sure)!.luckyStrikes);
    expect(elationSummary(never)!.luckyStrikes).toBe(0);
    const sameNoAha = lone(0.95, null);
    expect(elationSummary(sameNoAha)!.punchlinePeak).toBe(elationSummary(never)!.punchlinePeak);
    expect(elationSummary(sameNoAha)!.damage).toBeGreaterThan(elationSummary(never)!.damage);
  });

  it("played in the fight: Punchline with no Elation Skill users and no Aha is \"Let There Be Laughter\"", () => {
    const out = simulateFight(elationFight([eu("Sparkle", 2, "on")], null), createRng("laughter"));
    expect(out.events.some((e) => e.kind === "laughter")).toBe(true);
    expect(elationSummary(out)!.participants).toEqual([]);
    expect(out.effects.filter((x) => x.path === "elation").map((x) => x.source)).toContain("Let There Be Laughter");
  });
});

describe("Elation in a run", () => {
  it("played in the fight: Aha descends with 3 basic pieces when the Bond activates, takes equipment, and fights in Aha Instants", () => {
    const pe = (uid: number, name: string) => ({ uid, name, cost: PE.characters.find((c) => c.name === name)!.cost, stars: 2 as const, items: [] as string[] });
    let s = at47([], { plane: 1, node: 0, bag: ["Folding Knife"], on: [pe(1, "Silver Wolf LV.999"), pe(2, "Aventurine • Waveflair"), pe(3, "Sparkle"), null], off: [pe(4, "Sparxie"), pe(5, "Yao Guang"), null, null, null, null] });
    expect(ahaStar(s, PE)).toBe(2);
    s = settle(s, PE);
    expect(s.aha!.items).toHaveLength(3);
    const withKnife = { ...s, aha: { items: ["Roller Skates", "Roller Skates", "Folding Knife"] } };
    const synth = equipAha(withKnife, PE, 0);
    expect(synth.aha!.items).toContain("Firestorm Surge");
    expect(synth.bag).toEqual(["Hacking Console Lv. 1", "Hacking Console Lv. 2"]); // Silver Wolf LV.999 was deployed at 2 stars
    const tp = teamPower(synth, PE);
    expect(tp.elation.active).toBe(true);
    // Before the fight there is only preparation information: who takes part and how fast Aha is.
    expect(tp.elation).toMatchObject({ participants: ["Yao Guang", "Sparxie", "Aventurine • Waveflair", "Silver Wolf LV.999"], punchlineStart: 4, hiddenMmrStart: 60 });
    expect(tp.elation.bond).toMatchObject({ star: 2 });
    const fought = battle(synth, PE);
    const tl = fought.last!.timeline! as FightOut;
    const aha = tl.units.find((u) => u.name === "Aha")!;
    expect(aha.summon).toMatchObject({ bond: "Elation" });
    expect(tl.turns!.some((x) => x.id === aha.id)).toBe(true);
    expect(tl.events.some((e) => e.kind === "aha")).toBe(true);
    expect(tl.events.some((e) => e.kind === "punchline")).toBe(true);
    expect(fought.last!.elation).toMatchObject({ participants: expect.arrayContaining(["Yao Guang", "Sparxie"]) });
    expect(fought.last!.elation!.instants).toBeGreaterThan(0);
    // The report is the fight: its Instants are the fight's "aha" events and its Elation DMG the fight's Elation hits.
    expect(fought.last!.elation!.instants).toBe(tl.events.filter((e) => e.kind === "aha").length);
    expect(fought.last!.elation!.damage).toBeGreaterThan(0);
    expect(fought.last!.elation!.damage).toBe(Math.round(elationHitsOf(tl).reduce((n, e) => n + e.amount!, 0)));
    // Aha is the one attacker the Elation Bond adds (2.0.1 added a second, a helper with a share of the squad's Strength).
    expect(tl.units.filter((u) => u.summon?.bond === "Elation")).toHaveLength(1);
  });

  it("a squad without Elation characters is unchanged", () => {
    const s = at47(["Kafka", "Welt"], { plane: 1, node: 0 });
    expect(teamPower(s, PE).elation.active).toBe(false);
  });
});

describe("Aeon ★ Aha progression", () => {
  const AA: CwPack = { ...PE, characters: [...PE.characters, { name: "Aeon ★ Aha", cost: 4 }], bonds: PE.bonds.map((b) => (b.name === "Elation" ? { ...b, members: [...b.members, "Aeon ★ Aha"] } : b)), info: { ...PE.info, "Aeon ★ Aha": { cost: 4, field: "on", roles: [], bonds: [], onField: STR[4], offField: [0, 0, 0], hp: [0, 30, 60] } } };
  const aa = (stars: 1 | 2 | 3 = 1) => ({ uid: 77, name: "Aeon ★ Aha", cost: 4, stars, items: [] as string[] });
  it("becomes 5-cost at level 5 and 7-cost when Elation characters' stars reach 10", () => {
    const base = at47([], { level: 4, on: [aa(), null, null, null] });
    expect(promoteAeonAha(base, placedBondStates(base, AA))).toBe(base);
    const five = promoteAeonAha({ ...base, level: 5 }, placedBondStates(base, AA));
    expect(five.on[0]!.cost).toBe(5);
    const pe = (uid: number, name: string, stars: 1 | 2 | 3) => ({ uid, name, cost: AA.characters.find((c) => c.name === name)!.cost, stars, items: [] as string[] });
    const big = at47([], { level: 5, on: [aa(3), pe(2, "Sparxie", 3), pe(3, "Yao Guang", 2), pe(4, "Silver Wolf LV.999", 2)] });
    const seven = promoteAeonAha(big, placedBondStates(big, AA));
    expect(seven.on[0]!.cost).toBe(7);
    expect(teamPower(seven, AA).per.find((p) => p.name === "Aeon ★ Aha")!.power).toBeGreaterThan(teamPower(big, AA).per.find((p) => p.name === "Aeon ★ Aha")!.power);
  });
});
