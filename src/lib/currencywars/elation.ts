/**
 * Elation combat (Currency Wars, Version 4.7): Aha, Aha Instant, Punchline, Elation Skills,
 * Certified Banger and Lucky Strike, played inside the fight.
 *
 * Nothing here is forecast. `createElation` holds the Elation state of one fight, and the battle engine (engine.ts)
 * advances it with what really happens: Aha's own turns, a character's turn move, an ally's attack, an Ultimate, an
 * enemy's attack. Every Elation hit is dealt by the engine's own `strike`, so it has an actor, an attack id and an
 * effect like any other damage, and nothing is played or paid after the fight ends.
 *
 * VERIFIED (HSR Wiki: "Aha Instant", "Punchline", "Certified Banger", "Elation DMG", the 4.7 Elation
 * Bond's "Aha Mechanics", and each character's "(Voyage Into the Canvas)" page):
 *  - Aha acts on THEIR own SPD = 80 + 1st/5 + 2nd/10 + 3rd/20 + 4th/40 of the fastest Elation allies' SPD
 *    (+ Yao Guang's and Aventurine • Waveflair's Aha SPD bonuses, × Aha's SPD Amplification).
 *  - Each Aha turn triggers an Aha Instant: Crowd Control on Elation allies is dispelled, every unit that
 *    can use an Elation Skill uses it once, in Participant ID order (Pearl 104, Yao Guang 116, Sparxie 144,
 *    Aventurine • Waveflair 156, Aha 199, Silver Wolf LV.999 999; Aeon ★ Aha always last). With no Elation
 *    Skill users, Aha uses "Let There Be Laughter" (up to 10 random hits on both sides).
 *  - Punchline is shared by the team; Elation DMG × (1 + 5P / (P + 240)); it can grow during the Instant.
 *    After the Instant, participants gain Certified Banger equal to the Punchline counted (each grant lasts
 *    2 turns, tracked separately), Punchline resets to 0, then +1 per Elation character. Battles start with
 *    1 Punchline per Elation character and 20 Certified Banger per Elation character.
 *  - Aha (Elation Bond) "Interplay of Tragicomedy": 6 hits of 100/125/150/200% to random enemies, then
 *    200/250/300/400% to all, +10/20/40/60 Punchline; 5% chance of a crystal ore (1 per combat). Aha's
 *    base stats by star (On/Off-Field Strength 8/16/24/40%, DMG Amp, Lucky Strike Rate/DMG 4/8/12/20%) and
 *    equipment boost Elation characters during Elation Skills; Silver Wolf LV.999's and Sparxie's Basic ATKs
 *    get 60/70/80(/100)% of it.
 *  - Character numbers (Elation Skill multipliers, Punchline per Basic ATK, Certified Banger effects, Aha
 *    SPD bonuses, extra Aha turns) are copied from their 4.7 pages into ELATION_KITS.
 *  - "X acts at 160%/200%/240% SPD" is read from the page's own text (moves.ts → Profile.spdMult), so a character
 *    really acts at that SPD and Aha's SPD follows the SPD they really act at.
 *
 * ASSUMED (ELATION_ASSUMED, and the choices below; all listed in docs/CURRENCY_WARS_MISSING_AND_ASSUMED.txt):
 *  - The size of an Elation hit. One 100% Elation multiplier = the attacker's own offensive Strength (page Strength ×
 *    offensive bonuses; no SPD, Lucky Strike, HP or mitigation in it) × `damageScale`. Aha has no Strength of their
 *    own on the wiki: THEIR base is the mean offensive Strength of the eligible fighters (fight/assemble.ts builds
 *    both numbers; this is the one place that says what they are).
 *  - An "all enemies" hit deals its multiplier × `aoeTargets`, shared evenly by the enemies alive. A single hit
 *    goes to the weakest enemy (the pages say "random").
 *  - "Let There Be Laughter"'s per-hit multiplier (the wiki leaves it blank), and Elation Skill multipliers the 4.7
 *    pages don't list (Aventurine • Waveflair, Silver Wolf LV.999).
 *  - Which real event stands for a kit's trigger: "Basic ATK" = the character's turn move was used; "an ally attacks"
 *    = a character used a turn move or an Ultimate (the same two moments the engine counts for Follow-Up ATKs);
 *    "the squad's next attack" after Pearl's Elation Skill = each On-Field ally's next such attack.
 *  - A character whose Elation kit acts on their Ultimate, but whose page gives that Ultimate no Energy cost, casts
 *    it at ENGINE_ASSUMED.energy.defaultCost; it deals no damage of its own (the stand-in for a missing engine event).
 *  - Pearl's extra hit is spent by the attack that triggers it, also when that attack left nobody to hit.
 *  - Repellency's activation and cost: Pearl's card says she "can use Certified Banger to offset DMG". The 60% is the
 *    kit table's value; that it is on whenever she holds any Certified Banger, on all DMG an enemy deals her (an
 *    attack, a Self-Defense strike back, a Magma Bombardment burn), and uses none up, is the simulator's choice.
 *  - No Lucky Strike or "Let There Be Laughter" roll is made for a hit that cannot be played (nobody left to hit).
 *    A hit a Shutdown or Stalled on Repeat cuts to 1 DMG is played: its roll is made here and the engine discards the
 *    result, so the event's flag and its text (written by the engine from the resolved result) say "no Lucky Strike".
 *    A hit whose Lucky Strike Rate is 0% after Lost Luck draws no roll, as in the engine.
 *  - The Bond's Aha has no character sheet, so no base 5% Lucky Strike Rate: THEIR hits roll the Bond's listed rate
 *    by star alone (2.0.1 added the 5% to every Elation hit, Aha's included).
 *  - Toughness: Aha's "Interplay of Tragicomedy" is THEIR attack and reduces Toughness like any attack. Elation
 *    Skills used by characters during the Instant and "Let There Be Laughter" do not (as in 2.0.1).
 * NOT PLAYED: Yao Guang's Punchline from her own Ultimate (`ultPunch`, in the table since 2.0.1); "Let There Be
 * Laughter"'s hits on allies; Repellency beyond Pearl's own incoming DMG.
 */
import type { TlKind } from "./timeline";

export const ELATION_ASSUMED = {
  /** DMG of one 100% Elation multiplier, as a share of the attacker's own offensive Strength. Stage 3 revisits it. */
  damageScale: 0.006,
  /** "All enemies" hits count this many targets. */
  aoeTargets: 2,
  laughterHits: 10,
  laughterMult: 20,
} as const;

export const PUNCHLINE = {
  /** Elation DMG multiplier from Punchline (or Certified Banger points). */
  mult: (p: number) => 1 + (5 * p) / (p + 240),
  startPerElation: 1,
  afterPerElation: 1,
  startBanger: 20,
  bangerTurns: 2,
} as const;

type Star4 = readonly [number, number, number, number?];
export interface ElationKit {
  pid: number;
  /** Elation Skill: hits on all enemies and random single hits, % by star. */
  aoe?: Star4; hits?: number; hit?: Star4;
  /** Punchline the character gains per Basic ATK (or per own action). */
  punchOnAction?: Star4;
  /** Punchline gained when any ally attacks (Aventurine • Waveflair). */
  punchPerAllyAttack?: Star4;
  /** Certified Banger gained per ally attack. */
  bangerPerAllyAttack?: Star4;
  /** Extra Elation hit (%) on each own action while holding Certified Banger. */
  bangerHit?: Star4;
  /** "Great Boon": extra Elation hit (%) after every ally attack while holding Certified Banger. */
  greatBoon?: Star4;
  /** Elation stat for self / for the squad (%). `squadElationScales`: the squad's share grows with the character's own Elation (Yao Guang's Zone). */
  elation?: Star4; squadElation?: Star4; squadElationScales?: boolean;
  /** Flat Aha SPD bonus; by Elation-character count for Aventurine • Waveflair. */
  ahaSpd?: Star4; ahaSpdByCount?: Record<number, number>;
  /** Gets Aha's stats during Basic ATK (share by star). */
  basicGetsAha?: Star4;
  /** Ultimate: Punchline gained (NOT PLAYED), and an Aha extra turn with fixed Punchline that isn't consumed. */
  ultPunch?: Star4; ultAhaTurn?: Star4;
  /** Pearl's Elation Skill: after the squad's next attack, extra Elation DMG % by Elation-character count (1/2/3/4+). */
  pearlBuff?: readonly [Star4, Star4, Star4, Star4];
  /** Certified Banger points the character gets on its own actions (Pearl: 15 per Enhanced Basic ATK), cap. */
  bangerOnAction?: number; bangerCap?: number;
  /** Pearl's Repellency: share of DMG offset. ASSUMED: on whenever she holds any Certified Banger, at no cost in it (see `offset`). */
  repellency?: number;
  /** Aeon ★ Aha: True DMG = share of the Instant's other DMG; always last; values by cost (4/5/7). */
  trueShare?: number; last?: boolean;
  byCost?: Record<number, { aoe: Star4; trueShare: Star4 }>;
  /** Silver Wolf LV.999: Hidden MMR at the start, DMG Amp at 180 points (by star). */
  hiddenMmrStart?: number; mmrDmgAt180?: Star4;
  /** Gains Punchline once per fight when Aha Instant is on the field (Sparkle's Ultimate). */
  punchOnce?: Star4;
  /** Assumed values (named in the audit). */
  assumed?: string;
  canElationSkill: boolean;
}

/** Elation characters and their Currency Wars kits (4.7 pages). */
export const ELATION_KITS: Record<string, ElationKit> = {
  Pearl: {
    pid: 104, canElationSkill: true, bangerHit: [20, 25, 36, 56], bangerOnAction: 15, bangerCap: 50, repellency: 0.6,
    pearlBuff: [[10, 12.5, 18, 28], [15, 18.8, 27, 42], [20, 25, 36, 56], [40, 50, 72, 112]],
  },
  "Yao Guang": {
    pid: 116, canElationSkill: true, aoe: [120, 150, 216], hits: 5, hit: [30, 37, 54], punchOnAction: [3, 4, 6],
    greatBoon: [20, 30, 40], elation: [100, 120.5, 150], squadElation: [20, 24, 28], squadElationScales: true, ahaSpd: [10, 20, 30], ultPunch: [5, 7, 10], ultAhaTurn: [20, 30, 40],
  },
  Sparxie: { pid: 144, canElationSkill: true, aoe: [50, 62.5, 90, 140], hits: 20, hit: [25, 31.2, 45, 70], punchOnAction: [2, 4, 8, 12], bangerHit: [60, 75, 108, 168], basicGetsAha: [60, 70, 80, 100] },
  "Aventurine • Waveflair": {
    pid: 156, canElationSkill: true, aoe: [100, 125, 180], elation: [80, 160, 240], squadElation: [20, 30, 40], bangerPerAllyAttack: [2, 3, 4], punchPerAllyAttack: [1, 1, 2],
    ahaSpdByCount: { 1: 100, 2: 50, 3: 20 }, assumed: "Elation Skill multiplier (100/125/180%) assumed: the 4.7 page doesn't list it.",
  },
  "Silver Wolf LV.999": {
    pid: 999, canElationSkill: true, aoe: [100, 125, 180], basicGetsAha: [60, 70, 80], bangerHit: [20, 30, 44], hiddenMmrStart: 60, mmrDmgAt180: [15, 20, 25],
    assumed: "Elation Skill multiplier (100/125/180%) assumed; Hidden MMR rises with every Punchline gained (her base kit).",
  },
  "Aeon ★ Aha": { pid: 1000, canElationSkill: true, aoe: [80, 80, 80], trueShare: 0.3, last: true, byCost: { 4: { aoe: [80, 80, 80], trueShare: [30, 30, 30] }, 5: { aoe: [100, 100, 100], trueShare: [40, 40, 40] }, 7: { aoe: [120, 150, 1000], trueShare: [50, 60, 100] } } },
  Sparkle: { pid: 0, canElationSkill: false, punchOnce: [10, 20, 30, 40] },
};

/** Aha (Elation Bond): base stats by star and THEIR Elation Skill. */
export const AHA = {
  pid: 199,
  strength: [8, 16, 24, 40], dmg: [4, 8, 12, 20], lucky: [4, 8, 12, 20], luckyDmg: [4, 8, 12, 20],
  hits: 6, hit: [100, 125, 150, 200], aoe: [200, 250, 300, 400], punch: [10, 20, 40, 60], oreChance: 0.05,
} as const;

/** ASSUMED: use the third value only for missing fourth entries. A listed zero remains zero. */
export const starOf = (v: readonly (number | undefined)[] | undefined, stars: number) => v?.[stars - 1] ?? v?.[2] ?? 0;

/** The Elation Bond's Aha in a fight: THEIR star and what THEIR base stats and equipment add. */
export interface AhaState { star: number; strength: number; dmg: number; lucky: number; luckyDmg: number; spdAmp: number }

/** Aha's SPD from the Elation allies' SPD (wiki formula), bonuses and Aha's SPD Amplification. */
export function ahaSpeed(elationSpd: number[], flatBonus: number, ahaSpdAmp: number): number {
  const top = [...elationSpd].sort((a, b) => b - a);
  const base = 80 + (top[0] ?? 0) / 5 + (top[1] ?? 0) / 10 + (top[2] ?? 0) / 20 + (top[3] ?? 0) / 40;
  return (base + flatBonus) * (1 + ahaSpdAmp);
}

/** One eligible character with an Elation kit, and the SPD they act at. */
export interface ElationMember { name: string; stars: number; spd: number }

const kitOf = (name: string): ElationKit | undefined => ELATION_KITS[name];
/** Does this kit act on the character's Ultimate? */
export const elationUsesUltimate = (k: ElationKit | undefined) => !!(k?.ultAhaTurn || k?.punchOnce);
const byPid = (a: ElationKit, b: ElationKit) => (a.last ? 1e6 : a.pid) - (b.last ? 1e6 : b.pid);

/** Aha's SPD for these members (those who can use an Elation Skill count; every member's Aha SPD bonus applies). */
export function elationAhaSpd(members: readonly ElationMember[], bond: AhaState | null): number {
  const path = members.filter((m) => kitOf(m.name)?.canElationSkill);
  const flat = members.reduce((n, m) => n + starOf(kitOf(m.name)?.ahaSpd, m.stars) + (kitOf(m.name)?.ahaSpdByCount?.[Math.min(3, path.length)] ?? 0), 0);
  return ahaSpeed(path.map((m) => m.spd), flat, bond?.spdAmp ?? 0);
}

/**
 * What is known about Elation before a fight. It is information for the preparation screen and nothing else: no
 * damage, bonus, report or reward is taken from it. `turnsEstimate` assumes the fight lasts the whole countdown.
 */
export interface ElationPrep {
  active: boolean;
  /** ESTIMATE: Aha's SPD from the members' resolved SPD. The fight works it out again from the SPD they really act at, which an affix (Speed Alternation) can change. */
  ahaSpd: number;
  /** Who uses an Elation Skill in an Aha Instant, in Participant ID order (Aha is not in this list). */
  participants: string[];
  punchlineStart: number;
  bond: AhaState | null;
  /** Hidden MMR at the start of a fight, when someone has it. */
  hiddenMmrStart?: number;
  /** ESTIMATE: Aha's own turns if the fight lasts the whole countdown. */
  turnsEstimate: number;
}

export function elationPrep(members: readonly ElationMember[], bond: AhaState | null, av: number): ElationPrep {
  const kits = members.filter((m) => kitOf(m.name));
  if (!kits.length && !bond) return { active: false, ahaSpd: 0, participants: [], punchlineStart: 0, bond: null, turnsEstimate: 0 };
  const path = kits.filter((m) => kitOf(m.name)!.canElationSkill).sort((a, b) => byPid(kitOf(a.name)!, kitOf(b.name)!));
  const ahaSpd = elationAhaSpd(kits, bond);
  return {
    active: true, ahaSpd, participants: path.map((m) => m.name), punchlineStart: path.length * PUNCHLINE.startPerElation, bond,
    hiddenMmrStart: kits.map((m) => kitOf(m.name)!.hiddenMmrStart).find((x) => x !== undefined),
    turnsEstimate: Math.max(0, Math.floor((av * ahaSpd) / 10000)),
  };
}

// --------------------------------------------------------------------------------------------- in the fight

/** A Hidden MMR threshold and the DMG multiplier its holder has from then on (cumulative, against the start of the fight). */
export interface MmrTier { at: number; mult: number }

/** The Elation part of a fight's input (FightIn.elation). Indices are positions in FightIn.allies. */
export interface ElationIn {
  /** The Aha actor: the Aha Instant's clock, and the Bond's attacker when `bond` is set. */
  aha: number;
  /** The Elation Bond's Aha; null when the Bond is not active (Aha still keeps time for the Elation characters). */
  bond: AhaState | null;
  /**
   * Per ally: DMG of one 100% Elation multiplier before `damageScale` and Punchline, i.e. own offensive Strength ×
   * the display scale and nothing else. 0 for an ally who deals no Elation DMG (helpers, idle units).
   */
  base: number[];
  /** Aha's own base (ASSUMED: the mean of the eligible fighters' offensive Strength, same scale). */
  ahaBase: number;
  /** Elation Cartridges: a multiplier on all the squad's Elation DMG. */
  cartridge: number;
  /** Per ally with Hidden MMR: the DMG multipliers reached at its thresholds. */
  mmr?: Record<number, MmrTier[]>;
}

/** What the engine tells the Elation state about one ally. `lucky` is the resolved Lucky Strike Rate, the base 5% included. */
export interface ElationAlly { name: string; cost: number; stars: number; place: "on" | "off"; lucky: number; luckyDmg: number; idle?: boolean; helper?: boolean; hasUltimate?: boolean }

/** One use of an Elation move, opened by the engine: its hits share an attack id. */
export interface ElationAttack {
  /** The engine suppresses the entire attack (Shutdown or Stalled on Repeat), including its Lucky multiplier. */
  suppressed?: boolean;
  /** Deal `amount` to the weakest enemy, or share it evenly among all of them. `raw`: True DMG worked out from DMG already dealt, so no modifier of the attacker, the fight or the target is applied to it again. `text` as a function is given whether the hit was resolved as a Lucky Strike. Returns the DMG dealt. */
  hit(amount: number, o: { all?: boolean; lucky?: boolean; text: string | ((lucky: boolean) => string); raw?: boolean }): number;
  /** The use is over: `toughness` reduces the Toughness of every enemy it reached. */
  end(o?: { toughness?: boolean }): void;
}

/** What the Elation state needs from the fight. The engine owns time, targets, damage and the event log. */
export interface ElationHost {
  rng: () => number;
  /** A reference fight: no Lucky Strike is rolled. */
  flat: boolean;
  /** Lucky Strike Rate taken off every roll (Lost Luck). */
  luckyCut: number;
  /** Punchline an enemy attack removes (Malevolent Smirk); 0 without it. */
  smirk: number;
  /** False once the fight is over: nothing more may be played or written. */
  live(): boolean;
  /** Is there an enemy to hit right now? */
  targets(): boolean;
  /** Open one use of an Elation move by this ally (null when the fight is over or nobody is left to hit). */
  attack(ally: number): ElationAttack | null;
  note(e: { kind: TlKind; ally?: number; text: string; punchline?: number; mmr?: number }): void;
  /** Mark this ally as acting now (the turn-order bar). */
  turn(ally: number): void;
  /** Remove Crowd Control from these allies; returns the ones it freed. */
  dispel(allies: number[]): number[];
  /** Set an ally's DMG multiplier from now on. */
  amplify(ally: number, mult: number): void;
}

/** Who can deal Elation DMG in this fight, for the effect registry: one effect per actor. */
export function elationActors(setup: ElationIn, allies: readonly ElationAlly[]): { ally: number; source: string }[] {
  const members = allies.map((f, i) => ({ f, i })).filter(({ f }) => !f.idle && !f.helper && kitOf(f.name));
  const skills = members.filter(({ f }) => kitOf(f.name)!.canElationSkill);
  const out = new Map<number, string>();
  for (const { i } of members) if (setup.base[i] > 0) out.set(i, "Elation");
  // Pearl's Elation Skill makes each On-Field ally's next attack deal Elation DMG.
  if (members.some(({ f }) => kitOf(f.name)!.pearlBuff)) allies.forEach((f, i) => { if (!f.idle && !f.helper && f.place === "on" && setup.base[i] > 0 && !out.has(i)) out.set(i, "Elation (after Pearl's Elation Skill)"); });
  if (setup.bond) out.set(setup.aha, "Interplay of Tragicomedy");
  else if (!skills.length) out.set(setup.aha, "Let There Be Laughter");
  return [...out].map(([ally, source]) => ({ ally, source }));
}

/** The Energy cost of the stand-in Ultimate for an ally whose Elation kit acts on an Ultimate their page doesn't list (0 = none). ASSUMED. */
export const elationUltCost = (f: ElationAlly, defaultCost: number) => (!f.idle && !f.helper && !f.hasUltimate && elationUsesUltimate(kitOf(f.name)) ? defaultCost : 0);

interface Grant { points: number; left: number }
interface Member { i: number; f: ElationAlly; k: ElationKit; grants: Grant[]; once: boolean; tier: number }
const NONE = { strength: 0, dmg: 0, lucky: 0, luckyDmg: 0 };

export interface Elation {
  /** Aha's SPD in this fight. */
  ahaSpd: number;
  /** Battle start: Punchline and Certified Banger. Written once, before anyone acts. */
  start(): void;
  /** Aha's turn: an Aha Instant. `fixed` Punchline is counted instead of the squad's and is not consumed. */
  instant(fixed?: number): void;
  /** An ally used their turn move. */
  acted(ally: number): void;
  /** An ally attacked (a turn move or an Ultimate was used). */
  attacked(ally: number): void;
  /** An ally used their Ultimate. */
  ultimate(ally: number): void;
  /** An enemy attacked. */
  enemyAttacked(): void;
  /** Share of an incoming hit this ally offsets (Repellency). */
  offset(ally: number): number;
}

/** The Elation state of one fight. `spdOf(i)` is the SPD ally `i` really acts at. */
export function createElation(setup: ElationIn, allies: readonly ElationAlly[], spdOf: (ally: number) => number, host: ElationHost): Elation {
  const members: Member[] = allies.flatMap((f, i) => { const k = kitOf(f.name); return k && !f.idle && !f.helper ? [{ i, f, k, grants: [], once: false, tier: -1 }] : []; });
  const path = members.filter((m) => m.k.canElationSkill);
  const count = path.length;
  const bond = setup.bond;
  const aha = setup.aha;
  const ahaSpd = elationAhaSpd(members.map((m) => ({ name: m.f.name, stars: m.f.stars, spd: spdOf(m.i) })), bond);
  const scale = ELATION_ASSUMED.damageScale;
  // Squad Elation (Yao Guang's Zone, Aventurine • Waveflair).
  const squadElation = members.reduce((n, m) => n + (starOf(m.k.squadElation, m.f.stars) / 100) * (m.k.squadElationScales ? 1 + starOf(m.k.elation, m.f.stars) / 100 : 1), 0);
  const elationOf = (i: number) => { const m = members.find((x) => x.i === i); return 1 + squadElation + (m ? starOf(m.k.elation, m.f.stars) / 100 : 0); };
  const ahaBoost = bond ? { strength: bond.strength, dmg: bond.dmg, lucky: bond.lucky, luckyDmg: bond.luckyDmg } : NONE;
  const participants = [...path].sort((a, b) => byPid(a.k, b.k));
  const points = (m: Member) => m.grants.reduce((n, g) => n + g.points, 0);
  /** After Pearl's Elation Skill: the extra hit each On-Field ally's next attack deals. */
  const pending = new Map<number, { pct: number; points: number }>();

  let p = count * PUNCHLINE.startPerElation;
  let ore = false;
  let mmr = members.map((m) => m.k.hiddenMmrStart).find((x) => x !== undefined);

  const gain = (n: number, who: string, ally?: number) => {
    if (!n || !host.live()) return;
    p += n;
    if (mmr !== undefined) mmr += n;
    host.note({ kind: "punchline", ally, text: `${who}: +${n} Punchline (${p})`, punchline: p, mmr });
    if (mmr === undefined) return;
    // Hidden MMR rises with every Punchline gained; a threshold counts from the gain that reaches it.
    for (const m of members) {
      const tiers = setup.mmr?.[m.i];
      if (!tiers) continue;
      let k = m.tier;
      while (k + 1 < tiers.length && mmr >= tiers[k + 1].at) k++;
      if (k === m.tier) continue;
      m.tier = k;
      host.amplify(m.i, tiers[k].mult);
      host.note({ kind: "mmr", ally: m.i, text: `${m.f.name}: Hidden MMR ${mmr} (≥${tiers[k].at}: DMG ×${Math.round(tiers[k].mult * 100) / 100})`, mmr });
    }
  };

  /** One Elation hit by ally `who`. The Lucky Strike is rolled here, once, and the hit carries its result. */
  const deal = (at: ElationAttack, who: number, pct: number, pts: number, boost: typeof NONE, label: string, o: { all?: boolean; canLucky?: boolean } = {}) => {
    // Nothing is rolled for a hit that cannot be played: the fight is over, or the wave was cleared part-way through
    // the move. The fight's random numbers also decide what follows it (the ore, settlement), so an unplayed hit must
    // not move them.
    if (!host.live() || !host.targets()) return 0;
    const f = allies[who];
    let lucky = false, l = 1;
    if (o.canLucky !== false && !host.flat) {
      // The attacker's resolved rate already holds the sheet's base 5% when they have a sheet (fight/squad.ts). The
      // Bond's Aha is a helper without one: THEIR resolved rate is 0 (fight/assemble.ts) and only the Bond's listed
      // rate joins here, as it does for every Elation Skill. Nothing is added for the base. Lost Luck comes off.
      const rate = Math.min(1, Math.max(0, f.lucky + boost.lucky - host.luckyCut));
      // As in the engine, a rate of 0% is not rolled for: the fight's random numbers are the same with or without it.
      if (rate > 0 && host.rng() < rate && !at.suppressed) { lucky = true; l = 2 + f.luckyDmg + boost.luckyDmg; }
    }
    const base = who === aha ? setup.ahaBase : setup.base[who] ?? 0;
    const elation = who === aha ? 1 + squadElation : elationOf(who);
    const amount = (pct / 100) * (o.all ? ELATION_ASSUMED.aoeTargets : 1) * base * scale * elation * PUNCHLINE.mult(pts) * (1 + boost.strength + boost.dmg) * l * setup.cartridge;
    // The engine resolves the hit (a Shutdown or Stalled on Repeat leaves 1 DMG and no Lucky Strike) and writes the
    // text from what it resolved, so the feed, the event's flag and the summary's count cannot disagree.
    return at.hit(amount, { all: o.all, lucky, text: (struck) => `${f.name} · ${label}${struck ? " (Lucky Strike!)" : ""}` });
  };

  const instant = (fixed = 0) => {
    if (!host.live()) return;
    const counted = () => fixed || p;
    host.note({ kind: "aha", ally: aha, text: `Aha acts (SPD ${Math.round(ahaSpd)}): Aha Instant with ${counted()} Punchline${fixed ? " (fixed, an extra turn)" : ""}.`, punchline: counted() });
    if (participants.length) {
      const freed = host.dispel(members.map((m) => m.i));
      host.note({ kind: "dispel", text: `Crowd Control on Elation allies dispelled${freed.length ? ` (${freed.map((i) => allies[i].name).join(", ")})` : ""}.` });
    }
    /** DMG this Instant has dealt so far (Aeon ★ Aha's True DMG is a share of it). */
    let dealt = 0;
    if (!participants.length && !bond) {
      const at = host.attack(aha);
      if (at) {
        for (let i = 0; i < ELATION_ASSUMED.laughterHits; i++) {
          // The rest of the tries are not made (and not rolled) once nobody is left to hit.
          if (!host.live() || !host.targets()) break;
          if (host.rng() < 0.5) dealt += deal(at, aha, ELATION_ASSUMED.laughterMult, counted(), NONE, "Let There Be Laughter", { canLucky: false });
        }
        at.end();
        if (!host.live()) return;
        host.note({ kind: "laughter", ally: aha, text: "No Elation Skills to use: Aha uses \"Let There Be Laughter\"." });
      }
    }
    const order: (Member | "aha")[] = participants.filter((m) => !m.k.last);
    if (bond) { const i = order.findIndex((o) => o !== "aha" && o.k.pid > AHA.pid); order.splice(i < 0 ? order.length : i, 0, "aha"); }
    order.push(...participants.filter((m) => m.k.last));
    for (const o of order) {
      // The fight ended part-way through the Instant: the rest is not played. With nobody to hit, a Skill is not used.
      if (!host.live()) return;
      if (!host.targets()) continue;
      if (o === "aha") {
        const st = bond!.star;
        const at = host.attack(aha);
        if (!at) continue;
        host.note({ kind: "elation", ally: aha, text: "Aha: Interplay of Tragicomedy" });
        for (let i = 0; i < AHA.hits; i++) dealt += deal(at, aha, starOf(AHA.hit, st), counted(), ahaBoost, "hit");
        dealt += deal(at, aha, starOf(AHA.aoe, st), counted(), ahaBoost, "all enemies", { all: true });
        at.end({ toughness: true });
        if (!host.live()) return;
        if (!fixed) gain(starOf(AHA.punch, st), "Aha", aha);
        if (!ore && host.rng() < AHA.oreChance) { ore = true; host.note({ kind: "ore", ally: aha, text: "Aha dropped a crystal ore!" }); }
        continue;
      }
      const { k, f, i } = o;
      if (k.pearlBuff) {
        // After the squad's next attack: an extra Elation hit from each On-Field ally, when that ally next attacks.
        const pct = starOf(k.pearlBuff[Math.min(3, Math.max(1, count) - 1)], f.stars);
        host.note({ kind: "elation", ally: i, text: `${f.name}: Elation Skill` });
        host.turn(i);
        allies.forEach((a, j) => { if (!a.idle && !a.helper && a.place === "on" && (setup.base[j] ?? 0) > 0) pending.set(j, { pct, points: counted() }); });
        continue;
      }
      const at = host.attack(i);
      if (!at) continue;
      host.note({ kind: "elation", ally: i, text: `${f.name}: Elation Skill` });
      host.turn(i);
      if (k.trueShare) {
        const tier = k.byCost?.[f.cost] ?? k.byCost?.[4];
        dealt += deal(at, i, starOf(tier?.aoe ?? k.aoe, f.stars), counted(), ahaBoost, "all enemies", { all: true });
        const share = tier ? starOf(tier.trueShare, f.stars) / 100 : k.trueShare;
        // A share of what the Instant has really dealt: no modifier is applied to it a second time.
        dealt += at.hit(dealt * share, { raw: true, text: `${f.name} · True DMG (${Math.round(share * 100)}% of this Instant's DMG)` });
      } else {
        if (k.aoe) dealt += deal(at, i, starOf(k.aoe, f.stars), counted(), ahaBoost, "all enemies", { all: true });
        for (let n = 0; n < (k.hits ?? 0); n++) dealt += deal(at, i, starOf(k.hit, f.stars), counted(), ahaBoost, "hit");
      }
      at.end();
    }
    if (!host.live()) return;
    // End of the Instant: Certified Banger for participants, Punchline consumed (unless it was a fixed extra turn).
    const pts = counted();
    for (const m of participants) m.grants.push({ points: pts, left: PUNCHLINE.bangerTurns });
    host.note({ kind: "banger", text: `Certified Banger ${pts} → ${participants.map((m) => m.f.name).join(", ") || "no one"} (${PUNCHLINE.bangerTurns} turns).`, punchline: pts });
    if (fixed) return;
    host.note({ kind: "punchline", text: `${p} Punchline consumed.`, punchline: 0, mmr });
    p = 0;
    gain(count * PUNCHLINE.afterPerElation, "Elation characters");
  };

  return {
    ahaSpd,
    start() {
      for (const m of path) m.grants.push({ points: PUNCHLINE.startBanger, left: PUNCHLINE.bangerTurns });
      host.note({ kind: "punchline", text: count ? `Battle start: ${p} Punchline (${PUNCHLINE.startPerElation} per Elation character), ${PUNCHLINE.startBanger} Certified Banger each.` : "Battle start: Aha is here, with no Elation Skill to use.", ally: aha, punchline: p, mmr });
    },
    instant,
    acted(ally) {
      const m = members.find((x) => x.i === ally);
      if (!m || !host.live()) return;
      const { k, f } = m;
      gain(starOf(k.punchOnAction, f.stars), f.name, ally);
      if (k.bangerOnAction) { const have = points(m); if (have < (k.bangerCap ?? 999)) m.grants.push({ points: Math.min(k.bangerOnAction, (k.bangerCap ?? 999) - have), left: PUNCHLINE.bangerTurns }); }
      const pts = points(m);
      if (pts > 0 && k.bangerHit && host.targets()) {
        const share = k.basicGetsAha && bond ? starOf(k.basicGetsAha, f.stars) / 100 : 0;
        const at = host.attack(ally);
        if (at) { deal(at, ally, starOf(k.bangerHit, f.stars), pts, share ? { ...ahaBoost, strength: ahaBoost.strength * share, dmg: ahaBoost.dmg * share } : NONE, "Certified Banger hit"); at.end(); }
      }
      // Each grant lasts 2 of the character's own turns (Pearl's never expire).
      if (!k.bangerCap) m.grants = m.grants.map((g) => ({ ...g, left: g.left - 1 })).filter((g) => g.left > 0);
    },
    attacked(ally) {
      if (!host.live()) return;
      const due = pending.get(ally);
      if (due) {
        // The grant belongs to this attack and is spent by it. ASSUMED: when the attack left nobody to hit (it cleared
        // the wave), the extra hit is spent on nothing, like a Follow-Up ATK that comes due on such an attack.
        pending.delete(ally);
        const at = host.targets() ? host.attack(ally) : null;
        if (at) { deal(at, ally, due.pct, due.points, NONE, "Pearl's Elation Skill (next attack)"); at.end(); }
      }
      for (const m of members) {
        if (!host.live()) return;
        const { k, f } = m;
        gain(starOf(k.punchPerAllyAttack, f.stars), f.name, m.i);
        if (k.bangerPerAllyAttack) m.grants.push({ points: starOf(k.bangerPerAllyAttack, f.stars), left: PUNCHLINE.bangerTurns });
        if (k.greatBoon && points(m) > 0 && host.targets()) {
          const at = host.attack(m.i);
          if (at) { deal(at, m.i, starOf(k.greatBoon, f.stars), points(m), NONE, "Great Boon"); at.end(); }
        }
      }
    },
    ultimate(ally) {
      const m = members.find((x) => x.i === ally);
      if (!m || !host.live()) return;
      if (m.k.punchOnce && !m.once) { m.once = true; gain(starOf(m.k.punchOnce, m.f.stars), `${m.f.name} (Ultimate)`, ally); }
      if (m.k.ultAhaTurn) { host.turn(aha); instant(starOf(m.k.ultAhaTurn, m.f.stars)); }
    },
    enemyAttacked() {
      if (!host.smirk || p <= 0 || !host.live()) return;
      const cut = Math.min(p, host.smirk);
      p -= cut;
      host.note({ kind: "punchline", text: `Malevolent Smirk: −${cut} Punchline (${p})`, punchline: p, mmr });
    },
    // Repellency. The 60% is the kit table's value (in ELATION_KITS since 2.0.1). Pearl's card only says she "can use
    // Certified Banger to offset DMG"; when it applies and what it costs are ASSUMED here: it is on whenever she
    // holds any Certified Banger, for all DMG an enemy deals her, and it uses none up. The engine reads it at each
    // place an enemy damages an ally (engine.ts `repel`: an attack, a Self-Defense strike back, a burn).
    offset(ally) {
      const m = members.find((x) => x.i === ally);
      return m?.k.repellency && points(m) > 0 ? m.k.repellency : 0;
    },
  };
}
