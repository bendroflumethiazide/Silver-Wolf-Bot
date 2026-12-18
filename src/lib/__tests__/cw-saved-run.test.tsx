// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { BattleView } from "../../components/currencywars/BattleView";
import { RunSim } from "../../components/currencywars/RunSim";
import { kvGet, kvSet } from "../db";
import { advance, battle, settle, type RunState } from "../currencywars/run";
import { loadSavedRun } from "../currencywars/savedRun";
import { P47, playFull47 } from "./fixtures/cw/packs";
import prep from "./fixtures/cw/saved-runs-2.0.1/prep.json";
import result from "./fixtures/cw/saved-runs-2.0.1/result-with-report.json";
import unusable from "./fixtures/cw/saved-runs-2.0.1/unusable.json";

const stored = () => kvGet<RunState | null>("cwRun", null);
async function mount(value: unknown) {
  await kvSet("cwRun", value);
  return render(<RunSim pack={P47} />);
}

beforeEach(async () => {
  vi.stubGlobal("React", React);
  await kvSet("cwAdvantage", null);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("restoring Currency Wars runs", () => {
  it("opens the 2.0.1 preparation board unchanged and can play the next battle", async () => {
    expect(loadSavedRun(prep).run).toEqual(prep);
    await mount(prep);
    const button = await screen.findByRole("button", { name: "Battle" });
    expect(await stored()).toEqual(prep);
    fireEvent.click(button);
    await waitFor(async () => expect((await stored())?.phase).toBe("result"));
    const next = await stored();
    expect(next?.last?.payments?.length).toBeGreaterThan(0);
    expect(loadSavedRun(next).run).toEqual(next);
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    fireEvent.click(screen.getByRole("button", { name: /See results/ }));
    expect(screen.getByText("Reward breakdown")).toBeTruthy();
  });

  it("opens the old result without replay or payment and advances exactly once", async () => {
    const restored = loadSavedRun(result).run!;
    expect(restored).toEqual(result);
    expect(battle(restored, P47)).toBe(restored);
    await mount(result);
    const next = await screen.findByRole("button", { name: /Next node/ });
    expect(screen.queryByRole("radiogroup", { name: "Battle speed" })).toBeNull();
    expect(await stored()).toEqual(result);
    fireEvent.click(next);
    const expected = settle(advance(restored, P47), P47);
    await waitFor(async () => expect((await stored())?.node).toBe(result.node + 1));
    expect(await stored()).toEqual(expected);
  });

  it("renders the 2.0.1 viewer and marks legacy forecasts as estimates", async () => {
    const old = loadSavedRun(result).run!;
    const view = render(<BattleView title="Old battle" timeline={old.last!.timeline!} onDone={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(screen.getByRole("button", { name: /See results/ })).toBeTruthy();
    view.unmount();
    await mount({ ...result, last: { ...result.last, express: { collisions: 1, bonus: 0.2 },
      elation: { instants: 1, ahaSpd: 100, punchlineStart: 0, punchlinePeak: 5, luckyStrikes: 0, participants: [], share: 0.1 } } });
    expect(await screen.findByText(/older estimate/)).toBeTruthy();
    expect(screen.getByText(/estimate from an older version/)).toBeTruthy();
  });

  it("explains and clears the unusable save without granting orbs and can start fresh", async () => {
    await mount(unusable);
    expect((await screen.findByRole("alert")).textContent).toMatch(/ended without completion rewards/);
    expect(await stored()).toBeNull();
    expect(await kvGet("cwAdvantage", null)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Start run" }));
    await waitFor(async () => expect((await stored())?.phase).toBe("environment"));
    expect(screen.queryByRole("alert")).toBeNull();
    expect((await stored())?.last).toBeNull();
  });

  it("rejects corrupt nested values before any component or completion effect can use them", async () => {
    const bad = [
      { on: [{ ...result.on[0], items: [null] }, ...result.on.slice(1)] },
      { strategies: [{ ...result.strategies[0], effect: {} }] },
      { offers: { supply: [{ name: "Welt", cost: 2, item: "x", stars: -1 }] } },
      { plotArmor: { ...result.plotArmor, holders: [null] } },
      { tsr: { tp: 1 } }, { escapade: { ...result.escapade, history: {} } },
      { last: { ...result.last, elation: { participants: false } } },
      { last: { ...result.last, timeline: { ...result.last.timeline, events: [null] } } },
      { last: { ...result.last, timeline: { ...result.last.timeline, units: [{ ...result.last.timeline.units[0], phases: 1e12 }] } } },
      { plane: -1 }, { node: 500 }, { last: null }, { phase: "over", result: "cleared" },
      { phase: "prep" }, { last: { ...result.last, express: { collisions: 1 } } },
      { last: { ...result.last, timeline: { ...result.last.timeline, events: [] } } },
    ];
    for (const change of bad) expect(loadSavedRun({ ...result, ...change }).run).toBeNull();
    await mount({ ...result, phase: "over", result: "defeated", hp: 0, ...bad[7] });
    await screen.findByRole("alert");
    expect(await stored()).toBeNull();
    expect(await kvGet("cwAdvantage", null)).toBeNull();
  });

  it("keeps the settled final report and pays completion orbs once across reloads", async () => {
    const final = playFull47(false);
    expect(final.phase).toBe("over");
    const view = await mount(final);
    await screen.findByText(/Phantasmal Orbs for the Advantage Layout/);
    const layout = () => kvGet<{ paid: string[]; orbs: number } | null>("cwAdvantage", null);
    await waitFor(async () => expect((await layout())?.paid).toEqual([`${final.seed}|${final.rank}`]));
    const paid = await layout();
    view.unmount();
    render(<RunSim pack={P47} />);
    await screen.findByText("Reward breakdown");
    expect(await stored()).toEqual(final);
    expect(await layout()).toEqual(paid);
  });

  it("round trips a current run before and after every fight", () => {
    let count = 0;
    playFull47(false, (after, before) => {
      for (const state of [before, after]) {
        const json = JSON.parse(JSON.stringify(state));
        expect(loadSavedRun(json).run).toEqual(json);
        count++;
      }
    });
    expect(count).toBeGreaterThan(2);
  });
});
