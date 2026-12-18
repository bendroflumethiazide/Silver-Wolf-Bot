/**
 * The record of a Currency Wars fight for the battle viewer: units, events in Action Value (AV) order and turns.
 * The battle engine (engine.ts) writes it as the fight happens; the helpers here read it back at any moment.
 */
import { remainingAv, type PenaltyCause } from "./fight/clock";

export interface TlUnit {
  id: string;
  name: string;
  side: "ally" | "enemy";
  maxHp: number;
  /** Emergency Hemostasis starts below maximum even in an unopened wave. */
  initialHp?: number;
  cost?: number;
  stars?: number;
  place?: "on" | "off";
  idle?: boolean;
  boss?: boolean;
  elite?: boolean;
  phases?: number;
  wave?: number;
  /**
   * A Bond summon or helper (Crimson Thorns, Astral Express, Aha…): acts on its own SPD, isn't targeted. (2.0.1 also wrote `scripted` on Aha; nothing reads it.)
   * Since 3.0 stage 2 a kit's own summon or memosprite also names its `owner` (that unit's id) and its `kind`.
   */
  summon?: { emoji: string; bond: string; spd: number; note?: string; once?: string; owner?: string; kind?: "memosprite" | "summon" };
}
export type TlKind = "squadDamage" | "collision" | "rail" | "quintet" | "hit" | "fall" | "revive" | "kill" | "phase" | "wave" | "ultimate" | "end" | "aha" | "elation" | "punchline" | "banger" | "dispel" | "laughter" | "ore" | "boon" | "mmr" | "heal" | "shield" | "break" | "counter" | "summon" | "resource" | "dismiss";
/**
 * `av`: Action Value this event takes off the countdown (a killing blow's penalty, a Time Assassin's hit).
 *
 * Since 3.0 the engine also writes (a fight saved by 2.0.1 has none of these, and every helper here reads both):
 * - `seq`: the event's place in the fight, strictly increasing. Events are stored in this order; `t` never decreases.
 * - `effect`, `attack`: on damage, the effect that dealt it and the use of a move it belongs to (fight/effects.ts).
 *   Every damage event then names its actor in `from`, the owner of that effect: a burn names the enemy that set it,
 *   and an HP cost names the character who paid it (`from` and `to` are the same). 2.0.1 left both without one.
 * - `cause`, `waived`: on a penalty, what it was for and the Action Value that was not charged (fight/clock.ts).
 * - Elation events are written by the fight as they happen (2.0.1 copied them in from a forecast). `punchline` is the
 *   squad's Punchline after the event (the Punchline counted, on an "aha" or "banger" event); `mmr` is Silver Wolf
 *   LV.999's Hidden MMR after it; `from` names who gained, used an Elation Skill or acted.
 *
 * Since 3.0 stage 2: a "counter" event opens every Counter. `from` is the character, `to` the enemy it aims at (the
 * attacker; another enemy only when the page gives a fallback), `effect` and `attack` are the Counter's own, `answers`
 * is the id of the enemy attack that completed the count and `stacks` the attacks counted. A fight saved earlier has
 * none; its Counters are only their hits.
 *
 * Also since stage 2, for a kit's summons and memosprites (fight/summons.ts):
 * - "summon": `from` (the owner) brings `to` (the summon's unit) into the fight. A Caught in Recollection penalty for
 *   a memosprite follows it as a "boon" event with `cause` and `av`, naming the memosprite in `to`.
 * - "resource": points of a resource a kit counts ("Memoria"). `from` is who caused it, `to` who holds it, `amount`
 *   the change (negative when the points are used up) and `stacks` the points held afterwards.
 * - "dismiss": `to` (a summon's unit) disappears because `from` (its owner) was knocked down. It takes no turn and
 *   deals nothing after it.
 */
export interface TlEvent {
  /** A collision records Fuel earned and the Whistle wearer, if any. Stack grants follow the attack. */
  fuel?: number; wearer?: string; stacks?: number;
  /** A "counter" event: the id of the enemy attack it answers. */
  answers?: number;
  t: number; kind: TlKind; from?: string; to?: string; amount?: number; text?: string; lucky?: boolean; punchline?: number; mmr?: number; av?: number; seq?: number; effect?: string; attack?: number; cause?: PenaltyCause; waived?: number }
export interface Timeline {
  effects?: readonly { id: string; path: string }[];
  units: TlUnit[];
  events: TlEvent[];
  /** AV when the fight ends. */
  end: number;
  /** AV limit (null for Reward nodes, which have none). */
  limit: number | null;
  won: boolean;
  kills: number;
  /** Every turn taken (who acted, at what AV), for the turn-order bar. */
  turns?: { t: number; id: string }[];
}

/** One event per played attack, independent of the number of targets it hit. */
export function expressSummary(tl: Pick<Timeline, "events">) {
  let collisions = 0, fuel = 0, rail = 0;
  for (const e of tl.events) {
    if (e.kind === "collision") { collisions++; fuel += e.fuel ?? 0; }
    if (e.kind === "rail") rail = e.stacks ?? rail;
  }
  return { collisions, fuel, rail };
}

/** HP of every unit at AV time `t`. */
export function hpAt(tl: Timeline, t: number): Map<string, number> {
  const hp = new Map(tl.units.map((u) => [u.id, u.initialHp ?? u.maxHp]));
  for (const e of tl.events) {
    if (e.t > t) break;
    if (!e.to) continue;
    if (e.kind === "hit") hp.set(e.to, Math.max(0, (hp.get(e.to) ?? 0) - (e.amount ?? 0)));
    else if (e.kind === "fall" || e.kind === "kill") hp.set(e.to, 0);
    else if (e.kind === "revive") hp.set(e.to, e.amount ?? 0);
    else if (e.kind === "heal") hp.set(e.to, Math.min(tl.units.find((u) => u.id === e.to)?.maxHp ?? Infinity, (hp.get(e.to) ?? 0) + (e.amount ?? 0)));
  }
  return hp;
}

/** Action Value taken off the countdown by AV time `t` (killing blows, Time Assassins, Caught in Recollection). */
export function penaltyAt(tl: Pick<Timeline, "events">, t: number): number {
  let n = 0;
  for (const e of tl.events) if (e.t <= t) n += e.av ?? 0;
  return n;
}

/**
 * Action Value left on the countdown at AV time `t`, or null when the fight has none: the battle clock's own sum
 * (fight/clock.ts), read back from the record. At `tl.end` it is the fight's final Action Value.
 * A fight saved by 2.0.1 reads the same way; it never recorded Caught in Recollection, so that penalty isn't in it.
 */
export function avLeftAt(tl: Pick<Timeline, "events" | "limit">, t: number): number | null {
  return remainingAv(tl.limit, t, penaltyAt(tl, t));
}

/** Turns from the timeline (older saved fights have none recorded: rebuild them from hits). */
export function turnsOf(tl: Timeline): { t: number; id: string }[] {
  if (tl.turns?.length) return tl.turns;
  const seen = new Set<string>();
  return tl.events.filter((e) => e.kind === "hit" && e.from && !seen.has(`${e.from}@${e.t}`) && seen.add(`${e.from}@${e.t}`)).map((e) => ({ t: e.t, id: e.from! }));
}

/** Who acts next from AV `t`: the current actor (if one just acted) and the upcoming turns. */
export function turnOrder(tl: Timeline, t: number, count = 8): { current: { t: number; id: string } | null; next: { t: number; id: string; av: number }[] } {
  const all = turnsOf(tl);
  const hp = hpAt(tl, t);
  const current = [...all].reverse().find((x) => x.t <= t && x.t > t - 6) ?? null;
  const next = all.filter((x) => x.t > t && x.t <= tl.end && (hp.get(x.id) ?? 1) > 0).slice(0, count).map((x) => ({ ...x, av: Math.max(0, Math.round(x.t - t)) }));
  return { current, next };
}

/** What Elation did in a fight, read back from the events that were played. Nothing in it is an estimate. */
export interface ElationSummary {
  /** Aha's SPD in the fight. */
  ahaSpd: number;
  /** Aha Instants that started (Aha's own turns and extra turns). */
  instants: number;
  punchlineStart: number;
  punchlinePeak: number;
  /** Elation hits that were Lucky Strikes. */
  luckyStrikes: number;
  /** Characters who used an Elation Skill, in the order they first did. */
  participants: string[];
  /** Aha dropped a crystal ore (at most one per fight). */
  ore: boolean;
  /** Hidden MMR when the fight ended, if anyone has it. */
  hiddenMmr?: number;
  /** Elation DMG dealt to enemies, and its share of all the DMG the squad dealt to them. */
  damage: number;
  share: number;
}

/**
 * The Elation summary of a fight, worked out from its events alone (and the effect list, which says which hits were
 * Elation DMG). Null for a fight with no Elation. Settlement and the battle report read this, not a forecast.
 */
export function elationSummary(tl: { units: TlUnit[]; events: TlEvent[]; effects?: readonly { id: string; path: string }[] }): ElationSummary | null {
  const start = tl.events.find((e) => e.kind === "punchline" || e.kind === "aha" || e.kind === "elation");
  if (!start) return null;
  const unit = new Map(tl.units.map((u) => [u.id, u]));
  const elation = new Set((tl.effects ?? []).filter((x) => x.path === "elation").map((x) => x.id));
  const out: ElationSummary = { ahaSpd: 0, instants: 0, punchlineStart: start.kind === "punchline" ? start.punchline ?? 0 : 0, punchlinePeak: 0, luckyStrikes: 0, participants: [], ore: false, damage: 0, share: 0 };
  let squad = 0;
  for (const e of tl.events) {
    const from = e.from ? unit.get(e.from) : undefined;
    if (e.mmr !== undefined) out.hiddenMmr = e.mmr;
    if (e.kind === "punchline") out.punchlinePeak = Math.max(out.punchlinePeak, e.punchline ?? 0);
    else if (e.kind === "aha") { out.instants++; if (from?.summon) out.ahaSpd = from.summon.spd; }
    else if (e.kind === "ore") out.ore = true;
    else if (e.kind === "elation" && from && !from.summon && !out.participants.includes(from.name)) out.participants.push(from.name);
    else if (e.kind === "hit" && from?.side === "ally" && e.to && unit.get(e.to)?.side === "enemy") {
      squad += e.amount ?? 0;
      if (e.effect !== undefined && elation.has(e.effect)) { out.damage += e.amount ?? 0; if (e.lucky) out.luckyStrikes++; }
    }
  }
  if (!out.ahaSpd && start.from) out.ahaSpd = unit.get(start.from)?.summon?.spd ?? 0;
  out.share = squad > 0 ? out.damage / squad : 0;
  return out;
}
