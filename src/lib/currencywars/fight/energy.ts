/** Generic fallbacks only. A character's own Currency Wars values take priority. */
export const GENERIC_ENERGY = {
  start: { value: 0.5, status: "ASSUMED", source: "Half the Ultimate cost. The only stated basis was a historical code comment comparing it with the main game." },
  perAction: { value: 30, status: "ASSUMED", source: "No stated source for the gain per action." },
  perHitTaken: { value: 10, status: "ASSUMED", source: "No stated source for the gain per hit taken." },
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
