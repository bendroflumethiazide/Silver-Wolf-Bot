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
 * ASSUMED (ENGINE_ASSUMED, all in one place): base SPD 100, ally base HP, Energy per action, how strongly enemies hit,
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
 * against a plain attacker in two reference fights (a wave fight and a boss fight). So an AoE kit is better against
 * waves and worse against a boss, a DoT kit better against fast enemies, a counter kit better when enemies attack a lot.
 */
import { damageFactor } from "./combat";
import { LIGHT_RAIL, type Express } from "./fight/express";
import { createElation, elationActors, elationUltCost, type ElationAlly, type ElationIn } from "./elation";
import { createClock, type Penalty } from "./fight/clock";
import { allyId, createEffects, enemyId, type DamagePath, type DamageTag, type Effect } from "./fight/effects";
import type { Hit } from "./moves";
import type { Timeline, TlEvent, TlUnit } from "./timeline";

export const ENGINE_ASSUMED = {
  baseSpd: 100,
  /** Ally Max HP = (base + perCost × cost) × (1 + HP Amplification). */
  allyHp: { base: 800, perCost: 200 },
  energy: { perAction: 30, perHitTaken: 10, defaultCost: 100, max: 400, start: 0.5 },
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
  /** Hits back when an on-field ally is attacked. */
  counter?: { mult: number };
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
  moves?: { turn?: Hit[]; ult?: Hit[]; followUp?: { hits: Hit[]; every: number; ownTurn: boolean; cap?: number; ownEvery?: number }; counter?: Hit[]; dot?: { mult: number; turns: number }; entry?: Hit[];
    /** Extra Break DMG when the turn move reaches an enemy that is already Weakness Broken, as a multiple of a normal Break. */
    brokenHit?: number;
    /** Parts filled with the typical move because the wiki page doesn't list them. */
    assumed?: ("turn" | "ult")[];
    /** What the wiki adds on top of a typical move, in words (for the character card). */
    notes?: string[] };
  /** "Acts at X% SPD" (1.6 = 160%). */
  spdMult?: number;
  /** Energy per own action when the wiki says ("Skill regenerates 30 Energy"). */
  energyPerAction?: number;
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
   */
  summon?: { emoji: string; bond: string; spd: number; note?: string; once?: string };
  /** This helper is the Astral Express: its strikes are recorded as Express hits. */
  express?: Express;
  robot?: boolean;
  quintet?: { mult: number; amp: number };
  /** Initial factors for additive Strength and DMG bonuses earned during combat. */
  initial?: { strength: number; dmg: number };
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
  allies: FighterIn[];
  enemies: EnemyIn[];
  /** Countdown in Action Value (null = none). */
  limit: number | null;
  reviveCost: number;
  boss: boolean;
  affixes?: readonly string[];
  /** Unequipped items in the inventory (Rusting Treasury). */
  idleItems?: number;
  /** Kit summons called at the start (Caught in Recollection). */
  summoned?: number;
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
  /** DMG dealt by each ally (same order as the input). */
  dealt: number[];
  /** Squad HP lost to Squad Life Assassins. */
  squadHpHits: number;
  ultimates: number; breaks: number;
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

interface A { i: number; f: FighterIn; id: string; hp: number; shield: number; energy: number;
  /** Energy an Ultimate costs (0 = none), and a DMG multiplier gained during the fight (Hidden MMR). */
  ultCost: number; amp: number; next: number; acts: number; ramp: number; fua: number; fuLeft: number; countered: number; frozen: number; shut: boolean; stalled: boolean; burn: { dmg: number; turns: number; from: E; attack: number }[]; gap: number }
interface E { i: number; f: EnemyIn; id: string; hp: number; max: number; tough: number; maxTough: number; broken: boolean; next: number; acts: number; dots: { from: A; dmg: number; turns: number; attack: number }[]; fury: number; up: number; hemo: number;
  /** Get Out of Jail Free Card: still unused, and the id of the attack it is holding its floor against (0 = none). */
  jail: boolean; guard: number; phase: number; gap: number }

/** What the fight feed calls a move that isn't a plain turn. */
const LABEL: Partial<Record<DamagePath, string>> = { "follow-up": "Follow-Up ATK", counter: "Counter", entry: "enters combat" };

export function simulateFight(input: FightIn, rng: () => number): FightOut {
  const X = ENGINE_ASSUMED;
  const affix = new Set(input.affixes ?? []);
  const events: TlEvent[] = [];
  const turns: { t: number; id: string }[] = [];
  const units: TlUnit[] = [];
  const spread = () => (input.flat ? 1 : 1 - X.variance + rng() * 2 * X.variance);

  // One clock for the whole fight (fight/clock.ts) and one registry of who can deal damage (fight/effects.ts).
  const clock = createClock(input.limit, X.openEnd);
  const fx = createEffects([...input.allies.map((_, i) => allyId(i)), ...input.enemies.map((_, i) => enemyId(i))]);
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
  // Elation (elation.ts): its state is advanced by this fight's own events. Aha is an actor like any helper; THEIR SPD
  // comes from the SPD the Elation characters really act at.
  const el = input.elation;
  const elAllies: ElationAlly[] = input.allies.map((f) => ({ name: f.name, cost: f.cost, stars: f.stars, place: f.place, lucky: f.lucky, luckyDmg: f.luckyDmg, idle: f.idle, helper: !!f.summon, hasUltimate: !!f.profile?.ult }));
  const elation = el ? createElation(el, elAllies, (i) => 10000 / gapOf(i, input.allies[i]), {
    rng, flat: !!input.flat, luckyCut, smirk: affix.has("Malevolent Smirk") ? 10 : 0,
    live: () => !stop(),
    targets: () => alive().length > 0,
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
          const list = o.all ? pool : [pool.reduce((lo, e) => (e.hp < lo.hp ? e : lo), pool[0])];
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
  }) : null;
  const allies: A[] = input.allies.map((f, i) => {
    // Aha acts on the SPD the Elation state worked out, whatever the input's helper entry says.
    const isAha = !!elation && i === el!.aha;
    const gap = isAha ? 10000 / Math.max(1, elation!.ahaSpd) : gapOf(i, f);
    // ASSUMED stand-in: an Elation kit that acts on an Ultimate the page gives no Energy cost for uses the default cost (elation.ts).
    const ultCost = f.profile?.ult?.cost ?? (el ? elationUltCost(elAllies[i], X.energy.defaultCost) : 0);
    // Exact intervals for the three helpers. Warp acts at entry and Whistle
    // has no independent clock. Early Push advances only the first character turn.
    const first = () => {
      if (f.idle) return Infinity;
      if (f.express || f.robot || f.quintet) return f.summon?.spd ? gap : Infinity;
      if (f.summon && !f.summon.spd && !isAha) return 1;
      return gap * (input.flat ? 1 : 0.985 + rng() * 0.015) * (input.earlyPush && !f.summon ? 1 - 0.4 : 1);
    };
    units.push({ id: allyId(i), name: f.name, side: "ally", maxHp: Math.round(f.maxHp), cost: f.cost, stars: f.stars, place: f.place, idle: !!f.idle, summon: f.summon && isAha ? { ...f.summon, spd: Math.round(elation!.ahaSpd) } : f.summon });
    // Energy starts half full (as in the main game) plus any initial Energy; the first turn comes at 10000 / SPD.
    return { i, f, id: allyId(i), hp: f.maxHp, shield: 0, energy: (ultCost ? ultCost * X.energy.start : 0) + (f.energy ?? 0), ultCost, amp: 1, next: first(), acts: 0, ramp: 0, fua: 0, fuLeft: f.profile?.moves?.followUp?.cap ?? Infinity, countered: -1, frozen: 0,
      shut: (affix.has("Frontend Shutdown") && f.place === "on") || (affix.has("Backend Shutdown") && f.place === "off"), stalled: false, burn: [], gap };
  });
  const enemies: E[] = input.enemies.map((f, i) => {
    const maxTough = f.boss ? X.toughness.boss : f.elite ? X.toughness.elite : X.toughness.normal;
    const gap = 10000 / Math.max(20, f.spd);
    units.push({ id: enemyId(i), name: f.name, side: "enemy", maxHp: Math.round(f.hp), boss: f.boss, elite: f.elite, phases: f.boss ? f.phases : undefined, wave: f.wave });
    return { i, f, id: enemyId(i), hp: f.hp * (affix.has("Emergency Hemostasis") ? 0.8 : 1), max: f.hp, tough: maxTough, maxTough, broken: false, next: 0, acts: 0, dots: [], fury: 0, up: 0, hemo: 3, jail: affix.has("Get Out of Jail Free Card"), guard: 0, phase: 0, gap };
  });
  const totalHp = enemies.reduce((n, e) => n + e.max, 0) || 1;
  let removed = enemies.reduce((n, e) => n + (e.max - e.hp), 0);
  const fighters = allies.filter((a) => !a.f.idle);
  const targets = () => { const on = allies.filter((a) => !a.f.summon && !a.f.idle && a.f.place === "on"); return on.length ? on : allies.filter((a) => !a.f.summon && !a.f.idle); };

  // Every way this fight can deal damage, registered once: an actor owns one effect per part of its kit.
  /** Register an actor's effect; a helper that names its contribution (`once`) is registered under that id. */
  const own = (a: A, path: DamagePath, source: string) => { const e = fx.register(a.id, path, source, a.f.summon?.once); if (e.id !== `${a.id}:${path}`) named.set(`${a.id}:${path}`, e.id); };
  for (const a of allies) {
    const p = a.f.profile ?? {};
    // The Aha actor deals Elation DMG only: registered with the squad's Elation effects below.
    if (a.f.idle || a.i === el?.aha) continue;
    if (a.f.summon) own(a, a.f.express ? "express" : "helper", a.f.summon.bond);
    else {
      fx.register(a.id, "turn", "turn move");
      if (p.ult) fx.register(a.id, "ultimate", "Ultimate");
      if (p.followUp || p.moves?.followUp) fx.register(a.id, "follow-up", "Follow-Up ATK");
      if (p.counter || p.moves?.counter) fx.register(a.id, "counter", "Counter");
      if (p.moves?.entry) fx.register(a.id, "entry", "entering combat");
      if (p.hpCost) fx.register(a.id, "self-cost", "HP cost of the turn move");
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
  const rust = clamp(input.idleItems ?? 0, 0, 10);
  const takenMult = affix.has("Rusting Treasury") ? 1 - 0.04 * rust : 1;
  const enemyDmgMult = affix.has("Rusting Treasury") ? 1 + 0.03 * rust : 1;

  let wave = 1, falls = 0, kills = 0, squadHpHits = 0, ultimates = 0, breaks = 0, enemyActs = 0, incoming = 0, instant = false, lastActor: A | null = null;
  const dealt = allies.map(() => 0);
  // Caught in Recollection: every memosprite summoned at the start takes 5 off the countdown.
  if (affix.has("Caught in Recollection") && (input.summoned ?? 0) > 0) {
    const pen = clock.penalize("Caught in Recollection", 5 * (input.summoned ?? 0));
    log({ kind: "boon", av: pen.amount, cause: pen.cause, waived: pen.waived, text: pen.amount ? `Caught in Recollection: −${pen.amount} Action Value` : "Caught in Recollection: no countdown to cut" });
  }
  const alive = () => enemies.filter((e) => e.f.wave === wave && e.hp > 0);
  const lastWave = Math.max(1, ...enemies.map((e) => e.f.wave));
  /** The fight is over: the last enemy of the last wave is down, or a penalty has used up the countdown. Nothing else is played. */
  const stop = () => over() || (wave >= lastWave && !alive().length);
  /** Ultimate Instant (VERIFIED: a boss fight with less than 100 Action Value left). Read after every change of the clock. */
  const checkInstant = () => {
    if (instant || !input.boss || over() || (clock.remaining() ?? Infinity) >= 100) return;
    instant = true;
    log({ kind: "ultimate", text: "Ultimate Instant: the squad deals 200% DMG" });
  };
  const startWave = () => { for (const e of alive()) e.next = clock.now + e.gap * (input.flat ? 1 : 0.9 + rng() * 0.2); };
  startWave();
  checkInstant();
  if (affix.has("It's A Trap")) for (const a of targets()) if (rng() < 0.4) { a.next += 0.2 * a.gap; if (!over()) log({ kind: "boon", to: a.id, text: `It's A Trap: ${a.f.name} is delayed` }); }
  const shieldAll = (a: A) => { const p = a.f.profile?.shield; if (!p || over()) return; for (const x of targets()) x.shield = Math.max(x.shield, x.f.maxHp * p * (1 + (a.f.support ?? 0))); log({ kind: "shield", from: a.id, text: `${a.f.name} shields the squad` }); };
  for (const a of fighters) shieldAll(a);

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
  const earned = (a: A) => {
    if (a.f.summon) return 1;
    const strength = rail * LIGHT_RAIL + (input.earlyPush ? Math.max(0, 60 - clock.now) / 100 : 0);
    const dmg = quintetDmg + (input.delayedReturns && clock.now >= 60 ? 0.4 : 0);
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
    let amount = o.raw ? base : base * earned(a);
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
    if (held) { hpAfter = Math.max(hpAfter, triggers ? e.max * 0.1 : Math.min(before, e.max * 0.1)); amount = Math.max(0, before - hpAfter); }
    else if (executes) { amount += hpAfter; hpAfter = 0; }
    // What this hit had left after the defeat, with every modifier in it (read by the overkill carry in `attack`).
    else if (hpAfter < 0) spare = amount - before;
    // The DMG really applied. The hit that triggers the card can also raise an enemy that was under 10%: that is
    // recorded as healing, so the viewer's HP and the share cleared are the fight's own.
    const hit = Math.min(before, amount);
    const rise = Math.max(0, hpAfter - before);
    e.hp = Math.max(0, hpAfter);
    removed += hit - rise; dealt[a.i] += hit;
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
    }
    // Self-Defense: an enemy hit by an on-field character's attack strikes back for 100% of its ATK (can't defeat).
    if (o.direct && affix.has("Self-Defense") && a.f.place === "on" && !a.f.summon && e.hp > 0) {
      const back = Math.min(a.hp - 1, e.f.atk * (1 - clamp(a.f.mit, 0, X.mitCap)) * repel(a));
      if (back > 0) {
        a.hp -= back; const effect = `${e.id}:self-defense`; log({ kind: "hit", from: e.id, to: a.id, amount: back, effect, attack: fx.open(effect) });
        // The strike back is an attack by that enemy: Malevolent Smirk follows it like any other.
        elation?.enemyAttacked();
      }
    }
    return hit;
  };
  /** An ally's attack: one enemy (the weakest) or all of them; Toughness, DoT and the kit's extras. `at` is its attack id when the caller opened it. */
  const attack = (a: A, mult: number, aoe: boolean, path: DamagePath, at?: number) => {
    const pool = alive();
    if (over() || !pool.length) return;
    const p = a.f.profile ?? {};
    const effect = effectOf(a, path);
    const tag: DamageTag = { effect, attack: at ?? fx.open(effect) };
    const label = LABEL[path];
    const power = a.f.hit * mult * (1 + a.ramp);
    const list = aoe ? pool : [pool.reduce((lo, e) => (e.hp < lo.hp ? e : lo), pool[0])];
    for (const e of list) {
      const want = aoe ? power * X.aoeShare : power;
      strike(a, e, want, tag, { direct: true, text: label && e === list[0] ? `${a.f.name}: ${label}` : undefined });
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
    a.shut = false; a.stalled = false;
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
   * A move with the wiki's numbers: each hit is `mult` × the attacker's 100%-of-ATK DMG, to one enemy (the weakest),
   * its neighbours in the wave, every enemy, a random enemy, or shared evenly among all of them.
   */
  const strikeHits = (a: A, hits: Hit[], path: DamagePath, at?: number) => {
    const first = alive();
    if (over() || !first.length) return;
    const p = a.f.profile ?? {};
    const effect = effectOf(a, path);
    const tag: DamageTag = { effect, attack: at ?? fx.open(effect) };
    const label = LABEL[path];
    const power = a.f.hit * (1 + a.ramp);
    // Defect 6: the move's targets are fixed before any of its damage is dealt. The main target is the weakest enemy,
    // and its linked neighbours are the enemies beside it in the wave's line-up at that moment. A neighbour that is
    // down when an "adjacent" hit comes is skipped, never replaced (2.0.1 picked a new main target and new
    // neighbours from the living once the main hit had defeated its target, so a wave of two lost the hit altogether).
    let main = first.reduce((lo, e) => (e.hp < lo.hp ? e : lo), first[0]);
    const at0 = first.indexOf(main);
    const linked = [first[at0 - 1], first[at0 + 1]].filter((e): e is E => !!e);
    const reached = new Set<E>();
    let said = false, wide = false;
    for (const h of hits) for (let k = 0; k < h.count; k++) {
      const now = alive();
      if (!now.length) break;
      // ASSUMED (as in 2.0.1): a single-target hit whose target is down goes on to the weakest enemy left, on purpose.
      // The linked neighbours stay those of the first main target.
      if (h.target === "one" && main.hp <= 0) main = now.reduce((lo, e) => (e.hp < lo.hp ? e : lo), now[0]);
      // "all", "split" and "random" choose among the living at each hit, on purpose.
      const list = h.target === "all" || h.target === "split" ? now : h.target === "random" ? [now[Math.floor(rng() * now.length) % now.length]] : h.target === "adjacent" ? linked.filter((e) => e.hp > 0) : [main];
      if (h.target === "all" || h.target === "split") wide = true;
      for (const e of list) {
        // "ATK × (0.3 × Break Effect + 300%)": the Break Effect part grows with the attacker's own.
        strike(a, e, (power * (h.mult + (h.brk ?? 0) * (a.f.brk ?? 0))) / (h.target === "split" ? now.length : 1), tag, { direct: true, text: label && !said ? `${a.f.name}: ${label}` : undefined });
        said = true; reached.add(e);
      }
    }
    for (const e of reached) {
      if (e.hp <= 0) continue;
      const d = p.moves?.dot;
      if (d && !a.shut && !a.stalled && e === main) e.dots.push({ from: a, dmg: a.f.hit * d.mult, turns: d.turns, attack: tag.attack });
      else if (!d && p.dot && !a.shut && !a.stalled && e === main) e.dots.push({ from: a, dmg: a.f.hit * p.dot.share, turns: p.dot.turns, attack: tag.attack });
      // "If the target is Weakness Broken … deals Break DMG to this target": on the main target of the turn move.
      if (e === main && e.broken && p.moves?.brokenHit && path === "turn") strike(a, e, a.f.hit * X.breakDmg * (1 + (a.f.brk ?? 0)) * p.moves.brokenHit, { effect: effectOf(a, "break"), attack: tag.attack }, { lucky: false, text: `${a.f.name}: Break DMG on a broken target` });
      touch(a, e, wide, tag.attack);
    }
    a.shut = false; a.stalled = false;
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

  const energize = (a: A, n: number) => { if (a.ultCost) a.energy = Math.min(X.energy.max, a.energy + n); };
  const afterAllyAttack = (by: A) => {
    for (const o of fighters) {
      if (o === by || o.f.summon) continue;
      const real = o.f.profile?.moves?.followUp;
      if (real) { if (!real.ownTurn && ++o.fua >= real.every && o.fuLeft > 0) { o.fua = 0; o.fuLeft--; strikeHits(o, real.hits, "follow-up"); } continue; }
      const fu = o.f.profile?.followUp;
      if (!fu) continue;
      if (++o.fua >= fu.every) { o.fua = 0; attack(o, fu.mult, false, "follow-up"); }
    }
    // Elation: Punchline, Certified Banger and extra hits that follow an ally's attack.
    elation?.attacked(by.i);
  };

  const allyTurn = (a: A) => {
    const t = clock.now;
    turns.push({ t, id: a.id });
    // A burn keeps the id of the enemy attack that set it.
    // It cannot defeat: the event records what was really taken once 1 HP is left.
    for (const b of a.burn) { const d = Math.max(0, Math.min(b.dmg * repel(a), a.hp - 1)); a.hp -= d; if (d > 0) log({ kind: "hit", from: b.from.id, to: a.id, amount: d, effect: effectOf(b.from, "burn"), attack: b.attack }); b.turns--; }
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
      } else {
        attack(a, 1, false, "helper");
        a.next = a.f.summon.spd ? t + a.gap : Infinity;
      }
      a.acts++;
      return;
    }
    if (a.ultCost && a.energy >= a.ultCost) {
      a.energy -= a.ultCost; ultimates++;
      log({ kind: "ultimate", from: a.id, text: `${a.f.name}: Ultimate` });
      // Without `p.ult` this is the Elation stand-in: the Ultimate is cast for what the Elation kit does on it, and deals nothing itself.
      if (p.ult) {
        if (p.moves?.ult) strikeHits(a, p.moves.ult, "ultimate"); else attack(a, p.ult.mult ?? X.ultMult, p.ult.aoe, "ultimate");
      }
      // A Whistle follows even a non-damaging cast and leaves the train's clock alone.
      // ASSUMED tie order: resolve it first so a Follow-Up ATK cannot take its target away.
      if (train?.f.express?.whistles.includes(a.i)) areaAction(train, a);
      if (stop()) return;
      if (p.ult) afterAllyAttack(a);
      elation?.ultimate(a.i);
      // The Ultimate, or a Follow-Up ATK to it, won the fight: the turn move is never used.
      if (stop()) return;
    }
    // The turn move is one attack: the HP it costs and the hits it deals share its id. With no enemy left in the
    // wave (the Ultimate cleared it and the next has not arrived) there is nothing to attack: the move is not used,
    // so nothing is paid and nothing that counts uses of a move counts this one.
    const fu = p.moves?.followUp;
    if (alive().length) {
      const turn = fx.open(effectOf(a, "turn"));
      if (p.hpCost && a.hp > a.f.maxHp * 0.1) { const c = a.hp * p.hpCost; a.hp -= c; log({ kind: "hit", from: a.id, to: a.id, amount: c, effect: effectOf(a, "self-cost"), attack: turn }); }
      if (p.moves?.turn) strikeHits(a, p.moves.turn, "turn", turn); else attack(a, 1 + (p.hpCost ?? 0) * 2, !!p.aoe, "turn", turn);
      // A Follow-Up ATK the wiki ties to the character's own Skill or Basic ATK (each one, or a point per use).
      if (fu?.ownTurn && (!fu.ownEvery || ++a.fua >= fu.ownEvery)) { a.fua = 0; strikeHits(a, fu.hits, "follow-up"); }
      // Elation: what the character's own Basic ATK gives (Punchline, a Certified Banger hit).
      elation?.acted(a.i);
      // Squadmates' reactive Follow-Up ATKs count the attack that was made.
      afterAllyAttack(a);
    }
    // A reactive Follow-Up ATK's uses "between own turns" recharge with the turn itself.
    if (fu) a.fuLeft = fu.cap ?? Infinity;
    // Won: no heal, shield or anything else follows the last kill.
    if (stop()) return;
    if (p.ramp) a.ramp = Math.min(p.ramp.max, a.ramp + p.ramp.per);
    energize(a, p.energyPerAction ?? X.energy.perAction);
    if (p.energyGive) for (const o of fighters) if (o !== a) energize(o, p.energyGive);
    if (p.heal) {
      const hurt = targets().filter((x) => x.hp < x.f.maxHp).sort((x, y) => x.hp / x.f.maxHp - y.hp / y.f.maxHp)[0];
      if (hurt) { const amt = Math.min(hurt.f.maxHp - hurt.hp, hurt.f.maxHp * p.heal * (1 + (a.f.support ?? 0))); hurt.hp += amt; log({ kind: "heal", from: a.id, to: hurt.id, amount: amt, text: `${a.f.name} heals ${hurt.f.name}` }); }
    }
    if (p.shield && a.acts % 3 === 2) shieldAll(a);
    if (p.advance) { const ally = fighters.filter((o) => o !== a && !o.f.summon).sort((x, y) => y.f.hit - x.f.hit)[0]; if (ally) ally.next = Math.max(t + 0.01, ally.next - ally.gap * p.advance); }
    a.acts++;
    a.next = t + a.gap;
  };

  /** One enemy attack reaching one ally. `at` is the id of the enemy's attack (an AoE reaches several allies with one id). */
  const hurt = (e: E, a: A, raw: number, at: number) => {
    if (over()) return;
    let dmg = raw * (1 - clamp(a.f.mit, 0, X.mitCap));
    dmg *= repel(a);
    if (affix.has("Prey on the Weak") && a.f.stars === 1) dmg *= 1.2;
    if (affix.has("Extra Strike")) dmg *= 1 + 0.08 * Math.max(0, 3 - (a.f.items ?? 3));
    const absorbed = Math.min(a.shield, dmg);
    a.shield -= absorbed; dmg -= absorbed;
    log({ kind: "hit", from: e.id, to: a.id, amount: Math.min(dmg, a.hp), effect: effectOf(e, "enemy"), attack: at });
    a.hp -= dmg;
    energize(a, X.energy.perHitTaken);
    if (affix.has("Heavy Footfall")) a.next += a.gap * 0.08;
    if (affix.has("Magma Bombardment")) a.burn.push({ dmg: a.f.maxHp * 0.12, turns: 3, from: e, attack: at });
    if (a.hp <= 0) {
      // The fall, the revive and its penalty happen at the moment of the killing blow, in that order.
      falls++;
      log({ kind: "fall", to: a.id, text: `${a.f.name} falls` });
      a.hp = a.f.maxHp; a.burn = [];
      const pen = a.f.profile?.noPenalty ? clock.waive("fall", input.reviveCost, a.id, "kit") : clock.penalize("fall", input.reviveCost, a.id);
      log({ kind: "revive", to: a.id, amount: a.f.maxHp, av: pen.amount, cause: pen.cause, waived: pen.waived, text: pen.amount ? `${a.f.name} revives at full HP (−${pen.amount} Action Value)` : `${a.f.name} revives at full HP` });
      if (affix.has("Cryogenic Hibernation")) a.frozen = 2;
      // ASSUMED: when that penalty uses up the countdown the fight is over at once; no Counter answers.
      if (over()) return;
      // The penalty may have brought the countdown under 100: the Counter below already deals 200%.
      checkInstant();
    }
    // Counters: whoever has one answers an attack on an on-field ally.
    for (const c of fighters) {
      if (c.f.summon || e.hp <= 0) continue;
      const real = c.f.profile?.moves?.counter;
      // A Counter with wiki numbers answers once per enemy action.
      if (real) { if (c.countered !== enemyActs) { c.countered = enemyActs; strikeHits(c, real, "counter"); } continue; }
      const k = c.f.profile?.counter;
      if (k) attack(c, k.mult, false, "counter");
    }
  };
  const enemyTurn = (e: E) => {
    const t = clock.now;
    turns.push({ t, id: e.id });
    enemyActs++;
    if (affix.has("Enemy Incoming")) incoming = Math.min(10, incoming + 1);
    // A DoT tick keeps the id of the attack that applied it (and Get Out of Jail Free Card reads it like any hit of that attack).
    for (const d of e.dots) { if (e.hp > 0) strike(d.from, e, d.dmg, { effect: effectOf(d.from, "dot"), attack: d.attack }, { dot: true, text: undefined }); d.turns--; }
    e.dots = e.dots.filter((d) => d.turns > 0);
    if (e.hp <= 0) return;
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
      else if (e.f.assassin === "squad") { squadHpHits += 2; log({ kind: "boon", from: e.id, text: "Squad Life Assassin: −2 Squad HP" }); }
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
    if (pool.length) elation?.enemyAttacked();
    if (affix.has("Emergency Hemostasis") && e.hemo > 0 && e.hp > 0) { e.hemo--; const h = Math.min(e.max - e.hp, e.max * 0.15); e.hp += h; removed -= h; log({ kind: "heal", to: e.id, amount: h }); }
    // Stalled on Repeat: after every 7 enemy actions the squad's next attacks deal 1.
    if (affix.has("Stalled on Repeat") && enemyActs % 7 === 0) { for (const a of fighters) a.stalled = true; log({ kind: "boon", text: "Stalled on Repeat: the squad's next attacks deal 1 DMG" }); }
    e.acts++;
    // Carried by Inertia: after its first action an enemy acts again at once.
    e.next = affix.has("Carried by Inertia") && e.acts === 1 ? t + 0.5 : t + e.gap;
  };

  // Elation's start of battle: Punchline and Certified Banger. An opening penalty that already used up the countdown
  // (Caught in Recollection) ended the fight before it: nothing is granted or written.
  if (!over()) elation?.start();
  // ASSUMED opening order: Warp before character entry moves.
  if (!stop() && train?.f.express?.level === 1) {
    turns.push({ t: clock.now, id: train.id });
    areaAction(train);
  }
  // "When entering combat…" moves happen once, before anyone acts.
  for (const a of fighters) { const en = a.f.profile?.moves?.entry; if (en && !a.f.summon) strikeHits(a, en, "entry"); }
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

const factors = new Map<string, number>();
/**
 * How much DMG a profile deals compared with a plain attacker of the same SPD, in a reference fight shaped like the
 * real one: the same countdown, a boss or two waves of three, enemies that attack at the real enemies' SPD but can't
 * knock anyone down, and three plain squadmates. A character's `hit` is their strength divided by this, so over a
 * fight that lasts the whole countdown every kit deals what its wiki Strength says, delivered its own way (an Ultimate
 * or ramping kit that never gets going in a short fight deals less; an AoE kit does better against waves than a boss).
 */
export function profileFactor(profile: Profile | undefined, ctx: { limit: number | null; spd: number; boss: boolean; enemySpd?: number; energy?: number }): number {
  if (!profile || !Object.keys(profile).length) return 1;
  const limit = ctx.limit ?? 200;
  const key = `${JSON.stringify(profile)}|${limit}|${Math.round(ctx.spd * 20)}|${ctx.boss ? 1 : 0}|${Math.round((ctx.enemySpd ?? 100) / 10)}|${Math.round((ctx.energy ?? 0) / 5)}`;
  const hit = factors.get(key);
  if (hit) return hit;
  const ally = (name: string, p?: Profile): FighterIn => ({ name, cost: 3, stars: 1, place: "on", hit: 1, spd: ctx.spd, maxHp: 1e9, mit: 0, lucky: 0, luckyDmg: 0, profile: p, energy: p ? ctx.energy : 0 });
  let s = 1;
  const rng = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const spd = ctx.enemySpd ?? 100;
  const enemies: EnemyIn[] = ctx.boss ? [{ name: "boss", boss: true, hp: 1e9, atk: 1, spd, wave: 1, phases: 1 }] : [0, 1, 2].map((k) => ({ name: `e${k}`, hp: 1e9, atk: 1, spd, wave: 1 }));
  const out = simulateFight({ allies: [ally("subject", profile), ally("p1"), ally("p2"), ally("p3")], enemies, limit, reviveCost: 0, boss: false, flat: true }, rng);
  const plain = (out.dealt[1] + out.dealt[2] + out.dealt[3]) / 3;
  const f = plain > 0 ? Math.max(0.25, out.dealt[0] / plain) : 1;
  factors.set(key, f);
  return f;
}
