import { describe, expect, it } from "vitest";
import { simulateFight } from "../currencywars/engine";
import { settleFight, type Payment } from "../currencywars/fight/settlement";
import { ASSUMED, battle, xpToNext, type RunState } from "../currencywars/run";
import { hpAt, type Timeline } from "../currencywars/timeline";
import { fa, fe } from "./fixtures/cw/packs";
import { SCENARIOS, SP } from "./fixtures/cw/scenarios";

const state = (name: string) => SCENARIOS.find((s) => s.name === name)!.state();
const rule = (name: string) => ({ name, effect: "", rarity: "Silver" as const, planes: [1, 2, 3] });
const sum = (entries: Payment[], key: "xp" | "gold" | "hp" | "tp") => entries.reduce((n, p) => n + (p[key] ?? 0), 0);
const experience = (s: RunState) => {
  let total = s.xp;
  for (let level = 1; level < s.level; level++) total += xpToNext(level);
  return total;
};

describe("settlement from the played record alone", () => {
  it("ignores stale result fields, counts charged penalties once and stops at the end event", () => {
    const record = {
      limit: 100, end: 200, won: true, kills: 10, falls: 0, penalty: 0, avLeft: 100,
      units: [{ id: "a", name: "A", side: "ally", maxHp: 10 },
        { id: "e", name: "E", side: "enemy", maxHp: 100, initialHp: 80 },
        { id: "b", name: "B", side: "enemy", maxHp: 100 }],
      events: [
        { t: 0, kind: "boon", av: 5 }, { t: 1, kind: "hit", from: "a", to: "e", amount: 80 },
        { t: 1, kind: "kill", to: "e" }, { t: 2, kind: "fall", to: "a" },
        { t: 2, kind: "revive", to: "a", av: 0, waived: 15 }, { t: 4, kind: "squadDamage", from: "b", amount: 2 },
        { t: 7, kind: "hit", from: "a", to: "b", amount: 30 }, { t: 8, kind: "heal", to: "b", amount: 10 },
        { t: 90, kind: "fall", to: "a" }, { t: 90, kind: "revive", to: "a", av: 35 },
        { t: 90, kind: "end" }, { t: 90, kind: "kill", to: "b" }, { t: 96, kind: "collision", fuel: 55 },
      ],
    } satisfies Timeline & { falls: number; penalty: number; avLeft: number };
    expect(settleFight(record)).toEqual({ won: false, kills: 1, falls: 2, penalty: 40, end: 90, avLeft: 0,
      cleared: 0.6, dealt: [110], squadHpHits: 2, breaks: 0, ultimates: 0, elation: null, express: { fuel: 0, collisions: 0, rail: 0 } });
    expect(settleFight({ ...record, limit: null }).avLeft).toBeNull();
  });

  it("counts one collision for two targets, Elation by effect and a win by kills", () => {
    const facts = settleFight({
      limit: 150, units: [
        { id: "c", name: "Caster", side: "ally", maxHp: 10 }, { id: "x", name: "Express", side: "ally", maxHp: 1 },
        { id: "b", name: "B", side: "enemy", maxHp: 10 }, { id: "d", name: "D", side: "enemy", maxHp: 30 },
      ], effects: [{ path: "elation", id: "skill" }], events: [
        { t: 1, kind: "punchline", punchline: 3 }, { t: 2, kind: "collision", from: "x", fuel: 5 },
        { t: 2, kind: "hit", from: "x", to: "b", amount: 10 }, { t: 2, kind: "kill", to: "b" },
        { t: 2, kind: "hit", from: "x", to: "d", amount: 10 }, { t: 2, kind: "rail", stacks: 1 },
        { t: 3, kind: "aha" }, { t: 3, kind: "elation", from: "c" }, { t: 3, kind: "mmr", mmr: 90 },
        { t: 3, kind: "ore" }, { t: 3, kind: "hit", from: "c", to: "d", amount: 20, lucky: true, effect: "skill" },
        { t: 3, kind: "kill", to: "d" }, { t: 3, kind: "end" },
      ],
    });
    expect(facts).toMatchObject({ won: true, kills: 2, cleared: 1, dealt: [20, 20], avLeft: 147,
      elation: { participants: ["Caster"], instants: 1, hiddenMmr: 90, luckyStrikes: 1, ore: true, damage: 20, share: 0.5 },
      express: { collisions: 1, fuel: 5, rail: 1 } });
  });

  it("preserves fractional enemy HP and Emergency Hemostasis for both playback and settlement", () => {
    const out = simulateFight({ allies: [fa("Hero", 20)], enemies: [fe("Elite", 100.25, { spd: 20 })], flat: true,
      limit: 120, boss: false, reviveCost: 15, affixes: ["Emergency Hemostasis"] }, () => 0);
    expect(hpAt(out, 0).get("e0")).toBeCloseTo(80.2);
    expect(hpAt(out, 120).get("e0")).toBeCloseTo(60.2);
    expect(settleFight(out).cleared).toBeCloseTo(1 - 60.2 / 100.25, 12);
  });
});

function reconcile(start: RunState) {
  const after = battle(start, SP);
  const r = after.last!, tl = r.timeline!, events = tl.events, payments = r.payments!;
  const kills = events.filter((e) => e.kind === "kill");
  const falls = events.filter((e) => e.kind === "fall").length;
  const penalty = events.reduce((n, e) => n + (e.av ?? 0), 0);
  const end = events.at(-1)!.t;
  const left = tl.limit === null ? null : Math.max(0, tl.limit - penalty - end);
  const foes = tl.units.filter((u) => u.side === "enemy");
  const ids = new Set(foes.map((u) => u.id));
  const damage = events.filter((e) => e.kind === "hit" && ids.has(e.to!));
  const dealt = tl.units.filter((u) => u.side === "ally").map((u) => damage.reduce((n, e) => n + (u.id === e.from ? e.amount! : 0), 0));
  const squadHpHits = events.filter((e) => e.kind === "squadDamage").reduce((n, e) => n + e.amount!, 0);
  const won = kills.length === foes.length;
  expect(r.combat).toMatchObject({ won, kills: kills.length, falls, end, penalty, avLeft: left, squadHpHits, dealt,
    breaks: events.filter((e) => e.kind === "break").length, ultimates: events.filter((e) => e.kind === "ultimate" && e.from).length });
  const remaining = hpAt(tl, end);
  const share = 1 - foes.reduce((n, f) => n + remaining.get(f.id)!, 0) / foes.reduce((n, f) => n + f.maxHp, 0);
  expect(r.combat!.cleared).toBeCloseTo(won ? 1 : Math.min(0.99, share), 9);
  expect(r.won).toBe(won || !!r.saved || r.kind === "Reward");
  expect(r.estimates).toBe(true);
  expect(r.gold.interest).toBe(Math.min(start.interestCap, Math.floor(start.gold / 10)));
  expect(r.gold.base).toBe(ASSUMED.baseIncome);
  expect(after.gold - start.gold).toBe(sum(payments, "gold"));
  expect(experience(after) - experience(start)).toBe(sum(payments, "xp"));
  expect(r.xp).toBe(experience(after) - experience(start));
  expect(after.hp - start.hp).toBe(sum(payments, "hp"));
  expect((after.tsr?.tp ?? 0) - (start.tsr?.tp ?? 0)).toBe(sum(payments, "tp"));
  const bag = [...start.bag];
  for (const p of payments) {
    for (const item of p.consumed ?? []) { expect(bag).toContain(item); bag.splice(bag.indexOf(item), 1); }
    bag.push(...p.items ?? []);
  }
  expect(bag.sort()).toEqual([...after.bag].sort());
  expect(battle(after, SP)).toBe(after);
  const collisions = events.filter((e) => e.kind === "collision");
  if (r.express) {
    expect(r.express).toEqual({ collisions: collisions.length, fuel: collisions.reduce((n, e) => n + e.fuel!, 0), rail: events.filter((e) => e.kind === "rail").length });
    expect(payments.filter((p) => p.source === "Express Fuel").map((p) => [p.event, p.tp]))
      .toEqual(collisions.filter((e) => e.fuel).map((e) => [e.seq, e.fuel]));
  }
  if (r.elation) {
    const ore = events.find((e) => e.kind === "ore");
    const hits = damage.filter((e) => tl.effects!.some((f) => f.id === e.effect && f.path === "elation"));
    expect(r.elation).toMatchObject({ instants: events.filter((e) => e.kind === "aha").length,
      damage: Math.round(hits.reduce((n, e) => n + e.amount!, 0)), luckyStrikes: hits.filter((e) => e.lucky).length, ore: !!ore });
    expect(r.elation.hiddenMmr).toBe(events.filter((e) => e.mmr !== undefined).at(-1)?.mmr);
    expect(payments.filter((p) => p.source === "Aha").map((p) => p.event)).toEqual(ore ? [ore.seq] : []);
  }
  return { after, r, payments, left: left ?? 0, falls, kills, squadHpHits };
}

describe("payments match the played fight and actual inventory changes", () => {
  it("reconciles every recorded board, including Aha ore, MMR, Instants, Fuel and Light Rail", () => {
    const results = SCENARIOS.map((s) => reconcile(s.state()));
    expect(results.some(({ r }) => r.elation?.ore && r.elation.instants && r.elation.hiddenMmr)).toBe(true);
    expect(results.some(({ r }) => r.express?.fuel && r.express.rail)).toBe(true);
    const assassin = results.find((x) => x.squadHpHits > 0)!;
    expect(assassin.squadHpHits).toBe(assassin.r.timeline!.events.filter((e) => e.text?.startsWith("Squad Life Assassin:")).length * 2);
    expect(sum(assassin.payments.filter((p) => p.source === "Squad Life Assassin"), "hp")).toBe(-assassin.squadHpHits);
  });

  it("uses actual remaining AV for the three awards, caps healing, and counts falls independently", () => {
    const start = state("main-boss-p3-rewards");
    const { payments, left, falls } = reconcile(start);
    const hp = Math.min(8, Math.floor(left / 10));
    expect(left).toBeGreaterThanOrEqual(100);
    expect(falls).toBe(0);
    expect(payments).toEqual(expect.arrayContaining([
      { source: "Surplus Value", gold: Math.min(4, Math.floor(left / 30)) },
      { source: "Cost Control", hp },
      { source: "Victory Commendation", hp: Math.min(40, 100 - start.hp - hp) },
      { source: "Cleared With No DMG Taken", gold: 1 },
    ]));
    const raised = reconcile({ ...start, hp: 20, maxHp: 150 });
    expect(raised.payments).toContainEqual({ source: "Victory Commendation", hp: 60 });
    const loss = reconcile({ ...state("main-revive35-falls"), strategies: start.strategies });
    expect(loss.falls).toBeGreaterThan(0);
    expect(loss.payments.some((p) => start.strategies.some((s) => s.name === p.source))).toBe(false);
    const late = reconcile({ ...state("main-boss-p3"), advantage: ["victory"], hp: 20 });
    expect(late.left).toBeLessThan(100);
    expect(late.payments.some((p) => p.source === "Victory Commendation")).toBe(false);
  });

  it("Victory Commendation restores a whole number of Squad HP when Max HP is not a multiple of 5", () => {
    // 40% of 108, 109, 111 and 112 is 43.2, 43.6, 44.4 and 44.8: the squad used to end on a fraction of a point.
    // ASSUMED to round to the nearest, as the HP charge for a lost node does: 109 and 112 tell it from rounding down.
    for (const [maxHp, award] of [[108, 43], [109, 44], [111, 44], [112, 45]] as const) {
      const { after, payments } = reconcile({ ...state("main-boss-p3-rewards"), hp: 20, maxHp });
      expect(payments).toContainEqual({ source: "Victory Commendation", hp: award });
      expect(Number.isInteger(after.hp)).toBe(true);
    }
  });

  it("links each kill ore to its kill and pays a post-combat trigger once", () => {
    const start = { ...state("main-ore-on-kill"), oreOnKill: 1,
      triggers: [{ on: "combat" as const, source: "Bonus", text: "Gains 3 Gold Coin(s)" }] };
    const { payments, kills, after, r } = reconcile(start);
    expect(kills.length).toBeGreaterThan(1);
    expect(payments.filter((p) => p.source === "Kill").map((p) => p.event)).toEqual(kills.map((e) => e.seq));
    expect(r.ores).toHaveLength(kills.length);
    expect(payments.filter((p) => p.source === "Bonus")).toEqual([{ source: "Bonus", gold: 3 }]);
    expect(after.triggers).toEqual([]);
  });

  it("attributes a level-up award separately and records only XP that fits below the cap", () => {
    const board = { ...state("main-combat-p1-elite"), strategies: [rule("Growth Fund"), rule("Diamond Dealer")] };
    const grow = reconcile({ ...board, level: 8, xp: xpToNext(8) - 1 });
    expect(grow.after.level).toBe(9);
    expect(grow.payments).toEqual(expect.arrayContaining([
      { source: "Battle XP", xp: 2 }, { source: "Growth Fund", gold: 36 },
      { source: "Diamond Dealer", items: ["Wealth Gem"] },
    ]));
    const cap = reconcile({ ...board, level: 9, xp: xpToNext(9) - 1 });
    expect(cap.r.xp).toBe(1);
    expect(cap.after.level).toBe(10);
  });

  it("keeps Reward promises and Encounter grants separate, including item conversions", () => {
    const reward = reconcile({ ...state("main-reward-p1"), pendingOres: ["Blue Crystal Ore"] });
    expect(reward.after.pendingOres).toEqual([]);
    expect(reward.r.ores).toContain("Blue Crystal Ore");
    expect(reward.r.combat!.avLeft).toBeNull();
    const encounter = reconcile({ ...state("main-encounter-hard"), strategies: [rule("Complimentary Upgrade")],
      escapade: { companion: "Mummicat", variant: "mc-box", history: [], done: [], revealed: true } });
    expect(encounter.r.gold.drops).toBe(ASSUMED.encounter.hard.gold);
    expect(encounter.r.item).toBe("Basic Weapon Box");
    expect(encounter.payments.filter((p) => p.items).map((p) => p.source)).toEqual(["Complimentary Upgrade", "Encounter"]);
  });

  it("Woof Woof Dan changes the settlement once and leaves the recorded loss alone", () => {
    const { after, r } = reconcile({ ...state("main-combat-p1"),
      escapade: { companion: "Woof Woof Dan", variant: "wd-each", history: [], done: [], revealed: true } });
    expect([r.saved, r.won, r.combat!.won, r.hpLost]).toEqual([true, true, false, 0]);
    expect(after.escapade?.savesUsed).toEqual([after.plane]);
  });
});
