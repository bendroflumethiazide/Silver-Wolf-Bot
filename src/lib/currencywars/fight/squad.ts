/** Squad calculations for a single node. The caller resolves run-specific choices and supplies the Elation seed. */
import { addStats, bondEffect, itemEffect, powerMult, statLine, zeroStats, type BondCtx, type Stats, type Summon } from "../combat";
import { simulateElation, type AhaState } from "../elation";
import { baseItem, isPrivileged, itemKind } from "../items";
import { kitEffect } from "../kits";
import type { CwCharInfo } from "../parse";
import type { CombatUnit, RuleCombat } from "../rules";
import type { BondState, CwPack } from "../sim";

export interface SquadUnit {
  uid: number; name: string; cost: number; stars: 1 | 2 | 3; items: string[];
  /** A non-character squad member (Peppy): no strength of its own, never merges, its Emblems count for Bonds. */
  npc?: boolean;
  /** Whatever Dice: basic equipment it put on this unit for the current node. */
  dice?: string[];
}
export interface Placed { u: SquadUnit; place: "on" | "off" }
export interface SummonPower extends Summon { power: number }

export interface ItemContext {
  singularity?: { stats: readonly string[]; scale: number };
  boss?: boolean;
  rating?: number;
  meal4?: boolean;
  scripts?: number;
  bigBond?: boolean;
}

interface PlotMember {
  uid: number; name: string; cost: number; stars: number; place: "on" | "off"; bonds: string[];
}

export interface SquadContext {
  placed: Placed[];
  touched: BondState[];
  bondContext: Omit<BondCtx, "placed" | "av" | "boss">;
  boss: boolean;
  av: number | null;
  singularity?: ItemContext["singularity"];
  aha: AhaState | null;
  ahaItems: string[];
  elationSeed: string;
  store: { on: number; off: number; team: number; spd: number };
  express: { bonus: number; collisions: number; spd: number; mult: number; rail: number };
  robot: { spd: number; mult: number } | null;
  whimsy: number;
  advantage: Partial<Stats>;
  battlePrep: boolean;
  plotBondCategory: string;
  rollCall7: boolean;
  // Plot Armor needs the Bond shares. Combat rules need each unit's power after Plot Armor.
  plotBonus?: (member: PlotMember, all: PlotMember[], share: (member: PlotMember) => number) => { strength: number; spd: number };
  resolveRules?: (units: CombatUnit[], bonds: BondState[], summons: number) => RuleCombat;
}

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
  return il ? { ...il, field: "off", onField: [100, 160, 200], offField: il.onField } : undefined;
}

/** A unit's strength from its wiki page alone: On-/Off-Field Strength at its star and HP bonus. */
export function unitBase(u: SquadUnit, place: "on" | "off", pack: CwPack): number {
  if (u.npc) return 0;
  const info: CwCharInfo | undefined = infoOf(pack, u.name);
  const i = u.stars - 1;
  const aeon = u.name === "Aeon ★ Aha" ? (u.cost >= 7 ? 2 : u.cost >= 5 ? 1.25 : 1) : 1;
  return aeon * (info ? ((place === "on" ? info.onField : info.offField)[i] ?? 0) * (1 + ((info.hp[i] ?? 0) / 100) * SQUAD_WEIGHTS.hpWeight) : costMedian(pack, u.cost)[i]);
}

const medians = new WeakMap<CwPack, Map<number, number[]>>();
/**
 * Strength by star for a character whose wiki page is missing from the data (none in 4.7 today; a new character can lack one):
 * the median of the same cost's characters (both positions), else the old fallback.
 */
export function costMedian(pack: CwPack, cost: number): number[] {
  let m = medians.get(pack);
  if (!m) { m = new Map(); medians.set(pack, m); }
  const hit = m.get(cost);
  if (hit) return hit;
  const infos = Object.values(pack.info ?? {}).filter((x) => x.cost === cost);
  const med = (xs: number[]) => { const a = [...xs].sort((p, q) => p - q); return a.length ? a[Math.floor(a.length / 2)] : 0; };
  const out = infos.length ? [0, 1, 2].map((k) => med(infos.map((x) => Math.max(x.onField[k] ?? 0, x.offField[k] ?? 0) * (1 + ((x.hp[k] ?? 0) / 100) * SQUAD_WEIGHTS.hpWeight)))) : (STRENGTH_FALLBACK[cost] ?? STRENGTH_FALLBACK[1]);
  m.set(cost, out);
  return out;
}

/** What a unit's own equipment does: stats on itself, and passives for the whole squad. */
export function unitItems(u: SquadUnit, place: "on" | "off", pack: CwPack, ctx: ItemContext = {}): { self: Stats; squad: Partial<Stats>[]; notes: string[] } {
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
    const fx = itemEffect(pack, it, { place, stars: u.stars, boss: !!ctx.boss, privileged: (evo && it === firstAdv) || isPrivileged(it), cost: u.cost, rating: ctx.rating, meal4: ctx.meal4, scripts: ctx.scripts, bigBond: ctx.bigBond });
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

export function resolveSquad(pack: CwPack, input: SquadContext) {
  const { placed, boss, av, touched, store, rollCall7, express, robot } = input;
  const fighters = placed.filter((x) => !x.u.npc);
  // Meal Components scale with the "Restaurant Star Rating" (total stars of deployed The Grand Restaurant characters);
  // Stellaron Hunter Cartridges with the squad's Script Equipment (1/2/3 pieces at Bond 2/3/5).
  const restaurant = touched.find((b) => b.bond.name === "The Grand Restaurant");
  const hunters = touched.find((b) => b.bond.name === "Stellaron Hunters")?.count ?? 0;
  const ctx = { singularity: input.singularity, boss, rating: restaurant ? fighters.filter((x) => restaurant.bond.members.includes(x.u.name)).reduce((n, x) => n + x.u.stars, 0) : 0, meal4: (restaurant?.count ?? 0) >= 4,
    scripts: hunters >= 5 ? 3 : hunters >= 3 ? 2 : hunters >= 2 ? 1 : 0, bigBond: touched.some((b) => b.tier && b.count >= 4) };
  const items = new Map(placed.map((x) => [x.u.uid, unitItems(x.u, x.place, pack, ctx)]));
  const bases = new Map(fighters.map((x) => [x.u.uid, unitBase(x.u, x.place, pack)]));
  const raw = fighters.reduce((n, x) => n + (bases.get(x.u.uid) ?? 0) * powerMult(items.get(x.u.uid)!.self, x.place), 0);
  // Equipment passives that help the whole squad (Weapon Master, Meteor Wings, Sturdy Plate…).
  const aStar = input.aha?.star ?? 0;
  // Aha's Survival/Support equipment works for the squad all the time (Aha User Manual ⑥).
  const ahaSquad = aStar ? input.ahaItems.map((it) => itemEffect(pack, it, { place: "on", stars: aStar, boss }).squad) : [];
  const squadItems = [...[...items.values()].flatMap((x) => x.squad), ...ahaSquad].reduce<Stats>((a, b) => addStats(a, b), zeroStats());
  const bonds = touched.filter((b) => b.tier);
  const teamBonds = bonds.filter((b) => b.bond.category !== input.plotBondCategory);
  const idle = placed.filter((x) => !x.u.npc && !bases.get(x.u.uid)).map((x) => x.u.name);
  const bctx: BondCtx = {
    placed: fighters.map((x) => ({ uid: x.u.uid, name: x.u.name, cost: x.u.cost, stars: x.u.stars, items: x.u.items, place: x.place, base: (bases.get(x.u.uid) ?? 0) * powerMult(items.get(x.u.uid)!.self, x.place) })),
    ...input.bondContext, av: av ?? 150, boss,
  };
  const effects = teamBonds.map((b) => bondEffect(pack, b, bctx));
  // Every character's kit for where they stand: team buffs, enemy debuffs, ally actions, shields, healing, named summons (kits.ts).
  const kits = fighters.map((x) => ({ x, k: kitEffect(pack.info?.[x.u.name], x.u.name, x.u.stars, x.place, x.u.cost) }));
  const kitSquad = kits.reduce<Stats>((a, { k }) => addStats(a, k.squad), zeroStats());
  const memberOf = (e: (typeof effects)[number], name: string) => teamBonds.find((b) => b.bond.name === e.bond)?.bond.members.includes(name) ?? false;
  // 4.7 extras: Trailblaze Store stats, Plot Armor (options, Plot Armor Bonds, Roll-Call 7).
  const ctxs: PlotMember[] = fighters.map((x) => ({ uid: x.u.uid, name: x.u.name, cost: x.u.cost, stars: x.u.stars, place: x.place, bonds: touched.filter((b) => b.bond.members.includes(x.u.name)).map((b) => b.bond.name.replace(/: .*$/, "")) }));
  const share = (c: PlotMember) => effects.filter((e) => memberOf(e, c.name)).reduce((n, e) => n + (e.members.str ?? 0) + (e.members.dmg ?? 0), 0);
  const per = fighters.map((x) => {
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
    st = addStats(st, { on: store.on, off: store.off, dmg: store.team, str: plot.strength, spd: plot.spd });
    const base = bases.get(x.u.uid) ?? 0;
    return { uid: x.u.uid, name: x.u.name, place: x.place, power: base * powerMult(st, x.place), noBonds: base * powerMult(noBonds, x.place), spd: st.spd, plot: plot.strength, stats: st };
  });
  // Named Environment/Strategy combat rules (rules.ts): squad and per-character stats, star-ups, enemy changes.
  const shared = (name: string) => teamBonds.filter((b) => (b.bond.category === "Faction" || b.bond.category === "School") && b.bond.members.includes(name)).length;
  const rules = input.resolveRules?.(
    per.map((p) => {
      const f = fighters.find((x) => x.u.uid === p.uid)!;
      return { uid: p.uid, name: p.name, cost: f.u.cost, stars: f.u.stars, items: f.u.items, place: p.place, power: p.power, lucky: p.stats.lucky, sharedBonds: shared(p.name) };
    }),
    teamBonds, kits.reduce((n, { k }) => n + k.summons.length, 0) + effects.reduce((n, e) => n + e.summons.length, 0),
  ) ?? null;
  if (rules) for (const p of per) {
    const f = fighters.find((x) => x.u.uid === p.uid)!;
    const up = rules.starUp.get(p.uid);
    const base = up ? unitBase({ ...f.u, stars: up.stars as 1 | 2 | 3 }, p.place, pack) * up.mult : bases.get(p.uid) ?? 0;
    p.stats = addStats(addStats(p.stats, rules.squad), rules.per.get(p.uid) ?? {});
    p.spd = p.stats.spd;
    p.power = base * powerMult(p.stats, p.place);
  }
  // Elation: Aha Instants, Punchline, Certified Banger, Lucky Strike (elation.ts).
  const elation = simulateElation(
    per.map((x) => ({ uid: x.uid, name: x.name, cost: fighters.find((f) => f.u.uid === x.uid)!.u.cost, stars: fighters.find((f) => f.u.uid === x.uid)!.u.stars, place: x.place, power: x.power, spdAmp: x.spd + (pack.info?.[x.name]?.spd?.[fighters.find((f) => f.u.uid === x.uid)!.u.stars - 1] ?? 0) / 100, lucky: x.stats.lucky, luckyDmg: x.stats.luckyDmg, elation: 0 })),
    input.aha, av ?? 150, input.elationSeed,
  );
  // Silver Wolf LV.999: Hidden MMR at 180+ adds DMG Amplification.
  if (elation.hiddenMmr !== undefined && elation.hiddenMmr >= 180) {
    const sw = per.find((x) => x.name === "Silver Wolf LV.999");
    if (sw) {
      const f = fighters.find((x) => x.u.uid === sw.uid)!;
      // Awesome Shades: more DMG Amplification as Hidden MMR passes 180 / 240 / 300.
      const shades = itemEffect(pack, f.u.items.find((i) => i.startsWith("Awesome Shades")) ?? "", { place: sw.place, stars: f.u.stars, boss, mmr: elation.hiddenMmr }).self.dmg ?? 0;
      const up = [15, 20, 25][Math.min(2, f.u.stars - 1)] / 100 + shades;
      const before = powerMult(sw.stats, sw.place);
      sw.stats = addStats(sw.stats, { dmg: up });
      sw.power *= before > 0 ? powerMult(sw.stats, sw.place) / before : 1;
    }
  }
  const elationPower = elation.damage / Math.max(1, (av ?? 150) / 100);
  const units = per.reduce((n, x) => n + x.power, 0);
  const bonus = units / Math.max(1, per.reduce((n, x) => n + x.noBonds, 0)) - 1;
  // Bond summons fight too (Crimson Thorns, Starskiff, Quintet Joint, Soul, Aha, chimeras, Svarog, Dan Heng • Permansor Terrae…).
  // Named summons from kits (Numby, Lightning-Lord, Little Ica…) replace the Summon Bond's generic ones and get its Summon Power.
  const summonBond = effects.find((e) => e.bond === "Summon");
  const summonPowerLevel = summonBond ? Number(/Summon Power (\d)/.exec(summonBond.summons[0]?.note ?? "")?.[1] ?? 0) : 0;
  const kitOwners = new Set(kits.filter(({ k }) => k.summons.length).map(({ x }) => x.u.name));
  const kitSummons: Summon[] = kits.flatMap(({ x, k }) => k.summons.map((sm) => ({ name: sm.name, bond: `${x.u.name}'s kit`, emoji: "✨", spd: 110, share: 0,
    power: (per.find((p) => p.uid === x.u.uid)?.power ?? 0) * sm.share * (summonBond && summonBond.summons.some((g) => g.name === `${x.u.name}'s summon`) ? 1 + 0.25 * summonPowerLevel : 1), note: sm.note })));
  const bondSummons = effects.flatMap((e) => e.summons).filter((m) => !(m.bond === "Summon" && kitOwners.has(m.name.replace(/'s summon$/, ""))));
  const summons: SummonPower[] = [...bondSummons, ...kitSummons].map((m) => {
    if (m.character) {
      const src = fighters.find((x) => x.u.name === "Dan Heng • Imbibitor Lunae");
      const copy: SquadUnit = { uid: -1, name: m.character.name, cost: m.character.cost, stars: m.character.stars, items: (src?.u.items ?? []).slice(0, m.character.stars) };
      return { ...m, power: unitPower(copy, m.character.place, pack, ctx) * powerMult(squadItems, m.character.place) };
    }
    return { ...m, power: m.power ?? m.share * units };
  });
  const summonPower = summons.reduce((n, m) => n + m.power, 0);
  const robotBonus = robot ? (robot.mult / 100) * Math.max(1, Math.floor(((av ?? 150) * robot.spd) / 10000)) * 0.01 : 0;
  const power = (units + summonPower + elationPower) * (1 + express.bonus + robotBonus + elation.repellency * 0.5);
  return { raw, bonus, power, bonds, idle, per, summons, effects, rules, kits: kits.map(({ x, k }) => ({ uid: x.u.uid, name: x.u.name, kit: k })), express, robot: robot ? { ...robot, bonus: robotBonus } : null, store, rollCall7, squadItems, elation, elationPower, ahaStar: aStar };
}

export type SquadPower = ReturnType<typeof resolveSquad>;
