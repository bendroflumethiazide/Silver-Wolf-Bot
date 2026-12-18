/**
 * The battle clock: one forward-only measure of a fight's Action Value.
 *
 * Action Value left = limit − elapsed − recorded penalties, never below zero. The engine's stop condition, Ultimate
 * Instant, the final Action Value, the settlement after the fight and the battle viewer all read it from here.
 *
 * A fight without a limit (Reward nodes) has no countdown: nothing is left to count, penalties are recorded as waived,
 * and the fight stops at the engine's open horizon instead.
 */

export type PenaltyCause = "fall" | "Time Assassin" | "Caught in Recollection";

export interface Penalty {
  /** Action Value at which it was recorded. */
  t: number;
  cause: PenaltyCause;
  /** Action Value taken off the countdown. */
  amount: number;
  /** Fight-local id of the actor who fell or who caused it. */
  actor?: string;
  /** Action Value that was not charged, and why: the character's kit (Blade), or a fight with no countdown. */
  waived?: number;
  reason?: "kit" | "no countdown";
}

/** A node's countdown: the node's own Action Value, what the active affixes add to it, and what the fight is given. */
export interface Countdown { base: number; affix: number; limit: number }

/** The formula, with its sign: negative when `elapsed` is past the end of the countdown. */
const left = (limit: number, elapsed: number, penalties: number) => limit - penalties - elapsed;

/** Action Value left on the countdown; `null` when the fight has none. */
export function remainingAv(limit: number | null, elapsed: number, penalties: number): number | null {
  return limit === null ? null : Math.max(0, left(limit, elapsed, penalties));
}

export interface Clock {
  readonly limit: number | null;
  /** Action Value elapsed. It never decreases. */
  readonly now: number;
  /** Action Value taken off the countdown so far. */
  readonly penalty: number;
  /** True once a penalty has used up the countdown: the fight stops where it is. */
  readonly spent: boolean;
  readonly records: readonly Penalty[];
  remaining(): number | null;
  /** Would something due at `at` come after the countdown (or the open horizon) has run out? The very moment it runs out is still in time. */
  late(at: number): boolean;
  /** Move forward to `at`. An earlier moment leaves the clock where it is. */
  reach(at: number): number;
  /** Nothing else is due in time: move to the moment the countdown runs out (never backwards). */
  runOut(): number;
  penalize(cause: PenaltyCause, amount: number, actor?: string): Penalty;
  waive(cause: PenaltyCause, amount: number, actor: string | undefined, reason: "kit"): Penalty;
}

/** `openEnd`: where a fight without a limit stops. */
export function createClock(limit: number | null, openEnd: number): Clock {
  let now = 0, taken = 0, spent = false;
  const records: Penalty[] = [];
  const reach = (at: number) => { if (at > now) now = at; return now; };
  const note = (p: Penalty) => { records.push(p); return p; };
  return {
    limit, records,
    get now() { return now; },
    get penalty() { return taken; },
    get spent() { return spent; },
    remaining: () => remainingAv(limit, now, taken),
    late: (at) => (limit === null ? at > openEnd : left(limit, at, taken) < 0),
    reach,
    runOut: () => reach(limit === null ? openEnd : limit - taken),
    penalize(cause, amount, actor) {
      // No countdown: there is nothing to take the penalty from.
      if (limit === null) return note({ t: now, cause, amount: 0, actor, waived: amount, reason: "no countdown" });
      taken += amount;
      if (amount > 0 && left(limit, now, taken) <= 0) spent = true;
      return note({ t: now, cause, amount, actor });
    },
    waive: (cause, amount, actor, reason) => note({ t: now, cause, amount: 0, actor, waived: amount, reason }),
  };
}
