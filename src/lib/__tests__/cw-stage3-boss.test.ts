/**
 * Stage 3b: the Boss node's strength (MODEL.kind.boss 1.2 -> 1.6, the human's decision of 2026-12-23).
 *
 * On the real snapshot Boss nodes were won more often than Combat nodes (A6-1 Plane 1, 87% against 72%); with 1.6 they
 * are level or harder on Planes 1 and 2, within noise (docs/CURRENCY_WARS_STAGE3.md, "Tuning difficulty"). That win-rate
 * rule is a fact about the real roster and is checked on the snapshot only. It is NOT asserted here: on the offline
 * rosters the Boss is won more often than Combat at every value scanned up to 2.0, because their difficulty table has
 * only A0 rows (cw-stage3-balance.test.ts).
 *
 * What is checked offline is the mechanism, on both offline packs and on all three planes. Progression, board and rank
 * are held fixed: every kind is read at the plane's Boss node (so the Combat there is an ordinary, non-Elite Combat),
 * at A0-1, with no affix, Strategy, Environment, Frenzy or companion. Then:
 * - a Boss node's strength is exactly 1.6/0.95 times the ordinary Combat strength at the same point;
 * - the Boss fight's total enemy HP is that times the Boss countdown over the Combat countdown (RULES.actionValue),
 *   because enemy HP is sized from the node's own base Action Value (fight/opposition.ts);
 * - ordinary Combat, Strategy, Encounter (easy and hard) and Reward strengths are the values recorded on 5eac971
 *   (MODEL.kind.boss 1.2), so the change touched the Boss node only.
 */
import { describe, expect, it } from "vitest";
import { buildFight, enemyPower, MODEL, newRun, nodeKind, RULES, teamPower, type RunState } from "../currencywars/run";
import type { NodeKind } from "../currencywars/fight/nodeContext";
import type { CwPack } from "../currencywars/sim";
import { PACK } from "./fixtures/cw/packs";
import { STAGE2_PACK } from "./fixtures/cw/roster-stage2";

const BOSS = 1.6, COMBAT = 0.95, OLD_BOSS = 1.2;

/** The plane's Boss node at A0-1, with every unrelated modifier removed. */
function at(pack: CwPack, plane: number): RunState {
  const s = newRun(pack, "boss0", "A0-1");
  const out: RunState = { ...s, phase: "prep", plane, node: RULES.planes[plane].length - 1, affixes: [], affixOff: [], strategies: [], extraDifficulty: 0, environment: null, encounter: "easy" };
  delete out.escapade;
  delete out.frenzy;
  return out;
}

/** Recorded on 5eac971 (MODEL.kind.boss 1.2): Combat, Strategy, easy Encounter, hard Encounter, Reward, and the old Boss. */
const RECORDED: Record<string, number[][]> = {
  PACK: [
    [1070.077673552996, 1070.077673552996, 963.0699061976964, 1391.1009756188946, 337.919265332525, 1351.6770613301],
    [1910.757454266145, 1910.757454266145, 1719.6817088395308, 2483.9846905459885, 603.3970908208879, 2413.5883632835516],
    [2635.7722017457118, 2635.7722017457118, 2372.1949815711414, 3426.5038622694256, 832.3491163407513, 3329.396465363005],
  ],
  STAGE2_PACK: [
    [795.367612181518, 795.367612181518, 715.8308509633662, 1033.9778958359732, 251.1687196362688, 1004.6748785450752],
    [1216.9798711878993, 1216.9798711878993, 1095.2818840691093, 1582.073832544269, 384.30943300670504, 1537.2377320268201],
    [1541.0361392135144, 1541.0361392135144, 1386.9325252921628, 2003.3469809775686, 486.6429913305835, 1946.571965322334],
  ],
};

const PACKS = [["PACK", PACK], ["STAGE2_PACK", STAGE2_PACK]] as const;
const totalHp = (s: RunState, pack: CwPack, kind: NodeKind) => buildFight(s, pack, teamPower(s, pack), kind, () => 0.5).input.enemies.reduce((n, e) => n + e.hp, 0);
const near = (a: number, b: number) => expect(a / b).toBeCloseTo(1, 12);

describe("Currency Wars stage 3b Boss strength", () => {
  it("the model holds the chosen values: Boss 1.6 (was 1.2), Combat 0.95", () => {
    expect(MODEL.kind).toEqual({ combat: COMBAT, boss: BOSS });
  });

  for (const [name, pack] of PACKS) {
    for (const plane of [0, 1, 2]) {
      it(`${name}, plane ${plane + 1}: a Boss node is 1.6/0.95 of the ordinary Combat at the same point, in strength and in HP over its countdown`, () => {
        const s = at(pack, plane);
        expect(nodeKind(s)).toBe("Boss");
        const combat = enemyPower(s, pack, "Combat"), boss = enemyPower(s, pack, "Boss");
        near(boss / combat, BOSS / COMBAT);
        near(enemyPower(s, pack), boss);
        // HP: the same ratio times the Boss node's base Action Value over the Combat node's.
        const [combatAv, bossAv] = RULES.actionValue[plane];
        near(totalHp(s, pack, "Boss") / totalHp(s, pack, "Combat"), (BOSS / COMBAT) * (bossAv / combatAv));
        // The ordinary Combat fight here has no Elite and no affix enemy: five Normals.
        const enemies = buildFight(s, pack, teamPower(s, pack), "Combat", () => 0.5).input.enemies;
        expect(enemies.map((e) => [!!e.elite, !!e.boss])).toEqual(Array(5).fill([false, false]));
      });

      it(`${name}, plane ${plane + 1}: Combat, Strategy, Encounter and Reward strengths are unchanged from 5eac971; only the Boss moved`, () => {
        const s = at(pack, plane);
        const [combat, strategy, easy, hard, reward, oldBoss] = RECORDED[name][plane];
        near(enemyPower(s, pack, "Combat"), combat);
        near(enemyPower(s, pack, "Strategy"), strategy);
        near(enemyPower(s, pack, "Encounter"), easy);
        near(enemyPower({ ...s, encounter: "hard" }, pack, "Encounter"), hard);
        near(enemyPower(s, pack, "Reward"), reward);
        near(enemyPower(s, pack, "Boss"), oldBoss * (BOSS / OLD_BOSS));
      });
    }
  }
});
