import type { FightIn } from "../../../currencywars/engine";

/**
 * The generic Energy values of stages 1 and 2 (start at half the cost, 30 per own action, 10 per incoming hit), which
 * stage 3 replaced in fight/energy.ts GENERIC_ENERGY (defect 1: they were chosen for the doubled countdowns).
 *
 * Hand-written fights whose subject is not the generic Energy (a sentence, a summon, a team effect, an Elation trigger,
 * a claim's witness) had their arithmetic worked out with these values: when an Ultimate lands, how much Energy a
 * listed gain adds on top. They pass this set as FightIn.genericEnergy so that they keep checking what they were
 * written for. The tests of the generic Energy itself (cw-provenance, cw-stage3-energy) play GENERIC_ENERGY.
 */
export const STAGE1_ENERGY = { start: 0.5, perAction: 30, perHitTaken: 10 } as const;

/** The fight with the stage 1 generic Energy, unless it states its own set. */
export const atStage1 = <T extends FightIn>(input: T): T => ({ genericEnergy: STAGE1_ENERGY, ...input });
