import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { simulateFight, type FightIn, type FightOut } from "../currencywars/engine";
import { CYCLE_AV, cycleMark, cycleText, remainingAv } from "../currencywars/fight/clock";
import { buildOpposition, countdown, type NodeKind, type OppositionContext } from "../currencywars/fight/opposition";
import { settleFight } from "../currencywars/fight/settlement";
import { battle, buildFight, countdownOf, countdownPartsOf, nodeKind, RULES, step, teamPower, type RunState } from "../currencywars/run";
import { avLeftAt, type Timeline } from "../currencywars/timeline";
import { createRng } from "../warp/simulator";
import { fa, fe } from "./fixtures/cw/packs";
import { SCENARIOS, SP } from "./fixtures/cw/scenarios";

/**
 * Defect 10: a node's countdown is the wiki's Action Value, whole. Until stage 2 it was twice that.
 *
 * Every test here fails on the code before the change: the table tests on the doubled numbers (300 and 360 where the
 * game has 150 and 180), the rest because there was no cycle marker to read.
 */

/** The wiki's table, written out again here so the test does not read the number it checks: [other nodes, Boss] per plane. */
const WIKI = [[150, 180], [125, 150], [100, 150]];
const FIGHTS: NodeKind[] = ["Strategy", "Combat", "Encounter", "Boss"];

const board = (name: string) => SCENARIOS.find((x) => x.name === name)!.state();
/** A real squad in preparation at any node. From A2 on, Encounter nodes are Encounters. */
const at = (plane: number, node: number, extra: Partial<RunState> = {}): RunState => {
  const s: RunState = { ...board("main-combat-p1-elite"), rank: "A2-1", plane, node, ...extra };
  return RULES.planes[plane][node] === "Encounter" ? { ...s, encounter: s.encounter ?? "easy" } : s;
};
const everyNode = () => RULES.planes.flatMap((nodes, plane) => nodes.map((_, node) => [plane, node] as const));
const input = (s: RunState) => { const [state, rng] = step(s); return buildFight(state, SP, teamPower(state, SP), nodeKind(state), rng).input; };

const play = (limit: number | null, extra: Partial<FightIn> = {}) => simulateFight({
  allies: [fa("A", 1)], enemies: [fe("Wall", 1e6, { atk: 0 })], limit, reviveCost: 15, boss: false, flat: true, ...extra,
}, createRng("cw3:countdown"));
const ends = (o: FightOut) => o.events.filter((e) => e.kind === "end");
const cut = (o: FightOut) => o.events.filter((e) => e.av).map((e) => [e.t, e.cause, e.av]);
/** The last thing recorded is the one end, nothing is dated after it, and no turn was taken after it. */
function endsOnceAt(o: FightOut, t: number) {
  expect(ends(o)).toHaveLength(1);
  expect(o.events.at(-1)!.kind).toBe("end");
  expect([o.end, o.events.at(-1)!.t, Math.max(...o.events.map((e) => e.t))]).toEqual([t, t, t]);
  expect(o.turns!.filter((x) => x.t > t)).toEqual([]);
}

describe("the countdown is the wiki's Action Value, whole (defect 10)", () => {
  it("every plane and node kind gets the table's number, and the fight is given exactly that", () => {
    const seen = new Set<string>();
    for (const [plane, node] of everyNode()) {
      const s = at(plane, node), kind = nodeKind(s);
      if (kind === "Supply") continue;
      const want = kind === "Reward" ? null : WIKI[plane][kind === "Boss" ? 1 : 0];
      const where = `P${plane + 1}-${node + 1} ${kind}`;
      expect(countdownOf(s), where).toBe(want);
      expect(countdownPartsOf(s), where).toEqual(want === null ? null : { base: want, affix: 0, limit: want });
      expect(input(s).limit, where).toBe(want);
      seen.add(`${plane}:${kind}`);
    }
    // Nothing was skipped: every kind of fight on every plane, and the Reward nodes.
    for (const plane of [0, 1, 2]) for (const kind of [...FIGHTS, "Reward"]) expect(seen.has(`${plane}:${kind}`), `P${plane + 1} ${kind}`).toBe(true);
    // The played fight carries it too: the First Plane Boss has 180, and the time left is counted from there.
    const tl = battle(at(0, 8), SP).last!.timeline!;
    expect([tl.limit, avLeftAt(tl, 0)]).toEqual([180, 180]);
    expect("cycles" in RULES).toBe(false);
    expect(RULES.actionValue).toEqual(WIKI);
  });

  it("the same table at A0, where Encounter nodes are not Encounters", () => {
    for (const [plane, node] of everyNode()) {
      const s = { ...at(plane, node), rank: "A0-1", encounter: null }, kind = nodeKind(s);
      if (kind === "Supply") continue;
      expect(countdownOf(s), `P${plane + 1}-${node + 1} ${kind}`).toBe(kind === "Reward" ? null : WIKI[plane][kind === "Boss" ? 1 : 0]);
    }
  });

  it("Showdown Impending and Satisfying Brawl are each applied once, alone and together, on every plane", () => {
    // The wiki's text: Showdown Impending, Boss −30 and Encounter +20; Satisfying Brawl, Combat −30 and Boss +20.
    const SHOWDOWN: Partial<Record<NodeKind, number>> = { Boss: -30, Encounter: 20 };
    const BRAWL: Partial<Record<NodeKind, number>> = { Combat: -30, Strategy: -30, Boss: 20 };
    const cases: [string[], (kind: NodeKind) => number][] = [
      [["Showdown Impending"], (k) => SHOWDOWN[k] ?? 0],
      [["Satisfying Brawl"], (k) => BRAWL[k] ?? 0],
      [["Showdown Impending", "Satisfying Brawl"], (k) => (SHOWDOWN[k] ?? 0) + (BRAWL[k] ?? 0)],
      [["Satisfying Brawl", "Showdown Impending"], (k) => (SHOWDOWN[k] ?? 0) + (BRAWL[k] ?? 0)],
    ];
    const moved = new Set<number>();
    for (const [plane, node] of everyNode()) for (const [affixes, delta] of cases) {
      const plain = at(plane, node), s = at(plane, node, { affixes }), kind = nodeKind(s);
      if (kind === "Supply") continue;
      const where = `${affixes.join(" + ")} at P${plane + 1}-${node + 1} ${kind}`;
      if (kind === "Reward") { expect(countdownPartsOf(s), where).toBeNull(); continue; }
      const base = WIKI[plane][kind === "Boss" ? 1 : 0], want = delta(kind);
      expect(countdownPartsOf(s), where).toEqual({ base, affix: want, limit: base + want });
      const fight = input(s);
      expect(fight.limit, where).toBe(base + want);
      // The clock moves; the HP to remove does not (it is sized from the base).
      expect(fight.enemies.map((e) => e.hp), where).toEqual(input(plain).enemies.map((e) => e.hp));
      moved.add(want);
    }
    expect([...moved].sort((a, b) => a - b)).toEqual([-30, -10, 0, 20]);
    // The shortest countdown there is: a Third Plane Combat node under Satisfying Brawl. The floor of 50 (ASSUMED) is never reached.
    expect(countdownOf(at(2, 0, { affixes: ["Satisfying Brawl"] }))).toBe(70);
    expect(countdown("Combat", [60, 60], ["Satisfying Brawl"])).toEqual({ base: 60, affix: -30, limit: 50 });
  });

  it("enemy HP still comes from the same formula: in proportion to the node's own Action Value, never to the limit", () => {
    const ctx = (base: number, affix = 0): OppositionContext => ({
      kind: "Combat", plane: 0, countdown: { base, affix, limit: base + affix }, boost: { atk: 0, hp: 0, spd: 0 },
      active: [], siphoned: 0, frenzied: false, companion: 1, weakened: 0, strength: 100, trotterMult: 1,
      opponent: { name: "Test", normals: ["A", "B"], elites: ["C"], bosses: ["D"] }, hardEncounter: false, lastCombat: false,
    });
    const hp = (c: OppositionContext) => buildOpposition(c, () => 0.25).enemies.map((e) => e.hp);
    const whole = hp(ctx(150)), doubled = hp(ctx(300));
    expect(whole.length).toBeGreaterThan(0);
    // What the fight was sized for before stage 2 is exactly twice what it is sized for now.
    doubled.forEach((x, i) => expect(x).toBeCloseTo(2 * whole[i], 6));
    expect(hp(ctx(150, -30))).toEqual(whole);
    expect(hp(ctx(150, 20))).toEqual(whole);
  });
});

describe("the cycle marker is read from the Action Value left", () => {
  it("above 100 left it shows cycle 1 and the excess, otherwise cycle 0 and what is left", () => {
    expect(CYCLE_AV).toBe(100);
    // The four starts on the recording's table: 180, 150 and 125 open in cycle 1; 100 (Third Plane, ASSUMED) is one cycle.
    expect([180, 150, 125, 100].map(cycleMark)).toEqual([{ cycle: 1, av: 80 }, { cycle: 1, av: 50 }, { cycle: 1, av: 25 }, { cycle: 0, av: 100 }]);
    // The boundary: 100 left is already the last cycle, anything above it is not.
    expect([105, 101, 100.5, 100, 99.5, 96].map(cycleMark)).toEqual([
      { cycle: 1, av: 5 }, { cycle: 1, av: 1 }, { cycle: 1, av: 0.5 }, { cycle: 0, av: 100 }, { cycle: 0, av: 99.5 }, { cycle: 0, av: 96 }]);
    expect([1, 0, -3].map(cycleMark)).toEqual([{ cycle: 0, av: 1 }, { cycle: 0, av: 0 }, { cycle: 0, av: 0 }]);
    // Affix countdowns: 200 (First Plane Boss under Satisfying Brawl) and 70 (Third Plane Combat under it).
    expect([200, 70].map(cycleMark)).toEqual([{ cycle: 1, av: 100 }, { cycle: 0, av: 70 }]);
    // No countdown, no marker.
    expect(cycleMark(null)).toBeNull();
  });

  it("the words used before a fight say the same thing", () => {
    expect(cycleText(180)).toBe("cycle 1: 80, then cycle 0: 100");
    expect(cycleText(125)).toBe("cycle 1: 25, then cycle 0: 100");
    expect(cycleText(100)).toBe("cycle 0: 100");
    expect(cycleText(70)).toBe("cycle 0: 70");
  });

  it("a memosprite's charge moves 103 to 98: from cycle 1 into cycle 0, with no time gone by", () => {
    const o = play(103, { affixes: ["Caught in Recollection"], summoned: 1 });
    expect(cycleMark(o.limit)).toEqual({ cycle: 1, av: 3 });
    expect(cut(o)).toEqual([[0, "Caught in Recollection", 5]]);
    expect(avLeftAt(o, 0)).toBe(98);
    expect(cycleMark(avLeftAt(o, 0))).toEqual({ cycle: 0, av: 98 });
    // Time then takes the rest. Elapsed time and the penalty stay two separate numbers: 98 and 5.
    expect(cycleMark(avLeftAt(o, 50))).toEqual({ cycle: 0, av: 48 });
    expect([o.limit, o.end, o.penalty, o.avLeft, o.won]).toEqual([103, 98, 5, 0, false]);
    expect(o.penalties).toEqual([{ t: 0, cause: "Caught in Recollection", amount: 5, actor: undefined }]);
    endsOnceAt(o, 98);
    // Nobody is fast enough to act in 98 Action Value at base SPD: the first turns would have come at 100.
    expect(o.turns).toEqual([]);
    // Without the affix nothing is taken, and the same fight is still in cycle 1 at the start.
    const plain = play(103, { summoned: 1 });
    expect([cycleMark(avLeftAt(plain, 0)), plain.end, plain.penalty]).toEqual([{ cycle: 1, av: 3 }, 103, 0]);
  });
});

describe("a countdown used up ends the fight once", () => {
  const assassin = (name = "Assassin") => fe(name, 1e6, { spd: 200, assassin: "time" as const });

  it("a Time Assassin's 7 with 6 left leaves 0: one end, settled once, and nobody acts after it", () => {
    // SPD 200 acts at 50. With 56 on the clock, 6 are left when the blow lands. A second Assassin is due at the same
    // moment and an ally a moment later (50.25): neither may act.
    const o = play(56, { allies: [fa("Late", 1, 0.99)], enemies: [assassin("First"), assassin("Second")] });
    expect(avLeftAt(o, 49.999)).toBeCloseTo(6.001, 9);
    expect(remainingAv(56, 50, 0)).toBe(6);
    expect(cut(o)).toEqual([[50, "Time Assassin", 7]]);
    expect([avLeftAt(o, 50), o.avLeft, o.penalty, o.won]).toEqual([0, 0, 7, false]);
    expect(cycleMark(o.avLeft)).toEqual({ cycle: 0, av: 0 });
    endsOnceAt(o, 50);
    expect(o.turns).toEqual([{ t: 50, id: "e0" }]);
    expect(o.events.filter((e) => e.kind === "hit")).toEqual([]);
    // The settlement reads the record up to its end, and gives the engine's own numbers.
    const facts = settleFight(o);
    expect([facts.won, facts.end, facts.penalty, facts.avLeft, facts.falls]).toEqual([false, 50, 7, 0, 0]);
    // Anything written after the end is not part of the fight: the settlement is the same.
    const more: Timeline = { ...o, events: [...o.events, { t: 50, kind: "boon", av: 7, cause: "Time Assassin", text: "late" }, { t: 60, kind: "end", text: "again" }] };
    expect(settleFight(more)).toEqual(facts);
  });

  it("time and a penalty that run out at the same moment make one end", () => {
    // Exactly 7 left for a 7: the penalty alone empties the clock.
    const exact = play(57, { enemies: [assassin("First"), assassin("Second")] });
    expect([remainingAv(57, 50, 0), cut(exact), exact.avLeft]).toEqual([7, [[50, "Time Assassin", 7]], 0]);
    endsOnceAt(exact, 50);
    expect(exact.turns).toEqual([{ t: 50, id: "e0" }]);
    // The last moment of the countdown is still in time: the blow lands with nothing left, and takes nothing more.
    const both = play(50, { enemies: [assassin("First"), assassin("Second")] });
    expect([remainingAv(50, 50, 0), both.avLeft, both.won]).toEqual([0, 0, false]);
    endsOnceAt(both, 50);
    expect([cut(both), both.turns]).toEqual([[[50, "Time Assassin", 7]], [{ t: 50, id: "e0" }]]);
    expect(settleFight(both).avLeft).toBe(0);
    // A killing blow at that same moment: the fall's penalty and the end of time together, still one end.
    const fall = play(50, { allies: [fa("Glass", 1, 0, { maxHp: 1 })], enemies: [fe("Brute", 1e6, { atk: 5000, spd: 200 })] });
    expect([fall.falls, fall.avLeft, fall.won]).toEqual([1, 0, false]);
    endsOnceAt(fall, 50);
    for (const o of [exact, both, fall]) {
      const facts = settleFight(o);
      expect([facts.won, facts.end, facts.penalty, facts.avLeft, facts.falls]).toEqual([o.won, o.end, o.penalty, o.avLeft, o.falls]);
    }
  });

  it("the run charges a fight that ran out once", () => {
    // Time Assassin and Squad Life Assassin at a First Plane Combat node (150).
    const s = board("main-affix-time-assassin");
    const after = battle(s, SP), report = after.last!, tl = report.timeline! as FightOut;
    expect([tl.limit, report.won, tl.avLeft]).toEqual([150, false, 0]);
    expect(ends(tl)).toHaveLength(1);
    expect(tl.events.at(-1)!.kind).toBe("end");
    expect(tl.penalty).toBeGreaterThan(0);
    expect(tl.end).toBe(tl.limit! - tl.penalty);
    expect(after.hp).toBe(s.hp - report.hpLost);
    expect(after.phase).not.toBe("prep");
  });
});

describe("what the countdown does not touch", () => {
  it("a Reward fight has no countdown, no marker and nothing to take a penalty from", () => {
    const o = play(null, { affixes: ["Caught in Recollection"], summoned: 2, enemies: [fe("Chest", 50, { atk: 0 })] });
    expect([o.limit, o.avLeft, o.penalty, o.won]).toEqual([null, null, 0, true]);
    expect(o.penalties).toEqual([{ t: 0, cause: "Caught in Recollection", amount: 0, actor: undefined, waived: 10, reason: "no countdown" }]);
    expect([cycleMark(avLeftAt(o, 0)), cycleMark(o.avLeft)]).toEqual([null, null]);
    const reward = battle(board("main-reward-p1"), SP).last!;
    expect([reward.kind, reward.timeline!.limit, cycleMark(avLeftAt(reward.timeline!, 0))]).toEqual(["Reward", null, null]);
  });

  it("a fight saved before stage 2 keeps its doubled countdown and still reads", () => {
    const file = join(process.cwd(), "src/lib/__tests__/fixtures/cw/saved-runs-2.0.1/result-with-report.json");
    const saved = (JSON.parse(readFileSync(file, "utf8")) as { last: { timeline: Timeline } }).last.timeline;
    // A Second Plane node as 2.0.1 played it: 250, twice the table's 125. Nothing rewrites it.
    expect([saved.limit, saved.end]).toEqual([250, 250]);
    // ASSUMED reading of more than 200 left: cycle 1, with an excess above 100.
    expect(cycleMark(avLeftAt(saved, 0))).toEqual({ cycle: 1, av: 150 });
    expect(cycleMark(avLeftAt(saved, 150))).toEqual({ cycle: 0, av: 100 });
    expect(cycleMark(avLeftAt(saved, 250))).toEqual({ cycle: 0, av: 0 });
  });
});
