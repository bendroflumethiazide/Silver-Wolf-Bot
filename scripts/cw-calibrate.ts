/**
 * Currency Wars calibration (3.0, stage 3): a scripted player plays whole runs, and the runs are summed up by rank,
 * plane and node kind. The tuning of stage 3 and its independent check read these numbers.
 *
 * The player is written against a set of run functions instead of one import, so the same player can play the current
 * code and, for the starting table, the code of 2.0.1 extracted from its tag. Policies:
 * - "arranged": the buying policy (`prepareWith`), with `autoArrange` before equipment is handed out and again after.
 * - "unarranged": the buying policy alone (bought characters go to a free slot of their wiki position).
 * - "passive": no buying, no equipment, no ores (the fixtures' `smart = false`). Kept apart from "unarranged".
 * In every policy the first option of every choice is taken (Environment, Tea Break, Plot Armor, Strategy, Supply,
 * and the pending choices of a Good Fortune Token, Exclusive Endorsement and Aha), every Encounter is played easy,
 * and a fight is only started from preparation with no choice pending (see `playFrom`).
 *
 * The buying policy starts from the fixtures' `prepare` (fixtures/cw/packs.ts, which stays as it is for the pinned
 * cohorts) and corrects what made it a poor stand-in for a player (stage 3 review): every action counts only when the
 * game took it (the tick moved), so a refused Experience purchase cannot loop and an ore that pays only equipment is
 * kept; the gold reserve is checked against the full price of a 2- or 3-star offer; and equipment is handed out item by
 * item to whoever can take it, so an unusable tool at the front of the bag no longer stops it.
 *
 * Nothing here reads the clock or Math.random: the same pack, seed, rank and policy always give the same run.
 * The wiki snapshot is read from a path by the caller (cw-calibration.test.ts) and never written anywhere.
 */
import type { RunState } from "../src/lib/currencywars/run";
import type { CwPack } from "../src/lib/currencywars/sim";
import * as current from "../src/lib/currencywars/run";
import * as plot from "../src/lib/currencywars/plotArmor";
import * as escapade from "../src/lib/currencywars/escapade";
import * as special from "../src/lib/currencywars/specialItems";

export type Policy = "arranged" | "unarranged" | "passive";
export const POLICIES: readonly Policy[] = ["arranged", "unarranged", "passive"];
export const RANKS = ["A0-1", "A2-1", "A4-1", "A6-1", "A8-1"] as const;

type S = RunState;
type Spot = { zone: "on" | "off" | "bench"; index: number };
/** The run functions the player uses. Both the current code and 2.0.1's export these with the same arguments. */
export interface RunApi {
  newRun(pack: CwPack, seed: string, rank: string): S;
  chooseEnvironment(s: S, pack: CwPack, i: number): S;
  pickTea(s: S, pack: CwPack, i: number): S;
  choosePlotArmor(s: S, pack: CwPack, i: number): S;
  chooseProtagonist(s: S, pack: CwPack, uid: number): S;
  eligible(s: S): { uid: number }[];
  pickStrategy(s: S, pack: CwPack, i: number): S;
  pickSupply(s: S, pack: CwPack, i: number): S;
  skipSupply(s: S, pack: CwPack): S;
  pickChoice(s: S, pack: CwPack, i: number): S;
  advance(s: S, pack: CwPack): S;
  battle(s: S, pack: CwPack): S;
  buyXp(s: S, pack: CwPack): S;
  buy(s: S, pack: CwPack, i: number): S;
  moveUnit(s: S, from: Spot, to: Spot): S;
  openOre(s: S, pack: CwPack, i: number): S;
  equip(s: S, pack: CwPack, bagIndex: number, spot: Spot): S;
  autoArrange(s: S, pack: CwPack): S;
  boxOptions(s: S, pack: CwPack, box: string): string[];
  openBox(s: S, pack: CwPack, bagIndex: number, pick: string): S;
  specialItem(name: string): { use?: string } | undefined;
}

/** The current code's run functions. */
export const CURRENT: RunApi = {
  ...current, chooseProtagonist: plot.chooseProtagonist, eligible: plot.eligible, boxOptions: escapade.boxOptions, openBox: escapade.openBox, specialItem: special.specialItem,
} as unknown as RunApi;

/** Run modules loaded from elsewhere (2.0.1's run.ts, plotArmor.ts, escapade.ts and specialItems.ts). */
export const apiOf = (run: Record<string, unknown>, plotArmor: Record<string, unknown>, esc: Record<string, unknown>, items: Record<string, unknown>): RunApi =>
  ({ ...run, chooseProtagonist: plotArmor.chooseProtagonist, eligible: plotArmor.eligible, boxOptions: esc.boxOptions, openBox: esc.openBox, specialItem: items.specialItem }) as unknown as RunApi;

/** The game took the action: every accepted action moves the tick, and a refusal only leaves a note. */
const took = (before: S, after: S) => after.tick !== before.tick;
const copies = (stars: number | undefined) => (stars === 2 ? 3 : stars === 3 ? 9 : 1);
const isOre = (item: string) => /Crystal Ore/.test(item);
const LIMIT = 60;

/**
 * What the player does with a bag item. Equipment (anything without a special use, and special items worn as equipment)
 * is worn; a Good Fortune Token, a Privilege Card and an Imagenae Plot Armor are used on a character, as they give or
 * improve what a character holds; a box is opened on its first option. Wrenches and the Smelting Furnace (they take
 * equipment off or reroll it), projectors, garden items and timers are left alone. Ores are opened separately.
 */
export function handlingOf(api: RunApi, item: string): "wear" | "use" | "box" | "keep" {
  if (isOre(item)) return "keep";
  const use = api.specialItem(item)?.use;
  if (!use || use === "equip") return "wear";
  if (use === "token" || use === "privilege" || use === "plotArmor") return "use";
  if (use === "box") return "box";
  return "keep";
}

/** The deployed characters, On-Field first, as spots (Peppy and other non-characters are left out). */
const targets = (s: S): Spot[] => (["on", "off"] as const).flatMap((zone) => s[zone].flatMap((u, index) => (u && !u.npc ? [{ zone, index }] : [])));

/** The buying policy, before a fight. Every step counts only what the game accepted. */
export function prepareWith(api: RunApi, s: S, pack: CwPack, arrange = false): S {
  // Experience while below level 8 and holding the cost + 6. `pack` goes along, as on the page (Promotion Quota reads it).
  for (let g = 0; g < LIMIT && s.level < 8 && s.gold >= s.xpCost + 6; g++) { const n = api.buyXp(s, pack); if (!took(s, n)) break; s = n; }
  // Every Store offer that leaves at least 4 gold at its full price (a 2-star offer costs three copies).
  for (let i = 0; i < s.shop.length; i++) {
    const slot = s.shop[i];
    if (!slot || s.gold - slot.cost * copies(slot.stars) < 4) continue;
    const n = api.buy(s, pack, i);
    if (took(s, n)) s = n;
  }
  // Every ore that opens; one that cannot (a full bench) is passed over.
  for (let g = 0, from = 0; g < LIMIT; g++) {
    const i = s.bag.findIndex((x, k) => k >= from && isOre(x));
    if (i < 0) break;
    const n = api.openOre(s, pack, i);
    if (took(s, n)) { s = n; from = 0; } else from = i + 1;
  }
  // Bench characters to a free slot of their wiki position (Off-Field pages Off-Field, the rest On-Field).
  for (let i = 0; i < s.bench.length; i++) {
    const u = s.bench[i];
    if (!u || !pack.info?.[u.name]) continue;
    const zone = pack.info[u.name].field === "off" ? "off" : "on";
    const free = s[zone].findIndex((x) => !x);
    if (free >= 0) s = api.moveUnit(s, { zone: "bench", index: i }, { zone, index: free });
  }
  if (arrange) s = api.autoArrange(s, pack);
  // Equipment, item by item, to the first deployed character who takes it. Stops when nothing more is taken, or when
  // an item opens a choice or a selection (Good Fortune Token, Imagenae): those are resolved before the fight.
  for (let g = 0; g < LIMIT && s.phase === "prep" && !s.choices?.length; g++) {
    let next: S | null = null;
    for (let i = 0; i < s.bag.length && !next; i++) {
      const how = handlingOf(api, s.bag[i]);
      if (how === "keep") continue;
      if (how === "box") { const first = api.boxOptions(s, pack, s.bag[i])[0]; const n = first ? api.openBox(s, pack, i, first) : s; if (took(s, n)) next = n; continue; }
      for (const spot of targets(s)) { const n = api.equip(s, pack, i, spot); if (took(s, n)) { next = n; break; } }
    }
    if (!next) break;
    s = next;
  }
  if (arrange && s.phase === "prep") s = api.autoArrange(s, pack);
  return s;
}

/** One fight as the calibration keeps it. `ults` counts casts by a character (never Ultimate Instant). */
export interface FightRow { plane: number; kind: string; won: boolean; ults: number; avLeft: number | null; limit: number | null; trotter?: boolean }
export interface RunRow { seed: string; rank: string; policy: Policy; result: string | null; phase: string; plane: number; node: number; hp: number; choices: number; fights: FightRow[] }

type Report = NonNullable<S["last"]>;
/** Casts in a fight: the report's own count, or (a 2.0.1 report, which has no `combat`) the Ultimate events that have an actor. */
export function ultimatesOf(r: Report): number {
  if (typeof r.combat?.ultimates === "number") return r.combat.ultimates;
  return (r.timeline?.events ?? []).filter((e) => e.kind === "ultimate" && !!e.from).length;
}
/**
 * Action Value left at the end, penalties included: the report's own `avLeft`; else (2.0.1, whose report keeps the
 * whole fight output) limit − end − the fight's `penalty` total, which also holds Caught in Recollection's opening
 * charge that no event carries; else limit − the last event's time − every penalty an event records. Never below 0.
 * Null when the fight had no countdown.
 */
export function avLeftOf(r: Report): number | null {
  const limit = r.timeline?.limit ?? null;
  if (limit === null) return null;
  if (typeof r.combat?.avLeft === "number") return r.combat.avLeft;
  const whole = r.timeline as { end?: number; penalty?: unknown };
  if (typeof whole.penalty === "number" && typeof whole.end === "number") return Math.max(0, limit - whole.end - whole.penalty);
  const events = r.timeline?.events ?? [];
  const stop = events.findIndex((e) => e.kind === "end");
  const played = stop < 0 ? events : events.slice(0, stop + 1);
  const penalty = played.reduce((n, e) => n + (e.av ?? 0), 0);
  return Math.max(0, limit - (played.at(-1)?.t ?? 0) - penalty);
}

const GUARD = 1500;
/**
 * Plays from a state to the run's end (or GUARD steps). In preparation the player first resolves pending choices, then
 * prepares; if preparing opened a choice or a selection, that is resolved and the board prepared again, so a fight only
 * starts from preparation with nothing pending. A step the game refuses leaves the run where it is, incomplete.
 */
export function playFrom(api: RunApi, pack: CwPack, start: S, policy: Policy): { state: S; fights: FightRow[]; choices: number } {
  let s = start;
  const fights: FightRow[] = [];
  let choices = 0, stalls = 0;
  for (let guard = 0; guard < GUARD && s.phase !== "over"; guard++) {
    const was = s;
    if (s.phase === "environment") s = api.chooseEnvironment(s, pack, 0);
    else if (s.phase === "teaBreak") s = api.pickTea(s, pack, 0);
    else if (s.phase === "plotArmor") s = s.plotArmor!.current!.uid === undefined ? api.chooseProtagonist(s, pack, api.eligible(s)[0].uid) : api.choosePlotArmor(s, pack, 0);
    else if (s.phase === "strategy") s = api.pickStrategy(s, pack, 0);
    else if (s.phase === "supply") { const n = api.pickSupply(s, pack, 0); s = n.phase === "supply" ? api.skipSupply(n, pack) : n; }
    else if (s.phase === "encounter") s = { ...s, phase: "prep", encounter: "easy" };
    else if (s.phase === "result") s = api.advance(s, pack);
    else if (s.phase !== "prep") break;
    else if (s.choices?.length) { s = api.pickChoice(s, pack, 0); choices++; }
    else {
      if (policy !== "passive") {
        const n = prepareWith(api, s, pack, policy === "arranged");
        if (n.choices?.length || n.phase !== "prep") { s = n; continue; }
        s = n;
      }
      const before = s;
      s = api.battle(s, pack);
      const r = s.last;
      if (took(before, s) && r) fights.push({ plane: before.plane, kind: r.kind, won: r.won, ults: ultimatesOf(r), avLeft: avLeftOf(r), limit: r.timeline?.limit ?? null, ...(r.trotter && { trotter: true }) });
    }
    // Nothing the game accepted (a fight that cannot start, a choice it refuses): the run cannot go on. A step that
    // changes the phase or the pending choices counts as progress even without a tick (an Encounter's difficulty).
    if (s === was) break;
    stalls = !took(was, s) && s.phase === was.phase && (s.choices?.length ?? 0) === (was.choices?.length ?? 0) && s.encounter === was.encounter ? stalls + 1 : 0;
    if (stalls >= 3) break;
  }
  return { state: s, fights, choices };
}

/** Plays one whole run with the policy; returns the final state and every fight. */
export function playRun(api: RunApi, pack: CwPack, seed: string, rank: string, policy: Policy): { state: S; row: RunRow } {
  const { state: s, fights, choices } = playFrom(api, pack, api.newRun(pack, seed, rank), policy);
  return { state: s, row: { seed, rank, policy, result: s.result ?? null, phase: s.phase, plane: s.plane, node: s.node, hp: s.hp, choices, fights } };
}

/** 95% Wilson score interval for k successes in n trials. */
export function wilson(k: number, n: number, z = 1.96): [number, number] {
  if (n === 0) return [0, 1];
  const p = k / n, d = 1 + (z * z) / n;
  const mid = (p + (z * z) / (2 * n)) / d, half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, mid - half), Math.min(1, mid + half)];
}

const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
interface Acc { fights: number; wins: number; ults: number; timed: number; avLeft: number; limit: number }
const acc = (): Acc => ({ fights: 0, wins: 0, ults: 0, timed: 0, avLeft: 0, limit: 0 });
const add = (a: Acc, f: FightRow) => { a.fights++; a.wins += +f.won; a.ults += f.ults; if (f.avLeft !== null && f.limit !== null) { a.timed++; a.avLeft += f.avLeft; a.limit += f.limit; } };
const out = (a: Acc) => ({
  fights: a.fights, wins: a.wins, winRate: a.fights ? r4(a.wins / a.fights) : null, ultimatesPerFight: a.fights ? r4(a.ults / a.fights) : null,
  avLeftPerFight: a.timed ? r4(a.avLeft / a.timed) : null, limitPerFight: a.timed ? r4(a.limit / a.timed) : null,
});

/**
 * The summary of one cohort (one policy at one rank). Fights are counted where they happened, so a later plane has
 * only the runs that reached it: compare planes with their `fights` beside them. "Reward" fights have no countdown.
 */
export function summarize(rows: RunRow[]) {
  const runs = rows.length, completed = rows.filter((r) => r.phase === "over").length, cleared = rows.filter((r) => r.result === "cleared").length;
  const all = acc(), fighting = acc();
  const byKind = new Map<string, Acc>(), byPlane = new Map<string, Acc>();
  for (const f of rows.flatMap((r) => r.fights)) {
    add(all, f);
    if (f.kind !== "Reward") add(fighting, f);
    const k = byKind.get(f.kind) ?? acc(); add(k, f); byKind.set(f.kind, k);
    const key = `P${f.plane + 1} ${f.kind}`;
    const p = byPlane.get(key) ?? acc(); add(p, f); byPlane.set(key, p);
  }
  const sorted = (m: Map<string, Acc>) => Object.fromEntries([...m.keys()].sort().map((k) => [k, out(m.get(k)!)]));
  const [lo, hi] = wilson(cleared, runs);
  return {
    runs, completed, cleared, clearRate: runs ? r4(cleared / runs) : null, wilson95: [r4(lo), r4(hi)],
    choicesTaken: rows.reduce((n, r) => n + r.choices, 0),
    fights: out(all), nonReward: out(fighting), byKind: sorted(byKind), byPlaneAndKind: sorted(byPlane),
    bossVsCombat: bossVsCombat(rows),
  };
}

/** Fights won of fought, with the 95% Wilson interval of the win share. */
function wins(fights: readonly FightRow[]) {
  const n = fights.length, k = fights.filter((f) => f.won).length;
  const [lo, hi] = wilson(k, n);
  return { fights: n, wins: k, winRate: n ? r4(k / n) : null, wilson95: [r4(lo), r4(hi)] };
}

/**
 * Boss against Combat on each plane, two ways. `all`: every Combat and every Boss fight on that plane (a later plane
 * has only the runs that got there). `reachedBoss`: only the runs that fought that plane's Boss, with their own Combat
 * fights on the same plane, so both rates come from the same boards (no run that fell before the Boss lowers the
 * Combat rate). "Combat" is the node kind Combat alone: Strategy and Encounter nodes are counted apart, in byPlaneAndKind.
 */
export function bossVsCombat(rows: readonly RunRow[]) {
  const planes = [...new Set(rows.flatMap((r) => r.fights.map((f) => f.plane)))].sort((a, b) => a - b);
  return Object.fromEntries(planes.map((plane) => {
    const on = (r: RunRow, kind: string) => r.fights.filter((f) => f.plane === plane && f.kind === kind);
    const reached = rows.filter((r) => on(r, "Boss").length > 0);
    return [`P${plane + 1}`, {
      all: { combat: wins(rows.flatMap((r) => on(r, "Combat"))), boss: wins(rows.flatMap((r) => on(r, "Boss"))) },
      reachedBoss: { runs: reached.length, combat: wins(reached.flatMap((r) => on(r, "Combat"))), boss: wins(reached.flatMap((r) => on(r, "Boss"))) },
    }];
  }));
}

/** "s0-s99" → s0 … s99; "s3,s7" → s3, s7; both can be mixed ("s0-s9,v4"). */
export function seedsOf(spec: string): string[] {
  return spec.split(",").map((x) => x.trim()).filter(Boolean).flatMap((part) => {
    const m = /^([a-z_]*)(\d+)-\1?(\d+)$/i.exec(part);
    if (!m) return [part];
    const [, prefix, a, b] = m;
    return Array.from({ length: Number(b) - Number(a) + 1 }, (_, i) => `${prefix}${Number(a) + i}`);
  });
}

export const keyOf = (code: string, policy: Policy, rank: string, seed: string) => `${code}|${policy}|${rank}|${seed}`;

/** Everything a results file holds: the raw runs by key. Summaries are always recomputed from these. */
export interface Results { format: 1; pack: { sha256: string; version: string; characters: number }; runs: Record<string, RunRow> }

/**
 * Results files of the same snapshot, merged run by run. A run present in more than one file must be the same run;
 * a different result for the same key is an error, never a silent overwrite.
 */
export function mergeResults(files: Results[]): Results[] {
  const by = new Map<string, Results>();
  for (const f of files) {
    const into = by.get(f.pack.sha256);
    if (!into) { by.set(f.pack.sha256, { ...f, runs: { ...f.runs } }); continue; }
    for (const [key, row] of Object.entries(f.runs)) {
      if (into.runs[key] && JSON.stringify(into.runs[key]) !== JSON.stringify(row)) throw Error(`Two results files disagree on ${key} (snapshot ${f.pack.sha256})`);
      into.runs[key] = row;
    }
  }
  return [...by.values()];
}

/**
 * Plays every (policy, rank, seed) not already in `results` for code `code`, calling `save` after each run so a long
 * batch can stop and resume. Returns how many runs it played.
 */
export function runBatch(api: RunApi, code: string, pack: CwPack, results: Results, opts: { ranks: readonly string[]; seeds: readonly string[]; policies: readonly Policy[] }, save: (r: Results) => void): number {
  let played = 0;
  for (const policy of opts.policies) for (const rank of opts.ranks) for (const seed of opts.seeds) {
    const key = keyOf(code, policy, rank, seed);
    if (results.runs[key]) continue;
    results.runs[key] = playRun(api, pack, seed, rank, policy).row;
    played++;
    save(results);
  }
  return played;
}

/** What a committed summary says about the player, written out once so every summary file carries the same words. */
export const PLAYER_RULES = [
  "In preparation: take the first option of any pending choice (Good Fortune Token, Exclusive Endorsement, Aha's template) before anything else, and again after preparing; a fight starts only from preparation with nothing pending.",
  "Policies 'arranged' and 'unarranged' then prepare (scripts/cw-calibrate.ts prepareWith): buy Experience while below level 8 and holding the Experience cost + 6 gold; buy every Store offer that leaves at least 4 gold at its full price (3 copies for a 2-star offer); open every Crystal Ore that opens; move bench characters to a free slot of their wiki position (Off-Field pages Off-Field, others On-Field); hand out each bag item to the first deployed character (On-Field first) who takes it: equipment is worn, a Good Fortune Token, Privilege Card or Imagenae Plot Armor is used, a weapon box opens on its first option; wrenches, the Smelting Furnace, projectors, garden items and timers are kept. Only actions the game accepts count.",
  "Policy 'arranged' calls autoArrange before handing out equipment and again after. Policy 'unarranged' never does. Policy 'passive' does none of the preparing.",
  "Every other choice takes its first option: Environment, Tea Break, Plot Armor (first eligible protagonist, first option), Strategy, Supply (first pick, else skip). Every Encounter is played easy.",
  "Ultimates per fight count casts by a character (report.combat.ultimates, or Ultimate events with an actor); Ultimate Instant is never counted. Countdown left includes penalties. Reward fights have no countdown and are left out of 'nonReward'.",
] as const;

/** The summary of every cohort of a results file: code → policy → rank. */
export function tableOf(results: Results) {
  const groups = new Map<string, RunRow[]>();
  for (const [key, row] of Object.entries(results.runs)) {
    const g = key.split("|").slice(0, 3).join("|");
    groups.set(g, [...(groups.get(g) ?? []), row]);
  }
  const table: Record<string, Record<string, Record<string, ReturnType<typeof summarize> & { seeds: string }>>> = {};
  for (const g of [...groups.keys()].sort()) {
    const [code, policy, rank] = g.split("|");
    const rows = groups.get(g)!.sort((a, b) => a.seed.localeCompare(b.seed, "en", { numeric: true }));
    ((table[code] ??= {})[policy] ??= {})[rank] = { seeds: `${rows[0].seed}…${rows.at(-1)!.seed} (${rows.length})`, ...summarize(rows) };
  }
  return table;
}
