/**
 * Generic fallbacks only. A character's own Currency Wars values take priority (a stated gain per action or per attack,
 * an explicit zero included; equipment and rule Energy; a listed cost). Where they apply, in engine.ts: the start at
 * fight assembly, `energize` after an own action and after each incoming hit, the cap (`energyRoom`), and the
 * Ultimate check at the start of an own turn, before the action.
 *
 * Stage 3 (defect 1): stage 2 halved every countdown to the game's (Combat 150/125/100, Boss 180/150/150 Action Value)
 * and left the SPD of allies and enemies as it was, so a fight now holds half the actions and half the incoming hits it
 * did. The values were still the ones chosen for the doubled clock, and Ultimates almost vanished (0 to 0.01 per fight
 * on STAGE2_PACK). Measured on the calibration player's fights (cw-stage3-energy.test.ts, CW_ENERGY_INPUTS; Frozen
 * turns and enemy damage that gives no Energy left out): a holder of an Ultimate acts 0.81 to 0.97 times per fight, its
 * first turn near 100 AV, and checks its Ultimate before acting. So the gain of its first action usually cannot reach
 * a cast in the same fight: 22 of 9,186 such fighter-fights had a second action. The values below map 2.0.1's Energy
 * over a fight onto the halved clock: the same share of the countdown gives the same Energy. No value comes from a
 * real fight: no observation of real Currency Wars fights was available (asked twice through propose_action, no answer).
 */
export const GENERIC_ENERGY = {
  start: {
    value: 0.8, status: "ASSUMED",
    source: "Half the Ultimate cost (the stage 1 value, whose only stated basis was a historical code comment comparing it with the main game), plus the generic gain of the one action that came before 2.0.1's second turn: on the halved countdown that turn is the first, so its gain is counted from the start. 0.5 + 30/100 = 0.8, where 100 is the cost every Ultimate lists on the offline roster (STAGE2_PACK) and the Elation stand-in's cost. Kept on the real wiki roster too: the human decided in stage 3b (2026-12-23) that the Energy values stay as they are, because no numbers from real fights are available.",
  },
  perAction: {
    value: 60, status: "ASSUMED",
    source: "No stated source for the gain per action. 2.0.1's 30, doubled: the countdown was halved and SPD was not, so one action is twice the share of the fight it was (30 × 2 = 60).",
  },
  perHitTaken: {
    value: 20, status: "ASSUMED",
    source: "No stated source for the gain per hit taken. 2.0.1's 10, doubled for the same reason: half as many incoming hits per fight (10 × 2 = 20).",
  },
} as const;

export const ENERGY_ASSUMED = {
  start: GENERIC_ENERGY.start.value,
  perAction: GENERIC_ENERGY.perAction.value,
  perHitTaken: GENERIC_ENERGY.perHitTaken.value,
  defaultCost: 100, // Existing stand-in for an Elation trigger without a listed cost.
  damageMoveCost: 120, // Existing typical cost for a damaging Ultimate with no cost.
  max: 400, // Existing simulator cap on stored Energy. A cost above it is that character's cap (energyRoom).
  /**
   * The numbers a card's "energy" field is read as an Energy cost for. ASSUMED bounds, because the field also holds
   * charges that are no Energy: 8, 9, 12 and 24 below, and Castorice's 120,000 ("Newbud") above. Stage 1's upper bound
   * was 400 (`max`). It left out Evanescia, whose two cards list 480 and whose page speaks of that number as her
   * Energy ("Max Energy", 240 accumulated Energy): she cast no Ultimate On-Field and a made-up 120-Energy one
   * Off-Field. 480 is the largest number a 4.7 card lists that its page treats as Energy; the next is 350.
   */
  cost: { min: 40, max: 480 },
} as const;

/** A card's "energy" number as the Energy cost of an Ultimate, or undefined when it is not one (ENERGY_ASSUMED.cost). */
export const energyCostOf = (n: number | undefined): number | undefined => (n !== undefined && n >= ENERGY_ASSUMED.cost.min && n <= ENERGY_ASSUMED.cost.max ? n : undefined);

/** The most Energy a character whose Ultimate costs `cost` can hold: the simulator's cap, or the cost when that is more. */
export const energyRoom = (cost: number): number => Math.max(ENERGY_ASSUMED.max, cost);
