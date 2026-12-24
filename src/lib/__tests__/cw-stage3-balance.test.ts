/**
 * Stage 3 balance: why the offline rosters are not tuning targets (docs/CURRENCY_WARS_STAGE3.md, "Tuning difficulty").
 *
 * The offline rosters take their difficulty table from the fixture wiki page (packs.ts OPP), which lists A0-1 and A0-2
 * only. At A2-1 to A8-1 the enemy difficulty level is therefore A0-1's, so the wiki's rank HP boosts, and with them
 * ENEMY_ASSUMED.hpExponent, do not change enemy HP by rank offline. If the fixture ever gains those rows, this test
 * fails: the offline scan in the doc was measured without them. The offline rosters are therefore not tuning targets;
 * the difficulty was set on the real wiki snapshot.
 */
import { describe, expect, it } from "vitest";
import { ENEMY_ASSUMED } from "../currencywars/enemies";
import { enemyFactors, MODEL, newRun } from "../currencywars/run";
import { PACK } from "./fixtures/cw/packs";
import { STAGE2_PACK } from "./fixtures/cw/roster-stage2";

const RANKS = ["A0-1", "A2-1", "A4-1", "A6-1", "A8-1"];

describe("Currency Wars stage 3 balance", () => {
  it("offline, the difficulty table stops at A0-2, so enemy level and HP boost do not grow with the rank", () => {
    for (const pack of [PACK, STAGE2_PACK]) {
      expect((pack.difficulty ?? []).map((d) => d.id)).toEqual(["A0-1", "A0-2"]);
      for (const plane of [0, 1, 2]) {
        const at = RANKS.map((rank) => enemyFactors({ ...newRun(pack, "s0", rank), plane, node: 0 }, pack, "Combat"));
        expect(at.map((f) => f.level)).toEqual(RANKS.map(() => 1));
        expect(new Set(at.map((f) => f.hpFactor)).size).toBe(1);
        expect(at[0].hpFactor).toBeCloseTo((1 + at[0].boost.hp / 100) ** ENEMY_ASSUMED.hpExponent, 12);
      }
    }
  });

  it("the enemy values are the ones the human chose in stage 3b: only the Boss node moved, 1.2 -> 1.6", () => {
    // hpScale, hpExponent and Combat are 2.0.1's. MODEL.kind.boss was 1.2 until stage 3b; the human chose 1.6 on
    // 2026-12-23 so that Boss nodes are no longer won more often than Combat nodes on the real roster's Planes 1 and 2
    // (docs/CURRENCY_WARS_STAGE3.md, "Tuning difficulty"). A later change has to come with its own reason.
    expect([ENEMY_ASSUMED.hpScale, ENEMY_ASSUMED.hpExponent, MODEL.kind.combat, MODEL.kind.boss]).toEqual([1.08, 0.36, 0.95, 1.6]);
  });
});
