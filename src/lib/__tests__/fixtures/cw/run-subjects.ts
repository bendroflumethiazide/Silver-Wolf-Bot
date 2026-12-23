import { chooseEnvironment, newRun, type RunState } from "../../../currencywars/run";
import { type CwPack } from "../../../currencywars/sim";
import { P47, STR } from "./packs";

// --------------------------------------------------------------------------------------------- summons and equipment passives

const adv = (name: string, stats: string[], effect: string) => ({ name, tags: [], stats, effect, users: [], recipe: ["Folding Knife", "Roller Skates"] as [string, string] });
export const P48: CwPack = {
  ...P47,
  characters: [...P47.characters, { name: "Dan Heng • Imbibitor Lunae", cost: 5 }, { name: "Dan Heng • Permansor Terrae", cost: 4 }].filter((c, i, a) => a.findIndex((x) => x.name === c.name) === i),
  bonds: [
    ...P47.bonds,
    { name: "DoT", category: "School", members: ["Kafka", "Natasha", "Luocha", "Huohuo", "Serval"], summary: '"DoT" members\' DoT Amplification increases, and "Crimson Thorns" are summoned to attack all enemy targets. Ally squad gains 20% DMG Mitigation.', levels: [
      { count: 3, effect: "20% DoT Amplification.", tier: "bronze" }, { count: 5, effect: '50% DMG Amplification. Increases the action SPD of "Crimson Thorns" to 300', tier: "silver" }] },
    { name: "Twin Dragons' Call", category: "Unique", members: ["Dan Heng • Imbibitor Lunae", "Dan Heng • Permansor Terrae"], summary: "", levels: [{ count: 1, effect: 'When entering combat, summons "Dan Heng • Permansor Terrae" to the off-field area.', tier: "gold" }] },
  ],
  equipment: {
    ...P47.equipment!,
    advanced: [
      ...P47.equipment!.advanced,
      adv("Weapon Master", ["On-Field Strength 20%/40%", "Off-Field Strength 20%/40%"], "Increases ally squad's on-field/off-field strength by 25%/50%."),
      adv("Codex of Combat", ["On-Field Strength 20%/40%"], "The wearer gains 7%/14% SPD Amplification and 7%/14% DMG Amplification. When the wearer is 2/3-star or higher, these amplifications respectively increase to 3/6 times their original values."),
      adv("Colossal Imagenated Armor", ["DMG Mitigation 10%/20%"], "After the wearer is attacked by an enemy target or consumes HP, gains 6%/12% On/Off-Field Strength. This effect is stackable and can only be triggered 1 time per action."),
      adv("Whatever Dice", ["DMG Mitigation 20%/40%"], "At each Node, Whatever Dice randomly equips the character with two items (requires empty equipment slot to equip Whatever Dice)."),
    ],
  },
  info: { ...P47.info, "Dan Heng • Imbibitor Lunae": { cost: 5, field: "on", roles: [], bonds: [], onField: STR[5], offField: [0, 0, 0], hp: [0, 30, 60] }, "Dan Heng • Permansor Terrae": { cost: 4, field: "off", roles: [], bonds: [], onField: [0, 0, 0], offField: STR[4], hp: [0, 30, 60] } },
};

const ELATION_NAMES: [string, number, "on" | "off" | "both"][] = [["Sparxie", 2, "both"], ["Yao Guang", 3, "off"], ["Silver Wolf LV.999", 3, "on"], ["Aventurine • Waveflair", 4, "on"], ["Sparkle", 4, "on"], ["Pearl", 1, "off"]];
export const PE: CwPack = {
  ...P48,
  characters: [...P48.characters, ...ELATION_NAMES.map(([name, cost]) => ({ name, cost }))].filter((c, i, a) => a.findIndex((x) => x.name === c.name) === i),
  bonds: [...P48.bonds, { name: "Elation", category: "School", members: ["Sparxie", "Yao Guang", "Silver Wolf LV.999", "Aventurine • Waveflair", "Sparkle"], summary: "Increases the Lucky Strike Rate and SPD Amplification of Elation members.", levels: [
    { count: 3, effect: "10% Lucky Strike Rate and 6% SPD Amplification.", tier: "bronze" }, { count: 5, effect: "20% Lucky Strike and 12% SPD Amplification. 2-Star Aha, 2 equipment slots.", tier: "silver" }, { count: 6, effect: "30% and 18%.", tier: "gold" }, { count: 8, effect: "40% and 24%.", tier: "plat" }] }],
  info: { ...P48.info, ...Object.fromEntries(ELATION_NAMES.map(([name, cost, field]) => [name, { cost, field, roles: [], bonds: [], onField: STR[cost], offField: STR[cost], hp: [0, 30, 60] }])) },
};

// ---- 4.7 items: Meal Components, Hacking Components, Coin of Whimsy, Astropolis Privilege Card, garden items.
const NEW49: [string, number][] = [["Mydei", 3], ["Castorice", 4], ["Cyrene", 5], ["Phainon", 5], ["Cipher", 3], ["Anaxa", 2], ["Hyacine", 2], ["Topaz & Numby", 2], ["Yao Guang", 3], ["Aventurine • Waveflair", 4]];
export const lv = (count: number, effect = "x") => ({ count, effect, tier: "bronze" as const });
export const P49: CwPack = {
  ...P47,
  characters: [...P47.characters, ...NEW49.map(([name, cost]) => ({ name, cost }))],
  bonds: [
    ...P47.bonds,
    { name: "The Grand Restaurant", category: "Faction", members: ["Mydei", "Castorice", "Cyrene", "Phainon"], summary: "", levels: [lv(2, "Obtains the first Meal Component"), lv(3, "Obtains the second Meal Component"), lv(4, "Meal Components activate extra bonuses, becoming even tastier!")] },
    { name: "Beast Garden", category: "Faction", members: ["Cipher", "Anaxa", "Hyacine", "Mydei"], summary: "", levels: [lv(3, '30% On-Field/Off-Field Strength. For every 4 point(s) of "Chimera Energy," a chimera can be recruited.')] },
    { name: "Elation", category: "School", members: ["Sparxie", "Silver Wolf LV.999", "Evanescia"], summary: "", levels: [lv(3), lv(5)] },
  ],
  info: { ...P47.info, ...Object.fromEntries(NEW49.map(([name, cost]) => [name, { cost, field: "both" as const, roles: [], bonds: [], onField: STR[cost], offField: STR[cost], hp: [0, 30, 60] }])) },
};
export const u49 = (uid: number, name: string, stars: 1 | 2 | 3 = 1, items: string[] = []) => ({ uid, name, cost: P49.characters.find((c) => c.name === name)!.cost, stars, items });
export function at49(on: ReturnType<typeof u49>[], extra: Partial<RunState> = {}): RunState {
  const s = chooseEnvironment(newRun(P49, "t49", "A0-1", { companion: "Sundove", variant: "sd-gift" }), P49, 0);
  return { ...s, phase: "prep", level: 10, gold: 50, on: [...on.slice(0, 4), ...Array(4).fill(null)].slice(0, 4), off: [...on.slice(4, 10), ...Array(6).fill(null)].slice(0, 6), bench: Array(9).fill(null), bag: [], node: 3, ...extra };
}
