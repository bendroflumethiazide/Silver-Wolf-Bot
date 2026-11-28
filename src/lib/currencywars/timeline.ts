/**
 * The record of a Currency Wars fight for the battle viewer: units, events in Action Value (AV) order and turns.
 * The battle engine (engine.ts) writes it as the fight happens; the helpers here read it back at any moment.
 */

export interface TlUnit {
  id: string;
  name: string;
  side: "ally" | "enemy";
  maxHp: number;
  cost?: number;
  stars?: number;
  place?: "on" | "off";
  idle?: boolean;
  boss?: boolean;
  elite?: boolean;
  phases?: number;
  wave?: number;
  /** A Bond summon or helper (Crimson Thorns, Astral Express…): acts on its own SPD, isn't targeted. */
  summon?: { emoji: string; bond: string; spd: number; note?: string; scripted?: boolean };
}
export type TlKind = "hit" | "fall" | "revive" | "kill" | "phase" | "wave" | "ultimate" | "end" | "aha" | "elation" | "punchline" | "banger" | "dispel" | "laughter" | "ore" | "boon" | "mmr" | "heal" | "shield" | "break";
/** `av`: Action Value this event takes off the countdown (a killing blow's penalty, a Time Assassin's hit). */
export interface TlEvent { t: number; kind: TlKind; from?: string; to?: string; amount?: number; text?: string; lucky?: boolean; punchline?: number; av?: number }
export interface Timeline {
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

/** HP of every unit at AV time `t`. */
export function hpAt(tl: Timeline, t: number): Map<string, number> {
  const hp = new Map(tl.units.map((u) => [u.id, u.maxHp]));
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
