/**
 * Currency Wars 3.0, stage 1: Elation and Aha played through the fight's own events (defects 3, 5 and 7).
 *
 * Three levels, each on its own:
 * - the Elation state (elation.ts → createElation) driven by hand, with a host that only records;
 * - whole fights played by simulateFight() from hand-written inputs;
 * - assembly and settlement of a run's fight (buildFight, battle), where the expected numbers are worked out from the
 *   event list separately and then compared.
 * Expected hit sizes are written out from the wiki's multipliers; only the ASSUMED constants are read from the code.
 */
import { describe, expect, it } from "vitest";
import { clausesOf } from "../currencywars/abilities";
import { ahaSpeed, createElation, ELATION_ASSUMED, elationActors, elationPrep, elationTableClaim, type AhaState, type ElationAlly, type ElationHost, type ElationIn, type MmrTier } from "../currencywars/elation";
import { ENGINE_ASSUMED, simulateFight, type EnemyIn, type FighterIn, type FightIn, type FightOut } from "../currencywars/engine";
import { battle, buildFight, nodeKind, step, teamPower, type RunState } from "../currencywars/run";
import { elationSummary, type TlEvent } from "../currencywars/timeline";
import { createRng } from "../warp/simulator";
import { fa, fe } from "./fixtures/cw/packs";
import { atStage1 } from "./fixtures/cw/energy";
import type { CwPack } from "../currencywars/sim";
import { SCENARIOS, SP } from "./fixtures/cw/scenarios";
import { TABLE_PAGES } from "./fixtures/cw/scenarios-stage2";

const SCALE = ELATION_ASSUMED.damageScale;
const AOE = ELATION_ASSUMED.aoeTargets;
/** The wiki's Punchline multiplier, written out here on purpose. */
const pm = (p: number) => 1 + (5 * p) / (p + 240);
/** The Elation Bond's Aha by star (wiki: Strength 8/16/24/40%, DMG, Lucky Strike Rate and DMG 4/8/12/20%). */
const BOND = (star: 1 | 2 | 3 | 4, more: Partial<AhaState> = {}): AhaState => {
  const k = star - 1;
  return { star, strength: [0.08, 0.16, 0.24, 0.4][k], dmg: [0.04, 0.08, 0.12, 0.2][k], lucky: [0.04, 0.08, 0.12, 0.2][k], luckyDmg: [0.04, 0.08, 0.12, 0.2][k], spdAmp: 0, ...more };
};

describe("Claims for the built-in Elation table", () => {
  it("requires possession and checks the whole sentence even when an ordinary hit precedes the extra hit", () => {
    const gleam = TABLE_PAGES["the table's amount"].abilities![0].list[0].effect;
    const wrong = TABLE_PAGES["another amount"].abilities![0].list[0].effect;
    const two = gleam.replace("deals", "deals 13% Ice DMG and deals");
    for (const stars of [1, 2, 3, 4]) {
      const claims = (text: string) => clausesOf(text).map(c => elationTableClaim("Pearl", "Basic ATK", text, c, stars)?.claimId);
      expect(claims(two)).toEqual([undefined, "banger-hit"]);
      expect(claims(gleam.replace('," deals', '", additionally deals'))).toEqual(["banger-hit"]);
      for (const text of [
        gleam.replace("When in possession of", "Without"),
        gleam.replace("target.", "target unless the target is Frozen."),
        two.replace("13% Ice DMG", "13% Ice DMG when the target is Frozen"),
        wrong.replace("deals", "increases Ice DMG by 20%, additionally deals"),
        wrong.replace("deals", "deals 20%/25%/36%/56% Ice DMG and deals"),
      ]) expect(claims(text), text).not.toContain("banger-hit");
    }
  });

  it("checks every amount in a grant on ally attacks, including a second resource in the same clause", () => {
    const banger = '2/3/4 of "Certified Banger"', punch = "1/1/2 Punchline";
    for (const stars of [1, 2, 3, 4]) {
      const claim = (grant: string) => {
        const text = `After the ally squad uses an attack, Tink gains ${grant}.`;
        return elationTableClaim("Aventurine • Waveflair", "Talent", text, text, stars)?.claimId;
      };
      for (const grant of [banger, punch, `${banger} and ${punch}`])
        expect(claim(grant), grant).toBe(stars <= 3 ? "elation-ally" : undefined);
      for (const grant of [
        `9/9/9 of "Certified Banger" and ${punch}`,
        `${banger} and 9/9/9 Punchline`,
        `${banger} and 9/9/9 punchline`,
        `${banger} and 1.1/1.1/2.2 Punchline`,
      ]) expect(claim(grant), grant).toBeUndefined();
    }
  });
});

// --------------------------------------------------------------------------------------------- the state on its own

interface Dealt { ally: number; amount: number; all: boolean; lucky: boolean; raw: boolean; text: string; attack: number }
interface Note { kind: string; ally?: number; text: string; punchline?: number; mmr?: number }
const member = (name: string, stars = 2, place: "on" | "off" = "off", more: Partial<ElationAlly> = {}): ElationAlly => ({ name, cost: 3, stars, place, lucky: 0, luckyDmg: 0, ...more });
/** Aha as the fight is assembled: a helper without a character sheet, so no Lucky Strike Rate of THEIR own (ASSUMED, fight/assemble.ts). */
const AHA_ALLY: ElationAlly = { name: "Aha", cost: 5, stars: 1, place: "on", lucky: 0, luckyDmg: 0, helper: true };

/** The Elation state of a fight with a host that records what it is asked to do and decides nothing. */
function bench(members: ElationAlly[], o: { bond?: AhaState | null; base?: number[]; ahaBase?: number; cartridge?: number; mmr?: Record<number, MmrTier[]>; roll?: () => number; flat?: boolean; luckyCut?: number; smirk?: number; frozen?: number[]; stopAfterHits?: number; clearAfterHits?: number } = {}) {
  const allies = [...members, AHA_ALLY];
  const setup: ElationIn = { aha: members.length, bond: o.bond ?? null, base: [...members.map((_, i) => o.base?.[i] ?? 10000), 0], ahaBase: o.ahaBase ?? 10000, cartridge: o.cartridge ?? 1, ...(o.mmr ? { mmr: o.mmr } : {}) };
  const hits: Dealt[] = [], notes: Note[] = [], amps: { ally: number; mult: number; afterHits: number }[] = [], ended: { attack: number; ally: number; toughness: boolean }[] = [];
  const frozen = new Set(o.frozen ?? []);
  const state = { live: true, targets: true, attacks: 0, rolls: 0 };
  const host: ElationHost = {
    rng: () => { state.rolls++; return (o.roll ?? (() => 0.99))(); },
    flat: !!o.flat, luckyCut: o.luckyCut ?? 0, smirk: o.smirk ?? 0,
    live: () => state.live,
    targets: () => state.targets,
    // No kit of the table aims a hit at the enemy a move attacked (that is a page's ability: cw-elation-characters).
    aimed: () => { throw new Error("no kit of the table asks whom a move attacked"); },
    attack(ally) {
      if (!state.live || !state.targets) return null;
      const attack = ++state.attacks;
      return {
        hit(amount, h) {
          if (!state.live || !state.targets) return 0;
          // This host changes nothing: the hit is what the state rolled, and the text says so.
          hits.push({ ally, amount, all: !!h.all, lucky: !!h.lucky, raw: !!h.raw, text: typeof h.text === "function" ? h.text(!!h.lucky) : h.text, attack });
          if (o.stopAfterHits && hits.length >= o.stopAfterHits) state.live = false;
          // The wave is cleared: nobody is left to hit, but the fight is not over.
          if (o.clearAfterHits && hits.length >= o.clearAfterHits) state.targets = false;
          return amount;
        },
        end(e) { ended.push({ attack, ally, toughness: !!e?.toughness }); },
      };
    },
    note: (e) => { if (!state.live) throw new Error(`a note was written after the fight ended: ${e.text}`); notes.push(e); },
    turn: () => undefined,
    dispel: (list) => list.filter((i) => frozen.delete(i)),
    amplify: (ally, mult) => { amps.push({ ally, mult, afterHits: hits.length }); },
    // No kit of the table gives Energy or reads an Ultimate's cost: a call would be a defect here.
    energize: (ally, n) => { throw new Error(`the table's kits give no Energy: ally ${ally}, ${n}`); },
    maxEnergy: () => 0,
  };
  const el = createElation(setup, allies, () => 100, host);
  const said = (kind: string) => notes.filter((n) => n.kind === kind);
  return { el, setup, allies, hits, notes, amps, ended, state, said, aha: members.length };
}

describe("Elation state on its own (elation.ts)", () => {
  it("sizes a hit from the attacker's own base, the ASSUMED scale, Elation and the Punchline counted, and from nothing else", () => {
    // Sparxie 2★ alone, no Elation Bond: Elation Skill = 62.5% to all enemies, then 20 hits of 31.2%.
    const b = bench([member("Sparxie")], { base: [8000] });
    b.el.start();
    expect(b.notes).toEqual([{ kind: "punchline", ally: 1, punchline: 1, mmr: undefined, text: "Battle start: 1 Punchline (1 per Elation character), 20 Certified Banger each." }]);
    b.el.instant();
    expect(b.hits).toHaveLength(21);
    expect(b.hits[0]).toMatchObject({ ally: 0, all: true, lucky: false, raw: false });
    expect(b.hits[0].amount).toBeCloseTo(0.625 * AOE * 8000 * SCALE * pm(1), 9);
    for (const h of b.hits.slice(1)) { expect(h.all).toBe(false); expect(h.amount).toBeCloseTo(0.312 * 8000 * SCALE * pm(1), 9); }
    // One use of the Elation Skill is one attack; a character's Elation Skill does not reduce Toughness.
    expect(new Set(b.hits.map((h) => h.attack)).size).toBe(1);
    expect(b.ended).toEqual([{ attack: 1, ally: 0, toughness: false }]);
    // Twice the base, twice the hit. An Elation Cartridge multiplies the lot.
    const c = bench([member("Sparxie")], { base: [16000], cartridge: 1.5 });
    c.el.start(); c.el.instant();
    expect(c.hits[0].amount).toBeCloseTo(b.hits[0].amount * 2 * 1.5, 9);
  });

  it("Aha Instant: Elation Skills in Participant ID order, the Bond's Aha at 199, Aeon ★ Aha last; Punchline grows during it", () => {
    // Listed out of order on purpose: Pearl 104, Yao Guang 116, Sparxie 144, Aha 199, Silver Wolf LV.999 999, Aeon ★ Aha last.
    const b = bench([member("Silver Wolf LV.999", 2, "on"), member("Aeon ★ Aha", 1, "on"), member("Sparxie"), member("Pearl"), member("Yao Guang")], { bond: BOND(2) });
    b.el.start();
    expect(b.notes[0].punchline).toBe(5);
    b.el.instant();
    const name = (n: Note) => b.allies[n.ally!].name;
    expect(b.said("elation").map(name)).toEqual(["Pearl", "Yao Guang", "Sparxie", "Aha", "Silver Wolf LV.999", "Aeon ★ Aha"]);
    // Aha's Elation Skill gives 20 Punchline at 2★, between Sparxie's Skill and Silver Wolf LV.999's.
    const order = b.notes.map((n) => (n.kind === "elation" ? name(n) : n.kind === "punchline" ? n.text : ""));
    expect(order.indexOf("Aha: +20 Punchline (25)")).toBeGreaterThan(order.indexOf("Aha"));
    expect(order.indexOf("Aha: +20 Punchline (25)")).toBeLessThan(order.indexOf("Silver Wolf LV.999"));
    // Yao Guang 2★: 24% squad Elation that grows with her own 120.5%, and 120.5% for herself.
    const squad = 0.24 * (1 + 1.205);
    const boost = 1 + 0.16 + 0.08;
    const by = (ally: number) => b.hits.filter((h) => h.ally === ally);
    // Sparxie counts the 5 Punchline the Instant started with; Silver Wolf LV.999 already counts Aha's 20.
    expect(by(2)[0].amount).toBeCloseTo(0.625 * AOE * 10000 * SCALE * (1 + squad) * pm(5) * boost, 9);
    expect(by(0)[0].amount).toBeCloseTo(1.25 * AOE * 10000 * SCALE * (1 + squad) * pm(25) * boost, 9);
    expect(by(4)[0].amount).toBeCloseTo(1.5 * AOE * 10000 * SCALE * (1 + squad + 1.205) * pm(5) * boost, 9);
    // Aha: 6 hits of 125% and 250% to all, from THEIR own base, as one attack that reduces Toughness.
    expect(by(b.aha).map((h) => h.all)).toEqual([false, false, false, false, false, false, true]);
    expect(by(b.aha)[0].amount).toBeCloseTo(1.25 * 10000 * SCALE * (1 + squad) * pm(5) * boost, 9);
    expect(by(b.aha)[6].amount).toBeCloseTo(2.5 * AOE * 10000 * SCALE * (1 + squad) * pm(5) * boost, 9);
    expect(b.ended.filter((e) => e.toughness)).toEqual([{ attack: by(b.aha)[0].attack, ally: b.aha, toughness: true }]);
    // Aeon ★ Aha: 80% to all, then True DMG = 30% of everything this Instant has dealt, with no modifier applied again.
    const last = b.hits.at(-1)!;
    expect(last).toMatchObject({ ally: 1, raw: true });
    expect(last.text).toMatch(/True DMG \(30% of this Instant's DMG\)/);
    expect(last.amount).toBeCloseTo(0.3 * b.hits.slice(0, -1).reduce((n, h) => n + h.amount, 0), 6);
    // Pearl's Elation Skill deals nothing by itself (see the test on her pending hits).
    expect(by(3)).toHaveLength(0);
    // After the Instant: Certified Banger = the Punchline counted, Punchline consumed, then +1 per Elation character.
    expect(b.notes.slice(-3).map((n) => [n.kind, n.punchline, n.text])).toEqual([
      ["banger", 25, "Certified Banger 25 → Pearl, Yao Guang, Sparxie, Silver Wolf LV.999, Aeon ★ Aha (2 turns)."],
      ["punchline", 0, "25 Punchline consumed."],
      ["punchline", 5, "Elation characters: +5 Punchline (5)"],
    ]);
  });

  it("fixed extra turns: Yao Guang's Ultimate gives Aha a turn with fixed Punchline that is not consumed; Sparkle's gain comes once", () => {
    const b = bench([member("Yao Guang"), member("Sparxie"), member("Sparkle", 2, "on")], { bond: BOND(2) });
    b.el.start();
    b.el.acted(1); // Sparxie's Basic ATK: +4 Punchline at 2★ → 6
    b.el.ultimate(1); // Sparxie's Ultimate does nothing for Elation
    expect(b.said("aha")).toHaveLength(0);
    const before = b.hits.length;
    b.el.ultimate(0);
    expect(b.said("aha")).toEqual([{ kind: "aha", ally: b.aha, punchline: 30, mmr: undefined, text: "Aha acts (SPD 130): Aha Instant with 30 Punchline (fixed, an extra turn)." }]);
    // Every hit of the extra turn counts 30 Punchline, not the squad's 6.
    const yg = b.hits.slice(before).find((h) => h.ally === 0)!;
    expect(yg.amount).toBeCloseTo(1.5 * AOE * 10000 * SCALE * (1 + 0.24 * 2.205 + 1.205) * pm(30) * 1.24, 9);
    // Nothing is consumed, Aha gains nothing, and the participants get 30 Certified Banger.
    expect(b.notes.some((n) => /consumed/.test(n.text) || /^Aha: \+/.test(n.text))).toBe(false);
    expect(b.said("banger").map((n) => n.punchline)).toEqual([30]);
    b.el.acted(1);
    expect(b.notes.at(-1)!.text).toBe("Sparxie: +4 Punchline (10)");
    // Sparxie's Certified Banger hit now counts her 20 from the start and the 30 just granted.
    expect(b.hits.at(-1)!.text).toBe("Sparxie · Certified Banger hit");
    expect(b.hits.at(-1)!.amount).toBeCloseTo(0.75 * 10000 * SCALE * (1 + 0.24 * 2.205) * pm(50) * (1 + (0.16 + 0.08) * 0.7), 9);
    // Sparkle: +20 Punchline at 2★ on her first Ultimate, and only then.
    b.el.ultimate(2);
    b.el.ultimate(2);
    expect(b.notes.filter((n) => /Sparkle/.test(n.text)).map((n) => n.text)).toEqual(["Sparkle (Ultimate): +20 Punchline (30)"]);
  });

  it("Certified Banger: 20 at the start, a grant after each Instant, every grant lasting 2 of the holder's own turns", () => {
    const b = bench([member("Sparxie")]);
    const bangers = () => b.hits.filter((h) => /Certified Banger hit/.test(h.text)).map((h) => h.amount);
    b.el.start();
    b.el.acted(0); b.el.acted(0); b.el.acted(0);
    // Two turns with the starting 20 points (75% at 2★); on the third turn the grant has run out: no hit.
    expect(bangers()).toHaveLength(2);
    for (const x of bangers()) expect(x).toBeCloseTo(0.75 * 10000 * SCALE * pm(20), 9);
    // Punchline is 1 + 3 × 4 = 13: the Instant counts it and grants 13 Certified Banger.
    b.el.instant();
    expect(b.said("banger").map((n) => n.punchline)).toEqual([13]);
    const n0 = b.hits.length;
    b.el.acted(0); b.el.acted(0); b.el.acted(0);
    expect(b.hits.slice(n0).map((h) => h.amount)).toEqual([expect.closeTo(0.75 * 10000 * SCALE * pm(13), 9), expect.closeTo(0.75 * 10000 * SCALE * pm(13), 9)]);
    // Two grants held at once are counted together, and each runs out on its own.
    const c = bench([member("Sparxie")]);
    c.el.start();
    c.el.acted(0); // 20 points, 1 turn left
    c.el.instant(); // +5 Punchline counted (1 + 4)
    const m0 = c.hits.length;
    c.el.acted(0); c.el.acted(0); c.el.acted(0);
    expect(c.hits.slice(m0).map((h) => h.amount)).toEqual([expect.closeTo(0.75 * 10000 * SCALE * pm(25), 9), expect.closeTo(0.75 * 10000 * SCALE * pm(5), 9)]);
  });

  it("Certified Banger from kits: Pearl's 15 per Basic ATK up to 50 never runs out; Aventurine • Waveflair gains on ally attacks", () => {
    const b = bench([member("Pearl"), member("Aventurine • Waveflair", 2, "on")]);
    b.el.start();
    // Pearl: 20 → 35 → 50 → 50 … and a 25% hit each Basic ATK at 2★.
    for (let k = 0; k < 5; k++) b.el.acted(0);
    expect(b.hits.map((h) => h.amount)).toEqual([35, 50, 50, 50, 50].map((p) => expect.closeTo(0.25 * 10000 * SCALE * (1 + 0.3 + 0) * pm(p), 9)));
    // Aventurine • Waveflair 2★: +1 Punchline and +3 Certified Banger whenever an ally attacks.
    b.el.attacked(0); b.el.attacked(1);
    expect(b.notes.slice(-2).map((n) => n.text)).toEqual(["Aventurine • Waveflair: +1 Punchline (3)", "Aventurine • Waveflair: +1 Punchline (4)"]);
  });

  it("Pearl's Elation Skill: each On-Field ally's next attack deals the extra hit, once, when that ally really attacks", () => {
    // Kafka and Welt have no Elation kit. Pearl is the one Elation character: 12.5% at 2★.
    const b = bench([member("Pearl"), member("Kafka", 2, "on"), member("Welt", 2, "off"), member("Feixiao", 1, "on", { idle: true })], { base: [3000, 8000, 5000, 0] });
    expect(elationActors(b.setup, b.allies)).toEqual([{ ally: 0, source: "Elation" }, { ally: 1, source: "Elation (after Pearl's Elation Skill)" }]);
    b.el.start();
    b.el.attacked(1);
    expect(b.hits).toHaveLength(0); // no Elation Skill has been used yet
    b.el.instant();
    expect(b.hits).toHaveLength(0); // the Skill itself deals nothing
    b.el.attacked(2); // an Off-Field ally: not part of it
    b.el.attacked(3); // an idle unit: not part of it
    expect(b.hits).toHaveLength(0);
    b.el.attacked(1);
    expect(b.hits).toHaveLength(1);
    expect(b.hits[0]).toMatchObject({ ally: 1, text: "Kafka · Pearl's Elation Skill (next attack)" });
    // Kafka's own base, the Punchline the Instant counted (1), no Elation stat of her own.
    expect(b.hits[0].amount).toBeCloseTo(0.125 * 8000 * SCALE * pm(1), 9);
    b.el.attacked(1);
    expect(b.hits).toHaveLength(1);
    // A fourth-star Pearl uses the fourth value of her table (28%), and her Certified Banger hit is 56%.
    const c = bench([member("Pearl", 4), member("Kafka", 2, "on")], { base: [3000, 8000] });
    c.el.start(); c.el.instant(); c.el.attacked(1);
    expect(c.hits[0].amount).toBeCloseTo(0.28 * 8000 * SCALE * pm(1), 9);
    c.el.acted(0);
    expect(c.hits[1].amount).toBeCloseTo(0.56 * 3000 * SCALE * pm(20 + 1 + 15), 9);
  });

  it("Lucky Strike: one roll per hit against the attacker's resolved rate (+ Aha's during Elation Skills) − Lost Luck; flat fights roll nothing", () => {
    // Task 7 (defect 8): the base 5% is part of the fighter's resolved rate and Elation adds none of its own. `lucky`
    // here is what equipment adds; `sheet: false` is a fighter with no rate at all.
    const run = (roll: number, o: { lucky?: number; luckyDmg?: number; bond?: AhaState; luckyCut?: number; flat?: boolean; sheet?: boolean } = {}) => {
      const b = bench([member("Sparxie", 2, "off", { lucky: o.sheet === false ? 0 : 0.05 + (o.lucky ?? 0), luckyDmg: o.luckyDmg ?? 0 })], { roll: () => roll, bond: o.bond, luckyCut: o.luckyCut, flat: o.flat });
      b.el.start(); b.el.instant();
      return b;
    };
    // Both sides of the base 5%.
    expect(run(0.0499).hits.every((h) => h.lucky)).toBe(true);
    expect(run(0.0501).hits.some((h) => h.lucky)).toBe(false);
    // Elation has no 5% of its own: a resolved rate of 0% never strikes.
    expect(run(0.0001, { sheet: false }).hits.some((h) => h.lucky)).toBe(false);
    // A Lucky Strike deals 2 + Lucky Strike DMG times the hit.
    const plain = run(0.0501, { luckyDmg: 0.5 }), struck = run(0.0499, { luckyDmg: 0.5 });
    expect(struck.hits[0].amount).toBeCloseTo(plain.hits[0].amount * 2.5, 9);
    expect(struck.hits[0].text).toBe("Sparxie · all enemies (Lucky Strike!)");
    // Equipment: +10% makes it 15%.
    expect(run(0.149, { lucky: 0.1 }).hits.every((h) => h.lucky)).toBe(true);
    expect(run(0.151, { lucky: 0.1 }).hits.some((h) => h.lucky)).toBe(false);
    // Lost Luck takes 25% off: 5% + 30% − 25% = 10%.
    expect(run(0.099, { lucky: 0.3, luckyCut: 0.25 }).hits.every((h) => h.lucky)).toBe(true);
    expect(run(0.101, { lucky: 0.3, luckyCut: 0.25 }).hits.some((h) => h.lucky)).toBe(false);
    expect(run(0.0001, { luckyCut: 0.25 }).hits.some((h) => h.lucky)).toBe(false);
    // A guaranteed strike: 100% or more.
    expect(run(0.9999, { lucky: 0.95 }).hits.every((h) => h.lucky)).toBe(true);
    // The Bond's Aha adds THEIR Lucky Strike Rate and DMG during Elation Skills: 5% + 8% at 2★.
    const withAha = run(0.129, { bond: BOND(2) });
    expect(withAha.hits.filter((h) => h.ally === 0).every((h) => h.lucky)).toBe(true);
    expect(run(0.131, { bond: BOND(2) }).hits.some((h) => h.lucky)).toBe(false);
    // Aha has no character sheet: THEIR own hits roll the Bond's 8% and no base 5% on top. Between the two rates
    // Sparxie (13%) strikes with every hit and Aha with none. (Task 7 review: Aha rolled 13% as well.)
    const ahaHits = (roll: number) => { const b = run(roll, { bond: BOND(2) }); return b.hits.filter((h) => h.ally === b.aha).map((h) => h.lucky); };
    expect(ahaHits(0.079)).toHaveLength(7);
    expect(ahaHits(0.079).every(Boolean)).toBe(true);
    expect(ahaHits(0.081).some(Boolean)).toBe(false);
    expect(run(0.081, { bond: BOND(2) }).hits.filter((h) => h.ally === 0).every((h) => h.lucky)).toBe(true);
    // Lost Luck leaves Aha at 0%: no strike, and THEIR seven hits draw no roll (Sparxie's 21 still do: 5% + 30% + 8% − 25%).
    const lost = run(0, { lucky: 0.3, bond: BOND(2), luckyCut: 0.25 });
    expect(lost.hits.filter((h) => h.ally === lost.aha).some((h) => h.lucky)).toBe(false);
    expect(lost.hits.filter((h) => h.ally === 0).every((h) => h.lucky)).toBe(true);
    // One roll per hit, and Punchline is not part of it: the same Punchline with or without the strikes.
    expect(struck.state.rolls).toBe(struck.hits.length);
    // A rate of 0% is not rolled for, as in the engine: no sheet, or the whole rate lost to Lost Luck.
    expect([run(0.5, { sheet: false }).state.rolls, run(0.5, { luckyCut: 0.25 }).state.rolls]).toEqual([0, 0]);
    expect(run(0.5, { sheet: false }).hits).toHaveLength(struck.hits.length);
    expect(struck.notes.map((n) => n.punchline)).toEqual(plain.notes.map((n) => n.punchline));
    // A reference fight is flat: nothing is rolled and nothing strikes.
    const flat = run(0, { lucky: 0.95, flat: true });
    expect([flat.state.rolls, flat.hits.filter((h) => h.lucky).length]).toEqual([0, 0]);
  });

  it("Hidden MMR rises with every Punchline gained, and a threshold's DMG applies from the gain that reaches it", () => {
    const tiers: MmrTier[] = [{ at: 180, mult: 1.2 }, { at: 240, mult: 1.35 }];
    const b = bench([member("Silver Wolf LV.999", 2, "on")], { bond: BOND(4), mmr: { 0: tiers } });
    b.el.start();
    expect(b.notes[0].mmr).toBe(60);
    // First Instant: Aha (199) acts before her (999) and gains 60 Punchline at 4★ → 120. Then +1 after the Instant.
    b.el.instant();
    expect(b.notes.at(-1)!.mmr).toBe(121);
    expect(b.amps).toEqual([]);
    expect(b.said("mmr")).toEqual([]);
    // Second Instant: 121 + 60 = 181 reaches 180 at Aha's gain. Her own Elation Skill comes after it.
    const n1 = b.hits.length;
    b.el.instant();
    expect(b.amps).toEqual([{ ally: 0, mult: 1.2, afterHits: n1 + 7 }]);
    expect(b.said("mmr").map((n) => [n.ally, n.mmr, n.text])).toEqual([[0, 181, "Silver Wolf LV.999: Hidden MMR 181 (≥180: DMG ×1.2)"]]);
    // Third Instant: 182 + 60 = 242 reaches 240.
    b.el.instant();
    expect(b.amps.map((a) => a.mult)).toEqual([1.2, 1.35]);
    expect(b.notes.at(-1)!.mmr).toBe(243);
    // A gain that crosses two thresholds at once goes straight to the higher one.
    const c = bench([member("Silver Wolf LV.999", 2, "on"), member("Sparkle", 4, "on")], { mmr: { 0: [{ at: 70, mult: 1.1 }, { at: 90, mult: 1.3 }] } });
    c.el.start();
    c.el.ultimate(1); // Sparkle 4★: +40 Punchline → Hidden MMR 100
    expect(c.amps.map((a) => a.mult)).toEqual([1.3]);
    // Nobody with Hidden MMR: no value is carried at all.
    const d = bench([member("Sparxie")]);
    d.el.start(); d.el.instant();
    expect(d.notes.every((n) => n.mmr === undefined)).toBe(true);
  });

  it("Malevolent Smirk takes 10 Punchline after each enemy attack, never below zero, and changes no multiplier", () => {
    const b = bench([member("Sparxie", 4)], { smirk: 10 });
    b.el.start();
    b.el.acted(0); b.el.acted(0); // 1 + 12 + 12 = 25 at 4★
    b.el.enemyAttacked();
    b.el.enemyAttacked();
    b.el.enemyAttacked();
    b.el.enemyAttacked();
    expect(b.notes.slice(-3).map((n) => [n.punchline, n.text])).toEqual([[15, "Malevolent Smirk: −10 Punchline (15)"], [5, "Malevolent Smirk: −10 Punchline (5)"], [0, "Malevolent Smirk: −5 Punchline (0)"]]);
    // An Instant with 0 Punchline deals the plain multiplier: 140% to all at 4★ (2.0.1 cut every Elation hit by 20% instead).
    const n0 = b.hits.length;
    b.el.instant();
    expect(b.hits[n0].amount).toBeCloseTo(1.4 * AOE * 10000 * SCALE, 9);
    // Without the affix an enemy attack does nothing here.
    const c = bench([member("Sparxie", 4)]);
    c.el.start(); c.el.enemyAttacked();
    expect(c.notes).toHaveLength(1);
  });

  it("Repellency is Pearl's own: a share of what reaches her while she holds Certified Banger, and nothing for anyone else", () => {
    const b = bench([member("Pearl"), member("Sparxie"), member("Kafka", 2, "on")]);
    expect(b.el.offset(0)).toBe(0); // before the battle starts she holds none
    b.el.start();
    expect([b.el.offset(0), b.el.offset(1), b.el.offset(2), b.el.offset(b.aha)]).toEqual([0.6, 0, 0, 0]);
  });

  it("\"Let There Be Laughter\" only when nobody can use an Elation Skill and the Bond's Aha is absent; an idle unit is nobody", () => {
    // Sparkle has an Elation kit and no Elation Skill. Every other roll is under 50%: 5 of the 10 hits land.
    let k = 0;
    const b = bench([member("Sparkle", 2, "on"), member("Sparxie", 2, "off", { idle: true })], { roll: () => (k++ % 2 ? 0.75 : 0.25) });
    expect(elationActors(b.setup, b.allies)).toEqual([{ ally: 0, source: "Elation" }, { ally: b.aha, source: "Let There Be Laughter" }]);
    b.el.start();
    expect(b.notes[0]).toMatchObject({ punchline: 0, text: "Battle start: Aha is here, with no Elation Skill to use." });
    b.el.instant();
    expect(b.hits.map((h) => [h.ally, h.text, h.lucky])).toEqual(Array.from({ length: 5 }, () => [b.aha, "Aha · Let There Be Laughter", false]));
    expect(b.hits[0].amount).toBeCloseTo((ELATION_ASSUMED.laughterMult / 100) * 10000 * SCALE, 9);
    expect(b.said("laughter")).toHaveLength(1);
    expect(b.said("elation")).toHaveLength(0);
    expect(b.said("dispel")).toHaveLength(0);
    // The idle Sparxie is not a participant: no Certified Banger for anyone, and acting gives her nothing.
    expect(b.said("banger")[0].text).toBe("Certified Banger 0 → no one (2 turns).");
    b.el.acted(1);
    expect(b.notes.some((n) => /Sparxie/.test(n.text))).toBe(false);
    // With the Bond's Aha there, Aha uses THEIR own Skill instead.
    const c = bench([member("Sparkle", 2, "on")], { bond: BOND(1) });
    c.el.start(); c.el.instant();
    expect(c.said("laughter")).toHaveLength(0);
    expect(c.hits.every((h) => h.ally === c.aha)).toBe(true);
  });

  it("stops where the fight stops: the rest of an Instant is not played, granted, consumed or paid", () => {
    // The fight ends on the third hit of Sparxie's Elation Skill; Aha (199) and Silver Wolf LV.999 (999) were still to come.
    const b = bench([member("Sparxie"), member("Silver Wolf LV.999", 2, "on")], { bond: BOND(2), roll: () => 0, stopAfterHits: 3 });
    b.el.start();
    b.el.instant();
    expect(b.hits).toHaveLength(3);
    expect(b.said("elation").map((n) => n.ally)).toEqual([0]);
    expect(b.notes.some((n) => n.kind === "banger" || n.kind === "ore" || /consumed|\+/.test(n.text))).toBe(false);
    // Nothing after it either (the recording host throws on a note written after the end).
    b.el.acted(0); b.el.attacked(0); b.el.ultimate(0); b.el.enemyAttacked(); b.el.instant();
    expect(b.hits).toHaveLength(3);
    // With nobody left to hit but the fight still on (the next wave has not arrived), Skills are not used; the Instant still ends.
    const c = bench([member("Sparxie")], { bond: BOND(2) });
    c.el.start();
    c.state.targets = false;
    c.el.instant();
    expect(c.hits).toHaveLength(0);
    expect(c.said("elation")).toHaveLength(0);
    expect(c.said("banger")).toHaveLength(1);
  });

  it("Aha's crystal ore: a 5% roll after each of THEIR Elation Skills, and never a second one", () => {
    const b = bench([member("Sparxie")], { bond: BOND(1), roll: () => 0 });
    b.el.start();
    for (let k = 0; k < 4; k++) b.el.instant();
    expect(b.said("ore")).toHaveLength(1);
    // The roll is the one that follows Aha's Skill of the first Instant.
    expect(b.notes.findIndex((n) => n.kind === "ore")).toBeLessThan(b.notes.findIndex((n) => n.kind === "banger"));
    const never = bench([member("Sparxie")], { bond: BOND(1), roll: () => 0.05 });
    never.el.start();
    for (let k = 0; k < 4; k++) never.el.instant();
    expect(never.said("ore")).toHaveLength(0);
    // No Bond, no Aha Skill, no ore.
    const none = bench([member("Sparxie")], { roll: () => 0 });
    none.el.start(); none.el.instant();
    expect(none.said("ore")).toHaveLength(0);
  });

  it("review: a hit that cannot be played draws no random number, when the fight ends or the wave is cleared part-way through a move", () => {
    // Sparxie's Elation Skill is 1 hit on all enemies and 20 single hits: 21 Lucky Strike rolls when all are played.
    // She has the sheet's base 5% here: a hit with no rate at all is not rolled for in the first place.
    const sparxie = () => member("Sparxie", 2, "off", { lucky: 0.05 });
    const whole = bench([sparxie()]);
    whole.el.start(); whole.el.instant();
    expect([whole.hits.length, whole.state.rolls]).toEqual([21, 21]);
    // The first hit wins the fight: one hit, one roll (the 20 hits that never happened used to roll all the same).
    const won = bench([sparxie()], { stopAfterHits: 1 });
    won.el.start(); won.el.instant();
    expect([won.hits.length, won.state.rolls]).toEqual([1, 1]);
    // The first hit clears the wave and another is to come: one hit, one roll, and the Instant still ends.
    const cleared = bench([sparxie()], { clearAfterHits: 1 });
    cleared.el.start(); cleared.el.instant();
    expect([cleared.hits.length, cleared.state.rolls]).toEqual([1, 1]);
    expect(cleared.said("banger")).toHaveLength(1);
    // "Let There Be Laughter": 10 tries at 50%. Every try lands here; the wave is cleared by the second.
    const laugh = bench([member("Sparkle", 2, "on")], { roll: () => 0.25, clearAfterHits: 2 });
    laugh.el.start(); laugh.el.instant();
    expect([laugh.hits.length, laugh.state.rolls]).toEqual([2, 2]);
    const laughWon = bench([member("Sparkle", 2, "on")], { roll: () => 0.25, stopAfterHits: 2 });
    laughWon.el.start(); laughWon.el.instant();
    expect([laughWon.hits.length, laughWon.state.rolls]).toEqual([2, 2]);
  });

  it("review: Aha's ore is decided by the roll that follows THEIR Skill, not by rolls of hits that were never played", () => {
    // Aha's first hit clears the wave. The ore roll is then the 2nd number drawn. Before, the 6 unplayed hits drew
    // numbers 2 to 7 and the ore was decided by the 8th.
    const drawn = (list: number[]) => { let k = 0; return () => list[k++] ?? 0.99; };
    const eighth = bench([member("Sparkle", 2, "on")], { bond: BOND(1), clearAfterHits: 1, roll: drawn([0.99, 0.99, 0.99, 0.99, 0.99, 0.99, 0.99, 0.01]) });
    eighth.el.start(); eighth.el.instant();
    expect([eighth.hits.length, eighth.state.rolls, eighth.said("ore").length]).toEqual([1, 2, 0]);
    const second = bench([member("Sparkle", 2, "on")], { bond: BOND(1), clearAfterHits: 1, roll: drawn([0.99, 0.01]) });
    second.el.start(); second.el.instant();
    expect([second.hits.length, second.state.rolls, second.said("ore").length]).toEqual([1, 2, 1]);
    // Played in full: 7 Lucky Strike rolls, then the ore roll as the 8th.
    const full = bench([member("Sparkle", 2, "on")], { bond: BOND(1), roll: drawn([0.99, 0.99, 0.99, 0.99, 0.99, 0.99, 0.99, 0.01]) });
    full.el.start(); full.el.instant();
    expect([full.hits.length, full.state.rolls, full.said("ore").length]).toEqual([7, 8, 1]);
    // The fight ended on Aha's first hit: no ore roll at all.
    const ended = bench([member("Sparkle", 2, "on")], { bond: BOND(1), stopAfterHits: 1, roll: drawn([0.99, 0.01]) });
    ended.el.start(); ended.el.instant();
    expect([ended.hits.length, ended.state.rolls, ended.said("ore").length]).toEqual([1, 1, 0]);
  });

  it("review: Pearl's extra hit is spent by the attack that triggers it, also when that attack left nobody to hit", () => {
    const b = bench([member("Pearl"), member("Kafka", 2, "on")], { base: [3000, 8000] });
    b.el.start(); b.el.instant();
    // Kafka's next attack clears the wave: the extra hit has no target and is spent on nothing.
    b.state.targets = false;
    b.el.attacked(1);
    b.state.targets = true;
    // Her attack after that, in the next wave, has no grant left (it used to be paid here, with no Instant in between).
    b.el.attacked(1);
    expect(b.hits).toHaveLength(0);
    // A new Elation Skill grants it again.
    b.el.instant();
    b.el.attacked(1);
    expect(b.hits.map((h) => h.text)).toEqual(["Kafka · Pearl's Elation Skill (next attack)"]);
  });

  it("before the fight there is only preparation information, and the one number that depends on the fight is an estimate", () => {
    const prep = elationPrep([{ name: "Sparxie", stars: 2, spd: 100 }, { name: "Yao Guang", stars: 2, spd: 150 }, { name: "Kafka", stars: 2, spd: 100 }], BOND(2, { spdAmp: 0.1 }), 300);
    // 80 + 150/5 + 100/10, + Yao Guang's 20 at 2★, × Aha's SPD Amplification.
    expect(prep.ahaSpd).toBeCloseTo((80 + 30 + 10 + 20) * 1.1, 9);
    expect(prep).toMatchObject({ active: true, participants: ["Yao Guang", "Sparxie"], punchlineStart: 2, turnsEstimate: 4 });
    expect(Object.keys(prep).sort()).toEqual(["active", "ahaSpd", "bond", "hiddenMmrStart", "participants", "punchlineStart", "turnsEstimate"]);
    expect(elationPrep([{ name: "Kafka", stars: 2, spd: 100 }], null, 300)).toMatchObject({ active: false, turnsEstimate: 0 });
  });
});

// --------------------------------------------------------------------------------------------- whole fights

const play = (input: FightIn, seed = "elation"): FightOut => simulateFight(atStage1(input), createRng(seed));
const ahaActor = (bond: boolean): FighterIn => fa("Aha", 0, 0, { summon: { emoji: "🎭", bond: "Elation", spd: 0, ...(bond ? { once: "bond:Elation" } : {}) } });
const WALL = (): EnemyIn[] => [fe("Wall", 1e9, { atk: 1 })];
/** A fight with Elation: `members` then the Aha actor. Flat (no spread, no Lucky Strike) unless said otherwise. */
function elFight(members: FighterIn[], o: { bond?: AhaState | null; base?: number[]; ahaBase?: number; enemies?: EnemyIn[]; limit?: number | null; flat?: boolean; affixes?: string[]; mmr?: Record<number, MmrTier[]>; reviveCost?: number; boss?: boolean } = {}): FightIn {
  return {
    allies: [...members, ahaActor(!!o.bond)], enemies: o.enemies ?? WALL(), limit: o.limit === undefined ? 300 : o.limit, reviveCost: o.reviveCost ?? 15, boss: !!o.boss, flat: o.flat ?? true, affixes: o.affixes,
    elation: { aha: members.length, bond: o.bond ?? null, base: [...members.map((_, i) => o.base?.[i] ?? 10000), 0], ahaBase: o.ahaBase ?? 10000, cartridge: 1, ...(o.mmr ? { mmr: o.mmr } : {}) },
  };
}
const ELATION_KINDS = ["aha", "elation", "punchline", "banger", "dispel", "laughter", "ore", "mmr"];
const elationHits = (out: FightOut) => { const ids = new Set(out.effects.filter((x) => x.path === "elation").map((x) => x.id)); return out.events.filter((e) => e.kind === "hit" && ids.has(e.effect ?? "")); };
const unitName = (out: FightOut, id?: string) => out.units.find((u) => u.id === id)?.name ?? "";

/** What must hold for Elation in any fight: one Punchline ledger, nothing after the end, a summary that is the events. */
function expectElationLedger(out: FightOut, label: string): void {
  const end = out.events.findIndex((e) => e.kind === "end");
  expect(end, `${label}: the end event is last`).toBe(out.events.length - 1);
  let p: number | null = null, ore = 0, instants = 0, peak = 0, start: number | null = null;
  for (const e of out.events) {
    if (ELATION_KINDS.includes(e.kind) && e.t > out.end) throw new Error(`${label}: Elation event after the end at ${e.t}`);
    if (e.kind === "ore") ore++;
    if (e.kind === "aha") instants++;
    if (e.kind !== "punchline") continue;
    const text = e.text ?? "";
    const gain = /: \+(\d+) Punchline \((\d+)\)$/.exec(text), cut = /^Malevolent Smirk: −(\d+) Punchline \((\d+)\)$/.exec(text);
    if (p === null) { expect(text, label).toMatch(/^Battle start: /); start = e.punchline!; }
    else if (gain) expect(e.punchline, `${label}: ${text}`).toBe(p + Number(gain[1]));
    else if (cut) expect(e.punchline, `${label}: ${text}`).toBe(Math.max(0, p - 10));
    else { expect(text, label).toBe(`${p} Punchline consumed.`); expect(e.punchline, label).toBe(0); }
    p = e.punchline!;
    peak = Math.max(peak, p);
  }
  expect(ore, `${label}: at most one ore`).toBeLessThanOrEqual(1);
  const sum = elationSummary(out);
  if (start === null) { expect(sum, label).toBeNull(); return; }
  const hits = elationHits(out);
  const squad = out.events.filter((e) => e.kind === "hit" && e.from?.startsWith("a") && e.to?.startsWith("e")).reduce((n, e) => n + e.amount!, 0);
  const damage = hits.reduce((n, e) => n + e.amount!, 0);
  expect(sum, label).toMatchObject({ instants, punchlineStart: start, punchlinePeak: peak, ore: ore === 1, luckyStrikes: hits.filter((e) => e.lucky).length });
  // The feed announces a Lucky Strike exactly when the hit was one: the text, the flag and the count are one fact.
  for (const e of hits) expect(/Lucky Strike!/.test(e.text ?? ""), `${label}: "${e.text}" at ${e.t}`).toBe(!!e.lucky);
  expect(sum!.damage, label).toBeCloseTo(damage, 6);
  expect(sum!.share, label).toBeCloseTo(squad > 0 ? damage / squad : 0, 9);
}

describe("Elation in the fight (engine.ts)", () => {
  it("Aha acts on THEIR own SPD from the SPD the Elation characters really act at, and every Instant is one moment in ID order", () => {
    // Silver Wolf LV.999 acts at +50% SPD Amplification (150); Yao Guang's kit acts at 200% SPD (200).
    const team = [fa("Silver Wolf LV.999", 0, 0.5), fa("Sparxie", 0, 0, { place: "off" }), fa("Pearl", 0, 0, { place: "off" }), fa("Yao Guang", 0, 0, { place: "off", profile: { spdMult: 2 } }), fa("Aeon ★ Aha", 0, 0, { stars: 1 })];
    const input = elFight(team, { bond: BOND(2, { spdAmp: 0.2 }) });
    const out = play(input);
    // 80 + 200/5 + 150/10 + 100/20 + 100/40, + Yao Guang's 20 at 2★, × (1 + Aha's 20% SPD Amplification).
    const spd = (80 + 40 + 15 + 5 + 2.5 + 20) * 1.2;
    const aha = out.units.find((u) => u.name === "Aha")!;
    expect(aha.summon!.spd).toBe(Math.round(spd));
    // THEIR own turns, and the extra turns Yao Guang's Ultimates gave (at her Ultimates, not on Aha's SPD).
    const extra = out.events.filter((e) => e.kind === "ultimate" && unitName(out, e.from) === "Yao Guang").map((e) => e.t);
    const all = out.turns!.filter((x) => x.id === aha.id).map((x) => x.t);
    const turns = all.filter((t) => !extra.includes(t));
    expect(extra).toEqual([150, 300]);
    expect(all).toHaveLength(turns.length + extra.length);
    expect(turns).toHaveLength(Math.floor((300 * spd) / 10000));
    turns.forEach((t, k) => expect(t).toBeCloseTo(((k + 1) * 10000) / spd, 9));
    // The first Instant: who used an Elation Skill, in the order the events were written, all at Aha's turn.
    const first = out.events.filter((e) => e.t === turns[0]);
    expect(first.filter((e) => e.kind === "elation").map((e) => unitName(out, e.from))).toEqual(["Pearl", "Yao Guang", "Sparxie", "Aha", "Silver Wolf LV.999", "Aeon ★ Aha"]);
    // 5 at the start, and Yao Guang's Basic ATK at 50 (4 Punchline at 2★) came before Aha's first turn at 51.3.
    expect(first[0]).toMatchObject({ kind: "aha", from: aha.id, punchline: 9 });
    first.forEach((e, k) => { if (k > 0) expect(e.seq).toBe(first[k - 1].seq! + 1); });
    expect(elationSummary(out)).toMatchObject({ ahaSpd: Math.round(spd), instants: all.length, punchlineStart: 5, participants: ["Pearl", "Yao Guang", "Sparxie", "Silver Wolf LV.999", "Aeon ★ Aha"] });
    expectElationLedger(out, "full team");
  });

  it("defect 7: exactly one attacking Aha. THEIR Skill is one registered effect, each use one attack, and it reduces Toughness", () => {
    // Nobody else acts here (the one squadmate is idle), so every hit and every break is Aha's.
    const input = elFight([fa("Bystander", 0, 0, { idle: true })], { bond: BOND(2), ahaBase: 10000, enemies: [fe("Left", 1e9, { atk: 1 }), fe("Right", 1e9, { atk: 1 })] });
    const out = play(input);
    const aha = out.units.find((u) => u.name === "Aha")!;
    expect(out.effects.filter((x) => x.owner === aha.id)).toEqual([{ id: "bond:Elation", owner: aha.id, path: "elation", source: "Interplay of Tragicomedy" }]);
    // No Elation character: Aha's SPD is the formula's 80. Turns at 125 and 250.
    const turns = out.turns!.filter((x) => x.id === aha.id).map((x) => x.t);
    expect(turns).toEqual([125, 250]);
    const dealt = out.events.filter((e) => e.kind === "hit" && e.to?.startsWith("e"));
    expect(dealt.every((e) => e.from === aha.id && e.effect === "bond:Elation")).toBe(true);
    // Each turn: 6 single hits of 125% and one 250% hit shared by both enemies (2 events), all with one attack id.
    for (const t of turns) {
      const now = dealt.filter((e) => e.t === t);
      expect(now).toHaveLength(8);
      expect(new Set(now.map((e) => e.attack)).size).toBe(1);
      // No Elation character, so no Punchline at the start; the 20 Aha gains are consumed when the Instant ends.
      const boost = 1 + 0.16 + 0.08;
      expect(now[0].amount).toBeCloseTo(1.25 * 10000 * SCALE * boost, 9);
      expect(now[7].amount).toBeCloseTo((2.5 * AOE * 10000 * SCALE * boost) / 2, 9);
    }
    expect(new Set(dealt.map((e) => e.attack)).size).toBe(2);
    expect(out.dealt[1]).toBeCloseTo(dealt.reduce((n, e) => n + e.amount!, 0), 6);
    // Toughness: an area attack takes 0.6 off each enemy it reached (engine.ts); a normal enemy has 3.
    const long = play({ ...input, limit: 1000 });
    let tough: number = ENGINE_ASSUMED.toughness.normal, uses = 0;
    while (tough > 0) { tough -= 0.6; uses++; }
    const breaks = long.events.filter((e) => e.kind === "break");
    expect(breaks.length).toBeGreaterThanOrEqual(2);
    expect(breaks.slice(0, 2).map((e) => [e.from, e.t])).toEqual([[aha.id, 125 * uses], [aha.id, 125 * uses]]);
    // The Break belongs to the attack that caused it, and Aha, with no ordinary hit, deals no Break DMG.
    expect(breaks[0].attack).toBe(long.events.find((e) => e.kind === "hit" && e.t === 125 * uses)!.attack);
    expect(long.effects.some((x) => x.owner === aha.id && x.path !== "elation")).toBe(false);
    // 2.0.1's second Aha was a helper of the Elation Bond. Whatever claims the Bond's contribution again is rejected.
    const twice = { ...input, allies: [...input.allies, fa("Aha", 500, 0, { summon: { emoji: "🎭", bond: "Elation", spd: 100, once: "bond:Elation" } })] };
    twice.elation = { ...input.elation!, base: [...input.elation!.base, 0] };
    expect(() => play(twice)).toThrow(/effect "bond:Elation" is already registered/);
    // The rejection is the registry's, by id: the same holds for any other named contribution.
    const other: FightIn = { allies: [fa("A", 100), fa("Drone", 100, 0, { summon: { emoji: "🤖", bond: "Test", spd: 100, once: "bond:Test" } }), fa("Drone II", 100, 0, { summon: { emoji: "🤖", bond: "Test", spd: 100, once: "bond:Test" } })], enemies: WALL(), limit: 300, reviveCost: 15, boss: false };
    expect(() => play(other)).toThrow(/effect "bond:Test" is already registered/);
  });

  it("defect 5: more HP or DMG Mitigation alone leaves every Elation hit exactly as it was", () => {
    const team = (hp: number, mit: number) => [fa("Silver Wolf LV.999", 400, 0.2, { maxHp: 1500 * hp, mit }), fa("Pearl", 300, 0, { place: "off", maxHp: 1500 * hp, mit }), fa("Sparxie", 300, 0.1, { place: "off", maxHp: 1500 * hp, mit, lucky: 0.2 })];
    const enemies = () => [fe("Brute", 1e9, { atk: 120, spd: 140 }), fe("Brute II", 1e9, { atk: 120, spd: 120 })];
    const base = play(elFight(team(1, 0), { bond: BOND(2), flat: false, enemies: enemies() }), "hp");
    const tough = play(elFight(team(4, 0.6), { bond: BOND(2), flat: false, enemies: enemies() }), "hp");
    expect(base.falls).toBe(0);
    // The fights do differ: the squad has more HP and takes less.
    const taken = (o: FightOut) => o.events.filter((e) => e.kind === "hit" && e.to === "a0").reduce((n, e) => n + e.amount!, 0);
    expect(tough.units[0].maxHp).toBe(base.units[0].maxHp * 4);
    expect(taken(tough)).toBeLessThan(taken(base) * 0.5);
    // Every Elation hit: same moment, same attacker, same target, same amount, same Lucky Strike.
    const row = (e: TlEvent) => [e.t, e.from, e.to, e.amount, e.lucky, e.text];
    expect(elationHits(base).length).toBeGreaterThan(50);
    expect(elationHits(tough).map(row)).toEqual(elationHits(base).map(row));
    expect(elationSummary(tough)).toEqual(elationSummary(base));
  });

  it("defect 3: Yao Guang's extra Aha turn and Sparkle's Punchline come from Ultimates that were really cast", () => {
    // Yao Guang's page gives her Ultimate no Energy cost here: the ASSUMED stand-in casts it at the default cost (100).
    // She starts with 50, gains 30 per action: cast on her third turn, at 300.
    const team = [fa("Sparkle", 200, 0, { profile: { ult: { cost: 100, aoe: false } } }), fa("Yao Guang", 0, 0, { place: "off" })];
    const out = play(elFight(team, { limit: 620 }));
    const cast = (name: string) => out.events.filter((e) => e.kind === "ultimate" && unitName(out, e.from) === name);
    expect(cast("Yao Guang").map((e) => e.t)).toEqual([300, 600]);
    const fixed = out.events.filter((e) => e.kind === "aha" && /fixed/.test(e.text ?? ""));
    expect(fixed.map((e) => [e.t, e.punchline])).toEqual([[300, 30], [600, 30]]);
    // The extra turn is the very next thing written after her Ultimate.
    for (const u of cast("Yao Guang")) expect(out.events[u.seq! + 1]).toMatchObject({ kind: "aha", punchline: 30 });
    // The stand-in Ultimate deals nothing of its own and registers no Ultimate effect.
    expect(out.effects.some((x) => x.id === "a1:ultimate")).toBe(false);
    // Sparkle casts more than once; her +20 Punchline (2★) follows the first cast and only that one.
    expect(cast("Sparkle").length).toBeGreaterThan(1);
    const gains = out.events.filter((e) => e.kind === "punchline" && /^Sparkle \(Ultimate\)/.test(e.text ?? ""));
    expect(gains).toHaveLength(1);
    expect(gains[0].t).toBe(cast("Sparkle")[0].t);
    expect(gains[0].seq).toBeGreaterThan(cast("Sparkle")[0].seq!);
    // A fight too short for her to cast has no extra turn at all (2.0.1 forecast one at half the countdown, whatever happened).
    const short = play(elFight(team, { limit: 250 }));
    expect(short.events.some((e) => e.kind === "aha" && /fixed/.test(e.text ?? ""))).toBe(false);
    expect(short.events.some((e) => /Sparkle \(Ultimate\)/.test(e.text ?? ""))).toBe(false);
    expectElationLedger(out, "ultimates");
    expectElationLedger(short, "no ultimates");
  });

  it("defect 3: Hidden MMR changes Silver Wolf LV.999's hits only from the gain that reaches the threshold", () => {
    // 4★ Aha gives 60 Punchline per Skill: 60 → 120 (+1) → 181 at the second Instant (Aha at SPD 100: 100, 200).
    // (A boss has 10 Toughness: nothing is Weakness Broken in this fight, so no hit is raised by that.)
    const input = elFight([fa("Silver Wolf LV.999", 100, 0)], { bond: BOND(4), mmr: { 0: [{ at: 180, mult: 1.5 }] }, limit: 450, enemies: [fe("Wall", 1e9, { atk: 1, boss: true, phases: 1 })] });
    const out = play(input);
    const mmr = out.events.filter((e) => e.kind === "mmr");
    expect(mmr.map((e) => [e.t, e.from, e.mmr])).toEqual([[200, "a0", 181]]);
    // Her turn move: 100 before the threshold (at 100 and, in turn order before Aha, at 200), 150 after it.
    expect(out.events.filter((e) => e.effect === "a0:turn").map((e) => [e.t, e.amount])).toEqual([[100, 100], [200, 100], [300, 150], [400, 150]]);
    // Her Elation Skill in that same Instant comes after the gain: already amplified. 125% to all at 2★, counting 61 Punchline.
    const skill = (t: number) => out.events.find((e) => e.t === t && e.effect === "a0:elation" && /all enemies/.test(e.text ?? ""))!;
    expect(skill(100).amount).toBeCloseTo(1.25 * AOE * 10000 * SCALE * pm(61) * (1 + 0.4 + 0.2), 9);
    expect(skill(200).amount).toBeCloseTo(1.25 * AOE * 10000 * SCALE * pm(61) * (1 + 0.4 + 0.2) * 1.5, 9);
    expect(skill(200).seq).toBeGreaterThan(mmr[0].seq!);
    expect(elationSummary(out)!.hiddenMmr).toBe(60 + out.events.filter((e) => e.kind === "punchline").reduce((n, e) => n + Number(/\+(\d+) Punchline/.exec(e.text ?? "")?.[1] ?? 0), 0));
    // A fight that ends before the threshold never has the bonus (2.0.1 gave it from the first hit when its forecast got there).
    const short = play({ ...input, limit: 150 });
    expect(short.events.some((e) => e.kind === "mmr")).toBe(false);
    expect(short.events.filter((e) => e.effect === "a0:turn").map((e) => e.amount)).toEqual([100]);
    expect(elationSummary(short)!.hiddenMmr).toBe(121);
  });

  it("Malevolent Smirk and Repellency are played where they happen: after an enemy's attack, and on what reaches Pearl", () => {
    // One enemy that attacks at 50, 100, 150… Sparxie 4★ gains 12 Punchline per Basic ATK (at 100, 200).
    const team = () => [fa("Sparxie", 100, 0, { stars: 4, maxHp: 1e6 })];
    const enemies = () => [fe("Jester", 1e9, { atk: 100, spd: 200 })];
    const out = play(elFight(team(), { enemies: enemies(), affixes: ["Malevolent Smirk"] }));
    const plain = play(elFight(team(), { enemies: enemies() }));
    const cuts = out.events.filter((e) => /^Malevolent Smirk/.test(e.text ?? ""));
    // Each cut is at an enemy attack that was really made, right after its hit. With 0 Punchline there is nothing to take.
    const attacks = out.events.filter((e) => e.kind === "hit" && e.from === "e0");
    expect(cuts.length).toBeGreaterThan(0);
    for (const c of cuts) expect(attacks.some((a) => a.t === c.t && a.seq! < c.seq!)).toBe(true);
    expect(cuts[0]).toMatchObject({ t: 50, punchline: 0, text: "Malevolent Smirk: −1 Punchline (0)" });
    expect(plain.events.some((e) => /Malevolent Smirk/.test(e.text ?? ""))).toBe(false);
    // The affix is not a cut on Elation DMG: her Certified Banger hit (168% at 4★, 20 points) is the same either way.
    const banger = (o: FightOut) => o.events.find((e) => e.effect === "a0:elation" && /Certified Banger hit/.test(e.text ?? ""))!;
    expect(banger(out).amount).toBeCloseTo(1.68 * 10000 * SCALE * pm(20), 9);
    expect(banger(out).amount).toBe(banger(plain).amount);
    // But the Punchline an Instant counts is lower, so its hits are.
    const skill = (o: FightOut) => o.events.find((e) => e.effect === "a0:elation" && /all enemies/.test(e.text ?? ""))!;
    expect(skill(out).amount!).toBeLessThan(skill(plain).amount!);
    expectElationLedger(out, "smirk");

    // Repellency: Pearl, holding Certified Banger, takes 40% of a hit; her squadmate takes all of it. An elite hits
    // one ally for its ATK (1000 here) and, every fourth action, both for 60% of it.
    const duo = play(elFight([fa("Pearl", 100, 0, { maxHp: 1e6 }), fa("Kafka", 100, 0, { maxHp: 1e6 })], { enemies: [fe("Elite", 1e9, { elite: true, atk: 1000, spd: 300 })] }));
    const taken = (id: string) => duo.events.filter((e) => e.kind === "hit" && e.to === id && e.from === "e0").map((e) => Math.round(e.amount! * 1e6) / 1e6);
    expect([...new Set(taken("a0"))].sort()).toEqual([240, 400]);
    expect([...new Set(taken("a1"))].sort()).toEqual([1000, 600]);
    // It is not an offensive bonus: the squad's ordinary hits are their own 100 (2.0.1 multiplied every hit by 1.09 for it).
    const ordinary = duo.events.filter((e) => e.effect === "a0:turn" || e.effect === "a1:turn").map((e) => Math.round(e.amount! * 1e6) / 1e6);
    expect(ordinary.length).toBeGreaterThan(4);
    expect([...new Set(ordinary)]).toEqual([100]);
  });

  it("frozen and delayed actors: Punchline comes from the turns really taken, and an Aha Instant frees a frozen Elation ally", () => {
    // The enemy acts at 166.7 and kills Sparxie; Cryogenic Hibernation freezes her for 2 turns.
    const input = elFight([fa("Sparxie", 100, 0, { maxHp: 100 })], { enemies: [fe("Giant", 1e9, { atk: 1e6, spd: 60 })], affixes: ["Cryogenic Hibernation"], limit: 330 });
    const out = play(input);
    const at = (t: number) => out.events.filter((e) => e.t === t);
    const hers = (t: number) => at(t).filter((e) => e.kind === "punchline" && e.from === "a0");
    expect(hers(100).map((e) => e.text)).toEqual(["Sparxie: +4 Punchline (5)"]);
    expect(out.events.filter((e) => e.kind === "fall").map((e) => Math.round(e.t))).toEqual([167]);
    // 200: her turn comes first and is lost to the freeze: no Basic ATK, no Punchline, no Certified Banger hit.
    expect(at(200)[0]).toMatchObject({ kind: "boon", to: "a0", text: "Sparxie is Frozen" });
    expect(hers(200)).toEqual([]);
    expect(at(200).some((e) => e.effect === "a0:turn")).toBe(false);
    // Then Aha's Instant at 200 dispels the second frozen turn, and she uses her Elation Skill in it.
    expect(at(200).find((e) => e.kind === "dispel")!.text).toBe("Crowd Control on Elation allies dispelled (Sparxie).");
    expect(at(200).some((e) => e.kind === "elation" && e.from === "a0")).toBe(true);
    // 300: she acts. Without the dispel this turn would have been frozen too.
    expect(at(300).some((e) => /Frozen/.test(e.text ?? ""))).toBe(false);
    expect(hers(300).map((e) => e.text)).toEqual(["Sparxie: +4 Punchline (5)"]);
    expect(out.events.filter((e) => /Frozen/.test(e.text ?? ""))).toHaveLength(1);
    expectElationLedger(out, "frozen");

    // Delayed: Heavy Footfall pushes her next turn back by 8% each time she is hit (at 50, 100, 150… by a fast enemy).
    const slow = play(elFight([fa("Sparxie", 100, 0, { maxHp: 1e6 })], { enemies: [fe("Stomper", 1e9, { atk: 10, spd: 200 })], affixes: ["Heavy Footfall"], limit: 330 }));
    const turns = slow.events.filter((e) => e.effect === "a0:turn").map((e) => e.t);
    expect(turns[0]).toBeCloseTo(116, 9); // hit at 50 and 100 before her first turn
    expect(turns.length).toBeGreaterThan(1);
    const gains = slow.events.filter((e) => e.kind === "punchline" && e.from === "a0").map((e) => e.t);
    // Her Punchline is written at the moments she really acted, and nowhere else.
    expect(gains).toEqual(turns);
    expect(gains.every((t) => t % 100 !== 0)).toBe(true);
    // Aha is not delayed: THEIR turns stay on THEIR own SPD (100).
    expect(slow.turns!.filter((x) => x.id === "a1").map((x) => x.t)).toEqual([100, 200, 300]);
    expectElationLedger(slow, "delayed");
  });

  it("a fight that ends midway through an Instant: the rest of the Instant never happens", () => {
    // Aha (SPD 80 + 20 + 10 = 110) acts at 90.9, before anyone's first turn. Sparxie's hit on all enemies defeats the only one.
    const input = elFight([fa("Silver Wolf LV.999", 100, 0), fa("Sparxie", 100, 0, { place: "off" })], { bond: BOND(2), enemies: [fe("Mook", 60, { atk: 1 })] });
    const out = play(input);
    expect(out.won).toBe(true);
    expect(out.end).toBeCloseTo(10000 / 110, 9);
    const kinds = out.events.map((e) => e.kind);
    expect(kinds).toEqual(["punchline", "aha", "dispel", "elation", "hit", "kill", "end"]);
    expect(out.events[3]).toMatchObject({ from: "a1", text: "Sparxie: Elation Skill" });
    // 62.5% to all with 2 Punchline and Aha's 2★ stats would deal 96.8; the event records the 60 HP that were there.
    expect(0.625 * AOE * 10000 * SCALE * pm(2) * 1.24).toBeGreaterThan(60);
    expect(out.events[4]).toMatchObject({ from: "a1", to: "e0", amount: 60, effect: "a1:elation" });
    // Not played: Sparxie's 20 single hits, Aha's Skill and Punchline, Silver Wolf LV.999's Skill, Certified Banger, consumption, the ore roll.
    expect(elationSummary(out)).toMatchObject({ instants: 1, participants: ["Sparxie"], punchlineStart: 2, punchlinePeak: 2, ore: false, hiddenMmr: 60 });
    expect(out.dealt).toEqual([0, 60, 0]);
    expectElationLedger(out, "mid-Instant");
  });

  it("a fight that ends before Aha's first turn has no Instant, whatever the estimate said", () => {
    // Everyone is due at 100. The striker is first in the turn order and wins there.
    const team = [fa("Striker", 1000, 0), fa("Sparxie", 100, 0, { place: "off" })];
    const out = play(elFight(team, { bond: BOND(2), enemies: [fe("Mook", 500, { atk: 1 })] }));
    expect([out.won, out.end]).toEqual([true, 100]);
    expect(out.events.map((e) => e.kind)).toEqual(["punchline", "hit", "kill", "end"]);
    expect(elationSummary(out)).toEqual({ ahaSpd: 100, instants: 0, punchlineStart: 1, punchlinePeak: 1, luckyStrikes: 0, participants: [], ore: false, damage: 0, share: 0 });
    // The preparation estimate for this squad says 3 Aha turns in 300 Action Value. It is not a result and pays nothing.
    expect(elationPrep([{ name: "Sparxie", stars: 2, spd: 100 }], BOND(2), 300).turnsEstimate).toBe(3);
    // A fight with no Elation at all has no summary.
    expect(elationSummary(play({ allies: [fa("Striker", 1000)], enemies: [fe("Mook", 500)], limit: 300, reviveCost: 15, boss: false, flat: true }))).toBeNull();
  });

  it("review: a multi-hit Elation Skill that wins on its first hit consumes no random number for the hits it never dealt", () => {
    // Slow squadmates and a slow enemy: Aha's first turn comes before anyone else's. The Skill's hit on all enemies wins.
    const rolls = (name: string) => {
      const rng = createRng("rolls");
      let n = 0;
      // The sheet's base 5%: with no rate at all the hit would not be rolled for.
      const out = simulateFight(elFight([fa(name, 0, -0.5, { place: "off", lucky: 0.05 })], { flat: false, enemies: [fe("Mook", 20, { atk: 1, spd: 20 })] }), () => { n++; return rng(); });
      return { out, n };
    };
    // Sparxie: 1 hit on all enemies, then 20 single hits. Aventurine • Waveflair: the hit on all enemies and nothing else.
    const many = rolls("Sparxie"), one = rolls("Aventurine • Waveflair");
    for (const x of [many, one]) {
      expect(x.out.won).toBe(true);
      expect(x.out.events.map((e) => e.kind)).toEqual(["punchline", "aha", "dispel", "elation", "hit", "kill", "end"]);
    }
    // Two first turns (the character, Aha), the enemy's first turn, one Lucky Strike roll, one hit spread. Sparxie's 20
    // unplayed hits used to draw 20 more, and the same random numbers go on to settlement.
    expect(one.n).toBe(5);
    expect(many.n).toBe(5);
  });

  it("review: Aeon ★ Aha's True DMG is the stated share of DMG really dealt; Rusting Treasury and Weakness Break are not applied to it again", () => {
    // 7-cost Aeon ★ Aha at 1★: 120% to all enemies, then True DMG = 50% of this Instant's DMG. Ten idle pieces of
    // equipment under Rusting Treasury: the squad deals 60%. The Breaker (150 SPD) breaks the enemy's Weakness at 66.7:
    // it takes 10% more until its own turn at 500. Aha (80 + 100/5 = SPD 100) acts at 100.
    const team = () => [fa("Aeon ★ Aha", 0, 0, { stars: 1, cost: 7 }), fa("Breaker", 1, 0.5, { profile: { breaker: 10 } })];
    const out = play({ ...elFight(team(), { enemies: [fe("Target", 1e9, { atk: 1, spd: 20 })], affixes: ["Rusting Treasury"], limit: 120 }), idleItems: 10 });
    expect(out.events.filter((e) => e.kind === "break").map((e) => Math.round(e.t))).toEqual([67]);
    const hers = out.events.filter((e) => e.effect === "a0:elation");
    expect(hers.map((e) => [e.t, e.text])).toEqual([[100, "Aeon ★ Aha · all enemies"], [100, "Aeon ★ Aha · True DMG (50% of this Instant's DMG)"]]);
    expect(hers[0].amount).toBeCloseTo(1.2 * AOE * 10000 * SCALE * pm(1) * 0.6 * (1 + ENGINE_ASSUMED.breakVuln), 9);
    // Half of what was dealt, exactly: before, it was cut to 60% and raised by 10% a second time.
    expect(hers[1].amount).toBeCloseTo(0.5 * hers[0].amount!, 9);
    // The fight that turned on it: 88.19 + 44.10 defeats an enemy with 125 HP (88.19 + 26.46 did not).
    const close = play({ ...elFight([fa("Aeon ★ Aha", 0, 0, { stars: 1, cost: 7 })], { enemies: [fe("Target", 125, { atk: 1, spd: 20 })], affixes: ["Rusting Treasury"] }), idleItems: 10 });
    const dealt = close.events.filter((e) => e.effect === "a0:elation").map((e) => e.amount!);
    expect(dealt[0]).toBeCloseTo(1.2 * AOE * 10000 * SCALE * pm(1) * 0.6, 9);
    expect(dealt[0]).toBeCloseTo(88.19, 2);
    expect(dealt[1]).toBeCloseTo(125 - dealt[0], 9);
    expect([close.won, close.end]).toEqual([true, 100]);
    // Ultimate Instant (200% DMG) is in the DMG already dealt too: the share is still exactly half.
    const boss = play(elFight([fa("Aeon ★ Aha", 0, 0, { stars: 1, cost: 7 })], { enemies: [fe("Boss", 1e9, { atk: 1, spd: 20, boss: true, phases: 1 })], boss: true, limit: 150 }));
    const late = boss.events.filter((e) => e.effect === "a0:elation");
    expect(boss.events.find((e) => /^Ultimate Instant/.test(e.text ?? ""))!.seq).toBeLessThan(late[0].seq!);
    expect(late[0].amount).toBeCloseTo(1.2 * AOE * 10000 * SCALE * pm(1) * 2, 9);
    expect(late[1].amount).toBeCloseTo(0.5 * late[0].amount!, 9);
  });

  it("review: Pearl's extra hit does not outlive the attack that triggers it when that attack clears a wave", () => {
    // Kafka (SPD 160) attacks at 62.5, 125, 187.5, 250. Pearl (SPD 100) gives Aha SPD 100: Instants at 100 and 200.
    const team = [fa("Kafka", 100, 0.6), fa("Pearl", 0, 0, { place: "off" })];
    const out = play(elFight(team, { base: [10000, 1], limit: 260, enemies: [fe("Mook", 180, { atk: 1, spd: 20 }), fe("Wall", 1e9, { atk: 1, spd: 20, wave: 2 })] }));
    expect(out.events.filter((e) => e.kind === "aha").map((e) => e.t)).toEqual([100, 200]);
    expect(out.events.filter((e) => e.effect === "a0:turn").map((e) => e.t)).toEqual([62.5, 125, 187.5, 250]);
    // 125: her attack defeats the last enemy of wave 1. The hit Pearl's Skill granted at 100 has nobody to land on.
    expect(out.events.filter((e) => e.kind === "kill").map((e) => e.t)).toEqual([125]);
    expect(out.events.filter((e) => e.kind === "wave").map((e) => e.t)).toEqual([125]);
    // 187.5: no Instant since, so no extra hit (the grant of 100 used to be paid here). 250: the grant of 200 is.
    const extra = out.events.filter((e) => e.effect === "a0:elation");
    expect(extra.map((e) => [e.t, e.text])).toEqual([[250, "Kafka · Pearl's Elation Skill (next attack)"]]);
    expectElationLedger(out, "pearl across waves");
  });

  it("review: an opening penalty that uses up the countdown ends the fight before Elation starts", () => {
    // Caught in Recollection takes 5 per summon off a countdown of 5: nothing is left.
    const build = (limit: number): FightIn => ({ ...elFight([fa("Sparxie", 100, 0)], { bond: BOND(2), limit, affixes: ["Caught in Recollection"] }), summoned: 1 });
    const out = play(build(5));
    expect(out.events.map((e) => [e.kind, e.text])).toEqual([["boon", "Caught in Recollection: −5 Action Value"], ["end", "Out of Action Value"]]);
    expect([out.won, out.end, out.avLeft]).toEqual([false, 0, 0]);
    expect(out.events.some((e) => ELATION_KINDS.includes(e.kind))).toBe(false);
    // No Punchline, no Certified Banger, no summary to settle from.
    expect(elationSummary(out)).toBeNull();
    expectElationLedger(out, "spent before the start");
    // With anything left, the battle does start.
    const just = play(build(6));
    expect(just.events.slice(0, 2).map((e) => e.kind)).toEqual(["boon", "punchline"]);
    expect(elationSummary(just)).toMatchObject({ punchlineStart: 1, instants: 0 });
    expectElationLedger(just, "1 Action Value left");
  });

  it("review: Malevolent Smirk follows every enemy attack, a Self-Defense strike back included", () => {
    // The enemy's own turn (SPD 20: at 500) never comes: every enemy attack here is a strike back at Sparxie's turn move.
    // Sparxie 4★ (SPD 200) acts at 50, 100, 150, 200 and gains 12 Punchline each time; Aha (SPD 120) at 83.3 and 166.7.
    const build = (affixes: string[]) => elFight([fa("Sparxie", 100, 1, { stars: 4, maxHp: 1e6 })], { enemies: [fe("Guard", 1e9, { atk: 100, spd: 20 })], affixes, limit: 200 });
    const out = play(build(["Self-Defense", "Malevolent Smirk"]));
    const back = out.events.filter((e) => e.effect === "e0:self-defense");
    expect(back.map((e) => [e.t, e.from, e.to, e.amount])).toEqual([[50, "e0", "a0", 100], [100, "e0", "a0", 100], [150, "e0", "a0", 100], [200, "e0", "a0", 100]]);
    expect(new Set(back.map((e) => e.attack)).size).toBe(4);
    // One cut per strike back, written right after it: 1 → 0; (Instant) 1 → 0; 12 → 2; (Instant) 1 → 0.
    expect(back.map((e) => out.events[e.seq! + 1].text)).toEqual(["Malevolent Smirk: −1 Punchline (0)", "Malevolent Smirk: −1 Punchline (0)", "Malevolent Smirk: −10 Punchline (2)", "Malevolent Smirk: −1 Punchline (0)"]);
    expect(out.events.filter((e) => /^Malevolent Smirk/.test(e.text ?? ""))).toHaveLength(4);
    // The first Instant counts the 12 she gained after the cut, the second 2 + 12.
    expect(out.events.filter((e) => e.kind === "aha").map((e) => e.punchline)).toEqual([12, 14]);
    expectElationLedger(out, "self-defense and smirk");
    // Each affix alone: a strike back with no cut, and no strike back at all.
    const alone = play(build(["Self-Defense"]));
    expect(alone.events.filter((e) => e.effect === "e0:self-defense")).toHaveLength(4);
    expect(alone.events.some((e) => /Malevolent Smirk/.test(e.text ?? ""))).toBe(false);
    expect(alone.events.filter((e) => e.kind === "aha").map((e) => e.punchline)).toEqual([13, 25]);
    expect(play(build(["Malevolent Smirk"])).events.some((e) => /Malevolent Smirk/.test(e.text ?? "") || e.from === "e0")).toBe(false);
  });

  it("review: Repellency offsets every way an enemy damages Pearl: an attack, a Self-Defense strike back and a Magma Bombardment burn", () => {
    const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
    // Self-Defense. The enemy's own turn never comes (SPD 20: at 500); each strike back is 100% of its ATK (1000)
    // after the target's DMG Mitigation. Pearl (25% here) takes 1000 × 75% × 40%; Kafka takes all of it.
    const sd = play(elFight([fa("Pearl", 100, 0, { maxHp: 1e6, mit: 0.25 }), fa("Kafka", 100, 0, { maxHp: 1e6 })], { enemies: [fe("Guard", 1e9, { atk: 1000, spd: 20 })], affixes: ["Self-Defense"], limit: 250 }));
    const back = (id: string) => sd.events.filter((e) => e.effect === "e0:self-defense" && e.to === id).map((e) => [e.t, r6(e.amount!)]);
    expect(back("a0")).toEqual([[100, 300], [200, 300]]);
    expect(back("a1")).toEqual([[100, 1000], [200, 1000]]);

    // Magma Bombardment: an enemy's hit leaves a burn of 12% of Max HP (120 of 1000) at the start of each of the
    // target's next 3 turns. The enemy (SPD 125) attacks at 80 and 160; the character acts at 100 and 200.
    const burnt = (name: string, atk: number) => play(elFight([fa(name, 100, 0, { place: "off", maxHp: 1000 })], { enemies: [fe("Magma", 1e9, { atk, spd: 125 })], affixes: ["Magma Bombardment"], limit: 230, reviveCost: 35 }));
    const taken = (o: FightOut) => o.events.filter((e) => e.kind === "hit" && e.to === "a0" && e.from === "e0").map((e) => [e.t, e.effect, r6(e.amount!)]);
    // Pearl holds Certified Banger from the start: 1150 × 40% = 460 per attack, and 120 × 40% = 48 per burn.
    // 1000 − 460 − 48 − 460 = 32 HP: she is still standing. The burns at 200 take 31 between them (a burn cannot defeat).
    const pearl = burnt("Pearl", 1150);
    expect(taken(pearl)).toEqual([[80, "e0:enemy", 460], [100, "e0:burn", 48], [160, "e0:enemy", 460], [200, "e0:burn", 31]]);
    expect([pearl.falls, pearl.penalty, pearl.avLeft]).toEqual([0, 0, 0]);
    expect(pearl.events.some((e) => e.kind === "fall" || e.kind === "revive")).toBe(false);
    // The burn used to reach her in full (120): 1000 − 460 − 120 = 420 HP, and the attack at 160 knocked her down for
    // 35 Action Value. That is what happens to a character without Repellency taking the same 460 per attack.
    const kafka = burnt("Kafka", 460);
    expect(taken(kafka).slice(0, 3)).toEqual([[80, "e0:enemy", 460], [100, "e0:burn", 120], [160, "e0:enemy", 420]]);
    expect([kafka.falls, kafka.penalty]).toEqual([1, 35]);
    expect(kafka.events.filter((e) => e.kind === "fall").map((e) => e.t)).toEqual([160]);
    // The burn events still belong to the enemy attack that set them.
    for (const o of [pearl, kafka]) for (const e of o.events.filter((x) => x.effect === "e0:burn")) expect(o.events.some((x) => x.effect === "e0:enemy" && x.attack === e.attack && x.t < e.t)).toBe(true);
    expectElationLedger(pearl, "pearl burnt");
  });

  it("a suppressed Lucky Strike cannot increase a fractional hit or change a loss into a win", () => {
    // On f07a4cc the discarded multiplier raised 20 hits from 0.766 to 1 and won the 18 HP fight.
    for (const affix of ["Backend Shutdown", "Stalled on Repeat"]) {
      const fight = (lucky: number) => simulateFight(elFight([fa("Sparxie", 1, -0.5, { stars: 1, place: "off", lucky })], {
        flat: false, limit: 120, base: [500], affixes: [affix],
        enemies: [fe("Wall", 18, { atk: 0, spd: affix === "Backend Shutdown" ? 20 : 700 })],
      }), () => 0.5);
      const ordinary = fight(0), guaranteed = fight(0.95);
      expect(elationHits(ordinary)[1].amount).toBeCloseTo(0.25 * 500 * SCALE * pm(1), 9);
      expect(elationHits(guaranteed)).toEqual(elationHits(ordinary));
      expect(elationSummary(guaranteed)!.luckyStrikes).toBe(0);
      expect(guaranteed.won).toBe(false);
    }
  });

  it("review: an Elation hit announces a Lucky Strike only when the engine resolved one: text, flag and summary agree under a Shutdown and Stalled on Repeat", () => {
    // Sparxie's every roll is a Lucky Strike (rate 100%). She acts at SPD 50 (about 200); Aha (SPD 80 + 50/5 = 90)
    // at about 110 and 221. So her first attack is her Elation Skill in the first Instant: 62.5% to all, then 20 hits.
    const build = (place: "on" | "off", affixes: string[], enemySpd = 20): FightIn => elFight([fa("Sparxie", 100, -0.5, { place, lucky: 1 })], { flat: false, affixes, enemies: [fe("Wall", 1e9, { atk: 1, spd: enemySpd })] });
    const said = (e: TlEvent) => /Lucky Strike!/.test(e.text ?? "");
    for (const [place, affix] of [["on", "Frontend Shutdown"], ["off", "Backend Shutdown"]] as const) {
      const out = play(build(place, [affix]), `shutdown:${affix}`);
      const hits = elationHits(out);
      // The Shutdown leaves the first attack 1 DMG a hit and takes its Lucky Strikes: none is flagged, none is announced.
      const first = hits.filter((e) => e.t < 150);
      expect(first.map((e) => e.text), affix).toEqual(["Sparxie · all enemies", ...Array.from({ length: 20 }, () => "Sparxie · hit")]);
      expect(first.every((e) => e.amount === 1 && e.lucky === false), affix).toBe(true);
      expect(new Set(first.map((e) => e.attack)).size, affix).toBe(1);
      // After it: her Certified Banger hit (about 200) and the second Instant's 21 hits, every one a Lucky Strike.
      const later = hits.filter((e) => e.t >= 150);
      expect(later.map((e) => e.text), affix).toEqual(["Sparxie · Certified Banger hit (Lucky Strike!)", "Sparxie · all enemies (Lucky Strike!)", ...Array.from({ length: 20 }, () => "Sparxie · hit (Lucky Strike!)")]);
      expect(later.every((e) => e.lucky === true && e.amount! > 1), affix).toBe(true);
      expect(elationSummary(out)!.luckyStrikes, affix).toBe(22);
      expect(hits.filter(said), affix).toHaveLength(22);
      expectElationLedger(out, affix);
      // The other Shutdown does not reach her: all 43 hits are Lucky Strikes and say so.
      const other = play(build(place === "on" ? "off" : "on", [affix]), `shutdown:${affix}`);
      expect(elationHits(other).filter((e) => e.lucky && said(e)), affix).toHaveLength(43);
      expect(elationSummary(other)!.luckyStrikes, affix).toBe(43);
    }
    // Stalled on Repeat: the enemy (SPD 700) has acted 7 times by 102, so the first Instant's Skill is stalled.
    const stalled = play(build("on", ["Stalled on Repeat"], 700), "stalled");
    const hits = elationHits(stalled);
    const first = hits.filter((e) => e.t < 150);
    expect(first).toHaveLength(21);
    expect(first.every((e) => e.amount === 1 && e.lucky === false && !said(e))).toBe(true);
    expect(hits.some((e) => e.lucky)).toBe(true);
    expect(elationSummary(stalled)!.luckyStrikes).toBe(hits.filter(said).length);
    expectElationLedger(stalled, "stalled");
    // A run's own board (the reviewer's case): the feed and the report agree with either Shutdown.
    for (const affix of ["Frontend Shutdown", "Backend Shutdown"]) {
      const { input } = assembled(scenario("elation-bond5-aha2"));
      const out = play({ ...input, affixes: [...(input.affixes ?? []), affix] }, `board:${affix}`);
      expect(elationHits(out).some((e) => e.amount! <= 1 && !e.lucky), affix).toBe(true);
      expectElationLedger(out, `elation-bond5-aha2 + ${affix}`);
    }
  });

  it("an idle or wrongly placed Elation character gives no Elation: no Skill, no Punchline, no Aha SPD", () => {
    const team = (idle: boolean) => [fa("Kafka", 100, 0), fa("Yao Guang", idle ? 0 : 100, 0, { place: "on", idle }), fa("Sparxie", 100, 0, { place: "off" })];
    const withHer = play(elFight(team(false), { bond: BOND(2) })), without = play(elFight(team(true), { bond: BOND(2), base: [10000, 0, 10000] }));
    // With her: 80 + 100/5 + 100/10 + her 20. Without: 80 + 100/5.
    expect([elationSummary(withHer)!.ahaSpd, elationSummary(without)!.ahaSpd]).toEqual([130, 100]);
    expect(elationSummary(without)).toMatchObject({ punchlineStart: 1, participants: ["Sparxie"] });
    expect(without.events.some((e) => e.from === "a1")).toBe(false);
    expect(without.effects.some((x) => x.owner === "a1")).toBe(false);
    expect(without.events.some((e) => /Yao Guang/.test(e.text ?? ""))).toBe(false);
  });

  it("no Elation event after the end, one Punchline ledger and an event-derived summary, over many seeded fights", () => {
    const squads: { name: string; build: () => FightIn }[] = [
      { name: "bond", build: () => elFight([fa("Silver Wolf LV.999", 500, 0.2, { lucky: 0.2 }), fa("Aventurine • Waveflair", 400, 0, { maxHp: 900 }), fa("Sparkle", 400, 0.1, { profile: { ult: { cost: 100, aoe: true } } }), fa("Sparxie", 300, 0.3, { place: "off", lucky: 0.3, luckyDmg: 0.4 }), fa("Yao Guang", 300, 0, { place: "off", profile: { spdMult: 1.6 } })],
        { bond: BOND(2), flat: false, mmr: { 0: [{ at: 180, mult: 1.2 }, { at: 240, mult: 1.4 }] }, enemies: [...Array.from({ length: 3 }, (_, i) => fe(`Grunt ${i}`, 9000, { atk: 400, spd: 130 })), fe("Elite", 30000, { elite: true, wave: 2, atk: 500, spd: 120 })] }) },
      { name: "pearl", build: () => elFight([fa("Kafka", 600, 0, { maxHp: 700 }), fa("Feixiao", 500, 0.2, { maxHp: 700 }), fa("Pearl", 300, 0, { place: "off" })], { flat: false, enemies: [fe("Boss", 60000, { boss: true, phases: 2, atk: 600, spd: 140 })], boss: true, limit: 360 }) },
      { name: "laughter", build: () => elFight([fa("Sparkle", 500, 0, { maxHp: 600 }), fa("Feixiao", 500, 0)], { flat: false, enemies: Array.from({ length: 4 }, (_, i) => fe(`Grunt ${i}`, 6000, { atk: 500, spd: 150, wave: i < 2 ? 1 : 2 })) }) },
      { name: "open", build: () => elFight([fa("Sparxie", 800, 0.2), fa("Aeon ★ Aha", 600, 0, { stars: 1, cost: 7 })], { bond: BOND(3), flat: false, limit: null, enemies: [fe("Dummy", 40000, { atk: 100 })] }) },
    ];
    const affixSets = [[], ["Malevolent Smirk"], ["Lost Luck", "Cryogenic Hibernation", "Overheat Protection"], ["Stalled on Repeat", "Heavy Footfall", "Malevolent Smirk", "Lead by Example"], ["Frontend Shutdown", "Backend Shutdown", "Self-Defense", "Magma Bombardment"]];
    let fights = 0, won = 0, lost = 0, ores = 0;
    for (const s of squads) for (const affixes of affixSets) for (let k = 0; k < 12; k++) {
      const input = { ...s.build(), affixes };
      const label = `${s.name} [${affixes.join(", ")}] #${k}`;
      const out = play(input, `ledger:${label}`);
      expectElationLedger(out, label);
      // The same seed gives the same fight.
      if (k === 0) expect(play(input, `ledger:${label}`).events).toEqual(out.events);
      fights++; if (out.won) won++; else lost++;
      if (elationSummary(out)!.ore) ores++;
    }
    expect(fights).toBe(240);
    // The sweep covers fights that end early and fights that run out of time, with and without a played ore.
    expect(won).toBeGreaterThan(20);
    expect(lost).toBeGreaterThan(20);
    expect(ores).toBeGreaterThan(0);
    expect(ores).toBeLessThan(fights / 2);
  });
});

// --------------------------------------------------------------------------------------------- assembly and settlement

const scenario = (name: string): RunState => SCENARIOS.find((s) => s.name === name)!.state();
/** The fight a run's board would be given (assembled exactly as battle() does it) and the squad it was built from. */
function assembled(s0: RunState, pack: CwPack = SP) {
  const [s1, rng] = step(s0);
  const kind = nodeKind(s1);
  const tp = teamPower(s1, pack);
  return { tp, input: buildFight(s1, pack, tp, kind, rng).input };
}
const wearing = (s: RunState, item: string): RunState => ({ ...s, on: s.on.map((u) => (u ? { ...u, items: [...u.items, item] } : u)), off: s.off.map((u) => (u ? { ...u, items: [...u.items, item] } : u)) });

describe("Elation in assembly and settlement (fight/assemble.ts, run.ts)", () => {
  it("defect 7: the assembled fight has one Aha, and the Elation Bond adds no second attacker", () => {
    const { tp, input } = assembled(scenario("elation-bond5-aha2"));
    expect(tp.ahaStar).toBe(2);
    expect(input.allies.filter((a) => a.name === "Aha")).toHaveLength(1);
    expect(input.allies.filter((a) => a.summon?.bond === "Elation")).toHaveLength(1);
    const aha = input.allies[input.elation!.aha];
    expect(aha).toMatchObject({ name: "Aha", hit: 0, summon: { bond: "Elation", once: "bond:Elation" } });
    // 2.0.1 also listed Aha among the Bond's summons, as a helper that hit with 2% of the squad's Strength per star.
    expect(tp.summons.some((m) => m.bond === "Elation")).toBe(false);
    expect(tp.effects.find((e) => e.bond === "Elation")!.summons).toEqual([]);
    // Without the Bond, Aha still keeps time for the Elation characters but claims no Bond contribution.
    const lone = assembled(scenario("elation-pearl")).input;
    expect(lone.allies.filter((a) => a.name === "Aha")).toHaveLength(1);
    expect(lone.allies[lone.elation!.aha].summon!.once).toBeUndefined();
    expect(lone.elation!.bond).toBeNull();
  });

  it("defect 5: an Elation hit stands on own offensive Strength; HP, DMG Mitigation, SPD and Lucky Strike are not in it", () => {
    const plain = assembled(scenario("elation-bond5-aha2"));
    const el = plain.input.elation!;
    // Each character: their resolved offence × the display scale. Aha: the mean of the eligible fighters' (ASSUMED).
    plain.tp.per.forEach((p, i) => expect(el.base[i]).toBe(p.offense * ENGINE_ASSUMED.dmgScale));
    expect(el.ahaBase).toBeCloseTo((plain.tp.per.reduce((n, p) => n + p.offense, 0) / plain.tp.per.length) * ENGINE_ASSUMED.dmgScale, 9);
    expect(el.base.slice(plain.tp.per.length).every((x) => x === 0)).toBe(true);
    // Tin Shield: DMG Mitigation 10% and HP Amplification 20%, on everyone.
    const shield = assembled(wearing(scenario("elation-bond5-aha2"), "Tin Shield"));
    expect(shield.input.allies[0].maxHp).toBeGreaterThan(plain.input.allies[0].maxHp);
    expect(shield.input.allies[0].mit).toBeGreaterThan(plain.input.allies[0].mit);
    expect(shield.tp.power).toBeGreaterThan(plain.tp.power); // the display estimate does count them
    expect(shield.input.elation).toEqual(plain.input.elation);
    // Roller Skates (SPD Amplification 5%) and Lucky Clover (Lucky Strike Rate 10%): the fighters change, the base does not.
    for (const item of ["Roller Skates", "Lucky Clover"]) {
      const worn = assembled(wearing(scenario("elation-bond5-aha2"), item));
      expect(worn.input.allies[0], item).not.toEqual(plain.input.allies[0]);
      expect(worn.input.elation!.base, item).toEqual(el.base);
      expect(worn.input.elation!.ahaBase, item).toBe(el.ahaBase);
    }
    // Trailblaze Store purchases of DMG Mitigation: the same.
    const bought = assembled({ ...scenario("elation-bond5-aha2"), tsr: { ...scenario("main-store-stats").tsr!, stats: { spd: 0, mitigation: 30, lucky: 0 } } });
    expect(bought.input.allies[0].mit).toBeGreaterThan(plain.input.allies[0].mit);
    expect(bought.input.elation).toEqual(plain.input.elation);
    // An offensive item does raise it: Folding Knife is On-Field Strength 10%.
    const knife = assembled(wearing(scenario("elation-bond5-aha2"), "Folding Knife"));
    expect(knife.input.elation!.base[0]).toBeGreaterThan(el.base[0]);
    // Pearl's Repellency is no longer a multiplier on the squad's hits: a squadmate hits the same whether the third
    // member is Pearl or Welt (both are Stellaron Hunters in this pack, so the Bond stays as it is).
    const withPearl = assembled(scenario("elation-pearl"));
    const s = scenario("elation-pearl");
    const noPearl = assembled({ ...s, off: s.off.map((u) => (u?.name === "Pearl" ? { ...u, name: "Welt" } : u)) });
    expect(noPearl.input.elation).toBeUndefined();
    expect(withPearl.input.allies[0].name).toBe("Kafka");
    expect(withPearl.input.allies[0].hit).toBe(noPearl.input.allies[0].hit);
  });

  it("\"acts at X% SPD\" has one source, the character's page: the character acts at it and Aha's SPD follows", () => {
    // 2.0.1 kept a second copy of that number in the Elation table for its forecast; the fighter itself used the page.
    const page = { ...SP.info!["Yao Guang"], abilities: [{ group: "Off Field", list: [{ name: "Decalight Unveils All", types: ["Skill (Change)"], effect: "Use during action. Yao Guang acts at 160%/200%/240% SPD." }] }] };
    const paged: CwPack = { ...SP, info: { ...SP.info, "Yao Guang": page } };
    const plain = assembled(scenario("elation-yao-guang")), fast = assembled(scenario("elation-yao-guang"), paged);
    const of = (x: ReturnType<typeof assembled>, name: string) => x.input.allies.find((a) => a.name === name)!;
    expect(of(plain, "Yao Guang").profile?.spdMult).toBeUndefined();
    expect(of(fast, "Yao Guang").profile!.spdMult).toBe(2); // 200% at 2★
    // Aha's SPD from the SPD the two Elation characters act at, plus Yao Guang's 20 at 2★ (the Bond is not active: no Aha stats).
    const acts = (a: FighterIn) => ENGINE_ASSUMED.baseSpd * (1 + a.spd) * (a.profile?.spdMult ?? 1);
    for (const x of [plain, fast]) expect(x.tp.elation.ahaSpd).toBeCloseTo(ahaSpeed([acts(of(x, "Silver Wolf LV.999")), acts(of(x, "Yao Guang"))], 20, 0), 9);
    expect(fast.tp.elation.ahaSpd).toBeGreaterThan(plain.tp.elation.ahaSpd + 10);
    // The fight works it out again from the fighters it was given and comes to the same number.
    const out = simulateFight(fast.input, createRng("acts at"));
    expect(out.units.find((u) => u.name === "Aha")!.summon!.spd).toBe(Math.round(fast.tp.elation.ahaSpd));
    expect(elationSummary(out)!.ahaSpd).toBe(Math.round(fast.tp.elation.ahaSpd));
  });

  it("the Hidden MMR thresholds handed to the fight are Silver Wolf LV.999's kit and Awesome Shades, as DMG and nothing before the fight", () => {
    const { tp, input } = assembled(scenario("elation-silver-wolf-mmr"));
    const sw = tp.per.findIndex((p) => p.name === "Silver Wolf LV.999");
    const tiers = input.elation!.mmr![sw];
    // Her kit's DMG Amplification at 180, and Awesome Shades Lv. 2 adding more at 180, 240 and 300.
    expect(tiers.map((x) => x.at)).toEqual([180, 240, 300]);
    expect(tiers[0].mult).toBeGreaterThan(1);
    expect(tiers[1].mult).toBeGreaterThan(tiers[0].mult);
    expect(tiers[2].mult).toBeGreaterThan(tiers[1].mult);
    // Her resolved offence is what it is with no Hidden MMR bonus at all: the same as without the Shades' tiers reached.
    const bare = assembled({ ...scenario("elation-silver-wolf-mmr"), on: scenario("elation-silver-wolf-mmr").on.map((u) => (u?.name === "Silver Wolf LV.999" ? { ...u, items: [] } : u)) });
    expect(tp.per[sw].offense).toBe(bare.tp.per[sw].offense);
    expect(bare.input.elation!.mmr![sw].map((x) => x.at)).toEqual([180]);
    expect(tp.elation.hiddenMmrStart).toBe(60);
  });

  it("settlement: the report and the ore are the fight's own events, worked out here from the event list and compared", () => {
    const boards = ["elation-bond3-aha1", "elation-bond5-aha2", "elation-silver-wolf-mmr", "elation-malevolent-smirk", "elation-bond5-boss-early-win", "elation-pearl", "elation-sparkle-laughter"];
    let withOre = 0, withoutOre = 0, fights = 0, early = 0;
    for (const name of boards) for (let tick = 0; tick < 16; tick++) {
      const s0 = { ...scenario(name), tick };
      const after = battle(s0, SP);
      const report = after.last!;
      const tl = report.timeline as FightOut;
      const label = `${name} tick ${tick}`;
      fights++;
      // Worked out from the events alone.
      const kinds = (k: string) => tl.events.filter((e) => e.kind === k);
      const ore = kinds("ore").length;
      const gained = kinds("punchline").reduce((n, e) => n + Number(/: \+(\d+) Punchline/.exec(e.text ?? "")?.[1] ?? 0), 0);
      const hasMmr = tl.units.some((u) => u.name === "Silver Wolf LV.999" && !u.idle);
      const elationIds = new Set(tl.effects.filter((x) => x.path === "elation").map((x) => x.id));
      const hits = tl.events.filter((e) => e.kind === "hit" && elationIds.has(e.effect ?? ""));
      const used = [...new Set(kinds("elation").map((e) => unitName(tl, e.from)).filter((n) => n !== "Aha"))];
      expect(ore, label).toBeLessThanOrEqual(1);
      expect(report.elation, label).toEqual({
        instants: kinds("aha").length, ahaSpd: tl.units.find((u) => u.name === "Aha")!.summon!.spd,
        punchlineStart: kinds("punchline")[0].punchline, punchlinePeak: Math.max(...kinds("punchline").map((e) => e.punchline!)),
        luckyStrikes: hits.filter((e) => e.lucky).length, participants: used,
        share: expect.any(Number), hiddenMmr: hasMmr ? 60 + gained : undefined,
        damage: Math.round(hits.reduce((n, e) => n + e.amount!, 0)), ore: ore === 1,
      });
      // The ore: one crystal ore in the bag when, and only when, the drop was played.
      expect(report.ores, label).toHaveLength(ore);
      expect(after.bag.filter((x) => /Crystal Ore/.test(x)).length - s0.bag.filter((x) => /Crystal Ore/.test(x)).length, label).toBe(ore);
      expectElationLedger(tl, label);
      if (ore) withOre++; else withoutOre++;
      if (kinds("aha").length <= 1) early++;
    }
    expect(fights).toBe(112);
    expect(withOre).toBeGreaterThan(0);
    expect(withoutOre).toBeGreaterThan(0);
    // Fights that end at or before the first Instant are in the sweep: 2.0.1 paid their forecast ore and bonuses anyway.
    expect(early).toBeGreaterThan(0);
  }, 120_000); // 112 settlements including odds replays took 2.2 s alone and 6.2 s in the parallel suite.

  it("the squad's estimate holds no Elation number: the same board is as strong on paper whatever the fight's luck", () => {
    const a = teamPower({ ...scenario("elation-bond5-aha2"), tick: 1 }, SP), b = teamPower({ ...scenario("elation-bond5-aha2"), tick: 9 }, SP);
    // 2.0.1 seeded its forecast with the tick, so the estimate and every bonus built on it moved with it.
    expect(a.power).toBe(b.power);
    expect(a.per.map((p) => p.offense)).toEqual(b.per.map((p) => p.offense));
    expect(a.elation).toEqual(b.elation);
    expect("elationPower" in a).toBe(false);
  });
});
