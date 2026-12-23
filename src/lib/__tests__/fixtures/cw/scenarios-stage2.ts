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
import type { CwAbility, CwCharInfo } from "../../../currencywars/parse";
import { profileFor, profileOf, profileSummary } from "../../../currencywars/profiles";
import { createRng } from "../../../warp/simulator";
import { fa, fe } from "./packs";
import { STAGE1_ENERGY } from "./energy";
import type { AhaState } from "../../../currencywars/elation";
import { ELATION_PACK, STAGE2_PACK, STAGE2_SYNTHETIC } from "./roster-stage2";
import { canon, plainFight, pretty, type Json } from "./scenarios";

export interface Stage2Case { name: string; about: string; seed: string; input: FightIn }

const hit = (mult: number, target: Hit["target"], count = 1): Hit => ({ mult, target, count, stat: "ATK", raw: mult });
/**
 * The Max HP a scenario gives the owner of a summon is the Max HP their page gives them, unless the scenario says
 * another (`summons.hp`): a summon's hit that the page sizes from Max HP is then the listed amount
 * (SUMMONS_ASSUMED.hpDamage, fight/summons.ts). s2-memosprite-max-hp is the fight where the two differ.
 */
const sizedAt = (f: FighterIn): FighterIn => (f.profile?.summons?.length ? { ...f, summons: { base: 0, mult: 1, ...f.summons, hp: f.summons?.hp ?? f.maxHp } } : f);
/** A roster character with the kit their fixture page gives them. */
export const kit = (name: string, stars: 1 | 2 | 3, place: "on" | "off", hitSize: number, extra: Partial<FighterIn> = {}): FighterIn => {
  const cost = STAGE2_PACK.characters.find((c) => c.name === name)!.cost;
  return sizedAt(fa(name, hitSize, 0, { cost, stars, place, profile: profileFor(STAGE2_PACK, name, stars, place, cost), ...extra }));
};
/** An invented page of roster-stage2.ts (STAGE2_SYNTHETIC), read like any character's. */
const synthetic = (name: string, stars: 1 | 2 | 3, place: "on" | "off", hitSize: number, extra: Partial<FighterIn> = {}): FighterIn => {
  const info = STAGE2_SYNTHETIC[name];
  return sizedAt(fa(name, hitSize, 0, { cost: info.cost, stars, place, profile: profileOf(info, name, stars, place, info.cost), ...extra }));
};
const own = (name: string, hitSize: number, profile: Profile, extra: Partial<FighterIn> = {}): FighterIn => fa(name, hitSize, 0, { profile, ...extra });
const line = (n: number, hp: number, extra: Parameters<typeof fe>[2] = {}, wave = 1) => Array.from({ length: n }, (_, i) => fe(`Foe ${wave}.${i + 1}`, hp, { atk: 120, wave, ...extra }));
/**
 * Every case states the generic Energy it was written with (stage 3): the stage 1 set (fixtures/cw/energy.ts). Its
 * timings and its `about` were worked out with it (an Ultimate at 100 from half the cost, `energy: -50` to start from
 * none), and its subject is a clause of a page, not the generic Energy, which cw-provenance and cw-stage3-energy test.
 */
const fight = (allies: FighterIn[], enemies: FightIn["enemies"], more: Partial<FightIn> = {}): FightIn => ({ allies, enemies, limit: 400, reviveCost: 15, boss: false, genericEnergy: STAGE1_ENERGY, ...more });

/** A character with the kit the Elation pages of roster-stage2.ts give them (ELATION_PACK). */
const elationKit = (name: string, stars: 1 | 2 | 3, place: "on" | "off", hitSize: number, extra: Partial<FighterIn> = {}): FighterIn => {
  const cost = ELATION_PACK.characters.find((c) => c.name === name)!.cost;
  return fa(name, hitSize, 0, { cost, stars, place, profile: profileFor(ELATION_PACK, name, stars, place, cost), ...extra });
};
/**
 * An Elation fight as fight/assemble.ts builds one: the squad, then one Aha actor (the Aha Instant's clock, and the
 * Elation Bond's attacker when `bond` is given). A 100% Elation multiplier stands on 10,000 for every character unless
 * the scenario gives its own bases.
 */
const elationFight = (members: FighterIn[], enemies: FightIn["enemies"], more: Partial<FightIn> = {}, o: { bond?: AhaState; base?: number[] } = {}): FightIn => fight(
  [...members, fa("Aha", 0, 0, { cost: 5, maxHp: 1, summon: { emoji: "🎭", bond: "Elation", spd: 0, ...(o.bond && { once: "bond:Elation" }) } })], enemies,
  { ...more, elation: { aha: members.length, bond: o.bond ?? null, base: [...members.map((_, i) => o.base?.[i] ?? 10000), 0], ahaBase: 10000, cartridge: 1 } },
);

const DAN = "Dan Heng • Imbibitor Lunae";

/**
 * Invented pages for the damage clauses with a typed handler (fight/damageAbilities.ts), added with the task that
 * plays them. The sentence forms are the ones the 4.7 pages use; every name and every number is invented, and no
 * sentence of a wiki page is written here. They are the pages cw-fight-sentences.test.ts plays clause by clause in
 * flat fights (a test there keeps the two the same); here each is one seeded fight of the record.
 */
const drow = (name: string, type: string, effect: string): CwAbility => ({ name, types: [type], effect });
const dpage = (place: "on" | "off", list: CwAbility[]): CwCharInfo => ({
  cost: 2, field: place, roles: [], bonds: [], hp: [0, 0, 0], onField: place === "on" ? [100, 160, 220] : [], offField: place === "off" ? [100, 160, 220] : [],
  abilities: [{ group: place === "on" ? "On Field" : "Off Field", list }],
  summaries: [{ name: "x", types: [], desc: "", energy: list.some((a) => a.types.includes("Ultimate")) ? 100 : undefined }],
});
export const DAMAGE_PAGES: Record<string, CwCharInfo> = {
  Skimmer: dpage("off", [drow("Glide", "Skill", "Use during action. Deals Ice DMG equal to 80%/100%/144% of Skimmer's ATK to all enemies, and additionally deals 2 instances of DMG, with each instance dealing Ice DMG equal to 80%/100%/144% of Skimmer's ATK to one random enemy. When using Skill, additionally deals 1 instance of Additional DMG equal to 150% of the Skill's DMG multiplier to the enemy target.")]),
  Forgehand: dpage("off", [drow("Anvil", "Talent", "When equipped with 1/2/3 or more pieces of equipment, Forgehand's Follow-Up ATK deals DMG equal to 110%/140%/190% of the original DMG. When other allies in the squad are equipped with 1/2/3 or more pieces of equipment, they deal DMG equal to 104%/112%/125% of the original DMG.")]),
  Tidecaller: dpage("off", [
    drow("Ebb", "Skill", "Use during action. Deals Physical DMG equal to 100%/125%/180% of Tidecaller's ATK to one designated enemy."),
    drow("Flood", "Ultimate", "Use at max Energy. Deals Physical DMG equal to 200%/250%/360% of Tidecaller's ATK to all enemies. If the enemy target is in a DoT state, all the DoTs they currently take will instantly deal DMG equal to 130%/160%/190% of the original DMG."),
  ]),
  Rocketeer: dpage("off", [
    drow("Workshop", "Ultimate", "Use at max Energy. The Talent's Follow-Up ATK regenerates 6 Energy. Activates a Zone and deals Quantum DMG equal to 20%/25%/36% of Rocketeer's Max HP to all enemies. After the enemy is hit by an ally squad member's attack, for every 1 target hit, deals 1 instance of Quantum Additional DMG equal to 10.0%/12.5%/18.0% of Rocketeer's Max HP to the target that has the highest HP among the hit targets."),
    drow("Busy", "Talent", 'After on-field ally characters use Ultimate, Rocketeer launches Follow-Up ATK, dealing Quantum DMG equal to 15.0%/20.0%/30.0% of Rocketeer\'s Max HP to all enemies. This effect triggers up to 2 time(s) per character. After Rocketeer uses Ultimate, resets the trigger count for on-field ally characters and gains 5/7/9 "Fuse Parts."'),
    drow("Parts", "Talent", 'After any target in the ally squad attacks, Rocketeer gains 1 "Fuse Parts," up to a max of 9/12/15. When entering combat, Rocketeer gains 4/6/8 "Fuse Parts." When using the Talent\'s Follow-Up ATK, consumes all "Fuse Parts." For every 2 "Fuse Parts" consumed, fires 1 extra Rocket, dealing Quantum DMG equal to 5.0%/7.0%/10.0% of Rocketeer\'s Max HP to one random enemy.'),
  ]),
  Trapper: dpage("off", [
    drow("Snare", "Skill", 'Use during action. Makes one designated enemy become the "Lure" and deals Lightning DMG equal to 200%/250%/360% of Trapper\'s ATK to it. If the target is already the "Lure," additionally deals Lightning DMG equal to 50%/60%/90% of Trapper\'s ATK to it. When there is no "Lure" on the field, Trapper immediately makes the enemy target with the lowest HP on the field become the "Lure." The "Lure" state only takes effect on the most recently applied target.'),
    drow("Feast", "Ultimate", 'Use at max Energy. Follow-Up ATK regenerates 4 Energy. Deals Lightning DMG equal to 150%/180%/270% of Trapper\'s ATK to all enemy targets. Then, immediately launches 1 instance of enhanced Talent\'s Follow-Up ATK against them, and Trapper gains 2 Charge. Whenever "Appetite" reaches 3 stack(s) or more, consumes 3 stack(s) of "Appetite" to additionally deal 1 instance of Lightning DMG equal to 70%/85%/125% of Trapper\'s ATK to all enemy targets, until "Appetite" becomes lower than 3 stack(s).'),
    drow("Grudge", "Talent", 'Trapper starts with 1 Charge, up to a max of 2. After "Lure" is attacked by an on-field ally target, Trapper regenerates a fixed amount of 7 Energy, then consumes 1 Charge to launch a Follow-Up ATK against "Lure," dealing Lightning DMG equal to 120%/150%/216% of Trapper\'s ATK. If this Follow-Up ATK is enhanced, it does not consume Charge, deals Lightning DMG equal to 90%/110%/160% of Trapper\'s ATK to all enemy targets, and additionally deals 1 instance of Lightning DMG equal to 60%/75%/108% of Trapper\'s ATK to all enemies at the end.'),
  ]),
  Reaver: dpage("on", [drow("Verdict", "Ultimate", "Consumes HP equal to 10% of Max HP, deals Wind DMG to one enemy equal to 100%/125%/180% of his Max HP plus 50%/60%/90% of the tally of Reaver's HP loss in the current battle. At the same time, deals Wind DMG to adjacent targets equal to 40.0%/50.0%/72.0% of his Max HP plus 20%/25%/36% of the tally of his HP loss in the current battle. The tally of Reaver's HP loss in the current battle is capped at 30%/40%/60% of his Max HP. This value will be reset and re-accumulated after their Ultimate has been used.")]),
  Ledger: dpage("off", [
    drow("Audit", "Skill", "Use during action. Deals Quantum DMG equal to 100%/125%/180% of Ledger's ATK to all enemies."),
    drow("Collection", "Ultimate", "Use at max Energy. Follow-Up ATK gains 6 Energy. Deals Quantum DMG equal to 200%/250%/360% of Ledger's ATK to one designated enemy. Then, deals True DMG equal to 20% of the current tally kept by Talent to the one designated enemy. Moreover, deals Quantum DMG equal to 100%/125%/180% of Ledger's ATK alongside True DMG equal to 60% of the current tally kept by Talent to all enemies. This True DMG is distributed evenly among all targets of this ability."),
    drow("Books", "Talent", 'When Ledger uses Skill or when there are no enemy targets in the "Debtor" state on the field, Ledger immediately causes one enemy target with the highest Max HP on the field to become the "Debtor." When Ledger uses her Ultimate, she causes the primary target of her Ultimate to become "Debtor." The "Debtor" state only takes effect on the most recent target. After the "Debtor" gets attacked by other members of the ally squad, Ledger immediately launches Follow-Up ATK against all enemies, dealing Quantum DMG equal to 50%/60%/90% of Ledger\'s ATK. This effect can trigger up to 2 times per turn, and this trigger count resets at the start of Ledger\'s turn. Ledger will record 30%/36%/48% of the non-True DMG dealt by ally squad to the "Debtor," and 10%/12%/16% of the non-True DMG dealt by ally squad to enemy targets other than the "Debtor." Overflow DMG will not be recorded. After using her Ultimate, resets the recorded value to 0.'),
  ]),
  // Added with the third review: a whole page around the Ultimate that makes DoTs deal damage at once. Its own DoT is
  // the one its Talent states for a state; the Zone's DoT (for each instance of DoT its enemies take) and the DoT sized
  // from the enemy's own Max HP are NOT PLAYED, and neither becomes the kit's DoT.
  Siren: dpage("off", [
    drow("Hum", "Skill", "Use during action. Deals Physical DMG equal to 100%/125%/180% of Siren's ATK to one designated enemy."),
    drow("Maelstrom", "Ultimate", "Use at max Energy. Siren deploys a Zone that reduces enemy targets' ATK by 10.0%, and deals Physical DMG equal to 200%/250%/360% of Siren's ATK to one designated enemy. If the enemy target is in a DoT state, all the DoTs they currently take will instantly deal DMG equal to 120%/140%/170% of the original DMG. For every 1 instance of DoT taken by an enemy target within the Zone, Siren deals Physical DoT equal to 70.0%/90.0%/130.0% of her ATK to them. This damage triggers at the start of each turn or after a single attack by the ally squad, up to 6 time(s)."),
    drow("Serenade", "Talent", "While in the Wind Shear/Burn/Shock state, at the start of each turn, the enemy target takes Wind/Fire/Lightning DoT equal to 30.0% of Siren's ATK, lasting for 2 turn(s). While in the Bleed state, at the start of each turn, the enemy target takes Physical DoT equal to 15.0% of their Max HP, up to 30.0% of Siren's ATK, lasting for 2 turn(s)."),
  ]),
  // Added with the second review: two rows that each list a Counter, and two rows that each list a Follow-Up ATK.
  // Each row's is an ability of its own, with its own count and limit.
  Duelist: dpage("on", [
    drow("Riposte", "Talent", "After Duelist is attacked, launches a Counter, dealing Physical DMG equal to 60%/75%/108% of Duelist's ATK to the attacker."),
    drow("Reckoning", "Talent", "After Duelist is attacked for a total of 2 times, launches a Counter, dealing Physical DMG equal to 150%/190%/270% of Duelist's ATK to the attacker."),
  ]),
  Chaser: dpage("on", [
    drow("Echo", "Talent", "Whenever another member of the squad attacks an enemy, Chaser launches Follow-Up ATK, dealing Ice DMG equal to 40%/50%/72% of Chaser's ATK to one designated enemy. Echo is launched no more than 1 time(s) per turn."),
    drow("Volley", "Talent", "Whenever another member of the squad attacks an enemy, Chaser launches Follow-Up ATK, dealing Ice DMG equal to 25%/30%/45% of Chaser's ATK to all enemies. Volley is launched no more than 3 time(s) per turn."),
  ]),
  // Added with the fourth review: two rows that each launch a Follow-Up ATK after an ally's Ultimate. Each is an
  // ability of its own, with its row's amount and its row's count per character. Only the first row has a sentence
  // that gives the count back with the owner's Ultimate (the points that sentence names are counted by nothing).
  // Added with the fifth review: a page that states the Energy of its Follow-Up ATK and then the Energy of its Basic
  // ATK, both in its Ultimate's row. Each gain is its own move's, wherever its sentence stands in the row.
  Appraiser: dpage("off", [
    drow("Tally", "Basic ATK", "Use during action. Deals Quantum DMG equal to 90%/115%/165% of Appraiser's ATK to one designated enemy."),
    drow("Foreclosure", "Ultimate", "Use at max Energy. Follow-Up ATK regenerates 12 Energy. Basic ATK regenerates 15 Energy. Deals Quantum DMG equal to 210%/260%/380% of Appraiser's ATK to all enemies."),
    drow("Seizure", "Talent", "Whenever another member of the squad attacks an enemy, Appraiser launches Follow-Up ATK, dealing Quantum DMG equal to 35%/45%/65% of Appraiser's ATK to all enemies. Seizure is launched no more than 1 time(s) per turn."),
  ]),
  Bombardier: dpage("off", [
    drow("Overture", "Ultimate", "Use at max Energy. Deals Fire DMG equal to 180%/225%/324% of Bombardier's ATK to all enemies."),
    drow("Salvo", "Talent", 'After on-field ally characters use Ultimate, Bombardier launches Follow-Up ATK, dealing Fire DMG equal to 12.0%/16.0%/24.0% of Bombardier\'s Max HP to all enemies. This effect triggers up to 2 time(s) per character. After Bombardier uses Ultimate, resets the trigger count for on-field ally characters and gains 2/3/4 "Shells."'),
    drow("Barrage", "Talent", "After on-field ally characters use Ultimate, Bombardier launches Follow-Up ATK, dealing Fire DMG equal to 6.0%/8.0%/11.0% of Bombardier's Max HP to all enemies. This effect triggers up to 3 time(s) per character."),
  ]),
};
/**
 * Invented pages for the kit reader's approximations (kits.ts), one part each, for cw-coverage-claims.test.ts: a piece
 * of the profile ("heals the squad", "an ally's action advance"…) or a stat for the squad. Each sentence is in a form
 * the kit reader recognises and says nothing else, so that what the fight does with the part can be worked out from
 * the simulator's ASSUMED constants alone. Every name and number is invented; no sentence of a wiki page is written
 * here, and none of this is evidence for any character.
 */
export const KIT_PAGES: Record<string, CwCharInfo> = {
  Mender: dpage("off", [drow("Salve", "Talent", "Restores HP for all on-field allies.")]),
  Warder: dpage("off", [drow("Bulwark", "Talent", "Provides a Shield to all on-field allies.")]),
  Courier: dpage("off", [drow("Parcel", "Talent", "Regenerates Energy for one designated ally.")]),
  Herald: dpage("off", [drow("Fanfare", "Talent", "The designated ally's action advances by 40%/50%/60%.")]),
  Cracker: dpage("on", [drow("Chisel", "Talent", "Toughness Reduction of this unit's attacks increases by 50%.")]),
  Stoker: dpage("on", [drow("Embers", "Talent", "Each stack increases DMG by 10%, stackable up to 5 times.")]),
  Bloodletter: dpage("on", [drow("Tithe", "Talent", "Consumes HP equal to 20% of this unit's current HP.")]),
  Lure: dpage("on", [drow("Decoy", "Talent", "This unit is more likely to be attacked.")]),
  Venomer: dpage("off", [drow("Sting", "Talent", "Attacks inflict Burn on the target.")]),
  Chaser: dpage("off", [drow("Pursuit", "Talent", "Launches a Follow-Up ATK against the target.")]),
  Sweeper: dpage("off", [drow("Broom", "Skill", "Use during action. Deals DMG to all enemies.")]),
  Bannerman: dpage("off", [drow("Standard", "Talent", "DMG dealt by the ally squad increases by 35%/45%/55%.")]),
  Shieldwall: dpage("off", [drow("Phalanx", "Talent", "When on-field allies are attacked, DMG taken is reduced by 15%/20%/25%.")]),
  Gambler: dpage("off", [drow("Odds", "Talent", "Ally squad members gain 12%/18%/24% Lucky Strike Rate.")]),
  Highroller: dpage("off", [drow("Stakes", "Talent", "The ally squad's Lucky Strike DMG increases by 25%/35%/45%.")]),
  Drummer: dpage("off", [drow("Cadence", "Talent", "The ally squad's SPD Amplification increases by 15%/25%/35%.")]),
  Matriarch: dpage("off", [drow("Hearth", "Talent", "Increases the ally squad's Max HP by 20%/30%/40%.")]),
};
/**
 * Invented pages under a name the built-in Elation table knows (elation.ts ELATION_KITS: "Pearl"), for the record's
 * claim on the table's extra hit while Certified Banger is held. The first is the form the fight plays, with the
 * table's own numbers; each of the others differs in one thing the fight does not play, and must not be claimed
 * (Task B's second review: a 20% chance to deal 99% was claimed, because the chance was the table's 20%).
 * The wording is invented in the reader's sentence form; no sentence of a wiki page is written here.
 */
export const TABLE_PAGES: Record<string, CwCharInfo> = {
  "the table's amount": dpage("off", [drow("Gleam", "Basic ATK", 'When in possession of "Certified Banger," deals 20%/25%/36%/56% Ice Elation DMG to the target.')]),
  "a chance of the table's size": dpage("off", [drow("Gleam", "Basic ATK", 'When in possession of "Certified Banger," there is a 20% chance to deal 99% Ice Elation DMG to the target.')]),
  "the amount under a chance": dpage("off", [drow("Gleam", "Basic ATK", 'When in possession of "Certified Banger," has a 50% chance and deals 20%/25%/36%/56% Ice Elation DMG to the target.')]),
  "the amount under a further condition": dpage("off", [drow("Gleam", "Basic ATK", 'When in possession of "Certified Banger," deals 20%/25%/36%/56% Ice Elation DMG to the target if its HP is below 50%.')]),
  "another amount": dpage("off", [drow("Gleam", "Basic ATK", 'When in possession of "Certified Banger," deals 99%/99%/99%/99% Ice Elation DMG to the target.')]),
};
/** A character with the kit one of those pages gives them, in the page's own position. */
const clause = (name: string, stars: 1 | 2 | 3, hitSize: number, extra: Partial<FighterIn> = {}): FighterIn => {
  const info = DAMAGE_PAGES[name], place = info.field === "off" ? "off" : "on";
  return fa(name, hitSize, 0, { cost: info.cost, stars, place, profile: profileOf(info, name, stars, place, info.cost), ...extra });
};
/** A Counter of 100% at the attacker after each attack on the character themselves (written out; no page). */
const COUNTERS: Profile = { moves: { counter: [hit(1, "one")], counterRule: { every: 1, victim: "self", victimFrom: "page", fallback: "none" } } };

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
    about: "Ashveil (Off-Field) behind two On-Field attackers, on the roster's one sentence of her page: a Follow-Up ATK that consumes Charge, with no sentence on the Charge she starts with or on who the \"Bait\" is, so it is never launched (NOT PLAYED) and she fights with her turn move alone",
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
  // ---- Added with task 4 (defect 2): every summon and memosprite is one actor of its own (fight/summons.ts). The
  // pages are invented (STAGE2_SYNTHETIC); the sentence forms are the ones the summon reader has to tell apart.
  { name: "s2-summon-own-turns", seed: "cw3:s2:summon-turns",
    about: "an invented page with a named summon that has a stated SPD and its own listed action, beside a Skill of its owner that names it: the owner's move on the owner's turns and the summon's action on the summon's, against a row of four",
    input: fight([fa("Front", 300, 0, { maxHp: 5000 }), synthetic("Pet Keeper", 2, "off", 260)], line(4, 9000, { spd: 110 })) },
  { name: "s2-summon-hits-per-action", seed: "cw3:s2:summon-hits",
    about: 'two invented On-Field pages with summons: "3 Hits Per Action" on random enemies, and an action on all enemies with an "Additionally deals…" hit on a random one, over two waves',
    input: fight([synthetic("Storm General", 2, "on", 280, { maxHp: 5000 }), synthetic("Mist Warden", 1, "on", 240, { maxHp: 5000 })], [...line(3, 5000, { spd: 110 }), ...line(3, 6000, { spd: 110 }, 2)]) },
  { name: "s2-summon-counter", seed: "cw3:s2:summon-counter",
    about: "an invented Off-Field page whose summon uses a Counter after an on-field ally is attacked: the summon answers, and its owner has no Counter of their own",
    input: fight([fa("Front", 300, 0, { maxHp: 6000 }), synthetic("Mech Ward", 2, "off", 260)], line(3, 40000, { spd: 150 })) },
  { name: "s2-summon-assumed-share", seed: "cw3:s2:summon-share",
    about: "an invented page that only names its summon: the single ASSUMED helper share of its owner's offence, with the Summon Bond's multiplier, and nothing else for it",
    input: fight([synthetic("Flare Captain", 2, "on", 300, { maxHp: 5000, summons: { base: 900, mult: 1.25 } })], line(3, 6000, { spd: 110 })) },
  { name: "s2-memosprite-points-extra-turn", seed: "cw3:s2:memo-points",
    about: "an invented memosprite with every stated value (half its owner's Max HP, 200% of their SPD at two stars, 8 points a turn, an extra turn at 24) under Caught in Recollection: a skill counted from the points held, and one on the extra turn that uses them all up on the primary target and all other enemy targets",
    input: fight([fa("Front", 300, 0, { maxHp: 5000 }), synthetic("Dusk Maiden", 2, "off", 240)], line(5, 9000, { spd: 110 }), { affixes: ["Caught in Recollection"] }) },
  { name: "s2-memosprite-extra-turn-limit", seed: "cw3:s2:memo-limit",
    about: "an invented memosprite whose every turn brings the points for an extra turn: one extra turn per turn of its own, never one from another",
    input: fight([synthetic("Greedy Maiden", 1, "off", 260)], line(2, 12000, { spd: 110 })) },
  { name: "s2-memosprite-healing-tally", seed: "cw3:s2:memo-tally",
    about: "an invented healer whose memosprite has 0 SPD and acts after each of its owner's turns: a share of the healing the fight really applied (nothing while nobody is hurt), half of the tally cleared each time",
    input: fight([fa("Front", 300, 0, { maxHp: 9000 }), synthetic("Sky Medic", 2, "off", 200)], line(3, 14000, { spd: 150, atk: 900 })) },
  { name: "s2-memosprite-arrivals", seed: "cw3:s2:memo-arrivals",
    about: "two invented memosprites under Caught in Recollection: one arrives when combat starts and deals nothing (its only listed damage is not played), one arrives with its owner's first move and never acts (it only acts in a state the fight does not keep); two more named copies that need a count the fight does not keep never arrive",
    input: fight([fa("Front", 300, 0, { maxHp: 5000 }), synthetic("Grave Keeper", 1, "off", 220), synthetic("Choir Lead", 2, "off", 220)], line(3, 12000, { spd: 110 }), { affixes: ["Caught in Recollection"] }) },
  { name: "s2-memosprite-wins", seed: "cw3:s2:memo-wins",
    about: "a fight that is won by a memosprite's hit: no points, extra turn or anything else follows the last kill",
    input: fight([synthetic("Dusk Maiden", 3, "off", 400)], line(2, 300, { spd: 110 })) },
  { name: "s2-summon-splash", seed: "cw3:s2:summon-splash",
    about: 'two invented pages whose summons also deal "50% of the DMG dealt to the primary target to adjacent targets": one with 2 Hits Per Action on random enemies of a row of four, one as a Counter at the attacker',
    input: fight([synthetic("Surge Marshal", 2, "on", 280, { maxHp: 6000 }), synthetic("Siege Ward", 1, "off", 240)], line(4, 30000, { spd: 130 })) },
  { name: "s2-summon-with-ultimate", seed: "cw3:s2:summon-ultimate",
    about: "an invented page whose summon repeats its own action each time its owner uses their Ultimate, as an attack of its own between the Ultimate and the turn move; the same words in a Talent row with an HP condition are not played",
    input: fight([fa("Front", 300, 0, { maxHp: 6000 }), synthetic("Fog Warden", 2, "off", 240)], line(3, 20000, { spd: 110 })) },
  // ---- Added with the revision of task 4: when a summon is there, what its Max HP is, and who its action moves.
  { name: "s2-memosprite-max-hp", seed: "cw3:s2:memo-max-hp",
    about: "the invented memosprite of s2-memosprite-points-extra-turn whose owner has 3,000 Max HP in the fight against the 2,000 their page gives: the memosprite has half of the 3,000, and its hits sized from Max HP are one and a half times the listed amounts",
    input: fight([fa("Front", 300, 0, { maxHp: 5000 }), synthetic("Dusk Maiden", 2, "off", 240, { maxHp: 3000, summons: { base: 0, mult: 1, hp: 2000 } })], line(5, 9000, { spd: 110 })) },
  { name: "s2-summon-leaves-and-advances", seed: "cw3:s2:summon-leaves",
    about: "an invented On-Field page whose summon advances its owner's action by 50% after its own and disappears when its owner is knocked down: the owner falls to a Boss, is revived, and fights on without the summon",
    input: fight([synthetic("Bolt General", 2, "on", 280, { maxHp: 1200 }), fa("Second", 260, 0, { maxHp: 9000, place: "off" })], [fe("Warden", 60000, { boss: true, atk: 900, spd: 130 }), ...line(2, 8000, { spd: 110 })], { boss: true }) },
  { name: "s2-memosprite-ultimate-first", seed: "cw3:s2:memo-ultimate",
    about: "an invented healer whose Skill and Ultimate both summon the memosprite, with the Ultimate charged, under Caught in Recollection: it arrives with the Ultimate (whichever is used first), once, and the countdown is charged at that moment",
    input: fight([fa("Front", 300, 0, { maxHp: 9000 }), synthetic("Dawn Medic", 2, "off", 200, { energy: 100 })], line(3, 14000, { spd: 150, atk: 900 }), { affixes: ["Caught in Recollection"] }) },
  { name: "s2-memosprite-tally-suppressed", seed: "cw3:s2:memo-tally-shut",
    about: "the healing-tally memosprite of s2-memosprite-healing-tally with the Summon Bond's multiplier (Summon Power) on its damage, under Frontend Shutdown and Stalled on Repeat: its first attack and its first one after every seventh enemy action deal 1, the others are whole, and the tally is the healing's own",
    input: fight([fa("Front", 300, 0, { maxHp: 9000 }), synthetic("Sky Medic", 2, "off", 200, { summons: { base: 0, mult: 1.25 } })], line(3, 14000, { spd: 150, atk: 900 }), { affixes: ["Frontend Shutdown", "Stalled on Repeat"] }) },
  { name: "s2-strength-in-numbers", seed: "cw3:s2:strength-in-numbers",
    about: "Strength in Numbers in the fight: seven On-Field characters, one memosprite that is there from the start and one that arrives with its owner's first move make nine, more than 8, from that arrival on; an ordinary summon beside them is not counted",
    input: fight([
      ...Array.from({ length: 7 }, (_, i) => fa(`Line ${i + 1}`, 200, i === 0 ? 0.6 : 0, { maxHp: 6000, initial: { strength: 1.15, dmg: 0 } })),
      synthetic("Dusk Maiden", 1, "off", 200), synthetic("Sky Medic", 1, "off", 200), synthetic("Pet Keeper", 1, "off", 200),
    ], line(4, 60000, { spd: 110 }), { strengthInNumbers: { over: 8, strength: 0.25 }, limit: 200 }) },
  // ---- Added with task 7: team buffs and enemy debuffs with real timing and recipients (fight/teamEffects.ts).
  // Black Swan's page is the roster's (one unconditional Talent sentence). Every other page is invented
  // (STAGE2_SYNTHETIC): the roster's one-sentence rows state no trigger, so the fight plays nothing for them, and no
  // further sentence of a wiki page is copied into the repository to change that.
  { name: "s2-team-black-swan-all-enemies", seed: "cw3:s2:team-black-swan",
    about: "Black Swan (Off-Field) behind a plain attacker over two waves: every enemy takes more DMG from the start of the fight, the later wave from its first hit, and what the enemies deal is not changed",
    input: fight([fa("Front", 900, 0.5, { maxHp: 8000 }), kit("Black Swan", 2, "off", 240)], [...line(2, 1500, { spd: 110 }), ...line(3, 60000, { spd: 110 }, 2)]) },
  { name: "s2-team-weaken", seed: "cw3:s2:team-weaken",
    about: "an invented Off-Field page behind a plain attacker over two waves: its Talent's DMG received for all enemies from the start, Weaken (120% base chance, no draw) from each Skill for the enemies standing then, so the second wave is not Weakened until the next Skill; a Weakened enemy takes more and deals less",
    input: fight([fa("Front", 600, 0.5, { maxHp: 8000 }), synthetic("Coin Thief", 2, "off", 200)], [...line(2, 2500, { spd: 150 }), ...line(2, 60000, { spd: 150 }, 2)]) },
  { name: "s2-team-three-turns", seed: "cw3:s2:team-three-turns",
    about: "an invented Off-Field page behind a plain attacker: DMG received for three turns of each enemy, at a 100% base chance. On a fast enemy it ends between two uses of the Skill and comes back; on the slow ones each Skill starts the three turns again and the amount is never doubled",
    input: fight([fa("Front", 400, 0.5, { maxHp: 8000 }), synthetic("Brine Singer", 2, "off", 200)], [fe("Runner", 60000, { atk: 20, spd: 700 }), ...line(2, 60000, { spd: 110 })]) },
  { name: "s2-team-entry-state", seed: "cw3:s2:team-entry-state",
    about: 'an invented On-Field page with a state for the squad from entering combat for three of its owner\'s turns: DMG dealt for the squad, on for the entering-combat attack of a character listed before its owner, added to the DMG Amplification an equipped character already has, for an Off-Field character too; after the owner\'s third turn the squad deals what it deals without it',
    input: fight([own("Opener", 260, { moves: { turn: [hit(1, "one")], entry: [hit(0.5, "one")] } }, { maxHp: 6000 }), synthetic("Hall Diva", 2, "on", 200, { maxHp: 6000 }), fa("Geared", 300, 0.3, { maxHp: 6000, initial: { strength: 1.2, dmg: 0.5 } }), fa("Rear", 260, 0, { place: "off" })], line(3, 60000, { spd: 110 })) },
  { name: "s2-team-slot-1", seed: "cw3:s2:team-slot-1",
    about: "an invented Off-Field page: DMG Amplification for the character in On-Field Slot 1, who is the second character of the list here and has DMG Amplification from equipment; the character in Slot 2 gets nothing",
    input: fight([fa("Second", 300, 0, { maxHp: 6000, slot: 2 }), fa("First", 300, 0, { maxHp: 6000, slot: 1, initial: { strength: 1, dmg: 0.3 } }), synthetic("Pit King", 2, "off", 200)], line(3, 60000, { spd: 110 })) },
  { name: "s2-team-stacks-on-hit", seed: "cw3:s2:team-stacks-on-hit",
    about: "an invented On-Field page beside a character with a DoT: a stack on each enemy its owner hits (after the hit, at a 150% base chance, so with no draw), the stated amount for further stacks up to the stated cap, the additional part for DoT, and two turns of the enemy from the last stack",
    input: fight([synthetic("Ember Cook", 2, "on", 300, { maxHp: 6000 }), own("Burner", 260, { moves: { turn: [hit(1, "one")], dot: { mult: 0.4, turns: 2 } } }, { maxHp: 6000 })], line(3, 60000, { spd: 130 })) },
  { name: "s2-team-debuffs-add-up", seed: "cw3:s2:team-add-up",
    about: "Black Swan and two invented pages (all Off-Field) behind one attacker: the increases of DMG received from different effects on the same enemy add up (ASSUMED), and each keeps its own timing",
    input: fight([fa("Front", 400, 0.5, { maxHp: 8000 }), kit("Black Swan", 1, "off", 200), synthetic("Coin Thief", 1, "off", 200), synthetic("Brine Singer", 1, "off", 200)], line(3, 80000, { spd: 130 })) },
  { name: "s2-team-base-chance", seed: "cw3:s2:team-chance",
    about: "an invented Off-Field page with a 60% base chance to increase the DMG received by all enemies for three turns: one seeded draw per enemy standing at each use, so some enemies have it and some do not",
    input: fight([fa("Front", 300, 0, { maxHp: 6000 }), synthetic("Odds Reader", 1, "off", 200)], line(4, 60000, { spd: 110 })) },
  { name: "s2-team-hp-loss-stacks", seed: "cw3:s2:team-hp-loss",
    about: "an invented Off-Field page whose DMG dealt goes up by a stack for each HP loss of an On-Field ally, four stacks at most, for two of its owner's turns: the attacked ally's own DMG is not changed",
    input: fight([fa("Front", 300, 0, { maxHp: 9000 }), synthetic("Griever Vale", 2, "off", 260)], line(3, 60000, { spd: 150 })) },
  { name: "s2-team-ultimate-state", seed: "cw3:s2:team-ultimate-state",
    about: "an invented On-Field page whose Ultimate gives its owner a state for three of their turns: DMG taken by all enemies at the stated amount, without the part that grows with Height (NOT PLAYED)",
    input: fight([synthetic("Jester Mask", 2, "on", 280, { maxHp: 6000, energy: 60 }), fa("Second", 300, 0, { maxHp: 6000 })], line(3, 60000, { spd: 110 })) },
  { name: "s2-team-state-for-fight", seed: "cw3:s2:team-state-for-fight",
    about: "an invented Off-Field page whose memosprite's skill on its extra turn puts its owner in a state for the rest of the fight: DMG received by all enemies, and DMG dealt by the owner and the memosprite",
    input: fight([fa("Front", 300, 0, { maxHp: 5000 }), synthetic("Maiden Night", 2, "off", 240)], line(3, 60000, { spd: 110 })) },
  // ---- Added with task 6 (defect 5): the Elation abilities of Trailblazer (Elation) and Evanescia, read from the
  // pages of ELATION_PACK (roster-stage2.ts; synthetic amounts) and played by the fight's Elation state. Sparxie and
  // Silver Wolf LV.999 fight with the kit elation.ts has for them, as in any Elation fight.
  { name: "s2-elation-trailblazer-on-field", seed: "cw3:s2:elation-trailblazer-on",
    about: "Trailblazer (Elation) On-Field beside a plain attacker, with Evanescia Off-Field and no Elation Bond: their pages alone bring Aha; the Skill's Elation DMG to all enemies counts the highest Certified Banger in the squad (Evanescia's, from her Energy) and is dealt only while the Trailblazer holds some of their own, which at SPD 500 runs out between two Aha Instants; 3 Punchline per attack; more DMG dealt for the plain attacker and more Elation for the two Elation members; Evanescia starts with 150 Energy of her own, so that she casts her Ultimate at the 480 her card lists against the row of three",
    input: elationFight([elationKit("Trailblazer (Elation)", 2, "on", 300, { maxHp: 6000, spd: 4 }), fa("Second", 300, 0.2, { maxHp: 6000 }), elationKit("Evanescia", 1, "off", 240, { energy: 150 })], line(3, 60000, { spd: 110 })) },
  { name: "s2-elation-forced-skill", seed: "cw3:s2:elation-forced",
    about: "Trailblazer (Elation) Off-Field behind Sparxie, in a flat fight against one wall: a fixed 10 Energy per attack and no generic gain, so the Ultimate is cast when those alone fill it; each cast gives 5 Punchline, 20 Certified Banger to Sparxie and exactly one Elation Skill of hers that counts a fixed 20 Punchline, outside any Aha Instant and without using up the squad's Punchline",
    input: elationFight([fa("Sparxie", 300, 0, { cost: 2, stars: 2, maxHp: 1e6, brk: -1 }), elationKit("Trailblazer (Elation)", 1, "off", 260, { spd: 4, brk: -1 })], [fe("Wall", 1e9, { atk: 1, spd: 20, boss: true, phases: 1 })], { flat: true }) },
  { name: "s2-elation-forced-skill-designation", seed: "cw3:s2:elation-designated",
    about: "Trailblazer (Elation) Off-Field at 3 stars with two On-Field Elation Skill users over two waves: the forced Skill counts 40 Punchline and is designated (ASSUMED) to the one with the larger Elation base, the other is given nothing",
    input: elationFight([fa("Sparxie", 280, 0, { cost: 2, stars: 2, maxHp: 6000 }), fa("Silver Wolf LV.999", 320, 0.1, { cost: 4, stars: 2, maxHp: 6000 }), elationKit("Trailblazer (Elation)", 3, "off", 260, { spd: 3 })], [...line(2, 4000, { spd: 110 }), ...line(3, 80000, { spd: 110 }, 2)], {}, { base: [8000, 12000, 9000] }) },
  { name: "s2-elation-evanescia-off-field", seed: "cw3:s2:elation-evanescia-off",
    about: "Evanescia Off-Field behind a plain attacker, with the Elation Bond's 1-star Aha: Energy gives as much Certified Banger and Certified Banger as much Energy, never back and forth; her Skill (to the enemy it attacked), her Ultimate (to all enemies, and to the enemy its last random hit struck that still stands; counting at least the 480 Energy her card lists as its cost) and Master Fox's Follow-Up ATK add Elation DMG while she holds Certified Banger; her own Elation Skill in every Aha Instant, before Aha's, with its 5 Certified Banger; 200 Energy of her own at the start, so that the 480 are reached in time",
    input: elationFight([fa("Front", 300, 0, { maxHp: 6000 }), elationKit("Evanescia", 2, "off", 260, { energy: 200 })], line(3, 80000, { spd: 110 }), {}, { bond: { star: 1, strength: 0.08, dmg: 0.04, lucky: 0.04, luckyDmg: 0.04, spdAmp: 0 } }) },
  { name: "s2-elation-evanescia-on-field", seed: "cw3:s2:elation-evanescia-on",
    about: "Evanescia On-Field with a plain Off-Field attacker, at the 480 Energy her card lists in both positions (150 of her own at the start): her Skill's Elation DMG goes to the enemy the Skill attacked, while she holds Certified Banger; Energy gives as much Certified Banger and the reverse; the typical Ultimate is cast at 480 and adds Elation DMG to all enemies and to the enemy it was aimed at, counting 480; she takes part in the Aha Instant with no Elation Skill listed for the position, so none is used and Aha does not use Let There Be Laughter",
    input: elationFight([elationKit("Evanescia", 1, "on", 300, { maxHp: 6000, energy: 150 }), fa("Rear", 260, 0, { place: "off" })], line(3, 60000, { spd: 110 })) },
  // ---- Added with task 8: damage clauses with a typed handler (fight/damageAbilities.ts) on the invented pages of
  // DAMAGE_PAGES, and Strength Through Setbacks. The three flat fights are the ones the oracle works out again in full
  // from the events (cw-report-oracle.test.ts): a flat fight has no spread and no Lucky Strike, so every amount is exact.
  { name: "s2-damage-skill-extra", seed: "cw3:s2:damage-skill-extra",
    about: "an invented Off-Field page behind a plain attacker, against a row of three: after the Skill's hits on all enemies and its two on random ones, one more instance of 150% of the Skill's own multiplier at the move's main target (ASSUMED: the weakest enemy), in the Skill's attack",
    input: fight([fa("Front", 300, 0, { maxHp: 5000 }), clause("Skimmer", 2, 260)], line(3, 9000, { spd: 110 })) },
  { name: "s2-damage-gear-thresholds", seed: "cw3:s2:damage-gear",
    about: "an invented Off-Field page wearing two pieces of equipment, with three On-Field characters wearing none, one and four, the last with a DoT, and a Bond helper: every other character deals 104% / 112% / 125% of their DMG by the pieces they wear, DoT included; the owner's own Follow-Up ATK (the typical one: the page lists no amounts) deals 140%; the helper wears nothing",
    input: fight([
      fa("Bare", 300, 0, { maxHp: 6000 }), fa("One Piece", 300, 0, { maxHp: 6000, items: 1 }),
      own("Four Pieces", 300, { dot: { share: 0.4, turns: 2 } }, { maxHp: 6000, items: 4 }),
      clause("Forgehand", 2, 260, { items: 2 }),
      fa("Drone", 200, 0, { items: 3, summon: { emoji: "x", bond: "Test", spd: 120 } }),
    ], line(3, 60000, { spd: 110 })) },
  { name: "s2-damage-dot-burst", seed: "cw3:s2:damage-dot-burst",
    about: "an invented Off-Field page behind an On-Field character with a DoT of three turns: its Ultimate makes every DoT on every enemy deal 160% of a tick at once, each as the DoT of the character who applied it and under the attack that applied it, with its turns left alone; the second Ultimate finds several DoTs on the enemy",
    input: fight([own("Poisoner", 300, { dot: { share: 0.5, turns: 3 } }, { maxHp: 6000 }), clause("Tidecaller", 2, 240, { energy: 50 })], line(3, 60000, { spd: 110 }), { limit: 650 }) },
  { name: "s2-damage-ultimate-follow-up", seed: "cw3:s2:damage-ultimate-follow-up",
    about: "an invented Off-Field page behind two On-Field characters with Ultimates and an Off-Field one: a Follow-Up ATK after an On-Field character's Ultimate, never after an Off-Field one's, twice per character until its owner's own Ultimate (an invented limit: the reader takes the number the page states); the points held are all used up on it, one more hit on a random enemy per 2 points; a Zone from its owner's first Ultimate on: after each attack by the squad, one hit of Additional DMG per enemy reached, on the one with the most HP among them",
    input: fight([
      own("Caster", 300, { ult: { cost: 100, aoe: false } }, { maxHp: 6000, energy: 50 }), own("Wide", 280, { ult: { cost: 100, aoe: true } }, { maxHp: 6000, spd: 0.2 }),
      own("Rear", 240, { ult: { cost: 100, aoe: false } }, { place: "off", energy: 50 }), clause("Rocketeer", 2, 240),
    ], [...line(3, 40000, { spd: 110 }), ...line(2, 40000, { spd: 110 }, 2)]) },
  { name: "s2-damage-mark-charge", seed: "cw3:s2:damage-mark-charge",
    about: "an invented Off-Field page behind two On-Field attackers over two waves: a mark that one enemy has at a time (the enemy with the lowest HP when none has it, passed on the moment its holder is defeated), 7 Energy and a Follow-Up ATK at the marked enemy for 1 Charge after an On-Field character's attack reaches it, the Skill's further hit on an enemy that already has the mark, and after the Ultimate an enhanced Follow-Up ATK on all enemies and 2 Charge",
    input: fight([fa("Front", 300, 0, { maxHp: 5000 }), fa("Second", 280, 0.2, { maxHp: 5000 }), clause("Trapper", 2, 260)], [...line(3, 8000, { spd: 110 }), ...line(2, 8000, { spd: 110 }, 2)]) },
  { name: "s2-damage-hp-loss-tally", seed: "cw3:s2:damage-hp-loss",
    about: "an invented On-Field page alone in a flat fight against a row of three, of which the middle one attacks: its Ultimate costs 10% of Max HP and adds a share of the HP lost since the last one (the cost and the HP the enemy took), counted up to 30% of Max HP, for the main target and for the enemies beside it; the tally starts again after each Ultimate",
    input: fight([clause("Reaver", 1, 100, { maxHp: 1000, energy: 50, brk: -1 })], [fe("Left", 1e9, { atk: 1, spd: 10 }), fe("Middle", 9e8, { atk: 70, spd: 100 }), fe("Right", 1e9, { atk: 1, spd: 10 })], { flat: true, limit: 1050 }) },
  { name: "s2-damage-record", seed: "cw3:s2:damage-record",
    about: "an invented Off-Field page behind a plain attacker in a flat fight: the enemy with the highest Max HP has its mark; it records 30% of the DMG the squad deals to the marked enemy and 10% of the DMG to the others, as applied (nothing past an enemy's HP, no carried overkill, no True DMG); its Ultimate deals 20% of the record to its target and 60% shared evenly among all enemies as True DMG, and the record starts again",
    input: fight([fa("Striker", 100, 0, { maxHp: 1e9, brk: -1 }), clause("Ledger", 1, 100, { brk: -1 })], [fe("Big", 1e9, { atk: 1, spd: 10 }), fe("Small", 5e8, { atk: 1, spd: 10 }), fe("Tiny", 250, { atk: 1, spd: 10 })], { flat: true, limit: 650 }) },
  { name: "s2-setbacks-counter-king", seed: "cw3:s2:setbacks",
    about: "Strength Through Setbacks in a flat fight: two On-Field characters with the same Counter, the first of them the Counter King, against two enemies that attack one of them at a time; each attack that reaches the Counter King is a stack (5% each, ASSUMED: of the Counter's listed DMG, 99 stacks at most), counted before the Counter that answers it; the other character's Counter does not grow",
    input: fight([own("King", 100, COUNTERS, { maxHp: 1e9, brk: -1 }), own("Squire", 100, COUNTERS, { maxHp: 1e9, brk: -1 })], [fe("Brute", 1e9, { atk: 10, spd: 100 }), fe("Thug", 9e8, { atk: 10, spd: 130 })], { flat: true, limit: 650, setbacks: { king: 0, per: 0.05, cap: 99 } }) },
  // ---- Added with the second review of task 8: each row's Counter and each row's Follow-Up ATK as an ability of its
  // own, and a Shutdown over an Ultimate made of several parts. Flat fights, worked out again by the oracle.
  { name: "s2-damage-two-counters", seed: "cw3:s2:damage-two-counters",
    about: "an invented On-Field page with two rows that each list a Counter, alone in a flat fight against two enemies that attack: the first row's Counter answers each attack on its owner and the second row's every second one, each at the attacker, each by its own count and through its own effect",
    input: fight([clause("Duelist", 2, 100, { maxHp: 1e9, brk: -1 })], [fe("Brute", 1e9, { atk: 10, spd: 100 }), fe("Thug", 9e8, { atk: 10, spd: 130 })], { flat: true, limit: 650 }) },
  { name: "s2-damage-two-follow-ups", seed: "cw3:s2:damage-two-follow-ups",
    about: "an invented On-Field page with two rows that each list a Follow-Up ATK, beside two faster attackers in a flat fight: the squad's attacks launch each row's Follow-Up ATK up to its own limit between its owner's turns (once for the first row, three times for the second), each through its own effect",
    input: fight([fa("Striker", 100, 1, { maxHp: 1e9, brk: -1 }), fa("Second", 100, 1, { maxHp: 1e9, brk: -1 }), clause("Chaser", 1, 100, { maxHp: 1e9, brk: -1 })], [fe("Wall", 1e9, { atk: 1, spd: 10 }), fe("Post", 9e8, { atk: 1, spd: 10 })], { flat: true, limit: 450 }) },
  { name: "s2-damage-shutdown-ultimate", seed: "cw3:s2:damage-shutdown-ultimate",
    about: "Backend Shutdown in a flat fight with the invented Off-Field page whose Ultimate is two sets of hits and two amounts of True DMG: every part of that Ultimate, her first attack, deals 1 DMG at most, and her Skill and her second Ultimate after it are whole again; the On-Field attacker is never cut",
    input: fight([fa("Striker", 100, 0, { maxHp: 1e9, brk: -1 }), clause("Ledger", 1, 100, { brk: -1, energy: 50 })], [fe("Big", 1e9, { atk: 1, spd: 10 }), fe("Small", 5e8, { atk: 1, spd: 10 })], { flat: true, limit: 650, affixes: ["Backend Shutdown"] }) },
  // ---- Added with the third review of task 8: the DoTs an Ultimate sets off are the ones the enemy had before it.
  { name: "s2-damage-zone-dot-page", seed: "cw3:s2:damage-zone-dot-page",
    about: "an invented Off-Field page with a DoT of its own (30% for two turns, from its Talent), a Zone's DoT and a DoT sized from the enemy's Max HP (both NOT PLAYED), behind an On-Field character with a DoT of three turns. Its first Ultimate comes before any DoT is on an enemy and sets off nothing: the DoT that Ultimate's own attack applies is not one the enemy had. Its second Ultimate makes every DoT the enemy had before it deal 140% of a tick at once, its own from the turn before and the other character's, each as its owner's DoT under the attack that applied it, and again not the one its own attack applies",
    input: fight([own("Poisoner", 300, { dot: { share: 0.5, turns: 3 } }, { maxHp: 6000 }), clause("Siren", 2, 240, { energy: 50 })], line(3, 60000, { spd: 90 }), { limit: 650 }) },
  // ---- Added with the fourth review of task 8: every row that launches a Follow-Up ATK after an ally's Ultimate is
  // an ability of its own. A flat fight, worked out again by the oracle.
  { name: "s2-damage-two-ultimate-follow-ups", seed: "cw3:s2:damage-two-ultimate-follow-ups",
    about: "an invented Off-Field page with two rows that each launch a Follow-Up ATK after an On-Field character's Ultimate, behind a character who casts four Ultimates, in a flat fight: each row's Follow-Up ATK is an attack of its own through its own effect, for its own row's amount at every enemy; the first row's is launched twice per character and again after its owner's own Ultimate, as its row says; the second row's three times per character and never again, because no sentence of its row gives the count back",
    input: fight([own("Caster", 100, { ult: { cost: 100, aoe: false } }, { maxHp: 1e9, brk: -1, energy: 350 }), clause("Bombardier", 1, 100, { maxHp: 1e9, brk: -1 })], [fe("Big", 1e9, { atk: 1, spd: 10 }), fe("Small", 9e8, { atk: 1, spd: 10 })], { flat: true, limit: 450 }) },
  // ---- Added with the fifth review of task 8: the Energy a page states for its Basic ATK is the turn's, wherever
  // its sentence stands in its row. A flat fight, with its Energy worked out again by the oracle.
  { name: "s2-damage-move-energy", seed: "cw3:s2:damage-move-energy",
    about: "an invented Off-Field page that states the Energy of its Follow-Up ATK and then the Energy of its Basic ATK, both in its Ultimate's row, behind an attacker twice as fast, in a flat fight from no Energy: each Basic ATK gives its owner the 15 Energy the page states and each Follow-Up ATK the 12, and the Ultimate is cast on the turns those fill its cost of 100 (at 500 and at 800), not on the turns the generic gain per action would (400, 600 and 800)",
    input: fight([fa("Striker", 100, 1, { maxHp: 1e9, brk: -1 }), clause("Appraiser", 1, 100, { maxHp: 1e9, brk: -1, energy: -50 })], [fe("Wall", 1e9, { atk: 1, spd: 10 }), fe("Post", 9e8, { atk: 1, spd: 10 })], { flat: true, limit: 820 }) },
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
