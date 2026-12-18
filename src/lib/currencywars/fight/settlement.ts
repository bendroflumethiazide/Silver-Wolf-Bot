import { elationSummary, expressSummary, type Timeline } from "../timeline";
import { remainingAv } from "./clock";

type RecordOfFight = Pick<Timeline, "events" | "units" | "limit" | "effects">;

/** Read only what was played, including the final event but no later entries. No run state or RNG. */
export function settleFight(record: RecordOfFight) {
  const stop = record.events.findIndex((e) => e.kind === "end");
  const events = stop < 0 ? record.events : record.events.slice(0, stop + 1);
  const end = events.at(-1)?.t ?? 0;
  const enemies = record.units.filter((u) => u.side === "enemy");
  const living = new Set(enemies.map((u) => u.id));
  const allies = record.units.filter((u) => u.side === "ally");
  const index = new Map(allies.map((u, i) => [u.id, i]));
  const dealt = allies.map(() => 0);
  const total = enemies.reduce((n, e) => n + e.maxHp, 0);
  let removed = enemies.reduce((n, e) => n + (e.maxHp - (e.initialHp ?? e.maxHp)), 0);
  let falls = 0, penalty = 0, squadHpHits = 0, ultimates = 0, breaks = 0;
  for (const e of events) {
    penalty += e.av ?? 0;
    if (e.kind === "fall") falls++;
    if (e.kind === "squadDamage") squadHpHits += e.amount ?? 0;
    if (e.kind === "ultimate" && e.from) ultimates++; // Ultimate Instant has no actor.
    if (e.kind === "break") breaks++;
    if (!e.to || !living.has(e.to)) continue;
    if (e.kind === "kill") living.delete(e.to);
    if (e.kind === "heal") removed -= e.amount ?? 0;
    if (e.kind === "hit") {
      removed += e.amount ?? 0;
      const i = e.from && index.get(e.from);
      if (typeof i === "number") dealt[i] += e.amount ?? 0;
    }
  }
  const won = living.size === 0;
  const played = { ...record, events };
  return {
    won, kills: enemies.length - living.size, falls, penalty, end, avLeft: remainingAv(record.limit, end, penalty),
    // ASSUMED existing progress cap for a loss. The run applies its HP-loss bands separately.
    cleared: won ? 1 : Math.max(0, Math.min(0.99, removed / (total || 1))),
    squadHpHits, dealt, ultimates, breaks, elation: elationSummary(played), express: expressSummary(played),
  };
}

export type FightFacts = ReturnType<typeof settleFight>;

/** One settlement entry per source. HP and inventory are actual changes, including caps and conversions. */
export interface Payment {
  source: string;
  gold?: number;
  hp?: number;
  xp?: number;
  tp?: number;
  items?: string[];
  consumed?: string[];
  characters?: { name: string; count: number }[];
  equipped?: { name: string; count: number }[];
  /** Sequence of the kill, collision or ore drop that earned this payment. */
  event?: number;
}
