/**
 * Enemy affixes (Version 4.7). Texts are the HSR Wiki's ("Currency Wars: Voyage Into the Canvas/Affix").
 *
 * VERIFIED: every name and effect below; affixes appear from A2 Jade Steel (1), with a second from A4, a third from
 * A6 and a fourth from A8 (difficulty table); "1-2 of them are guaranteed" to come from the Enhancement list.
 * ASSUMED (AFFIX_ASSUMED): which slot is the guaranteed Enhancement (the first), how often a Time Assassin spawns
 * ("a chance"), how strong a frenzied node is before Malicious Frenzy's extra 20%, how many nodes are frenzied from
 * A7, and the minimum-progress numbers (the wiki says only that falling short costs "significantly more" Squad HP).
 * `where` says what applies it: the battle engine ("fight"), enemy stats ("stats"), the countdown, or the run.
 */
export interface Affix { name: string; text: string; where: "fight" | "stats" | "countdown" | "run"; enhancement?: boolean; approx?: string }

export const AFFIX_ASSUMED = {
  timeAssassinChance: 0.5,
  /** A frenzied node's enemies: HP / SPD / DMG dealt. */
  frenzy: 0.2,
  frenzyNodesFromA7: 1,
  /** Boss nodes from A3 and Encounter nodes from A4: clearing less than this share costs `minProgressPenalty` × the Squad HP. */
  minProgress: 0.5,
  minProgressPenalty: 2,
} as const;

const E = (name: string, text: string): Affix => ({ name, text, where: "stats", enhancement: true });
export const AFFIXES: Affix[] = [
  E("Follower Enhancement", "Normal and Elite enemies get enhanced, increasing their SPD by 30%, and Max HP by 20%."),
  E("Boss Enhancement", "Boss enemies get enhanced, increasing their SPD by 60%, and Max HP by 30%."),
  E("First Plane Enhancement", "Enemies in the First Plane get enhanced, increasing their SPD by 20%, and Max HP by 20%."),
  E("Second Plane Enhancement", "Enemies in the Second Plane get enhanced, increasing their SPD by 40%, and Max HP by 25%."),
  E("Third Plane Enhancement", "Enemies in the Third Plane get enhanced, increasing their SPD by 60%, and Max HP by 30%."),
  { ...E("Corrosion: Follower Enhancement", "Normal and Elite enemies have a chance to be corroded by the Voracity. Normal and Elite enemies are enhanced, increasing their SPD by 24% and Max HP by 16%."), approx: "the stat boosts apply; corroded enemy forms aren't modelled" },
  { ...E("Corrosion: First Plane Enhancement", "Enemies in the First Plane have a chance to be corroded by the Voracity. Enemies in the First Plane are enhanced, increasing their SPD by 16% and Max HP by 16%."), approx: "the stat boosts apply; corroded enemy forms aren't modelled" },
  { ...E("Corrosion: Second Plane Enhancement", "Enemies in the Second Plane have a chance to be corroded by the Voracity. Enemies in the Second Plane are enhanced, increasing their SPD by 32% and Max HP by 20%."), approx: "the stat boosts apply; corroded enemy forms aren't modelled" },
  { ...E("Corrosion: Third Plane Enhancement", "Enemies in the Third Plane have a chance to be corroded by the Voracity. Enemies in the Third Plane are enhanced, increasing their SPD by 48% and Max HP by 24%."), approx: "the stat boosts apply; corroded enemy forms aren't modelled" },
  { name: "Heavy Footfall", where: "fight", text: "After an enemy attacks an ally, delays the attacked ally's action by 8%." },
  { name: "Extra Strike", where: "fight", text: "For each extra equipment slot missing on an ally member has when hit by an enemy attack, take an additional instance of True DMG equal to 8% of this attack's DMG." },
  { name: "Blazing Vengeance", where: "fight", text: "When a non-boss enemy is eliminated, increases damage dealt by other enemies on the field by 8% for 1 turn(s). This effect is stackable." },
  { name: "Carried by Inertia", where: "fight", text: "After enemy's first action, action advances by 100%." },
  { name: "Prey on the Weak", where: "fight", text: "Damage dealt to 1-star ally members by enemies increases by 20%." },
  { name: "Frontend Shutdown", where: "fight", text: "When entering combat, all DMG dealt by on-field characters at the start of battle is reduced to 1. This effect is dispelled after 1 attack(s)." },
  { name: "Backend Shutdown", where: "fight", text: "When entering combat, all DMG dealt by off-field characters at the start of battle is reduced to 1. This effect is dispelled after 1 attack(s)." },
  { name: "Enervation", where: "fight", text: "Characters and their memosprites who are not wearing 3 pieces of equipment will deal 80% of their original DMG." },
  { name: "Showdown Impending", where: "countdown", text: "Boss Node countdown decreases by 30, but Encounter Node countdown increases by 20." },
  { name: "Satisfying Brawl", where: "countdown", text: "Combat Node countdown decreases by 30, but Boss Node countdown increases by 20." },
  { name: "Cryogenic Hibernation", where: "fight", text: "When the ally squad receives a killing blow and is not knocked down, they will become Frozen for 2 turn(s)." },
  { name: "Lead by Example", where: "fight", text: "The ally ranked first in the DMG output deals 75% of their original DMG, while other allies deal 110% of their original DMG.", approx: "first in DMG output = the hardest hitter per Action Value before the fight" },
  { name: "Get Out of Jail Free Card", where: "fight", text: "When an enemy is under attack, if their HP percentage falls below 1%, their current HP will be set to 10% of their Max HP and won't drop below this value during the current attack. This effect can only trigger once per enemy." },
  { name: "Lost Luck", where: "fight", text: "Ally squad's Lucky Strike Rate decreases by 25%." },
  { name: "Magma Bombardment", where: "fight", text: "When entering combat, the first on-field ally character has a greatly increased chance of being attacked. After the enemy's attack, the target will be inflicted with Burn status, dealing Fire DoT equal to 12% of Max HP at the start of each turn for 3 turn(s). This burn effect is stackable." },
  { name: "Time Assassin", where: "fight", text: "During Combat Nodes, there's a chance to spawn Time Assassins whose attacks reduce the countdown by 7.", approx: `spawn chance ${AFFIX_ASSUMED.timeAssassinChance * 100}%` },
  { name: "Speed Alternation", where: "fight", text: "At the start of combat, the two ally characters with the highest SPD Amplification lose 40% SPD Amplification, and the two with lowest gain 25% SPD Amplification." },
  { name: "It's A Trap", where: "fight", text: "At the start of combat, on-field allies have a 40% base chance to enter the Imprisonment or Entanglement stat, delaying their action by 20% for 1 turn(s)." },
  { name: "Emergency Hemostasis", where: "fight", text: "Enemy targets take DMG equal to 20% of their Max HP when entering combat and restore 15% of their Max HP after taking action for a total of 3 times." },
  { name: "Growing Pains", where: "run", text: "After reaching level 8, with each Experience purchase, 1 Gold Coin(s) will be lost." },
  { name: "Self-Defense", where: "fight", text: "When an enemy is hit by an on-field target's attack, deals DMG equal to 100% of their ATK to the target who used the attack. This DMG cannot defeat the target." },
  { name: "Treasure to Trash", where: "run", text: "At the start of each plane, the first piece of advanced equipment synthesized has a 50% chance to become a Trash Bag." },
  { name: "Bad Start", where: "run", text: "Lose 20 Squad HP upon starting the run." },
  { name: "Differential Treatment", where: "fight", text: "1/2/3-star character in the ally squad deal 80%/90%/105% of their original DMG." },
  { name: "Rusting Treasury", where: "fight", text: "For each unequipped item in the preparation area's inventory, the DMG dealt by enemies increases by 3% and the DMG taken decreases by 4%, up to a maximum of 10 items taken into account." },
  { name: "Overheat Protection", where: "fight", text: "After an on-field ally takes consecutive actions, they have a 24% chance to become Frozen." },
  { name: "Break and Rebuild", where: "fight", text: "After an enemy target is Weakness Broken, action advances by 20% and DMG dealt increases by 40%." },
  { name: "Caught in Recollection", where: "fight", text: "When an ally summons a memosprite, reduces the countdown by 5." },
  { name: "Malevolent Smirk", where: "fight", text: "After an enemy target attacks, reduces Punchline by 10.", approx: "Elation DMG −20% (Punchline is simulated before the fight)" },
  { name: "Stalled on Repeat", where: "fight", text: "After every 7 action(s) taken by all enemies in total, Stalls all allies. Their next attack can only deal 1 DMG. This effect is dispelled after using 1 attack(s)." },
  { name: "Enemy Incoming", where: "fight", text: "At the start of an enemy target's turn, increases DMG dealt by all enemies by 10%, up to 10 stack(s)." },
  { name: "Squad Life Assassin", where: "fight", text: "Squad Life Assassin will appear in Combat Notes, and its attacks reduce Squad HP by 2." },
  { name: "Malicious Frenzy", where: "stats", text: "In each plane, 1 extra Node becomes a Frenzied Node. Frenzied enemies' HP/SPD/DMG dealt are additionally increased by 20%/20%/20%." },
  { name: "Hog the Stage", where: "fight", text: "The holder of \"Plot Armor\" deals 105% of the original DMG, and the other characters deal 80% of the original DMG." },
  { name: "Funding Crisis", where: "run", text: "The base price to refresh the Store becomes 3 Gold Coins, and reverts to 2 Gold Coins after 30 refreshes or reaching Level 9." },
  { name: "Short Supply", where: "run", text: "There is a 10% chance for \"Sold Out\" to appear in the Store, occupying one Store Slot." },
  { name: "Star-Siphoning Devil", where: "stats", text: "Makes all affixes to the left of this affix unusable. For each affix made unusable, increases the Max HP of enemies in the Boss Node by 30%, SPD by 30%, and DMG dealt by 30%. (Bad Start still applies; Corrosion affixes can't be disabled.)" },
];
export const affix = (name: string) => AFFIXES.find((a) => a.name === name);

/** How many affixes a rank has (A2: 1, A4: 2, A6: 3, A8: 4). */
export const affixCount = (rankNumber: number) => (rankNumber >= 8 ? 4 : rankNumber >= 6 ? 3 : rankNumber >= 4 ? 2 : rankNumber >= 2 ? 1 : 0);

/** This run's affixes, in order (the first is one of the Enhancement affixes). */
export function rollAffixes(rankNumber: number, rng: () => number): string[] {
  const n = affixCount(rankNumber);
  if (!n) return [];
  const pick = <T,>(list: T[]) => list[Math.floor(rng() * list.length)];
  const out = [pick(AFFIXES.filter((a) => a.enhancement)).name];
  while (out.length < n) { const a = pick(AFFIXES.filter((x) => !out.includes(x.name) && (x.name !== "Star-Siphoning Devil" || out.length >= 1))); out.push(a.name); }
  // The guaranteed Enhancement isn't always leftmost in the game; shuffle so Star-Siphoning Devil's "to the left" varies.
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

/** Affixes in effect: Star-Siphoning Devil turns off those to its left (not Corrosion ones; Bad Start has already happened). */
export function activeAffixes(all: readonly string[], disabled: readonly string[] = []): { active: string[]; siphoned: number } {
  const devil = all.indexOf("Star-Siphoning Devil");
  const off = new Set(disabled);
  let siphoned = 0;
  all.forEach((a, i) => { if (devil >= 0 && i < devil && !a.startsWith("Corrosion")) { if (!off.has(a)) siphoned++; off.add(a); } });
  return { active: all.filter((a) => !off.has(a)), siphoned };
}

/** Enemy stat multipliers from affixes for one enemy type at a node. */
export function affixStats(active: readonly string[], siphoned: number, o: { type: "normal" | "elite" | "boss"; plane: number; bossNode: boolean; frenzied: boolean }): { hp: number; spd: number; dmg: number } {
  const out = { hp: 1, spd: 1, dmg: 1 };
  const add = (spd: number, hp: number) => { out.spd *= 1 + spd; out.hp *= 1 + hp; };
  const has = (n: string) => active.includes(n);
  const follower = o.type !== "boss";
  if (has("Follower Enhancement") && follower) add(0.3, 0.2);
  if (has("Boss Enhancement") && !follower) add(0.6, 0.3);
  if (has("Corrosion: Follower Enhancement") && follower) add(0.24, 0.16);
  const planes: [string, number, number][][] = [
    [["First Plane Enhancement", 0.2, 0.2], ["Corrosion: First Plane Enhancement", 0.16, 0.16]],
    [["Second Plane Enhancement", 0.4, 0.25], ["Corrosion: Second Plane Enhancement", 0.32, 0.2]],
    [["Third Plane Enhancement", 0.6, 0.3], ["Corrosion: Third Plane Enhancement", 0.48, 0.24]],
  ];
  for (const [name, spd, hp] of planes[o.plane] ?? []) if (has(name)) add(spd, hp);
  if (has("Star-Siphoning Devil") && o.bossNode && siphoned) { const k = 1 + 0.3 * siphoned; out.hp *= k; out.spd *= k; out.dmg *= k; }
  if (o.frenzied) { const k = 1 + AFFIX_ASSUMED.frenzy + (has("Malicious Frenzy") ? 0.2 : 0); out.hp *= k; out.spd *= k; out.dmg *= k; }
  return out;
}
