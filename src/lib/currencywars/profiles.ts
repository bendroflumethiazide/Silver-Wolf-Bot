/**
 * A character's combat profile for the battle engine (engine.ts), read from their Currency Wars ability text for the
 * position they stand in.
 *
 * VERIFIED: each character's card ability has an Energy cost on their wiki page ("energy" in the infobox); the
 * engine fills Energy as they act and casts it when full. Whether it hits all enemies comes from the ability text.
 * The rest of a profile comes from what the kit text says the character does; how strong each piece is, is
 * normalised by engine.profileFactor so the character's total DMG stays their wiki Strength.
 */
import { abilityCard, groupFor } from "./abilities";
import type { Profile } from "./engine";
import type { CwCharInfo } from "./parse";

const CACHE = new WeakMap<object, Map<string, Profile>>();

export function profileOf(info: CwCharInfo | null | undefined, name: string, stars: number, place: "on" | "off", cost?: number): Profile {
  if (!info) return {};
  const key = `${name}|${stars}|${place}|${cost ?? ""}`;
  let m = CACHE.get(info);
  if (!m) { m = new Map(); CACHE.set(info, m); }
  const hit = m.get(key);
  if (hit) return hit;
  const p = readProfile(info, place, cost);
  m.set(key, p);
  return p;
}

function readProfile(info: CwCharInfo, place: "on" | "off", cost?: number): Profile {
  const card = abilityCard(info, place, cost);
  const group = groupFor(info, place, cost);
  const text = [card?.desc ?? "", ...(group?.list ?? []).map((a) => a.effect)].join(" ");
  const p: Profile = {};
  // The card ability: cast when Energy is full (costs outside 40–400 on the wiki are charges, not Energy).
  const energy = card?.energy;
  if (energy && energy >= 40 && energy <= 400) p.ult = { cost: energy, aoe: /all enem|all targets|to all enemy/i.test(text) };
  return p;
}
