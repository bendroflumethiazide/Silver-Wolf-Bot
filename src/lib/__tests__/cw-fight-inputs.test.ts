import { describe, expect, it } from "vitest";
import { simulateFight } from "../currencywars/engine";
import { battle, buildFight, enemyItemEffects, gmAction, placedBondStates, teamPower, type RunState } from "../currencywars/run";
import type { CwPack } from "../currencywars/sim";
import { characterStats, maxStars } from "../currencywars/stats";
import { emptyTsr, type TsrState } from "../currencywars/trailblazeStore";
import { at47, fe, P47, promotionPack, u47 } from "./fixtures/cw/packs";

const promotion = "Faster-Than-Light Promotion";
function board(name: string, place: "on" | "off", stars: 1 | 2 | 3, rules: string[], items: string[] = []) {
  const s = at47([], { plane: 0, node: 3, environment: null });
  s.strategies = rules.map((name) => ({ name, rarity: "Silver", effect: "", planes: [1] }));
  s[place][0] = u47(1, name, stars, items);
  return s;
}

function fight(s: RunState, pack = promotionPack) {
  const squad = teamPower(s, pack);
  const { input } = buildFight(s, pack, squad, "Combat", () => 0.5);
  return { squad, input, fighter: squad.per[0], ally: input.allies[0] };
}

describe("combat stars", () => {
  it.each(["on", "off"] as const)("resolves Star Shifting before gear, kits, Elation and rules (%s)", (place) => {
    const setup = (stars: 1 | 3, extra: string[]) => board("Pearl", place, stars, [...extra, "Triple Threes"], ["Star Gear"]);
    const s = setup(1, ["Star Shifting"]);
    const promoted = fight(s);
    const natural = fight(setup(3, []));
    expect(promoted.input).toEqual(natural.input);
    expect(promoted.fighter).toEqual({ ...natural.fighter, permanentStar: 1 });
    expect(promoted.fighter.stats.spd).toBeCloseTo(0.05 * 6 + 0.1);
    expect(promoted.fighter.stats.dmg).toBeCloseTo(0.1 * 6);
    expect(promoted.squad.elation).toEqual(natural.squad.elation);
    expect(promoted.ally.stars).toBe(3);
    expect(battle(s, promotionPack)[place][0]?.stars).toBe(1);
    expect(s[place][0]?.stars).toBe(1);
  });

  it.each([1, 2, 3] as const)("keeps the Grassroots Contribution tier when promoted from %i to four stars", (stars) => {
    const { ally } = fight(board("Welt", "on", stars, [promotion, "Grassroots Contribution"]));
    expect(ally.spd).toBeCloseTo(0.35 + 3 * 0.06);
    expect(ally.mit).toBeCloseTo(3 * 0.04);
    expect(ally.stars).toBe(4);
  });

  it.each([1, 2, 3] as const)("keeps the Triple Threes star bonus when promoted from %i to four stars", (stars) => {
    const { ally, fighter } = fight(board("Welt", "off", stars, [promotion, "Triple Threes"]));
    expect(ally.spd).toBeCloseTo(0.35 + 0.1);
    expect(fighter.stats.str).toBeCloseTo(0.05 + 0.25);
    expect(ally.stars).toBe(4);
  });

  it.each(["on", "off"] as const)("uses each available fourth value, including zero (%s)", (place) => {
    const s = board("Welt", place, 2, [promotion]);
    const { fighter, ally } = fight(s);
    expect(ally.stars).toBe(4);
    expect(fighter.sources).toEqual({ strength: "page", hp: "page", spd: "page", healing: "page", shield: "page" });
    expect(fighter.ownStrength).toBe(place === "on" ? 411 : 377);
    expect(ally).toMatchObject({ stars: 4, spd: 0.35, maxHp: 1700, healingStrength: 8, shieldStrength: 0 });
    expect(ally.profile?.moves?.turn?.[0]).toMatchObject({ raw: place === "on" ? 3.2 : 4.5, fourthSource: "page" });
    expect(fighter.measurement!.power).toBeGreaterThan(fight(board("Welt", place, 3, [])).fighter.measurement!.power);
    expect(battle(s, promotionPack)[place][0]?.stars).toBe(2);
  });

  it.each(["on", "off"] as const)("falls back per field for partial fourth-star data (%s)", (place) => {
    const { fighter, ally, squad } = fight(board("Pearl", place, 1, [promotion]));
    expect(ally.stars).toBe(4);
    expect(fighter.sources).toEqual({
      strength: place === "on" ? "ASSUMED fourth Strength" : "page",
      hp: "ASSUMED third star", spd: "page", healing: "ASSUMED third star", shield: "page",
    });
    expect(fighter.ownStrength).toBe(place === "on" ? 285 : 390);
    expect(ally).toMatchObject({ stars: 4, spd: 0, maxHp: 1600, healingStrength: 30, shieldStrength: 16 });
    expect(ally.profile?.moves?.turn?.[0]).toMatchObject({
      raw: place === "on" ? 1.7 : 2.4, fourthSource: place === "on" ? "ASSUMED third star" : "page",
    });
    // Aha's SPD follows the SPD Pearl really acts at: 100 here (this page lists 0% SPD at the fourth star and no
    // "acts at X% SPD"). 2.0.1 expected 80 + 280 / 5: it read "acts at 280% SPD" from a table of its own for every
    // Pearl, on a page that does not say so and in a fight where she acts at 100 (defect 3). Her fourth-star Elation
    // values are checked where they are used, in cw-fight-elation.test.ts.
    expect(squad.elation.ahaSpd).toBe(80 + 100 / 5);
    const out = simulateFight(buildFight(board("Pearl", place, 1, [promotion]), promotionPack, squad, "Combat", () => 0.5).input, () => 0.5);
    expect(out.units.find((u) => u.name === "Aha")?.summon?.spd).toBe(100);
  });

  it("shows a partial fourth page with the same per-field estimates as combat", () => {
    expect(maxStars(promotionPack, "Pearl")).toBe(4);
    const sheet = characterStats(promotionPack, "Pearl", 4);
    const row = (key: string) => sheet.find((r) => r.key === key)!;
    expect(row("onField").total).toBe(285);
    expect(row("onField").parts[0].label).toContain("ASSUMED");
    expect(row("offField").total).toBe(390);
    expect(row("offField").parts[0].label).not.toContain("ASSUMED");
    expect(row("hpAmp").parts[0].label).toContain("ASSUMED");
    expect(row("spdAmp").total).toBe(0);
  });

  it("keeps explicit zero Strength and a zero move distinct from missing fourth values", () => {
    const welt = promotionPack.info!.Welt;
    const pack = { ...promotionPack, info: { Welt: { ...welt, onField: [100, 120, 180, 0],
      abilities: [{ group: "Off Field", list: [{ name: "Zero", types: ["Skill"], effect: "Deals Imaginary DMG equal to 100%/150%/200%/0% of Welt's ATK to one enemy." }] }],
    } } };
    const idle = fight(board("Welt", "on", 1, [promotion]), pack);
    expect(idle.ally).toMatchObject({ hit: 0, idle: true });
    expect(idle.fighter.sources.strength).toBe("page");
    expect(fight(board("Welt", "off", 1, [promotion]), pack).ally.profile?.moves?.turn?.[0].mult).toBe(0);
  });
});

describe("eligibility and offensive Strength", () => {
  it("uses the unweighted median for a missing page, then the built-in value for an empty tier", () => {
    const s = board("Welt", "on", 1, []);
    const peer = { ...P47.info!.Pearl, onField: [130], offField: [140], hp: [300] };
    const missing = fight(s, { ...P47, info: { Pearl: peer } });
    expect(missing.ally).toMatchObject({ idle: false, hit: 1400 });
    expect(missing.fighter.sources.strength).toBe("ASSUMED cost median");
    const empty = fight(s, { ...P47, info: {} });
    expect(empty.ally.hit).toBe(1000);
    expect(empty.fighter.sources.strength).toBe("ASSUMED built-in");
  });

  it("keeps Bond membership but excludes a wrong-position owner from every combat contribution", () => {
    const pack: CwPack = {
      ...promotionPack,
      bonds: [...P47.bonds, { name: "Summon", category: "School", summary: "", members: ["Pearl"], levels: [{ count: 1, tier: "bronze", effect: "Summon Power" }] }],
      info: { ...promotionPack.info, Pearl: { ...P47.info!.Pearl, abilities: [{ group: "Off Field", list: [
        { name: "Debt", types: ["Talent"], effect: "At the start of combat, summons Numby. All allies' ATK increases by 40%." },
      ] }] } },
    };
    const s = board("Welt", "on", 1, []);
    const alone = fight(s, pack);
    const pearl = u47(2, "Pearl", 1, ["Weapon Master", "Trailblaze's Whistle", "Heal Emblem"]);
    s.on[1] = pearl;
    const { input, squad } = fight(s, pack);
    expect(squad.idle).toEqual(["Pearl"]);
    expect(squad.bonds.find((b) => b.bond.name === "Stellaron Hunters")?.count).toBe(2);
    expect(placedBondStates(s, pack).find((b) => b.bond.name === "Heal")?.count).toBe(1);
    expect(squad.kits.map((k) => k.uid)).toEqual([1]);
    expect(squad.summons).toEqual([]);
    expect(squad.squadItems).toEqual(alone.squad.squadItems);
    expect(squad.elation.active).toBe(false);
    expect(squad.express).toBeNull();
    expect(input.allies.some((a) => a.express)).toBe(false);
    expect(input.allies[1]).toMatchObject({ idle: true, hit: 0 });
    const timeline = simulateFight(input, () => 0.5);
    expect(timeline.turns?.some((t) => t.id === "a1")).toBe(false);
    expect(timeline.events.some((e) => e.from === "a1" || e.to === "a1")).toBe(false);
    s.on[1] = null;
    s.off[0] = pearl;
    const active = fight(s, pack).squad;
    expect(active.summons.some((m) => m.name === "Numby")).toBe(true);
    expect(active.squadItems.str).toBeGreaterThan(0);
    expect(active.elation.active).toBe(true);
  });

  it("checks the wearer of combat items before modifying enemies or counting participation", () => {
    const play = (place: "on" | "off") => {
      const s = board("Pearl", place, 1, [], ["Cracking Chip Lv. 3", "Data Copier Lv. 1"]);
      s.on[1] = u47(2, "Welt");
      return { setup: buildFight(s, P47, teamPower(s, P47), "Combat", () => 0.5), after: battle(s, P47) };
    };
    const idle = play("on"), active = play("off");
    expect(idle.setup.weak).toBe(0);
    expect(active.setup.weak).toBeCloseTo(0.16);
    expect(idle.after.rule?.copier).toBeUndefined();
    expect(active.after.rule?.copier).toBe(1);
  });

  it("previews the same Chip and GM Console effects as the fight when the wearer moves", () => {
    const hp = (s: RunState) => fight(s, P47).input.enemies[0].hp;
    const s = board("Pearl", "off", 1, []);
    s.on[1] = u47(2, "Welt");
    const base = hp(s);
    s.off[0]!.items = ["Cracking Chip Lv. 3", "Administrator Glo⬛!?"];
    const equipped = gmAction(s, "hp-");
    const idle = { ...equipped, on: [equipped.off[0], ...equipped.on.slice(1)], off: equipped.off.map(() => null) };
    expect(hp(equipped)).toBeCloseTo(base * 0.84 * 0.75);
    expect(hp(idle)).toBe(base);
    expect(enemyItemEffects(equipped, teamPower(equipped, P47))).toEqual({ weakened: 0.16, gmHp: 75 });
    expect(enemyItemEffects(idle, teamPower(idle, P47))).toEqual({ weakened: 0, gmHp: undefined });
  });

  it("keeps the copied fighter's gear SPD and HP out of the size of its hits", () => {
    const name = "Dan Heng • Imbibitor Lunae";
    const copy = (hp: number, items: string[], stats: TsrState["stats"] = {}) => {
      const pack: CwPack = { ...P47, info: { ...P47.info, [name]: { ...P47.info![name], hp: [hp] } },
        bonds: [{ name: "Twin Dragons' Call", members: [name], category: "Faction", summary: "", levels: [{ count: 1, tier: "bronze", effect: "" }] }] };
      const s = board(name, "on", 1, [], items);
      s.tsr = { ...emptyTsr(), stats };
      return fight(s, pack).input.allies[1];
    };
    const plain = copy(0, []), boosted = copy(50, ["Roller Skates"]);
    expect(plain.name).toBe("Dan Heng • Permansor Terrae");
    expect(boosted.hit).toBe(plain.hit);
    expect(boosted.spd).toBeGreaterThan(plain.spd);
    expect(boosted.maxHp).toBeGreaterThan(plain.maxHp);
    const store = copy(0, [], { spd: 12, mitigation: 30, lucky: 12 });
    expect(store).toMatchObject({ spd: 0.12, mit: 0.3, hit: plain.hit });
    // Task 7 (defect 8): a fighter's rate is the character sheet's, so the base 5% is in it (this said 0.12).
    expect(plain.lucky).toBe(0.05);
    expect(store.lucky).toBeCloseTo(0.05 + 0.12, 12);
    expect(copy(0, [], { on: 10 }).hit).toBe(plain.hit);
    expect(copy(0, [], { off: 10 }).hit).toBeCloseTo(plain.hit * 1.1);
    expect(copy(0, [], { dmgAmp: 10 }).hit).toBeGreaterThan(plain.hit);
  });

  it("keeps display-only HP out of the Top 500 Strength threshold", () => {
    const s = board("Welt", "on", 1, ["Top 500"]);
    const pack = (strength: number): CwPack => ({ ...P47, info: { Welt: { ...P47.info!.Welt, onField: [strength], hp: [100] } } });
    expect(teamPower(s, pack(400)).per[0].power).toBeGreaterThan(500);
    expect(battle(s, pack(400)).rule?.top500).toBeUndefined();
    expect(battle(s, pack(500)).rule?.top500).toBe(1);
  });

  it("does not transfer HP into ordinary hits, rule bonuses, summons or Elation", () => {
    const s = board("Welt", "on", 1, ["Tongue Twister"]);
    s.off[0] = u47(2, "Pearl");
    const withHp = (hp: number) => fight(s, { ...promotionPack, info: { ...promotionPack.info,
      Pearl: { ...promotionPack.info!.Pearl, hp: [hp], abilities: [{ group: "Off Field", list: [
        { name: "Debt", types: ["Talent"], effect: "At the start of combat, summons Numby." },
      ] }] },
    } });
    const a = withHp(0), b = withHp(100);
    expect(b.squad.power).toBeGreaterThan(a.squad.power);
    expect(a.squad.summons[0].power).toBeGreaterThan(0);
    expect(b.input.allies.map((x) => x.hit)).toEqual(a.input.allies.map((x) => x.hit));
    // What an Elation hit is sized from (defect 5): the same with and without the HP.
    expect(a.input.elation!.base.some((x) => x > 0)).toBe(true);
    expect(a.input.elation!.ahaBase).toBeGreaterThan(0);
    expect(b.input.elation).toEqual(a.input.elation);
  });
});

describe("Trailblaze Store", () => {
  function play(stats: TsrState["stats"]) {
    const s = board("Welt", "on", 1, []);
    s.tsr = { ...emptyTsr(), stats };
    const { ally, input } = fight(s, P47);
    const tl = simulateFight({ ...input, enemies: [fe("Wall", 1e8)], limit: 300 }, () => 0.2);
    return {
      ally, first: tl.turns!.find((t) => t.id === "a0")!.t,
      taken: tl.events.find((e) => e.kind === "hit" && e.to === "a0")!.amount!,
      lucky: tl.events.find((e) => e.kind === "hit" && e.from === "a0")!.lucky,
    };
  }
  it("SPD changes turn timing only", () => {
    const plain = play({}), faster = play({ spd: 25 });
    expect(faster.first).toBeCloseTo(plain.first / 1.25);
    expect(faster.ally.hit).toBe(plain.ally.hit);
  });
  it("mitigation reduces incoming damage only", () => {
    const plain = play({}), safer = play({ mitigation: 30 });
    expect(safer.taken).toBeCloseTo(plain.taken * 0.7);
    expect(safer.ally.hit).toBe(plain.ally.hit);
  });
  it("Lucky Strike changes the roll and DMG Amplification still increases hit size", () => {
    const plain = play({}), lucky = play({ lucky: 30 });
    expect(plain.lucky).toBe(false);
    expect(lucky.lucky).toBe(true);
    expect(lucky.ally.lucky - plain.ally.lucky).toBeCloseTo(0.3);
    expect(lucky.ally.hit).toBe(plain.ally.hit);
    expect(play({ dmgAmp: 30 }).ally.hit).toBeGreaterThan(plain.ally.hit);
  });
});
