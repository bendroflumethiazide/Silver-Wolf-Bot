/**
 * Currency Wars calibration (3.0, stage 3): a scripted player plays whole runs, and the runs are summed up by rank,
 * plane and node kind. The tuning of stage 3 and its independent check read these numbers.
 *
 * The player is the buying policy of the test fixtures (fixtures/cw/packs.ts `prepare`, unchanged), written here
 * against a set of run functions instead of one import, so the same player can play the current code and, for the
 * starting table, the code of 2.0.1 extracted from its tag. Policies:
 * - "arranged": the buying policy, then `autoArrange` before every fight.
 * - "unarranged": the buying policy alone (bought characters go to a free slot of their wiki position).
 * - "passive": no buying at all (the fixtures' `smart = false`). Kept apart from "unarranged" on purpose.
 * In every policy the first option of every choice is taken (Environment, Tea Break, Plot Armor, Strategy, Supply,
 * and the pending choices of a Good Fortune Token, Exclusive Endorsement and Aha), and every Encounter is played easy.
 *
 * Nothing here reads the clock or Math.random: the same pack, seed, rank and policy always give the same run.
 * The wiki snapshot is read from a path by the caller (cw-calibration.test.ts) and never written anywhere.
 */
import type { RunState } from "../src/lib/currencywars/run";
import type { CwPack } from "../src/lib/currencywars/sim";
import * as current from "../src/lib/currencywars/run";
import * as plot from "../src/lib/currencywars/plotArmor";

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
  buyXp(s: S): S;
  buy(s: S, pack: CwPack, i: number): S;
  moveUnit(s: S, from: Spot, to: Spot): S;
  openOre(s: S, pack: CwPack, i: number): S;
  equip(s: S, pack: CwPack, bagIndex: number, spot: Spot): S;
  deployed(s: S): { uid: number; items: string[] }[];
  autoArrange(s: S, pack: CwPack): S;
}

/** The current code's run functions. */
export const CURRENT: RunApi = { ...current, chooseProtagonist: plot.chooseProtagonist, eligible: plot.eligible } as unknown as RunApi;

/** A run module loaded from elsewhere (2.0.1's run.ts and plotArmor.ts). */
export const apiOf = (run: Record<string, unknown>, plotArmor: Record<string, unknown>): RunApi =>
  ({ ...run, chooseProtagonist: plotArmor.chooseProtagonist, eligible: plotArmor.eligible }) as unknown as RunApi;

/** fixtures/cw/packs.ts `prepare`, line for line, on the given run functions. */
export function prepareWith(api: RunApi, s: S, pack: CwPack): S {
  while (s.level < 8 && s.gold >= s.xpCost + 6) { const n = api.buyXp(s); if (n === s) break; s = n; }
  s.shop.forEach((slot, i) => { if (slot && s.gold - slot.cost >= 4) s = api.buy(s, pack, i); });
  for (let i = 0; i < s.bench.length; i++) {
    const u = s.bench[i];
    if (!u || !pack.info![u.name]) continue;
    const zone = pack.info![u.name].field === "off" ? "off" : "on";
    const free = s[zone].findIndex((x) => !x);
    if (free >= 0) s = api.moveUnit(s, { zone: "bench", index: i }, { zone, index: free });
  }
  for (let g = 0; g < 20; g++) { const i = s.bag.findIndex((x) => /Crystal Ore/.test(x)); if (i < 0) break; const n = api.openOre(s, pack, i); if (n.bag.length >= s.bag.length && n.gold === s.gold) break; s = n; }
  for (let g = 0; g < 20; g++) {
    const bi = s.bag.findIndex((x) => !/Crystal Ore/.test(x));
    const target = api.deployed(s).find((u) => u.items.length < 3);
    if (bi < 0 || !target) break;
    const spot = (["on", "off"] as const).map((z) => ({ zone: z, index: s[z].findIndex((x) => x?.uid === target.uid) })).find((x) => x.index >= 0)!;
    const n = api.equip(s, pack, bi, spot);
    if (n.bag.length >= s.bag.length) break;
    s = n;
  }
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

const GUARD = 600;
/** Plays one run to its end (or GUARD steps) with the policy; returns the final state and every fight. */
export function playRun(api: RunApi, pack: CwPack, seed: string, rank: string, policy: Policy): { state: S; row: RunRow } {
  let s = api.newRun(pack, seed, rank);
  const fights: FightRow[] = [];
  let choices = 0;
  for (let guard = 0; guard < GUARD && s.phase !== "over"; guard++) {
    if (s.phase === "environment") s = api.chooseEnvironment(s, pack, 0);
    else if (s.phase === "teaBreak") s = api.pickTea(s, pack, 0);
    else if (s.phase === "plotArmor") s = s.plotArmor!.current!.uid === undefined ? api.chooseProtagonist(s, pack, api.eligible(s)[0].uid) : api.choosePlotArmor(s, pack, 0);
    else if (s.phase === "strategy") s = api.pickStrategy(s, pack, 0);
    else if (s.phase === "supply") { const n = api.pickSupply(s, pack, 0); s = n.phase === "supply" ? api.skipSupply(n, pack) : n; }
    else if (s.phase === "encounter") s = { ...s, phase: "prep", encounter: "easy" };
    else if (s.phase === "result") s = api.advance(s, pack);
    else {
      // A pending choice (Good Fortune Token, Exclusive Endorsement, Aha's template): the first option.
      for (let g = 0; g < 10 && s.choices?.length; g++) { const n = api.pickChoice(s, pack, 0); if (n === s) break; s = n; choices++; }
      if (policy !== "passive") s = prepareWith(api, s, pack);
      if (policy === "arranged") s = api.autoArrange(s, pack);
      const before = s;
      s = api.battle(s, pack);
      const r = s.last;
      if (s.tick !== before.tick && r) fights.push({ plane: before.plane, kind: r.kind, won: r.won, ults: ultimatesOf(r), avLeft: avLeftOf(r), limit: r.timeline?.limit ?? null, ...(r.trotter && { trotter: true }) });
      // A fight that did not start (nothing deployed): the run cannot go on, and is left incomplete.
      else break;
    }
  }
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
  };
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
  "Before every fight: take the first option of any pending choice (Good Fortune Token, Exclusive Endorsement, Aha's template).",
  "Policy 'arranged' and 'unarranged' then run the fixtures' buying policy (fixtures/cw/packs.ts prepare): buy Experience while below level 8 and gold >= the Experience cost + 6; buy every Store slot that leaves at least 4 gold; move bench characters to a free slot of their wiki position (Off-Field pages to Off-Field, others On-Field); open every Crystal Ore; equip bag items on the first deployed character with fewer than 3 items.",
  "Policy 'arranged' then calls autoArrange. Policy 'unarranged' does not. Policy 'passive' buys nothing.",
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
