import { describe, expect, it } from "vitest";
import { readPack } from "../../../scripts/cw-coverage-input";
import { profileFactor, simulateFight, type Profile } from "../currencywars/engine";
import { createKitSizeCache, estimateKit, referenceSample } from "../currencywars/fight/kitSize";
import { GENERIC_ENERGY } from "../currencywars/fight/energy";
import { fieldOf } from "../currencywars/parse";
import type { CwPack } from "../currencywars/sim";
import { kitScale, profileFor } from "../currencywars/profiles";
import { STAGE2_PACK as pack } from "./fixtures/cw/roster-stage2";
import { SP } from "./fixtures/cw/scenarios";

const topaz = profileFor(pack, "Topaz & Numby", 1, "on", 1);
const ref = { limit: 150, spd: 0, enemySpd: 100, boss: true, energy: 0 };
type Ref = typeof ref;

describe("kit estimates on the corrected clock", () => {
  it("smooths the first cast as the opening bonus crosses 20 Energy", () => {
    const f = (energy: number) => profileFactor(topaz, { ...ref, energy });
    // Previously 1 and 4. The nearby estimates still distinguish the two inputs.
    expect(f(20.01)).toBeGreaterThan(f(19.99));
    expect(f(20.01) - f(19.99)).toBeLessThan(0.01);
    expect(f(0)).toBe(1);
    expect(f(40)).toBe(4);
    expect(estimateKit(simulateFight, topaz, { ...ref, energy: 5 })).toEqual({ casts: 0.25, factor: 1.75 });
    // The real turn remains discrete on each side.
    expect([19.99, 20.01].map(energy => referenceSample(simulateFight, topaz, { ...ref, energy }).casts)).toEqual([0, 1]);
  });

  it("smooths turn order when the enemy can hit just before the first cast", () => {
    for (const boss of [true, false]) {
      const f = (spd: number) => profileFactor(topaz, { ...ref, boss, spd });
      // At SPD 99.9 and 100.1 the previous Boss factors were 4 and 1.
      expect(Math.abs(f(-0.001) - f(0.001))).toBeLessThan(0.1);
      expect(f(-0.001)).toBeGreaterThan(f(0.001));
    }
  });

  it("sizes listed moves on a shared 150 AV Boss, independently of the supplied board", () => {
    const p = profileFor(pack, "Jade", 1, "off", 5);
    const k = kitScale(pack, "Jade", 1, "off", 5);
    expect(k.wiki).toBe(true);
    expect(k.power).toBe(profileFactor(p, { ...ref, enemySpd: 105 }));
    expect(k.power).not.toBe(profileFactor(p, { ...ref, limit: 300 }));
    // Serval distinguishes the two possible turn orders. The listed single-target
    // attack is 1.4, plus half the 1.8 Ultimate when the Boss hits before the turn.
    expect(kitScale(SP, "Serval", 1, "on", 4).power).toBeCloseTo(1.4 + 1.8 / 2, 12);
  });

  it("prices the extra cast at its measured damage and retains stated gains including zero", () => {
    // At 200 AV, with no enemy attacks, two turns. With 20 per action the
    // second casts. With zero only the opening bonus helps. With 10 per attack
    // and three turns the third casts. The generic 60 would cast twice there.
    const size = (p: Profile, energy: number, limit = 200) =>
      profileFactor({ ...topaz, ...p }, { ...ref, enemySpd: 20, energy, limit });
    expect(size({ energyPerAction: 20 }, 0)).toBe(2.5);
    expect(size({ energyPerAction: 0 }, 0)).toBe(1);
    expect(size({ energyPerAction: 0 }, 5)).toBe(1 + 0.25 * 3 / 2);
    // By turn three the four attackers also break the Boss. Check the
    // cast times directly, independently of the resulting damage bonus.
    for (const [profile, times] of [[{ energyPerAttack: 10 }, [300]], [{}, [200, 300]]] as const) {
      const cache = createKitSizeCache((input, rng) => {
        const out = simulateFight(input, rng);
        expect(out.events.filter(e => e.kind === "ultimate").map(e => e.t)).toEqual(times);
        return out;
      });
      const p = { ...topaz, ...profile };
      expect(cache.profileFactor(p, { ...ref, limit: 300, enemySpd: 20 })).toBe(size(p, 0, 300));
    }
  });

  it("keys the final estimate by the profile and every reference input in either order", () => {
    const ctx = { ...ref, energy: 19.99, spd: 0.0123 };
    const queries: [Profile, Ref][] = [
      [topaz, ctx], [{ ...topaz, energyPerAction: 0 }, ctx],
      [topaz, { ...ctx, limit: 150.01 }], [topaz, { ...ctx, energy: 19.991 }],
      [topaz, { ...ctx, spd: 0.01231 }], [topaz, { ...ctx, enemySpd: 100.01 }],
      [topaz, { ...ctx, boss: false }],
    ];
    const cache = createKitSizeCache(simulateFight);
    const values = queries.map(([p, r]) => cache.profileFactor(p, r));
    expect(cache.size()).toBe(queries.length);
    expect(values[0]).not.toBe(values[3]);
    cache.reset();
    for (const i of queries.keys()) {
      const j = queries.length - 1 - i;
      expect(cache.profileFactor(...queries[j])).toBe(values[j]);
    }
    expect(cache.size()).toBe(queries.length);
  });

  it("samples a computed SPD grid point once, preserving fractional neighbours and exact cache keys", () => {
    const samples: number[] = [];
    const cache = createKitSizeCache((input, rng) => {
      samples.push(input.allies[0].spd);
      return simulateFight(input, rng);
    });
    const factor = (spd: number) => cache.profileFactor(topaz, { ...ref, spd, enemySpd: 130 });
    const exact = factor(0.3);
    for (const spd of [0.1 + 0.2, 0.7 - 0.4]) {
      expect(factor(spd)).toBe(exact);
      expect(factor(spd)).toBe(exact);
    }
    expect(cache.size()).toBe(3);
    expect(samples).toEqual([0.3, 0.3, 0.3]);
    const below = factor(0.299999);
    expect(below).not.toBe(exact);
    expect(factor(0.299999)).toBe(below);
    expect(samples.slice(3)).toEqual([0.2, 0.3]);
  });

  it("weights both speeds and Energy independently and caches one result for all eight samples", () => {
    // SPD 102.5 is a quarter of the way to 110. Enemy SPD 107.5 and
    // 15 bonus Energy are three quarters of their respective intervals.
    const ctx = { ...ref, spd: 0.025, enemySpd: 107.5, energy: 15 };
    let plays = 0;
    const cache = createKitSizeCache((input, rng) => {
      plays++;
      return simulateFight(input, rng);
    });
    let expected = 0;
    for (const spd of [0, 0.1]) for (const enemySpd of [100, 110]) for (const energy of [0, 20]) {
      const weight = (spd === 0 ? 3 : 1) * (enemySpd === 100 ? 1 : 3) * (energy === 0 ? 1 : 3) / 64;
      expected += weight * referenceSample(simulateFight, topaz, { ...ref, spd, enemySpd, energy }).factor;
    }
    expect(cache.profileFactor(topaz, ctx)).toBeCloseTo(expected, 12);
    expect(cache.profileFactor(topaz, { ...ctx })).toBeCloseTo(expected, 12);
    expect([cache.size(), plays]).toEqual([1, 8]);
  });
});

// Run with CW_KIT_SWEEP=1. CW_PACK optionally supplies the approved snapshot.
// All three estimators see exactly the same requests in the same order.
function sweep(roster: CwPack) {
  const pairs: { label: string; axis: "SPD" | "Energy"; p: Profile; a: Ref; b: Ref }[] = [];
  let profiles = 0;
  for (const { name, cost } of roster.characters) {
    const info = roster.info?.[name];
    if (!info) continue;
    const field = fieldOf(info);
    for (const side of ["on", "off"] as const) {
      if (field !== "both" && side !== field) continue;
      for (const stars of [1, 2, 3]) {
        const p = profileFor(roster, name, stars, side, cost);
        profiles++;
        for (const boss of [false, true]) for (const limit of boss ? [150, 180] : [100, 125, 150]) {
          const r = { ...ref, boss, limit };
          const label = [name, side, stars, boss ? "Boss" : "wave", limit].join(" ");
          for (const spd of [-0.1, 0, 0.1, 0.25, 1 / 3]) {
            pairs.push({ label, axis: "SPD", p, a: { ...r, spd: spd - 0.001 }, b: { ...r, spd: spd + 0.001 } });
          }
          const bonuses = new Set([10, 20, 30, 40, 60, 80, 100]);
          // Include the actual first-cast boundary for other costs on the wiki roster.
          if (p.ult) bonuses.add(p.ult.cost - p.ult.cost * GENERIC_ENERGY.start.value);
          for (const energy of bonuses) {
            pairs.push({ label, axis: "Energy", p, a: { ...r, energy: energy - 0.01 }, b: { ...r, energy: energy + 0.01 } });
          }
        }
      }
    }
  }
  const baseline: number[] = [];
  const compare = (method: "single" | "long" | "rate") => {
    let plays = 0, misses = 0, delta = 0, maxDelta = 0, i = 0;
    // ASSUMED comparison window. Eight countdowns give a base-speed
    // attacker at least eight turns while keeping a whole-roster sweep practical.
    const cache = createKitSizeCache((input, rng) => {
      plays++;
      return simulateFight(input, rng);
    }, method === "rate" ? undefined : (play, p, r) =>
      referenceSample(play, p, { ...r, limit: r.limit * (method === "long" ? 8 : 1) }));
    const query = (p: Profile, r: Ref) => {
      const before = plays;
      const value = cache.profileFactor(p, r);
      if (before !== plays) misses++;
      if (method === "single") baseline.push(value);
      const change = Math.abs(value - baseline[i++]);
      delta += change;
      maxDelta = Math.max(maxDelta, change);
      return value;
    };
    const peak = { SPD: { jump: 0, at: "" }, Energy: { jump: 0, at: "" } };
    let holderSpdJump = 0;
    const start = performance.now();
    for (const { label, axis, p, a, b } of pairs) {
      const x = query(p, a), y = query(p, b);
      const jump = Math.abs(x - y);
      if (p.ult && axis === "SPD") holderSpdJump = Math.max(holderSpdJump, jump);
      if (jump > peak[axis].jump) peak[axis] = { jump, at: `${label} from ${axis === "SPD" ? a.spd : a.energy} (${x} to ${y})` };
    }
    return { method, ms: Math.round(performance.now() - start), profiles, requests: i, plays, misses, retained: cache.size(), meanDelta: delta / i, maxDelta, peak, holderSpdJump };
  };
  return [compare("single"), compare("long"), compare("rate")];
}

it.runIf(process.env.CW_KIT_SWEEP === "1")("compares the single clock, eight clocks and the calculated rate", () => {
  for (const roster of [pack, ...(process.env.CW_PACK ? [readPack(process.env.CW_PACK)] : [])]) {
    const results = sweep(roster);
    console.log(JSON.stringify(results));
    expect(results[2].peak.SPD.jump).toBeLessThan(results[0].peak.SPD.jump);
    expect(results[2].peak.Energy.jump).toBeLessThan(results[0].peak.Energy.jump);
  }
}, 600_000);
