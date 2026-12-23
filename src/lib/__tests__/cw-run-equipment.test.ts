import { describe, expect, it } from "vitest";
import { gearStatus, recommendedFor } from "../../components/currencywars/RecommendedGear";
import { craftableNow, fillUnknown, gearMark, gearNeeds } from "../currencywars/gear";
import { combinations, combineResult, describe as describeItem, goldOreName, isOre, oreName } from "../currencywars/items";
import { parseRareEquipment } from "../currencywars/parse";
import {
  addToBag, effectCoverage, receive, ASSUMED, advance, applyEffect, enterNode, placedBondStates, openOre, teamSize, battle, buy,
  chooseEnvironment, combineBag, equip, newRun, buildFight, cardUses, pickChoice, gardenItem, gmAction, gmConsole, ITEM_ASSUMED,
  weakened, nodeKind, nodeKinds, pickStrategy, sell, teamPower, units, type RunState, settle,
} from "../currencywars/run";
import { boxOptions, openBox } from "../currencywars/escapade";
import { COMPONENTS, elationCartridge, itemEffect, levelStats, powerMult, zeroStats } from "../currencywars/combat";
import { HACKING_LEVELS, MEAL_NAMES, specialItem } from "../currencywars/specialItems";
import { type CwPack } from "../currencywars/sim";
import { createRng } from "../warp/simulator";
import { at47, P47, PACK } from "./fixtures/cw/packs";
import { P48, PE, P49, u49, at49 } from "./fixtures/cw/run-subjects";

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
