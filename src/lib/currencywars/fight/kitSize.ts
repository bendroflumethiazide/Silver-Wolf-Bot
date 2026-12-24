import type { EnemyIn, FighterIn, Profile, simulateFight } from "../engine";
import { GENERIC_ENERGY } from "./energy";
import { measuredSummon } from "./summons";

/** ASSUMED capacity. Room for about 100 characters in both positions at four stars plus
 * variations on the active board, while bounding retained profile strings across runs. */
export const KIT_SIZE_CAPACITY = 1024;

interface Reference {
  limit: number | null;
  spd: number;
  boss: boolean;
  enemySpd?: number;
  energy?: number;
}

type Board = Required<Reference> & { limit: number };
interface Estimate {
  /** Expected Ultimates per reference countdown. */
  casts: number;
  /** Damage relative to a plain attacker over the same countdown. */
  factor: number;
}

/** ASSUMED 2.0.1 reference. Measure a kit against three plain attackers at the same SPD.
 * Unit hits and oversized HP keep the comparison running through the countdown. The boss
 * flag selects the enemy shape only. Ultimate Instant stays off in both shapes.
 *
 * Defect 2: a kit is the character and the summons whose damage the page lists. They are measured together, once:
 * the subject's part is what the character and those summons deal (the fight fields the summons from the profile,
 * after the four allies). A summon on the ASSUMED helper share, and one that deals a healing tally, is not part of
 * the measured kit: neither is sized from the kit's Strength-based hit, so it is left out of the reference fight. */
export function referenceSample(play: typeof simulateFight, whole: Profile, ref: Board): Estimate {
  const { limit, spd, boss, enemySpd, energy } = ref;
  const kept = whole.summons?.filter(measuredSummon);
  // A kit is sized without its team effects (fight/teamEffects.ts; `profileFactor` takes them out before it gets here):
  // they are what the kit adds for the squad on top of the character's own Strength-based damage, the owner's
  // included, as the squad stat they replace was. Measured with them, an enemy debuff would make its owner's own hits
  // smaller by exactly what it adds to them.
  const profile: Profile = whole.summons ? { ...whole, summons: kept } : whole;
  // `summons.hp`: the reference Max HP is the subject's own, so a summon's hit sized from Max HP is measured as the
  // page lists it (the oversized HP of the reference fight is no HP Amplification).
  const ally = (name: string, p?: Profile): FighterIn => ({
    name, cost: 3, stars: 1, place: "on", hit: 1, spd, maxHp: 1e9, mit: 0, lucky: 0, luckyDmg: 0,
    profile: p, energy: p ? energy : 0, ...(p?.summons?.length && { summons: { base: 0, mult: 1, hp: 1e9 } }),
  });
  const enemies: EnemyIn[] = boss
    ? [{ name: "boss", boss: true, hp: 1e9, atk: 1, spd: enemySpd, wave: 1, phases: 1 }]
    : [0, 1, 2].map((k) => ({ name: `e${k}`, hp: 1e9, atk: 1, spd: enemySpd, wave: 1 }));
  // Flat removes spread and Lucky Strike. Target picks still use the same private sequence on every miss.
  let s = 1;
  const rng = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const out = play({ allies: [ally("subject", profile), ally("p1"), ally("p2"), ally("p3")], enemies, limit, reviveCost: 0, boss: false, flat: true }, rng);
  const plain = (out.dealt[1] + out.dealt[2] + out.dealt[3]) / 3;
  // Everything after the four allies is a summon of the subject (the plain attackers have none).
  const subject = out.dealt[0] + out.dealt.slice(4).reduce((n, x) => n + x, 0);
  return { casts: out.ultimates, factor: plain > 0 ? Math.max(0.25, subject / plain) : 1 };
}

/** ASSUMED. Price a fractional Ultimate at the difference between two actual kit outputs.
 * Between neighbouring opening budgets L and H, the expected casts per countdown are
 * casts(L) + (casts(H) - casts(L)) * (energy - L) / (H - L). Apply the same weights to
 * the whole output, including any summon or Counter the extra cast sets off. This also
 * works when the number is unchanged but the cast came earlier. The engine supplies
 * both samples, so listed gains, including zero, the cap and the pre-action check apply.
 *
 * One incoming hit is the smallest generic Energy increment. Use it as the interval,
 * retaining exact zero bonus. For turn order interpolate both speeds over ten SPD
 * points (a tenth of base speed, the gap between normal and Elite enemies). Otherwise
 * a tiny speed change can put that hit on the other side of the Ultimate check.
 * Only the estimate is fractional. No played fighter receives the sampled stats. */
const SPD_STEP = 10;
function interpolate(x: number, step: number, sample: (at: number) => Estimate): Estimate {
  const lower = Math.floor(x / step) * step;
  const a = sample(lower);
  if (x === lower) return a;
  const b = sample(lower + step);
  const weight = (x - lower) / step;
  return {
    casts: a.casts + (b.casts - a.casts) * weight,
    factor: a.factor + (b.factor - a.factor) * weight,
  };
}

export function estimateKit(play: typeof simulateFight, profile: Profile, ref: Board): Estimate {
  // Adding fractional bonuses can put an exact grid point a few ulps either side
  // of the boundary. Snap only that noise, leaving the cache key and played SPD alone.
  const points = ref.spd * 100;
  const nearest = Math.round(points / SPD_STEP) * SPD_STEP;
  const onGrid = Math.abs(points - nearest) <= 2 * Number.EPSILON * Math.max(SPD_STEP, Math.abs(points));
  return interpolate(onGrid ? nearest : points, SPD_STEP, (bonus) =>
    interpolate(ref.enemySpd, SPD_STEP, (enemySpd) => {
      const sample = (energy: number) => referenceSample(play, profile, { ...ref, spd: bonus / 100, enemySpd, energy });
      return profile.ult ? interpolate(ref.energy, GENERIC_ENERGY.perHitTaken.value, sample) : sample(ref.energy);
    }));
}

// Use the same exclusions, normalization and FIFO when comparing estimators.
export function createKitSizeCache(play: typeof simulateFight, estimate = estimateKit) {
  const factors = new Map<string, number>();

  function profileFactor(whole: Profile | undefined, ctx: Reference): number {
    if (!whole) return 1;
    // Sized without its team effects: a profile that holds nothing else is a plain attacker.
    const profile: Profile = { ...whole };
    delete profile.effects;
    // A record of the squad's damage (fight/damageAbilities.ts) is not sized from the kit's own hit: measured with it,
    // the three plain attackers' damage would count as the subject's. Without it the True DMG it feeds deals nothing here.
    delete profile.record;
    if (!Object.keys(profile).length) return 1;
    // ASSUMED existing defaults for a missing countdown, enemy SPD and extra Energy.
    // Cache the weighted result under the exact request, never under a neighbouring sample.
    const ref = {
      limit: ctx.limit ?? 200, spd: ctx.spd, boss: ctx.boss,
      enemySpd: ctx.enemySpd ?? 100, energy: ctx.energy ?? 0,
    };
    const key = JSON.stringify([profile, ref]);
    const hit = factors.get(key);
    if (hit !== undefined) return hit;
    const { factor } = estimate(play, profile, ref);
    // Deterministic FIFO. Reads leave the insertion order alone.
    if (factors.size === KIT_SIZE_CAPACITY) factors.delete(factors.keys().next().value!);
    factors.set(key, factor);
    return factor;
  }

  return { profileFactor, reset: () => factors.clear(), size: () => factors.size };
}
