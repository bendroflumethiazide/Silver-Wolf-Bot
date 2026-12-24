import { describe, expect, it } from "vitest";
import { teamSize, deployed, autoArrange, teamPower, units, type RunState } from "../currencywars/run";
import { advise, adviceEffect, outlook, outlookScore, teamLab } from "../currencywars/advisor";
import { P49, u49, at49 } from "./fixtures/cw/run-subjects";

describe("Board tools: strongest line-up, the advisor and the team test bench", () => {
  it("Strongest line-up deploys the best characters in their positions, up to the team size, and keeps everyone", () => {
    // Kafka (5-cost, On-Field only) on the bench, Pearl (Off-Field) standing On-Field, a weak Welt deployed.
    const s = { ...at49([u49(1, "Pearl", 1), u49(2, "Welt", 1)]), level: 3, bench: [u49(3, "Kafka", 2), u49(4, "Jade", 1), u49(5, "Natasha", 1), ...Array(6).fill(null)] };
    const out = autoArrange(s, P49);
    expect(units(out).map((u) => u.uid).sort()).toEqual([1, 2, 3, 4, 5]);
    expect(deployed(out).length).toBe(teamSize(out));
    expect(out.on.some((u) => u?.name === "Kafka")).toBe(true);
    expect(out.off.some((u) => u?.name === "Jade")).toBe(true);
    expect(teamPower(out, P49).power).toBeGreaterThan(teamPower(s, P49).power);
    expect(teamPower(out, P49).idle).toEqual([]);
    // Already the best: nothing moves.
    const again = autoArrange(out, P49);
    expect(again.on).toEqual(out.on);
    expect(again.note).toMatch(/already deployed/);
    // Not during a fight result or a choice screen.
    expect(autoArrange({ ...s, phase: "result" }, P49).on).toEqual(s.on);
  });

  it("the advisor tries moves on a copy of the board and lists the ones that help the next fight", () => {
    const s = { ...at49([u49(1, "Welt", 1)]), level: 4, gold: 9, bench: [u49(3, "Kafka", 2), ...Array(8).fill(null)], bag: ["Folding Knife"],
      shop: [{ name: "Welt", cost: 1, stars: 1 }, { name: "Jade", cost: 5, stars: 1 }, null, null, null] } as RunState;
    const before = JSON.stringify(s);
    const a = advise(s, P49, 12);
    expect(JSON.stringify(s)).toBe(before); // the real run is untouched
    expect(a.now.fight).toBe(true);
    const arrange = a.list.find((x) => x.id === "arrange")!;
    expect(arrange.gain).toBeGreaterThan(0);
    for (const x of a.list) { expect(x.gain).toBeGreaterThan(0); expect(x.cost).toBeLessThanOrEqual(s.gold); expect(adviceEffect(x)).toMatch(/win chance|cleared|sooner|safer/); }
    const after = arrange.apply(s);
    expect(after.on.some((u) => u?.name === "Kafka")).toBe(true);
    expect(outlookScore(outlook(after, P49, 12))).toBeGreaterThan(outlookScore(a.now));
    // The same board gives the same answer (fixed luck).
    expect(advise(s, P49, 12).list.map((x) => x.id)).toEqual(a.list.map((x) => x.id));
    // Reminders that need no fight.
    expect(advise({ ...s, gold: 18 }, P49, 6).tips.join(" ")).toMatch(/2 more gold reaches 20/);
    expect(advise({ ...s, bag: ["Blue Crystal Ore"] }, P49, 6).tips.join(" ")).toMatch(/1 Crystal Ore unopened/);
  });

  it("the test bench gives a team's win rate in a fight and the Boss of each plane; a stronger team does at least as well", () => {
    const weak = teamLab(P49, [{ name: "Welt", stars: 1, place: "on" }], "A0-1", 8, 10);
    const strong = teamLab(P49, [{ name: "Kafka", stars: 3, place: "on" }, { name: "Feixiao", stars: 3, place: "on" }, { name: "Jade", stars: 3, place: "off" }, { name: "Welt", stars: 3, place: "off" }], "A0-1", 8, 10);
    expect(weak.map((r) => `${r.plane}${r.kind}`)).toEqual(["0Combat", "0Boss", "1Combat", "1Boss", "2Combat", "2Boss"]);
    for (const r of [...weak, ...strong]) { expect(r.win).toBeGreaterThanOrEqual(0); expect(r.win).toBeLessThanOrEqual(1); }
    const sum = (rows: typeof weak) => rows.reduce((n, r) => n + r.win + r.cleared, 0);
    expect(sum(strong)).toBeGreaterThan(sum(weak));
    // The Store level limits how many fight: at level 3 only three of four take the field.
    const few = teamLab(P49, [{ name: "Kafka", stars: 3, place: "on" }, { name: "Feixiao", stars: 3, place: "on" }, { name: "Jade", stars: 3, place: "off" }, { name: "Welt", stars: 3, place: "off" }], "A0-1", 3, 10);
    expect(sum(few)).toBeLessThanOrEqual(sum(strong));
  });
});
