/**
 * Damage clauses of a character page that the move reader (moves.ts) cannot place: a hit sized from another hit's
 * multiplier, a multiplier by the equipment worn, DoTs that deal damage at once, a Follow-Up ATK with a trigger of its
 * own (an ally's Ultimate, an attack on a marked enemy), points that are counted and spent, a Zone's Additional DMG,
 * and damage from a tally the fight keeps (HP lost, DMG recorded).
 *
 * Each is read from whole sentences of one position at one star, in the wording the 4.7 pages use, and becomes plain
 * data: abilities for the fight's dispatcher (fight/abilityTypes.ts), effects added to the turn move or the Ultimate,
 * a mark, a multiplier or a record for the profile. Nothing here names a character: a page with the same sentences
 * gets the same abilities. A form whose parts are not all on the page gives nothing and says why.
 *
 * VERIFIED (HSR Wiki, Version 4.7 character pages): every amount, count, cap and condition read here.
 * ASSUMED: the readings in DAMAGE_ASSUMED, each named in the claim of the sentence it is used for.
 * NOT PLAYED: what the sentences ask for beyond that; `claims` says so per sentence, for the coverage record.
 */
import type { AbilityDef, AbilityEffect } from "./abilityTypes";
import type { Hit, MoveSet, Stat } from "../moves";

export const DAMAGE_ASSUMED = {
  /**
   * "…additionally deals 1 instance of Additional DMG equal to 120% of the Skill's DMG multiplier to the enemy
   * target": the Skill it stands in names no single target (all enemies, then random ones). The instance goes to the
   * move's main target, which for every move in this simulator is the weakest enemy when the move is used.
   */
  skillExtraTarget: "the move's main target: the weakest enemy when the Skill is used",
  /**
   * "When other allies in the squad are equipped with 1/2/3 or more pieces of equipment, they deal DMG equal to
   * 105%/110%/120% of the original DMG": every instance of DMG of every other character, DoT included, by the pieces
   * that character wears. A summon or helper wears nothing and is not multiplied.
   */
  gear: "every instance of DMG of every other character, DoT included; summons and helpers wear nothing",
  /**
   * "If the enemy target is in a DoT state, all the DoTs they currently take will instantly deal DMG equal to 150% of
   * the original DMG": "the original DMG" is one tick of that DoT. The DoTs are the ones the fight keeps (one per
   * attack that applied one), on every enemy standing after the Ultimate's hits. Each deals as its own owner's DoT
   * under the attack that applied it, and keeps its turns. A DoT that this Ultimate's own attack puts on an enemy is
   * not among them: where the simulator puts a kit's DoT (after an attack's hits, on its main target) is its own
   * ASSUMED placement, and the page does not say that the Ultimate's hit gives the enemy a DoT before this clause
   * looks. So an enemy that had no DoT before the Ultimate takes nothing from it. Until the third review the Ultimate
   * made the DoT it had just applied deal damage at once.
   */
  dotBurst: "one tick of each DoT the fight keeps on each enemy standing after the Ultimate's hits, as its own owner's DoT; turns unchanged; a DoT this Ultimate's own attack applies is not included",
  /**
   * "After … attacks" / "is attacked by …": an attack is a character's turn move, or an Ultimate that deals damage
   * (fight/abilities.ts, the "ally-attack" trigger). Follow-Up ATKs, Counters, DoT and the attacks of summons and
   * helpers are not counted, as for every Follow-Up ATK the fight plays.
   */
  attack: "a character's turn move or damaging Ultimate; Follow-Up ATKs, Counters, DoT and summons' attacks are not counted",
  /** A mark no enemy has goes to the first enemy of the wave's line-up among those tied for the lowest HP or the highest Max HP. */
  markTie: "the first in the wave's line-up",
  /**
   * "While the Zone lasts": the page gives the Zone no duration in this position. It lasts from the Ultimate that
   * activates it to the end of the fight (the same reading as a state without a duration, TEAM_ASSUMED.noDuration).
   * "The target that has the highest HP among the hit targets": current HP, among the enemies the attack reached that
   * still stand, chosen again for each instance. The Ultimate that activates the Zone counts as an attack itself.
   */
  zone: "from the Ultimate that activates it to the end of the fight; the highest current HP among the hit enemies still standing, per instance",
  /** "Consumes HP equal to 20% of Max HP": that amount, and never the last point of HP (the page does not say what happens with less). */
  hpCost: "never the last point of HP",
  /**
   * "The tally of X's HP loss in the current battle": the HP enemy attacks, strike-backs and burns take from the
   * character after Shields, and the HP their own abilities consume; never more than they had. A revive is not a loss.
   */
  hpLoss: "HP taken by enemies after Shields and HP consumed by own abilities, never more than was left",
  /**
   * "Will record …% of the non-True DMG dealt by ally squad": every instance of DMG an ally, a summon or a helper
   * deals, as applied (so nothing past the enemy's HP: "Overflow DMG will not be recorded"). True DMG, and carried
   * overkill, are amounts the fight deals as they are, and are not recorded.
   */
  record: "every instance of DMG by an ally, a summon or a helper, as applied; True DMG and carried overkill are not recorded",
  /** "Up to 1 time(s) per turn … resets at the start of X's turn": the uses come back with the owner's own turn (fight/abilities.ts). */
  perTurn: "the owner's own turn gives the use back",
  /**
   * A value listed by star ("18/24/30") for an owner whose star is past the list: the last value listed is used, as
   * the move reader does at four stars for a page that lists three (moves.ts Hit.fourthSource "ASSUMED third star").
   * Such a value is not one the page lists for that star: the claim of its sentence says so, and a hit sized from it
   * carries `fourthSource`. A page that lists a value for the star is read as written.
   */
  fourthStar: "the page lists no value for this star, so the last value it lists is used (the move reader's fourth-star fallback)",
  /**
   * 'Makes one designated enemy become the "Bait" and deals … DMG … to it': the fight designates nobody, so the enemy is
   * the Skill's main target (the weakest enemy, as for every move here). The mark is given after the Skill's damage, so
   * that "if the target is already the "Bait"" in the next sentence is about the enemy that had it before this Skill.
   */
  markBySkill: "the designated enemy is the Skill's main target, the weakest enemy; the mark is given after the Skill's damage",
  /**
   * 'When X uses her Ultimate, she causes the primary target of her Ultimate to become "Patron"': the mark is given once
   * the Ultimate's damage has been dealt, to the enemy it was aimed at if it still stands. The page gives no order. The
   * order matters: the Ultimate's own hits are recorded before its True DMG is sized, at the share its target had before
   * the cast, so a target that did not have the mark yet is recorded at the share for other enemies.
   */
  markByUltimate: "the mark is given after the Ultimate's damage, so the Ultimate's own hits are recorded at the share its target had before the cast",
} as const;

/** "X% of Max HP" as a multiple of the same % of ATK: moves.ts MOVES_ASSUMED.statRatio, kept in step by a test. */
export const DAMAGE_STAT_RATIO: Record<Stat, number> = { ATK: 1, HP: 2.2, DEF: 1.2 };

export interface DamageClaim { status: "partial" | "not-played"; reason: string; claimId?: string }
export interface DamagePage {
  /**
   * A claim for one clause of a sentence whose other clauses are ordinary damage ('Makes one designated enemy become
   * the "Bait"' | "deals … DMG … to it"): for the clause that starts with `starts`. The other clauses keep the claims
   * the record gives ordinary damage.
   */
  clauseClaims?: { text: string; starts: string; claim: DamageClaim }[];
  /** Abilities of their own (a Follow-Up ATK with its page's trigger, points gained, a Zone's Additional DMG). */
  abilities: AbilityDef[];
  /** Added to the turn move after its hits. */
  turnAfter?: AbilityEffect[];
  /** Around the Ultimate's hits, in the page's order; `ultPlay` stands in for the hits themselves. */
  ultBefore?: AbilityEffect[]; ultPlay?: AbilityEffect[]; ultAfter?: AbilityEffect[];
  marks?: Record<string, "lowest-hp" | "highest-max-hp">;
  gear?: { others?: number[]; own?: number[] };
  record?: { mark: string; marked: number; others: number };
  /**
   * The page has a Follow-Up ATK sentence that is this reader's (conditionalHit): played by `abilities` with the trigger
   * the page states, or NOT PLAYED with the reason. The kit reader's generic Follow-Up ATK does not stand in for it.
   */
  ownsFollowUp?: boolean;
  /**
   * "Follow-Up ATK regenerates N Energy" on a page where the move reader launches Follow-Up ATKs of its own from the
   * page's amounts: each of those gives its owner this much Energy too (moves.ts puts it on them).
   */
  followUpEnergy?: number;
  /** What is played, in words, for the character card. */
  notes: string[];
  /** Per sentence of the page (as abilities.ts sentencesOf splits them): what is played of it, or why nothing is. */
  claims: Record<string, DamageClaim>;
}
export interface DamageRow { name: string; types: string[]; effect: string }

const NUM = String.raw`(\d[\d,.]*%(?:\s*\/+\s*\d[\d,.]*%)*)`;
const COUNT = String.raw`(\d+(?:\/\d+)*)`;
const STAT = String.raw`(ATK|Max HP|DEF)`;
const Q = String.raw`"([^"]+?)[.,]?"`;
const rx = (src: string) => new RegExp(src);
const sentencesOf = (effect: string): string[] => effect.split(/(?<=[.!])\s+|(?<=[.!]["”])\s+(?=[A-Z"“])|\n/).map((x) => x.trim()).filter(Boolean);
const listOf = (list: string) => list.replace(/,/g, "").split(/\/+/).map((x) => parseFloat(x)).filter((x) => Number.isFinite(x));
/**
 * The value of a list by star ("18/24/30", "9.0%/11.2%/16.2%"). A star past the list keeps its last value: ASSUMED
 * (DAMAGE_ASSUMED.fourthStar), and `past` says when that is so. One value alone is the same at every star.
 */
const at = (list: string, stars: number) => { const v = listOf(list); return v[Math.min(stars, v.length) - 1] ?? 0; };
/** True when the list is by star and has no value for this one: `at` gives its last value, which the page does not list for the star. */
const past = (list: string | undefined, stars: number) => { const n = list ? listOf(list).length : 0; return n > 1 && stars > n; };
const pct = (list: string, stars: number) => at(list, stars) / 100;
const statOf = (word: string): Stat => (/HP/.test(word) ? "HP" : /DEF/.test(word) ? "DEF" : "ATK");
const hit = (raw: number, stat: Stat, target: Hit["target"], count = 1): Hit => ({ mult: raw * DAMAGE_STAT_RATIO[stat], target, count, stat, raw });
const kindOf = (types: string[]) => { const t = types.join(" "); return /Ultimate/i.test(t) ? "ultimate" : /Skill/i.test(t) ? "skill" : /Basic ATK/i.test(t) ? "basic" : "other"; };
const pctText = (x: number) => `${Math.round(x * 1000) / 10}%`;

const F = {
  skillExtra: rx(String.raw`^When using Skill, additionally deals (\d+) instance(?:\(s\)|s)? of Additional DMG equal to (\d[\d.]*)% of the Skill's DMG multiplier to the enemy target\.$`),
  gearOwn: rx(String.raw`^When equipped with 1\/2\/3 or more pieces of equipment, [^.]*?Follow-Up ATK deals DMG equal to ${NUM} of the original DMG\.$`),
  gearOthers: rx(String.raw`^When other allies in the squad are equipped with 1\/2\/3 or more pieces of equipment, they deal DMG equal to ${NUM} of the original DMG\.$`),
  dotBurst: rx(String.raw`^If the enemy target is in a DoT state, all the DoTs they currently take will instantly deal DMG equal to ${NUM} of the original DMG\.$`),
  // An ally's Ultimate launches a Follow-Up ATK, a number of times per character; points gained, kept and spent on it.
  ultFollowUp: rx(String.raw`^After (other )?on-field ally characters use Ultimate, [^,.]+ launches Follow-Up ATK, dealing \w+ DMG equal to ${NUM} of [^.]*?${STAT} to all enemies\.$`),
  perCharacter: rx(String.raw`^This effect triggers up to (\d+) time(?:\(s\)|s)? per character\.$`),
  ultResets: rx(String.raw`^After [^,.]+ uses Ultimate, resets the trigger count for (?:other )?on-field ally characters and gains ${COUNT} ${Q}$`),
  deferred: /^If the target is defeated before the Follow-Up ATK is launched, then launches the Follow-Up ATK against new enemy targets entering the battlefield\.$/,
  pointPerAttack: rx(String.raw`^After any target in the ally squad attacks, [^,.]+ gains (\d+) ${Q},? up to a max of ${COUNT}\.$`),
  pointsAtEntry: rx(String.raw`^When entering combat, [^,.]+ gains ${COUNT} ${Q}$`),
  spendsAll: rx(String.raw`^When using the Talent's Follow-Up ATK, consumes all ${Q}$`),
  // The hit the points pay for. The page's word for it ("Rocket", or any other) is not part of the form.
  perPoints: rx(String.raw`^For every (\d+) ${Q} consumed, fires (\d+) extra [^,.]+, dealing \w+ DMG equal to ${NUM} of [^.]*?${STAT} to one random enemy\.$`),
  // Any damage paid for with points a move consumes, in whatever words: recognised so that no move deals it for nothing.
  paid: rx(String.raw`^For every (\d+) ${Q} consumed,`),
  zoneOn: /^Activates a Zone and deals\b/,
  zoneHits: rx(String.raw`^After the enemy is hit by an ally squad member's attack, for every 1 target hit, deals 1 instance of \w+ Additional DMG equal to ${NUM} of [^.]*?${STAT} to the target that has the highest HP among the hit targets\.$`),
  // A Zone's DoT for each instance of DoT its enemies take. Recognised so that nothing plays it (DAMAGE_NOT_PLAYED.zoneDot).
  zoneDot: rx(String.raw`^For every 1 instance of DoT taken by an enemy target within the Zone, [^,.]+ deals \w+ DoT equal to ${NUM} of [^.]*?${STAT} to them\.$`),
  followUpEnergy: /^(?:The Talent's )?Follow-Up ATK (?:regenerates|gains) (\d+) Energy\.$/,
  // A mark one enemy has, a Charge spent on a Follow-Up ATK at it, and an enhanced one after the Ultimate.
  markBySkill: rx(String.raw`^Makes one designated enemy become the ${Q} and deals\b`),
  markLowest: rx(String.raw`^When there is no ${Q} on the field, [^,.]+ immediately makes the enemy target with the lowest HP on the field become the ${Q}$`),
  markLatest: rx(String.raw`^The ${Q} state only takes effect on the most recent(?:ly applied)? target\.$`),
  markExtra: rx(String.raw`^If the target is already the ${Q},? additionally deals \w+ DMG equal to ${NUM} of [^.]*?${STAT} to it\.$`),
  stackExtra: rx(String.raw`^Whenever ${Q} reaches \d+ stack\(s\) or more, consumes \d+ stack\(s\) of "[^"]+" to additionally deal 1 instance of \w+ DMG equal to ${NUM} of [^.]*?${STAT} to all enemy targets, until\b`),
  charge: /^[^,.]+ starts with (\d+) Charge, up to a max of (\d+)\.$/,
  markFollowUp: rx(String.raw`^After ${Q} is attacked by an on-field ally target, [^,.]+ regenerates a fixed amount of (\d+) Energy, then consumes (\d+) Charge to launch a Follow-Up ATK against ${Q},? dealing \w+ DMG equal to ${NUM} of [^.]*?${STAT}\.$`),
  enhanced: rx(String.raw`^If this Follow-Up ATK is enhanced, it does not consume Charge, deals \w+ DMG equal to ${NUM} of [^.]*?${STAT} to all enemy targets, and additionally deals (\d+) instance of \w+ DMG equal to ${NUM} of [^.]*?${STAT} to all enemies at the end\.$`),
  ultEnhanced: /^Then, immediately launches 1 instance of enhanced Talent's Follow-Up ATK against them, and [^,.]+ gains (\d+) Charge\.$/,
  // Damage from the tally of the character's own HP loss.
  lossMain: rx(String.raw`^(?:Consumes HP equal to (\d+)% of Max HP, d|D)eals \w+ DMG to one enemy equal to ${NUM} of [^.]*?Max HP plus ${NUM} of the tally of [^.]*?HP loss in the current battle\.$`),
  lossAdjacent: rx(String.raw`^At the same time, deals \w+ DMG to adjacent targets equal to ${NUM} of [^.]*?Max HP plus ${NUM} of the tally of [^.]*?HP loss in the current battle\.$`),
  lossCap: rx(String.raw`^The tally of [^.]*?HP loss in the current battle is capped at ${NUM} of [^.]*?Max HP\.$`),
  lossReset: /^This value will be reset and re-accumulated after (?:his|her|their) Ultimate has been used\.$/,
  lowHpUse: /^Use when HP is below (\d+)% of Max HP\.$/,
  // A mark by Max HP, a Follow-Up ATK when it is attacked, a record of the squad's damage and True DMG from it.
  markHighest: rx(String.raw`^When [^,.]+ uses Skill or when there are no enemy targets in the ${Q} state on the field, [^,.]+ immediately causes one enemy target with the highest Max HP on the field to become the ${Q}$`),
  markByUlt: rx(String.raw`^When [^,.]+ uses (?:her|his|their) Ultimate, (?:she|he|they) causes? the primary target of (?:her|his|their) Ultimate to become ${Q}$`),
  patronFollowUp: rx(String.raw`^After the ${Q} gets attacked by other members of the ally squad, [^,.]+ immediately launches Follow-Up ATK against all enemies, dealing \w+ DMG equal to ${NUM} of [^.]*?${STAT}\.$`),
  perTurn: /^This effect can trigger up to (\d+) time(?:\(s\)|s)? per turn, and this trigger count resets at the start of [^.]*?turn\.$/,
  records: rx(String.raw`^[^,.]+ will record ${NUM} of the non-True DMG dealt by ally squad to the ${Q},? and ${NUM} of the non-True DMG dealt by ally squad to enemy targets other than the ${Q}$`),
  noOverflow: /^Overflow DMG will not be recorded\.$/,
  recordReset: /^After using (?:(?:her|his|their) )?Ultimate, resets the recorded value to 0\.$/,
  ultMain: rx(String.raw`^Deals \w+ DMG equal to ${NUM} of [^.]*?${STAT} to one designated enemy\.$`),
  tallyMain: /^Then, deals True DMG equal to (\d[\d.]*)% of the current tally kept by Talent to the one designated enemy\.$/,
  tallyAll: rx(String.raw`^Moreover, deals \w+ DMG equal to ${NUM} of [^.]*?${STAT} alongside True DMG equal to (\d[\d.]*)% of the current tally kept by Talent to all enemies\.$`),
  tallyEven: /^(?:And t|T)his True DMG is distributed evenly among all targets of this ability\.$/,
  // Evaluated with the damage clauses and NOT PLAYED: each form is recognised so that the record says exactly why.
  mostEquipped: rx(String.raw`^The team member with the most equipment gains ${Q},? increasing their DMG dealt by [^.]*?ally squad's equipment count, and after attacking, additionally deals\b`),
  breakRider: rx(String.raw`^When [^,.]+ next launches the third hit of ${Q},? additionally deals Break DMG equal to ${NUM} of [^.]*?Break DMG to all enemies\.$`),
  jointAttack: /\blaunch Joint ATK on the targets, dealing\b/,
} as const;

/**
 * The sentences whose damage has a trigger, a state or a price of its own, which only this file can keep: a Zone's
 * Additional DMG after the squad's attacks, a Zone's DoT, an instance paid for with stacks, a hit paid for with points
 * a Follow-Up ATK consumes, a Follow-Up ATK launched by an ally's Ultimate or by an attack on a marked enemy, the
 * enhanced version of one, and a hit for a target that already has a mark. The move reader (moves.ts) makes no move
 * and no hit of such a sentence, whatever else the page says or leaves out, and the kit reader (kits.ts) gives the kit
 * no generic DoT for one. It is played here with its own trigger where the page gives everything that takes, and is
 * NOT PLAYED otherwise: readDamagePage gives every such sentence a claim that says which (a test holds it to that).
 */
const CONDITIONAL = [F.zoneHits, F.zoneDot, F.stackExtra, F.perPoints, F.paid, F.ultFollowUp, F.markFollowUp, F.enhanced, F.patronFollowUp, F.markExtra] as const;
export const conditionalHit = (sentence: string): boolean => CONDITIONAL.some((form) => form.test(sentence));

/**
 * An additional amount whose occurrence or count hangs on something no fight counts: stacks of a state of the owner's
 * or of an enemy's, a draw sized from a stat, or the attacks of a character the page designates without saying whom.
 * No typed handler plays any of these (unlike CONDITIONAL, there is nothing a page could add that would let one), so
 * the move reader makes no hit of such a sentence and the kit reader no DoT (moves.ts unplayableHit, kits.ts), and the
 * reason below is what the record says. Until the fourth review of stage 2's damage clauses the reader dealt each of
 * them without its condition: the first as a hit of every Skill, the second as the kit's DoT for three turns, the
 * fourth once with every turn move (MOVES_ASSUMED.stackedExtra, removed), the fifth at a tenth of its amount with
 * every turn move, and the last as the owner's own turn move on every enemy.
 */
const UNCOUNTED: readonly [RegExp, (m: RegExpExecArray) => string][] = [
  // "If this attack reduces "Syzygy" to 0, additionally deals…"
  [rx(String.raw`^If this attack reduces ${Q} to 0, (?:it )?additionally deals\b`),
    (m) => `It is dealt only by an attack that brings "${m[1]}" to 0. The fight does not count "${m[1]}", so which attacks do is not known: the amount is in no move and nothing stands in for it.`],
  // "Then, additionally deals DMG a number of times equal to the number of "Magnetic Scale" stacks, with each hit dealing…"
  [rx(String.raw`\badditionally deals DMG a number of times equal to the number of ${Q} stacks\b`),
    (m) => `It is dealt once for each stack of "${m[1]}" its owner holds. The fight does not count "${m[1]}", so how many times is not known: no hit and no DoT is made of it, and nothing stands in for it.`],
  // "While in the "String Vibration Rock" state, each stack causes the enemy target to take Lightning DoT…"
  [rx(String.raw`^While in the ${Q} state, each stack causes the enemy target to take\b`),
    (m) => `A DoT for each stack of "${m[1]}" on the enemy. The fight puts "${m[1]}" on no enemy and counts no stacks of it, so it is never dealt. It is not the kit's ordinary DoT either: that is read from the page's other DoT sentences alone.`],
  // "For every 5 stack(s), after X uses his Skill to attack, deals 1 instance of … Additional DMG…"
  [/^For every \d+ stack(?:\(s\)|s)?, after [^,.]+, deals \d+ instance/,
    () => "It is dealt once for every so many stacks its owner has gathered. The fight does not count those stacks, so how many instances an attack adds, if any, is not known: the amount is in no move and nothing stands in for it."],
  // "For every 3% Lucky Strike Rate, there is a 1% chance to directly trigger "…," dealing…"
  [rx(String.raw`^For every \d[\d.]*% [^,.]+, there is a \d[\d.]*% chance to (?:directly )?trigger ${Q},? dealing\b`),
    (m) => `"${m[1]}" is dealt when a draw comes up whose chance is sized from one of its owner's stats. The fight makes no such draw, and plays no other way a page may give to trigger "${m[1]}", so it is never dealt, and no share of it is added to another move.`],
  // "After the "Debt Collector" attacks, deals 1 instance of … Additional DMG … to each enemy target hit…"
  [rx(String.raw`^After the ${Q} attacks, deals \d+ instance(?:\(s\)|s)? of (?:\w+ )?Additional DMG\b`),
    (m) => `It follows the attacks of the character who is the "${m[1]}", on the enemies that attack hit. The fight designates nobody as the "${m[1]}" (the page says the ability selects its target and not how), so whose attacks set it off is not known: it is in no move, and it is not its owner's own turn move.`],
];
/** Why no hit and no DoT is made of this sentence's amount, when its occurrence or count hangs on something the fight does not count. */
export const uncountedHit = (sentence: string): string | undefined => { for (const [form, why] of UNCOUNTED) { const m = form.exec(sentence); if (m) return why(m); } return undefined; };

/**
 * Why the move reader makes no hit of an amount that is only for enemies in a state ("to all Slowed enemy targets",
 * "to enemies marked by …", "if the target is already …") when no handler here keeps that state (moves.ts stateOnly).
 */
export const STATE_HIT = "It is dealt only to enemies in a state the fight does not keep for this page (Slowed, marked, already affected), or only when the enemy hit is in one: which enemies would take it, and when, is not known, so it is in no move and nothing stands in for it.";
/** Why the move reader makes no hit of an amount sized from the HP of the enemy that takes it (moves.ts enemySized). */
export const ENEMY_HP_HIT = "based on the enemy's HP";

/** Why three damage clauses that were evaluated stay NOT PLAYED (the reasons the record gives; one place, so that the documents quote them). */
export const DAMAGE_NOT_PLAYED = {
  mostEquipped: (state: string) => `"${state}" is not kept: the fight has no state that one character's kit gives to the squad member with the most equipment. The equipment each character wears is known to the fight, so its holder and the squad's count could be worked out; the sentence leaves open whether Off-Field and benched characters count, which enemy "the target" is when the attack reaches several, and who deals an amount sized from another character's Max HP. None of it is played.`,
  breakRider: "Break DMG of a share of the character's own Break DMG, at one numbered hit of a move, paid for with Charge gained from Weakness Breaks: the fight has one Break DMG amount per Weakness Break and no Break DMG of a character to take a share of, the move reader does not number a move's hits, and that Charge is not counted.",
  jointAttack: "A Joint ATK of the character and their memosprite: the fight has no attack that two units make together, and the Skill that launches it replaces the ordinary one only while the memosprite is on the battlefield, which nothing in the fight switches on. The ordinary Skill is played.",
  zoneDot: "A DoT the Zone deals for each instance of DoT an enemy inside it takes, at the start of each turn or after an attack by the squad, up to a number of times the page's next sentences give: the fight keeps no Zone for this page, does not count the instances of DoT an enemy takes, and has no DoT that an attack sets off. It is never dealt. It is not the kit's ordinary DoT either: that is read from the page's other DoT sentences alone.",
} as const;

interface Found { row: DamageRow; text: string; m: RegExpExecArray }
/**
 * The damage clauses of one position's rows at one star. `moves` is the move reader's result for the same rows: it is
 * changed in place where a clause replaces what the reader made of a sentence (a hit added to the Skill, an Ultimate
 * read here, the Follow-Up ATK this file plays with its own trigger). `hasUlt`: the position's card lists an Energy
 * cost, so an Ultimate is cast.
 */
export function readDamagePage(rows: readonly DamageRow[], stars: number, moves: MoveSet, hasUlt: boolean): DamagePage | undefined {
  const all = rows.filter((r) => !/^Summon\b/i.test(r.types.join(" ")) && !/^Takes effect only when the "Summon" Bond is active/i.test(r.effect.trim()))
    .flatMap((row) => sentencesOf(row.effect).map((text) => ({ row, text })));
  const find = (form: RegExp, row?: DamageRow): Found | undefined => { for (const s of all) { if (row && s.row !== row) continue; const m = form.exec(s.text); if (m) return { ...s, m }; } return undefined; };
  /** Every sentence of the position in this form, in the page's order: each is read on its own. */
  const findAll = (form: RegExp): Found[] => all.flatMap((s) => { const m = form.exec(s.text); return m ? [{ ...s, m }] : []; });
  const out: DamagePage = { abilities: [], notes: [], claims: {} };
  // A value read from a list by star that ends before this star (DAMAGE_ASSUMED.fourthStar): the claim says "last
  // listed" for it and ends with the reading, and a hit sized from it says so in `fourthSource`, like the move reader's.
  const late = (...lists: (string | undefined)[]) => lists.some((l) => past(l, stars));
  const word = (...lists: (string | undefined)[]) => (late(...lists) ? "last listed" : "listed");
  const fallback = (...lists: (string | undefined)[]) => (late(...lists) ? ` ASSUMED at ${stars} stars: ${DAMAGE_ASSUMED.fourthStar}.` : "");
  const starHit = (list: string, stat: Stat, target: Hit["target"], count = 1): Hit => ({ ...hit(pct(list, stars), stat, target, count), ...(stars === 4 && { fourthSource: past(list, stars) ? "ASSUMED third star" as const : "page" as const }) });
  const clauseClaim = (f: { text: string } | undefined | null, starts: string, status: DamageClaim["status"], reason: string, claimId?: string) => {
    if (f) out.clauseClaims = [...(out.clauseClaims ?? []), { text: f.text, starts, claim: { status, reason, ...(claimId && { claimId }) } }];
  };
  // A sentence with a claim is no longer one "no move uses": played, it leaves the reader's list; not played, the
  // list gives this reader's reason for it.
  const claim = (f: { text: string } | undefined | null, status: DamageClaim["status"], reason: string, claimId?: string) => {
    if (!f) return;
    out.claims[f.text] = { status, reason, ...(claimId && { claimId }) };
    moves.unread = status === "partial" ? moves.unread.filter((u) => u.text !== f.text) : moves.unread.map((u) => (u.text === f.text ? { ...u, why: reason } : u));
  };
  const read = (...texts: (Found | undefined | null)[]) => { const gone = new Set(texts.map((f) => f?.text)); moves.unread = moves.unread.filter((u) => !gone.has(u.text)); };
  const skillTurn = (row: DamageRow) => moves.from.turn && moves.moves.filter((x) => x.kind === "skill").length === 1 && moves.moves.some((x) => x.kind === "skill" && x.name === row.name);
  const ultRow = (row: DamageRow) => kindOf(row.types) === "ultimate";
  // "Follow-Up ATK regenerates N Energy": every Follow-Up ATK the page's own amounts launch gives it, whichever reader
  // launches it. The ones built here carry it as an effect (`energized`, which notes that one does); the move reader's
  // rows get it from `followUpEnergy` (moves.ts, fight/abilities.ts). The claim is made at the end, once for the page.
  const energyGain = find(F.followUpEnergy);
  let energyUsed = false;
  const energized = (): AbilityEffect[] => { if (!energyGain) return []; energyUsed = true; return [{ kind: "energy", amount: Number(energyGain.m[1]), to: "self" }]; };
  /** An id for a further ability of the same kind: "points:entry", then "points:entry:2"… */
  const numbered = (base: string) => { const n = out.abilities.filter((a) => a.id === base || a.id.startsWith(`${base}:`)).length; return n ? `${base}:${n + 1}` : base; };
  // Every Follow-Up ATK this reader launches is an ability of its own: the first is "follow-up", the next "follow-up:2"
  // and so on. The move reader's own rows are numbered after them (fight/abilities.ts), so no two share an effect.
  const followUpId = () => { const n = out.abilities.filter((a) => a.id === "follow-up" || /^follow-up:\d+$/.test(a.id)).length; return n ? `follow-up:${n + 1}` : "follow-up"; };

  // ---- "When using Skill, additionally deals 1 instance of Additional DMG equal to 120% of the Skill's DMG multiplier".
  const extra = find(F.skillExtra);
  if (extra) {
    const skill = moves.moves.find((x) => x.kind === "skill" && x.name === extra.row.name);
    const one = skill && skill.hits.length > 0 && skill.hits.every((h) => h.raw === skill.hits[0].raw && h.stat === skill.hits[0].stat) ? skill.hits[0] : undefined;
    if (one && skillTurn(extra.row) && moves.turn) {
      const share = Number(extra.m[2]) / 100;
      const inherited = one.fourthSource === "ASSUMED third star";
      moves.turn = [...moves.turn, { ...hit(one.raw * share, one.stat, "one", Number(extra.m[1])), ...(one.fourthSource && { fourthSource: one.fourthSource }) }];
      read(extra);
      claim(extra, "partial", `After the Skill's hits, ${extra.m[1]} instance of ${extra.m[2]}% of the multiplier ${inherited ? "the Skill is played with at this star" : "the Skill lists for this star"} (${pctText(one.raw)}), in the Skill's own attack. ASSUMED target (the Skill names none): ${DAMAGE_ASSUMED.skillExtraTarget}.${inherited ? ` ASSUMED at ${stars} stars: ${DAMAGE_ASSUMED.fourthStar}.` : ""}`, "skill-multiplier-extra");
    } else claim(extra, "not-played", !skill || !skillTurn(extra.row) ? "The Skill it adds to is not the move this position is played with." : "The Skill lists more than one multiplier, and the page does not say which one this is a share of.");
  }

  // ---- "When (other allies are) equipped with 1/2/3 or more pieces of equipment…".
  const others = find(F.gearOthers), own = find(F.gearOwn);
  if (others) {
    const list = others.m[1].replace(/,/g, "").split(/\/+/).map((x) => parseFloat(x) / 100);
    if (list.length === 3 && list.every((x) => x > 0)) {
      const words = list.map((x) => Math.round(x * 100) + "%").join(" / ");
      out.gear = { ...out.gear, others: list };
      out.notes.push(`other characters deal ${words} of their DMG with 1 / 2 / 3 or more pieces of equipment`);
      claim(others, "partial", `Every other character deals ${words} of their DMG while they wear 1 / 2 / 3 or more pieces of equipment, read from the equipment each wears in the fight. The three values are the three thresholds, at every star. ASSUMED: ${DAMAGE_ASSUMED.gear}.`, "gear-threshold");
    } else claim(others, "not-played", "The sentence does not list one value for each of the three thresholds.");
  }
  if (own) {
    const list = own.m[1].replace(/,/g, "").split(/\/+/).map((x) => parseFloat(x) / 100);
    if (list.length === 3 && list.every((x) => x > 0)) {
      const words = list.map((x) => Math.round(x * 100) + "%").join(" / ");
      out.gear = { ...out.gear, own: list };
      out.notes.push(`own Follow-Up ATK deals ${words} with 1 / 2 / 3 or more pieces of equipment`);
      claim(own, "partial", `Every Follow-Up ATK the fight launches for the owner deals ${words} of its DMG while the owner wears 1 / 2 / 3 or more pieces of equipment. The three values are the three thresholds, at every star.`
        + (moves.from.followUp ? "" : " ASSUMED: the page lists no amounts for a Follow-Up ATK, so the one that is multiplied is the kit reader's generic Follow-Up ATK (an ASSUMED share after an ASSUMED number of ally attacks). NOT PLAYED for the Counters the page lists: no Currency Wars source says that a Counter is a Follow-Up ATK."), "gear-threshold");
    } else claim(own, "not-played", "The sentence does not list one value for each of the three thresholds.");
  }

  // ---- "…all the DoTs they currently take will instantly deal DMG equal to 150% of the original DMG."
  const burst = find(F.dotBurst);
  if (burst) {
    if (ultRow(burst.row) && hasUlt) {
      const share = pct(burst.m[1], stars);
      out.ultAfter = [...(out.ultAfter ?? []), { kind: "dot-burst", share }];
      out.notes.push(`after the Ultimate's hits: every DoT on every enemy deals ${pctText(share)} of a tick at once`);
      read(burst);
      claim(burst, "partial", `After the Ultimate's hits, every DoT on every enemy standing deals ${pctText(share)} of one of its ticks at once, as the DoT of the character who applied it and under the attack that applied it; its remaining turns are unchanged. ASSUMED: ${DAMAGE_ASSUMED.dotBurst}.${fallback(burst.m[1])}`, "dot-burst");
    } else claim(burst, "not-played", "It belongs to an Ultimate, and this position casts none with an Energy cost.");
  }

  // ---- Follow-Up ATKs after an ally's Ultimate, with points ("Rocket Components") gained, kept and spent on one.
  // The move reader makes no move of a sentence that launches one or of one on the points' hits (conditionalHit):
  // each is played here, with what the page says of it, or by nothing. Every sentence that launches one is an ability
  // of its own, with the amount of its sentence and the limit and reset of its row. Until the fourth review only the
  // first such sentence of a page was read: a second row's Follow-Up ATK was launched by nothing and had no claim.
  const fuAll = findAll(F.ultFollowUp);
  const spendAll = findAll(F.spendsAll), rocketAll = findAll(F.perPoints), gainAll = findAll(F.pointPerAttack), startAll = findAll(F.pointsAtEntry);
  // Points are counted when the page says all of it: which Follow-Up ATK consumes them, what a number of them adds to
  // it, and at least one way they are gained. "The Talent's Follow-Up ATK" that consumes them is the one launched in
  // the sentence's own row, or the only one the page launches after an Ultimate, or the only one whose row gives these
  // points with the owner's Ultimate. With two or more and none of that, the page does not say which one it is, and
  // the points are not counted.
  interface Points { name: string; fu?: Found; rockets: Found[]; gains?: Found; starts?: Found; refills?: Found; counted: boolean; max?: number; why: string }
  const pointsOf = new Map<string, Points>(), paidWith = new Map<Found, Points>();
  for (const s of spendAll) {
    const name = s.m[1];
    if (pointsOf.has(name)) continue;
    // …or, failing both, the one whose own row gives these points ("…resets the trigger count … and gains 5 "X"").
    const giving = fuAll.filter((f) => find(F.ultResets, f.row)?.m[2] === name);
    const fu = fuAll.find((f) => f.row === s.row) ?? (fuAll.length === 1 ? fuAll[0] : giving.length === 1 ? giving[0] : undefined);
    const other = fu && paidWith.get(fu);
    const rockets = rocketAll.filter((r) => r.m[2] === name);
    const gains = gainAll.find((g) => g.m[2] === name), starts = startAll.find((g) => g.m[2] === name);
    const resets = fu && find(F.ultResets, fu.row), refills = resets && resets.m[2] === name ? resets : undefined;
    const counted = !!fu && !other && rockets.length > 0 && (!!gains || !!starts || !!refills);
    const why = !fu ? `The page launches ${fuAll.length} Follow-Up ATKs after an ally's Ultimate. The sentence that says a Follow-Up ATK consumes the "${name}" is in the row of none of them, and no one row of theirs gives these points: the page does not say which one consumes them, so they are not counted and no hit is dealt for them.`
      : other ? `The Follow-Up ATK that would consume them already consumes "${other.name}", and the fight counts one kind of point for an ability, so the "${name}" are not counted.`
      : !rockets.length ? `The page does not say what the "${name}" the Follow-Up ATK consumes add to it, so they are not counted.`
      : `No sentence of the page gives the owner any "${name}" in this position, so none are counted and no hit is dealt for them.`;
    const pts: Points = { name, fu, rockets, gains, starts, refills, counted, max: gains ? at(gains.m[3], stars) : undefined, why };
    pointsOf.set(name, pts);
    if (counted) paidWith.set(fu!, pts);
  }
  for (const fu of fuAll) {
    const pts = paidWith.get(fu), name = pts?.name ?? "", max = pts?.max;
    const per = find(F.perCharacter, fu.row), resets = find(F.ultResets, fu.row), deferred = find(F.deferred, fu.row);
    const stat = statOf(fu.m[3]);
    const hits: Hit[] = [starHit(fu.m[2], stat, "all")];
    for (const r of pts?.rockets ?? []) hits.push({ ...starHit(r.m[4], statOf(r.m[5]), "random"), per: { resource: name, every: Number(r.m[1]), mode: "spent", each: Number(r.m[3]), separate: true } });
    const id = followUpId(), further = id !== "follow-up";
    out.abilities.push({
      id, source: further ? `Follow-Up ATK: ${fu.row.name}` : "Follow-Up ATK", path: "follow-up", trigger: { on: "ally-ultimate", scope: "others", count: 1 }, conditions: [{ kind: "actor-place", place: "on" }],
      // The uses per character come back with the owner's Ultimate where the row says so, and not otherwise.
      target: { main: "weakest", fallback: "weakest" }, ...(per && { caps: { perActor: Number(per.m[1]), ...(!resets && { perActorKept: true }) } }), ...(pts && { spends: name }),
      effects: [{ kind: "hits", hits }, ...energized()],
    });
    if (pts?.starts) out.abilities.push({ id: numbered("points:entry"), source: `"${name}" when entering combat`, trigger: { on: "entry", scope: "self", count: 1 }, once: true, effects: [{ kind: "resource", name, amount: at(pts.starts.m[1], stars), ...(max !== undefined && { max }) }] });
    if (pts?.gains) out.abilities.push({ id: numbered("points:attack"), source: `"${name}" after the squad's attacks`, trigger: { on: "ally-attack", scope: "squad", count: 1 }, effects: [{ kind: "resource", name, amount: Number(pts.gains.m[1]), max }] });
    if (pts?.refills) out.ultAfter = [...(out.ultAfter ?? []), { kind: "resource", name, amount: at(pts.refills.m[1], stars), ...(max !== undefined && { max }) }];
    out.ownsFollowUp = true;
    const who = fu.m[1] ? "another On-Field character" : "an On-Field character";
    out.notes.push(`Follow-Up ATK ${further ? `"${fu.row.name}" ` : ""}after ${who}'s Ultimate${per ? ` (${per.m[1]} per character${resets ? " until their own Ultimate" : ""})` : ""}: ${pctText(hits[0].raw)} ${stat === "HP" ? "Max HP " : ""}to all enemies${(pts?.rockets ?? []).map((r, k) => `, then one ${pctText(hits[k + 1].raw)} hit on a random enemy per ${r.m[1]} "${name}" used up`).join("")}`);
    read(fu);
    claim(fu, "partial", `Launched after each Ultimate ${who} casts (a character, in that position), with or without damage, at every enemy for the ${word(fu.m[2])} amount.${fuAll.length > 1 ? ` Each of the ${fuAll.length} sentences of this page that launch a Follow-Up ATK after an Ultimate is an ability of its own, with its own count per character.` : ""} ASSUMED: a Max HP amount is sized like every Max HP hit of this simulator (moves.ts MOVES_ASSUMED.statRatio).${fallback(fu.m[2])}`, "ultimate-follow-up");
    claim(per, "partial", `Each character's Ultimates launch it at most ${per?.m[1]} time(s); the count is kept per character and ${resets ? "comes back only with the owner's own Ultimate" : "does not come back: no sentence of this row resets it"}.`, "ultimate-follow-up-limit");
    if (resets) claim(resets, "partial", pts && pts.refills?.text === resets.text
      ? `After each Ultimate of the owner the counts per character start again and the ${word(resets.m[1])} ${at(resets.m[1], stars)} "${name}" are gained${max !== undefined ? `, never more than the ${max} the page ${late(pts.gains?.m[3]) ? "last lists" : "allows"}` : ""}.${fallback(resets.m[1], pts.gains?.m[3])}`
      : "After each Ultimate of the owner the counts per character start again. The points the sentence gives are NOT PLAYED: the page's other sentences do not count them.", "ultimate-follow-up-reset");
    claim(deferred, "not-played", "A Follow-Up ATK that finds no enemy standing is not launched and is not kept for the next wave: the fight has no launch that waits for a target.");
  }
  if (fuAll.length) {
    // The sentences about points, each by the points it names: counted, or the reason they are not.
    const unpaid = "No sentence of the page says that the Follow-Up ATK consumes these points, so they are not counted and nothing is dealt for them.";
    const twice = (name: string) => `Another sentence of the page already says this of the "${name}", and that one is the one counted.`;
    read(...rocketAll, ...spendAll);
    for (const g of gainAll) {
      const p = pointsOf.get(g.m[2]), on = !!p?.counted && p.gains === g;
      claim(g, on ? "partial" : "not-played", on
        ? `After each attack by the squad the owner gains the listed ${g.m[1]} "${p.name}", never more than the ${p.max} ${late(g.m[3]) ? "the page last lists" : "listed for this star"}. ASSUMED: ${DAMAGE_ASSUMED.attack}.${fallback(g.m[3])}`
        : !p ? unpaid : p.counted ? twice(p.name) : p.why, on ? "points-attack" : undefined);
    }
    for (const g of startAll) {
      const p = pointsOf.get(g.m[2]), on = !!p?.counted && p.starts === g;
      claim(g, on ? "partial" : "not-played", on
        ? `Gained once when the fight starts: the ${word(g.m[1])} ${at(g.m[1], stars)} "${p.name}"${p.max !== undefined ? `, never more than ${p.max}` : ""}.${fallback(g.m[1], p.gains?.m[3])}`
        : !p ? unpaid : p.counted ? twice(p.name) : p.why, on ? "points-entry" : undefined);
    }
    for (const s of spendAll) {
      const p = pointsOf.get(s.m[1])!;
      claim(s, p.counted ? "partial" : "not-played", p.counted ? `Every "${p.name}" held is used up when the Follow-Up ATK is launched.` : p.why, p.counted ? "points-spend" : undefined);
    }
    for (const r of rocketAll) {
      const p = pointsOf.get(r.m[2]);
      claim(r, p?.counted ? "partial" : "not-played", p?.counted
        ? `For every ${r.m[1]} "${p.name}" the Follow-Up ATK uses up, ${r.m[3]} more hit of the ${word(r.m[4])} amount lands on a random enemy, each chosen on its own, in the same attack after the hit on all enemies. A point left over is used up without a hit.${fallback(r.m[4])}`
        : !p ? "The points it counts are not ones the page says the Follow-Up ATK consumes, so no hit is dealt for them. It is no hit of any other move either." : `${p.why} It is no hit of any other move either.`, p?.counted ? "points-hits" : undefined);
    }
  } else {
    // No sentence launches a Follow-Up ATK the points could be counted for: the hits they pay for are parts of an
    // attack this reader never makes. Until the third review the move reader launched them as an attack of their own,
    // after every second attack by an ally and for no points at all.
    const orphan = "Points are counted only for a Follow-Up ATK the page launches after an ally's Ultimate, and no sentence launches one in this position";
    // A page whose only Follow-Up ATK sentence is such a hit has no Follow-Up ATK of the kit reader's typical size
    // launched in its place (kits.ts KIT_ACTIONS.followUp): it is this reader's to refuse.
    if (rocketAll.length) out.ownsFollowUp = true;
    for (const r of rocketAll) claim(r, "not-played", `It is a part of the Talent's Follow-Up ATK (one more hit for the points that attack consumes). ${orphan}. Nothing else deals it: it is no attack of its own and no hit of another move.`);
    for (const s of spendAll) claim(s, "not-played", `It is about the points the Talent's Follow-Up ATK consumes. ${orphan}, so no points are consumed.`);
    for (const g of [...gainAll, ...startAll]) if (pointsOf.has(g.m[2])) claim(g, "not-played", `The points are spent on the Talent's Follow-Up ATK alone. ${orphan}, so they are not counted.`);
  }
  // Damage paid for with points in any other words ("…consumed, deals … to all enemies"): this reader has no hit for
  // it, and the move reader makes none (conditionalHit), so that no move deals it for nothing.
  for (const p of findAll(F.paid)) if (!F.perPoints.test(p.text)) claim(p, "not-played", `Damage paid for with the "${p.m[2]}" a move consumes, in words this reader has no hit for: the one form it deals is one more hit on one random enemy for the points a Follow-Up ATK after an ally's Ultimate uses up. The "${p.m[2]}" are not counted for it, so it is never dealt: it is no hit of any move.`);

  // ---- A Zone's Additional DMG after the squad's attacks.
  // The move reader makes no hit of the Ultimate from the sentence (conditionalHit): it is the Zone's, after attacks.
  const zone = find(F.zoneHits);
  if (zone) {
    const on = find(F.zoneOn, zone.row);
    if (on && ultRow(zone.row) && hasUlt) {
      const stat = statOf(zone.m[2]), one = starHit(zone.m[1], stat, "one"), raw = one.raw;
      out.ultBefore = [...(out.ultBefore ?? []), { kind: "resource", name: "Zone", amount: 1, max: 1 }];
      out.abilities.push({
        id: "zone", source: "Zone Additional DMG", path: "additional", trigger: { on: "ally-attack", scope: "squad", count: 1 }, conditions: [{ kind: "resource", name: "Zone", min: 1 }],
        effects: [{ kind: "struck-hits", hit: one }],
      });
      out.notes.push(`Zone (from the first Ultimate on): after each attack by the squad, one ${pctText(raw)} ${stat === "HP" ? "Max HP " : ""}hit per enemy it reached, on the one with the most HP among them`);
      read(zone);
      claim(zone, "partial", `Once the Ultimate has activated the Zone: after each attack by the squad, one instance of the ${word(zone.m[1])} amount per enemy that attack reached, each on the enemy with the most HP among them, as Additional DMG of its own (no Follow-Up ATK). ASSUMED: ${DAMAGE_ASSUMED.zone}. ASSUMED: ${DAMAGE_ASSUMED.attack}.${fallback(zone.m[1])}`, "zone-additional");
      // "Activates a Zone and deals …": the activation is this clause's; the damage beside it is the Ultimate's own.
      clauseClaim(on, "Activates a Zone", "partial", `The Ultimate activates the Zone as it is cast, before its own hits, so the Zone's Additional DMG follows that Ultimate's attack too. It is activated once: a later Ultimate changes nothing about it. ASSUMED: ${DAMAGE_ASSUMED.zone}.`, "zone-activation");
    } else {
      const why = !on ? "No sentence of its row activates a Zone, so none is ever up and its Additional DMG is never dealt. It is no hit of the row's move either."
        : "The Zone is activated by an Ultimate, and this position casts none with an Energy cost. Its Additional DMG is never dealt, and is no hit of the row's move either.";
      claim(zone, "not-played", why);
      clauseClaim(on, "Activates a Zone", "not-played", "No Zone is activated: this position casts no Ultimate with an Energy cost.");
    }
  }

  // ---- An instance paid for with stacks of a named state, dealt whenever enough of them are held: stacks the fight
  // does not count. NOT PLAYED on any page, whatever else it lists; the move reader makes no hit of it (conditionalHit).
  const stacks = find(F.stackExtra);
  if (stacks) claim(stacks, "not-played", `"${stacks.m[1]}" is not counted: the fight keeps no such stacks, so the instances they pay for are never dealt.`);

  // ---- A Zone's DoT for each instance of DoT its enemies take: NOT PLAYED on any page (the move reader makes no DoT
  // of it, conditionalHit). Until the third review it was the kit's DoT: put on the main target by every attack of its
  // owner, with no Zone and no instance of DoT before it, and made to deal damage at once by the Ultimate of the same row.
  claim(find(F.zoneDot), "not-played", DAMAGE_NOT_PLAYED.zoneDot);

  // ---- Marks ("Bait", "Patron"): a named state one enemy has at a time, and the clauses that read it. Each clause is
  // read from its own sentence: which enemy has the mark, a hit for a target that already has it, Energy and a
  // Follow-Up ATK for Charge when it is attacked, an enhanced Follow-Up ATK after the Ultimate, a Follow-Up ATK on all
  // enemies, a record of the DMG it takes. A clause is played when the page gives what that clause needs, whatever
  // else the page lists or leaves out, and is NOT PLAYED when its mark or its trigger cannot be established: the move
  // reader has made no move of any of them (conditionalHit), so nothing stands in. Until the third review all of this
  // was built from the sentence that launches the Follow-Up ATK at the mark (or, for the second mark, from the
  // sentence on the record), and a page without that one sentence fell back to the general reader's schedules.
  const bySkill = find(F.markBySkill), lowest = find(F.markLowest), highest = find(F.markHighest), byUlt = find(F.markByUlt), latest = find(F.markLatest);
  /** The sentences that say which enemy has this mark, as far as the position plays what they stand in. */
  const givers = (mark: string) => ({
    lowest: lowest && lowest.m[1] === mark ? lowest : undefined,
    highest: highest && highest.m[1] === mark ? highest : undefined,
    bySkill: bySkill && bySkill.m[1] === mark && skillTurn(bySkill.row) ? bySkill : undefined,
    byUlt: byUlt && byUlt.m[1] === mark && hasUlt ? byUlt : undefined,
  });
  const given = (mark: string) => Object.values(givers(mark)).some(Boolean);
  const noMark = (mark: string) => `No sentence of the page that this position plays says which enemy is the "${mark}", so no enemy ever has it`;
  /** The marks a played clause reads: only those are kept by the fight. */
  const marksRead = new Set<string>();

  // -- "If the target is already the "Bait," additionally deals…": the Skill's further hit, when the enemy the Skill
  // attacks had the mark before this Skill. The move reader makes no hit of it; it is added to the Skill here, after
  // the Skill's own hits, tied to the mark.
  const already = find(F.markExtra);
  if (already) {
    const mark = already.m[1], skill = moves.moves.find((x) => x.kind === "skill" && x.name === already.row.name);
    if (given(mark) && skill && skillTurn(already.row) && moves.turn) {
      const k = Math.min(skill.hits.length, moves.turn.length);
      moves.turn = [...moves.turn.slice(0, k), { ...starHit(already.m[2], statOf(already.m[3]), "one"), ifMark: mark }, ...moves.turn.slice(k)];
      marksRead.add(mark);
      claim(already, "partial", `The Skill's further hit of the ${word(already.m[2])} amount, dealt when the enemy the Skill attacks had the "${mark}" before this Skill, and not otherwise. ASSUMED: the Skill's target is the weakest enemy, as for every move of this simulator.${fallback(already.m[2])}`, "mark-extra");
    } else claim(already, "not-played", !given(mark) ? `${noMark(mark)} and the hit is never dealt. It is no hit of the Skill without the mark either.` : "The Skill it belongs to is not the move this position is played with, so the hit is never dealt.");
  }

  // -- "If this Follow-Up ATK is enhanced, it … deals … to all enemy targets, and additionally deals 1 instance … at the
  // end", launched by "Then, immediately launches 1 instance of enhanced Talent's Follow-Up ATK" in the Ultimate's row.
  // It needs those two sentences and an Ultimate that is cast: no mark and no Charge.
  // The Ultimate launches "1 instance of enhanced Talent's Follow-Up ATK". With amounts for more than one enhanced
  // Follow-Up ATK the page does not say which that is, and none is launched (each is claimed NOT PLAYED below).
  const enhancedAll = findAll(F.enhanced), ultEnh = find(F.ultEnhanced);
  const enhanced = enhancedAll.length === 1 ? enhancedAll[0] : undefined;
  const noEnhanced = enhancedAll.length > 1 ? `of which the page lists ${enhancedAll.length} without saying which one this is` : "for which the page gives no amounts";
  const ultCast = !!ultEnh && hasUlt && ultRow(ultEnh.row);
  const viaUlt = !!enhanced && ultCast;

  // -- 'After "Bait" is attacked by an on-field ally target, X regenerates a fixed amount of 8 Energy, then consumes 1
  // Charge to launch a Follow-Up ATK against "Bait"': two clauses. The Energy needs the mark alone. The Follow-Up ATK
  // also needs the sentence on the Charge the owner starts with and may hold.
  const UNSPENT = "The Follow-Up ATK the Charge is spent on is never launched in this position, so no Charge is counted.";
  // Every such sentence is read on its own and is an ability of its own, with its own amount and Energy.
  let launches = false;
  /** The Charge sentence of the first of them that is launched: the Charge the Ultimate gives is capped by it. */
  let charge: Found | undefined;
  // The Charge is its owner's, and one is counted: the sentence that says what they start with and may hold is the one
  // in the row of the first Follow-Up ATK that is launched for Charge, or the only one the page has. Every further
  // row's Follow-Up ATK takes from that same Charge.
  const charges = findAll(F.charge);
  for (const baitFu of findAll(F.markFollowUp)) {
    const own = find(F.charge, baitFu.row) ?? charge ?? (charges.length === 1 ? charges[0] : undefined);
    const mark = baitFu.m[1], same = mark === baitFu.m[4], markable = same && given(mark);
    const launch = markable && !!own;
    const stat = statOf(baitFu.m[6]), cost = Number(baitFu.m[3]);
    const cond: AbilityDef["conditions"] = [{ kind: "actor-place", place: "on" }, { kind: "struck", mark }];
    if (markable) marksRead.add(mark);
    if (launch && !out.abilities.some((a) => a.id === "charge:start")) out.abilities.push({ id: "charge:start", source: "Charge at the start", trigger: { on: "fight-start", scope: "self", count: 1 }, once: true, effects: [{ kind: "resource", name: "Charge", amount: Number(own!.m[1]), max: Number(own!.m[2]) }] });
    if (markable) out.abilities.push({ id: numbered("mark:energy"), source: `Energy when the "${mark}" is attacked`, trigger: { on: "ally-attack", scope: "squad", count: 1 }, conditions: cond, effects: [{ kind: "energy", amount: Number(baitFu.m[2]), to: "self" }] });
    const id = launch ? followUpId() : "";
    if (launch) out.abilities.push({
      id, source: id === "follow-up" ? "Follow-Up ATK" : `Follow-Up ATK: ${baitFu.row.name}`, path: "follow-up", trigger: { on: "ally-attack", scope: "squad", count: 1 }, conditions: cond, spend: { name: "Charge", amount: cost },
      target: { main: "mark", fallback: "none", mark }, effects: [{ kind: "hits", hits: [starHit(baitFu.m[5], stat, "one")] }, ...energized()],
    });
    out.ownsFollowUp = true;
    // The card says what is launched; with the Energy alone it says that.
    const pool = charge ?? own, further = id !== "" && id !== "follow-up";
    if (launch) out.notes.push(`Follow-Up ATK ${further ? `"${baitFu.row.name}" ` : ""}at the "${mark}" after an On-Field character's attack reaches it, for ${cost} Charge (${further ? "the same Charge" : `starts with ${pool!.m[1]}, at most ${pool!.m[2]}`}): ${pctText(pct(baitFu.m[5], stars))} to that enemy${viaUlt && !further ? "; after each Ultimate an enhanced one on all enemies, twice, for no Charge" : ""}`);
    else if (markable) out.notes.push(`${baitFu.m[2]} Energy each time an On-Field character's attack reaches the "${mark}" (the Follow-Up ATK for Charge is not launched: the page ${charges.length ? "does not say which Charge it consumes" : "gives no sentence on the Charge"})`);
    // The two clauses, as the record splits the sentence: the Energy, and the Follow-Up ATK for Charge.
    const gains = `After an On-Field character's attack reaches the enemy that has the "${mark}", the owner gains the listed ${baitFu.m[2]} Energy, whether or not a Follow-Up ATK follows. ASSUMED: ${DAMAGE_ASSUMED.attack}.`;
    const strikes = `After that Energy the owner uses ${cost} Charge, if they have it, to launch a Follow-Up ATK of the ${word(baitFu.m[5])} amount at the enemy that has the "${mark}" then; with less Charge nothing is launched.${fallback(baitFu.m[5])}`;
    const unmarked = !same ? "The sentence names two different states for the enemy that is attacked and the enemy the Follow-Up ATK is aimed at, so neither clause is played." : `${noMark(mark)}: no attack reaches one.`;
    const uncharged = charges.length
      ? "The page has several sentences on the Charge the owner starts with and none in this row: it does not say which of them this Follow-Up ATK consumes from, so it is never launched. Nothing else launches it."
      : "The page gives no sentence on the Charge the owner starts with and may hold in this position, so the Follow-Up ATK that consumes Charge is never launched. Nothing else launches it.";
    clauseClaim(baitFu, "After ", markable ? "partial" : "not-played", markable ? gains : `${unmarked} No Energy is gained.`, markable ? "mark-energy" : undefined);
    clauseClaim(baitFu, "consumes ", launch ? "partial" : "not-played", launch ? strikes : markable ? uncharged : `${unmarked} The Follow-Up ATK is never launched.`, launch ? "mark-follow-up" : undefined);
    read(baitFu);
    claim(baitFu, markable ? "partial" : "not-played", launch ? `${gains} ${strikes}` : markable ? `${gains} NOT PLAYED: the Follow-Up ATK. ${uncharged}` : `${unmarked} Neither the Energy nor the Follow-Up ATK is played.`, launch ? "mark-follow-up" : markable ? "mark-energy" : undefined);
    // One Charge is counted for its owner: the first such sentence a launched Follow-Up ATK goes by.
    const counted = !launch || !charge || charge.text === own!.text;
    if (own) claim(own, launch && counted ? "partial" : "not-played", !launch ? UNSPENT : counted ? `The owner starts each fight with the listed ${own.m[1]} Charge and never holds more than ${own.m[2]}.` : "Another sentence of the page already says what Charge the owner starts with and may hold, and that one is the one counted: every Follow-Up ATK that consumes Charge takes from it.", launch && counted ? "charge" : undefined);
    if (launch) { launches = true; charge ??= own; }
  }
  // A sentence on Charge in a row that launches no such Follow-Up ATK.
  for (const c of charges) if (!out.claims[c.text]) claim(c, "not-played", launches ? "Another sentence of the page already says what Charge the owner starts with and may hold, and that one is the one counted: every Follow-Up ATK that consumes Charge takes from it." : UNSPENT);

  // "…and X gains 3 Charge" in the Ultimate's row: counted where the Follow-Up ATK that consumes Charge is played.
  const recharges = ultCast && launches;
  if (viaUlt) {
    const hits = [starHit(enhanced!.m[1], statOf(enhanced!.m[2]), "all"), starHit(enhanced!.m[4], statOf(enhanced!.m[5]), "all", Number(enhanced!.m[3]))];
    out.abilities.push({ id: "follow-up:enhanced", source: "enhanced Follow-Up ATK", path: "follow-up", trigger: { on: "ally-ultimate", scope: "self", count: 1 }, target: { main: "weakest", fallback: "weakest" }, effects: [{ kind: "hits", hits }, ...energized()] });
    if (!launches) out.notes.push("after each Ultimate an enhanced Follow-Up ATK on all enemies, twice");
  }
  if (recharges) out.ultAfter = [...(out.ultAfter ?? []), { kind: "resource", name: "Charge", amount: Number(ultEnh!.m[1]), max: Number(charge!.m[2]) }];
  if (enhanced) {
    out.ownsFollowUp = true;
    read(enhanced);
    claim(enhanced, viaUlt ? "partial" : "not-played", viaUlt
      ? `Played as the enhanced Follow-Up ATK the Ultimate launches: the first ${word(enhanced.m[1])} amount to every enemy, then the ${word(enhanced.m[4])} further instance to every enemy, for no Charge. NOT PLAYED: any other way a Follow-Up ATK becomes enhanced.${fallback(enhanced.m[1], enhanced.m[4])}`
      : !ultEnh ? "No sentence of the page launches an enhanced Follow-Up ATK in this position, so it is never dealt. It is no Follow-Up ATK on a schedule of the simulator's own either."
      : "The sentence that launches it belongs to an Ultimate, and this position casts none with an Energy cost. It is never dealt.", viaUlt ? "enhanced-follow-up" : undefined);
  }
  if (enhancedAll.length > 1) {
    out.ownsFollowUp = true;
    read(...enhancedAll);
    for (const e of enhancedAll) claim(e, "not-played", `The page gives amounts for ${enhancedAll.length} enhanced Follow-Up ATKs, and the one sentence that launches an enhanced Follow-Up ATK launches "1 instance" without saying of which. None is launched, and none is a Follow-Up ATK on a schedule of the simulator's own.`);
  }
  if (ultEnh) claim(ultEnh, viaUlt || recharges ? "partial" : "not-played",
    viaUlt ? `After the Ultimate's own hits: ${recharges ? `the listed ${ultEnh.m[1]} Charge (never more than ${charge!.m[2]} held), then ` : ""}one enhanced Follow-Up ATK as an attack of its own.${recharges ? " ASSUMED order: the Charge is given with the Ultimate, before the Follow-Up ATK, which uses none." : " NOT PLAYED: the Charge it gives, which nothing spends in this position."}`
    : recharges ? `After the Ultimate's own hits the owner gains the listed ${ultEnh.m[1]} Charge (never more than ${charge!.m[2]} held). NOT PLAYED: the enhanced Follow-Up ATK, ${noEnhanced}.`
    : !ultCast ? "This position casts no Ultimate with an Energy cost."
    : `NOT PLAYED: the enhanced Follow-Up ATK, ${noEnhanced}, and the Charge, which nothing spends in this position.`, viaUlt ? "enhanced-follow-up" : recharges ? "charge" : undefined);

  // ---- An Ultimate sized from Max HP plus the tally of the character's own HP loss.
  const lossMain = find(F.lossMain);
  if (lossMain) {
    const adj = find(F.lossAdjacent, lossMain.row), cap = find(F.lossCap, lossMain.row), reset = find(F.lossReset, lossMain.row);
    const needs = find(F.lowHpUse, lossMain.row);
    if (ultRow(lossMain.row) && hasUlt && cap && reset && !needs) {
      const top = pct(cap.m[1], stars), R = DAMAGE_STAT_RATIO.HP;
      const hits: Hit[] = [{ ...starHit(lossMain.m[2], "HP", "one"), plus: { tally: "hp-loss", mult: pct(lossMain.m[3], stars) * R, raw: pct(lossMain.m[3], stars), cap: top } }];
      if (adj) hits.push({ ...starHit(adj.m[1], "HP", "adjacent"), plus: { tally: "hp-loss", mult: pct(adj.m[2], stars) * R, raw: pct(adj.m[2], stars), cap: top } });
      // A hit is inherited when any of its three values by star is (its share of Max HP, of the tally, or the cap).
      if (stars === 4) { if (late(lossMain.m[2], lossMain.m[3], cap.m[1])) hits[0].fourthSource = "ASSUMED third star"; if (adj && late(adj.m[1], adj.m[2], cap.m[1])) hits[1].fourthSource = "ASSUMED third star"; }
      moves.ult = hits; moves.from.ult = true;
      if (lossMain.m[1]) out.ultBefore = [...(out.ultBefore ?? []), { kind: "hp-cost", share: Number(lossMain.m[1]) / 100, of: "max" }];
      out.ultAfter = [...(out.ultAfter ?? []), { kind: "reset", tally: "hp-loss" }];
      out.notes.push(`the Ultimate adds a share of the HP lost since the last one (counted up to ${pctText(top)} of Max HP)${lossMain.m[1] ? ` and costs ${lossMain.m[1]}% of Max HP` : ""}`);
      read(lossMain, adj, cap, reset);
      const how = `ASSUMED tally: ${DAMAGE_ASSUMED.hpLoss}.`;
      claim(lossMain, "partial", `${lossMain.m[1] ? `The Ultimate first consumes the listed ${lossMain.m[1]}% of Max HP (ASSUMED: ${DAMAGE_ASSUMED.hpCost}), which counts toward the tally. ` : ""}It then deals the ${word(lossMain.m[2])} share of Max HP plus the ${word(lossMain.m[3])} share of the HP lost since the last Ultimate to its main target. ${how} ASSUMED: a Max HP amount is sized like every Max HP hit of this simulator, and the main target is the weakest enemy.${fallback(lossMain.m[2], lossMain.m[3])}`, "hp-loss-tally");
      if (adj) claim(adj, "partial", `The enemies beside the main target take the ${word(adj.m[1])} share of Max HP plus the ${word(adj.m[2])} share of the same tally, in the same attack. ${how}${fallback(adj.m[1], adj.m[2])}`, "hp-loss-tally");
      claim(cap, "partial", `The tally counts for no more than the ${word(cap.m[1])} ${pctText(top)} of Max HP when the Ultimate is sized.${fallback(cap.m[1])}`, "hp-loss-tally");
      claim(reset, "partial", "The tally starts again from zero once the Ultimate's hits have been dealt.", "hp-loss-tally");
    } else {
      const why = needs ? `This position's Ultimate has no Energy cost: the page uses it when HP falls below ${needs.m[1]}% of Max HP, a moment the fight does not have (a killing blow revives the character at full HP). The Ultimate is not cast, so its damage from the HP-loss tally is not dealt.`
        : !hasUlt || !ultRow(lossMain.row) ? "It belongs to an Ultimate, and this position casts none with an Energy cost."
        : "The page does not give both the tally's cap and its reset, so the tally cannot be played as stated.";
      for (const f of [lossMain, adj, cap, reset]) claim(f, "not-played", why);
    }
  }

  /**
   * The True DMG an Ultimate deals from the record, where the record is not played. The sentence that deals an
   * ordinary amount "alongside" the True DMG keeps that amount: the move reader makes a hit of it like any other, and
   * the claim says so. Until the third review the whole sentence was called NOT PLAYED while the Ultimate dealt the hit.
   */
  const refuseTally = (why: string) => {
    const tallyMain = find(F.tallyMain), tallyAll = find(F.tallyAll), even = tallyAll && find(F.tallyEven, tallyAll.row), recReset = find(F.recordReset);
    for (const f of [tallyMain, even, recReset]) claim(f, "not-played", why);
    const amount = tallyAll ? pct(tallyAll.m[1], stars) : 0;
    const dealt = hasUlt && !!tallyAll && ultRow(tallyAll.row) && moves.from.ult && moves.moves.some((m) => m.kind === "ultimate" && m.name === tallyAll.row.name)
      && !!moves.ult?.some((h) => h.target === "all" && Math.abs(h.raw - amount) < 1e-9);
    claim(tallyAll, dealt ? "partial" : "not-played", dealt ? `The listed amount to every enemy is a hit of the Ultimate, read like any other of its hits. NOT PLAYED: the True DMG beside it. ${why}` : why, dealt ? "compiled-damage" : undefined);
  };

  // ---- A record of the squad's DMG by whether its target has a mark ("Patron"), and True DMG from it with the Ultimate.
  const records = find(F.records);
  if (records && records.m[2] === records.m[4]) {
    const mark = records.m[2];
    const noOver = find(F.noOverflow, records.row), recReset = find(F.recordReset, records.row);
    const tallyMain = find(F.tallyMain), tallyAll = find(F.tallyAll), even = tallyAll && find(F.tallyEven, tallyAll.row);
    const ultMain = tallyMain && find(F.ultMain, tallyMain.row);
    const playsUlt = given(mark) && hasUlt && !!tallyMain && !!tallyAll && !!even && !!ultMain && !!recReset && ultRow(tallyMain.row) && tallyAll.row === tallyMain.row;
    const idle = "Nothing the fight plays for this position deals damage from the record.";
    if (playsUlt) {
      const rec = { mark, marked: pct(records.m[1], stars), others: pct(records.m[3], stars) };
      out.record = rec;
      marksRead.add(mark);
      const first = starHit(ultMain!.m[1], statOf(ultMain!.m[2]), "one"), wide = starHit(tallyAll!.m[1], statOf(tallyAll!.m[2]), "all");
      moves.ult = [first, wide]; moves.from.ult = true;
      out.ultPlay = [{ kind: "hits", hits: [first] }, { kind: "tally", tally: "recorded", share: Number(tallyMain!.m[1]) / 100, clear: 0, to: "aimed" },
        { kind: "hits", hits: [wide] }, { kind: "tally", tally: "recorded", share: Number(tallyAll!.m[3]) / 100, clear: 0, to: "split" }];
      out.ultAfter = [...(out.ultAfter ?? []), { kind: "reset", tally: "recorded" }];
      out.notes.push(`records ${pctText(rec.marked)} of the squad's DMG to the "${mark}" and ${pctText(rec.others)} of its DMG to other enemies; the Ultimate deals ${tallyMain!.m[1]}% of the record to its target and ${tallyAll!.m[3]}% shared among all enemies as True DMG, then the record starts again`);
      read(tallyMain, tallyAll, even);
      claim(records, "partial", `The owner records the ${word(records.m[1], records.m[3])} share of every instance of DMG the squad deals: ${pctText(rec.marked)} of what the enemy with the "${mark}" takes and ${pctText(rec.others)} of what any other enemy takes. ASSUMED: ${DAMAGE_ASSUMED.record}. NOT PLAYED: anything that changes the shares during a run.${fallback(records.m[1], records.m[3])}`, "damage-record");
      claim(noOver, "partial", "What is recorded is the DMG applied: nothing past the HP the enemy had left.", "damage-record");
      claim(tallyMain, "partial", `After the Ultimate's hit on its main target: True DMG of the listed ${tallyMain!.m[1]}% of the DMG recorded so far, to that enemy if it still stands, as it is (no modifier is applied to True DMG).`, "damage-record");
      claim(tallyAll, "partial", `Then the ${word(tallyAll!.m[1])} amount to every enemy, and True DMG of the listed ${tallyAll!.m[3]}% of the DMG recorded, shared evenly among the enemies standing.${fallback(tallyAll!.m[1])}`, "damage-record");
      claim(even, "partial", "The True DMG of this part is one amount, divided evenly among the enemies standing when it is dealt.", "damage-record");
      claim(recReset, "partial", "The record starts again from zero once the Ultimate has been played.", "damage-record");
    } else {
      for (const f of [records, noOver]) claim(f, "not-played", idle);
      refuseTally("The page does not give every part of the record and of the Ultimate that releases it for a position that casts an Ultimate, so none of it is played.");
    }
  } else if (!records) {
    // True DMG from a tally on a page with no sentence that says what is recorded: nothing is kept to deal it from.
    refuseTally("No sentence of the page says what is recorded for this position, so there is no tally and no True DMG is dealt from one.");
  }

  // ---- 'After the "Patron" gets attacked by other members of the ally squad, X immediately launches Follow-Up ATK
  // against all enemies': it needs the mark and nothing else. No record, no Ultimate.
  // Every such sentence is an ability of its own, with the limit of its own row.
  for (const pfu of findAll(F.patronFollowUp)) {
    const mark = pfu.m[1], perTurn = find(F.perTurn, pfu.row);
    out.ownsFollowUp = true;
    read(pfu);
    if (given(mark)) {
      const uses = perTurn ? Number(perTurn.m[1]) : undefined;
      marksRead.add(mark);
      const id = followUpId();
      out.abilities.push({
        id, source: id === "follow-up" ? "Follow-Up ATK" : `Follow-Up ATK: ${pfu.row.name}`, path: "follow-up", trigger: { on: "ally-attack", scope: "others", count: 1 }, conditions: [{ kind: "struck", mark }], ...(uses !== undefined && { caps: { betweenOwnTurns: uses } }),
        target: { main: "weakest", fallback: "weakest" }, effects: [{ kind: "hits", hits: [starHit(pfu.m[2], statOf(pfu.m[3]), "all")] }, ...energized()],
      });
      out.notes.push(`Follow-Up ATK on all enemies after another squad member's attack reaches the "${mark}"${uses !== undefined ? ` (${uses} between own turns)` : ""}: ${pctText(pct(pfu.m[2], stars))}`);
      claim(pfu, "partial", `Launched at every enemy for the ${word(pfu.m[2])} amount after an attack by another squad member reaches the enemy that has the "${mark}". ASSUMED: ${DAMAGE_ASSUMED.attack}.${fallback(pfu.m[2])}`, "mark-follow-up");
      if (perTurn) claim(perTurn, "partial", `At most ${uses} time(s) between two turns of the owner. ASSUMED: ${DAMAGE_ASSUMED.perTurn}.`, "mark-follow-up");
    } else {
      claim(pfu, "not-played", `${noMark(mark)}: no attack reaches one and the Follow-Up ATK is never launched. It is no Follow-Up ATK on a schedule of the simulator's own either.`);
      claim(perTurn, "not-played", "The Follow-Up ATK it limits is never launched in this position.");
    }
  }

  // ---- The marks. One that a played clause reads is kept by the fight, from the sentences that say who has it; one
  // that nothing reads is not kept, and its sentences say so.
  const unread = (mark: string) => `Nothing the fight plays for this position reads the "${mark}", so it is not kept.`;
  for (const mark of new Set([lowest?.m[1], highest?.m[1], bySkill?.m[1], byUlt?.m[1]].filter((x): x is string => !!x))) {
    const g = givers(mark), kept = marksRead.has(mark);
    if (g.lowest) {
      if (kept) out.marks = { ...out.marks, [mark]: "lowest-hp" };
      claim(g.lowest, kept ? "partial" : "not-played", kept ? `Whenever no enemy on the field has the "${mark}" (at the start, when its holder is defeated, when a wave arrives) the enemy with the lowest HP gets it at once. ASSUMED tie: ${DAMAGE_ASSUMED.markTie}.` : unread(mark), kept ? "mark" : undefined);
    }
    if (g.highest) {
      if (kept && !g.lowest) out.marks = { ...out.marks, [mark]: "highest-max-hp" };
      // "When X uses Skill … immediately causes one enemy target with the highest Max HP on the field to become the Patron."
      if (kept && moves.from.turn && moves.moves.some((x) => x.kind === "skill")) out.turnAfter = [...(out.turnAfter ?? []), { kind: "mark", name: mark, on: "highest-max-hp" }];
      claim(g.highest, kept ? "partial" : "not-played", kept ? `Whenever no enemy on the field has the "${mark}", and after each Skill of the owner, the enemy with the highest Max HP gets it. ASSUMED tie: ${DAMAGE_ASSUMED.markTie}.` : unread(mark), kept ? "mark" : undefined);
    }
    // 'Makes one designated enemy become the "Bait" and deals…': the mark is this clause's; the damage is the Skill's.
    if (g.bySkill) {
      if (kept) out.turnAfter = [...(out.turnAfter ?? []), { kind: "mark", name: mark, on: "aimed" }];
      clauseClaim(g.bySkill, "Makes one designated enemy become the", kept ? "partial" : "not-played", kept ? `After the Skill's hits the enemy the Skill was aimed at has the "${mark}", if it still stands, and the enemy that had it before does not. ASSUMED: ${DAMAGE_ASSUMED.markBySkill}.` : unread(mark), kept ? "mark" : undefined);
    }
    if (g.byUlt) {
      if (kept) out.ultAfter = [...(out.ultAfter ?? []), { kind: "mark", name: mark, on: "aimed" }];
      claim(g.byUlt, kept ? "partial" : "not-played", kept ? `After the Ultimate, the enemy it was aimed at has the "${mark}", if it still stands. ASSUMED (the page says "when … uses" and gives no order): ${DAMAGE_ASSUMED.markByUltimate}.` : unread(mark), kept ? "mark" : undefined);
    }
  }
  if (bySkill && !skillTurn(bySkill.row)) clauseClaim(bySkill, "Makes one designated enemy become the", "not-played", "The Skill it belongs to is not the move this position is played with, so it marks nobody.");
  if (byUlt && !hasUlt) claim(byUlt, "not-played", "This position casts no Ultimate with an Energy cost, so it marks nobody.");
  if (latest) {
    const kept = marksRead.has(latest.m[1]) && given(latest.m[1]);
    claim(latest, kept ? "partial" : "not-played", kept ? `One enemy has the "${latest.m[1]}" at a time: giving it to another takes it from the one before.` : unread(latest.m[1]), kept ? "mark" : undefined);
  }

  // "Follow-Up ATK regenerates N Energy": claimed once for the page, for every Follow-Up ATK its amounts launch.
  // The move reader's own Follow-Up ATK rows (`moves.followUp`, with the page's amounts) gain it too: the fight adds it
  // to each of them from `followUpEnergy`. Until the fourth review only the Follow-Up ATKs built in this file had it,
  // so a row of the move reader's beside one of them launched without the Energy the record said every one gives.
  if (energyGain) {
    if (moves.followUp) out.followUpEnergy = Number(energyGain.m[1]);
    if (energyUsed || moves.followUp) claim(energyGain, "partial", `Each Follow-Up ATK this page launches gives its owner the listed ${energyGain.m[1]} Energy.`, "follow-up-energy");
    else if (out.ownsFollowUp) claim(energyGain, "not-played", "No Follow-Up ATK of this page is launched in this position, so no Energy is gained for one.");
  }

  // ---- Evaluated and NOT PLAYED: the record gives the reason for each.
  const quench = find(F.mostEquipped);
  if (quench) claim(quench, "not-played", DAMAGE_NOT_PLAYED.mostEquipped(quench.m[1]));
  claim(find(F.breakRider), "not-played", DAMAGE_NOT_PLAYED.breakRider);
  claim(find(F.jointAttack), "not-played", DAMAGE_NOT_PLAYED.jointAttack);

  // A page with such a sentence has numbers for a Follow-Up ATK: it is not a page without damage amounts.
  if (out.ownsFollowUp) moves.from.followUp = true;
  return out.abilities.length || out.turnAfter || out.ultBefore || out.ultPlay || out.ultAfter || out.marks || out.gear || out.record || out.clauseClaims || out.followUpEnergy || Object.keys(out.claims).length ? out : undefined;
}

/**
 * The claim for one sentence of the page, or undefined when no damage clause was read from it. `clause`: the part of
 * the sentence that is asked about; a claim for that clause alone comes first (DamagePage.clauseClaims).
 */
export const damageClaimFor = (page: DamagePage | undefined, text: string, clause = text): DamageClaim | undefined =>
  page?.clauseClaims?.find((c) => c.text === text && clause.startsWith(c.starts))?.claim ?? page?.claims[text];
