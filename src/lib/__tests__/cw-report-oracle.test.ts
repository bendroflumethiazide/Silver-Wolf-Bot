/**
 * A second, deliberately simple reading of a played fight.
 *
 * Everything expected here comes from two places only: the raw events of the stored battle and the run as it stood
 * before the fight. The file restates the payout rules and their numbers itself and imports neither
 * fight/settlement.ts nor the Elation and Express summary functions, so a mistake in those cannot hide in both places.
 * It is compared with what battle() paid and with every count and bonus in the report, across the golden scenarios,
 * the whole seeded runs and extra seeds chosen to reach every node kind.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { battle, nodeKind, type BattleReport, type RunState } from "../currencywars/run";
import type { Timeline } from "../currencywars/timeline";
import { autoplay } from "./fixtures/cw/packs";
import { SCENARIOS, SP, WHOLE_RUNS } from "./fixtures/cw/scenarios";

// The rules, restated. These are the 2.0.1 numbers; the oracle must not read them from the code it checks.
const BASE_INCOME = 6, GOLD_PER_INTEREST = 10, BATTLE_XP = 2, MAX_LEVEL = 10, START_HP = 100;
const STREAK_GOLD = [0, 0, 1, 1, 2, 3];
const HP_LOSS = [[5, 10], [10, 15], [15, 20]]; // per plane: [other nodes, Boss]
const LEVEL_XP: Record<number, number> = { 1: 2, 2: 2, 3: 6, 4: 10, 5: 20, 6: 36, 7: 48, 8: 76, 9: 84 };
const ENCOUNTER_GOLD = { easy: 2, hard: 5 };
const ORE_SOURCES = ["Reward", "Pending ore", "Aha", "Kill", "Trotter"];

const rankOf = (s: RunState) => Number(/^A(\d+)/.exec(s.rank)?.[1] ?? 0);
const has = (s: RunState, name: string) => s.environment?.name === name || s.strategies.some((x) => x.name === name);
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/** The order of the record and who did what: true of every fight, whatever it paid. */
function checkRecord(label: string, tl: Timeline) {
  const units = new Map(tl.units.map((u) => [u.id, u]));
  // The stored record keeps each effect's owner; the Timeline type only promises id and path.
  const effects = new Map(((tl.effects ?? []) as readonly { id: string; path: string; owner?: string }[]).map((x) => [x.id, x]));
  expect((tl.effects ?? []).length, `${label}: an effect is registered twice`).toBe(effects.size);
  expect(units.size, `${label}: a unit id is used twice`).toBe(tl.units.length);
  const ends = tl.events.filter((e) => e.kind === "end");
  expect(ends.length, `${label}: one end event`).toBe(1);
  expect(tl.events.at(-1)!.kind, `${label}: nothing follows the end event`).toBe("end");
  expect(tl.end, `${label}: the fight ends at its end event`).toBe(tl.events.at(-1)!.t);
  const attacks = new Map<number, string>();
  let t = 0, seq = -Infinity;
  for (const e of tl.events) {
    expect(e.t, `${label}: time went back at seq ${e.seq}`).toBeGreaterThanOrEqual(t);
    expect(Number.isInteger(e.seq), `${label}: an event has no sequence number`).toBe(true);
    expect(e.seq!, `${label}: sequence went back at ${e.seq}`).toBeGreaterThan(seq);
    t = e.t; seq = e.seq!;
    if (e.kind !== "hit" && e.kind !== "squadDamage") continue;
    const where = `${label}: ${e.kind} at seq ${e.seq}`;
    expect(units.has(e.from ?? ""), `${where} names no actor of this fight`).toBe(true);
    if (e.kind === "hit") expect(units.has(e.to ?? ""), `${where} names no target of this fight`).toBe(true);
    const effect = effects.get(e.effect ?? "");
    expect(effect, `${where} names no registered effect`).toBeDefined();
    expect(effect!.owner, `${where}: the effect belongs to someone else`).toBe(e.from);
    expect(Number.isInteger(e.attack) && e.attack! > 0, `${where} names no attack`).toBe(true);
    // One attack has one actor. Its carried-over and Break DMG are other effects of the same attack.
    expect(attacks.get(e.attack!) ?? e.from, `${where}: attack ${e.attack} is shared by two actors`).toBe(e.from);
    attacks.set(e.attack!, e.from!);
    expect(e.amount! >= 0 && Number.isFinite(e.amount), `${where} has no amount`).toBe(true);
  }
}

/** What happened, counted from the events alone. */
function read(tl: Timeline) {
  const units = new Map(tl.units.map((u) => [u.id, u]));
  const path = new Map((tl.effects ?? []).map((x) => [x.id, x.path]));
  const enemies = tl.units.filter((u) => u.side === "enemy");
  const allies = tl.units.filter((u) => u.side === "ally");
  const hp = new Map(enemies.map((u) => [u.id, u.initialHp ?? u.maxHp]));
  const dead = new Set<string>();
  const dealt = new Map(allies.map((u) => [u.id, 0]));
  const kills: number[] = [], fuelled: { tp: number; event: number }[] = [], participants: string[] = [];
  let falls = 0, penalty = 0, squadHp = 0, ultimates = 0, breaks = 0, collisions = 0, fuel = 0, rails = 0, lastRail = 0;
  let instants = 0, lucky = 0, elationDmg = 0, squadDmg = 0, peak = 0, mmr: number | undefined, oreAt: number | undefined, elation = false;
  for (const e of tl.events) {
    penalty += e.av ?? 0;
    if (e.mmr !== undefined) mmr = e.mmr;
    const from = units.get(e.from ?? ""), to = units.get(e.to ?? "");
    if (e.kind === "punchline" || e.kind === "aha" || e.kind === "elation") elation = true;
    if (e.kind === "fall") falls++;
    if (e.kind === "squadDamage") squadHp += e.amount!;
    if (e.kind === "ultimate" && e.from) ultimates++;
    if (e.kind === "break") breaks++;
    if (e.kind === "collision") { collisions++; fuel += e.fuel ?? 0; if (e.fuel) fuelled.push({ tp: e.fuel, event: e.seq! }); }
    if (e.kind === "rail") { rails++; lastRail = e.stacks ?? lastRail; }
    if (e.kind === "aha") instants++;
    if (e.kind === "punchline") peak = Math.max(peak, e.punchline ?? 0);
    if (e.kind === "ore") oreAt ??= e.seq;
    if (e.kind === "elation" && from && !from.summon && !participants.includes(from.name)) participants.push(from.name);
    if (e.kind === "kill" && to?.side === "enemy") { dead.add(to.id); kills.push(e.seq!); }
    if (e.kind === "heal" && to?.side === "enemy") hp.set(to.id, hp.get(to.id)! + e.amount!);
    if (e.kind === "hit" && to?.side === "enemy") {
      hp.set(to.id, hp.get(to.id)! - e.amount!);
      if (from?.side !== "ally") continue;
      dealt.set(from.id, dealt.get(from.id)! + e.amount!);
      squadDmg += e.amount!;
      if (path.get(e.effect ?? "") === "elation") { elationDmg += e.amount!; if (e.lucky) lucky++; }
    }
  }
  const end = tl.events.at(-1)!.t;
  const total = enemies.reduce((n, u) => n + u.maxHp, 0);
  const standing = enemies.reduce((n, u) => n + (dead.has(u.id) ? 0 : Math.max(0, hp.get(u.id)!)), 0);
  const won = dead.size === enemies.length;
  return {
    won, kills, falls, penalty, end, squadHp, ultimates, breaks, dealt: allies.map((u) => dealt.get(u.id)!),
    avLeft: tl.limit === null ? null : Math.max(0, tl.limit - penalty - end),
    cleared: won ? 1 : Math.max(0, Math.min(0.99, 1 - standing / (total || 1))),
    collisions, fuel, fuelled, rails, lastRail,
    elation, instants, lucky, elationDmg, squadDmg, peak, mmr, oreAt, participants,
  };
}

const tally = {
  fights: 0, kinds: {} as Record<string, number>, wins: 0, losses: 0, saved: 0, elation: 0, express: 0,
  seen: new Set<string>(), exact: { gold: 0, hp: 0, tp: 0, xp: 0 }, others: new Set<string>(),
};
const saw = (what: string, when: unknown) => { if (when) tally.seen.add(what); };

/** Compare one settled battle with the oracle's reading of its events and of the run before it. */
function check(label: string, before: RunState, after: RunState) {
  const report: BattleReport = after.last!;
  const tl = report.timeline!;
  const pays = report.payments!;
  const kind = nodeKind(before);
  const f = read(tl);
  checkRecord(label, tl);
  expect(report.kind, `${label}: node kind`).toBe(kind);
  tally.fights++;
  tally.kinds[kind] = (tally.kinds[kind] ?? 0) + 1;

  // ---- the fight's own counts
  const c = report.combat!;
  expect({ won: c.won, kills: c.kills, falls: c.falls, penalty: c.penalty, end: c.end, avLeft: c.avLeft, squadHpHits: c.squadHpHits, ultimates: c.ultimates, breaks: c.breaks },
    `${label}: counts`).toEqual({ won: f.won, kills: f.kills.length, falls: f.falls, penalty: f.penalty, end: f.end, avLeft: f.avLeft, squadHpHits: f.squadHp, ultimates: f.ultimates, breaks: f.breaks });
  expect(c.dealt.length, `${label}: one damage total per squad member`).toBe(f.dealt.length);
  c.dealt.forEach((n, i) => expect(near(n, f.dealt[i]), `${label}: damage dealt by squad member ${i}: ${n} against ${f.dealt[i]}`).toBe(true));
  expect(near(c.cleared, f.cleared), `${label}: share cleared ${c.cleared} against ${f.cleared}`).toBe(true);
  saw("falls", f.falls); saw("kills", f.kills.length); saw("penalty", f.penalty); saw("Squad Life Assassin", f.squadHp);
  saw("no countdown", f.avLeft === null); saw("Action Value left", f.avLeft); saw("countdown ran out", f.avLeft === 0);

  // ---- Elation and the Express
  if (f.elation) {
    const el = report.elation!;
    expect(el, `${label}: an Elation fight has an Elation report`).toBeDefined();
    expect({ instants: el.instants, hiddenMmr: el.hiddenMmr, ore: el.ore, luckyStrikes: el.luckyStrikes, damage: el.damage, punchlinePeak: el.punchlinePeak, participants: el.participants },
      `${label}: Elation`).toEqual({ instants: f.instants, hiddenMmr: f.mmr, ore: f.oreAt !== undefined, luckyStrikes: f.lucky, damage: Math.round(f.elationDmg), punchlinePeak: f.peak, participants: f.participants });
    expect(near(el.share, f.squadDmg > 0 ? f.elationDmg / f.squadDmg : 0), `${label}: Elation share`).toBe(true);
    tally.elation++;
    saw("Aha Instant", f.instants); saw("Hidden MMR", f.mmr); saw("Elation ore", f.oreAt !== undefined); saw("Elation Lucky Strike", f.lucky);
  } else expect(report.elation, `${label}: no Elation event, no Elation report`).toBeUndefined();
  expect(f.rails === 0 ? 0 : f.lastRail, `${label}: Light Rail stacks count the rail events`).toBe(f.rails);
  if (report.express) {
    expect(report.express, `${label}: Express`).toEqual({ collisions: f.collisions, fuel: f.fuel, rail: f.rails });
    tally.express++;
    saw("Express Fuel", f.fuel); saw("Light Rail", f.rails); saw("collision", f.collisions);
  } else expect(f.collisions + f.rails, `${label}: a crash with no Express report`).toBe(0);

  // ---- the result
  const saved = !!report.saved;
  if (saved) {
    expect(f.won, `${label}: Woof Woof Dan saved a fight that was won`).toBe(false);
    expect(before.escapade?.variant.startsWith("wd-"), `${label}: saved without Woof Woof Dan`).toBe(true);
    tally.saved++;
  }
  const won = kind === "Reward" || f.won || saved;
  expect(report.won, `${label}: result`).toBe(won);
  expect(near(report.cleared, won ? 1 : f.cleared), `${label}: reported progress`).toBe(true);
  if (won) tally.wins++; else tally.losses++;
  const streak = kind === "Reward" ? before.streak : won ? before.streak + 1 : has(before, "Obstinate") ? before.streak : 0;
  expect(after.streak, `${label}: win streak`).toBe(streak);
  expect(after.stats.wins - before.stats.wins, `${label}: wins counted`).toBe(won && kind !== "Reward" ? 1 : 0);
  expect(after.stats.losses - before.stats.losses, `${label}: losses counted`).toBe(won ? 0 : 1);

  // ---- gold
  const adv = before.advantage ?? [];
  const interest = Math.min(before.interestCap, Math.floor(before.gold / GOLD_PER_INTEREST));
  let streakGold = won && kind !== "Reward" ? STREAK_GOLD[Math.min(streak, 5)] : 0;
  if (adv.includes("fauna") && streak >= 6 && won) streakGold = Math.max(streakGold, 4);
  if (adv.includes("claims") && kind !== "Reward" && streak === 0) streakGold = Math.max(streakGold, 1);
  const loot = has(before, "Economic Hyperheat") || has(before, "Economic Overheat");
  let drops = 0;
  if (kind === "Encounter" && won && before.encounter) drops = ENCOUNTER_GOLD[has(before, "Complimentary Upgrade") ? "hard" : before.encounter];
  if (kind === "Reward") {
    // The amount is a roll, so only its range comes from the starting conditions.
    drops = report.gold.drops;
    expect(Number.isInteger(drops) && drops >= 2 && (loot || drops <= 4), `${label}: Reward gold ${drops}`).toBe(true);
  }
  expect(report.gold, `${label}: gold`).toEqual({ base: BASE_INCOME, streak: streakGold, interest, drops });
  const only = (source: string) => pays.filter((p) => p.source === source);
  const one = (source: string, key: "gold" | "hp", amount: number) =>
    expect(only(source).map((p) => p[key]), `${label}: ${source}`).toEqual(amount ? [amount] : []);
  one("Base income", "gold", BASE_INCOME); one("Interest", "gold", interest); one("Streak", "gold", streakGold);
  expect(only(kind).filter((p) => p.gold !== undefined).map((p) => p.gold), `${label}: ${kind} gold`).toEqual(drops ? [drops] : []);

  // ---- Squad HP
  const boss = kind === "Boss";
  const base = HP_LOSS[before.plane][boss ? 1 : 0];
  const band = Math.max(0.05, Math.min(0.95, f.cleared));
  const short = !won && band < 0.5 && ((boss && rankOf(before) >= 3) || (kind === "Encounter" && rankOf(before) >= 4)) ? 2 : 1;
  const charge = won ? 0 : Math.round(short * (base + Math.round((1 - band) * base)) * (adv.includes("safety") ? 0.9 : 1)
    * (has(before, "Cost of Expansion") ? 2 : 1) * (has(before, "Resolution: Planet of Entertainment") ? 2 : 1)) + (has(before, "Obstinate") ? 5 : 0);
  const direct = Math.min(before.hp, f.squadHp);
  const hpLost = Math.min(before.hp, direct + charge);
  expect(report.hpLost, `${label}: Squad HP lost`).toBe(hpLost);
  one("Squad Life Assassin", "hp", -direct); one("Uncleared node", "hp", direct - hpLost);
  saw("Squad HP charged", hpLost > direct); saw("short of the minimum progress", short > 1);

  // ---- the bonuses that read the remaining Action Value and the falls
  const left = won ? f.avLeft ?? 0 : 0;
  const maxHp = after.maxHp ?? START_HP;
  const alive = before.hp - hpLost > 0 && kind !== "Reward";
  const surplus = alive && has(before, "Surplus Value") && left > 0 ? Math.min(4, Math.floor(left / 30)) : 0;
  const noDamage = alive && has(before, "Cleared With No DMG Taken") && !f.falls ? 1 : 0;
  const costControl = alive && has(before, "Cost Control") && left > 0 ? Math.min(8, Math.floor(left / 10)) : 0;
  const victory = adv.includes("victory") && boss && won && before.plane === HP_LOSS.length - 1 && left >= 100 ? Math.round(maxHp * 0.4) : 0;
  one("Surplus Value", "gold", surplus); one("Cleared With No DMG Taken", "gold", noDamage);
  saw("Surplus Value", surplus); saw("Cleared With No DMG Taken", noDamage);
  // A heal pays what fits under Max HP, so it is checked where it stands in the order of payment.
  let hp = before.hp, top = hp;
  const healed = { "Cost Control": 0, "Victory Commendation": 0 };
  for (const p of pays) {
    if (p.source === "Cost Control" || p.source === "Victory Commendation") {
      const due = p.source === "Cost Control" ? costControl : victory;
      expect(p.hp, `${label}: ${p.source} with ${hp} of ${maxHp} Squad HP`).toBe(Math.min(due, maxHp - hp));
      healed[p.source]++;
      saw(p.source, true);
    }
    hp += p.hp ?? 0;
    top = Math.max(top, hp);
    expect(Number.isInteger(hp), `${label}: Squad HP is a whole number after ${p.source}`).toBe(true);
  }
  for (const [source, due] of [["Cost Control", costControl], ["Victory Commendation", victory]] as const) {
    expect(healed[source], `${label}: ${source} paid more than once or when not due`).toBeLessThanOrEqual(due ? 1 : 0);
    if (due && !healed[source]) expect(top, `${label}: ${source} was due and the squad was not at full HP`).toBe(maxHp);
  }

  // ---- XP, Trailblaze Power and ores
  let toMax = -before.xp;
  for (let level = before.level; level < MAX_LEVEL; level++) toMax += LEVEL_XP[level];
  const battleXp = before.level >= MAX_LEVEL ? -before.xp : Math.min(BATTLE_XP, toMax);
  expect(only("Battle XP").map((p) => p.xp), `${label}: Battle XP`).toEqual(battleXp ? [battleXp] : []);
  expect(report.xp, `${label}: reported XP`).toBe(pays.reduce((n, p) => n + (p.xp ?? 0), 0));
  expect(only("Express Fuel").map((p) => ({ tp: p.tp, event: p.event })), `${label}: Express Fuel, one payment per crash`).toEqual(kind === "Reward" ? [] : f.fuelled);
  expect(only("Aha").map((p) => p.event), `${label}: the Elation ore points at its event`).toEqual(f.oreAt === undefined ? [] : [f.oreAt]);
  const killOre = only("Kill").map((p) => p.event!);
  expect(new Set(killOre).size, `${label}: two ores for one kill`).toBe(killOre.length);
  killOre.forEach((seq) => expect(f.kills, `${label}: an ore for a kill that is not in the record`).toContain(seq));
  if (!before.oreOnKill) expect(killOre, `${label}: kill ores without the rule`).toEqual([]);
  else if (before.oreOnKill >= 1) expect(killOre, `${label}: a certain ore for every kill`).toEqual(f.kills);
  saw("ore for a kill", killOre.length);
  expect(only("Trotter").length, `${label}: Trotter ore`).toBe(report.trotter && won ? 1 : 0);
  if (kind === "Reward") {
    if (!loot) expect(only("Reward").filter((p) => p.items).length, `${label}: Reward ores`).toBe(2);
    expect(only("Pending ore").flatMap((p) => p.items), `${label}: pending ores`).toEqual(before.pendingOres ?? []);
  } else expect(only("Reward").length + only("Pending ore").length, `${label}: Reward payments outside a Reward node`).toBe(0);
  const oreDrops = pays.filter((p) => ORE_SOURCES.includes(p.source) && p.items && p.gold === undefined);
  expect(report.ores ?? [], `${label}: every ore has its payment`).toEqual(oreDrops.flatMap((p) => p.items));

  // ---- the ledger: the payments are exactly what changed
  const delta = {
    gold: after.gold - before.gold, hp: after.hp - before.hp, tp: (after.tsr?.tp ?? 0) - (before.tsr?.tp ?? 0),
    xp: after.xp - before.xp + Array.from({ length: after.level - before.level }, (_, i) => LEVEL_XP[before.level + i]).reduce((a, b) => a + b, 0),
  };
  const heals = only("Cost Control").concat(only("Victory Commendation")).reduce((n, p) => n + (p.hp ?? 0), 0);
  const known = {
    gold: { "Base income": BASE_INCOME, Interest: interest, Streak: streakGold, [kind]: drops, "Surplus Value": surplus, "Cleared With No DMG Taken": noDamage } as Record<string, number>,
    // The two heals were checked above against the HP they met; here they count as paid.
    hp: { "Squad Life Assassin": -direct, "Uncleared node": direct - hpLost, "Cost Control": heals, "Victory Commendation": 0 } as Record<string, number>,
    tp: { "Express Fuel": kind === "Reward" ? 0 : f.fuel } as Record<string, number>,
    xp: { "Battle XP": battleXp } as Record<string, number>,
  };
  for (const key of ["gold", "hp", "tp", "xp"] as const) {
    const paying = pays.filter((p) => p[key] !== undefined);
    expect(paying.reduce((n, p) => n + p[key]!, 0), `${label}: the ${key} payments add up to the change`).toBe(delta[key]);
    const others = paying.filter((p) => !(p.source in known[key]));
    others.forEach((p) => tally.others.add(`${key}: ${p.source}`));
    if (others.length) continue;
    // Every source is one the oracle works out for itself, so the whole change is predicted from events and starting conditions.
    expect(delta[key], `${label}: ${key} predicted from the events`).toBe(Object.values(known[key]).reduce((n, v) => n + v, 0));
    tally.exact[key]++;
  }
  const bag = [...before.bag];
  for (const p of pays) {
    for (const item of p.consumed ?? []) {
      expect(bag, `${label}: ${p.source} used up ${item}, which was not in the bag`).toContain(item);
      bag.splice(bag.indexOf(item), 1);
    }
    bag.push(...(p.items ?? []));
  }
  expect([...after.bag].sort(), `${label}: the item payments add up to the bag`).toEqual(bag.sort());
  return { report, f };
}

const rule = (name: string) => ({ name, effect: "", rarity: "Silver" as const, planes: [1, 2, 3] });
const scenario = (name: string) => SCENARIOS.find((s) => s.name === name)!.state();
const settle = (label: string, before: RunState) => check(label, before, battle(before, SP));

describe("the report against an independent reading of the events", () => {
  it("imports neither the settlement nor the Elation and Express summaries", () => {
    const imports = readFileSync(join(process.cwd(), "src/lib/__tests__/cw-report-oracle.test.ts"), "utf8").match(/^import .*$/gm)!;
    expect(imports.length).toBeGreaterThan(4);
    for (const line of imports) {
      expect(line).not.toMatch(/settlement/);
      expect(line).not.toMatch(/Summary/);
      if (/currencywars\/timeline/.test(line)) expect(line).toMatch(/^import type /);
    }
  });

  it("every golden scenario", () => {
    for (const s of SCENARIOS) settle(s.name, s.state());
    expect(tally.fights).toBe(SCENARIOS.length);
  });

  it("the whole seeded runs, battle by battle", () => {
    for (const run of WHOLE_RUNS) {
      let n = 0;
      const end = run.play((after, before) => check(`${run.name} #${++n}`, before, after));
      expect(n, run.name).toBeGreaterThan(10);
      expect(end.result, run.name).not.toBeNull();
    }
  }, 120_000);

  it("extra seeds: every node kind, won and lost", () => {
    const from = { ...tally.kinds }, losses = tally.losses;
    for (const [seed, rank, smart] of [["oracle-1", "A0-1", true], ["oracle-2", "A2-1", true], ["oracle-3", "A3-1", true], ["oracle-4", "A2-1", false], ["oracle-5", "A0-1", false]] as const) {
      let n = 0;
      autoplay(seed, rank, smart, (after, before) => check(`${seed} ${rank} #${++n}`, before, after));
    }
    for (const kind of ["Reward", "Strategy", "Combat", "Encounter", "Boss"])
      expect((tally.kinds[kind] ?? 0) - (from[kind] ?? 0), `${kind} nodes in the extra seeds`).toBeGreaterThan(0);
    expect(tally.losses, "lost fights in the extra seeds").toBeGreaterThan(losses);
  }, 120_000);

  it("the bonuses behind the remaining Action Value, at each starting condition", () => {
    const rules = [rule("Surplus Value"), rule("Cost Control"), rule("Cleared With No DMG Taken")];
    // Max HP that is not a multiple of 5: 40% of it is not a whole number.
    for (const maxHp of [100, 108, 109, 112]) for (const hp of [20, maxHp - 30, maxHp - 3, maxHp]) {
      const { report, f } = settle(`rewards ${hp}/${maxHp}`, { ...scenario("main-boss-p3-rewards"), strategies: rules, advantage: ["victory"], maxHp, hp });
      expect(f.avLeft).toBeGreaterThanOrEqual(100);
      expect(report.payments!.some((p) => p.source === "Victory Commendation")).toBe(hp < maxHp - 8);
    }
    // Inside the last 100 Action Value the Commendation is not due, and the other bonuses shrink with what is left.
    const late = settle("late win", { ...scenario("main-boss-p3"), strategies: rules, advantage: ["victory"], hp: 20 });
    expect(late.f.avLeft).toBeLessThan(100);
    expect(late.report.payments!.some((p) => p.source === "Victory Commendation")).toBe(false);
    // A lost fight has no Action Value to pay from, whatever the clock showed.
    for (const name of ["main-boss-p3-loss", "main-revive35-falls"]) {
      const lost = settle(`${name} with rules`, { ...scenario(name), strategies: rules, advantage: ["victory"] });
      if (lost.report.won) continue;
      expect(lost.report.payments!.filter((p) => ["Surplus Value", "Cost Control", "Victory Commendation"].includes(p.source))).toEqual([]);
    }
    for (const chance of [1, 0.5, 0]) settle(`ore on kill ${chance}`, { ...scenario("main-ore-on-kill"), oreOnKill: chance });
  });

  it("a fight Woof Woof Dan saves is paid as a win and still counted as it was played", () => {
    const start = scenario("main-boss-p3-loss");
    const saves = { ...start, strategies: [rule("Surplus Value"), rule("Cost Control")], escapade: { ...start.escapade!, companion: "Woof Woof Dan", variant: "wd-each", savesUsed: [] } };
    const { report, f } = settle("saved loss", saves);
    expect([f.won, report.won, report.saved, report.hpLost]).toEqual([false, true, true, 0]);
    expect(report.combat!.cleared).toBeLessThan(1);
    // The save is spent: the same plane is not saved twice.
    const again = settle("save already used", { ...saves, escapade: { ...saves.escapade, savesUsed: [start.plane] } });
    expect([again.report.won, !!again.report.saved]).toEqual([false, false]);
    expect(again.report.hpLost).toBeGreaterThan(0);
  });

  it("covered what it claims to cover", () => {
    for (const what of ["falls", "kills", "penalty", "Squad Life Assassin", "no countdown", "Action Value left", "countdown ran out", "Aha Instant", "Hidden MMR",
      "Elation ore", "Elation Lucky Strike", "Express Fuel", "Light Rail", "collision", "Squad HP charged", "Surplus Value", "Cost Control",
      "Victory Commendation", "Cleared With No DMG Taken", "ore for a kill"]) expect([...tally.seen], what).toContain(what);
    expect(tally.elation).toBeGreaterThan(5);
    expect(tally.express).toBeGreaterThan(5);
    expect(tally.losses).toBeGreaterThan(5);
    expect(tally.saved).toBe(1);
    // Fights whose whole change in a resource the oracle predicted with no other source involved: all of them for
    // gold, Squad HP and XP. Only the Trailblaze Power paid after a combat by the Store's own rules is outside it.
    expect([...tally.others], "payment sources the oracle does not work out").toEqual(["tp: Trailblaze Power"]);
    expect(tally.exact).toMatchObject({ gold: tally.fights, hp: tally.fights, xp: tally.fights });
    expect(tally.exact.tp).toBeGreaterThan(tally.fights / 2);
    expect(tally.fights).toBeGreaterThan(150);
  });
});
