/**
 * Squad calculations for a single node. The caller resolves run-specific choices. Nothing here is random: the Elation
 * part is preparation information only (who takes part, Aha's SPD), and the fight plays Elation itself (elation.ts).
 */
import { resolveExpress, type ExpressSetup } from "./express";
import { describeNode, encounterOrBossNode, type NodeContext, type NodeKind } from "./nodeContext";
import { addStats, bondEffect, HIDDEN_MMR_TIERS, itemEffect, offenseMult, powerMult, statLine, zeroStats, type BondCtx, type Stats, type Summon } from "../combat";
import { ELATION_KITS, elationPrep, starOf, type AhaState, type MmrTier } from "../elation";
import { ENGINE_ASSUMED, type CombatStar } from "../engine";
import { baseItem, isPrivileged, itemKind } from "../items";
import { SUMMONS_ASSUMED } from "./summons";
import { kitEffect } from "../kits";
import { fieldOf, type CwCharInfo } from "../parse";
import { kitScale, profileOf, typicalMoves } from "../profiles";
import type { CombatUnit, RuleCombat } from "../rules";
import type { BondState, CwPack } from "../sim";
import { BASE_LUCKY, starField, starStrength } from "../stats";

export interface SquadUnit {
  uid: number; name: string; cost: number; stars: 1 | 2 | 3; items: string[];
  /** A non-character squad member (Peppy): no strength of its own, never merges, its Emblems count for Bonds. */
  npc?: boolean;
  /** Whatever Dice: basic equipment it put on this unit for the current node. */
  dice?: string[];
}
/**
 * `slot`: the On-Field place the unit stands in, from 1, as the board has it (run.ts gives it, empty places counted).
 * Without it an On-Field unit's place is its position among the On-Field entries of the list.
 */
export interface Placed { u: SquadUnit; place: "on" | "off"; slot?: number }
type CombatUnitData = Omit<SquadUnit, "stars"> & { stars: CombatStar };
/**
 * A summon of the squad. `kit`: it is a summon of that character's own kit. The fight fields it from the character's
 * profile (fight/summons.ts) and from nowhere else: this entry is the squad's record of it (name, SPD, and its
 * strength for the display, which is 0 when its damage is already part of its owner's Strength).
 */
export interface SummonPower extends Summon { power: number; fighter?: ResolvedFighter; kit?: { uid: number; mult: number } }
/** One summon under two names ("Super Svarog" on Clara's page, "Svarog" in her Bond). */
const sameSummon = (a: string, b: string) => a === b || a.endsWith(` ${b}`) || b.endsWith(` ${a}`);

export interface ItemContext {
  singularity?: { stats: readonly string[]; scale: number };
  /** The node's type, for equipment whose text names nodes ("in Encounter and Boss Nodes"). */
  node?: NodeKind;
  /**
   * The older way to say the same, kept for callers written before stage 2: true at an Encounter or a Boss node.
   * It is a node-type flag and says nothing about a Boss enemy. Ignored when `node` is given.
   */
  boss?: boolean;
  rating?: number;
  meal4?: boolean;
  scripts?: number;
  bigBond?: boolean;
}

interface PlotMember {
  uid: number; name: string; cost: number; stars: number; place: "on" | "off"; bonds: string[];
}

/**
 * Where the squad fights. There are two ways to say it, and a caller must give one:
 *
 * - `node` (stage 2): the node's type and, separately, the enemy classes it is fought against (fight/nodeContext.ts).
 *   This is the only form that can describe an Encounter, which is "an Encounter or Boss node" for equipment and has
 *   no Boss enemy for Bonds and rules.
 * - `boss` (the form every caller used until stage 2, kept so they keep working): one flag for both questions.
 *   `true` is read as a Boss node fought against a Boss enemy, `false` as a Combat node fought against ordinary
 *   waves. That is what the flag did for equipment, Bonds and Hidden MMR before; the node contexts it stands for are
 *   built by `squadNode` below. (Stage 1's run also set it at Encounters, which was defect 3; the run now gives `node`.)
 *
 * `node` takes precedence: when it is given, `boss` is not read at all.
 */
export type SquadNodeInput = { node: NodeContext; boss?: boolean } | { node?: undefined; boss: boolean };

/** The node context a squad input stands for: its `node`, or else the one its legacy `boss` flag means. */
export function squadNode(input: SquadNodeInput): NodeContext {
  return input.node ?? describeNode({ kind: input.boss ? "Boss" : "Combat", plane: 0, lastCombat: false });
}

export type SquadContext = SquadNodeInput & {
  placed: Placed[];
  touched: BondState[];
  bondContext: Omit<BondCtx, "placed" | "boss">;
  av: number | null;
  singularity?: ItemContext["singularity"];
  aha: AhaState | null;
  ahaItems: string[];
  store: Pick<Stats, "on" | "off" | "dmg" | "spd" | "mit" | "lucky">;
  express: ExpressSetup;
  holders: ReadonlySet<number>;
  promotions?: (candidates: SquadUnit[]) => RuleCombat["starUp"];
  robot: { spd: number; mult: number } | null;
  whimsy: number;
  advantage: Partial<Stats>;
  battlePrep: boolean;
  plotBondCategory: string;
  rollCall7: boolean;
  // Both callbacks use offensive contributions. Display estimates never enter combat rules.
  plotBonus?: (member: PlotMember, all: PlotMember[], share: (member: PlotMember) => number) => { strength: number; spd: number };
  resolveRules?: (units: CombatUnit[], bonds: BondState[], summons: number, promotions: RuleCombat["starUp"]) => RuleCombat;
};

export const SQUAD_WEIGHTS = {
  /** Extra for an advanced item the wiki lists as good on that character. */
  recommended: 0.1,
  /** How much the HP bonus counts toward strength. */
  hpWeight: 0.5,
} as const;

export const STRENGTH_FALLBACK: Record<number, number[]> = { 1: [100, 160, 220], 2: [125, 190, 260], 3: [140, 220, 300], 4: [175, 270, 450], 5: [200, 320, 2000] };

const PERMANSOR = "Dan Heng • Permansor Terrae";
/**
 * A character's wiki info. Dan Heng • Permansor Terrae has no page of his own: Dan Heng • Imbibitor Lunae's page gives him
 * the same HP and SPD, On-Field Strength 100/160/200 and Off-Field Strength equal to Imbibitor Lunae's On-Field (200/320/2000).
 */
export function infoOf(pack: CwPack, name: string): CwCharInfo | undefined {
  const own = pack.info?.[name];
  if (own || name !== PERMANSOR) return own;
  const il = pack.info?.["Dan Heng • Imbibitor Lunae"];
  if (!il) return undefined;
  const hit = PERMANSOR_INFO.get(il);
  if (hit) return hit;
  // The page has one ability group per character. Permansor Terrae's kit is the group that carries his name (his
  // Skill, his Bondmate and "Souldragon"), and his card is the page's second. Until stage 2 he was given the page as
  // it stood, and the group reader fell back to the first group: he fought with Imbibitor Lunae's rows, his Counter
  // included, and "Souldragon" was never read. A page without such a group gives him no rows of his own.
  const groups = il.abilities?.filter((g) => g.group === PERMANSOR);
  const info: CwCharInfo = {
    ...il, field: "off", onField: [100, 160, 200], offField: il.onField,
    ...(il.abilities && { abilities: groups ?? [] }),
    ...(groups?.length && il.summaries && il.summaries.length >= 2 && { summaries: [il.summaries[1]] }),
  };
  PERMANSOR_INFO.set(il, info);
  return info;
}
const PERMANSOR_INFO = new WeakMap<CwCharInfo, CwCharInfo>();

interface CostEstimate { values: number[]; source: "cost median" | "built-in" }
const medians = new WeakMap<CwPack, Map<number, CostEstimate>>();
/**
 * Strength by star for a character whose wiki page is missing from the data (none in 4.7 today; a new character can lack one):
 * the median of the same cost's characters (both positions), else the old fallback.
 */
function costEstimate(pack: CwPack, cost: number): CostEstimate {
  let m = medians.get(pack);
  if (!m) { m = new Map(); medians.set(pack, m); }
  const hit = m.get(cost);
  if (hit) return hit;
  const infos = Object.values(pack.info ?? {}).filter((x) => x.cost === cost);
  const med = (xs: number[]) => { const a = [...xs].sort((p, q) => p - q); return a.length ? a[Math.floor(a.length / 2)] : 0; };
  // ASSUMED missing-page estimate. Keep HP out of the cost median used for damage.
  const out = infos.length ? [0, 1, 2].map((k) => med(infos.map((x) => Math.max(x.onField[k] ?? 0, x.offField[k] ?? 0)))) : (STRENGTH_FALLBACK[cost] ?? STRENGTH_FALLBACK[1]);
  const estimate: CostEstimate = { values: out, source: infos.length ? "cost median" : "built-in" };
  m.set(cost, estimate);
  return estimate;
}

export function costMedian(pack: CwPack, cost: number): number[] {
  return costEstimate(pack, cost).values;
}

function permits(info: CwCharInfo | undefined, place: Placed["place"]) {
  const field = fieldOf(info);
  return !field || field === "both" || field === place;
}

function readBase(pack: CwPack, u: SquadUnit, place: Placed["place"], stars: CombatStar) {
  const info = infoOf(pack, u.name);
  const fallback = info ? undefined : costEstimate(pack, u.cost);
  const strength = starStrength(fallback?.values ?? (place === "on" ? info?.onField : info?.offField), stars);
  const ownStrength = strength.value;
  const eligible = !u.npc && permits(info, place) && ownStrength > 0;
  const hp = starField(info?.hp, stars), spd = starField(info?.spd, stars);
  const healing = starField(info?.healing, stars), shield = starField(info?.shield, stars);
  const sources = {
    strength: fallback
      ? `ASSUMED ${stars === 4 ? "fourth Strength from " : ""}${fallback.source}`
      : strength.source,
    hp: hp.source, spd: spd.source, healing: healing.source, shield: shield.source,
  };
  // The existing Aeon cost bonus is offensive. Only the display estimate includes HP.
  const aeon = u.name === "Aeon ★ Aha" ? (u.cost >= 7 ? 2 : u.cost >= 5 ? 1.25 : 1) : 1;
  const base = eligible ? ownStrength * aeon : 0;
  return {
    u: { ...u, stars }, info, place, permanentStar: u.stars, eligible, ownStrength, sources, base,
    display: base * (1 + hp.value / 100 * SQUAD_WEIGHTS.hpWeight),
    hp: hp.value / 100, spd: spd.value / 100, healing: healing.value, shield: shield.value,
  };
}

type Base = ReturnType<typeof readBase>;

/** Display and planning only. */
export function unitBase(u: SquadUnit, place: "on" | "off", pack: CwPack): number {
  return readBase(pack, u, place, u.stars).display;
}

/** What a unit's own equipment does: stats on itself, and passives for the whole squad. */
export function unitItems(u: CombatUnitData, place: "on" | "off", pack: CwPack, ctx: ItemContext = {}): { self: Stats; squad: Partial<Stats>[]; notes: string[] } {
  let self = zeroStats();
  const squad: Partial<Stats>[] = [];
  const notes: string[] = [];
  // Evolution Modification Module: the first advanced item counts as privileged.
  const evo = u.items.includes("Evolution Modification Module");
  const firstAdv = u.items.find((it) => itemKind(pack, it) === "advanced" && !isPrivileged(it));
  for (const it of [...u.items, ...(u.dice ?? [])]) {
    if (it === "Imploding Singularity" && ctx.singularity) {
      for (const line of ctx.singularity.stats) self = addStats(self, statLine(line), ctx.singularity.scale);
      continue;
    }
    const fx = itemEffect(pack, it, { place, stars: u.stars, node: ctx.node, boss: !!ctx.boss, privileged: (evo && it === firstAdv) || isPrivileged(it), cost: u.cost, rating: ctx.rating, meal4: ctx.meal4, scripts: ctx.scripts, bigBond: ctx.bigBond });
    self = addStats(self, fx.self);
    if (Object.keys(fx.squad).length) squad.push(fx.squad);
    if (fx.notes.length) notes.push(`${it}: ${fx.notes.join(", ")}`);
    if (pack.equipment?.advanced.find((a) => a.name === baseItem(it))?.users.includes(u.name)) self = addStats(self, { str: SQUAD_WEIGHTS.recommended });
  }
  return { self, squad, notes };
}

/** One unit's strength in a position on its own: wiki strength, HP bonus and its equipment's stats. */
export function unitPower(u: SquadUnit, place: "on" | "off", pack: CwPack, ctx: ItemContext = {}): number {
  const base = unitBase(u, place, pack);
  if (!base) return 0;
  return base * powerMult(unitItems(u, place, pack, ctx).self, place);
}

/**
 * Hidden MMR (Silver Wolf LV.999): the DMG multiplier she has once the fight's own Punchline gains bring it to each
 * threshold: her kit's DMG Amplification at 180 and Awesome Shades' tiers. The bonus is DMG Amplification like any
 * other, so it goes through the same conversion as the rest of her offence; the fight applies it from the gain that
 * reaches the threshold, and not before (2.0.1 gave it for the whole fight when a forecast said she would get there).
 */
function hiddenMmrTiers(pack: CwPack, x: Base, stats: Stats, node: NodeKind): MmrTier[] | undefined {
  const kit = ELATION_KITS[x.u.name];
  if (!x.eligible || kit?.hiddenMmrStart === undefined) return undefined;
  const { u, place } = x;
  const shades = u.items.find((i) => i.startsWith("Awesome Shades")) ?? "";
  const before = offenseMult(stats, place);
  const out: MmrTier[] = [];
  for (const at of HIDDEN_MMR_TIERS) {
    const up = starOf(kit.mmrDmgAt180, u.stars) / 100 + (itemEffect(pack, shades, { place, stars: u.stars, node, boss: encounterOrBossNode(node), mmr: at }).self.dmg ?? 0);
    const mult = before > 0 ? offenseMult(addStats(stats, { dmg: up }), place) / before : 1;
    if (mult !== (out[out.length - 1]?.mult ?? 1)) out.push({ at, mult });
  }
  return out;
}

// One final combat record. Keep power and noBonds for the existing estimates and UI only.
function resolveFighter(pack: CwPack, x: Base, beforeSpeed: Stats, plot: number, noBonds: number, input: SquadContext, node: NodeContext, slot?: number) {
  const { u, eligible, place, info } = x;
  // Preserve the reference context exactly, without reversing a floating-point SPD addition.
  const referenceSpd = x.spd + beforeSpeed.spd;
  const stats = eligible ? addStats(beforeSpeed, { spd: input.store.spd }) : beforeSpeed;
  return {
    uid: u.uid, name: u.name, cost: u.cost, permanentStar: x.permanentStar, combatStar: u.stars, place, eligible,
    // The On-Field place, for "the on-field Slot 1" (fight/teamEffects.ts). None Off-Field, and none for a character a Bond summons.
    ...(place === "on" && slot !== undefined && { slot }),
    ownStrength: x.ownStrength, sources: x.sources,
    offense: x.base * offenseMult(stats, place),
    defense: { hp: x.hp + stats.hp, mit: stats.mit },
    // Defect 8: the Lucky Strike Rate on the character sheet, base 5% included, once. This is the rate the fight
    // rolls against for ordinary and Elation hits alike (2.0.1 left the base out of ordinary hits and Elation added
    // its own). Not clamped here: Lost Luck comes off first, in the fight. A unit that does not fight has none.
    referenceSpd, spd: x.spd + stats.spd, lucky: eligible ? BASE_LUCKY + stats.lucky : 0, luckyDmg: stats.luckyDmg,
    energy: stats.energy, brk: stats.brk, support: stats.support,
    // The HP Amplification of the character's own page at this star, apart from what the squad adds (`defense.hp` is both).
    ownHp: x.hp,
    healingStrength: x.healing, shieldStrength: x.shield,
    items: eligible ? u.items : [], plotArmor: input.holders.has(u.uid),
    profile: eligible ? profileOf(info, u.name, u.stars, place, u.cost, typicalMoves(pack)) : undefined,
    measurement: eligible ? kitScale(pack, u.name, u.stars, place, u.cost, info) : undefined,
    // Awesome Shades is read as equipment, so it gets the node's type like any other piece (none of its tiers names a node or an enemy).
    hiddenMmr: hiddenMmrTiers(pack, x, stats, node.kind),
    stats, plot, noBonds, power: x.display * powerMult(stats, place),
  };
}

export type ResolvedFighter = ReturnType<typeof resolveFighter>;

export function resolveSquad(pack: CwPack, input: SquadContext) {
  const { placed, av, touched, store, rollCall7, robot } = input;
  // One description of the node from here on, whichever form the caller used (SquadNodeInput).
  const node = squadNode(input);
  const characters = placed.filter((x) => !x.u.npc);
  const candidates = characters.filter(({ u, place }) => permits(infoOf(pack, u.name), place));
  const promotions = input.promotions?.(candidates.map((x) => x.u)) ?? new Map<number, { stars: 3 | 4 }>();
  const roster = characters.map(({ u, place }) => readBase(pack, u, place, promotions.get(u.uid)?.stars ?? u.stars));
  const fighters = roster.filter((x) => x.eligible);
  const idle = roster.filter((x) => !x.eligible).map((x) => x.u.name);
  // Meal Components scale with the "Restaurant Star Rating" (total stars of deployed The Grand Restaurant characters);
  // Stellaron Hunter Cartridges with the squad's Script Equipment (1/2/3 pieces at Bond 2/3/5).
  const restaurant = touched.find((b) => b.bond.name === "The Grand Restaurant");
  const hunters = touched.find((b) => b.bond.name === "Stellaron Hunters")?.count ?? 0;
  // Equipment reads the node's type. `boss` repeats it in the older form (ItemContext.boss).
  const ctx = { singularity: input.singularity, node: node.kind, boss: encounterOrBossNode(node.kind), rating: restaurant ? fighters.filter((x) => restaurant.bond.members.includes(x.u.name)).reduce((n, x) => n + x.u.stars, 0) : 0, meal4: (restaurant?.count ?? 0) >= 4,
    scripts: hunters >= 5 ? 3 : hunters >= 3 ? 2 : hunters >= 2 ? 1 : 0, bigBond: touched.some((b) => b.tier && b.count >= 4) };
  const items = new Map(fighters.map((x) => [x.u.uid, unitItems(x.u, x.place, pack, ctx)]));
  const raw = fighters.reduce((n, x) => n + x.display * powerMult(items.get(x.u.uid)!.self, x.place), 0);
  // Equipment passives that help the whole squad (Weapon Master, Meteor Wings, Sturdy Plate…).
  const aStar = input.aha?.star ?? 0;
  // Aha's Survival/Support equipment works for the squad all the time (Aha User Manual ⑥).
  const ahaSquad = aStar ? input.ahaItems.map((it) => itemEffect(pack, it, { place: "on", stars: aStar, node: node.kind, boss: encounterOrBossNode(node.kind) }).squad) : [];
  const squadItems = [...[...items.values()].flatMap((x) => x.squad), ...ahaSquad].reduce<Stats>((a, b) => addStats(a, b), zeroStats());
  const bonds = touched.filter((b) => b.tier);
  const teamBonds = bonds.filter((b) => b.bond.category !== input.plotBondCategory);
  const bctx: BondCtx = {
    placed: fighters.map(({ u, place, base }) => ({
      uid: u.uid, name: u.name, cost: u.cost, stars: u.stars, items: u.items, place,
      base: base * offenseMult(items.get(u.uid)!.self, place),
    })),
    // Bonds read the enemy's class (BondCtx.boss): the AoE ATK Bond's "DMG taken by Boss Enemies".
    ...input.bondContext, boss: node.bossEnemy,
  };
  const effects = teamBonds.map((b) => bondEffect(pack, b, bctx));
  // Every character's kit for where they stand: team buffs, enemy debuffs, ally actions, shields, healing, named summons (kits.ts).
  const kits = fighters.map((x) => ({ x, k: kitEffect(x.info, x.u.name, x.u.stars, x.place, x.u.cost) }));
  const kitSquad = kits.reduce<Stats>((a, { k }) => addStats(a, k.squad), zeroStats());
  const memberOf = (e: (typeof effects)[number], name: string) => teamBonds.find((b) => b.bond.name === e.bond)?.bond.members.includes(name) ?? false;
  // 4.7 extras: Trailblaze Store stats, Plot Armor (options, Plot Armor Bonds, Roll-Call 7).
  const ctxs: PlotMember[] = fighters.map((x) => ({ uid: x.u.uid, name: x.u.name, cost: x.u.cost, stars: x.u.stars, place: x.place, bonds: touched.filter((b) => b.bond.members.includes(x.u.name)).map((b) => b.bond.name.replace(/: .*$/, "")) }));
  const share = (c: PlotMember) => effects.filter((e) => memberOf(e, c.name)).reduce((n, e) => n + (e.members.str ?? 0) + (e.members.dmg ?? 0), 0);
  const active = fighters.map((x) => {
    const c = ctxs.find((y) => y.uid === x.u.uid)!;
    const plot = input.plotBonus?.(c, ctxs, share) ?? { strength: 0, spd: 0 };
    let st = addStats(items.get(x.u.uid)!.self, squadItems);
    const noBonds = st;
    for (const e of effects) {
      if (memberOf(e, x.u.name)) st = addStats(st, e.members);
      st = addStats(st, e.squad);
      const own = e.perUnit.get(x.u.uid);
      if (own) st = addStats(st, own);
    }
    st = addStats(st, kitSquad);
    // Cipher's fixed "Coin of Whimsy": Lucky Strike Rate 5%, and her record multiplier grows with Charge (0.5%/0.6%/0.8% per 10).
    if (x.u.name === "Cipher") st = addStats(st, { lucky: 0.05, dmg: Math.floor(input.whimsy / 10) * [0.005, 0.006, 0.008][Math.min(2, x.u.stars - 1)] });
    st = addStats(st, input.advantage);
    if (input.battlePrep) st = addStats(st, { dmg: 0.05 });
    st = addStats(st, { ...store, spd: 0 });
    st = addStats(st, { str: plot.strength, spd: plot.spd });
    return { x, stats: st, plot: plot.strength, noBonds: x.display * powerMult(noBonds, x.place) };
  });
  // Every summon of the squad is one instance (defect 2), and each is counted once:
  // - a character's named kit summon stands in place of the Summon Bond's generic helper for that character;
  // - a kit summon and a Bond helper that are the same summon under two names are one (which of the two acts is
  //   settled below, once the profiles are known).
  // 2.0.1 counted the Summon Bond's helper and the named summon that replaced it as two.
  const kitNames = kits.flatMap(({ x, k }) => k.summons.map((s) => ({ owner: x.u.name, name: s.name })));
  const kitOwners = new Set(kitNames.map((k) => k.owner));
  const bondHelpers = effects.flatMap((e) => e.summons).filter((m) => !(m.bond === "Summon" && kitOwners.has(m.name.replace(/'s summon$/, ""))));
  const twinOf = (m: Summon) => (m.character ? undefined : kitNames.find((k) => sameSummon(k.name, m.name)));
  const summonCount = kitNames.length + bondHelpers.filter((m) => !twinOf(m)).length;
  // Named Environment/Strategy combat rules (rules.ts): squad and per-character stats, star-ups, enemy changes.
  const shared = (name: string) => teamBonds.filter((b) => (b.bond.category === "Faction" || b.bond.category === "School") && b.bond.members.includes(name)).length;
  const rules = input.resolveRules?.(
    active.map(({ x, stats }) => ({
      uid: x.u.uid, name: x.u.name, cost: x.u.cost, stars: x.u.stars, items: x.u.items, place: x.place,
      // Rules that read a character's Lucky Strike Rate (Lucky One, Overflowing Luck…) read the sheet's rate too.
      power: x.base * offenseMult(stats, x.place), lucky: BASE_LUCKY + stats.lucky, sharedBonds: shared(x.u.name),
    })),
    // The squad's summons, each instance once, the Elation Bond's Aha among them. No rule reads the number any more:
    // Strength in Numbers counts On-Field characters and memosprites, in the fight, as the memosprites arrive
    // (rules.ts, RuleCombat.strengthInNumbers). Until stage 2 it took this number, ordinary summons and helpers included.
    teamBonds, summonCount + (input.aha ? 1 : 0), promotions,
  ) ?? null;
  if (rules) for (const p of active) {
    p.stats = addStats(addStats(p.stats, rules.squad), rules.per.get(p.x.u.uid) ?? {});
  }
  // On-Field places in board order: the caller's, or the position among the On-Field entries (a unit that is no
  // character holds its place too).
  const slots = new Map<number, number>();
  placed.filter((x) => x.place === "on").forEach((x, i) => slots.set(x.u.uid, x.slot ?? i + 1));
  const per = roster.map((x) => {
    const p = active.find((p) => p.x === x);
    return resolveFighter(pack, x, p?.stats ?? zeroStats(), p?.plot ?? 0, p?.noBonds ?? 0, input, node, slots.get(x.u.uid));
  });
  // A team effect its page replaces while a Bond is active ('When the "Counter" Bond is active, instead…', Mydei's
  // Slot 1 bonus) is left out of the fight while that Bond is. What the page gives instead is NOT PLAYED.
  for (const p of per) {
    const own = p.profile?.effects;
    if (!own?.some((e) => e.unless && bonds.some((b) => b.bond.name === e.unless!.bond))) continue;
    const kept = own.filter((e) => !(e.unless && bonds.some((b) => b.bond.name === e.unless!.bond)));
    p.profile = { ...p.profile, effects: kept.length ? kept : undefined };
  }
  // Elation before the fight: who takes part and how fast Aha is. Information only; the fight plays Elation itself.
  const elation = elationPrep(
    // `page`: the Elation abilities a character's page states for their position (profiles.ts), for one the table has no kit for.
    per.filter((p) => p.eligible).map((p) => ({ name: p.name, stars: p.combatStar, spd: ENGINE_ASSUMED.baseSpd * Math.max(0.2, 1 + p.spd) * (p.profile?.spdMult ?? 1), ...(p.profile?.elation && { page: p.profile.elation }) })),
    input.aha, av ?? 150,
  );
  const units = per.reduce((n, x) => n + x.power, 0);
  const bonus = units / Math.max(1, per.reduce((n, x) => n + x.noBonds, 0)) - 1;
  // Bond summons fight too (Crimson Thorns, Starskiff, Quintet Joint, Soul, Aha, chimeras, Svarog, Dan Heng • Permansor Terrae…).
  // Named summons from kits (Numby, Lightning-Lord, Little Ica…) replace the Summon Bond's generic ones and get its
  // Summon Power (ASSUMED, SUMMONS_ASSUMED.bondPower): a multiplier on what the kit's summons deal.
  const summonBond = effects.find((e) => e.bond === "Summon");
  const summonPowerLevel = summonBond ? Number(/Summon Power (\d)/.exec(summonBond.summons[0]?.note ?? "")?.[1] ?? 0) : 0;
  // A kit summon and a Bond helper that are one summon: the kit's acts when the page lists damage for it (the Bond's
  // generic strength is then not added); otherwise the Bond's helper acts and the kit's ASSUMED share is dropped, so
  // that one ASSUMED share is never stacked on another.
  const dropped = new Set<Summon>();
  const kitSummons: SummonPower[] = [];
  for (const p of per) {
    const own = p.profile?.summons;
    if (!p.eligible || !p.profile || !own?.length) continue;
    const mult = summonBond?.summons.some((g) => g.name === `${p.name}'s summon`) ? 1 + SUMMONS_ASSUMED.bondPower * summonPowerLevel : 1;
    const kept = own.filter((def) => {
      const twin = bondHelpers.find((m) => !m.character && sameSummon(def.name, m.name));
      if (!twin) return true;
      if (def.share !== undefined) return false;
      dropped.add(twin);
      return true;
    });
    // The profile says what the fight fields. A summon the Bond's helper stands for is taken out of it here.
    if (kept.length !== own.length) p.profile = { ...p.profile, summons: kept.length ? kept : undefined };
    const ownSpd = ENGINE_ASSUMED.baseSpd * Math.max(0.2, 1 + p.spd) * (p.profile.spdMult ?? 1);
    for (const def of kept) kitSummons.push({
      name: def.name, bond: `${p.name}'s kit`, emoji: "✨", spd: Math.round("points" in def.spd ? def.spd.points : ownSpd * def.spd.share), share: 0,
      // For the display only. A summon whose damage the page lists is part of its owner's Strength already.
      power: def.share !== undefined ? p.offense * def.share * mult : 0, note: def.note, kit: { uid: p.uid, mult },
    });
  }
  const bondSummons = bondHelpers.filter((m) => !dropped.has(m));
  const summons: SummonPower[] = [...bondSummons, ...kitSummons].map((m) => {
    if ("kit" in m && m.kit) return m as SummonPower;
    if (m.character) {
      const c = m.character;
      const src = fighters.find((x) => x.u.uid === c.sourceUid)!;
      const copy = { uid: -1, name: c.name, cost: c.cost, stars: src.permanentStar, items: src.u.items.slice(0, c.stars) };
      const x = readBase(pack, copy, c.place, c.stars);
      const stats = x.eligible
        ? addStats(addStats(unitItems(x.u, x.place, pack, ctx).self, squadItems), { ...store, spd: 0 })
        : zeroStats();
      const fighter = resolveFighter(pack, x, stats, 0, 0, input, node);
      return { ...m, fighter, power: fighter.offense };
    }
    // ASSUMED Bond shares apply to individual offensive contributions, never display Strength.
    return { ...m, power: m.power ?? per.reduce((n, p) => n + m.share * p.offense, 0) };
  });
  const summonPower = summons.reduce((n, m) => n + m.power, 0);
  const express = resolveExpress(input.express, per.flatMap((p, i) => p.eligible && p.items.includes("Trailblaze's Whistle") ? [i] : []));
  // Display only. No forecast of collisions, actions or earned stacks.
  const power = units + summonPower;
  return { raw, bonus, power, bonds, idle, per, summons, effects, rules, kits: kits.map(({ x, k }) => ({ uid: x.u.uid, name: x.u.name, kit: k })), express, robot, store, rollCall7, squadItems, elation, ahaStar: aStar };
}

export type SquadPower = ReturnType<typeof resolveSquad>;
