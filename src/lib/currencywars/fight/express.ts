/** Combat inputs only. No run, countdown, or prediction of how many turns fit. */
export interface ExpressSetup {
  express: number;
  consumed: number;
  expressMult?: number;
  enh: { fuel: number; rail: number; spd: number };
}

// ASSUMED conversion retained from TSR_ASSUMED. Each 100% of base DMG takes
// this share of each eligible character's ordinary hit, once per collision
// per living enemy. The old safety cap now bounds one collision's share per
// target. A fight-wide cap would silently turn later real attacks into blanks.
export const EXPRESS_ASSUMED = { expressPer100: 0.01, expressCap: 1.5 } as const;

/** VERIFIED Store levels and enhancements. Whistles are indices of eligible
 * fighters. ASSUMED as before, a Whistle without a train uses Warp's 250%. */
export function resolveExpress(t: ExpressSetup, whistles: number[]) {
  const { express: level, consumed, enh, expressMult = 1 } = t;
  if (!level && !whistles.length) return null;
  const spd = level >= 2 ? (level >= 4 ? 999 : 300) + 200 * enh.spd : 0;
  const mult = level >= 4 ? 5000 + 5 * consumed : level === 3 ? 400 + 2.5 * consumed : level === 2 ? 250 + 2.5 * consumed : 250;
  const share = Math.min(EXPRESS_ASSUMED.expressCap, helperShare(mult * expressMult));
  return { level, consumed, spd, mult, expressMult, share, enh: { ...enh }, whistles,
    railCap: 2 * (enh.rail + whistles.length), fuel: 5 * enh.fuel };
}

export type Express = NonNullable<ReturnType<typeof resolveExpress>>;
export const LIGHT_RAIL = 0.30;

/** ASSUMED as in 2.0.1, Robot and Quintet use the same 1% per 100%
 * conversion. Robot uses ordinary hits, Quintet uses offensive Strength.
 * Each target gets that share once per action. */
export function helperShare(mult: number): number {
  return mult / 100 * EXPRESS_ASSUMED.expressPer100;
}
