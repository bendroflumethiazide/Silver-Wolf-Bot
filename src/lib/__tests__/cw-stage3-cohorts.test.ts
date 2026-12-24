/**
 * Stage 3: "a sensible player usually clears A0" is asserted on the cohort it is meant for.
 *
 * The assertion "more than half of the sensible runs clear, fewer than a fifth of the passive ones" was first written
 * for PACK (currencywars-run.test.ts). PACK has base stats and no ability pages: every character is a bare strength
 * number, so the battle engine plays no kit, no Energy and no Ultimate for it. Stage 2 corrected the countdown and left
 * PACK clearing 12 of 40 (6 since stage 3b's Boss value); that list stays pinned there, seed by seed, as a record and
 * not as a target. Tuning enemies until PACK cleared half would tune them to a roster that cannot cast an Ultimate.
 *
 * STAGE2_PACK is the offline roster with ability pages (fixtures/cw/roster-stage2.ts): the same rules and seeds, with
 * kits the engine reads. That is the cohort the "more than half" sentence describes, so it is checked here live, on the
 * current code, every run (not read from a recorded file).
 */
import { describe, expect, it } from "vitest";
import { cohortOn } from "./fixtures/cw/cohorts";
import { PACK } from "./fixtures/cw/packs";
import { STAGE2_PACK } from "./fixtures/cw/roster-stage2";
import { COHORT_SEEDS } from "./fixtures/cw/scenarios";

describe("Currency Wars stage 3 cohorts", () => {
  it("on STAGE2_PACK, more than half of 40 sensible A0-1 runs clear and fewer than a fifth of the passive ones; the same seeds replay", () => {
    expect(COHORT_SEEDS).toEqual(Array.from({ length: 40 }, (_, i) => `s${i}`));
    const smart = cohortOn(STAGE2_PACK, true), passive = cohortOn(STAGE2_PACK, false);
    for (const c of [smart, passive]) {
      expect(c.of).toBe(40);
      expect(c.allOver).toBe(true);
      expect(c.runs.map((r) => r.seed)).toEqual(COHORT_SEEDS);
    }
    expect(smart.rate).toBeGreaterThan(0.5);
    expect(passive.rate).toBeLessThan(0.2);
    // Deterministic: the same seed plays the same run.
    expect(cohortOn(STAGE2_PACK, true).runs).toEqual(smart.runs);
  }, 120_000);

  it("the two rosters differ the way the doc says: PACK has no ability pages, STAGE2_PACK has one for every character", () => {
    const pages = (p: typeof PACK) => p.characters.filter((c) => (p.info?.[c.name]?.abilities?.length ?? 0) > 0).length;
    expect(pages(PACK)).toBe(0);
    expect(STAGE2_PACK.characters.length).toBeGreaterThan(0);
    expect(pages(STAGE2_PACK)).toBe(STAGE2_PACK.characters.length);
  });
});
