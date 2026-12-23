// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { RunSim, UNCHECKED } from "../../components/currencywars/RunSim";
import { SimpleProvider } from "../../components/currencywars/simple";
import { kvGet, kvSet } from "../db";
import { advise, ADVISOR_TRIALS } from "../currencywars/advisor";
import { ESCAPADE_ASSUMED } from "../currencywars/escapade";
import { enemyFactors, enemyStrengthOf, fightOdds, nodeKind, ODDS_TRIALS, teamPower, type RunState } from "../currencywars/run";
import { loadSavedRun } from "../currencywars/savedRun";
import type { CwPack } from "../currencywars/sim";
import { P47 } from "./fixtures/cw/packs";
import { SCENARIOS, SP } from "./fixtures/cw/scenarios";
import prep from "./fixtures/cw/saved-runs-2.0.1/prep.json";
import result from "./fixtures/cw/saved-runs-2.0.1/result-with-report.json";
import unusable from "./fixtures/cw/saved-runs-2.0.1/unusable.json";

/**
 * The page's estimates and their explanations (stage 3, "Explain the estimates"). Every number the page shows is read
 * back and compared with the shared calculation in run.ts (enemyFactors, enemyStrengthOf, fightOdds), never with a copy.
 */

const stored = () => kvGet<RunState | null>("cwRun", null);
const text = (id: string) => screen.getByTestId(id).textContent!.replace(/\s+/g, " ");

async function mount(value: unknown, pack: CwPack, simple = false) {
  await kvSet("cwRun", value);
  await kvSet("cwSimple", simple);
  return render(<SimpleProvider><RunSim pack={pack} /></SimpleProvider>);
}

/** The board of cw-stage3-enemy.test.ts: A2-1 with a rule, the Cracking Chip and GM HP; `odds0` meets Trotters (fauna), `odds2` does not. */
function board(seed: "odds0" | "odds2"): RunState {
  const s = SCENARIOS.find((sc) => sc.name === "main-twin-dragons")!.state();
  s.seed = seed;
  s.advantage = ["fauna"];
  s.rank = "A2-1";
  s.strategies = [{ name: "Precise Demolition", rarity: "Silver", planes: [1, 2, 3], effect: "" }];
  s.on[1]!.items = ["Cracking Chip Lv. 3", "Administrator Glo⬛!?"];
  s.rule = { gmHp: 75 };
  return s;
}

/** What the preparation page must show for a board, from the shared calculation. */
function expected(s: RunState, pack: CwPack) {
  const tp = teamPower(s, pack);
  const kind = nodeKind(s);
  return { factors: enemyFactors(s, pack, kind), enemy: enemyStrengthOf(s, pack, tp, kind).enemy, odds: fightOdds(s, pack, ODDS_TRIALS, tp), power: tp.power };
}

/** Reads "Strength X … vs enemy Y · win chance ≈ Z%" off the preparation strip. */
function strip() {
  const line = screen.getByText(/vs enemy/).closest("span")!.textContent!.replace(/\s+/g, " ");
  const m = /Strength (\d+).* vs enemy (\d+) · win chance ≈ (\d+)%/.exec(line)!;
  return { line, power: Number(m[1]), enemy: Number(m[2]), chance: Number(m[3]) };
}

beforeEach(async () => {
  vi.stubGlobal("React", React);
  await kvSet("cwAdvantage", null);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("the estimates the preparation page shows", () => {
  it("shows the wiki HP boost and the ASSUMED applied percentage side by side, both from enemyFactors", async () => {
    const s = board("odds2");
    const want = expected(s, SP);
    expect(want.factors.boost.hp).toBe(66);
    await mount(s, SP);
    await screen.findByTestId("enemy-line");
    const pair = `HP +${Math.round(want.factors.boost.hp)}% on the wiki, +${Math.round(want.factors.appliedHp)}% applied (ASSUMED)`;
    expect(pair).toBe("HP +66% on the wiki, +20% applied (ASSUMED)");
    expect(text("enemy-line")).toContain(pair);
    expect(text("hp-boost")).toBe(pair);
    // The strip and its explanation give the same enemy, power and win share as the shared calculation.
    expect(strip()).toMatchObject({ power: Math.round(want.power), enemy: Math.round(want.enemy), chance: Math.round(want.odds.win * 100) });
    expect(strip().line).toContain(`of ${ODDS_TRIALS} simulated fights`);
    const notes = screen.getByText("How these estimates work").closest("details")!.textContent!;
    expect(notes).toContain(`Enemy ${Math.round(want.enemy)}: what this simulator expects of a typical board at this node, scaled by enemy difficulty level ${want.factors.level}`);
    expect(notes).toContain(`the share of ${ODDS_TRIALS} simulated replays of this fight won (${Math.round(want.odds.win * ODDS_TRIALS)} of ${ODDS_TRIALS})`);
    expect(notes).toContain("rolls any Trotter chance on its own");
    expect(notes).toContain("knowing whether Trotters came");
    expect(text("enemy-line")).toContain(`in ${ODDS_TRIALS} simulated fights, each rolling any Trotter chance itself: ${Math.round(want.odds.win * 100)}% won`);
  });

  it("keeps the disclaimer, the HP pair and the explanation reachable in Simple Mode", async () => {
    const s = board("odds2");
    const want = expected(s, SP);
    await mount(s, SP, true);
    await screen.findByTestId("estimates-disclaimer");
    await waitFor(() => expect(screen.queryByTestId("enemy-line")).toBeNull());
    expect(text("estimates-disclaimer")).toBe(`Simulator estimates. ${UNCHECKED}`);
    expect(text("hp-boost")).toBe(`HP +66% on the wiki, +${Math.round(want.factors.appliedHp)}% applied (ASSUMED)`);
    expect(screen.getByText("How these estimates work")).toBeTruthy();
  });

  it("labels the advisor's own replays, and shows advise()'s numbers", async () => {
    const s = board("odds2");
    const report = advise(s, SP);
    expect(report.trials).toBe(ADVISOR_TRIALS);
    await mount(s, SP, true);
    fireEvent.click(await screen.findByRole("button", { name: "Ask the advisor" }));
    const region = await screen.findByRole("region", { name: "Advisor" });
    expect(region.textContent).toContain(`): ${Math.round(report.now.win * 100)}% win chance`);
    expect(text("advisor-trials")).toBe(`The advisor's own ${ADVISOR_TRIALS} simulated replays, the same luck for every option, so its win chance can differ from the ${ODDS_TRIALS}-fight one above.`);
  });

  it("states plainly that the simulator has not been checked against real fights", () => {
    expect(UNCHECKED).toBe("This simulator has not been checked against real Currency Wars fights.");
  });
});

describe("the page's enemy and the fight report agree", () => {
  it.each([["odds2", false], ["odds0", true]] as const)("on %s (Trotters %s)", async (seed, trotter) => {
    const s = board(seed);
    const want = expected(s, SP);
    await mount(s, SP);
    fireEvent.click(await screen.findByRole("button", { name: "Battle" }));
    await waitFor(async () => expect((await stored())?.phase).toBe("result"));
    const report = (await stored())!.last!;
    expect(report.trotter).toBe(trotter);
    // Before the fight the enemy is the ordinary one; the report's is the same, times the Trotter multiplier when known.
    expect(report.enemy).toBeCloseTo(want.enemy * (trotter ? ESCAPADE_ASSUMED.trotterMult : 1), 8);
    // The report's chance replays the fight conditioned on the Trotter result it now knows.
    expect(report.chance).toBe(fightOdds(s, SP, ODDS_TRIALS, teamPower(s, SP), trotter).win);
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    fireEvent.click(screen.getByRole("button", { name: /See results/ }));
    const line = text("report-estimates");
    expect(screen.getByText(/^Estimated strength/).textContent).toBe(`Estimated strength ${Math.round(report.power)} vs ${Math.round(report.enemy)} · estimated win chance ${Math.round(report.chance * 100)}%`);
    expect(line).toContain(`the share of ${ODDS_TRIALS} simulated replays of this fight won, all ${trotter ? "with Trotters, as this fight had them" : "without Trotters, as this fight had none"}`);
    expect(line).toContain(trotter
      ? `the preparation page's ${Math.round(want.enemy)} × ${ESCAPADE_ASSUMED.trotterMult} for Trotters (ASSUMED)`
      : `Enemy ${Math.round(want.enemy)}: the same as on the preparation page.`);
    expect(line).toContain(UNCHECKED);
  });
});

describe("2.0.1 saves", () => {
  it("opens the 2.0.1 preparation board with the explained estimates of the shared calculation", async () => {
    const want = expected(prep as RunState, P47);
    await mount(prep, P47);
    await screen.findByTestId("enemy-line");
    expect(await stored()).toEqual(prep);
    expect(strip()).toMatchObject({ enemy: Math.round(want.enemy), chance: Math.round(want.odds.win * 100) });
    expect(text("hp-boost")).toBe(`HP +${Math.round(want.factors.boost.hp)}% on the wiki, +${Math.round(want.factors.appliedHp)}% applied (ASSUMED)`);
    expect(text("estimates-disclaimer")).toContain(UNCHECKED);
  });

  it("shows a 2.0.1 report as saved, says so, and carries the disclaimer", async () => {
    expect(loadSavedRun(result).run).toEqual(result);
    await mount(result, P47, true);
    await screen.findByRole("button", { name: /Next node/ });
    expect(text("report-estimates")).toBe(`Estimate saved by an older version of this simulator, shown as it was saved. ${UNCHECKED}`);
    expect(screen.getByText(/^Estimated strength/).textContent).toBe(`Estimated strength 375 vs 1171 · estimated win chance 0%`);
    expect(await stored()).toEqual(result);
  });

  it("ends the unusable 2.0.1 save cleanly with an explanation", async () => {
    await mount(unusable, P47);
    expect((await screen.findByRole("alert")).textContent).toMatch(/ended without completion rewards/);
    expect(await stored()).toBeNull();
    expect(screen.getByRole("button", { name: "Start run" })).toBeTruthy();
  });
});
