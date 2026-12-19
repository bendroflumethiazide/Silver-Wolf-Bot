/**
 * Currency Wars 3.0, stage 2, defect 3: the node's type and the enemies' class are two different things.
 *
 * Until stage 2 one `boss` flag stood for both, and run.ts set it at Encounter nodes as well as Boss nodes. An
 * Encounter is fought as ordinary waves, so every rule that names an ENEMY class answered wrongly there. The tests
 * below pin each rule to the half it reads, with the amounts, and cross the two halves: an Encounter (node rule yes,
 * no Boss enemy), a Boss node (both), a Boss-class enemy outside a Boss node, and followers inside one.
 *
 * Wording quoted here is the HSR Wiki's for 4.7, from the snapshot approved for this stage (18 December 2026). The
 * snapshot file itself was gone when this was written; the sentences were taken from the record of Codex reading it
 * earlier in the run. Fixture rows (the item, the Bond's member list) are test data, not evidence.
 *
 * "FAILS ON STAGE 1" marks an expectation the old single flag got wrong.
 */
import { describe, expect, it } from "vitest";
import { AFFIX_ASSUMED, affixStats } from "../currencywars/affixes";
import { AOE_BOSS_DMG_TAKEN, bondEffect, itemEffect, type BondCtx } from "../currencywars/combat";
import { simulateFight, type EnemyIn, type FightIn } from "../currencywars/engine";
import { describeNode, encounterOrBossNode, enemyPlan, nodeContext, type EnemyClass, type NodeContext, type NodeKind } from "../currencywars/fight/nodeContext";
import { buildOpposition, countdown, type OppositionContext } from "../currencywars/fight/opposition";
import { combatPromotion, combatRules, RULE_ASSUMED, type CombatCtx } from "../currencywars/rules";
import { ahaStats, battle, buildFight, countdownPartsOf, enemyLevel, nodeContextOf, nodeKind, RULES, step, teamPower, type RunState, type Unit } from "../currencywars/run";
import type { BondState, CwPack } from "../currencywars/sim";
import { fa, fe } from "./fixtures/cw/packs";
import { SCENARIOS, SP } from "./fixtures/cw/scenarios";

// --------------------------------------------------------------------------------------------- fixtures

/** An item with the one sentence that names nodes. The sentence is the one combat.ts reads; the name and numbers are fixture data. */
const NODE_ITEM = "Fixture Node Blade";
/**
 * The AoE ATK Bond's levels as the wiki gives them (level 6 shortened). The member list is fixture data: characters the
 * scenario pack has, and none of the plain squad `at()` deploys, so the Bond is active only where a test deploys it.
 */
const AOE = {
  name: "AoE ATK", category: "School", members: ["Luocha", "Serval", "Robin", "Huohuo", "Jade", "Pearl", "Sparxie", "Yao Guang"],
  summary: 'Increases the DMG Amplification of "AoE ATK" members. In combat, creates a "Soul" that can transfer DMG for the enemy target with the highest Max HP.',
  levels: [
    { count: 2, effect: '15% DMG Amplification. The DMG Transfer efficiency of "Soul" is 15%.', tier: "bronze" },
    { count: 4, effect: "30% DMG Amplification. 20% DMG Transfer Efficiency. Increases DMG taken by Boss Enemies by 50%.", tier: "silver" },
    { count: 6, effect: '60% DMG Amplification. DMG Transfer Efficiency increases to 25%. A "Soul" with 300 SPD appears on the Action Order. Increases the DMG taken by Boss Enemies by 50%.', tier: "gold" },
    { count: 8, effect: "120% DMG Amplification. 30% DMG Transfer Efficiency, and the recorded ratio increases to 50%. Increases DMG taken by Boss Enemies by 50%.", tier: "gold" },
  ],
} as CwPack["bonds"][number];

const NP: CwPack = {
  ...SP,
  bonds: [...SP.bonds, AOE],
  equipment: {
    ...SP.equipment!,
    advanced: [...SP.equipment!.advanced, {
      name: NODE_ITEM, tags: [], stats: [], users: ["Feixiao"], recipe: ["Folding Knife", "Roller Skates"],
      effect: "The wearer's DMG Amplification increases by 20%/30%, and they gain an additional 12%/18% in Encounter and Boss Nodes.",
    }],
  },
};

const unit = (uid: number, name: string, stars: 1 | 2 | 3 = 2, items: string[] = []): Unit => ({ uid, name, cost: NP.characters.find((c) => c.name === name)!.cost, stars, items });
const rule = (name: string) => ({ name, effect: "", rarity: "Silver" as const, planes: [1, 2, 3] });
const pad = (list: Unit[], n: number): (Unit | null)[] => [...list, ...Array<null>(n).fill(null)].slice(0, n);

/** First Plane nodes by what they are. Node 5 is the plane's last Combat node (Elite enemies). */
const NODES = { reward: 1, strategy: 2, combat: 3, lastCombat: 5, encounter: 6, boss: 8 } as const;
type Where = keyof typeof NODES;
const KIND: Record<Where, NodeKind> = { reward: "Reward", strategy: "Strategy", combat: "Combat", lastCombat: "Combat", encounter: "Encounter", boss: "Boss" };
const TIMED: Where[] = ["strategy", "combat", "lastCombat", "encounter", "boss"];

/** A run in preparation at a First Plane node, at A2 (so an Encounter node is an Encounter), with a plain squad and nothing else. */
function at(where: Where, extra: Partial<RunState> = {}): RunState {
  const base = SCENARIOS.find((s) => s.name === "main-combat-p1")!.state();
  return {
    ...base, seed: `cw3:nodes:${where}`, rank: "A2-1", plane: 0, node: NODES[where], encounter: where === "encounter" ? "easy" : null,
    on: pad([unit(1, "Welt"), unit(2, "Kafka"), unit(3, "Feixiao")], 4), off: pad([unit(4, "Natasha")], 6),
    strategies: [], affixes: [], ...extra,
  };
}
const built = (s: RunState, tick = 0) => { const [stepped, rng] = step({ ...s, tick }); return buildFight(stepped, NP, teamPower(stepped, NP), nodeKind(stepped), rng); };
const classOf = (e: EnemyIn): EnemyClass => (e.boss ? "boss" : e.elite ? "elite" : "normal");
const planned = (enemies: EnemyIn[]) => enemies.filter((e) => !e.assassin);
const hpOf = (enemies: EnemyIn[]) => planned(enemies).reduce((n, e) => n + e.hp, 0);

// --------------------------------------------------------------------------------------------- the description

describe("a node is described twice: its type, and the enemy classes fought there (defect 3)", () => {
  it("plans every node's enemies by class and wave, and keeps the type apart from them", () => {
    const shape = (kind: NodeKind, lastCombat = false, plane = 0) => enemyPlan({ kind, plane, lastCombat }).slots.map((s) => `${s.type}:${s.wave}`).join(" ");
    const five = "normal:1 normal:1 normal:1 normal:2 normal:2";
    expect(shape("Boss")).toBe("boss:1");
    expect(shape("Reward")).toBe("normal:1 normal:1 normal:2 normal:2");
    expect(shape("Combat")).toBe(five);
    expect(shape("Strategy")).toBe(five);
    // An Encounter is ordinary waves: the same enemies as a Combat node, and no Boss enemy.
    expect(shape("Encounter")).toBe(five);
    expect(shape("Combat", true)).toBe("normal:1 normal:1 normal:2 normal:2 elite:2 elite:2");
    expect([0, 1, 2].map((plane) => enemyPlan({ kind: "Boss", plane, lastCombat: false }).phases)).toEqual([2, 2, 3]);
    expect(enemyPlan({ kind: "Encounter", plane: 2, lastCombat: false }).phases).toBeUndefined();

    const flags = (n: NodeContext) => ({ bossNode: n.bossNode, encounterNode: n.encounterNode, combatNode: n.combatNode, rewardNode: n.rewardNode, bossEnemy: n.bossEnemy, followers: n.followers, waves: n.waves });
    const node = (kind: NodeKind, lastCombat = false) => flags(describeNode({ kind, plane: 0, lastCombat }));
    const none = { bossNode: false, encounterNode: false, combatNode: false, rewardNode: false };
    expect(node("Boss")).toEqual({ ...none, bossNode: true, bossEnemy: true, followers: false, waves: 1 });
    // Stage 1 had one `boss` flag and set it here, so rules read an Encounter as having a Boss enemy.
    expect(node("Encounter")).toEqual({ ...none, encounterNode: true, bossEnemy: false, followers: true, waves: 2 });
    expect(node("Combat")).toEqual({ ...none, combatNode: true, bossEnemy: false, followers: true, waves: 2 });
    // A Strategy node's fight is a Combat fight: it is a Combat node for every rule that names one.
    expect(node("Strategy")).toEqual(node("Combat"));
    expect(node("Reward")).toEqual({ ...none, rewardNode: true, bossEnemy: false, followers: true, waves: 2 });
    expect(describeNode({ kind: "Combat", plane: 0, lastCombat: true }).enemies).toEqual({ normal: 4, elite: 2, boss: 0 });
    expect(describeNode({ kind: "Boss", plane: 0, lastCombat: false }).enemies).toEqual({ normal: 0, elite: 0, boss: 1 });

    // The two halves are independent: any type with any plan.
    const bossPlan = enemyPlan({ kind: "Boss", plane: 0, lastCombat: false }), waves = enemyPlan({ kind: "Combat", plane: 0, lastCombat: false });
    expect(flags(nodeContext("Encounter", bossPlan))).toMatchObject({ encounterNode: true, bossNode: false, bossEnemy: true, followers: false, waves: 1 });
    expect(flags(nodeContext("Boss", waves))).toMatchObject({ bossNode: true, bossEnemy: false, followers: true, waves: 2 });
    expect((["Reward", "Strategy", "Combat", "Supply", "Encounter", "Boss"] as NodeKind[]).filter(encounterOrBossNode)).toEqual(["Encounter", "Boss"]);
  });

  it("builds exactly the planned enemies, and the squad's reading of them draws no random number", () => {
    const opp = (kind: NodeKind, lastCombat: boolean, active: string[] = []): OppositionContext => ({
      kind, plane: 0, countdown: countdown(kind, [150, 180], active), boost: { atk: 0, hp: 0, spd: 0 }, active, siphoned: 0, frenzied: false, companion: 1,
      weakened: 0, strength: 100, trotterMult: 1, opponent: { name: "Test", normals: ["A", "B"], elites: ["C"], bosses: ["D"] }, hardEncounter: false, lastCombat,
    });
    const counted = () => { let n = 0; return { rng: () => { n++; return 0.25; }, drawn: () => n }; };
    const cases: [NodeKind, boolean, number][] = [["Boss", false, 0], ["Reward", false, 4], ["Strategy", false, 5], ["Combat", false, 5], ["Combat", true, 6], ["Encounter", false, 5]];
    for (const [kind, lastCombat, draws] of cases) {
      const ctx = opp(kind, lastCombat), node = describeNode(ctx), dice = counted();
      const out = buildOpposition(ctx, dice.rng);
      // One name per planned enemy and nothing more: describing the node rolled nothing, and it was not rolled twice.
      expect(dice.drawn(), `${kind}: names drawn`).toBe(draws);
      expect(out.enemies.map((e) => ({ type: classOf(e), wave: e.wave })), `${kind}: built as planned`).toEqual(node.plan.slots);
      expect(out.node, `${kind}: the builder reports the description it used`).toEqual(node);
      expect(out.enemies.filter((e) => e.phases !== undefined).map((e) => classOf(e)), `${kind}: only a Boss enemy has phases`).toEqual(node.bossEnemy ? ["boss"] : []);
    }
    // With both Assassin affixes the Time Assassin's roll is the only extra draw, and only where an Assassin can come.
    for (const [kind, lastCombat, draws] of cases) {
      const dice = counted();
      const out = buildOpposition(opp(kind, lastCombat, ["Time Assassin", "Squad Life Assassin"]), dice.rng);
      const combat = kind === "Combat" || kind === "Strategy";
      expect(dice.drawn(), `${kind}: draws with the Assassin affixes`).toBe(draws + (combat ? 1 : 0));
      expect(out.enemies.filter((e) => e.assassin).map((e) => e.assassin), `${kind}: Assassins`).toEqual(combat ? ["time", "squad"] : []);
    }
  });

  it("gives a real run's squad and fight the same description at every node", () => {
    for (const where of [...TIMED, "reward"] as Where[]) {
      const s = at(where);
      const node = nodeContextOf(s);
      expect(node.kind, where).toBe(KIND[where]);
      const f = built(s);
      expect(f.node, `${where}: the fight was built from the description the squad read`).toEqual(node);
      expect(planned(f.input.enemies).map((e) => ({ type: classOf(e), wave: e.wave })), where).toEqual(node.plan.slots);
      // FightIn.boss is the node's type and nothing else (it switches Ultimate Instant on).
      expect(f.input.boss, `${where}: FightIn.boss`).toBe(where === "boss");
      expect(f.input.enemies.some((e) => e.boss), `${where}: a Boss enemy`).toBe(where === "boss");
    }
    // Ordinary Encounter composition, written out: five Normal enemies in two waves, none of them a Boss or an Elite.
    const enc = built(at("encounter")).input.enemies;
    expect(enc.map((e) => [classOf(e), e.wave, e.phases])).toEqual([["normal", 1, undefined], ["normal", 1, undefined], ["normal", 1, undefined], ["normal", 2, undefined], ["normal", 2, undefined]]);
    // Below A2 the same node is played as a Combat node, type and all.
    expect(nodeContextOf(at("encounter", { rank: "A0-1", encounter: null }))).toMatchObject({ kind: "Combat", combatNode: true, encounterNode: false });
  });
});

// --------------------------------------------------------------------------------------------- rules that name a node

describe("rules that name a node read the node's type", () => {
  it("equipment: 'an additional X in Encounter and Boss Nodes' counts at an Encounter though no Boss enemy is there", () => {
    const worn = (where: Where, o: Partial<RunState> = {}) => at(where, { on: pad([unit(1, "Welt", 2, [NODE_ITEM]), unit(2, "Kafka"), unit(3, "Feixiao")], 4), ...o });
    const dmg = (s: RunState) => teamPower(s, NP).per.find((p) => p.name === "Welt")!.stats.dmg;
    const plain = (where: Where) => teamPower(at(where), NP).per.find((p) => p.name === "Welt")!.stats.dmg;
    for (const where of ["strategy", "combat", "lastCombat"] as Where[]) expect(dmg(worn(where)) - plain(where), where).toBeCloseTo(0.2, 10);
    expect(dmg(worn("encounter")) - plain("encounter"), "Encounter").toBeCloseTo(0.32, 10);
    expect(dmg(worn("boss")) - plain("boss"), "Boss").toBeCloseTo(0.32, 10);
    // The item itself, by node type and in the older boolean form.
    const fx = (ctx: { node?: NodeKind; boss: boolean }) => itemEffect(NP, NODE_ITEM, { place: "on", stars: 1, ...ctx }).self.dmg;
    expect([fx({ node: "Combat", boss: false }), fx({ node: "Encounter", boss: false }), fx({ node: "Boss", boss: false })]).toEqual([0.2, 0.32, 0.32]);
    // `node` decides when both are given; `boss` alone still means "an Encounter or a Boss node".
    expect([fx({ node: "Combat", boss: true }), fx({ boss: true }), fx({ boss: false })]).toEqual([0.2, 0.32, 0.2]);
    expect(itemEffect(NP, NODE_ITEM, { place: "on", stars: 1, node: "Encounter", boss: false, privileged: true }).self.dmg).toBeCloseTo(0.48, 10);
  });

  it("Aha's own equipment is read at the node too", () => {
    // FAILS ON STAGE 1: Aha's equipment was always read as standing at neither an Encounter nor a Boss node.
    const withAha = (where: Where) => at(where, {
      on: pad([unit(1, "Silver Wolf LV.999"), unit(2, "Aventurine • Waveflair"), unit(3, "Sparkle")], 4), off: pad([unit(4, "Sparxie"), unit(5, "Yao Guang")], 6),
      aha: { items: [NODE_ITEM] },
    });
    const bare = (where: Where) => ahaStats({ ...withAha(where), aha: { items: [] } }, NP)!.dmg;
    const dmg = (where: Where) => ahaStats(withAha(where), NP)!.dmg - bare(where);
    expect(ahaStats(withAha("combat"), NP)!.star).toBeGreaterThan(0);
    expect(dmg("combat")).toBeCloseTo(0.2, 10);
    expect(dmg("encounter")).toBeCloseTo(0.32, 10);
    expect(dmg("boss")).toBeCloseTo(0.32, 10);
  });

  it("Onboarding Package and Hidden MMR read equipment with the node's type", () => {
    // Onboarding Package: a character with two pieces fights as if wearing a recommended advanced piece as well
    // (the fixture item lists Feixiao as its user).
    const s = (where: Where) => at(where, { strategies: [rule("Onboarding Package")], on: pad([unit(1, "Welt"), unit(2, "Kafka"), unit(3, "Feixiao", 2, ["Folding Knife", "Roller Skates"])], 4) });
    const gain = (where: Where) => teamPower(s(where), NP).rules!.per.get(3)!.dmg;
    expect(gain("combat")).toBeCloseTo(0.2, 10);
    expect(gain("encounter")).toBeCloseTo(0.32, 10);
    expect(gain("boss")).toBeCloseTo(0.32, 10);
    // Hidden MMR's tiers come from her kit and Awesome Shades, neither of which names a node or an enemy: the same everywhere.
    const mmr = (where: Where) => teamPower(at(where, { on: pad([unit(1, "Silver Wolf LV.999", 2, ["Awesome Shades Lv. 2"]), unit(2, "Aventurine • Waveflair"), unit(3, "Sparkle")], 4), off: pad([unit(4, "Sparxie"), unit(5, "Yao Guang")], 6) }), NP).per[0].hiddenMmr;
    expect(mmr("combat")!.length).toBeGreaterThan(0);
    expect(mmr("encounter")).toEqual(mmr("combat"));
    expect(mmr("boss")).toEqual(mmr("combat"));
  });

  it("Showdown Impending and Satisfying Brawl move the countdown of the node they name, once", () => {
    const limit = (where: Where, affixes: string[]) => { const c = countdownPartsOf(at(where, { affixes }))!; return [c.base, c.affix, c.limit]; };
    expect(limit("boss", ["Showdown Impending"])).toEqual([180, -30, 150]);
    expect(limit("encounter", ["Showdown Impending"])).toEqual([150, 20, 170]);
    expect(limit("combat", ["Showdown Impending"])).toEqual([150, 0, 150]);
    expect(limit("combat", ["Satisfying Brawl"])).toEqual([150, -30, 120]);
    expect(limit("strategy", ["Satisfying Brawl"])).toEqual([150, -30, 120]);
    // An Encounter is fought as the same waves as a Combat node, and is still not a "Combat Node".
    expect(limit("encounter", ["Satisfying Brawl"])).toEqual([150, 0, 150]);
    expect(limit("boss", ["Satisfying Brawl"])).toEqual([180, 20, 200]);
    // Neither affix touches enemy HP at any node.
    for (const where of TIMED) expect(hpOf(built(at(where, { affixes: ["Showdown Impending", "Satisfying Brawl"] })).input.enemies), where).toBeCloseTo(hpOf(built(at(where)).input.enemies), 6);
  });

  it("both Assassins come to Combat nodes only, and do what their affix says", () => {
    const affixes = ["Time Assassin", "Squad Life Assassin"];
    const names = (where: Where, tick: number) => built(at(where, { affixes }), tick).input.enemies.filter((e) => e.assassin).map((e) => e.name);
    const seen: Record<string, Set<string>> = {};
    for (const where of [...TIMED, "reward"] as Where[]) { seen[where] = new Set(); for (let tick = 0; tick < 12; tick++) for (const n of names(where, tick)) seen[where].add(n); }
    // The Squad Life Assassin always comes; the Time Assassin on a roll (ASSUMED chance), so over 12 fights both are met.
    for (const where of ["strategy", "combat", "lastCombat"] as Where[]) expect([...seen[where]].sort(), where).toEqual(["Squad Life Assassin", "Time Assassin"]);
    for (const where of ["encounter", "boss", "reward"] as Where[]) expect([...seen[where]], where).toEqual([]);
    for (let tick = 0; tick < 12; tick++) expect(names("combat", tick)).toContain("Squad Life Assassin");
    expect(AFFIX_ASSUMED.timeAssassinChance).toBe(0.5);

    // Played: a Combat node fight that has both. Each Time Assassin attack takes 7 off the countdown and deals nothing;
    // each Squad Life Assassin attack takes 2 Squad HP and deals nothing.
    // One weak character, so the fight lasts long enough for both to act.
    const tick = Array.from({ length: 12 }, (_, k) => k).find((k) => names("combat", k).length === 2)!;
    const s = at("combat", { affixes, on: pad([unit(1, "Welt", 1)], 4), off: pad([], 6) });
    const [stepped, rng] = step({ ...s, tick });
    const input = buildFight(stepped, NP, teamPower(stepped, NP), "Combat", rng).input;
    const out = simulateFight(input, rng);
    const id = (name: string) => out.units.find((u) => u.name === name)!.id;
    const cuts = out.events.filter((e) => e.from === id("Time Assassin") && e.av !== undefined);
    const drains = out.events.filter((e) => e.kind === "squadDamage");
    expect(cuts.length).toBeGreaterThan(0);
    expect(drains.length).toBeGreaterThan(0);
    for (const e of cuts) expect(e.av).toBe(7);
    for (const e of drains) expect([e.from, e.amount]).toEqual([id("Squad Life Assassin"), 2]);
    expect(out.penalty).toBe(7 * cuts.length + out.falls * input.reviveCost);
    expect(out.squadHpHits).toBe(2 * drains.length);
    expect(out.events.some((e) => e.kind === "hit" && (e.from === id("Time Assassin") || e.from === id("Squad Life Assassin")))).toBe(false);
    // The run is charged what the Squad Life Assassin took, as its own payment.
    const after = battle({ ...s, tick }, NP);
    expect(after.last!.payments!.find((p) => p.source === "Squad Life Assassin")!.hp).toBe(-Math.min(s.hp, after.last!.combat!.squadHpHits));
  });

  it("Star-Siphoning Devil reads the Boss node; Boss and Follower Enhancement read the enemy's class", () => {
    const stats = (type: EnemyClass, bossNode: boolean, active: string[], siphoned = 0) => affixStats(active, siphoned, { type, plane: 0, bossNode, frenzied: false });
    const all = ["Boss Enhancement", "Follower Enhancement", "Corrosion: Follower Enhancement", "Star-Siphoning Devil"];
    const one = { hp: 1, spd: 1, dmg: 1 };
    // The four crossings, with two affixes siphoned (×1.6 to HP, SPD and DMG in a Boss node).
    const close = (got: { hp: number; spd: number; dmg: number }, want: { hp: number; spd: number; dmg: number }, label: string) => {
      for (const k of ["hp", "spd", "dmg"] as const) expect(got[k], `${label}: ${k}`).toBeCloseTo(want[k], 10);
    };
    // A Boss enemy in a Boss node: Boss Enhancement and the Devil.
    close(stats("boss", true, all, 2), { hp: 1.3 * 1.6, spd: 1.6 * 1.6, dmg: 1.6 }, "Boss enemy, Boss node");
    // A Boss enemy outside a Boss node: Boss Enhancement still (class), the Devil not (node).
    close(stats("boss", false, all, 2), { hp: 1.3, spd: 1.6, dmg: 1 }, "Boss enemy, other node");
    // A follower in a Boss node: both Follower Enhancements (class) and the Devil (node), never Boss Enhancement.
    close(stats("normal", true, all, 2), { hp: 1.2 * 1.16 * 1.6, spd: 1.3 * 1.24 * 1.6, dmg: 1.6 }, "follower, Boss node");
    close(stats("elite", true, all, 2), { hp: 1.2 * 1.16 * 1.6, spd: 1.3 * 1.24 * 1.6, dmg: 1.6 }, "Elite, Boss node");
    // A follower anywhere else: the Follower Enhancements only.
    close(stats("normal", false, all, 2), { hp: 1.2 * 1.16, spd: 1.3 * 1.24, dmg: 1 }, "follower, other node");
    close(stats("boss", true, ["Follower Enhancement", "Corrosion: Follower Enhancement"]), one, "Boss enemy, follower affixes only");
    close(stats("elite", false, ["Boss Enhancement"]), one, "Elite, Boss Enhancement only");

    // In assembled fights. Followers at an Encounter get Follower Enhancement and no Boss Enhancement, although the
    // node counts as "Encounter and Boss" for equipment; the Boss gets the reverse.
    const hp = (where: Where, affixes: string[]) => hpOf(built(at(where, { affixes })).input.enemies);
    const spd = (where: Where, affixes: string[]) => built(at(where, { affixes })).input.enemies[0].spd;
    for (const where of ["encounter", "combat"] as Where[]) {
      expect(hp(where, ["Boss Enhancement"]) / hp(where, []), `${where}: Boss Enhancement`).toBeCloseTo(1, 10);
      expect(hp(where, ["Follower Enhancement"]) / hp(where, []), `${where}: Follower Enhancement`).toBeCloseTo(1.2, 10);
      expect(spd(where, ["Follower Enhancement"]) / spd(where, []), `${where}: Follower Enhancement SPD`).toBeCloseTo(1.3, 10);
      expect(hp(where, ["Corrosion: Follower Enhancement"]) / hp(where, []), `${where}: Corrosion`).toBeCloseTo(1.16, 10);
    }
    expect(hp("boss", ["Follower Enhancement", "Corrosion: Follower Enhancement"]) / hp("boss", [])).toBeCloseTo(1, 10);
    expect(hp("boss", ["Boss Enhancement"]) / hp("boss", [])).toBeCloseTo(1.3, 10);
    expect(spd("boss", ["Boss Enhancement"]) / spd("boss", [])).toBeCloseTo(1.6, 10);
    // The Devil with one affix to its left: the Boss node's enemies ×1.3, an Encounter's untouched.
    const devil = ["Lost Luck", "Star-Siphoning Devil"];
    expect(hp("boss", devil) / hp("boss", [])).toBeCloseTo(1.3, 10);
    expect(spd("boss", devil) / spd("boss", [])).toBeCloseTo(1.3, 10);
    expect(built(at("boss", { affixes: devil })).input.enemies[0].atk / built(at("boss")).input.enemies[0].atk).toBeCloseTo(1.3, 10);
    expect(hp("encounter", devil) / hp("encounter", [])).toBeCloseTo(1, 10);
    expect(hp("combat", devil) / hp("combat", [])).toBeCloseTo(1, 10);
  });

  it("Difficulty Modifier lowers the enemy level at Encounter and Boss nodes only", () => {
    const level = (where: Where, strategies: ReturnType<typeof rule>[]) => enemyLevel(at(where, { strategies, extraDifficulty: 6 }), NP);
    const base = NP.difficulty!.find((d) => d.id === "A2-1")!.difficulty;
    for (const where of TIMED) expect(level(where, []), where).toBe(base + 6);
    for (const where of ["strategy", "combat", "lastCombat"] as Where[]) expect(level(where, [rule("Difficulty Modifier")]), where).toBe(base + 6);
    expect(level("encounter", [rule("Difficulty Modifier")])).toBe(base + 2);
    expect(level("boss", [rule("Difficulty Modifier")])).toBe(base + 2);
  });

  it("minimum progress: a Boss node from A3 and an Encounter node from A4 cost twice the Squad HP when under half is cleared", () => {
    // One weak character: the fight is lost with very little cleared.
    const weak = (where: Where, rank: string) => at(where, { rank, on: pad([unit(1, "Welt", 1)], 4), off: pad([], 6), hp: 100 });
    const lost = (where: Where, rank: string) => {
      const after = battle(weak(where, rank), NP);
      const r = after.last!;
      expect(r.won, `${where} ${rank}: lost`).toBe(false);
      expect(r.cleared, `${where} ${rank}: under half cleared`).toBeLessThan(AFFIX_ASSUMED.minProgress);
      const base = RULES.hpLoss[0][where === "boss" ? 1 : 0], band = Math.max(0.05, Math.min(0.95, r.cleared));
      return { hpLost: r.hpLost, plain: base + Math.round((1 - band) * base) };
    };
    const factor = (where: Where, rank: string) => { const x = lost(where, rank); return x.hpLost / x.plain; };
    expect(factor("boss", "A2-1")).toBe(1);
    expect(factor("boss", "A3-1")).toBe(2);
    expect(factor("encounter", "A3-1")).toBe(1);
    expect(factor("encounter", "A4-1")).toBe(2);
    // A Combat node never, whatever is fought there.
    expect(factor("combat", "A4-1")).toBe(1);
    expect(factor("lastCombat", "A4-1")).toBe(1);
    // The Squad HP table itself reads the node: 10 at the First Plane Boss, 5 elsewhere (an Encounter included).
    expect(RULES.hpLoss[0]).toEqual([5, 10]);
  });
});

// --------------------------------------------------------------------------------------------- rules that name an enemy class

describe("rules that name an enemy class read the enemies", () => {
  const units = [{ uid: 1, name: "Welt", cost: 1, stars: 2, items: [], place: "on" as const, power: 100, lucky: 0.05, sharedBonds: 0 }];
  const ctx = (node: NodeContext): CombatCtx => ({ units, av: 150, boss: node.bossEnemy, waves: node.waves, bonds: 0, sharedBonds: 0, summons: 0, enemyStar: 1, since: () => 0 });
  const rules = (name: string, node: NodeContext) => combatRules([name], ctx(node), combatPromotion([name], []));
  const combat = describeNode({ kind: "Combat", plane: 0, lastCombat: false }), encounter = describeNode({ kind: "Encounter", plane: 0, lastCombat: false }), boss = describeNode({ kind: "Boss", plane: 0, lastCombat: false });
  // Crossed: a Boss-class enemy outside a Boss node, and followers inside one.
  const bossAtEncounter = nodeContext("Encounter", boss.plan), wavesAtBoss = nodeContext("Boss", combat.plan);

  it("Precise Demolition: the 50% cap belongs to the Boss enemy", () => {
    // "DMG up to 50% of Max HP can be dealt to the Boss Enemy." Without one, the strike is worth one enemy in five (ASSUMED, unchanged).
    expect(rules("Precise Demolition", combat).enemyMult).toBeCloseTo(0.8, 10);
    // An Encounter's ordinary waves are not a Boss (stage 1 handed this rule `boss: true` there; the run-level test below fails on it).
    expect(rules("Precise Demolition", encounter).enemyMult).toBeCloseTo(0.8, 10);
    expect(rules("Precise Demolition", boss).enemyMult).toBeCloseTo(0.5, 10);
    expect(rules("Precise Demolition", bossAtEncounter).enemyMult).toBeCloseTo(0.5, 10);
    expect(rules("Precise Demolition", wavesAtBoss).enemyMult).toBeCloseTo(0.8, 10);
  });

  it("Tactical Eyepiece: the larger Energy belongs to a defeated Boss enemy", () => {
    // "When ally squad defeats Normal/Elite and Boss enemies, regenerates 25%/75% Energy."
    const energy = (name: string, node: NodeContext) => rules(name, node).squad.energy;
    for (const name of ["Tactical Eyepiece", "Tactical Eyepiece+", "Tactical Eyepiece++"]) {
      expect(energy(name, combat), name).toBe(RULE_ASSUMED.eyepieceEnergy);
      // 30 at an Encounter, not 45.
      expect(energy(name, encounter), name).toBe(RULE_ASSUMED.eyepieceEnergy);
      expect(energy(name, boss), name).toBe(RULE_ASSUMED.eyepieceEnergy * 1.5);
      expect(energy(name, bossAtEncounter), name).toBe(RULE_ASSUMED.eyepieceEnergy * 1.5);
      expect(energy(name, wavesAtBoss), name).toBe(RULE_ASSUMED.eyepieceEnergy);
    }
    expect(RULE_ASSUMED.eyepieceEnergy).toBe(30);
  });

  it("Sucker Punch counts waves: two at an Encounter, one against a lone Boss", () => {
    // "At the start of each battle wave, deals 1000% base DMG to the enemy target with the highest Max HP…"
    const perWave = (1000 / 100) * RULE_ASSUMED.baseDmgShare;
    expect(rules("Sucker Punch", combat).enemyMult).toBeCloseTo(1 - 2 * perWave, 10);
    // Two waves at an Encounter, not one.
    expect(rules("Sucker Punch", encounter).enemyMult).toBeCloseTo(1 - 2 * perWave, 10);
    expect(rules("Sucker Punch", boss).enemyMult).toBeCloseTo(1 - perWave, 10);
    // Waves, not class and not node: a lone Boss enemy at an Encounter is one wave, waves at a Boss node are two.
    expect(rules("Sucker Punch", bossAtEncounter).enemyMult).toBeCloseTo(1 - perWave, 10);
    expect(rules("Sucker Punch", wavesAtBoss).enemyMult).toBeCloseTo(1 - 2 * perWave, 10);
    // A caller that gives no wave count gets the older reading: one for a Boss enemy, else two.
    const bare = (bossEnemy: boolean) => combatRules(["Sucker Punch"], { ...ctx(combat), boss: bossEnemy, waves: undefined }, new Map()).enemyMult;
    expect([bare(true), bare(false)]).toEqual([1 - perWave, 1 - 2 * perWave]);
    expect(RULE_ASSUMED.baseDmgShare).toBe(0.002);
  });

  it("the same three rules through a real run, into the enemies the fight is given", () => {
    const tp = (where: Where, name: string) => teamPower(at(where, { strategies: [rule(name)] }), NP);
    const hp = (where: Where, name?: string) => hpOf(built(at(where, { strategies: name ? [rule(name)] : [] })).input.enemies);
    // In TIMED's order: Strategy, Combat, last Combat, Encounter, Boss.
    // FAILS ON STAGE 1, all three, at the fourth place: the Encounter read 0.5, 0.98 and 45 there.
    expect(TIMED.map((where) => tp(where, "Precise Demolition").rules!.enemyMult)).toEqual([0.8, 0.8, 0.8, 0.8, 0.5]);
    expect(TIMED.map((where) => tp(where, "Sucker Punch").rules!.enemyMult)).toEqual([0.96, 0.96, 0.96, 0.96, 0.98]);
    expect(TIMED.map((where) => tp(where, "Tactical Eyepiece").rules!.squad.energy)).toEqual([30, 30, 30, 30, 45]);
    // An Encounter's enemies keep four fifths of their HP under Precise Demolition (stage 1: half).
    expect(hp("encounter", "Precise Demolition") / hp("encounter")).toBeCloseTo(0.8, 10);
    expect(hp("boss", "Precise Demolition") / hp("boss")).toBeCloseTo(0.5, 10);
    expect(hp("encounter", "Sucker Punch") / hp("encounter")).toBeCloseTo(0.96, 10);
    expect(hp("boss", "Sucker Punch") / hp("boss")).toBeCloseTo(0.98, 10);
    // Tactical Eyepiece reaches each fighter as starting Energy.
    const energy = (where: Where, name?: string) => built(at(where, { strategies: name ? [rule(name)] : [] })).input.allies[0].energy!;
    expect(energy("encounter", "Tactical Eyepiece") - energy("encounter")).toBe(30);
    expect(energy("boss", "Tactical Eyepiece") - energy("boss")).toBe(45);
  });

  it("AoE ATK: 'Increases DMG taken by Boss Enemies by 50%' needs a Boss enemy, and is 50% at each level that says so", () => {
    const state = (count: number): BondState => {
      const active = [...AOE.levels].reverse().find((l) => count >= l.count);
      return { bond: AOE, count, active, tier: active?.tier } as BondState;
    };
    const fx = (count: number, bossEnemy: boolean) => bondEffect(NP, state(count), { placed: [], nodes: 1, isBasic: () => false, boss: bossEnemy, storeLevel: 3 } as BondCtx);
    // Members' DMG Amplification is the level's own number; the Boss sentence is separate and goes to the squad.
    expect([2, 4, 6, 8].map((n) => fx(n, true).members.dmg)).toEqual([0.15, 0.3, 0.6, 1.2]);
    expect(fx(2, true).squad.dmg).toBeUndefined();
    // FAILS ON STAGE 1: 100% at level 6 and 150% at level 8 (50% was added for every level reached).
    expect([4, 6, 8].map((n) => fx(n, true).squad.dmg)).toEqual([0.5, 0.5, 0.5]);
    expect(AOE_BOSS_DMG_TAKEN).toBe(0.5);
    expect([2, 4, 6, 8].map((n) => fx(n, false).squad.dmg)).toEqual([undefined, undefined, undefined, undefined]);

    // Through a real run with four members deployed (level 4).
    const four = (where: Where) => at(where, { on: pad([unit(1, "Luocha"), unit(2, "Serval"), unit(3, "Robin")], 4), off: pad([unit(4, "Huohuo")], 6) });
    const squadDmg = (where: Where) => { const tp = teamPower(four(where), NP); expect(tp.bonds.find((b) => b.bond.name === "AoE ATK")?.count, where).toBe(4); return tp.effects.find((e) => e.bond === "AoE ATK")!.squad.dmg; };
    expect(squadDmg("boss")).toBe(0.5);
    // FAILS ON STAGE 1: 50% at an Encounter, where no Boss enemy is fought.
    expect(squadDmg("encounter")).toBeUndefined();
    expect(squadDmg("combat")).toBeUndefined();
    expect(squadDmg("lastCombat")).toBeUndefined();
    // And it reaches the fighter: Luocha's DMG Amplification is 0.5 higher at the Boss than at the Encounter, all else equal.
    const dmg = (where: Where) => teamPower(four(where), NP).per.find((p) => p.name === "Luocha")!.stats.dmg;
    // The plain squad of the other tests has no AoE ATK member, so nothing there is moved by this Bond.
    expect(teamPower(at("boss"), NP).bonds.some((b) => b.bond.name === "AoE ATK")).toBe(false);
    expect(dmg("boss") - dmg("encounter")).toBeCloseTo(0.5, 10);
    expect(dmg("encounter") - dmg("combat")).toBeCloseTo(0, 10);
  });
});

// --------------------------------------------------------------------------------------------- the fight itself

describe("in the fight: the node's flag and each enemy's class do different things", () => {
  // The striker acts every 50 Action Value (SPD 200) and deals 1,000 a hit; nothing is rolled (flat).
  const fight = (o: Partial<FightIn> & Pick<FightIn, "enemies" | "boss">): FightIn => ({ allies: [fa("Striker", 1000, 1, { maxHp: 1e6 })], limit: 300, reviveCost: 15, flat: true, ...o });
  const rng = () => { let s = 7; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };
  const instant = (out: ReturnType<typeof simulateFight>) => out.events.find((e) => e.kind === "ultimate" && !e.from);
  const idOf = (out: ReturnType<typeof simulateFight>, name: string) => out.units.find((u) => u.name === name)!.id;

  it("Ultimate Instant follows the node (FightIn.boss), not the enemy (EnemyIn.boss)", () => {
    const waves = () => [fe("A", 1e7), fe("B", 1e7), fe("C", 1e7, { wave: 2 })];
    const lone = () => [fe("Tyrant", 1e7, { boss: true, phases: 2 })];
    // The striker's own turn hits, in order (Break DMG is another effect of the same attack).
    const turnHits = (out: ReturnType<typeof simulateFight>) => out.events.filter((e) => e.kind === "hit" && e.effect === `${idOf(out, "Striker")}:turn`);
    /** Each turn hit of `a` against the same hit of `b`: the two fights differ in the node flag only. */
    const ratios = (a: ReturnType<typeof simulateFight>, b: ReturnType<typeof simulateFight>) => {
      const x = turnHits(a), y = turnHits(b);
      expect(x.length).toBe(y.length);
      expect(x.map((e) => e.t)).toEqual(y.map((e) => e.t));
      return x.map((e, i) => Math.round((e.amount! / y[i].amount!) * 1e6) / 1e6);
    };
    // A Boss node fought against ordinary waves: Ultimate Instant once fewer than 100 are left, and DMG is doubled from then on.
    const nodeOnly = simulateFight(fight({ enemies: waves(), boss: true }), rng());
    const neither = simulateFight(fight({ enemies: waves(), boss: false }), rng());
    const start = instant(nodeOnly)!;
    expect(start).toBeDefined();
    // 300 on the clock: under 100 left from just after 200, so the hits at 50, 100, 150 and 200 are as they were and those at 250 and 300 (the last moment) are doubled.
    expect(start.t).toBeGreaterThan(200);
    expect(start.t).toBeLessThanOrEqual(250);
    expect(turnHits(nodeOnly).map((e) => e.t)).toEqual([50, 100, 150, 200, 250, 300]);
    expect(ratios(nodeOnly, neither)).toEqual([1, 1, 1, 1, 2, 2]);
    expect(instant(neither)).toBeUndefined();
    // A Boss-class enemy outside a Boss node: no Ultimate Instant however little is left, and it is a Boss all the same.
    const classOnly = simulateFight(fight({ enemies: lone(), boss: false }), rng());
    const both = simulateFight(fight({ enemies: lone(), boss: true }), rng());
    expect(instant(classOnly)).toBeUndefined();
    expect(classOnly.avLeft).toBe(0);
    expect(classOnly.units.find((u) => u.name === "Tyrant")).toMatchObject({ boss: true, phases: 2 });
    // The same enemy at a Boss node, as a Boss node is really built: the last two hits are doubled there and only there.
    expect(instant(both)).toBeDefined();
    expect(ratios(both, classOnly)).toEqual([1, 1, 1, 1, 2, 2]);
    // Neither: an Encounter as it is assembled, lost on the clock. Under 100 left for a third of it, and no Ultimate Instant.
    const [stepped, dice] = step(at("encounter", { on: pad([unit(1, "Welt", 1)], 4), off: pad([], 6) }));
    const encounter = simulateFight(buildFight(stepped, NP, teamPower(stepped, NP), "Encounter", dice).input, dice);
    expect(encounter.won).toBe(false);
    expect(instant(encounter)).toBeUndefined();
    const [bossStep, bossDice] = step(at("boss", { on: pad([unit(1, "Welt", 1)], 4), off: pad([], 6) }));
    expect(instant(simulateFight(buildFight(bossStep, NP, teamPower(bossStep, NP), "Boss", bossDice).input, bossDice))).toBeDefined();
  });

  it("a Boss enemy has phases, at any node, and a follower has none", () => {
    for (const node of [false, true]) {
      // 1,000 per hit against 4,000, over long before Ultimate Instant could start: the second phase starts at half.
      const out = simulateFight(fight({ enemies: [fe("Tyrant", 4000, { boss: true, phases: 2, atk: 1 })], boss: node, limit: 1000 }), rng());
      expect(out.events.filter((e) => e.kind === "phase" && e.to === idOf(out, "Tyrant")).length, `node flag ${node}`).toBe(1);
      expect(out.events.some((e) => e.kind === "ultimate"), `node flag ${node}: no Ultimate Instant in this fight`).toBe(false);
      const follower = simulateFight(fight({ enemies: [fe("Grunt", 4000, { atk: 1 })], boss: node, limit: 1000 }), rng());
      expect(follower.events.some((e) => e.kind === "phase"), `node flag ${node}: no phases`).toBe(false);
      expect(follower.won && out.won, `node flag ${node}: both won`).toBe(true);
    }
  });

  it("Blazing Vengeance: a follower's death enrages the others, a Boss enemy's does not, whatever the node", () => {
    // "When a non-boss enemy is eliminated, increases damage dealt by other enemies on the field by 8% for 1 turn(s)."
    // The striker kills the weakest enemy with the first hit. The survivor's hits are compared with the same fight
    // without the affix: the first one after the death is 8% higher, the next is not.
    const survivorHits = (boss: boolean, enemies: EnemyIn[], affixes: string[]) => {
      const out = simulateFight(fight({ enemies, boss, affixes, limit: 400 }), rng());
      const death = out.events.find((e) => e.kind === "kill" && e.to === idOf(out, "First"))!;
      expect(death, "the weakest enemy dies first").toBeDefined();
      return out.events.filter((e) => e.kind === "hit" && e.from === idOf(out, "Survivor") && e.seq! > death.seq!).map((e) => e.amount!);
    };
    const ratio = (boss: boolean, enemies: () => EnemyIn[]) => {
      const plain = survivorHits(boss, enemies(), []), raged = survivorHits(boss, enemies(), ["Blazing Vengeance"]);
      expect(plain.length).toBeGreaterThan(2);
      expect(raged.length).toBe(plain.length);
      return raged.slice(0, 3).map((x, i) => Math.round((x / plain[i]) * 1e6) / 1e6);
    };
    // Followers in a Boss node: a follower dies, the Boss enemy next to it hits 8% harder once.
    const followerDies = () => [fe("First", 500, { atk: 50 }), fe("Survivor", 1e7, { boss: true, phases: 2, atk: 200 })];
    expect(ratio(true, followerDies)).toEqual([1.08, 1, 1]);
    // The same two outside a Boss node: the same. The node does not matter.
    expect(ratio(false, followerDies)).toEqual([1.08, 1, 1]);
    // A Boss-class enemy dies, outside a Boss node and inside one: the follower next to it is not enraged.
    const bossDies = () => [fe("First", 500, { boss: true, phases: 2, atk: 50 }), fe("Survivor", 1e7, { atk: 200 })];
    expect(ratio(false, bossDies)).toEqual([1, 1, 1]);
    expect(ratio(true, bossDies)).toEqual([1, 1, 1]);
    // An Elite is a follower too.
    const eliteDies = () => [fe("First", 500, { elite: true, atk: 50 }), fe("Survivor", 1e7, { atk: 200 })];
    expect(ratio(false, eliteDies)).toEqual([1.08, 1, 1]);
  });

  it("the kit's reference fight is shaped by the enemy's class, so an Encounter measures like a Combat node", () => {
    // Feixiao's kit (Follow-Up ATK, Ultimate) is sized against a wave where waves are fought and against one Boss where a
    // Boss is. An Encounter and a Combat node of the same plane share countdown and enemies, so her ordinary hit is the same.
    const hit = (where: Where) => built(at(where)).input.allies.find((a) => a.name === "Feixiao")!.hit;
    expect(hit("encounter")).toBeCloseTo(hit("combat"), 9);
    expect(Math.abs(hit("boss") / hit("combat") - 1)).toBeGreaterThan(0.01);
  });
});
