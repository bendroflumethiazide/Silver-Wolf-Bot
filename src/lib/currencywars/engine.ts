/**
 * Currency Wars battle engine: a fight simulated turn by turn. The outcome comes from the fight itself.
 *
 * VERIFIED rules (HSR Wiki, "Currency Wars/Nodes", the combat tutorials and the 4.7 Affix page):
 * - Everyone acts on Action Value: one turn every 10000 / SPD. A node has an Action Value countdown; all enemies
 *   defeated before it runs out = won, otherwise lost with the share cleared.
 * - A character who takes a killing blow revives at full HP at once, and the countdown loses 15 Action Value
 *   (35 from Cobalt Silver). Squad sustain therefore protects the clock.
 * - Boss fights: bosses have 2 phases (3 on the Third Plane); with less than 100 Action Value left the squad enters
 *   "Ultimate Instant" and deals 200% DMG.
 * - Off-field characters fight automatically with their off-field abilities; Energy fills toward each character's
 *   Ultimate (Energy costs are on the character pages).
 * - Every affix effect here is the wiki's text (see AFFIXES in affixes.ts).
 * ASSUMED (ENGINE_ASSUMED, Energy provenance in fight/energy.ts): base SPD 100, ally base HP, how strongly enemies hit,
 * Toughness sizes and what a Weakness Break does, hit variance, AoE share, and enemies' attack patterns. The game
 * doesn't publish these for Currency Wars.
 *
 * Time (fight/clock.ts): one clock that only moves forward. Action Value left = limit − elapsed − penalties. Events
 * are written in the order they happen, each with the next sequence number, and nothing is written after the end.
 * ASSUMED, because the wiki only says that the countdown loses Action Value:
 * - an action due at the very moment the countdown reaches zero still happens (as in 2.0.1);
 * - a penalty that uses up the countdown ends the fight at once, at the current time: the rest of that enemy action
 *   and any Counter to it are not played (2.0.1 played them, then moved the clock back to "limit − penalty");
 * - a fight with no countdown (Reward nodes) has nothing to take a penalty from: it is recorded as waived;
 * - the fight is over the moment the last enemy of the last wave is defeated: the rest of the turn in progress (the
 *   turn move after a lethal Ultimate, its HP cost, a heal, a shield) is not played (2.0.1 played it);
 * - a defeated enemy stops attacking: the allies its area attack had not reached yet are not hit (2.0.1 hit them, and
 *   could charge a killing blow after the fight was won);
 * - Ultimate Instant starts the moment the countdown shows less than 100, penalties included, so a Counter to the
 *   blow whose penalty crossed the line already deals 200% (2.0.1 looked only before each scheduled action).
 * Damage (fight/effects.ts): every instance names the effect that dealt it and the attack it belongs to.
 * Abilities (fight/abilities.ts): a kit's turn move, Ultimate, Follow-Up ATK, Counter, entering-combat move, opening
 * shield and turn-end support are plain ability definitions, found due by one dispatcher per fight and played here
 * (`playAbility`). A Counter counts the attacks its page says count (VERIFIED for Dan Heng • Imbibitor Lunae: five on
 * himself), answers the one that completes the count and aims at that attacker; what the pages leave open is ASSUMED
 * in ABILITY_ASSUMED. Why DoT ticks, Weakness Break, overkill, Execute, helpers and Elation stay typed handlers is in
 * docs/CURRENCY_WARS_STAGE2.md, "Task 3".
 *
 * Targets, Lucky Strike, protection and overkill (ASSUMED where the pages don't settle it; all listed in
 * docs/CURRENCY_WARS_MISSING_AND_ASSUMED.txt, "Stage 1, task 7"):
 * - A move with the wiki's numbers fixes its targets before it deals any damage: the main target (the weakest enemy)
 *   and that enemy's neighbours in the wave's line-up at that moment. A neighbour that is down is skipped, never
 *   replaced. Hits that choose on purpose still choose per hit: "random", "all" and "split" among the living, and a
 *   single-target hit whose target is down goes on to the weakest enemy left (as in 2.0.1).
 * - Lucky Strike: the rate is the fighter's resolved rate (the sheet's base 5% is in it once, fight/squad.ts) minus
 *   Lost Luck, clamped to 0–100%. A helper without a character sheet has rate 0. A flat fight makes no Lucky Strike
 *   roll and has no spread (of hits, of Action Value). It is not free of random numbers: a "random" hit still draws
 *   its target, an enemy still draws whom it attacks, and It's A Trap, Overheat Protection and Elation's own chances
 *   (Let There Be Laughter, the ore) are still drawn.
 * - Get Out of Jail Free Card holds its 10% floor for every hit of the attack that triggered it (same attack id):
 *   later hits, Execute, Break DMG, carried overkill and the ticks of the DoT it applied. Another attack, even at the
 *   same moment, can defeat. Only the hit that triggers the card sets HP to 10%: if another attack has since taken
 *   the enemy under 10%, a later hit of the held attack takes nothing and gives nothing back.
 * - Overkill: what a single-target hit had left after the defeat, modifiers included, goes on to the next enemy as it
 *   is, however small. Nothing is applied to it a second time and a carry does not Execute, so a carry is never more
 *   than the leftover before it. A hit a Shutdown or Stalled on Repeat cut to 1 DMG carries what is left of that 1.
 *
 * A character's damage stays anchored to their wiki On/Off-Field Strength: their kit (Profile) decides HOW it is
 * delivered (Ultimates, AoE, DoT, follow-ups, counters, ramping), and `profileFactor` normalises each profile
 * against plain attackers in a reference fight (one wave or a boss). So an AoE kit is better against
 * waves and worse against a boss, a DoT kit better against fast enemies, a counter kit better when enemies attack a lot.
 */
import { damageFactor } from "./combat";
import { ENERGY_ASSUMED, energyRoom } from "./fight/energy";
import { LIGHT_RAIL, type Express } from "./fight/express";
import { createElation, elationActors, elationUltCost, type ElationAlly, type ElationIn } from "./elation";
import type { ElationPage } from "./fight/elationAbilities";
import { createClock, type Penalty } from "./fight/clock";
import { createKitSizeCache } from "./fight/kitSize";
import { abilityCostId, abilityEffectId, compileAbilities, createAbilities, type Abilities } from "./fight/abilities";
import type { AbilityCause, AbilityCondition, AbilityDef, AbilityEffect } from "./fight/abilityTypes";
import { allyId, createEffects, enemyId, type DamagePath, type DamageTag, type Effect } from "./fight/effects";
import { fieldSummons, type SummonDef, type SummonKind } from "./fight/summons";
import { createTeamEffects, type TeamEffectDef, type TeamTrigger } from "./fight/teamEffects";
import { neighbours, reached, weakest } from "./fight/targets";
import type { CounterRule, Hit } from "./moves";
import type { Timeline, TlEvent, TlUnit } from "./timeline";

export const ENGINE_ASSUMED = {
  baseSpd: 100,
  /** Ally Max HP = (base + perCost × cost) × (1 + HP Amplification). */
  allyHp: { base: 800, perCost: 200 },
  energy: ENERGY_ASSUMED,
  /** An Ultimate is worth this many ordinary actions (before the profile is normalised). */
  ultMult: 3,
  /** Each target of an AoE action takes this share of a single-target hit. */
  aoeShare: 0.45,
  /**
   * Share of a single-target hit's overkill that carries on to the next enemy (most kits hit adjacent targets too).
   * The overkill is what the hit really had left after the defeat, every modifier included; the carry takes none again.
   */
  overkillCarry: 1,
  /** ± spread of each hit. */
  variance: 0.1,
  /** A Lucky Strike deals (2 + Lucky Strike DMG) × the hit (as in combat.ts's weights). */
  luckyBase: 2,
  /** Highest DMG Mitigation that counts. */
  mitCap: 0.85,
  /** Toughness by enemy type (reduced by 1 per ally action × (1 + Break Effect) × the kit's breaker). */
  toughness: { normal: 3, elite: 6, boss: 10 },
  /** Weakness Break: the enemy's action is delayed by this share of a turn, it takes Break DMG (share of the hit, × (1 + Break Effect)) and more DMG until it recovers. */
  breakDelay: 0.25, breakDmg: 0.5, breakVuln: 0.1,
  /** Enemy attack patterns: every Nth boss/elite action hits all on-field allies for this share. */
  bossAoeEvery: 3, bossAoeShare: 0.6, eliteAoeEvery: 4,
  /** Display scale for DMG and enemy HP (cosmetic). */
  dmgScale: 10,
  /** A fight with no countdown (Reward nodes, reference fights) stops here. */
  openEnd: 6000,
} as const;

/** How a character's kit delivers their damage and what else it does in a fight (built from their ability text in profiles.ts). */
export interface Profile {
  ult?: { cost: number; aoe: boolean; mult?: number };
  /** Ordinary actions hit every enemy in the wave. */
  aoe?: boolean;
  /** Each action leaves a DoT: `share` of the hit at the start of each of the target's next `turns` turns. */
  dot?: { share: number; turns: number };
  /** A follow-up hit after every `every` attacks by the squad. */
  followUp?: { every: number; mult: number };
  /**
   * The typical Counter (a page that words one without numbers): `mult` ordinary hits' worth at the attacker.
   * `rule`: when it answers, as the page words it; without one, every attack on any ally (ASSUMED, fight/abilities.ts).
   */
  counter?: { mult: number; rule?: CounterRule };
  /** Damage grows by `per` each own action, up to `max` (stacks). */
  ramp?: { per: number; max: number };
  /** Toughness damage multiplier (Break kits). */
  breaker?: number;
  /** Each action heals the most hurt on-field ally by this share of their Max HP. */
  heal?: number;
  /** At the start, and every third action, shields on-field allies for this share of their Max HP. */
  shield?: number;
  /** Each action gives this much Energy to every other ally. */
  energyGive?: number;
  /** Each action advances the hardest-hitting ally's next turn by this share of a turn. */
  advance?: number;
  /** Each action spends this share of own HP and deals that much more. */
  hpCost?: number;
  /** Finishes non-boss enemies below this share of HP. */
  execute?: number;
  /** Enemies prefer to attack this character. */
  taunt?: boolean;
  /** A killing blow on this character takes nothing off the countdown (Blade). */
  noPenalty?: boolean;
  /**
   * Moves with the wiki's own numbers (moves.ts): each hit is a multiple of `hit`, which is then the DMG of one
   * 100%-of-ATK instance. A part the wiki doesn't list falls back to the plain attack / Ultimate above.
   */
  moves?: { turn?: Hit[]; ult?: Hit[]; followUp?: { hits: Hit[]; every: number; ownTurn: boolean; cap?: number; ownEvery?: number; energy?: number }; counter?: Hit[];
    /**
     * The Follow-Up ATKs and Counters of the page's other rows (moves.ts MoveSet.followUps, .counters): each is an
     * ability of its own beside `followUp` and `counter`, with its own trigger, count, limit and effect
     * ("follow-up:2", "counter:2"… in fight/abilities.ts). `name` is the row of the page.
     */
    followUps?: { name: string; hits: Hit[]; every: number; ownTurn: boolean; cap?: number; ownEvery?: number; energy?: number }[];
    counters?: { name: string; hits: Hit[]; rule: CounterRule }[];
    /** When `counter` answers and what it does with no attacker left (moves.ts reads it from the page). */
    counterRule?: CounterRule;
    dot?: { mult: number; turns: number }; entry?: Hit[];
    /**
     * The same hits as `entry`, kept apart per "When entering combat" row of the page when it has two or more: each
     * row is then an ability of its own (its own effect and attack). Absent for one row and for a hand-written `entry`.
     */
    entryRows?: { name: string; hits: Hit[] }[];
    /** Extra Break DMG when the turn move reaches an enemy that is already Weakness Broken, as a multiple of a normal Break. */
    brokenHit?: number;
    /** What the page's damage clauses add to the turn move after its hits (fight/damageAbilities.ts): a mark for the enemy it attacked. */
    turnAfter?: AbilityEffect[];
    /**
     * What the page's damage clauses put around the Ultimate's hits, in the page's order (fight/damageAbilities.ts):
     * before them, in their place (hits and True DMG in turn), and after them.
     */
    ultBefore?: AbilityEffect[]; ultPlay?: AbilityEffect[]; ultAfter?: AbilityEffect[];
    /** Parts filled with the typical move because the wiki page doesn't list them. */
    assumed?: ("turn" | "ult")[];
    /** What the wiki adds on top of a typical move, in words (for the character card). */
    notes?: string[] };
  /** "Acts at X% SPD" (1.6 = 160%). */
  spdMult?: number;
  /**
   * Energy the page states for the turn move ("Skill regenerates 30 Energy"), in place of the generic gain per action.
   * For a kit with a fixed gain per attack (`energyPerAttack`) or with Elation abilities of its page (`elation`) it is
   * the move's: a turn on which the move is not used (nobody left to attack) gives none. For every other kit it is
   * given with every turn, as in stage 1.
   */
  energyPerAction?: number;
  /**
   * Energy after each attack of the character's own, when the page states a fixed gain per attack ("a fixed 10 Energy
   * after using an attack"): after the turn move, and after an Ultimate the fight plays with damage. With it the
   * generic gain per action is not added: the page has said what the move gives. A gain the page states for the Skill
   * as well (`energyPerAction`) is still given, with a turn move that is used.
   */
  energyPerAttack?: number;
  /** A listed zero has no known casting rule. Do not supply a stand-in Ultimate. */
  zeroEnergyCost?: true;
  /**
   * The Elation abilities the character's page states for this position (fight/elationAbilities.ts), for a character
   * elation.ts has no kit for. The fight's Elation state plays them; a fight without one (a reference fight) plays none.
   */
  elation?: ElationPage;
  /**
   * Abilities written out in full (fight/abilityTypes.ts), on top of the parts above: plain data, played by the same
   * dispatcher, each through an effect of its own (`<actor>:<id>`). An id may not repeat one of the parts above.
   */
  abilities?: AbilityDef[];
  /**
   * The kit's summons and memosprites (fight/summons.ts). The fight fields one actor for each, owned by this
   * character, and nothing else creates one: a summon has one way to act and to deal damage (defect 2).
   */
  summons?: SummonDef[];
  /**
   * The kit's team buffs and enemy debuffs with real timing (fight/teamEffects.ts): who has each, what applies it, its
   * amount, base chance, stacks and end. The fight keeps their state and reads it when damage is worked out; nothing
   * of them is a stat of the squad. The reference fight a kit is sized in plays none (fight/kitSize.ts).
   */
  effects?: TeamEffectDef[];
  /**
   * States of the kit that one enemy has at a time ("Bait", "Patron": fight/damageAbilities.ts), by name, with what the
   * page says happens when no enemy on the field has it: the enemy with the lowest HP, or with the highest Max HP,
   * gets it at once. The fight keeps who has each (`mark` effects, `struck` conditions and `mark` targets read it).
   */
  marks?: Record<string, "lowest-hp" | "highest-max-hp">;
  /**
   * "When other allies in the squad are equipped with 1/2/3 or more pieces of equipment, they deal DMG equal to
   * 105%/110%/120% of the original DMG": what every other character's DMG is multiplied by, by the pieces they wear
   * (index 0: one piece). Read in `strike`. `own` ("When equipped with 1/2/3 or more pieces of equipment, X's Follow-Up
   * ATK deals DMG equal to 120%/150%/200% of the original DMG"): what the owner's Follow-Up ATKs are multiplied by, by
   * the pieces the owner wears. The reference fight a kit is sized in has nobody with equipment.
   */
  gear?: { others?: number[]; own?: number[] };
  /**
   * "X will record 20% of the non-True DMG dealt by ally squad to the "Patron," and 10% … to enemy targets other than
   * the "Patron."": the share of every instance of DMG the squad deals that this character records, by whether the
   * enemy has their mark of that name. A `tally` effect of "recorded" deals a share of it. Not part of the kit that is
   * sized: it is a share of the squad's damage, not of the character's own hit (fight/kitSize.ts takes it out).
   */
  record?: { mark: string; marked: number; others: number };
}

export type CombatStar = 1 | 2 | 3 | 4;

export interface FighterIn {
  name: string; cost: number; stars: CombatStar; place: "on" | "off";
  /** DMG of one ordinary action (strength units; every DMG bonus in, SPD and survivability out). */
  hit: number;
  /** SPD Amplification (0.44 = +44%). */
  spd: number;
  /**
   * `lucky` is the resolved Lucky Strike Rate: for a character the sheet's rate, base 5% included (fight/squad.ts);
   * 0 for a helper without a character sheet (ASSUMED, fight/assemble.ts). The engine adds nothing to it.
   */
  maxHp: number; mit: number; lucky: number; luckyDmg: number;
  /** Starting Energy; Break Effect; healing/shield strength. */
  energy?: number; brk?: number; support?: number;
  /** Page Strength values in points, separate from the generic support percentage. */
  healingStrength?: number; shieldStrength?: number;
  /** Pieces of equipment worn (affixes). */
  items?: number;
  plotArmor?: boolean;
  profile?: Profile;
  /**
   * A summon or helper: never targeted, acts on its own SPD (0 = one opening strike or a triggered helper).
   * `once` names a contribution that exists once in a fight (a Bond's single helper): its effect is registered under
   * that id, so a second helper claiming the same contribution is rejected by the registry (fight/effects.ts).
   * `owner` and `kind` are written by the fight for a kit's summon (the id of the character it belongs to, and
   * whether it is a memosprite); an input does not list those: they come from the owner's `profile.summons`.
   */
  summon?: { emoji: string; bond: string; spd: number; note?: string; once?: string; owner?: string; kind?: SummonKind };
  /**
   * What the squad gives this character's kit summons (fight/summons.ts): `base` is what the ASSUMED helper share
   * is a share of (the character's offensive Strength × the display scale), `mult` multiplies everything a kit summon
   * of theirs deals (the Summon Bond's Summon Power). Without it a helper on the ASSUMED share deals nothing.
   * `hp`: the Max HP this character has from their own page alone, which their `hit` is sized with. A summon's hit
   * that the page sizes from Max HP is multiplied by `maxHp / hp` (SUMMONS_ASSUMED.hpDamage). Without it: the Max HP
   * of the character's cost with no HP Amplification (ENGINE_ASSUMED.allyHp).
   */
  summons?: { base: number; mult: number; hp?: number };
  /** This helper is the Astral Express: its strikes are recorded as Express hits. */
  express?: Express;
  robot?: boolean;
  quintet?: { mult: number; amp: number };
  /**
   * Initial factors for additive Strength and DMG bonuses earned during combat: the Strength and the DMG Amplification
   * the character starts with. What the fight adds (Light Rail, the Quintet Joint, a rule, a team effect's "DMG dealt"
   * or "DMG Amplification") is added to these and converted like them, so equipment and a buff do not multiply each
   * other. The assembler gives it to every character that fights. Without it: Strength 1 and no DMG Amplification.
   */
  initial?: { strength: number; dmg: number };
  /**
   * The On-Field place the character stands in, from 1 (the board's first). Read for "the on-field Slot 1"
   * (fight/teamEffects.ts). When no ally of an input gives one, the input's first On-Field character is Slot 1.
   */
  slot?: number;
  idle?: boolean;
}
export interface EnemyIn {
  name: string; boss?: boolean; elite?: boolean;
  hp: number; atk: number; spd: number; wave: number; phases?: number;
  /** Affix enemies: a Time Assassin's attacks cut the countdown; a Squad Life Assassin's cut Squad HP. */
  assassin?: "time" | "squad";
}
export interface FightIn {
  delayedReturns?: boolean;
  earlyPush?: boolean;
  /**
   * The generic Energy fallbacks this fight is played with (fight/energy.ts GENERIC_ENERGY when absent, which is every
   * fight the run, the odds, the advisor and the kit sizing assemble). Stated values still win over it. A fight written
   * by hand states it when its arithmetic was worked out with another set (stage 3: the stage 1 values), so that the
   * test keeps checking what it was written for and not the generic Energy.
   */
  genericEnergy?: Readonly<{ start: number; perAction: number; perHitTaken: number }>;
  allies: FighterIn[];
  enemies: EnemyIn[];
  /** Countdown in Action Value (null = none). */
  limit: number | null;
  reviveCost: number;
  boss: boolean;
  affixes?: readonly string[];
  /** Unequipped items in the inventory (Rusting Treasury). */
  idleItems?: number;
  /**
   * Memosprites that arrive at the start and have no actor in this input (Caught in Recollection takes 5 each). For
   * fight inputs written by hand. The assembler never sets it: a kit's memosprite is an actor (`profile.summons`)
   * and is charged when it arrives.
   */
  summoned?: number;
  /**
   * Strength in Numbers (VERIFIED text: "During Combat, when the sum of the ally squad's on-field characters and
   * memosprites exceeds 8, increases the squad's On/Off-Field Strength by 25%"): counted by the fight itself, from the
   * On-Field characters and the memosprites that have arrived (SUMMONS_ASSUMED.counted). `strength` is added to the
   * squad's Strength while the count is over `over`, through `FighterIn.initial` like every Strength earned in combat.
   */
  strengthInNumbers?: { over: number; strength: number };
  /**
   * Strength Through Setbacks (VERIFIED text: 'For every 1 attack received by "Counter King," Counter DMG multiplier
   * increases by 5%, lasting until the end of combat. Stackable up to 99 time(s).'): `king` is the index of the ally
   * the Counter Bond makes the Counter King (fight/assemble.ts), `per` the 5%, `cap` the 99. The fight counts the
   * attacks that reach that ally and multiplies the Counter they play by 1 + per × stacks (ASSUMED readings: rules.ts,
   * SETBACKS_ASSUMED). Fight-local: every fight starts at no stacks.
   */
  setbacks?: { king: number; per: number; cap: number };
  /** Elation: who Aha is and what an Elation hit is sized from. Everything else is played from the fight's own events (elation.ts). */
  elation?: ElationIn;
  /** No Lucky Strikes and no hit spread (reference fights). */
  flat?: boolean;
}
export interface FightOut extends Timeline {
  /** Share of all enemy HP removed. */
  cleared: number;
  /** Killing blows the squad took, and all the Action Value taken off the countdown (killing blows, Time Assassins, Caught in Recollection). */
  falls: number; penalty: number;
  /** Every penalty in order, charged or waived, with its cause (fight/clock.ts). `penalty` is the sum charged. */
  penalties: Penalty[];
  /** Action Value left on the countdown when the fight ended (null = the fight had none). */
  avLeft: number | null;
  /** Everything that could deal damage in this fight; a damage event names one by id (fight/effects.ts). */
  effects: Effect[];
  /** DMG dealt by each ally (same order as the input; then the kit summons the fight fielded, in their owners' order). */
  dealt: number[];
  /** Squad HP lost to Squad Life Assassins. */
  squadHpHits: number;
  ultimates: number; breaks: number;
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

interface A { i: number; f: FighterIn; id: string; hp: number; shield: number; energy: number;
  /** Energy an Ultimate costs (0 = none), and a DMG multiplier gained during the fight (Hidden MMR). */
  ultCost: number; amp: number; next: number; acts: number; ramp: number; frozen: number; shut: boolean; stalled: boolean; burn: { dmg: number; turns: number; from: E; attack: number }[]; gap: number;
  /**
   * A kit's summon (fight/summons.ts): its record, the character it belongs to, whether it has arrived, the time to
   * its first turn once it has, whether the turn being played is an extra one, and whether one was just granted.
   */
  def?: SummonDef; master?: A; here: boolean; first: number; extra: boolean; again: boolean;
  /**
   * It has disappeared and does not come back; what its hits sized from Max HP are multiplied by; what everything it
   * deals is multiplied by (the Summon Bond; already in `f.hit`, read for a healing tally); whether it attacked on the
   * turn being played.
   */
  gone: boolean; hpScale: number; mult: number; did: boolean;
  /** HP this ally has lost in the fight since the tally was last reset: what an enemy's attack, a strike back or a burn took and what an ability of theirs consumed (never more than they had). */
  lost: number }
interface E { i: number; f: EnemyIn; id: string; hp: number; max: number; tough: number; maxTough: number; broken: boolean; next: number; acts: number; dots: { from: A; dmg: number; turns: number; attack: number }[]; fury: number; up: number; hemo: number;
  /** Get Out of Jail Free Card: still unused, and the id of the attack it is holding its floor against (0 = none). */
  jail: boolean; guard: number; phase: number; gap: number }

/** What the fight feed calls a move that isn't a plain turn. */
const LABEL: Partial<Record<DamagePath, string>> = { "follow-up": "Follow-Up ATK", counter: "Counter", entry: "enters combat" };

export function simulateFight(input: FightIn, rng: () => number): FightOut {
  const X = ENGINE_ASSUMED;
  // The generic Energy: GENERIC_ENERGY's values, unless the input states the set it is played with (FightIn.genericEnergy).
  const NRG = { ...X.energy, ...input.genericEnergy };
  const affix = new Set(input.affixes ?? []);
  const events: TlEvent[] = [];
  const turns: { t: number; id: string }[] = [];
  const units: TlUnit[] = [];
  const spread = () => (input.flat ? 1 : 1 - X.variance + rng() * 2 * X.variance);

  // One clock for the whole fight (fight/clock.ts) and one registry of who can deal damage (fight/effects.ts, below).
  const clock = createClock(input.limit, X.openEnd);
  /** Effects registered under an id of their own (FighterIn.summon.once). */
  const named = new Map<string, string>();
  const effectOf = (x: A | E, path: DamagePath) => named.get(`${x.id}:${path}`) ?? `${x.id}:${path}`;
  /** A penalty has used up the countdown: the fight stops where it is, and whatever was still to come is not played. */
  const over = () => clock.spent;
  let seq = 0, closed = false;
  /** The one place an event is written: at the clock's time, in order, damage only from a registered effect, nothing after the end. */
  const log = (e: Omit<TlEvent, "t" | "seq">) => {
    if (closed) throw new Error("fight: an event was logged after the end of the fight");
    if (e.kind === "hit") fx.damage(e);
    events.push({ t: clock.now, seq: seq++, ...e });
  };

  // Speed Alternation: the two fastest lose 40% SPD Amplification, the two slowest gain 25%.
  const spdOf = input.allies.map((f) => f.spd);
  if (affix.has("Speed Alternation")) {
    const order = input.allies.map((f, i) => ({ i, s: f.spd, ok: !f.summon && !f.idle })).filter((x) => x.ok).sort((a, b) => b.s - a.s);
    for (const x of order.slice(0, 2)) spdOf[x.i] -= 0.4;
    for (const x of order.slice(-2)) if (!order.slice(0, 2).includes(x)) spdOf[x.i] += 0.25;
  }
  // Lost Luck (VERIFIED): the squad's Lucky Strike Rate is 25% lower. The rate rolled is never outside 0–100%.
  const luckyCut = affix.has("Lost Luck") ? 0.25 : 0;
  const luckOf = (f: FighterIn) => clamp((f.lucky ?? 0) - luckyCut, 0, 1);
  const gapOf = (i: number, f: FighterIn) => 10000 / (f.summon ? Math.max(1, f.summon.spd) : X.baseSpd * Math.max(0.2, 1 + spdOf[i]) * (f.profile?.spdMult ?? 1));
  // Kit summons and memosprites (fight/summons.ts): one actor per record of an owner's profile, with a SPD taken from
  // the page (points, or a share of the SPD the owner plays at). They stand after the input's allies, so every index
  // of the input keeps its meaning (Elation's Aha, `dealt`).
  const fielded = fieldSummons(input.allies, (i) => 10000 / gapOf(i, input.allies[i]), (cost) => X.allyHp.base + X.allyHp.perCost * cost);
  const roster: FighterIn[] = [...input.allies, ...fielded.map((x) => x.fighter)];
  for (let k = 0; k < fielded.length; k++) spdOf.push(0);
  const fx = createEffects([...roster.map((_, i) => allyId(i)), ...input.enemies.map((_, i) => enemyId(i))]);
  // Elation (elation.ts): its state is advanced by this fight's own events. Aha is an actor like any helper; THEIR SPD
  // comes from the SPD the Elation characters really act at.
  const el = input.elation;
  const elAllies: ElationAlly[] = roster.map((f) => ({ name: f.name, cost: f.cost, stars: f.stars, place: f.place, lucky: f.lucky, luckyDmg: f.luckyDmg, idle: f.idle, helper: !!f.summon, hasUltimate: !!f.profile?.ult, ...(f.profile?.elation && !f.summon && { page: f.profile.elation }) }));
  const elation = el ? createElation(el, elAllies, (i) => 10000 / gapOf(i, roster[i]), {
    rng, flat: !!input.flat, luckyCut, smirk: affix.has("Malevolent Smirk") ? 10 : 0,
    live: () => !stop(),
    targets: () => alive().length > 0,
    aimed: (i, move) => !!aimOf(allies[i], move),
    // One use of an Elation move: its hits share an attack id, and like any attack it ends "next attack" debuffs.
    attack(i) {
      const a = allies[i];
      if (stop() || !alive().length) return null;
      const effect = effectOf(a, "elation");
      const tag: DamageTag = { effect, attack: fx.open(effect) };
      const reached = new Set<E>();
      return {
        suppressed: a.shut || a.stalled,
        hit(amount, o) {
          const pool = alive();
          if (stop() || !pool.length || !(amount > 0)) return 0;
          // ASSUMED (as in 2.0.1): a single hit goes to the weakest enemy; an "all enemies" hit is shared evenly.
          // A hit for the enemy the ally's own move attacked (`aim`) goes to that enemy and to nobody else.
          const one = o.aim ? aimOf(a, o.aim) : pool.reduce((lo, e) => (e.hp < lo.hp ? e : lo), pool[0]);
          if (!o.all && !one) return 0;
          const list = o.all ? pool : [one!];
          let n = 0;
          for (const e of list) { n += strike(a, e, amount / list.length, tag, { lucky: !!o.lucky, text: e === list[0] ? o.text : undefined, raw: o.raw }); reached.add(e); }
          return n;
        },
        end(o) {
          if (o?.toughness) for (const e of reached) touch(a, e, true, tag.attack);
          a.shut = false; a.stalled = false;
        },
      };
    },
    note: (e) => log({ kind: e.kind, from: e.ally === undefined ? undefined : allies[e.ally].id, text: e.text, punchline: e.punchline, mmr: e.mmr }),
    turn: (i) => { turns.push({ t: clock.now, id: allies[i].id }); },
    // Crowd Control in this engine is Frozen (Overheat Protection, Cryogenic Hibernation).
    dispel: (list) => list.filter((i) => { const a = allies[i]; if (a.frozen <= 0) return false; a.frozen = 0; return true; }),
    amplify: (i, mult) => { allies[i].amp = mult; },
    energize: (i, n) => energize(allies[i], n),
    maxEnergy: (i) => allies[i].ultCost,
  }) : null;
  const allies: A[] = roster.map((f, i) => {
    // Aha acts on the SPD the Elation state worked out, whatever the input's helper entry says.
    const isAha = !!elation && i === el!.aha;
    const gap = isAha ? 10000 / Math.max(1, elation!.ahaSpd) : gapOf(i, f);
    // A kit's summon is not on the field until it arrives (its owner's ability brings it in, even at the start).
    const kit = fielded[i - input.allies.length];
    // ASSUMED stand-in: an Elation kit that acts on an Ultimate the page gives no Energy cost for uses the default cost (elation.ts).
    const ultCost = f.profile?.ult?.cost ?? (el && !f.profile?.zeroEnergyCost ? elationUltCost(elAllies[i], X.energy.defaultCost) : 0);
    // Exact intervals for the three helpers. Warp acts at entry and Whistle
    // has no independent clock. Early Push advances only the first character turn.
    const first = () => {
      if (f.idle || kit) return Infinity;
      if (f.express || f.robot || f.quintet) return f.summon?.spd ? gap : Infinity;
      if (f.summon && !f.summon.spd && !isAha) return 1;
      return gap * (input.flat ? 1 : 0.985 + rng() * 0.015) * (input.earlyPush && !f.summon ? 1 - 0.4 : 1);
    };
    units.push({ id: allyId(i), name: f.name, side: "ally", maxHp: Math.round(f.maxHp), cost: f.cost, stars: f.stars, place: f.place, idle: !!f.idle, summon: f.summon && isAha ? { ...f.summon, spd: Math.round(elation!.ahaSpd) } : f.summon && kit ? { ...f.summon, spd: Math.round(f.summon.spd) } : f.summon });
    // ASSUMED starting share (fight/energy.ts) plus any initial Energy from equipment and rules.
    return { i, f, id: allyId(i), hp: f.maxHp, shield: 0, energy: (ultCost ? ultCost * NRG.start : 0) + (f.energy ?? 0), ultCost, amp: 1, next: first(), acts: 0, ramp: 0, frozen: 0,
      shut: (affix.has("Frontend Shutdown") && f.place === "on") || (affix.has("Backend Shutdown") && f.place === "off"), stalled: false, burn: [], gap,
      // The time to its first turn after it arrives, drawn here like every actor's. A summon with no SPD takes none,
      // and neither does one that is only on the Action Order in a state the fight does not keep (`waits`).
      ...(kit ? { def: kit.def, here: false, first: f.summon!.spd > 0 && !kit.def.waits ? gap * (input.flat ? 1 : 0.985 + rng() * 0.015) : Infinity, hpScale: kit.hpScale, mult: kit.mult } : { here: true, first: 0, hpScale: 1, mult: 1 }),
      extra: false, again: false, gone: false, did: false, lost: 0 };
  });
  fielded.forEach((x, k) => { allies[input.allies.length + k].master = allies[x.owner]; });
  const enemies: E[] = input.enemies.map((f, i) => {
    const maxTough = f.boss ? X.toughness.boss : f.elite ? X.toughness.elite : X.toughness.normal;
    const gap = 10000 / Math.max(20, f.spd);
    const hp = f.hp * (affix.has("Emergency Hemostasis") ? 0.8 : 1);
    units.push({ id: enemyId(i), name: f.name, side: "enemy", maxHp: f.hp, ...(hp !== f.hp && { initialHp: hp }), boss: f.boss, elite: f.elite, phases: f.boss ? f.phases : undefined, wave: f.wave });
    return { i, f, id: enemyId(i), hp, max: f.hp, tough: maxTough, maxTough, broken: false, next: 0, acts: 0, dots: [], fury: 0, up: 0, hemo: 3, jail: affix.has("Get Out of Jail Free Card"), guard: 0, phase: 0, gap };
  });
  const totalHp = enemies.reduce((n, e) => n + e.max, 0) || 1;
  let removed = enemies.reduce((n, e) => n + (e.max - e.hp), 0);
  const fighters = allies.filter((a) => !a.f.idle);
  const targets = () => { const on = allies.filter((a) => !a.f.summon && !a.f.idle && a.f.place === "on"); return on.length ? on : allies.filter((a) => !a.f.summon && !a.f.idle); };
  // Strength in Numbers: the On-Field characters (they do not change during a fight) and the memosprites that are on
  // the field at this moment. The bonus is on from the arrival that takes the sum over the rule's number.
  const crowd = input.strengthInNumbers;
  const onField = allies.filter((a) => !a.f.summon && !a.f.idle && a.f.place === "on").length;
  let memos = 0, crowded = false;
  const checkCrowd = () => {
    if (!crowd || crowded === onField + memos > crowd.over) return;
    crowded = !crowded;
    if (!over()) log({ kind: "boon", text: crowded
      ? `Strength in Numbers: ${onField + memos} on-field characters and memosprites, +${Math.round(crowd.strength * 100)}% Strength`
      : `Strength in Numbers: ${onField + memos} on-field characters and memosprites, the extra Strength ends` });
  };

  // Every way this fight can deal damage, registered once: an actor owns one effect per part of its kit.
  /** Register an actor's effect; a helper that names its contribution (`once`) is registered under that id. */
  const own = (a: A, path: DamagePath, source: string) => { const e = fx.register(a.id, path, source, a.f.summon?.once); if (e.id !== `${a.id}:${path}`) named.set(`${a.id}:${path}`, e.id); };
  // A character's kit as abilities (fight/abilities.ts). A damaging ability deals through an effect of its own:
  // `<actor>:<ability id>`, which for the stage 1 parts is the id they always had (`<actor>:<path>`).
  // A helper's own strike is an ability too (defect 2): one path for every summon, through the dispatcher. The
  // Astral Express, the Belobog Robot and the Quintet Joint keep their typed action (areaAction: they grant Fuel and
  // stacks), and Aha's turn is an Aha Instant. A kit's summon has the abilities its record lists.
  const kits = new Map<string, AbilityDef[]>(fighters.map((a) => [a.id, a.def ? a.def.abilities
    : compileAbilities(a.f.profile, { ultMult: X.ultMult, helper: !!a.f.summon, strikes: !!a.f.summon && !a.f.express && !a.f.robot && !a.f.quintet && a.i !== el?.aha })]));
  for (const a of allies) {
    const p = a.f.profile ?? {};
    // The Aha actor deals Elation DMG only: registered with the squad's Elation effects below.
    if (a.f.idle || a.i === el?.aha) continue;
    if (a.f.summon && !a.def) own(a, a.f.express ? "express" : "helper", a.f.summon.bond);
    else {
      for (const def of kits.get(a.id) ?? []) if (def.path) fx.register(a.id, def.path, def.source, abilityEffectId(a.id, def));
      // The HP an ability costs is an effect of its own, registered from the definitions: one per ability that lists
      // a cost (the turn move's keeps the stage 1 id and place in the list).
      for (const def of kits.get(a.id) ?? []) if (def.effects.some((x) => x.kind === "hp-cost")) fx.register(a.id, "self-cost", def.id === "turn" ? "HP cost of the turn move" : `HP cost of ${def.source}`, abilityCostId(a.id, def));
    }
    if (p.dot || p.moves?.dot) fx.register(a.id, "dot", "DoT");
    fx.register(a.id, "break", "Weakness Break");
    fx.register(a.id, "overkill", "overkill carried to the next enemy");
  }
  // Elation DMG: one effect per actor that can deal it. The Elation Bond's Aha is one contribution (`once`).
  if (el) for (const x of elationActors(el, elAllies)) own(allies[x.ally], "elation", x.source);
  for (const e of enemies) {
    fx.register(e.id, "enemy", "attack");
    if (affix.has("Self-Defense")) fx.register(e.id, "enemy", "Self-Defense", `${e.id}:self-defense`);
    if (affix.has("Magma Bombardment")) fx.register(e.id, "burn", "Magma Bombardment");
  }

  // Lead by Example / Hog the Stage: who deals how much.
  const top = [...fighters].filter((a) => !a.f.summon).sort((x, y) => y.f.hit / y.gap - x.f.hit / x.gap)[0];
  const outMult = (a: A) => {
    let m = 1;
    if (a.f.summon) return m;
    if (affix.has("Lead by Example")) m *= a === top ? 0.75 : 1.1;
    if (affix.has("Hog the Stage")) m *= a.f.plotArmor ? 1.05 : 0.8;
    if (affix.has("Enervation") && (a.f.items ?? 3) < 3) m *= 0.8;
    // ASSUMED: Differential Treatment has no fourth entry. Reuse the third-star multiplier.
    if (affix.has("Differential Treatment")) m *= [0.8, 0.9, 1.05][Math.min(3, a.f.stars) - 1] ?? 1;
    return m;
  };
  // "When other allies in the squad are equipped with 1/2/3 or more pieces of equipment, they deal DMG equal to …% of
  // the original DMG" (Profile.gear): for every other character, by the pieces they wear. An input that lists no
  // equipment for a character has none on them. A summon wears nothing.
  const gearers = fighters.filter((a) => !a.f.summon && a.f.profile?.gear?.others?.length);
  const gearOf = (a: A) => {
    const n = a.f.items ?? 0;
    if (!gearers.length || a.f.summon || n < 1) return 1;
    let m = 1;
    for (const g of gearers) if (g !== a) { const t = g.f.profile!.gear!.others!; m *= t[Math.min(n, t.length) - 1]; }
    return m;
  };
  const rust = clamp(input.idleItems ?? 0, 0, 10);
  const takenMult = affix.has("Rusting Treasury") ? 1 - 0.04 * rust : 1;
  const enemyDmgMult = affix.has("Rusting Treasury") ? 1 + 0.03 * rust : 1;

  let wave = 1, falls = 0, kills = 0, squadHpHits = 0, ultimates = 0, breaks = 0, enemyActs = 0, incoming = 0, instant = false, lastActor: A | null = null;
  const dealt = allies.map(() => 0);
  // Caught in Recollection (VERIFIED text: "When an ally summons a memosprite, reduces the countdown by 5"): a kit's
  // memosprite is charged when it arrives (the "summon" effect in playAbility). `summoned` is the count an input
  // written by hand gives for memosprites it lists no actor for: charged here, at the start.
  if (affix.has("Caught in Recollection") && (input.summoned ?? 0) > 0) {
    const pen = clock.penalize("Caught in Recollection", 5 * (input.summoned ?? 0));
    log({ kind: "boon", av: pen.amount, cause: pen.cause, waived: pen.waived, text: pen.amount ? `Caught in Recollection: −${pen.amount} Action Value` : "Caught in Recollection: no countdown to cut" });
  }
  const alive = () => enemies.filter((e) => e.f.wave === wave && e.hp > 0);
  // A kit's marks (Profile.marks): which enemy has each, by `<owner>:<name>`. "When there is no "Bait" on the field, X
  // immediately makes the enemy target with the lowest HP on the field become the "Bait."": settled the moment the
  // holder is defeated, when a wave arrives and at the start. A tie goes to the first in the wave's line-up (ASSUMED).
  const markers = fighters.filter((a) => !a.f.summon && a.f.profile?.marks);
  const marks = new Map<string, E>();
  const markKey = (a: A, name: string) => `${a.id}:${name}`;
  const setMark = (a: A, name: string, e: E) => {
    if (marks.get(markKey(a, name)) === e) return;
    marks.set(markKey(a, name), e);
    if (!over()) log({ kind: "boon", from: a.id, to: e.id, text: `${a.f.name}: ${e.f.name} becomes the "${name}"` });
  };
  const markOf = (a: A, name: string): E | undefined => { const e = marks.get(markKey(a, name)); return e && e.hp > 0 && e.f.wave === wave ? e : undefined; };
  const settleMarks = () => {
    if (!markers.length) return;
    const pool = alive();
    if (!pool.length) return;
    for (const a of markers) for (const [name, rule] of Object.entries(a.f.profile!.marks!)) {
      if (markOf(a, name)) continue;
      setMark(a, name, rule === "lowest-hp" ? pool.reduce((lo, e) => (e.hp < lo.hp ? e : lo), pool[0]) : pool.reduce((hi, e) => (e.max > hi.max ? e : hi), pool[0]));
    }
  };
  /** The marks an enemy has at this moment (their keys). */
  const marksOn = (e: E): string[] => { if (!marks.size) return []; const out: string[] = []; for (const [k, x] of marks) if (x === e) out.push(k); return out; };
  // What a character records of the squad's damage (Profile.record), by owner id.
  const recorders = fighters.filter((a) => !a.f.summon && a.f.profile?.record);
  const recorded = new Map<string, number>();
  // Strength Through Setbacks (FightIn.setbacks): the attacks the Counter King has received in this fight.
  const setbacks = input.setbacks;
  let setbackStacks = 0;
  // Team buffs and enemy debuffs (fight/teamEffects.ts): fight-local state, read where damage is worked out (`earned`,
  // `strike`, `hurt`). On-Field Slot 1 is the place the input names; an input that names none (written by hand) has
  // its first On-Field character there.
  const slotted = input.allies.some((f) => f.slot !== undefined);
  const slot1 = allies.find((a) => !a.f.summon && a.f.place === "on" && (!slotted || a.f.slot === 1))?.id;
  const team = createTeamEffects({ rng, standing: () => alive().map((e) => e.id), slot1: () => slot1 });
  /** What is left of an enemy's DMG dealt ("Weaken": reducing their DMG dealt). */
  const weak = (e: E) => Math.max(0, 1 - team.weakened(e.id));
  const lastWave = Math.max(1, ...enemies.map((e) => e.f.wave));
  /** The fight is over: the last enemy of the last wave is down, or a penalty has used up the countdown. Nothing else is played. */
  const stop = () => over() || (wave >= lastWave && !alive().length);
  /** Ultimate Instant (VERIFIED: a boss fight with less than 100 Action Value left). Read after every change of the clock. */
  const checkInstant = () => {
    if (instant || !input.boss || over() || (clock.remaining() ?? Infinity) >= 100) return;
    instant = true;
    log({ kind: "ultimate", text: "Ultimate Instant: the squad deals 200% DMG" });
  };
  const startWave = () => { for (const e of alive()) e.next = clock.now + e.gap * (input.flat ? 1 : 0.9 + rng() * 0.2); settleMarks(); };
  startWave();
  checkInstant();
  if (affix.has("It's A Trap")) for (const a of targets()) if (rng() < 0.4) { a.next += 0.2 * a.gap; if (!over()) log({ kind: "boon", to: a.id, text: `It's A Trap: ${a.f.name} is delayed` }); }
  const shieldAll = (a: A, p: number) => { if (!p || over()) return; for (const x of targets()) x.shield = Math.max(x.shield, x.f.maxHp * p * (1 + (a.f.support ?? 0))); log({ kind: "shield", from: a.id, text: `${a.f.name} shields the squad` }); };

  /**
   * Repellency (Pearl, while she holds Certified Banger): the share left of any DMG that reaches her. Every way an
   * enemy damages an ally goes through it: an attack (hurt), a Self-Defense strike back and a Magma Bombardment burn.
   */
  const repel = (a: A) => (elation ? 1 - elation.offset(a.i) : 1);
  const train = fighters.find((a) => a.f.express);
  /** Set by every `strike`: what that hit had left over after defeating its target (0 when it did not). */
  let spare = 0;
  let rail = 0, quintetStacks = 0, quintetDmg = 0;
  // Only character damage reads the earned stats. ASSUMED: apply each change
  // through the existing offensive conversion at hit time, including DoT ticks.
  // A kit's summon is sized from its owner's hit or offence, so what its owner has earned counts for what it deals.
  const earned = (x: A) => {
    const a = x.def && x.master ? x.master : x;
    if (a.f.summon) return 1;
    const strength = rail * LIGHT_RAIL + (input.earlyPush ? Math.max(0, 60 - clock.now) / 100 : 0) + (crowded ? crowd!.strength : 0);
    // A team effect's "DMG dealt" / "DMG Amplification" for this character at this moment (TEAM_ASSUMED.amplification).
    // A squadmate's Elation aura (fight/elationAbilities.ts): "DMG dealt" for the squad's characters without an Elation kit.
    const dmg = quintetDmg + (input.delayedReturns && clock.now >= 60 ? 0.4 : 0) + team.dealt(a.id) + (elation?.dealt(a.i) ?? 0);
    if (!strength && !dmg) return 1;
    const initial = a.f.initial ?? { strength: 1, dmg: 0 };
    return (initial.strength > 0 ? 1 + strength / initial.strength : 1)
      * (damageFactor(initial.dmg + dmg) / damageFactor(initial.dmg));
  };
  /**
   * One instance of DMG from an ally to an enemy. `raw`: the amount is a share of DMG this fight has already dealt
   * (True DMG), so every modifier is in it already: the attacker's, the fight's (Rusting Treasury) and the target's
   * (Weakness Break) are all left out, or they would count twice.
   */
  const strike = (a: A, e: E, base: number, tag: DamageTag, o: { lucky?: boolean; text?: string | ((lucky: boolean) => string); direct?: boolean; dot?: boolean; raw?: boolean; carry?: boolean } = {}) => {
    spare = 0;
    if (over() || e.hp <= 0) return 0;
    let amount = o.raw ? base : base * earned(a) * gearOf(a);
    // The marks the enemy has as the hit lands: a hit that defeats the holder passes the mark on at once (below).
    const marked = marksOn(e);
    let lucky = false;
    if (!o.dot && !o.raw) {
      if (a.shut || a.stalled) amount = Math.min(amount, 1);
      else {
        amount *= spread() * outMult(a) * a.amp * (instant ? 2 : 1);
        // The resolved rate, base 5% included (fight/squad.ts). A forced result is not rolled, and a flat fight makes
        // no Lucky Strike roll.
        const rate = luckOf(a.f);
        lucky = o.lucky ?? (!input.flat && rate > 0 && rng() < rate);
        if (lucky && o.lucky === undefined) amount *= X.luckyBase + (a.f.luckyDmg ?? 0);
      }
    }
    if (!o.raw) amount *= takenMult * (e.broken ? 1 + X.breakVuln : 1);
    // Team effects on the target (fight/teamEffects.ts): what its DMG received is increased by now, a DoT tick's own
    // increase included. Like every modifier, not for `raw`: a True DMG share and a carried overkill are amounts that
    // were worked out with it already, and would take it twice.
    if (!o.raw) { const more = team.taken(e.id, !!o.dot); if (more) amount *= 1 + more; }
    // Timed modifiers from abilities (fight/abilities.ts). With none, nothing is multiplied.
    if (!o.raw) { const up = ab.modifiers.factor(a.id, "dmg-dealt") * ab.modifiers.factor(e.id, "dmg-taken"); if (up !== 1) amount *= up; }
    amount = Math.max(0, amount);
    const before = e.hp;
    let hpAfter = before - amount;
    // Get Out of Jail Free Card (VERIFIED text): "if their HP percentage falls below 1%, their current HP will be set
    // to 10% of their Max HP and won't drop below this value during the current attack", once per enemy. The current
    // attack is every hit that carries the id of the attack that triggered it: its later hits, its Break DMG, the
    // overkill it carries and the ticks of the DoT it applied, whenever they land. A tick can trigger the card too,
    // and then the other ticks of that DoT are held like it. Nothing here asks which kind of hit it is: the id decides.
    // ASSUMED: that a DoT tick on a later turn still belongs to "the current attack" (the text does not say; the
    // tick carries that attack's id, and one rule for every hit with the id is the reading that cannot be bypassed).
    let held = e.guard === tag.attack;
    // Execute finishes a non-boss enemy the hit leaves under the kit's share of HP. It takes the enemy's HP under 1%
    // like any defeat, so it triggers the card too, and it cannot finish an enemy the card is holding.
    // ASSUMED: carried overkill (`carry`) does not Execute. It is the rest of a hit that has landed already, and an
    // Execute would deal more than that hit had left (2.0.1 let the carry Execute).
    const ex = a.f.profile?.execute;
    const executes = !held && !o.carry && !!ex && !e.f.boss && hpAfter > 0 && hpAfter < e.max * ex;
    const triggers = e.jail && (executes || hpAfter < e.max * 0.01);
    if (triggers) {
      e.jail = false; held = true; e.guard = tag.attack;
      log({ kind: "boon", to: e.id, text: `${e.f.name}: Get Out of Jail Free Card` });
    }
    // "Set to 10%" happens once, on the hit that triggers the card. After that the card only stops the held attack
    // from lowering HP under 10%: when ANOTHER attack has taken the enemy under 10% in between, a later hit of the
    // held attack (a DoT tick, say) takes nothing and does not raise the enemy back to 10% (ASSUMED reading of
    // "won't drop below this value"; setting 10% again would be the card healing more than once).
    if (held) {
      const floor = e.max * 0.1;
      // Execute can trigger the card from ABOVE 10%. Its finishing blow still sets HP to exactly 10%.
      hpAfter = triggers ? floor : Math.max(hpAfter, Math.min(before, floor));
      amount = Math.max(0, before - hpAfter);
    } else if (executes) { amount += hpAfter; hpAfter = 0; }
    // What this hit had left after the defeat, with every modifier in it (read by the overkill carry in `attack`).
    else if (hpAfter < 0) spare = amount - before;
    // The DMG really applied. The hit that triggers the card can also raise an enemy that was under 10%: that is
    // recorded as healing, so the viewer's HP and the share cleared are the fight's own.
    const hit = Math.min(before, amount);
    const rise = Math.max(0, hpAfter - before);
    e.hp = Math.max(0, hpAfter);
    removed += hit - rise; dealt[a.i] += hit;
    // "Records …% of the non-True DMG dealt by ally squad … Overflow DMG will not be recorded" (Profile.record): the
    // DMG really applied, so nothing past the enemy's HP; a `raw` amount is True DMG or carried overkill, and neither counts.
    if (!o.raw && hit > 0) for (const r of recorders) { const rec = r.f.profile!.record!; recorded.set(r.id, (recorded.get(r.id) ?? 0) + hit * (marked.includes(markKey(r, rec.mark)) ? rec.marked : rec.others)); }
    // The turn move or Ultimate being played reached an enemy that had these marks ('After "Bait" is attacked by…').
    if (o.direct && struck && struck.by === a) for (const k of marked) struck.marks.add(k);
    // The text says what was resolved here: a Lucky Strike a Shutdown or Stalled on Repeat took away is not announced.
    const text = typeof o.text === "function" ? o.text(lucky) : o.text;
    log({ kind: "hit", from: a.id, to: e.id, amount: hit, lucky, text: text ?? (lucky ? `${a.f.name}: Lucky Strike! ${Math.round(hit).toLocaleString()}` : undefined), ...tag });
    if (rise > 0) log({ kind: "heal", to: e.id, amount: rise });
    if (e.f.boss && e.f.phases && e.f.phases > 1) {
      // Phases follow the hit that crossed them, at the same moment and in order.
      const crossed = Math.min(e.f.phases - 1, Math.floor(((e.max - e.hp) / e.max) * e.f.phases + 1e-9));
      for (let k = e.phase + 1; k <= crossed; k++) { log({ kind: "phase", to: e.id, text: `${e.f.name}: phase ${k + 1}` }); e.tough = e.maxTough; e.broken = false; }
      e.phase = Math.max(e.phase, crossed);
    }
    if (e.hp <= 0) {
      kills++;
      log({ kind: "kill", to: e.id, text: `${e.f.name} defeated` });
      if (affix.has("Blazing Vengeance") && !e.f.boss) for (const o2 of alive()) o2.fury++;
      settleMarks();
    }
    // Self-Defense: an enemy hit by an on-field character's attack strikes back for 100% of its ATK (can't defeat).
    if (o.direct && affix.has("Self-Defense") && a.f.place === "on" && !a.f.summon && e.hp > 0) {
      const back = Math.min(a.hp - 1, e.f.atk * (1 - clamp(a.f.mit, 0, X.mitCap)) * repel(a) * weak(e));
      if (back > 0) {
        a.hp -= back; a.lost += back; const effect = `${e.id}:self-defense`; log({ kind: "hit", from: e.id, to: a.id, amount: back, effect, attack: fx.open(effect) });
        lostHp(a);
        // The strike back is an attack by that enemy: Malevolent Smirk follows it like any other.
        ab.signal({ event: "enemy-attack", actor: e.id });
      }
    }
    return hit;
  };
  // ---- Team effects: what the fight tells the state (fight/teamEffects.ts), and what it writes in the feed.
  /** Something happened that may apply this owner's effects. One line per effect; an effect on each enemy hit, one per enemy. */
  const fireTeam = (a: A, trigger: TeamTrigger, hit?: E[]) => {
    if (stop() || !team.listens(a.id, trigger.on)) return;
    const done = team.fire(a.id, trigger, hit?.map((e) => e.id));
    for (const def of new Set(done.map((x) => x.def))) {
      const mine = done.filter((x) => x.def === def), landed = mine.filter((x) => x.landed);
      // A state without a duration, applied again to units that all have it already, changed nothing: not told again.
      if (landed.length === mine.length && mine.length > 0 && mine.every((x) => !x.changed)) continue;
      const turns = def.turns ? ` (${def.turns} turn${def.turns === 1 ? "" : "s"})` : "";
      if (def.holder === "owner") {
        if (landed.length) log({ kind: "boon", from: a.id, to: a.id, ...(def.stacks && { stacks: landed[0].stacks }), text: `${a.f.name}: ${def.name}${def.stacks ? ` ×${landed[0].stacks}` : ""}${turns}` });
        else log({ kind: "boon", from: a.id, to: a.id, text: `${a.f.name}: ${def.name} does not take effect` });
      } else if (def.holder === "enemies") {
        log({ kind: "boon", from: a.id, text: `${a.f.name}: ${def.name} on ${landed.length === mine.length ? `${mine.length}` : `${landed.length} of ${mine.length}`} ${mine.length === 1 ? "enemy" : "enemies"}${turns}` });
      } else for (const x of mine) {
        const e = enemies.find((y) => y.id === x.holder)!;
        log({ kind: "boon", from: a.id, to: e.id, ...(x.landed && { stacks: x.stacks }), text: x.landed ? `${a.f.name}: ${def.name}${def.stacks ? ` ×${x.stacks}` : ""} on ${e.f.name}${turns}` : `${a.f.name}: ${def.name} does not land on ${e.f.name}` });
      }
    }
  };
  /** The start of a unit's turn: its states count down, and the ones that end are told. */
  const countDown = (id: string, name: string) => { for (const x of team.tick(id)) log({ kind: "boon", to: id, text: `${name}: ${x.def.name} ends` }); };
  /** The enemies the turn move or the Ultimate being played has hit, for an effect put on each enemy hit. */
  let struck: { by: A; set: Set<E>; marks: Set<string> } | null = null;
  /**
   * The last turn move or Ultimate that was played: whose it was, the enemies its hits reached (defeated or not) and
   * the marks those enemies had as they were hit. It is what the "ally-attack" that follows it is about.
   */
  let lastHit: { by: A; hit: string[]; marks: string[] } | null = null;
  const reach = (a: A, e: E, path: DamagePath) => { if (struck && struck.by === a && (path === "turn" || path === "ultimate")) struck.set.add(e); };
  /**
   * Whom an ally's last turn move and last Ultimate attacked: the enemy the move was aimed at, and each enemy one of
   * its "random" hits struck, in the order they were struck. Kept for Elation DMG a page gives "to the attacked enemy
   * target" of a Skill or "to the enemy target randomly attacked by the Ultimate" (elation.ts): the target is the one
   * the move really had, and no number is drawn for it. `allyTurn` starts a new record before each of the two moves.
   */
  const aims = new Map<string, { main?: E; random: E[] }>();
  const aimKey = (a: A, path: DamagePath) => `${a.id}:${path}`;
  const aimNew = (a: A, path: "turn" | "ultimate") => { aims.set(aimKey(a, path), { random: [] }); };
  /**
   * The enemy an Elation hit for "the attacked target" reaches (ASSUMED, ELATION_PAGE_ASSUMED.skillTarget and
   * .ultimateTarget). A turn move: the enemy it was aimed at. An Ultimate: the last enemy one of its random hits
   * struck that still stands, or, when it had no random hit, the enemy it was aimed at. Undefined when that enemy is
   * down or gone with its wave: the hit is not moved to another enemy.
   */
  const aimOf = (a: A, move: "skill" | "ultimate"): E | undefined => {
    const rec = aims.get(aimKey(a, move === "skill" ? "turn" : "ultimate"));
    if (!rec) return undefined;
    const pool = alive();
    const stands = (e: E | undefined): e is E => !!e && e.hp > 0 && pool.includes(e);
    if (move === "ultimate" && rec.random.length) { for (let k = rec.random.length - 1; k >= 0; k--) if (stands(rec.random[k])) return rec.random[k]; return undefined; }
    return stands(rec.main) ? rec.main : undefined;
  };
  /**
   * Frontend / Backend Shutdown and Stalled on Repeat cut "the next attack" to 1 DMG and are "dispelled after 1
   * attack(s)". One use of an ability is one attack (playAbility): while it is being played (`holding`), a damage
   * effect of its list that has dealt its hits only notes that the attack was made, and the flags go when the whole
   * list has been played. Until the second review of stage 2's damage clauses each damage effect ended them itself, so
   * an Ultimate made of several (a hit, True DMG from a record, a hit on all enemies) was cut for its first part only
   * and dealt the rest in full under the same attack id. An attack outside an ability ends them when it is made.
   */
  let holding: { a: A; made: boolean } | null = null;
  const attackMade = (a: A) => { if (holding?.a === a) holding.made = true; else { a.shut = false; a.stalled = false; } };
  /** Plays a turn move or an Ultimate, then puts the owner's "on hit" effects on the enemies it hit that still stand. */
  const withHits = (a: A, play: () => void) => {
    const rec = { by: a, set: new Set<E>(), marks: new Set<string>() };
    struck = rec;
    play();
    struck = null;
    lastHit = { by: a, hit: [...rec.set].map((e) => e.id), marks: [...rec.marks] };
    if (team.listens(a.id, "hit")) fireTeam(a, { on: "hit" }, [...rec.set].filter((e) => e.hp > 0));
  };
  /** An ally has lost HP (TEAM_ASSUMED.hpLoss): the owners of an effect that counts it are told, in board order. */
  const lostHp = (a: A) => { const onField = a.f.place === "on" && !a.f.summon; for (const o of watchers) fireTeam(o, { on: "hp-loss", onField }); };
  /**
   * An ally's attack: one enemy or all of them; Toughness, DoT and the kit's extras. `at` is its attack id when the
   * caller opened it, `main` its target when the ability names one (a Counter's attacker; otherwise the weakest
   * enemy), `effect` the effect it deals through when that is not the actor's one for the path.
   */
  const attack = (a: A, mult: number, aoe: boolean, path: DamagePath, by: { at?: number; main?: E; effect?: string; up?: number } = {}) => {
    const pool = alive();
    if (over() || !pool.length) return;
    const p = a.f.profile ?? {};
    const effect = by.effect ?? effectOf(a, path);
    const tag: DamageTag = { effect, attack: by.at ?? fx.open(effect) };
    const label = LABEL[path];
    const power = a.f.hit * mult * (1 + a.ramp) * (by.up ?? 1);
    const list = aoe ? pool : [by.main && by.main.hp > 0 && pool.includes(by.main) ? by.main : weakest(pool)];
    // The enemy a single-target move was aimed at (`aims`). A move on every enemy is aimed at none.
    const aim = aims.get(aimKey(a, path));
    if (aim && !aoe) aim.main = list[0];
    for (const e of list) {
      const want = aoe ? power * X.aoeShare : power;
      strike(a, e, want, tag, { direct: true, text: label && e === list[0] ? `${a.f.name}: ${label}` : undefined });
      reach(a, e, path);
      // Overkill from a single-target hit carries on to the next weakest enemy (ASSUMED: overkillCarry). Defect 10:
      // the carry is what the hit really had left, after spread, the attacker's bonuses, a Lucky Strike and Ultimate
      // Instant, and it is dealt as it is (`raw`): 2.0.1 took the leftover of the unmodified hit and then applied
      // every one of those to it again. Each further carry is what the one before it had left, never more.
      // `raw` also leaves out what the next enemy would add (Weakness Break vulnerability) and what the squad has earned
      // since (Light Rail, Quintet): the leftover is DMG already worked out, and it only shrinks (ASSUMED).
      // Every leftover above zero is carried, however small (2.0.1 dropped a leftover of 1 DMG or less and stopped a
      // chain after eight enemies). The chain ends by itself: each carry defeats an enemy of this wave or is the last.
      // A hit that a Shutdown or Stalled on Repeat cut to 1 DMG carries too: what is left of that 1 DMG (after the
      // fight's and the target's modifiers, like the hit) goes on as it is, so the attack never deals more than the
      // cut hit was worth. The first version of task 7 carried nothing for such a hit and lost the rest of it.
      if (!aoe && e.hp <= 0) {
        let carry = spare * X.overkillCarry;
        while (carry > 0) {
          const rest = alive();
          if (!rest.length) break;
          const next = rest.reduce((lo, x) => (x.hp < lo.hp ? x : lo), rest[0]);
          strike(a, next, carry, { effect: effectOf(a, "overkill"), attack: tag.attack }, { raw: true, carry: true });
          carry = next.hp <= 0 ? spare * X.overkillCarry : 0;
        }
      }
      if (e.hp <= 0) continue;
      if (p.dot && !a.shut && !a.stalled) e.dots.push({ from: a, dmg: a.f.hit * p.dot.share * (aoe ? X.aoeShare : 1), turns: p.dot.turns, attack: tag.attack });
      touch(a, e, aoe, tag.attack);
    }
    attackMade(a);
  };
  /** Toughness and Weakness Break after an attack reaches an enemy: the Break DMG belongs to that attack. */
  const touch = (a: A, e: E, wide: boolean, at: number) => {
    if (over() || e.hp <= 0 || e.broken) return;
    e.tough -= (1 + (a.f.brk ?? 0)) * (a.f.profile?.breaker ?? 1) * (wide ? 0.6 : 1);
    if (e.tough > 0) return;
    e.broken = true; breaks++;
    e.next += e.gap * X.breakDelay;
    log({ kind: "break", from: a.id, to: e.id, attack: at, text: `${a.f.name} breaks ${e.f.name}'s Weakness` });
    // Break DMG is a share of the attacker's ordinary hit: an actor with none (Aha) breaks without it.
    if (a.f.hit > 0) strike(a, e, a.f.hit * X.breakDmg * (1 + (a.f.brk ?? 0)), { effect: effectOf(a, "break"), attack: at }, { lucky: false });
    if (affix.has("Break and Rebuild")) { e.next -= e.gap * 0.2; e.up += 0.4; }
  };
  /**
   * A move with the wiki's numbers: each hit is `mult` × the attacker's 100%-of-ATK DMG, to one enemy (the main
   * target), its neighbours in the wave, every other enemy, every enemy, a random enemy, or shared evenly among all of
   * them (fight/targets.ts). `by`: as for `attack`.
   */
  const strikeHits = (a: A, hits: Hit[], path: DamagePath, by: { at?: number; main?: E; effect?: string; up?: number } = {}) => {
    const first = alive();
    if (over() || !first.length) return;
    const p = a.f.profile ?? {};
    const effect = by.effect ?? effectOf(a, path);
    const tag: DamageTag = { effect, attack: by.at ?? fx.open(effect) };
    const label = LABEL[path];
    const power = a.f.hit * (1 + a.ramp) * (by.up ?? 1);
    // Defect 6: the move's targets are fixed before any of its damage is dealt. The main target is the weakest enemy
    // (a Counter's: the attacker it answers), and its linked neighbours are the enemies beside it in the wave's
    // line-up at that moment. A neighbour that is down when an "adjacent" hit comes is skipped, never replaced (2.0.1
    // picked a new main target and new neighbours from the living once the main hit had defeated its target, so a wave
    // of two lost the hit altogether).
    let main = by.main && first.includes(by.main) ? by.main : weakest(first);
    const linked = neighbours(first, main);
    const touched = new Set<E>();
    let said = false, wide = false;
    const aim = aims.get(aimKey(a, path));
    /** One hit of the list. False when nobody is left in the wave. */
    const land = (h: Hit) => {
      const now = alive();
      if (!now.length) return false;
      // 'If the target is already the "Bait," additionally deals…': only at a main target that has the mark now.
      if (h.ifMark && markOf(a, h.ifMark) !== main) return true;
      // ASSUMED (as in 2.0.1): a single-target hit whose target is down goes on to the weakest enemy left, on purpose.
      // The linked neighbours stay those of the first main target.
      if (h.target === "one" && main.hp <= 0) main = weakest(now);
      // "all", "split", "others" and "random" choose among the living at each hit, on purpose.
      const list = reached(h.target, { living: now, main, linked, draw: rng });
      if (h.target === "all" || h.target === "split") wide = true;
      // Whom the move attacked (`aims`): the enemy a hit on one target was aimed at, and each enemy struck at random.
      if (aim && h.target === "random") aim.random.push(...list);
      else if (aim && (h.target === "one" || h.target === "adjacent" || h.target === "others")) aim.main = main;
      for (const e of list) {
        // "ATK × (0.3 × Break Effect + 300%)": the Break Effect part grows with the attacker's own.
        // A summon's hit the page sizes from Max HP follows the Max HP its owner has in this fight (SUMMONS_ASSUMED.hpDamage).
        const amount = (power * (h.mult + (h.brk ?? 0) * (a.f.brk ?? 0)) * (h.stat === "HP" ? a.hpScale : 1)) / (h.target === "split" ? now.length : 1);
        // "…and 50% of the DMG dealt to the primary target to adjacent targets" (Hit.splash, MOVES_ASSUMED.splash):
        // the enemies beside the one hit, in the line-up of the living as it stood when this hit landed.
        const beside = h.splash ? neighbours(now, e) : [];
        strike(a, e, amount, tag, { direct: true, text: label && !said ? `${a.f.name}: ${label}` : undefined });
        said = true; touched.add(e); reach(a, e, path);
        for (const n of beside) { if (n.hp <= 0 || over()) continue; strike(a, n, amount * h.splash!, tag, { direct: true }); touched.add(n); reach(a, n, path); }
      }
      return true;
    };
    // A hit with `from` rides on the entry before it ("Starting from the 4th hit, simultaneously deals…"): it lands
    // right after that entry's hit number `from`, and after each later one. Everything else lands in the list's order.
    play: for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      if (h.from !== undefined && i > 0) continue;
      const riders: Hit[] = [];
      for (let j = i + 1; j < hits.length && hits[j].from !== undefined; j++) riders.push(hits[j]);
      for (let k = 0; k < h.count; k++) {
        if (!land(h)) break play;
        for (const r of riders) if (k + 1 >= r.from! && k + 1 - r.from! < r.count && !land(r)) break play;
      }
    }
    for (const e of touched) {
      if (e.hp <= 0) continue;
      const d = p.moves?.dot;
      if (d && !a.shut && !a.stalled && e === main) e.dots.push({ from: a, dmg: a.f.hit * d.mult, turns: d.turns, attack: tag.attack });
      else if (!d && p.dot && !a.shut && !a.stalled && e === main) e.dots.push({ from: a, dmg: a.f.hit * p.dot.share, turns: p.dot.turns, attack: tag.attack });
      // "If the target is Weakness Broken … deals Break DMG to this target": on the main target of the turn move.
      if (e === main && e.broken && p.moves?.brokenHit && path === "turn") strike(a, e, a.f.hit * X.breakDmg * (1 + (a.f.brk ?? 0)) * p.moves.brokenHit, { effect: effectOf(a, "break"), attack: tag.attack }, { lucky: false, text: `${a.f.name}: Break DMG on a broken target` });
      touch(a, e, wide, tag.attack);
    }
    attackMade(a);
  };
  // One attack per action, one full hit per living enemy of this wave.
  // The collision is recorded before damage so even the winning blow earns Fuel.
  // No new grant or action follows the end of the fight.
  const areaAction = (a: A, wearer?: A) => {
    const pool = alive();
    if (stop() || !pool.length) return;
    const ex = a.f.express;
    const effect = effectOf(a, ex ? "express" : "helper");
    const tag = { effect, attack: fx.open(effect) };
    if (ex) {
      log({ kind: "collision", from: a.id, ...tag, wearer: wearer?.id, fuel: input.limit === null ? 0 : ex.fuel,
        text: wearer ? `${wearer.f.name}: Trailblaze's Whistle summons the Astral Express` : "Astral Express collision" });
    }
    for (const e of pool) strike(a, e, a.f.hit, tag);
    for (const e of pool) touch(a, e, true, tag.attack);
    a.shut = false;
    a.stalled = false;
    if (stop()) return;
    if (ex && rail < ex.railCap) {
      rail++;
      log({ kind: "rail", from: a.id, ...tag, stacks: rail, text: `Light Rail ×${rail}` });
    }
    // ASSUMED six-stack limit retained from the old Bond conversion.
    if (a.f.quintet && quintetStacks < 6) {
      quintetDmg = ++quintetStacks * a.f.quintet.amp;
      log({ kind: "quintet", from: a.id, ...tag, stacks: quintetStacks, text: `Quintet Joint ×${quintetStacks}` });
    }
    if (a.f.robot) {
      // Use the existing advance hook. ASSUMED: board order breaks ties,
      // including the first turn when no character has dealt damage yet.
      const leader = fighters.filter((o) => !o.f.summon).sort((x, y) => dealt[y.i] - dealt[x.i])[0];
      if (leader) {
        leader.next = clock.now;
        log({ kind: "boon", from: a.id, to: leader.id, ...tag, text: `Belobog Robot advances ${leader.f.name}` });
      }
    }
  };

  // The signal carries the Energy really stored: the simulator's cap (fight/energy.ts energyRoom) can cut a gain, and whoever
  // reads "the Energy a character gains" (a page that turns it into Certified Banger, elation.ts) reads what was kept.
  const energize = (a: A, n: number) => {
    if (!a.ultCost) return;
    // The cap is the simulator's, or the Ultimate's own cost when a card lists more (fight/energy.ts energyRoom).
    const room = energyRoom(a.ultCost);
    const whole = a.energy + n <= room;
    const got = whole ? n : Math.max(0, room - a.energy);
    a.energy = whole ? a.energy + n : room;
    ab.signal({ event: "resource", to: a.id, amount: got, what: "Energy" });
  };
  // What a kit counts during the fight (fight/summons.ts). A resource ("Memoria") is held by a character; a summon's
  // is its owner's. The healing tally is the healing a character and their summons have given, as it was applied.
  const holderOf = (a: A) => a.master ?? a;
  const stock = new Map<string, number>();
  const pointsOf = (a: A, name: string) => stock.get(`${holderOf(a).id}:${name}`) ?? 0;
  const healed = new Map<string, number>();

  const allyTurn = (a: A) => {
    const t = clock.now;
    turns.push({ t, id: a.id });
    for (const m of ab.modifiers.tick(a.id)) log({ kind: "boon", to: a.id, text: `${a.f.name}: ${m.id} ends` });
    countDown(a.id, a.f.name);
    // A burn keeps the id of the enemy attack that set it.
    // It cannot defeat: the event records what was really taken once 1 HP is left.
    for (const b of a.burn) { const d = Math.max(0, Math.min(b.dmg * repel(a) * weak(b.from), a.hp - 1)); a.hp -= d; a.lost += d; if (d > 0) { log({ kind: "hit", from: b.from.id, to: a.id, amount: d, effect: effectOf(b.from, "burn"), attack: b.attack }); lostHp(a); } b.turns--; }
    a.burn = a.burn.filter((b) => b.turns > 0);
    if (a.frozen > 0) { a.frozen--; log({ kind: "boon", to: a.id, text: `${a.f.name} is Frozen` }); a.next = t + a.gap; return; }
    // Overheat Protection: an on-field character acting twice in a row may freeze.
    if (affix.has("Overheat Protection") && lastActor === a && a.f.place === "on" && !a.f.summon && rng() < 0.24) { a.frozen = 1; }
    lastActor = a;
    const p = a.f.profile ?? {};
    if (elation && a.i === el!.aha) {
      // Aha's own turn is an Aha Instant.
      elation.instant();
      a.next = t + a.gap;
      a.acts++;
      return;
    }
    if (a.f.summon) {
      if (a.f.express || a.f.robot || a.f.quintet) {
        areaAction(a);
        // Compute from the turn number to keep an action due exactly at the limit in time.
        a.next = (a.acts + 2) * 10000 / a.f.summon.spd;
        a.acts++;
        return;
      }
      // "When Jing Yuan is unable to take action, "Lightning-Lord" is also unable to take action": the turn passes.
      if (a.def?.needsOwner && a.master && a.master.frozen > 0) {
        log({ kind: "boon", from: a.id, to: a.id, text: `${a.f.name} cannot act: ${a.master.f.name} is unable to take action` });
        a.next = a.f.summon.spd ? t + a.gap : Infinity;
        return;
      }
      a.did = false;
      // Every other helper and every kit summon: what it does on its turn is its abilities, through the dispatcher
      // (a Bond helper's one strike; a memosprite's skill; the points its turn brings; the extra turn they grant).
      if (alive().length) ab.emit({ on: "own-turn", actor: a.id });
      // The uses "between own turns" come back with an ordinary turn only: an extra turn cannot grant the next one.
      if (!a.extra) ab.recharge(a.id);
      if (!stop()) ab.emit({ on: "turn-end", actor: a.id });
      a.acts++;
      if (a.extra) { a.again = false; return; }
      a.next = a.f.summon.spd ? t + a.gap : Infinity;
      // "Immediately grants an extra turn": played at once, before anyone else acts. It leaves the clock alone.
      if (a.again && !stop()) { a.again = false; a.extra = true; allyTurn(a); a.extra = false; }
      a.again = false;
      return;
    }
    if (a.ultCost && a.energy >= a.ultCost) {
      a.energy -= a.ultCost; ultimates++;
      log({ kind: "ultimate", from: a.id, text: `${a.f.name}: Ultimate` });
      // What the Ultimate applies is on before its hits; what its hits inflict, after them (TEAM_ASSUMED.order).
      fireTeam(a, { on: "ultimate" });
      // Without `p.ult` this is the Elation stand-in: the Ultimate is cast for what the Elation kit does on it, and deals nothing itself.
      aimNew(a, "ultimate");
      if (p.ult) withHits(a, () => ab.emit({ on: "ultimate", actor: a.id }));
      // A Whistle follows even a non-damaging cast and leaves the train's clock alone.
      // ASSUMED tie order: resolve it first so a Follow-Up ATK cannot take its target away.
      if (train?.f.express?.whistles.includes(a.i)) areaAction(train, a);
      if (stop()) return;
      // Squadmates' reactive Follow-Up ATKs count the Ultimate as an attack; then what Elation gives for it.
      if (p.ult) ab.emit({ on: "ally-attack", actor: a.id, hit: lastHit?.by === a ? lastHit.hit : [] });
      ab.signal({ event: "ultimate-cast", actor: a.id });
      // "After … ally characters use Ultimate, X launches Follow-Up ATK … up to 1 time per character. After X uses
      // Ultimate, resets the trigger count": the caster's own counts come back, then whoever answers a cast is told.
      ab.renew(a.id);
      if (!stop()) ab.emit({ on: "ally-ultimate", actor: a.id });
      // The Ultimate, or a Follow-Up ATK to it, won the fight: the turn move is never used.
      if (stop()) return;
      // A fixed gain per attack the page states: an Ultimate played with damage is an attack.
      if (p.ult && p.energyPerAttack) energize(a, p.energyPerAttack);
    }
    let moved = false;
    // The turn move is one attack: the HP it costs and the hits it deals share its id. With no enemy left in the
    // wave (the Ultimate cleared it and the next has not arrived) there is nothing to attack: the move is not used,
    // so nothing is paid and nothing that counts uses of a move counts this one.
    if (alive().length) {
      // The turn move (its HP cost and its hits are one attack), then a Follow-Up ATK the wiki ties to the
      // character's own Skill or Basic ATK and what Elation gives for the move, then squadmates' reactive Follow-Up
      // ATKs, which count the attack that was made, and Elation's share of that.
      fireTeam(a, { on: "turn-move" });
      aimNew(a, "turn");
      withHits(a, () => ab.emit({ on: "own-turn", actor: a.id }));
      ab.emit({ on: "own-move", actor: a.id });
      ab.emit({ on: "ally-attack", actor: a.id, hit: lastHit?.by === a ? lastHit.hit : [] });
      moved = true;
    }
    // A reactive Follow-Up ATK's uses "between own turns" recharge with the turn itself.
    ab.recharge(a.id);
    // Won: no heal, shield or anything else follows the last kill.
    if (stop()) return;
    if (p.ramp) a.ramp = Math.min(p.ramp.max, a.ramp + p.ramp.per);
    // Energy for the turn. A page that states a fixed gain per attack has said what the move gives: that gain, with the
    // gain the page states for the Skill as well ("Skill regenerates 30 Energy"), and never the generic gain on top
    // (stage 2, defect 5: Trailblazer (Elation)'s fixed 10 Energy). Both are the move's: a turn on which the move was
    // not used (the Ultimate cleared the wave and the next has not arrived) gives neither. The first version of this
    // task still gave the Skill's 30 for a Skill that was never used, which brought the next Ultimate forward.
    // The same holds for the Skill's stated Energy of a kit with Elation abilities of its page (Evanescia Off-Field):
    // that Energy becomes Certified Banger, so an unused Skill must not give it.
    // Every other kit is as stage 1 left it: its page's gain, or the generic one, with every turn (ASSUMED, per
    // action: fight/energy.ts). Whether a Skill's stated Energy should need the Skill there too is the same question;
    // it is not changed here, because fights outside this task (an Astral Express test among them) are played with it.
    const stated = p.energyPerAttack !== undefined || (p.energyPerAction !== undefined && !!p.elation?.abilities.length);
    if (stated) { if (moved) { if (p.energyPerAttack) energize(a, p.energyPerAttack); if (p.energyPerAction) energize(a, p.energyPerAction); } }
    else energize(a, p.energyPerAction ?? NRG.perAction);
    // Energy for allies, a heal, the shield of every third action, an advance: in that order (as in stage 1).
    ab.emit({ on: "turn-end", actor: a.id });
    a.acts++;
    a.next = t + a.gap;
  };

  /** One enemy attack reaching one ally. `at` is the id of the enemy's attack (an AoE reaches several allies with one id). */
  const hurt = (e: E, a: A, raw: number, at: number) => {
    if (over()) return;
    let dmg = raw * (1 - clamp(a.f.mit, 0, X.mitCap));
    dmg *= repel(a);
    // "Weaken": the attacker's DMG dealt is reduced (fight/teamEffects.ts). Every way an enemy damages an ally reads it.
    dmg *= weak(e);
    if (affix.has("Prey on the Weak") && a.f.stars === 1) dmg *= 1.2;
    if (affix.has("Extra Strike")) dmg *= 1 + 0.08 * Math.max(0, 3 - (a.f.items ?? 3));
    const absorbed = Math.min(a.shield, dmg);
    a.shield -= absorbed; dmg -= absorbed;
    log({ kind: "hit", from: e.id, to: a.id, amount: Math.min(dmg, a.hp), effect: effectOf(e, "enemy"), attack: at });
    a.lost += Math.max(0, Math.min(dmg, a.hp));
    // Strength Through Setbacks: an attack has reached the Counter King (a Shield that takes all of it does not make it
    // miss). Counted before the Counter that answers this attack, which is therefore already stronger by it (ASSUMED).
    if (setbacks && a.i === setbacks.king && setbackStacks < setbacks.cap) {
      setbackStacks++;
      log({ kind: "boon", to: a.id, stacks: setbackStacks, text: `Strength Through Setbacks ×${setbackStacks}: ${a.f.name}'s Counter deals +${Math.round(setbackStacks * setbacks.per * 100)}%` });
    }
    a.hp -= dmg;
    if (dmg > 0) lostHp(a);
    energize(a, NRG.perHitTaken);
    if (affix.has("Heavy Footfall")) a.next += a.gap * 0.08;
    if (affix.has("Magma Bombardment")) a.burn.push({ dmg: a.f.maxHp * 0.12, turns: 3, from: e, attack: at });
    if (a.hp <= 0) {
      // The fall, the revive and its penalty happen at the moment of the killing blow, in that order.
      falls++;
      log({ kind: "fall", to: a.id, text: `${a.f.name} falls` });
      // "When Jing Yuan is knocked down, "Lightning-Lord" will disappear": at the killing blow, before the revive. It
      // takes no further turn and answers nothing, and is not summoned again (SUMMONS_ASSUMED.gone).
      for (const s of allies) if (s.master === a && s.here && s.def?.leaves === "owner-down") {
        s.here = false; s.gone = true; s.next = Infinity; s.again = false;
        if (s.def.kind === "memosprite") memos--;
        log({ kind: "dismiss", from: a.id, to: s.id, text: `${s.f.name} disappears: ${a.f.name} was knocked down` });
      }
      checkCrowd();
      a.hp = a.f.maxHp; a.burn = [];
      const pen = a.f.profile?.noPenalty ? clock.waive("fall", input.reviveCost, a.id, "kit") : clock.penalize("fall", input.reviveCost, a.id);
      log({ kind: "revive", to: a.id, amount: a.f.maxHp, av: pen.amount, cause: pen.cause, waived: pen.waived, text: pen.amount ? `${a.f.name} revives at full HP (−${pen.amount} Action Value)` : `${a.f.name} revives at full HP` });
      if (affix.has("Cryogenic Hibernation")) a.frozen = 2;
      // ASSUMED: when that penalty uses up the countdown the fight is over at once; no Counter answers.
      if (over()) return;
      // The penalty may have brought the countdown under 100: the Counter below already deals 200%.
      checkInstant();
    }
    // Counters: the attack is counted by every Counter it qualifies for; one that is due answers this attacker.
    ab.emit({ on: "attacked", actor: e.id, victim: a.id, attack: at });
  };
  const enemyTurn = (e: E) => {
    const t = clock.now;
    turns.push({ t, id: e.id });
    for (const m of ab.modifiers.tick(e.id)) log({ kind: "boon", to: e.id, text: `${e.f.name}: ${m.id} ends` });
    enemyActs++;
    if (affix.has("Enemy Incoming")) incoming = Math.min(10, incoming + 1);
    // A DoT tick keeps the id of the attack that applied it (and Get Out of Jail Free Card reads it like any hit of that attack).
    for (const d of e.dots) { if (e.hp > 0) strike(d.from, e, d.dmg, { effect: effectOf(d.from, "dot"), attack: d.attack }, { dot: true, text: undefined }); d.turns--; }
    e.dots = e.dots.filter((d) => d.turns > 0);
    if (e.hp <= 0) return;
    // Its states count down after the DoT of this turn start (TEAM_ASSUMED.countdown).
    countDown(e.id, e.f.name);
    if (e.broken) { e.broken = false; e.tough = e.maxTough; }
    const pool = targets();
    if (pool.length) {
      const mult = enemyDmgMult * (1 + 0.1 * incoming) * (1 + 0.08 * e.fury) * (1 + e.up);
      e.fury = 0;
      if (e.f.assassin === "time") {
        const pen = clock.penalize("Time Assassin", 7, e.id);
        log({ kind: "boon", from: e.id, av: pen.amount, cause: pen.cause, waived: pen.waived, text: pen.amount ? `Time Assassin: −${pen.amount} Action Value` : "Time Assassin: no countdown to cut" });
        checkInstant();
      }
      else if (e.f.assassin === "squad") {
        const amount = 2, effect = effectOf(e, "enemy");
        squadHpHits += amount;
        log({ kind: "squadDamage", from: e.id, effect, attack: fx.open(effect), amount, text: `Squad Life Assassin: −${amount} Squad HP` });
      }
      else {
        const at = fx.open(effectOf(e, "enemy"));
        const every = e.f.boss ? X.bossAoeEvery : e.f.elite ? X.eliteAoeEvery : 0;
        if (every && e.acts % every === every - 1) {
          // A Counter may defeat the attacker, or a penalty use up the countdown, part-way: the rest is not played (and draws no roll).
          for (const a of pool) { if (stop() || e.hp <= 0) break; hurt(e, a, e.f.atk * X.bossAoeShare * mult * spread(), at); }
        } else {
          const taunt = pool.filter((a) => a.f.profile?.taunt);
          const first = pool[0];
          const a = affix.has("Magma Bombardment") && rng() < 0.6 ? first : taunt.length && rng() < 0.7 ? taunt[Math.floor(rng() * taunt.length)] : pool[Math.floor(rng() * pool.length)];
          hurt(e, a, e.f.atk * mult * spread(), at);
        }
      }
    }
    // The countdown is used up, or a Counter won the fight: nothing of this action is still to come.
    if (stop()) return;
    // Malevolent Smirk: "After an enemy target attacks, reduces Punchline by 10." Once per attack: here for the enemy's
    // own action, and in strike() for a Self-Defense strike back.
    if (pool.length) ab.signal({ event: "enemy-attack", actor: e.id });
    if (affix.has("Emergency Hemostasis") && e.hemo > 0 && e.hp > 0) { e.hemo--; const h = Math.min(e.max - e.hp, e.max * 0.15); e.hp += h; removed -= h; log({ kind: "heal", to: e.id, amount: h }); }
    // Stalled on Repeat: after every 7 enemy actions the squad's next attacks deal 1.
    if (affix.has("Stalled on Repeat") && enemyActs % 7 === 0) { for (const a of fighters) a.stalled = true; log({ kind: "boon", text: "Stalled on Repeat: the squad's next attacks deal 1 DMG" }); }
    e.acts++;
    // Carried by Inertia: after its first action an enemy acts again at once.
    e.next = affix.has("Carried by Inertia") && e.acts === 1 ? t + 0.5 : t + e.gap;
  };

  /**
   * Carries out an ability the dispatcher found due. The order of its effects is the order they are listed in.
   *
   * - One activation of a damaging ability is one attack: every damage effect in its list, the Break DMG and
   *   overkill they cause and the HP the ability costs share one attack id, whatever the ability's path and trigger.
   * - A damaging ability with no enemy standing in the wave is not used: nothing is paid and nothing else of it
   *   happens (ASSUMED, ABILITY_ASSUMED.use.emptyWave: the turn move was never used on an empty wave in stage 1).
   * - Nothing follows the end of the fight: an effect that wins it (or uses up the countdown) is the ability's last.
   *
   * Returns whether the ability was used. The dispatcher spends a use between own turns and a once flag only then.
   */
  const playAbility = (owner: string, def: AbilityDef, cause: AbilityCause, counted: number): boolean => {
    if (stop()) return false;
    const a = allies.find((x) => x.id === owner)!;
    // A kit's summon that has not arrived does nothing yet.
    if (a.def && !a.here) return false;
    const effect = def.path ? (def.id === def.path ? effectOf(a, def.path) : abilityEffectId(a.id, def)) : undefined;
    const damaging = effect !== undefined && def.effects.some((x) => x.kind === "hits" || x.kind === "attack" || x.kind === "tally" || x.kind === "struck-hits");
    if (damaging && !alive().length) return false;
    // "Consumes 1 Charge to launch…": without the points it is not launched.
    if (def.spend && pointsOf(a, def.spend.name) < def.spend.amount) return false;
    // Hits counted from a resource the fight keeps (Hit.per): once per `every` points held now, or per point this
    // use takes. The points an ability takes are all its holder has at this moment. "For each point consumed, deals
    // DMG equal to 12%…" is one hit of that many times the listed amount (not one hit per point).
    const holder = holderOf(a);
    const taking = def.spends ? pointsOf(a, def.spends) : 0;
    // `plus` ("…plus 120% of the tally of X's HP loss in the current battle"): the tally as it stands when the hits are
    // sized, as a share of Max HP and never more than the page's cap. `separate`: one hit per point counted ("fires 1
    // extra Rocket … to one random enemy"), each choosing its own target.
    const sized = (hits: Hit[]) => hits.flatMap((h0) => {
      const h = h0.plus ? { ...h0, mult: h0.mult + h0.plus.mult * Math.min(h0.plus.cap, a.lost / a.f.maxHp) } : h0;
      if (!h.per) return [h];
      const n = Math.floor((h.per.mode === "spent" ? taking : pointsOf(a, h.per.resource)) / h.per.every) * h.per.each;
      return n <= 0 ? [] : h.per.separate ? [{ ...h, count: n }] : [{ ...h, mult: h.mult * n, raw: h.raw * n, count: 1 }];
    });
    const tallied = () => healed.get(holder.id) ?? 0;
    // A summon's ability that would deal nothing (no point to count, an empty healing tally, a helper on the ASSUMED
    // share with nothing to take it of) is not used: nothing is opened and nothing is written.
    if (a.def && damaging && !def.effects.some((x) => (x.kind === "hits" && sized(x.hits).length > 0) || (x.kind === "attack" && a.f.hit > 0) || (x.kind === "tally" && tallied() * x.share * a.mult > 0))) return false;
    let main: E | undefined, at: number | undefined, lost = false;
    if (def.target?.main === "mark") {
      // 'Launches a Follow-Up ATK against "Bait"': the enemy that has the mark now, and nobody when none has.
      main = def.target.mark ? markOf(a, def.target.mark) : undefined;
      if (!main) return false;
    }
    if (def.target?.main === "attacker") {
      const pool = alive();
      if (!pool.length) return false;
      // The attacker, while it stands. Without it: nothing (ASSUMED, ABILITY_ASSUMED.counter.defeatedAttacker), or
      // what the page says instead (a random enemy of the wave: the only draw a Counter can make).
      const foe = enemies.find((e) => e.id === cause.actor);
      lost = !foe || foe.hp <= 0 || !pool.includes(foe);
      main = !lost ? foe : def.target.fallback === "random" ? pool[Math.floor(rng() * pool.length) % pool.length] : def.target.fallback === "weakest" ? weakest(pool) : undefined;
      if (!main) return false;
    }
    // The activation's attack id, opened where stage 1 opened it: once it is known that the ability is used.
    if (damaging) { at = fx.open(effect); a.did = true; }
    if (damaging && main && def.path === "counter") {
      const n = def.trigger.count;
      log({ kind: "counter", from: a.id, to: main.id, effect, attack: at, answers: cause.attack, stacks: counted,
        text: `${a.f.name} answers ${lost ? `with no attacker left: ${main.f.name}` : main.f.name}${n > 1 ? ` after ${n} attacks` : ""}` });
    }
    if (def.spend) {
      const left = pointsOf(a, def.spend.name) - def.spend.amount;
      stock.set(`${holder.id}:${def.spend.name}`, left);
      log({ kind: "resource", from: a.id, to: holder.id, amount: -def.spend.amount, stacks: left, text: `${a.f.name} uses ${def.spend.amount} "${def.spend.name}" (${left} left)` });
      ab.signal({ event: "resource", actor: a.id, to: holder.id, amount: -def.spend.amount, what: def.spend.name });
    }
    // Strength Through Setbacks: the Counter the Counter King plays, times 1 + 5% × the attacks received so far.
    // Profile.gear.own: the owner's Follow-Up ATK, by the pieces of equipment they wear.
    const ownGear = def.path === "follow-up" ? a.f.profile?.gear?.own : undefined;
    const up = setbacks && def.path === "counter" && a.i === setbacks.king && setbackStacks > 0 ? 1 + setbacks.per * setbackStacks
      : ownGear?.length && (a.f.items ?? 0) >= 1 ? ownGear[Math.min(a.f.items!, ownGear.length) - 1] : undefined;
    const aimed = () => { const e = aims.get(aimKey(a, def.path === "ultimate" ? "ultimate" : "turn"))?.main; return e && e.hp > 0 && alive().includes(e) ? e : undefined; };
    if (def.spends && taking > 0) {
      stock.set(`${holder.id}:${def.spends}`, 0);
      log({ kind: "resource", from: a.id, to: holder.id, amount: -taking, stacks: 0, text: `${a.f.name} uses up ${taking} "${def.spends}"` });
      ab.signal({ event: "resource", actor: a.id, to: holder.id, amount: -taking, what: def.spends });
    }
    // The whole list is one attack for a Shutdown and Stalled on Repeat (`holding`, above).
    const outer = holding, held = { a, made: false };
    holding = held;
    for (const x of def.effects) {
      // An effect before this one decided the fight: the rest of the list is not played.
      if (stop()) break;
      if (x.kind === "hits") { if (damaging) { const hits = sized(x.hits); if (hits.length) strikeHits(a, hits, def.path!, { at, main, effect, up }); } }
      else if (x.kind === "tally" && x.tally === "recorded") {
        // True DMG of a share of the record, to the enemy the Ultimate was aimed at or divided evenly among all enemies
        // (fight/damageAbilities.ts, F.tallyMain, F.tallyAll, F.tallyEven): a share of DMG the fight has dealt already,
        // so it is dealt as it is (`raw`), under this ability's effect and attack.
        const amount = (recorded.get(a.id) ?? 0) * x.share, pool = x.to === "aimed" ? [aimed()].filter((e): e is E => !!e) : alive();
        if (damaging && amount > 0 && pool.length) {
          const tag: DamageTag = { effect: effect!, attack: at! };
          // "All DMG dealt … is reduced to 1" (a Shutdown; Stalled on Repeat: "can only deal 1 DMG"): the True DMG of
          // an attack that is cut is cut too, each instance to 1 DMG at most. `raw` leaves every other modifier out.
          const cut = a.shut || a.stalled;
          pool.forEach((e, k) => strike(a, e, cut ? Math.min(amount / pool.length, 1) : amount / pool.length, tag, { raw: true, text: k === 0 ? `${a.f.name}: True DMG, ${Math.round(x.share * 100)}% of the recorded DMG (${Math.round(recorded.get(a.id) ?? 0)})` : `${a.f.name}: True DMG (its share of the same amount)` }));
          attackMade(a);
        }
      }
      else if (x.kind === "struck-hits") {
        // One instance per enemy the attack reached, each to the one with the most HP among those still standing.
        const tag: DamageTag = { effect: effect!, attack: at! };
        const reachedBy = new Set(cause.hit ?? []), touched = new Set<E>();
        for (let k = 0; k < reachedBy.size && !stop(); k++) {
          const pool = alive().filter((e) => reachedBy.has(e.id));
          if (!pool.length) break;
          const e = pool.reduce((hi, y) => (y.hp > hi.hp ? y : hi), pool[0]);
          strike(a, e, a.f.hit * (1 + a.ramp) * x.hit.mult * (x.hit.stat === "HP" ? a.hpScale : 1), tag, { direct: true, text: k === 0 ? `${a.f.name}: ${def.source}` : undefined });
          touched.add(e);
        }
        for (const e of touched) touch(a, e, false, tag.attack);
        attackMade(a);
      }
      else if (x.kind === "dot-burst") {
        // Every DoT on every enemy standing deals the stated share of one tick now: as its own owner's DoT, under the
        // attack that applied it, like a tick (`dot`). Its turns are not touched. A DoT this ability's own attack put
        // on an enemy a moment ago is not one "they currently take" (ASSUMED, DAMAGE_ASSUMED.dotBurst): an enemy with
        // no DoT before the Ultimate takes nothing from this.
        let n = 0;
        for (const e of alive()) for (const d of [...e.dots]) { if (stop() || e.hp <= 0) break; if (at !== undefined && d.attack === at) continue; strike(d.from, e, d.dmg * x.share, { effect: effectOf(d.from, "dot"), attack: d.attack }, { dot: true }); n++; }
        if (n && !over()) log({ kind: "boon", from: a.id, text: `${a.f.name}: ${n} DoT${n === 1 ? "" : "s"} deal${n === 1 ? "s" : ""} ${Math.round(x.share * 100)}% at once` });
      }
      else if (x.kind === "mark") {
        const pool = alive();
        const e = x.on === "aimed" ? aimed() : pool.length ? pool.reduce((hi, y) => (y.max > hi.max ? y : hi), pool[0]) : undefined;
        if (e) setMark(a, x.name, e);
      }
      else if (x.kind === "reset") { if (x.tally === "hp-loss") a.lost = 0; else recorded.set(a.id, 0); }
      else if (x.kind === "tally") {
        // A share of the healing tally to every enemy of the wave (SUMMONS_ASSUMED.tallyTarget), then part of the tally
        // is cleared. The amount is not a multiple of anyone's ATK: it is dealt as it is, like any hit of this actor,
        // times what the squad adds to this summon's damage (the Summon Bond's Summon Power, as on its listed hits).
        // The multiplier is on the damage only: the tally and the share of it that is cleared are the healing's own.
        const amount = tallied() * x.share * a.mult, pool = alive();
        if (damaging && amount > 0 && pool.length) {
          const tag: DamageTag = { effect: effect!, attack: at! };
          pool.forEach((e, k) => strike(a, e, amount, tag, { direct: true, text: k === 0 ? `${a.f.name}: ${Math.round(x.share * 100)}% of the healing tally (${Math.round(tallied())})` : undefined }));
          for (const e of pool) touch(a, e, true, tag.attack);
          healed.set(holder.id, tallied() * (1 - x.clear));
          // It was one attack: like every other damage path it ends a Shutdown's and Stalled on Repeat's "next attack".
          attackMade(a);
        }
      }
      else if (x.kind === "resource") {
        // "…up to a max of 18": never more than that held; a gain that finds no room is not one.
        const had = pointsOf(a, x.name);
        const got = x.max === undefined ? x.amount : Math.min(x.amount, Math.max(0, x.max - had));
        if (got > 0 || x.max === undefined) {
          const total = had + got;
          stock.set(`${holder.id}:${x.name}`, total);
          log({ kind: "resource", from: a.id, to: holder.id, amount: got, stacks: total, text: `${holder.f.name}: +${got} "${x.name}" (${total})` });
          ab.signal({ event: "resource", actor: a.id, to: holder.id, amount: got, what: x.name });
        }
      }
      else if (x.kind === "extra-turn") { a.again = true; log({ kind: "boon", from: a.id, to: a.id, text: `${a.f.name} takes an extra turn` }); }
      else if (x.kind === "summon") {
        // The owner's summon joins the fight: on the field from now, its first turn one interval away.
        // On the field already (another row brought it in first), or gone for good: nothing happens.
        const s = allies.find((y) => y.master === a && y.def?.name === x.name && !y.here && !y.gone);
        if (s) {
          s.here = true; s.next = clock.now + s.first;
          if (s.def!.kind === "memosprite") memos++;
          log({ kind: "summon", from: a.id, to: s.id, text: `${a.f.name} summons ${s.f.name}` });
          ab.signal({ event: "summon", actor: s.id, to: a.id, what: s.f.summon!.bond });
          if (s.def!.kind === "memosprite" && affix.has("Caught in Recollection")) {
            const pen = clock.penalize("Caught in Recollection", 5, s.id);
            log({ kind: "boon", to: s.id, av: pen.amount, cause: pen.cause, waived: pen.waived, text: pen.amount ? `Caught in Recollection: −${pen.amount} Action Value` : "Caught in Recollection: no countdown to cut" });
            checkInstant();
          }
          checkCrowd();
        }
      }
      else if (x.kind === "attack") { if (damaging) attack(a, x.mult, x.aoe, def.path!, { at, main, effect, up }); }
      else if (x.kind === "hp-cost" && x.of === "max") {
        // "Consumes HP equal to 20% of Max HP": that amount, and never the last point of HP (ASSUMED, DAMAGE_ASSUMED.hpCost).
        const c = Math.min(a.f.maxHp * x.share, a.hp - 1);
        if (c > 0) { const cost = abilityCostId(a.id, def); at ??= fx.open(cost); a.hp -= c; a.lost += c; log({ kind: "hit", from: a.id, to: a.id, amount: c, effect: cost, attack: at }); lostHp(a); }
      }
      else if (x.kind === "hp-cost") {
        // A share of the HP the owner has now, never below a tenth of their Max HP (ASSUMED, ABILITY_ASSUMED.use.hpCost).
        // The cost of an ability that deals no damage is an attack of its own under the cost's effect.
        if (a.hp > a.f.maxHp * 0.1) { const cost = abilityCostId(a.id, def); at ??= fx.open(cost); const c = a.hp * x.share; a.hp -= c; a.lost += c; log({ kind: "hit", from: a.id, to: a.id, amount: c, effect: cost, attack: at }); lostHp(a); }
      }
      else if (x.kind === "shield") shieldAll(a, x.share);
      else if (x.kind === "energy" && x.to === "self") energize(a, x.amount);
      else if (x.kind === "energy") { for (const o of fighters) if (o !== a) energize(o, x.amount); }
      else if (x.kind === "heal") {
        const hurt = targets().filter((y) => y.hp < y.f.maxHp).sort((y, z) => y.hp / y.f.maxHp - z.hp / z.f.maxHp)[0];
        if (hurt) {
          const amt = Math.min(hurt.f.maxHp - hurt.hp, hurt.f.maxHp * x.share * (1 + (a.f.support ?? 0))); hurt.hp += amt;
          log({ kind: "heal", from: a.id, to: hurt.id, amount: amt, text: `${a.f.name} heals ${hurt.f.name}` });
          // The healing given, as applied (no overheal): what a healing tally counts (SUMMONS_ASSUMED.healing).
          healed.set(holder.id, tallied() + amt);
          ab.signal({ event: "heal", actor: a.id, to: hurt.id, amount: amt });
        }
      }
      else if (x.kind === "advance" && x.to === "master") {
        // "After it takes action, advances its owner's action by 50%": only after a turn on which it attacked.
        const m = a.master;
        if (m && a.did && Number.isFinite(m.next)) {
          const to = Math.max(clock.now, m.next - m.gap * x.share);
          if (to < m.next) { m.next = to; log({ kind: "boon", from: a.id, to: m.id, text: `${a.f.name} advances ${m.f.name}'s action by ${Math.round(x.share * 100)}%` }); }
        }
      }
      else if (x.kind === "advance") { const ally = fighters.filter((o) => o !== a && !o.f.summon).sort((y, z) => z.f.hit - y.f.hit)[0]; if (ally) ally.next = Math.max(clock.now + 0.01, ally.next - ally.gap * x.share); }
      else if (x.kind === "modifier") {
        const holders = x.to === "self" ? [a.id] : x.to === "squad" ? fighters.filter((o) => !o.f.summon).map((o) => o.id) : alive().map((e) => e.id);
        for (const holder of holders) ab.modifiers.add({ id: abilityEffectId(a.id, def), holder, stat: x.stat, value: x.value, turns: def.duration ?? 1 });
        if (holders.length) log({ kind: "boon", from: a.id, text: `${a.f.name}: ${def.source}` });
      }
    }
    holding = outer;
    if (held.made) attackMade(a);
    // A summon's row has been used: what its owner's page gives "after use" (fight/teamEffects.ts). A summon's ability
    // is named "<summon>: <row>" (fight/summons.ts).
    if (a.def && a.master && team.listens(a.master.id, "ability")) fireTeam(a.master, { on: "ability", name: def.source.startsWith(`${a.def.name}: `) ? def.source.slice(a.def.name.length + 2) : def.source });
    // A Follow-Up ATK was launched: Elation DMG a page adds to its owner's Follow-Up ATK follows it (elation.ts).
    if (damaging && def.path === "follow-up" && !stop()) ab.signal({ event: "follow-up", actor: a.id });
    return true;
  };
  const holds = (owner: string, c: AbilityCondition, cause: AbilityCause) => {
    const a = allies.find((x) => x.id === owner)!;
    // "On-field ally characters": a character in that position, not a summon or a helper.
    if (c.kind === "actor-place") { const who = allies.find((x) => x.id === cause.actor); return !!who && !who.f.summon && who.f.place === c.place; }
    // The attack that is the cause reached the enemy that had the owner's mark as it was hit.
    if (c.kind === "struck") return !!lastHit && lastHit.by.id === cause.actor && lastHit.marks.includes(`${owner}:${c.mark}`);
    return c.kind === "own-action" ? a.acts % c.every === c.at : c.kind === "resource" ? pointsOf(a, c.name) >= c.min : c.kind === "turn" ? a.extra === c.extra : a.hp > a.f.maxHp * c.share;
  };
  // The fight's one dispatcher (fight/abilities.ts): owners in board order, each with their kit's abilities. A kit's
  // summon names the character it belongs to, for abilities that answer what that character does.
  const ab: Abilities = createAbilities(fighters.map((a) => ({ id: a.id, place: a.f.place, abilities: kits.get(a.id) ?? [], ...(a.master && { master: a.master.id }) })), { play: playAbility, holds, ended: () => stop() });
  // Elation listens to the fight through the dispatcher's hooks, in the order stage 1 called it.
  if (elation) {
    const at = (id?: string) => allies.find((x) => x.id === id)!.i;
    ab.on("own-move", (n) => elation.acted(at(n.actor)));
    ab.on("ally-attack", (n) => elation.attacked(at(n.actor)));
    ab.on("ultimate-cast", (n) => elation.ultimate(at(n.actor)));
    ab.on("enemy-attack", () => elation.enemyAttacked());
    ab.on("follow-up", (n) => elation.followedUp(at(n.actor)));
    // Energy a character gains (a page can turn it into Certified Banger). Other resources are a kit's own counts.
    ab.on("resource", (n) => { if (n.what === "Energy" && n.to && (n.amount ?? 0) > 0) elation.energized(at(n.to), n.amount!); });
  }
  // Helpers are on the field from the start: their arrival is told once, before anything is played. A kit's summon
  // is told when its owner brings it in (the "summon" effect), which for most is the opening below.
  for (const a of fighters) if (a.f.summon && !a.def) ab.signal({ event: "summon", actor: a.id, what: a.f.summon.bond });
  // Team effects: each character's kit gives theirs, and the ones that need no trigger are on from here.
  for (const a of fighters) if (!a.f.summon) for (const def of a.f.profile?.effects ?? []) team.add(a.id, def);
  const watchers = fighters.filter((a) => team.listens(a.id, "hp-loss"));
  for (const a of fighters) fireTeam(a, { on: "always" });
  // The opening shields (stage 1 gave them here: after the first wave is set up, before Elation's start).
  for (const a of fighters) ab.emit({ on: "fight-start", actor: a.id });
  checkCrowd();
  // Elation's start of battle: Punchline and Certified Banger. An opening penalty that already used up the countdown
  // (Caught in Recollection) ended the fight before it: nothing is granted or written.
  if (!over()) elation?.start();
  // ASSUMED opening order: Warp before character entry moves.
  if (!stop() && train?.f.express?.level === 1) {
    turns.push({ t: clock.now, id: train.id });
    areaAction(train);
  }
  // "When entering combat…" happens once, before anyone acts. Every character's entry state is on before the first
  // entry attack is dealt, whatever the board order (TEAM_ASSUMED.entry): until this was two passes, an entry attack
  // of a character listed before the owner of an entry buff (a state its owner gains when entering combat) was
  // dealt without it, and the same squad dealt different opening damage when the two swapped places.
  for (const a of fighters) if (!a.f.summon) fireTeam(a, { on: "entry" });
  for (const a of fighters) if (!a.f.summon) ab.emit({ on: "entry", actor: a.id });
  let won = false;
  for (let guard = 0; guard < 20000; guard++) {
    if (!alive().length) {
      if (wave >= lastWave) { won = true; break; }
      if (over()) break;
      wave++; log({ kind: "wave", text: `Wave ${wave}` }); startWave(); continue;
    }
    // A penalty used up the countdown: the fight stops at the current time (it never moves back to "limit − penalty").
    if (over()) break;
    const actors: (A | E)[] = [...fighters, ...alive()];
    const who = actors.reduce((lo, x) => (x.next < lo.next ? x : lo), actors[0]);
    const due = who.next;
    // Whatever is due after the countdown has run out never happens. ASSUMED (as in 2.0.1): an action due at the very moment it runs out still does.
    if (clock.late(due)) { clock.runOut(); break; }
    clock.reach(due);
    checkInstant();
    if ("shield" in who) allyTurn(who); else enemyTurn(who);
  }
  // An opening win consumes zero AV. The viewer already accepts an end at zero.
  const end = clock.now;
  log({ kind: "end", text: won ? "All enemies defeated" : input.limit === null ? "Fight over" : "Out of Action Value" });
  closed = true;
  return {
    units, events, end, limit: input.limit, won, kills, turns, cleared: won ? 1 : clamp(removed / totalHp, 0, 0.99), falls,
    penalty: clock.penalty, penalties: [...clock.records], avLeft: clock.remaining(), effects: fx.list(),
    dealt, squadHpHits, ultimates, breaks,
  };
}

// Bind the simulator here so kitSize needs only engine types. Keep the existing profileFactor import path.
export const { profileFactor, reset: resetKitSizeCache, size: kitSizeCacheSize } = createKitSizeCache(simulateFight);
