/**
 * Enemy stats for the battle engine.
 *
 * VERIFIED (HSR Wiki, "Currency Wars: Voyage Into the Canvas/Opponent"): every rank step has an "enemy difficulty"
 * level (A0-1 = 1 … A8-20 = 89) and enemy stat boosts per plane (ATK %, HP %, SPD %). Gold and Prismatic Strategies
 * add difficulty levels (1/3; 3/9 from A7), so they move enemies up this same table.
 * ASSUMED (ENEMY_ASSUMED): enemies' base ATK and SPD by type (the wiki gives only the boosts), how a node's enemy
 * strength becomes HP, how HP is split between normal and elite enemies, and `hpExponent`: the wiki's HP boosts are
 * applied as (1 + boost)^hpExponent because this simulator's economy doesn't reproduce the real game's strength growth.
 */
import type { CwDifficulty } from "./parse";

export const ENEMY_ASSUMED = {
  /**
   * Enemy HP = node strength × the node's own countdown / 100 × this (the countdown before Showdown Impending and
   * Satisfying Brawl, which change the clock only). Tuned so a scripted player's clear rates stay where they were:
   * 0.95 until 2.0.0 (87% / 66% / 14% at A2 / A4 / A6 over 100 runs each), 1.08 since 2.0.1 read more of each kit's
   * damage (93% / 63% / 16%; A0 98%, A8 0%). The targets are a judgement, not data from the game.
   */
  hpScale: 1.08,
  hpExponent: 0.36,
  /** Base ATK as a share of a 3-cost ally's base HP, by type; and how it grows by plane. */
  atkShare: { normal: 0.14, elite: 0.22, boss: 0.32 },
  atkByPlane: [1, 1.25, 1.5],
  refHp: 1400,
  spd: { normal: 95, elite: 105, boss: 115 },
  /** HP weights within a wave. */
  weight: { normal: 1, elite: 2.5 },
  /** A fight with no countdown uses this for enemy HP. */
  openCountdown: 100,
} as const;

export interface Boost { atk: number; hp: number; spd: number }

/**
 * Where a boost `enemyBoost` gives comes from, stat by stat, so the page can tell the wiki's number from the simulator's:
 * - `listed`: the wiki's own row for this level and plane, unchanged;
 * - `corrected`: the wiki has a row for this level, but enemyBoost replaced the value (a typo or a dip, see there);
 * - `between`: no row for this level (Strategies add levels); interpolated between rows `from` and `to`;
 * - `beyond`: past the table's last row `from`, extended at its last pace;
 * - `first`: below the table's first row `to`, which is used as it is;
 * - `none`: the data pack has no table; the per-level stand-in.
 * `listed` holds the wiki's row values when there is a row for this level (`listed`/`corrected`) or the first row (`first`).
 */
export type BoostSource = "listed" | "corrected" | "between" | "beyond" | "first" | "none";
export interface BoostOrigin { source: Record<keyof Boost, BoostSource>; listed?: Boost; from?: number; to?: number }

export function boostOrigin(steps: CwDifficulty[] | undefined, level: number, plane: number, used: Boost): BoostOrigin {
  const rows = (steps ?? []).filter((d) => d.difficulty > 0 && d.planes[plane]).sort((a, b) => a.difficulty - b.difficulty);
  const all = (s: BoostSource) => ({ atk: s, hp: s, spd: s });
  if (!rows.length) return { source: all("none") };
  const raw = (d: CwDifficulty): Boost => ({ atk: d.planes[plane].atk, hp: d.planes[plane].hp, spd: d.planes[plane].spd });
  const exact = rows.find((d) => d.difficulty === level);
  if (exact) {
    const listed = raw(exact);
    const one = (k: keyof Boost): BoostSource => (Math.abs(listed[k] - used[k]) < 1e-9 ? "listed" : "corrected");
    return { source: { atk: one("atk"), hp: one("hp"), spd: one("spd") }, listed };
  }
  if (level < rows[0].difficulty) return { source: all("first"), listed: raw(rows[0]), to: rows[0].difficulty };
  const last = rows[rows.length - 1];
  if (level > last.difficulty) return { source: all("beyond"), from: last.difficulty };
  const hi = rows.findIndex((d) => d.difficulty > level);
  return { source: all("between"), from: rows[hi - 1].difficulty, to: rows[hi].difficulty };
}

/** Stat boosts (in percent) at an enemy difficulty level on a plane, interpolated between the wiki's rank steps. */
export function enemyBoost(steps: CwDifficulty[] | undefined, level: number, plane: number): Boost {
  const rows = (steps ?? []).filter((d) => d.difficulty > 0 && d.planes[plane]).map((d) => {
    const p = d.planes.map((x) => ({ ...x }));
    // The wiki has a few typos (e.g. A4-1 Plane 2 "ATK 146%"): a plane's ATK lies between its neighbours'.
    if (p[1] && p[0] && p[2] && (p[1].atk > Math.max(p[0].atk, p[2].atk) * 1.5 || p[1].atk < Math.min(p[0].atk, p[2].atk) * 0.5)) p[1].atk = (p[0].atk + p[2].atk) / 2;
    return { level: d.difficulty, ...p[plane] };
  }).sort((a, b) => a.level - b.level);
  // Every boost only rises with the level. A row that dips below the one before it is a slip on the wiki (4.7: A6-7 and A6-8 list
  // Plane 2 and 3 values below A6-6's); such a value is replaced by one between its neighbours (HP geometrically, like the table).
  for (const k of ["atk", "hp", "spd"] as const) {
    for (let i = 1; i < rows.length; i++) {
      if (rows[i][k] >= rows[i - 1][k]) continue;
      let j = i + 1;
      while (j < rows.length && rows[j][k] < rows[i - 1][k]) j++;
      const lo = rows[i - 1], hi = rows[j];
      for (let m = i; m < j; m++) {
        const f = hi ? (rows[m].level - lo.level) / (hi.level - lo.level) : 0;
        rows[m][k] = !hi ? lo[k] : k === "hp" ? (1 + lo.hp / 100) ** (1 - f) * (1 + hi.hp / 100) ** f * 100 - 100 : lo[k] + (hi[k] - lo[k]) * f;
      }
      i = j - 1;
    }
  }
  // No table in the data pack (older downloads): about what the table's first levels give per level.
  if (!rows.length) return { atk: level, hp: 4.5 * level, spd: level };
  if (level <= rows[0].level) return rows[0];
  const last = rows[rows.length - 1];
  // Past the table's last level (Strategies at the top rank, or a short table): keep growing at the table's last pace.
  if (level >= last.level) {
    const prev = rows[rows.length - 2];
    const n = level - last.level, span = prev ? last.level - prev.level : 1;
    const hpStep = prev ? ((1 + last.hp / 100) / (1 + prev.hp / 100)) ** (1 / span) : 1.045;
    return { atk: last.atk + n * (prev ? (last.atk - prev.atk) / span : 1), spd: last.spd + n * (prev ? (last.spd - prev.spd) / span : 1), hp: (1 + last.hp / 100) * hpStep ** n * 100 - 100 };
  }
  const hi = rows.findIndex((r) => r.level >= level), a = rows[hi - 1], b = rows[hi];
  const f = (level - a.level) / (b.level - a.level);
  // HP grows geometrically along the table; ATK and SPD linearly.
  return { atk: a.atk + (b.atk - a.atk) * f, spd: a.spd + (b.spd - a.spd) * f, hp: (1 + a.hp / 100) ** (1 - f) * (1 + b.hp / 100) ** f * 100 - 100 };
}
