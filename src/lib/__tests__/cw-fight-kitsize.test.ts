import { afterEach, describe, expect, it } from "vitest";
import { kitSizeCacheSize, profileFactor, resetKitSizeCache, simulateFight, type Profile } from "../currencywars/engine";
import { createKitSizeCache, KIT_SIZE_CAPACITY } from "../currencywars/fight/kitSize";
import { kitScale, typicalMoves } from "../currencywars/profiles";
import { buildFight, nodeKind, step, teamPower } from "../currencywars/run";
import { kitCacheOrder, SCENARIOS, SP } from "./fixtures/cw/scenarios";

const caster: Profile = { ult: { cost: 100, aoe: false } };
const variation = (i: number) => ({ limit: 110, spd: 0, boss: true, enemySpd: 20 + i / 10000 });

afterEach(resetKitSizeCache);

describe("reference measurements (defect 13)", () => {
  it("the frozen baseline's enemy SPD collision gives independent results in both orders", () => {
    const { askedFirst96, askedFirst104, dependsOnOrder } = kitCacheOrder();
    expect(askedFirst96.at96).not.toBe(askedFirst96.at104);
    expect(askedFirst104).toEqual(askedFirst96);
    expect(dependsOnOrder).toBe(false);
  });

  it("keeps distinct estimates on either side of the old rounded keys without a whole cast jump", () => {
    const ctx = { limit: 300, spd: 0, boss: false };
    // In a discrete fight, three actions just above base SPD, two just below. At 110 AV the caster
    // gets only one turn and starts at 80 Energy (GENERIC_ENERGY.start, 0.8 × the cost of 100) plus the supplied
    // amount, so it casts before that turn when the amount is at least 20. (Stage 1's start was half the cost, and the
    // pair was 49.99 / 50.01: the same boundary, moved with the start.)
    for (const [low, high] of [
      [{ ...ctx, spd: -0.001 }, { ...ctx, spd: 0.001 }],
      [{ ...ctx, limit: 110, energy: 19.99 }, { ...ctx, limit: 110, energy: 20.01 }],
    ]) {
      const a = profileFactor(caster, low), b = profileFactor(caster, high);
      expect(a).not.toBe(b);
      expect(Math.abs(a - b)).toBeLessThan(0.1);
      const twin = { ...caster, taunt: false };
      expect([profileFactor(twin, high), profileFactor(twin, low)]).toEqual([b, a]);
    }
  });

  it("normalizes defaults once, with the original flat wave and boss measurements", () => {
    const measurements: [number | null, number, boolean][] = [];
    const cache = createKitSizeCache((input, rng) => {
      expect(input).toMatchObject({ flat: true, boss: false, reviveCost: 0 });
      expect(input.allies.map((a) => [a.hit, a.spd, a.lucky, a.energy])).toEqual(Array(4).fill([1, 0, 0, 0]));
      expect(input.enemies.every((e) => e.wave === 1 && e.spd === 100)).toBe(true);
      measurements.push([input.limit, input.enemies.length, !!input.enemies[0].boss]);
      return simulateFight(input, rng);
    });
    const ctx = { limit: null, spd: 0, boss: false };
    expect(cache.profileFactor({}, ctx)).toBe(1);
    expect(cache.profileFactor(undefined, ctx)).toBe(1);
    expect(cache.size()).toBe(0);
    const base = cache.profileFactor(caster, ctx);
    expect(cache.profileFactor({ ...caster }, { ...ctx, limit: 200, enemySpd: 100, energy: 0 })).toBe(base);
    expect(cache.size()).toBe(1);
    cache.profileFactor(caster, { ...ctx, boss: true });
    cache.profileFactor(caster, { ...ctx, limit: 200.01 });
    cache.profileFactor({ counter: { mult: 1 } }, ctx);
    expect(cache.size()).toBe(4);
    expect(measurements).toEqual([[200, 3, false], [200, 1, true], [200.01, 3, false], [200, 3, false]]);
  });

  it("evicts the earliest insertion even after a read, stays bounded and resets", () => {
    let plays = 0;
    const cache = createKitSizeCache((input, rng) => {
      plays++;
      return simulateFight(input, rng);
    });
    const ask = (i: number) => cache.profileFactor(caster, variation(i));
    const first = ask(0);
    for (let i = 1; i < KIT_SIZE_CAPACITY; i++) ask(i);
    expect(cache.size()).toBe(KIT_SIZE_CAPACITY);
    expect(ask(0)).toBe(first);
    // Only variation(0) lands on a grid point. Every other miss samples two
    // enemy speeds. Reads must replay neither, even at capacity.
    const filled = 2 * KIT_SIZE_CAPACITY - 1;
    expect(plays).toBe(filled);
    ask(KIT_SIZE_CAPACITY);
    ask(1);
    expect(plays).toBe(filled + 2);
    expect(ask(0)).toBe(first);
    expect(plays).toBe(filled + 3);
    for (let i = KIT_SIZE_CAPACITY + 1; i <= 2 * KIT_SIZE_CAPACITY; i++) {
      ask(i);
      expect(cache.size()).toBe(KIT_SIZE_CAPACITY);
    }
    cache.reset();
    expect(cache.size()).toBe(0);
  });

  it("rebuilds identical complete seeded fights cold, full, in reverse and after eviction", () => {
    // These real boards shared the same key for Feixiao and Luocha at enemy SPD 95.95 and 100.7.
    const play = (name: string) => {
      const [state, rng] = step(SCENARIOS.find((s) => s.name === name)!.state());
      const { input } = buildFight(state, SP, teamPower(state, SP), nodeKind(state), rng);
      return { hit: input.allies.find((a) => a.name === "Feixiao")!.hit, fight: simulateFight(input, rng) };
    };
    // Rebuilt in stage 2 (defect 10). On the doubled countdown (300) Feixiao's measurement differed between those two
    // boards, which is what made a shared entry visible. On the real one (150) the enemy acts once at either SPD and
    // her measurement is the same number on both, as it is for every character on every scenario board that differs
    // in enemy SPD alone. Two things keep the check able to fail: the same squad at the First Plane Boss (180, one
    // enemy), whose measurement still differs, played in every order with the other two; and a counter kit, which still
    // tells the two SPDs apart at 150, asked in both orders.
    const a = "main-combat-p1-elite", b = "main-affix-lead-by-example", c = "main-boss-p1";
    const cold = new Map([a, b, c].map((name) => { resetKitSizeCache(); return [name, play(name)]; }));
    expect(cold.get(a)!.hit).not.toBe(cold.get(c)!.hit);
    expect(cold.get(b)!.hit).not.toBe(cold.get(c)!.hit);
    const counter = (enemySpd: number) => profileFactor({ counter: { mult: 1 } }, { limit: 150, spd: 0, boss: false, enemySpd });
    resetKitSizeCache();
    const low = counter(95.95), high = counter(100.7);
    expect(low).not.toBe(high);
    resetKitSizeCache();
    expect([counter(100.7), counter(95.95)]).toEqual([high, low]);
    const orders = [[a, b, c], [c, b, a], [b, c, a]];
    for (const order of orders) {
      resetKitSizeCache();
      expect(order.map(play)).toStrictEqual(order.map((name) => cold.get(name)));
    }
    for (const order of orders) {
      for (let i = 0; i < KIT_SIZE_CAPACITY; i++) profileFactor(caster, variation(i));
      expect(kitSizeCacheSize()).toBe(KIT_SIZE_CAPACITY);
      for (const name of order) {
        expect(play(name)).toStrictEqual(cold.get(name));
        expect(play(name)).toStrictEqual(cold.get(name));
        expect(kitSizeCacheSize()).toBe(KIT_SIZE_CAPACITY);
      }
    }
  });

  it("packs sharing pages use their own roster for both move medians and typical growth", () => {
    const measure = (name: string, info: typeof SP.info) => {
      const pack = { characters: SP.characters.filter((c) => c.name === name), info };
      return { moves: typicalMoves(pack), growth: kitScale(pack, "Missing", 3, "on", 2).growth };
    };
    const kafka = measure("Kafka", { ...SP.info }), welt = measure("Welt", { ...SP.info });
    expect(kafka.moves).not.toEqual(welt.moves);
    expect(kafka.growth).not.toBe(welt.growth);
    const a = { ...SP.info }, b = { ...SP.info };
    expect([measure("Kafka", a), measure("Welt", a)]).toEqual([kafka, welt]);
    expect([measure("Welt", b), measure("Kafka", b)]).toEqual([welt, kafka]);
  });
});
