/**
 * Currency Wars 3.0, stage 2: seeded character fights for golden-stage2.json (cw-golden-stage2.test.ts).
 *
 * These are apart from the 48 scenarios of scenarios.ts on purpose: that harness, its golden file and the frozen 2.0.1
 * baseline stay as they are. Every fight here is simulateFight() alone, on a seeded generator, with the kits of the
 * offline stage 2 roster (roster-stage2.ts) or a profile written out in full. The record keeps the assembled input, so
 * a change to how a page is read shows in `input` and a change to how it is played shows in `fight`.
 *
 * The fixture amounts are test scaffolding, not evidence for any character (see roster-stage2.ts).
 */
import { simulateFight, type FightIn, type FightOut, type FighterIn, type Profile } from "../../../currencywars/engine";
import type { Hit } from "../../../currencywars/moves";
import { profileFor, profileOf, profileSummary } from "../../../currencywars/profiles";
import { createRng } from "../../../warp/simulator";
import { fa, fe } from "./packs";
import { STAGE2_PACK, STAGE2_SYNTHETIC } from "./roster-stage2";
import { canon, plainFight, pretty, type Json } from "./scenarios";

export interface Stage2Case { name: string; about: string; seed: string; input: FightIn }

const hit = (mult: number, target: Hit["target"], count = 1): Hit => ({ mult, target, count, stat: "ATK", raw: mult });
/** A roster character with the kit their fixture page gives them. */
export const kit = (name: string, stars: 1 | 2 | 3, place: "on" | "off", hitSize: number, extra: Partial<FighterIn> = {}): FighterIn => {
  const cost = STAGE2_PACK.characters.find((c) => c.name === name)!.cost;
  return fa(name, hitSize, 0, { cost, stars, place, profile: profileFor(STAGE2_PACK, name, stars, place, cost), ...extra });
};
/** An invented page of roster-stage2.ts (STAGE2_SYNTHETIC), read like any character's. */
const synthetic = (name: string, stars: 1 | 2 | 3, place: "on" | "off", hitSize: number, extra: Partial<FighterIn> = {}): FighterIn => {
  const info = STAGE2_SYNTHETIC[name];
  return fa(name, hitSize, 0, { cost: info.cost, stars, place, profile: profileOf(info, name, stars, place, info.cost), ...extra });
};
const own = (name: string, hitSize: number, profile: Profile, extra: Partial<FighterIn> = {}): FighterIn => fa(name, hitSize, 0, { profile, ...extra });
const line = (n: number, hp: number, extra: Parameters<typeof fe>[2] = {}, wave = 1) => Array.from({ length: n }, (_, i) => fe(`Foe ${wave}.${i + 1}`, hp, { atk: 120, wave, ...extra }));
const fight = (allies: FighterIn[], enemies: FightIn["enemies"], more: Partial<FightIn> = {}): FightIn => ({ allies, enemies, limit: 400, reviveCost: 15, boss: false, ...more });

const DAN = "Dan Heng • Imbibitor Lunae";

/** In a fixed order; a name is never reused. */
export const STAGE2_CASES: Stage2Case[] = [
  { name: "s2-dan-counter-wave", seed: "cw3:s2:dan-wave",
    about: "Dan Heng • Imbibitor Lunae (On-Field) beside a plain attacker against a wave of four and a second of two: who his Counter answers, after how many attacks, and whom it hits",
    input: fight([kit(DAN, 2, "on", 300, { maxHp: 6000 }), fa("Guard", 250, 0, { maxHp: 6000 })], [...line(4, 9000, { spd: 160 }), ...line(2, 6000, { spd: 160 }, 2)]) },
  { name: "s2-dan-counter-alone-boss", seed: "cw3:s2:dan-boss",
    about: "Dan Heng • Imbibitor Lunae alone against a two-phase boss with two adds: every enemy attack is on him, the boss's area attack included",
    input: fight([kit(DAN, 2, "on", 300, { maxHp: 9000 })], [fe("Add 1", 12000, { atk: 100, spd: 140 }), fe("Warden", 60000, { boss: true, phases: 2, atk: 260, spd: 150 }), fe("Add 2", 12000, { atk: 100, spd: 140 })], { boss: true, limit: 450 }) },
  { name: "s2-dan-counter-flat", seed: "cw3:s2:dan-flat",
    about: "the same Counter in a flat fight (no spread, no Lucky Strike) against a row of five, for exact amounts and hit order",
    input: fight([kit(DAN, 1, "on", 100, { maxHp: 1e6 })], line(5, 1e6, { spd: 200 }), { flat: true, limit: 300 }) },
  { name: "s2-evernight-other-targets", seed: "cw3:s2:evernight",
    about: 'Evernight (Off-Field) with Evey\'s "primary target … other enemy targets" attack behind a plain On-Field attacker, against a row of five',
    input: fight([fa("Front", 300, 0, { maxHp: 5000 }), kit("Evernight", 2, "off", 280)], line(5, 5000, { spd: 110 })) },
  { name: "s2-feixiao-except-primary", seed: "cw3:s2:feixiao",
    about: 'Feixiao (On-Field), whose page words the other targets as "all enemy targets except the primary target", against a row of four',
    input: fight([kit("Feixiao", 2, "on", 320, { maxHp: 5000 })], line(4, 6000, { spd: 110 })) },
  { name: "s2-jade-adjacent", seed: "cw3:s2:jade",
    about: "Jade (Off-Field): one designated enemy and its adjacent targets, against a row of five (adjacent stays adjacent)",
    input: fight([fa("Front", 300, 0, { maxHp: 5000 }), kit("Jade", 2, "off", 260)], line(5, 5000, { spd: 110 })) },
  { name: "s2-topaz-adjacent-rider", seed: "cw3:s2:topaz",
    about: 'Topaz & Numby (On-Field): "its attacks also deal … to adjacent targets" at the end of a row',
    input: fight([kit("Topaz & Numby", 2, "on", 300, { maxHp: 5000 })], [fe("Small", 2500, { atk: 120, spd: 110 }), ...line(3, 6000, { spd: 110 })]) },
  { name: "s2-castorice-random-hits", seed: "cw3:s2:castorice",
    about: "Castorice (Off-Field): Netherwing's six hits on random enemies (the order of the seeded draws)",
    input: fight([fa("Front", 300, 0, { maxHp: 5000 }), kit("Castorice", 2, "off", 240)], line(4, 7000, { spd: 110 })) },
  { name: "s2-ashveil-follow-up", seed: "cw3:s2:ashveil",
    about: "Ashveil (Off-Field): a Follow-Up ATK that consumes Charge, behind two On-Field attackers",
    input: fight([fa("Front", 300, 0, { maxHp: 5000 }), fa("Second", 280, 0.2, { maxHp: 5000 }), kit("Ashveil", 2, "off", 260)], [...line(3, 8000, { spd: 110 }), ...line(2, 8000, { spd: 110 }, 2)]) },
  { name: "s2-typical-counter-kit", seed: "cw3:s2:typical-counter",
    about: 'a kit with the typical Counter (a page that says "deals a Counter" without numbers) and a taunt, with an elite whose every fourth attack reaches the whole squad',
    input: fight([own("Bulwark", 280, { counter: { mult: 0.5 }, taunt: true }, { maxHp: 7000 }), fa("Striker", 320, 0, { maxHp: 5000 })], [...line(2, 7000, { spd: 150 }), fe("Captain", 20000, { elite: true, atk: 200, spd: 170 })]) },
  { name: "s2-two-counters-area", seed: "cw3:s2:two-counters",
    about: "two characters with Counters (one typical, one with listed hits) against a boss whose every third attack reaches both",
    input: fight([own("Riposte", 260, { counter: { mult: 0.5 } }, { maxHp: 8000 }), own("Parry", 260, { moves: { turn: [hit(1, "one")], counter: [hit(1.2, "one"), hit(0.4, "adjacent")] } }, { maxHp: 8000 })],
      [fe("Left", 9000, { atk: 100, spd: 120 }), fe("Tyrant", 50000, { boss: true, phases: 2, atk: 240, spd: 160 }), fe("Right", 9000, { atk: 100, spd: 120 })], { boss: true, limit: 450 }) },
  { name: "s2-follow-up-rules", seed: "cw3:s2:follow-ups",
    about: "the three Follow-Up ATK rules side by side: after every ally attack with two uses between own turns, on every second own turn, and the typical one after every third ally attack",
    input: fight([
      own("Chaser", 240, { moves: { turn: [hit(1, "one")], followUp: { hits: [hit(0.8, "one")], every: 1, ownTurn: false, cap: 2 } } }, { maxHp: 5000 }),
      own("Builder", 240, { moves: { turn: [hit(1, "one")], followUp: { hits: [hit(1.5, "all")], every: 1, ownTurn: true, ownEvery: 2 } } }, { maxHp: 5000, spd: 0.3 }),
      own("Third", 240, { followUp: { every: 3, mult: 0.8 } }, { place: "off" }),
    ], [...line(3, 7000, { spd: 110 }), ...line(3, 7000, { spd: 110 }, 2)]) },
  { name: "s2-opening-and-support", seed: "cw3:s2:opening",
    about: "everything that is not an attack move, in one squad: an entering-combat hit, the opening shield, a heal, Energy for allies, an advance, an HP cost, a DoT, stacks and an Ultimate",
    input: fight([
      own("Opener", 260, { ult: { cost: 120, aoe: true }, moves: { turn: [hit(1.2, "one")], entry: [hit(0.6, "all")], dot: { mult: 0.3, turns: 2 } }, ramp: { per: 0.1, max: 0.5 } }, { maxHp: 4000 }),
      own("Edge", 300, { hpCost: 0.2, execute: 0.1 }, { maxHp: 4000, lucky: 0.3, luckyDmg: 0.5 }),
      own("Keeper", 120, { heal: 0.12, shield: 0.18, energyGive: 10, advance: 0.2 }, { place: "off", support: 0.25 }),
    ], [...line(3, 6000, { spd: 150, atk: 420 }), ...line(2, 9000, { spd: 150, atk: 420 }, 2)]) },
  // Added with the review of task 3. The thirteen fights above are all lost at the limit: none of them ends on a kill.
  { name: "s2-won-with-support", seed: "cw3:s2:won",
    about: "a fight that is won over two waves, by a squad with an HP cost, a Counter, a heal, a shield, Energy for allies and an advance: nothing of them follows the last kill",
    input: fight([
      own("Edge", 300, { hpCost: 0.2, counter: { mult: 0.5 } }, { maxHp: 4000 }),
      own("Keeper", 120, { heal: 0.12, shield: 0.18, energyGive: 10, advance: 0.2 }, { place: "off", support: 0.25 }),
    ], [...line(2, 800, { spd: 150, atk: 420 }), ...line(2, 800, { spd: 150, atk: 420 }, 2)]) },
  { name: "s2-double-entry", seed: "cw3:s2:double-entry",
    about: "an invented page with two separately named entering-combat rows: each row is an ability of its own, with its own effect and attack, against a row of three",
    input: fight([synthetic("Double Entry", 2, "on", 300, { maxHp: 5000 })], line(3, 6000, { spd: 110 })) },
];

/** Whether CW_GOLDEN_UPDATE asks for the record to be written: only the documented value "1" does. */
export const recordsGolden = (value: string | undefined): boolean => value === "1";

export interface Stage2Record { name: string; about: string; seed: string; kits: { name: string; place: string; summary: string[] }[]; input: FightIn; fight: FightOut }
export const recordStage2 = (c: Stage2Case): Stage2Record => ({
  name: c.name, about: c.about, seed: c.seed,
  kits: c.input.allies.filter((f) => f.profile).map((f) => ({ name: f.name, place: f.place, summary: profileSummary(f.profile!) })),
  input: c.input, fight: plainFight(simulateFight(c.input, createRng(c.seed))),
});
export const buildStage2 = (): Stage2Record[] => STAGE2_CASES.map(recordStage2);

const n1 = (x: number | null) => (x === null ? "none" : (Math.round(x * 10) / 10).toString());
/** One line per fight for the file's index: the outcome and, per kit part, how often it was used and what it dealt. */
export function stage2Line(r: Stage2Record): string {
  const uses = new Map<string, { attacks: Set<number>; dmg: number }>();
  for (const e of r.fight.events) {
    if (e.kind !== "hit" || !e.effect || !e.from?.startsWith("a")) continue;
    const u = uses.get(e.effect) ?? { attacks: new Set<number>(), dmg: 0 };
    u.attacks.add(e.attack ?? 0); u.dmg += e.amount ?? 0;
    uses.set(e.effect, u);
  }
  const parts = [...uses].sort(([a], [b]) => (a < b ? -1 : 1)).map(([id, u]) => `${id} ×${u.attacks.size} = ${Math.round(u.dmg)}`);
  return `${r.name} | ${r.fight.won ? "won" : "lost"} | cleared ${n1(r.fight.cleared * 100)}% | end ${n1(r.fight.end)} of ${n1(r.fight.limit)} | kills ${r.fight.kills} | falls ${r.fight.falls} | events ${r.fight.events.length} | ${parts.join(", ")}`;
}

/** The file's text: an index for readers, then every record in order, numbers in full. Ends with a newline. */
export function stage2Text(records: Stage2Record[]): string {
  const part = (key: string, v: unknown, expand: number) => ` ${JSON.stringify(key)}: ${pretty(canon(v) as Json, expand, " ")}`;
  return `{\n${[
    part("format", 1, 0),
    part("about", "Currency Wars 3.0 stage 2 character fights. Written by cw-golden-stage2.test.ts; never edit by hand. See docs/CURRENCY_WARS_STAGE2.md.", 0),
    part("index", records.map(stage2Line), 1),
    part("fights", records, 4),
  ].join(",\n")}\n}\n`;
}
