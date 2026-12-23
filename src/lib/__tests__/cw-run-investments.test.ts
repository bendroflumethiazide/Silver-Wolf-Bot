import { describe, expect, it } from "vitest";
import { describe as describeItem } from "../currencywars/items";
import {
  addToBag, effectCoverage, levelUp, maxHpOf, refreshCostOf, sellItem, advance, applyEffect, enterNode, refreshStrategy,
  gradeRulesOf, rerollEnvironments, battle, buy, buyXp, chooseEnvironment, combineBag, enemyPower, equip, merge, newRun, cardUses,
  nodeKinds, pickStrategy, pickSupply, refresh, RULES, sell, teamPower, unitPower, units, type RunState, settle,
} from "../currencywars/run";
import { bondEffect, itemEffect, levelStats } from "../currencywars/combat";
import { offerGrades, shiftGrade } from "../currencywars/strategyGrades";
import { emptyLayout, lockReason, payRun, resetLayout, syncSeason, unlockNode, advNode } from "../currencywars/advantage";
import { type CwPack } from "../currencywars/sim";
import { createRng } from "../warp/simulator";
import { readPack } from "../../../scripts/cw-coverage-input";
import { at47, P47, PACK, u47 } from "./fixtures/cw/packs";
import { lv, P49, u49, at49 } from "./fixtures/cw/run-subjects";

describe("Investment grants (items, characters, Peppy, later and repeated grants)", () => {
  const fresh = (): RunState => ({ ...chooseEnvironment(newRun(PACK, "grants", "A0-1"), PACK, 1), bag: [], bench: Array(9).fill(null) });
  const run = (text: string, source = "Test", s: RunState = fresh()) => applyEffect(s, PACK, text, createRng("g"), source);

  it("'X Emblem' strategies give the X Emblem the wiki lists as \"Unknown\", plus named characters", () => {
    const [s, applied] = run('Obtains 1 "Unknown," 1 "Kafka," and 1 "Firestorm Surge."', "Heal Emblem Set");
    expect(s.bag).toEqual(["Heal Emblem", "Firestorm Surge"]);
    expect(units(s).map((u) => u.name)).toContain("Kafka");
    expect(applied).toContain("Heal Emblem");
    expect(applied.join(" ")).not.toMatch(/Unknown/);
    // Corrected in stage 2: this recorded Intern Development Plan's unnamed item as lost. The stage 2 research names
    // it (the Intern Projector; ASSUMED, the source is not the wiki), so the plan grants that item and says so.
    const [s2, applied2] = run('Obtain 1 "Unknown."', "Intern Development Plan");
    expect(s2.bag).toEqual(["Intern Projector"]);
    expect(applied2).toContain("Intern Projector (ASSUMED name for the item the text leaves unnamed)");
    expect(applied2.join(" ")).not.toMatch(/not simulated/);
    // A plan with no supplied name keeps its unnamed item unnamed: nothing is invented for it.
    const [s4, applied4] = run('Obtain 1 "Unknown."', "Some Other Plan");
    expect(s4.bag).toEqual([]);
    expect(applied4.join(" ")).toMatch(/not simulated: an item the wiki hasn't named/);
    // Only the first "Unknown" of an Emblem Set is the Emblem; a later one is an unnamed item.
    const [s3, applied3] = run('Obtains 1 "Unknown," 1 "Kafka," and 1 "Unknown."', "Heal Emblem Set");
    expect(s3.bag).toEqual(["Heal Emblem"]);
    expect(applied3.join(" ")).toMatch(/not simulated: an item the wiki hasn't named/);
  });

  it("named items, weapon boxes, random equipment, gold and XP, all in one list", () => {
    expect(run('Obtains "Folding Knife" and "Roller Skates."')[0].bag).toEqual(["Folding Knife", "Roller Skates"]);
    const [s, applied] = run('Obtains 1 "Basic Weapon Box" and 8 Gold Coin(s).');
    expect(s.bag).toHaveLength(1);
    expect(s.gold).toBe(fresh().gold + 8);
    expect(applied).toContain("+8 gold");
    expect(run("Obtain 1 random basic equipment, 1 random 4-cost character(s), and 6 Gold Coin(s).")[0].gold).toBe(fresh().gold + 6);
    expect(run("Obtain 2 of each type of basic equipment.")[0].bag).toHaveLength(4);
    const [s3, a3] = run('Obtains 1 "Staff Projector."');
    expect([s3.bag, a3]).toEqual([["Staff Projector"], ["Staff Projector"]]);
  });

  it("Bond characters (Index Funds), random Bond members, and every N-cost character", () => {
    const [s] = run('Start with "Heal" character and basic equipment.');
    expect(units(s).some((u) => ["Natasha", "Luocha", "Huohuo"].includes(u.name))).toBe(true);
    expect(s.bag).toHaveLength(1);
    expect(units(run("Obtain 2 random Stellaron Hunters characters.")[0]).filter((u) => ["Kafka", "Welt", "Pearl"].includes(u.name)).length).toBeGreaterThanOrEqual(2);
    const twoCosts = (x: RunState) => units(x).filter((u) => u.cost === 2).map((u) => u.name);
    const base = fresh();
    expect(twoCosts(run("Obtain 1 of every 2-cost character.", "Test", base)[0]).length - twoCosts(base).length).toBe(2);
  });

  it("a full bench keeps a given character waiting instead of losing it", () => {
    const full = { ...fresh(), bench: Array(9).fill(null).map((_, i) => ({ uid: 500 + i, name: `X${i}`, cost: 1, stars: 1 as const, items: [] })) };
    const [s, applied] = run('Obtains 1 "Kafka."', "Test", full);
    // The character waits for a free slot instead of being lost.
    expect(units(s).some((u) => u.name === "Kafka")).toBe(false);
    expect(s.waiting?.map((u) => u.name)).toEqual(["Kafka"]);
    expect(applied.join(" ")).toMatch(/Kafka/);
  });

  it("Peppy: a non-character squad member wearing Emblems that count for Bonds", () => {
    const [s, applied] = run('Obtains 1 "Peppy" with 3 permanently attached Emblems. Obtains 8 Gold Coin(s).');
    const peppy = units(s).find((u) => u.name === "Peppy")!;
    expect(peppy.npc).toBe(true);
    expect(peppy.items).toHaveLength(3);
    expect(applied[0]).toMatch(/^Peppy with /);
    expect(unitPower(peppy, "on", PACK)).toBe(0);
    // Deployed next to Kafka with a Stellaron Hunters Emblem, Peppy counts for the Bond and isn't IDLE.
    const deployed2 = { ...s, on: [{ uid: 1, name: "Kafka", cost: 5, stars: 1 as const, items: [] }, { ...peppy, items: ["Stellaron Hunters Emblem"] }, null, null], bench: Array(9).fill(null), off: Array(6).fill(null) };
    expect(teamPower(deployed2, PACK).bonds.map((b) => [b.bond.name, b.count])).toEqual([["Stellaron Hunters", 2]]);
    expect(teamPower(deployed2, PACK).idle).toEqual([]);
    expect(equip({ ...deployed2, phase: "prep", bag: ["Folding Knife"] }, PACK, 0, { zone: "on", index: 1 }).note).toMatch(/permanently attached/);
    // Three Peppys never merge.
    let three = s;
    for (let i = 0; i < 2; i++) three = run('Obtains 1 "Peppy" with 3 permanently attached Emblems.', "Test", three)[0];
    expect(units(three).filter((u) => u.name === "Peppy")).toHaveLength(3);
    const [withPeppi] = run("You got a Peppi that looks exactly like your Peppy!", "Peppy & Peppi", s);
    expect(units(withPeppi).find((u) => u.name === "Peppi")!.items).toEqual(peppy.items);
  });

  it("later grants fire on schedule: after N nodes, at a plane's start, after each combat", () => {
    let s = run('After entering 2 Node(s), obtains 1 "Basic Weapon Box."')[0];
    s = { ...s, phase: "result" };
    s = advance(s, PACK);
    expect(s.bag).toHaveLength(0);
    s = advance({ ...s, phase: "result" }, PACK);
    expect(s.bag).toHaveLength(1);
    expect(s.triggers).toEqual([]);

    let p = run("Gains 1 Privilege Weapon Box(es) at the start of the Second Plane.")[0];
    p = enterNode({ ...p, plane: 1, node: 0 }, PACK);
    expect(p.bag).toHaveLength(1);
    expect(p.log.some((l) => /Privilege Weapon Box/.test(l))).toBe(true);

    let c = run("After each combat ends, obtain 1 2-Cost character or 1-Cost character.")[0];
    c = { ...c, phase: "prep", plane: 0, node: 3, on: [{ uid: 1, name: "Kafka", cost: 5, stars: 3, items: [] }, null, null, null] };
    const before = units(c).length;
    const after = battle(c, PACK);
    expect(units(after).length).toBe(before + 1);
    expect(after.triggers).toHaveLength(1); // repeats
  });

  it("I Want It ALL: fewer Supply options, but every unselected one comes too", () => {
    let s = run("In this run, you have 2 fewer option(s) during the Supply phase. After making your selection in the next 1 Supply phase(s), you'll additionally receive all unselected characters and their carried equipment.")[0];
    expect([s.supplyFewer, s.supplyAll]).toEqual([2, 1]);
    s = enterNode({ ...s, plane: 0, node: 4 }, PACK);
    expect(s.phase).toBe("supply");
    expect(s.offers.supply).toHaveLength(3);
    const took = pickSupply(s, PACK, 0);
    expect(units(took).length).toBe(units(s).length + 3);
    expect(took.supplyAll).toBe(0);
  });
});

describe("Hiring Spree", () => {
  it("spends gold in 4s (up to 40) for 4-cost characters", () => {
    const s = { ...chooseEnvironment(newRun(PACK, "hire", "A0-1"), PACK, 1), gold: 13, bench: Array(9).fill(null) };
    const [a, applied] = applyEffect(s, PACK, 'Loses Gold Coins. For every 4 Gold Coins lost, gains a random 4-cost character, up to 40 Gold Coin(s). Gains 1 "Perfect Projector" and 10 Gold Coin(s).', createRng("h"), "Hiring Spree");
    expect(a.gold).toBe(13 - 12 + 10);
    expect(units(a).filter((u) => u.cost === 4).length - units(s).filter((u) => u.cost === 4).length).toBe(3);
    expect(applied.join(" ")).toMatch(/−12 gold → 3 random 4-cost characters/);
    expect(applied.join(" ")).toMatch(/Perfect Projector/);
    expect(applied.join(" ")).not.toMatch(/not simulated/);
  });
});

// --------------------------------------------------------------------------------------------- Investment Strategy grades

const mkStrat = (rarity: "Silver" | "Gold" | "Prismatic", i: number) => ({ name: `${rarity} Plan ${i}`, rarity, effect: "Gain 1 Gold Coin(s).", planes: [1, 2, 3] });
const PG: CwPack = { ...P47, strategies: (["Silver", "Gold", "Prismatic"] as const).flatMap((r) => [1, 2, 3, 4, 5].map((i) => mkStrat(r, i))) };
const ENVS: Record<string, string> = {
  rainbow: "All Investment Strategies in this round are of Prismatic quality.",
  golden: "All Investment Strategies in this round are of Gold quality.",
  silver: "All Investment Strategies in this round are of Silver quality, so enemy difficulty will not increase with selecting higher quality Investment Strategies.",
  jackpot: "The first investment strategy is of Prismatic quality.",
  last: "The third investment strategy is of Prismatic quality.",
  sgi: "In this round, when selecting Investment Strategies at fixed Nodes, the left, middle, and right options will be Silver, Gold, and Prismatic quality respectively, and Investment Strategy refresh count increases by 2.",
};
/** A run with an environment text applied, standing on a Strategy node of `plane`. */
function stratNode(env: string | null, plane = 0, opts: { companion?: string; variant?: string } = { companion: "Sundove", variant: "sd-gift" }): RunState {
  let s = chooseEnvironment(newRun(PG, "grade", "A0-1", opts), PG, 0);
  if (env) s = applyEffect(s, PG, env, createRng("env"), "Test Environment")[0];
  return enterNode({ ...s, plane, node: nodeKinds(plane).indexOf("Strategy"), phase: "prep" }, PG);
}
const gradesOf = (s: RunState) => s.offers.strategies!.map((x) => x.rarity);

describe("Investment Strategy grades (Silver < Gold < Prismatic)", () => {
  it("moves grades with clamping at both ends", () => {
    expect([shiftGrade("Silver", 1), shiftGrade("Gold", 1), shiftGrade("Prismatic", 1), shiftGrade("Prismatic", -1), shiftGrade("Gold", -1), shiftGrade("Silver", -1)])
      .toEqual(["Gold", "Prismatic", "Prismatic", "Gold", "Silver", "Silver"]);
  });

  it("resolves rules in one place: forced > position > fixed > guarantee, then the one-shot shift (fixed rules win)", () => {
    const o = (rules: Parameters<typeof offerGrades>[0], kind: "node" | "extra" = "node", selection = 1, forced?: "Silver" | "Gold" | "Prismatic") => offerGrades(rules, { rolled: "Silver", kind, selection, count: 3, forced }).grades;
    expect(o({ fixed: "Silver" })).toEqual(["Silver", "Silver", "Silver"]);
    expect(o({ fixed: "Gold" })).toEqual(["Gold", "Gold", "Gold"]);
    expect(o({ fixed: "Prismatic" })).toEqual(["Prismatic", "Prismatic", "Prismatic"]);
    expect(o({ positions: ["Silver", "Gold", "Prismatic"] })).toEqual(["Silver", "Gold", "Prismatic"]);
    expect(o({ positions: ["Silver", "Gold", "Prismatic"] }, "extra")).toEqual(["Silver", "Silver", "Silver"]);
    expect(o({ guarantees: { 1: "Prismatic" } }, "node", 1)).toEqual(["Prismatic", "Prismatic", "Prismatic"]);
    expect(o({ guarantees: { 1: "Prismatic" } }, "node", 2)).toEqual(["Silver", "Silver", "Silver"]);
    expect(o({ nextShift: 1 })).toEqual(["Gold", "Gold", "Gold"]);
    expect(o({ fixed: "Silver", nextShift: 1 })).toEqual(["Silver", "Silver", "Silver"]);
    expect(o({ fixed: "Silver" }, "extra", 0, "Gold")).toEqual(["Gold", "Gold", "Gold"]);
  });

  it("the Ages fix every offer, and refreshing keeps the grade", () => {
    for (const [env, g] of [["rainbow", "Prismatic"], ["golden", "Gold"], ["silver", "Silver"]] as const) {
      const s = stratNode(ENVS[env]);
      expect(gradesOf(s)).toEqual([g, g, g]);
      expect(s.offers.strategyMeta!.why).toEqual(["fixed", "fixed", "fixed"]);
      const r = refreshStrategy({ ...s, offers: { ...s.offers, strategyMeta: { ...s.offers.strategyMeta!, refreshes: 2 } } }, PG, 1);
      expect(gradesOf(r)).toEqual([g, g, g]);
      expect(r.offers.strategies![1].name).not.toBe(s.offers.strategies![1].name);
    }
    // The Silver Age: no difficulty from picking.
    const silver = stratNode(ENVS.silver);
    expect(pickStrategy(silver, PG, 0).extraDifficulty).toBe(silver.extraDifficulty);
  });

  it("Jackpot makes the first Strategy selection Prismatic and Last Chance the third, and only those", () => {
    const j1 = stratNode(ENVS.jackpot, 0);
    expect(gradesOf(j1)).toEqual(["Prismatic", "Prismatic", "Prismatic"]);
    expect(j1.offers.strategyMeta!.why[0]).toBe("guarantee");
    const j2 = enterNode({ ...pickStrategy(j1, PG, 0), plane: 1, node: nodeKinds(1).indexOf("Strategy"), phase: "prep" }, PG);
    expect(j2.nodeSelections).toBe(2);
    expect(j2.offers.strategyMeta!.why[0]).not.toBe("guarantee");
    let l = stratNode(ENVS.last, 0);
    expect(l.offers.strategyMeta!.why[0]).not.toBe("guarantee");
    l = enterNode({ ...pickStrategy(l, PG, 0), plane: 1, node: nodeKinds(1).indexOf("Strategy"), phase: "prep" }, PG);
    l = enterNode({ ...pickStrategy(l, PG, 0), plane: 2, node: nodeKinds(2).indexOf("Strategy"), phase: "prep" }, PG);
    expect(gradesOf(l)).toEqual(["Prismatic", "Prismatic", "Prismatic"]);
  });

  it("Silver • Gold • Iridescence sets left/middle/right at fixed nodes, +2 refreshes, and refresh keeps each position", () => {
    const s = stratNode(ENVS.sgi);
    expect(gradesOf(s)).toEqual(["Silver", "Gold", "Prismatic"]);
    expect(s.offers.strategyMeta!.refreshes).toBe(2);
    let r = refreshStrategy(s, PG, 2);
    r = refreshStrategy(r, PG, 0);
    expect(gradesOf(r)).toEqual(["Silver", "Gold", "Prismatic"]);
    expect(r.offers.strategyMeta!.refreshes).toBe(0);
    expect(refreshStrategy(r, PG, 1).note).toMatch(/No Investment Strategy refreshes left/);
    // What you pick is what the card said, and difficulty follows it.
    const picked = pickStrategy(r, PG, 2);
    expect(picked.strategies.at(-1)!.rarity).toBe("Prismatic");
    expect(picked.extraDifficulty - r.extraDifficulty).toBe(RULES.strategyDifficulty.Prismatic);
  });

  it("Investment Level Up raises only the next selection by one", () => {
    let s = chooseEnvironment(newRun(PG, "grade", "A0-1", { companion: "Sundove", variant: "sd-gift" }), PG, 0);
    s = applyEffect(s, PG, "The quality of your next Investment Strategy increases by 1.", createRng("x"), "Investment Level Up")[0];
    expect(gradeRulesOf(s).nextShift).toBe(1);
    const first = enterNode({ ...s, node: nodeKinds(0).indexOf("Strategy"), phase: "prep" }, PG);
    expect(first.offers.strategyMeta!.grades[0]).not.toBe("Silver");
    expect(gradeRulesOf(first).nextShift).toBeUndefined();
  });

  it("Gold Investment opens an immediate Gold choice with 3 refreshes; Futures come later and can't be refreshed", () => {
    const base = chooseEnvironment(newRun(PG, "grade", "A0-1", { companion: "Sundove", variant: "sd-gift" }), PG, 0);
    const withGI = { ...base, phase: "strategy" as const, offers: { strategies: [{ name: "Gold Investment", rarity: "Prismatic" as const, planes: [1], effect: "Immediately choose one of three Gold Investment Strategies, with 3 refresh(es). After 3 Nodes, gains another refresh." }], strategyMeta: { grades: ["Prismatic" as const], why: ["rolled" as const], refreshes: 0, refreshable: true, kind: "node" as const } } };
    const now = pickStrategy(withGI, PG, 0);
    expect(now.phase).toBe("strategy");
    expect(gradesOf(now)).toEqual(["Gold", "Gold", "Gold"]);
    expect(now.offers.strategyMeta).toMatchObject({ kind: "extra", refreshes: 3, refreshable: true, source: "Gold Investment" });
    const after = pickStrategy(now, PG, 0);
    expect(after.phase).toBe("prep");
    expect(after.strategies.map((x) => x.rarity)).toEqual(["Prismatic", "Gold"]);
    expect(after.bankedStrategyRefreshes).toHaveLength(1);
    const futures = applyEffect(base, PG, "After 5 Node(s), choose one of three non-refreshable Prismatic Investment Strategies.", createRng("f"), "Prismatic Futures")[0];
    expect(futures.pendingSelections).toEqual([expect.objectContaining({ grade: "Prismatic", refreshable: false, at: 5 })]);
    const due = enterNode({ ...futures, node: 5, phase: "prep" }, PG);
    expect(due.phase).toBe("strategy");
    expect(gradesOf(due)).toEqual(["Prismatic", "Prismatic", "Prismatic"]);
    expect(refreshStrategy(due, PG, 0).note).toMatch(/can't be refreshed/);
  });

  it("Visionary turns Strategy Nodes into a free random Prismatic; Strategy Master pays per Strategy owned", () => {
    let s = chooseEnvironment(newRun(PG, "grade", "A0-1", { companion: "Sundove", variant: "sd-gift" }), PG, 0);
    s = applyEffect(s, PG, "Gains a random Gold Investment Strategy and 15 Gold Coins. Subsequent Investment Strategy Nodes will be changed to grant 1 random Prismatic Investment Strategies (cannot be refreshed) and will no longer increase enemy difficulty.", createRng("v"), "Visionary")[0];
    expect(s.strategies.map((x) => x.rarity)).toEqual(["Gold"]);
    const node = enterNode({ ...s, node: nodeKinds(0).indexOf("Strategy"), phase: "prep" }, PG);
    expect(node.phase).toBe("prep");
    expect(node.strategies.map((x) => x.rarity)).toEqual(["Gold", "Prismatic"]);
    expect(node.extraDifficulty).toBe(s.extraDifficulty);
    const m = applyEffect(stratNode(null), PG, "When obtaining an Investment Strategy, gain (2 × current number of Investment Strategies owned) Gold Coins. At Node 3-5, gain an additional Investment Strategy.", createRng("m"), "Strategy Master")[0];
    expect(pickStrategy(m, PG, 0).gold - m.gold).toBeGreaterThanOrEqual(2);
    expect(m.pendingSelections).toEqual([expect.objectContaining({ at: 9 + 7 + 4, source: "Strategy Master" })]);
  });

  it("Cottontail's first refresh each plane upgrades that option; save/load keeps grades and refreshes", () => {
    const s = stratNode(ENVS.golden, 0, { companion: "Cottontail", variant: "ct-strategy" });
    const meta = { ...s.offers.strategyMeta!, refreshes: 2 };
    const up = refreshStrategy({ ...s, offers: { ...s.offers, strategyMeta: meta } }, PG, 0);
    expect(up.offers.strategyMeta!.grades).toEqual(["Prismatic", "Gold", "Gold"]);
    expect(up.offers.strategyMeta!.why[0]).toBe("refresh-up");
    const again = refreshStrategy(up, PG, 1);
    expect(again.offers.strategyMeta!.grades[1]).toBe("Gold");
    const loaded = JSON.parse(JSON.stringify(again)) as RunState;
    expect(gradesOf(loaded)).toEqual(gradesOf(again));
    expect(pickStrategy(loaded, PG, 0).strategies.at(-1)!.rarity).toBe("Prismatic");
  });
});

// --------------------------------------------------------------------------------------------- Advantage Layout, Aeon ★ Aha

describe("Advantage Layout and Phantasmal Orbs", () => {
  it("seasonal nodes need every permanent one; unlocking spends Orbs; reset refunds; a new season refunds only seasonal", () => {
    let l = { ...emptyLayout("Voyage Into the Canvas"), orbs: 500 };
    expect(lockReason(l, advNode("atk-1")!)).toMatch(/Permanent/);
    for (const id of ["battle-prep", "gold-blessing", "basic-armament", "bonus-supply", "strategy-refresh", "sustained-combat"]) l = unlockNode(l, id);
    expect(lockReason(l, advNode("atk-1")!)).toBeNull();
    l = unlockNode(unlockNode(l, "atk-1"), "sb-atk");
    expect(advNode("sb-atk")!.cost).toBe(20);
    const spent = 500 - l.orbs;
    expect(resetLayout(l)).toMatchObject({ orbs: 500, unlocked: [] });
    const next = syncSeason(l, "Next Season");
    expect(next.unlocked.every((id) => !["atk-1", "sb-atk"].includes(id))).toBe(true);
    expect(next.orbs).toBe(l.orbs + advNode("atk-1")!.cost + 20);
    expect(spent).toBeGreaterThan(0);
  });

  it("a run pays Orbs once", () => {
    const [a, n] = payRun(emptyLayout("S"), { id: "r1", cleared: true, rankSteps: 3, planesReached: 3, planeOneCleared: true });
    expect(n).toBeGreaterThan(0);
    expect(payRun(a, { id: "r1", cleared: true, rankSteps: 3, planesReached: 3, planeOneCleared: true })[1]).toBe(0);
    expect(a.lastPlaneOne).toBe(true);
  });

  it("unlocked nodes change the run: Strategy Refresh, Sustained Combat, Bonus Supply, Safety Mechanism, Total Refresh", () => {
    const adv = ["strategy-refresh", "sustained-combat", "bonus-supply", "safety", "total-refresh"];
    let s = newRun(PG, "adv", "A0-1", { companion: "Sundove", variant: "sd-gift", advantage: adv });
    expect(s.advantage).toEqual(adv);
    expect(s.bag.length).toBeGreaterThanOrEqual(1);
    const envs = rerollEnvironments(s, PG);
    expect(envs.advantageUsed).toEqual(["env"]);
    expect(rerollEnvironments(envs, PG)).toBe(envs);
    s = chooseEnvironment(s, PG, 0);
    const node = enterNode({ ...s, node: nodeKinds(0).indexOf("Strategy"), phase: "prep" }, PG);
    expect(node.offers.strategyMeta!.perOption).toEqual([false, false, false]);
    const sup = enterNode({ ...s, node: nodeKinds(0).indexOf("Supply"), phase: "prep" }, PG);
    expect(sup.offers.supply).toHaveLength(RULES.supplyOffers + 1);
    const fight = battle({ ...s, phase: "prep", plane: 1, node: 0, hp: 50 }, PG);
    if (fight.last!.won) expect(fight.hp).toBe(52);
    const dying = battle({ ...s, phase: "prep", plane: 2, node: 3, hp: 1, on: [u47(1, "Welt"), null, null, null], off: Array(6).fill(null) }, PG);
    // Safety Mechanism keeps the squad at 1 HP (then Sustained Combat heals 2): the run goes on.
    if (!dying.last!.won) { expect(dying.phase).not.toBe("over"); expect(dying.hp).toBe(3); expect(dying.advantageUsed).toContain("safety"); }
    // Without Safety Mechanism, 0 HP ends the run even with Sustained Combat.
    const noSafety = battle({ ...s, advantage: ["sustained-combat"], phase: "prep", plane: 2, node: 3, hp: 1, on: [u47(1, "Welt"), null, null, null], off: Array(6).fill(null) }, PG);
    if (!noSafety.last!.won) expect(noSafety.phase).toBe("over");
  });
});

describe("Named Environment and Strategy rules (rules.ts) and consumables", () => {
  const strat = (s: RunState, name: string, effect: string, pack: CwPack = P47) =>
    pickStrategy({ ...s, phase: "strategy", offers: { strategies: [{ name, rarity: "Silver", effect, planes: [1, 2, 3] }] } }, pack, 0);
  const prep = (s: RunState): RunState => ({ ...s, phase: "prep" });

  it("consumables: Disassembly Wrench, Precision Wrench (reusable, wrench → 1 gold), Smelting Furnace, Special Privilege Card, Good Fortune Token", () => {
    const s = at47(["Welt", "Kafka"], { bag: ["Disassembly Wrench", "Precision Disassembly Wrench", "Smelting Furnace", "Special Privilege Card", "Good Fortune Token"] });
    const worn = { ...s, on: [{ ...s.on[0]!, items: ["Firestorm Surge", "Roller Skates"] }, s.on[1], null, null] };
    const off = equip(worn, P47, 0, { zone: "on", index: 0 });
    expect(off.on[0]!.items).toEqual([]);
    expect(off.bag).toEqual(expect.arrayContaining(["Firestorm Surge", "Roller Skates", "Precision Disassembly Wrench"]));
    expect(off.bag).not.toContain("Disassembly Wrench");
    // The Precision Wrench stays; a later Disassembly Wrench becomes 1 gold.
    const again = equip({ ...worn, bag: ["Precision Disassembly Wrench"] }, P47, 0, { zone: "on", index: 0 });
    expect(again.bag).toEqual(["Precision Disassembly Wrench", "Firestorm Surge", "Roller Skates"]);
    expect(addToBag(again, ["Disassembly Wrench"]).gold).toBe(again.gold + 1);
    // Privilege Card: the first advanced item becomes privileged (uses the second values).
    const priv = equip(worn, P47, 3, { zone: "on", index: 0 });
    expect(priv.on[0]!.items[0]).toBe("Firestorm Surge: Privilege");
    expect(unitPower(priv.on[0]!, "on", P47)).toBeGreaterThan(unitPower(worn.on[0]!, "on", P47));
    expect(describeItem(P47, "Firestorm Surge: Privilege").kindLabel).toMatch(/Privileged/);
    // Smelting Furnace on a bag item: same type (basic → basic).
    const smelt = combineBag({ ...s, bag: ["Smelting Furnace", "Roller Skates"] }, P47, 0, 1);
    expect(smelt.bag).toEqual(["Folding Knife"]);
    // Good Fortune Token: one of the character's recommended advanced items (Kafka: Firestorm Surge).
    const tok = equip(s, P47, 4, { zone: "on", index: 1 });
    expect(tok.bag).toContain("Firestorm Surge");
  });

  it("Trash Bags carry their wiki stats; HP, Max HP and win streak grants", () => {
    expect(itemEffect(P47, "Golden Trash Bag", { place: "on", stars: 1, boss: false }).self).toMatchObject({ on: 0.3, off: 0.3, lucky: 0.3, luckyDmg: 0.3, spd: 0.3, dmg: 0.3 });
    const s = at47(["Welt"], { hp: 50 });
    const hr = strat(s, "Health Recharge", "Gain 30 squad HP and 30 squad Max HP.");
    expect([hr.hp, maxHpOf(hr)]).toEqual([80, 130]);
    const cc = strat(s, "Cost Control", "At the end of combat, for each 10 action value(s) remaining, restores 1 squad HP during finalization. Gains up to 8 squad HP. Immediately gains 8 Gold Coin(s), 15 squad HP and 15 Max HP.");
    expect([cc.gold, cc.hp, maxHpOf(cc)]).toEqual([s.gold + 8, 65, 115]);
    expect(cc.log.at(-1)).not.toMatch(/not simulated/);
    expect(strat(s, "Victories After Victories", "Set current win streak to 4. Earn 4 Gold Coin(s).").streak).toBe(4);
  });

  it("event rules: Growth Fund, Twin Primes, Cashback, Bare Minimum, Goldgrubber, Long-Term Gains, Struggle Protocol, Longtermism", () => {
    const s = at47(["Welt"], { level: 8, xp: 0, gold: 10 });
    const gf = strat(s, "Growth Fund", "Provides 36 Gold Coin(s) when you reach level 9.");
    expect(levelUp(gf, 200).gold).toBe(gf.gold + 36);
    const tp = strat(s, "Twin Primes", "After obtaining this Investment Strategy, gain 2/3/5/7/11 Experience when you first purchase a 1/2/3/4/5-cost character.");
    const shop = [{ name: "Welt", cost: 1, stars: 1 as const }, { name: "Pearl", cost: 1, stars: 1 as const }, null, null, null];
    const b1 = buy(prep({ ...tp, shop }), P47, 0);
    expect(b1.xp).toBe(tp.xp + 2);
    expect(buy(b1, P47, 1).xp).toBe(b1.xp); // only the first 1-cost
    const bm = strat(s, "Bare Minimum", "You cannot purchase characters or refresh in the Store for 3 Node(s). After that, gains 20 Gold Coin(s).");
    expect(buy(prep({ ...bm, shop }), P47, 0).note).toMatch(/Bare Minimum/);
    expect(refresh(prep(bm), P47).note).toMatch(/Bare Minimum/);
    let n = prep(bm); for (let i = 0; i < 3; i++) n = prep(advance({ ...n, phase: "result" }, P47));
    expect(n.log.join(" ")).toMatch(/Bare Minimum: the Store opens again, \+20 gold/);
    const gg = strat({ ...s, gold: 20 }, "Goldgrubber", "Each time you spend Gold Coins to refresh the Store, you'll gain 2 Experience.");
    expect(refresh(prep(gg), P47).xp).toBe(gg.xp + 2);
    const sp = strat(s, "Struggle Protocol", "Purchasing EXP consumes 6 squad HP instead of Gold Coins. Restores 50 squad HP after boss battles.");
    const x = buyXp(prep(sp), P47);
    expect([x.gold, x.hp]).toEqual([sp.gold, sp.hp - 6]);
    const lt = strat({ ...s, gold: 0 }, "Longtermism", "Now and for the next 3 time(s) you enter a new Node, gain 7 Gold Coin(s) each time.");
    expect(lt.gold).toBe(7);
    let l = lt; for (let i = 0; i < 4; i++) l = advance({ ...l, phase: "result" }, P47);
    expect(l.log.filter((x2) => x2.startsWith("Longtermism: +7")).length).toBe(3);
  });

  it("combat rules change strength: Lone Wolf, Role Model, Team Power, Triple Threes, Hope of the Team, Easy Mode", () => {
    const s = at47(["Welt", "Kafka", "Feixiao"]);
    const base = teamPower(s, P47).power;
    const lone = strat(s, "Lone Wolf", "If the character has no active non-independent Bond, grants the character 120% On/Off-Field Strength and 36% DMG Mitigation.");
    // Welt and Kafka share Stellaron Hunters (a Faction Bond); only Feixiao has no non-independent Bond.
    const per = (st: RunState, n: string) => teamPower(st, P47).per.find((p) => p.name === n)!.power;
    expect(per(lone, "Feixiao")).toBeGreaterThan(per(s, "Feixiao") * 1.8);
    expect(per(lone, "Welt")).toBeCloseTo(per(s, "Welt"));
    for (const [name, text] of [["Role Model: Gold", "During combat, the member ranking first in DMG dealt becomes \"Role Model\" and their On/Off-Field Strength increases by 40%. Other members' On/Off-Field Strength increases by 10%."],
      ["Team Power: Gold", "For each activated Bond, the squad gains 6% On/Off-Field Strength and 4% HP Amplification."],
      ["Triple Threes", "Characters that are 3-star, 3-cost, or equipped with 3 items gain 10% SPD Amplification and 25% On/Off-Field Strength. These effects stack across different conditions."],
      ["Hope of the Team", "The ally character in the first on-field position gains 15% DMG Amplification and 15% HP Amplification."]] as const) {
      const r = strat(s, name, text);
      expect(teamPower(r, P47).power, name).toBeGreaterThanOrEqual(base);
      expect(r.log.at(-1), name).not.toMatch(/not simulated/);
    }
    const hard = { ...s, extraDifficulty: 6 };
    expect(enemyPower(strat(hard, "Easy Mode", "Reduces the difficulty of enemies by 3, down to a minimum of 0."), P47)).toBeLessThan(enemyPower(hard, P47));
    // Star Shifting: a 1-cost character fights at 3-star.
    const ss = strat(s, "Star Shifting", "At the start of combat, transforms a random 1-cost character into 3 star(s).");
    expect(teamPower(ss, P47).per.find((p) => p.name === "Welt")!.power).toBeGreaterThan(teamPower(s, P47).per.find((p) => p.name === "Welt")!.power * 1.8);
  });

  it("environments: Personal Accident Insurance adds a Supply before each Boss; War Frontier; Excess Budget; Long-Term Gains", () => {
    const s0 = newRun(P47, "env-rules", "A3-1");
    const env = (name: string, effect: string) => chooseEnvironment({ ...s0, offers: { environments: [{ name, effect }] } }, P47, 0);
    const pai = env("Personal Accident Insurance", "An extra supply phase is added before every Boss Node.");
    for (let p = 0; p < 3; p++) { const k = nodeKinds(p, pai); expect(k.at(-1)).toBe("Boss"); expect(k.at(-2)).toBe("Supply"); expect(k.length).toBe(RULES.planes[p].length + 1); }
    expect(nodeKinds(2, env("War Frontier", "All Combat Nodes in the Third Plane are replaced with Encounter Nodes."))).not.toContain("Combat");
    const eb = env("Excess Budget", "In supply phases, characters will carry two items.");
    const sup = enterNode({ ...eb, plane: 0, node: RULES.planes[0].indexOf("Supply") }, P47);
    expect(sup.offers.supply!.every((o) => (o.items ?? []).length === 2)).toBe(true);
    const lt = prep({ ...env("Long-Term Gains", "After refreshing 30 time(s) by spending Gold Coins, receives 20 Gold Coins. Afterwards, refreshing only costs 1 Gold Coin in this run."), gold: 200, freeRefreshes: 0 });
    let r = lt; for (let i = 0; i < 30; i++) r = refresh(r, P47);
    expect(r.gold).toBe(200 - 60 + 20);
    expect(refreshCostOf(r)).toBe(1);
  });

  it("coverage tags come from the same parser a run uses", () => {
    expect(effectCoverage(P47, "Growth Fund", "Provides 36 Gold Coin(s) when you reach level 9.").status).toBe("full");
    expect(effectCoverage(P47, "Holiday Giftbox", "Gain a random massive reward.").status).toBe("none");
    const part = effectCoverage(P47, "Chimera Growth Log", "When the Store levels up, obtains 2 \"Chimera Energy\" and 6 Gold Coins. Obtains 1 \"Welt\" and 1 \"Chimera Projector.\"");
    // The Chimera Projector is a real item now (used on the Beast Garden), so the whole text is simulated.
    expect(part.status).toBe("full");
    expect(part.applied.join(" ")).toMatch(/Chimera Projector/);
    const gift = effectCoverage(P47, "Gift of Destiny", "Immediately receives a \"Surprise Box.\" The present opens after 12 Node(s). After a perfect victory in combat, additionally reduces the countdown by 1.");
    expect(gift.status).toBe("full");
    expect(gift.applied.join(" ")).toMatch(/contents aren't on the wiki/);
  });

  it("conditional grants wait for their condition: The Sunken Arena, Diamond Dealer, Stars To Stars, Value Investing", () => {
    const s0 = newRun(P47, "cond", "A0-1");
    const sunk = chooseEnvironment({ ...s0, offers: { environments: [{ name: "The Sunken Arena", effect: 'Obtain a "Wealth Gem" upon achieving the first 5-win streak in this round.' }] } }, P47, 0);
    expect(sunk.bag).not.toContain("Wealth Gem");
    const fight = battle(prep({ ...sunk, streak: 4, plane: 0, node: 3, on: [u47(1, "Kafka", 3), u47(2, "Jade", 3), null, null], off: Array(6).fill(null) }), P47);
    if (fight.last!.won) expect(fight.bag).toContain("Wealth Gem");
    const s = at47(["Welt"], { level: 8, xp: 0 });
    const dd = strat(s, "Diamond Dealer", 'Gains "Wealth Gem" upon reaching Lv. 9.');
    expect(dd.bag).not.toContain("Wealth Gem");
    expect(levelUp(dd, 200).bag).toContain("Wealth Gem");
    const st = strat(s, "Stars To Stars", 'Upon merging a 3-star character, obtain 5 Gold Coin(s). Immediately obtain 1 "Staff Projector."');
    const three = merge({ ...st, bench: [u47(70, "Pearl", 2), u47(71, "Pearl", 2), u47(72, "Pearl", 2), ...Array(6).fill(null)] });
    expect(three.gold).toBe(st.gold + 5);
    const vi = strat(at47(["Welt"]), "Value Investing: Gold", "Obtain 1 random 2-star 1-cost character. Upon entering each new Node, get a 1-star version of this character, and after getting supplies, get 2 more, lasting until the end of this run.");
    const name = vi.ruleText?.value;
    expect(name).toBeTruthy();
    const next = advance({ ...vi, phase: "result" }, P47);
    expect(next.log.join(" ")).toContain(`Value Investing: ${name} joins.`);
  });

  it("Fusion Summon, Recycling Program, Obstinate, Free Market, Equipment Liquidation", () => {
    const s = at47(["Welt", "Kafka"]);
    const fs = strat(s, "Fusion Summon", 'When a character equips 2 identical advanced equipment, they will be synthesized into corresponding privileged equipment. Obtain 1 "Basic Weapon Box."');
    const worn = { ...prep(fs), on: [{ ...fs.on[0]!, items: ["Firestorm Surge"] }, fs.on[1], null, null], bag: ["Firestorm Surge"] };
    expect(equip(worn, P47, 0, { zone: "on", index: 0 }).on[0]!.items).toEqual(["Firestorm Surge: Privilege"]);
    const rp = strat(s, "Recycling Program", "When selling a character, advanced equipment will be broken down into basic equipment. Gains 1 piece(s) of advanced equipment, and gains 1 piece(s) of random basic equipment after 5 Nodes.");
    expect(rp.triggers?.some((t) => t.source === "Recycling Program" && t.after === 5)).toBe(true);
    const sold = sell({ ...prep(rp), bag: [], on: [{ ...rp.on[0]!, items: ["Firestorm Surge"] }, rp.on[1], null, null] }, { zone: "on", index: 0 }, P47);
    expect(sold.bag.sort()).toEqual(["Folding Knife", "Roller Skates"]);
    const ob = strat(s, "Obstinate", "When combat fails, increases the ally squad's DMG taken by 5, but maintains the original win streak. Gain 6 Gold Coin(s).");
    const lost = battle(prep({ ...ob, streak: 3, plane: 2, node: 6, on: [u47(1, "Welt"), null, null, null], off: Array(6).fill(null) }), P47);
    if (!lost.last!.won) expect(lost.streak).toBe(3);
    const fm = strat(s, "Free Market", "Whenever you are about to gain one piece of basic equipment, gains 1 \"Basic Weapon Box\" instead. Gains 1 piece(s) of random basic equipment.");
    expect(fm.bag).toEqual(["Basic Weapon Box"]);
    const el = strat(s, "Equipment Liquidation", 'Equipment can be sold. Immediately obtains 2 "Basic Weapon Box." At the start of each plane, obtains 1 random piece(s) of basic equipment.');
    const withKnife = prep({ ...el, bag: ["Folding Knife"] });
    expect(sellItem(withKnife, P47, 0).gold).toBe(withKnife.gold + 1);
    expect(el.triggers?.some((t) => t.on === "plane" && t.repeat)).toBe(true);
  });
});

// ---- Stage 2: an Investment Strategy's unnamed item, and the Astropolis Merchant Guild's bonuses and card.
describe("stage 2: Intern Development Plan and Astropolis Merchant Guild", () => {
  const offering = (effect: string): RunState => ({
    ...at49([u49(1, "Welt")]), phase: "strategy",
    offers: { strategies: [{ name: "Intern Development Plan", rarity: "Silver", planes: [1], effect }], strategyMeta: { grades: ["Silver"], why: ["rolled"], refreshes: 0, refreshable: true, kind: "node" } },
  });
  const projectors = (s: RunState) => s.bag.filter((i) => i === "Intern Projector").length;
  /** The number of Intern Projectors held after each of the next `n` nodes entered. */
  const over = (s0: RunState, n: number) => { let s = s0; return Array.from({ length: n }, () => { s = enterNode({ ...s, phase: "prep", layout: undefined }, P49); return projectors(s); }); };

  it("Intern Development Plan: 1 Intern Projector when picked, 2 more at the fourth node entered after it, and no more", () => {
    const picked = pickStrategy(offering('Obtain 1 "Unknown." After entering 4 new node(s), obtain another 2 "Unknown." On/Off-Field Strength of ally 1-Cost characters increase by 8%.'), P49, 0);
    expect(picked.strategies.map((x) => x.name)).toEqual(["Intern Development Plan"]);
    expect(projectors(picked)).toBe(1);
    expect(picked.log.join("\n")).toContain("Intern Projector (ASSUMED name for the item the text leaves unnamed)");
    // Three nodes: nothing. The fourth: 2 more. Later nodes: nothing more.
    expect(over(picked, 7)).toEqual([1, 1, 1, 3, 3, 3, 3]);
    let s = picked;
    for (let i = 0; i < 4; i++) s = enterNode({ ...s, phase: "prep", layout: undefined }, P49);
    expect(s.log.filter((l) => /^Intern Development Plan: \+2 Intern Projector \(4 nodes entered since it was picked\)\.$/.test(l.replace(/^.*?: (?=Intern Development Plan)/, "")))).toHaveLength(1);
    // The same run and seed give the same bag.
    expect(over(picked, 7)).toEqual(over(JSON.parse(JSON.stringify(picked)), 7));
  });

  it("Intern Development Plan: the number is the plan's own, a named item is used as named, and an unnamed item of any other plan stays unnamed", () => {
    const three = pickStrategy(offering('Obtain 1 "Unknown." After entering 4 new node(s), obtain another 3 "Unknown."'), P49, 0);
    expect(over(three, 5)).toEqual([1, 1, 1, 4, 4]);
    const named = pickStrategy(offering('Obtain 1 "Folding Knife." After entering 4 new node(s), obtain another 5 "Intern Projector."'), P49, 0);
    expect(named.bag).toContain("Folding Knife");
    expect(over(named, 5)).toEqual([0, 0, 0, 5, 5]);
    expect(named.log.join("\n")).not.toContain("ASSUMED name for the item the text leaves unnamed");
    // Without the plan nothing is granted at any node.
    expect(over(at49([u49(1, "Welt")]), 5)).toEqual([0, 0, 0, 0, 0]);
    const [other, applied] = applyEffect(at49([u49(1, "Welt")]), P49, 'Obtain 1 "Unknown."', createRng("o"), "Some Other Plan");
    expect(other.bag).toEqual([]);
    expect(applied.join(" | ")).not.toMatch(/Intern Projector/);
  });

  it.skipIf(!process.env.CW_PACK)("Intern Development Plan on the wiki snapshot: whatever name the page gives, 1 Intern Projector now and 2 at the fourth node", () => {
    const real = readPack(process.env.CW_PACK!).strategies!.find((x) => x.name === "Intern Development Plan")!;
    const picked = pickStrategy(offering(real.effect), P49, 0);
    expect(projectors(picked)).toBe(1);
    expect(over(picked, 6)).toEqual([1, 1, 1, 3, 3, 3]);
    expect(effectCoverage(P49, real.name, real.effect)).toMatchObject({ status: "full", missing: [] });
  });

  // An invented page in the Guild's form (the real one is read from the snapshot in cw-fight-sentences.test.ts).
  const GUILD = ["Topaz & Numby", "Pearl", "Yao Guang", "Aventurine • Waveflair", "Jade"];
  const guild = { name: "Astropolis Merchant Guild", category: "Faction", members: GUILD, summary: "Every Guild character on the board gives members of the Bond 2% Lucky Strike Rate and Lucky Strike DMG, growing with their stars.", levels: [lv(1), lv(2), lv(3), lv(4), lv(5)] };
  const PM: CwPack = { ...P49, bonds: [...P49.bonds, guild] };
  const fx = (stars: number[]) => bondEffect(PM, { bond: guild, count: stars.length, active: guild.levels[stars.length - 1], next: null, tier: "bronze" },
    { placed: stars.map((n, i) => ({ uid: i + 1, name: GUILD[i], cost: 2, stars: n, items: [], place: "on" as const, base: 100 })), nodes: 1, isBasic: () => false, boss: false, storeLevel: 3 });

  it("Astropolis Merchant Guild: members gain 2% Lucky Strike Rate and Lucky Strike DMG per star of its characters, doubled from level 3", () => {
    // Regression (stage 2): the summary's 2% was also read as a flat stat, so Lucky Strike Rate was 2 points too high.
    expect(levelStats(guild.summary)[0]).toEqual({ lucky: 0.02 });
    const near = (got: Partial<Record<string, number>>, n: number) => { expect(got.lucky).toBeCloseTo(n, 9); expect(got.luckyDmg).toBeCloseTo(n, 9); expect(Object.keys(got).sort()).toEqual(["lucky", "luckyDmg"]); };
    near(fx([1]).members, 0.02);
    near(fx([2, 1]).members, 0.06);
    near(fx([3, 1, 1]).members, 0.2);
    near(fx([3, 3, 2, 1, 1]).members, 0.4);
    expect(fx([3, 1, 1]).squad).toEqual({});
    // In a run: the members gain it and nobody else does.
    // (A state of its own for each pack: a run's team is worked out once per state.)
    const stat = (pack: CwPack, name: string) => teamPower(at49([u49(1, "Topaz & Numby", 2), u49(2, "Yao Guang"), u49(3, "Welt")]), pack).per.find((x) => x.name === name)!.stats;
    for (const name of ["Topaz & Numby", "Yao Guang"]) for (const k of ["lucky", "luckyDmg"] as const) expect(stat(PM, name)[k] - stat(P49, name)[k], `${name} ${k}`).toBeCloseTo(0.06, 9);
    for (const k of ["lucky", "luckyDmg"] as const) expect(stat(PM, "Welt")[k] - stat(P49, "Welt")[k]).toBeCloseTo(0, 9);
  });

  it("Astropolis Merchant Guild: five of its characters deployed give the Astropolis Privilege Card, once", () => {
    const card = (s: RunState) => s.bag.filter((i) => i === "Astropolis Privilege Card").length;
    const board = (n: number) => at49(GUILD.slice(0, n).map((name, i) => u49(i + 1, name)));
    expect(card(settle(board(4), PM))).toBe(0);
    const five = settle(board(5), PM);
    expect(card(five)).toBe(1);
    expect(five.log.filter((l) => /Astropolis Merchant Guild \(5\): Astropolis Privilege Card\./.test(l))).toHaveLength(1);
    expect(cardUses(five)).toBe(1);
    // Settling again, or dropping to four and coming back, gives no second card.
    expect(card(settle(JSON.parse(JSON.stringify(five)), PM))).toBe(1);
    const back = settle({ ...settle({ ...five, on: [...five.on.slice(0, 3), null] }, PM), on: five.on }, PM);
    expect(card(back)).toBe(1);
    // Without the Bond in the pack nothing is granted.
    expect(card(settle(board(5), P49))).toBe(0);
  });
});
