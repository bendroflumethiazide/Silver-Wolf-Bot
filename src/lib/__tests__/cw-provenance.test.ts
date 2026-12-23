import { describe, expect, it } from "vitest";
import { simulateFight, type Profile } from "../currencywars/engine";
import { GENERIC_ENERGY } from "../currencywars/fight/energy";
import { parseCharInfo, type CwCharInfo } from "../currencywars/parse";
import { profileOf } from "../currencywars/profiles";
import { buildFight, teamPower } from "../currencywars/run";
import { at47, fa, fe, P47 } from "./fixtures/cw/packs";

describe("base support and damage stats, defect 4", () => {
  function assemble(base: number, equipment?: string) {
    const info: CwCharInfo = {
      ...P47.info!.Welt, field: "on", hp: [0], spd: [0], baseDmgAmp: base, healing: [base], shield: [base],
      abilities: [{ group: "On Field", list: [{
        name: "Care", types: ["Skill"], effect: "Grants all allies a Shield. Heals all allies.",
      }] }],
    };
    const pack = { ...P47, info: { ...P47.info, Welt: info },
      equipment: { basic: [{ name: "Support", stats: equipment ?? "", tags: [] }], advanced: [] } };
    const s = at47(["Welt"], { plane: 0, node: 3, environment: null, strategies: [] });
    if (equipment) s.on[0]!.items = ["Support"];
    const ally = buildFight(s, pack, teamPower(s, pack), "Combat", () => 0.5).input.allies[0];
    expect(ally).toMatchObject({ maxHp: 1000, healingStrength: base, shieldStrength: base, profile: { heal: 0.12, shield: 0.18 } });
    return ally;
  }

  const fight = (ally: ReturnType<typeof assemble>) => simulateFight({
    allies: [ally], enemies: [fe("Attacker", 1e8, { spd: 125, atk: 500 })],
    limit: 110, reviveCost: 15, boss: false, flat: true,
  }, () => 0.5);

  it("changing all three bases from zero to 500 leaves actual damage, healing and shielding unchanged", () => {
    const low = assemble(0), high = assemble(500);
    expect(high.hit).toBe(low.hit);
    const out = fight(low);
    expect(fight(high)).toEqual(out);
    // Of 500 damage, 180 is absorbed at entry. At AV 100 the recipient gets 120 back.
    expect(out.events.filter(e => e.kind === "hit" && e.to === "a0")).toMatchObject([{ from: "e0", t: 80, amount: 320 }]);
    expect(out.events.filter(e => e.kind === "heal")).toMatchObject([{ from: "a0", to: "a0", t: 100, amount: 120 }]);
    expect(out.events.some(e => e.kind === "hit" && e.from === "a0" && e.to === "e0" && e.amount! > 0)).toBe(true);
  });

  it.each(["Healing Strength", "Shield Strength"])("%s on equipment still scales both shares", label => {
    const geared = assemble(500, label + " 50%");
    expect(geared.support).toBe(0.5);
    const out = fight(geared);
    expect(out.events.filter(e => e.kind === "hit" && e.to === "a0")).toMatchObject([{ t: 80, amount: 230 }]);
    expect(out.events.filter(e => e.kind === "heal")).toMatchObject([{ t: 100, to: "a0", amount: 180 }]);
  });

  it("equipment DMG Amplification still increases a real hit", () => {
    const hit = (item?: string) => fight(assemble(500, item)).events.find(e => e.kind === "hit" && e.from === "a0")!.amount!;
    expect(hit("DMG Amplification 50%") / hit()).toBeCloseTo(1 + 0.5 / (1 + 0.5 / 4), 10);
  });
});

describe("Energy sources and first Ultimate, defect 8", () => {
  function page(cost?: number, gain?: number) {
    const info = parseCharInfo(`{{Currency Wars Character Infobox
|cost = 2
|field = On Field
|ability1 = Card
${cost === undefined ? "" : "|energy1 = " + cost}
}}`)!;
    info.abilities = [{ group: "On Field", list: [
      { name: "Turn", types: ["Skill"], effect: gain === undefined ? "Use during action." : `Skill regenerates ${gain} Energy.` },
      { name: "Card", types: ["Ultimate"], effect: "Deals Imaginary DMG equal to 200% of Welt's ATK to one enemy." },
    ] }];
    return info;
  }
  // Vary initial equipment Energy by one point on either side of each threshold.
  const first = (profile: Profile, energy = 0, attacked = false) => simulateFight({
    allies: [fa("Welt", 1, 0, { energy, profile })],
    enemies: [fe("Enemy", 1e8, { spd: attacked ? 125 : 0, atk: 1 })],
    limit: 500, reviveCost: 15, boss: false, flat: true,
  }, () => 0.5).events.find(e => e.kind === "ultimate" && e.from === "a0")?.t;

  it("keeps separate provenance for the three generic values", () => {
    expect(GENERIC_ENERGY).toMatchObject({
      // Stage 3 (defect 1): the values of stages 1 and 2 (0.5, 30, 10) were set for the doubled countdowns. Each new
      // value keeps the old one's stated basis and writes its own arithmetic beside it.
      start: { status: "ASSUMED", value: 0.8, source: expect.stringMatching(/only stated basis.*code comment.*main game.*0\.5 \+ 30\/100 = 0\.8/) },
      perAction: { status: "ASSUMED", value: 60, source: expect.stringMatching(/No stated source.*30 × 2 = 60/) },
      perHitTaken: { status: "ASSUMED", value: 20, source: expect.stringMatching(/No stated source.*10 × 2 = 20/) },
    });
  });

  // Stage 3: the thresholds below are the stage 3 generic values' (0.8 of the cost, 60, 20); stage 2's were 0.5, 30, 10
  // (cost 120: 59/60 at the start, 29/30 after one action, 49/50 under an attack at 80).
  it("starts at 0.8 of the cost, gains 60 per own action and 20 per incoming hit", () => {
    const p = profileOf(page(120), "Welt", 1, "on");
    expect(p.ult?.cost).toBe(120);
    // 0.8 × 120 = 96: the turn at 100 opens with the Ultimate from 24 more; otherwise 96 + 60 fills it for the next.
    expect([first(p, 23), first(p, 24)]).toEqual([200, 100]);
    expect(first(p)).toBe(200);
    // An enemy hit at 80 gives 20: 96 + 20 + 4 = 120.
    expect([first(p, 3, true), first(p, 4, true)]).toEqual([200, 100]);
    // A cost of 400 (the cap) separates the gain per action: 320 at the start, 380 after one action, 440 after two.
    const big = profileOf(page(400), "Welt", 1, "on");
    expect(big.ult?.cost).toBe(400);
    expect([first(big, 79), first(big, 80)]).toEqual([200, 100]);
    expect([first(big), first(big, 19), first(big, 20)]).toEqual([300, 300, 200]);
  });

  it("uses the listed cost and gain, including an explicit zero gain", () => {
    const p = profileOf(page(160, 20), "Welt", 1, "on");
    expect(p).toMatchObject({ ult: { cost: 160 }, energyPerAction: 20 });
    // 0.8 × 160 = 128, then the listed 20 per action and never the generic 60: 148 after one action, 168 after two.
    // (Stage 2: 80 at the start, so 500 with nothing more and 59/60 for the second turn.)
    expect([first(p), first(p, 11), first(p, 12)]).toEqual([300, 300, 200]);
    expect([first(p, 31), first(p, 32)]).toEqual([200, 100]);
    const zero = profileOf(page(160, 0), "Welt", 1, "on");
    expect(zero.energyPerAction).toBe(0);
    // A listed zero gains nothing: only a start of 128 + 32 fills it (stage 2: 80 + 80).
    expect(first(zero, 31)).toBeUndefined();
    expect(first(zero, 32)).toBe(100);
  });

  it("keeps a listed zero cost distinct from an absent one without guessing a casting rule", () => {
    const zero = page(0), absent = page();
    expect(zero.summaries![0].energy).toBe(0);
    expect(absent.summaries![0].energy).toBeUndefined();
    const p = profileOf(zero, "Welt", 1, "on");
    expect(p.ult).toBeUndefined();
    expect(first(p, 400)).toBeUndefined();
    const typical = profileOf(absent, "Welt", 1, "on");
    expect(typical.ult?.cost).toBe(120);
    // 96 at the start, 156 after one action (stage 2: 60, 90, 120, so 300).
    expect(first(typical)).toBe(200);
  });

  it("does not turn a listed zero into the Elation stand-in Ultimate", () => {
    const casts = (cost?: number) => {
      const profile = profileOf({ ...page(cost), abilities: [] }, "Yao Guang", 1, "on");
      return simulateFight({
        allies: [
          fa("Yao Guang", 1, 0, { profile, energy: 100 }),
          fa("Aha", 0, 0, { summon: { emoji: "🎭", bond: "Elation", spd: 0 } }),
        ],
        elation: { aha: 1, bond: null, base: [100, 0], ahaBase: 100, cartridge: 1 },
        enemies: [fe("Wall", 1e8)], limit: 110, reviveCost: 15, boss: false, flat: true,
      }, () => 0.5).events.filter(e => e.kind === "ultimate").map(e => [e.from, e.t]);
    };
    expect(casts()).toEqual([["a0", 100]]);
    expect(casts(0)).toEqual([]);
  });
});
