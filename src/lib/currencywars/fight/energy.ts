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
  max: 400, // Existing simulator cap.
} as const;
