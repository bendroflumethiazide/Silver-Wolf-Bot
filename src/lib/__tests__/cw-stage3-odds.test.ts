import { describe, expect, it, vi } from "vitest";
import * as random from "../warp/simulator";
import { advise, outlook } from "../currencywars/advisor";
import * as engine from "../currencywars/engine";
import { ESCAPADE_ASSUMED } from "../currencywars/escapade";
import { battle, buildFight, fightOdds, ITEM_ASSUMED, nodeKind, ODDS_TRIALS, teamPower, type RunState } from "../currencywars/run";
import { SCENARIOS, SP } from "./fixtures/cw/scenarios";

const board = (name = "main-twin-dragons") => SCENARIOS.find(sc => sc.name === name)!.state();
const fauna = (seed: string): RunState => ({ ...board(), seed, advantage: ["fauna"] });

// Independent replays. Use the fixture's original 40 page trials even when testing the old report.
function replay(s: RunState, mode: "page" | "advisor", known?: boolean, n = 40, virusRate = 0) {
  const tp = teamPower(s, SP);
  let win = 0, cleared = 0, falls = 0, end = 0, trotters = 0;
  for (let i = 0; i < n; i++) {
    const seed = mode === "page" ? `${s.seed}:${s.tick}:odds:${i}` : `advisor:${s.seed}:${s.plane}-${s.node}:${i}`;
    const roll = random.createRng(`${seed}:trotter`);
    const trotter = known ?? ((!!s.escapade?.trotters && roll() < ESCAPADE_ASSUMED.trotterChance)
      || (!!s.advantage?.includes("fauna") && roll() < 0.15) || (virusRate > 0 && roll() < virusRate));
    const rng = random.createRng(seed);
    const out = engine.simulateFight(buildFight(s, SP, tp, nodeKind(s), rng, trotter).input, rng);
    trotters += +trotter;
    win += +out.won; cleared += out.cleared; falls += out.falls; end += out.end;
  }
  return { trotters, odds: { win: win / n, cleared: cleared / n, falls: falls / n, end: end / n } };
}

describe("seeded odds", () => {
  it("reports the same ordinary trials that the page played in preparation", () => {
    const s = board();
    expect(battle(s, SP).last!.chance).toBe(fightOdds(s, SP, 40).win);
    expect(ODDS_TRIALS).toBe(40);
    expect(fightOdds(s, SP)).toEqual(replay(s, "page", false, 30).odds);
  });

  it.each([["odds0", true], ["odds2", false]] as const)("conditions the report for %s on the real result %s", (seed, known) => {
    const s = fauna(seed);
    const report = battle(s, SP).last!;
    expect(report.trotter).toBe(known);
    const expected = replay(s, "page", known).odds;
    expect(report.chance).toBe(expected.win);
    expect(fightOdds(s, SP, 40, teamPower(s, SP), known)).toEqual(expected);
    expect(expected).not.toEqual(replay(s, "page").odds);
  });

  it("mixes Trotters into the preview independently of the real fight", () => {
    const s = fauna("odds0");
    const before = battle(s, SP);
    const mixed = replay(s, "page");
    expect(mixed.trotters).toBeGreaterThan(0);
    expect(mixed.trotters).toBeLessThan(40);
    expect(fightOdds(s, SP, 40)).toEqual(mixed.odds);
    expect(battle(s, SP)).toEqual(before);
  });

  it("neither preview opens the real stream and the report opens it only for the actual roll", () => {
    const s = fauna("odds0");
    const hidden = `${s.seed}:trotter:${s.tick + 1}`;
    const streams = vi.spyOn(random, "createRng");
    try {
      fightOdds(s, SP);
      outlook(s, SP);
      expect(streams).not.toHaveBeenCalledWith(hidden);
      battle(s, SP);
      expect(streams.mock.calls.filter(([seed]) => seed === hidden)).toHaveLength(1);
    } finally { streams.mockRestore(); }
  });

  it("samples Bubble Wolf and fauna with the same luck across advisor candidates", () => {
    const s = fauna("odds2");
    s.escapade = { ...s.escapade!, trotters: true };
    const mixed = replay(s, "advisor");
    expect(mixed.trotters).toBeGreaterThan(0);
    expect(mixed.trotters).toBeLessThan(40);
    expect(outlook(s, SP, 40)).toMatchObject(mixed.odds);
    expect(outlook({ ...s, tick: s.tick + 1 }, SP, 40)).toEqual(outlook(s, SP, 40));
  });

  it.each(["Trotter Virus", "Trotter Virus+"])("preserves the real Bubble Wolf, fauna, %s stream and order", item => {
    const s = fauna("stacked");
    s.escapade = { ...s.escapade!, trotters: true };
    s.on[1]!.items = [item];
    const rate = item.endsWith("+") ? ITEM_ASSUMED.trotterVirusPlus : ITEM_ASSUMED.trotterVirus;
    const hits = new Set<string>();
    for (let tick = 0; tick < 36; tick++) {
      const roll = random.createRng(`${s.seed}:trotter:${tick + 1}`);
      const source = roll() < ESCAPADE_ASSUMED.trotterChance ? "wolf" : roll() < 0.15 ? "fauna" : roll() < rate ? "virus" : "none";
      hits.add(source);
      expect(battle({ ...s, tick }, SP).last!.trotter).toBe(source !== "none");
    }
    expect(hits.size).toBe(4);
    for (const node of [5, 6]) expect(battle({ ...s, node }, SP).last!.trotter).toBe(false); // Reward and Boss
    expect(fightOdds(s, SP, 40)).toEqual(replay(s, "page", undefined, 40, rate).odds);
    expect(outlook(s, SP, 40)).toMatchObject(replay(s, "advisor", undefined, 40, rate).odds);
  });

  it("rolls the first Elation hit's Lucky Strike separately in each trial, repeatably", () => {
    const s = board("elation-bond3-aha1");
    const spy = vi.spyOn(engine, "simulateFight");
    try {
      const luck = () => {
        spy.mockClear();
        fightOdds(s, SP, 12);
        return spy.mock.results.map(({ value }) => {
          const hit = (value as ReturnType<typeof engine.simulateFight>).events.find(e => e.kind === "hit" && e.effect?.endsWith(":elation"));
          expect(hit).toBeDefined();
          return !!hit!.lucky;
        });
      };
      const first = luck();
      expect(first).toHaveLength(12);
      expect(new Set(first).size).toBe(2);
      expect(luck()).toEqual(first);
    } finally { spy.mockRestore(); }
  });
});

describe("advisor from a Reward node", () => {
  it("uses the same 24 fight and Trotter seeds for each candidate at the forecast node", () => {
    const s: RunState = { ...fauna("options"), bag: ["Folding Knife"], layout: [[], ["Reward", "Supply", "Strategy", "Combat", "Boss"]] };
    const rng = vi.spyOn(random, "createRng");
    try {
      const a = advise(s, SP);
      expect([a.node, a.next, a.trials]).toEqual([2, "Strategy", 24]);
      const calls = rng.mock.calls.map(([k]) => String(k)).filter(k => k.startsWith("advisor:"));
      const expected = Array.from({ length: 24 }, (_, i) => `advisor:options:1-2:${i}`);
      // Besides the current squad and auto-arrange, at least one item placement must be played.
      for (const suffix of ["", ":trotter"]) {
        const seeds = calls.filter(k => k.endsWith(":trotter") === !!suffix);
        expect(seeds.length).toBeGreaterThanOrEqual(3 * 24);
        for (let i = 0; i < seeds.length; i += 24) expect(seeds.slice(i, i + 24)).toEqual(expected.map(k => k + suffix));
      }
    } finally { rng.mockRestore(); }
  });

  it("looks past nodes converted to Rewards by Planet of Entertainment on entry", () => {
    const s: RunState = {
      ...board(), gold: 180, layout: [[], ["Reward", "Supply", "Strategy", "Combat", "Boss"]],
      strategies: [{ name: "Resolution: Planet of Entertainment", rarity: "Prismatic", planes: [1], effect: "" }],
      shop: [{ name: "Kafka", cost: 5, stars: 1 }],
    };
    const after = battle(s, SP);
    expect(after.layout![1]).toEqual(["Reward", "Reward", "Reward", "Reward", "Boss"]);
    const report = advise(s, SP);
    expect([report.next, report.node]).toEqual(["Boss", 4]);
    expect(report.now).toEqual(outlook({ ...s, layout: after.layout, node: 4 }, SP, 24));
    expect(report.list.some(a => a.id === "buy-0")).toBe(false);
    expect(report.tips.join(" ")).toContain("less than 180 gold");
    expect(advise({ ...s, gold: 185 }, SP).tips.join(" ")).not.toContain("less than 180 gold");
    expect(advise({ ...s, gold: 179 }, SP)).toMatchObject({ next: "Strategy", node: 2 });
  });

  it("skips Supply and selects Strategy before Combat", () => {
    const s: RunState = { ...board(), layout: [[], ["Reward", "Supply", "Strategy", "Combat", "Boss"]] };
    const advice = advise(s, SP, 5);
    expect(advice.next).toBe("Strategy");
    expect(advice.now).toEqual(outlook({ ...s, node: 2 }, SP, 5));
  });

  it("has no fight if only Reward and Supply remain", () => {
    const s: RunState = { ...board(), layout: [[], ["Reward", "Supply", "Reward"]] };
    expect(advise(s, SP, 5)).toMatchObject({ next: "Reward", now: { fight: false, limit: null }, list: [] });
  });
});
