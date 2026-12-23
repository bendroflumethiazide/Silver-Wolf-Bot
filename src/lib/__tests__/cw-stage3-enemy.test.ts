import { expect, it } from "vitest";
import { ENEMY_ASSUMED } from "../currencywars/enemies";
import { ENGINE_ASSUMED } from "../currencywars/engine";
import { ESCAPADE_ASSUMED } from "../currencywars/escapade";
import { battle, buildFight, enemyFactors, enemyPower, enemyStrengthOf, fightOdds, teamPower } from "../currencywars/run";
import { SCENARIOS, SP } from "./fixtures/cw/scenarios";

const board = () => SCENARIOS.find(sc => sc.name === "main-twin-dragons")!.state();

it.each([["odds0", true], ["odds2", false]] as const)("combines the rule, Chip, GM HP and known Trotter exactly once for %s", (seed, trotter) => {
  const s = board();
  s.seed = seed;
  s.advantage = ["fauna"];
  s.rank = "A2-1";
  s.strategies = [{ name: "Precise Demolition", rarity: "Silver", planes: [1, 2, 3], effect: "" }];
  s.on[1]!.items = ["Cracking Chip Lv. 3", "Administrator Glo⬛!?"];
  s.rule = { gmHp: 75 };
  const tp = teamPower(s, SP);
  expect(tp.rules?.enemyMult).toBe(0.8);
  const ordinary = enemyPower(s, SP) * 0.8 * 0.84 * 0.75;
  const expected = ordinary * (trotter ? ESCAPADE_ASSUMED.trotterMult : 1);
  const report = battle(s, SP).last!;
  expect(report.trotter).toBe(trotter);
  expect(report.enemy).toBeCloseTo(expected, 10);
  expect(enemyStrengthOf(s, SP, tp).enemy).toBeCloseTo(ordinary, 10);
  const { input } = buildFight(s, SP, tp, "Combat", () => 0.5, trotter);
  const hp = input.enemies.reduce((sum, e) => sum + e.hp, 0);
  expect(hp).toBeCloseTo(expected * 1.25 * ENEMY_ASSUMED.hpScale * ENGINE_ASSUMED.dmgScale, 8);
});

it("exposes the table HP percentage and the ASSUMED percentage used by the fight", () => {
  const s = { ...board(), rank: "A2-1" };
  const factors = enemyFactors(s, SP);
  expect(factors.boost.hp).toBe(66);
  expect(factors.appliedHp).toBeCloseTo(100 * (1.66 ** ENEMY_ASSUMED.hpExponent - 1));
  const base = { ...s, rank: "A0-1" };
  expect(enemyFactors(base, SP).boost.hp).toBe(5);
  expect(enemyPower(s, SP) / enemyPower(base, SP)).toBeCloseTo((1 + factors.appliedHp / 100) / 1.05 ** ENEMY_ASSUMED.hpExponent);
});

it("previews the last Combat created when Planet of Entertainment converts later nodes", () => {
  const s = board();
  s.strategies = [{ name: "Resolution: Planet of Entertainment", rarity: "Prismatic", planes: [1], effect: "" }];
  s.gold = 180;
  const result = battle(s, SP);
  expect(result.layout![1][3]).toBe("Reward");
  expect(result.last!.enemy).toBe(enemyPower(s, SP));
  expect(fightOdds(s, SP, 40)).toEqual(fightOdds({ ...s, layout: result.layout }, SP, 40));
  expect(result.last!.chance).toBe(fightOdds(s, SP, 40).win);
});
