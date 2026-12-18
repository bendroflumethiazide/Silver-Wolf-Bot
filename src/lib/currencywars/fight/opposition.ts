/** Countdown and enemy construction from the resolved parameters of one node. */
import { AFFIX_ASSUMED, affixStats } from "../affixes";
import { ENEMY_ASSUMED, type Boost } from "../enemies";
import { ENGINE_ASSUMED, type EnemyIn } from "../engine";
import type { CwOpponent } from "../parse";
import type { Countdown } from "./clock";

export type NodeKind = "Reward" | "Strategy" | "Combat" | "Supply" | "Encounter" | "Boss";

/**
 * A node's countdown in its parts: the node's own Action Value (`base`), what the active affixes add or take
 * (`affix`), and what the fight is given (`limit`). Null for Reward nodes, which have none.
 * The affixes change the clock only: enemy HP is sized from `base` (buildOpposition).
 *
 * `base` is the wiki's Action Value for the node, taken whole: it is the entire countdown, not one of two cycles
 * (RULES.actionValue in run.ts has the evidence; until stage 2 this function doubled it). Each affix is applied once,
 * to the whole countdown.
 */
export function countdown(kind: NodeKind, actionValue: readonly number[] | undefined, active: readonly string[]): Countdown | null {
  if (kind === "Reward") return null;
  // 150 when a plane has no row: a fallback 2.0.1 chose (ASSUMED), equal to the First Plane's own value. Every plane has a row.
  const base = actionValue?.[kind === "Boss" ? 1 : 0] ?? 150;
  // Showdown Impending: Boss −30, Encounter +20. Satisfying Brawl: Combat −30, Boss +20.
  const affix = (active.includes("Showdown Impending") ? (kind === "Boss" ? -30 : kind === "Encounter" ? 20 : 0) : 0) + (active.includes("Satisfying Brawl") ? (kind === "Boss" ? 20 : kind === "Combat" || kind === "Strategy" ? -30 : 0) : 0);
  // The floor of 50 is 2.0.1's own (ASSUMED); the shortest countdown the table and the affixes give is 100 − 30 = 70.
  return { base, affix, limit: Math.max(50, base + affix) };
}

export interface OppositionContext {
  kind: NodeKind;
  plane: number;
  /** The node's countdown in its parts (null = none). The fight runs on `limit`; enemy HP is sized from `base`. */
  countdown: Countdown | null;
  boost: Boost;
  active: string[];
  siphoned: number;
  frenzied: boolean;
  companion: number;
  weakened: number;
  strength: number;
  trotterMult: number;
  gmHp?: number;
  opponent?: CwOpponent;
  hardEncounter: boolean;
  lastCombat: boolean;
}

type EnemyType = "normal" | "elite" | "boss";

function modifiers(ctx: OppositionContext, type: EnemyType) {
  return affixStats(ctx.active, ctx.siphoned, { type, plane: ctx.plane, bossNode: ctx.kind === "Boss", frenzied: ctx.frenzied });
}

/** Shared by the reference fight for kit size and the enemies that will actually fight. */
export function enemySpeed(ctx: OppositionContext, type: EnemyType): number {
  const { boost, companion, weakened } = ctx;
  return ENEMY_ASSUMED.spd[type] * (1 + boost.spd / 100) * (companion < 1 ? companion : 1) * modifiers(ctx, type).spd * (1 - weakened);
}

/** Enemy names consume the fight's RNG before the Time Assassin roll. */
export function buildOpposition(ctx: OppositionContext, rng: () => number, enemyMult = 1) {
  const { kind, plane, active, boost, companion, lastCombat, opponent: oppData } = ctx;
  const boss = kind === "Boss";
  const mods = (type: EnemyType) => modifiers(ctx, type);
  const enemySpd = (type: EnemyType) => enemySpeed(ctx, type);
  // Cracking Chip: a Weakened node's enemies have less Max HP, DMG and SPD.
  const weak = 1 - ctx.weakened;
  // Enemies: the node's strength becomes HP over the node's own countdown; ATK and SPD rise with the difficulty level (enemies.ts).
  // The base, not the limit: Showdown Impending and Satisfying Brawl change how long the squad has, never how much HP there is to remove.
  const strength = ctx.strength * ctx.trotterMult * enemyMult;
  const totalHp = strength * ((ctx.countdown?.base ?? ENEMY_ASSUMED.openCountdown) / 100) * ENEMY_ASSUMED.hpScale * ENGINE_ASSUMED.dmgScale * weak * ((ctx.gmHp ?? 100) / 100);
  const atk = (t: EnemyType) => ENEMY_ASSUMED.refHp * ENEMY_ASSUMED.atkShare[t] * ENEMY_ASSUMED.atkByPlane[plane] * (1 + boost.atk / 100) * (kind === "Reward" ? 0.3 : 1) * (kind === "Encounter" && ctx.hardEncounter ? 1.2 : 1) * (companion < 1 ? companion : 1) * mods(t).dmg * weak;
  let enemies: EnemyIn[];
  let enemyNames: string[];
  if (boss) {
    const name = oppData?.bosses.join(" + ") ?? "Boss";
    enemyNames = oppData ? [name] : [];
    enemies = [{ name, boss: true, hp: totalHp * mods("boss").hp, atk: atk("boss"), spd: enemySpd("boss"), wave: 1, phases: plane === 2 ? 3 : 2 }];
  } else {
    const count = kind === "Reward" ? 4 : 5 + (lastCombat ? 1 : 0);
    const list = Array.from({ length: count }, (_, k) => {
      const elite = lastCombat && k >= 4;
      const names = elite ? oppData?.elites : oppData?.normals;
      return { name: names?.length ? names[Math.floor(rng() * names.length)] : kind === "Reward" ? "Independent Venture" : "Enemy", elite };
    });
    const waves = 2, perWave = Math.ceil(list.filter((e) => !e.elite).length / waves);
    const weights = list.map((e) => (e.elite ? ENEMY_ASSUMED.weight.elite : ENEMY_ASSUMED.weight.normal));
    const sum = weights.reduce((a, b) => a + b, 0);
    let normals = 0;
    enemies = list.map((e, k) => ({ name: e.name, elite: e.elite || undefined, hp: ((totalHp * weights[k]) / sum) * mods(e.elite ? "elite" : "normal").hp, atk: atk(e.elite ? "elite" : "normal"), spd: enemySpd(e.elite ? "elite" : "normal"), wave: e.elite ? waves : Math.min(waves, Math.floor(normals++ / perWave) + 1) }));
    // Affix enemies in Combat nodes: a Time Assassin (its attacks take 7 off the countdown) and a Squad Life Assassin (2 Squad HP per attack).
    if (kind === "Combat" || kind === "Strategy") {
      const one = totalHp / sum;
      if (active.includes("Time Assassin") && rng() < AFFIX_ASSUMED.timeAssassinChance) enemies.push({ name: "Time Assassin", hp: one, atk: 0, spd: enemySpd("normal"), wave: 1, assassin: "time" });
      if (active.includes("Squad Life Assassin")) enemies.push({ name: "Squad Life Assassin", hp: one, atk: 0, spd: enemySpd("normal"), wave: 1, assassin: "squad" });
    }
    enemyNames = !oppData ? [] : kind === "Reward" ? ["Independent Venture"] : [...new Set(list.map((e) => e.name))];
  }
  return { enemies, enemyNames, weak: 1 - weak };
}
