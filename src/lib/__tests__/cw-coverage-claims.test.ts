/**
 * Currency Wars 3.0, stage 2: the audit of every claim the coverage record makes (currencywars/coverage.ts).
 *
 * The record says "played" or "partly played" only with a claim id. One claim id can stand for several behaviours (a
 * kit approximation is a heal on one page and a stat for the squad on another), so the unit here is the variant
 * (`variantsOf`), and every variant any record claims has a behavioural witness: a fight in which the claimed sentence
 * is on the page, and the same fight with that sentence or clause taken off the page (or with one of its numbers
 * changed), which is the negative control. What is compared is every event of one kind, one effect path and one actor:
 * the moment, the recipient and the amount of each, written out in the table and worked out in the `why` of each row
 * from the page's numbers and the board. Nothing here asks the code what it expects. Elation amounts are worked out by
 * the formula restated below (`ELATION_AMOUNTS`); a stat for the squad is witnessed in the fight a run assembles.
 *
 * Roster-wide, for every page of every pack:
 * - a clause with no claim, taken off its page, changes no fight (event for event, and what every unit ends with),
 *   unless the record marks it as read (`reads`: a usage note, an amount whose presence decides which stand-in is
 *   used), and then the page must indeed be read differently without it;
 * - every claim shows: its clauses taken off, or their numbers changed, change a fight or what the fight is given.
 * Neither check has a list of exceptions.
 *
 * Independence. This file plays a page the way the app does (profileOf, then simulateFight; newRun, buildFight) and
 * reads events. It does not import the ability dispatcher, a handler or a compiler (fight/abilities.ts,
 * fight/damageAbilities.ts, fight/teamEffects.ts, fight/elationAbilities.ts, fight/summons.ts, moves.ts, kits.ts,
 * elation.ts); a test at the end reads this file's own imports and fails if one is added.
 *
 * The boards. Every witness is a flat fight (no Lucky Strike, no spread): the owner with an ordinary hit of 100,
 * "Guard" (a plain On-Field ally whose ordinary hit is 100) and five enemies in a row. Neither breaks Toughness unless
 * the board says so; a summon does. A character at base SPD acts at 100, 200, 300 and 400 Action Value. The enemies
 * either never act inside the countdown (SPD 20, the default) or act twice as often as a character at base SPD (SPD
 * 200, `foes: "attack"`).
 *
 * To see what a sentence changes on these boards, run this file with CW_CLAIMS_PRINT=<a file to write>.
 *
 * The fixture pages are the offline rosters of fixtures/cw/roster-stage2.ts and the invented pages of
 * fixtures/cw/scenarios-stage2.ts. Their amounts are test scaffolding, not evidence for any character. With CW_PACK
 * set to an approved snapshot, the variants only real pages carry are witnessed on those pages (found by a few of
 * their words; no page sentence is written here), and the whole roster goes through the roster-wide checks.
 * Investments are audited in cw-investment-claims.test.ts.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { coverageOf, type Sentence } from "../currencywars/coverage";
import { simulateFight, type FightIn, type FighterIn } from "../currencywars/engine";
import type { CwCharInfo } from "../currencywars/parse";
import { profileOf, typicalMoves } from "../currencywars/profiles";
import { buildFight, chooseEnvironment, newRun, nodeKinds, teamPower, type RunState } from "../currencywars/run";
import type { CwPack } from "../currencywars/sim";
import { readPack } from "../../../scripts/cw-coverage-input";
import { fa, fe } from "./fixtures/cw/packs";
import { ELATION_PACK, STAGE2_PACK, STAGE2_SYNTHETIC } from "./fixtures/cw/roster-stage2";
import { DAMAGE_PAGES, KIT_PAGES, TABLE_PAGES } from "./fixtures/cw/scenarios-stage2";

// --------------------------------------------------------------------------------------------- the packs

type PackName = "fixture" | "elation" | "synthetic" | "damage" | "kit" | "snapshot";
const packOf = (info: Record<string, CwCharInfo>): CwPack => ({ ...STAGE2_PACK, characters: Object.keys(info).map((name) => ({ name, cost: info[name].cost })), info });
const SNAPSHOT = process.env.CW_PACK ? readPack(process.env.CW_PACK) : undefined;
const PACKS: Partial<Record<PackName, CwPack>> = {
  fixture: STAGE2_PACK, elation: ELATION_PACK, synthetic: packOf(STAGE2_SYNTHETIC), damage: packOf(DAMAGE_PAGES), kit: packOf(KIT_PAGES), ...(SNAPSHOT && { snapshot: SNAPSHOT }),
};
const OFFLINE: PackName[] = ["fixture", "elation", "synthetic", "damage", "kit"];
const STARS = [1, 2, 3, 4];

// --------------------------------------------------------------------------------------------- the boards

interface Board {
  /**
   * "attack": the enemies have SPD 200 and ATK 120 and attack the squad. "lethal": the same with an ATK no character
   * survives. Default: SPD 20, so they never act.
   */
  foes?: "idle" | "attack" | "lethal";
  /** The ATK of enemies that attack (default 120). */
  foeAtk?: number;
  /** The owner's starting Energy (default: the engine's own, half the Ultimate's cost). */
  energy?: number;
  /** Pieces of equipment the owner wears, and Guard wears. */
  items?: number; guardItems?: number;
  /** The fight has Aha and an Elation base of 10,000 for every character (as fight/assemble.ts sets it up). */
  elation?: boolean;
  /** The Elation Bond is active, and its Aha has this much DMG Amplification and nothing else (default: no Bond). */
  bond?: number;
  /** The countdown (default 400). */
  limit?: number;
  /** Guard is Off-Field (default On-Field). */
  guardOff?: boolean;
  /** The owner's Max HP (default 100,000). A summon's hit sized from Max HP is the listed share of this. */
  hp?: number;
  /**
   * What a helper with no amount on its page deals a share of: the owner's offensive Strength at the display scale,
   * which a run works out (fight/assemble.ts). Default 0: such a helper then deals nothing.
   */
  summonBase?: number;
  /** A second fixture character of the same pack fights beside the owner, in the given place. */
  beside?: [who: string, place: "on" | "off"];
  /** Guard has an Ultimate of 100 Energy on one enemy and starts with this much Energy on top of the usual half. */
  guardUlt?: number;
  /** Guard's attacks leave a DoT of half his hit for 3 turns. */
  guardDot?: boolean;
  affixes?: string[];
  /** The owner breaks Toughness (Break Effect 0); by default nobody does (Break Effect -100%). */
  brk?: boolean;
  /** The owner fights without Guard, and with this SPD Amplification. */
  alone?: boolean; spd?: number;
  /** The random draws the fight gets first; every later draw is 0.5. Default: every draw is 0.5. */
  draws?: number[];
  stars?: 1 | 2 | 3 | 4;
}
const HP = 100_000;
/** The claimed sentence off the page, or with one of its parts changed. Everything else on the page stays. */
function edit(info: CwCharInfo, text: string, swap?: readonly [string, string]): CwCharInfo {
  const to = swap ? text.replace(swap[0], swap[1]) : "";
  if (swap && to === text) throw new Error(`"${swap[0]}" is not in the sentence`);
  let found = 0;
  // The row keeps its lines: a page's line breaks carry meaning (a condition line and the sentences under it).
  const abilities = (info.abilities ?? []).map((g) => ({ ...g, list: g.list.map((a) => {
    if (!a.effect.includes(text)) return a;
    found++;
    return { ...a, effect: a.effect.replace(text, to).replace(/ {2,}/g, " ").replace(/ ?\n ?/g, "\n").trim() };
  }) }));
  if (!found) throw new Error("the sentence is not on the page as the record words it");
  return { ...info, abilities };
}
function play(pack: CwPack, who: string, place: "on" | "off", info: CwCharInfo, board: Board = {}) {
  const stars = board.stars ?? 1;
  const typical = typicalMoves(pack);
  const paged = (name: string, at: "on" | "off", page: CwCharInfo, more: Partial<FighterIn> = {}): FighterIn => {
    const me = fa(name, 100, 0, { cost: page.cost, stars, place: at, maxHp: board.hp ?? HP, brk: name === who && board.brk ? 0 : -1, profile: profileOf(page, name, stars, at, page.cost, typical), ...more });
    // A summon's hit that the page sizes from Max HP is then the listed share of the Max HP given here.
    return me.profile?.summons?.length ? { ...me, summons: { base: board.summonBase ?? 0, mult: 1, hp: me.maxHp } } : me;
  };
  const owner = paged(who, place, info, { ...(board.energy !== undefined && { energy: board.energy }), ...(board.items !== undefined && { items: board.items }), ...(board.spd !== undefined && { spd: board.spd }) });
  const guard = fa("Guard", 100, 0, {
    maxHp: HP, brk: -1, place: board.guardOff ? "off" : "on", ...(board.guardItems !== undefined && { items: board.guardItems }),
    ...(board.guardUlt !== undefined && { energy: board.guardUlt, profile: { ult: { cost: 100, aoe: false } } }), ...(board.guardDot && { profile: { dot: { share: 0.5, turns: 3 } } }),
  });
  const members = [owner, ...(board.alone ? [] : [guard]), ...(board.beside ? [paged(board.beside[0], board.beside[1], pack.info![board.beside[0]])] : [])];
  const aha = fa("Aha", 0, 0, { cost: 5, maxHp: 1, summon: { emoji: "🎭", bond: "Elation", spd: 0 } });
  const input: FightIn = {
    allies: board.elation ? [...members, aha] : members,
    enemies: Array.from({ length: 5 }, (_, i) => fe(`Foe ${i + 1}`, 1e9, board.foes === "lethal" ? { atk: 1e7, spd: 200 } : board.foes === "attack" ? { atk: board.foeAtk ?? 120, spd: 200 } : { atk: 1, spd: 20 })),
    limit: board.limit ?? 400, reviveCost: 15, boss: false, flat: true, ...(board.affixes && { affixes: board.affixes }),
    ...(board.elation && { elation: { aha: members.length, bond: board.bond === undefined ? null : { star: 1, strength: 0, dmg: board.bond, lucky: 0, luckyDmg: 0, spdAmp: 0 }, base: [...members.map(() => 10000), 0], ahaBase: 10000, cartridge: 1 } }),
  };
  let drawn = 0;
  // Every draw is 0.5 unless the board lists its own first draws: a random target among five enemies is then the
  // third (index floor(0.5 × 5)), and a base chance below 100% succeeds only when it is above 50%.
  return simulateFight(input, () => board.draws?.[drawn++] ?? 0.5);
}

/**
 * The fight a run assembles for the owner and the two cheapest other characters of the same roster (the first by
 * name that have a page for the position), one On-Field and one Off-Field: newRun, the first Investment Environment, a board at level 10 at
 * the first Combat node of the last plane, then
 * teamPower and buildFight as `battle` calls them. This is where a kit's stats for the squad reach a fight.
 *
 * The page is swapped inside the pack and the pack object stays: what the run keeps per roster (the typical moves, a
 * median over every page) stays the real roster's, so a clause is judged by its own page's fight. Draws come from a
 * fixed sequence, or are all `draw` (a Lucky Strike lands when the draw is below the fighter's rate).
 */
function assembled(pack: CwPack, who: string, place: "on" | "off", info: CwCharInfo, draw?: number) {
  const kept = pack.info![who];
  pack.info![who] = info;
  try {
    // Each in a position their page has: a character placed where they have no page does not fight.
    const others = pack.characters.filter((c) => c.name !== who && pack.info?.[c.name]).sort((a, b) => a.cost - b.cost || (a.name < b.name ? -1 : 1));
    const front = others.find((c) => pack.info![c.name].field !== "off"), back = others.find((c) => c !== front && pack.info![c.name].field !== "on");
    const unit = (uid: number, name: string, cost: number) => ({ uid, name, cost, stars: 1 as const, items: [] });
    const beside = front && unit(901, front.name, front.cost), behind = back && unit(902, back.name, back.cost);
    const me = unit(900, who, info.cost);
    const start = chooseEnvironment(newRun(pack, "audit", "A0-1"), pack, 0);
    // A Combat node of the last plane: its enemies outlast a turn and attack, so that what the squad is given shows.
    const node = nodeKinds(2, start).indexOf("Combat");
    const s: RunState = { ...start, plane: 2, node, phase: "prep", level: 10, on: [place === "on" ? me : null, beside ?? null, null, null], off: [place === "off" ? me : null, behind ?? null, null, null, null, null], bench: Array.from({ length: 9 }, () => null), bag: [] };
    const { input } = buildFight(s, pack, teamPower(s, pack), "Combat", () => 0.5);
    let x = 12345;
    // The node's countdown ends about when the squad has acted once. The same fight is played on to 600 Action Value,
    // so that the enemies get their turns and what the squad is given against them can show.
    return { input, out: simulateFight({ ...input, limit: 600 }, () => draw ?? (x = (x * 1103515245 + 12345) % 2147483648) / 2147483648) };
  } finally { pack.info![who] = kept; }
}

// --------------------------------------------------------------------------------------------- what a fight shows

/**
 * Every event of one kind, one effect path and one actor, one by one: when it happened, who received it and how much
 * it was (for a Punchline event: the squad's Punchline after it). Nothing is added up and nothing is left out, so an
 * amount cannot change recipient or moment unnoticed. `null` when the fight has none.
 *
 * An expectation is written as rows: the moments, and the events of each of those moments as [recipient, amount].
 */
type Hit = [to: string, amount: number];
type Seen = [at: number | number[], hits: Hit[]][] | null;
type One = [t: number, to: string, amount: number];
const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
const FOES = ["Foe 1", "Foe 2", "Foe 3", "Foe 4", "Foe 5"];
/** The same amount on each of the five enemies (or on the ones named). */
const each = (amount: number, foes: string[] = FOES): Hit[] => foes.map((f) => [f, amount]);
/** The same event several times over: one recipient, one amount. */
const rep = (n: number, to: string, amount: number): Hit[] => Array.from({ length: n }, (): Hit => [to, amount]);
/** Moments a fixed interval apart: step, 2 × step … up to `until`. */
const every = (step: number, until: number): number[] => Array.from({ length: Math.floor(until / step + 1e-9) }, (_, i) => r4(step * (i + 1)));
const inOrder = (list: One[]): One[] => [...list].sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]) || a[2] - b[2]);
/** The rows written out: one entry per event, in a fixed order. */
const listed = (seen: Seen): One[] | null => seen && inOrder(seen.flatMap(([at, hits]) => (Array.isArray(at) ? at : [at]).flatMap((t) => hits.map(([to, amount]): One => [r4(t), to, r4(amount)]))));
function digest(out: ReturnType<typeof play>): Record<string, One[]> {
  const name = new Map(out.units.map((u) => [u.id, u.name]));
  const path = new Map((out.effects ?? []).map((e) => [e.id, e.path]));
  const all: Record<string, One[]> = {};
  for (const e of out.events) {
    const from = name.get(e.from ?? "") ?? "";
    const key = `${e.kind}|${e.effect ? path.get(e.effect) ?? e.effect : ""}|${from}`;
    // A "punchline" event has no amount of its own: it carries the squad's Punchline after it.
    (all[key] ??= []).push([r4(e.t), e.to ? name.get(e.to) ?? e.to : "", r4(e.amount ?? (e.kind === "punchline" ? e.punchline ?? 0 : 0))]);
  }
  for (const key of Object.keys(all)) all[key] = inOrder(all[key]);
  return all;
}
/** The rows a list of events is written as (CW_CLAIMS_PRINT): moments with the same events share a row. */
function rowsOf(list: One[] | null): string {
  if (!list) return "null";
  const at = new Map<number, Hit[]>();
  for (const [t, to, amount] of list) at.set(t, [...(at.get(t) ?? []), [to, amount]]);
  const rows = new Map<string, number[]>();
  for (const [t, hits] of at) { const k = JSON.stringify(hits); rows.set(k, [...(rows.get(k) ?? []), t]); }
  const times = (ts: number[]) => JSON.stringify(ts) === JSON.stringify([100, 200, 300, 400]) ? "TURNS" : ts.length > 2 && ts.every((t, i) => Math.abs(t - ts[0] * (i + 1)) < 2e-4) ? `every(${ts[0]}, ${ts[ts.length - 1]})` : ts.length === 1 ? String(ts[0]) : JSON.stringify(ts).replace(/,/g, ", ");
  const hitsOf = (k: string) => {
    const hits = JSON.parse(k) as Hit[];
    if (hits.length === 5 && hits.every((h, i) => h[0] === FOES[i] && h[1] === hits[0][1])) return `each(${hits[0][1]})`;
    const runs: [Hit, number][] = [];
    for (const h of hits) { const last = runs[runs.length - 1]; if (last && last[0][0] === h[0] && last[0][1] === h[1]) last[1]++; else runs.push([h, 1]); }
    return `[${runs.map(([h, n]) => n > 2 ? `...rep(${n}, ${JSON.stringify(h[0])}, ${h[1]})` : Array.from({ length: n }, () => `[${JSON.stringify(h[0])}, ${h[1]}]`).join(", ")).join(", ")}]`;
  };
  return `[${[...rows].map(([k, ts]) => `[${times(ts)}, ${hitsOf(k)}]`).join(", ")}]`;
}

// --------------------------------------------------------------------------------------------- the witnesses

interface Witness {
  /** The claim id of the record. */
  id: string;
  /** The variant shown, where the sentence carries several under this claim id (see `variantsOf`). */
  variant?: string;
  /** The page: the pack, the character, the position, and a few words only the claimed sentence has. */
  on: PackName; who: string; place: "on" | "off"; has: string;
  board?: Board;
  /** The control changes this part of the sentence instead of removing the sentence. */
  swap?: readonly [string, string];
  /** The control takes off only the clause that carries the claim, and leaves the rest of the sentence on the page. */
  part?: true;
  /** A second board, at the edge of the condition: there the sentence changes nothing, and both fights show these events. */
  edge?: { board: Board; both: Seen };
  /** The events looked at: "kind|effect path|actor". */
  see: string;
  /** What they are with the sentence on the page, and in the control. */
  with: Seen; without: Seen;
  /**
   * The fight plays a built-in table for this character (elation.ts ELATION_KITS), and the record claims the sentence
   * only while the page's number is the table's. The control changes the number: the fight must stay as it was and
   * the record must drop the claim.
   */
  table?: boolean;
  /** The calculation, from the page's numbers and the board. */
  why: string;
  /** A further check on the raw events of the fight with the sentence. */
  also?: (out: ReturnType<typeof play>) => void;
}

const DAN = "Dan Heng • Imbibitor Lunae";
const TB = "Trailblazer (Elation)";
const ALL = "Foe 1, Foe 2, Foe 3, Foe 4, Foe 5";
const TURNS = [100, 200, 300, 400];
const E: Board = { elation: true };
const hitsBy = (out: ReturnType<typeof play>, who: string) => { const id = out.units.find((u) => u.name === who)?.id; return out.events.filter((e) => e.kind === "hit" && e.from === id); };

/**
 * Elation DMG, restated (elation.ts is not imported). One hit on one of the five enemies of these boards:
 *   share × Elation base (10,000 on every board) × 0.006 (the simulator's ASSUMED scale: DMG of a 100% multiplier)
 *   × (1 + Elation) × (1 + 5p / (p + 240)), p being the Certified Banger or Punchline the hit counts,
 *   × (1 + the share of Aha's Strength and DMG Amplification the hit is given).
 * A hit "to all enemies" counts for two targets and is shared by the enemies alive (ASSUMED): 2 / 5 of that for each.
 * A hit "split evenly among all enemies" is the amount once, shared: 1 / 5 for each.
 *
 * What p is, at any moment, follows from these rules, each of which shows as an event of the fight:
 * - every Elation character starts with 20 Certified Banger, and the squad with 1 Punchline per Elation character;
 * - an Aha Instant uses all the squad's Punchline, gives every participant as much Certified Banger for their next
 *   2 turns, and the Elation characters then give 1 Punchline each;
 * - a grant of the character's own page (a Skill's listed points, Energy turned into as much Certified Banger) is kept
 *   for 2 turns of theirs as well; an Elation Skill used in an Aha Instant counts the Punchline of that Instant.
 */
const elationHit = (pct: number, p: number, o: { to?: "one" | "all" | "split"; elation?: number; boost?: number } = {}) =>
  (pct / 100) * 10000 * 0.006 * (o.to === "all" ? 2 / 5 : o.to === "split" ? 1 / 5 : 1) * (1 + (o.elation ?? 0)) * (1 + (5 * p) / (p + 240)) * (1 + (o.boost ?? 0));
/**
 * Every Elation amount the witnesses below expect, worked out: [the amount, the share the page (or the changed page of
 * the control) lists, the points counted, and where it applies: the reach, the Elation added (the Trailblazer's aura
 * 20%; Yao Guang's own 100% and her 20% for the squad, which her own Elation doubles: 140%, and 160% under the aura),
 * Aha's share]. A test holds each row to the formula above and every expected Elation amount to a row; where the raw
 * hit says how much Certified Banger it counted, that is the row's p.
 */
const ELATION_AMOUNTS: [amount: number, pct: number, p: number, o?: { to?: "one" | "all" | "split"; elation?: number; boost?: number }][] = [
  [10.6338, 32, 20, { to: "all" }], [11.9631, 30, 20, { to: "all", elation: 0.2 }], [12.2675, 30, 22, { to: "all", elation: 0.2 }], [12.4643, 80, 4, { to: "split", elation: 0.2 }], [12.5673, 30, 24, { to: "all", elation: 0.2 }], [13.0085, 30, 27, { to: "all", elation: 0.2 }], [13.9569, 30, 20, { to: "all", elation: 0.4 }], [14.3071, 28, 70, { to: "all" }], [14.6618, 30, 24, { to: "all", elation: 0.4 }], [14.6787, 30, 39, { to: "all", elation: 0.2 }], [14.9538, 18, 20], [16.2841, 30, 81, { to: "all" }], [16.6154, 20, 20], [16.9309, 30, 57, { to: "all", elation: 0.2 }], [17.6045, 28, 115, { to: "all" }], [18.2769, 22, 20], [18.2866, 30, 69, { to: "all", elation: 0.2 }], [19.4754, 25, 4, { elation: 0.2 }], [19.6364, 20, 35], [20.2639, 18, 51], [22.3448, 20, 50], [22.5155, 20, 51], [25.6977, 20, 71], [26.4, 22, 60], [28.6142, 56, 70, { to: "all" }], [29.8947, 20, 102], [29.9077, 36, 20], [31.1607, 20, 4, { elation: 1.4 }], [33.28, 32, 480, { to: "all" }], [33.287, 22, 105], [37.6976, 140, 6, { to: "all" }], [40.3862, 20, 21, { elation: 1.4 }], [40.5278, 36, 51], [44.0963, 30, 1, { elation: 1.4 }], [44.2992, 20, 22, { elation: 1.6 }], [46.741, 30, 4, { elation: 1.4 }], [48.7339, 30, 2, { elation: 1.6 }], [51.5478, 20, 36, { elation: 1.6 }], [54.434, 20, 42, { elation: 1.6 }], [56.5463, 140, 6, { to: "all", boost: 0.5 }], [61.425, 30, 16, { elation: 1.6 }], [61.5624, 20, 58, { elation: 1.6 }], [64.8, 30, 20, { elation: 1.6 }], [66.56, 64, 480, { to: "all" }], [69.4642, 20, 78, { elation: 1.6 }], [70.554, 120, 1, { to: "all", elation: 1.4 }], [74.0571, 280, 5, { to: "all" }], [74.7856, 120, 4, { to: "all", elation: 1.4 }], [77.9742, 120, 2, { to: "all", elation: 1.6 }], [93.6, 36, 480], [98.28, 120, 16, { to: "all", elation: 1.6 }], [103.68, 120, 20, { to: "all", elation: 1.6 }], [128.3657, 120, 40, { to: "all", elation: 1.6 }], [37.0286, 140, 5, { to: "all" }], [80.2286, 30, 40, { elation: 1.6 }],
];

const WITNESSES: Witness[] = [
  // ------------------------------------------------------------------------------------------- team effects
  { id: "team-effect", on: "fixture", who: "Black Swan", place: "off", has: "Increases DMG taken by all enemy targets", see: "hit|turn|Guard",
    with: [[TURNS, [["Foe 1", 120]]]], without: [[TURNS, [["Foe 1", 100]]]],
    why: "Guard's ordinary hit is 100 and he has four turns. Every enemy takes 20% more DMG from the start: 120 a turn, from an ally who is not the owner. Without the sentence: 100." },
  { id: "team-effect", on: "fixture", who: "Mydei", place: "off", has: "on-field Slot 1's DMG Amplification", see: "hit|turn|Guard",
    with: [[TURNS, [["Foe 1", 114.4578]]]], without: [[TURNS, [["Foe 1", 100]]]],
    why: "Guard is the only On-Field character, so he is Slot 1. 15% DMG Amplification, turned into DMG by the simulator's ASSUMED soft cap x / (1 + x / 4): 0.15 / 1.0375 = 14.4578% more, 114.4578 a turn." },

  // ------------------------------------------------------------------------------------------- turn moves
  { id: "turn-one-atk", on: "fixture", who: DAN, place: "on", has: "to one designated enemy", swap: ["250%/312%", "150%/312%"], see: `hit|turn|${DAN}`,
    with: [[TURNS, [["Foe 1", 250]]]], without: [[TURNS, [["Foe 1", 150]]]],
    why: "An ordinary hit of 100 is 100% of ATK, so the listed 250% is 250 on one enemy each turn; with 150% on the page it is 150." },
  { id: "turn-adjacent-atk", on: "fixture", who: "Jade", place: "off", has: "to its adjacent targets", swap: [", and Quantum DMG equal to 160%/200%/1,600% of Jade's ATK to its adjacent targets", ""], see: "hit|turn|Jade",
    with: [[TURNS, [["Foe 1", 320], ["Foe 2", 160]]]], without: [[TURNS, [["Foe 1", 320]]]],
    why: "320 on the main target and 160 on each enemy next to it. The main target is the first of the row, which has one neighbour: 480 a turn on two enemies. Without the clause: 320 on one." },
  { id: "turn-speed", on: "synthetic", who: "Fog Warden", place: "off", has: "Warden acts at 160%", swap: ["160%/200%/240%", "200%/200%/240%"], see: "hit|turn|Fog Warden",
    with: [[every(62.5, 312.5), each(110)], [375, each(121)]], without: [[every(50, 300), each(110)], [[350, 400], each(121)]],
    why: "At 160% SPD a turn comes every 100 / 1.6 = 62.5: six turns inside 400. At 200% every 50: eight turns. (ASSUMED: the base SPD the share is taken of.) What a turn deals is not this sentence's: the Skill's listed 110% of ATK on each of five enemies, 110; on the last turns the same hit lands on enemies that Cinder's hits have Weakness Broken by then, who take 10% more: 121." },
  { id: "skill-multiplier-extra", on: "damage", who: "Skimmer", place: "off", has: "150% of the Skill's DMG multiplier", see: "hit|turn|Skimmer",
    with: [[100, [["Foe 1", 80], ["Foe 1", 120], ["Foe 2", 80], ...rep(3, "Foe 3", 80), ["Foe 4", 80], ["Foe 5", 80]]], [[200, 300, 400], [["Foe 1", 80], ["Foe 2", 80], ...rep(3, "Foe 3", 80), ["Foe 3", 120], ["Foe 4", 80], ["Foe 5", 80]]]], without: [[TURNS, [["Foe 1", 80], ["Foe 2", 80], ...rep(3, "Foe 3", 80), ["Foe 4", 80], ["Foe 5", 80]]]],
    why: "The Skill: 80 on each of five enemies and two more instances of 80 (560, seven hits). The sentence adds one instance of 150% of the Skill's 80%, 120: 680 and eight hits a turn." },
  { id: "compiled-damage", on: "elation", who: "Evanescia", place: "off", has: "then deals 3 instance(s) of DMG", board: { ...E, energy: 1000, limit: 100 }, swap: ["150%/190%/270%", "100%/190%/270%"], see: "hit|ultimate|Evanescia",
    with: [[100, [["Foe 1", 150], ["Foe 2", 150], ...rep(3, "Foe 3", 110), ["Foe 3", 150], ["Foe 4", 150], ["Foe 5", 150]]]], without: [[100, [["Foe 1", 100], ["Foe 2", 100], ["Foe 3", 100], ...rep(3, "Foe 3", 110), ["Foe 4", 100], ["Foe 5", 100]]]],
    why: "She starts with more Energy than the Ultimate costs and casts it on her first turn: 150 on each of five enemies and three instances of 110, 1080 in eight hits. With 100% on the page: 500 + 330." },
  { id: "energy-action", on: "damage", who: "Appraiser", place: "off", has: "Basic ATK regenerates 15 Energy", swap: ["15 Energy", "40 Energy"], see: "ultimate||Appraiser",
    with: [[300, [["", 0]]]], without: [[[200, 400], [["", 0]]]],
    why: "The Ultimate costs 100 and she starts at 50. A turn gives the Basic ATK's 15 and a Follow-Up ATK's 12: 77, 104, so the third turn (300) opens with the Ultimate. With 40 on the page: 102 after one turn, so the second turn (200) opens with it; then 52 and 104, and the fourth (400) does again." },

  // ------------------------------------------------------------------------------------------- Counters and Follow-Up ATKs
  { id: "counter", on: "fixture", who: DAN, place: "on", has: "is attacked for a total of 5 times", board: { foes: "attack", alone: true }, see: `hit|counter|${DAN}`,
    with: [[every(50, 400), [...rep(4, "Foe 1", 60), ...rep(4, "Foe 2", 60), ...rep(4, "Foe 3", 60), ...rep(4, "Foe 4", 60), ...rep(7, "Foe 5", 91.4286)]]], without: null,
    why: "Each Counter: 640 on the attacker over 7 hits (ASSUMED: the listed amount is the total) and, from the 4th hit, 240 on each of the four others over 4 hits: 23 hits and 1600. Four Counters. When each opens is checked against the raw hits below.",
    also: (out) => {
      // The attacks on him, counted from the enemies' raw hits: every fifth one is answered, at its attacker.
      const dan = out.units.find((u) => u.name === DAN)!.id, foes = new Set(out.units.filter((u) => u.side === "enemy").map((u) => u.id));
      const counted = new Set<number>(), fifth: [number, string][] = [];
      for (const e of out.events) if (e.kind === "hit" && e.to === dan && foes.has(e.from!) && !counted.has(e.attack!)) { counted.add(e.attack!); if (counted.size % 5 === 0) fifth.push([e.attack!, e.from!]); }
      expect(out.events.filter((e) => e.kind === "counter").map((e) => [e.answers, e.to, e.stacks, e.from])).toEqual(fifth.map(([attack, from]) => [attack, from, 5, dan]));
    } },
  { id: "kit-approximation", on: "synthetic", who: "Rear Guard", place: "off", has: "deals a Counter to the attacker", board: { foes: "attack" }, see: "hit|counter|Rear Guard",
    with: [[every(50, 400), each(50)]], without: null,
    why: "The kit reader's ASSUMED Counter (the page lists no amount and no count): one for every enemy attack, at the attacker, for 50% of the ordinary hit: 50. Each of the five enemies attacks every 50 and is answered each time. ASSUMED (ABILITY_ASSUMED.counter): enemies only attack On-Field allies, so for an Off-Field owner an attack on any ally counts. Five enemies act every 50: 40 attacks on Guard, each answered, checked against the raw hits below.",
    also: (out) => {
      const me = out.units.find((u) => u.name === "Rear Guard")!.id, foes = new Set(out.units.filter((u) => u.side === "enemy").map((u) => u.id));
      const allies = new Set(out.units.filter((u) => u.side === "ally").map((u) => u.id));
      const attacks = new Map<number, string>();
      for (const e of out.events) if (e.kind === "hit" && allies.has(e.to!) && foes.has(e.from!)) attacks.set(e.attack!, e.from!);
      // No enemy ever hits her: she is Off-Field.
      expect(out.events.filter((e) => e.kind === "hit" && e.to === me && foes.has(e.from!))).toEqual([]);
      expect(out.events.filter((e) => e.kind === "counter").map((e) => [e.answers, e.to, e.from])).toEqual([...attacks].map(([attack, from]) => [attack, from, me]));
    } },
  { id: "follow-up", on: "elation", who: "Evanescia", place: "off", has: "launches Follow-Up ATK, dealing Physical DMG equal to 90%", board: E, swap: ["90%/110%/160%", "45%/110%/160%"], see: "hit|follow-up|Evanescia",
    with: [[[200, 400], each(90)]], without: [[[200, 400], each(45)]],
    why: "90 on each of five enemies per launch; two launches (the move reader's ASSUMED count of squad attacks is reached on every second turn). With 45% on the page: half." },
  { id: "follow-up-limit", on: "damage", who: "Appraiser", place: "off", has: "no more than 1 time(s) per turn", see: "hit|follow-up|Appraiser",
    with: [[TURNS, each(35)]], without: [[[200, 400], each(35)]],
    why: "With the limit the page's own trigger is played: the first attack by another squad member in each of her turns launches it once, 35 on five enemies, four times. Without the limit sentence the trigger is the move reader's ASSUMED count, every second turn." },
  { id: "follow-up-energy", on: "damage", who: "Appraiser", place: "off", has: "Follow-Up ATK regenerates 12 Energy", see: "ultimate||Appraiser",
    with: [[300, [["", 0]]]], without: null,
    why: "The Ultimate costs 100 and she starts at 50. Each turn gives the Basic ATK's 15 and one Follow-Up ATK's 12: 77, then 104, so her third turn (300) opens with the Ultimate. Without the 12: 65, 80, 95, 110, and the countdown ends before a fifth turn." },
  { id: "gear-threshold", on: "fixture", who: "Yunli", place: "on", has: "Yunli's Follow-Up ATK deals DMG equal to", board: { items: 2 }, swap: ["120%/150%/200%", "120%/170%/200%"], see: "hit|follow-up|Yunli",
    with: [[300, [["Foe 1", 120]]]], without: [[300, [["Foe 1", 136]]]],
    why: "The page lists no amount for her Follow-Up ATK, so the kit reader's generic one is what is multiplied: ASSUMED 80% of the ordinary hit after every third attack on her side, 80 on this board, once, at 300. She wears 2 pieces of equipment, the second threshold: 150% of 80 = 120. With 170% on the page: 136." },
  { id: "ultimate-follow-up", on: "damage", who: "Bombardier", place: "off", has: "12.0%/16.0%/24.0% of Bombardier's Max HP", board: { guardUlt: 50 }, see: "hit|follow-up|Bombardier",
    with: [[100, [["Foe 1", 13.2], ["Foe 1", 26.4], ["Foe 2", 13.2], ["Foe 2", 26.4], ["Foe 3", 13.2], ["Foe 3", 26.4], ["Foe 4", 13.2], ["Foe 4", 26.4], ["Foe 5", 13.2], ["Foe 5", 26.4]]]], without: [[100, each(13.2)]],
    why: "Guard (On-Field) starts at 100 Energy and casts his Ultimate on his first turn. Both of the page's sentences answer it: 12% and 6% of Max HP on every enemy. ASSUMED sizing of a Max HP amount: 2.2 times the same share of ATK, so 26.4 and 13.2 on each of five enemies, 198. Without the first sentence only the second: 66." },
  { id: "ultimate-follow-up-limit", on: "damage", who: "Bombardier", place: "off", has: "up to 3 time(s) per character", board: { guardUlt: 350, limit: 450 }, see: "hit|follow-up|Bombardier",
    with: [[every(100, 300), [["Foe 1", 13.2], ["Foe 1", 26.4], ["Foe 2", 13.2], ["Foe 2", 26.4], ["Foe 3", 13.2], ["Foe 3", 26.4], ["Foe 4", 13.2], ["Foe 4", 26.4], ["Foe 5", 13.2], ["Foe 5", 26.4]]], [400, each(26.4)]], without: [[TURNS, [["Foe 1", 13.2], ["Foe 1", 26.4], ["Foe 2", 13.2], ["Foe 2", 26.4], ["Foe 3", 13.2], ["Foe 3", 26.4], ["Foe 4", 13.2], ["Foe 4", 26.4], ["Foe 5", 13.2], ["Foe 5", 26.4]]]],
    why: "Guard casts an Ultimate on each of his four turns. The 12% sentence answers two, is reset by Bombardier's own Ultimate and answers two more: 4 × 5 × 26.4 = 528. The 6% sentence answers three and stops (its row has no reset): 3 × 5 × 13.2 = 198. Without its limit it answers all four: 264." },
  { id: "ultimate-follow-up-reset", on: "damage", who: "Bombardier", place: "off", has: "resets the trigger count", board: { guardUlt: 350, limit: 450 }, see: "hit|follow-up|Bombardier",
    with: [[every(100, 300), [["Foe 1", 13.2], ["Foe 1", 26.4], ["Foe 2", 13.2], ["Foe 2", 26.4], ["Foe 3", 13.2], ["Foe 3", 26.4], ["Foe 4", 13.2], ["Foe 4", 26.4], ["Foe 5", 13.2], ["Foe 5", 26.4]]], [400, each(26.4)]], without: [[[100, 200], [["Foe 1", 13.2], ["Foe 1", 26.4], ["Foe 2", 13.2], ["Foe 2", 26.4], ["Foe 3", 13.2], ["Foe 3", 26.4], ["Foe 4", 13.2], ["Foe 4", 26.4], ["Foe 5", 13.2], ["Foe 5", 26.4]]], [300, each(13.2)]],
    why: "As above. Without the reset sentence the 12% sentence stops after Guard's second Ultimate: 2 × 5 × 26.4 + 3 × 5 × 13.2 = 462, and nothing answers his fourth." },
  { id: "dot-burst", on: "fixture", who: "Hysilens", place: "off", has: "all the DoTs they currently take", board: { guardDot: true, energy: 1000 }, see: "hit|dot|Guard",
    with: [[200, [["Foe 1", 75]]], [300, [["Foe 1", 75], ["Foe 1", 75]]], [400, [...rep(3, "Foe 1", 75)]]], without: null,
    why: "Guard's attacks each leave a DoT of 50 a tick on Foe 1, and the enemies never get a turn, so no tick falls by itself. She casts her Ultimate every turn, before Guard acts: none of his DoTs is there at 100, then one, two and three. Each deals 150% of a tick, 75, as Guard's DoT: 6 × 75." },

  // ------------------------------------------------------------------------------------------- marks, Charge, points, tallies, zones
  { id: "mark", on: "damage", who: "Ledger", place: "off", has: "with the highest Max HP on the field to become", see: "boon||Ledger",
    with: [[0, [["Foe 1", 0]]]], without: [[300, [["Foe 1", 0]]]],
    why: "No enemy has the state when the fight starts, so the enemy with the highest Max HP gets it at once (all are equal; ASSUMED tie: the first). Without the sentence the only one left that gives the state is the Ultimate's, at 300." },
  { id: "mark-follow-up", on: "damage", who: "Ledger", place: "off", has: "gets attacked by other members of the ally squad", see: "hit|follow-up|Ledger",
    with: [[TURNS, each(50)]], without: null,
    why: "Guard attacks the marked enemy (Foe 1) on each of his four turns; each time she answers with 50 on each of five enemies." },
  { id: "mark-extra", on: "damage", who: "Trapper", place: "off", has: "additionally deals Lightning DMG equal to 50%", see: "hit|turn|Trapper",
    with: [[TURNS, [["Foe 1", 50], ["Foe 1", 200]]]], without: [[TURNS, [["Foe 1", 200]]]],
    why: "Foe 1 has the mark from the start, so every Skill is on an enemy that already had it: 200 and a further 50. Without the sentence: 200." },
  { id: "mark-energy", on: "damage", who: "Trapper", place: "off", has: "regenerates a fixed amount of 7 Energy", swap: ["7 Energy", "30 Energy"], see: "ultimate||Trapper",
    with: [[300, [["", 0]]]], without: [[[200, 400], [["", 0]]]],
    why: "The Ultimate costs 100 and she starts at 50. First turn: 30 for her action (the generic gain), 7 when Guard's attack reaches the marked enemy and 4 for her Follow-Up ATK: 91. Second turn: 30 and 7 (no Charge, no Follow-Up ATK): 128, so the third turn (300) opens with the Ultimate. With 30 on the page: 114 after one turn, so the second turn (200) opens with it, and the fourth (400) again." },
  { id: "charge", on: "damage", who: "Trapper", place: "off", has: "starts with 1 Charge", swap: ["starts with 1 Charge", "starts with 2 Charge"], see: "resource||Trapper",
    with: [[0, [["Trapper", 1]]], [[100, 400], [["Trapper", -1]]], [300, [["Trapper", -1], ["Trapper", 2]]]], without: [[0, [["Trapper", 2]]], [[100, 200, 400], [["Trapper", -1]]], [300, [["Trapper", -1], ["Trapper", 2]]]],
    why: "1 Charge at the start, used at 100; the Ultimate's 2 at 300, used at 300 and 400: +1 -1 +2 -1 -1. Starting with 2: used at 100 and at 200, then the Ultimate's 2: +2 -1 -1 +2 -1 -1." },
  { id: "enhanced-follow-up", on: "damage", who: "Trapper", place: "off", has: "enhanced Talent's Follow-Up ATK against them", see: "hit|follow-up|Trapper",
    with: [[[100, 400], [["Foe 1", 120]]], [300, [["Foe 1", 60], ["Foe 1", 90], ["Foe 1", 120], ["Foe 2", 60], ["Foe 2", 90], ["Foe 3", 60], ["Foe 3", 90], ["Foe 4", 60], ["Foe 4", 90], ["Foe 5", 60], ["Foe 5", 90]]]], without: [[100, [["Foe 1", 120]]]],
    why: "The one Charge she starts with pays one Follow-Up ATK of 120 at 100. The Ultimate (300) gives 2 Charge and launches the enhanced one, 90 and then 60 on each of five enemies (750); the Charge pays 120 at 300 and at 400. Without the sentence: the first 120 only." },
  { id: "points-entry", on: "damage", who: "Rocketeer", place: "off", has: "When entering combat, Rocketeer gains", board: { limit: 200 }, swap: ["4/6/8", "2/6/8"], see: "resource||Rocketeer",
    with: [[0, [["Rocketeer", 4]]], [[100, 200], [["Rocketeer", 1], ["Rocketeer", 1]]]], without: [[0, [["Rocketeer", 2]]], [[100, 200], [["Rocketeer", 1], ["Rocketeer", 1]]]],
    why: "4 at the start, then 1 after each of the squad's four attacks (hers and Guard's, twice): five gains, 8 in all. With 2 on the page: 6." },
  { id: "points-attack", on: "damage", who: "Rocketeer", place: "off", has: "After any target in the ally squad attacks", board: { limit: 200 }, see: "resource||Rocketeer",
    with: [[0, [["Rocketeer", 4]]], [[100, 200], [["Rocketeer", 1], ["Rocketeer", 1]]]], without: [[0, [["Rocketeer", 4]]]],
    why: "As above. Without the sentence only the 4 of the start." },
  { id: "points-spend", on: "damage", who: "Rocketeer", place: "off", has: "consumes all", board: { guardUlt: 50, limit: 100 }, see: "hit|follow-up|Rocketeer",
    with: [[100, [["Foe 1", 33], ["Foe 2", 33], ...rep(3, "Foe 3", 11), ["Foe 3", 33], ["Foe 4", 33], ["Foe 5", 33]]]], without: [[100, each(33)]],
    why: "As in the next row: 165 on five enemies and three Rockets of 11 for the 6 points used up. Without the sentence no point is used up and no Rocket is fired." },
  { id: "points-hits", on: "damage", who: "Rocketeer", place: "off", has: "fires 1 extra Rocket", board: { guardUlt: 50, limit: 100 }, swap: ["5.0%/7.0%/10.0%", "10.0%/7.0%/10.0%"], see: "hit|follow-up|Rocketeer",
    with: [[100, [["Foe 1", 33], ["Foe 2", 33], ...rep(3, "Foe 3", 11), ["Foe 3", 33], ["Foe 4", 33], ["Foe 5", 33]]]], without: [[100, [["Foe 1", 33], ["Foe 2", 33], ...rep(3, "Foe 3", 22), ["Foe 3", 33], ["Foe 4", 33], ["Foe 5", 33]]]],
    why: "At 100 she attacks (4 + 1 points), then Guard casts his Ultimate (6 points) and she answers it: 15% of Max HP, 33, on each of five enemies (ASSUMED sizing, 2.2 times the share of ATK), and one Rocket of 5% of Max HP, 11, for every 2 of the 6 points used up: 165 + 33. With 10% on the page a Rocket is 22: 165 + 66." },
  { id: "zone-activation", on: "damage", who: "Rocketeer", place: "off", has: "Activates a Zone", see: "hit|additional|Rocketeer",
    with: [[300, [["Foe 1", 22], ["Foe 1", 22], ["Foe 2", 22], ["Foe 2", 22], ["Foe 3", 22], ["Foe 4", 22], ["Foe 5", 22]]], [400, [["Foe 1", 22], ["Foe 1", 22]]]], without: null,
    why: "The Ultimate (300) activates the Zone before its own hits. From then on every enemy an attack of the squad reaches brings one instance of 10% of Max HP, 22: five for the Ultimate, one each for her turn move and Guard's at 300 and again at 400. Nine instances." },
  { id: "zone-additional", on: "damage", who: "Rocketeer", place: "off", has: "for every 1 target hit", swap: ["10.0%/12.5%/18.0%", "20.0%/12.5%/18.0%"], see: "hit|additional|Rocketeer",
    with: [[300, [["Foe 1", 22], ["Foe 1", 22], ["Foe 2", 22], ["Foe 2", 22], ["Foe 3", 22], ["Foe 4", 22], ["Foe 5", 22]]], [400, [["Foe 1", 22], ["Foe 1", 22]]]], without: [[300, [["Foe 1", 44], ["Foe 1", 44], ["Foe 2", 44], ["Foe 2", 44], ["Foe 3", 44], ["Foe 4", 44], ["Foe 5", 44]]], [400, [["Foe 1", 44], ["Foe 1", 44]]]],
    why: "The same nine instances, 22 each; with 20% on the page, 44 each." },
  { id: "damage-record", on: "damage", who: "Ledger", place: "off", has: "True DMG equal to 20% of the current tally", swap: ["20% of the current tally", "40% of the current tally"], see: "hit|ultimate|Ledger",
    with: [[300, [["Foe 1", 48], ["Foe 1", 66], ["Foe 1", 100], ["Foe 1", 200], ["Foe 2", 48], ["Foe 2", 100], ["Foe 3", 48], ["Foe 3", 100], ["Foe 4", 48], ["Foe 4", 100], ["Foe 5", 48], ["Foe 5", 100]]]], without: [[300, [["Foe 1", 48], ["Foe 1", 100], ["Foe 1", 132], ["Foe 1", 200], ["Foe 2", 48], ["Foe 2", 100], ["Foe 3", 48], ["Foe 3", 100], ["Foe 4", 48], ["Foe 4", 100], ["Foe 5", 48], ["Foe 5", 100]]]],
    why: "Before the Ultimate two rounds are recorded: her Skill (100 on the marked enemy and on four others: 30 + 40), Guard's 100 on the marked enemy (30) and her Follow-Up ATK (50 on five: 15 + 20), 135 a round, 270. The Ultimate's 200 on the marked enemy adds 60: 20% of 330 is 66 True DMG. Then 100 on five enemies adds 70: 60% of 400, 240, shared. 200 + 66 + 500 + 240. With 40% on the page the first share is 132." },
  { id: "hp-loss-tally", on: "damage", who: "Reaver", place: "on", has: "Consumes HP equal to 10% of Max HP", see: "hit|self-cost|Reaver",
    with: [[300, [["Reaver", 10000]]]], without: null,
    why: "His Max HP is 100,000. The Ultimate is cast on his third turn (50 Energy, 30 a turn: 110 after two) and first takes 10% of Max HP from him, as his own event on himself." },

  // ------------------------------------------------------------------------------------------- summons and memosprites
  { id: "summon", on: "fixture", who: "Evernight", place: "off", has: "summons memosprite Evey", swap: ["200%", "100%"], see: "resource||Evey",
    with: [[50, [["Evernight", 8]]], [[100, 150, 200, 250, 300, 350, 400], [["Evernight", -16], ["Evernight", 8], ["Evernight", 8]]]], without: [[100, [["Evernight", 8]]], [[200, 300, 400], [["Evernight", -16], ["Evernight", 8], ["Evernight", 8]]]],
    why: "Evey is an actor from the start with 200% of her owner's SPD: eight turns, every 50. Each brings 8 points; from the second on the owner holds 16, so an extra turn uses 16 up and brings 8 again: 1 + 7 × 3 events, 8 left. At 100% of the SPD: four turns, 1 + 3 × 3 events." },
  { id: "summon-resource", on: "fixture", who: "Evernight", place: "off", has: "is granted 8", swap: ["granted 8", "granted 5"], see: "resource||Evey",
    with: [[50, [["Evernight", 8]]], [[100, 150, 200, 250, 300, 350, 400], [["Evernight", -16], ["Evernight", 8], ["Evernight", 8]]]], without: [[[50, 100, 150, 250, 300, 400], [["Evernight", 5]]], [[200, 350], [["Evernight", -20], ["Evernight", 5], ["Evernight", 5]]]],
    why: "As above. With 5 a turn the owner holds 5, 10, 15, 20 and the fourth turn is the first with 16 or more: all 20 are used up and the extra turn brings 5. Eight turns: 8 gains, 2 uses and 2 gains of the extra turns; 40 - 40 + 10 left." },
  { id: "summon-extra-turn", on: "fixture", who: "Evernight", place: "off", has: "16 or more", swap: ["16 or more", "24 or more"], see: "boon||Evey",
    with: [[[100, 150, 200, 250, 300, 350, 400], [["Evey", 0]]]], without: [[[150, 250, 350], [["Evey", 0]]]],
    why: "8 a turn: 16 are held at the end of every turn from the second (100) on, seven extra turns. With 24 needed: 8, 16, 24 at 150, then 8 again after the extra turn, so 250 and 350." },
  { id: "memo", on: "fixture", who: "Evernight", place: "off", has: "of Evey's Max HP to one enemy target", board: { limit: 50 }, swap: ["50%/62%/90%", "30%/62%/90%"], see: "hit|helper|Evey",
    with: [[50, [["Foe 1", 55]]]], without: [[50, [["Foe 1", 33]]]],
    why: "Evey's first turn is at 50 and the countdown ends there. 50% of her Max HP, which is 50% of her owner's: 25% of the owner's Max HP, sized like every Max HP amount (ASSUMED: 2.2 times the share of ATK): 55 on one enemy, dealt by Evey. With 30% on the page: 33." },
  { id: "summon-spend", on: "fixture", who: "Evernight", place: "off", has: "to launch an attack", board: { limit: 100 }, see: "resource||Evey",
    with: [[50, [["Evernight", 8]]], [100, [["Evernight", -16], ["Evernight", 8], ["Evernight", 8]]]], without: [[50, [["Evernight", 8]]], [100, [["Evernight", 8], ["Evernight", 8]]]],
    why: "Two turns of Evey inside 100: 8 and 8, then the extra turn uses all 16 up and brings 8: +8 +8 -16 +8. Without the sentence nothing is used up: +8 +8 +8." },
  { id: "summon-tally", on: "fixture", who: "Hyacine", place: "off", has: "of the tally of healing done", board: { foes: "attack" }, swap: ["20%/25%/35%", "40%/25%/35%"], see: "hit|helper|Little Ica",
    with: [[200, each(360)], [300, each(420)], [400, each(450)]], without: [[200, each(720)], [300, each(840)], [400, each(900)]],
    why: "Guard takes 600 at every volley of the five enemies (5 x 120, every 50) and Hyacine heals back what is missing with each action: 600 at 100 and 1,200 at 200, 300 and 400 (the fight's heal events; ASSUMED reading: healing as applied, without overheal). Little Ica deals the listed 20% of the tally to each of five enemies and then clears half of it: 20% of 1,800 = 360 at 200; 900 + 1,200 = 2,100, 420 at 300; 1,050 + 1,200 = 2,250, 450 at 400. With 40% on the page: 720, 840 and 900, since half is cleared either way." },
  { id: "summon-action", on: "synthetic", who: "Fog Warden", place: "off", has: "launches a Follow-Up ATK, dealing Fire DMG equal to 100%", swap: ["100%/125%/180%", "50%/125%/180%"], see: "hit|helper|Cinder",
    with: [[[111.1111, 187.5, 222.2222, 333.3333, 375], each(100)]], without: [[[111.1111, 187.5, 222.2222, 333.3333, 375], each(50)]],
    why: "Cinder acts five times (next row), each time 100% of its owner's ATK, 100, on each of five enemies, as hits of its own. With 50% on the page: 50." },
  { id: "summon-ultimate", on: "synthetic", who: "Fog Warden", place: "off", has: "immediately launches its Talent's Follow-Up ATK", see: "hit|helper|Cinder",
    with: [[[111.1111, 187.5, 222.2222, 333.3333, 375], each(100)]], without: [[every(111.1111, 333.3333), each(100)]],
    why: "Cinder's own turns come every 111.11 (three inside 400). Its owner acts every 62.5 and casts the Ultimate at 187.5 and 375; Cinder repeats its action right after each: five actions of 500. Without the sentence only its own three turns." },
  { id: "summon-idle", on: "synthetic", who: "Choir Lead", place: "off", has: "Alto", see: "summon||Choir Lead",
    with: [[62.5, [["Summer Chorus", 0]]]], without: null,
    why: "It arrives with its owner's first turn move (she acts at 160% SPD: 62.5) and is counted as a summon. It deals nothing and takes no turn: the check below finds no hit of its own.",
    also: (out) => expect(hitsBy(out, "Summer Chorus")).toEqual([]) },
  { id: "summon-stat", on: "synthetic", who: "Pet Keeper", place: "off", has: "Pip initially has", board: { limit: 350 }, swap: ["120/180/240", "150/180/240"], see: "hit|helper|Pip",
    with: [[every(250 / 3, 250), [["Foe 1", 240], ["Foe 2", 160]]], [333.3333, [["Foe 1", 264], ["Foe 2", 176]]]], without: [[every(200 / 3, 200), [["Foe 1", 240], ["Foe 2", 160]]], [[266.6667, 333.3333], [["Foe 1", 264], ["Foe 2", 176]]]],
    why: "At 120 SPD Pip's turn comes every 10,000 / 120 = 83.33: four turns inside 350. At 150 SPD every 66.67: five turns. Each action is the row's 240% of ATK on the first enemy and 160% on the one next to it: 240 and 160. Its third action Weakness Breaks both (the Break hits are in the fight), and they take 10% more afterwards: 264 and 176." },
  { id: "summon-leaves", on: "synthetic", who: "Bolt General", place: "on", has: "will disappear", board: { foes: "lethal", alone: true }, see: "dismiss||Bolt General",
    with: [[50, [["Bolt-Lord", 0]]]], without: null,
    why: "The enemies act first at 50 and their hit knocks the General down: Bolt-Lord is gone at that moment, before its first turn (83.33), and deals nothing in the fight.",
    also: (out) => expect(hitsBy(out, "Bolt-Lord")).toEqual([]) },
  { id: "summon-unable", on: "synthetic", who: "Bolt General", place: "on", has: "is also unable to take action", board: { alone: true, spd: 1.5, limit: 170, affixes: ["Overheat Protection"], draws: [0] }, see: "hit|helper|Bolt-Lord",
    with: [[166.6667, [...rep(3, "Foe 3", 120)]]], without: [[[83.3333, 166.6667], [...rep(3, "Foe 3", 120)]]],
    why: "Overheat Protection freezes an On-Field character who acts twice in a row when the draw is under 24%. The General (alone, 250 SPD) acts at 40 and 80; the first draw (0) freezes him. Bolt-Lord's turn at 83.33 passes without an action; at 166.67 it acts: 3 hits of 120. Without the sentence it acts on both turns." },
  { id: "summon-advance", on: "synthetic", who: "Bolt General", place: "on", has: "advances General's action by 50%", see: "hit|turn|Bolt General",
    with: [[[83.3333, 166.6667], [["Foe 3", 100]]], [[250, 333.3333], [["Foe 3", 110]]]], without: [[[100, 200], [["Foe 3", 100]]], [[300, 400], [["Foe 3", 110]]]],
    why: "Bolt-Lord acts every 83.33 (120 SPD). After each action its owner's next turn, due at the next full hundred, comes sooner by 50% of his interval of 100, which is already past: he acts right after Bolt-Lord, four times. Without the sentence he acts at 100, 200, 300 and 400. What he deals is the same." },
  { id: "summon-owner-ability", on: "synthetic", who: "Dawn Medic", place: "off", has: "immediately after Medic uses an ability", board: { foes: "attack" }, see: "hit|helper|Little Mist",
    with: [[62.5, each(120)], [125, each(180)], [187.5, each(210)], [250, each(225)], [312.5, each(352.5)], [375, each(296.25)]], without: null,
    why: "Little Mist uses its skill right after each of its owner's turns (she acts every 62.5: six turns), on five enemies each time: 20% of the healing tally, of which half is then cleared. She heals Guard 600 on each turn and 1,200 at 312.5 (the fight's heal events): 20% of 600 = 120; of 300 + 600 = 180; of 450 + 600 = 210; of 525 + 600 = 225; of 562.5 + 1,200 = 352.5; of 881.25 + 600 = 296.25. Without the sentence it never acts." },
  { id: "helper", on: "synthetic", who: "Flare Captain", place: "on", has: "summoning", board: { summonBase: 1000, limit: 200 }, see: "hit|helper|Blazer",
    with: [[every(1e4 / 110, 200), [["Foe 1", 109.0909]]]], without: null,
    why: "The page lists no amount and no SPD for the named helper. ASSUMED: it acts at 110 SPD, every 10,000 / 110 = 90.9091, and deals 12% (the share at 1 star) of its owner's offensive Strength per 100 Action Value. That Strength is 1,000 on this board: 1,000 x 0.12 x 100 / 110 = 109.0909 an action, on the weakest enemy (the first, all being equal), twice inside 200. It is brought in by its owner when the fight starts: checked below.",
    also: (out) => expect(out.events.filter((e) => e.kind === "summon").map((e) => [e.t, out.units.find((u) => u.id === e.from)?.name, out.units.find((u) => u.id === e.to)?.name])).toEqual([[0, "Flare Captain", "Blazer"]]) },

  // ------------------------------------------------------------------------------------------- Elation, from the pages
  { id: "elation-gated-skill", on: "elation", who: "Evanescia", place: "on", has: "Using her Skill deals 18%", board: { ...E, limit: 200 }, swap: ["18%/22%/31%", "36%/36%/36%"], see: "hit|elation|Evanescia",
    with: [[100, [["Foe 1", 14.9538]]], [200, [["Foe 1", 20.2639]]]], without: [[100, [["Foe 1", 29.9077]]], [200, [["Foe 1", 40.5278]]]],
    why: "She holds Certified Banger from the start, so each Skill adds Elation DMG on the enemy it attacked (Foe 1), on both turns, as her own. With twice the share on the page, and the same Certified Banger and Elation base, exactly twice the DMG (the two sums are rounded to four places)." },
  { id: "elation-gate", on: "elation", who: "Evanescia", place: "on", has: "While Evanescia holds", board: { ...E, limit: 200 }, see: "hit|elation|Evanescia",
    with: [[100, [["Foe 1", 14.9538]]], [200, [["Foe 1", 20.2639]]]], without: null,
    why: "The sentences under the condition line are hers only through that line: without it the page adds no Elation DMG to her Skill. That the gate is shut without Certified Banger of her own is tested in cw-elation-characters.test.ts; this board cannot take her Certified Banger away." },
  { id: "elation-energy-banger", on: "elation", who: "Evanescia", place: "on", has: "feed each other", board: { ...E, limit: 200 }, see: "banger||Evanescia",
    with: [[[100, 200], [["", 0]]]], without: null,
    why: "Each of her two turns gives her the generic 30 Energy of an action, and with the sentence as much Certified Banger, as an event of her own at that moment: the check below reads the amount off the two events. Her Skill's Elation hit at 200 counts it (20 at the start + 30 + 1 from the Aha Instant = 51; worked out with the other Elation amounts).",
    also: (out) => expect(out.events.filter((e) => e.kind === "banger" && /from \d+ Energy/.test(e.text ?? "")).map((e) => [e.t, e.text])).toEqual([[100, "Evanescia: +30 Certified Banger from 30 Energy."], [200, "Evanescia: +30 Certified Banger from 30 Energy."]]) },
  { id: "elation-gated-ultimate", on: "elation", who: "Evanescia", place: "off", has: "Using her Ultimate deals 32%", board: { ...E, energy: 1000, limit: 100 }, swap: ["32%/40%/58%", "64%/64%/64%"], see: "hit|elation|Evanescia",
    with: [[100, [["Foe 1", 33.28], ["Foe 1", 37.0286], ["Foe 2", 33.28], ["Foe 2", 37.0286], ["Foe 3", 18.2769], ["Foe 3", 33.28], ["Foe 3", 37.0286], ["Foe 3", 93.6], ["Foe 4", 33.28], ["Foe 4", 37.0286], ["Foe 5", 33.28], ["Foe 5", 37.0286]]]], without: [[100, [["Foe 1", 37.0286], ["Foe 1", 66.56], ["Foe 2", 37.0286], ["Foe 2", 66.56], ["Foe 3", 18.2769], ["Foe 3", 37.0286], ["Foe 3", 66.56], ["Foe 3", 93.6], ["Foe 4", 37.0286], ["Foe 4", 66.56], ["Foe 5", 37.0286], ["Foe 5", 66.56]]]],
    why: "She casts the Ultimate on her first turn. The 12 Elation hits of that moment are her Skill's (1), the Ultimate's share on all enemies (5), its share on the enemy the Ultimate attacked at random (1) and her Elation Skill in the Aha Instant (5). Twice the first share on the page adds that share once more, 166.4 over five enemies; the other hits are the same." },
  { id: "elation-max-energy", on: "elation", who: "Evanescia", place: "off", has: "at least equal to Max Energy", board: { ...E, energy: 1000, limit: 100 }, see: "hit|elation|Evanescia",
    with: [[100, [["Foe 1", 33.28], ["Foe 1", 37.0286], ["Foe 2", 33.28], ["Foe 2", 37.0286], ["Foe 3", 18.2769], ["Foe 3", 33.28], ["Foe 3", 37.0286], ["Foe 3", 93.6], ["Foe 4", 33.28], ["Foe 4", 37.0286], ["Foe 5", 33.28], ["Foe 5", 37.0286]]]], without: [[100, [["Foe 1", 10.6338], ["Foe 1", 37.0286], ["Foe 2", 10.6338], ["Foe 2", 37.0286], ["Foe 3", 10.6338], ["Foe 3", 18.2769], ["Foe 3", 29.9077], ["Foe 3", 37.0286], ["Foe 4", 10.6338], ["Foe 4", 37.0286], ["Foe 5", 10.6338], ["Foe 5", 37.0286]]]],
    why: "The same twelve hits. With the sentence the Ultimate's two Elation shares count her Max Energy (100) where she holds less Certified Banger; without it they count what she holds, and deal less. The size of the step is the Elation formula's, not worked out here." },
  { id: "elation-gated-follow-up", on: "elation", who: "Evanescia", place: "off", has: "Follow-Up ATK deals 28%", board: { ...E, limit: 200 }, swap: ["28%/35%/50%", "56%/56%/56%"], see: "hit|elation|Evanescia",
    with: [[100, [["Foe 1", 18.2769], ["Foe 1", 37.0286], ["Foe 2", 37.0286], ["Foe 3", 37.0286], ["Foe 4", 37.0286], ["Foe 5", 37.0286]]], [200, [["Foe 1", 14.3071], ["Foe 1", 26.4], ["Foe 1", 37.0286], ["Foe 2", 14.3071], ["Foe 2", 37.0286], ["Foe 3", 14.3071], ["Foe 3", 37.0286], ["Foe 4", 14.3071], ["Foe 4", 37.0286], ["Foe 5", 14.3071], ["Foe 5", 37.0286]]]], without: [[100, [["Foe 1", 18.2769], ["Foe 1", 37.0286], ["Foe 2", 37.0286], ["Foe 3", 37.0286], ["Foe 4", 37.0286], ["Foe 5", 37.0286]]], [200, [["Foe 1", 26.4], ["Foe 1", 28.6142], ["Foe 1", 37.0286], ["Foe 2", 28.6142], ["Foe 2", 37.0286], ["Foe 3", 28.6142], ["Foe 3", 37.0286], ["Foe 4", 28.6142], ["Foe 4", 37.0286], ["Foe 5", 28.6142], ["Foe 5", 37.0286]]]],
    why: "Inside 200 the Follow-Up ATK is launched once (at 200) and adds Elation DMG on each of five enemies, 14.3071 each. With twice the share on the page that part is there once more: 5 x 14.3071 = 71.5355 more, and nothing else moves." },
  { id: "elation-move-punchline", on: "elation", who: "Evanescia", place: "off", has: "Additionally gains 4 Punchline", board: { ...E, limit: 200 }, swap: ["4 Punchline", "6 Punchline"], see: "punchline||Evanescia",
    with: [[[100, 200], [["", 5]]]], without: [[[100, 200], [["", 7]]]],
    why: "The squad holds 1 Punchline when her turn comes (1 at the start; an Aha Instant uses all of it and the Elation characters then give 1). Her Skill adds 4: 5 after it, on both turns. With 6 on the page: 7." },
  { id: "elation-skill-page", on: "elation", who: "Evanescia", place: "off", has: "Deals Physical Elation DMG equal to 140%", board: { ...E, limit: 100 }, swap: ["140%/175%", "280%/175%"], see: "hit|elation|Evanescia",
    with: [[100, [["Foe 1", 18.2769], ["Foe 1", 37.0286], ["Foe 2", 37.0286], ["Foe 3", 37.0286], ["Foe 4", 37.0286], ["Foe 5", 37.0286]]]], without: [[100, [["Foe 1", 18.2769], ["Foe 1", 74.0571], ["Foe 2", 74.0571], ["Foe 3", 74.0571], ["Foe 4", 74.0571], ["Foe 5", 74.0571]]]],
    why: "At 100 her Skill adds 18.2769 on Foe 1 and the Aha Instant uses her Elation Skill on all five enemies, 37.0286 each (ASSUMED: an Elation hit on all enemies counts for two targets and is shared by the enemies alive). With twice the share on the page the five hits are twice as large: 185.1428 more." },
  { id: "elation-skill-banger", on: "elation", who: "Evanescia", place: "off", has: "additionally gains 5 point(s)", board: { ...E, limit: 200 }, swap: ["5 point(s)", "50 point(s)"], see: "hit|elation|Evanescia",
    with: [[100, [["Foe 1", 18.2769], ["Foe 1", 37.0286], ["Foe 2", 37.0286], ["Foe 3", 37.0286], ["Foe 4", 37.0286], ["Foe 5", 37.0286]]], [200, [["Foe 1", 14.3071], ["Foe 1", 26.4], ["Foe 1", 37.0286], ["Foe 2", 14.3071], ["Foe 2", 37.0286], ["Foe 3", 14.3071], ["Foe 3", 37.0286], ["Foe 4", 14.3071], ["Foe 4", 37.0286], ["Foe 5", 14.3071], ["Foe 5", 37.0286]]]], without: [[100, [["Foe 1", 18.2769], ["Foe 1", 37.0286], ["Foe 2", 37.0286], ["Foe 3", 37.0286], ["Foe 4", 37.0286], ["Foe 5", 37.0286]]], [200, [["Foe 1", 17.6045], ["Foe 1", 33.287], ["Foe 1", 37.0286], ["Foe 2", 17.6045], ["Foe 2", 37.0286], ["Foe 3", 17.6045], ["Foe 3", 37.0286], ["Foe 4", 17.6045], ["Foe 4", 37.0286], ["Foe 5", 17.6045], ["Foe 5", 37.0286]]]],
    why: "The Elation Skill is used in the Aha Instant at 100 and gives her 5 Certified Banger, which her Elation hits of the next turn count. With 50 on the page the same seventeen hits count more Certified Banger and deal more. The size of the step is the Elation formula's." },
  { id: "elation-attack-punchline", on: "elation", who: TB, place: "on", has: "Attacks give a fixed 10 Energy", board: { ...E, limit: 200 }, swap: ["3 Punchline", "6 Punchline"], see: `punchline||${TB}`,
    with: [[[100, 200], [["", 4]]]], without: [[[100, 200], [["", 7]]]],
    why: "The squad holds 1 Punchline when their turn comes. The attack adds 3: 4 after it, on both turns. With 6 on the page: 7." },
  { id: "elation-attack-energy", on: "elation", who: TB, place: "off", has: "Attacks give a fixed 10 Energy", board: { ...E, limit: 300 }, swap: ["10 Energy", "40 Energy"], see: `ultimate||${TB}`,
    with: null, without: [[300, [["", 0]]]],
    why: "The Ultimate costs 100 and they start at 50. An attack gives the fixed 10 in place of the generic 30: 60 and 70 after two turns, and no Ultimate inside 300. With 40 on the page: 90, then 130, so the third turn (300) opens with the Ultimate." },
  { id: "elation-aura-dealt", on: "elation", who: TB, place: "on", has: "increases the DMG dealt by other members", board: { ...E, limit: 200 }, swap: ["other members by 20%", "other members by 50%"], see: "hit|turn|Guard",
    with: [[[100, 200], [["Foe 1", 119.0476]]]], without: [[[100, 200], [["Foe 1", 144.4444]]]],
    why: "Guard has no Elation kit: he is one of the other members. 20% DMG dealt through the simulator's ASSUMED soft cap x / (1 + x / 4): 0.2 / 1.05, 119.0476 a turn. With 50% on the page: 0.5 / 1.125, 144.4444 a turn." },
  { id: "elation-aura-elation", on: "elation", who: TB, place: "on", has: "Increases Elation for Elation members", board: { ...E, limit: 200 }, swap: ["ally squad by 20%", "ally squad by 40%"], see: `hit|elation|${TB}`,
    with: [[100, each(11.9631)], [200, each(12.5673)]], without: [[100, each(13.9569)], [200, each(14.6618)]],
    why: "The holder has an Elation kit and so is one of the Elation members: the Skill's Elation DMG on five enemies, on both turns, is dealt with 20% more Elation. With 40% on the page the same ten hits are larger. The size of the step is the Elation formula's." },
  { id: "elation-highest-banger", on: "elation", who: TB, place: "on", has: "calculated using the highest", board: { ...E, beside: ["Evanescia", "on"], limit: 200 }, see: `hit|elation|${TB}`,
    with: [[100, each(12.2675)], [200, each(16.9309)]], without: [[100, each(12.2675)], [200, each(13.0085)]],
    why: "Evanescia fights beside them On-Field and gains Certified Banger with her Energy, so she holds more than the Trailblazer. With the sentence the Skill's Elation DMG counts hers; without it their own, and the same ten hits deal less." },
  { id: "elation-move-banger", on: "elation", who: TB, place: "off", has: "gains 15/22/32 point(s)", board: { ...E, limit: 200 }, swap: ["15/22/32", "45/22/32"], see: `hit|elation|${TB}`,
    with: [[100, [["Foe 1", 11.9631], ["Foe 1", 12.4643], ...rep(6, "Foe 1", 19.4754), ["Foe 2", 11.9631], ["Foe 2", 12.4643], ["Foe 3", 11.9631], ["Foe 3", 12.4643], ["Foe 4", 11.9631], ["Foe 4", 12.4643], ["Foe 5", 11.9631], ["Foe 5", 12.4643]]], [200, [["Foe 1", 12.4643], ["Foe 1", 14.6787], ...rep(6, "Foe 1", 19.4754), ["Foe 2", 12.4643], ["Foe 2", 14.6787], ["Foe 3", 12.4643], ["Foe 3", 14.6787], ["Foe 4", 12.4643], ["Foe 4", 14.6787], ["Foe 5", 12.4643], ["Foe 5", 14.6787]]]], without: [[100, [["Foe 1", 11.9631], ["Foe 1", 12.4643], ...rep(6, "Foe 1", 19.4754), ["Foe 2", 11.9631], ["Foe 2", 12.4643], ["Foe 3", 11.9631], ["Foe 3", 12.4643], ["Foe 4", 11.9631], ["Foe 4", 12.4643], ["Foe 5", 11.9631], ["Foe 5", 12.4643]]], [200, [["Foe 1", 12.4643], ["Foe 1", 18.2866], ...rep(6, "Foe 1", 19.4754), ["Foe 2", 12.4643], ["Foe 2", 18.2866], ["Foe 3", 12.4643], ["Foe 3", 18.2866], ["Foe 4", 12.4643], ["Foe 4", 18.2866], ["Foe 5", 12.4643], ["Foe 5", 18.2866]]]],
    why: "Each Skill gives the listed 15 Certified Banger, which their later Elation hits count. With 45 on the page the same 32 hits count more and deal more. The size of the step is the Elation formula's." },
  { id: "elation-forced-banger", on: "elation", who: TB, place: "off", has: "If the target has Elation Skill", board: { ...E, beside: ["Yao Guang", "on"], energy: 1000, limit: 200 }, see: "banger||Yao Guang",
    with: [[[100, 200], [["", 0]]]], without: null,
    why: "They start with more Energy than the Ultimate costs and cast it on both turns. Yao Guang is the On-Field ally with an Elation Skill: each cast gives her the listed 20 Certified Banger as an event of her own (the check below reads the amount). Without the sentence nobody is given any.",
    also: (out) => expect(out.events.filter((e) => e.kind === "banger" && /Ultimate/.test(e.text ?? "")).map((e) => [e.t, e.text])).toEqual([[100, "Trailblazer (Elation) (Ultimate): +20 Certified Banger → Yao Guang."], [200, "Trailblazer (Elation) (Ultimate): +20 Certified Banger → Yao Guang."]]) },
  { id: "elation-forced-skill", on: "elation", who: TB, place: "off", has: "If the target has Elation Skill", board: { ...E, beside: ["Yao Guang", "on"], energy: 1000, limit: 200 }, swap: ["20/30/40 Punchline", "40/30/40 Punchline"], see: "hit|elation|Yao Guang",
    with: [[83.3333, [...rep(5, "Foe 1", 48.7339), ["Foe 1", 77.9742], ["Foe 2", 77.9742], ["Foe 3", 77.9742], ["Foe 4", 77.9742], ["Foe 5", 77.9742]]], [100, [["Foe 1", 44.2992], ...rep(3, "Foe 1", 54.434), ...rep(5, "Foe 1", 64.8), ["Foe 1", 103.68], ["Foe 2", 103.68], ["Foe 3", 103.68], ["Foe 4", 103.68], ["Foe 5", 103.68]]], [166.6667, [...rep(5, "Foe 1", 61.425), ["Foe 1", 98.28], ["Foe 2", 98.28], ["Foe 3", 98.28], ["Foe 4", 98.28], ["Foe 5", 98.28]]], [200, [["Foe 1", 51.5478], ["Foe 1", 61.5624], ...rep(5, "Foe 1", 64.8), ["Foe 1", 69.4642], ["Foe 1", 69.4642], ["Foe 1", 103.68], ["Foe 2", 103.68], ["Foe 3", 103.68], ["Foe 4", 103.68], ["Foe 5", 103.68]]]], without: [[83.3333, [...rep(5, "Foe 1", 48.7339), ["Foe 1", 77.9742], ["Foe 2", 77.9742], ["Foe 3", 77.9742], ["Foe 4", 77.9742], ["Foe 5", 77.9742]]], [100, [["Foe 1", 44.2992], ...rep(3, "Foe 1", 54.434), ...rep(5, "Foe 1", 80.2286), ["Foe 1", 128.3657], ["Foe 2", 128.3657], ["Foe 3", 128.3657], ["Foe 4", 128.3657], ["Foe 5", 128.3657]]], [166.6667, [...rep(5, "Foe 1", 61.425), ["Foe 1", 98.28], ["Foe 2", 98.28], ["Foe 3", 98.28], ["Foe 4", 98.28], ["Foe 5", 98.28]]], [200, [["Foe 1", 51.5478], ["Foe 1", 61.5624], ["Foe 1", 69.4642], ["Foe 1", 69.4642], ...rep(5, "Foe 1", 80.2286), ["Foe 1", 128.3657], ["Foe 2", 128.3657], ["Foe 3", 128.3657], ["Foe 4", 128.3657], ["Foe 5", 128.3657]]]],
    why: "After each cast Yao Guang uses her Elation Skill once, at once, counting the fixed 20 Punchline. With 40 on the page those two uses count twice the Punchline and the same 48 hits deal more; the uses in Aha Instants do not change." },

  // ------------------------------------------------------------------------------------------- Elation, from the built-in table
  { id: "elation-area", on: "elation", who: "Yao Guang", place: "off", has: "to all enemies", board: { ...E, limit: 200 }, swap: ["120%/", "125%/"], table: true, see: "hit|elation|Yao Guang",
    with: [[90.9091, [...rep(5, "Foe 1", 44.0963), ["Foe 1", 70.554], ["Foe 2", 70.554], ["Foe 3", 70.554], ["Foe 4", 70.554], ["Foe 5", 70.554]]], [100, [["Foe 1", 40.3862], ["Foe 1", 40.3862]]], [181.8182, [...rep(5, "Foe 1", 46.741), ["Foe 1", 74.7856], ["Foe 2", 74.7856], ["Foe 3", 74.7856], ["Foe 4", 74.7856], ["Foe 5", 74.7856]]], [200, [["Foe 1", 31.1607], ["Foe 1", 31.1607]]]], without: [[90.9091, [...rep(5, "Foe 1", 44.0963), ["Foe 1", 70.554], ["Foe 2", 70.554], ["Foe 3", 70.554], ["Foe 4", 70.554], ["Foe 5", 70.554]]], [100, [["Foe 1", 40.3862], ["Foe 1", 40.3862]]], [181.8182, [...rep(5, "Foe 1", 46.741), ["Foe 1", 74.7856], ["Foe 2", 74.7856], ["Foe 3", 74.7856], ["Foe 4", 74.7856], ["Foe 5", 74.7856]]], [200, [["Foe 1", 31.1607], ["Foe 1", 31.1607]]]],
    why: "The fight plays the table's 120% for her Elation Skill on all enemies. The page's 120% is claimed because it is the same number: with 125% on the page the fight is unchanged and the record drops the claim." },
  { id: "elation-single", on: "elation", who: "Yao Guang", place: "off", has: "to one random enemy", board: { ...E, limit: 200 }, swap: ["30%/", "35%/"], table: true, see: "hit|elation|Yao Guang",
    with: [[90.9091, [...rep(5, "Foe 1", 44.0963), ["Foe 1", 70.554], ["Foe 2", 70.554], ["Foe 3", 70.554], ["Foe 4", 70.554], ["Foe 5", 70.554]]], [100, [["Foe 1", 40.3862], ["Foe 1", 40.3862]]], [181.8182, [...rep(5, "Foe 1", 46.741), ["Foe 1", 74.7856], ["Foe 2", 74.7856], ["Foe 3", 74.7856], ["Foe 4", 74.7856], ["Foe 5", 74.7856]]], [200, [["Foe 1", 31.1607], ["Foe 1", 31.1607]]]], without: [[90.9091, [...rep(5, "Foe 1", 44.0963), ["Foe 1", 70.554], ["Foe 2", 70.554], ["Foe 3", 70.554], ["Foe 4", 70.554], ["Foe 5", 70.554]]], [100, [["Foe 1", 40.3862], ["Foe 1", 40.3862]]], [181.8182, [...rep(5, "Foe 1", 46.741), ["Foe 1", 74.7856], ["Foe 2", 74.7856], ["Foe 3", 74.7856], ["Foe 4", 74.7856], ["Foe 5", 74.7856]]], [200, [["Foe 1", 31.1607], ["Foe 1", 31.1607]]]],
    why: "The same for the 30% hits on one enemy: the table's number, claimed while the page's is equal to it." },

  // ------------------------------------------------------------------------------------------- the real roster's own (CW_PACK)
  { id: "follow-up-trigger", on: "snapshot", who: "Kafka", place: "on", has: "teammate uses an attack", see: "hit|follow-up|Kafka",
    with: [[TURNS, each(300)]], without: null,
    why: "Guard attacks on each of his four turns; each time she launches it at once, at the share of ATK her page lists for 1 star (300 on this board) on each of five enemies." },
  { id: "punch-action", on: "snapshot", who: "Sparxie", place: "on", has: "uses Basic ATK", board: { ...E, limit: 200 }, swap: ["2/4/8/12", "3/4/8/12"], table: true, see: "punchline||Sparxie",
    with: [[[100, 200], [["", 3]]]], without: [[[100, 200], [["", 3]]]],
    why: "The squad holds 1 Punchline when her turn comes; the turn move adds the table's 2, the page's number at 1 star: 3 after it, on both turns." },
  { id: "punch-once", on: "snapshot", who: "Sparkle", place: "on", has: "present on the field", board: { ...E, energy: 1000, limit: 200 }, swap: ["10/20/30/40", "15/20/30/40"], table: true, see: "punchline||Sparkle",
    with: [[100, [["", 10]]]], without: [[100, [["", 10]]]],
    why: "She casts her Ultimate on both turns; only the first gives the table's 10. No Elation character is in the squad, so none was held before." },
  { id: "elation-ally", on: "snapshot", who: "Aventurine • Waveflair", place: "on", has: "After the ally squad uses an attack", board: { ...E, limit: 200 }, swap: ["1/1/2 Punchline", "2/2/2 Punchline"], table: true, see: "punchline||Aventurine • Waveflair",
    with: [[[100, 200], [["", 2], ["", 3]]]], without: [[[100, 200], [["", 2], ["", 3]]]],
    why: "Two attacks by the squad on each turn (his own and Guard's), each giving the table's 1 Punchline: 2, then 3 held, on both turns (the Aha Instant in between uses them up and the Elation characters give 1 again)." },
  { id: "aha-extra", on: "snapshot", who: "Yao Guang", place: "off", has: "extra turn where a fixed amount", board: { ...E, energy: 1000, limit: 200 }, swap: ["20/30/40", "25/30/40"], table: true, see: "aha||Aha",
    with: [[[62.5, 81.9672, 125, 163.9344, 187.5], [["", 0]]]], without: [[[62.5, 81.9672, 125, 163.9344, 187.5], [["", 0]]]],
    why: "Aha's own two turns (81.97 and 163.93) and one extra turn after each of her three Ultimates (62.5, 125 and 187.5)." },
  { id: "banger-hit", on: "snapshot", who: "Pearl", place: "off", has: "When in possession of", board: { ...E, limit: 200 }, swap: ["20%/25%/36%/56%", "21%/25%/36%/56%"], table: true, see: "hit|elation|Pearl",
    with: [[62.5, [["Foe 1", 19.6364]]], [125, [["Foe 1", 22.3448]]], [187.5, [["Foe 1", 22.5155]]]], without: [[62.5, [["Foe 1", 19.6364]]], [125, [["Foe 1", 22.3448]]], [187.5, [["Foe 1", 22.5155]]]],
    why: "While she holds Certified Banger each of her three turn moves adds one Elation hit of her own on the weakest enemy (the first, all being equal). Its size is the Elation formula's with the table's share." },
  // ------------------------------------------------------------------------------------------- kit approximations, one piece of the profile each
  // The pages are invented (fixtures/cw/scenarios-stage2.ts KIT_PAGES): one sentence, one part. The constants are the
  // simulator's ASSUMED ones (kits.ts KIT_ACTIONS, engine.ts), restated here as numbers.
  { id: "kit-approximation", on: "kit", who: "Mender", place: "off", has: "Restores HP", board: { foes: "attack", foeAtk: 4000 }, see: "heal||Mender",
    with: [[every(100, 300), [["Guard", 12000]]]], without: null,
    why: "ASSUMED: each of the owner's actions heals the most hurt On-Field ally by up to 12% of that ally's Max HP. The enemies (ATK 4,000, five of them, every 50 Action Value) all hit Guard: 20,000 a volley. At 100, 200 and 300 the Mender acts before the volley of that moment and Guard is missing more than 12% of 100,000, so each heal is the full 12,000. Guard has taken 7 × 20,000 − 36,000 = 104,000 by 350 and is down, so nobody On-Field is left to heal at 400. Without the sentence nobody is healed." },
  { id: "kit-approximation", on: "kit", who: "Warder", place: "off", has: "Provides a Shield", board: { foes: "attack", foeAtk: 2000 }, see: "hit|enemy|Foe 1",
    with: [[[50, 100, 300, 350], [["Guard", 0]]], [[150, 200, 250, 400], [["Guard", 2000]]]], without: [[every(50, 400), [["Guard", 2000]]]],
    why: "ASSUMED: a Shield of 18% of Max HP for every On-Field ally when the fight starts and again with every third action of the owner (300). Guard's is 18,000. Five enemies of ATK 2,000 hit Guard every 50: the first volley is absorbed whole (10,000), the second leaves Foe 1's hit absorbed too (8,000 left for four hits), then nothing is left until 300. The new Shield takes Foe 1's hit at 300 and 350, and at 400 it is used up. Listed: Foe 1's hits on Guard. Without the sentence every hit is 2,000." },
  { id: "kit-approximation", on: "kit", who: "Courier", place: "off", has: "Regenerates Energy", board: { guardUlt: 0 }, see: "ultimate||Guard",
    with: [[200, [["", 0]]]], without: [[300, [["", 0]]]],
    why: "ASSUMED: each of the owner's actions gives every other ally 10 Energy. Guard's Ultimate costs 100 and he starts with half (50) and gains the generic 30 with each action of his own. The Courier acts before him: 50 + 10 + 30 = 90 after 100, and 100 when the Courier has acted at 200, so the Ultimate comes on Guard's turn at 200. Without the sentence: 80 after 100, 110 after 200, and the Ultimate on his turn at 300." },
  { id: "kit-approximation", on: "kit", who: "Herald", place: "off", has: "action advances", board: { spd: 0.25 }, see: "hit|turn|Guard",
    with: [[every(86, 344), [["Foe 1", 100]]]], without: [[TURNS, [["Foe 1", 100]]]],
    why: "ASSUMED: each of the owner's actions brings the hardest-hitting ally's next turn sooner by 35% of the stated share of a turn: 40% × 0.35 = 14 Action Value for Guard, whose turn takes 100. The Herald (SPD Amplification 25%) acts every 80. At 80 Guard's first turn moves from 100 to 86; his next would be 186 and the Herald's action at 160 makes it 172; then 258 and 344. Without the sentence: 100, 200, 300, 400." },
  { id: "kit-approximation", on: "kit", who: "Cracker", place: "on", has: "Toughness Reduction", board: { brk: true }, see: "hit|break|Cracker",
    with: [[200, [["Foe 1", 55]]]], without: [[300, [["Foe 1", 55]]]],
    why: "ASSUMED: the owner takes 2 Toughness with each action where an attacker takes 1. A normal enemy has 3: Foe 1 is Weakness Broken by the Cracker's second action (200), not the third (300). The Break hit is the simulator's 50% of the ordinary hit, on an enemy that takes 10% more once Broken: 55. Guard takes no Toughness on this board (Break Effect −100%)." },
  { id: "kit-approximation", on: "kit", who: "Stoker", place: "on", has: "Each stack", see: "hit|turn|Stoker",
    with: [[100, [["Foe 1", 100]]], [200, [["Foe 1", 112]]], [300, [["Foe 1", 124]]], [400, [["Foe 1", 136]]]], without: [[TURNS, [["Foe 1", 100]]]],
    why: "ASSUMED: the owner's DMG grows by 12% of the ordinary hit with each action of theirs, up to 96%: 100, 112, 124 and 136 on the four turns. Without the sentence: 100 each." },
  { id: "kit-approximation", on: "kit", who: "Bloodletter", place: "on", has: "Consumes HP", see: "hit|self-cost|Bloodletter",
    with: [[100, [["Bloodletter", 8000]]], [200, [["Bloodletter", 7360]]], [300, [["Bloodletter", 6771.2]]], [400, [["Bloodletter", 6229.504]]]], without: null,
    why: "ASSUMED: each action of the owner spends 8% of the HP they have at that moment, not what the page says. From 100,000: 8,000, then 8% of 92,000 = 7,360, of 84,640 = 6,771.2, of 77,868.8 = 6,229.504. The owner is who pays, on their own turns. Without the sentence nothing is spent." },
  { id: "kit-approximation", on: "kit", who: "Bloodletter", place: "on", has: "Consumes HP", see: "hit|turn|Bloodletter",
    with: [[TURNS, [["Foe 1", 116]]]], without: [[TURNS, [["Foe 1", 100]]]],
    why: "ASSUMED: the turn that spends 8% of HP deals twice that share more: 100 × (1 + 2 × 0.08) = 116 on each of the four turns. Without the sentence: 100." },
  { id: "kit-approximation", on: "kit", who: "Lure", place: "on", has: "more likely to be attacked", board: { foes: "attack" }, see: "hit|enemy|Foe 4",
    with: [[every(50, 400), [["Lure", 120]]]], without: [[every(50, 400), [["Guard", 120]]]],
    why: "ASSUMED: with a character who draws attacks in the squad, an enemy attacks them when its draw is below 0.7, and otherwise picks anyone. Every draw here is 0.5: each of Foe 4's eight attacks (every 50) lands on the Lure for 120. Without the sentence the same draw picks the second of the two squad members: Guard." },
  { id: "kit-approximation", on: "kit", who: "Venomer", place: "off", has: "inflict Burn", board: { foes: "attack" }, see: "hit|dot|Venomer",
    with: [[[100, 150, 200, 250, 300, 350, 400], [["Foe 1", 40]]]], without: null,
    why: "ASSUMED: each action of the owner leaves a DoT of 40% of the hit on its target for that enemy's next 2 turns: 40 on Foe 1 at the start of each of its turns, from the Venomer's first action (100) on. It is put on again every 100, so it never runs out: 100, 150 … 400. Without the sentence there is no DoT." },
  { id: "kit-approximation", on: "kit", who: "Chaser", place: "off", has: "Launches a Follow-Up ATK", see: "hit|follow-up|Chaser",
    with: [[300, [["Foe 1", 80]]]], without: null,
    why: "ASSUMED: a Follow-Up ATK of 80% of the ordinary hit after every third attack by another squad member. Guard attacks at 100, 200 and 300: one Follow-Up ATK, at 300, for 80 on the enemy he attacked. Without the sentence none is launched." },
  { id: "kit-approximation", on: "kit", who: "Sweeper", place: "off", has: "to all enemies", see: "hit|turn|Sweeper",
    with: [[TURNS, each(45)]], without: [[TURNS, [["Foe 1", 100]]]],
    why: "ASSUMED: the ordinary hit lands on every enemy for 45% of its size each, where it would land on one for 100%: 45 on each of the five, on each of the four turns. Without the sentence: 100 on Foe 1." },
  // ------------------------------------------------------------------------------------------- compiled damage, by the kind of row
  { id: "compiled-damage", on: "fixture", who: DAN, place: "on", has: "to one designated enemy", swap: ["2,500%", "2,000%"], board: { stars: 4 }, see: `hit|turn|${DAN}`,
    with: [[TURNS, [["Foe 1", 2500]]]], without: [[TURNS, [["Foe 1", 2000]]]],
    why: "At 4 stars the page lists 2,500% of ATK for the one enemy. An ordinary hit of 100 is 100% of ATK: 2,500 on the first enemy on each of the four turns. With 2,000% on the page: 2,000." },
  { id: "compiled-damage", on: "elation", who: TB, place: "off", has: "to all enemies and gains", board: E, see: `hit|turn|${TB}`,
    with: [[TURNS, each(50)]], without: [[TURNS, [["Foe 1", 100]]]],
    why: "The Skill's 50% of ATK lands on each of the five enemies: 50 each, on each of the four turns. Without the sentence the page gives no amount for the turn move, and the ordinary hit of 100 lands on one enemy." },
  { id: "compiled-damage", on: "synthetic", who: "Double Entry", place: "on", has: "to all enemies", see: "hit|entry|Double Entry",
    with: [[0, [["Foe 1", 60], ["Foe 1", 150], ["Foe 2", 60], ["Foe 3", 60], ["Foe 4", 60], ["Foe 5", 60]]]], without: [[0, [["Foe 1", 150]]]],
    why: "Two rows of the page deal DMG when the fight starts (moment 0), each as its own: the Talent's 60% of ATK on each of five enemies and the Technique's 150% on the first. Without the Talent's sentence only the 150 on the first enemy is dealt." },
  { id: "compiled-damage", on: "synthetic", who: "Double Entry", place: "on", has: "to one designated enemy", see: "hit|entry|Double Entry",
    with: [[0, [["Foe 1", 60], ["Foe 1", 150], ["Foe 2", 60], ["Foe 3", 60], ["Foe 4", 60], ["Foe 5", 60]]]], without: [[0, each(60)]],
    why: "The same page, the other row: without the Technique's sentence only the Talent's 60 on each of the five enemies is dealt at the start." },
  // ------------------------------------------------------------------------------------------- read, not played as written
  { id: "reader-input", on: "synthetic", who: "Choir Lead", place: "off", has: "will not enter her turn", part: true, see: "hit|helper|Summer Chorus",
    with: null, without: [[[97.2222, 131.9444, 166.6667, 201.3889, 236.1111], each(308)], [[270.8333, 305.5556, 340.2778, 375], each(338.8)]],
    why: "With the clause the page says its memosprite only acts while a state lasts that no fight keeps, so Summer Chorus is fielded and takes no turn: no hit of its own. Without the clause the readers find no such condition and it acts: summoned with the owner's first turn (62.5, at 160% SPD), at 180% of her SPD it acts every 100 / (1.6 x 1.8) = 34.7222, from 97.2222 on. Each action deals 200% of its Max HP, which is 70% of her 100,000, to each of five enemies: by the ASSUMED sizing of a Max HP amount (2.2 times the same share of ATK) 2 x 2.2 x 100 x 0.7 = 308. From its sixth action the enemies are Weakness Broken by its hits and take 10% more: 338.8. What the clause itself says, the wait for the state to end, is NOT PLAYED; the record says only that the readers take the summon's turns from it." },
  { id: "reader-input", on: "snapshot", who: "March 7th (The Hunt)", place: "off", has: "3 time(s) initially", part: true, board: E, see: "hit|turn|March 7th (The Hunt)",
    with: [[every(62.5, 375), [...rep(3, "Foe 1", 120), ...rep(3, "Foe 1", 200)]]], without: [[every(62.5, 375), [["Foe 1", 120], ["Foe 1", 200]]]],
    why: "With the clause every amount the row lists is dealt three times a turn: on this board (her ordinary hit is 100 and she acts every 62.5, six turns) three hits of 120 and three of 200 on the first enemy. Without the clause one of each. The record claims only that: the count is read; what else the clause says is NOT PLAYED." },
  { id: "reader-input", on: "snapshot", who: "Black Swan", place: "off", has: "After using Skill", part: true, board: { ...E, foes: "attack", energy: 1000, guardUlt: 350 }, see: "hit|follow-up|Black Swan",
    with: null, without: [[300, each(326.4)]],
    why: "With the clause the row's Follow-Up ATK is tied to her Skill and the readers make no Follow-Up ATK of the amounts that follow it: none is launched. Without it the same amounts are read as a Follow-Up ATK of the page: one launch at 300 on each of five enemies. So the clause is read as a condition that keeps the amounts from being played; the record says so, and claims nothing of what the clause describes." },
  { id: "reader-input", on: "snapshot", who: "Aventurine", place: "on", has: "Unnerved", part: true, board: E, see: "hit|ultimate|Aventurine",
    with: [[300, [["Foe 1", 480]]]], without: [[300, [["Foe 3", 480]]]],
    why: "With the clause the Ultimate's hit goes to the first enemy; without it to the one a draw of 0.5 picks among five (the third). The amount, 480 at 300, is the same: the clause decides how the target is read and nothing else of it is played." },
  { id: "reader-input", on: "snapshot", who: "Cyrene", place: "on", has: "boss transitions phases", part: true, board: E, see: "hit|entry|Cyrene",
    with: [[0, [["Foe 1", 17.6], ["Foe 1", 66], ["Foe 2", 17.6], ["Foe 2", 66], ["Foe 3", 17.6], ["Foe 3", 66], ["Foe 4", 17.6], ["Foe 4", 66], ["Foe 5", 17.6], ["Foe 5", 66]]]], without: null,
    why: "With the clause the row is read as hits when the fight starts: two amounts on each of the five enemies at moment 0. Without it the row gives no such hits. The record claims only that the readers take the hits at the start from the clause." },
  { id: "reader-input", on: "snapshot", who: DAN, place: "on", has: "After consuming more than 3", part: true, board: E, see: `hit|turn|${DAN}`,
    with: [[TURNS, [["Foe 1", 250], ["Foe 2", 90], ["Foe 3", 90], ["Foe 4", 90], ["Foe 5", 90]]]], without: [[TURNS, [["Foe 1", 275], ["Foe 2", 90], ["Foe 3", 90], ["Foe 4", 90], ["Foe 5", 90]]]],
    why: "With the clause the main target takes the listed 250 a turn; without it the readers take the next amount of the row for the main target, 275. The four other enemies take 90 either way. The clause decides which amount is read; its own condition (Skill Points consumed) is NOT PLAYED." },
  // ------------------------------------------------------------------------------------------- Elation: the claims only real pages carry
  { id: "banger-action", on: "snapshot", who: "Pearl", place: "off", has: "Gains 15 points", swap: ["Gains 15", "Gains 30"], table: true, board: { ...E, limit: 200 }, see: "hit|elation|Pearl",
    with: [[62.5, [["Foe 1", 19.6364]]], [125, [["Foe 1", 22.3448]]], [187.5, [["Foe 1", 22.5155]]]], without: [[62.5, [["Foe 1", 19.6364]]], [125, [["Foe 1", 22.3448]]], [187.5, [["Foe 1", 22.5155]]]],
    why: "The fight gives Pearl the table's 15 Certified Banger with each turn move (up to the table's 50), and the page's 15 is claimed because it is the same number. Her three Certified Banger hits count 20 + 15 = 35, then 50 (the limit), then 51 with the 1 an Aha Instant gave: 20% of the formula above at those points. With 30 on the page the fight is unchanged and the record drops the claim." },
  { id: "elation-banger-energy", on: "snapshot", who: "Evanescia", place: "on", has: "equal amount of Energy", board: { ...E, energy: 220 }, see: "ultimate||Evanescia",
    with: [[100, [["", 0]]]], without: [[200, [["", 0]]]],
    edge: { board: { ...E, energy: 219 }, both: [[200, [["", 0]]]] },
    why: "Her Ultimate costs 480 (the hits of the cast count that much, the page's Max Energy). She starts with half of it and the board's 220: 460. With the sentence the 20 Certified Banger every Elation character starts with become as much Energy: 480, and her first turn (100) opens with the Ultimate. Without it she has 460, gains the generic 30 with that turn and casts at 200. With 219 on the board she has 479 with the sentence, one short: both fights cast at 200, the edge of the condition." },
  { id: "elation-banger-cap", on: "snapshot", who: "Evanescia", place: "on", has: "cannot exceed 100 points", swap: ["100 points", "10 points"], board: { ...E, energy: 220 }, see: "ultimate||Evanescia",
    with: [[100, [["", 0]]]], without: [[200, [["", 0]]]],
    why: "The same board: 460 Energy and 20 Certified Banger at the start, 480 needed. With the page's limit of 100 all 20 become Energy and the Ultimate opens the first turn (100). With 10 in place of 100 on the page only 10 do: 470, and the Ultimate comes at 200." },
  { id: "elation-skill-aha", on: "snapshot", who: "Evanescia", place: "off", has: "100% of Aha's", board: { ...E, bond: 0.5, limit: 200 }, see: "hit|elation|Evanescia",
    with: [[62.5, [["Foe 1", 16.6154]]], [[89.2857, 178.5714], each(56.5463)], [125, [["Foe 1", 25.6977]]], [187.5, [["Foe 1", 29.8947]]], [200, each(16.2841)]], without: [[62.5, [["Foe 1", 16.6154]]], [[89.2857, 178.5714], each(37.6976)], [125, [["Foe 1", 25.6977]]], [187.5, [["Foe 1", 29.8947]]], [200, each(16.2841)]],
    why: "The Bond's Aha has 50% DMG Amplification on this board. Her Elation Skill in the two Aha Instants (89.2857 and 178.5714) counts the 6 Punchline of the Instant: 140% to all enemies, 37.6976 each without the sentence and 1.5 times that, 56.5463, with it. Her other Elation hits are the same in both fights: the Skill's 20% at 20, 71 and 102 Certified Banger and the Follow-Up ATK's 30% to all enemies at 81." },
];

// --------------------------------------------------------------------------------------------- the record, read

type Part = Sentence["effects"][number];
const RECORDS = new WeakMap<CwPack, Map<number, ReturnType<typeof coverageOf>>>();
function record(pack: CwPack, stars: number) {
  const of = RECORDS.get(pack) ?? new Map<number, ReturnType<typeof coverageOf>>();
  RECORDS.set(pack, of);
  if (!of.has(stars)) of.set(stars, coverageOf(pack, stars));
  return of.get(stars)!;
}
function sentenceOf(w: Pick<Witness, "id" | "who" | "place" | "has" | "board">, pack: CwPack): Sentence {
  const found = record(pack, w.board?.stars ?? 1).sentences.filter((s) => s.owner === w.who && s.place === w.place && s.text.includes(w.has) && s.effects.some((e) => e.claimId === w.id));
  if (found.length !== 1) throw new Error(`${w.id}: ${found.length} sentences of ${w.who} (${w.place}) hold "${w.has}" with this claim; a witness names exactly one`);
  return found[0];
}

/**
 * One claim id can stand for several behaviours, and each needs its own witness (Task B's second review: 151 kit
 * approximations with 34 reasons stood behind one Counter, 95 compiled damage clauses behind one Skill). A variant is:
 * - for a kit approximation, what the part reaches the fight through: a piece of the profile ("heal", "advance"…) or
 *   a stat every fighter of an assembled squad is given ("stat:dmg"…). The table below says which, part by part, and
 *   "every part of a kit approximation reaches the fight through its channel" holds it to that on every page;
 * - for "reader-input", what the readers take from the clause;
 * - for compiled damage, the kind of row the clause stands in (a Basic ATK, a Skill, an Ultimate, a Talent…);
 * - for every other claim, the claim id.
 */
const KIT_CHANNEL: Record<string, string> = {
  "heals the squad": "heal", "shields the squad": "shield", "Energy for allies": "energyGive", "Energy for the squad": "energyGive",
  "action advance for an ally": "advance", "an ally acts sooner": "advance", "an ally gets an extra turn": "advance",
  "breaks Toughness faster": "breaker", "stacks build up": "ramp", "spends own HP for DMG": "hpCost", "draws attacks": "taunt", "hits all enemies": "aoe", DoT: "dot", "Follow-Up ATK": "followUp", Counter: "counter",
  "squad DMG": "stat:dmg", "squad ATK": "stat:dmg", "squad CRIT DMG": "stat:dmg", "squad RES PEN": "stat:dmg", "enemy vulnerability": "stat:dmg", "more DMG on debuffed enemies": "stat:dmg",
  "a designated ally's Combo Rate": "stat:dmg", "Blade Quenching on the best-equipped member": "stat:dmg", "releases recorded squad DMG": "stat:dmg",
  "dispels debuffs": "stat:mit", "squad DMG reduction": "stat:mit", "protects the squad / disables enemies": "stat:mit",
  "squad Lucky Strike Rate": "stat:lucky", "squad Lucky Strike DMG": "stat:luckyDmg", "squad SPD Amplification": "stat:spd", "a designated ally's SPD": "stat:spd", "squad Max HP": "stat:maxHp",
};
const ALSO_KIT = " Also: ASSUMED kit approximation · ";
const partsOf = (reason: string): string[] => (/ASSUMED kit approximation · ([^.]*?)(?:, from the amount|\.|$)/.exec(reason)?.[1] ?? "").split("; ").map((p) => p.replace(/^fights as: /, ""));
const channelOf = (part: string) => KIT_CHANNEL[part] ?? `a part with no channel: "${part}"`;
function rowKind(pack: CwPack, s: Sentence): string {
  const types = (pack.info?.[s.owner]?.abilities ?? []).flatMap((g) => g.list).find((a) => a.name === s.ability && a.effect.includes(s.text))?.types.join(" ") ?? "";
  return /Memosprite/i.test(types) ? "Memosprite" : /Elation Skill/i.test(types) ? "Elation Skill" : /Ultimate/i.test(types) ? "Ultimate" : /Talent/i.test(types) ? "Talent" : /Skill/i.test(types) ? "Skill" : /Basic ATK/i.test(types) ? "Basic ATK" : types || "no type";
}
function variantsOf(pack: CwPack, s: Sentence, e: Part): string[] {
  if (e.claimId === "kit-approximation") return partsOf(e.reason).map((p) => `kit-approximation|${channelOf(p)}`);
  // A clause with another claim that the kit reader also makes a piece of the profile of says so, and carries that variant too.
  const too = e.claimId && e.reason.includes(ALSO_KIT) ? partsOf(e.reason.slice(e.reason.indexOf(ALSO_KIT))).map((p) => `kit-approximation|${channelOf(p)}`) : [];
  if (e.claimId === "reader-input") return [`reader-input|${/readers take (.*?) from this clause/.exec(e.reason)?.[1] ?? ""}`, ...too];
  if (e.claimId === "compiled-damage") return [`compiled-damage|${rowKind(pack, s)}`, ...too];
  return e.claimId ? [e.claimId, ...too] : [];
}
/** Every variant the records of the named packs claim, with one place it stands. */
function claimed(names: PackName[]): Map<string, string> {
  const all = new Map<string, string>();
  for (const name of names) {
    const pack = PACKS[name];
    if (!pack) continue;
    for (const stars of STARS) for (const s of record(pack, stars).sentences) for (const e of s.effects) for (const v of variantsOf(pack, s, e)) if (!all.has(v)) all.set(v, `${name}: ${s.owner} (${s.place}), ${s.ability}`);
  }
  return all;
}
/** The variant a witness shows: the one its sentence carries under its claim id, or the one it names when the sentence carries several. */
function witnessed(w: Pick<Witness, "id" | "who" | "place" | "has" | "board" | "variant">, pack: CwPack): string {
  const s = sentenceOf(w, pack);
  const carried = [...new Set(s.effects.filter((e) => e.claimId === w.id).flatMap((e) => variantsOf(pack, s, e)))].filter((v) => v.split("|")[0] === w.id);
  if (w.variant) { if (!carried.includes(w.variant)) throw new Error(`${w.who}: the sentence carries ${carried.join(", ")}, not ${w.variant}`); return w.variant; }
  if (carried.length !== 1) throw new Error(`${w.id} · ${w.who}: the sentence carries ${carried.join(", ")}; the witness must name the one it shows`);
  return carried[0];
}

// --------------------------------------------------------------------------------------------- the roster-wide checks

/** Values only: a profile also keeps words beside them (the sentence a value was read from, a note), which no fight reads. */
const values = (v: unknown) => JSON.stringify(v, (_, x: unknown) => (typeof x === "string" && x.length > 24 ? undefined : x)) ?? "";
/** A fight as compared here: every event, and what every unit ends with (its numbers; a unit also carries a note in words, which is no behaviour). */
const events = (pack: CwPack, who: string, place: "on" | "off", info: CwCharInfo, board: Board) => { const out = play(pack, who, place, info, board); return JSON.stringify(out.events) + values(out.units); };
const fought = (pack: CwPack, who: string, place: "on" | "off", info: CwCharInfo) => { const { out } = assembled(pack, who, place, info); return JSON.stringify(out.events) + values(out.units); };
/** The boards a clause with no claim is tried on: enemies that never act and enemies that attack, the usual Energy and the Ultimate ready, the owner alone under attack. And the fight a run assembles. */
const QUIET: Board[] = [{}, { foes: "attack" }, { energy: 1000 }, { foes: "attack", energy: 1000, guardUlt: 350 }, { foes: "attack", alone: true }];
/** More boards for a claim to show itself on: a killing blow, equipment, an Ultimate for Guard to reach, a DoT of Guard's, a long fight under attack, Weakness Break. */
const SHOWN: Board[] = (() => {
  const all: Board[] = [...QUIET, { foes: "lethal" }, { items: 3, guardItems: 3 }, { guardUlt: 0 }, { guardUlt: 0, foes: "attack" }, { guardDot: true }, { foes: "attack", alone: true, energy: 1000, limit: 800 }, { brk: true }, { energy: 0 },
    // Guard casts an Ultimate on every turn of his: beside an owner who starts without Energy (a count of answers can run
    // out before their own Ultimate), and beside one a few Energy short of the Ultimate (a small gain then moves it).
    { guardUlt: 350, energy: 0 }, ...[94, 88, 76, 64, 58].map((energy): Board => ({ guardUlt: 350, energy })),
    // Long fights: a Follow-Up ATK that waits for eight attacks of the squad is launched once in 800 Action Value.
    { limit: 800 }, { limit: 800, guardUlt: 350 }, { limit: 1600, energy: 0 }];
  // And every board a witness above was given (at 1 star): what one page's claim needs to show, another page's may too.
  for (const w of WITNESSES) for (const b of [w.board, w.edge?.board]) if (b && !b.stars && !all.some((x) => JSON.stringify(x) === JSON.stringify(b))) all.push(b);
  return all;
})();
/** The boards a page can stand on: one that puts a second character beside the owner needs that character in the pack. */
const boardsFor = (pack: CwPack, who: string) => SHOWN.map((b, i) => [b, i] as const).filter(([b]) => !b.beside || (b.beside[0] !== who && !!pack.info?.[b.beside[0]]));
const forPack = (name: PackName, board: Board): Board => (name === "elation" || name === "snapshot" ? { ...board, elation: true } : board);
/** The page with some clauses of some sentences taken off it, or with every number in them multiplied (doubled; or a tenth, for a limit that only shows when it is low). */
function cutting(info: CwCharInfo, cuts: Map<string, string[]>, times = 0): CwCharInfo {
  const doubled = times !== 0;
  const twice = (clause: string) => clause.replace(/\d[\d,]*(?:\.\d+)?/g, (n) => String(Math.round(Number(n.replace(/,/g, "")) * times * 1e6) / 1e6));
  return { ...info, abilities: (info.abilities ?? []).map((g) => ({ ...g, list: g.list.map((a) => {
    let effect = a.effect;
    for (const [text, clauses] of cuts) if (effect.includes(text)) effect = effect.replace(text, clauses.reduce((rest, c) => rest.replace(c, doubled ? twice(c) : ""), text));
    return effect === a.effect ? a : { ...a, effect: effect.replace(/ {2,}/g, " ").replace(/ ?\n ?/g, "\n").trim() };
  }) })) };
}
/** A fighter's stat in an assembled fight, by channel. */
const statOf = (f: FighterIn, channel: string): number => channel === "dmg" ? f.initial?.dmg ?? 0 : channel === "mit" ? f.mit : channel === "lucky" ? f.lucky : channel === "luckyDmg" ? f.luckyDmg : channel === "spd" ? f.spd : f.maxHp;

/**
 * A clause the record gives no claim. Taken off its page, it must change no fight on the boards above or in the fight a
 * run assembles: event for event, and in what every unit ends with. A clause marked `reads` is the exception the record
 * itself names (a usage note, an amount whose presence decides which stand-in is used): it has no claim, and the page
 * must indeed be read differently without it.
 */
function unclaimed(name: PackName, pack: CwPack) {
  const loud: string[] = [], unread: string[] = [], marked: string[] = [];
  const base = new Map<string, string>();
  const once = (key: string, make: () => string) => { if (!base.has(key)) base.set(key, make()); return base.get(key)!; };
  for (const s of record(pack, 1).sentences) {
    const info = pack.info?.[s.owner];
    if (!info) continue;
    for (const e of s.effects) {
      if (e.claimId) continue;
      const at = `${s.owner} (${s.place}) · ${s.ability} · ${e.id}`;
      const cut = cutting(info, new Map([[s.text, [e.clause]]]));
      const changes = () => QUIET.some((b, i) => once(`${s.owner}|${s.place}|${i}`, () => events(pack, s.owner, s.place, info, forPack(name, b))) !== events(pack, s.owner, s.place, cut, forPack(name, b)))
        || once(`${s.owner}|${s.place}|run`, () => fought(pack, s.owner, s.place, info)) !== fought(pack, s.owner, s.place, cut);
      if (e.reads === undefined) { if (changes()) loud.push(at); continue; }
      marked.push(`${at} · ${e.reads}`);
      const typical = typicalMoves(pack);
      const read = (page: CwCharInfo) => values([profileOf(page, s.owner, 1, s.place, s.cost, typical), assembled(pack, s.owner, s.place, page).input.allies.map((f) => [f.hit, f.spd, f.mit, f.lucky, f.luckyDmg, f.maxHp, f.initial])]);
      if (read(info) === read(cut)) unread.push(at);
    }
  }
  return { loud, unread, marked };
}

type Group = { owner: string; place: "on" | "off"; cost: number; variant: string; cuts: Map<string, string[]> };
/**
 * Whether a claim other than a kit approximation shows on a page: a fight on the boards above or the assembled one
 * changes when its clauses are taken off, or their numbers doubled or cut to a tenth, or it is a claim for a built-in
 * table and doubling the page's number makes the record drop it.
 */
function shows(name: PackName, pack: CwPack, g: Group, base: Map<string, string>): boolean {
  const once = (key: string, make: () => string) => { if (!base.has(key)) base.set(key, make()); return base.get(key)!; };
  const info = pack.info![g.owner], id = g.variant.split("|")[0];
  const differs = (page: CwCharInfo) => boardsFor(pack, g.owner).some(([b, i]) => once(`${g.owner}|${g.place}|${i}`, () => events(pack, g.owner, g.place, info, forPack(name, b))) !== events(pack, g.owner, g.place, page, forPack(name, b)))
    || once(`${g.owner}|${g.place}|run`, () => fought(pack, g.owner, g.place, info)) !== fought(pack, g.owner, g.place, page);
  if (differs(cutting(info, g.cuts))) return true;
  const doubled = cutting(info, g.cuts, 2);
  if (differs(doubled) || differs(cutting(info, g.cuts, 0.1))) return true;
  const claims = (of: CwPack) => record(of, 1).sentences.filter((s) => s.owner === g.owner && s.place === g.place).flatMap((s) => s.effects).filter((e) => e.claimId === id).length;
  return claims({ ...pack, info: { ...pack.info, [g.owner]: doubled } }) < claims(pack);
}

/**
 * A claim, the other way round. For every page and position, the clauses that carry one variant are taken off together
 * (several sentences of a page can stand behind one piece of the profile). Then:
 * - a kit approximation must lose its channel: the piece of the profile is gone or different, or the stat is lower for
 *   a fighter of the assembled squad and higher for none;
 * - any other claim must show (`shows` above), on its page or on the fuller page of the same character in another pack.
 * What does neither is returned by variant.
 */
function inert(name: PackName, pack: CwPack) {
  const groups = new Map<string, Group>();
  for (const s of record(pack, 1).sentences) for (const e of s.effects) for (const variant of variantsOf(pack, s, e)) {
    if (!pack.info?.[s.owner]) continue;
    const key = `${s.owner} (${s.place}) · ${variant}`;
    const g = groups.get(key) ?? { owner: s.owner, place: s.place, cost: s.cost, variant, cuts: new Map<string, string[]>() };
    g.cuts.set(s.text, [...(g.cuts.get(s.text) ?? []), e.clause]);
    groups.set(key, g);
  }
  const found: string[] = [], joint: string[] = [], elsewhere: string[] = [];
  const base = new Map<string, string>();
  const typical = typicalMoves(pack);
  for (const [key, g] of groups) {
    const info = pack.info![g.owner];
    const cut = cutting(info, g.cuts);
    const [id, channel] = g.variant.split("|");
    if (id === "kit-approximation" && channel.startsWith("stat:")) {
      const stats = (page: CwCharInfo) => assembled(pack, g.owner, g.place, page).input.allies.map((f) => statOf(f, channel.slice(5)));
      const now = stats(info), then = stats(cut);
      if (!(now.some((x, i) => x > then[i] + 1e-12) && now.every((x, i) => x >= then[i] - 1e-12))) found.push(key);
      continue;
    }
    if (id === "kit-approximation") {
      // The piece must be in the profile the fight uses. Where several sentences each suffice for it (a healer's rows),
      // taking this variant's clauses off leaves it standing: it is then held jointly, and counted as such.
      const piece = (page: CwCharInfo) => values((profileOf(page, g.owner, 1, g.place, g.cost, typical) as Record<string, unknown>)[channel]);
      if (piece(info) === "") found.push(key);
      else if (piece(info) === piece(cut)) joint.push(key);
      continue;
    }
    if (shows(name, pack, g, base)) continue;
    // A fixture page can be a part of a page another pack holds in full (the offline roster's Trailblazer has no Elation
    // Skill row, so nothing ever gives them the Certified Banger their gated sentence waits for). The claim then has to
    // show where the same sentences stand on the fuller page; a claim that shows on no page is found.
    const texts = [...g.cuts.keys()];
    const fuller = (Object.entries(PACKS) as [PackName, CwPack][]).filter(([other, p]) => other !== name && !!p.info?.[g.owner]
      && texts.every((text) => record(p, 1).sentences.some((s) => s.owner === g.owner && s.place === g.place && s.text === text && s.effects.some((e) => variantsOf(p, s, e).includes(g.variant)))));
    if (fuller.some(([other, p]) => shows(other, p, g, new Map()))) { elsewhere.push(key); continue; }
    found.push(key);
  }
  return { found, joint, elsewhere, groups: groups.size };
}

// --------------------------------------------------------------------------------------------- squad stats

/**
 * A kit approximation that is a stat for the squad does not show in a fight played from the profile: fight/squad.ts
 * adds it for every fighter when a run assembles the fight. Its witness is that fight's input and the fight itself:
 * who is given the stat (every fighter of the squad: the owner and the two characters beside them), how much (worked
 * out in `why` from the page's number and the simulator's ASSUMED weights, restated here), and that the fight with
 * the sentence is not the fight without it.
 */
interface SquadWitness {
  /** The claim (default: a kit approximation, of the stat named in `channel`). */
  id?: string; variant?: string;
  on: PackName; who: string; place: "on" | "off"; has: string;
  /** The control takes off only the clause that carries the claim. */
  part?: true;
  /**
   * The stat, and what the sentence adds to it for each fighter. "dealt" is no stat a fighter keeps: the run multiplies
   * each fighter's ordinary hit by 1 + the squad's share of extra DMG, so it is read off the hit, as `times`: the
   * factor with the sentence and the factor in the control.
   */
  channel: "dmg" | "mit" | "lucky" | "luckyDmg" | "spd" | "maxHp" | "dealt"; gives?: number; times?: [number, number];
  /** Every draw of the fight that is compared (default: the fixed sequence). */
  draw?: number;
  why: string;
}
const SQUAD: SquadWitness[] = [
  { on: "kit", who: "Bannerman", place: "off", has: "DMG dealt by the ally squad", channel: "dmg", gives: 0.21, why: "DMG dealt by the squad, 35% at 1★, counted at the simulator's ASSUMED uptime of 60%: 0.35 × 0.6 = 0.21 DMG Amplification for each of the three fighters of the squad." },
  { on: "kit", who: "Shieldwall", place: "off", has: "DMG taken is reduced", channel: "mit", gives: 0.09, why: "DMG taken reduced by 15% at 1★, at the ASSUMED uptime of 60%: 0.15 × 0.6 = 0.09 mitigation for each fighter. Enemy hits in the fight are smaller by it." },
  { on: "kit", who: "Gambler", place: "off", has: "Lucky Strike Rate", channel: "lucky", gives: 0.072, draw: 0.1, why: "12% Lucky Strike Rate at 1★, at the ASSUMED uptime of 60%: 0.072 for each fighter, on top of the 0.05 everyone has. With every draw at 0.1 a hit is a Lucky Strike with the sentence (0.1 < 0.122) and not without it." },
  { on: "kit", who: "Highroller", place: "off", has: "Lucky Strike DMG", channel: "luckyDmg", gives: 0.15, draw: 0.01, why: "25% Lucky Strike DMG at 1★, at the ASSUMED uptime of 60%: 0.15 for each fighter. With every draw at 0.01 every hit is a Lucky Strike in both fights, and it is the larger with the sentence." },
  { on: "kit", who: "Drummer", place: "off", has: "SPD Amplification", channel: "spd", gives: 0.09, why: "15% SPD Amplification at 1★, at the ASSUMED uptime of 60%: 0.09 for each fighter, whose turns then come sooner." },
  { on: "kit", who: "Matriarch", place: "off", has: "Max HP", channel: "maxHp", gives: 240, why: "Max HP of the squad, 20% at 1★, with no uptime taken off: a 2-cost fighter's ASSUMED 800 + 200 × 2 = 1,200 becomes 1,440, 240 more for each of the three (all 2-cost)." },
  // True DMG as a share of every hit of the squad (a Zone, a mark): ASSUMED to be up 75% of the fight, and added to every fighter's ordinary hit.
  { id: "true-share", on: "snapshot", who: "Cyrene", place: "on", has: "While the Zone is active", channel: "dealt", times: [1.18, 1], why: "The page's 24% of the original DMG at 1★, ASSUMED up 75% of the fight: 0.24 × 0.75 = 0.18 more on every hit of the squad. Each of the three fighters' ordinary hit is 1.18 times what it is without the sentence." },
  { id: "true-share", on: "snapshot", who: "Huohuo", place: "off", has: "each stack of", channel: "dealt", times: [1.12, 1], why: "The page's 8% of the original DMG per stack at 1★, for the ASSUMED average of 2 stacks (half-way between 1 and the 3 the page allows), ASSUMED up 75% of the fight: 0.08 × 2 × 0.75 = 0.12 more on every hit of the squad. Without the sentence there is no share: 1." },
  { id: "reader-input", variant: "reader-input|the squad's \"dealt\" stat", on: "snapshot", who: "Huohuo", place: "off", has: "highest current HP", part: true, channel: "dealt", times: [1.12, 1.06], why: "The clause is where the page says how far the stacks go (3). With it the share stands on the ASSUMED average of 2 stacks: 0.08 × 2 × 0.75 = 0.12. Without it the readers find no limit and count 1 stack: 0.08 × 1 × 0.75 = 0.06. Every fighter's ordinary hit is 1.12 / 1.06 of what it is without the clause; who gets a stack and for how long, which is what the clause says, is NOT PLAYED." },
];
const asWitness = (w: SquadWitness) => ({ id: w.id ?? "kit-approximation", who: w.who, place: w.place, has: w.has, on: w.on, variant: w.id ? w.variant : `kit-approximation|stat:${w.channel}`, board: undefined });

// --------------------------------------------------------------------------------------------- the tests

/** With CW_CLAIMS_PRINT: what every witness and its control showed, written with the print-out below. */
const DUMP: string[] = [];
const EVERY: PackName[] = [...OFFLINE, "snapshot"];

describe("Currency Wars stage 2: every claim of the coverage record has a behavioural witness", () => {
  it("every variant of every claim has a witness that runs, and no witness is for a claim nobody makes", () => {
    // What can run now: offline, the witnesses on the offline pages; with CW_PACK, all of them.
    const shown = new Set<string>();
    for (const w of [...WITNESSES, ...SQUAD.map(asWitness)]) { const pack = PACKS[w.on]; if (pack) shown.add(witnessed(w, pack)); }
    // Missing: a variant a record claims that no fight here plays. Nothing is exempt.
    expect([...claimed(EVERY)].filter(([variant]) => !shown.has(variant)).map(([variant, where]) => `${variant} (${where})`)).toEqual([]);
    // Orphaned: `witnessed` throws for a witness whose sentence no longer carries its claim, so reaching here means none is.
    // A part of a kit approximation the table above does not place would be a variant of its own, with no witness.
    expect([...claimed(EVERY).keys()].filter((v) => /no channel/.test(v))).toEqual([]);
    for (const w of [...WITNESSES, ...SQUAD]) expect(w.why.length, w.who).toBeGreaterThan(40);
  });

  it("nothing is called played or partly played without a claim id, and nothing NOT PLAYED carries one", () => {
    for (const name of EVERY) {
      const pack = PACKS[name];
      if (!pack) continue;
      for (const stars of STARS) for (const s of record(pack, stars).sentences) for (const e of s.effects) {
        const at = `${name} ${stars}★ ${s.owner} (${s.place}) ${s.ability}`;
        if (e.status === "played" || e.status === "partial") { expect(e.claimId, at).toMatch(/^[a-z][a-z0-9-]+$/); expect(e.reads, at).toBeUndefined(); }
        else expect(e.claimId, at).toBeUndefined();
        expect(e.reason.length, at).toBeGreaterThan(10);
      }
    }
  });

  it("every Elation amount a witness expects is the restated formula at a stated share and count of points", () => {
    const rows = new Map(ELATION_AMOUNTS.map((r) => [r[0], r]));
    expect(rows.size, "an amount is worked out once").toBe(ELATION_AMOUNTS.length);
    for (const [amount, pct, p, o] of ELATION_AMOUNTS) { expect(Number.isInteger(p) && p >= 0, `${amount}: points are counted whole`).toBe(true); expect(r4(elationHit(pct, p, o)), `${amount} = ${pct}% at ${p} points`).toBe(amount); }
    const used = new Set<number>();
    for (const w of WITNESSES) {
      if (!w.see.startsWith("hit|elation|")) continue;
      for (const seen of [w.with, w.without, w.edge?.both ?? null]) for (const [, , amount] of listed(seen) ?? []) { expect(rows.has(amount), `${w.id} · ${w.who}: ${amount} is not worked out`).toBe(true); used.add(amount); }
    }
    expect(ELATION_AMOUNTS.map((r) => r[0]).filter((a) => !used.has(a)), "a row no witness expects").toEqual([]);
  });

  for (const w of WITNESSES) {
    it.skipIf(w.on === "snapshot" && !SNAPSHOT)(`${w.id}: ${w.who} (${w.place === "on" ? "On-Field" : "Off-Field"}, ${w.on})`, () => {
      const pack = PACKS[w.on]!;
      const sentence = sentenceOf(w, pack);
      const info = pack.info![w.who];
      const out = play(pack, w.who, w.place, info, w.board);
      const clause = sentence.effects.find((e) => e.claimId === w.id && (!w.variant || variantsOf(pack, sentence, e).includes(w.variant)))!.clause;
      const edited = w.part ? edit(info, sentence.text, [clause, ""]) : edit(info, sentence.text, w.swap);
      const seen = digest(out)[w.see] ?? null;
      const played = play(pack, w.who, w.place, edited, w.board);
      const control = digest(played)[w.see] ?? null;
      DUMP.push(`${w.id} · ${w.who} (${w.place}) · ${w.see}
    with: ${rowsOf(seen)}, without: ${rowsOf(control)},`);
      if (process.env.CW_CLAIMS_PRINT) DUMP.push(...out.events.filter((e) => ["punchline", "banger", "aha", "ultimate", "summon", "dismiss"].includes(e.kind) || (e.kind === "hit" && /elation/.test(e.effect ?? ""))).slice(0, 60).map((e) => `      ${r4(e.t)} ${e.kind} ${e.amount === undefined ? "" : r4(e.amount)} ${e.text ?? ""}`));
      if (process.env.CW_CLAIMS_PRINT) DUMP.push(...Object.entries(digest(out)).filter(([k]) => /\|break\||^heal\|/.test(k)).map(([k, v]) => `      ${k}: ${rowsOf(v).slice(0, 400)}`));
      if (process.env.CW_CLAIMS_PRINT) DUMP.push(...played.events.filter((e) => e.kind === "hit" && /elation/.test(e.effect ?? "")).slice(0, 80).map((e) => `      control ${r4(e.t)} ${e.kind} ${e.amount === undefined ? "" : r4(e.amount)} ${e.text ?? ""}`));
      // Event by event: each moment, each recipient, each amount.
      expect({ with: seen, without: control }, w.why).toEqual({ with: listed(w.with), without: listed(w.without) });
      w.also?.(out);
      if (w.see.startsWith("hit|elation|")) {
        // Where the raw hit says how much Certified Banger it counted, that is the count its amount was worked out with.
        const rows = new Map(ELATION_AMOUNTS.map((r) => [r[0], r[2]]));
        const actor = out.units.find((u) => u.name === w.see.split("|")[2])?.id;
        for (const e of out.events) {
          const said = e.kind === "hit" && e.from === actor ? /\((\d+) Certified Banger counted\)/.exec(e.text ?? "") : null;
          if (said && rows.has(r4(e.amount ?? 0))) expect(rows.get(r4(e.amount ?? 0)), `${e.text}`).toBe(Number(said[1]));
        }
      }
      if (w.edge) {
        // Just short of the condition, the sentence must make no difference: both fights show the same, written, events.
        const at = (page: CwCharInfo) => digest(play(pack, w.who, w.place, page, w.edge!.board))[w.see] ?? null;
        expect({ with: at(info), without: at(edited) }, "at the edge of the condition").toEqual({ with: listed(w.edge.both), without: listed(w.edge.both) });
      }
      if (w.table) {
        // The fight is the table's: the page's number changes nothing in it, and the record stops claiming the sentence.
        expect(w.with).toEqual(w.without);
        const claims = (of: CwPack) => record(of, w.board?.stars ?? 1).sentences.filter((s) => s.owner === w.who && s.place === w.place).flatMap((s) => s.effects.filter((e) => e.claimId === w.id)).length;
        expect(claims({ ...pack, info: { ...pack.info, [w.who]: edited } }), "the record must drop the claim when the page's number is not the table's").toBe(claims(pack) - 1);
      } else {
        // A control that shows the same thing witnesses nothing.
        expect(w.with, "the control must differ").not.toEqual(w.without);
      }
    });
  }

  for (const w of SQUAD) {
    it.skipIf(w.on === "snapshot" && !SNAPSHOT)(`${w.id ?? "kit-approximation"}, ${w.channel} for the squad: ${w.who} (${w.place === "on" ? "On-Field" : "Off-Field"}, ${w.on})`, () => {
      const pack = PACKS[w.on]!;
      const as = asWitness(w);
      const sentence = sentenceOf(as, pack);
      const info = pack.info![w.who];
      const clause = sentence.effects.find((e) => e.claimId === as.id && (!as.variant || variantsOf(pack, sentence, e).includes(as.variant)))!.clause;
      const now = assembled(pack, w.who, w.place, info, w.draw), then = assembled(pack, w.who, w.place, w.part ? edit(info, sentence.text, [clause, ""]) : edit(info, sentence.text), w.draw);
      // Recipient and amount: every fighter of the squad, the owner included, is given the same.
      expect(now.input.allies.map((f) => f.name)).toEqual(then.input.allies.map((f) => f.name));
      expect(now.input.allies.length).toBeGreaterThanOrEqual(3);
      if (w.times) now.input.allies.forEach((f, i) => expect(f.hit / then.input.allies[i].hit, `${f.name}: ${w.why}`).toBeCloseTo(w.times![0] / w.times![1], 9));
      else now.input.allies.forEach((f, i) => expect(statOf(f, w.channel) - statOf(then.input.allies[i], w.channel), `${f.name}: ${w.why}`).toBeCloseTo(w.gives!, 9));
      // And the fight is another fight.
      expect(JSON.stringify(now.out.events)).not.toBe(JSON.stringify(then.out.events));
    });
  }

  for (const name of EVERY) {
    it.skipIf(!PACKS[name])(`a clause the record does not claim changes no fight when it is taken off the page (${name})`, () => {
      const { loud, unread, marked } = unclaimed(name, PACKS[name]!);
      if (process.env.CW_CLAIMS_PRINT) writeFileSync(`${process.env.CW_CLAIMS_PRINT}.quiet-${name}.txt`, [`loud: ${loud.length}`, ...loud, `marked as read: ${marked.length}`, ...marked, `marked and not read: ${unread.length}`, ...unread].join("\n"), "utf8");
      // Unexplained: a clause with no claim and no mark that a fight depends on.
      expect(loud).toEqual([]);
      // A mark the page does not bear out.
      expect(unread).toEqual([]);
    }, 900_000);

    it.skipIf(!PACKS[name])(`every claim of every page shows in a fight or in what the fight is given (${name})`, () => {
      const { found, joint, elsewhere, groups } = inert(name, PACKS[name]!);
      if (process.env.CW_CLAIMS_PRINT) writeFileSync(`${process.env.CW_CLAIMS_PRINT}.inert-${name}.txt`, [`${groups} groups, ${found.length} not shown, ${joint.length} pieces held jointly, ${elsewhere.length} shown only on the fuller page of another pack`, ...found, "jointly:", ...joint, "on the fuller page:", ...elsewhere].join("\n"), "utf8");
      // Nothing is exempt: a claim that no board shows is a claim without behaviour.
      expect(found).toEqual([]);
    }, 900_000);
  }

  it.runIf(!!process.env.CW_CLAIMS_PRINT)("prints what chosen sentences change on the boards (CW_CLAIMS_PRINT, CW_CLAIMS_WHO, CW_CLAIMS_ONLY)", () => {
    const lines: string[] = [...DUMP, ""];
    const only = process.env.CW_CLAIMS_ONLY?.split(","), who = process.env.CW_CLAIMS_WHO?.split(",");
    const boards: Board[] = process.env.CW_CLAIMS_BOARDS ? JSON.parse(process.env.CW_CLAIMS_BOARDS) as Board[] : SHOWN;
    const count: Record<string, number> = {};
    for (const [name, pack] of Object.entries(PACKS) as [PackName, CwPack][]) for (const s of record(pack, boards[0].stars ?? 1).sentences) for (const e of s.effects) {
      if (!e.claimId || !pack.info?.[s.owner] || !(only || who) || (only && !only.includes(e.claimId)) || (who && !who.includes(s.owner))) continue;
      const v = variantsOf(pack, s, e).join(",");
      if ((count[v] ?? 0) >= 3 && !who) continue;
      count[v] = (count[v] ?? 0) + 1;
      lines.push(`## ${v} [${e.status}] ${name} · ${s.owner} (${s.place}) · ${s.ability}`, `   "${s.text}"`, `   :: ${e.reason}`);
      boards.forEach((board, i) => {
        const b = forPack(name, board);
        try {
          const a = digest(play(pack, s.owner, s.place, pack.info![s.owner], b)), c = digest(play(pack, s.owner, s.place, edit(pack.info![s.owner], s.text), b));
          const keys = [...new Set([...Object.keys(a), ...Object.keys(c)])].sort().filter((k) => JSON.stringify(a[k]) !== JSON.stringify(c[k]));
          if (keys.length) lines.push(`   board ${i} ${JSON.stringify(b)}: ${keys.length} differ`, ...keys.slice(0, 5).map((k) => `     ${k}\n        with: ${rowsOf(a[k] ?? null).slice(0, 700)}, without: ${rowsOf(c[k] ?? null).slice(0, 700)},`));
        } catch (err) { lines.push(`   board ${i}: ${(err as Error).message}`); }
      });
    }
    writeFileSync(process.env.CW_CLAIMS_PRINT!, lines.join("\n"), "utf8");
  }, 900_000);
});

describe("Currency Wars stage 2: a claim for the built-in Elation table is bound to the amount the fight plays", () => {
  const claimsOf = (page: CwCharInfo, stars: number) => coverageOf(packOf({ Pearl: page }), stars).sentences.flatMap((s) => s.effects.map((e) => e.claimId ?? e.status));
  it("the table's own amount is claimed, at each star", () => {
    for (const stars of STARS) expect(claimsOf(TABLE_PAGES["the table's amount"], stars), `${stars}★`).toEqual(["banger-hit"]);
  });
  it("a chance of the table's size, the amount under a chance or a condition, and another amount are not", () => {
    for (const [what, page] of Object.entries(TABLE_PAGES)) {
      if (what === "the table's amount") continue;
      for (const stars of STARS) expect(claimsOf(page, stars), `${what}, ${stars}★`).not.toContain("banger-hit");
    }
  });
  it("and the fight is the table's whatever such a page says: the unclaimed pages change no event of it", () => {
    // Pearl with Guard on the Elation board: the table's extra hit while she holds Certified Banger, 20% at 35 points.
    const hits = (page: CwCharInfo) => digest(play(packOf({ Pearl: page }), "Pearl", "off", page, { ...E, limit: 100 }))["hit|elation|Pearl"] ?? null;
    const table = hits(TABLE_PAGES["the table's amount"]);
    // The invented page has no speed of its own: she acts at 100. She holds 20 from the start and the table's 15 of that turn move.
    expect(table).toEqual(listed([[100, [["Foe 1", r4(elationHit(20, 35))]]]]));
    for (const [what, page] of Object.entries(TABLE_PAGES)) expect(hits(page), what).toEqual(table);
  });
});

describe("Currency Wars stage 2: what the parser recognises is not called simulated", () => {
  it("the Investments list labels the parser's status as reading, and says what that does not show", () => {
    // An investment's status in the record is the run parser's (run.ts effectCoverage), with no fight behind it.
    const source = readFileSync(fileURLToPath(new URL("../../components/currencywars/Investments.tsx", import.meta.url)), "utf8");
    expect(source).toMatch(/full: \{ label: "Read in full by the run parser"/);
    expect(source).toMatch(/partial: \{ label: "Partly read"/);
    expect(source).toMatch(/none: \{ label: "Not read"/);
    expect(source).toMatch(/does not show that every effect fires as written/);
    expect(source).not.toMatch(/label: "(Simulated|Partly simulated|Played|Fully simulated)"/);
    // The counts above each list, and the Data check's row, are the parser's too and say so.
    expect(source).toContain("read in full · ${c.partial} partly read · ${c.none} not read");
    expect(source).not.toMatch(/\} simulated ·|Run simulator:/);
    const check = readFileSync(fileURLToPath(new URL("../../components/currencywars/DataCheck.tsx", import.meta.url)), "utf8");
    expect(check).toContain("${n.full} read in full by the run parser · ${n.partly} partly read · ${n.none} not read");
    expect(check).not.toMatch(/fully simulated/);
    // The home page's announcement (latestUpdateComment, shown by WolfComment) and the Data check's notes say the same.
    const comments = readFileSync(fileURLToPath(new URL("../companion/comments.ts", import.meta.url)), "utf8");
    expect(comments).toContain("Even a full reading doesn’t prove every effect works in a fight.");
    const catalog = readFileSync(fileURLToPath(new URL("../currencywars/catalog.ts", import.meta.url)), "utf8");
    expect(catalog).toContain("The run parser ${reading} ${plan}. Unread: ");
    // No Currency Wars surface says a plan or a strategy is fully or partly simulated on the parser's word.
    for (const file of [comments, catalog, source, check]) expect(file).not.toMatch(/(?:fully|partly) simulated/i);
    // The record itself gives an investment no status of the sentence kind: only the parser's, under that name.
    for (const name of OFFLINE) for (const i of record(PACKS[name]!, 1).investments) {
      expect(Object.keys(i).sort().filter((k) => k !== "approximation")).toEqual(["id", "name", "parser", "rarity"]);
      expect(["full", "partial", "none"]).toContain(i.parser.status);
    }
  });
});

describe("Currency Wars stage 2: this audit is independent of what it audits", () => {
  it("imports no dispatcher, handler or compiler, and states its expectations as written values", () => {
    const source = readFileSync(fileURLToPath(import.meta.url), "utf8");
    const imports = [...source.matchAll(/^import [^;]*? from "([^"]+)";$/gm)].map((m) => m[1]);
    expect(imports.sort()).toEqual([
      "../../../scripts/cw-coverage-input", "../currencywars/coverage", "../currencywars/engine", "../currencywars/parse", "../currencywars/profiles", "../currencywars/run", "../currencywars/sim",
      "./fixtures/cw/packs", "./fixtures/cw/roster-stage2", "./fixtures/cw/scenarios-stage2", "node:fs", "node:url", "vitest",
    ]);
    // Types only from the page parser and the pack; from the fight, only the function that plays one.
    expect(source).toMatch(/import type \{ CwCharInfo \} from "\.\.\/currencywars\/parse";/);
    expect(source).toMatch(/import \{ simulateFight, type FightIn, type FighterIn \} from "\.\.\/currencywars\/engine";/);
    expect(source).not.toMatch(/await import\(|require\(/);
  });
});
