/**
 * What equipment and Bonds actually do in a fight.
 *
 * Every number is read from the wiki text in the pack (item stat lines and effects, Bond level
 * effects). The wiki text sets *what* an effect does and its size; how a stat turns into the
 * simulator's single "strength" number (the weights in EFFECT_WEIGHTS) and a few unstated values
 * (summons' base SPD, the share of damage a summon deals) are stated assumptions (SUMMON_ASSUMED).
 */
import { helperShare } from "./fight/express";
import { encounterOrBossNode, type NodeKind } from "./fight/nodeContext";
import { parseStatLine, type StatKey } from "./stats";
import { baseItem, isPrivileged } from "./items";
import { specialItem } from "./specialItems";
import type { BondState, CwPack } from "./sim";

export interface Stats {
  /** On-Field / Off-Field Strength (only the one matching the position counts) and both. */
  on: number; off: number; str: number;
  dmg: number; lucky: number; luckyDmg: number; spd: number;
  hp: number; mit: number; brk: number; support: number; energy: number;
  /** "DMG dealt becomes 115%": extra share of damage. */
  dealt: number;
}
export const zeroStats = (): Stats => ({ on: 0, off: 0, str: 0, dmg: 0, lucky: 0, luckyDmg: 0, spd: 0, hp: 0, mit: 0, brk: 0, support: 0, energy: 0, dealt: 0 });
export function addStats(a: Stats, b: Partial<Stats>, k = 1): Stats {
  const out = { ...a };
  for (const key of Object.keys(b) as (keyof Stats)[]) out[key] += (b[key] ?? 0) * k;
  return out;
}

/** How stats turn into strength (assumed weights; Lucky Strike counts at its base 100% DMG). */
export const EFFECT_WEIGHTS = { spd: 0.6, hp: 0.5, mit: 0.5, brk: 0.25, support: 0.25, energyPer: 1 / 200, softCap: 4 } as const;

/** Strength multiplier for a unit in a position. Strength adds up; the rest is soft-capped so stacks don't explode. */
export function powerMult(s: Stats, place: "on" | "off"): number {
  const strength = 1 + (place === "on" ? s.on : s.off) + s.str;
  const extra = s.dmg + s.lucky * (1 + s.luckyDmg) + s.luckyDmg * 0.05 + EFFECT_WEIGHTS.spd * s.spd + EFFECT_WEIGHTS.hp * s.hp + EFFECT_WEIGHTS.mit * s.mit
    + EFFECT_WEIGHTS.brk * s.brk + EFFECT_WEIGHTS.support * s.support + EFFECT_WEIGHTS.energyPer * s.energy;
  const soft = extra >= 0 ? extra / (1 + extra / EFFECT_WEIGHTS.softCap) : extra;
  return Math.max(0, strength) * (1 + soft) * (1 + s.dealt);
}

/** DMG multiplier of one action for the battle engine: strength and DMG bonuses only (SPD, HP, Mitigation, Energy and Lucky Strikes are played out in the fight). */
export function offenseMult(s: Stats, place: "on" | "off"): number {
  const strength = 1 + (place === "on" ? s.on : s.off) + s.str;
  return Math.max(0, strength) * damageFactor(s.dmg) * (1 + s.dealt);
}

/** The same ASSUMED DMG Amplification conversion for permanent and earned stats. */
export function damageFactor(dmg: number): number {
  const soft = dmg >= 0 ? dmg / (1 + dmg / EFFECT_WEIGHTS.softCap) : dmg;
  return Math.max(0.1, 1 + soft);
}

const KEY: Record<StatKey, keyof Stats> = {
  onField: "on", offField: "off", dmgAmp: "dmg", basicAmp: "dmg", skillAmp: "dmg", ultAmp: "dmg", fuaAmp: "dmg", dotAmp: "dmg", breakAmp: "dmg", elationAmp: "dmg",
  mitigation: "mit", luckyRate: "lucky", luckyDmg: "luckyDmg", spdAmp: "spd", healing: "support", shield: "support", hpAmp: "hp", breakEff: "brk", initialEnergy: "energy",
};
/** Specific DMG types (Basic ATK, DoT, …) count less than plain DMG Amplification. */
const PARTIAL: Partial<Record<StatKey, number>> = { basicAmp: 0.5, skillAmp: 0.5, ultAmp: 0.4, fuaAmp: 0.6, dotAmp: 0.7, breakAmp: 0.6, elationAmp: 0.6 };

/** "On-Field Strength 25%/50%" → stats (privileged = second value). */
export function statLine(line: string, privileged = false): Partial<Stats> {
  const p = parseStatLine(line);
  if (!p) return {};
  const second = /\/([\d.]+)%?\s*$/.exec(line.trim());
  const v = privileged && second ? Number(second[1]) : p.value;
  const out: Partial<Stats> = {};
  for (const k of p.keys) out[KEY[k]] = (out[KEY[k]] ?? 0) + (k === "initialEnergy" ? v : (v / 100) * (PARTIAL[k] ?? 1));
  return out;
}

export interface ItemCtx {
  place: "on" | "off"; stars: number;
  /**
   * The node's type, for equipment whose text names nodes. Today that is one sentence: "…and they gain an additional
   * X in Encounter and Boss Nodes" (VERIFIED wording), which is about where the fight is, not about a Boss enemy.
   */
  node?: NodeKind;
  /**
   * The older way to say the same, kept for callers written before stage 2: true at an Encounter or a Boss node.
   * A node-type flag despite its name; no item reads whether a Boss enemy is present. Ignored when `node` is given.
   */
  boss: boolean;
  privileged?: boolean;
  /** The wearer's cost; "Restaurant Star Rating" (total stars of deployed The Grand Restaurant characters) and whether that Bond is at 4. */
  cost?: number; rating?: number; meal4?: boolean;
  /** Script Equipment pieces the squad has (Stellaron Hunters); Hidden MMR this fight; a Bond with 4+ characters is active. */
  scripts?: number; mmr?: number; bigBond?: boolean;
}
export interface ItemEffect { self: Partial<Stats>; squad: Partial<Stats>; notes: string[] }

const NUM = String.raw`([\d.]+)%?(?:\/([\d.]+)%?)?`;
/** Average stacks of a "stackable" effect over a fight (assumed). */
export const STACKS = 2;

/** How an Emblem passive's events average over a fight (the wiki gives the effect, not how often it happens). */
export const EMBLEM_ASSUMED = { height: 1, aoeStacks: 10, counterStacks: 3, uptime: 0.5, onFieldAllies: 4, maxEnergy: 120 } as const;
type Passive = (ctx: ItemCtx) => { self?: Partial<Stats>; squad?: Partial<Stats>; note: string };
/** Emblem passives beyond "Grants the wearer the X Bond" (HSR Wiki, 4.7 Equipment page). */
export const EMBLEM_PASSIVE: Record<string, Passive> = {
  "Little Giant Emblem": () => ({ self: { str: 0.2 * EMBLEM_ASSUMED.height }, note: `+20% strength per Height (${EMBLEM_ASSUMED.height} assumed)` }),
  "Follow-Up ATK Emblem": () => ({ self: { dmg: 0.25, spd: 0.1 }, note: "Additional DMG after attacking; action advance after a kill" }),
  "DoT Emblem": () => ({ self: { dmg: 0.3 }, squad: { dmg: 0.2 * 0.5 * EMBLEM_ASSUMED.uptime }, note: "Freeze: DEF −20% and Ice DoT on its target" }),
  "AoE Emblem": () => ({ self: { str: 0.02 * EMBLEM_ASSUMED.aoeStacks }, note: `+2% strength per enemy hit (≈${EMBLEM_ASSUMED.aoeStacks} stacks)` }),
  "Combo Emblem": () => ({ self: { dmg: 0.2 + 0.2 * 0.5 }, note: "20% Combo Rate, +50% DMG in Combo extra turns" }),
  "Break Emblem": () => ({ self: { brk: 1, dealt: 0.05 }, note: "Break Effect +100%, True DMG on first Weakness Break" }),
  "Summon Emblem": () => ({ self: { dmg: 0.08 * EMBLEM_ASSUMED.onFieldAllies }, note: `+8% DMG per ally (${EMBLEM_ASSUMED.onFieldAllies} on field)` }),
  "Elation Emblem": () => ({ self: { dealt: 0.15 }, squad: { dmg: 0.05 }, note: "squad +25% Elation; Euphoric Maelstrom Elation Skill" }),
  "Counter Emblem": (ctx) => (ctx.place === "on"
    ? { self: { dmg: 0.2 * EMBLEM_ASSUMED.counterStacks * EMBLEM_ASSUMED.uptime, spd: 0.1 * EMBLEM_ASSUMED.uptime }, note: `on-field: +20% DMG and 10% action advance when attacked (≈${EMBLEM_ASSUMED.counterStacks} stacks)` }
    : { squad: { dmg: 0.3 * 0.5 * EMBLEM_ASSUMED.uptime }, note: "off-field: Counter King ignores 30% DEF" }),
  "Energy Emblem": () => ({ squad: { energy: 0.2 * EMBLEM_ASSUMED.maxEnergy }, note: "after Ultimate: 20% Energy for all allies" }),
  "Healing Emblem": () => ({ squad: { mit: 0.06 }, note: "heals all on-field allies when acting" }),
  "Defender Emblem": () => ({ self: { dmg: 0.1 }, squad: { mit: 0.08 }, note: "Shield for on-field allies at the start; DMG from its Shield" }),
};

/** How Meal and Hacking Components' effects that depend on fight events average out (the wiki gives the effect, not how often). */
export const COMPONENT_ASSUMED = { meatballsHp: 0.05, cakeHeal: 0.05, potatoShare: 1 / 3, bigBondShare: 0.5, elationWeight: 0.5 } as const;
type Dyn = (ctx: ItemCtx) => { self?: Partial<Stats>; squad?: Partial<Stats>; note?: string };
const R = (ctx: ItemCtx) => ctx.rating ?? 0;
/** Elation Cartridges: "Elation +X% and Elation DMG Amplification +Y%" as a multiplier on the squad's Elation DMG. */
export const elationCartridge = (items: readonly string[]) => (items.includes("Elation Cartridge+") ? (1 + 0.6 * COMPONENT_ASSUMED.elationWeight) * 1.3 : items.includes("Elation Cartridge") ? (1 + 0.4 * COMPONENT_ASSUMED.elationWeight) * 1.2 : 1);
/** Hidden MMR thresholds (Silver Wolf LV.999's kit at the first; Awesome Shades at each). */
export const HIDDEN_MMR_TIERS = [180, 240, 300] as const;
/** Awesome Shades: DMG Amplification by the Hidden MMR reached (180 / 240 / 300). */
const shades = (tiers: number[]) => (ctx: ItemCtx) => { const m = ctx.mmr ?? 0; const [t0, t1, t2] = HIDDEN_MMR_TIERS; const k = m >= t2 && tiers[2] ? 2 : m >= t1 ? 1 : m >= t0 ? 0 : -1; return k >= 0 ? { self: { dmg: tiers[Math.min(k, tiers.length - 1)] }, note: `Hidden MMR ${m}: +${Math.round(tiers[Math.min(k, tiers.length - 1)] * 100)}% DMG` } : {}; };
/** Fight effects of Meal Components (The Grand Restaurant) and Hacking Components (Silver Wolf LV.999), from the wiki's Equipment page. */
export const COMPONENTS: Record<string, Dyn> = {
  "Braised Meatballs": (c) => ({ self: { hp: COMPONENT_ASSUMED.meatballsHp * (c.meal4 ? 2 : 1), dmg: 0.08 * R(c) * 0.5 }, note: `Basic ATK/Skill DMG +${8 * R(c)}% (Restaurant Star Rating ${R(c)}); Max HP grows when hit` }),
  "Butterfly Pea Cake": (c) => ({ self: { dmg: 0.2 + 0.06 * R(c) + (c.meal4 ? 0.6 : 0) }, squad: { mit: COMPONENT_ASSUMED.cakeHeal * (c.meal4 ? 2 : 1) }, note: `+${Math.round((0.2 + 0.06 * R(c) + (c.meal4 ? 0.6 : 0)) * 100)}% DMG; heals on-field allies after a kill` }),
  "Maze Roasted Sweet Potato": (c) => ({ squad: { dmg: (0.2 + 0.04 * R(c)) * COMPONENT_ASSUMED.potatoShare }, note: `an ally gets +${Math.round((0.2 + 0.04 * R(c)) * 100)}% DMG for 3 turns; a bite each node (XP and Squad HP)` }),
  "World-Saving Braised Noodles": (c) => { const k = c.meal4 ? Math.max(1, c.cost ?? 1) : 1; return c.place === "on" ? { self: { on: (0.2 + 0.06 * R(c)) * k }, note: `On-Field Strength +${Math.round((0.2 + 0.06 * R(c)) * k * 100)}%` } : { squad: { dmg: (0.08 + 0.02 * R(c)) * k }, note: `squad DMG +${Math.round((0.08 + 0.02 * R(c)) * k * 100)}%` }; },
  "Celebrity SoulGlad": (c) => ({ self: { dmg: 0.2 + 0.06 * R(c) + (c.meal4 && c.stars >= 3 ? 0.8 : 0) }, note: `+${Math.round((0.2 + 0.06 * R(c) + (c.meal4 && c.stars >= 3 ? 0.8 : 0)) * 100)}% DMG; 1/2-cost wearers may copy themselves each node` }),
  "Party Combo": (c) => ({ self: { lucky: 0.2 }, squad: { lucky: 0.025 * R(c), luckyDmg: c.meal4 && c.bigBond ? 0.6 * COMPONENT_ASSUMED.bigBondShare : 0 }, note: `squad Lucky Strike Rate +${(2.5 * R(c)).toFixed(1)}%` }),
  "Virus Firewall Lv. 1": () => ({ squad: { dmg: 0.35 }, note: "all enemies: Fragility (+35% DMG taken)" }),
  "Virus Firewall Lv. 2": () => ({ squad: { dmg: 0.5 }, note: "all enemies: Super Fragility (+50% DMG taken)" }),
  "Virus Firewall Lv. 3": () => ({ squad: { dmg: 0.5, mit: 0.3 }, note: "all enemies: Super Fragility (+50% DMG taken) and Super Weaken (−30% DMG dealt)" }),
  "Awesome Shades Lv. 1": shades([0.15, 0.3]),
  "Awesome Shades Lv. 2": shades([0.2, 0.4, 0.6]),
  "Awesome Shades Lv. 3": shades([0.25, 0.5, 0.75]),
  "Stellaron Hunter Cartridge": (c) => ({ self: { on: 0.12 * (c.scripts ?? 0) }, note: `${c.scripts ?? 0} Script Equipment: On-Field Strength +${12 * (c.scripts ?? 0)}%` }),
  "Stellaron Hunter Cartridge+": (c) => ({ self: { on: 0.18 * (c.scripts ?? 0) }, note: `${c.scripts ?? 0} Script Equipment: On-Field Strength +${18 * (c.scripts ?? 0)}%` }),
  "Coin of Whimsy": () => ({}),
};

/** One item's stats and passive. */
export function itemEffect(pack: CwPack, name: string, ctx: ItemCtx): ItemEffect {
  const eq = pack.equipment;
  const out: ItemEffect = { self: {}, squad: {}, notes: [] };
  const add = (to: "self" | "squad", s: Partial<Stats>, k = 1) => { for (const key of Object.keys(s) as (keyof Stats)[]) out[to][key] = (out[to][key] ?? 0) + (s[key] ?? 0) * k; };
  const basic = eq?.basic.find((b) => b.name === name);
  if (basic) { for (const l of basic.stats.split(" · ")) add("self", statLine(l)); return out; }
  const sp = specialItem(name);
  if (sp) {
    const dyn = COMPONENTS[name]?.(ctx);
    if (sp.lines || dyn) {
      for (const l of sp.lines ?? []) add("self", statLine(l));
      if (dyn) { if (dyn.self) add("self", dyn.self); if (dyn.squad) add("squad", dyn.squad); if (dyn.note) out.notes.push(dyn.note); }
    } else if (sp.stats) add("self", sp.stats);
    else if (sp.kind === "component" && name !== "Imploding Singularity" && name !== "Trailblaze's Whistle") add("self", { str: sp.power ?? 0.15 });
    return out;
  }
  // Privileged equipment: the advanced item's second (privileged) values.
  if (isPrivileged(name)) return itemEffect(pack, baseItem(name), { ...ctx, privileged: true });
  const em = eq?.emblems?.find((e) => e.name === name);
  if (em) {
    for (const l of em.stats) add("self", statLine(l));
    // The Emblem's own passive (wiki text), averaged over a fight where it depends on events (EMBLEM_ASSUMED).
    const pas = EMBLEM_PASSIVE[name]?.(ctx);
    if (pas) { if (pas.self) add("self", pas.self); if (pas.squad) add("squad", pas.squad); out.notes.push(pas.note); }
    return out;
  }
  const adv = eq?.advanced.find((a) => a.name === name);
  if (!adv) return out;
  for (const l of adv.stats) add("self", statLine(l, ctx.privileged));
  // The passive.
  const t = adv.effect.replace(/\s+/g, " ");
  const v = (m: RegExpExecArray, i = 1) => Number(ctx.privileged && m[i + 1] ? m[i + 1] : m[i]) / 100;
  let m: RegExpExecArray | null;
  const hit = (note: string) => out.notes.push(note);
  if ((m = new RegExp(`ally squad's on-field/off-field strength by ${NUM}`, "i").exec(t))) { add("squad", { str: v(m) }); hit(`squad +${Math.round(v(m) * 100)}% strength`); }
  if ((m = new RegExp(`all allies' SPD Amplification by ${NUM}`, "i").exec(t))) { add("squad", { spd: v(m) }); hit(`squad +${Math.round(v(m) * 100)}% SPD`); }
  if ((m = new RegExp(`ally squad's Lucky Strike Rate by ${NUM}`, "i").exec(t))) { add("squad", { lucky: v(m) }); hit(`squad +${Math.round(v(m) * 100)}% Lucky Strike Rate`); }
  if ((m = new RegExp(`ally squad gains ${NUM} DMG Mitigation`, "i").exec(t))) { add("squad", { mit: v(m) }); hit(`squad +${Math.round(v(m) * 100)}% DMG Mitigation`); }
  if ((m = new RegExp(`ally squad's Max HP by ${NUM}`, "i").exec(t))) { add("squad", { hp: v(m) }); hit(`squad +${Math.round(v(m) * 100)}% HP`); }
  if ((m = new RegExp(`reducing their DMG dealt by ${NUM}`, "i").exec(t))) { add("squad", { mit: v(m) }); hit("enemies Weakened"); }
  if ((m = new RegExp(`"Fragility".*?DMG taken by ${NUM}`, "i").exec(t))) { add("squad", { dmg: v(m) * 0.5 }); hit("Fragility on its targets"); }
  if ((m = new RegExp(`DMG dealt by the wearer becomes ${NUM} of the original`, "i").exec(t))) { add("self", { dealt: v(m) - 1 }); hit(`deals ${Math.round(v(m) * 100)}% DMG`); }
  if (/action advances by 100%/i.test(t)) { add("self", { spd: 0.25 }); hit("acts first"); }
  if ((m = new RegExp(`gains ${NUM} SPD Amplification and ${NUM} DMG Amplification\\. When the wearer is 2/3-star or higher, these amplifications respectively increase to 3/6 times`, "i").exec(t))) {
    const k = ctx.stars >= 3 ? 6 : ctx.stars >= 2 ? 3 : 1;
    add("self", { spd: v(m) * k, dmg: v(m, 3) * k }); hit(`×${k} at ${ctx.stars}★`);
  } else if ((m = new RegExp(`DMG Amplification increases by ${NUM}, and they gain an additional ${NUM} in Encounter and Boss Nodes`, "i").exec(t))) {
    // The sentence names the node, so an Encounter counts even though it is fought as ordinary waves.
    // The second amount is added to the first there; it is its own number on the page, not a doubling.
    const here = ctx.node ? encounterOrBossNode(ctx.node) : ctx.boss;
    const more = `+${Math.round(v(m, 3) * 100)}% more`;
    add("self", { dmg: v(m) + (here ? v(m, 3) : 0) }); hit(here ? `${more} at this node` : `${more} in Encounter and Boss nodes`);
  } else if ((m = new RegExp(`for every 10 SPD the wearer has, they gain ${NUM} On-Field Strength and ${NUM} Off-Field Strength`, "i").exec(t))) {
    add("self", { on: v(m) * 11, off: v(m, 3) * 11 }); hit("about 110 SPD assumed");
  } else if ((m = new RegExp(`if the wearer is (on|off)-field, increases their Lucky Strike DMG by ${NUM}`, "i").exec(t))) {
    if (m[1].toLowerCase() === ctx.place) { add("self", { luckyDmg: v(m, 2) }); hit("position bonus active"); } else hit(`needs ${m[1]}-field`);
  } else if ((m = new RegExp(`Others: ${NUM} DMG Mitigation`, "i").exec(t))) {
    add("self", { mit: v(m) }); hit("Path bonus (other Paths) assumed");
  } else if ((m = new RegExp(`For every 1 Skill Point consumed by the wearer, DMG Amplification increases by ${NUM}`, "i").exec(t))) {
    add("self", { dmg: v(m) * 5 }); hit("about 5 Skill Points per fight assumed");
  } else if ((m = new RegExp(`every 1000 HP increases Lucky Strike Rate by ${NUM}, up to ${NUM}`, "i").exec(t))) {
    add("self", { lucky: v(m, 3) * 0.3 }); hit("part of the cap assumed");
  } else if ((m = new RegExp(`Increases Break Effect by ${NUM}`, "i").exec(t))) {
    add("self", { brk: v(m) }); hit("Break Effect");
  } else if ((m = new RegExp(`increases their On-Field Strength by ${NUM}`, "i").exec(t)) && /ability on an ally/i.test(t)) {
    add("squad", { on: v(m) * 0.3 }); hit("buffs an ally (about a third of the time)");
  } else if (/starts with (\d+) stack/i.test(t) || /stackable|Each time the wearer|After each attack|At the start of the wearer's turn|After the wearer (?:defeats|is attacked)|Every time the wearer uses/i.test(t)) {
    const stacks = STACKS + Number(/starts with (\d+) stack/i.exec(t)?.[1] ?? 0) * 0.5;
    let any = false;
    const STAT = "(SPD Amplification|on-field/off-field strength|On/Off-Field Strength|DMG Amplification|Lucky Strike Rate|Lucky Strike DMG|HP Amplification)";
    const keyOf = (w: string): keyof Stats => (/SPD/i.test(w) ? "spd" : /strength/i.test(w) ? "str" : /Lucky Strike Rate/i.test(w) ? "lucky" : /Lucky Strike DMG/i.test(w) ? "luckyDmg" : /HP/i.test(w) ? "hp" : "dmg");
    // "SPD Amplification increases by 12%/24%" and "gains 6%/12% On/Off-Field Strength".
    for (const mm of t.matchAll(new RegExp(`${STAT}(?: increases)? by ${NUM}`, "gi"))) { add("self", { [keyOf(mm[1])]: (ctx.privileged && mm[3] ? Number(mm[3]) : Number(mm[2])) / 100 * stacks } as Partial<Stats>); any = true; }
    if (!any) for (const mm of t.matchAll(new RegExp(`gains ${NUM} ${STAT}`, "gi"))) { add("self", { [keyOf(mm[3])]: (ctx.privileged && mm[2] ? Number(mm[2]) : Number(mm[1])) / 100 * stacks } as Partial<Stats>); any = true; }
    if (any) hit(`stacks (about ${stacks} on average)`);
  }
  // Effects with no number to read: a fixed share (assumed).
  const fixed: [RegExp, Partial<Stats>, "self" | "squad", string][] = [
    [/provides a Shield .* to all on-field allies/i, { mit: 0.12 }, "squad", "shields the squad"],
    [/provides a Shield equal to .* DEF/i, { mit: 0.08 }, "squad", "emergency shields"],
    [/grants them [\d.]+%(?:\/[\d.]+%)? DMG Mitigation/i, { mit: 0.06 }, "squad", "mitigation on healed allies"],
    [/When ally squad takes action, restore HP/i, { mit: 0.08 }, "squad", "heals the squad"],
    [/deals True DMG to one random target/i, { dmg: 0.06 }, "self", "extra True DMG"],
    [/regenerates [\d/]+ Energy for each action value spent|regenerates a fixed amount of Energy/i, { dmg: 0.08 }, "self", "more Ultimates"],
    [/When entering combat, activates the wearer's Ultimate/i, { dmg: 0.2 }, "self", "Ultimate at the start"],
    [/recovers 1 Skill Point|recovers [\d/]+ Skill Point/i, { dmg: 0.04 }, "squad", "Skill Points"],
  ];
  for (const [re, s, to, note] of fixed) if (re.test(t)) { add(to, s); hit(note); }
  if (/randomly equips the character with two items/i.test(t)) hit("two random items each node");
  return out;
}

// --------------------------------------------------------------------------------------------- Bonds

export interface Summon {
  name: string;
  bond: string;
  emoji: string;
  /** SPD on the action bar. */
  spd: number;
  /** Share of the eligible fighters’ offensive contributions, or fixed owner-based damage power. */
  share: number;
  quintet?: { mult: number; amp: number };
  power?: number;
  /** A real character (Dan Heng • Permansor Terrae): shown with a portrait and stars. */
  character?: { sourceUid: number; name: string; cost: number; stars: 1 | 2 | 3 | 4; place: "on" | "off" };
  note: string;
}

/**
 * Twin Dragons' Call: the character the Bond summons while its source fights. The wiki's character list leaves him out
 * and he has no page of his own (fight/squad.ts infoOf gives him the group named after him on his source's page).
 * The fight and the coverage record both take him from here, so that the record lists the character the fight fields.
 */
export const TWIN_CALL = { bond: "Twin Dragons' Call", source: "Dan Heng • Imbibitor Lunae", name: "Dan Heng • Permansor Terrae", place: "off" } as const;
/** Who Twin Dragons' Call summons: his own roster entry where the pack has one, else his name at his source's cost. */
export function twinDragon(pack: Pick<CwPack, "characters">, sourceCost: number | undefined): { name: string; cost: number } | undefined {
  return pack.characters.find((c) => c.name === TWIN_CALL.name) ?? (sourceCost === undefined ? undefined : { name: TWIN_CALL.name, cost: sourceCost });
}

export const SUMMON_ASSUMED = {
  crimsonThornsSpd: 200, starskiffSpd: 100, svarogSpd: 90, chimeraSpd: 100, summonSpd: 110,
  maxChimeras: 5,
  /** A chimera's strength per star above 1 while the Beast Garden is below 7 (at 7 the wiki gives +150% multiplier and +40 SPD per star). */
  chimeraStarMult: 1.5,
} as const;

/**
 * AoE ATK Bond, levels 4, 6 and 8: "Increases DMG taken by Boss Enemies by 50%" (VERIFIED number).
 * How it is played is an ASSUMED approximation (squad DMG Amplification, see the Bond below).
 */
export const AOE_BOSS_DMG_TAKEN = 0.5;

export interface BondCtx {
  /** Eligible characters. base is offensive Strength with equipment, before Bond bonuses. */
  placed: { uid: number; name: string; cost: number; stars: number; items: string[]; place: "on" | "off"; base: number }[];
  /** Nodes entered so far this run (Chimera Energy, Clara's modifications). */
  nodes: number;
  /** Extra Chimera Energy from Strategies. */
  chimeraEnergy?: number;
  /** Chimera Projectors used (more chimeras) and Trick Snacks used (stars above 1). */
  chimeraExtra?: number;
  chimeraStar?: number;
  /**
   * A Boss-class enemy fights at this node. An enemy-class flag, not a node type: it is false at an Encounter node,
   * whose enemies are ordinary waves (until stage 2 it was true there). The AoE ATK Bond reads it.
   */
  boss: boolean;
  storeLevel: number;
  /** Advanced-equipment check (Xianzhou Fleet). */
  isBasic: (item: string) => boolean;
}
export interface BondEffect { bond: string; members: Partial<Stats>; squad: Partial<Stats>; perUnit: Map<number, Partial<Stats>>; summons: Summon[]; notes: string[] }

const pct = (m: RegExpExecArray | null, i = 1) => (m ? Number(m[i].replace(/,/g, "")) / 100 : 0);
/** Stats a Bond level's text grants: [members, squad]. */
export function levelStats(text: string): [Partial<Stats>, Partial<Stats>] {
  const members: Partial<Stats> = {}, squad: Partial<Stats> = {};
  for (const sen of text.split(/(?<=[.!])\s+/)) {
    const to = /ally squad|all allies|squad gains/i.test(sen) ? squad : members;
    const add = (k: keyof Stats, v: number) => { to[k] = (to[k] ?? 0) + v; };
    let m: RegExpExecArray | null;
    if ((m = /([\d.]+)%\s*On(?:-Field)?(?:\/|-\/|\s*\/\s*)Off-Field Strength|([\d.]+)%\s*On-\/Off-Field Strength/i.exec(sen))) add("str", pct(m, m[1] ? 1 : 2));
    if ((m = /([\d.]+)%\s*(?:Break )?DMG Amplification/i.exec(sen))) add("dmg", pct(m));
    if ((m = /([\d.]+)%\s*DoT Amplification/i.exec(sen))) add("dmg", pct(m) * 0.7);
    if ((m = /([\d.]+)%\s*Lucky Strike(?: Rate)?/i.exec(sen))) add("lucky", pct(m));
    if ((m = /([\d.]+)%\s*SPD Amplification/i.exec(sen))) add("spd", pct(m));
    if ((m = /([\d.]+)%\s*DMG Mitigation/i.exec(sen))) add("mit", pct(m));
    if ((m = /([\d.]+)%\s*HP Amplification/i.exec(sen))) add("hp", pct(m));
    if ((m = /Healing Strength increases by ([\d.]+)%|([\d.]+)%\s*Healing Strength|([\d.]+)%\s*Shield Strength/i.exec(sen))) add("support", Number(m[1] ?? m[2] ?? m[3]) / 100);
    if ((m = /DMG taken by the enemy increases by ([\d.]+)%|increases DMG taken by all enemies by ([\d.]+)%/i.exec(sen))) squad.dmg = (squad.dmg ?? 0) + Number(m[1] ?? m[2]) / 100;
    if ((m = /DMG dealt decreases by ([\d.]+)%/i.exec(sen))) squad.mit = (squad.mit ?? 0) + Number(m[1]) / 100;
    if ((m = /([\d.]+)%\s*"?Combo Rate/i.exec(sen))) add("dmg", pct(m) * 0.6);
  }
  return [members, squad];
}

/** The effect of one active Bond in this fight: member/squad stats, per-unit stats and summons. */
export function bondEffect(pack: CwPack, b: BondState, ctx: BondCtx): BondEffect {
  const name = b.bond.name;
  const family = name.replace(/: .*$/, "");
  const lvl = b.active?.count ?? 0;
  const out: BondEffect = { bond: name, members: {}, squad: {}, perUnit: new Map(), summons: [], notes: [] };
  if (!b.active || b.bond.category === "Plot Armor") return out;
  const mine = ctx.placed.filter((u) => b.bond.members.includes(u.name));
  const addTo = (s: Partial<Stats>, more: Partial<Stats>, k = 1) => { for (const key of Object.keys(more) as (keyof Stats)[]) s[key] = (s[key] ?? 0) + (more[key] ?? 0) * k; };
  const unit = (uid: number, more: Partial<Stats>) => { const cur = out.perUnit.get(uid) ?? {}; addTo(cur, more); out.perUnit.set(uid, cur); };
  // Constant effects written in the Bond's summary (e.g. DoT "Ally squad gains 20% DMG Mitigation"), then the highest active level.
  // The Quintet's DMG Amplification is a grant after each attack. Parsing
  // its stack as a permanent stat as well would pay it before the first turn.
  const [sm, ss] = levelStats(b.bond.summary);
  const [lm, ls] = levelStats(b.active.effect);
  if (family === "High-Cloud Quintet") {
    for (const stats of [sm, ss, lm, ls]) delete stats.dmg;
  }
  addTo(out.members, sm); addTo(out.squad, ss); addTo(out.members, lm); addTo(out.squad, ls);
  const parsed = Object.keys(out.members).length + Object.keys(out.squad).length > 0;

  switch (family) {
    case "DoT": {
      const spd = lvl >= 9 ? 500 : lvl >= 5 ? 300 : SUMMON_ASSUMED.crimsonThornsSpd;
      // Its finalization multiplier grows 40% per DoT an ally inflicts (DoT members are the ones inflicting).
      const share = (0.06 + 0.03 * mine.length) * (lvl >= 7 ? 1.5 : 1) * (lvl >= 9 ? 2.5 : 1);
      out.summons.push({ name: "Crimson Thorns", bond: name, emoji: "🌹", spd, share, note: `${spd} SPD; detonates DoT (+40% finalization per DoT inflicted)${lvl >= 7 ? ", extra DoT instance" : ""}` });
      break;
    }
    case "Xianzhou Fleet": {
      const gear = mine.reduce((n, u) => n + u.items.length, 0);
      addTo(out.members, { dmg: 0.04 * gear });
      // Before combat, basic equipment of members temporarily becomes advanced (recommended at 4, privileged at 9).
      const basics = mine.flatMap((u) => u.items.filter(ctx.isBasic).map(() => u.uid));
      const n = lvl >= 6 ? basics.length : lvl >= 4 ? 3 : 1;
      const bump = lvl >= 9 ? 0.45 : lvl >= 4 ? 0.35 : 0.25;
      for (const uid of basics.slice(0, n)) unit(uid, { str: bump });
      if (basics.length) out.notes.push(`${Math.min(n, basics.length)} basic equipment → ${lvl >= 9 ? "privileged" : "advanced"}`);
      out.summons.push({ name: "Starskiff", bond: name, emoji: "🚀", spd: SUMMON_ASSUMED.starskiffSpd + 20 * gear, share: 0.04 + 0.012 * gear + (lvl >= 4 ? 0.1 : 0), note: `+20 SPD per equipment on members (${gear})${lvl >= 4 ? "; True DMG from members' total" : ""}` });
      break;
    }
    case "High-Cloud Quintet": {
      const steps: [number, number, number, number][] = [[2, 200, 300, 0.1], [3, 250, 600, 0.2], [4, 300, 1200, 0.4], [5, 400, 2400, 0.6]];
      const [, spd, mult, amp] = [...steps].reverse().find(([c]) => lvl >= c) ?? steps[0];
      out.summons.push({ name: "Quintet Joint", bond: name, emoji: "🎐", spd, share: helperShare(mult), quintet: { mult, amp }, note: `${mult}% base DMG; squad +${Math.round(amp * 100)}% DMG Amplification per attack (stacks)` });
      break;
    }
    case "AoE ATK": {
      // VERIFIED wording, the same sentence at levels 4, 6 and 8: "Increases DMG taken by Boss Enemies by 50%."
      // It names the enemy's class, so it needs a Boss enemy and not a Boss node. A Bond plays its highest active
      // level only, so the amount is 50% at each of them (until stage 2 this added 50% per level reached: 100% at 6
      // and 150% at 8, which no level says).
      // ASSUMED approximation, as before: played as DMG Amplification for the whole squad for the whole fight. It
      // reaches the right hits while the Boss is the only enemy, which is the only way the simulator builds one
      // (enemyPlan), but it is not the same amount as 50% more DMG taken: squad DMG Amplification goes through
      // damageFactor's soft cap, so 0.5 on a fighter with no other amplification is about 44% more damage
      // (0.5 / (1 + 0.5 / 4)), and less on one who already has some.
      if (ctx.boss && lvl >= 4) addTo(out.squad, { dmg: AOE_BOSS_DMG_TAKEN });
      if (lvl >= 6) out.summons.push({ name: "Soul", bond: name, emoji: "👻", spd: 300, share: lvl >= 8 ? 0.2 : 0.12, note: "records DMG taken by the highest-HP enemy and releases it as True DMG" });
      break;
    }
    case "Elation": {
      const stars = lvl >= 8 ? 4 : lvl >= 6 ? 3 : lvl >= 5 ? 2 : 1;
      addTo(out.squad, { str: 0.03 * stars });
      // Aha is not a generic summon: THEY are the one Aha actor the fight is assembled with (fight/assemble.ts), and
      // what THEY deal is "Interplay of Tragicomedy", played in the Aha Instant (elation.ts). 2.0.1 also listed a
      // helper here that attacked with a share of the squad's Strength: a second attacking Aha (defect 7).
      out.notes.push(`${stars}★ Aha`);
      break;
    }
    case "Twin Dragons' Call": {
      const dhil = mine.find((u) => u.name === TWIN_CALL.source);
      // The wiki's character list doesn't include Dan Heng • Permansor Terrae (he has no page of his own): same cost as Imbibitor Lunae.
      const pt = twinDragon(pack, dhil?.cost);
      if (dhil && pt && !mine.some((u) => u.name === pt.name)) {
        const stars = dhil.stars as 1 | 2 | 3 | 4;
        out.summons.push({ name: pt.name, bond: name, emoji: "🐉", spd: 100, share: 0, character: { sourceUid: dhil.uid, name: pt.name, cost: pt.cost, stars, place: TWIN_CALL.place }, note: `copies ${stars} of Dan Heng • Imbibitor Lunae's equipment` });
      }
      break;
    }
    case "Ingenious Artificer": {
      const clara = mine[0];
      if (clara) {
        const mods = ctx.nodes <= 3 ? ctx.nodes : 3 + Math.floor((ctx.nodes - 3) / 2);
        unit(clara.uid, { dmg: 0.06 * mods });
        out.summons.push({ name: "Svarog", bond: name, emoji: "🤖", spd: SUMMON_ASSUMED.svarogSpd, share: 0, power: clara.base * 0.25 * (1 + 0.06 * mods), note: `${mods} modifications (+${mods * 6}% DMG Amplification for Clara)` });
      }
      break;
    }
    case "Beast Garden": {
      const per = lvl >= 7 ? 2 : lvl >= 5 ? 3 : 4;
      // Chimera Projectors add chimeras; Trick Snacks raise their star rating (Beast Garden 7: each star +150% multiplier and +40 SPD).
      const n = Math.min(SUMMON_ASSUMED.maxChimeras, Math.floor((ctx.nodes + (ctx.chimeraEnergy ?? 0)) / per)) + (ctx.chimeraExtra ?? 0);
      const stars = 1 + (ctx.chimeraStar ?? 0);
      const starMult = lvl >= 7 ? 1 + 1.5 * stars : SUMMON_ASSUMED.chimeraStarMult ** (stars - 1);
      for (let i = 0; i < n; i++) out.summons.push({ name: `Chimera ${i + 1}`, bond: name, emoji: "🦄", spd: SUMMON_ASSUMED.chimeraSpd + (lvl >= 7 ? 40 * stars : 0), share: 0.025 * starMult * (lvl >= 10 ? 2 : 1), note: `${stars}-star · recruited with Chimera Energy (1 per node, ${per} per chimera)` });
      break;
    }
    case "Summon": {
      const power = Number(/(\d+) point\(s\) of "Summon Power/i.exec(b.active.effect)?.[1] ?? 1);
      for (const u of mine) out.summons.push({ name: `${u.name}'s summon`, bond: name, emoji: "✨", spd: SUMMON_ASSUMED.summonSpd, share: 0, power: u.base * 0.1 * power, note: `Summon Power ${power}` });
      break;
    }
    case "Astropolis Merchant Guild": {
      // VERIFIED (HSR Wiki, Version 4.7): each Guild character gives the Bond's members 2% Lucky Strike Rate and
      // Lucky Strike DMG, more with their star rating, and level 3 raises the star rating's share by 100%.
      // ASSUMED: the page gives no amounts for 2 and 3 stars, so each star counts 2%, and level 3 doubles all of it.
      // The generic reader above has already added the summary's Lucky Strike Rate once as a flat 2%. It is this
      // case's own number, so it is taken out: until stage 2 it was paid twice (Lucky Strike Rate stood 2 points above
      // Lucky Strike DMG).
      // NOT PLAYED, and kept as gaps: the page activates one level per 3-STAR Guild character deployed, and here the
      // level is the number of Guild characters, as for every Bond; level 1 (1 Experience per paid Store refresh),
      // level 2 (a free refresh per node), level 3's Guild character in the Store, level 4 (the Astropolis Treasury),
      // level 6 (Store characters upgraded to 2/3/4 stars at the 1-star price: no source gives the odds of each star,
      // so no split is invented) and the appearance rate that does not fall with the Store level. Store odds and
      // merging are as they were. The level 5 card is granted in run.ts (itemGrants).
      if (sm.lucky) out.members.lucky = (out.members.lucky ?? 0) - sm.lucky;
      const stars = mine.reduce((n, u) => n + u.stars, 0);
      addTo(out.members, { lucky: 0.02 * stars * (lvl >= 3 ? 2 : 1), luckyDmg: 0.02 * stars * (lvl >= 3 ? 2 : 1) });
      break;
    }
    case "Stellaron Hunters": {
      const pieces = lvl >= 5 ? 3 : lvl >= 3 ? 2 : 1;
      const [wear, squad] = lvl >= 7 ? [0.6, 0.24] : lvl >= 5 ? [0.3, 0.12] : [0.2, 0.08];
      out.members = {};
      for (const u of mine.slice(0, pieces)) unit(u.uid, { dmg: wear * 2 });
      addTo(out.squad, { dmg: squad * pieces });
      out.notes.push(`${pieces} Script Equipment`);
      break;
    }
    case "Intertwined Dreamscapes": {
      out.members = {};
      const dancers = [...mine].sort((a, c) => c.base - a.base).slice(0, 2);
      // Level 2 only triggers "Dance of Two" (a joint attack); 3+ adds the listed buffs.
      const [str, spd] = lvl >= 5 ? [1.2, 0.6] : lvl >= 4 ? [0.8, 0.4] : lvl >= 3 ? [0.4, 0.2] : [0.15, 0];
      for (const d of dancers) unit(d.uid, { str, spd, dmg: 0.1 });
      out.notes.push(`dancers: ${dancers.map((d) => d.name).join(" & ")}`);
      break;
    }
    case "Galactic Voyager": {
      const bonus = Number(/([\d.]+)% bonus/i.exec(b.active.effect)?.[1] ?? 100) / 100;
      out.squad = { str: 0.1 * bonus };
      out.members = { str: 0.1 * bonus };
      break;
    }
    case "Girls Band": {
      out.squad = { str: b.count === 4 ? 0.3 : b.count === 1 ? 0.1 : 0 };
      break;
    }
    case "Phantasmoon Games": {
      if (/Roll-Call/.test(name)) {
        out.members = {};
        if (lvl >= 3 && ctx.placed.length) { const top = [...ctx.placed].sort((a, c) => c.base - a.base)[0]; unit(top.uid, { str: 0.3 }); out.notes.push(`${top.name} performs Roll-Call`); }
        if (lvl >= 9) addTo(out.squad, { str: 2 });
      }
      if (/Experience/.test(name)) {
        const each = Number(/additionally increases ([\d.]+)%/i.exec(b.active.effect)?.[1] ?? /For every level, grants ([\d.]+)%/i.exec(b.active.effect)?.[1] ?? 0) / 100;
        addTo(out.members, { str: each * ctx.storeLevel });
      }
      break;
    }
    case "Flame Reaver": addTo(out.members, { dmg: 0.3 }); break;
    case "Galaxy Ranger": {
      // Ashveil appoints an on-field character (here: the strongest other one); its star rating multiplies the bonus.
      const ranger = [...ctx.placed].filter((u) => u.place === "on" && !b.bond.members.includes(u.name)).sort((a, c) => c.base - a.base)[0] ?? mine[0];
      if (ranger) { const k = [1, 2, 4, 8][Math.min(3, ranger.stars - 1)]; unit(ranger.uid, { dmg: 0.12 * k, spd: 0.12 * k }); out.notes.push(`Galaxy Ranger: ${ranger.name}`); }
      out.members = {};
      break;
    }
  }
  // Bonds whose effects aren't stats (store, items): a modest share for members (the old model), so they still count.
  if (!parsed && !out.summons.length && !out.perUnit.size && !Object.keys(out.members).length && !Object.keys(out.squad).length) {
    out.members = { str: ({ bronze: 0.08, silver: 0.12, gold: 0.18, plat: 0.25 } as Record<string, number>)[b.tier ?? "bronze"] ?? 0.08 };
    out.notes.push("non-combat effects (store, items) → small member bonus");
  }
  return out;
}
