import { it } from "vitest";
import { simulateFight as oldFight } from "../currencywars/zz-old-engine";
import { simulateFight } from "../currencywars/engine";
import { createRng } from "../warp/simulator";
import { fa, fe } from "./fixtures/cw/packs";
it("scratch", () => {
  const counter = { allies: [fa("Tank", 1000, -0.5, { maxHp: 50, profile: { counter: { mult: 1 } } })], enemies: [fe("Brute", 500, { atk: 600, spd: 200 })], limit: 80, reviveCost: 100, boss: false, flat: true };
  const o = oldFight(counter as never, createRng("pending")), n = simulateFight(counter, createRng("pending"));
  console.log("COUNTER old", o.won, o.end, o.kills, o.events.map((e) => `${e.kind}@${e.t}`).join(" "), "| new", n.won, n.end, n.kills);
  const aoe = { allies: [fa("One", 1, 0, { maxHp: 2000 }), fa("Two", 1, 0, { maxHp: 2000 })], enemies: [fe("Boss", 1e6, { boss: true, phases: 1, atk: 3000, spd: 400 })], limit: 100, reviveCost: 35, boss: false, flat: true };
  const oa = oldFight(aoe as never, createRng("aoe")), na = simulateFight(aoe, createRng("aoe"));
  console.log("AOE old end", oa.end, "falls", oa.falls, "pen", oa.penalty, "maxT", Math.max(...oa.events.map((e) => e.t)), "last", oa.events.at(-1)!.kind, "| new end", na.end, "falls", na.falls, "pen", na.penalty, na.events.slice(-4).map((e) => `${e.kind}@${e.t}`).join(" "));
  const glass = { allies: [fa("Glass", 1, 0, { maxHp: 50 })], enemies: [fe("Brute", 1e6, { atk: 500, spd: 200 })], limit: 300, reviveCost: 35, boss: false };
  for (const seed of ["k", "falls:0", "falls:1", "falls:2", "falls:3", "falls:4", "falls:5"]) { const a = oldFight(glass as never, createRng(seed)), b = simulateFight(glass, createRng(seed)); console.log("GLASS", seed, "old end", a.end, "pen", a.penalty, "maxT", Math.max(...a.events.map((e) => e.t)).toFixed(2), "| new end", b.end, "pen", b.penalty); }
  const rec = { allies: [fa("A", 1)], enemies: [fe("Wall", 1e6)], limit: 300, reviveCost: 15, boss: false, flat: true, affixes: ["Caught in Recollection"], summoned: 3 };
  const orc = oldFight(rec as never, createRng("r")); console.log("RECOLLECTION old first", JSON.stringify(orc.events[0]), "end", orc.end, "sum av", orc.events.reduce((x, e) => x + (e.av ?? 0), 0));
});
