// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { BattleView } from "../../components/currencywars/BattleView";
import { RunSim } from "../../components/currencywars/RunSim";
import { kvGet, kvSet } from "../db";
import { simulateFight, type FightIn } from "../currencywars/engine";
import { chooseProtagonist, eligible } from "../currencywars/plotArmor";
import {
  advance, battle, buy, buyXp, chooseEnvironment, choosePlotArmor, moveUnit, newRun, pickStrategy, pickSupply, pickTea, settle, skipSupply, type RunState,
} from "../currencywars/run";
import { loadSavedRun } from "../currencywars/savedRun";
import { COMPANIONS } from "../currencywars/voyageCompanions";
import { createRng } from "../warp/simulator";
import { fa, fe, P47, PACK, playFull47 } from "./fixtures/cw/packs";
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

  it("shows the cycle from the Action Value left, before the fight and while it plays (stage 2, defect 10)", async () => {
    // Before stage 2 the preparation line read "countdown 250 Action Value (2 cycles)" here, and the viewer counted
    // cycles from elapsed time alone (cycle 1 for the first 100, 2 for the next), whatever was left on the clock.
    const order = () => screen.getByLabelText("Turn order").textContent!.replace(/\s+/g, " ");
    const fight = (limit: number | null, extra: Partial<FightIn> = {}) => simulateFight({
      allies: [fa("A", 1)], enemies: [fe("Wall", 1e6, { atk: 0 })], limit, reviveCost: 15, boss: false, flat: true, ...extra,
    }, createRng("cw3:countdown:view"));
    // Preparation: the 2.0.1 save stands at the first node of the Second Plane, whose countdown is 125.
    const board = await mount(prep);
    expect((await screen.findByText(/countdown 125 Action Value/)).textContent).toContain("countdown 125 Action Value (cycle 1: 25, then cycle 0: 100)");
    expect(screen.queryByText(/2 cycles/)).toBeNull();
    board.unmount();
    // Playback: 180 opens at cycle 1 with 80, and ends in cycle 0 with nothing left.
    let view = render(<BattleView title="Boss" timeline={fight(180)} onDone={() => {}} />);
    expect(order()).toContain("Cycle 1· 80 AV left in it");
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(order()).toContain("Cycle 0· 0 AV left in it");
    view.unmount();
    // A penalty moves the marker with no time gone by: 103 less a memosprite's 5 is 98, already the last cycle.
    view = render(<BattleView title="Charged" timeline={fight(103, { affixes: ["Caught in Recollection"], summoned: 1 })} onDone={() => {}} />);
    expect(order()).toContain("Cycle 0· 98 AV left in it");
    view.unmount();
    // The same fight without the affix is still in cycle 1 at that moment.
    view = render(<BattleView title="Plain" timeline={fight(103, { summoned: 1 })} onDone={() => {}} />);
    expect(order()).toContain("Cycle 1· 3 AV left in it");
    view.unmount();
    // A Reward fight has no countdown and shows no cycle.
    view = render(<BattleView title="Reward" timeline={fight(null, { enemies: [fe("Chest", 50, { atk: 0 })] })} onDone={() => {}} />);
    expect(order()).toContain("Cycle –· no countdown");
    view.unmount();
    // A fight saved by 2.0.1 keeps its doubled 250 and is still shown (above 200 left: ASSUMED to read cycle 1).
    render(<BattleView title="Old battle" timeline={loadSavedRun(result).run!.last!.timeline!} onDone={() => {}} />);
    expect(order()).toContain("Cycle 1· 150 AV left in it");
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

  it("decodes every report and fight 2.0.1 recorded, and every one recorded now, inside a saved result", () => {
    // The frozen result save holds one report. A player's save can hold any: the 48 boards of the frozen baseline as
    // 2.0.1 reported them (forecast Elation and Express numbers, no payments, no event ids) and as they are reported now.
    const file = (name: string) => JSON.parse(readFileSync(join(process.cwd(), "src/lib/__tests__/fixtures/cw", name), "utf8"));
    type Row = { name: string; report: object; fight: object };
    const sets: [string, Row[]][] = [["2.0.1", file("baseline-2.0.1.json").golden.records.scenarios], ["now", file("golden-fights.json").scenarios]];
    for (const [when, rows] of sets) {
      expect(rows.length).toBe(48);
      for (const row of rows) {
        const value = { ...result, last: { ...row.report, timeline: row.fight } };
        const got = loadSavedRun(value);
        expect(got.error, `${when} ${row.name}`).toBeUndefined();
        expect(got.run?.last, `${when} ${row.name}`).toEqual(value.last);
      }
    }
  });

  it("keeps a saved report whose fight has Counters, rejects a damaged Counter event and plays it back (stage 2)", async () => {
    // The stage 2 character fights hold the event kind added with the dispatcher: "counter", with the attack it answers.
    const file = JSON.parse(readFileSync(join(process.cwd(), "src/lib/__tests__/fixtures/cw/golden-stage2.json"), "utf8")) as { fights: { name: string; fight: { events: { kind: string; answers?: number; stacks?: number; text?: string }[] } }[] };
    let seen = 0;
    for (const row of file.fights) {
      const value = { ...result, last: { ...result.last, timeline: row.fight } };
      const got = loadSavedRun(value);
      expect(got.error, row.name).toBeUndefined();
      expect(got.run?.last?.timeline, row.name).toEqual(row.fight);
      seen += row.fight.events.filter((e) => e.kind === "counter" && Number.isInteger(e.answers) && Number.isInteger(e.stacks)).length;
    }
    expect(seen).toBeGreaterThan(20);
    // A Counter event with a damaged field is not a fight this version wrote: the save is refused, not repaired.
    const flatFight = file.fights.find((r) => r.name === "s2-dan-counter-flat")!.fight;
    const at = flatFight.events.findIndex((e) => e.kind === "counter");
    for (const bad of [{ answers: "5" }, { answers: Number.NaN }, { kind: "riposte" }]) {
      const events = flatFight.events.map((e, i) => (i === at ? { ...e, ...bad } : e));
      expect(loadSavedRun({ ...result, last: { ...result.last, timeline: { ...flatFight, events } } }).run, JSON.stringify(bad)).toBeNull();
    }
    // A Counter event says who answers whom, through which effect, with which attack, which attack it answers and
    // after how many: each is required, and the three numbers are whole and above zero. The first version of the
    // schema left them all optional, so an event with only its kind and its time loaded.
    const withCounter = (change: (e: Record<string, unknown>) => Record<string, unknown>) =>
      loadSavedRun({ ...result, last: { ...result.last, timeline: { ...flatFight, events: flatFight.events.map((e, i) => (i === at ? change({ ...e }) : e)) } } }).run;
    expect(withCounter((e) => e)).not.toBeNull();
    expect(withCounter((e) => ({ kind: "counter", t: e.t })), "only kind and t").toBeNull();
    for (const field of ["from", "to", "effect", "attack", "answers", "stacks"]) expect(withCounter((e) => { delete e[field]; return e; }), `without ${field}`).toBeNull();
    for (const bad of [{ attack: 0 }, { attack: 1.5 }, { answers: 0 }, { answers: -3 }, { stacks: 0 }, { stacks: 2.5 }, { effect: "" }, { from: "" }, { to: "" }])
      expect(withCounter((e) => ({ ...e, ...bad })), JSON.stringify(bad)).toBeNull();
    // The requirement is the Counter event's alone: another event keeps its optional fields, and a timeline with no
    // Counter event (every fight saved before stage 2) loads as it did.
    const noCounters = { ...flatFight, events: flatFight.events.filter((e) => e.kind !== "counter") };
    expect(loadSavedRun({ ...result, last: { ...result.last, timeline: noCounters } }).run?.last?.timeline).toEqual(noCounters);
    // The viewer plays the stored events back: the Counter is announced in the feed at its moment.
    const timeline = loadSavedRun({ ...result, last: { ...result.last, timeline: flatFight } }).run!.last!.timeline!;
    const counter = timeline.events.find((e) => e.kind === "counter")!;
    expect(counter.text).toBe("Dan Heng • Imbibitor Lunae answers Foe 1.5 after 5 attacks");
    render(<BattleView title="Counter" timeline={timeline} onDone={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /skip/i }));
    expect(screen.getByText(/Out of Action Value/)).toBeTruthy();
  });

  it("keeps a saved report whose fight has a memosprite, its arrival and its points, and rejects a damaged one (stage 2, defect 2)", () => {
    // A kit's summon writes two event kinds of its own ("summon", "resource") and names its owner and kind on its unit.
    type Ev = { kind: string; t: number; from?: string; to?: string; amount?: number; stacks?: number; text?: string };
    type Fight = { units: { id: string; name: string; summon?: { owner?: string; kind?: string } }[]; events: Ev[] };
    const file = JSON.parse(readFileSync(join(process.cwd(), "src/lib/__tests__/fixtures/cw/golden-stage2.json"), "utf8")) as { fights: { name: string; fight: Fight }[] };
    const fight = file.fights.find((r) => r.name === "s2-memosprite-points-extra-turn")!.fight;
    const save = (timeline: unknown) => loadSavedRun({ ...result, last: { ...result.last, timeline } });
    const got = save(fight);
    expect(got.error).toBeUndefined();
    expect(got.run?.last?.timeline).toEqual(fight);
    // What the decoder must not drop: the memosprite's owner and kind, who summons whom, and each change of the points.
    const shade = got.run!.last!.timeline!.units.find((u) => u.name === "Shade")!;
    expect(shade.summon).toMatchObject({ owner: "a1", kind: "memosprite" });
    const arrivals = fight.events.filter((e) => e.kind === "summon");
    expect(arrivals.map((e) => [e.t, e.from, e.to])).toEqual([[0, "a1", shade.id]]);
    const points = fight.events.filter((e) => e.kind === "resource");
    expect(points.length).toBeGreaterThan(3);
    expect(points.some((e) => e.amount! < 0 && e.stacks === 0)).toBe(true);
    // Damaged: an arrival with nobody arriving, points without a holder, an amount or a total, a fraction of a point,
    // a negative total, an owner that is no text. Refused, not repaired.
    const change = (kind: string, bad: (e: Record<string, unknown>) => Record<string, unknown>) => {
      const at = fight.events.findIndex((e) => e.kind === kind);
      return save({ ...fight, events: fight.events.map((e, i) => (i === at ? bad({ ...e }) : e)) }).run;
    };
    expect(change("summon", (e) => e)).not.toBeNull();
    for (const field of ["from", "to", "text"]) expect(change("summon", (e) => { delete e[field]; return e; }), `summon without ${field}`).toBeNull();
    for (const field of ["from", "to", "text", "amount", "stacks"]) expect(change("resource", (e) => { delete e[field]; return e; }), `resource without ${field}`).toBeNull();
    for (const bad of [{ amount: 1.5 }, { amount: "8" }, { stacks: -1 }, { stacks: 2.5 }, { to: "" }]) expect(change("resource", (e) => ({ ...e, ...bad })), JSON.stringify(bad)).toBeNull();
    expect(save({ ...fight, units: fight.units.map((u) => (u.name === "Shade" ? { ...u, summon: { ...u.summon, kind: "pet" } } : u)) }).run).toBeNull();
    expect(save({ ...fight, units: fight.units.map((u) => (u.name === "Shade" ? { ...u, summon: { ...u.summon, owner: 7 } } : u)) }).run).toBeNull();
    // A summon that disappears when its owner is knocked down writes a "dismiss" event (revision of task 4): kept
    // as it is, and refused without the owner, the summon or the sentence.
    const left = file.fights.find((r) => r.name === "s2-summon-leaves-and-advances")!.fight;
    const kept = save(left);
    expect(kept.error).toBeUndefined();
    expect(kept.run?.last?.timeline).toEqual(left);
    const bye = left.events.filter((e) => e.kind === "dismiss");
    expect(bye.map((e) => [e.from, e.to, e.text])).toEqual([["a0", "a2", "Bolt-Lord disappears: Bolt General was knocked down"]]);
    const at = left.events.indexOf(bye[0]);
    for (const field of ["from", "to", "text"] as const)
      expect(save({ ...left, events: left.events.map((e, i) => { if (i !== at) return e; const bad = { ...e }; delete bad[field]; return bad; }) }).run, `dismiss without ${field}`).toBeNull();
    // A fight saved before stage 2 has neither kind and no owner on its helpers: it loads as it did (the 48 boards above).
  });

  it("loads a current run unchanged from every phase it can be saved in", () => {
    // A save the decoder refuses ends the run without rewards, and a field it drops changes the run: neither may
    // happen to a run this version wrote. Every state of 44 runs (both packs, A0 and A2, each Voyage Companion,
    // with and without buying, half with an Advantage Layout) goes through JSON and the decoder.
    const phases = new Set<string>(), results = new Set<string>();
    let states = 0;
    const visit = (label: string, s: RunState) => {
      const json = JSON.parse(JSON.stringify(s));
      const got = loadSavedRun(json);
      expect(got.error, `${label}: ${s.phase} at P${s.plane + 1}-${s.node + 1} was refused`).toBeUndefined();
      expect(got.run, `${label}: ${s.phase} at P${s.plane + 1}-${s.node + 1} was altered`).toEqual(json);
      phases.add(s.phase);
      states++;
    };
    let n = 0;
    for (const pack of [PACK, P47]) for (const rank of ["A0-1", "A2-1"]) for (const companion of COMPANIONS) {
      const smart = n++ % 2 === 0, label = `${pack === PACK ? "PACK" : "P47"} ${rank} ${companion.name}`;
      let s = newRun(pack, `saved-${n}`, rank, { companion: companion.name, variant: companion.variants[n % companion.variants.length].id,
        advantage: n % 4 < 2 ? ["victory", "safety", "claims", "sustained-combat", "basic-armament"] : undefined });
      for (let guard = 0; guard < 600 && s.phase !== "over"; guard++) {
        visit(label, s);
        if (s.phase === "environment") s = chooseEnvironment(s, pack, 0);
        else if (s.phase === "teaBreak") s = pickTea(s, pack, 0);
        else if (s.phase === "plotArmor") s = s.plotArmor!.current!.uid === undefined ? chooseProtagonist(s, pack, eligible(s)[0].uid) : choosePlotArmor(s, pack, 0);
        else if (s.phase === "strategy") s = pickStrategy(s, pack, 0);
        else if (s.phase === "supply") { const next = pickSupply(s, pack, 0); s = next.phase === "supply" ? skipSupply(next, pack) : next; }
        else if (s.phase === "encounter") s = { ...s, phase: "prep", encounter: n % 3 ? "easy" : "hard" };
        else if (s.phase === "result") s = advance(s, pack);
        else {
          if (smart) {
            while (s.level < 8 && s.gold >= s.xpCost + 6) { const next = buyXp(s); if (next === s) break; s = next; }
            s.shop.forEach((slot, i) => { if (slot && s.gold - slot.cost >= 4) s = buy(s, pack, i); });
            for (let i = 0; i < s.bench.length; i++) {
              const u = s.bench[i];
              if (!u || !pack.info![u.name]) continue;
              const zone = pack.info![u.name].field === "off" ? "off" : "on";
              const free = s[zone].findIndex((x) => !x);
              if (free >= 0) s = moveUnit(s, { zone: "bench", index: i }, { zone, index: free });
            }
            visit(label, s);
          }
          s = battle(settle(s, pack), pack);
        }
      }
      expect(s.phase, label).toBe("over");
      visit(label, s);
      results.add(s.result!);
    }
    expect([...phases].sort()).toEqual(["encounter", "environment", "over", "plotArmor", "prep", "result", "strategy", "supply", "teaBreak"]);
    expect([...results].sort()).toEqual(["cleared", "defeated"]);
    expect(states).toBeGreaterThan(1500);
  }, 60_000);
});
