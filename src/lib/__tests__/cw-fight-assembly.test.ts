import { describe, expect, it } from "vitest";
import { profileFactor } from "../currencywars/engine";
import { assembleFight } from "../currencywars/fight/assemble";
import { describeNode } from "../currencywars/fight/nodeContext";
import { buildOpposition, countdown, enemySpeed, type OppositionContext } from "../currencywars/fight/opposition";
import { resolveSquad, squadNode, type SquadContext } from "../currencywars/fight/squad";
import type { CwPack } from "../currencywars/sim";

const pack: CwPack = {
  season: "test", version: "test", fetchedAt: "", source: "", license: "",
  characters: [{ name: "Pilot", cost: 2 }], bonds: [], odds: [], oddsFrom: "",
  info: {
    Pilot: { cost: 2, field: "both", roles: [], bonds: [], onField: [100], offField: [80], hp: [50], spd: [25] },
  },
  equipment: { basic: [{ name: "Gloves", tags: [], stats: "On-Field Strength 25%" }], advanced: [] },
};

// The squad context in the form every caller used before stage 2: the `boss` flag and no `node`. The tests below
// that were written then run on it unchanged.
function squadContext(): SquadContext {
  return {
    placed: [{ u: { uid: 7, name: "Pilot", cost: 2, stars: 1, items: ["Gloves"] }, place: "on" }],
    touched: [], bondContext: { nodes: 1, storeLevel: 3, isBasic: (item) => item === "Gloves" },
    boss: false, av: 300, aha: null, ahaItems: [],
    holders: new Set([7]), store: { on: 0, off: 0, dmg: 0, spd: 0, mit: 0, lucky: 0 },
    express: { express: 0, consumed: 0, enh: { fuel: 0, rail: 0, spd: 0 } }, robot: null,
    whimsy: 0, advantage: {}, battlePrep: false, plotBondCategory: "Plot Armor", rollCall7: false,
  };
}

function opposition(): OppositionContext {
  return {
    kind: "Combat", plane: 0, countdown: { base: 300, affix: 0, limit: 300 }, boost: { atk: 0, hp: 0, spd: 0 },
    active: [], siphoned: 0, frenzied: false, companion: 1, weakened: 0, strength: 100, trotterMult: 1,
    opponent: { name: "Test", normals: ["A", "B"], elites: ["C"], bosses: ["D", "E"] },
    hardEncounter: false, lastCombat: false,
  };
}

describe("fight assembly from plain combat inputs", () => {
  it("uses the equipment and page stats for a fighter with no kit moves", () => {
    const ctx = squadContext();
    const squad = resolveSquad(pack, ctx);
    // 100 Strength, 25% from equipment, 50% HP weighted at half for display.
    expect(squad.raw).toBe(156.25);
    expect(squad.per[0].stats.on).toBe(0.25);
    const { input } = assembleFight({
      squad, opposition: opposition(),
      rank: 3, actionRecovery: false, idleItems: 2,
    }, () => 0);
    expect(input.allies).toHaveLength(1);
    expect(input.allies[0]).toMatchObject({
      name: "Pilot", place: "on", hit: 1250, spd: 0.25, maxHp: 1800, plotArmor: true, items: 1,
    });
    expect(input).toMatchObject({ limit: 300, boss: false, reviveCost: 35, idleItems: 2 });
    expect(input.enemies).toHaveLength(5);
  });

  it("takes the node as a legacy boss flag or as a node context, and the node context wins (defect 3)", () => {
    // Two things that read the node differently: equipment that names "Encounter and Boss Nodes" (the node's type),
    // and the AoE ATK Bond's "DMG taken by Boss Enemies" (the enemy's class). The Pilot is not a member of the Bond,
    // so the only thing it gives here is its squad-wide Boss bonus.
    const level = { count: 4, effect: "30% DMG Amplification. Increases DMG taken by Boss Enemies by 50%.", tier: "silver" } as const;
    const aoe = { name: "AoE ATK", category: "School", members: ["Somebody else"], summary: "", levels: [level] } as CwPack["bonds"][number];
    const nodes: CwPack = {
      ...pack, bonds: [aoe],
      equipment: { ...pack.equipment!, advanced: [{
        name: "Node Blade", tags: [], stats: [], users: [], recipe: ["Gloves", "Gloves"],
        effect: "The wearer's DMG Amplification increases by 20%/30%, and they gain an additional 12%/18% in Encounter and Boss Nodes.",
      }] },
    };
    const read = (where: Pick<SquadContext, "node" | "boss">) => {
      // Only what `where` says about the node: the base context's own flag is taken out first.
      const base: Partial<SquadContext> = squadContext();
      delete base.boss;
      const squad = resolveSquad(nodes, {
        ...base, ...where,
        placed: [{ u: { uid: 7, name: "Pilot", cost: 2, stars: 1, items: ["Node Blade"] }, place: "on" }],
        touched: [{ bond: aoe, count: 4, active: level, next: null, tier: "silver" }],
      } as SquadContext);
      // The Pilot's DMG Amplification: the Blade's own amounts and whatever the Bond gives the squad.
      return { dmg: Math.round(squad.per[0].stats.dmg * 1e9) / 1e9, bossBonus: squad.effects[0].squad.dmg ?? 0 };
    };
    const node = (kind: "Combat" | "Encounter" | "Boss") => describeNode({ kind, plane: 0, lastCombat: false });
    // The legacy flag is one answer to both questions, as it always was: true is a Boss node against a Boss enemy,
    // false a Combat node against ordinary waves.
    expect(squadNode({ boss: true })).toEqual(node("Boss"));
    expect(squadNode({ boss: false })).toEqual(node("Combat"));
    expect(read({ boss: true })).toEqual({ dmg: 0.82, bossBonus: 0.5 }); // 20% + 12% from the Blade, 50% from the Bond
    expect(read({ boss: false })).toEqual({ dmg: 0.2, bossBonus: 0 });
    // The same two through the node context, which gives the same result.
    expect(read({ node: node("Boss") })).toEqual(read({ boss: true }));
    expect(read({ node: node("Combat") })).toEqual(read({ boss: false }));
    // Only the node context can say "Encounter": the equipment's node clause counts and no Boss enemy is there.
    expect(read({ node: node("Encounter") })).toEqual({ dmg: 0.32, bossBonus: 0 });
    // Precedence: with both given the node context is read and the flag is not, whichever way they disagree.
    expect(squadNode({ node: node("Encounter"), boss: true })).toEqual(node("Encounter"));
    expect(read({ node: node("Encounter"), boss: true })).toEqual(read({ node: node("Encounter") }));
    expect(read({ node: node("Combat"), boss: true })).toEqual(read({ boss: false }));
    expect(read({ node: node("Boss"), boss: false })).toEqual(read({ boss: true }));
  });

  it("applies Plot Armor before evaluating rules for allies and enemies", () => {
    const ctx = squadContext();
    const squad = resolveSquad(pack, {
      ...ctx,
      plotBonus: () => ({ strength: 0.25, spd: 0 }),
      resolveRules: (units) => {
        // Rule transfers use the 100 base with +25% equipment and +25% Plot Armor. HP is display-only.
        expect(units[0]).toMatchObject({ uid: 7, power: 150 });
        return { squad: { spd: 0.25 }, per: new Map(), starUp: new Map(), enemyMult: 0.5, reviveCut: 5, notes: [] };
      },
    });
    const { input } = assembleFight({
      squad, opposition: { ...opposition(), trotterMult: 0.5 },
      rank: 1, actionRecovery: false, idleItems: 0,
    }, () => 0);
    expect(input.allies[0].hit).toBeCloseTo(1500);
    expect(input.allies[0].spd).toBe(0.5);
    expect(input.reviveCost).toBe(10);
    expect(input.enemies[0].hp).toBeCloseTo(162);
  });

  it("returns the countdown as base, affix delta and limit for both columns, and none for Reward nodes", () => {
    // Corrected in stage 2 (defect 10): these expected twice the table's value (base 300 and 360). The table's value
    // is the whole countdown, and each affix is applied to it once.
    const av = [150, 180];
    expect(countdown("Combat", av, [])).toEqual({ base: 150, affix: 0, limit: 150 });
    expect(countdown("Boss", av, [])).toEqual({ base: 180, affix: 0, limit: 180 });
    expect(countdown("Boss", av, ["Showdown Impending"])).toEqual({ base: 180, affix: -30, limit: 150 });
    expect(countdown("Encounter", av, ["Showdown Impending"])).toEqual({ base: 150, affix: 20, limit: 170 });
    expect(countdown("Strategy", av, ["Satisfying Brawl"])).toEqual({ base: 150, affix: -30, limit: 120 });
    expect(countdown("Boss", av, ["Showdown Impending", "Satisfying Brawl"])).toEqual({ base: 180, affix: -10, limit: 170 });
    expect(countdown("Reward", av, [])).toBeNull();
  });

  it("gives the fight the effective limit and sizes enemy HP from the base (defect 14)", () => {
    const squad = resolveSquad(pack, squadContext());
    const build = (affix: number) => assembleFight({
      squad, opposition: { ...opposition(), countdown: { base: 300, affix, limit: 300 + affix } },
      rank: 1, actionRecovery: false, idleItems: 0,
    }, () => 0).input;
    const plain = build(0), shorter = build(-30), longer = build(20);
    expect([plain.limit, shorter.limit, longer.limit]).toEqual([300, 270, 320]);
    // 2.0.1 sized HP from the limit, so a shorter clock also meant 10% less HP to remove.
    expect(shorter.enemies.map((e) => e.hp)).toEqual(plain.enemies.map((e) => e.hp));
    expect(longer.enemies.map((e) => e.hp)).toEqual(plain.enemies.map((e) => e.hp));
  });

  it("measures a kit over the node's own countdown, so a countdown affix cannot resize its hits (defect 14)", () => {
    // A kit sized by the reference fight (no wiki numbers): an Ultimate every 120 Energy.
    const profile = { ult: { cost: 120, aoe: false } };
    const squad = resolveSquad(pack, squadContext());
    const pilot = { ...squad.per[0], profile, measurement: { wiki: false, rel: 1, relRaw: 1, growth: 1, scale: 1, power: 1 } };
    const build = (affix: number) => assembleFight({
      squad: { ...squad, per: [pilot] }, opposition: { ...opposition(), countdown: { base: 300, affix, limit: 300 + affix } },
      rank: 1, actionRecovery: false, idleItems: 0,
    }, () => 0).input;
    const measured = (limit: number) => profileFactor(profile, { limit, spd: pilot.referenceSpd, boss: false, enemySpd: enemySpeed(opposition(), "normal"), energy: pilot.energy });
    // The measurement does depend on the length of the fight, and 2.0.1 passed it the changed limit: over 320 this
    // kit's share comes out different than over 300 (over 270 it happens to come out the same, so only +20 shows it).
    expect(measured(320)).not.toBe(measured(300));
    const plain = build(0);
    expect(plain.allies[0].hit).toBeCloseTo(1250 / measured(300));
    expect([build(-30).limit, build(20).limit]).toEqual([270, 320]);
    expect(build(-30).allies[0].hit).toBe(plain.allies[0].hit);
    expect(build(20).allies[0].hit).toBe(plain.allies[0].hit);
  });

  it("draws the five wave members before rolling for Time Assassin on the same stream", () => {
    const rolls = [0.9, 0.1, 0.8, 0.2, 0.7, 0.4, 0.6];
    const { enemies, enemyNames } = buildOpposition({ ...opposition(), active: ["Time Assassin"] }, () => rolls.shift()!);
    expect(rolls).toEqual([0.6]);
    expect(enemyNames).toEqual(["B", "A"]);
    expect(enemies.map((e) => [e.name, e.wave])).toEqual([
      ["B", 1], ["A", 1], ["B", 1], ["A", 2], ["B", 2], ["Time Assassin", 1],
    ]);
    expect(enemies[0].hp).toBeCloseTo(648);
    expect(enemies[0].atk).toBeCloseTo(196);
    expect(enemies[0].spd).toBe(95);
    expect(enemies[5]).toMatchObject({ atk: 0, assassin: "time" });
  });

  it("builds a weakened third-plane boss with no random draws", () => {
    const ctx: OppositionContext = { ...opposition(), plane: 2, kind: "Boss", weakened: 0.25, gmHp: 200 };
    const result = buildOpposition(ctx, () => { throw new Error("unexpected boss RNG draw"); });
    expect(result.weak).toBe(0.25);
    expect(result.enemyNames).toEqual(["D + E"]);
    expect(result.enemies).toEqual([
      { name: "D + E", boss: true, hp: 4860, atk: 504, spd: 86.25, wave: 1, phases: 3 },
    ]);
  });
});
