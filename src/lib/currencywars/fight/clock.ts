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

/**
 * The last cycle of a countdown, in Action Value. A 4.7 recording shows the marker go from "1 cycle left, 5" to
 * "0 cycles left, 96" (youtube.com/watch?v=g2SUML849uw, 16:12 to 16:38), and the wiki calls 100 Action Value "1 Cycle"
 * (Ultimate Instant). The length of 100 is read from those two; it is not a number this simulator chose.
 */
export const CYCLE_AV = 100;

/** What the game's marker in the action order shows: the cycles left after this one, and the Action Value left in this one. */
export interface CycleMark { cycle: number; av: number }

/**
 * The cycle marker for the Action Value left on a countdown, or null for a fight with none (Reward nodes).
 *
 * The wiki's Action Value for a node is its whole countdown. Its last 100 are the final cycle (shown as cycle 0) and
 * whatever is above 100 is the first (shown as cycle 1): more than 100 left reads "1" and the excess, otherwise "0" and
 * what is left. Seen in the recording: 180 starts at 1 and 80, 150 at 1 and 50, 125 at 1 and 25.
 *
 * ASSUMED, because the recording does not show them: a countdown that starts at 100 or less (Third Plane nodes, 100)
 * is in cycle 0 from the start, and anything above 200 left (only a fight saved before stage 2, whose countdown was
 * twice the table's) still reads cycle 1, with an excess above 100.
 *
 * It is read from the Action Value left, so penalties move it exactly as elapsed time does; it never looks at either
 * on its own.
 */
export function cycleMark(remaining: number | null): CycleMark | null {
  if (remaining === null) return null;
  const left = Math.max(0, remaining);
  return left > CYCLE_AV ? { cycle: 1, av: left - CYCLE_AV } : { cycle: 0, av: left };
}

/** A whole countdown's cycles in words, before the fight: "cycle 1: 80, then cycle 0: 100", or "cycle 0: 100" when there is only one. */
export function cycleText(limit: number): string {
  const mark = cycleMark(limit)!;
  return mark.cycle ? `cycle ${mark.cycle}: ${mark.av}, then cycle 0: ${CYCLE_AV}` : `cycle 0: ${mark.av}`;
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
