/** Countdown and enemy construction from the resolved parameters of one node. */
import { AFFIX_ASSUMED, affixStats } from "../affixes";
import { ENEMY_ASSUMED, type Boost } from "../enemies";
import { ENGINE_ASSUMED, type EnemyIn } from "../engine";
import type { CwOpponent } from "../parse";

export type NodeKind = "Reward" | "Strategy" | "Combat" | "Supply" | "Encounter" | "Boss";

export function countdown(kind: NodeKind, actionValue: readonly number[] | undefined, cycles: number, active: readonly string[]): number | null {
  if (kind === "Reward") return null;
  const base = (actionValue?.[kind === "Boss" ? 1 : 0] ?? 150) * cycles;
  // Showdown Impending: Boss −30, Encounter +20. Satisfying Brawl: Combat −30, Boss +20.
  const d = (active.includes("Showdown Impending") ? (kind === "Boss" ? -30 : kind === "Encounter" ? 20 : 0) : 0) + (active.includes("Satisfying Brawl") ? (kind === "Boss" ? 20 : kind === "Combat" || kind === "Strategy" ? -30 : 0) : 0);
  return Math.max(50, base + d);
}

export interface OppositionContext {
  kind: NodeKind;
  plane: number;
  limit: number | null;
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
  const { kind, plane, limit, active, boost, companion, lastCombat, opponent: oppData } = ctx;
  const boss = kind === "Boss";
  const mods = (type: EnemyType) => modifiers(ctx, type);
  const enemySpd = (type: EnemyType) => enemySpeed(ctx, type);
  // Cracking Chip: a Weakened node's enemies have less Max HP, DMG and SPD.
  const weak = 1 - ctx.weakened;
  // Enemies: the node's strength becomes HP over the countdown; ATK and SPD rise with the difficulty level (enemies.ts).
  const strength = ctx.strength * ctx.trotterMult * enemyMult;
  const totalHp = strength * ((limit ?? ENEMY_ASSUMED.openCountdown) / 100) * ENEMY_ASSUMED.hpScale * ENGINE_ASSUMED.dmgScale * weak * ((ctx.gmHp ?? 100) / 100);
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
