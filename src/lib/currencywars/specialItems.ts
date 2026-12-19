/**
 * Items the 4.7 mechanics add that aren't in the wiki's equipment tables: Trailblaze Store
 * consumables and Bond-exclusive Components, Projectors, the Plot Armor item, Weapon Boxes and
 * Mr. Yang's Imploding Singularity. `verified` marks texts copied from the HSR Wiki (Version 4.7);
 * anything else (e.g. the cost limit of Intern/Staff Projectors) is a stated guess.
 */

import type { Stats } from "./combat";

export type SpecialUse = "projector" | "plotArmor" | "box" | "equip" | "wrench" | "furnace" | "privilege" | "token" | "garden" | "timer";

export interface SpecialItem {
  name: string;
  /** "consumable": used up when dragged on a character; "component": equipped like equipment. */
  kind: "consumable" | "component";
  text: string;
  verified: boolean;
  use: SpecialUse;
  /** Projectors: highest cost they can copy, and the Bond the target must be in (if any). */
  maxCost?: number;
  bond?: string;
  /** Components only some characters can equip. */
  only?: string;
  /** Components only members of this Bond can equip (Meal Components). */
  onlyBond?: string;
  /** Stat lines as the wiki prints them (shown in the item details). */
  lines?: string[];
  /** Strength the component adds to its wearer in the simulator's model (a share, like advanced equipment's 0.15). */
  power?: number;
  /** Exact stats from the wiki (Trash Bags); used instead of `power`. */
  stats?: Partial<Stats>;
  /** Not used up (Precision Disassembly Wrench). */
  reusable?: boolean;
  /** Source shown in the item details. */
  source: string;
}

const trash = (k: number): Partial<Stats> => ({ on: 0.03 * k, off: 0.03 * k, lucky: 0.03 * k, luckyDmg: 0.03 * k, spd: 0.03 * k, dmg: 0.03 * k });

const TSR = "Trailblaze Silver Rail";

const GR = "The Grand Restaurant";
const meal = (name: string, lines: string[], text: string): SpecialItem => ({ name, kind: "component", use: "equip", onlyBond: GR, verified: true, source: "The Grand Restaurant (2 and 3): today's menu", lines, text });
const MEALS: SpecialItem[] = [
  meal("Braised Meatballs", ["HP Amplification 20%"], "After the wearer is attacked or consumes HP, this equipment provides an additional 5 permanent Max HP (at most 20 times per battle). The wearer's Basic ATK/Skill DMG Amplification increases by 8% × \"Restaurant Star Rating.\" (4) The Grand Restaurant: Permanent Growth HP is doubled."),
  meal("Butterfly Pea Cake", ["On-Field Strength 40%", "Off-Field Strength 40%"], "The wearer and their memosprite gain 20% + \"Restaurant Star Rating\" × 6% DMG Amplification. After defeating an enemy target, restores HP for on-field allies equal to 25% of this unit's Max HP. (4) The Grand Restaurant: Additional 60% DMG Amplification and 25% of Max HP restoration."),
  meal("Maze Roasted Sweet Potato", ["SPD Amplification 20%"], "When entering a new Node, take 1 bite of sweet potato to gain 2 Experience and restore 2 squad HP. Can take up to 3 bite(s), resetting when entering a Reward Node. In combat, when the wearer uses an ability on an ally target, the target gains a DMG Amplification of 20% + 4% × \"Restaurant Star Rating,\" lasting for 3 turn(s). (4) The Grand Restaurant: Gain 4 Experience and restore 4 squad HP instead, and the sweet potato can be eaten endlessly!"),
  meal("World-Saving Braised Noodles", ["Lucky Strike Rate 15%"], "When the wearer is on-field, they gain 20% + \"Restaurant Star Rating\" × 6% On-Field Strength. When the wearer is off-field, they provide the ally squad with 8% + \"Restaurant Star Rating\" × 2% DMG Amplification. (4) The Grand Restaurant: The equipment effect is multiplied by an amount equal to the wearer's cost."),
  meal("Celebrity SoulGlad", ["SPD Amplification 20%"], "The wearer gains 20% + 6% × \"Restaurant Star Rating\" of DMG Amplification. If the wearer is a 1/2-Cost character, they have a 50% chance to obtain a 1-star copy of this unit when entering a new Node. (4) The Grand Restaurant: If the wearer is a 3-star character, they gain 80% DMG Amplification."),
  meal("Party Combo", ["SPD Amplification 20%"], "The wearer gains 20% Lucky Strike Rate, and the ally squad gains 2.5% × \"Restaurant Star Rating\" of Lucky Strike Rate. (4) The Grand Restaurant: Ally characters of Bonds with 4 or more characters activated gain 60% Lucky Strike DMG."),
];
export const MEAL_NAMES = MEALS.map((m) => m.name);

const SW = "Silver Wolf LV.999";
const hack = (name: string, lines: string[], text: string): SpecialItem => ({ name, kind: "component", use: "equip", only: SW, verified: true, source: "Silver Wolf LV.999's console", lines, text });
const HACKING: SpecialItem[] = [
  hack("Data Copier Lv. 1", ["SPD Amplification 10%"], "For every 3 battle(s) the wearer participates in, obtain a 1-star copy of this unit. There is also a 30% chance to gain a 1-star copy of this unit whenever the wearer is obtained through any means."),
  hack("Virus Firewall Lv. 1", ["SPD Amplification 10%"], "All enemies are inflicted with \"Fragility\": DMG taken increases by 35%."),
  hack("Cracking Chip Lv. 1", ["SPD Amplification 10%"], "For every 2 battles the wearer participates in, 1 random subsequent non-Reward Node enters the Weakened state: Enemy Max HP is reduced by 8%, DMG is reduced by 8%, and SPD is reduced by 8%. This effect can activate 2 times."),
  hack("Awesome Shades Lv. 1", ["SPD Amplification 10%"], "Unlocks a higher \"Hidden MMR\" rank cap. When \"Hidden MMR\" reaches 180/240 point(s), DMG Amplification increases by 15%/30%."),
  hack("Data Copier Lv. 2", ["SPD Amplification 20%", "DMG Amplification 20%"], "For every 3 battle(s) the wearer participates in, obtain a 1-star copy of this unit. There is also a 45% chance to gain a 1-star copy of this unit whenever the wearer is obtained through any means."),
  hack("Virus Firewall Lv. 2", ["SPD Amplification 20%"], "All enemies are inflicted with \"Super Fragility\": DMG taken increases by 50%."),
  hack("Cracking Chip Lv. 2", ["SPD Amplification 20%"], "For every 2 battles the wearer participates in, 1 random subsequent non-Reward Node enters the Weakened state: Enemy Max HP is reduced by 12%, DMG is reduced by 12%, and SPD is reduced by 12%."),
  hack("Awesome Shades Lv. 2", ["SPD Amplification 20%"], "Unlocks a higher \"Hidden MMR\" rank cap. When \"Hidden MMR\" reaches 180/240/300 point(s), DMG Amplification increases by 20%/40%/60%."),
  hack("Trotter Virus", ["SPD Amplification 20%"], "In non-Boss Node battles, enemies have a chance to turn into Trotters. Trotters drop rewards when defeated."),
  hack("Elation Cartridge", ["SPD Amplification 20%"], "Elation increases by 40% and Elation DMG Amplification increases by 20%."),
  hack("Phantasmoon Game Cartridge", ["SPD Amplification 20%"], "For every 2 battles the wearer participates in, obtain 1 random \"Phantasmoon Games\" character of 3-cost or lower."),
  hack("Stellaron Hunter Cartridge", ["SPD Amplification 20%"], "For every 1 piece of \"Script Equipment\" equipped by the squad, Silver Wolf gains 12% On-Field Strength."),
  hack("Data Copier Lv. 3", ["SPD Amplification 40%", "DMG Amplification 40%"], "For every 1 battle(s) the wearer participates in, obtain a 1-star duplicate of a random teammate at 4-cost and below."),
  hack("Virus Firewall Lv. 3", ["SPD Amplification 40%"], "All enemies are inflicted with \"Super Fragility\" and \"Super Weaken\": DMG taken increases by 50%, and DMG dealt decreases by 30%."),
  hack("Cracking Chip Lv. 3", ["SPD Amplification 40%"], "When this Component is equipped, all Nodes become Weakened: Enemy Max HP is reduced by 16%, DMG is reduced by 16%, and SPD is reduced by 16%."),
  hack("Awesome Shades Lv. 3", ["Lucky Strike DMG 40%", "SPD Amplification 40%"], "Unlocks a higher \"Hidden MMR\" rank cap. When \"Hidden MMR\" reaches 180/240/300 point(s), DMG Amplification increases by 25%/50%/75%."),
  hack("Trotter Virus+", ["SPD Amplification 40%"], "In non-Boss Node battles, enemies have a higher chance to turn into Trotters. Trotters drop rewards when defeated."),
  hack("Elation Cartridge+", ["SPD Amplification 40%"], "Elation Bond +1. Elation increases by 60%, and Elation DMG Amplification increases by 30%."),
  hack("Phantasmoon Game Cartridge+", ["SPD Amplification 40%"], "Phantasmoon Games Bond +1. For every 2 battles the wearer participates in, obtain 1 random \"Phantasmoon Games\" character."),
  hack("Stellaron Hunter Cartridge+", ["SPD Amplification 40%"], "Stellaron Hunters Bond +1. For every 1 piece of \"Script Equipment\" equipped by the squad, Silver Wolf gains 18% On-Field Strength. (The wiki lists this 3-star version under the same name as the 2-star one; the \"+\" is added here to tell them apart.)"),
  hack("Administrator Glo⬛!?", ["On-Field Strength 99%", "Lucky Strike Rate 99%", "Lucky Strike DMG 99%", "SPD Amplification 99%", "DMG Amplification 99%", "DMG Mitigation 99%"], "Snap your fingers, and you'll take limited (?) control of the entire Currency Wars. Opens the GM Console: adjust enemy HP in this combat from 50% to 200%, add Gold Coins (1 per click, up to 9 in this run), Quick Heal Squad HP by 9, add up to 3 Crystal Ores in this run."),
];
/** What Silver Wolf LV.999's console offers at each level (her first deployment, 2 stars, 3 stars). */
export const HACKING_LEVELS: Record<1 | 2 | 3, string[]> = {
  1: HACKING.slice(0, 4).map((h) => h.name),
  2: HACKING.slice(4, 12).map((h) => h.name),
  3: HACKING.slice(12).map((h) => h.name),
};
/** Bonds a component adds its wearer to ("X Bond +1"). */
export const COMPONENT_BOND: Record<string, string> = { "Elation Cartridge+": "Elation", "Phantasmoon Game Cartridge+": "Phantasmoon Games", "Stellaron Hunter Cartridge+": "Stellaron Hunters" };

/**
 * ASSUMED. An item a plan's text leaves unnamed ('Obtain 1 "Unknown."'), by plan. The name is not from the plan's own
 * text: it is an identification supplied with the stage 2 research (hsr.nanoka.cc, /currency/augment), a site that is
 * not the wiki, so it is labelled ASSUMED with that source. Only plans listed here are resolved; every other "Unknown"
 * stays what it was (an Emblem plan's own Emblem, or an item the wiki has not named, which is never invented). A pack
 * whose text already names the item needs none of this.
 */
export const UNNAMED_ASSUMED: Record<string, { item: string; source: string }> = {
  "Intern Development Plan": { item: "Intern Projector", source: "hsr.nanoka.cc /currency/augment (supplied with the stage 2 research; not the wiki)" },
};

export const SPECIAL_ITEMS: Record<string, SpecialItem> = Object.fromEntries(([
  { name: "Trailblaze: Staff Projector", kind: "consumable", use: "projector", maxCost: 3, bond: TSR, verified: true, source: "Trailblaze Store",
    text: "Drag onto a 3-Cost or lower \"Trailblaze Silver Rail\" character to use, creating a 1-star copy of this character in the preparation area. This item disappears after use." },
  { name: "Trailblaze: Perfect Projector", kind: "consumable", use: "projector", maxCost: 99, bond: TSR, verified: true, source: "Trailblaze Store",
    text: "Drag onto any \"Trailblaze Silver Rail\" character to use, creating a 1-star copy of this character in the preparation area. This item disappears after use." },
  { name: "Intern Projector", kind: "consumable", use: "projector", maxCost: 1, verified: true, source: "Pearliefin (Voyage Companion), Rookie Veterans",
    text: "Drag onto a 1-cost character to create a 1-star copy of that character in the preparation area. This item will disappear after use." },
  { name: "Staff Projector", kind: "consumable", use: "projector", maxCost: 3, verified: true, source: "Pearliefin, \"Stars To Stars\"",
    text: "Drag onto a 3-cost or lower character to create a copy of that character with 1-star in the preparation area. This item will disappear after use." },
  { name: "Perfect Projector", kind: "consumable", use: "projector", maxCost: 99, verified: true, source: "Pearliefin (Voyage Companion), Economies of Scale, Rookie Veterans",
    text: "Drag onto any character to create a copy of that character with 1-star in the preparation area. This item will disappear after use." },
  { name: "Phantasmoon: Plot Armor", kind: "consumable", use: "plotArmor", verified: true, source: "Phantasmoon Games: Roll-Call (5) \"Imagenae: Plot Armor\"",
    text: "Drag onto a character to use. You can select Plot Armor 1 time." },
  { name: "Basic Weapon Box", kind: "consumable", use: "box", verified: true, source: "Mummicat (Voyage Companion)",
    text: "Open it and choose 1 piece of basic equipment." },
  { name: "Advanced Weapon Box", kind: "consumable", use: "box", verified: false, source: "Tactical Eyepiece++",
    text: "Open it to get a piece of advanced equipment. The wiki doesn't say how it's chosen; here you choose 1 of 3 random advanced pieces." },
  { name: "Privilege Weapon Box", kind: "consumable", use: "box", verified: false, source: "Privileged Class, Wishpower rewards, Strategies",
    text: "Open it to get a piece of privileged equipment. The wiki doesn't say how it's chosen; here you choose 1 of 3 random privileged pieces." },
  { name: "Imploding Singularity", kind: "component", use: "equip", power: 0.05, verified: true, source: "Mr. Yang (Voyage Companion)",
    lines: ["On-Field Strength 10%", "Off-Field Strength 10%", "Lucky Strike Rate 10%", "Lucky Strike DMG 10%", "SPD Amplification 10%", "DMG Amplification 10%"],
    text: "Provides a massive stat boost. After achieving a Perfect Clear in combat, increases the stat bonus by 2%. After failing in combat, reduces the stat bonus by 5%. (Read as percentage points on each of its six stats; a fight you win counts as a Perfect Clear; it can't drop below 0%.)" },
  { name: "Overload Energy Module", kind: "component", use: "equip", only: "King Pom-Pom", power: 0.2, verified: true, source: "Trailblaze Store (Bond Level 6)",
    text: "Can only be equipped by King Pom-Pom. The proportion of the DMG record used to deal True DMG increases by 20%, and regenerates 10 Energy after taking action. Upon entering a new Node, gain 10/20/100 \"Trailblaze Power\" based on the star rating of \"King Pom-Pom.\"" },
  { name: "Evolution Modification Module", kind: "component", use: "equip", only: "King Pom-Pom", power: 0.15, verified: true, source: "Trailblaze Store (Bond Level 6)",
    text: "Can only be equipped by King Pom-Pom. Before entering combat, temporarily changes the first equipped piece of advanced equipment into privileged equipment." },
  { name: "Navigator's Banner", kind: "component", use: "equip", power: 0.3, verified: true, source: "Trailblaze Store (Bond Level 6)",
    text: "The wearer gains 30% Skill/Ultimate DMG Amplification. After using a Skill, the wearer's Ultimate DMG Amplification increases by 10%, stacking up to 6 time(s). This effect resets after using an Ultimate." },
  { name: "Cloud-Piercer Thunder", kind: "component", use: "equip", power: 0.3, verified: true, source: "Trailblaze Store (Bond Level 6)",
    text: "The wearer gains 30% Basic ATK DMG Amplification. For every 1 Skill Point consumed, the next Basic ATK additionally deals 10% Lucky Strike DMG, up to a maximum of 30%." },
  { name: "Nameless Proof", kind: "component", use: "equip", power: 0.4, verified: true, source: "Trailblaze Store (Bond Level 6)",
    text: "Greatly increases On/Off-Field Strength. The wearer's attacks can \"Execute\" enemy targets whose HP percentage is lower than 12%." },
  { name: "Trailblaze's Whistle", kind: "component", use: "equip", power: 0.1, verified: true, source: "Trailblaze Store (Bond Level 6)",
    text: "After the wearer uses their Ultimate, summons the \"Astral Express\" to strike all enemy targets, dealing DMG based on the current Express level. \"Light Rail\": Increases the ally squad's On/Off-Field Strength by 30%. Provides 1 stack of \"Light Rail\" after an Express collision; increases the max stack limit of \"Light Rail\" by 2." },
  // Consumables (HSR Wiki, Tutorial "Consumables: …" (4.7) and the Zero-Sum Game Equipment page) and the Trash Bags (4.7 Equipment page).
  { name: "Disassembly Wrench", kind: "consumable", use: "wrench", verified: true, source: "Match start (A6+), Strategies, Master Smith, Aeon ★ Aha",
    text: "Drag onto a character to remove all of their equipped gears. This item will disappear after use." },
  { name: "Precision Disassembly Wrench", kind: "consumable", use: "wrench", reusable: true, verified: true, source: "Match start (A0–A5), Precision Disassembly strategies",
    text: "Drag onto a character to remove all of their equipped gears. Can be used infinitely. While holding this item, obtaining another Disassembly Wrench will result in obtaining 1 Gold Coin instead." },
  { name: "Smelting Furnace", kind: "consumable", use: "furnace", verified: true, source: "Strategies, Master Smith, Wishpower rewards, Aeon ★ Aha",
    text: "Drag onto the equipment to randomly re-obtain another piece of equipment of the same quality. Drag onto the character to randomly reroll all pieces of equipment on that character." },
  { name: "Special Privilege Card", kind: "consumable", use: "privilege", verified: true, source: "Superior Firepower Theory, Wishpower rewards",
    text: "Drag onto a piece of advanced equipment to upgrade it, obtaining the privileged equipment of the same name. Drag onto the character to upgrade 1 piece of advanced equipment they're wearing (here: the first one)." },
  { name: "Good Fortune Token", kind: "consumable", use: "token", verified: true, source: "Good Fortune Token strategies",
    text: "Drag onto the character to choose and obtain 1 of the 4 pieces of advanced equipment from that character's recommended equipment list (here: a random one of them)." },
  { name: "Trash Bag", kind: "component", use: "equip", stats: trash(1), verified: true, source: "Harmless Trash",
    text: "On-Field Strength 3%, Off-Field Strength 3%, Lucky Strike Rate 3%, Lucky Strike DMG 3%, SPD Amplification 3%, DMG Amplification 3%. \"Pollution-free. Harmless. Useless.\"" },
  { name: "Golden Trash Bag", kind: "component", use: "equip", stats: trash(10), verified: true, source: "Golden Trash, Owlbert, Emissary of Environmental Preservation",
    text: "On-Field Strength 30%, Off-Field Strength 30%, Lucky Strike Rate 30%, Lucky Strike DMG 30%, SPD Amplification 30%, DMG Amplification 30%." },
  // ---- Meal Components (The Grand Restaurant), Hacking Components (Silver Wolf LV.999), Fixed Equipment and the
  // remaining consumables: stats and effects are the 4.7 Equipment page's. Their fight effects are in combat.ts (COMPONENTS).
  ...MEALS, ...HACKING,
  { name: "Coin of Whimsy", kind: "component", use: "equip", only: "Cipher", verified: true, source: "Cipher (Fixed Equipment: she always has it)", lines: ["Lucky Strike Rate 5%"],
    text: "After an enemy target is defeated, gain 1 \"Coin of Whimsy\" Charge to increase the DMG Record multiplier for \"Cipher\" (every 10 Charge: +0.5%/0.6%/0.8% by star). Upon entering a Boss Node, gain 1 Gold Coin(s) for every 15 Charge possessed." },
  { name: "Hacking Console Lv. 1", kind: "consumable", use: "box", verified: false, source: "Silver Wolf LV.999 (first deployment)",
    text: "Silver Wolf LV.999's console: choose a Hacking Component. The wiki says the console opens on her first deployment and at 2 and 3 stars; that you choose 1 of 3 here is assumed." },
  { name: "Hacking Console Lv. 2", kind: "consumable", use: "box", verified: false, source: "Silver Wolf LV.999 (2-star)",
    text: "Silver Wolf LV.999's console at 2 stars: choose a Hacking Component (1 of 3 here, assumed)." },
  { name: "Hacking Console Lv. 3", kind: "consumable", use: "box", verified: false, source: "Silver Wolf LV.999 (3-star)",
    text: "Silver Wolf LV.999's console at 3 stars: choose a Hacking Component (1 of 3 here, assumed)." },
  { name: "Astropolis Privilege Card", kind: "consumable", use: "privilege", reusable: true, verified: true, source: "Astropolis Merchant Guild (5)",
    text: "Drag onto a piece of advanced equipment to use it, turning it into the corresponding privileged equipment. It initially has a set number of uses (1 assumed here). Grants 1 additional use for every 15 Store refresh(es)." },
  { name: "Surprise Box", kind: "consumable", use: "timer", verified: false, source: "Gift of Destiny",
    text: "The present opens after 12 Node(s). After a perfect victory in combat, additionally reduces the countdown by 1. (The wiki doesn't list what's inside; here: 30 Gold Coins, a Prismatic and a Gold Crystal Ore and a Privilege Weapon Box.)" },
  { name: "Chimera Projector", kind: "consumable", use: "garden", verified: true, source: "Chimera Growth Log",
    text: "Drag and drop onto the Beast Garden to use. Select 1 exclusive chimera for a character and obtain a 1-Star Copy of it. (Here: one more chimera fights for you.)" },
  { name: "Trick Snack", kind: "consumable", use: "garden", verified: true, source: "Beast Garden",
    text: "Drag onto the Beast Garden to use. Select 1 exclusive chimera for a character to increase its star rating by 1. (Here: your chimeras fight one star stronger.)" },
] as SpecialItem[]).map((x) => [x.name, x]));

export const specialItem = (name: string): SpecialItem | undefined => SPECIAL_ITEMS[name];
