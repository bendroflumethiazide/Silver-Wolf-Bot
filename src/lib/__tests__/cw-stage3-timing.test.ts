/**
 * Currency Wars 3.0, stage 3: how long the page's two heavy calls block it on a full board.
 *
 * The page computes, on every change of the board in preparation (RunSim.tsx), `teamPower` and then
 * `fightOdds(run, pack, ODDS_TRIALS = 40, tp)`; "Ask the advisor" calls `advise(run, pack)` (24 replays per option).
 * Both run on the page's thread. This harness times exactly those calls on one reproducible, equipped ten-unit board
 * (four On-Field, six Off-Field) on STAGE2_PACK, the offline roster whose characters have ability pages.
 *
 * - cold: the kit-size cache emptied (`resetKitSizeCache`) and a fresh copy of the pack, so the per-character caches
 *   keyed by the pack's objects (moves, kits, Elation pages, catalog) start empty too: the first look at a new run;
 * - warm: the same call again on the same board and pack: every later look at an unchanged roster.
 *
 * Timing (performance.now) is used only here, never in the simulation. The always-on test checks the board and that
 * the calls give the same answer cold and warm; the measurement itself runs only with CW_TIMING=1:
 *   CW_TIMING=1 [CW_TIMING_REPEATS=5] [CW_TIMING_OUT=.cw-data/timing.json] vitest run src/lib/__tests__/cw-stage3-timing.test.ts
 * The 'before' numbers (code at 4eb808d) and the 'after' numbers (the 'page' task) are in docs/CURRENCY_WARS_STAGE3.md;
 * the browser's main-thread blocking is measured apart, by tests/e2e/cw-estimates.spec.ts (CW_BROWSER_TIMING=1).
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { advise } from "../currencywars/advisor";
import { resetKitSizeCache } from "../currencywars/engine";
import { chooseEnvironment, fightOdds, newRun, nodeKind, ODDS_TRIALS, RULES, teamPower, type RunState, type Unit } from "../currencywars/run";
import type { CwPack } from "../currencywars/sim";
import { STAGE2_PACK } from "./fixtures/cw/roster-stage2";

/** The page's trial count for the win chance: the shared ODDS_TRIALS the page itself uses (RunSim.tsx). */
export const PAGE_ODDS_RUNS = ODDS_TRIALS;

/**
 * The two boards timed: the usual one, and the hardest node of the run (A8-1, the Plane 3 Boss). On STAGE2_PACK this
 * squad still wins it well before the countdown ends (see docs/CURRENCY_WARS_STAGE3.md, "Page timings, before").
 * `plane` counts from 0, as in the run state.
 */
export const BOARDS = [
  { label: "A0-1, Plane 2, Combat", rank: "A0-1", plane: 1, kind: "Combat" },
  { label: "A8-1, Plane 3, Boss", rank: "A8-1", plane: 2, kind: "Boss" },
] as const;

/**
 * The board: the first four STAGE2_PACK characters (by name) that can stand On-Field, then the first six of the rest
 * that can stand Off-Field, all 2-star, each wearing one basic item and the On-Field four also an advanced one; two
 * basics in the bag; by default at the first Combat node of Plane 2 at A0-1 (ten characters at level 10 are usual there), level 10, 20 gold, the shop the seed gives.
 */
export function timingBoard(pack: CwPack = STAGE2_PACK, at: Partial<typeof BOARDS[number]> = {}): RunState {
  const { rank, plane, kind } = { ...BOARDS[0], ...at };
  const s0 = newRun(pack, "cw3:timing", rank);
  const s = s0.phase === "environment" && pack.environments?.length ? chooseEnvironment(s0, pack, 0) : s0;
  const info = pack.info!;
  const names = Object.keys(info).sort((a, b) => a.localeCompare(b, "en"));
  const on = names.filter((n) => info[n].field !== "off").slice(0, 4);
  const off = names.filter((n) => !on.includes(n) && info[n].field !== "on").slice(0, 6);
  const basics = (pack.equipment?.basic ?? []).map((b) => b.name);
  const advanced = (pack.equipment?.advanced ?? []).map((a) => a.name);
  const unit = (name: string, k: number): Unit => ({ uid: 900 + k, name, cost: info[name].cost, stars: 2, items: [basics[k % basics.length], ...(k < 4 ? [advanced[k % advanced.length]] : [])] });
  const node = RULES.planes[plane].findIndex((k) => k === kind);
  return {
    ...s, phase: "prep", plane, node, level: 10, gold: 20,
    on: on.map((n, k) => unit(n, k)),
    off: off.map((n, k) => unit(n, k + 4)),
    bench: Array(9).fill(null), bag: [...basics.slice(0, 2)],
  };
}

const median = (xs: number[]) => { const v = [...xs].sort((a, b) => a - b); const m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
const r1 = (x: number) => Math.round(x * 10) / 10;
const odds = (s: RunState, pack: CwPack) => fightOdds(s, pack, PAGE_ODDS_RUNS, teamPower(s, pack));

describe("Currency Wars stage 3: the timing board", () => {
  it("is a reproducible, equipped board of four On-Field and six Off-Field characters at a Combat node", () => {
    const s = timingBoard();
    expect(JSON.stringify(timingBoard())).toBe(JSON.stringify(s));
    expect(s.on.filter(Boolean)).toHaveLength(4);
    expect(s.off.filter(Boolean)).toHaveLength(6);
    expect(new Set([...s.on, ...s.off].map((u) => u!.name)).size).toBe(10);
    expect([...s.on, ...s.off].every((u) => u!.items.length >= 1 && u!.items.every(Boolean))).toBe(true);
    expect(s.bag.length === 2 && s.bag.every(Boolean)).toBe(true);
    expect(nodeKind(s)).toBe("Combat");
    expect(s.plane).toBe(1);
    const boss = timingBoard(STAGE2_PACK, BOARDS[1]);
    expect([nodeKind(boss), boss.rank, boss.on.filter(Boolean).length, boss.off.filter(Boolean).length]).toEqual(["Boss", "A8-1", 4, 6]);
    expect(s.phase).toBe("prep");
  });

  it("gives the same odds and advice cold and warm (the caches only save time)", () => {
    resetKitSizeCache();
    const pack = structuredClone(STAGE2_PACK);
    const s = timingBoard(pack);
    const cold = { odds: odds(s, pack), advice: advise(s, pack) };
    const warm = { odds: odds(s, pack), advice: advise(s, pack) };
    expect(JSON.stringify(warm.odds)).toBe(JSON.stringify(cold.odds));
    expect(JSON.stringify(warm.advice)).toBe(JSON.stringify(cold.advice));
    // The advisor replays the fight for each option even when none is worth listing (it lists gains above 0.4).
    expect(cold.advice.next).toBe("Combat");
  }, 120_000);
});

describe.runIf(process.env.CW_TIMING === "1")("Currency Wars stage 3: page timings (CW_TIMING=1)", () => {
  it("times the win chance and the advisor, cold and warm", () => {
    const repeats = Number(process.env.CW_TIMING_REPEATS ?? 5);
    const time = (f: () => unknown) => { const t = performance.now(); f(); return performance.now() - t; };
    const rows: Record<string, number[]> = {};
    const push = (k: string, ms: number) => (rows[k] ??= []).push(ms);
    for (const at of BOARDS) for (let i = 0; i < repeats; i++) {
      // Each repeat starts cold: empty kit-size cache, a pack no cache has seen.
      resetKitSizeCache();
      const a = structuredClone(STAGE2_PACK), sa = timingBoard(a, at);
      push(`${at.label}: odds cold`, time(() => odds(sa, a)));
      push(`${at.label}: odds warm`, time(() => odds(sa, a)));
      resetKitSizeCache();
      const b = structuredClone(STAGE2_PACK), sb = timingBoard(b, at);
      push(`${at.label}: advisor cold`, time(() => advise(sb, b)));
      push(`${at.label}: advisor warm`, time(() => advise(sb, b)));
    }
    const summary = Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, { repeats: v.length, medianMs: r1(median(v)), maxMs: r1(Math.max(...v)), ms: v.map(r1) }]));
    const fights = Object.fromEntries(BOARDS.map((at) => { const s = timingBoard(STAGE2_PACK, at); const o = odds(s, STAGE2_PACK); return [at.label, { win: o.win, end: r1(o.end), listed: advise(s, STAGE2_PACK).list.length }]; }));
    const doc = { board: "timingBoard() on STAGE2_PACK: 4 On-Field + 6 Off-Field, 2-star, equipped", oddsRuns: PAGE_ODDS_RUNS, repeats, node: process.version, fights, summary };
    console.log(JSON.stringify(doc, null, 1));
    if (process.env.CW_TIMING_OUT) writeFileSync(resolve(process.env.CW_TIMING_OUT), JSON.stringify(doc, null, 1) + "\n");
    for (const v of Object.values(rows)) expect(v.every((x) => x >= 0)).toBe(true);
  }, 1_800_000);
});
