import { describe, expect, it } from "vitest";
import { simulateFight, type EnemyIn } from "../currencywars/engine";
import { catalogOf } from "../currencywars/catalog";
import { battle, buildFight, nodeKind, teamPower, type RunState } from "../currencywars/run";
import { KIT_ACTIONS, kitCoverage, kitEffect, starValue } from "../currencywars/kits";
import { kitScale, profileFor, profileOf, profileSummary, typicalMoves } from "../currencywars/profiles";
import { describeHits, hasNumbers, hitsTotal, moveSet, MOVES_ASSUMED, readHits, usesNumbers } from "../currencywars/moves";
import { type CwPack } from "../currencywars/sim";
import { createRng } from "../warp/simulator";
import { at47, fa, fe, P47, PACK, STR, u47 } from "./fixtures/cw/packs";
import { P49, u49, at49 } from "./fixtures/cw/run-subjects";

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
