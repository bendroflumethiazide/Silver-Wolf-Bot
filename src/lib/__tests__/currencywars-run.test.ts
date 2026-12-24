import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ASSUMED, advance, applyEffect, enterNode, skipSupply, battle, buy, buyXp, chooseEnvironment, combineBag, deployed, enemyPower,
  equip, merge, moveUnit, newRun, nodeKind, objectives, pickSupply, recipe, refresh, RULES, sell, teamPower, toggleLock, unitPower,
  units, type RunState,
} from "../currencywars/run";
import { createRng } from "../warp/simulator";
import { autoplay, PACK } from "./fixtures/cw/packs";

describe("Currency Wars run simulator", () => {
  it("starts a run by the rules: 100 HP, 3 starters of up to 3-cost, 3 environments, 3 opponents", () => {
    const s = newRun(PACK, "seed", "A0-1");
    expect(s.hp).toBe(100);
    expect(units(s)).toHaveLength(3);
    expect(units(s).every((u) => u.cost <= 3)).toBe(true);
    expect(new Set(units(s).map((u) => u.name)).size).toBe(3);
    expect(deployed(s)).toHaveLength(3);
    expect(s.offers.environments).toHaveLength(2); // only two exist in the fixture
    expect(s.opponents).toHaveLength(3);
    expect(newRun(PACK, "seed", "A0-1")).toEqual(s);
  });

  it("follows the wiki node order and turns Encounters into fights below Jade Steel", () => {
    expect(RULES.planes.map((p) => p.length)).toEqual([9, 7, 7]);
    expect(nodeKind({ plane: 0, node: 6, rank: "A0-1" })).toBe("Combat");
    expect(nodeKind({ plane: 0, node: 6, rank: "A2-1" })).toBe("Encounter");
    expect(nodeKind({ plane: 2, node: 6, rank: "A0-1" })).toBe("Boss");
  });

  it("applies environment and strategy text it understands", () => {
    const s = newRun(PACK, "fx", "A0-1");
    const [a, appliedA] = applyEffect(s, PACK, "Starts with 2 Basic Weapon Box(es).", createRng("x"));
    // The match also starts with a Precision Disassembly Wrench (A0–A5).
    expect(s.bag).toEqual(["Precision Disassembly Wrench"]);
    expect(a.bag).toHaveLength(3);
    expect(appliedA).toContain("2 basic equipment");
    const [b] = applyEffect(s, PACK, "Gain 25 Gold Coin(s). Your maximum Interest is increased to 10 Gold Coins.", createRng("x"));
    expect([b.gold - s.gold, b.interestCap]).toEqual([25, 10]);
    const [c] = applyEffect(s, PACK, "You no longer gain Interest. Instantly gain 15 Gold Coins. Gain 4 Experience whenever you enter a new Node.", createRng("x"));
    expect([c.gold - s.gold, c.interestCap, c.xpPerNode]).toEqual([15, 0, 4]);
    const [d, appliedD] = applyEffect(s, PACK, "When a fight ends, gain 1 Gold Coin(s).", createRng("x"));
    // A condition nothing handles is reported, not dropped silently.
    expect([d.gold, appliedD]).toEqual([s.gold, ["not simulated: When a fight ends, gain 1 Gold Coin(s)"]]);
    const [e] = applyEffect(s, PACK, "Gains a crystal ore worth 6/8/12 Gold Coin(s) at the start of Plane 1/2/3 respectively.", createRng("x"));
    expect(e.planeGold).toEqual([6, 8, 12]);
  });

  it("merges three copies of the same star, keeping items", () => {
    let s = newRun(PACK, "m", "A0-1");
    s = { ...s, on: Array(4).fill(null), off: Array(6).fill(null), bench: Array(9).fill(null), bag: [] };
    s.bench[0] = { uid: 90, name: "Welt", cost: 1, stars: 1, items: ["Roller Skates"] };
    s.bench[1] = { uid: 91, name: "Welt", cost: 1, stars: 1, items: [] };
    s.bench[2] = { uid: 92, name: "Welt", cost: 1, stars: 1, items: ["Folding Knife"] };
    const m = merge(s);
    expect(units(m)).toEqual([{ uid: 90, name: "Welt", cost: 1, stars: 2, items: ["Roller Skates", "Folding Knife"] }]);
  });

  it("charges the verified prices: 2 gold refresh, 4 gold Experience, cost to buy", () => {
    let s = newRun(PACK, "p", "A0-1");
    s = chooseEnvironment(s, PACK, 1);
    s = { ...s, gold: 20 };
    const r = refresh(s, PACK);
    expect(r.gold).toBe(18);
    const x = buyXp(s);
    expect(x.gold).toBe(16);
    expect(x.xp + (x.level - s.level) * 6).toBeGreaterThanOrEqual(ASSUMED.xpPerBuy);
    const slot = s.shop.findIndex(Boolean);
    const b = buy(s, PACK, slot);
    expect(b.gold).toBe(20 - s.shop[slot]!.cost);
    expect(b.tick).toBeGreaterThan(s.tick); // bought (a third copy merges, so the unit count can drop)
    expect(toggleLock(s).locked).toBe(true);
    expect(refresh({ ...s, gold: 1 }, PACK).note).toMatch(/costs 2/);
  });

  it("combines two basic items into the recipe's advanced item, on a character or in the bag", () => {
    expect(recipe(PACK, "Roller Skates", "Folding Knife")?.name).toBe("Firestorm Surge");
    let s = chooseEnvironment(newRun(PACK, "i", "A0-1"), PACK, 0);
    s = { ...s, bag: ["Folding Knife", "Roller Skates", "Roller Skates"] };
    const spot = { zone: "on" as const, index: s.on.findIndex(Boolean) };
    if (spot.index < 0) { spot.index = 0; s = { ...s, on: [deployed(s)[0], null, null, null], off: Array(6).fill(null) }; }
    s = equip(s, PACK, 0, spot);
    s = equip(s, PACK, 0, spot);
    expect(s.on[spot.index]!.items).toEqual(["Firestorm Surge"]);
    expect(combineBag({ ...s, bag: ["Roller Skates", "Roller Skates"] }, PACK, 0, 1).bag).toEqual(["Anti-Grav Boots"]);
  });

  it("enforces team size and makes wrongly placed On-Field characters idle", () => {
    let s = chooseEnvironment(newRun(PACK, "t", "A0-1"), PACK, 0);
    s = { ...s, level: 3, on: Array(4).fill(null), off: Array(6).fill(null), bench: Array(9).fill(null) };
    s.on[0] = { uid: 1, name: "Kafka", cost: 5, stars: 1, items: [] };
    s.on[1] = { uid: 2, name: "Welt", cost: 1, stars: 1, items: [] };
    s.on[2] = { uid: 3, name: "Pearl", cost: 1, stars: 1, items: [] };
    s.bench[0] = { uid: 4, name: "Robin", cost: 2, stars: 1, items: [] };
    expect(moveUnit(s, { zone: "bench", index: 0 }, { zone: "on", index: 3 }).note).toMatch(/Team is full/);
    expect(unitPower(s.on[0]!, "off", PACK)).toBe(0);
    expect(unitPower(s.on[0]!, "on", PACK)).toBeGreaterThan(0);
    const moved = moveUnit(s, { zone: "on", index: 0 }, { zone: "off", index: 0 });
    // Pearl's page allows Off-Field only, even though this fixture also lists On-Field Strength.
    expect(teamPower(moved, PACK).idle).toEqual(["Pearl", "Kafka"]);
    expect(teamPower(s, PACK).bonds.map((b) => b.bond.name)).toEqual(["Stellaron Hunters"]);
  });

  it("pays base, streak and interest after a fight and loses HP by the plane table on a loss", () => {
    let s = chooseEnvironment(newRun(PACK, "g", "A0-1"), PACK, 1);
    s = { ...s, gold: 37, phase: "prep", plane: 1, node: 0, streak: 0 };
    const won = battle({ ...s, on: [{ uid: 1, name: "Kafka", cost: 5, stars: 3, items: [] }, null, null, null], off: [{ uid: 2, name: "Jade", cost: 5, stars: 3, items: [] }, null, null, null, null, null] }, PACK);
    expect(won.last!.won).toBe(true);
    expect(won.last!.gold).toEqual({ base: ASSUMED.baseIncome, streak: 0, interest: 3, drops: 0 });
    const lost = battle({ ...s, on: [{ uid: 1, name: "Welt", cost: 1, stars: 1, items: [] }, null, null, null], off: Array(6).fill(null) }, PACK);
    expect(lost.last!.won).toBe(false);
    expect(lost.last!.hpLost).toBeGreaterThanOrEqual(RULES.hpLoss[1][0]);
    expect(lost.hp).toBe(100 - lost.last!.hpLost);
    expect(lost.streak).toBe(0);
  });

  it("a full bench never blocks a Supply node: sell or skip", () => {
    let s = chooseEnvironment(newRun(PACK, "full", "A0-1"), PACK, 1);
    s = { ...s, phase: "supply", plane: 0, node: 4, bench: Array(9).fill(null).map((_, i) => ({ uid: 100 + i, name: i % 2 ? "Welt" : "Pearl", cost: 1, stars: 2 as const, items: [] })), offers: { supply: [{ name: "Robin", cost: 2, item: "Roller Skates" }] } };
    // With a full bench the character waits (red border) and joins when a slot frees up.
    const waited = pickSupply(s, PACK, 0);
    expect(waited.node).toBe(5);
    expect(waited.waiting?.map((u) => u.name)).toEqual(["Robin"]);
    expect(waited.bag).toContain("Roller Skates");
    const freed = sell({ ...waited, phase: "prep" }, { zone: "bench", index: 0 });
    expect(freed.bench[0]?.name).toBe("Robin");
    expect(freed.waiting).toEqual([]);
    const sold = sell(s, { zone: "bench", index: 0 });
    expect(sold.bench[0]).toBeNull();
    const took = pickSupply(sold, PACK, 0);
    expect(took.node).toBe(5);
    expect(took.bag).toContain("Roller Skates");
    expect(skipSupply(s, PACK).node).toBe(5);
  });

  it("selling refunds and frees the slot; enemies get tougher with rank", () => {
    const s = chooseEnvironment(newRun(PACK, "s", "A0-1"), PACK, 1);
    const spot = { zone: "on" as const, index: s.on.findIndex(Boolean) };
    const sold = sell(s, spot);
    expect(sold.on[spot.index]).toBeNull();
    expect(sold.gold).toBeGreaterThan(s.gold);
    const at = (rank: string) => enemyPower({ ...s, rank, plane: 1, node: 0 }, PACK, "Combat");
    expect(at("A0-2")).toBeGreaterThan(at("A0-1"));
  });

  it("on the wiki's countdown, untuned, a sensible player clears 6 of 40 A0 runs and a passive one none; the stage 1 cohort cleared more than half; runs replay from their seed", () => {
    const smart = Array.from({ length: 40 }, (_, i) => autoplay(`s${i}`));
    const idle = Array.from({ length: 40 }, (_, i) => autoplay(`s${i}`, "A0-1", false));
    const rate = (xs: { result: string | null }[]) => xs.filter((x) => x.result === "cleared").length / xs.length;
    const clearedSeeds = (xs: RunState[]) => xs.flatMap((x, i) => (x.result === "cleared" ? [`s${i}`] : []));
    // Changed in stage 2 (defect 10). This test asked for more than half of the sensible runs to clear and fewer than
    // a fifth of the passive ones ("usually clears A0"). The stage 1 code met that only because its countdown was
    // twice the wiki's. Stage 2 corrects the countdown and may not retune, so the two things are now checked apart.
    //
    // 1. The original thresholds, unchanged, against the cohort they were written for: the same 80 runs on the stage 1
    //    code, frozen seed by seed in fixtures/cw/clear-rates-stage2-countdown.json ("before"). That file's content
    //    hash is pinned by cw-stage2-measurements.test.ts. The rate is counted here from its runs, not read from it.
    const frozen = JSON.parse(readFileSync(join(process.cwd(), "src/lib/__tests__/fixtures/cw/clear-rates-stage2-countdown.json"), "utf8")) as
      Record<"before", { clearRates: Record<"smart" | "passive", { runs: { seed: string; result: string | null }[] }> }>;
    const stage1 = frozen.before.clearRates;
    expect(stage1.smart.runs.map((r) => r.seed)).toEqual(smart.map((_, i) => `s${i}`));
    expect(stage1.passive.runs.map((r) => r.seed)).toEqual(idle.map((_, i) => `s${i}`));
    expect(rate(stage1.smart.runs)).toBeGreaterThan(0.5);
    expect(rate(stage1.passive.runs)).toBeLessThan(0.2);
    // 2. Today's code, pinned exactly: which of the 40 sensible runs clear on the wiki's countdown. Stage 2 left 12 of
    //    40 ("s2", "s5", "s10", "s11", "s22", "s25", "s27", "s28", "s29", "s31", "s32", "s36"), the measured cost of the
    //    countdown correction. Stage 3b raised MODEL.kind.boss from 1.2 to 1.6 (the human's decision, set on the real
    //    wiki roster, which allowed this list to be recorded again): 6 of the 12 no longer clear and none is gained.
    //    s5, s10, s22, s25, s28 and s36 now end on Plane 3 (s22 and s25 at its Boss, the other four before it).
    //    This is a record, not a target: PACK has no ability pages, so its runs cast no Ultimate, and the "more than
    //    half" check belongs to STAGE2_PACK (cw-stage3-cohorts.test.ts). Keep PACK pinned independently of
    //    clear-rates-stage3.json so recording new measurements cannot silently accept a different set of clears.
    //    Explain each intended change in the stage 3 notes.
    const SMART_CLEARS = ["s2", "s11", "s27", "s29", "s31", "s32"];
    expect(SMART_CLEARS).toHaveLength(6);
    expect(clearedSeeds(smart)).toEqual(SMART_CLEARS);
    expect(clearedSeeds(idle)).toEqual([]);
    expect(smart.every((x) => x.phase === "over")).toBe(true);
    expect(autoplay("s3")).toEqual(smart[3]);
    const goals = objectives(smart[0], PACK);
    expect(goals).toHaveLength(6);
  }, 120_000);
});

describe("store refresh", () => {
  const shopKey = (s: RunState) => s.shop.map((c) => c?.name ?? "-").join(",") + `@${s.tick}`;
  it("refreshes at the start of every node: after a fight, a Supply pick and a skip", () => {
    let s = chooseEnvironment(newRun(PACK, "store", "A0-1"), PACK, 1);
    expect(s.shopNote).toBe("refreshed");
    s = { ...s, on: [{ uid: 1, name: "Kafka", cost: 5, stars: 3, items: [] }, null, null, null] };
    const fought = advance(battle(s, PACK), PACK);
    expect([fought.node, fought.shopNote]).toEqual([1, "refreshed"]);
    expect(fought.log.join(" ")).not.toMatch(/kept by Lock/);
    const atSupply = enterNode({ ...fought, plane: 0, node: 4 }, PACK);
    expect(atSupply.phase).toBe("supply");
    expect(pickSupply(atSupply, PACK, 0).shopNote).toBe("refreshed");
    expect(skipSupply(atSupply, PACK).shopNote).toBe("refreshed");
    expect(shopKey(skipSupply(atSupply, PACK))).not.toBe(shopKey(atSupply));
  });
  it("Lock keeps the stock through the next node only, then releases", () => {
    let s = chooseEnvironment(newRun(PACK, "lock", "A0-1"), PACK, 1);
    const stock = s.shop.map((c) => c?.name);
    s = toggleLock({ ...s, phase: "result" });
    s = advance(s, PACK);
    expect(s.shop.map((c) => c?.name)).toEqual(stock);
    expect([s.locked, s.shopNote]).toEqual([false, "kept"]);
    expect(s.log.at(-1)).toMatch(/kept by Lock/);
    s = advance({ ...s, phase: "result" }, PACK);
    expect(s.shopNote).toBe("refreshed");
  });
});
