import { describe, expect, it } from "vitest";
import { hpAt, turnOrder, turnsOf } from "../currencywars/timeline";
import { profileFactor, simulateFight, type FighterIn } from "../currencywars/engine";
import { activeAffixes, affix, affixStats } from "../currencywars/affixes";
import { enemyBoost } from "../currencywars/enemies";
import { mergeCollection } from "../../components/currencywars/Escapade";
import { cwIcon } from "../currencywars/icons";
import { fieldOf } from "../currencywars/parse";
import {
  affixesOf, costMedian, countdownOf, effectCoverage, strategyDifficultyOf, unitBase, refreshCostOf, applyEffect, battle, buyXp,
  chooseEnvironment, moveUnit, newRun, infoOf, pickStrategy, RULES, teamPower, units, type RunState, choosePlotArmor, settle,
} from "../currencywars/run";
import { chooseProtagonist, plotOf } from "../currencywars/plotArmor";
import { EMBLEM_PASSIVE, itemEffect } from "../currencywars/combat";
import { type CwPack } from "../currencywars/sim";
import { createRng } from "../warp/simulator";
import { at47, fa, fe, P47, u47, waves5 } from "./fixtures/cw/packs";
import { SCENARIOS, SP } from "./fixtures/cw/scenarios";
import { P48, P49, u49, at49 } from "./fixtures/cw/run-subjects";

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
      // Stage 3 kit sizing: settle:0 now loses. The next one-fall win preserves both exact payments.
      // Stage 3b (MODEL.kind.boss 1.2 -> 1.6): settle:2 now loses this Boss fight. Of settle:0-39 at A3-1, settle:33 is
      // the only one-fall win left, and it keeps both exact payments (1 gold and 4 HP; 2.0.1 would pay 2 and 8).
      ...SCENARIOS.find((x) => x.name === "main-combat-p1")!.state(), seed: "settle:33", rank: "A3-1", plane: 0, node: 8, hp: 50, gold: 50, affixes: ["Boss Enhancement"],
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
    // Stage 3 generic Energy (0.8 of the cost, 60 per action, 20 per hit taken). A turn every 50. Starts at 96, 156
    // after the first action: the 2nd turn (100) opens with the Ultimate (36 left), its action and the Dummy's hit at
    // 100 give 116. The 3rd turn's action: 176, so the 4th (200) opens with it (56), its action 116, the hit at 225
    // 136, and the 5th (250) opens with it again. (Stage 2's 60 / 30 / 10 cast once, on the 3rd turn at 150.)
    expect(tl.ultimates).toBe(3);
    expect(tl.events.filter((e) => e.kind === "ultimate").map((e) => e.t)).toEqual([100, 200, 250]);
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
