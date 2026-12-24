/** Countdown and enemy construction from the resolved parameters of one node. */
import { AFFIX_ASSUMED, affixStats } from "../affixes";
import { ENEMY_ASSUMED, type Boost } from "../enemies";
import { ENGINE_ASSUMED, type EnemyIn } from "../engine";
import type { CwOpponent } from "../parse";
import type { Countdown } from "./clock";
import { describeNode, type EnemyClass, type NodeKind } from "./nodeContext";

export type { NodeKind } from "./nodeContext";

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
  // Everything here reads the node's TYPE, as the table and both affixes name nodes (VERIFIED wording, affixes.ts):
  // "Boss Node countdown", "Encounter Node countdown", "Combat Node countdown". A Strategy node is a Combat node.
  if (kind === "Reward") return null;
  // 150 when a plane has no row: a fallback 2.0.1 chose (ASSUMED), equal to the First Plane's own value. Every plane has a row.
  const base = actionValue?.[kind === "Boss" ? 1 : 0] ?? 150;
  // Showdown Impending: Boss −30, Encounter +20. Satisfying Brawl: Combat −30, Boss +20.
  const affix = (active.includes("Showdown Impending") ? (kind === "Boss" ? -30 : kind === "Encounter" ? 20 : 0) : 0) + (active.includes("Satisfying Brawl") ? (kind === "Boss" ? 20 : kind === "Combat" || kind === "Strategy" ? -30 : 0) : 0);
  // The floor of 50 is 2.0.1's own (ASSUMED); the shortest countdown the table and the affixes give is 100 − 30 = 70.
  return { base, affix, limit: Math.max(50, base + affix) };
}

/**
 * The description of one node's opposition. `kind`, `plane` and `lastCombat` decide who is there: describeNode()
 * (fight/nodeContext.ts) turns them into the enemy plan this file builds and into the node context the squad reads.
 */
export interface OppositionContext {
  /** The node's type. Which enemy classes fight there is a separate question: describeNode(ctx). */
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

type EnemyType = EnemyClass;

/**
 * Affix multipliers for one enemy. Two different things go in: the enemy's own class (`type`: Boss Enhancement,
 * Follower Enhancement and its Corrosion twin read it) and the node's type (`bossNode`: Star-Siphoning Devil's
 * "enemies in the Boss Node" reads it).
 */
function modifiers(ctx: OppositionContext, type: EnemyType) {
  return affixStats(ctx.active, ctx.siphoned, { type, plane: ctx.plane, bossNode: ctx.kind === "Boss", frenzied: ctx.frenzied });
}

/** Shared by the reference fight for kit size and the enemies that will actually fight. */
export function enemySpeed(ctx: OppositionContext, type: EnemyType): number {
  const { boost, companion, weakened } = ctx;
  return ENEMY_ASSUMED.spd[type] * (1 + boost.spd / 100) * (companion < 1 ? companion : 1) * modifiers(ctx, type).spd * (1 - weakened);
}

/** Node strength before per-enemy affixes. For actual HP, convert before applying the Chip and GM Console
 * to preserve the fight's multiplication order (including rounding at damage thresholds). */
export function oppositionStrength(ctx: Pick<OppositionContext, "strength" | "trotterMult" | "weakened" | "gmHp">, enemyMult: number, hpCountdown?: number) {
  const strength = ctx.strength * ctx.trotterMult * enemyMult;
  const value = hpCountdown === undefined ? strength : strength * (hpCountdown / 100) * ENEMY_ASSUMED.hpScale * ENGINE_ASSUMED.dmgScale;
  return value * (1 - ctx.weakened) * ((ctx.gmHp ?? 100) / 100);
}

/**
 * Builds the enemies of the node's plan (describeNode): names and stats are added here, and nothing here decides who
 * is there. Enemy names consume the fight's RNG, in plan order, before the Time Assassin roll.
 */
export function buildOpposition(ctx: OppositionContext, rng: () => number, enemyMult = 1) {
  const { plane, active, boost, companion, opponent: oppData } = ctx;
  const node = describeNode(ctx);
  const mods = (type: EnemyType) => modifiers(ctx, type);
  const enemySpd = (type: EnemyType) => enemySpeed(ctx, type);
  // Cracking Chip: a Weakened node's enemies have less Max HP, DMG and SPD.
  const weak = 1 - ctx.weakened;
  // Enemies: the node's strength becomes HP over the node's own countdown; ATK and SPD rise with the difficulty level (enemies.ts).
  // The base, not the limit: Showdown Impending and Satisfying Brawl change how long the squad has, never how much HP there is to remove.
  const totalHp = oppositionStrength(ctx, enemyMult, ctx.countdown?.base ?? ENEMY_ASSUMED.openCountdown);
  // The 0.3 and the 1.2 belong to the node's type (a Reward node, the hard Encounter fight); the rest to the enemy's class.
  const atk = (t: EnemyType) => ENEMY_ASSUMED.refHp * ENEMY_ASSUMED.atkShare[t] * ENEMY_ASSUMED.atkByPlane[plane] * (1 + boost.atk / 100) * (node.rewardNode ? 0.3 : 1) * (node.encounterNode && ctx.hardEncounter ? 1.2 : 1) * (companion < 1 ? companion : 1) * mods(t).dmg * weak;
  let enemies: EnemyIn[];
  let enemyNames: string[];
  if (node.bossEnemy) {
    // The plan with a Boss enemy is that enemy alone (enemyPlan): it carries the node's whole HP.
    const name = oppData?.bosses.join(" + ") ?? "Boss";
    enemyNames = oppData ? [name] : [];
    enemies = [{ name, boss: true, hp: totalHp * mods("boss").hp, atk: atk("boss"), spd: enemySpd("boss"), wave: 1, phases: node.plan.phases }];
  } else {
    const list = node.plan.slots.map((slot) => {
      const elite = slot.type === "elite";
      const names = elite ? oppData?.elites : oppData?.normals;
      return { name: names?.length ? names[Math.floor(rng() * names.length)] : node.rewardNode ? "Independent Venture" : "Enemy", elite, type: slot.type, wave: slot.wave };
    });
    const weights = list.map((e) => (e.elite ? ENEMY_ASSUMED.weight.elite : ENEMY_ASSUMED.weight.normal));
    const sum = weights.reduce((a, b) => a + b, 0);
    enemies = list.map((e, k) => ({ name: e.name, elite: e.elite || undefined, hp: ((totalHp * weights[k]) / sum) * mods(e.type).hp, atk: atk(e.type), spd: enemySpd(e.type), wave: e.wave }));
    // Affix enemies. Both affixes name the node ("During Combat Nodes", "will appear in Combat Notes" [sic]), so they
    // read the node's type and never who else is there: a Time Assassin (its attacks take 7 off the countdown) and a
    // Squad Life Assassin (2 Squad HP per attack). Neither appears at an Encounter or a Boss node.
    if (node.combatNode) {
      const one = totalHp / sum;
      if (active.includes("Time Assassin") && rng() < AFFIX_ASSUMED.timeAssassinChance) enemies.push({ name: "Time Assassin", hp: one, atk: 0, spd: enemySpd("normal"), wave: 1, assassin: "time" });
      if (active.includes("Squad Life Assassin")) enemies.push({ name: "Squad Life Assassin", hp: one, atk: 0, spd: enemySpd("normal"), wave: 1, assassin: "squad" });
    }
    enemyNames = !oppData ? [] : node.rewardNode ? ["Independent Venture"] : [...new Set(list.map((e) => e.name))];
  }
  return { enemies, enemyNames, weak: 1 - weak, node };
}
