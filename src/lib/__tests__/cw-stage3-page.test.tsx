// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { boostLabel, hpPair, RunSim, UNCHECKED } from "../../components/currencywars/RunSim";
import { SimpleProvider } from "../../components/currencywars/simple";
import { kvGet, kvSet } from "../db";
import { advise, ADVISOR_TRIALS } from "../currencywars/advisor";
import { ESCAPADE_ASSUMED } from "../currencywars/escapade";
import { enemyFactors, enemyStrengthOf, fightOdds, nodeKind, ODDS_TRIALS, RULES, teamPower, type RunState } from "../currencywars/run";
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
    expect(report.node).toBe(s.node);
    expect(text("advisor-trials")).toBe(`The advisor's own ${ADVISOR_TRIALS} simulated replays, the same luck for every option, so its win chance can differ from the ${ODDS_TRIALS}-fight one above. ${UNCHECKED}`);
  });

  it("tells the wiki's row from the simulator's correction of it, and keeps the applied HP", async () => {
    // Review of the page task: a row below the level before it (4.7: A6-7 Plane 2 lists HP +657%) is replaced by
    // enemyBoost, and the page called the replacement the wiki's. Here an invented row, A3-2, dips below A3-1.
    const dip = { id: "A3-2", rank: "A3 Cobalt Silver", planes: [{ atk: 5, hp: 50, spd: 3 }, { atk: 6, hp: 60, spd: 3 }, { atk: 7, hp: 70, spd: 4 }], difficulty: 25, effects: [] };
    const pack: CwPack = { ...SP, difficulty: [...(SP.difficulty ?? []), dip] };
    const s = { ...board("odds2"), rank: "A3-2" };
    const f = enemyFactors(s, pack);
    const wiki = dip.planes[s.plane];
    expect(f.origin.listed).toEqual(wiki);
    expect(f.origin.source).toEqual({ atk: "corrected", hp: "corrected", spd: "corrected" });
    expect(f.boost.hp).toBeGreaterThan(wiki.hp);
    const pair = `HP +${Math.round(f.boost.hp)}% (the wiki lists +${wiki.hp}%; corrected by the simulator, ASSUMED), +${Math.round(f.appliedHp)}% applied (ASSUMED)`;
    expect(hpPair(f)).toBe(pair);
    await mount(s, pack);
    await screen.findByTestId("enemy-line");
    expect(text("hp-boost")).toBe(pair);
    expect(text("enemy-line")).toContain(`ATK +${Math.round(f.boost.atk)}% (the wiki lists +${wiki.atk}%; corrected by the simulator, ASSUMED)`);
    expect(text("enemy-line")).not.toContain(`HP +${Math.round(f.boost.hp)}% on the wiki`);
  });

  it("names extended, in-between and missing boosts as ASSUMED, never as the wiki's", async () => {
    const s = board("odds2");
    // Strategies add levels the table has no row for.
    const between = enemyFactors({ ...s, extraDifficulty: 2 }, SP);
    expect(between.origin.source.hp).toBe("between");
    expect(boostLabel(between, "hp")).toMatch(/^HP \+\d+% \(between the wiki's levels \d+ and \d+, ASSUMED\)$/);
    const beyond = enemyFactors({ ...s, extraDifficulty: 500 }, SP);
    expect(beyond.origin.source.atk).toBe("beyond");
    expect(boostLabel(beyond, "atk")).toMatch(/^ATK \+\d+% \(past the wiki's last level \d+, extended, ASSUMED\)$/);
    // An older data pack without the table.
    const bare: CwPack = { ...SP, difficulty: undefined };
    const none = enemyFactors(s, bare);
    expect(none.origin.source).toEqual({ atk: "none", hp: "none", spd: "none" });
    await mount(s, bare);
    await screen.findByTestId("enemy-line");
    expect(text("hp-boost")).toBe(`HP +${Math.round(none.boost.hp)}% (no wiki table in this data, ASSUMED), +${Math.round(none.appliedHp)}% applied (ASSUMED)`);
    expect(text("enemy-line")).not.toContain("on the wiki");
  });

  it("claims no simulated fights while nobody is deployed", async () => {
    // Review of the page task: with every character on the bench the strip said 40 simulated fights, 0% won, 100% cleared.
    const s0 = board("odds2");
    const all = [...s0.on, ...s0.off].filter(Boolean);
    const s: RunState = { ...s0, on: s0.on.map(() => null), off: s0.off.map(() => null), bench: [...all, ...Array(9).fill(null)].slice(0, 9) };
    expect(all.length).toBeGreaterThan(0);
    await mount(s, SP, true);
    await screen.findByTestId("estimates-disclaimer");
    const line = screen.getByText(/vs enemy/).closest("span")!.textContent!;
    expect(line).toContain("no win chance: deploy at least one character");
    expect(line).not.toMatch(/simulated fights|win chance ≈/);
    expect(text("win-basis")).toBe("No win chance yet: nobody is deployed, so there is no fight to simulate. Deploy at least one character.");
    expect(screen.queryByText(/of 40\)/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ask the advisor" }));
    const region = await screen.findByRole("region", { name: "Advisor" });
    expect(region.textContent).toContain("Deploy at least one character");
    expect(region.textContent).toContain("Deploy your strongest line-up");
    expect(region.textContent).not.toMatch(/%|replay|a little safer|sooner|Nothing in the shop/i);
    expect(screen.queryByTestId("advisor-trials")).toBeNull();
  });

  it("asks for a deployment instead of giving odds or savings advice on an empty roster", async () => {
    const s = board("odds2");
    await mount({ ...s, on: s.on.map(() => null), off: s.off.map(() => null), bench: s.bench.map(() => null), gold: 0 }, SP);
    fireEvent.click(await screen.findByRole("button", { name: "Ask the advisor" }));
    const region = await screen.findByRole("region", { name: "Advisor" });
    await waitFor(() => expect(screen.getByLabelText("Silver Wolf says").textContent).toContain("Deploy someone first"), { timeout: 3000 });
    expect(region.textContent).toContain("Deploy at least one character");
    expect(region.textContent).not.toMatch(/%|replay|Nothing in the shop/i);
  });

  it("says there is no fight ahead when only Reward and Supply remain", async () => {
    const s0 = board("odds2");
    const s: RunState = { ...s0, node: 0, layout: RULES.planes.map((p, i) => i === s0.plane ? ["Reward", "Supply", "Reward"] : [...p]) };
    await mount(s, SP);
    fireEvent.click(await screen.findByRole("button", { name: "Ask the advisor" }));
    const region = await screen.findByRole("region", { name: "Advisor" });
    expect(region.textContent).toContain("No fights left on this plane");
    expect(region.textContent).not.toMatch(/%|replay|deploy at least|next fight/i);
    expect(screen.queryByTestId("advisor-trials")).toBeNull();
  });

  it("still shows a simulated 0% when the deployed squad loses every advisor trial", async () => {
    const s = SCENARIOS.find(sc => sc.name === "main-boss-p3-loss")!.state();
    expect(advise(s, SP).now).toMatchObject({ fight: true, win: 0 });
    await mount(s, SP);
    fireEvent.click(await screen.findByRole("button", { name: "Ask the advisor" }));
    const region = await screen.findByRole("region", { name: "Advisor" });
    expect(region.textContent).toContain("(Boss): 0% win chance");
    expect(text("advisor-trials")).toContain(`${ADVISOR_TRIALS} simulated replays`);
  });

  it("on a Reward node before a Strategy node, says the advisor looks ahead and keeps the disclaimer", async () => {
    // Review of the page task: the advisor forecast the Strategy fight and claimed to differ from a 40-fight estimate
    // that a Reward node does not have; the disclaimer and the explanation were not shown on a Reward node.
    const s0 = board("odds2");
    const s: RunState = { ...s0, node: 0, layout: RULES.planes.map((p, i) => (i === s0.plane ? ["Reward", "Supply", "Strategy", "Combat", "Boss"] : [...p])) };
    expect(nodeKind(s)).toBe("Reward");
    const report = advise(s, SP);
    expect([report.next, report.node, report.now.fight]).toEqual(["Strategy", 2, true]);
    await mount(s, SP, true);
    await screen.findByTestId("estimates-disclaimer");
    expect(text("estimates-disclaimer")).toBe(`Simulator estimates. ${UNCHECKED}`);
    expect(screen.getByText(/vs enemy/).closest("span")!.textContent).toContain("Reward node: always cleared");
    expect(text("win-basis")).toBe("A Reward node is always cleared: its 100% is the node's rule, not a simulated estimate.");
    fireEvent.click(screen.getByRole("button", { name: "Ask the advisor" }));
    const region = await screen.findByRole("region", { name: "Advisor" });
    expect(region.textContent).toContain(`(Strategy + Combat): ${Math.round(report.now.win * 100)}% win chance`);
    expect(text("advisor-trials")).toBe(`This is a Reward node, so the advisor looks ahead to the next fight, the Strategy + Combat node P${s.plane + 1}-3: its own ${ADVISOR_TRIALS} simulated replays of that fight, the same luck for every option. The strip above is about this node. ${UNCHECKED}`);
    expect(text("advisor-trials")).not.toContain(`${ODDS_TRIALS}-fight`);
  });

  it("states plainly that the simulator has not been checked against real fights", () => {
    expect(UNCHECKED).toBe("This simulator has not been checked against real Currency Wars fights.");
  });
});

describe("the page's enemy and the fight report agree", () => {
  it("shows the same nontrivial 40-trial chance before and after an ordinary fight", async () => {
    const s = SCENARIOS.find(sc => sc.name === "main-twin-dragons")!.state();
    const win = fightOdds(s, SP, 40).win;
    expect(win).toBeGreaterThan(0);
    expect(win).toBeLessThan(1);
    await mount(s, SP);
    const button = await screen.findByRole("button", { name: "Battle" });
    const chance = strip().chance;
    expect(chance).toBe(Math.round(win * 100));
    fireEvent.click(button);
    await waitFor(async () => expect((await stored())?.phase).toBe("result"));
    expect((await stored())!.last).toMatchObject({ chance: win, trotter: false });
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    fireEvent.click(screen.getByRole("button", { name: /See results/ }));
    expect(screen.getByText(/^Estimated strength/).textContent).toContain(`estimated win chance ${chance}%`);
  });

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
    // This board can only get Trotters from Fantastic Fauna. The report records no source.
    expect(s.escapade?.trotters).toBeFalsy();
    const notice = screen.queryByText(/^Trotters!/);
    expect(!!notice).toBe(trotter);
    if (trotter) expect(notice!.textContent).not.toContain("Bubble Wolf");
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
