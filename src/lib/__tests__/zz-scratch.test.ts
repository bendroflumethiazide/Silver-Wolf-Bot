import { it } from "vitest";
import { simulateFight as oldFight } from "../currencywars/zz-old-engine";
import { simulateFight } from "../currencywars/engine";
import { createRng } from "../warp/simulator";
import { fa, fe } from "./fixtures/cw/packs";
import { buildGolden, clearCohort, SCENARIOS, recordScenario } from "./fixtures/cw/scenarios";
it("scratch", () => {
  buildGolden();
  for (const smart of [true, false]) { const c = clearCohort(smart) as unknown; console.log("COHORT", smart, JSON.stringify(c).slice(0, 900)); }
  const glass = (limit: number) => ({ allies: [fa("Glass", 1, 0, { maxHp: 50 })], enemies: [fe("Brute", 1e6, { atk: 500, spd: 200 })], limit, reviveCost: 35, boss: false });
  for (const limit of [300, 140]) { const o = oldFight(glass(limit) as never, createRng("k")), n = simulateFight(glass(limit), createRng("k")); console.log("GLASS", limit, "old end", o.end, "falls", o.falls, "maxT", Math.max(...o.events.map((e) => e.t)), "last", o.events.at(-1)!.kind, "| new end", n.end, "falls", n.falls, "avLeft", n.avLeft); }
  const time = { allies: [fa("A", 1)], enemies: [fe("Wall", 1e6), fe("Time Assassin", 1e6, { assassin: "time", atk: 0 })], limit: 300, reviveCost: 15, boss: false, flat: true };
  const to = oldFight(time as never, createRng("af")), tn = simulateFight(time, createRng("af")); console.log("TIME old", to.end, to.penalty, "new", tn.end, tn.penalty);
  for (const name of ["main-boss-p1", "main-affix-showdown-boss", "main-affix-brawl-boss", "main-combat-p1", "main-affix-brawl-combat", "main-encounter-easy", "main-affix-showdown-encounter"]) {
    const scn = SCENARIOS.find((x) => x.name === name); if (!scn) { console.log("NO", name); continue; }
    const r = recordScenario(scn) as unknown as { input: { limit: number; allies: { name: string; hit: number }[]; enemies: { hp: number }[] }; fight: { won: boolean; end: number; cleared: number } };
    console.log("SCN", name, "limit", r.input.limit, "hp", r.input.enemies.reduce((n, e) => n + e.hp, 0).toFixed(1), "hits", r.input.allies.map((a) => `${a.name}:${a.hit.toFixed(2)}`).join(" "), "won", r.fight.won, "end", r.fight.end.toFixed(1), "cleared", r.fight.cleared.toFixed(3));
  }
}, 120000);
