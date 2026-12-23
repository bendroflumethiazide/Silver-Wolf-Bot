/**
 * A character's combat profile for the battle engine (engine.ts), for the position they stand in.
 *
 * VERIFIED where listed on the HSR Wiki: card Energy costs ("energy" in the infobox). The
 * engine fills Energy as they act and casts it when full. What the kit does (hits all enemies, DoT, Follow-Up ATK,
 * Counter, stacks, Toughness, heals, shields, Energy, action advance, HP cost, Execute) is read from the ability
 * text in kits.ts. The ASSUMED kit size converts Strength into a hit size using
 * engine.profileFactor. The actual fight can deal more or less than the reference.
 */
import { abilityCard, groupFor } from "./abilities";
import { elationPageOf } from "./elation";
import { elationAttackEnergy } from "./fight/elationAbilities";
import { ENERGY_ASSUMED, energyCostOf } from "./fight/energy";
import { ENEMY_ASSUMED } from "./enemies";
import { summonDefs } from "./fight/summons";
import { describeTeamEffect } from "./fight/teamEffects";
import { namesOthers } from "./fight/targets";
import { ENGINE_ASSUMED, profileFactor, type Profile } from "./engine";
import { kitEffect, type KitShape } from "./kits";
import { describeCounter, describeHits, hasNumbers, hitsTotal, moveSet, MOVES_ASSUMED, type Hit } from "./moves";
import { fieldOf, type CwCharInfo } from "./parse";

/** The typical turn move and Ultimate (ATK multiples by star): what a kit uses for a part its page doesn't list. */
export interface TypicalMoves { turn: number[]; ult: number[] }
type PackLike = { characters: { name: string; cost: number }[]; info?: Record<string, CwCharInfo> };
// Both medians depend on the pack's roster as well as its pages. Different pack snapshots can share info.
const TYP_MOVES = new WeakMap<PackLike, TypicalMoves>();
const median = (xs: number[]) => { const v = [...xs].sort((a, b) => a - b); return v.length ? (v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2) : 1; };
const positions = (info: CwCharInfo) => { const f = fieldOf(info); return (f === "both" ? ["on", "off"] : [f]) as ("on" | "off")[]; };
/** Medians of the turn moves and Ultimates the wiki does give, against one target, at 1/2/3 stars. */
export function typicalMoves(pack: PackLike): TypicalMoves {
  const hit = TYP_MOVES.get(pack);
  if (hit) return hit;
  const turn: number[][] = [[], [], []], ult: number[][] = [[], [], []];
  for (const c of pack.characters) {
    const info = pack.info?.[c.name];
    if (!info) continue;
    for (const place of positions(info)) for (const s of [1, 2, 3]) {
      const m = moveSet(info, s, place, c.cost, c.name);
      if (m.turn) turn[s - 1].push(hitsTotal(m.turn, 1));
      if (m.ult) ult[s - 1].push(hitsTotal(m.ult, 1));
    }
  }
  const out: TypicalMoves = { turn: turn.map((x) => (x.length ? median(x) : 1)), ult: ult.map((x) => (x.length ? median(x) : 3)) };
  TYP_MOVES.set(pack, out);
  return out;
}
const one = (mult: number): Hit[] => [{ mult, target: "one", count: 1, stat: "ATK", raw: mult }];

/** A character's fight profile, with the pack's typical moves filling the parts their page doesn't list. */
export const profileFor = (pack: PackLike, name: string, stars: number, place: "on" | "off", cost?: number): Profile => profileOf(pack.info?.[name], name, stars, place, cost, typicalMoves(pack));

export function profileOf(info: CwCharInfo | null | undefined, name: string, stars: number, place: "on" | "off", cost?: number, typ?: TypicalMoves): Profile {
  if (!info) return {};
  const kit = kitEffect(info, name, stars, place, cost);
  const card = abilityCard(info, place, cost);
  const p: Profile = { ...kit.profile };
  // The card ability: cast when Energy is full. Which card numbers are an Energy cost is fight/energy.ts's one rule
  // (the others are charges, not Energy).
  const energy = card?.energy;
  const listed = energyCostOf(energy);
  if (energy === 0) p.zeroEnergyCost = true;
  else if (listed !== undefined) p.ult = { cost: listed, aoe: !!kit.ultAoe || (/all enem|all targets/i.test(card?.desc ?? "") && !namesOthers(card?.desc ?? "")) };
  // The Elation abilities the page states for this position, for a character elation.ts has no kit for (stage 2,
  // defect 5): typed records the fight's Elation state plays. A fixed Energy gain per attack among them is the
  // profile's, so that the reference fight a kit is sized in and the real fight give the same Energy.
  const elation = elationPageOf(info, name, stars, place, cost);
  if (elation) {
    p.elation = elation;
    const fixed = elationAttackEnergy(elation);
    if (fixed !== undefined) p.energyPerAttack = fixed;
  }
  // Blade: "When Blade is knocked down, action value is not deducted".
  if (/action value is not deducted/i.test(card?.desc ?? "")) p.noPenalty = true;
  // Moves with the wiki's own numbers replace the matching generic pieces.
  const mv = moveSet(info, stars, place, cost, name);
  // The kit's summons and memosprites: the one description the fight fields them from (fight/summons.ts).
  const summons = summonDefs(mv.summons, stars);
  if (summons.length) p.summons = summons;
  if (mv.spdMult && mv.spdMult > 0) p.spdMult = mv.spdMult;
  if (mv.energy !== undefined) p.energyPerAction = mv.energy;
  if (hasNumbers(mv)) {
    p.moves = { turn: mv.turn, ult: p.ult ? mv.ult : undefined, followUp: mv.followUp, ...(mv.followUps && { followUps: mv.followUps }), counter: mv.counter, ...(mv.counter && mv.counterRule && { counterRule: mv.counterRule }), ...(mv.counters && { counters: mv.counters }), dot: mv.dot, entry: mv.entry, ...(mv.entryRows && { entryRows: mv.entryRows }), brokenHit: mv.brokenHit };
    if (mv.turn) delete p.aoe;
    if (mv.followUp) delete p.followUp;
    if (mv.counter) delete p.counter;
    if (mv.dot) delete p.dot;
    // An Ultimate the page gives numbers for but no Energy cost: a typical cost, so it is used.
    if (mv.ult && !p.ult && !p.zeroEnergyCost) { p.ult = { cost: ENERGY_ASSUMED.damageMoveCost, aoe: false }; p.moves.ult = mv.ult; }
    // Parts the page doesn't list (the main game's kit, which the Currency Wars pages don't repeat): the typical move.
    // ASSUMED: missing parts use the third-star median at four stars. Explicit moves retain their own fourth values.
    const k = Math.min(4, Math.max(1, stars)) - 1;
    if (typ && !mv.turn) { p.moves.turn = one(typ.turn[k] ?? typ.turn[2]); p.moves.assumed = [...(p.moves.assumed ?? []), "turn"]; delete p.aoe; }
    const notes: string[] = [];
    // Extra hits the page gives without the move they ride on: added to the typical attack.
    if (!mv.turn && mv.extras?.length && p.moves.turn) { p.moves.turn = [...p.moves.turn, ...mv.extras]; notes.push(`after each attack: ${describeHits(mv.extras)}`); }
    // "True DMG equal to X% of the original DMG" after the character's own Joint ATK: one more hit of that share.
    if (mv.share?.self && p.moves.turn) { const m = hitsTotal(p.moves.turn, 1) * mv.share.self; p.moves.turn = [...p.moves.turn, { mult: m, target: "one", count: 1, stat: "ATK", raw: m }]; notes.push(mv.share.note); }
    if (mv.brokenHit) notes.push(`Break DMG on an already broken target: ${Math.round(mv.brokenHit * 100)}% of a normal Break`);
    if (notes.length) p.moves.notes = notes;
    if (typ && p.ult && !mv.ult) { p.ult = { ...p.ult, mult: typ.ult[k] ?? typ.ult[2] }; p.moves.assumed = [...(p.moves.assumed ?? []), "ult"]; }
  }
  // The page's damage clauses with a typed handler (fight/damageAbilities.ts): abilities of their own, what they put
  // around the turn move and the Ultimate, and what the fight keeps for them (a mark, a multiplier, a record). The
  // moves above already have what such a clause changed in them (moves.ts reads the page once, for everyone).
  const dmg = mv.damage;
  if (dmg) {
    if (dmg.abilities.length) p.abilities = [...(p.abilities ?? []), ...dmg.abilities];
    const around = { ...(dmg.turnAfter && { turnAfter: dmg.turnAfter }), ...(p.ult && dmg.ultBefore && { ultBefore: dmg.ultBefore }), ...(p.ult && p.moves?.ult && dmg.ultPlay && { ultPlay: dmg.ultPlay }), ...(p.ult && dmg.ultAfter && { ultAfter: dmg.ultAfter }) };
    if (Object.keys(around).length || dmg.notes.length) p.moves = { ...p.moves, ...around, ...(dmg.notes.length && { notes: [...(p.moves?.notes ?? []), ...dmg.notes] }) };
    if (dmg.marks) p.marks = dmg.marks;
    if (dmg.gear) p.gear = dmg.gear;
    if (dmg.record) p.record = dmg.record;
    // The page's Follow-Up ATK is one of those abilities: the kit reader's generic one does not stand beside it.
    if (dmg.ownsFollowUp) delete p.followUp;
  }
  return p;
}

/**
 * Whether the fight still reads a generic piece the kit reader set (kits.ts KitShape), on the finished profile.
 * profileOf above drops the generic Follow-Up ATK, Counter, DoT and area attack when the page gives the move its own
 * numbers (or, for the area attack, when the turn move is the typical one), and fight/abilities.ts plays an Ultimate
 * with listed hits from those hits, not from `ult.aoe`. A dropped piece is in no fight: the coverage record must not
 * claim the sentence it was read from (stage 2's third review: a sentence about a point gained after an ally's Follow-Up ATK was partly played
 * for a generic Follow-Up ATK that the numbered one had replaced).
 */
export const shapePlayed = (p: Profile, shape: KitShape): boolean => shape === "ultAoe" ? !!p.ult?.aoe && !p.moves?.ult : p[shape] !== undefined;
/** Why a dropped piece is not read, in the record's words. */
export const shapeDropped = (p: Profile, shape: KitShape): string =>
  shape === "ultAoe" ? (p.moves?.ult ? "the Ultimate is played from the hits its page lists, each with its own targets" : "no Ultimate with an Energy cost is played for this position")
  : shape === "aoe" ? (p.moves?.assumed?.includes("turn") ? "the turn move is the typical attack on one target, because the page lists other damage and not this move" : "the turn move is played from the hits its page lists, each with its own targets")
  : shape === "followUp" ? "the Follow-Up ATK the page gives numbers for is the one played, with its own trigger"
  : shape === "counter" ? "the Counter the page gives numbers for is the one played, with its own rule"
  : shape === "dot" ? "the DoT the page gives numbers for is the one played"
  : "the finished profile does not have it";

/** ASSUMED shared single-target comparison. Planes 2 and 3 give a Boss 150 AV
 * (the former 300 was doubled). Keep the same clock and speed for every page
 * so the pack medians do not depend on the current node, affixes or purchases.
 * Midway between normal and Boss speed, the estimate samples both turn
 * orders at base SPD. An exact tie always lets the caster go first and
 * misses every Ultimate that needs a hit before the only action. */
const REF = {
  limit: 150, spd: 0, boss: true,
  enemySpd: (ENEMY_ASSUMED.spd.normal + ENEMY_ASSUMED.spd.boss) / 2,
} as const;
const kitPower = (pack: PackLike, info: CwCharInfo, name: string, stars: number, place: "on" | "off", cost?: number) => profileFactor(profileOf(info, name, stars, place, cost, typicalMoves(pack)), REF);

interface Typical { one: number; growth: Map<string, number[]> }
const TYPICAL = new WeakMap<PackLike, Typical>();
/** The typical kit: the median 1-star kit among characters whose page has numbers, and how kits grow per star by cost and position. */
function typicalOf(pack: PackLike): Typical {
  const hit = TYPICAL.get(pack);
  if (hit) return hit;
  const ones: number[] = [];
  const grow = new Map<string, number[][]>();
  const push = (k: string, g: number[]) => grow.set(k, [...(grow.get(k) ?? []), g]);
  for (const c of pack.characters) {
    const info = pack.info?.[c.name];
    if (!info) continue;
    for (const place of positions(info)) {
      // Growth is taken from kits whose turn move is on the page (the bulk of a kit's DMG).
      const m = moveSet(info, 1, place, c.cost, c.name);
      if (!hasNumbers(m)) continue;
      const k1 = kitPower(pack, info, c.name, 1, place, c.cost);
      ones.push(k1);
      if (!m.from.turn) continue;
      const g = [1, 2, 3].map((s) => kitPower(pack, info, c.name, s, place, c.cost) / k1);
      push(`${c.cost}|${place}`, g); push(`${c.cost}`, g); push(`|${place}`, g); push("", g);
    }
  }
  const out: Typical = { one: median(ones), growth: new Map([...grow].map(([k, list]) => [k, [0, 1, 2].map((i) => median(list.map((g) => g[i])))])) };
  TYPICAL.set(pack, out);
  return out;
}

export interface KitScale {
  /** True when the character's page has damage numbers for this position. */
  wiki: boolean;
  /** The kit against the typical 1-star kit (limited to MOVES_ASSUMED.kitRange), and before the limit. */
  rel: number; relRaw: number;
  /** True when the page leaves out the main attack and the listed parts came out below typical: counted as typical. */
  floored?: boolean;
  /** How much the kit's numbers grow at this star rating (the wiki's; the typical growth for the cost without numbers). */
  growth: number;
  /** rel × growth: what the character's Strength-based DMG is multiplied by. */
  scale: number;
  /** The kit's output in the reference fight per 100%-of-ATK hit (used to turn `scale` into a hit size). */
  power: number;
}
/**
 * How a kit's size compares with the typical one. A character's DMG is their wiki Strength (with every bonus) × this.
 * With numbers on the page, the 1-star kit is measured in a reference fight against the median kit and the star growth
 * is the page's own; without, the kit counts as typical and grows like the kits of the same cost.
 */
export function kitScale(pack: PackLike, name: string, stars: number, place: "on" | "off", cost?: number, info = pack.info?.[name]): KitScale {
  const typ = typicalOf(pack);
  const s = Math.min(4, Math.max(1, stars));
  const baseCost = pack.characters.find((c) => c.name === name)?.cost ?? cost ?? 1;
  const growthTable = typ.growth.get(`${baseCost}|${place}`) ?? typ.growth.get(`${baseCost}`) ?? typ.growth.get(`|${place}`) ?? typ.growth.get("") ?? MOVES_ASSUMED.defaultGrowth;
  // ASSUMED: use third-star typical growth when no fourth value exists. Measure actual moves at s.
  const typGrowth = growthTable[s - 1] ?? growthTable[2] ?? 1;
  if (!info || !hasNumbers(moveSet(info, 1, place, cost, name))) return { wiki: false, rel: 1, relRaw: 1, growth: typGrowth, scale: typGrowth, power: 1 };
  const k1 = kitPower(pack, info, name, 1, place, cost), ks = kitPower(pack, info, name, s, place, cost);
  const relRaw = k1 / typ.one;
  // A page that leaves out the character's main attack (the main game's, filled with the typical one) can't show the
  // kit is smaller than typical: it counts as at least typical, and as more when the listed parts say so.
  const floored = !moveSet(info, 1, place, cost, name).from.turn && relRaw < 1;
  const rel = floored ? 1 : Math.min(MOVES_ASSUMED.kitRange[1], Math.max(MOVES_ASSUMED.kitRange[0], relRaw));
  // A kit grows at least like the typical kit of its cost and position (pages that list only a small part of a kit
  // would otherwise look as if stars added nothing).
  const growth = Math.max(ks / k1, typGrowth);
  return { wiki: true, rel, relRaw, floored, growth, scale: rel * growth, power: ks };
}

/**
 * Why a character fights with a kit of typical size in a position, and what that kit is, for the character card and
 * the coverage record; undefined when the page gives numbers the fight plays. Two cases, told apart by the page's own
 * wording:
 * - "changes": the page only changes the character's normal kit. It names abilities of that kit that are not rows of
 *   the page ('When X uses "A" and "B" to deal DMG…') or one of its Traces, says what changes about them, and lists no
 *   amount for them. The normal kit's amounts are the main game's and are not Currency Wars data, so nothing is taken
 *   from there (Acheron's page in 4.7).
 * - "missing": the page has no damage amount in a form the reader plays (a healer, a buffer).
 *
 * What such a kit fights with is said from the finished profile, not from a rule of thumb. The first version of this
 * text said the turn move and the Ultimate were "the typical ones (the median of the pages that list amounts)". They
 * are not: the medians (typicalMoves) only fill a part that a page with other numbers leaves out. A page without any
 * number has no listed move at all: the fight plays the generic attack each turn (fight/abilities.ts, `attack`), and an
 * Ultimate only where the card lists an Energy cost. Typical is the kit's SIZE: kitScale counts it as the median kit
 * and grows it by star like the kits of its cost.
 */
export const TYPICAL_KIT = {
  changes: "Generic kit of typical size. The Currency Wars page modifies the normal kit without giving its damage amounts: it names abilities of that kit and says what changes about them, and the normal kit's own amounts are not Currency Wars data, so none is used.",
  missing: "Generic kit of typical size. The page lists no damage amount in a form the simulator plays.",
  /** How the kit is sized (kitScale): nothing of another page's moves is in it. */
  sized: "ASSUMED size: the character's damage is this page's Strength, counted as a kit of median size and grown by star like the kits of the same cost that list amounts. No move and no amount of another page is used.",
} as const;
/** The moves a kit without listed amounts really has in a fight, from its finished profile and the number on its card. */
export function genericMoves(p: Profile, energy: number | undefined): string {
  const turn = p.moves?.turn ? "Each turn is the move the profile lists" : p.aoe ? "Each turn is the generic attack on every enemy, each for the area share of one ordinary hit" : "Each turn is one generic hit on the weakest enemy";
  const { min, max } = ENERGY_ASSUMED.cost;
  const ult = p.ult ? `An Ultimate is cast at the card's ${p.ult.cost} Energy: the generic one, worth ${ENGINE_ASSUMED.ultMult} ordinary hits (ASSUMED), ${p.ult.aoe ? "shared out over every enemy" : "on the weakest enemy"}`
    : energy !== undefined && energy !== 0 ? `No Ultimate is cast: the card lists ${energy}, which is not an Energy cost (a cost is ${min} to ${max}; a smaller number is a count the fight does not keep), and nothing else on the page triggers one`
    : `No Ultimate is cast: the card lists ${energy === 0 ? "0 Energy" : "no Energy cost"}, and nothing else on the page triggers one`;
  return `${turn}. ${ult}.`;
}
export function typicalKitReason(info: CwCharInfo | null | undefined, name: string, stars: number, place: "on" | "off", cost?: number): { kind: "changes" | "missing"; text: string; why: string; moves: string } | undefined {
  if (!info || hasNumbers(moveSet(info, stars, place, cost, name))) return undefined;
  const rows = groupFor(info, place, cost)?.list ?? [];
  const own = new Set(rows.map((r) => r.name));
  const text = rows.map((r) => r.effect).join("\n");
  const named = [...text.matchAll(/\buses "([^"]+)"(?: and "([^"]+)")? to deal DMG/g)].some((m) => !own.has(m[1]) || (!!m[2] && !own.has(m[2])));
  const kind = named || /\bthe Trace "[^"]+"/.test(text) || /\bbase (?:On|Off)-Field Strength is increased\.(?!\d)/.test(text) ? "changes" : "missing";
  // The profile the fight is assembled with: without numbers on the page no typical move is filled in (profileOf).
  const moves = genericMoves(profileOf(info, name, stars, place, cost), abilityCard(info, place, cost)?.energy);
  return { kind, why: TYPICAL_KIT[kind], moves, text: `${TYPICAL_KIT[kind]} ${TYPICAL_KIT.sized} ${moves}` };
}

/** A profile in words, for the character card and the roster audit. */
export function profileSummary(p: Profile): string[] {
  const out: string[] = [];
  const mv = p.moves;
  if (p.spdMult && p.spdMult !== 1) out.push(`acts at ${Math.round(p.spdMult * 100)}% SPD`);
  if (mv?.turn) out.push(mv.assumed?.includes("turn") ? `each turn: a typical attack (${Math.round(mv.turn[0].mult * 100)}%; this move isn't on the wiki page)` : `each turn: ${describeHits(mv.notes?.some((n) => n.startsWith("True DMG after")) ? mv.turn.slice(0, -1) : mv.turn)}`);
  for (const n of mv?.notes ?? []) out.push(n);
  if (p.ult) out.push(mv?.ult ? `Ultimate at ${p.ult.cost} Energy: ${describeHits(mv.ult)}` : `ability at ${p.ult.cost} Energy${p.ult.aoe ? " (all enemies)" : ""}${mv?.assumed?.includes("ult") ? ` (typical ${Math.round((p.ult.mult ?? 3) * 100)}%)` : ""}`);
  if (p.aoe) out.push("attacks hit all enemies");
  // Each row of the page that lists a Follow-Up ATK or a Counter is an ability of its own: the further ones are named by their row.
  const launch = (fu: NonNullable<NonNullable<Profile["moves"]>["followUp"]>) => (fu.ownEvery ? `every ${fu.ownEvery} turns of their own` : fu.ownTurn ? "with each action" : fu.cap ? `up to ${fu.cap} between own turns` : `every ${fu.every} ally attacks`);
  // "Follow-Up ATK regenerates N Energy": said with each Follow-Up ATK that gives it.
  const gives = (fu: { energy?: number }) => (fu.energy ? `, then ${fu.energy} Energy for its owner` : "");
  if (mv?.followUp) out.push(`Follow-Up ATK (${launch(mv.followUp)}): ${describeHits(mv.followUp.hits)}${gives(mv.followUp)}`);
  for (const fu of mv?.followUps ?? []) out.push(`Follow-Up ATK "${fu.name}" (${launch(fu)}): ${describeHits(fu.hits)}${gives(fu)}`);
  if (mv?.counter) out.push(`Counter (${describeCounter(mv.counterRule)}): ${describeHits(mv.counter)}`);
  for (const c of mv?.counters ?? []) out.push(`Counter "${c.name}" (${describeCounter(c.rule)}): ${describeHits(c.hits)}`);
  if (mv?.dot) out.push(`DoT ${Math.round(mv.dot.mult * 100)}% for ${mv.dot.turns} turns`);
  if (mv?.entryRows && mv.entryRows.length > 1) for (const r of mv.entryRows) out.push(`entering combat (${r.name}): ${describeHits(r.hits)}`);
  else if (mv?.entry) out.push(`entering combat: ${describeHits(mv.entry)}`);
  if (p.dot) out.push("DoT");
  if (p.followUp) out.push("Follow-Up ATK");
  if (p.counter) out.push(`Counter (${describeCounter(p.counter.rule)})`);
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
  // The kit's team buffs and enemy debuffs the fight plays with their own timing (fight/teamEffects.ts).
  for (const e of p.effects ?? []) out.push(describeTeamEffect(e));
  // The kit's summons and memosprites, each with what it does itself.
  for (const s of p.summons ?? []) {
    const parts = s.abilities.flatMap((a) => a.effects.flatMap((x) => {
      const when = a.path === "counter" ? `Counter (${describeCounter(a.counter)})` : a.trigger.scope === "master" ? (a.trigger.on === "ultimate" ? "with each Ultimate of its owner" : "after each turn of its owner")
        : a.conditions?.some((c) => c.kind === "turn" && c.extra) ? "extra turn" : a.conditions?.some((c) => c.kind === "own-action") ? `every ${a.conditions.find((c) => c.kind === "own-action")!.every === 2 ? "second" : "other"} turn` : "each turn";
      if (x.kind === "hits") return [`${when}: ${describeHits(x.hits)}${a.spends ? ` (uses up all "${a.spends}")` : ""}`];
      if (x.kind === "tally") return [`${when}: ${Math.round(x.share * 100)}% of the healing tally to all enemies, then ${Math.round(x.clear * 100)}% of the tally is cleared`];
      if (x.kind === "resource") return [`+${x.amount} "${x.name}" at the end of its turn`];
      if (x.kind === "advance" && x.to === "master") return [`after it attacks: its owner's action advances by ${Math.round(x.share * 100)}%`];
      if (x.kind === "extra-turn") { const c = a.conditions?.find((y) => y.kind === "resource"); return [c && c.kind === "resource" ? `an extra turn at ${c.min} "${c.name}"` : "an extra turn"]; }
      return [];
    }));
    out.push(`${s.name} (${s.note})${parts.length ? `: ${parts.join(" · ")}` : ""}`);
  }
  return out;
}
