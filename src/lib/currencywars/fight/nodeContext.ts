/**
 * A node described twice, on purpose: what KIND of node it is, and which CLASSES of enemy fight in it.
 *
 * Until stage 2 one flag called `boss` stood for both, and it was set for Encounter nodes as well as Boss nodes
 * (run.ts teamPower). An Encounter is fought as ordinary waves with no Boss enemy in it, so every rule that names an
 * enemy class got the wrong answer there (defect 3). The two questions are now asked apart:
 *
 * - A rule whose text names a NODE reads `kind` (or one of the node predicates below).
 *   Showdown Impending, Satisfying Brawl, Time Assassin, Squad Life Assassin, Star-Siphoning Devil, Difficulty
 *   Modifier, minimum progress, Ultimate Instant, and equipment that says "in Encounter and Boss Nodes".
 * - A rule whose text names an ENEMY CLASS reads `enemies` (or `bossEnemy` / `followers`).
 *   Boss Enhancement, Follower Enhancement and its Corrosion twin, Blazing Vengeance, Precise Demolition's Boss
 *   branch, Tactical Eyepiece, and the AoE ATK Bond's "DMG taken by Boss Enemies".
 * - A rule that says "each wave" reads `waves` (Sucker Punch).
 *
 * The enemy side is planned here once, as classes and waves (`enemyPlan`), and fight/opposition.ts builds exactly that
 * plan: it adds names and stats and nothing else decides who is there. Planning draws no random number, so the squad
 * can read the composition before the fight is built without the wave being rolled twice.
 */

export type NodeKind = "Reward" | "Strategy" | "Combat" | "Supply" | "Encounter" | "Boss";
export type EnemyClass = "normal" | "elite" | "boss";

/** One enemy the node's fight will have, before its name and stats. */
export interface EnemySlot { type: EnemyClass; wave: number }

export interface EnemyPlan {
  /** In the order the opposition builds them (enemy names are rolled in this order). */
  slots: EnemySlot[];
  waves: number;
  /** A Boss enemy's phases (VERIFIED: two, three on the Third Plane). */
  phases?: number;
}

/** What decides a node's enemies. `lastCombat` is the plane's last Combat node, which brings Elite enemies. */
export interface NodeDescription { kind: NodeKind; plane: number; lastCombat: boolean }

/**
 * The enemies a node is fought against, as the simulator has built them since 2.0.1 (the counts are its own choice,
 * ASSUMED; the wiki lists each opponent's enemies, not how many come):
 * - Boss node: one Boss enemy, alone, in one wave.
 * - Reward node: four Normal enemies in two waves.
 * - Strategy, Combat and Encounter nodes: five Normal enemies in two waves (three, then two). An Encounter is
 *   ordinary waves: it has no Boss enemy.
 * - The plane's last Combat node: four Normal enemies in two waves and two Elite enemies in the second.
 * A Supply node has no fight; asked anyway, it answers like a Combat node (as 2.0.1's builder did).
 * Affix enemies (Time Assassin, Squad Life Assassin) are not planned here: they are added by the affix, at Combat
 * nodes, when the opposition is built.
 */
export function enemyPlan({ kind, plane, lastCombat }: NodeDescription): EnemyPlan {
  if (kind === "Boss") return { slots: [{ type: "boss", wave: 1 }], waves: 1, phases: plane === 2 ? 3 : 2 };
  const waves = 2;
  const count = kind === "Reward" ? 4 : 5 + (lastCombat ? 1 : 0);
  const types: EnemyClass[] = Array.from({ length: count }, (_, k) => (lastCombat && k >= 4 ? "elite" : "normal"));
  const perWave = Math.ceil(types.filter((t) => t === "normal").length / waves);
  let normals = 0;
  return { slots: types.map((type) => ({ type, wave: type === "elite" ? waves : Math.min(waves, Math.floor(normals++ / perWave) + 1) })), waves };
}

export interface NodeContext {
  /** The node's type. Read by rules that name a node. */
  kind: NodeKind;
  /** A Boss node. Says nothing about who fights there: use `bossEnemy` for that. */
  bossNode: boolean;
  encounterNode: boolean;
  /**
   * A node whose fight is a Combat fight: Combat nodes, and Strategy nodes (a Strategy node is a Combat node that
   * also offers a Strategy afterwards; RULES.planes lists it as "Strategy"). The Assassins and Satisfying Brawl's
   * "Combat Node" read this.
   */
  combatNode: boolean;
  rewardNode: boolean;
  /** How many enemies of each class the node's fight is built with. Read by rules that name an enemy class. */
  enemies: Record<EnemyClass, number>;
  /** A Boss-class enemy fights here. Says nothing about the node's type: use `bossNode` for that. */
  bossEnemy: boolean;
  /** Normal or Elite enemies fight here ("followers", as in Follower Enhancement). */
  followers: boolean;
  waves: number;
  plan: EnemyPlan;
}

/** A node context from a node type and any enemy plan. The two are independent: tests cross them. */
export function nodeContext(kind: NodeKind, plan: EnemyPlan): NodeContext {
  const enemies: Record<EnemyClass, number> = { normal: 0, elite: 0, boss: 0 };
  for (const slot of plan.slots) enemies[slot.type]++;
  return {
    kind, bossNode: kind === "Boss", encounterNode: kind === "Encounter", combatNode: kind === "Combat" || kind === "Strategy", rewardNode: kind === "Reward",
    enemies, bossEnemy: enemies.boss > 0, followers: enemies.normal + enemies.elite > 0, waves: plan.waves, plan,
  };
}

/** The node context of a node as the simulator builds it. */
export const describeNode = (node: NodeDescription): NodeContext => nodeContext(node.kind, enemyPlan(node));

/** Equipment that grants more "in Encounter and Boss Nodes" (VERIFIED wording) names the node, not the enemy. */
export const encounterOrBossNode = (kind: NodeKind) => kind === "Encounter" || kind === "Boss";
