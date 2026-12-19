import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { elationSummary, hpAt, turnOrder, turnsOf } from "../currencywars/timeline";
import { profileFactor, simulateFight, type EnemyIn, type FighterIn, type FightIn, type FightOut } from "../currencywars/engine";
import { activeAffixes, affix, affixStats } from "../currencywars/affixes";
import { enemyBoost } from "../currencywars/enemies";
import { bondNames, membersOf, trackedMatches } from "../currencywars/bonds";
import { characterStats, itemBoosts, parseStatLine } from "../currencywars/stats";
import { gearStatus, recommendedFor } from "../../components/currencywars/RecommendedGear";
import { mergeCollection } from "../../components/currencywars/Escapade";
import { craftableNow, fillUnknown, gearMark, gearNeeds } from "../currencywars/gear";
import { combinations, combineResult, describe as describeItem, goldOreName, isOre, oreName } from "../currencywars/items";
import { cwIcon } from "../currencywars/icons";
import { catalogOf, planKey } from "../currencywars/catalog";
import { cardNames, cleanWikitext, fieldOf, parseCharInfo, parseRareEquipment, parseDifficulty, parseEnvironments, parseEquipment, parseOpponents, parseStrategies, wikiTableRows } from "../currencywars/parse";
import {
  addToBag, affixesOf, costMedian, countdownOf, effectCoverage, levelUp, strategyDifficultyOf, unitBase, maxHpOf, receive, refreshCostOf, sellItem,
  ASSUMED, advance, applyEffect, enterNode, refreshStrategy, gradeRulesOf, ahaStar, equipAha, promoteAeonAha, placedBondStates, rerollEnvironments, openOre, skipSupply, teamSize, battle, buy, buyXp, chooseEnvironment, combineBag, deployed, enemyPower, equip, merge, moveUnit, newRun,
  autoArrange, buildFight, cardUses, infoOf, pickChoice, gardenItem, gmAction, gmConsole, ITEM_ASSUMED, weakened,
  nodeKind, nodeKinds, objectives, pickStrategy, pickSupply, recipe, refresh, RULES, sell, teamPower, toggleLock, unitItems, unitPower, units, type RunState, pickTea, choosePlotArmor, settle, useSwap, nextInterlude,
} from "../currencywars/run";
import { chooseProtagonist, eligible, refreshPlot, refreshPrice, changeProtagonist, plotOf, plotOptions, PLOT_ARMOR_CONFIG } from "../currencywars/plotArmor";
import { buyTsr, refreshTsr, tsrIncome, tsrOf, priceOf, tsrGood, TSR_GOODS } from "../currencywars/trailblazeStore";
import { COMPANIONS } from "../currencywars/voyageCompanions";
import { afterFight, boxOptions, openBox, shiftEarlier, SINGULARITY } from "../currencywars/escapade";
import { bondEffect, COMPONENTS, elationCartridge, EMBLEM_PASSIVE, itemEffect, levelStats, powerMult, zeroStats } from "../currencywars/combat";
import { HACKING_LEVELS, MEAL_NAMES, specialItem } from "../currencywars/specialItems";
import { offerGrades, shiftGrade } from "../currencywars/strategyGrades";
import { abilityCard } from "../currencywars/abilities";
import { KIT_ACTIONS, kitCoverage, kitEffect, starValue } from "../currencywars/kits";
import { kitScale, profileFor, profileOf, profileSummary, typicalMoves } from "../currencywars/profiles";
import { describeHits, hasNumbers, hitsTotal, moveSet, MOVES_ASSUMED, readHits, usesNumbers } from "../currencywars/moves";
import { emptyLayout, lockReason, payRun, resetLayout, syncSeason, unlockNode, advNode } from "../currencywars/advantage";
import { ahaSpeed, elationPrep, PUNCHLINE } from "../currencywars/elation";
import { bondVariants, CW_PACK_SCHEMA, downloadCwPack, withVariants, type CwPack } from "../currencywars/sim";
import { advise, adviceEffect, outlook, outlookScore, teamLab } from "../currencywars/advisor";
import { createRng } from "../warp/simulator";
import { readPack } from "../../../scripts/cw-coverage-input";
// Shared fixtures (moved to fixtures/cw/packs.ts unchanged, so other test files can use them).
import { at47, autoplay, ENV, EQUIP, fa, fe, OPP, P47, PACK, playFull47, STR, STRAT, u47, waves5 } from "./fixtures/cw/packs";
import { SCENARIOS, SP } from "./fixtures/cw/scenarios";

const KAFKA = `{{Currency Wars Character Infobox
|name           = Kafka
|cost           = 5
|field          = On Field
|role1          = DPS
|role2          = Support
|bond1          = Stellaron Hunters
|bond2          = DoT
}}
{{Currency Wars Character Details
|hp1 = 60%
|hp2 = 108%
|hp3 = 500%
|on_field1 = 200
|on_field2 = 320
|on_field3 = 2000
|off_field1 = 0
|off_field2 = 0
|off_field3 = 0
}}`;

describe("Currency Wars table parsers", () => {
  it("reads wikitables with multi-line cells and attributes", () => {
    const rows = wikiTableRows(`{|\n! a !! b\n|-\n|rowspan=2| x || y\n|-\n| z\n* more\n|}`);
    expect(rows).toEqual([["x", "y"], ["z\n* more"]]);
  });

  it("parses equipment with recipes and without duplicated icon names", () => {
    const eq = parseEquipment(EQUIP);
    expect(eq.basic).toEqual([{ name: "Roller Skates", tags: ["SPD"], stats: "SPD Amplification: 5%" }, { name: "Folding Knife", tags: ["On-Field"], stats: "On-Field Strength: 10%" }]);
    expect(eq.advanced[0]).toMatchObject({ name: "Firestorm Surge", recipe: ["Folding Knife", "Roller Skates"], users: ["Kafka", "Welt"], tags: ["Consecutive Action", "DPS"] });
    expect(eq.advanced[0].stats[1]).toBe("On-Field Strength 25%/50%");
  });

  it("keeps a single card's commas and splits card lists", () => {
    expect(cardNames("{{Card|Savage God, Mad King|x=1}}")).toEqual(["Savage God, Mad King"]);
    expect(cardNames("{{Card List|A; B|delim=;}} {{Card List|C, D}}")).toEqual(["A", "B", "C", "D"]);
  });

  it("parses opponents and difficulty steps, tolerating the page's typos", () => {
    const opp = parseOpponents(OPP);
    expect(opp.map((o) => o.name)).toEqual(["Strifront Legion", "Everwinter Trade Union", "Ironwill Corps"]);
    expect(opp[0].bosses).toEqual(["Savage God, Mad King, Incarnation of Strife"]);
    const diff = parseDifficulty(OPP);
    expect(diff.map((d) => d.id)).toEqual(["A0-1", "A0-2"]);
    expect(diff[0]).toMatchObject({ rank: "A0 Black Iron", difficulty: 1, effects: ['The match starts with a "Precision Disassembly Wrench"'] });
    expect(diff[0].planes.map((p) => p.hp)).toEqual([4, 5, 5]);
    expect(diff[1].planes.map((p) => p.hp)).toEqual([8, 9, 11]);
  });

  it("parses environments, strategies by rarity and character pages", () => {
    expect(parseEnvironments(ENV)[1]).toEqual({ name: "Talent Recruitment", effect: "Start with 1 random 4-cost character(s)." });
    const st = parseStrategies(STRAT);
    expect(st.map((s) => [s.name, s.rarity, s.planes])).toEqual([["Interest Rate Increase", "Prismatic", [1]], ["Buy-Out", "Gold", [1, 2]], ["Small Help", "Silver", [1, 2, 3]]]);
    expect(parseCharInfo(KAFKA)).toMatchObject({ cost: 5, field: "on", roles: ["DPS", "Support"], bonds: ["Stellaron Hunters", "DoT"], onField: [200, 320, 2000], offField: [0, 0, 0], hp: [60, 108, 500] });
    expect(parseCharInfo("no infobox")).toBeNull();
  });

  it("drops the nobold flag on either side of coloured text", () => {
    expect(cleanWikitext("for every {{Color|highlight|nobold=1|10 Gold Coins}} and {{Color|highlight|15%|nobold=1}}")).toBe("for every 10 Gold Coins and 15%");
  });
});

describe("variant bonds", () => {
  const b = (name: string) => ({ name, category: "Faction", members: ["A"], summary: "", levels: [] });
  const list = [b("Phantasmoon Games: Wishpower"), b("Phantasmoon Games: Roll-Call"), b("Beast Garden"), b("Twin Dragons: Solo")];
  it("groups per-game variants and keeps one", () => {
    expect(bondVariants(list)).toEqual({ "Phantasmoon Games": ["Phantasmoon Games: Wishpower", "Phantasmoon Games: Roll-Call"] });
    expect(withVariants(list).map((x) => x.name)).toEqual(["Phantasmoon Games: Wishpower", "Beast Garden", "Twin Dragons: Solo"]);
    expect(withVariants(list, { "Phantasmoon Games": "Phantasmoon Games: Roll-Call" }).map((x) => x.name)).toEqual(["Phantasmoon Games: Roll-Call", "Beast Garden", "Twin Dragons: Solo"]);
  });
});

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

  it("on the wiki's countdown, untuned, a sensible player clears 12 of 40 A0 runs and a passive one none; the stage 1 cohort cleared more than half; runs replay from their seed", () => {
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
    // 2. Today's code, pinned exactly: which of the 40 sensible runs clear on the wiki's countdown with every balance
    //    number as stage 1 left it. 12 of 40 is below the "more than half" target, and that is the measured cost of
    //    the correction, not a target. STAGE 3 MUST RESTORE `rate(smart) > 0.5` on live runs when it rebalances.
    //    Until then a task that moves these runs on purpose corrects the list and gives its reason in
    //    docs/CURRENCY_WARS_STAGE2.md; a run that stops clearing by accident fails here by seed.
    //    The list is written out here on purpose: it is not read from the frozen file (later code need not reproduce
    //    that) nor from clear-rates-stage1.json (which CW_GOLDEN_UPDATE=1 rewrites).
    const SMART_CLEARS = ["s2", "s5", "s10", "s11", "s22", "s25", "s27", "s28", "s29", "s31", "s32", "s36"];
    expect(SMART_CLEARS).toHaveLength(12);
    expect(clearedSeeds(smart)).toEqual(SMART_CLEARS);
    expect(clearedSeeds(idle)).toEqual([]);
    expect(smart.every((x) => x.phase === "over")).toBe(true);
    expect(autoplay("s3")).toEqual(smart[3]);
    const goals = objectives(smart[0], PACK);
    expect(goals).toHaveLength(6);
  }, 30_000);
});

describe("emblems, gems and Crystal Ores", () => {
  const RARE = `====Diamond & Treasure Gem====
{|class="wikitable"
! Equipment !! Tags !! Effect !! Synthesis
|-
| [[File:Equipment Red Gem.png|50px]]<br />Red Gem
| Diamond
| Used to synthesize Faction Emblems.<br /><br />''"quote"''
| N/A
|-
| [[File:Equipment Wealth Gem.png|50px]]<br />Wealth Gem
| Diamond
| Owning a Gem increases the team size limit by 1.
| {{nowrap|[[File:Equipment Red Gem.png|40px]] + [[File:Equipment Red Gem.png|40px]]}}<br />{{nowrap|[[File:Equipment Red Gem.png|40px]] + [[File:Equipment Blue Gem.png|40px]]}}
|}
====Emblem====
{|class="wikitable"
! Equipment !! Tags !! Stats !! Effect !! Users !! Synthesis
|-
| [[File:Equipment A Emblem.png|50px]]<br />Galactic Voyager Emblem
| Emblem
| {{Icon|Break Efficiency}} Break Efficiency 40%
| Grants the wearer the "Galactic Voyager" Bond.
| {{Card List|Fugue|type=x}}
| {{nowrap|[[File:Equipment Red Gem.png|40px]] + [[File:Equipment Aether Drill.png|40px]]}}
|-
| [[File:Equipment A Emblem.png|50px]]<br />Galactic Voyager Emblem
| Emblem
| x
| Grants wearer the "Galactic Voyager" Bond.
| x
| N/A
|-
| [[File:Equipment B Emblem.png|50px]]<br />Astropolis Merchant Guild Emblem
| Emblem
| {{Icon|DMG Amplification}} DMG Amplification 15%
| Grants wearer the "Astropolis Merchant Guild" Bond.
| {{Card List|Jade|type=x}}
| N/A
|}`;

  it("parses emblems (both wordings, no duplicates) and gem recipes", () => {
    const r = parseRareEquipment(RARE);
    expect(r.emblems.map((e) => [e.name, e.bond, e.recipe])).toEqual([["Galactic Voyager Emblem", "Galactic Voyager", ["Red Gem", "Aether Drill"]], ["Astropolis Merchant Guild Emblem", "Astropolis Merchant Guild", null]]);
    expect(r.gems.map((g) => [g.name, g.recipes.length])).toEqual([["Red Gem", 0], ["Wealth Gem", 2]]);
    expect(r.gems[0].effect).toBe("Used to synthesize Faction Emblems.");
  });

  it("Labor Dispatch Contract gives an emblem and a Bond character at each Boss node", () => {
    const s = chooseEnvironment(newRun(PACK, "ld", "A0-1"), PACK, 1);
    const [a, applied] = applyEffect(s, PACK, "Gain a random emblem. Each time you enter a Boss Node, receive a random character with the corresponding Bond.", createRng("e"));
    const emblem = a.bag.find((x) => x.endsWith("Emblem"))!;
    expect(emblem).toBeTruthy();
    expect(a.dispatchBond).toBe(emblem.replace(" Emblem", ""));
    expect(applied.join(" ")).toMatch(/Boss node/);
    const atBoss = enterNode({ ...a, plane: 0, node: 8, phase: "result", dispatchBond: "Stellaron Hunters" }, PACK);
    expect(atBoss.log.at(-1) ?? "").toBeDefined();
    expect(atBoss.log.some((l) => /Labor Dispatch: (Kafka|Welt|Pearl)/.test(l))).toBe(true);
  });

  it("an equipped Emblem joins its Bond; gems combine; a Wealth Gem raises team size", () => {
    let s = chooseEnvironment(newRun(PACK, "em", "A0-1"), PACK, 1);
    s = { ...s, on: [{ uid: 1, name: "Kafka", cost: 5, stars: 1, items: [] }, { uid: 2, name: "Robin", cost: 2, stars: 1, items: [] }, null, null], off: Array(6).fill(null), bench: Array(9).fill(null), bag: ["Stellaron Hunters Emblem"] };
    expect(teamPower(s, PACK).bonds.map((b) => b.bond.name)).toEqual([]);
    s = equip(s, PACK, 0, { zone: "on", index: 1 });
    expect(teamPower(s, PACK).bonds.map((b) => [b.bond.name, b.count])).toEqual([["Stellaron Hunters", 2]]);
    expect(combineResult(PACK, "Folding Knife", "Red Gem")).toBe("Stellaron Hunters Emblem");
    expect(combineBag({ ...s, bag: ["Red Gem", "Folding Knife"] }, PACK, 0, 1).bag).toEqual(["Stellaron Hunters Emblem"]);
    expect(combineBag({ ...s, bag: ["Red Gem", "Blue Gem"] }, PACK, 0, 1).bag).toEqual(["Wealth Gem"]);
    expect(combinations(PACK, "Folding Knife").map((c) => c.makes)).toEqual(["Firestorm Surge", "Stellaron Hunters Emblem"]);
    expect(teamSize({ ...s, bag: ["Wealth Gem"] })).toBe(teamSize(s) + 1);
  });

  it("opens ores: fixed-gold ores pay exactly, tier ores give something and count as opened", () => {
    let s = chooseEnvironment(newRun(PACK, "ore", "A0-1"), PACK, 1);
    s = { ...s, bag: [goldOreName(8), oreName("Blue")], gold: 0 };
    const a = openOre(s, PACK, 0);
    expect(a.gold).toBe(8);
    expect(a.bag).toEqual([oreName("Blue")]);
    expect(a.stats.goldEarned).toBe(s.stats.goldEarned + 8);
    const b = openOre(a, PACK, 0);
    expect(b.bag.filter(isOre)).toHaveLength(0);
    expect(b.stats.oresOpened).toBe(2);
    expect(b.note).toMatch(/^Opened Blue Crystal Ore: .+/);
    expect(describeItem(PACK, oreName("Prismatic")).details.length).toBeGreaterThan(0);
  });

  it("Reward nodes drop ores; Prismatic Ore and Gold Miner strategies work; Print More Money gives an ore", () => {
    let s = chooseEnvironment(newRun(PACK, "rw", "A0-1"), PACK, 1);
    const [st] = applyEffect(s, PACK, "Get an extra Prismatic Crystal Ore that is packed with valuable treasures at the next Reward Node.", createRng("p"));
    s = { ...st, phase: "prep", plane: 0, node: 0 };
    const r = battle(s, PACK);
    expect(r.last!.kind).toBe("Reward");
    expect(r.last!.ores!.length).toBe(ASSUMED.rewardOres + 1);
    expect(r.bag).toContain(oreName("Prismatic"));
    expect(r.pendingOres).toEqual([]);
    const [gm] = applyEffect(s, PACK, "When opening a crystal ore, there is a 50% chance to obtain a crystal ore of one tier lower, with a very small chance to obtain a Prismatic Crystal Ore. Immediately obtains a Gold Crystal Ore.", createRng("g"));
    expect(gm.oreEcho).toBe(true);
    expect(gm.bag).toContain(oreName("Gold"));
    const [pm] = applyEffect(s, PACK, "Gains a crystal ore worth 6/8/12 Gold Coin(s) at the start of Plane 1/2/3 respectively.", createRng("m"));
    const p2 = enterNode({ ...pm, plane: 1, node: 0 }, PACK);
    expect(p2.bag).toContain(goldOreName(8));
  });
});

describe("battle engine: the fight decides the result", () => {
  it("a win ends with every enemy at 0 HP before the countdown; idle allies never act; waves come in turn", () => {
    const tl = simulateFight({ allies: [fa("Kafka", 600), fa("Pearl", 0, 0, { idle: true })], enemies: waves5(200), limit: 300, reviveCost: 15, boss: false }, createRng("w"));
    const end = hpAt(tl, tl.end);
    expect(tl.won).toBe(true);
    expect(tl.units.filter((u) => u.side === "enemy").every((u) => end.get(u.id) === 0)).toBe(true);
    expect(tl.end).toBeLessThan(300);
    expect(tl.kills).toBe(5);
    expect(tl.events.some((e) => e.kind === "wave")).toBe(true);
    expect(tl.events.filter((e) => e.kind === "hit" && e.from === "a1")).toHaveLength(0);
    expect(tl.events.every((e, i) => i === 0 || tl.events[i - 1].t <= e.t)).toBe(true);
  });
  it("a loss runs out of Action Value, and the share cleared is the HP actually removed", () => {
    const tl = simulateFight({ allies: [fa("Welt", 100)], enemies: waves5(200), limit: 250, reviveCost: 15, boss: false, flat: true }, createRng("l"));
    expect(tl.won).toBe(false);
    expect(tl.end).toBe(250);
    // Two turns (AV 100 and 200) of 100 DMG against 1,000 HP.
    expect(tl.cleared).toBeCloseTo(0.2, 5);
    expect(tl.events.at(-1)!.text).toBe("Out of Action Value");
  });
  it("more strength, more SPD or an Ultimate wins a fight that was lost", () => {
    const foes = () => [fe("Big Boss", 1000, { boss: true, phases: 3 })];
    const run = (a: FighterIn) => simulateFight({ allies: [a], enemies: foes(), limit: 300, reviveCost: 15, boss: true, flat: true }, createRng("b"));
    expect(run(fa("A", 150)).won).toBe(false); // turns at 100 and 200 (the third would land exactly on the buzzer, with Ultimate Instant ×2 from AV 200)
    expect(run(fa("A", 400)).won).toBe(true);
    expect(run(fa("A", 150, 1)).won).toBe(true); // SPD 200: five turns
    const boss = run(fa("A", 400));
    expect(boss.events.filter((e) => e.kind === "phase")).toHaveLength(2);
    expect(boss.events.some((e) => e.kind === "kill")).toBe(true);
  });
  it("a killing blow revives the character at once and takes Action Value off the countdown; the fight never ends before its last blow", () => {
    const glass = (limit: number) => simulateFight({ allies: [fa("Glass", 1, 0, { maxHp: 50 })], enemies: [fe("Brute", 1e6, { atk: 500, spd: 200 })], limit, reviveCost: 35, boss: false }, createRng("k"));
    const tl = glass(300);
    expect(tl.falls).toBeGreaterThan(0);
    expect(tl.penalty).toBe(35 * tl.falls);
    expect(tl.events.some((e) => e.kind === "revive" && e.av === 35)).toBe(true);
    // Corrected in 3.0 (defect 4). 2.0.1 asserted only `end = limit − penalty` here. That is where a fight ends when
    // the countdown runs out between two blows, as it does in this one, but the engine also set it when a blow's
    // penalty was larger than the time left, which put the end before that blow. What holds in both cases: nothing
    // is left, the end is the last thing recorded, and it is never earlier than `limit − penalty`.
    const ended = (x: typeof tl) => [x.avLeft, x.events.at(-1)!.kind, Math.max(...x.events.map((e) => e.t)) === x.end];
    expect(ended(tl)).toEqual([0, "end", true]);
    expect(tl.end).toBeCloseTo(300 - tl.penalty, 5);
    // The Brute acts at about 50 and 100: with 140 on the clock the second blow is in time (140 − 35 − 100 ≥ 0) and
    // uses up what is left. The fight stops at that blow; 2.0.1 moved its end back to 140 − 70 = 70.
    const spent = glass(140);
    const lastFall = spent.events.filter((e) => e.kind === "fall").at(-1)!;
    expect([spent.falls, spent.penalty]).toEqual([2, 70]);
    expect(ended(spent)).toEqual([0, "end", true]);
    expect(spent.end).toBe(lastFall.t);
    expect(spent.end).toBeGreaterThan(140 - spent.penalty);
  });
  it("after a won fight, Surplus Value and Cost Control pay for the Action Value the clock shows, penalties included (defect 4)", () => {
    // A 1-star Welt alone in front of two 3-star healers at A3: he falls once (−35) and the fight is still won.
    // Rebuilt in stage 2 (defect 10): on the Combat node this used (150 Action Value now, not 300) the same squad no
    // longer falls and wins, so there was no penalty to count. At the First Plane Boss (180) under Boss Enhancement
    // it does both. The two payments still differ from what 2.0.1 would have paid.
    const unit = (uid: number, name: string, stars: 1 | 2 | 3) => ({ uid, name, cost: SP.characters.find((c) => c.name === name)!.cost, stars, items: [] as string[] });
    const pad = <T,>(list: T[], n: number): (T | null)[] => [...list, ...Array<null>(n).fill(null)].slice(0, n);
    const rule = (name: string) => ({ name, effect: "", rarity: "Silver" as const, planes: [1, 2, 3] });
    const s: RunState = {
      ...SCENARIOS.find((x) => x.name === "main-combat-p1")!.state(), seed: "settle:0", rank: "A3-1", plane: 0, node: 8, hp: 50, gold: 50, affixes: ["Boss Enhancement"],
      on: pad([unit(1, "Welt", 1)], 4), off: pad([unit(2, "Natasha", 3), unit(3, "Luocha", 3)], 6), strategies: [rule("Surplus Value"), rule("Cost Control")],
    };
    const after = battle(s, SP);
    const report = after.last!, tl = report.timeline!;
    // Worked out from the event list alone.
    const penalty = tl.events.reduce((n, e) => n + (e.av ?? 0), 0);
    expect([tl.won, tl.limit, penalty, tl.events.filter((e) => e.kind === "fall").length]).toEqual([true, 180, 35, 1]);
    const left = tl.limit! - tl.end - penalty;
    const gold = Math.min(4, Math.floor(left / 30)), hp = Math.min(8, Math.floor(left / 10));
    // 2.0.1 paid for limit − end, as if the killing blow had cost nothing: 2 gold and 8 HP here.
    expect([gold, hp]).toEqual([1, 4]);
    expect([Math.min(4, Math.floor((tl.limit! - tl.end) / 30)), Math.min(8, Math.floor((tl.limit! - tl.end) / 10))]).toEqual([2, 8]);
    const earned = report.gold.base + report.gold.streak + report.gold.interest + report.gold.drops;
    expect(after.gold).toBe(s.gold + earned + gold);
    expect(after.hp).toBe(s.hp - report.hpLost + hp);
    expect(after.log.some((l) => l === `Surplus Value: +${gold} gold.`)).toBe(true);
  });
  it("sustain protects the clock: mitigation and shields mean fewer knock-downs", () => {
    const foes = () => [fe("Brute", 1e6, { atk: 700, spd: 250 })];
    const bare = simulateFight({ allies: [fa("A", 1)], enemies: foes(), limit: 300, reviveCost: 15, boss: false, flat: true }, createRng("s"));
    const tanky = simulateFight({ allies: [fa("A", 1, 0, { mit: 0.6 })], enemies: foes(), limit: 300, reviveCost: 15, boss: false, flat: true }, createRng("s"));
    const shielded = simulateFight({ allies: [fa("A", 1), fa("B", 1, 0, { place: "off", profile: { shield: 0.5 } })], enemies: foes(), limit: 300, reviveCost: 15, boss: false, flat: true }, createRng("s"));
    expect(tanky.falls).toBeLessThan(bare.falls);
    expect(shielded.falls).toBeLessThan(bare.falls);
  });
  it("Energy fills as a character acts and their Ultimate fires when it's full", () => {
    const tl = simulateFight({ allies: [fa("Caster", 10, 1, { profile: { ult: { cost: 120, aoe: true } } })], enemies: [fe("Dummy", 1e6)], limit: 300, reviveCost: 15, boss: false, flat: true }, createRng("u"));
    // Starts at 60 (half), +30 per action: full after 2 actions → Ultimate on the 3rd turn, and again 4 turns later.
    expect(tl.ultimates).toBe(1);
    expect(tl.events.find((e) => e.kind === "ultimate")!.t).toBeCloseTo(150, 0);
  });
  it("a kit is normalised against the real fight: same total DMG as a plain attacker when the fight lasts the countdown", () => {
    for (const profile of [{ ult: { cost: 100, aoe: false } }, { ramp: { per: 0.2, max: 1 } }, { dot: { share: 0.5, turns: 2 } }]) {
      const f = profileFactor(profile, { limit: 300, spd: 0.5, boss: true });
      expect(f).toBeGreaterThan(1);
      const run = (a: FighterIn) => simulateFight({ allies: [a], enemies: [fe("Boss", 1e7, { boss: true, phases: 1, atk: 1 })], limit: 300, reviveCost: 0, boss: false, flat: true }, createRng("n")).dealt[0];
      expect(run(fa("K", 100 / f, 0.5, { profile })) / run(fa("P", 100, 0.5))).toBeGreaterThan(0.7);
      expect(run(fa("K", 100 / f, 0.5, { profile })) / run(fa("P", 100, 0.5))).toBeLessThan(1.3);
    }
    expect(profileFactor({}, { limit: 300, spd: 0, boss: false })).toBe(1);
  });
});

describe("character pages: stats, abilities, Eidolons, Light Cone, equipment", () => {
  const PAGE = `{{Currency Wars Character Infobox
|name           = Topaz & Numby
|cost           = 1
|field          = On/Off Field
|role1          = DPS
|role2          = Support
|bond1          = Astropolis Merchant Guild
|bond2          = Follow-Up ATK
|dmg            = 150%
|eidolon        = 10%
|ability1       = Debt Collection
|ability1_type1 = Ultimate
|ability1_type2 = Talent
|ability1_desc  = Ultimate enhances Numby.
|energy1        = 130
}}
==Character Details==
{{Currency Wars Character Details
|hp1 = 0%
|hp2 = 30%
|hp3 = 60%
|on_field1 = 100
|on_field2 = 160
|on_field3 = 220
|off_field1 = 100
|off_field2 = 160
|off_field3 = 220
|spd1 = 0%
|spd2 = 10%
|spd3 = 20%
|spd4 = 30%
|healing1 = 60
|healing2 = 60
|healing3 = 60
|shield1 = 60
|shield2 = 60
|shield3 = 60
}}
==Abilities==
===On Field===
{| class="wikitable"
! Ability !! Type !! Effect
|-
| {{Icon/Dark|A.png|50}}<br />Turn a Profit!
| Ultimate (Change)
| DMG multiplier increases by {{Color|highlight|150%/187%/270%||nobold=1}}. Hits {{Extra Effect|adjacent targets}} like {{Enemy|Big Boss}}.
|}
===Off Field===
{| class="wikitable"
! Ability !! Type !! Effect
|-
| {{Icon/Dark|B.png|50}}<br />Difficulty Paying?
| Skill (Change)
| Inflicts "Proof of Debt".
|}
==Off-Field Eidolon/Light Cone==
{{Currency Wars Character Eidolons
|eidolon1      = Future Market
|eidolon1_desc = Debtor state.
|eidolon2      = Bona Fide Acquisition
|eidolon2_desc = Numby's SPD increases by 20%.
}}
{{Currency Wars Character Light Cone
|name = Worrisome, Blissful
|desc = Increases Independent DMG Amplification by 12%/18%.
}}
==Recommended Equipment==
===On-Field===
{{Currency Wars Character Equipment
|equipment 1 = High-frequency Chainsaw
|equipment 2 = Firestorm Surge
}}
===Off-Field===
{{Currency Wars Character Equipment
|equipment 1 = Starfall Sniper
}}
==Gameplay Notes==
* Numby counts as a summon.
==Change History==`;
  it("reads every stat by star (with a 4th star only where listed) and the hidden multipliers", () => {
    const i = parseCharInfo(PAGE)!;
    expect(i.spd).toEqual([0, 10, 20, 30]);
    expect(i.healing).toEqual([60, 60, 60]);
    expect(i.shield).toEqual([60, 60, 60]);
    expect(i.onField).toEqual([100, 160, 220]);
    expect([i.baseDmgAmp, i.eidolonAmp]).toEqual([150, 10]);
    expect(i.summaries).toEqual([{ name: "Debt Collection", types: ["Ultimate", "Talent"], desc: "Ultimate enhances Numby.", energy: 130 }]);
  });
  it("reads abilities by group, Eidolons, Light Cone, recommended equipment and notes", () => {
    const i = parseCharInfo(PAGE)!;
    expect(i.abilities!.map((g) => [g.group, g.list.map((a) => [a.name, a.types])])).toEqual([["On Field", [["Turn a Profit!", ["Ultimate (Change)"]]]], ["Off Field", [["Difficulty Paying?", ["Skill (Change)"]]]]]);
    expect(i.abilities![0].list[0].effect).toBe("DMG multiplier increases by 150%/187%/270%. Hits adjacent targets like Big Boss.");
    expect(i.eidolons).toEqual([{ name: "Future Market", desc: "Debtor state." }, { name: "Bona Fide Acquisition", desc: "Numby's SPD increases by 20%." }]);
    expect(i.lightCone).toEqual({ name: "Worrisome, Blissful", desc: "Increases Independent DMG Amplification by 12%/18%." });
    expect(i.recommended).toEqual([{ group: "On-Field", items: ["High-frequency Chainsaw", "Firestorm Surge"] }, { group: "Off-Field", items: ["Starfall Sniper"] }]);
    expect(i.notes).toEqual(["Numby counts as a summon."]);
  });
});

describe("Bond Tracking and bond members", () => {
  it("matches characters by Bond, collapses variants, and counts worn Emblems", () => {
    expect(bondNames(PACK)).toEqual(["Stellaron Hunters", "Heal"]);
    expect(trackedMatches(PACK, "Kafka", ["Stellaron Hunters"])).toEqual(["Stellaron Hunters"]);
    expect(trackedMatches(PACK, "Robin", ["Stellaron Hunters"])).toEqual([]);
    expect(trackedMatches(PACK, "Robin", ["Stellaron Hunters"], ["Stellaron Hunters Emblem"])).toEqual(["Stellaron Hunters"]);
    expect(trackedMatches(PACK, "Kafka", [])).toEqual([]);
    expect(membersOf(PACK, "Heal")).toEqual(["Natasha", "Luocha", "Huohuo"]);
    const variants = { ...PACK, bonds: [{ name: "Moon: A", category: "Faction", members: ["Welt"], summary: "", levels: [] }, { name: "Moon: B", category: "Faction", members: ["Welt", "Pearl"], summary: "", levels: [] }] };
    expect(bondNames(variants)).toEqual(["Moon"]);
    expect(membersOf(variants, "Moon: A")).toEqual(["Welt", "Pearl"]);
  });
});

describe("turn order", () => {
  const tl = simulateFight({ allies: [fa("Kafka", 300, 0.5), fa("Welt", 100)], enemies: [fe("G0", 400), fe("G1", 400), fe("G2", 400, { wave: 2 }), fe("G3", 400, { wave: 2 })], limit: 300, reviveCost: 15, boss: false }, createRng("turns"));
  it("records allies' and enemies' turns in order", () => {
    expect(tl.turns!.length).toBeGreaterThan(4);
    expect(tl.turns!.every((x, i) => i === 0 || tl.turns![i - 1].t <= x.t)).toBe(true);
    expect(new Set(tl.turns!.map((x) => x.id.charAt(0)))).toEqual(new Set(["a", "e"]));
  });
  it("lists upcoming turns with Action Value until each, skipping the defeated", () => {
    const mid = tl.end / 2;
    const { next } = turnOrder(tl, mid, 6);
    expect(next.length).toBeGreaterThan(0);
    expect(next.every((n, i) => n.t > mid && n.av === Math.round(n.t - mid) && (i === 0 || next[i - 1].t <= n.t))).toBe(true);
    const hp = hpAt(tl, mid);
    expect(next.every((n) => (hp.get(n.id) ?? 1) > 0)).toBe(true);
    expect(turnOrder(tl, tl.end).next).toEqual([]);
  });
  it("rebuilds turns for fights saved before turns were recorded", () => {
    const old = { ...tl, turns: undefined };
    expect(turnsOf(old).length).toBeGreaterThan(0);
    expect(turnsOf(old).every((x) => tl.events.some((e) => e.kind === "hit" && e.from === x.id && e.t === x.t))).toBe(true);
  });
});

describe("character stats", () => {
  it("parses stat lines from items (advanced value, not privileged)", () => {
    expect(parseStatLine("SPD Amplification: 5%")).toEqual({ keys: ["spdAmp"], value: 5 });
    expect(parseStatLine("On-Field Strength 25%/50%")).toEqual({ keys: ["onField"], value: 25 });
    expect(parseStatLine("On-Field/Off-Field Strength 10%")).toEqual({ keys: ["onField", "offField"], value: 10 });
    expect(parseStatLine("Initial Energy: 15")).toEqual({ keys: ["initialEnergy"], value: 15 });
    expect(parseStatLine("Something odd")).toBeNull();
    expect(itemBoosts(PACK, ["Roller Skates", "Firestorm Surge"])).toEqual({ spdAmp: 15, onField: 25 });
  });
  it("matches the game's Stats Details layout and base values", () => {
    const rows = characterStats(PACK, "Welt", 1);
    const by = Object.fromEntries(rows.map((r) => [r.key, r]));
    expect(rows.map((r) => r.label).slice(0, 9)).toEqual(["On-Field Strength", "Off-Field Strength", "DMG Amplification", "DMG Mitigation", "Lucky Strike Rate", "Lucky Strike DMG", "SPD Amplification", "Healing Strength", "Shield Strength"]);
    expect([by.onField.total, by.offField.total, by.dmgAmp.total, by.mitigation.total, by.luckyRate.total, by.luckyDmg.total]).toEqual([100, 100, 0, 0, 5, 100]);
    expect(by.dmgAmp.parts.map((p) => p.label)).toEqual(["DMG Amplification", "Basic ATK DMG Amplification", "Skill DMG Amplification", "Ultimate DMG Amplification", "Follow-Up ATK DMG Amplification", "DoT Amplification", "Break DMG Amplification", "Elation DMG Amplification"]);
    const geared = Object.fromEntries(characterStats(PACK, "Welt", 2, ["Folding Knife", "Roller Skates"]).map((r) => [r.key, r]));
    expect(geared.onField.total).toBe(176); // 160 × 1.10
    expect(geared.spdAmp.total).toBe(5);
    expect(geared.hpAmp.total).toBe(30);
  });
});

describe("recommended equipment", () => {
  const withRecs: CwPack = { ...PACK, info: { ...PACK.info, Kafka: { ...PACK.info!.Kafka, recommended: [{ group: "On-Field", items: ["Firestorm Surge", "Anti-Grav Boots"] }, { group: "Off-Field", items: ["Fixture Off"] }] } } };
  it("picks the group for the character's position, or every group when unplaced", () => {
    expect(recommendedFor(withRecs, "Kafka", "on")).toEqual(["Firestorm Surge", "Anti-Grav Boots"]);
    expect(recommendedFor(withRecs, "Kafka", "off")).toEqual(["Fixture Off"]);
    expect(recommendedFor(withRecs, "Kafka")).toEqual(["Firestorm Surge", "Anti-Grav Boots", "Fixture Off"]);
    expect(recommendedFor(withRecs, "Welt", "on")).toEqual([]);
  });
  it("says whether an item is held, can be made now, or one part is owned", () => {
    expect(gearStatus(PACK, "Firestorm Surge", ["Firestorm Surge"], [])).toBe("held");
    expect(gearStatus(PACK, "Firestorm Surge", [], ["Folding Knife", "Roller Skates"])).toBe("ready");
    expect(gearStatus(PACK, "Firestorm Surge", ["Folding Knife"], ["Roller Skates"])).toBe("ready");
    expect(gearStatus(PACK, "Anti-Grav Boots", [], ["Roller Skates"])).toBe("partial");
    expect(gearStatus(PACK, "Anti-Grav Boots", [], ["Roller Skates", "Roller Skates"])).toBe("ready");
    expect(gearStatus(PACK, "Firestorm Surge", [], [])).toBe("none");
  });
});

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

describe("Equipment Tracking", () => {
  const pack: CwPack = { ...PACK, info: { ...PACK.info, Kafka: { ...PACK.info!.Kafka, recommended: [{ group: "On-Field", items: ["Firestorm Surge"] }, { group: "Off-Field", items: ["Anti-Grav Boots"] }] } } };
  it("marks recommended items and their components as needed (thumbs-up)", () => {
    const needs = gearNeeds(pack, [{ name: "Kafka", place: "on", held: [] }]);
    expect([...needs.keys()].sort()).toEqual(["Firestorm Surge", "Folding Knife", "Roller Skates"]);
    expect(gearMark(needs, "Folding Knife", []).wanted).toBe(true);
    expect(gearMark(needs, "Folding Knife", []).ready).toBe(false);
    expect(gearMark(needs, "Folding Knife", []).notes).toEqual(["Kafka: Firestorm Surge (with Roller Skates)"]);
    expect(gearMark(needs, "Lucky Star", []).wanted).toBe(false);
  });
  it("adds the blue outline when the other component is already in hand", () => {
    const needs = gearNeeds(pack, [{ name: "Kafka", place: "on", held: [] }]);
    const mark = gearMark(needs, "Folding Knife", ["Roller Skates"]);
    expect([mark.wanted, mark.ready]).toEqual([true, true]);
    expect(mark.notes[0]).toMatch(/which you have/);
  });
  it("skips what the character already holds, and uses every group when the character isn't placed", () => {
    expect(gearNeeds(pack, [{ name: "Kafka", place: "on", held: ["Firestorm Surge"] }]).size).toBe(0);
    expect([...gearNeeds(pack, [{ name: "Kafka", held: [] }]).keys()]).toContain("Anti-Grav Boots");
  });
  it("fills in \"Unknown\" in plan text: the X Emblem first, an unnamed item after", () => {
    expect(fillUnknown("Elation Emblem", 'Obtains 1 "Unknown" and 1 "Sparxie."')).toBe('Obtains 1 "Elation Emblem" and 1 "Sparxie."');
    expect(fillUnknown("DoT Emblem Set", 'Obtains 1 "Unknown," 1 "Guinaifen," and 1 "Unknown."')).toBe('Obtains 1 "DoT Emblem," 1 "Guinaifen," and 1 "an item the wiki hasn\'t named."');
    // Corrected in stage 2: the plan's unnamed item is shown under its supplied name, marked ASSUMED.
    expect(fillUnknown("Intern Development Plan", 'Obtain 1 "Unknown{{verify}}."')).toBe('Obtain 1 "Intern Projector." (name ASSUMED)');
    expect(fillUnknown("Some Other Plan", 'Obtain 1 "Unknown{{verify}}."')).toBe('Obtain 1 "an item the wiki hasn\'t named."');
  });
});

describe("craftable now (blue outline)", () => {
  it("is any recipe whose other part you already have, recommended or not", () => {
    expect(craftableNow(PACK, "Folding Knife", ["Roller Skates"])).toEqual([{ partner: "Roller Skates", makes: "Firestorm Surge" }]);
    expect(craftableNow(PACK, "Folding Knife", ["Red Gem"])).toEqual([{ partner: "Red Gem", makes: "Stellaron Hunters Emblem" }]);
    expect(craftableNow(PACK, "Folding Knife", ["Lucky Star"])).toEqual([]);
    expect(craftableNow(PACK, "Firestorm Surge", ["Roller Skates"])).toEqual([]);
  });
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

// --------------------------------------------------------------------------------------------- 4.7: Trailblaze Store, Escapade, Plot Armor

describe("4.7 Trailblaze Silver Rail: Trailblaze Power and the Trailblaze Store", () => {
  it("TP per combat phase by Bond level comes from the Bond text (20/45/75/125/225)", () => {
    expect([1, 2, 3, 4, 6, 8, 10].map((l) => tsrIncome(P47, l))).toEqual([0, 20, 20, 45, 75, 125, 225]);
  });

  it("opens at level 2, pays TP after each fight, and goods unlock as the Bond grows", () => {
    const s0 = at47(["Welt", "March 7th (The Hunt)"]);
    const s = settle(s0, P47);
    expect(s.tsr!.best).toBe(2);
    expect(s.tsr!.stock).toHaveLength(6);
    expect(s.note).toMatch(/Trailblaze Store open/);
    expect(settle(s, P47)).toBe(s); // nothing new: same object, no duplicate notices
    expect(refreshTsr({ ...s, gold: 0 }, P47, 2).note).toMatch(/Refresh All costs 1 gold/);
    const rolled = refreshTsr(s, P47, 2);
    expect(rolled.gold).toBe(s.gold - 1);
    expect(new Set(rolled.tsr!.stock).size).toBe(rolled.tsr!.stock.length); // no repeats while goods last
    const fought = battle({ ...s, plane: 0, node: 3 }, P47);
    expect(fought.tsr!.tp).toBe(20);
    expect(fought.tsr!.stock.every((id) => tsrGood(id)!.minLevel <= 2)).toBe(true);
    const four = battle(settle(at47(["Welt", "March 7th (The Hunt)", "Sunday", "Trailblazer (Elation)"], { plane: 0, node: 3 }), P47), P47);
    expect(four.tsr!.tp).toBe(45);
    expect(four.log.join(" ")).toMatch(/goods became better/);
  });

  it("buys characters, stats and Express parts with TP; prices rise by 40 / 60; King Pom-Pom after 500 TP spent", () => {
    let s = settle(at47(["Welt", "March 7th (The Hunt)", "Sunday", "Trailblazer (Elation)", "Himeko • Nova", "Dan Heng • Imbibitor Lunae"]), P47);
    s = { ...s, tsr: { ...tsrOf(s), tp: 1000 } };
    const lvl = 6;
    const bought = buyTsr(s, P47, "char-Sunday", lvl);
    expect(bought.tsr!.tp).toBe(965);
    expect(units(bought).filter((u) => u.name === "Sunday")).toHaveLength(2);
    expect(buyTsr(s, P47, "on-4", lvl).note).toMatch(/Bond level 8/);
    const on1 = buyTsr(s, P47, "on-1", lvl);
    expect(teamPower(on1, P47).power).toBeGreaterThan(teamPower(s, P47).power);
    let e = buyTsr(s, P47, "fuel", lvl);
    expect(e.tsr!.consumed).toBe(40);
    expect(priceOf(e.tsr!, tsrGood("rail")!)).toBe(80);
    e = buyTsr(e, P47, "rail", lvl);
    expect(e.tsr!.consumed).toBe(120);
    const c = buyTsr(s, P47, "comp-Nameless Proof", lvl);
    expect(c.bag).toContain("Nameless Proof");
    expect(priceOf(c.tsr!, tsrGood("comp-Navigator's Banner")!)).toBe(160);
    expect(buyTsr(s, P47, "char-King Pom-Pom", lvl).note).toMatch(/Consume 500 TP/);
    const spent = { ...s, tsr: { ...tsrOf(s), consumed: 470 } };
    const unlocked = buyTsr(spent, P47, "staff", lvl);
    expect(unlocked.log.join(" ")).toMatch(/King Pom-Pom unlocked/);
    expect(buyTsr(unlocked, P47, "char-King Pom-Pom", lvl).note ?? "").not.toMatch(/Consume/);
    expect(buyTsr({ ...s, tsr: { ...tsrOf(s), tp: 5 } }, P47, "char-Sunday", lvl).note).toMatch(/costs 35/);
  });

  it("played Express collisions: Warp at entry, Forward II → III and Fuel per attack", () => {
    let s = settle(at47(["Welt", "March 7th (The Hunt)", "Sunday", "Trailblazer (Elation)", "Himeko • Nova", "Dan Heng • Imbibitor Lunae"], { plane: 0, node: 3 }), P47);
    s = { ...s, tsr: { ...tsrOf(s), tp: 500 } };
    expect(buyTsr(s, P47, "forward2", 6).note).toMatch(/Needs the Express/);
    s = buyTsr(s, P47, "warp", 6);
    const warp = battle(s, P47).last!;
    expect(warp.timeline!.events.filter((e) => e.kind === "collision").map((e) => e.t)).toEqual([0]);
    expect(warp.express!.collisions).toBe(1);
    s = buyTsr(s, P47, "forward2", 6);
    expect(teamPower(s, P47).express).toMatchObject({ level: 2, spd: 300, mult: 275 });
    s = buyTsr(buyTsr(s, P47, "forward3", 6), P47, "fuel", 6);
    expect(teamPower(s, P47).express).toMatchObject({ level: 3, spd: 300, mult: 550 });
    const fought = battle(s, P47);
    const collisions = fought.last!.timeline!.events.filter((e) => e.kind === "collision");
    expect(collisions.length).toBeGreaterThan(0);
    expect(collisions.map((e) => e.t)).toEqual(collisions.map((_, i) => (i + 1) * 10000 / 300));
    expect(fought.last!.express!.collisions).toBe(collisions.length);
    expect(fought.last!.timeline!.units.some((x) => x.name === "Astral Express")).toBe(true);
    expect(fought.tsr!.tp - s.tsr!.tp).toBe(75 + 5 * fought.last!.express!.collisions);
  });

  it("Bond level 10 grants 500 TP and Forward IV exactly once", () => {
    const s = at47(["Welt"], { tsr: { ...tsrOf(at47([])), best: 8, stock: ["on-1"] } });
    const tsrSync = (x: RunState) => settle({ ...x, on: x.on, off: x.off }, P47);
    // Ten "members" via Emblems isn't in the fixture, so drive syncTsrLevel through settle's count with extra copies of the Bond.
    const ten: CwPack = { ...P47, bonds: P47.bonds.map((b) => (b.name === "Trailblaze Silver Rail" ? { ...b, members: [...b.members, "Pearl", "Natasha", "Robin"] } : b)) };
    const board = { ...s, on: [u47(1, "Welt"), u47(2, "March 7th (The Hunt)"), u47(3, "Sunday"), u47(4, "Trailblazer (Elation)")], off: [u47(5, "Himeko • Nova"), u47(6, "Dan Heng • Imbibitor Lunae"), u47(7, "King Pom-Pom"), u47(8, "Pearl"), u47(9, "Natasha"), u47(10, "Robin")] };
    const once = settle(board, ten);
    expect(once.tsr!.tp).toBe(500);
    expect(once.tsr!.express).toBe(4);
    const twice = settle(JSON.parse(JSON.stringify(once)), ten);
    expect(twice.tsr!.tp).toBe(500);
    expect(tsrSync).toBeTruthy();
  });

  it("Projectors copy characters within their limits; Overload Energy Module makes TP each node", () => {
    const s = at47(["Sunday", "Feixiao"], { bag: ["Trailblaze: Staff Projector", "Trailblaze: Staff Projector"] });
    const copied = equip(s, P47, 0, { zone: "on", index: 0 });
    expect(units(copied).filter((u) => u.name === "Sunday")).toHaveLength(2);
    expect(copied.bag).toEqual(["Trailblaze: Staff Projector"]);
    expect(equip(s, P47, 0, { zone: "on", index: 1 }).note).toMatch(/Trailblaze Silver Rail/);
    const kpp = at47(["King Pom-Pom"], { bag: ["Overload Energy Module", "Navigator's Banner"] });
    expect(equip(kpp, P47, 0, { zone: "on", index: 0 }).on[0]!.items).toEqual(["Overload Energy Module"]);
    expect(equip(at47(["Kafka"], { bag: ["Overload Energy Module"] }), P47, 0, { zone: "on", index: 0 }).note).toMatch(/only be equipped by King Pom-Pom/);
    const worn = { ...kpp, on: [{ ...kpp.on[0]!, stars: 2 as const, items: ["Overload Energy Module"] }, null, null, null], plane: 0, node: 3 };
    expect(tsrOf(enterNode(worn, P47)).tp).toBe(20);
  });
});

describe("4.7 Escapade: Voyage Companions and Backstage Tea Break", () => {
  it("every run has one of the 11 companions with one of its effects, replayable from the seed", () => {
    expect(COMPANIONS).toHaveLength(11);
    const seen = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const s = newRun(P47, `c${i}`, "A0-1");
      const c = COMPANIONS.find((x) => x.name === s.escapade!.companion)!;
      expect(c.variants.some((v) => v.id === s.escapade!.variant)).toBe(true);
      expect(s.escapade!.revealed).toBe(false);
      seen.add(c.name);
    }
    expect(seen.size).toBeGreaterThan(8);
    expect(newRun(P47, "c1", "A0-1").escapade).toEqual(newRun(P47, "c1", "A0-1").escapade);
  });

  it("Pearliefin: the Reward Node before the First Plane boss becomes a Tea Break with real rewards, once", () => {
    const s = at47(["Kafka"], { plane: 0, node: 7 }, { companion: "Pearliefin", variant: "pf-gifts" });
    const tea = enterNode(s, P47);
    expect(tea.phase).toBe("teaBreak");
    expect(tea.offers.teaBreak!.options[0].name).toBe("Draw a Few More Sketches.");
    const after = pickTea(tea, P47, 0);
    expect(after.bag.filter((x) => x === "Intern Projector")).toHaveLength(3);
    expect(after.node).toBe(8);
    expect(after.escapade!.done).toEqual([0]);
    expect(after.escapade!.history.map((h) => h.text).join(" ")).toMatch(/Backstage Tea Break/);
    expect(pickTea(after, P47, 0)).toBe(after);
    // Reloaded mid-run: the same node never offers it again.
    expect(enterNode(JSON.parse(JSON.stringify({ ...after, node: 7 })), P47).phase).not.toBe("teaBreak");
  });

  it("Woof Woof Dan turns the first loss of each plane into a Perfect Clear", () => {
    const s = at47(["Welt"], { plane: 1, node: 0, gold: 0 }, { companion: "Woof Woof Dan", variant: "wd-each" });
    const first = battle(s, P47);
    expect(first.last!.won).toBe(true);
    expect(first.last!.saved).toBe(true);
    expect(first.hp).toBe(100);
    const second = battle({ ...first, phase: "prep" }, P47);
    expect(second.last!.saved).toBeFalsy();
  });

  it("Evanefox, Mummicat and Sundove change Supplies, equipment and the node order", () => {
    const sup = enterNode(at47(["Kafka"], { plane: 0, node: 4 }, { companion: "Evanefox", variant: "ef-2star" }), P47);
    expect(sup.offers.supply!.every((o) => o.stars === 2)).toBe(true);
    expect(pickSupply(sup, P47, 0).bench.find(Boolean)!.stars).toBe(2);
    const box = enterNode(at47(["Kafka"], { plane: 0, node: 4 }, { companion: "Mummicat", variant: "mc-box" }), P47);
    const took = pickSupply(box, P47, 0);
    expect(took.bag).toContain("Basic Weapon Box");
    const opened = openBox(took, P47, took.bag.indexOf("Basic Weapon Box"), "Folding Knife");
    expect(opened.bag).toContain("Folding Knife");
    const early = newRun(P47, "sd", "A0-1", { companion: "Sundove", variant: "sd-strategy" });
    expect(nodeKind({ ...early, plane: 0, node: 1 })).toBe("Strategy");
    expect(shiftEarlier(["Combat", "Strategy", "Supply"], "Supply")).toEqual(["Combat", "Supply", "Strategy"]);
  });

  it("March Bunny adds XP in Planes 2–3; Ashwolf's assignment pays once; Bubble Wolf adds a Strategy pick", () => {
    const mb = at47(["Kafka"], { plane: 1, xp: 0, level: 5 }, { companion: "March Bunny", variant: "mb-xp" });
    expect(buyXp(mb).xp).toBe(ASSUMED.xpPerBuy + 1);
    const aw = enterNode(at47(["Kafka"], { plane: 1, node: 0, gold: 10 }, { companion: "Ashwolf", variant: "aw-plane" }), P47);
    expect(aw.escapade!.assignments).toHaveLength(1);
    const rich = settle({ ...aw, phase: "prep", gold: 120, streak: 4, level: 10, hp: 100, stats: { ...aw.stats, refreshes: 99, losses: 9 }, on: [u47(9, "Kafka", 3), u47(10, "Jade", 3), null, null] }, P47);
    const done = rich.escapade!.completed ?? [];
    if (aw.escapade!.assignments![0].id.match(/healthy|extreme|encounter/)) expect(done).toHaveLength(0);
    else { expect(done).toHaveLength(1); expect(rich.bag).toContain("Gold Crystal Ore"); expect(settle(rich, P47)).toBe(rich); }
    const bw = { ...at47(["Kafka"], { plane: 1, node: 0 }, { companion: "Bubble Wolf", variant: "bw-strategy" }) };
    const flagged = { ...bw, escapade: { ...bw.escapade!, extraStrategy: true } };
    const entered = enterNode(flagged, P47);
    expect(entered.phase).toBe("strategy");
    const picked = pickStrategy(entered, P47, 0);
    expect(picked.phase).toBe(nodeKind(picked) === "Combat" ? "prep" : picked.phase);
    expect(picked.escapade!.extraStrategy).toBe(false);
  });
});

describe("4.7 Plot Armor", () => {
  const toBoss = (s: RunState, plane = 0) => enterNode({ ...s, plane, node: RULES.planes[plane].length - 1 }, P47);
  it("two protagonists, chosen from deployed characters before the Plane 1 and Plane 2 bosses", () => {
    const s = toBoss(at47(["Kafka", "Welt", "Feixiao"]));
    expect(s.phase).toBe("plotArmor");
    expect(eligible(s).map((u) => u.name)).toEqual(["Kafka", "Welt", "Feixiao"]);
    const picked = chooseProtagonist(s, P47, eligible(s)[0].uid);
    expect(picked.plotArmor!.current!.options).toHaveLength(PLOT_ARMOR_CONFIG.options);
    const lead = plotOptions(P47).findIndex((o) => o.id === "lead");
    const chosen = choosePlotArmor({ ...picked, plotArmor: { ...picked.plotArmor!, current: { ...picked.plotArmor!.current!, options: ["lead", "pay"] } } }, P47, 0);
    expect(lead).toBeGreaterThanOrEqual(0);
    expect(chosen.phase).toBe("prep");
    expect(chosen.plotArmor!.holders).toEqual([expect.objectContaining({ name: "Kafka", option: "lead", source: "protagonist", plane: 0 })]);
    expect(teamPower(chosen, P47).power).toBeGreaterThan(teamPower(s, P47).power);
    // Reloading or re-entering the node doesn't ask again; the Second Plane boss asks for Protagonist 2; the Third doesn't.
    expect(toBoss(JSON.parse(JSON.stringify(chosen))).phase).toBe("prep");
    const second = toBoss(chosen, 1);
    expect(second.phase).toBe("plotArmor");
    expect(eligible(second).map((u) => u.name)).toEqual(["Welt", "Feixiao"]);
    const p2 = choosePlotArmor(chooseProtagonist(second, P47, eligible(second)[0].uid), P47, 0);
    expect(p2.plotArmor!.holders).toHaveLength(2);
    expect(toBoss(p2, 2).phase).toBe("prep");
  });

  it("refreshes: 1 gold for the first paid ones, then rising; free ones (by source) first; history kept", () => {
    let s = chooseProtagonist(toBoss(at47(["Kafka", "Welt"], { gold: 20 })), P47, 500);
    const costs: number[] = [];
    for (let i = 0; i < 4; i++) { costs.push(refreshPrice(plotOf(s))); s = refreshPlot(s, P47); }
    expect(costs).toEqual([1, 1, 2, 3]);
    expect(s.gold).toBe(20 - 7);
    expect(plotOf(s).history.filter((h) => h.kind === "refresh")).toHaveLength(4);
    expect(refreshPlot({ ...s, gold: 0 }, P47).note).toMatch(/costs 4 gold/);
    const [chain] = applyEffect(s, P47, 'When refreshing the "Plot Armor" effect, gains 1 free Store refresh(es). Gains 3 free Plot Armor refresh(es).', createRng("x"), "Refresh Chain");
    const r = refreshPlot(chain, P47);
    expect(r.gold).toBe(chain.gold);
    expect(r.freeRefreshes).toBe(chain.freeRefreshes + 1);
    expect(plotOf(r).free).toEqual([{ source: "Refresh Chain", left: 2 }]);
  });

  it("Plot Armor Procurement fixes the price at 1 and gives 6 free; Early Entrance moves selection to 1-6 and 2-4", () => {
    const [p, applied] = applyEffect(at47(["Kafka"]), P47, "The Plot Armor refresh cost for this run is fixed at 1 Gold Coin(s), and you'll receive 6 free Plot Armor refreshes.", createRng("y"), "Plot Armor Procurement");
    expect(applied.join(" ")).not.toMatch(/not simulated/);
    expect(plotOf(p)).toMatchObject({ fixedCost: 1, free: [{ source: "Plot Armor Procurement", left: 6 }] });
    expect(refreshPrice({ ...plotOf(p), paid: 9 })).toBe(1);
    const [e] = applyEffect(at47(["Kafka"]), P47, "The Plot Armor selection stage has been moved up to Nodes 1-6 and 2-4.", createRng("z"), "Early Entrance");
    expect(enterNode({ ...e, plane: 0, node: 5 }, P47).phase).toBe("plotArmor");
    expect(enterNode({ ...e, plane: 1, node: 3 }, P47).phase).toBe("plotArmor");
    expect(enterNode({ ...e, plane: 0, node: 8 }, P47).phase).not.toBe("plotArmor");
  });

  it("Plot Armor Bonds join the protagonist to the Bond; New Cast changes, It's A Wrap swaps", () => {
    const s = chooseProtagonist(toBoss(at47(["Feixiao", "March 7th (The Hunt)", "Kafka"])), P47, 500);
    const withBond = choosePlotArmor({ ...s, plotArmor: { ...s.plotArmor!, current: { ...s.plotArmor!.current!, options: ["bond:Joint Follow-Up ATK", "pay"] } } }, P47, 0);
    expect(teamPower(withBond, P47).bonds.find((b) => b.bond.name === "Joint Follow-Up ATK")?.tier).toBe("bronze");
    expect(teamPower(withBond, P47).power).toBeGreaterThan(teamPower({ ...withBond, plotArmor: { ...withBond.plotArmor!, holders: [] } }, P47).power);
    const [nc] = applyEffect(withBond, P47, "Obtains 1 chance(s) to change the Protagonist, and get 10 free Plot Armor refresh(es).", createRng("n"), "New Cast Performance");
    expect(plotOf(nc)).toMatchObject({ changes: 1, free: [{ source: "New Cast Performance", left: 10 }] });
    const moved = changeProtagonist(nc, 500, 502);
    expect(plotOf(moved).holders[0].name).toBe("Kafka");
    expect(plotOf(moved).changes).toBe(0);
    const [wrap] = applyEffect(withBond, P47, "All protagonists' Plot Armor is disabled. Gain an equal number of chances to swap them out.", createRng("w"), "It's A Wrap");
    expect(plotOf(wrap).holders[0].disabled).toBe(true);
    expect(plotOf(wrap).swaps).toBe(1);
    const swapping = useSwap(wrap, P47);
    expect(swapping.phase).toBe("plotArmor");
    const swapped = choosePlotArmor(chooseProtagonist(swapping, P47, 501), P47, 1);
    expect(swapped.phase).toBe("prep");
    expect(plotOf(swapped).holders.filter((h) => !h.disabled)).toEqual([expect.objectContaining({ source: "swap", name: "March 7th (The Hunt)" })]);
  });

  it("Roll-Call: 5 members give one Imagenae: Plot Armor (not a protagonist); 7 boost Plot Armor holders", () => {
    const five = at47(["Pearl", "Sparxie", "Evanescia", "Silver Wolf LV.999", "Ashveil"], { variants: { "Phantasmoon Games": "Phantasmoon Games: Roll-Call" } });
    const got0 = settle(five, P47);
    // (Silver Wolf LV.999's first deployment also opens her console.)
    expect(got0.bag).toEqual(["Phantasmoon: Plot Armor", "Hacking Console Lv. 1"]);
    const got = { ...got0, bag: ["Phantasmoon: Plot Armor"] };
    expect(settle(JSON.parse(JSON.stringify({ ...got, bag: [] })), P47).bag).toEqual([]); // never twice
    const using = equip(got, P47, 0, { zone: "on", index: 0 });
    expect(using.phase).toBe("plotArmor");
    expect(using.plotArmor!.current).toMatchObject({ stage: "imagenae", uid: 500 });
    const done = choosePlotArmor(using, P47, 0);
    expect(done.phase).toBe("prep");
    expect(plotOf(done).holders[0]).toMatchObject({ source: "imagenae", name: "Pearl" });
    expect(plotOf(done).done).toEqual([]); // protagonist selections untouched
    const seven = { ...done, off: [...done.off.slice(0, 1), u47(600, "Mortenax Blade"), u47(601, "Sunday"), ...done.off.slice(3)] };
    const pb = (x: RunState) => teamPower(x, P47).per.find((p) => p.uid === 500)!.plot;
    expect(teamPower(seven, P47).rollCall7).toBe(true);
    // Membership is independent of placement. Only an eligible holder receives the combat bonus.
    expect(pb(seven)).toBe(0);
    const placePearl = (x: RunState) => moveUnit(x, { zone: "on", index: 0 }, { zone: "off", index: 0 });
    expect(pb(placePearl(seven)) - pb(placePearl(done))).toBeCloseTo(1, 5);
  });

  it("Bubble Wolf's System, Activate! stops Plot Armor adding enemy difficulty", () => {
    const s = chooseProtagonist(toBoss(at47(["Kafka"])), P47, 500);
    const pick = (x: RunState) => choosePlotArmor({ ...x, plotArmor: { ...x.plotArmor!, current: { ...x.plotArmor!.current!, options: ["star", "pay"] } } }, P47, 0);
    expect(pick(s).extraDifficulty - s.extraDifficulty).toBe(4);
    const boosted = { ...s, escapade: { ...s.escapade!, powerfulPlot: true } };
    expect(pick(boosted).extraDifficulty).toBe(s.extraDifficulty);
  });

  it("a whole run with all three systems survives save/load at every step and replays the same", () => {
    const play = (roundTrip: boolean) => playFull47(roundTrip);
    const a = play(false), b = play(true);
    expect(a.phase).toBe("over");
    expect(b).toEqual(a);
    if (a.plane >= 1 || a.result === "cleared") expect(a.escapade!.done.length).toBeGreaterThan(0);
    expect(new Set(a.plotArmor!.done).size).toBe(a.plotArmor!.done.length);
    expect(TSR_GOODS.length).toBeGreaterThan(40);
    expect(nextInterlude(a, P47)).toBe(a);
  });
});

// --------------------------------------------------------------------------------------------- summons and equipment passives

const adv = (name: string, stats: string[], effect: string) => ({ name, tags: [], stats, effect, users: [], recipe: ["Folding Knife", "Roller Skates"] as [string, string] });
const P48: CwPack = {
  ...P47,
  characters: [...P47.characters, { name: "Dan Heng • Imbibitor Lunae", cost: 5 }, { name: "Dan Heng • Permansor Terrae", cost: 4 }].filter((c, i, a) => a.findIndex((x) => x.name === c.name) === i),
  bonds: [
    ...P47.bonds,
    { name: "DoT", category: "School", members: ["Kafka", "Natasha", "Luocha", "Huohuo", "Serval"], summary: '"DoT" members\' DoT Amplification increases, and "Crimson Thorns" are summoned to attack all enemy targets. Ally squad gains 20% DMG Mitigation.', levels: [
      { count: 3, effect: "20% DoT Amplification.", tier: "bronze" }, { count: 5, effect: '50% DMG Amplification. Increases the action SPD of "Crimson Thorns" to 300', tier: "silver" }] },
    { name: "Twin Dragons' Call", category: "Unique", members: ["Dan Heng • Imbibitor Lunae", "Dan Heng • Permansor Terrae"], summary: "", levels: [{ count: 1, effect: 'When entering combat, summons "Dan Heng • Permansor Terrae" to the off-field area.', tier: "gold" }] },
  ],
  equipment: {
    ...P47.equipment!,
    advanced: [
      ...P47.equipment!.advanced,
      adv("Weapon Master", ["On-Field Strength 20%/40%", "Off-Field Strength 20%/40%"], "Increases ally squad's on-field/off-field strength by 25%/50%."),
      adv("Codex of Combat", ["On-Field Strength 20%/40%"], "The wearer gains 7%/14% SPD Amplification and 7%/14% DMG Amplification. When the wearer is 2/3-star or higher, these amplifications respectively increase to 3/6 times their original values."),
      adv("Colossal Imagenated Armor", ["DMG Mitigation 10%/20%"], "After the wearer is attacked by an enemy target or consumes HP, gains 6%/12% On/Off-Field Strength. This effect is stackable and can only be triggered 1 time per action."),
      adv("Whatever Dice", ["DMG Mitigation 20%/40%"], "At each Node, Whatever Dice randomly equips the character with two items (requires empty equipment slot to equip Whatever Dice)."),
    ],
  },
  info: { ...P47.info, "Dan Heng • Imbibitor Lunae": { cost: 5, field: "on", roles: [], bonds: [], onField: STR[5], offField: [0, 0, 0], hp: [0, 30, 60] }, "Dan Heng • Permansor Terrae": { cost: 4, field: "off", roles: [], bonds: [], onField: [0, 0, 0], offField: STR[4], hp: [0, 30, 60] } },
};

describe("equipment passives and Bond effects work in battle", () => {
  it("reads item stats and passives: squad buffs, star scaling, stacks, privileged values", () => {
    const wm = itemEffect(P48, "Weapon Master", { place: "on", stars: 1, boss: false });
    expect(wm.self).toMatchObject({ on: 0.2, off: 0.2 });
    expect(wm.squad).toEqual({ str: 0.25 });
    expect(itemEffect(P48, "Weapon Master", { place: "on", stars: 1, boss: false, privileged: true }).squad).toEqual({ str: 0.5 });
    expect(itemEffect(P48, "Codex of Combat", { place: "on", stars: 3, boss: false }).self.dmg).toBeCloseTo(0.42);
    expect(itemEffect(P48, "Colossal Imagenated Armor", { place: "on", stars: 1, boss: false }).self.str).toBeGreaterThan(0);
    expect(itemEffect(P48, "Folding Knife", { place: "on", stars: 1, boss: false }).self).toEqual({ on: 0.1 });
    expect(powerMult({ ...zeroStats(), on: 0.5 }, "off")).toBe(1);
  });

  it("Weapon Master raises the whole squad's strength, not just its wearer", () => {
    const s = at47(["Kafka", "Welt"], {}, { companion: "Sundove", variant: "sd-gift" });
    const plain = teamPower(s, P48).per.find((p) => p.name === "Welt")!.power;
    const worn = { ...s, on: [{ ...s.on[0]!, items: ["Weapon Master"] }, ...s.on.slice(1)] };
    expect(teamPower(worn, P48).per.find((p) => p.name === "Welt")!.power).toBeCloseTo(plain * 1.25, 3);
  });

  it("Bond texts become stats: members vs squad", () => {
    expect(levelStats("50% DMG Amplification. Increases the action SPD of \"Crimson Thorns\" to 300")).toEqual([{ dmg: 0.5 }, {}]);
    expect(levelStats("Ally squad gains 20% DMG Mitigation.")).toEqual([{}, { mit: 0.2 }]);
    expect(levelStats("Gains 1 Height. DMG taken by the enemy increases by 12%, and DMG dealt decreases by 6%.")[1]).toEqual({ dmg: 0.12, mit: 0.06 });
  });

  it("DoT's Crimson Thorns fights at 300 SPD, is on the turn order and isn't attacked", () => {
    const s = at47(["Kafka", "Natasha", "Luocha", "Huohuo", "Serval"], { plane: 0, node: 3 });
    const tp = teamPower(s, P48);
    expect(tp.summons.map((m) => [m.name, m.spd])).toEqual([["Crimson Thorns", 300]]);
    expect(tp.effects.find((e) => e.bond === "DoT")!.squad).toEqual({ mit: 0.2 });
    const fought = battle(s, P48);
    const tl = fought.last!.timeline!;
    const thorns = tl.units.find((u) => u.name === "Crimson Thorns")!;
    expect(thorns.summon).toMatchObject({ bond: "DoT", spd: 300 });
    expect(tl.turns!.some((t) => t.id === thorns.id)).toBe(true);
    expect(tl.events.some((e) => e.kind === "hit" && e.to === thorns.id)).toBe(false);
    // Without the summon the squad is weaker.
    const solo = teamPower({ ...s, on: [s.on[0], null, null, null], off: Array(6).fill(null) }, P48);
    expect(solo.summons).toHaveLength(0);
  });

  it("Twin Dragons' Call summons Dan Heng • Permansor Terrae off-field with copied equipment", () => {
    const s = at47(["Dan Heng • Imbibitor Lunae"], { plane: 0, node: 3 });
    const withGear = { ...s, on: [{ ...s.on[0]!, stars: 2 as const, items: ["Folding Knife", "Weapon Master", "Roller Skates"] }, null, null, null] };
    const tp = teamPower(withGear, P48);
    const pt = tp.summons.find((m) => m.character)!;
    expect(pt.character).toMatchObject({ name: "Dan Heng • Permansor Terrae", stars: 2, place: "off" });
    expect(pt.power).toBeGreaterThan(0);
    const tl = battle(withGear, P48).last!.timeline!;
    expect(tl.units.some((u) => u.name === "Dan Heng • Permansor Terrae" && u.side === "ally" && !u.summon)).toBe(true);
  });

  it("Whatever Dice puts two random items on its holder at each node", () => {
    const s = at47(["Kafka"], { plane: 0, node: 3 });
    const held = { ...s, on: [{ ...s.on[0]!, items: ["Whatever Dice"] }, null, null, null] };
    const next = enterNode(held, P48);
    expect(next.on[0]!.dice).toHaveLength(2);
    expect(teamPower(next, P48).power).toBeGreaterThan(teamPower(held, P48).power);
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

// --------------------------------------------------------------------------------------------- ability labels (the game's character card)

const row = (name: string, type: string, effect: string) => `|-\n| {{Icon/Dark|Ability ${name}.png|50}}<br />${name}\n| ${type}\n| ${effect}`;
const table = (...rows: string[]) => `{| class="wikitable tdc1 thc1"\n! width="50px" | Ability !! Type !! Effect\n${rows.join("\n")}\n|}`;
const PEARL = `{{Currency Wars Character Infobox
|name           = Pearl
|cost           = 1
|field          = Off Field
|role1          = Heal
|role2          = Support
|bond1          = Phantasmoon Games
|ability1       = Blezzed Brushwork
|ability1_type1 = Basic ATK
|ability1_type2 = Ultimate
|ability1_type3 = Elation Skill
|ability1_type4 = Talent
|ability1_type5 = Innate Trace
|ability1_desc  = Can use "Certified Banger" to offset DMG. When taking action, uses Enhanced Basic ATK to attack enemies and heal on-field allies. When Energy is full, uses Ultimate to gain "Certified Banger" and advance the target's action.
|energy1        = 180
}}
==Abilities==
${table(row("Brushstroke", "Basic ATK (Change)", "Deals Ice DMG."), row("Appraise Soul's Ground", "Ultimate (Change)", "Gains 30 Certified Banger."), row("Dissolve Reason into Elation", "Elation Skill (Change)", "Elation DMG."), row("Grow Grace from Grit", "Talent (Change)", "Repellency."), row("Faces of Elation", "Innate Trace (Change)", "Party Trick."))}
==Recommended Equipment==`;
const SUNDAY = `{{Currency Wars Character Infobox
|name           = Sunday
|cost           = 2
|field          = On/Off Field
|role1          = Support
|ability1       = Bountiful Bestowal
|ability1_type1 = Skill
|ability1_type2 = Talent
|ability1_desc  = The SPD of "The Beatified" increases, and the ally squad's CRIT DMG increases.
|ability2       = Bountiful Bestowal
|ability2_type1 = Skill
|ability2_type2 = Ultimate
|ability2_type3 = Talent
|ability2_desc  = When taking action, makes one on-field unit immediately take action.
}}
==Abilities==
===On Field===
${table(row("Ode to Caress and Cicatrix", "Ultimate (Change)", "The Beatified."), row("Eternal Benediction", "Talent (New)", "Base Combo Rate of 15%/20%/30%/40%."))}
===Off Field===
${table(row("Benison of Paper and Rites", "Skill (Change)", "Immediate action."), row("Ode to Caress and Cicatrix", "Ultimate (Change)", "The Beatified."), row("The Sorrowing Body", "Talent (Change)", "CRIT Rate."))}
==Recommended Equipment==`;

describe("ability labels on character cards", () => {
  it("Pearl's card matches the game: Blessed Brushwork with five labels in the game's order", () => {
    const c = abilityCard(parseCharInfo(PEARL), "off")!;
    expect(c.name).toBe("Blessed Brushwork");
    expect(c.labels).toEqual(["Basic ATK", "Ultimate", "Elation Skill", "Talent", "Innate Trace"]);
    expect(c.desc).toMatch(/^Can use "Certified Banger" to offset DMG/);
    expect(c.energy).toBe(180);
    // All five infobox types survive parsing (the old parser kept three).
    expect(parseCharInfo(PEARL)!.summaries![0].types).toHaveLength(5);
  });

  it("labels follow the position: Sunday On-Field is Ultimate · Talent, Off-Field Skill · Ultimate · Talent", () => {
    const info = parseCharInfo(SUNDAY);
    expect(abilityCard(info, "on")).toMatchObject({ labels: ["Ultimate", "Talent"], desc: expect.stringMatching(/The Beatified/) });
    expect(abilityCard(info, "off")).toMatchObject({ labels: ["Skill", "Ultimate", "Talent"], desc: expect.stringMatching(/immediately take action/) });
    // No label a character doesn't have.
    expect(abilityCard(info, "on")!.labels).not.toContain("Elation Skill");
  });
});

// --------------------------------------------------------------------------------------------- Elation: Aha Instant, Punchline, Certified Banger, Lucky Strike

// These fights are played by the battle engine. Until stage 1 of 3.0 this block tested a forecast (simulateElation)
// that ran before the fight; the same subjects are asserted here on the fight's own events. The Elation state on its
// own, the fight-level rules and settlement are tested in cw-fight-elation.test.ts.
const AHA2 = { star: 2, strength: 0.16, dmg: 0.08, lucky: 0.08, luckyDmg: 0.08, spdAmp: 0 };
const eu = (name: string, stars = 2, place: "on" | "off" = "off", extra: Partial<FighterIn> = {}): FighterIn => fa(name, 400, 0, { stars: stars as FighterIn["stars"], place, ...extra });
/** A fight for an Elation squad: `team`, then the Aha actor (the Elation Bond's Aha when `aha` is given). */
const elationFight = (team: FighterIn[], aha: typeof AHA2 | null, extra: Partial<FightIn> = {}): FightIn => ({
  allies: [...team, fa("Aha", 0, 0, { summon: { emoji: "🎭", bond: "Elation", spd: 0, ...(aha ? { once: "bond:Elation" } : {}) } })],
  enemies: [fe("Wall", 1e9, { atk: 1 })], limit: 300, reviveCost: 15, boss: false,
  elation: { aha: team.length, bond: aha, base: [...team.map(() => 4000), 0], ahaBase: 4000, cartridge: 1 }, ...extra,
});
const elationHitsOf = (out: FightOut) => { const ids = new Set(out.effects.filter((x) => x.path === "elation").map((x) => x.id)); return out.events.filter((e) => e.kind === "hit" && ids.has(e.effect ?? "")); };

describe("Elation combat", () => {
  it("uses the wiki formulas: Punchline multiplier and Aha's SPD", () => {
    expect(PUNCHLINE.mult(0)).toBe(1);
    expect(PUNCHLINE.mult(240)).toBe(3.5);
    expect(ahaSpeed([150, 120, 100, 80], 0, 0)).toBe(80 + 30 + 12 + 5 + 2);
    expect(ahaSpeed([100], 30, 0.5)).toBe((80 + 20 + 30) * 1.5);
  });

  it("played in the fight: nothing happens without Elation characters or Aha", () => {
    expect(elationPrep([{ name: "Kafka", stars: 2, spd: 100 }], null, 150).active).toBe(false);
    const out = simulateFight({ allies: [fa("Kafka", 400)], enemies: [fe("Wall", 1e9, { atk: 1 })], limit: 150, reviveCost: 15, boss: false }, createRng("x"));
    expect(out.events.some((e) => ["aha", "elation", "punchline", "banger", "laughter", "ore", "mmr"].includes(e.kind))).toBe(false);
    expect(out.effects.some((x) => x.path === "elation")).toBe(false);
    expect(elationSummary(out)).toBeNull();
  });

  it("played in the fight: Aha Instant with Elation Skills in Participant ID order, Aha at 199, Aeon ★ Aha last; Punchline grows during it", () => {
    const team = [eu("Silver Wolf LV.999", 2, "on"), eu("Sparxie"), eu("Pearl"), eu("Yao Guang"), eu("Aeon ★ Aha", 1, "on")];
    const out = simulateFight(elationFight(team, AHA2), createRng("order"));
    expect(elationSummary(out)!.instants).toBeGreaterThan(0);
    const first = out.events.find((e) => e.kind === "aha")!;
    const instant = out.events.filter((e) => e.t === first.t && e.seq! > first.seq!);
    const name = (id?: string) => out.units.find((u) => u.id === id)!.name;
    expect(instant.filter((e) => e.kind === "elation").map((e) => name(e.from))).toEqual(["Pearl", "Yao Guang", "Sparxie", "Aha", "Silver Wolf LV.999", "Aeon ★ Aha"]);
    // Silver Wolf LV.999 (999) acts after Aha gained Punchline in the same Instant, so her hits count more Punchline than Sparxie's.
    const punchlineAt = (who: string) => { const skill = instant.find((e) => e.kind === "elation" && name(e.from) === who)!; return [first, ...instant].filter((e) => (e.kind === "punchline" || e.kind === "aha") && e.seq! < skill.seq!).at(-1)!.punchline!; };
    expect(punchlineAt("Silver Wolf LV.999")).toBe(punchlineAt("Sparxie") + 20);
    // Aeon ★ Aha deals True DMG from the Instant's total.
    expect(instant.some((e) => e.kind === "hit" && name(e.from) === "Aeon ★ Aha" && /True DMG/.test(e.text ?? ""))).toBe(true);
  });

  it("played in the fight: after an Instant, Certified Banger for participants, Punchline consumed, then +1 per Elation character", () => {
    const out = simulateFight(elationFight([eu("Sparxie"), eu("Pearl"), eu("Yao Guang")], AHA2), createRng("banger"));
    const banger = out.events.find((e) => e.kind === "banger")!;
    expect(banger.text).toMatch(/Certified Banger \d+ → Pearl, Yao Guang, Sparxie \(2 turns\)/);
    const consumed = out.events.find((e) => e.kind === "punchline" && e.punchline === 0)!;
    expect(consumed.seq).toBe(banger.seq! + 1);
    const after = out.events[consumed.seq! + 1];
    expect(after).toMatchObject({ kind: "punchline", punchline: 3, t: consumed.t });
    expect(elationSummary(out)!.punchlineStart).toBe(3);
  });

  it("played in the fight: Lucky Strike is rolled per hit, separately from Punchline", () => {
    const lone = (lucky: number, aha: typeof AHA2 | null) => simulateFight(elationFight([eu("Sparxie", 2, "off", { lucky })], aha), createRng("lucky"));
    const sure = lone(0.95, AHA2);
    // Without the Bond's Aha (whose own hits roll the Bond's rate), a -100% rate never strikes.
    const never = lone(-1, null);
    expect(elationSummary(sure)!.luckyStrikes).toBeGreaterThan(10);
    expect(elationHitsOf(sure).filter((e) => e.lucky).length).toBe(elationSummary(sure)!.luckyStrikes);
    expect(elationSummary(never)!.luckyStrikes).toBe(0);
    const sameNoAha = lone(0.95, null);
    expect(elationSummary(sameNoAha)!.punchlinePeak).toBe(elationSummary(never)!.punchlinePeak);
    expect(elationSummary(sameNoAha)!.damage).toBeGreaterThan(elationSummary(never)!.damage);
  });

  it("played in the fight: Punchline with no Elation Skill users and no Aha is \"Let There Be Laughter\"", () => {
    const out = simulateFight(elationFight([eu("Sparkle", 2, "on")], null), createRng("laughter"));
    expect(out.events.some((e) => e.kind === "laughter")).toBe(true);
    expect(elationSummary(out)!.participants).toEqual([]);
    expect(out.effects.filter((x) => x.path === "elation").map((x) => x.source)).toContain("Let There Be Laughter");
  });
});

const ELATION_NAMES: [string, number, "on" | "off" | "both"][] = [["Sparxie", 2, "both"], ["Yao Guang", 3, "off"], ["Silver Wolf LV.999", 3, "on"], ["Aventurine • Waveflair", 4, "on"], ["Sparkle", 4, "on"], ["Pearl", 1, "off"]];
const PE: CwPack = {
  ...P48,
  characters: [...P48.characters, ...ELATION_NAMES.map(([name, cost]) => ({ name, cost }))].filter((c, i, a) => a.findIndex((x) => x.name === c.name) === i),
  bonds: [...P48.bonds, { name: "Elation", category: "School", members: ["Sparxie", "Yao Guang", "Silver Wolf LV.999", "Aventurine • Waveflair", "Sparkle"], summary: "Increases the Lucky Strike Rate and SPD Amplification of Elation members.", levels: [
    { count: 3, effect: "10% Lucky Strike Rate and 6% SPD Amplification.", tier: "bronze" }, { count: 5, effect: "20% Lucky Strike and 12% SPD Amplification. 2-Star Aha, 2 equipment slots.", tier: "silver" }, { count: 6, effect: "30% and 18%.", tier: "gold" }, { count: 8, effect: "40% and 24%.", tier: "plat" }] }],
  info: { ...P48.info, ...Object.fromEntries(ELATION_NAMES.map(([name, cost, field]) => [name, { cost, field, roles: [], bonds: [], onField: STR[cost], offField: STR[cost], hp: [0, 30, 60] }])) },
};

describe("Elation in a run", () => {
  it("played in the fight: Aha descends with 3 basic pieces when the Bond activates, takes equipment, and fights in Aha Instants", () => {
    const pe = (uid: number, name: string) => ({ uid, name, cost: PE.characters.find((c) => c.name === name)!.cost, stars: 2 as const, items: [] as string[] });
    let s = at47([], { plane: 1, node: 0, bag: ["Folding Knife"], on: [pe(1, "Silver Wolf LV.999"), pe(2, "Aventurine • Waveflair"), pe(3, "Sparkle"), null], off: [pe(4, "Sparxie"), pe(5, "Yao Guang"), null, null, null, null] });
    expect(ahaStar(s, PE)).toBe(2);
    s = settle(s, PE);
    expect(s.aha!.items).toHaveLength(3);
    const withKnife = { ...s, aha: { items: ["Roller Skates", "Roller Skates", "Folding Knife"] } };
    const synth = equipAha(withKnife, PE, 0);
    expect(synth.aha!.items).toContain("Firestorm Surge");
    expect(synth.bag).toEqual(["Hacking Console Lv. 1", "Hacking Console Lv. 2"]); // Silver Wolf LV.999 was deployed at 2 stars
    const tp = teamPower(synth, PE);
    expect(tp.elation.active).toBe(true);
    // Before the fight there is only preparation information: who takes part and how fast Aha is.
    expect(tp.elation).toMatchObject({ participants: ["Yao Guang", "Sparxie", "Aventurine • Waveflair", "Silver Wolf LV.999"], punchlineStart: 4, hiddenMmrStart: 60 });
    expect(tp.elation.bond).toMatchObject({ star: 2 });
    const fought = battle(synth, PE);
    const tl = fought.last!.timeline! as FightOut;
    const aha = tl.units.find((u) => u.name === "Aha")!;
    expect(aha.summon).toMatchObject({ bond: "Elation" });
    expect(tl.turns!.some((x) => x.id === aha.id)).toBe(true);
    expect(tl.events.some((e) => e.kind === "aha")).toBe(true);
    expect(tl.events.some((e) => e.kind === "punchline")).toBe(true);
    expect(fought.last!.elation).toMatchObject({ participants: expect.arrayContaining(["Yao Guang", "Sparxie"]) });
    expect(fought.last!.elation!.instants).toBeGreaterThan(0);
    // The report is the fight: its Instants are the fight's "aha" events and its Elation DMG the fight's Elation hits.
    expect(fought.last!.elation!.instants).toBe(tl.events.filter((e) => e.kind === "aha").length);
    expect(fought.last!.elation!.damage).toBeGreaterThan(0);
    expect(fought.last!.elation!.damage).toBe(Math.round(elationHitsOf(tl).reduce((n, e) => n + e.amount!, 0)));
    // Aha is the one attacker the Elation Bond adds (2.0.1 added a second, a helper with a share of the squad's Strength).
    expect(tl.units.filter((u) => u.summon?.bond === "Elation")).toHaveLength(1);
  });

  it("a squad without Elation characters is unchanged", () => {
    const s = at47(["Kafka", "Welt"], { plane: 1, node: 0 });
    expect(teamPower(s, PE).elation.active).toBe(false);
  });
});

// --------------------------------------------------------------------------------------------- kits (every character's Currency Wars abilities)

const kitInfo = (rows: [string, string, string][], field: "on" | "off" | "both" = "on", group = "On Field") => ({ cost: 3, field, roles: [], bonds: [], onField: [100, 200, 300], offField: [100, 200, 300], hp: [0, 30, 60], abilities: [{ group, list: rows.map(([name, t, effect]) => ({ name, types: [t], effect })) }] });

describe("character kits in combat", () => {
  it("reads star values", () => {
    expect(starValue("80%/120%/200%", 2)).toBe(120);
    expect(starValue("1,600%/2,000%/16,000%", 3)).toBe(16000);
    expect(starValue("50", 3)).toBe(50);
  });

  it("squad buffs and enemy debuffs count; a character's buffs to themselves are already in their strength", () => {
    const hanya = kitEffect(kitInfo([["Sanction", "Ultimate (Change)", "The SPD of other members in the ally squad also increases by an amount equal to 10%/14%/18% of Hanya's SPD, and the ally squad's ATK increases by 80%/120%/200%, lasting for 2 turn(s)."]]) as never, "Hanya", 2, "on");
    expect(hanya.squad.dmg).toBeGreaterThan(0);
    const cerydra = kitEffect(kitInfo([["Talent", "Talent (Change)", "Cerydra's CRIT Rate increases by 100% and CRIT DMG increases by 300%/360%/420%/480%."]]) as never, "Cerydra", 2, "on");
    expect(cerydra.squad).toEqual({});
    expect(cerydra.self).toEqual({});
    expect(cerydra.lines[0].status).toBe("strength");
    // "this unit's CRIT DMG …, and DMG dealt by the ally squad …": only the squad part is added.
    const anaxa = kitEffect(kitInfo([["Talent", "Talent (New)", "While Anaxa is on the field, this unit's CRIT DMG increases by 60%/100%/140%/180%, and DMG dealt by the ally squad increases by 30%/40%/50%/60%."]]) as never, "Anaxa", 1, "on");
    expect(anaxa.squad.dmg).toBeCloseTo(0.3 * 0.6, 5);
    const tribbie = kitEffect(kitInfo([["Zone", "Ultimate (Change)", "While the Zone lasts, increases enemy targets' DMG taken by 30.0%."]]) as never, "Tribbie", 1, "on");
    expect(tribbie.squad.dmg).toBeCloseTo(0.3 * 0.6, 5);
  });

  it("named summons become units; immediate actions and shields become real actions in the fight", () => {
    const topaz = kitEffect(kitInfo([["Debt Collection", "Talent (Change)", "At the start of combat, summons Numby. When Numby takes action, additionally launches a Follow-Up ATK."]]) as never, "Topaz & Numby", 2, "on");
    expect(topaz.summons.map((x) => x.name)).toEqual(["Numby"]);
    const sunday = kitEffect(kitInfo([["Benison", "Skill (Change)", "Enables designated on-field ally character and their summon to immediately take action, increases their DMG dealt by 30%/45%/60%/75%."]]) as never, "Sunday", 1, "off");
    // "Immediately take action" is now a real action in the fight: the profile advances an ally's turn.
    expect(sunday.profile.advance).toBeGreaterThan(0);
    const aven = kitEffect(kitInfo([["A", "Skill (Change)", "Provides a shield to all on-field allies."], ["B", "Talent (Change)", "Provides all on-field allies with a Shield."]]) as never, "Aventurine", 1, "on");
    // Shields are real in the fight (they absorb DMG), however many lines mention them.
    expect(aven.profile.shield).toBe(KIT_ACTIONS.shield);
    expect(aven.squad.mit ?? 0).toBe(0);
    expect(kitCoverage(aven).modelled).toBe(2);
  });

  it("in a fight: a kit summon is a unit on the turn order, and squad buffs raise everyone", () => {
    const withTopaz: CwPack = { ...P47, characters: [...P47.characters, { name: "Topaz & Numby", cost: 3 }], info: { ...P47.info, "Topaz & Numby": kitInfo([["Debt Collection", "Talent (Change)", "At the start of combat, summons Numby. All allies' ATK increases by 40%."]]) as never } };
    const s = at47(["Kafka"], { plane: 0, node: 3, on: [u47(1, "Kafka"), { uid: 2, name: "Topaz & Numby", cost: 3, stars: 2, items: [] }, null, null] });
    const tp = teamPower(s, withTopaz);
    expect(tp.summons.some((m) => m.name === "Numby" && m.power > 0)).toBe(true);
    const kafka = tp.per.find((p) => p.name === "Kafka")!;
    const alone = teamPower({ ...s, on: [u47(1, "Kafka"), null, null, null] }, withTopaz).per.find((p) => p.name === "Kafka")!;
    expect(kafka.power).toBeGreaterThan(alone.power);
    const tl = battle(s, withTopaz).last!.timeline!;
    expect(tl.units.some((u) => u.name === "Numby" && u.summon)).toBe(true);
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

describe("Aeon ★ Aha progression", () => {
  const AA: CwPack = { ...PE, characters: [...PE.characters, { name: "Aeon ★ Aha", cost: 4 }], bonds: PE.bonds.map((b) => (b.name === "Elation" ? { ...b, members: [...b.members, "Aeon ★ Aha"] } : b)), info: { ...PE.info, "Aeon ★ Aha": { cost: 4, field: "on", roles: [], bonds: [], onField: STR[4], offField: [0, 0, 0], hp: [0, 30, 60] } } };
  const aa = (stars: 1 | 2 | 3 = 1) => ({ uid: 77, name: "Aeon ★ Aha", cost: 4, stars, items: [] as string[] });
  it("becomes 5-cost at level 5 and 7-cost when Elation characters' stars reach 10", () => {
    const base = at47([], { level: 4, on: [aa(), null, null, null] });
    expect(promoteAeonAha(base, placedBondStates(base, AA))).toBe(base);
    const five = promoteAeonAha({ ...base, level: 5 }, placedBondStates(base, AA));
    expect(five.on[0]!.cost).toBe(5);
    const pe = (uid: number, name: string, stars: 1 | 2 | 3) => ({ uid, name, cost: AA.characters.find((c) => c.name === name)!.cost, stars, items: [] as string[] });
    const big = at47([], { level: 5, on: [aa(3), pe(2, "Sparxie", 3), pe(3, "Yao Guang", 2), pe(4, "Silver Wolf LV.999", 2)] });
    const seven = promoteAeonAha(big, placedBondStates(big, AA));
    expect(seven.on[0]!.cost).toBe(7);
    expect(teamPower(seven, AA).per.find((p) => p.name === "Aeon ★ Aha")!.power).toBeGreaterThan(teamPower(big, AA).per.find((p) => p.name === "Aeon ★ Aha")!.power);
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

describe("Wrenches, Weapon Boxes, Wishpower, Owlbert and the waiting area", () => {
  const strat = (s: RunState, name: string, effect: string) =>
    pickStrategy({ ...s, phase: "strategy", offers: { strategies: [{ name, rarity: "Prismatic", effect, planes: [1, 2, 3] }] } }, P47, 0);

  it("matches start with a Precision Disassembly Wrench (A0–A5) or a Disassembly Wrench (A6+)", () => {
    expect(newRun(P47, "w", "A3-1").bag).toContain("Precision Disassembly Wrench");
    expect(newRun(P47, "w", "A6-1").bag).toContain("Disassembly Wrench");
    expect(newRun(P47, "w", "A6-1").bag).not.toContain("Precision Disassembly Wrench");
  });

  it("every Weapon Box opens with a choice (basic / 3 advanced / 3 privileged)", () => {
    const s = { ...at47(["Welt"]), bag: ["Basic Weapon Box", "Advanced Weapon Box", "Privilege Weapon Box"] };
    expect(boxOptions(s, P47, "Basic Weapon Box")).toEqual(P47.equipment!.basic.map((b) => b.name));
    const adv = boxOptions(s, P47, "Advanced Weapon Box");
    expect(adv.length).toBeGreaterThan(0);
    expect(boxOptions(s, P47, "Advanced Weapon Box")).toEqual(adv); // stable until one is opened
    const opened = openBox(s, P47, 1, adv[0]);
    expect(opened.bag[1]).toBe(adv[0]);
    expect(boxOptions(s, P47, "Privilege Weapon Box").every((x) => x.endsWith(": Privilege"))).toBe(true);
    expect(openBox(s, P47, 1, "Not An Option").bag).toEqual(s.bag);
  });

  it("Owlbert gives 999 Gold Coins (house rule)", () => {
    const s = at47(["Welt"], { gold: 1 });
    expect(strat(s, "Owlbert, Emissary of Gold", "It's the incredibly rare Gold Coin Owlbert! Get ready for a shower of gold!").gold).toBe(1000);
    expect(strat(s, "Owlbert, Emissary of Emblems", "It's the incredibly rare Emblem Owlbert! Get ready for a shower of Emblems!").gold).toBe(1000);
  });

  it("Wishpower ores open into their wiki rewards", () => {
    const s = { ...at47(["Welt"]), bag: ["Wishpower Crystal Ore Lv. 8", "Wishpower Crystal Ore Lv. 2"] };
    const a = openOre(s, P47, 0);
    expect(a.bag).toEqual(expect.arrayContaining(["Basic Weapon Box", "Special Privilege Card", "Smelting Furnace"]));
    expect(openOre(s, P47, 1).gold).toBe(s.gold + 3);
  });

  it("characters given with a full bench wait (and take the next free slot)", () => {
    const full = at47(["Welt"], { bench: Array(9).fill(null).map((_, i) => ({ uid: 700 + i, name: i % 2 ? "Pearl" : "Natasha", cost: 1, stars: 2 as const, items: [] })) });
    const got = receive(full, "Kafka", 5);
    expect(got.waiting?.map((u) => u.name)).toEqual(["Kafka"]);
    expect(buy({ ...got, gold: 99, shop: [{ name: "Jade", cost: 5, stars: 1 }, null, null, null, null] }, P47, 0).note).toMatch(/bench is full/);
    const freed = sell(got, { zone: "bench", index: 0 });
    expect(freed.waiting).toEqual([]);
    expect(freed.bench[0]?.name).toBe("Kafka");
  });
});

describe("Battle realism: Action Value turns, idle characters, balance", () => {
  it("turns follow Action Value: one every 10000 / SPD, so faster characters act more", () => {
    const tl = simulateFight({ allies: [fa("Slow", 1), fa("Fast", 1, 2)], enemies: [fe("Wall", 1e6)], limit: 150, reviveCost: 15, boss: false, flat: true }, createRng("t"));
    const n = (name: string) => (tl.turns ?? []).filter((t) => t.id === tl.units.find((u) => u.name === name)!.id).length;
    expect(n("Slow")).toBe(1); // 100 SPD → AV 100 in a 150-AV fight
    expect(n("Fast")).toBe(4); // 300 SPD → every 33.3 AV
  });

  it("a character without a wiki page uses its cost tier's median strength", () => {
    const pack = { ...P47, characters: [...P47.characters, { name: "Nobody", cost: 1 }] };
    const lone = unitBase({ uid: 1, name: "Nobody", cost: 1, stars: 2, items: [] }, "on", pack);
    expect(lone).toBe(costMedian(pack, 1)[1]);
    expect(lone).toBeGreaterThan(0);
  });

  it("Energy strategies count (Energy is in points)", () => {
    const s = at47(["Welt", "Kafka"]);
    const pe = pickStrategy({ ...s, phase: "strategy", offers: { strategies: [{ name: "Positive Energy", rarity: "Silver", effect: "When entering combat, the ally squad regenerates Energy equal to 20% of Max Energy.", planes: [1, 2, 3] }] } }, P47, 0);
    expect(teamPower(pe, P47).power).toBeGreaterThan(teamPower(s, P47).power * 1.05);
  });

  it("Emblem passives apply (Counter Emblem differs on-field and off-field)", () => {
    const on = itemEffect(P47, "Stellaron Hunters Emblem", { place: "on", stars: 1, boss: false });
    expect(on.notes).toEqual([]); // just the Bond and its stats
    for (const name of Object.keys(EMBLEM_PASSIVE)) {
      const fx = EMBLEM_PASSIVE[name]({ place: "on", stars: 1, boss: false });
      expect(Object.keys({ ...fx.self, ...fx.squad }).length, name).toBeGreaterThan(0);
    }
    expect(EMBLEM_PASSIVE["Counter Emblem"]({ place: "on", stars: 1, boss: false }).self?.dmg).toBeGreaterThan(0);
    expect(EMBLEM_PASSIVE["Counter Emblem"]({ place: "off", stars: 1, boss: false }).squad?.dmg).toBeGreaterThan(0);
  });
});

describe("Enemy difficulty levels and affixes", () => {
  it("enemy stats follow the wiki table by difficulty level; Strategies add levels", () => {
    const steps = [{ id: "A0-1", rank: "A0", difficulty: 1, effects: [], planes: [{ atk: 1, hp: 4, spd: 1 }, { atk: 1, hp: 5, spd: 1 }, { atk: 1, hp: 5, spd: 1 }] }, { id: "A1-1", rank: "A1", difficulty: 6, effects: [], planes: [{ atk: 6, hp: 27, spd: 5 }, { atk: 7, hp: 31, spd: 6 }, { atk: 7, hp: 36, spd: 7 }] }];
    expect(enemyBoost(steps, 1, 0)).toMatchObject({ atk: 1, hp: 4, spd: 1 });
    expect(enemyBoost(steps, 6, 0)).toMatchObject({ atk: 6, hp: 27, spd: 5 });
    const mid = enemyBoost(steps, 3, 0);
    expect(mid.atk).toBeCloseTo(3, 5);
    expect(mid.hp).toBeGreaterThan(4); expect(mid.hp).toBeLessThan(27);
    expect(enemyBoost(steps, 9, 0).hp).toBeGreaterThan(27); // past the table: keeps growing
    expect(strategyDifficultyOf("A3-1", "Prismatic")).toBe(3);
    expect(strategyDifficultyOf("A7-1", "Prismatic")).toBe(9);
    expect(strategyDifficultyOf("A7-1", "Silver")).toBe(0);
  });

  it("ranks get 0/1/2/3/4 affixes (A0/A2/A4/A6/A8), one of them an Enhancement; A5+ starts with 80 Squad HP", () => {
    expect(newRun(P47, "a", "A0-1").affixes ?? []).toEqual([]);
    for (const [rank, n] of [["A2-1", 1], ["A4-1", 2], ["A6-1", 3], ["A8-1", 4]] as const) {
      const a = newRun(P47, "aff", rank).affixes!;
      expect(a).toHaveLength(n);
      expect(new Set(a).size).toBe(n);
      expect(a.some((x) => affix(x)?.enhancement)).toBe(true);
    }
    expect(newRun(P47, "hp", "A4-1").hp).toBeGreaterThanOrEqual(80);
    const a5 = newRun(P47, "hp", "A5-1");
    expect(a5.hp).toBe(a5.affixes!.includes("Bad Start") ? 60 : 80);
    expect(newRun(P47, "f", "A7-1").frenzy!.every((nodes) => nodes.length >= 1)).toBe(true);
  });

  it("Star-Siphoning Devil switches off affixes to its left (not Corrosion ones) and empowers Boss nodes", () => {
    const { active, siphoned } = activeAffixes(["Lost Luck", "Corrosion: Follower Enhancement", "Star-Siphoning Devil", "Enervation"]);
    expect(active).toEqual(["Corrosion: Follower Enhancement", "Star-Siphoning Devil", "Enervation"]);
    expect(siphoned).toBe(1);
    expect(affixStats(active, siphoned, { type: "boss", plane: 0, bossNode: true, frenzied: false })).toMatchObject({ hp: 1.3, spd: 1.3, dmg: 1.3 });
    expect(affixStats(["Follower Enhancement", "Third Plane Enhancement"], 0, { type: "normal", plane: 2, bossNode: false, frenzied: false }).hp).toBeCloseTo(1.2 * 1.3, 5);
    expect(affixStats(["Boss Enhancement"], 0, { type: "normal", plane: 0, bossNode: false, frenzied: false })).toMatchObject({ hp: 1, spd: 1 });
  });

  it("affixes act in the fight: Enervation, Frontend Shutdown, Get Out of Jail Free Card, Time Assassin, Squad Life Assassin", () => {
    const base = (affixes: string[], allies = [fa("A", 100, 0, { items: 1 })], enemies = [fe("Wall", 1e6)]) => simulateFight({ allies, enemies, limit: 300, reviveCost: 15, boss: false, flat: true, affixes }, createRng("af"));
    const plain = base([]).dealt[0];
    expect(base(["Enervation"]).dealt[0]).toBeCloseTo(plain * 0.8, 3);
    expect(base(["Differential Treatment"]).dealt[0]).toBeCloseTo(plain * 0.9, 3);
    // Frontend Shutdown: the first attack deals 1.
    expect(base(["Frontend Shutdown"]).dealt[0]).toBeLessThan(plain - 90);
    const jail = base(["Get Out of Jail Free Card"], [fa("A", 1000)], [fe("Small", 500)]);
    expect(jail.events.some((e) => /Get Out of Jail/.test(e.text ?? ""))).toBe(true);
    const time = base([], [fa("A", 1)], [fe("Wall", 1e6), fe("Time Assassin", 1e6, { assassin: "time", atk: 0 })]);
    expect(time.penalty).toBeGreaterThanOrEqual(7);
    expect(time.end).toBeCloseTo(300 - time.penalty, 5);
    const life = base([], [fa("A", 1)], [fe("Squad Life Assassin", 1e6, { assassin: "squad", atk: 0 })]);
    expect(life.squadHpHits).toBeGreaterThanOrEqual(2);
  });

  it("run-level affixes: Funding Crisis, Growing Pains, countdown changes; Flank Destruction disables one", () => {
    const s = { ...at47(["Welt"]), level: 5, affixes: ["Funding Crisis", "Growing Pains", "Showdown Impending", "Satisfying Brawl"] };
    expect(refreshCostOf(s)).toBe(3);
    expect(refreshCostOf({ ...s, level: 9 })).toBe(RULES.refreshCost);
    const xp = buyXp({ ...s, level: 8, xp: 0, gold: 20 }, P47);
    expect(xp.gold).toBe(20 - s.xpCost - 1);
    const bossNode = RULES.planes[0].indexOf("Boss"), combatNode = RULES.planes[0].indexOf("Combat");
    // Corrected in stage 2 (defect 10): these multiplied the table's value by RULES.cycles (2), which is gone. The
    // table's value is the whole countdown; both affixes still apply to it once.
    expect(countdownOf({ ...s, plane: 0, node: bossNode })).toBe(180 - 30 + 20);
    expect(countdownOf({ ...s, plane: 0, node: combatNode })).toBe(150 - 30);
    expect("cycles" in RULES).toBe(false);
    const s0 = { ...newRun(P47, "flank", "A2-1") };
    const env = chooseEnvironment({ ...s0, offers: { environments: [{ name: "Flank Destruction", effect: "Start with disabling one enemy's affixes that have already spawned." }] } }, P47, 0);
    expect(env.affixOff).toEqual(s0.affixes);
    expect(affixesOf(env).active).toEqual([]);
  });
});

describe("Character kits as actions in the battle engine", () => {
  const kit = (rows: [string, string, string][], energy?: number) => ({ ...(kitInfo(rows) as object), summaries: [{ name: "Card", types: ["Talent"], desc: "", energy }] }) as never;
  it("a kit's text becomes its fight profile", () => {
    const kafka = profileOf(kit([["Caressing Moonlight", "Skill (Change)", "Deals Lightning DMG equal to 80% of ATK to all enemies."], ["Gentle but Cruel", "Talent (Change)", "After an ally attacks, launches a Follow-Up ATK. Inflicts Shock: enemies take Lightning DoT at the start of each turn."]], 120), "Kafka", 2, "on");
    // The Skill has a number on the page, so it becomes a real move (80% of ATK to every enemy); the DoT and the
    // Follow-Up ATK have none and keep their generic form.
    expect(kafka).toMatchObject({ dot: KIT_ACTIONS.dot, followUp: KIT_ACTIONS.followUp, ult: { cost: 120 } });
    expect(kafka.aoe).toBeUndefined();
    expect(kafka.moves!.turn).toEqual([{ mult: 0.8, target: "all", count: 1, stat: "ATK", raw: 0.8 }]);
    const luocha = profileOf(kit([["Prayer", "Skill (Change)", "Restores HP for all on-field allies."]]), "Luocha", 1, "on");
    expect(luocha.heal).toBe(KIT_ACTIONS.heal);
    expect(luocha.ult).toBeUndefined(); // no Energy cost on the page: no card ability to cast
    const clara = profileOf(kit([["Because We're Family", "Talent (Change)", "After being attacked, Svarog deals a Counter to the attacker."]]), "Clara", 1, "on");
    // The typical Counter keeps its size and now carries the page's rule: "After being attacked" counts attacks on
    // the character, every one of them (no number is given), and nothing replaces an attacker that is gone.
    expect(clara.counter).toEqual({ ...KIT_ACTIONS.counter, rule: { every: 1, victim: "self", victimFrom: "page", fallback: "none" } });
    expect(profileSummary(clara)).toContain("Counter (after each attack on this character, at the attacker)");
    expect(profileSummary(kafka)).toEqual(expect.arrayContaining(["DoT", "Follow-Up ATK", "each turn: 80% to all enemies"]));
    expect(profileOf(kit([["X", "Talent (Change)", "Something happens."]], 9), "X", 1, "on").ult).toBeUndefined(); // 9 is a charge count, not Energy
  });

  it("kits change how a fight goes: AoE is better against waves, single target against a boss; DoT keeps ticking; a healer prevents knock-downs", () => {
    const wavesOf = () => Array.from({ length: 6 }, (_, i) => fe(`W${i}`, 1e6, { wave: 1 }));
    const run = (profile: object, enemies: EnemyIn[]) => simulateFight({ allies: [fa("K", 100, 0.5, { profile })], enemies, limit: 300, reviveCost: 15, boss: false, flat: true }, createRng("kit")).dealt[0];
    expect(run({ aoe: true }, wavesOf())).toBeGreaterThan(run({}, wavesOf()) * 2);
    expect(run({ aoe: true }, [fe("Boss", 1e6, { boss: true })])).toBeLessThan(run({}, [fe("Boss", 1e6, { boss: true })]));
    expect(run({ dot: KIT_ACTIONS.dot }, [fe("Fast", 1e6, { spd: 200 })])).toBeGreaterThan(run({ dot: KIT_ACTIONS.dot }, [fe("Slow", 1e6, { spd: 60 })]));
    const foes = () => [fe("Brute", 1e6, { atk: 600, spd: 200 })];
    const alone = simulateFight({ allies: [fa("A", 1)], enemies: foes(), limit: 300, reviveCost: 15, boss: false, flat: true }, createRng("h"));
    const healed = simulateFight({ allies: [fa("A", 1), fa("Healer", 1, 1, { place: "off", profile: { heal: 0.4 } })], enemies: foes(), limit: 300, reviveCost: 15, boss: false, flat: true }, createRng("h"));
    expect(healed.falls).toBeLessThan(alone.falls);
    expect(healed.events.some((e) => e.kind === "heal")).toBe(true);
  });

  it("Follow-Up ATKs answer the squad's attacks, Counters answer the enemy's, and Blade's knock-downs cost no Action Value", () => {
    const fu = simulateFight({ allies: [fa("Hitter", 10, 1), fa("FUA", 10, 0, { profile: { followUp: { every: 2, mult: 1 } } })], enemies: [fe("Wall", 1e6)], limit: 300, reviveCost: 15, boss: false, flat: true }, createRng("f"));
    expect(fu.events.some((e) => /Follow-Up ATK/.test(e.text ?? ""))).toBe(true);
    const ct = simulateFight({ allies: [fa("Tank", 10, 0, { profile: { counter: { mult: 1 } } })], enemies: [fe("Wall", 1e6, { spd: 200 })], limit: 300, reviveCost: 15, boss: false, flat: true }, createRng("c"));
    expect(ct.events.some((e) => /Counter/.test(e.text ?? ""))).toBe(true);
    const blade = simulateFight({ allies: [fa("Blade", 1, 0, { maxHp: 50, profile: { noPenalty: true } })], enemies: [fe("Brute", 1e6, { atk: 500, spd: 200 })], limit: 300, reviveCost: 35, boss: false }, createRng("k"));
    expect(blade.falls).toBeGreaterThan(0);
    expect(blade.penalty).toBe(0);
  });
});


// ---- 4.7 items: Meal Components, Hacking Components, Coin of Whimsy, Astropolis Privilege Card, garden items.
const NEW49: [string, number][] = [["Mydei", 3], ["Castorice", 4], ["Cyrene", 5], ["Phainon", 5], ["Cipher", 3], ["Anaxa", 2], ["Hyacine", 2], ["Topaz & Numby", 2], ["Yao Guang", 3], ["Aventurine • Waveflair", 4]];
const lv = (count: number, effect = "x") => ({ count, effect, tier: "bronze" as const });
const P49: CwPack = {
  ...P47,
  characters: [...P47.characters, ...NEW49.map(([name, cost]) => ({ name, cost }))],
  bonds: [
    ...P47.bonds,
    { name: "The Grand Restaurant", category: "Faction", members: ["Mydei", "Castorice", "Cyrene", "Phainon"], summary: "", levels: [lv(2, "Obtains the first Meal Component"), lv(3, "Obtains the second Meal Component"), lv(4, "Meal Components activate extra bonuses, becoming even tastier!")] },
    { name: "Beast Garden", category: "Faction", members: ["Cipher", "Anaxa", "Hyacine", "Mydei"], summary: "", levels: [lv(3, '30% On-Field/Off-Field Strength. For every 4 point(s) of "Chimera Energy," a chimera can be recruited.')] },
    { name: "Elation", category: "School", members: ["Sparxie", "Silver Wolf LV.999", "Evanescia"], summary: "", levels: [lv(3), lv(5)] },
  ],
  info: { ...P47.info, ...Object.fromEntries(NEW49.map(([name, cost]) => [name, { cost, field: "both" as const, roles: [], bonds: [], onField: STR[cost], offField: STR[cost], hp: [0, 30, 60] }])) },
};
const u49 = (uid: number, name: string, stars: 1 | 2 | 3 = 1, items: string[] = []) => ({ uid, name, cost: P49.characters.find((c) => c.name === name)!.cost, stars, items });
function at49(on: ReturnType<typeof u49>[], extra: Partial<RunState> = {}): RunState {
  const s = chooseEnvironment(newRun(P49, "t49", "A0-1", { companion: "Sundove", variant: "sd-gift" }), P49, 0);
  return { ...s, phase: "prep", level: 10, gold: 50, on: [...on.slice(0, 4), ...Array(4).fill(null)].slice(0, 4), off: [...on.slice(4, 10), ...Array(6).fill(null)].slice(0, 6), bench: Array(9).fill(null), bag: [], node: 3, ...extra };
}
/** Fights the current node (a Combat node) `n` times in a row, staying on it. */
const fightN = (s: RunState, n: number) => { let out = s; for (let i = 0; i < n; i++) out = { ...battle({ ...out, phase: "prep" }, P49), phase: "prep" }; return out; };

describe("4.7 items: Meal Components (The Grand Restaurant)", () => {
  it("today's menu serves the first dish at Bond 2 and the second at Bond 3; both stay the same all run", () => {
    const two = settle(at49([u49(1, "Mydei"), u49(2, "Castorice")]), P49);
    const first = two.bag.filter((i) => MEAL_NAMES.includes(i));
    expect(first).toHaveLength(1);
    expect(settle(two, P49).bag.filter((i) => MEAL_NAMES.includes(i))).toEqual(first); // once only
    const three = settle({ ...two, on: [u49(1, "Mydei"), u49(2, "Castorice"), u49(3, "Cyrene"), null] }, P49);
    const both = three.bag.filter((i) => MEAL_NAMES.includes(i));
    expect(both).toHaveLength(2);
    expect(both[0]).toBe(first[0]);
    expect(new Set(both).size).toBe(2);
    // Straight to Bond 3: the same two dishes.
    expect(settle(at49([u49(1, "Mydei"), u49(2, "Castorice"), u49(3, "Cyrene")]), P49).bag.filter((i) => MEAL_NAMES.includes(i))).toEqual(both);
  });

  it("only The Grand Restaurant characters can equip a Meal Component", () => {
    const s = at49([u49(1, "Mydei"), u49(2, "Welt")], { bag: ["Party Combo", "Party Combo"] });
    expect(equip(s, P49, 0, { zone: "on", index: 1 }).on[1]!.items).toEqual([]);
    expect(equip(s, P49, 0, { zone: "on", index: 1 }).note).toMatch(/Grand Restaurant/);
    expect(equip(s, P49, 0, { zone: "on", index: 0 }).on[0]!.items).toEqual(["Party Combo"]);
  });

  it("dishes carry their wiki stats and grow with the Restaurant Star Rating; Bond 4 adds the extra bonus", () => {
    const fx = (rating: number, meal4 = false) => itemEffect(P49, "Butterfly Pea Cake", { place: "on", stars: 1, boss: false, rating, meal4 });
    expect(fx(0).self.on).toBeCloseTo(0.4);
    expect(fx(0).self.off).toBeCloseTo(0.4);
    expect(fx(0).self.dmg).toBeCloseTo(0.2);
    expect(fx(4).self.dmg).toBeCloseTo(0.2 + 0.24);
    expect(fx(4, true).self.dmg).toBeCloseTo(0.2 + 0.24 + 0.6);
    // World-Saving Braised Noodles: On-Field Strength for an on-field wearer, squad DMG from an off-field one; ×cost at Bond 4.
    const noodles = (place: "on" | "off", meal4: boolean) => itemEffect(P49, "World-Saving Braised Noodles", { place, stars: 1, boss: false, rating: 5, meal4, cost: 4 });
    expect(noodles("on", false).self.on).toBeCloseTo(0.5);
    expect(noodles("on", true).self.on).toBeCloseTo(2);
    expect(noodles("off", false).squad.dmg).toBeCloseTo(0.18);
    expect(noodles("off", false).self.lucky).toBeCloseTo(0.15);
    for (const m of MEAL_NAMES) { expect(COMPONENTS[m]).toBeTypeOf("function"); expect(specialItem(m)!.onlyBond).toBe("The Grand Restaurant"); }
  });

  it("the Star Rating is the total stars of the deployed Grand Restaurant characters", () => {
    const team = (stars: 1 | 2 | 3) => at49([u49(1, "Mydei", stars, ["Celebrity SoulGlad"]), u49(2, "Castorice", stars)]);
    const power = (s: RunState) => teamPower(s, P49).per.find((p) => p.name === "Mydei")!.stats.dmg;
    // 20% + 6% × rating: rating 2 → 32%, rating 6 → 56%.
    expect(power(team(3)) - power(team(1))).toBeCloseTo(0.06 * 4);
  });

  it("Maze Roasted Sweet Potato: a bite on entering a node gives 2 XP and 2 squad HP, three times until a Reward node", () => {
    const s0 = { ...at49([u49(1, "Mydei", 1, ["Maze Roasted Sweet Potato"]), u49(2, "Castorice")]), hp: 50, node: 0 };
    const bites = (s: RunState) => s.rule?.potato ?? 0;
    let s = enterNode(s0, P49);
    expect(bites(s)).toBe(1);
    expect(s.hp).toBe(52);
    expect(s.log.some((l) => /Sweet Potato: a bite/.test(l))).toBe(true);
    for (let i = 0; i < 4; i++) s = enterNode({ ...s, phase: "prep", layout: undefined }, P49);
    expect(bites(s)).toBeLessThanOrEqual(3);
  });
});

describe("4.7 items: Silver Wolf LV.999's console and Hacking Components", () => {
  const sw = (stars: 1 | 2 | 3 = 1, items: string[] = []) => u49(1, "Silver Wolf LV.999", stars, items);

  it("the console opens on her first deployment and at 2 and 3 stars", () => {
    const one = settle(at49([sw(1), u49(2, "Welt")]), P49);
    expect(one.bag).toEqual(["Hacking Console Lv. 1"]);
    expect(settle(one, P49).bag).toEqual(["Hacking Console Lv. 1"]);
    const three = settle({ ...one, on: [sw(3), u49(2, "Welt"), null, null] }, P49);
    expect(three.bag).toEqual(["Hacking Console Lv. 1", "Hacking Console Lv. 2", "Hacking Console Lv. 3"]);
    // On the bench she hasn't been deployed yet.
    expect(settle(at49([u49(2, "Welt")], { bench: [sw(1), ...Array(8).fill(null)] }), P49).bag).toEqual([]);
  });

  it("each console offers 3 Hacking Components of its level; only Silver Wolf LV.999 can equip them", () => {
    const s = { ...at49([sw(1), u49(2, "Welt")]), bag: ["Hacking Console Lv. 1", "Hacking Console Lv. 2", "Hacking Console Lv. 3"] };
    for (const l of [1, 2, 3] as const) {
      const opts = boxOptions(s, P49, `Hacking Console Lv. ${l}`);
      expect(opts).toHaveLength(3);
      expect(new Set(opts).size).toBe(3);
      expect(opts.every((o) => HACKING_LEVELS[l].includes(o))).toBe(true);
    }
    expect(HACKING_LEVELS[1]).toHaveLength(4);
    expect(HACKING_LEVELS[2]).toHaveLength(8);
    expect(HACKING_LEVELS[3]).toHaveLength(9);
    const pick = boxOptions(s, P49, "Hacking Console Lv. 1")[0];
    const opened = openBox(s, P49, 0, pick);
    expect(opened.bag[0]).toBe(pick);
    expect(equip(opened, P49, 0, { zone: "on", index: 1 }).note).toMatch(/only be equipped by Silver Wolf LV\.999/);
    expect(equip(opened, P49, 0, { zone: "on", index: 0 }).on[0]!.items).toEqual([pick]);
  });

  it("every Hacking Component has its SPD line; Virus Firewall makes enemies take more DMG", () => {
    expect(itemEffect(P49, "Virus Firewall Lv. 1", { place: "on", stars: 1, boss: false }).self.spd).toBeCloseTo(0.1);
    expect(itemEffect(P49, "Virus Firewall Lv. 1", { place: "on", stars: 1, boss: false }).squad.dmg).toBeCloseTo(0.35);
    expect(itemEffect(P49, "Virus Firewall Lv. 3", { place: "on", stars: 1, boss: false }).squad).toMatchObject({ dmg: 0.5, mit: 0.3 });
    const plain = teamPower(at49([sw(1), u49(2, "Welt")]), P49).power;
    const wall = teamPower(at49([sw(1, ["Virus Firewall Lv. 2"]), u49(2, "Welt")]), P49).power;
    expect(wall).toBeGreaterThan(plain * 1.3);
    const glo = itemEffect(P49, "Administrator Glo⬛!?", { place: "on", stars: 1, boss: false }).self;
    expect(glo).toMatchObject({ on: 0.99, lucky: 0.99, luckyDmg: 0.99, spd: 0.99, dmg: 0.99, mit: 0.99 });
  });

  it("Awesome Shades add DMG Amplification as Hidden MMR passes 180 / 240 / 300", () => {
    const dmg = (name: string, mmr: number) => itemEffect(P49, name, { place: "on", stars: 1, boss: false, mmr }).self.dmg ?? 0;
    expect([100, 180, 240, 300].map((m) => dmg("Awesome Shades Lv. 1", m))).toEqual([0, 0.15, 0.3, 0.3]);
    expect([100, 180, 240, 300].map((m) => dmg("Awesome Shades Lv. 2", m))).toEqual([0, 0.2, 0.4, 0.6]);
    expect([100, 180, 240, 300].map((m) => dmg("Awesome Shades Lv. 3", m))).toEqual([0, 0.25, 0.5, 0.75]);
    expect(itemEffect(P49, "Awesome Shades Lv. 3", { place: "on", stars: 1, boss: false }).self.luckyDmg).toBeCloseTo(0.4);
  });

  it("Stellaron Hunter Cartridge: On-Field Strength per Script Equipment; the + versions add a Bond", () => {
    const on = (name: string, scripts: number) => itemEffect(P49, name, { place: "on", stars: 1, boss: false, scripts }).self.on ?? 0;
    expect(on("Stellaron Hunter Cartridge", 2)).toBeCloseTo(0.24);
    expect(on("Stellaron Hunter Cartridge+", 3)).toBeCloseTo(0.54);
    const bond = (s: RunState, name: string) => placedBondStates(s, P49).find((b) => b.bond.name === name)?.count ?? 0;
    // Welt + Pearl are Stellaron Hunters in the fixture; Silver Wolf joins them with the cartridge.
    const base = at49([sw(1), u49(2, "Welt"), u49(3, "Pearl")]);
    const plus = at49([sw(1, ["Stellaron Hunter Cartridge+"]), u49(2, "Welt"), u49(3, "Pearl")]);
    expect(bond(plus, "Stellaron Hunters")).toBe(bond(base, "Stellaron Hunters") + 1);
    expect(elationCartridge(["Elation Cartridge"])).toBeGreaterThan(1.2);
    expect(elationCartridge(["Elation Cartridge+"])).toBeGreaterThan(elationCartridge(["Elation Cartridge"]));
    expect(elationCartridge([])).toBe(1);
  });

  it("Cracking Chip: Lv. 3 weakens every node by 16%; Lv. 1 marks a later node every 2 battles, twice at most", () => {
    const lv3 = at49([sw(1, ["Cracking Chip Lv. 3"]), u49(2, "Welt")]);
    expect(weakened(lv3)).toBeCloseTo(0.16);
    const hp = (s: RunState) => { const f = buildFight(s, P49, teamPower(s, P49), nodeKind(s), createRng("x")); return { hp: f.input.enemies.reduce((n, e) => n + e.hp, 0), atk: f.input.enemies[0].atk, spd: f.input.enemies[0].spd }; };
    const plain = hp(at49([sw(1), u49(2, "Welt")]));
    const weak = hp(lv3);
    expect(weak.atk / plain.atk).toBeCloseTo(0.84);
    expect(weak.spd / plain.spd).toBeCloseTo(0.84);
    expect(weak.hp).toBeLessThan(plain.hp);
    const s = fightN(at49([sw(1, ["Cracking Chip Lv. 1"]), u49(2, "Welt")]), 8);
    const marks = Object.entries(s.rule ?? {}).filter(([k, v]) => k.startsWith("weak:") && v === 8);
    expect(marks).toHaveLength(2);
    const [p, n] = marks[0][0].slice(5).split("-").map(Number);
    expect(weakened({ ...s, plane: p, node: n })).toBeCloseTo(0.08);
  });

  it("Data Copier: a 1-star copy every 3 battles (Lv. 3: a teammate's duplicate every battle)", () => {
    const count = (s: RunState, name: string) => [...units(s), ...(s.waiting ?? [])].filter((u) => u.name === name).reduce((n, u) => n + 3 ** (u.stars - 1), 0);
    const s0 = at49([sw(1, ["Data Copier Lv. 1"]), u49(2, "Welt")]);
    expect(count(fightN(s0, 2), "Silver Wolf LV.999")).toBe(1);
    expect(count(fightN(s0, 3), "Silver Wolf LV.999")).toBe(2);
    const s3 = fightN(at49([sw(1, ["Data Copier Lv. 3"]), u49(2, "Welt")]), 2);
    expect(count(s3, "Welt")).toBe(3);
  });

  it("Phantasmoon Game Cartridge: a Phantasmoon Games character every 2 battles (3-cost or lower unless +)", () => {
    const s = fightN(at49([sw(1, ["Phantasmoon Game Cartridge"]), u49(2, "Welt")]), 4);
    const joined = s.log.filter((l) => /^Phantasmoon Game Cartridge: /.test(l));
    expect(joined).toHaveLength(2);
    for (const l of joined) { const name = /: (.+) joins/.exec(l)![1]; expect(P49.characters.find((c) => c.name === name)!.cost).toBeLessThanOrEqual(3); }
  });

  it("Trotter Virus turns some non-Boss fights into Trotter fights (the + version more often)", () => {
    const hits = (item: string) => { let n = 0; for (let i = 0; i < 60; i++) { const s = battle({ ...at49([sw(1, [item]), u49(2, "Welt")]), seed: `tv${i}` }, P49); if (s.last?.trotter) n++; } return n; };
    const a = hits("Trotter Virus"), b = hits("Trotter Virus+");
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect(ITEM_ASSUMED.trotterVirusPlus).toBeGreaterThan(ITEM_ASSUMED.trotterVirus);
  });

  it("the GM Console: enemy HP 50–200% for this combat, 9 Gold Coins and 3 Crystal Ores per run, Quick Heal 9", () => {
    const s0 = { ...at49([sw(1, ["Administrator Glo⬛!?"]), u49(2, "Welt")]), hp: 40 };
    expect(gmConsole(at49([sw(1), u49(2, "Welt")]))).toBeNull();
    expect(gmConsole(s0)).toMatchObject({ hp: 100, gold: 9, ores: 3 });
    let s = s0;
    for (let i = 0; i < 12; i++) s = gmAction(s, "gold");
    expect(s.gold).toBe(s0.gold + 9);
    for (let i = 0; i < 5; i++) s = gmAction(s, "ore");
    expect(s.bag.filter((i) => isOre(i))).toHaveLength(3);
    s = gmAction(gmAction(s, "heal"), "heal");
    expect(s.hp).toBe(49);
    for (let i = 0; i < 5; i++) s = gmAction(s, "hp-");
    expect(gmConsole(s)!.hp).toBe(50);
    const total = (x: RunState) => buildFight(x, P49, teamPower(x, P49), nodeKind(x), createRng("x")).input.enemies.reduce((n, e) => n + e.hp, 0);
    expect(total(s) / total(s0)).toBeCloseTo(0.5);
    for (let i = 0; i < 9; i++) s = gmAction(s, "hp+");
    expect(gmConsole(s)!.hp).toBe(200);
  });
});

describe("4.7 items: Coin of Whimsy, Astropolis Privilege Card, Chimera Projector and Trick Snack", () => {
  it("Coin of Whimsy: Cipher gains Charge per enemy defeated, DMG per 10 Charge and gold before a Boss node", () => {
    const s0 = at49([u49(1, "Cipher"), u49(2, "Welt", 3), u49(3, "Kafka", 3)]);
    const after = battle(s0, P49);
    expect(after.rule?.whimsy).toBe(after.last!.timeline!.kills);
    expect(after.rule!.whimsy).toBeGreaterThan(0);
    const dmg = (s: RunState) => teamPower(s, P49).per.find((p) => p.name === "Cipher")!.stats;
    expect(dmg(s0).lucky - dmg(at49([u49(1, "Welt"), u49(2, "Cipher")])).lucky).toBeCloseTo(0);
    expect(dmg({ ...s0, rule: { whimsy: 40 } }).dmg - dmg(s0).dmg).toBeCloseTo(4 * 0.005);
    // Entering the Boss node of the plane: 1 gold per 15 Charge.
    const bossNode = nodeKinds(0, s0).indexOf("Boss");
    const before = { ...s0, node: bossNode - 1, rule: { whimsy: 47 }, phase: "result" as const };
    const entered = advance(before, P49);
    expect(entered.log.some((l) => /Coin of Whimsy: 47 Charge → \+3 gold/.test(l))).toBe(true);
  });

  it("Astropolis Privilege Card: stays in the bag, 1 use, +1 for every 15 Store refreshes", () => {
    const adv = P49.equipment!.advanced[0].name;
    const s0 = { ...at49([u49(1, "Welt", 1, [adv]), u49(2, "Pearl", 1, [adv])]), bag: ["Astropolis Privilege Card"] };
    expect(cardUses(s0)).toBe(1);
    const used = equip(s0, P49, 0, { zone: "on", index: 0 });
    expect(used.on[0]!.items).toEqual([`${adv}: Privilege`]);
    expect(used.bag).toEqual(["Astropolis Privilege Card"]);
    expect(cardUses(used)).toBe(0);
    const blocked = equip(used, P49, 0, { zone: "on", index: 1 });
    expect(blocked.on[1]!.items).toEqual([adv]);
    expect(blocked.note).toMatch(/no uses left/);
    const later = { ...used, stats: { ...used.stats, refreshes: used.stats.refreshes + 15 } };
    expect(cardUses(later)).toBe(1);
    expect(equip(later, P49, 0, { zone: "on", index: 1 }).on[1]!.items).toEqual([`${adv}: Privilege`]);
    // On an item in the bag too.
    const inBag = combineBag({ ...s0, bag: ["Astropolis Privilege Card", adv] }, P49, 0, 1);
    expect(inBag.bag).toEqual(["Astropolis Privilege Card", `${adv}: Privilege`]);
  });

  it("Chimera Projector adds a chimera and Trick Snack raises their stars; both need the Beast Garden", () => {
    const garden = at49([u49(1, "Cipher"), u49(2, "Anaxa"), u49(3, "Hyacine"), u49(4, "Mydei")], { bag: ["Chimera Projector", "Trick Snack", "Trick Snack", "Trick Snack"], node: 4 });
    expect(nodeKind(garden)).toBe("Supply");
    const chimeras = (s: RunState) => teamPower(s, P49).summons.filter((m) => m.name.startsWith("Chimera"));
    const none = at49([u49(1, "Welt")], { bag: ["Chimera Projector"] });
    expect(gardenItem(none, P49, 0).bag).toEqual(["Chimera Projector"]);
    expect(gardenItem(none, P49, 0).note).toMatch(/Beast Garden/);
    const n0 = chimeras(garden).length;
    const more = gardenItem(garden, P49, 0);
    expect(chimeras(more).length).toBe(n0 + 1);
    expect(more.bag).toEqual(["Trick Snack", "Trick Snack", "Trick Snack"]);
    const fed = gardenItem(more, P49, 0);
    expect(chimeras(fed)[0].power).toBeGreaterThan(chimeras(more)[0].power);
    expect(chimeras(fed)[0].note).toMatch(/^2-star/);
    const max = gardenItem(gardenItem(fed, P49, 0), P49, 0);
    expect(max.bag).toEqual(["Trick Snack"]); // 3-star is the limit
    expect(max.note).toMatch(/already 3-star/);
  });
});

describe("Choices the game gives you, Network Ascension and the Surprise Box", () => {
  const advNames = ["Alpha Blade", "Beta Shield", "Gamma Ring", "Delta Core", "Epsilon Coat"];
  const PC: CwPack = { ...P49, equipment: { ...P49.equipment!, advanced: advNames.map((name, i) => ({ name, tags: [], stats: ["DMG Amplification 10%"], effect: "", users: i < 3 ? ["Welt"] : i === 3 ? ["Pearl"] : [], recipe: ["Folding Knife", "Roller Skates"] as [string, string] })) } };
  const strat = (name: string, effect: string) => ({ name, rarity: "Prismatic" as const, effect, planes: [1, 2, 3] });
  const pick = (s: RunState, pack: CwPack, name: string, effect: string) => pickStrategy({ ...s, phase: "strategy", offers: { strategies: [strat(name, effect)] } }, pack, 0);

  it("Good Fortune Token: you choose 1 of the character's recommended advanced equipment", () => {
    const s = at49([u49(1, "Welt"), u49(2, "Pearl"), u49(3, "Natasha")], { bag: ["Good Fortune Token", "Good Fortune Token", "Good Fortune Token"] });
    const used = equip(s, PC, 0, { zone: "on", index: 0 });
    expect(used.bag).toEqual(["Good Fortune Token", "Good Fortune Token"]);
    expect(used.choices).toEqual([{ kind: "token", title: "Good Fortune Token (Welt)", options: ["Alpha Blade", "Beta Shield", "Gamma Ring"] }]);
    const chosen = pickChoice(used, PC, 2);
    expect(chosen.bag).toEqual(["Good Fortune Token", "Good Fortune Token", "Gamma Ring"]);
    expect(chosen.choices).toEqual([]);
    expect(pickChoice(used, PC, 7)).toBe(used); // not an option
    // One recommended item: no choice to make. None: the token stays.
    const one = equip(s, PC, 0, { zone: "on", index: 1 });
    expect(one.bag).toContain("Delta Core");
    expect(one.choices ?? []).toEqual([]);
    expect(equip(s, PC, 0, { zone: "on", index: 2 }).bag).toHaveLength(3);
  });

  it("Exclusive Endorsement: choose 1 of 3 advanced items; its components then arrive as that item", () => {
    const s = pick(at49([u49(1, "Welt")]), PC, "Exclusive Endorsement", "Choose 1 from 3 advanced equipment. In this run, when you obtain its component basic equipment, you will obtain the advanced equipment instead.");
    const c = s.choices![0];
    expect(c.kind).toBe("endorse");
    expect(c.options).toHaveLength(3);
    expect(new Set(c.options).size).toBe(3);
    expect(s.endorsed).toBeUndefined();
    expect(addToBag(s, ["Folding Knife"]).bag).toContain("Folding Knife"); // nothing changes until you choose
    const chosen = pickChoice(s, PC, 1);
    expect(chosen.endorsed).toEqual({ item: c.options[1], parts: ["Folding Knife", "Roller Skates"] });
    expect(addToBag(chosen, ["Folding Knife"]).bag.at(-1)).toBe(c.options[1]);
    expect(effectCoverage(PC, "Exclusive Endorsement", "Choose 1 from 3 advanced equipment. In this run, when you obtain its component basic equipment, you will obtain the advanced equipment instead.").status).toBe("full");
  });

  it("Aha is Amused: you choose Aha's equipment template when Aha descends (or swap the basic pieces Aha still holds)", () => {
    const pe = (uid: number, name: string) => ({ uid, name, cost: PE.characters.find((c) => c.name === name)!.cost, stars: 2 as const, items: [] as string[] });
    const amused = strat("Aha is Amused", 'When the "Elation" Bond is activated, Aha gains 40% DMG Amplification. Replaces Aha\'s equipment template with a 1 out of multiple choices template. Obtain 1 "Basic Weapon Box."');
    const team = { on: [pe(1, "Silver Wolf LV.999"), pe(2, "Aventurine • Waveflair"), pe(3, "Sparkle"), null], off: [pe(4, "Sparxie"), pe(5, "Yao Guang"), null, null, null, null] };
    const s = settle(at47([], { plane: 1, node: 0, ...team, strategies: [amused] }), PE);
    expect(s.aha!.items).toEqual([]);
    const c = s.choices!.find((x) => x.kind === "aha")!;
    expect(c.options.length).toBeGreaterThan(0);
    expect(c.options.length).toBeLessThanOrEqual(3);
    for (const o of c.options) expect(o.split(" + ")).toHaveLength(3);
    const chosen = pickChoice({ ...s, choices: [c] }, PE, 0);
    expect(chosen.aha!.items).toEqual(c.options[0].split(" + "));
    // Picked after Aha arrived: the new template replaces the basic pieces, advanced equipment stays.
    const late = pick({ ...settle(at47([], { plane: 1, node: 0, ...team }), PE), aha: { items: ["Firestorm Surge", "Roller Skates", "Folding Knife"] } }, PE, amused.name, amused.effect);
    const lc = late.choices!.find((x) => x.kind === "aha")!;
    for (const o of lc.options) expect(o.split(" + ")).toHaveLength(2);
    const swapped = pickChoice({ ...late, choices: [lc] }, PE, 0);
    expect(swapped.aha!.items).toEqual(["Firestorm Surge", ...lc.options[0].split(" + ")]);
  });

  it("Network Ascension: a reward when enough Faction/School Bonds are active in a battle; the target then rises", () => {
    const na = strat("Network Ascension", "Obtain 1 random Emblem(s). After activating 2 non-independent Bonds in a single battle, obtain a reward. Thereafter, every time the objective is achieved, the number of activated Bonds required to claim the next reward increases, and the rewards become more bountiful.");
    const two = at49([u49(1, "Welt", 3), u49(2, "Pearl", 3), u49(3, "Natasha", 3), u49(4, "Luocha", 3)], { strategies: [na] });
    expect(teamPower(two, P49).bonds.filter((b) => b.bond.category !== "Unique")).toHaveLength(2);
    const first = battle(two, P49);
    expect(first.rule?.netAsc).toBe(1);
    expect(first.log.some((l) => /Network Ascension: 2 Bonds active \(needed 2\) → \+4 gold/.test(l))).toBe(true);
    const again = battle({ ...first, phase: "prep" }, P49);
    expect(again.rule?.netAsc).toBe(1); // now 3 Bonds are needed
    const one = battle(at49([u49(1, "Welt", 3), u49(2, "Pearl", 3)], { strategies: [na] }), P49);
    expect(one.rule?.netAsc ?? 0).toBe(0);
    const cov = effectCoverage(P49, na.name, na.effect);
    expect(cov.missing).toEqual([]);
  });

  it("Gift of Destiny: the Surprise Box opens after 12 nodes, one sooner for every fight won", () => {
    const text = 'Immediately receives a "Surprise Box." The present opens after 12 Node(s). After a perfect victory in combat, additionally reduces the countdown by 1.';
    const [s0] = applyEffect(at49([u49(1, "Kafka", 3), u49(2, "Welt", 3)]), P49, text, createRng("g"), "Gift of Destiny");
    expect(s0.bag).toEqual(["Surprise Box"]);
    expect(s0.rule?.surprise).toBe(12);
    expect(equip(s0, P49, 0, { zone: "on", index: 0 }).note).toMatch(/opens by itself in 12/);
    const entered = enterNode({ ...s0, node: 4 }, P49);
    expect(entered.rule?.surprise).toBe(11);
    const won = battle(s0, P49);
    expect(won.last!.won).toBe(true);
    expect(won.rule?.surprise).toBe(11);
    // The last tick opens it.
    const opened = battle({ ...s0, rule: { ...s0.rule, surprise: 1 } }, P49);
    expect(opened.bag).not.toContain("Surprise Box");
    expect(opened.bag).toEqual(expect.arrayContaining(["Prismatic Crystal Ore", "Gold Crystal Ore", "Privilege Weapon Box"]));
    expect(opened.log.some((l) => /the Surprise Box opens: \+30 gold/.test(l))).toBe(true);
  });
});

describe("Bug sweep (1.13.1): fixes found by checking every character, item, plan, Plot Armor option and affix", () => {

  it("a plan's item isn't lost when a named rule handles its second sentence (the wiki writes 'X.\" The…')", () => {
    const blessing = 'Obtains 1 "Folding Knife." The ally squad gains 30% On-Field Strength and 5% DMG Amplification.';
    const [s, applied] = applyEffect(at49([u49(1, "Welt")]), P49, blessing, createRng("b"), "Folding Knife Blessing");
    expect(s.bag).toEqual(["Folding Knife"]);
    expect(applied.join(" | ")).toMatch(/\+30% On-Field Strength/);
    const [rv] = applyEffect(at49([u49(1, "Welt")]), P49, 'Gains 2 "Intern Projector." The first time you simultaneously have 2 3-star 1-cost characters, gains 1 "Perfect Projector(s)."', createRng("r"), "Rookie Veterans");
    expect(rv.bag).toEqual(["Intern Projector", "Intern Projector"]);
    const [gft] = applyEffect(at49([u49(1, "Welt")]), P49, 'Obtains 1 "Good Fortune Token." Each time after entering 4 Node(s), obtains 1 "Good Fortune Token."', createRng("g"), "Good Fortune Token: Prismatic");
    expect(gft.bag).toEqual(["Good Fortune Token"]);
    // An item the wiki hasn't named is reported, never invented.
    const idp = effectCoverage(P49, "Intern Development Plan", 'Obtain 1 "Unknown." After entering 4 new node(s), obtain another 2 "Unknown." On/Off-Field Strength of ally 1-Cost characters increase by 8%.');
    // Corrected in stage 2: the unnamed item is the Intern Projector (ASSUMED name), so nothing of the plan is missing.
    expect(idp.status).toBe("full");
    expect(idp.missing).toEqual([]);
    expect(idp.applied).toContain("Intern Projector (ASSUMED name for the item the text leaves unnamed)");
    // Unrelated unnamed items are still reported, never invented.
    const other = effectCoverage(P49, "Some Other Plan", 'Obtain 1 "Unknown."');
    expect([other.status, other.missing]).toEqual(["none", ["an item the wiki hasn't named"]]);
  });

  it("moving a character to a slot that doesn't exist does nothing (rows keep 4 / 6 / 9 slots)", () => {
    const s = at49([u49(1, "Welt"), u49(2, "Pearl")]);
    for (const to of [{ zone: "on" as const, index: 4 }, { zone: "off" as const, index: 6 }, { zone: "bench" as const, index: 99 }, { zone: "on" as const, index: -1 }]) {
      const moved = moveUnit(s, { zone: "on", index: 0 }, to);
      expect(moved).toBe(s);
    }
    expect(moveUnit(s, { zone: "on", index: 0 }, { zone: "on", index: 3 }).on.map((u) => u?.name ?? null)).toEqual([null, "Pearl", null, "Welt"]);
  });

  it("a character listed On/Off Field with no Off-Field Strength is On-Field only (Dan Heng • Imbibitor Lunae)", () => {
    expect(fieldOf({ field: "both", onField: [200, 320, 2000], offField: [0, 0, 0] })).toBe("on");
    expect(fieldOf({ field: "both", onField: [0, 0, 0], offField: [150, 240, 330] })).toBe("off");
    expect(fieldOf({ field: "both", onField: [100, 160, 220], offField: [150, 240, 330] })).toBe("both");
    expect(fieldOf({ field: "off", onField: [100, 160, 220], offField: [150, 240, 330] })).toBe("off");
    expect(fieldOf(undefined)).toBeUndefined();
  });

  it("Aeon ★ Aha joins at the infobox's 4-cost (the roster lists the final 7-cost) and ascends from there", () => {
    const PA4: CwPack = { ...P49, info: { ...P49.info, "Aeon ★ Aha": { ...P49.info!["Aeon ★ Aha"], cost: 4 } } };
    expect(PA4.characters.find((c) => c.name === "Aeon ★ Aha")!.cost).toBe(7);
    const [s] = applyEffect({ ...at49([u49(1, "Welt")]), level: 3 }, PA4, 'Obtains 1 "Aeon ★ Aha."', createRng("a"), "Test");
    const aha = units(s).find((u) => u.name === "Aeon ★ Aha")!;
    expect(aha.cost).toBe(4);
    expect(units(settle({ ...s, level: 5 }, PA4)).find((u) => u.name === "Aeon ★ Aha")!.cost).toBe(5);
  });

  it("Plot Twist merges when it makes a third copy, and the Plot Armor follows the merged character", () => {
    const base = at47(["Feixiao"], { node: 8, bench: [u47(601, "Feixiao", 2), u47(602, "Feixiao", 2), ...Array(7).fill(null)] });
    let s = chooseProtagonist({ ...base, phase: "plotArmor", plotArmor: { ...plotOf(base), current: { stage: "protagonist", plane: 0, options: [], refreshes: 0 } } }, P47, 500);
    s = { ...s, plotArmor: { ...s.plotArmor!, current: { ...s.plotArmor!.current!, options: ["twist", "pay"] } } };
    const done = choosePlotArmor(s, P47, 0);
    const all = units(done).filter((u) => u.name === "Feixiao");
    expect(all).toHaveLength(1);
    expect(all[0].stars).toBe(3);
    expect(plotOf(done).holders.filter((h) => !h.disabled).map((h) => h.uid)).toEqual([all[0].uid]);
  });

  it("Dan Heng • Permansor Terrae joins even though the wiki's character list and pages don't include him", () => {
    // The real wiki data: no list entry and no page for Permansor Terrae; his numbers are on Imbibitor Lunae's page.
    const real: CwPack = { ...P48, characters: P48.characters.filter((c) => c.name !== "Dan Heng • Permansor Terrae"), info: Object.fromEntries(Object.entries(P48.info!).filter(([n]) => n !== "Dan Heng • Permansor Terrae")) };
    const s = { ...at47(["Dan Heng • Imbibitor Lunae", "Welt"]), on: [{ uid: 1, name: "Dan Heng • Imbibitor Lunae", cost: 5, stars: 2 as const, items: [] }, null, null, null], off: Array(6).fill(null) };
    const tp = teamPower(s, real);
    const pt = tp.summons.find((m) => m.name === "Dan Heng • Permansor Terrae")!;
    expect(pt.character).toMatchObject({ name: "Dan Heng • Permansor Terrae", cost: 5, stars: 2, place: "off" });
    // Off-Field Strength = Imbibitor Lunae's On-Field Strength at the same star (wiki: 200 / 320 / 2000 for both).
    expect(pt.power).toBe(320);
    expect(pt.fighter?.ownStrength).toBe(real.info!["Dan Heng • Imbibitor Lunae"].onField[1]);
    expect(infoOf(real, "Dan Heng • Permansor Terrae")).toMatchObject({ field: "off", onField: [100, 160, 200] });
    expect(infoOf(real, "Nobody")).toBeUndefined();
  });

  it("a rank row that dips below the row before it (a slip in the wiki's table) is smoothed between its neighbours", () => {
    const row = (id: string, difficulty: number, p: [number, number, number][]) => ({ id, rank: "A6 Test", difficulty, effects: [], planes: p.map(([atk, hp, spd]) => ({ atk, hp, spd })) });
    // The 4.7 table: A6-7 and A6-8 list Plane 2 and 3 below A6-6's values; A3-3 has "SPD 4" for 14.
    const table = [
      row("A6-6", 48, [[48, 557, 38], [53, 766, 48], [58, 1040, 58]]),
      row("A6-7", 49, [[49, 583, 39], [50, 657, 45], [54, 879, 54]]),
      row("A6-8", 50, [[50, 611, 40], [55, 657, 50], [60, 879, 60]]),
      row("A6-9", 51, [[51, 639, 41], [56, 891, 51], [61, 1227, 61]]),
    ];
    for (const plane of [0, 1, 2]) for (const k of ["atk", "hp", "spd"] as const) {
      const v = [48, 49, 50, 51].map((lv) => enemyBoost(table, lv, plane)[k]);
      for (let i = 1; i < v.length; i++) expect(v[i]).toBeGreaterThanOrEqual(v[i - 1]);
    }
    expect(enemyBoost(table, 49, 1)).toMatchObject({ atk: 54, spd: 49 });
    expect(enemyBoost(table, 49, 1).hp).toBeGreaterThan(766);
    expect(enemyBoost(table, 49, 1).hp).toBeLessThan(891);
    // Correct rows are returned as written.
    expect(enemyBoost(table, 49, 0)).toMatchObject({ atk: 49, hp: 583, spd: 39 });
    expect(enemyBoost(table, 51, 2)).toMatchObject({ atk: 61, hp: 1227, spd: 61 });
  });

  it("the companion collection returns the same object when a run adds nothing (it used to loop: re-render, save, repeat)", () => {
    const run = { ...at47(["Welt"]), escapade: { companion: "Sundove", variant: "sd-gift", revealed: true, history: [], done: [] }, plotArmor: { ...plotOf(at47(["Welt"])), holders: [{ uid: 500, name: "Welt", option: "lead", source: "protagonist" as const, plane: 0 }] } } as RunState;
    const empty = { companions: {}, variants: {}, plotArmor: {}, protagonists: {} };
    const once = mergeCollection(empty, run);
    expect(once).not.toBe(empty);
    expect(Object.keys(once.companions)).toEqual(["Sundove"]);
    expect(Object.keys(once.plotArmor)).toEqual(["lead"]);
    // The same run again changes nothing, and says so by identity.
    expect(mergeCollection(once, run)).toBe(once);
    expect(mergeCollection(empty, { ...run, escapade: { ...run.escapade!, revealed: false }, plotArmor: undefined } as RunState)).toBe(empty);
  });

  it("the Trailblaze Store's Projectors have pictures (they share the plain Projectors')", () => {
    expect(cwIcon("item", "Trailblaze: Staff Projector")).toBe(cwIcon("item", "Staff Projector"));
    expect(cwIcon("item", "Trailblaze: Perfect Projector")).toBe(cwIcon("item", "Perfect Projector"));
    expect(cwIcon("item", "Staff Projector")).toBeTruthy();
  });
});

describe("Battle core 2: moves with the wiki's own numbers (moves.ts)", () => {
  const hitsOf = (text: string, stars = 1) => readHits(text, stars).flatMap((r) => r.hits.map((h) => [h.raw, h.target, h.count, h.stat]));

  it("reads every damage instance of a sentence: multiplier by star, who it hits, how many times, which stat", () => {
    const jade = 'Deals Quantum DMG equal to 320%/400%/3,200% of Jade\'s ATK to one designated enemy, and Quantum DMG equal to 160%/200%/1,600% of Jade\'s ATK to its adjacent targets.';
    expect(hitsOf(jade, 1)).toEqual([[3.2, "one", 1, "ATK"], [1.6, "adjacent", 1, "ATK"]]);
    expect(hitsOf(jade, 3)).toEqual([[32, "one", 1, "ATK"], [16, "adjacent", 1, "ATK"]]);
    const welt = 'Deals Imaginary DMG equal to 72%/90%/129%/201% of Welt\'s ATK to all enemies, and additionally deals 4 instances of DMG, with each instance dealing Imaginary DMG equal to 72%/90%/129%/201% of Welt\'s ATK to one random enemy.';
    expect(hitsOf(welt, 2)).toEqual([[0.9, "all", 1, "ATK"], [0.9, "random", 4, "ATK"]]);
    expect(hitsOf('Deals Fire DMG equal to 160%/200%/288% of The Dahlia\'s ATK to one enemy and their adjacent targets.')).toEqual([[1.6, "one", 1, "ATK"], [1.6, "adjacent", 1, "ATK"]]);
    expect(hitsOf('Then, deals Fire DMG equal to 300%/375%/540% of The Dahlia\'s ATK, which is distributed evenly across all enemies.')).toEqual([[3, "split", 1, "ATK"]]);
    // Max HP and DEF scalings are converted to ATK multiples (MOVES_ASSUMED.statRatio).
    const blade = readHits("Deals Wind DMG equal to 170%/212%/306% of his Max HP to one designated enemy.", 1)[0].hits[0];
    expect(blade).toMatchObject({ raw: 1.7, stat: "HP", target: "one" });
    expect(blade.mult).toBeCloseTo(1.7 * MOVES_ASSUMED.statRatio.HP);
    // A shield isn't a hit.
    expect(hitsOf('Provides a "Fortified Wager" shield that blocks DMG equal to 36.0%/54.0%/72.0% of Aventurine\'s DEF plus 480 to all on-field allies.')).toEqual([]);
    expect(hitsTotal([{ mult: 2, target: "all", count: 1, stat: "ATK", raw: 2 }, { mult: 1, target: "adjacent", count: 1, stat: "ATK", raw: 1 }], 3)).toBe(8);
    expect(describeHits([{ mult: 0.9, target: "random", count: 4, stat: "ATK", raw: 0.9 }])).toBe("4 × 90% to a random enemy");
  });

  it("builds a move set from an ability table: Skill each turn, Ultimate, Follow-Up ATK with its limit, a one-time entry", () => {
    const info = kitInfo([
      ["Caressing Moonlight", "Skill (Change)", "Deals Lightning DMG equal to 160%/200%/1,600% of Kafka's ATK to one designated enemy and Lightning DMG equal to 60%/75%/600% of Kafka's ATK to adjacent targets."],
      ["Twilight Trill", "Ultimate (Change)", "Deals Lightning DMG equal to 80%/100%/800% of Kafka's ATK to all enemies."],
      ["Gentle but Cruel", "Talent (Change)", "After Kafka's teammate uses an attack on an enemy target, Kafka immediately launches Follow-Up ATK and deals Lightning DMG equal to 300%/375%/3,000% of Kafka's ATK to the all enemies. This effect can trigger up to 2 time(s), 1 of which can be regained at the end of Kafka's turn."],
      ["Dominance", "Talent (New)", "When entering combat, Kafka Mind Controls 1 enemy target, lasting for 2 turn(s). Their action is replaced by an attack, dealing Lightning DoT equal to 800%/1,000%/8,000% of Kafka's ATK."],
    ]) as never;
    const m = moveSet(info, 1, "on");
    expect(hasNumbers(m)).toBe(true);
    expect(m.turn!.map((h) => [h.raw, h.target])).toEqual([[1.6, "one"], [0.6, "adjacent"]]);
    expect(m.ult!.map((h) => [h.raw, h.target])).toEqual([[0.8, "all"]]);
    expect(m.followUp).toMatchObject({ every: 1, cap: 1, ownTurn: false });
    expect(m.followUp!.hits[0]).toMatchObject({ raw: 3, target: "all" });
    expect(m.entry!.map((h) => [h.raw, h.count])).toEqual([[8, 2]]); // the DoT ticks for its 2 turns, once per fight
    expect(moveSet(info, 3, "on").turn![0].raw).toBe(16);
    expect(hasNumbers(moveSet(kitInfo([["Prayer", "Skill (Change)", "Restores HP for all on-field allies."]]) as never, 1, "on"))).toBe(false);
    const off = moveSet(kitInfo([["Edge", "Skill (Change)", "Use during action. Welt acts at 160%/200%/240% SPD. Skill regenerates 30 Energy. Deals Imaginary DMG equal to 100%/125%/180% of Welt's ATK to all enemies."]], "off", "Off Field") as never, 2, "off");
    expect(off).toMatchObject({ spdMult: 2, energy: 30 });
  });

  it("the engine plays the hits as written: all enemies in full, neighbours, a shared hit, repeated random hits", () => {
    const three = () => [0, 1, 2].map((k) => fe(`E${k}`, 1e6));
    const play = (hits: object[], enemies = three()) => simulateFight({ allies: [fa("K", 100, 0, { profile: { moves: { turn: hits as never } } })], enemies, limit: 100, reviveCost: 15, boss: false, flat: true }, createRng("m"));
    const dmg = (out: ReturnType<typeof play>) => [0, 1, 2].map((k) => Math.round(out.events.filter((e) => e.kind === "hit" && e.to === `e${k}`).reduce((n, e) => n + (e.amount ?? 0), 0)));
    // One action in 100 Action Value at base SPD.
    expect(dmg(play([{ mult: 2, target: "all", count: 1 }]))).toEqual([200, 200, 200]);
    expect(dmg(play([{ mult: 3, target: "split", count: 1 }]))).toEqual([100, 100, 100]);
    const adj = dmg(play([{ mult: 2, target: "one", count: 1 }, { mult: 1, target: "adjacent", count: 1 }]));
    expect([...adj].sort((a, b) => a - b)).toEqual([0, 100, 200]); // the first enemy has one neighbour
    const rnd = dmg(play([{ mult: 0.5, target: "random", count: 6 }]));
    expect(rnd.reduce((a, b) => a + b, 0)).toBe(300);
    // "Acts at 200% SPD": twice the actions.
    const fast = simulateFight({ allies: [fa("K", 100, 0, { profile: { spdMult: 2, moves: { turn: [{ mult: 1, target: "one", count: 1 }] as never } } })], enemies: [fe("E", 1e6)], limit: 100, reviveCost: 15, boss: false, flat: true }, createRng("m"));
    expect(fast.dealt[0]).toBe(200);
  });

  it("a Follow-Up ATK with a limit fires at most that often between the character's own turns; an entry move happens once", () => {
    const ally = (name: string, profile?: object, spd = 0) => fa(name, 100, spd, { profile: profile as never });
    const fu = { moves: { turn: [{ mult: 1, target: "one", count: 1 }], followUp: { hits: [{ mult: 5, target: "one", count: 1 }], every: 1, ownTurn: false, cap: 1 } } };
    const out = simulateFight({ allies: [ally("Kafka", fu), ally("A", undefined, 1), ally("B", undefined, 1)], enemies: [fe("E", 1e9)], limit: 300, reviveCost: 15, boss: false, flat: true }, createRng("f"));
    const followUps = out.events.filter((e) => e.kind === "hit" && e.from === "a0" && e.amount === 500).length;
    const ownTurns = out.turns!.filter((t) => t.id === "a0").length;
    expect(followUps).toBeGreaterThan(0);
    expect(followUps).toBeLessThanOrEqual(ownTurns + 1);
    const uncapped = simulateFight({ allies: [ally("Kafka", { moves: { ...fu.moves, followUp: { ...fu.moves.followUp, cap: undefined } } }), ally("A", undefined, 1), ally("B", undefined, 1)], enemies: [fe("E", 1e9)], limit: 300, reviveCost: 15, boss: false, flat: true }, createRng("f"));
    expect(uncapped.events.filter((e) => e.kind === "hit" && e.from === "a0" && e.amount === 500).length).toBeGreaterThan(followUps);
    const entry = simulateFight({ allies: [ally("K", { moves: { entry: [{ mult: 8, target: "one", count: 2 }] } })], enemies: [fe("E", 1e9)], limit: 300, reviveCost: 15, boss: false, flat: true }, createRng("e"));
    expect(entry.events.filter((e) => e.kind === "hit" && e.amount === 800)).toHaveLength(2);
    expect(entry.events.find((e) => e.amount === 800)!.t).toBe(0);
  });

  it("kit size: measured against the typical kit, limited to a range, growing with the wiki's star numbers", () => {
    const row = (name: string, a: string) => kitInfo([[name, "Skill (Change)", a]]);
    const pack = {
      characters: [{ name: "Mid", cost: 2 }, { name: "Big", cost: 2 }, { name: "Small", cost: 2 }, { name: "Huge", cost: 2 }, { name: "Plain", cost: 2 }],
      info: {
        Mid: row("S", "Deals DMG equal to 200%/250%/360% of Mid's ATK to one designated enemy."),
        Big: row("S", "Deals DMG equal to 400%/500%/720% of Big's ATK to one designated enemy."),
        Small: row("S", "Deals DMG equal to 100%/125%/180% of Small's ATK to one designated enemy."),
        Huge: row("S", "Deals DMG equal to 9,000%/9,000%/9,000% of Huge's ATK to one designated enemy."),
        Plain: kitInfo([["P", "Skill (Change)", "Restores HP for all on-field allies."]]),
      },
    } as never;
    const k = (name: string, stars = 1) => kitScale(pack, name, stars, "on", 2);
    expect(typicalMoves(pack).turn[0]).toBe(3); // the median of 1, 2, 4 and 90
    expect(k("Mid").wiki).toBe(true);
    expect(k("Big").rel / k("Mid").rel).toBeCloseTo(2, 1);
    expect(k("Small").rel).toBeLessThan(k("Mid").rel);
    expect(k("Huge").relRaw).toBeGreaterThan(MOVES_ASSUMED.kitRange[1]);
    expect(k("Huge").rel).toBe(MOVES_ASSUMED.kitRange[1]);
    expect(k("Mid", 3).growth).toBeCloseTo(1.8, 1);
    expect(k("Mid", 3).scale).toBeCloseTo(k("Mid").rel * k("Mid", 3).growth);
    // No numbers on the page: the typical kit, growing like the kits of the same cost. A kit never grows less than that.
    expect(k("Plain")).toMatchObject({ wiki: false, rel: 1 });
    expect(k("Plain", 3).growth).toBeCloseTo(1.8, 1);
    expect(k("Huge", 3).growth).toBeCloseTo(1.8, 1);
    // A part the page doesn't list uses the typical move.
    const p = profileFor({ ...(pack as object), characters: [...(pack as { characters: object[] }).characters, { name: "UltOnly", cost: 2 }], info: { ...(pack as { info: object }).info, UltOnly: { ...(kitInfo([["U", "Ultimate (Change)", "Deals DMG equal to 500%/625%/900% of ATK to all enemies."]]) as object), summaries: [{ name: "U", types: ["Ultimate"], desc: "", energy: 100 }] } } } as never, "UltOnly", 1, "on", 2);
    expect(p.moves!.assumed).toEqual(["turn"]);
    expect(p.moves!.ult![0]).toMatchObject({ raw: 5, target: "all" });
    expect(profileSummary(p).join(" | ")).toMatch(/a typical attack .*isn't on the wiki page/);
  });

  it("in a run, a higher star hits harder than Strength alone (the kit's numbers grow too)", () => {
    const s1 = at49([u49(1, "Kafka", 1), u49(2, "Welt", 1)]), s3 = at49([u49(1, "Kafka", 3), u49(2, "Welt", 1)]);
    const hit = (s: RunState) => buildFight(s, P49, teamPower(s, P49), nodeKind(s), createRng("x")).input.allies[0].hit;
    // Kafka's On-Field Strength in the fixture is 200 / 320 / 2000: ×10 at 3 stars, and the kit grows ×1.8 on top.
    expect(hit(s3) / hit(s1)).toBeCloseTo((STR[5][2] / STR[5][0]) * MOVES_ASSUMED.defaultGrowth[2], 1);
  });
});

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

describe("Imploding Singularity with the wiki's numbers", () => {
  const esc = (singularity: number) => ({ companion: "Mr. Yang", variant: "my-singularity", revealed: true, history: [], done: [], singularity });
  const withBonus = (n: number): RunState => ({ ...newRun(PACK, "sing", "A0-1"), escapade: esc(n) });

  it("starts at 10% on six stats; +2% after a win, −5% after a loss, never below 0%", () => {
    expect(SINGULARITY).toMatchObject({ base: 10, perfect: 2, fail: 5 });
    expect(SINGULARITY.stats).toHaveLength(6);
    expect(afterFight(withBonus(10), true).escapade!.singularity).toBe(12);
    expect(afterFight(withBonus(10), false).escapade!.singularity).toBe(5);
    expect(afterFight(withBonus(3), false).escapade!.singularity).toBe(0);
    const noItem = newRun(PACK, "sing", "A0-1");
    expect(afterFight(noItem, true)).toBe(noItem);
  });

  it("gives its wearer every stat at the current size", () => {
    const u = { uid: 1, name: "Kafka", cost: 5, stars: 1 as const, items: ["Imploding Singularity"] };
    const at = (n: number) => unitItems(u, "on", PACK, { singularity: n }).self;
    for (const k of ["on", "off", "lucky", "luckyDmg", "spd", "dmg"] as const) {
      expect(at(10)[k], k).toBeCloseTo(0.1);
      expect(at(16)[k], k).toBeCloseTo(0.16);
      expect(at(0)[k], k).toBe(0);
    }
    expect(unitPower(u, "on", PACK, { singularity: 20 })).toBeGreaterThan(unitPower(u, "on", PACK, { singularity: 10 }));
    expect(unitPower(u, "on", PACK, { singularity: 10 })).toBeGreaterThan(unitPower({ ...u, items: [] }, "on", PACK));
  });
});

describe("Data check: the downloaded pack read into a catalogue and cross-checked (catalog.ts)", () => {
  it("cuts off a template option the wiki glued to a name", () => {
    expect(cardNames("{{Card List|Welt,Clara,Yunlitype=Currency Wars Character|cw_season=X}}")).toEqual(["Welt", "Clara", "Yunli"]);
    expect(cardNames("{{Card List|Welt, Topaz & Numby|type=Currency Wars Character}}")).toEqual(["Welt", "Topaz & Numby"]);
  });

  it("records what every plan does, with the same parser a run uses", () => {
    const c = catalogOf(PACK);
    const plans = [...PACK.environments!.map((e) => planKey(e.name)), ...PACK.strategies!.map((s) => planKey(s.name, s.rarity))];
    expect(plans.length).toBeGreaterThan(0);
    for (const k of plans) expect(c.plans.get(k), k).toBeDefined();
    expect(c.counts.full + c.counts.partly + c.counts.none).toBe(plans.length);
    for (const s of PACK.strategies!) expect(c.plans.get(planKey(s.name, s.rarity))).toEqual(effectCoverage(PACK, s.name, s.effect));
    // Every plan that isn't fully simulated is listed with the reason.
    expect(c.notes.filter((n) => n.area === "Investments" && /simulated/.test(n.text)).length).toBe(c.counts.partly + c.counts.none);
    expect(catalogOf(PACK)).toBe(c); // read once per pack
  });

  it("counts characters, pages, recipes, Bonds and rank steps", () => {
    const n = catalogOf(PACK).counts;
    expect(n.characters).toBe(PACK.characters.length);
    expect(n.withPage).toBe(Object.keys(PACK.info!).length);
    expect(n.bonds).toBe(2);
    expect(n.bondLevels).toBe(3);
    expect(n.ranks).toBe(PACK.difficulty!.length);
    expect(n.recipes).toBe(PACK.equipment!.advanced.length + 1); // every advanced recipe, plus the one Emblem that has one
    expect(catalogOf(PACK).notes.filter((x) => x.level === "problem")).toEqual([]);
  });

  it("flags data that would misbehave in a run", () => {
    const eq = PACK.equipment!;
    const broken: CwPack = {
      ...PACK,
      characters: [...PACK.characters, { name: "Nobody", cost: 3 }],
      bonds: [...PACK.bonds, { name: "Empty", category: "School", members: ["Ghost"], summary: "", levels: [] }],
      equipment: {
        ...eq,
        advanced: [...eq.advanced, { name: "Mystery Blade", tags: [], stats: [], effect: "", users: ["Stranger"], recipe: ["Folding Knife", "No Such Part"] }],
        emblems: [...eq.emblems!, { name: "Lost Emblem", bond: "Atlantis", stats: [], effect: "", users: [], recipe: null }],
      },
      difficulty: [],
    };
    const notes = catalogOf(broken).notes;
    const has = (level: string, re: RegExp) => notes.some((n) => n.level === level && re.test(n.text));
    expect(has("problem", /Mystery Blade has no usable recipe/)).toBe(true);
    expect(has("problem", /Mystery Blade has no stats and no effect/)).toBe(true);
    expect(has("problem", /Lost Emblem grants the Bond "Atlantis"/)).toBe(true);
    expect(has("problem", /Empty has no levels/)).toBe(true);
    expect(has("problem", /No rank table/)).toBe(true);
    // Defect 7: an older pack has no evidence that the wiki page was missing.
    expect(has("note", /Nobody .*Download history unknown.*ASSUMED fallback Strengths/)).toBe(true);
    expect(has("note", /Empty lists "Ghost"/)).toBe(true);
    expect(has("note", /recommended for "Stranger"/)).toBe(true);
  });

  it("knows the wiki's short names, and flags a grant of something that doesn't exist", () => {
    const withPlans = (effect: string): CwPack => ({ ...PACK, characters: [...PACK.characters, { name: "Firefly", cost: 4 }], environments: [], strategies: [{ name: "Test Plan", rarity: "Gold", effect, planes: [1] }] });
    const ok = catalogOf(withPlans('Obtains 1 "SAM."'));
    expect(ok.plans.get(planKey("Test Plan", "Gold"))!.applied.join(" ")).toMatch(/Firefly/);
    expect(ok.notes.filter((n) => n.area === "Investments")).toEqual([]);
    const bad = catalogOf(withPlans('Obtains 1 "Sword of Nowhere."'));
    expect(bad.notes.some((n) => n.area === "Investments" && /Test Plan/.test(n.text))).toBe(true);
  });

  it("pictures leave nothing behind in a text, and leftover markup is flagged", () => {
    expect(cleanWikitext('Start with "Counter" character.<br />[[File:Equipment Roller Skates.png|80px]]')).toBe('Start with "Counter" character.');
    const dirty: CwPack = { ...PACK, environments: [{ name: "Old Funds", effect: 'Start with "Heal" character and basic equipment.\n80px' }], strategies: [] };
    expect(catalogOf(dirty).notes.some((n) => n.level === "problem" && /Old Funds has leftover wiki markup/.test(n.text))).toBe(true);
  });

  it("Index Funds give one of the characters the wiki lists and the equipment it pictures", () => {
    const row = `==List of Investment Environments==
{| class="wikitable"
! Name !! Effect
|-
|{{Icon/Dark|X.png|50}}<br />Heal Index Funds
|Start with "Heal" character and basic equipment. Increased drop rate of "Heal" characters.<br />{{Card List|Luocha, Huohuo|type=Currency Wars Character|cw_season=Test}}[[File:Equipment Folding Knife.png|80px]]
|}`;
    const [env] = parseEnvironments(row);
    expect(env).toEqual({ name: "Heal Index Funds", effect: 'Start with "Heal" character and basic equipment. Increased drop rate of "Heal" characters.', cards: ["Luocha", "Huohuo"], items: ["Folding Knife"] });
    const base: RunState = { ...newRun(PACK, "funds", "A0-1"), bag: [], bench: Array(9).fill(null), on: Array(4).fill(null), off: Array(6).fill(null) };
    for (const seed of ["a", "b", "c", "d", "e", "f"]) {
      const [s] = applyEffect({ ...base, environment: env }, PACK, env.effect, createRng(seed), env.name);
      const got = [...s.on, ...s.off, ...s.bench].filter(Boolean).map((u) => u!.name);
      expect(got).toHaveLength(1);
      expect(["Luocha", "Huohuo"]).toContain(got[0]); // never Natasha, the third "Heal" member
      expect(s.bag).toEqual(["Folding Knife"]);
    }
    // Data without the list (an older download) still gives a member of the Bond and a random basic piece.
    const plain = { name: env.name, effect: env.effect };
    const [s] = applyEffect({ ...base, environment: plain }, PACK, plain.effect, createRng("a"), plain.name);
    expect(s.bag).toHaveLength(1);
    // A listed character or pictured item the data doesn't have is reported.
    const odd = catalogOf({ ...PACK, environments: [{ ...env, cards: ["Nobody"], items: ["Sword of Nowhere"] }], strategies: [] }).notes;
    expect(odd.some((n) => n.level === "problem" && /pictures "Sword of Nowhere"/.test(n.text))).toBe(true);
    expect(odd.some((n) => /lists "Nobody"/.test(n.text))).toBe(true);
  });

  it("downloads every character page: long answers in parts, and pages that point to another page", async () => {
    const box = (cost: number) => `{{Currency Wars Character Infobox\n|cost = ${cost}\n|field = On Field\n}}\n{{Currency Wars Character Details\n|on_field1 = 100\n|on_field2 = 160\n|on_field3 = 220\n}}`;
    const json = (o: unknown) => new Response(JSON.stringify(o), { status: 200 });
    const single: Record<string, string> = {
      "Currency Wars": "New.png|link=Currency Wars: Test Season|<big>x</big><br />Version [[9.9]] – Present",
      "Currency Wars: Test Season/Characters": "===1-Cost===\n{{Card List|Aa, Bb, Cc (Dd)|type=Currency Wars Character}}",
      "Currency Wars: Test Season/Bonds": "==Faction Bonds==\n===G===\n{{Bond Information\n|name = G\n|members = Aa, Bb\n|effect = x\n|silver = 2\n|effect2 = 10% strength.\n}}",
      "Cc (Dd) (Test Season)": box(3),
    };
    let batches = 0;
    const fake = (async (url: string) => {
      const q = new URL(url).searchParams;
      if (q.get("action") === "parse") { const t = single[q.get("page")!]; return json(t === undefined ? { error: { info: "missing" } } : { parse: { wikitext: { "*": t } } }); }
      batches++;
      const rev = (text: string) => [{ slots: { main: { "*": text } } }];
      // First part: one page with content, one still to come; second part: the rest. "Cc (Dd)" only points elsewhere.
      if (!q.get("rvcontinue")) return json({ continue: { rvcontinue: "2", continue: "||" }, query: { pages: { 1: { title: "Aa (Test Season)", revisions: rev(box(1)) }, 2: { title: "Bb (Test Season)" }, 3: { title: "Cc (Dd) (Test Season)" } } } });
      return json({ query: { pages: { 2: { title: "Bb (Test Season)", revisions: rev(box(2)) }, 3: { title: "Cc (Dd) (Test Season)", revisions: rev("#REDIRECT [[Cc (Test Season)]]") } } } });
    }) as unknown as typeof fetch;
    const pack = await downloadCwPack(fake);
    expect(batches).toBe(2);
    expect(Object.keys(pack.info!).sort()).toEqual(["Aa", "Bb", "Cc (Dd)"]);
    expect(pack.info!["Cc (Dd)"].cost).toBe(3);
    expect(pack.schema).toBe(CW_PACK_SCHEMA);
  });

  it("reports rank values it smoothed", () => {
    const steps = PACK.difficulty!;
    if (steps.length < 3) return;
    const dipped = steps.map((d, i) => (i === 1 ? { ...d, planes: d.planes.map((p, j) => (j === 0 && p ? { ...p, hp: -50 } : p)) } : d));
    const c = catalogOf({ ...PACK, difficulty: dipped as typeof steps });
    expect(c.counts.corrected).toBeGreaterThan(0);
    expect(c.notes.some((n) => n.area === "Ranks" && /smoothed/.test(n.text))).toBe(true);
  });
});

describe("2.0.1: damage forms the move reader used to skip (moves.ts)", () => {
  const A = MOVES_ASSUMED;
  const raw = (hits: { raw: number; target: string; count: number }[] | undefined) => (hits ?? []).map((h) => [h.raw, h.target, h.count]);

  // Corrected for defect 2. This test used to expect the memosprite's four hits in its owner's own turn move
  // (`m.turn`), the memosprite's SPD as its owner's (`m.spdMult` 1.6, 2.4 at three stars) and, for a gated memosprite,
  // the hits scaled to half. That is the owner-side half of the double count: kits.ts fielded the same memosprite as
  // a helper as well. A memosprite's skill is now the memosprite's own move, recorded once, in `m.summons`.
  it("a memosprite's skill is the memosprite's own move, not its owner's: its Max HP share, its SPD, and resource counts from the page", () => {
    const info = kitInfo([
      ["With Me", "Talent (Change)", 'When entering combat, summons memosprite Evey, who initially has 160%/200%/240% of Eve\'s SPD, and Max HP equal to 50% of Eve\'s. At the end of the memosprite Evey\'s turn, Eve is granted 8 "Memoria." When Eve has 24 or more "Memoria," immediately grants memosprite Evey an extra turn.'],
      ["Rain", "Memosprite Skill (Change)", 'Use when memosprite takes action.\nDeals Ice DMG equal to 50%/62%/90% of Evey\'s Max HP to one enemy target. For every 4 point(s) of "Memoria" Eve currently has, further deals Ice DMG equal to 10.0%/12.5%/18.0% of Evey\'s Max HP.'],
      ["Dew", "Memosprite Skill (Change)", 'Consumes all "Memoria" to launch an attack. For each point of "Memoria" consumed, deals Ice DMG equal to 12.0%/15.0%/21.6% of Evey\'s Max HP to the primary target, and Ice DMG equal to 6.0%/7.5%/10.8% of Evey\'s Max HP to other enemy targets.'],
    ], "off", "Off Field") as never;
    const m = moveSet(info, 1, "off");
    // The owner: no move of their own on this page, and their own SPD (the 160% is Evey's).
    expect(m.turn).toBeUndefined();
    expect(m.spdMult).toBeUndefined();
    expect(m.from.turn).toBe(false);
    expect(hasNumbers(m)).toBe(true);
    // The memosprite, once: who it is, the stated shares, and the resource its turns bring (this synthetic page keeps
    // the wiki's own numbers: 160%/200%/240% SPD and an extra turn at 24, not the Evernight fixture's ASSUMED 200% and 16).
    expect(m.summons).toHaveLength(1);
    const evey = m.summons![0];
    expect(evey).toMatchObject({ name: "Evey", kind: "memosprite", arrives: "start", hp: 0.5, hpOf: "Eve", spd: { share: 1.6 }, gated: false, acts: "clock", resource: { name: "Memoria", gain: 8, need: 24 } });
    expect(moveSet(info, 3, "off").summons![0].spd).toEqual({ share: 2.4 });
    // Its two skills. The counts shown are the stage 1 averages (24 points to spend, so 12 held: 3 extra hits per 4
    // points; 8 points gained a turn); the fight counts the points actually held and used up (`per`).
    // Defect 9: "other enemy targets" is every enemy but the primary target. Stage 1 read it as "adjacent".
    const [rain, dew] = evey.skills;
    expect([rain.name, rain.when, rain.spends]).toEqual(["Rain", "turn", undefined]);
    expect([dew.name, dew.when, dew.spends]).toEqual(["Dew", "extra", "Memoria"]);
    expect(raw(rain.hits)).toEqual([[0.5, "one", 1], [0.1, "one", 3]]);
    expect(raw(dew.hits)).toEqual([[0.12, "one", 8], [0.06, "others", 8]]);
    expect(rain.hits[0].mult).toBeCloseTo(0.5 * A.statRatio.HP * 0.5); // Evey's Max HP is half her owner's
    expect(rain.hits[1].per).toEqual({ resource: "Memoria", every: 4, mode: "held", each: 1 });
    expect(dew.hits.map((h) => h.per)).toEqual([{ resource: "Memoria", every: 1, mode: "spent", each: 1 }, { resource: "Memoria", every: 1, mode: "spent", each: 1 }]);
    const eve = profileOf(info, "Eve", 1, "off", 1, { turn: [2, 3, 4], ult: [3, 4, 5] });
    // With no move of her own on the page the owner plays the typical attack given here (200%), as any such page does.
    expect(raw(eve.moves!.turn)).toEqual([[2, "one", 1]]);
    expect(eve.summons!.map((s) => [s.name, s.kind, s.arrives, s.spd, s.hp, s.share])).toEqual([["Evey", "memosprite", "start", { share: 1.6 }, 0.5, undefined]]);
    expect(profileSummary(eve).join(" · ")).toMatch(/Evey \(memosprite · 160% of its owner's SPD · Max HP 50% of its owner's\): each turn: 50% Max HP to one enemy/);
    // A memosprite that only acts in a state ("Fever") which the fight does not keep: it is read with its stated
    // values and its skill is NOT PLAYED. (2.0.1 halved every hit of it, and the first stage 2 version let it act on
    // every second turn: both stood in for a state nothing had established.)
    const robin = kitInfo([
      ["Strums", "Skill (Change)", "Use during action. Robin acts at 160%/200%/240% SPD.\nSummons the memosprite \"Summer Songbirds\" Bessie."],
      ["Wings", "Talent (Change)", 'Memosprite "Summer Songbirds" has an initial Max HP equal to 70% of Robin\'s Max HP and an initial SPD equal to 180% of Robin\'s SPD. Robin will not enter her turn until the "Fever" state ends.'],
      ["Quartet", "Memosprite Skill (Change)", 'Use when memosprites take action. Regenerates 20 Energy.\nDeals Wind DMG equal to 200.0%/250.0%/360.0% of "Summer Songbirds\'" Max HP to all enemies.'],
    ], "off", "Off Field") as never;
    const r = moveSet(robin, 1, "off");
    expect(r.turn).toBeUndefined();
    expect(r.spdMult).toBe(1.6); // the owner's own "acts at 160% SPD"
    expect(r.summons![0]).toMatchObject({ name: "Summer Songbirds", kind: "memosprite", arrives: "owner-move", hp: 0.7, spd: { share: 1.8 }, gated: true, gate: "Fever", members: [{ name: "Bessie", arrives: "owner-move" }] });
    expect(r.summons![0].skills).toEqual([]);
    const quartet = `Deals Wind DMG equal to 200.0%/250.0%/360.0% of "Summer Songbirds'" Max HP to all enemies.`;
    const why = `Summer Songbirds only acts in the "Fever" state, which the fight does not keep`;
    expect(r.summons![0].unplayed).toEqual([{ name: "Quartet", text: quartet, why }]);
    expect(r.unread).toContainEqual({ text: quartet, why });
    expect(A).not.toHaveProperty("memospriteShare");
    const songbirds = profileOf(robin, "Robin", 1, "off", 1, { turn: [2, 3, 4], ult: [3, 4, 5] }).summons![0];
    expect(songbirds.abilities).toEqual([]);
    expect(songbirds.waits).toBe(`it only acts in the "Fever" state, which the fight does not keep`);
    expect(songbirds.share).toBeUndefined();
  });

  it('"ATK × (0.3 × Break Effect + 300%)" is a hit that grows with the attacker\'s Break Effect', () => {
    const [r] = readHits("Restores HP equal to 50% of this unit's Max HP, deals Fire DMG equal to SAM's ATK (0.3 × Break Effect + 300.0%) to all enemies, and additionally converts this attack's Toughness Reduction into a 80%/100%/120% Super Break DMG after the attack.", 2);
    expect(r.hits).toEqual([{ mult: 3, target: "all", count: 1, stat: "ATK", raw: 3, brk: 0.3 }]);
    expect(describeHits(r.hits)).toBe("300% + 0.3 × Break Effect to all enemies");
    const first = (brk: number) => simulateFight({ allies: [fa("F", 100, 0, { brk, profile: { moves: { turn: r.hits } } })], enemies: [fe("E", 1e9)], limit: 100, reviveCost: 15, boss: false, flat: true }, createRng("b")).events.find((e) => e.kind === "hit")!.amount;
    expect(first(0)).toBe(300);
    expect(first(1)).toBe(330); // +0.3 × 100% Break Effect
    const sam = kitInfo([["Supernova", "Ultimate (New)", "Applies Fire Weakness to all enemies for 2 turns. Restores HP equal to 50% of this unit's Max HP, deals Fire DMG equal to SAM's ATK (0.3 × Break Effect + 300.0%) to all enemies, and additionally converts this attack's Toughness Reduction into a 80%/100%/120% Super Break DMG after the attack."]]) as never;
    expect(moveSet(sam, 1, "on").ult).toEqual(r.hits);
    expect(moveSet(sam, 1, "on").unread).toEqual([]);
  });

  it("an extra hit after one chosen ally's attacks is a Follow-Up ATK tied to that ally", () => {
    const info = kitInfo([
      ["Promotion", "Skill (Change)", 'Use during action. Cery acts at 160%/200%/240% SPD.\nGrants "Military Merit" to one designated ally character.'],
      ["Ave", "Talent (Change)", 'After the character with "Military Merit" uses an attack, Cery additionally deals 1 instance of Wind Additional DMG equal to 80%/100%/144% of her ATK.'],
    ], "off", "Off Field") as never;
    const m = moveSet(info, 2, "off");
    expect(m.followUp).toMatchObject({ every: A.partnerEvery, ownTurn: false });
    expect(raw(m.followUp!.hits)).toEqual([[1, "one", 1]]);
    expect(m.turn).toBeUndefined();
    const p = profileOf(info, "Cery", 2, "off", 1, { turn: [2, 3, 4], ult: [3, 4, 5] });
    expect(p.moves!.assumed).toEqual(["turn"]);
    expect(p.moves!.turn![0].mult).toBe(3);
  });

  it("extras the page gives without the move they ride on go on the typical attack; the Ultimate's own extras don't", () => {
    // An extra hit with no condition of its own. (Until the fourth review of stage 2's damage clauses this test used a
    // sentence that deals one instance "for every 5 stack(s)" of a state and expected it once with every attack, at
    // MOVES_ASSUMED.stackedExtra: the fight counts no such stacks. That sentence is in no move now, below.)
    const rider = kitInfo([["Truth", "Talent (Change)", "After using Skill, additionally deals 1 instance of random Type Additional DMG equal to 60%/75%/108% of Rider's ATK to 1 random enemy target hit by this attack."]]) as never;
    const m = moveSet(rider, 1, "on");
    expect(raw(m.extras)).toEqual([[0.6, "random", 1]]);
    expect(hasNumbers(m)).toBe(true);
    const p = profileOf(rider, "Rider", 1, "on", 1, { turn: [2, 3, 4], ult: [3, 4, 5] });
    expect(raw(p.moves!.turn as never)).toEqual([[2, "one", 1], [0.6, "random", 1]]);
    expect(profileSummary(p).slice(0, 2)).toEqual(["each turn: a typical attack (200%; this move isn't on the wiki page)", "after each attack: 60% to a random enemy"]);
    // An amount for every 5 stacks the owner has gathered: stacks no fight counts. No extra, no move, and the reason.
    const STACKED = "For every 5 stack(s), after Anaxa uses his Skill to attack, deals 1 instance of random Type Additional DMG equal to 70%/87%/126% of Anaxa's ATK to 1 random enemy target hit by this attack.";
    const anaxa = kitInfo([["Truth", "Talent (Change)", `For every 2 time(s) Anaxa uses his Skill, permanently gains 1 stack of "Magic Trick." ${STACKED}`]]) as never;
    const stacked = moveSet(anaxa, 1, "on");
    expect(stacked.extras).toBeUndefined();
    expect(stacked.moves).toEqual([]);
    expect(hasNumbers(stacked)).toBe(false);
    expect(stacked.unread).toEqual([{ text: STACKED, why: "It is dealt once for every so many stacks its owner has gathered. The fight does not count those stacks, so how many instances an attack adds, if any, is not known: the amount is in no move and nothing stands in for it." }]);
    expect("stackedExtra" in A).toBe(false);
    const fei = kitInfo([
      ["Terrasplit", "Ultimate (Change)", "Deals Wind DMG equal to 700%/770%/840% of Fei's ATK to one designated enemy."],
      ["Claw", "Talent (New)", 'When Fei becomes an "Ensign," each hit of the Ultimate additionally deals Wind DMG equal to 60%/66%/72% of Fei\'s ATK to adjacent targets.'],
    ]) as never;
    const f = moveSet(fei, 1, "on");
    expect(f.extras).toBeUndefined();
    expect(raw(f.ult)).toEqual([[7, "one", 1]]);
    expect(f.unread).toHaveLength(1);
    expect(f.unread[0].why).toMatch(/Ultimate/);
    // "Its attacks also deal …" inside an Ultimate's row belongs to the state that Ultimate starts.
    const topaz = kitInfo([
      ["Profit", "Ultimate (Change)", 'Numby enters the "Windfall Bonanza!" state. Its attacks also deal Fire DMG equal to 37%/46%/67% of Topaz\'s ATK to adjacent targets.'],
      ["Market", "Talent (Change)", "When taking action, Numby launches Follow-Up ATK on one enemy target, dealing Fire DMG equal to 150%/187%/270% of Topaz's ATK."],
    ]) as never;
    const t = moveSet(topaz, 1, "on");
    expect(t.extras).toBeUndefined();
    expect(t.unread.map((u) => u.why)).toEqual([expect.stringMatching(/Ultimate/)]);
    expect(t.followUp!.ownTurn).toBe(true);
  });

  it('"Finally, deals…" and "Starting from the 4th hit…" continue the Follow-Up ATK or Counter before them', () => {
    const xueyi = kitInfo([["Karmic", "Talent (Change)", 'When "Karma" reaches the max number of stacks, consumes all current "Karma" stacks and immediately launches Follow-Up ATK against an enemy target, dealing 6 instances of DMG, with each instance dealing Quantum DMG equal to 120%/150%/1,200% of Xueyi\'s ATK to one random enemy. Finally, deals Quantum DMG equal to 100%/125%/1,000% of Xueyi\'s ATK to all enemies.']]) as never;
    const m = moveSet(xueyi, 1, "on");
    expect(raw(m.followUp!.hits)).toEqual([[1.2, "random", 6], [1, "all", 1]]);
    expect(m.extras).toBeUndefined();
    const dhil = kitInfo([
      ["Leap", "Basic ATK (Change)", "Deals Imaginary DMG equal to 250%/312%/2,500% of Dan's ATK to one designated enemy."],
      ["Chorus", "Talent (New)", '"Counter": After "Dan" is attacked for a total of 5 times, uses a 7-hit attack that deals Imaginary DMG equal to 640%/800%/6,400% of Dan\'s ATK to the attacker. Starting from the 4th hit, simultaneously deals Imaginary DMG equal to 240%/300%/2,400% of Dan\'s ATK to all other targets.'],
    ]) as never;
    const d = moveSet(dhil, 1, "on");
    // Defects 1 and 9. This line expected [[6.4, "one", 1], [2.4, "adjacent", 1]]: one hit, and "all other targets"
    // as the two neighbours. The page says seven hits at the attacker and, from the fourth, every other target. The
    // listed amounts stay the totals (ASSUMED, MOVES_ASSUMED.hitSequence): 640% over 7 hits, 240% over hits 4 to 7.
    expect(raw(d.counter)).toEqual([[6.4, "one", 7], [2.4, "others", 4]]);
    expect(d.counter!.map((h) => [h.total, h.from])).toEqual([[true, undefined], [true, 4]]);
    expect(d.counter![0].mult * 7).toBeCloseTo(6.4, 12);
    expect(d.counter![1].mult * 4).toBeCloseTo(2.4, 12);
    expect(d.counterRule).toEqual({ every: 5, victim: "self", victimFrom: "page", fallback: "none" });
    // Against three enemies the move is worth what it was (the kit's size does not move for that wave).
    expect(hitsTotal(d.counter, 3)).toBeCloseTo(6.4 + 2 * 2.4, 12);
    expect(describeHits(d.counter)).toBe("640% over 7 hits to one enemy · 240% over 4 hits (from hit 4) to all other enemies");
    expect(raw(d.turn)).toEqual([[2.5, "one", 1]]);
  });

  it('"True DMG equal to X% of the original DMG": a share of the squad\'s hits (a Zone, a mark) or of the character\'s own Joint ATK', () => {
    const cyrene = kitInfo([
      ["Bloom", "Skill (Change)", 'Gains 3 "Recollection" and deploys a Zone that lasts 2 turn(s). While the Zone is active, for each instance of DMG dealt by the ally squad, deals 1 additional instance of True DMG equal to 24%/32%/40% of the original DMG.'],
      ["Epics", "Talent (New)", "At the start of a wave and when a boss transitions phases, dispels all Crowd Control debuffs from this unit, and deals True DMG equal to 8%/16%/24% of this unit's Max HP and Ice DMG equal to 30%/40%/50% of Cyrene's Max HP to all enemies."],
      ["Heroes", "Summon (New)", 'Takes effect only when the "Summon" Bond is active: Records (8%/16%/32% + 8% × Summon Power) of the non-True DMG dealt by the ally squad to enemies. After Demiurge takes action 2 time(s), deals True DMG equal to the recorded value to all enemies. At the same time, deals Ice DMG equal to 30%/40%/50% of Cyrene\'s Max HP to all enemies.'],
    ]) as never;
    const c = moveSet(cyrene, 1, "on");
    expect(c.share!.squad).toBeCloseTo(0.24 * A.shareUptime);
    expect(c.share!.self).toBe(0);
    // The opening hit: both parts go to all enemies; the Summon Bond row isn't part of the kit without that Bond.
    expect(raw(c.entry)).toEqual([[0.08, "all", 1], [0.3, "all", 1]]);
    expect(c.unread.map((u) => u.why)).toEqual([expect.stringMatching(/"Summon" Bond/), expect.stringMatching(/"Summon" Bond/)]);
    expect(kitEffect(cyrene, "Cyrene", 1, "on").squad.dealt).toBeCloseTo(0.18);
    expect(kitEffect(cyrene, "Cyrene", 3, "on").squad.dealt).toBeCloseTo(0.3);
    expect(kitEffect(cyrene, "Cyrene", 1, "bench").squad.dealt).toBeUndefined();
    // A mark that stacks: the average between one stack and the most; the Height part isn't tracked.
    const huohuo = kitInfo([["Fiend", "Skill (Change)", 'Causes the enemy with the highest current HP and its adjacent targets to gain 1 stack(s) of "Spiritscorch," lasting for 2 turn(s) and up to 3 stack(s). After an ally squad member attacks an enemy target with "Spiritscorch," each stack of "Spiritscorch" deals True DMG equal to 8%/12%/16% of the original DMG. For every 1 point of Height Huohuo has, each stack additionally deals True DMG equal to 4% of the original DMG.']], "off", "Off Field") as never;
    const h = moveSet(huohuo, 1, "off");
    expect(h.share!.squad).toBeCloseTo(0.08 * 2 * A.shareUptime);
    expect(hasNumbers(h)).toBe(false); // her own attack stays typical
    expect(usesNumbers(h)).toBe(true);
    expect(h.unread).toEqual([{ text: expect.stringContaining("Height"), why: "depends on Height, which is not tracked" }]);
    // After the character's own Joint ATK: as often as their base Combo Rate, as one more hit.
    const aglaea = kitInfo([["Sword Dance", "Talent (New)", 'When "Sword Edge" reaches 100%, gains 1 stack of "Blade Dance in Bloom," up to 4 stacks.\nFor every 1 stack of "Blade Dance in Bloom" Aglaea has, after using a Joint ATK, Aglaea additionally deals 1 instance of True DMG equal to 12%/24%/100% of the original DMG plus "Sword Edge" × 12%/24%/100%.\nAglaea has a 25%/30%/50% base "Combo Rate."']]) as never;
    const a = moveSet(aglaea, 1, "on");
    expect(a.share!.self).toBeCloseTo(0.12 * 2.5 * 0.25);
    expect(moveSet(aglaea, 3, "on").share!.self).toBeCloseTo(1 * 2.5 * 0.5);
    const p = profileOf(aglaea, "Aglaea", 1, "on", 5, { turn: [2, 3, 4], ult: [3, 4, 5] });
    expect(p.moves!.turn!.map((x) => x.mult)).toEqual([2, expect.closeTo(2 * 0.075)]);
    expect(profileSummary(p)[1]).toMatch(/^True DMG after a Joint ATK: 12% of the hit per stack/);
  });

  it("Break DMG on a target that is already Weakness Broken (Boothill)", () => {
    const info = kitInfo([["Five Peas", "Talent (Change)", 'If the target is Weakness Broken while the Enhanced Basic ATK is being used, Boothill deals Break DMG to this target equal to 170%/212%/306% of Physical Break DMG.']]) as never;
    const m = moveSet(info, 1, "on");
    expect(m.brokenHit).toBeCloseTo(1.7 * A.enhancedShare);
    expect(hasNumbers(m)).toBe(true);
    expect(m.unread).toEqual([]);
    const fight = (brokenHit?: number) => simulateFight({ allies: [fa("B", 100, 2, { profile: { moves: { turn: [{ mult: 1, target: "one", count: 1, stat: "ATK", raw: 1 }], brokenHit } } })], enemies: [fe("E", 1e9, { spd: 20 })], limit: 300, reviveCost: 15, boss: false, flat: true }, createRng("k"));
    const extra = (out: ReturnType<typeof fight>) => out.events.filter((e) => /Break DMG on a broken target/.test(e.text ?? ""));
    const withIt = fight(0.85);
    expect(extra(withIt).length).toBeGreaterThan(0);
    expect(extra(withIt)[0].amount).toBeCloseTo(100 * 0.5 * 0.85 * 1.1); // a normal Break is 50% of a hit; a broken enemy takes 10% more
    expect(extra(fight())).toHaveLength(0);
    expect(withIt.dealt[0]).toBeGreaterThan(fight().dealt[0]);
  });

  it("a hit count in the sentence before, and an extra that lands with each hit of the Basic ATK (March 7th)", () => {
    const info = kitInfo([
      ["Tea Time", "Skill (Change)", 'Use at the start of combat.\nCauses a designated on-field ally character to become "Shifu." When dealing 1 hit of Enhanced Basic ATK DMG, deals Additional DMG of "Shifu\'s" Type equal to 200%/250%/360% of March 7th\'s ATK.'],
      ["Brows", "Basic ATK (Change)", "Use during action. March 7th acts at 160%/200%/240% SPD.\nThis attack deals DMG 3 time(s) initially. Each hit deals Imaginary DMG equal to 120%/150%/216% of March 7th's ATK to one designated enemy. After dealing the final hit, there is a 60% fixed chance to deal 1 extra hit, up to 3 extra hits."],
    ], "off", "Off Field") as never;
    const m = moveSet(info, 1, "off");
    // The Skill row only sets "Shifu" up: the turn move is the Basic ATK, three hits, each with the Additional DMG.
    expect(raw(m.turn)).toEqual([[1.2, "one", 3], [2, "one", 3]]);
    expect(m.spdMult).toBe(1.6);
    expect(m.unread).toEqual([]);
    expect(raw(moveSet(info, 3, "off").turn)).toEqual([[2.16, "one", 3], [3.6, "one", 3]]);
  });

  it("a page that leaves out the main attack counts as at least a typical kit", () => {
    const fast = (name: string, pct: string) => kitInfo([["S", "Skill (Change)", `Use during action. ${name} acts at 200%/200%/200% SPD.\nDeals DMG equal to ${pct} of ${name}'s ATK to one designated enemy.`]]);
    const pack = {
      characters: ["A", "B", "C", "Part", "More"].map((name) => ({ name, cost: 2 })),
      info: {
        A: fast("A", "300%/375%/540%"), B: fast("B", "400%/500%/720%"), C: fast("C", "500%/625%/900%"),
        // Only a small Follow-Up ATK on the page: the typical attack at normal SPD comes out below the fast kits.
        Part: kitInfo([["T", "Talent (Change)", "After Part's teammate uses an attack, Part launches a Follow-Up ATK, dealing DMG equal to 10%/12%/18% of Part's ATK to one enemy. This effect can only trigger once per turn."]]),
        // The same shape with a huge listed part is measured as written.
        More: kitInfo([["T", "Talent (Change)", "After More's teammate uses an attack, More launches a Follow-Up ATK, dealing DMG equal to 3,000%/3,750%/5,400% of More's ATK to one enemy. This effect can only trigger once per turn."]]),
      },
    } as never;
    const part = kitScale(pack, "Part", 1, "on", 2);
    expect(part.relRaw).toBeLessThan(1);
    expect(part).toMatchObject({ wiki: true, floored: true, rel: 1 });
    const more = kitScale(pack, "More", 1, "on", 2);
    expect(more.floored).toBe(false);
    expect(more.rel).toBeGreaterThan(1);
    expect(kitScale(pack, "A", 1, "on", 2).floored).toBe(false);
  });

  it("a Follow-Up ATK paid for with points from the character's own Skill comes every Nth turn of their own", () => {
    const info = kitInfo([
      ["Twilight", "Skill (Change)", "Use during action.\nDeals Wind DMG equal to 100%/125%/180% of Swan's ATK to one designated enemy target."],
      ["Prophecy", "Talent (New)", 'After using Skill, gains 1 point of "Recollection." When having 5 points, immediately consumes 5 points of "Recollection" to use a Follow-Up ATK, dealing Wind DMG equal to 200%/250%/360% of Swan\'s ATK to all enemy targets.'],
    ], "off", "Off Field") as never;
    const m = moveSet(info, 1, "off");
    expect(m.followUp).toMatchObject({ ownTurn: true, ownEvery: 5 });
    expect(raw(m.followUp!.hits)).toEqual([[2, "all", 1]]);
    expect(profileSummary(profileOf(info, "Swan", 1, "off", 1, { turn: [2, 3, 4], ult: [3, 4, 5] })).join(" · ")).toContain("Follow-Up ATK (every 5 turns of their own): 200% to all enemies");
    // In a fight: 10 turns of her own, 2 Follow-Up ATKs, and an ally's attacks don't bring it sooner.
    const run = simulateFight({ allies: [fa("Swan", 100, 0, { profile: { moves: { turn: m.turn, followUp: m.followUp } } }), fa("Ally", 100)], enemies: [fe("E", 1e9)], limit: 1000, reviveCost: 15, boss: false, flat: true }, createRng("bs"));
    const fus = run.events.filter((e) => e.kind === "hit" && /Follow-Up ATK/.test(e.text ?? "")).length;
    const own = run.events.filter((e) => e.kind === "hit" && e.from === "a0" && !e.text && (e.amount ?? 0) >= 99).length;
    expect(own).toBeGreaterThanOrEqual(5);
    expect(fus).toBe(Math.floor(own / 5));
  });

  it('extra hits "for every 2 consumed" when using the Follow-Up ATK belong to that Follow-Up ATK, not to every attack', () => {
    const info = kitInfo([
      ["Busy", "Talent (Change)", "After other on-field ally characters use Ultimate, Trib launches Follow-Up ATK, dealing Quantum DMG equal to 18.0%/22.5%/32.4% of Trib's Max HP to all enemies."],
      ["Rockets", "Talent (New)", 'After any target in the ally squad attacks, Trib gains 1 "Rocket Components," up to a max of 10. When using the Talent\'s Follow-Up ATK, consumes all "Rocket Components." For every 2 "Rocket Components" consumed, fires 1 extra Rocket, dealing Quantum DMG equal to 9.0%/11.2%/16.2% of Trib\'s Max HP to one random enemy.'],
    ]) as never;
    // Corrected with the third review of stage 2's damage clauses: the row used to give the points with 'After an ally
    // attacks, gains 1 "Rocket Components."', a wording no reader counts, so the Follow-Up ATK "spent" points nobody
    // ever had and its extra hits could not land in any fight, while this test and the record called them played. The
    // row above gives them in the wording that is counted (with an invented cap). The old row is checked below.
    const uncounted = kitInfo([
      ["Busy", "Talent (Change)", "After other on-field ally characters use Ultimate, Trib launches Follow-Up ATK, dealing Quantum DMG equal to 18.0%/22.5%/32.4% of Trib's Max HP to all enemies."],
      ["Rockets", "Talent (New)", 'After an ally attacks, gains 1 "Rocket Components." When using the Talent\'s Follow-Up ATK, consumes all "Rocket Components." For every 2 "Rocket Components" consumed, fires 1 extra Rocket, dealing Quantum DMG equal to 9.0%/11.2%/16.2% of Trib\'s Max HP to one random enemy.'],
    ]) as never;
    const none = moveSet(uncounted, 1, "on");
    expect([none.extras, none.turn, none.followUp]).toEqual([undefined, undefined, undefined]);
    const bare = none.damage!.abilities.find((a) => a.id === "follow-up")!;
    expect(bare.spends).toBeUndefined();
    expect(raw(bare.effects.flatMap((x) => (x.kind === "hits" ? x.hits : [])))).toEqual([[0.18, "all", 1]]);
    expect(none.damage!.abilities.map((a) => a.id)).toEqual(["follow-up"]);
    expect(Object.entries(none.damage!.claims).filter(([text]) => text.startsWith("For every 2")).map(([, c]) => [c.status, c.reason])).toEqual([["not-played", 'No sentence of the page gives the owner any "Rocket Components" in this position, so none are counted and no hit is dealt for them. It is no hit of any other move either.']]);
    const m = moveSet(info, 1, "on");
    expect(m.extras).toBeUndefined();
    expect(m.turn).toBeUndefined();
    // Corrected in stage 2 (damage clauses): this test recorded the extra hits as NOT PLAYED ("only the strongest
    // Follow-Up ATK on the page is played") and the Follow-Up ATK as the reader's generic one, counted from the squad's
    // attacks. The page's own trigger is an ally's Ultimate, and the extra hits are part of that Follow-Up ATK: both
    // are one typed ability now (fight/damageAbilities.ts), so the reader selects no Follow-Up ATK of its own.
    expect(m.followUp).toBeUndefined();
    expect(m.from.followUp).toBe(true);
    expect(m.unread).toEqual([]);
    const fu = m.damage!.abilities.find((a) => a.id === "follow-up")!;
    expect(fu).toMatchObject({ path: "follow-up", trigger: { on: "ally-ultimate", scope: "others", count: 1 }, spends: "Rocket Components" });
    const hits = fu.effects.flatMap((x) => (x.kind === "hits" ? x.hits : []));
    expect(raw(hits)).toEqual([[0.18, "all", 1], [0.09, "random", 1]]);
    expect(hits[1].per).toEqual({ resource: "Rocket Components", every: 2, mode: "spent", each: 1, separate: true });
  });

  it("the data check says why a character fights with the typical kit, and counts the sentences nobody plays", () => {
    const [n1, n2, n3] = ["Welt", "Kafka", "Jade"];
    const info = {
      [n1]: kitInfo([["Prayer", "Skill (Change)", "Restores HP for all on-field allies."]]),
      [n2]: kitInfo([["Fiend", "Summon (New)", 'Takes effect only when the "Summon" Bond is active: deals Ice DMG equal to 30%/40%/50% of their Max HP to all enemies.']]),
      [n3]: kitInfo([["S", "Skill (Change)", "Deals DMG equal to 200%/250%/360% of their ATK to one designated enemy."]]),
    };
    const c = catalogOf({ ...PACK, info } as never);
    expect(c.counts).toMatchObject({ withPage: 3, withNumbers: 1, unread: 1 });
    const text = c.notes.filter((n) => n.area === "Characters").map((n) => n.text).join("\n");
    expect(text).toContain(`1 character has no damage numbers on their page (healers, buffers, or a kit the page doesn't repeat) and fights with the typical kit: ${n1}.`);
    expect(text).toContain(`${n2}: the page has damage sentences, but none in a form the reader plays`);
    expect(text).toContain("1 damage sentence on 1 character page isn't played (it needs");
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
