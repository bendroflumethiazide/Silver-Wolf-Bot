/**
 * A character's combat profile for the battle engine (engine.ts), for the position they stand in.
 *
 * VERIFIED: each character's card ability has an Energy cost on their wiki page ("energy" in the infobox); the
 * engine fills Energy as they act and casts it when full. What the kit does (hits all enemies, DoT, Follow-Up ATK,
 * Counter, stacks, Toughness, heals, shields, Energy, action advance, HP cost, Execute) is read from the ability
 * text in kits.ts. How strong each piece is uses KIT_ACTIONS (assumed) and is then normalised by
 * engine.profileFactor, so the character's total DMG stays their wiki Strength.
 */
import { abilityCard } from "./abilities";
import type { Profile } from "./engine";
import { kitEffect } from "./kits";
import type { CwCharInfo } from "./parse";

export function profileOf(info: CwCharInfo | null | undefined, name: string, stars: number, place: "on" | "off", cost?: number): Profile {
  if (!info) return {};
  const kit = kitEffect(info, name, stars, place, cost);
  const card = abilityCard(info, place, cost);
  const p: Profile = { ...kit.profile };
  // The card ability: cast when Energy is full (numbers outside 40–400 on the wiki are charges, not Energy).
  const energy = card?.energy;
  if (energy && energy >= 40 && energy <= 400) p.ult = { cost: energy, aoe: !!kit.ultAoe || /all enem|all targets/i.test(card?.desc ?? "") };
  // Blade: "When Blade is knocked down, action value is not deducted".
  if (/action value is not deducted/i.test(card?.desc ?? "")) p.noPenalty = true;
  return p;
}

/** A profile in words, for the character card and the roster audit. */
export function profileSummary(p: Profile): string[] {
  const out: string[] = [];
  if (p.ult) out.push(`ability at ${p.ult.cost} Energy${p.ult.aoe ? " (all enemies)" : ""}`);
  if (p.aoe) out.push("attacks hit all enemies");
  if (p.dot) out.push("DoT");
  if (p.followUp) out.push("Follow-Up ATK");
  if (p.counter) out.push("Counter");
  if (p.ramp) out.push("stacks build up");
  if (p.breaker) out.push("breaks Toughness faster");
  if (p.heal) out.push("heals");
  if (p.shield) out.push("shields");
  if (p.energyGive) out.push("Energy for allies");
  if (p.advance) out.push("advances allies");
  if (p.hpCost) out.push("spends HP for DMG");
  if (p.execute) out.push("executes");
  if (p.taunt) out.push("draws attacks");
  if (p.noPenalty) out.push("knock-downs cost no Action Value");
  return out;
}
