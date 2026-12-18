import type { EnemyIn, FighterIn, Profile, simulateFight } from "../engine";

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

/** ASSUMED 2.0.1 reference. Measure a kit against three plain attackers at the same SPD.
 * Unit hits and oversized HP keep the comparison running through the countdown. The boss
 * flag selects the enemy shape only. Ultimate Instant stays off in both shapes. */
function measure(play: typeof simulateFight, profile: Profile, ref: Required<Reference> & { limit: number }): number {
  const { limit, spd, boss, enemySpd, energy } = ref;
  const ally = (name: string, p?: Profile): FighterIn => ({
    name, cost: 3, stars: 1, place: "on", hit: 1, spd, maxHp: 1e9, mit: 0, lucky: 0, luckyDmg: 0,
    profile: p, energy: p ? energy : 0,
  });
  const enemies: EnemyIn[] = boss
    ? [{ name: "boss", boss: true, hp: 1e9, atk: 1, spd: enemySpd, wave: 1, phases: 1 }]
    : [0, 1, 2].map((k) => ({ name: `e${k}`, hp: 1e9, atk: 1, spd: enemySpd, wave: 1 }));
  // Flat removes spread and Lucky Strike. Target picks still use the same private sequence on every miss.
  let s = 1;
  const rng = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const out = play({ allies: [ally("subject", profile), ally("p1"), ally("p2"), ally("p3")], enemies, limit, reviveCost: 0, boss: false, flat: true }, rng);
  const plain = (out.dealt[1] + out.dealt[2] + out.dealt[3]) / 3;
  return plain > 0 ? Math.max(0.25, out.dealt[0] / plain) : 1;
}

export function createKitSizeCache(play: typeof simulateFight) {
  const factors = new Map<string, number>();

  function profileFactor(profile: Profile | undefined, ctx: Reference): number {
    if (!profile || !Object.keys(profile).length) return 1;
    // ASSUMED existing defaults for a missing countdown, enemy SPD and extra Energy.
    // Even a fractional change can cross a turn or Ultimate boundary. Key exactly what we play.
    const ref = {
      limit: ctx.limit ?? 200, spd: ctx.spd, boss: ctx.boss,
      enemySpd: ctx.enemySpd ?? 100, energy: ctx.energy ?? 0,
    };
    const key = JSON.stringify([profile, ref]);
    const hit = factors.get(key);
    if (hit !== undefined) return hit;
    const factor = measure(play, profile, ref);
    // Deterministic FIFO. Reads leave the insertion order alone.
    if (factors.size === KIT_SIZE_CAPACITY) factors.delete(factors.keys().next().value!);
    factors.set(key, factor);
    return factor;
  }

  return { profileFactor, reset: () => factors.clear(), size: () => factors.size };
}
