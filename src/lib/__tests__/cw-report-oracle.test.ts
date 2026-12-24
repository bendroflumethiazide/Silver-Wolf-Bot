/**
 * A second, deliberately simple reading of a played fight.
 *
 * Everything expected here comes from two places only: the raw events of the stored battle and the run as it stood
 * before the fight. The file restates the payout rules and their numbers itself and imports neither
 * fight/settlement.ts nor the Elation and Express summary functions, so a mistake in those cannot hide in both places.
 * It is compared with what battle() paid and with every count and bonus in the report, across the golden scenarios,
 * the whole seeded runs and extra seeds chosen to reach every node kind.
 *
 * The rolls made after a fight (Reward gold, which ore, which piece of equipment, whether a kill drops an ore) are
 * seeded. To know them without asking the code that pays them, the oracle plays the same seed again up to the end of
 * the fight, requires that replay to be the stored record event for event, and then draws the rolls itself in the
 * order the rules below state. Each resource is then compared as an ordered list of (source, amount): a payment that
 * moves from one source to another, or that the oracle did not expect, fails even when the totals agree. Items are
 * compared grant by grant with their names, and the characters the squad holds and the equipment it wears are compared
 * before and after: no rule restated here changes either, so a payment that names one, or a run that differs, fails.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { simulateFight } from "../currencywars/engine";
import { chooseProtagonist, eligible } from "../currencywars/plotArmor";
import { advance, battle, buildFight, chooseEnvironment, choosePlotArmor, newRun, nodeKind, pickStrategy, pickSupply, pickTea, skipSupply, step, teamPower, type BattleReport, type RunState } from "../currencywars/run";
import type { CwPack } from "../currencywars/sim";
import type { Timeline } from "../currencywars/timeline";
import { autoplay, P47, PACK, play47, prepare } from "./fixtures/cw/packs";
import { SCENARIOS, SP, WHOLE_RUNS } from "./fixtures/cw/scenarios";
import { ELATION_PACK, STAGE2_PACK } from "./fixtures/cw/roster-stage2";
import { buildStage2, type Stage2Record } from "./fixtures/cw/scenarios-stage2";

// The rules, restated. These are the 2.0.1 numbers; the oracle must not read them from the code it checks.
const BASE_INCOME = 6, GOLD_PER_INTEREST = 10, BATTLE_XP = 2, MAX_LEVEL = 10, START_HP = 100;
const STREAK_GOLD = [0, 0, 1, 1, 2, 3];
const HP_LOSS = [[5, 10], [10, 15], [15, 20]]; // per plane: [other nodes, Boss]
const LEVEL_XP: Record<number, number> = { 1: 2, 2: 2, 3: 6, 4: 10, 5: 20, 6: 36, 7: 48, 8: 76, 9: 84 };
const ENCOUNTER = { easy: { gold: 2, item: false }, hard: { gold: 5, item: true } };
const REWARD_GOLD = [2, 4], REWARD_ORES = 2;
const ORES = ["White", "Blue", "Gold", "Prismatic"].map((tier) => `${tier} Crystal Ore`);
const ORE_ODDS = [[0.6, 0.3, 0.09, 0.01], [0.4, 0.4, 0.17, 0.03], [0.25, 0.4, 0.3, 0.05]]; // per plane
const STORE_BOND = "Trailblaze Silver Rail";
const STORE_INCOME = [[2, 20], [4, 45], [6, 75], [8, 125], [10, 225]]; // placed Bond members → Trailblaze Power after a combat
// Stage 2 (defect 3): the node's type and the classes of the enemies fought there, restated as two separate things.
// The layout below is the one a run starts with; a run that changed its own (War Frontier, Personal Accident Insurance,
// Planet of Entertainment) carries it in `layout`.
const PLANES = [
  ["Reward", "Reward", "Strategy", "Combat", "Supply", "Combat", "Encounter", "Reward", "Boss"],
  ["Combat", "Strategy", "Supply", "Combat", "Encounter", "Reward", "Boss"],
  ["Combat", "Strategy", "Supply", "Combat", "Encounter", "Reward", "Boss"],
];
const ASSASSINS = ["Time Assassin", "Squad Life Assassin"];
const FIVE = "normal:1 normal:1 normal:1 normal:2 normal:2";
/** Enemies by class and wave. An Encounter is ordinary waves; only a Boss node has a Boss enemy, and it has nothing else. */
const OPPOSITION: Record<string, string> = { Boss: "boss:1", Reward: "normal:1 normal:1 normal:2 normal:2", Strategy: FIVE, Combat: FIVE, Encounter: FIVE };
const LAST_COMBAT = "normal:1 normal:1 normal:2 normal:2 elite:2 elite:2";
const CYCLE = 100;
/** One-star copies in a character of each star. */
const COPIES: Record<number, number> = { 1: 1, 2: 3, 3: 9 };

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
  // Counters (stage 2, defect 1), read from the events alone: a "counter" event opens each one. It is a new attack of
  // an ally through that ally's own Counter effect, it answers an attack an enemy has already made on the squad, no
  // attack is answered twice by the same Counter, and it aims at the enemy that made that attack (a record may name
  // another enemy only where it says the attacker was gone). Every hit of a Counter effect belongs to an attack opened
  // this way, and the first of them lands on the enemy the event names.
  const enemyAttacks = new Map<number, string>();
  const counters = new Map<number, { from: string; to: string; hits: number }>();
  const answered = new Set<string>();
  let t = 0, seq = -Infinity;
  for (const e of tl.events) {
    expect(e.t, `${label}: time went back at seq ${e.seq}`).toBeGreaterThanOrEqual(t);
    expect(Number.isInteger(e.seq), `${label}: an event has no sequence number`).toBe(true);
    expect(e.seq!, `${label}: sequence went back at ${e.seq}`).toBeGreaterThan(seq);
    t = e.t; seq = e.seq!;
    if (e.kind === "counter") {
      const where = `${label}: Counter at seq ${e.seq}`;
      const effect = effects.get(e.effect ?? "");
      expect(units.get(e.from ?? "")?.side, `${where} is not an ally's`).toBe("ally");
      expect(units.get(e.to ?? "")?.side, `${where} aims at no enemy`).toBe("enemy");
      expect(effect?.path, `${where} names no Counter effect`).toBe("counter");
      expect(effect!.owner, `${where}: the Counter effect belongs to someone else`).toBe(e.from);
      expect(Number.isInteger(e.attack) && e.attack! > 0 && !attacks.has(e.attack!) && !counters.has(e.attack!), `${where} does not open a new attack`).toBe(true);
      expect(enemyAttacks.has(e.answers ?? -1), `${where} answers no attack an enemy made on the squad`).toBe(true);
      expect(answered.has(`${e.effect}|${e.answers}`), `${where}: attack ${e.answers} is answered twice`).toBe(false);
      answered.add(`${e.effect}|${e.answers}`);
      if (!/no attacker left/.test(e.text ?? "")) expect(e.to, `${where} aims at someone other than its attacker`).toBe(enemyAttacks.get(e.answers!));
      expect(Number.isInteger(e.stacks) && e.stacks! >= 1, `${where} counted no attack`).toBe(true);
      counters.set(e.attack!, { from: e.from!, to: e.to!, hits: 0 });
      continue;
    }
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
    // The HP an ability costs is paid by its owner and by nobody else (stage 2: every ability with a cost has its own effect).
    if (effect!.path === "self-cost") expect(e.to, `${where}: an HP cost is paid by someone other than its owner`).toBe(e.from);
    if (e.kind === "hit" && units.get(e.from!)?.side === "enemy" && units.get(e.to!)?.side === "ally" && effect!.path === "enemy") enemyAttacks.set(e.attack!, e.from!);
    if (e.kind === "hit" && effect!.path === "counter") {
      const opened = counters.get(e.attack!);
      expect(opened?.from, `${where}: a Counter hit with no Counter opened for it`).toBe(e.from);
      if (opened!.hits++ === 0) expect(e.to, `${where}: the Counter's first hit misses the enemy it answers`).toBe(opened!.to);
    }
  }
  // Summons of a character's own kit (stage 2, defect 2), read from the record alone. Each is one unit with one owner
  // in the squad and one name: no second unit carries that name, for that owner or as a Bond's helper. It arrives
  // once (a "summon" event from its owner) and does nothing before that. What it deals is its own: the rule above
  // already holds every hit to an effect of its actor, so an owner cannot deal a summon's hit or the reverse.
  // The points a kit counts ("resource" events) add up: each event states the change and the new total of one
  // holder, who is a character; a negative change uses up everything held, or the number it names. An extra turn follows a turn of the same
  // unit: never two at one moment, and never more extra turns than ordinary ones.
  // A Caught in Recollection penalty that names a unit names a memosprite, at the moment that memosprite arrives.
  // A summon that disappears (a "dismiss" event from its owner, revision of task 4) does so once, after it arrived,
  // at the moment its owner is knocked down, and nothing comes from it afterwards: no event and no turn.
  const own = tl.units.filter((u) => u.summon?.owner);
  for (const u of own) {
    const owner = units.get(u.summon!.owner!);
    expect(owner?.side === "ally" && !owner.summon, `${label}: ${u.name} has no owner among the squad's characters`).toBe(true);
    // Once per owner: a squad that fields two copies of a character has one such unit for each (a run on the stage 2
    // roster does; the rule used to count by name alone and refused that fight, corrected with the fixture cohort).
    expect(tl.units.filter((x) => x.summon?.owner === u.summon!.owner && x.name === u.name).length, `${label}: ${u.name} is fielded more than once`).toBe(1);
    expect(u.summon!.kind === "memosprite" || u.summon!.kind === "summon", `${label}: ${u.name} is neither a summon nor a memosprite`).toBe(true);
  }
  const arrived = new Map<string, number>(), held = new Map<string, number>(), extras = new Map<string, number[]>();
  const fell = new Map<string, number>(), gone = new Map<string, number>();
  for (const e of tl.events) {
    if (e.kind === "fall") fell.set(e.to!, e.t);
    if (e.kind === "dismiss") {
      const u = units.get(e.to ?? "");
      expect(u?.summon?.owner, `${label}: the dismiss event at seq ${e.seq} is not from the owner of the unit that disappears`).toBe(e.from);
      expect(arrived.has(e.to!), `${label}: ${u!.name} disappears at seq ${e.seq} before it arrives`).toBe(true);
      expect(gone.has(e.to!), `${label}: ${u!.name} disappears twice`).toBe(false);
      expect(fell.get(e.from!), `${label}: ${u!.name} disappears at seq ${e.seq} while its owner is not knocked down at that moment`).toBe(e.t);
      gone.set(e.to!, e.t);
      continue;
    }
    if (e.kind === "summon") {
      expect(units.get(e.to ?? "")?.summon?.owner, `${label}: the summon event at seq ${e.seq} is not from the owner of the unit it brings in`).toBe(e.from);
      expect(arrived.has(e.to!), `${label}: ${units.get(e.to!)!.name} arrives twice`).toBe(false);
      arrived.set(e.to!, e.t);
      continue;
    }
    const actor = units.get(e.from ?? "");
    if (actor?.summon?.owner) expect(arrived.has(actor.id), `${label}: ${actor.name} acts at seq ${e.seq} before it arrives`).toBe(true);
    if (actor) expect(gone.has(actor.id), `${label}: ${actor.name} acts at seq ${e.seq} after it disappeared`).toBe(false);
    if (e.kind === "resource") {
      const holder = units.get(e.to ?? "");
      expect(holder?.side === "ally" && !holder.summon, `${label}: the points at seq ${e.seq} are held by no character`).toBe(true);
      const key = `${e.to}|${/"([^"]+)"/.exec(e.text ?? "")?.[1]}`, had = held.get(key) ?? 0;
      expect(Number.isInteger(e.amount) && e.amount !== 0, `${label}: the points at seq ${e.seq} do not change`).toBe(true);
      // Points leave in two ways (the second since task 8): an ability "uses up" everything held, or it "uses" the
      // number its kit states ("consumes 1 Charge"), which must be held and is the number the event names.
      const stated = / uses (\d+) "/.exec(e.text ?? "");
      if (e.amount! < 0 && stated) { expect(-e.amount!, `${label}: the points used at seq ${e.seq} are not the number the event names`).toBe(Number(stated[1])); expect(had, `${label}: more points are used at seq ${e.seq} than were held`).toBeGreaterThanOrEqual(-e.amount!); }
      else if (e.amount! < 0) expect(-e.amount!, `${label}: the points used up at seq ${e.seq} are not all that were held`).toBe(had);
      expect(e.stacks, `${label}: the points at seq ${e.seq} do not add up`).toBe(had + e.amount!);
      held.set(key, e.stacks!);
    }
    if (e.kind === "boon" && / takes an extra turn$/.test(e.text ?? "")) extras.set(e.from!, [...(extras.get(e.from!) ?? []), e.t]);
  }
  for (const [id, t] of gone) expect((tl.turns ?? []).some((x) => x.id === id && x.t > t), `${label}: ${units.get(id)?.name} takes a turn after it disappeared`).toBe(false);
  for (const [id, times] of extras) {
    expect(new Set(times).size, `${label}: ${units.get(id)?.name} takes two extra turns at one moment`).toBe(times.length);
    expect(times.length * 2, `${label}: ${units.get(id)?.name} takes more extra turns than turns of its own`).toBeLessThanOrEqual((tl.turns ?? []).filter((x) => x.id === id).length);
  }
  const recollection = ((tl as Timeline & { penalties?: { t: number; cause: string; actor?: string }[] }).penalties ?? []).filter((p) => p.cause === "Caught in Recollection" && p.actor);
  for (const p of recollection) {
    expect(units.get(p.actor!)?.summon?.kind, `${label}: Caught in Recollection is charged for ${units.get(p.actor!)?.name ?? p.actor}, which is no memosprite`).toBe("memosprite");
    expect(arrived.get(p.actor!), `${label}: Caught in Recollection is not charged when ${units.get(p.actor!)?.name} arrives`).toBe(p.t);
  }
  // Charged for one arrival, charged for every arrival: the affix does not pick among the memosprites.
  if (recollection.length) for (const u of own) if (u.summon!.kind === "memosprite" && arrived.has(u.id)) expect(recollection.filter((p) => p.actor === u.id).length, `${label}: ${u.name} arrives without its Caught in Recollection penalty`).toBe(1);
  // Nothing an ability does follows the kill that wins a fight (stage 2, review of task 3). Read from the events
  // alone: after the last kill of a won fight nobody deals or pays damage, no Counter answers, nobody is shielded and
  // no ally heals.
  const lastKill = tl.events.map((e) => e.kind).lastIndexOf("kill");
  if (tl.won && lastKill >= 0) for (const e of tl.events.slice(lastKill + 1)) {
    const acts = e.kind === "hit" || e.kind === "counter" || e.kind === "shield" || (e.kind === "heal" && units.get(e.from ?? "")?.side === "ally");
    expect(acts, `${label}: ${e.kind} at seq ${e.seq} follows the kill that won the fight`).toBe(false);
  }
}

/**
 * Who was fought, and what the node's type alone decides (stage 2, defect 3). Read from the stored units and events:
 * - the enemies' classes and waves follow the node's type as the table above says, so an Encounter has no Boss enemy;
 * - a Boss enemy has phases (two, three on the Third Plane) and nobody else has any;
 * - the Assassins come to Combat nodes only (a Strategy node is one), one of each at most, and only for an affix the
 *   run has; Squad HP is hit in a fight only by a Squad Life Assassin that stands there, and Action Value is taken by
 *   an enemy only by a Time Assassin. That an Assassin STANDS in a fight and that it DID something are witnessed
 *   under different names ("… stands here" / "Squad Life Assassin", "Time Assassin took Action Value"), so a run of
 *   fights where the Assassins only stand around does not count as having seen them act;
 * - Ultimate Instant belongs to Boss nodes: no other node has it whatever the clock shows, a Boss node has it exactly
 *   when fewer than 100 Action Value were left before the fight ended, and it starts under 100.
 */
function checkOpposition(label: string, before: RunState, kind: string, tl: Timeline, saw: (what: string, when: unknown) => void) {
  const foes = tl.units.filter((u) => u.side === "enemy");
  const planned = foes.filter((u) => !ASSASSINS.includes(u.name));
  const layout = before.layout?.[before.plane] ?? PLANES[before.plane];
  const lastCombat = kind === "Combat" && layout.lastIndexOf("Combat") === before.node;
  const shape = planned.map((u) => `${u.boss ? "boss" : u.elite ? "elite" : "normal"}:${u.wave}`).join(" ");
  expect(shape, `${label}: the enemies of this ${kind} node, by class and wave`).toBe(lastCombat ? LAST_COMBAT : OPPOSITION[kind]);
  expect(foes.filter((u) => u.boss && u.elite).length, `${label}: an enemy of two classes`).toBe(0);
  for (const u of foes) expect(u.phases, `${label}: phases of ${u.name}`).toBe(u.boss ? (before.plane === 2 ? 3 : 2) : undefined);
  const combatNode = kind === "Combat" || kind === "Strategy";
  for (const name of ASSASSINS) {
    const n = foes.filter((u) => u.name === name).length;
    expect(n, `${label}: ${name} at this ${kind} node`).toBeLessThanOrEqual(combatNode && (before.affixes ?? []).includes(name) ? 1 : 0);
    saw(`${name} stands here`, n);
  }
  const idOf = (name: string) => foes.find((u) => u.name === name)?.id;
  const squadHits = tl.events.filter((e) => e.kind === "squadDamage");
  for (const e of squadHits) expect(e.from !== undefined && e.from === idOf("Squad Life Assassin"), `${label}: Squad HP was hit by ${e.from ?? "nobody"}, not by a Squad Life Assassin standing there`).toBe(true);
  const cuts = tl.events.filter((e) => (e.av ?? 0) > 0 && foes.some((u) => u.id === e.from));
  for (const e of cuts) expect(e.from, `${label}: an enemy other than a Time Assassin took Action Value`).toBe(idOf("Time Assassin"));
  saw("Time Assassin took Action Value", cuts.length);
  // Ultimate Instant. The Action Value left at an event is the limit, less the penalties so far, less the time.
  const instants: number[] = [];
  let penalty = 0, under = false;
  for (const e of tl.events) {
    penalty += e.av ?? 0;
    const left = tl.limit === null ? Infinity : tl.limit - penalty - e.t;
    if (e.kind === "ultimate" && !e.from) instants.push(left);
    else if (e.kind !== "end" && left < CYCLE) under = true;
  }
  expect(instants.length, `${label}: Ultimate Instant starts at most once`).toBeLessThanOrEqual(1);
  if (kind !== "Boss") expect(instants.length, `${label}: Ultimate Instant at this ${kind} node`).toBe(0);
  else {
    expect(instants.length === 1, `${label}: Ultimate Instant at this Boss node, which ${under ? "came" : "never came"} under ${CYCLE} Action Value`).toBe(under);
    for (const left of instants) expect(left, `${label}: Ultimate Instant started with ${left} left`).toBeLessThan(CYCLE);
  }
  saw("Encounter: ordinary waves", kind === "Encounter");
  saw("Boss node: one Boss enemy", kind === "Boss");
  saw("Elite enemies", lastCombat);
  saw("Ultimate Instant", instants.length);
  saw("under 100 left outside a Boss node", kind !== "Boss" && under);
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
  // Punchline at the start is what the first Elation event says, and Aha's SPD is the one recorded on Aha's own unit.
  const first = tl.events.find((e) => e.kind === "punchline" || e.kind === "aha" || e.kind === "elation");
  const punchlineStart = first?.kind === "punchline" ? first.punchline ?? 0 : 0;
  const ahas = allies.filter((u) => u.summon?.bond === "Elation");
  const ahaSpd = ahas[0]?.summon?.spd ?? 0;
  const end = tl.events.at(-1)!.t;
  const total = enemies.reduce((n, u) => n + u.maxHp, 0);
  const standing = enemies.reduce((n, u) => n + (dead.has(u.id) ? 0 : Math.max(0, hp.get(u.id)!)), 0);
  const won = dead.size === enemies.length;
  return {
    won, kills, falls, penalty, end, squadHp, ultimates, breaks, dealt: allies.map((u) => dealt.get(u.id)!),
    avLeft: tl.limit === null ? null : Math.max(0, tl.limit - penalty - end),
    cleared: won ? 1 : Math.max(0, Math.min(0.99, 1 - standing / (total || 1))),
    collisions, fuel, fuelled, rails, lastRail,
    elation, instants, lucky, elationDmg, squadDmg, peak, mmr, oreAt, participants, punchlineStart, ahaSpd, ahas: ahas.length,
  };
}

/** What one test met on its way. Each test keeps its own, so none depends on another having run first. */
const newTally = () => ({
  fights: 0, kinds: {} as Record<string, number>, wins: 0, losses: 0, saved: 0, elation: 0, express: 0, rolls: 0,
  seen: new Set<string>(),
});
type Tally = ReturnType<typeof newTally>;

/** Every character the squad holds, as one-star copies by name (a merge keeps the count), and everything worn: its own equipment, Whatever Dice's loan for the node, and Aha's. */
function holdings(s: RunState) {
  const everyone = [...s.on, ...s.off, ...s.bench, ...(s.waiting ?? [])].filter((u) => !!u);
  const copies: Record<string, number> = {};
  for (const u of everyone) copies[u.name] = (copies[u.name] ?? 0) + COPIES[u.stars];
  return { copies, worn: [...everyone.flatMap((u) => [...u.items, ...(u.dice ?? []).map((item) => `${item} (Whatever Dice)`)]), ...(s.aha?.items ?? [])].sort() };
}

/** Compare one settled battle with the oracle's reading of its events and of the run before it. */
function check(label: string, before: RunState, after: RunState, pack: CwPack, into: Tally) {
  const report: BattleReport = after.last!;
  const tl = report.timeline!;
  const pays = report.payments!;
  const kind = nodeKind(before);
  const f = read(tl);
  const saw = (what: string, when: unknown) => { if (when) into.seen.add(what); };
  checkRecord(label, tl);
  expect(report.kind, `${label}: node kind`).toBe(kind);
  checkOpposition(label, before, kind, tl, saw);
  into.fights++;
  into.kinds[kind] = (into.kinds[kind] ?? 0) + 1;

  // ---- the same seed, played again: the dice now stand where battle()'s stood when the fight ended
  const [stepped, rng] = step(before);
  const again = simulateFight(buildFight(stepped, pack, teamPower(stepped, pack), kind, rng, !!report.trotter).input, rng);
  expect(again.events.length, `${label}: the stored record is the fight this seed plays`).toBe(tl.events.length);
  expect(again.events, `${label}: the stored record is the fight this seed plays`).toEqual(tl.events);
  const pick = (weights: number[]) => {
    let r = rng() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < weights.length; i++) { if (r < weights[i]) return i; r -= weights[i]; }
    return weights.length - 1;
  };
  const ore = () => { into.rolls++; return ORES[pick(ORE_ODDS[Math.min(2, before.plane)])]; };
  const basics = pack.equipment?.basic.map((x) => x.name) ?? [];
  const basic = () => { into.rolls++; return basics.length ? basics[Math.floor(rng() * basics.length)] : undefined; };
  // Basic equipment can arrive as something else: the endorsed item for its parts, or a box.
  const boxed = has(before, "Free Market") || before.escapade?.variant === "mc-box";
  const arrives = (item: string) => (before.endorsed?.parts.includes(item) ? before.endorsed.item : boxed ? "Basic Weapon Box" : item);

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
    expect(f.ahas, `${label}: one Aha in an Elation fight`).toBe(1);
    expect({ instants: el.instants, hiddenMmr: el.hiddenMmr, ore: el.ore, luckyStrikes: el.luckyStrikes, damage: el.damage, punchlineStart: el.punchlineStart, punchlinePeak: el.punchlinePeak, ahaSpd: el.ahaSpd, participants: el.participants },
      `${label}: Elation`).toEqual({ instants: f.instants, hiddenMmr: f.mmr, ore: f.oreAt !== undefined, luckyStrikes: f.lucky, damage: Math.round(f.elationDmg), punchlineStart: f.punchlineStart, punchlinePeak: f.peak, ahaSpd: f.ahaSpd, participants: f.participants });
    expect(near(el.share, f.squadDmg > 0 ? f.elationDmg / f.squadDmg : 0), `${label}: Elation share`).toBe(true);
    expect(f.peak, `${label}: Punchline never peaks under where it started`).toBeGreaterThanOrEqual(f.punchlineStart);
    into.elation++;
    saw("Aha Instant", f.instants); saw("Hidden MMR", f.mmr); saw("Elation ore", f.oreAt !== undefined); saw("Elation Lucky Strike", f.lucky);
    saw("Punchline at the start", f.punchlineStart); saw("Aha's SPD", f.ahaSpd);
  } else expect(report.elation, `${label}: no Elation event, no Elation report`).toBeUndefined();
  expect(f.rails === 0 ? 0 : f.lastRail, `${label}: Light Rail stacks count the rail events`).toBe(f.rails);
  if (report.express) {
    expect(report.express, `${label}: Express`).toEqual({ collisions: f.collisions, fuel: f.fuel, rail: f.rails });
    into.express++;
    saw("Express Fuel", f.fuel); saw("Light Rail", f.rails); saw("collision", f.collisions);
  } else expect(f.collisions + f.rails, `${label}: a crash with no Express report`).toBe(0);

  // ---- the result
  const saved = !!report.saved;
  if (saved) {
    expect(f.won, `${label}: Woof Woof Dan saved a fight that was won`).toBe(false);
    expect(before.escapade?.variant.startsWith("wd-"), `${label}: saved without Woof Woof Dan`).toBe(true);
    into.saved++;
  }
  const won = kind === "Reward" || f.won || saved;
  expect(report.won, `${label}: result`).toBe(won);
  expect(near(report.cleared, won ? 1 : f.cleared), `${label}: reported progress`).toBe(true);
  if (won) into.wins++; else into.losses++;
  const streak = kind === "Reward" ? before.streak : won ? before.streak + 1 : has(before, "Obstinate") ? before.streak : 0;
  expect(after.streak, `${label}: win streak`).toBe(streak);
  expect(after.stats.wins - before.stats.wins, `${label}: wins counted`).toBe(won && kind !== "Reward" ? 1 : 0);
  expect(after.stats.losses - before.stats.losses, `${label}: losses counted`).toBe(won ? 0 : 1);

  // ---- the rolls after the fight, in the order they are made, and the items they give
  const items: { source: string; items: string[]; event?: number }[] = [];
  const adv = before.advantage ?? [];
  const boss = kind === "Boss";
  let drops = 0;
  if (kind === "Reward") {
    const loot = has(before, "Economic Hyperheat") ? 2 : has(before, "Economic Overheat") ? 1.5 : 1;
    into.rolls++;
    drops = (REWARD_GOLD[0] + Math.floor(rng() * (REWARD_GOLD[1] - REWARD_GOLD[0] + 1))) * loot;
    for (let k = 0; k < REWARD_ORES * loot; k++) items.push({ source: "Reward", items: [ore()] });
    for (const pending of before.pendingOres ?? []) items.push({ source: "Pending ore", items: [pending] });
    saw("Reward gold", drops); saw("pending ore", before.pendingOres?.length);
  }
  let equipment: string | undefined;
  if (kind === "Encounter" && won && before.encounter) {
    const up = has(before, "Complimentary Upgrade");
    const reward = ENCOUNTER[up ? "hard" : before.encounter];
    drops = reward.gold;
    if (reward.item) equipment = basic();
    const bonus = up && before.encounter === "hard" ? basic() : undefined;
    if (bonus) items.push({ source: "Complimentary Upgrade", items: [arrives(bonus)] });
    saw("Encounter equipment", equipment); saw("Complimentary Upgrade", bonus);
  }
  if (f.oreAt !== undefined) items.push({ source: "Aha", items: [ore()], event: f.oreAt });
  if (before.oreOnKill) for (const seq of f.kills) { into.rolls++; if (rng() < before.oreOnKill) items.push({ source: "Kill", items: [ore()], event: seq }); }
  if (report.trotter && won) items.push({ source: "Trotter", items: [ORES[1]] });
  const ores = items.filter((x) => x.source !== "Complimentary Upgrade").flatMap((x) => x.items);
  saw("Aha ore with kill ores", f.oreAt !== undefined && items.some((x) => x.source === "Kill"));
  // The Encounter's equipment is handed over after the ores.
  if (equipment) items.push({ source: "Encounter", items: [arrives(equipment)] });
  saw("ore for a kill", items.some((x) => x.source === "Kill")); saw("a kill with no ore", before.oreOnKill && items.filter((x) => x.source === "Kill").length < f.kills.length);
  saw("Trotter ore", report.trotter && won);

  // ---- gold, Squad HP, Trailblaze Power and XP: what each source owes, in the order it is paid
  const interest = Math.min(before.interestCap, Math.floor(before.gold / GOLD_PER_INTEREST));
  let streakGold = won && kind !== "Reward" ? STREAK_GOLD[Math.min(streak, 5)] : 0;
  if (adv.includes("fauna") && streak >= 6 && won) streakGold = Math.max(streakGold, 4);
  if (adv.includes("claims") && kind !== "Reward" && streak === 0) streakGold = Math.max(streakGold, 1);
  expect(report.gold, `${label}: gold`).toEqual({ base: BASE_INCOME, streak: streakGold, interest, drops });
  const gold: [string, number][] = [["Base income", BASE_INCOME], ["Interest", interest], ["Streak", streakGold], [kind, drops]];

  const base = HP_LOSS[before.plane][boss ? 1 : 0];
  const band = Math.max(0.05, Math.min(0.95, f.cleared));
  const short = !won && band < 0.5 && ((boss && rankOf(before) >= 3) || (kind === "Encounter" && rankOf(before) >= 4)) ? 2 : 1;
  const charge = won ? 0 : Math.round(short * (base + Math.round((1 - band) * base)) * (adv.includes("safety") ? 0.9 : 1)
    * (has(before, "Cost of Expansion") ? 2 : 1) * (has(before, "Resolution: Planet of Entertainment") ? 2 : 1)) + (has(before, "Obstinate") ? 5 : 0);
  const direct = Math.min(before.hp, f.squadHp);
  const hpLost = Math.min(before.hp, direct + charge);
  expect(report.hpLost, `${label}: Squad HP lost`).toBe(hpLost);
  saw("Squad HP charged", hpLost > direct); saw("short of the minimum progress", short > 1);

  // Squad HP is followed from where it started. A heal pays only what fits under the Max HP the squad came in with,
  // so each one depends on every change before it: the order below is the order of the rules.
  const maxHp = before.maxHp ?? START_HP;
  const used = before.advantageUsed ?? [];
  const left = won ? f.avLeft ?? 0 : 0;
  const lastNode = boss && before.plane === HP_LOSS.length - 1;
  let hp = before.hp;
  const hps: [string, number][] = [];
  const set = (source: string, to: number) => { hps.push([source, to - hp]); hp = to; saw(source, hps.at(-1)![1]); };
  const heal = (source: string, by: number) => set(source, Math.min(maxHp, hp + by));
  set("Squad Life Assassin", hp - direct);
  set("Uncleared node", before.hp - hpLost);
  if (hp > 0) {
    if (kind !== "Reward") {
      if (has(before, "Interastral Peace Insurance")) heal("Interastral Peace Insurance", 10);
      if (has(before, "Surplus Value") && left > 0) gold.push(["Surplus Value", Math.min(4, Math.floor(left / 30))]);
      if (has(before, "Cost Control") && left > 0) heal("Cost Control", Math.min(8, Math.floor(left / 10)));
    }
    if (boss && has(before, "Struggle Protocol")) heal("Struggle Protocol", 50);
    if (kind !== "Reward" && has(before, "Cleared With No DMG Taken") && !f.falls) gold.push(["Cleared With No DMG Taken", 1]);
    if (lastNode && has(before, "Restore Vitality")) heal("Restore Vitality", 40);
  }
  if (adv.includes("safety") && hp <= 0 && !used.includes("safety")) set("Safety Mechanism", 1);
  if (adv.includes("claims") && hp > 0 && hp < 50 && !used.includes("claims")) gold.push(["Claims Settlement", 5]);
  if (adv.includes("sustained-combat") && kind !== "Reward" && hp > 0) heal("Sustained Combat", 2);
  if (adv.includes("victory") && lastNode && won && left >= 100) heal("Victory Commendation", Math.round(maxHp * 0.4));
  gold.forEach(([source, n]) => saw(source, n));
  saw("a heal cut short by Max HP", hps.some(([source, n]) => n > 0 && hp === maxHp && source !== "Safety Mechanism"));

  // Trailblaze Power: Fuel for each crash that gave some, then the Store's income for the Bond members on the board.
  const members = new Set(pack.bonds.find((b) => b.name === STORE_BOND)?.members ?? []);
  const aboard = new Set([...before.on, ...before.off].filter((u) => u && members.has(u.name)).map((u) => u!.name)).size;
  const income = kind === "Reward" ? 0 : STORE_INCOME.filter(([count]) => count <= aboard).reduce((n, [, tp]) => Math.max(n, tp), 0);
  const tps: [string, number, number?][] = kind === "Reward" ? [] : f.fuelled.map((x) => ["Express Fuel", x.tp, x.event]);
  tps.push(["Trailblaze Power", income]);
  saw("Store income", income); saw("Store income with Fuel", income && f.fuel && kind !== "Reward");

  let toMax = -before.xp;
  for (let level = before.level; level < MAX_LEVEL; level++) toMax += LEVEL_XP[level];
  const battleXp = before.level >= MAX_LEVEL ? 0 - before.xp : Math.min(BATTLE_XP, toMax);

  const paid = (key: "gold" | "hp" | "tp" | "xp") => pays.filter((p) => p[key] !== undefined).map((p) => (p.event === undefined ? [p.source, p[key]] : [p.source, p[key], p.event]));
  const due = (list: [string, number, number?][]) => list.filter(([, n]) => n).map((x) => (x[2] === undefined ? [x[0], x[1]] : x));
  expect(paid("gold"), `${label}: gold, source by source`).toEqual(due(gold));
  expect(paid("hp"), `${label}: Squad HP from ${before.hp} of ${maxHp}, source by source`).toEqual(due(hps));
  expect(paid("tp"), `${label}: Trailblaze Power, source by source`).toEqual(due(tps));
  expect(paid("xp"), `${label}: XP, source by source`).toEqual(due([["Battle XP", battleXp]]));
  expect(report.xp, `${label}: reported XP`).toBe(battleXp);

  // ---- the balances themselves, from the oracle's own amounts and not from the payments
  const sum = (list: [string, number, number?][]) => list.reduce((n, [, v]) => n + v, 0);
  let level = before.level, xp = before.xp + battleXp;
  while (level < MAX_LEVEL && xp >= LEVEL_XP[level]) xp -= LEVEL_XP[level++];
  expect({ gold: after.gold, hp: after.hp, maxHp: after.maxHp ?? START_HP, tp: after.tsr?.tp ?? 0, level, xp: level >= MAX_LEVEL ? 0 : xp }, `${label}: balances after the fight`)
    .toEqual({ gold: before.gold + sum(gold), hp, maxHp, tp: (before.tsr?.tp ?? 0) + sum(tps), level: after.level, xp: after.xp });
  expect(after.stats.goldEarned - before.stats.goldEarned, `${label}: gold earned counts the node's income`).toBe(BASE_INCOME + interest + streakGold + drops);

  // ---- items: the grants, the report and the bag
  // Once the fight is settled and the run goes on, Silver Wolf LV.999 hands over a Hacking Console for each star not yet counted.
  if (hp > 0 && !lastNode) {
    const wolf = Math.max(0, ...[...before.on, ...before.off].filter((u) => u?.name === "Silver Wolf LV.999").map((u) => u!.stars));
    const consoles = Array.from({ length: Math.max(0, wolf - (before.rule?.console ?? 0)) }, (_, i) => `Hacking Console Lv. ${(before.rule?.console ?? 0) + 1 + i}`);
    if (consoles.length) items.push({ source: "Silver Wolf LV.999", items: consoles });
    saw("Hacking Console", consoles.length);
  }
  // No rule restated here hands over a character or puts equipment on one, so no payment may say so, and the squad
  // itself must hold after the fight what it held before: the same one-star copies of each character and the same
  // equipment worn. Both are read from the two runs, not from the payments.
  for (const p of pays) {
    expect(p.characters, `${label}: ${p.source} hands over characters, and nothing in this fight gives any`).toBeUndefined();
    expect(p.equipped, `${label}: ${p.source} changes what the squad wears, and nothing in this fight does`).toBeUndefined();
    expect(["gold", "hp", "tp", "xp", "items", "consumed"].some((key) => p[key as keyof typeof p] !== undefined), `${label}: ${p.source} pays nothing`).toBe(true);
  }
  expect(holdings(after).copies, `${label}: the squad's characters after the fight, as one-star copies`).toEqual(holdings(before).copies);
  expect(holdings(after).worn, `${label}: the equipment the squad wears after the fight`).toEqual(holdings(before).worn);
  // Every payment that carries an item, uses one up or names an event without paying Trailblaze Power is a grant, and
  // every grant must be one worked out above: whatever its source, and whatever else the same entry pays.
  const grants = pays.filter((p) => p.items !== undefined || p.consumed !== undefined || (p.event !== undefined && p.tp === undefined));
  const blank = { consumed: undefined, gold: undefined, hp: undefined, tp: undefined, xp: undefined };
  expect(grants.map((p) => ({ source: p.source, items: p.items, event: p.event, consumed: p.consumed, gold: p.gold, hp: p.hp, tp: p.tp, xp: p.xp })), `${label}: items, grant by grant`)
    .toEqual(items.map((x) => ({ source: x.source, items: x.items, event: x.event, ...blank })));
  expect(report.ores ?? [], `${label}: the ores in the report`).toEqual(ores);
  expect(report.item, `${label}: the Encounter's equipment in the report`).toBe(equipment && arrives(equipment));
  // The bag is predicted outright: what the squad held, and what the events and the dice gave.
  expect([...after.bag].sort(), `${label}: the bag after the fight`).toEqual([...before.bag, ...items.flatMap((x) => x.items)].sort());
  expect(after.pendingOres ?? [], `${label}: pending ores are handed over once`).toEqual(kind === "Reward" ? [] : before.pendingOres ?? []);
  return { report, f };
}

/**
 * Timed team effects (stage 2, task 7), read from the feed and the turn list alone. The feed says when an effect with
 * a number of turns is put on ("<owner>: <effect> (3 turns)" for its owner, "… on <enemy> (2 turns)" for an enemy hit,
 * "… on 3 enemies (3 turns)" for every enemy standing, "… on 2 of 3 enemies" when a base chance left some out) and when
 * it ends ("<holder>: <effect> ends"). The rule restated here: an effect ends at the start of the turn of the unit
 * that has it, the turn that brings the count of that unit's turns since the last use to the stated number; a new use
 * starts the count again; it ends once; and "every enemy standing" is the wave's enemies not yet defeated, counted
 * here from the wave and kill events.
 */
function checkTimed(label: string, tl: Timeline) {
  const units = new Map(tl.units.map((u) => [u.id, u]));
  const escape = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  type Put = { seq: number; t: number; turns: number; sure: boolean };
  const puts = new Map<string, Put[]>();
  const names = new Set<string>();
  const ends: { key: string; holder: string; name: string; seq: number; t: number }[] = [];
  const down = new Map<string, number>();
  const out = { put: 0, ended: 0, open: 0, draws: 0 };
  let wave = 1;
  const add = (holder: string, name: string, p: Put) => { const key = `${holder}|${name}`; puts.set(key, [...(puts.get(key) ?? []), p]); names.add(name); out.put++; };
  for (const e of tl.events) {
    if (e.kind === "wave") wave++;
    if (e.kind === "kill" && e.to) down.set(e.to, e.t);
    if (e.kind !== "boon" || !e.text) continue;
    const timed = / \((\d+) turns?\)$/.exec(e.text);
    if (timed && e.from) {
      const where = `${label}: "${e.text}" at seq ${e.seq}`;
      const owner = units.get(e.from);
      expect(owner?.side, `${where} is not an ally's`).toBe("ally");
      if (!e.text.startsWith(`${owner!.name}: `)) continue;
      const middle = e.text.slice(owner!.name.length + 2, timed.index);
      const p = { seq: e.seq!, t: e.t, turns: Number(timed[1]) };
      const all = /^(.*) on (\d+)(?: of (\d+))? (?:enemy|enemies)$/.exec(middle);
      if (e.to === e.from) add(e.from, middle.replace(/ ×\d+$/, ""), { ...p, sure: true });
      else if (e.to) {
        const target = units.get(e.to)!;
        expect(target.side, `${where} is put on no enemy`).toBe("enemy");
        const m = new RegExp(`^(.*?)(?: ×\\d+)? on ${escape(target.name)}$`).exec(middle);
        expect(m, `${where} does not name the enemy it is put on`).not.toBeNull();
        add(e.to, m![1], { ...p, sure: true });
      } else if (all) {
        const standing = tl.units.filter((u) => u.side === "enemy" && (u as { wave?: number }).wave === wave && !down.has(u.id));
        expect(Number(all[3] ?? all[2]), `${where}: ${standing.length} enemies stand`).toBe(standing.length);
        if (all[3]) out.draws++;
        // With a base chance that left some out, the feed does not say which: any of them may have it.
        for (const u of standing) add(u.id, all[1], { ...p, sure: !all[3] });
      }
      continue;
    }
    const end = e.to && !e.from && units.has(e.to) ? new RegExp(`^${escape(units.get(e.to)!.name)}: (.+) ends$`).exec(e.text) : null;
    if (end) ends.push({ key: `${e.to}|${end[1]}`, holder: e.to!, name: end[1], seq: e.seq!, t: e.t });
  }
  const turnsOf = (id: string, from: number, to: number) => (tl.turns ?? []).filter((x) => x.id === id && x.t > from && x.t <= to).length;
  const closed = new Set<Put>();
  for (const end of ends) {
    // Another kind of state may end in the same words (an ability's own modifier): only the effects seen put on here.
    if (!names.has(end.name)) continue;
    const where = `${label}: "${end.name}" on ${end.holder} at seq ${end.seq}`;
    const before = (puts.get(end.key) ?? []).filter((p) => p.seq < end.seq);
    expect(before.length, `${where} ends with nothing that put it on`).toBeGreaterThan(0);
    let from: Put | undefined;
    for (const p of [...before].reverse()) {
      const n = turnsOf(end.holder, p.t, end.t);
      if (n === p.turns) { from = p; break; }
      // The last use that surely reached this unit decides. One a base chance may have kept off does not.
      if (p.sure) expect(n, `${where} ends after ${n} turn(s) of its holder since the last use, not ${p.turns}`).toBe(p.turns);
    }
    expect(from, `${where} ends at no counted turn of its holder`).toBeDefined();
    expect(closed.has(from!), `${where} ends twice`).toBe(false);
    closed.add(from!); out.ended++;
  }
  // And the other way round: a use that surely reached a unit, not followed by another before the unit's last counted
  // turn, has its end in the feed at that turn, unless the unit was defeated or the fight was over first.
  for (const [key, list] of puts) {
    const holder = key.slice(0, key.indexOf("|"));
    list.forEach((p, i) => {
      if (!p.sure) return;
      const mine = (tl.turns ?? []).filter((x) => x.id === holder && x.t > p.t).map((x) => x.t);
      const last = mine[p.turns - 1];
      if (last === undefined || (down.get(holder) ?? Infinity) <= last || last >= tl.end!) { out.open++; return; }
      const next = list[i + 1];
      if (next && next.t <= last) return;
      expect(closed.has(p), `${label}: "${key.slice(holder.length + 1)}" on ${holder}, put on at seq ${p.seq}, is still on after ${p.turns} turns of its holder`).toBe(true);
    });
  }
  return out;
}

/**
 * Stage 2, defect 5: what the pages of the seeded Elation fights state for Trailblazer (Elation) and Evanescia,
 * restated by hand from fixtures/cw/roster-stage2.ts (ELATION_PACK; synthetic amounts) at the star each fight uses.
 * `start`: who starts with Certified Banger and is given it after each Aha Instant. `order`: the Elation Skills of one
 * Aha Instant, in order. Nothing here is read from the code under test.
 */
interface PageFacts {
  /** Punchline after each attack (a turn move, or an Ultimate that deals damage), with each Ultimate, with each turn move. */
  attack?: number; ult?: number; skill?: number;
  /** Certified Banger with each turn move, and with each use of the character's own Elation Skill. */
  moveBanger?: number; skillBanger?: number;
  /** Elation DMG the turn move adds: whose Certified Banger it counts. And whether the Ultimate and the Follow-Up ATK add some. */
  gated?: "own" | "highest"; gatedUlt?: true; gatedFollowUp?: true;
  /**
   * The Skill's Elation DMG is one hit for the enemy the Skill attacked (`skillAimed`). The Ultimate's Elation DMG has
   * a second amount for the enemy the Ultimate attacked (`ultAimed`): `random` is how many hits at random that
   * Ultimate ends with (its hits after the one on every enemy), 0 for an Ultimate aimed at one enemy.
   */
  skillAimed?: true; ultAimed?: { random: number };
  forced?: { banger: number; fixed: number; to: string };
  /**
   * Energy: the cost of the Ultimate; what an attack gives when the page states a fixed gain (`perAttack`, for the turn
   * move and the Ultimate); what a turn gives otherwise (`perTurn`: the generic 30, ASSUMED, for a page that states
   * none); what an enemy's hit on the holder gives (`perHit`: the generic 10, ASSUMED); and whether Energy and
   * Certified Banger give each other (at most `swap` at a time). The generic values are the stage 1 set, which every
   * stage 2 case states (scenarios-stage2.ts `fight`, FightIn.genericEnergy) since stage 3 changed GENERIC_ENERGY.
   */
  energy?: { cost: number; perAttack?: number; perTurn?: number; perHit?: number; swap?: number };
}
/** Evanescia's page in the fixture, Off-Field: her card lists 480 Energy; her Ultimate hits every enemy, then three at random. */
const EVANESCIA_OFF: PageFacts = { skill: 4, skillBanger: 5, gated: "own", skillAimed: true, gatedUlt: true, ultAimed: { random: 3 }, gatedFollowUp: true, energy: { cost: 480, perTurn: 30, perHit: 10, swap: 100 } };
const ELATION_FIGHTS: Record<string, { start: string[]; order: string[]; pages: Record<string, PageFacts> }> = {
  "s2-elation-trailblazer-on-field": { start: ["Trailblazer (Elation)", "Evanescia"], order: ["Evanescia: Elation Skill"], pages: {
    "Trailblazer (Elation)": { attack: 3, gated: "highest" },
    Evanescia: EVANESCIA_OFF,
  } },
  "s2-elation-forced-skill": { start: ["Sparxie", "Trailblazer (Elation)"], order: ["Trailblazer (Elation): Elation Skill", "Sparxie: Elation Skill"], pages: {
    "Trailblazer (Elation)": { attack: 3, ult: 5, moveBanger: 15, gated: "highest", forced: { banger: 20, fixed: 20, to: "Sparxie" }, energy: { cost: 100, perAttack: 10 } },
  } },
  "s2-elation-forced-skill-designation": { start: ["Sparxie", "Silver Wolf LV.999", "Trailblazer (Elation)"], order: ["Trailblazer (Elation): Elation Skill", "Sparxie: Elation Skill", "Silver Wolf LV.999: Elation Skill"], pages: {
    "Trailblazer (Elation)": { attack: 3, ult: 5, moveBanger: 32, gated: "highest", forced: { banger: 20, fixed: 40, to: "Silver Wolf LV.999" }, energy: { cost: 100, perAttack: 10 } },
  } },
  "s2-elation-evanescia-off-field": { start: ["Evanescia"], order: ["Evanescia: Elation Skill", "Aha: Interplay of Tragicomedy"], pages: { Evanescia: EVANESCIA_OFF } },
  // On-Field: the same 480 on her card, no Ultimate row (the typical Ultimate, aimed at one enemy), no Elation Skill,
  // no Punchline for the Skill and no Master Fox numbers. The fight gives her 150 Energy of her own at the start.
  "s2-elation-evanescia-on-field": { start: ["Evanescia"], order: [], pages: { Evanescia: { gated: "own", skillAimed: true, gatedUlt: true, ultAimed: { random: 0 }, energy: { cost: 480, perTurn: 30, perHit: 10, swap: 100 } } } },
};
/** Energy a fight's input gives a holder at the start, beside the half of the cost: restated from scenarios-stage2.ts. */
const ENERGY_GIVEN: Record<string, Record<string, number>> = { "s2-elation-trailblazer-on-field": { Evanescia: 150 }, "s2-elation-evanescia-off-field": { Evanescia: 200 }, "s2-elation-evanescia-on-field": { Evanescia: 150 } };
/**
 * The rules, restated. A character who takes part in Aha Instants starts with 20 Certified Banger; a grant of
 * Certified Banger counts for the 2 turn moves of its holder after the one it was given in or after; an Ultimate's
 * Energy starts at half its cost (the stage 1 set the stage 2 cases state), and a character keeps at most 400 Energy, or the cost of their own Ultimate when
 * that is more (Evanescia's 480).
 */
const BANGER = { start: 20, moves: 2 }, ENERGY_AT_START = 0.5, ENERGY_KEPT = 400;

/**
 * One seeded Elation fight against the restated pages, from its events alone. A ledger of Punchline, of each
 * character's Certified Banger (grant by grant, with the turn move it was given at) and of the holders' Energy is
 * kept here, and every note and every Elation hit of a page's ability has to follow from it:
 * - each Punchline note adds what it says to the squad's Punchline, and a page's gains have the stated amounts;
 * - Elation DMG a move adds is there exactly when its owner holds Certified Banger (and someone is left to hit), and
 *   counts what the ledger holds: the owner's, the most anyone holds, or at least the Ultimate's cost;
 * - an Ultimate is cast exactly on the turn the ledger's Energy has reached its cost, and on no other;
 * - Energy gives as much Certified Banger, at most the stated amount at a time, and the reverse, never back again;
 * - each Ultimate that forces an Elation Skill gives the stated Certified Banger to the stated ally and is followed
 *   at once by one Skill of that ally: one attack, outside any Aha Instant, with the squad's Punchline untouched.
 */
function checkElationPages(label: string, tl: Timeline, facts: (typeof ELATION_FIGHTS)[string]) {
  const allies = tl.units.filter((u) => u.side === "ally");
  const idOf = (name: string) => { const u = allies.find((x) => x.name === name); expect(u, `${label}: no ally named ${name}`).toBeDefined(); return u!.id; };
  const nameOf = (id: string | undefined) => tl.units.find((u) => u.id === id)?.name ?? "?";
  const pages = new Map(Object.entries(facts.pages).map(([name, f]) => [idOf(name), f]));
  const starters = facts.start.map(idOf);
  const grants = new Map<string, { points: number; at: number }[]>(), moves = new Map<string, number>(), energy = new Map<string, number>();
  const tally = new Map<string, Record<string, number>>();
  const count = (id: string, what: string, by = 1) => { const t = tally.get(id) ?? {}; t[what] = (t[what] ?? 0) + by; tally.set(id, t); };
  const counted = (id: string, what: string) => tally.get(id)?.[what] ?? 0;
  const movesOf = (id: string) => moves.get(id) ?? 0;
  /** Certified Banger held. During the holder's own turn move the grants given in or after the move two before it still count. */
  const held = (id: string, moving: boolean) => (grants.get(id) ?? []).filter((g) => g.at >= movesOf(id) - (moving ? BANGER.moves : BANGER.moves - 1)).reduce((n, g) => n + g.points, 0);
  const room = (id: string) => Math.max(ENERGY_KEPT, pages.get(id)!.energy!.cost) - energy.get(id)!;
  const store = (id: string, n: number) => { const had = energy.get(id)!; const got = Math.max(0, Math.min(n, room(id))); energy.set(id, had + got); return got; };
  /** Energy a holder of a page that swaps was given and that has not been turned into Certified Banger yet: one note each, in order. */
  const owed = new Map<string, number[]>();
  /** An Energy gain of the fight's own for a page that swaps. One that finds no room is not kept and has no note. */
  const owe = (id: string, n: number | undefined) => { if (n && pages.get(id)?.energy?.swap && room(id) > 0) owed.set(id, [...(owed.get(id) ?? []), n]); };
  /** The enemy a holder's turn move was aimed at, and the enemies their last Ultimate hit (`all`: how many stood when it was cast). */
  const turnTarget = new Map<string, string>(), ults = new Map<string, { all: number; hits: string[] }>();
  /** A grant. Certified Banger that did not come from Energy gives a page that swaps them as much Energy. */
  const grant = (id: string, points: number, fromEnergy = false) => {
    grants.set(id, [...(grants.get(id) ?? []), { points, at: movesOf(id) }]);
    const swap = pages.get(id)?.energy?.swap;
    if (swap && !fromEnergy) store(id, Math.min(points, swap));
  };
  for (const [id, f] of pages) if (f.energy) energy.set(id, f.energy.cost * ENERGY_AT_START + (ENERGY_GIVEN[label]?.[nameOf(id)] ?? 0));
  let wave = 1, p: number | null = null;
  const down = new Set<string>();
  const stands = (id: string | undefined) => tl.units.some((u) => u.id === id && u.side === "enemy" && (u.wave ?? 1) === wave && !down.has(u.id));
  const standing = () => tl.units.filter((u) => stands(u.id)).length;
  /**
   * The enemy the second amount of an Ultimate's Elation DMG is for: the last one a random hit of that Ultimate struck
   * that still stands (its hits after the one on every enemy that stood at the cast), or the one enemy an Ultimate
   * without random hits was aimed at. Nobody when none of them stands.
   */
  const aimedByUltimate = (id: string) => {
    const u = ults.get(id), f = pages.get(id)!.ultAimed!;
    if (!u) return undefined;
    const picks = f.random ? u.hits.slice(u.all) : u.hits.slice(0, 1);
    expect(picks.length, `${label}: ${nameOf(id)}'s Ultimate has at most ${f.random} hits at random`).toBeLessThanOrEqual(Math.max(1, f.random));
    return [...picks].reverse().find(stands);
  };
  /** The Elation DMG of an Ultimate being read: its amount for all enemies (`all` hits), then the hit for the attacked enemy. */
  let riding: { id: string; attack: number; all: number; seen: number; done: boolean } | null = null;
  const attacks = new Set<string>();
  /** What must come right after a move's own hits: the Elation DMG it adds, or nothing of the kind. */
  let due: { id: string; path: string; what: string; expect: boolean; seq: number } | null = null;
  let force: { to: string; fixed: number } | null = null;
  let forcedBy: { unit: string; attack?: number } | null = null;
  let instant: string[] | null = null;
  const out = {
    gated: 0, closed: 0, withheld: 0, forced: 0, casts: 0, converted: 0, instants: 0,
    /** Hits for the enemy a move attacked: a Skill's, an Ultimate's second amount, and Ultimates whose second amount had nobody left to go to. */
    aimedSkill: 0, aimedUlt: 0, unaimedUlt: 0,
    /** Who took the second amount of each Ultimate's Elation DMG, and whom the fight's weakest standing enemy was then. */
    aimed: [] as { to: string; random: string[] }[],
    /** The first hit of each forced Elation Skill (and the Punchline the squad held then), and of each Elation Skill a character without a page used in an Aha Instant, with the Punchline it counted. */
    forcedFirst: [] as { unit: string; amount: number; punchline: number; squad: number }[], instantFirst: [] as { unit: string; amount: number; punchline: number }[],
  };
  const GATED = /Elation DMG with the (Skill|Ultimate|Follow-Up ATK) \((\d+) Certified Banger counted\)/;
  for (const e of tl.events) {
    const where = `${label}, seq ${e.seq} at ${e.t}`;
    const from = e.from ?? "";
    const page = pages.get(from);
    const gatedHit = e.kind === "hit" ? GATED.exec(e.text ?? "") : null;
    // ---- what a move adds comes right after the move's own hits (and the breaks and kills they cause)
    if (due && e.seq! > due.seq) {
      const own = (e.kind === "hit" && from === due.id && (e.effect === `${due.id}:${due.path}` || e.effect === `${due.id}:break`)) || e.kind === "break" || e.kind === "kill" || e.kind === "phase";
      if (!own) {
        const added = !!gatedHit && from === due.id && gatedHit[1] === due.what;
        // A Skill's Elation DMG for the enemy the Skill attacked needs that enemy standing: it is not moved to another.
        const open = due.expect && (due.what === "Skill" && pages.get(due.id)?.skillAimed ? stands(turnTarget.get(due.id)) : standing() > 0);
        expect(added, `${where}: ${nameOf(due.id)}'s ${due.what} ${open ? "adds no Elation DMG while its owner holds Certified Banger" : "adds Elation DMG it has no Certified Banger or no target for"}`).toBe(open);
        if (!due.expect) out.closed++;
        else if (!added) out.withheld++;
        due = null;
      }
    }
    // ---- the Elation DMG of an Ultimate: after its amount for all enemies, one hit for the enemy the Ultimate attacked
    if (riding) {
      if (e.kind === "hit" && from === riding.id && e.attack === riding.attack) {
        riding.seen++;
        if (riding.seen > riding.all) {
          const want = aimedByUltimate(riding.id);
          expect(riding.done, `${where}: a second hit for the enemy the Ultimate attacked`).toBe(false);
          expect(want, `${where}: ${nameOf(riding.id)}'s Ultimate adds Elation DMG for an attacked enemy when none it attacked still stands`).toBeDefined();
          expect(e.to, `${where}: the second amount of ${nameOf(riding.id)}'s Ultimate goes to ${nameOf(want)}, the enemy the Ultimate attacked, and not to ${nameOf(e.to)}`).toBe(want);
          riding.done = true; out.aimedUlt++;
          out.aimed.push({ to: e.to!, random: ults.get(riding.id)!.hits.slice(ults.get(riding.id)!.all) });
        }
      } else if (e.kind !== "break" && e.kind !== "kill" && e.kind !== "phase") {
        if (!riding.done) { const want = aimedByUltimate(riding.id); expect(want, `${where}: the second amount of ${nameOf(riding.id)}'s Ultimate was not dealt while ${nameOf(want)}, whom the Ultimate attacked, still stands`).toBeUndefined(); out.unaimedUlt++; }
        riding = null;
      }
    }
    // ---- an Ultimate's forced Elation Skill: the grant, then at once one Skill of that ally, one attack
    if (force) {
      const name = nameOf(force.to), open = standing() > 0;
      if (open) expect([e.kind, from, e.text], `${where}: the Elation Skill forced for ${name} does not follow the grant`).toEqual(["elation", force.to, `${name}: Elation Skill (forced by an Ultimate)`]);
      forcedBy = open ? { unit: force.to } : null;
      const fixed = force.fixed;
      force = null;
      if (forcedBy) { out.forced++; out.forcedFirst.push({ unit: name, amount: 0, punchline: fixed, squad: p! }); continue; }
    } else if (e.kind === "elation" && /forced by an Ultimate/.test(e.text ?? "") && !forcedBy) expect.fail(`${where}: an Elation Skill is forced with no Ultimate's grant before it`);
    if (forcedBy) {
      if (e.kind === "hit" && from === forcedBy.unit && e.effect === `${forcedBy.unit}:elation`) {
        if (forcedBy.attack === undefined) { forcedBy.attack = e.attack; out.forcedFirst.at(-1)!.amount = e.amount!; }
        expect(e.attack, `${where}: a forced Elation Skill is one attack`).toBe(forcedBy.attack);
      } else if (e.kind !== "break" && e.kind !== "kill" && e.kind !== "phase") {
        expect(forcedBy.attack, `${where}: the forced Elation Skill dealt nothing`).toBeDefined();
        expect(e.kind === "aha" || e.kind === "elation", `${where}: a forced Elation Skill is followed by ${e.kind === "aha" ? "an Aha Instant" : "a second Elation Skill"}`).toBe(false);
        forcedBy = null;
      }
    }
    if (e.kind === "wave") wave++;
    if (e.kind === "kill" && e.to) down.add(e.to);
    expect(e.kind, `${where}: Let There Be Laughter in a fight with a participant`).not.toBe("laughter");
    // ---- Punchline, note by note
    if (e.kind === "punchline") {
      const text = e.text ?? "";
      const gain = /: \+(\d+) Punchline \((\d+)\)$/.exec(text), used = /^(\d+) Punchline consumed\.$/.exec(text);
      if (p === null) {
        expect(text, `${where}: the first Punchline note`).toMatch(/^Battle start: /);
        expect(e.punchline, `${where}: 1 Punchline per character who takes part`).toBe(starters.length);
        p = e.punchline!;
        for (const id of starters) grant(id, BANGER.start);
        continue;
      }
      if (used) { expect([Number(used[1]), e.punchline], `${where}: all the squad's Punchline is used up`).toEqual([p, 0]); p = 0; continue; }
      expect(gain, `${where}: "${text}" is no gain and no use`).not.toBeNull();
      expect([Number(gain![2]), e.punchline], `${where}: ${p} + ${gain![1]} Punchline`).toEqual([p + Number(gain![1]), p + Number(gain![1])]);
      p += Number(gain![1]);
      const source = text.startsWith(`${nameOf(from)} (`) ? /^\((attack|Ultimate|Skill)\): /.exec(text.slice(nameOf(from).length + 1)) : null;
      if (page && source) {
        const what = source[1] === "attack" ? "attack" : source[1] === "Ultimate" ? "ult" : "skill";
        expect(Number(gain![1]), `${where}: ${nameOf(from)}'s Punchline for ${source[1] === "attack" ? "an attack" : `the ${source[1]}`}`).toBe(page[what]);
        count(from, `punchline:${what}`);
      }
      continue;
    }
    // ---- Aha Instants: who uses an Elation Skill, in which order, and the Certified Banger after it
    if (e.kind === "aha") { expect(instant, `${where}: an Aha Instant inside another`).toBeNull(); expect(e.punchline, `${where}: the Punchline an Aha Instant counts`).toBe(p); instant = []; continue; }
    if (e.kind === "elation") {
      expect(instant, `${where}: an Elation Skill outside an Aha Instant that no Ultimate forced`).not.toBeNull();
      instant!.push(e.text ?? "");
      count(from, "elation-skill");
      continue;
    }
    if (e.kind === "banger") {
      const text = e.text ?? "";
      const after = /^Certified Banger (\d+) → (.+) \(2 turns\)\.$/.exec(text);
      const forced = /^(.+) \(Ultimate\): \+(\d+) Certified Banger → (.+)\.$/.exec(text);
      const swapped = /^(.+): \+(\d+) Certified Banger from (\d+) Energy\.$/.exec(text);
      const own = /^(.+): \+(\d+) Certified Banger \((Skill|Elation Skill)\)\.$/.exec(text);
      if (after) {
        expect(instant, `${where}: Certified Banger for the participants outside an Aha Instant`).toEqual(facts.order);
        expect([Number(after[1]), after[2].split(", ").map(idOf).sort()], `${where}: the Punchline counted, to everyone who takes part`).toEqual([p, [...starters].sort()]);
        for (const id of starters) grant(id, Number(after[1]));
        instant = null; out.instants++;
      } else if (forced) {
        const by = idOf(forced[1]), f = pages.get(by)?.forced;
        expect(f, `${where}: ${forced[1]}'s page forces no Elation Skill`).toBeDefined();
        expect([Number(forced[2]), forced[3], from], `${where}: the Certified Banger of the forced Elation Skill and who is given it`).toEqual([f!.banger, f!.to, idOf(f!.to)]);
        expect(allies.find((u) => u.id === from)!.place, `${where}: the designated ally is On-Field`).toBe("on");
        expect(instant, `${where}: an Ultimate forces an Elation Skill inside an Aha Instant`).toBeNull();
        expect(counted(by, "forced"), `${where}: one forced Elation Skill per Ultimate`).toBe(counted(by, "cast") - 1);
        count(by, "forced");
        grant(from, f!.banger);
        force = { to: from, fixed: f!.fixed };
      } else if (swapped) {
        const id = idOf(swapped[1]), f = pages.get(id)?.energy;
        expect(f?.swap, `${where}: ${swapped[1]}'s page turns no Energy into Certified Banger`).toBeDefined();
        // One note for each gain the fight gave her: her turn's Energy, or the Energy of an enemy's hit on her.
        const due = owed.get(id)?.shift();
        expect(due, `${where}: Certified Banger from Energy that no turn and no hit taken gave ${swapped[1]}`).toBeDefined();
        const got = store(id, due!);
        expect([Number(swapped[3]), Number(swapped[2])], `${where}: the Energy of the turn that was kept, and as much Certified Banger (at most ${f!.swap})`).toEqual([got, Math.min(got, f!.swap!)]);
        grant(id, Number(swapped[2]), true);
        count(id, "swap"); out.converted++;
      } else if (own) {
        const id = idOf(own[1]), f = pages.get(id);
        expect(Number(own[2]), `${where}: ${own[1]}'s Certified Banger for the ${own[3]}`).toBe(own[3] === "Skill" ? f?.moveBanger : f?.skillBanger);
        grant(id, Number(own[2]));
        count(id, own[3] === "Skill" ? "banger:move" : "banger:skill");
      } else expect.fail(`${where}: "${text}" is no grant this reading knows`);
      continue;
    }
    // ---- the Ultimate: cast when the Energy of the ledger has reached its cost, and on that turn only
    if (e.kind === "ultimate" && page?.energy) {
      const had = energy.get(from)!;
      expect(had, `${where}: ${nameOf(from)} casts with ${had} Energy of ${page.energy.cost}`).toBeGreaterThanOrEqual(page.energy.cost);
      energy.set(from, had - page.energy.cost);
      if (page.energy.perAttack) store(from, page.energy.perAttack);
      expect(counted(from, "cast"), `${where}: two Ultimates in one turn`).toBe(counted(from, "cast:turn"));
      count(from, "cast"); out.casts++;
      ults.set(from, { all: standing(), hits: [] });
      if (page.gatedUlt && held(from, false) > 0 && standing() > 0) count(from, "ult:due");
      continue;
    }
    if (e.kind !== "hit") continue;
    // ---- whom an Ultimate hits, in order; and the Energy of an enemy's hit on a holder whose page swaps it
    if (page?.ultAimed && e.effect === `${from}:ultimate`) ults.get(from)?.hits.push(e.to!);
    if (e.to && pages.get(e.to)?.energy && tl.units.some((u) => u.id === from && u.side === "enemy") && e.effect === `${from}:enemy`) { if (pages.get(e.to)!.energy!.swap) owe(e.to, pages.get(e.to)!.energy!.perHit); else store(e.to, pages.get(e.to)!.energy!.perHit ?? 0); }
    // ---- a turn move: the count of its owner's moves, and for a page's holder the Energy and the gate
    if (allies.some((u) => u.id === from) && e.effect === `${from}:turn` && !attacks.has(`${from}|${e.attack}`)) {
      attacks.add(`${from}|${e.attack}`);
      moves.set(from, movesOf(from) + 1);
      count(from, "move");
      if (page?.energy) {
        if (counted(from, "cast") > counted(from, "cast:turn")) count(from, "cast:turn");
        else expect(energy.get(from)!, `${where}: ${nameOf(from)} has ${energy.get(from)} Energy of ${page.energy.cost} and casts no Ultimate`).toBeLessThan(page.energy.cost);
        if (page.energy.perAttack) store(from, page.energy.perAttack);
        // The turn's own Energy comes at the end of the turn, with its note for a page that swaps it.
        owe(from, page.energy.perTurn);
      }
      turnTarget.set(from, e.to!);
      if (page?.gatedUlt) expect(counted(from, "ult:due"), `${where}: an Ultimate cast while holding Certified Banger added no Elation DMG`).toBe(0);
      if (page?.gated) due = { id: from, path: "turn", what: "Skill", expect: held(from, true) > 0, seq: e.seq! };
    }
    if (page?.gatedFollowUp && e.effect === `${from}:follow-up` && !attacks.has(`${from}|${e.attack}`)) {
      attacks.add(`${from}|${e.attack}`);
      due = { id: from, path: "follow-up", what: "Follow-Up ATK", expect: held(from, false) > 0, seq: e.seq! };
    }
    // ---- Elation DMG a move adds: the gate and the Certified Banger it counts
    if (gatedHit && !attacks.has(`${from}|${e.attack}`)) {
      attacks.add(`${from}|${e.attack}`);
      expect(page, `${where}: ${nameOf(from)} has no page that adds Elation DMG to a move`).toBeDefined();
      expect(e.effect, `${where}: Elation DMG through its owner's Elation effect`).toBe(`${from}:elation`);
      const what = gatedHit[1], moving = what === "Skill";
      expect(what === "Skill" ? !!page!.gated : what === "Ultimate" ? !!page!.gatedUlt : !!page!.gatedFollowUp, `${where}: the page adds no Elation DMG to the ${what}`).toBe(true);
      const mine = held(from, moving);
      expect(mine, `${where}: ${nameOf(from)} adds Elation DMG while holding no Certified Banger`).toBeGreaterThan(0);
      const most = Math.max(...allies.filter((u) => !u.summon).map((u) => held(u.id, moving && u.id === from)));
      const expected = what === "Ultimate" ? Math.max(mine, page!.energy!.cost) : what === "Skill" && page!.gated === "highest" ? most : mine;
      expect(Number(gatedHit[2]), `${where}: the Certified Banger ${nameOf(from)}'s ${what} counts (their own ${mine}, the most in the squad ${most})`).toBe(expected);
      if (what === "Ultimate") { expect(counted(from, "ult:due"), `${where}: Elation DMG of an Ultimate that was not cast, or twice for one`).toBe(1); count(from, "ult:due", -1); }
      // Whom it is for. A Skill's: the one enemy the Skill attacked. An Ultimate's: every enemy, then the one it attacked.
      if (what === "Skill" && page!.skillAimed) { expect(e.to, `${where}: ${nameOf(from)}'s Skill adds Elation DMG for ${nameOf(turnTarget.get(from))}, the enemy the Skill attacked, and not for ${nameOf(e.to)}`).toBe(turnTarget.get(from)); out.aimedSkill++; }
      if (what === "Ultimate" && page!.ultAimed) riding = { id: from, attack: e.attack!, all: standing(), seen: 1, done: false };
      out.gated++;
    }
    // The first hit of an Elation Skill a character without a page uses in an Aha Instant, for the comparison with a forced one.
    if (instant?.length && e.effect === `${from}:elation` && !page && allies.some((u) => u.id === from && !u.summon) && !attacks.has(`first|${from}|${e.attack}`)) {
      attacks.add(`first|${from}|${e.attack}`);
      out.instantFirst.push({ unit: nameOf(from), amount: e.amount!, punchline: p! });
    }
  }
  expect(p, `${label}: an Elation fight`).not.toBeNull();
  // ---- every gain of a page as often as its moment came
  for (const [id, f] of pages) {
    const name = nameOf(id), n = (what: string) => counted(id, what);
    if (f.attack !== undefined) expect(n("punchline:attack"), `${label}: ${name}'s Punchline for attacks: ${n("move")} turn moves and ${n("cast")} Ultimates`).toBe(n("move") + n("cast"));
    if (f.ult !== undefined) expect(n("punchline:ult"), `${label}: ${name}'s Punchline for Ultimates`).toBe(n("cast"));
    if (f.skill !== undefined) expect(n("punchline:skill"), `${label}: ${name}'s Punchline for turn moves`).toBe(n("move"));
    if (f.moveBanger !== undefined) expect(n("banger:move"), `${label}: ${name}'s Certified Banger for turn moves`).toBe(n("move"));
    if (f.skillBanger !== undefined) expect(n("banger:skill"), `${label}: ${name}'s Certified Banger for their own Elation Skill`).toBe(n("elation-skill"));
    if (f.forced) expect(n("forced"), `${label}: ${name}'s forced Elation Skills, one per Ultimate`).toBe(n("cast"));
    // Every gain of Energy the fight gave and kept became Certified Banger, once. (A gain of the last turn before the
    // countdown ran out has no end of turn: its note may be missing, and nothing else may.)
    if (f.energy?.swap) expect((owed.get(id) ?? []).length, `${label}: ${name}'s Energy gains left without their Certified Banger`).toBeLessThanOrEqual(1);
  }
  return out;
}

const rule = (name: string) => ({ name, effect: "", rarity: "Silver" as const, planes: [1, 2, 3] });
const scenario = (name: string) => SCENARIOS.find((s) => s.name === name)!.state();
const settle = (label: string, before: RunState, into: Tally) => check(label, before, battle(before, SP), SP, into);
/** What a test must have met on its own way, whichever tests ran before it. */
const met = (t: Tally, ...what: string[]) => { for (const one of what) expect([...t.seen], one).toContain(one); };
type Driver = (on: (after: RunState, before: RunState) => void) => RunState;
/**
 * The whole runs the oracle follows, each with the fights it must meet, in order: node kind (Reward, Strategy, Combat,
 * Boss) and Won or Lost. The lists are written out here and are not read from a record, so a run that ends early, or
 * goes another way, fails by name instead of being made up for by a longer one.
 *
 * Changed in stage 2 (defect 10). The test used to ask every run for more than 10 fights. On the wiki's countdown
 * run-full47, which buys nothing, loses every timed fight and is over after exactly 10 (it was 11), and no seed makes
 * that walk longer (31 tried, all the same 10). So that run is held to its exact 10, and "run-47-buying" was added to
 * keep a 4.7 run of more than 10 fights under the oracle: the same walk with the buying policy of autoplay(), on the
 * longest of the seeds full47 and oracle-47-0 to oracle-47-11 (15 fights, both bosses won, lost on Plane 3; the others
 * end after 12 or 13).
 * A later task that moves these fights on purpose corrects the list and says why in the stage document.
 * Stage 3b (MODEL.kind.boss 1.2 -> 1.6): run-s3-smart loses its Plane 2 Boss, which it used to win (BW -> BL), and is
 * over after 12 fights instead of 16. It is still the PACK run of more than 10 fights. run-47-buying loses its Plane 1
 * Boss (BW -> BL), still wins its Plane 2 Boss, and is over after 14 fights instead of 15. It is still the longest of
 * full47 and oracle-47-0 to oracle-47-11 (the others end after 11 to 13), so the seed stays.
 */
const RUN_WITNESSES: { name: string; pack: CwPack; play: Driver; fights: string }[] = [
  { name: "run-s3-smart", pack: PACK, play: WHOLE_RUNS.find((r) => r.name === "run-s3-smart")!.play, fights: "RW RW SL CL CL CL BL CL SL CL CL BL" },
  { name: "run-full47", pack: P47, play: WHOLE_RUNS.find((r) => r.name === "run-full47")!.play, fights: "RW RW SL CL CL CL BL CL SL CL" },
  { name: "run-47-buying", pack: P47, play: (on) => play47("oracle-47-11", true, on), fights: "RW RW SW CW CL CL BL CL SL CL CL BW CL SL" },
];
/** A Combat node on which Bubble Wolf's Trotters turn up: the first tick whose own roll (15% with the fauna layout) brings them. */
const trotters = (): RunState => {
  for (let tick = 0; tick < 200; tick++) {
    const before = { ...scenario("main-overkill"), advantage: ["fauna"], tick };
    if (battle(before, SP).last!.trotter) return before;
  }
  throw new Error("no tick with Trotters");
};
const sources = (report: BattleReport, key: "gold" | "hp") => report.payments!.filter((p) => p[key] !== undefined).map((p) => p.source);

/**
 * Damage clauses with a handler of their own, and Strength Through Setbacks (stage 2, task 8), worked out again here.
 * Two things are read: the fight's input as it stood before the fight (who stands where, each unit's Max HP, and the
 * numbers a kit or a rule states: a share, a cap, a cost in points) and the events. Nothing of the engine or of the
 * page reader is asked. The rules, restated:
 * - A mark is on one standing enemy at a time. When none has it (the start, a new wave, its holder defeated) it goes at
 *   once to the enemy with the lowest HP, or the highest Max HP, as its kit says; otherwise only its owner's Skill or
 *   Ultimate moves it, to the enemy that move was aimed at (or, for the second kind, back to the highest Max HP).
 * - A Follow-Up ATK that costs points is launched right after an On-Field character's turn move or Ultimate reached
 *   the marked enemy, takes exactly its cost, and every hit of it lands on the enemy that has the mark then. Points
 *   never go below zero or above the most their kit allows.
 * - A Follow-Up ATK after an Ultimate follows a cast by a character its kit allows (On-Field, another or its owner), at
 *   most the stated number of times per caster between two Ultimates of its owner. Its hits are one per enemy standing
 *   and one more per stated number of points it used up. Added with the fourth review of task 8: a kit may list
 *   several of them, each through its own effect and with its own count per caster; and a count the kit marks as kept
 *   (its row has no sentence that gives it back) never starts again, whatever its owner casts.
 * - A Zone's Additional DMG follows each turn move or Ultimate of a character once the Zone is on: one attack per
 *   attack, at most one hit per enemy that attack reached, each on the one of them with the most HP at that moment.
 * - "DoTs deal N% at once": as many hits as DoTs are on standing enemies (one per attack of a character with a DoT,
 *   until it has ticked its turns), each by the character who applied it, under the attack that applied it, for the
 *   stated share of a tick; the DoT then still ticks its full number of turns. The DoT that the same Ultimate's own
 *   attack applied is not among them: an enemy with no DoT before that Ultimate takes nothing from the clause. (What one tick is depends on whether
 *   the enemy is Weakness Broken, which is not followed here: the share of any amount that DoT ticked for is accepted.)
 * - Recorded True DMG: the record is the stated share of every hit an ally unit lands on an enemy (carried overkill
 *   and True DMG left out), by whether that enemy had the mark when it was hit. The Ultimate deals its first share of
 *   the record so far to the enemy it was aimed at, its second share split evenly among the enemies standing, and the
 *   record starts again.
 * - The HP-loss tally (flat fights): the HP the owner lost since their last Ultimate, the cost of this one included,
 *   as a share of Max HP up to the cap, sizes each hit of the Ultimate by the kit's two multipliers.
 * - Strength Through Setbacks (flat fights): each enemy attack that reaches the Counter King is one stack up to the
 *   cap, announced at once; the Counter King's Counter deals 1 + 5% per stack of its listed amount, counted before
 *   the Counter that answers the attack; nobody else's Counter grows.
 * Added with the second review of task 8, restated from the rows a kit lists (not from the abilities compiled of them):
 * - A kit with several rows that each list a Counter has one Counter per row, each through its own effect (the first
 *   row's is "counter", the others are numbered in the kit's order). Each counts the attacks on its owner by itself
 *   and answers the ones its own number names, once each; in a flat fight each hit is its own row's listed amount.
 * - A kit with several rows that each list a Follow-Up ATK set off by the squad's attacks has one per row, each
 *   through its own effect. A turn move or an Ultimate of another character launches a row's when it is an attack
 *   that row's number names, unless the row's limit of launches since its owner's last turn move is used up; an
 *   attack that is to launch one does. In a flat fight each hit is an amount its own row lists.
 * - A Shutdown (Frontend: On-Field, Backend: Off-Field) cuts the first attack of each character in that position
 *   (flat fights): every hit of that attack deals 1 DMG at most, whatever the attack is made of, True DMG included.
 *   No later attack is cut by it: the True DMG of a later Ultimate is the full share of its record again. (Outside a
 *   flat fight that 1 DMG still takes what the enemy's state adds, a Weakness Break's 10% for one, which is not
 *   followed here.)
 */
function checkClauses(label: string, input: Stage2Record["input"], tl: Timeline) {
  const out = { marks: 0, charged: 0, afterUltimate: 0, rockets: 0, zone: 0, bursts: 0, trueDmg: 0, tallies: 0, stacks: 0, counters: 0, rowCounters: 0, rowFollowUps: 0, cut: 0 };
  const units = new Map(tl.units.map((u) => [u.id, u]));
  const effects = new Map((tl.effects ?? []).map((x) => [x.id, x]));
  const pathOf = (e: Timeline["events"][number]) => effects.get(e.effect ?? "")?.path;
  const ally = (id: string | undefined) => { const i = Number((id ?? "").slice(1)); return id?.startsWith("a") && i < input.allies.length ? input.allies[i] : undefined; };
  const character = (id: string | undefined) => { const f = ally(id); return !!f && !f.summon; };
  const enemyIds = tl.units.filter((u) => u.side === "enemy").map((u) => u.id);
  const maxHp = (id: string) => (units.get(id) as { maxHp?: number } | undefined)?.maxHp ?? 0;
  const waveOf = (id: string) => (units.get(id) as { wave?: number } | undefined)?.wave ?? 1;
  const hp = new Map(enemyIds.map((id) => [id, maxHp(id)]));
  const down = new Set<string>();
  let wave = 1;
  const standing = () => enemyIds.filter((id) => waveOf(id) === wave && !down.has(id));
  const most = (ids: string[], of: (id: string) => number) => ids.reduce((best, id) => (of(id) > of(best) ? id : best), ids[0]);

  // ---- What the kits and the rule state, from the input.
  type Kit = NonNullable<Stage2Record["input"]["allies"][number]["profile"]>;
  const kits = input.allies.map((f, i) => ({ id: `a${i}`, f, p: (f.summon ? undefined : f.profile) ?? ({} as Kit) }));
  const markRule = new Map<string, string>();
  const pointCap = new Map<string, number>();
  for (const k of kits) {
    for (const [name, rule] of Object.entries(k.p.marks ?? {})) markRule.set(`${k.id}|${name}`, rule);
    const lists = [...(k.p.abilities ?? []).map((a) => a.effects), k.p.moves?.ultBefore ?? [], k.p.moves?.ultAfter ?? [], k.p.moves?.turnAfter ?? []];
    for (const x of lists.flat()) if (x.kind === "resource" && x.max !== undefined) pointCap.set(`${k.id}|${x.name}`, x.max);
  }
  const effectId = (owner: string, a: { id: string; path?: string }) => (a.id === a.path ? `${owner}:${a.path}` : `${owner}:${a.id}`);
  const charged = new Map(kits.flatMap((k) => (k.p.abilities ?? []).filter((a) => a.spend && a.target?.main === "mark").map((a) => [effectId(k.id, a), { owner: k.id, key: `${k.id}|${a.target!.mark}`, spend: a.spend! }] as const)));
  const afterUlt = new Map(kits.flatMap((k) => (k.p.abilities ?? []).filter((a) => a.trigger.on === "ally-ultimate" && a.path === "follow-up").map((a) => {
    const counted = a.effects.flatMap((x) => (x.kind === "hits" ? x.hits : [])).find((h) => h.per?.mode === "spent");
    return [effectId(k.id, a), { owner: k.id, scope: a.trigger.scope, onField: !!a.conditions?.some((c) => c.kind === "actor-place" && c.place === "on"), perActor: a.caps?.perActor, kept: !!a.caps?.perActorKept, spends: a.spends, per: counted?.per, hits: a.effects.flatMap((x) => (x.kind === "hits" ? x.hits : [])) }] as const;
  })));
  const zones = new Map(kits.flatMap((k) => (k.p.abilities ?? []).filter((a) => a.path === "additional").map((a) => [effectId(k.id, a), k.id] as const)));
  const bursters = new Map(kits.flatMap((k) => (k.p.moves?.ultAfter ?? []).flatMap((x) => (x.kind === "dot-burst" ? [[k.id, x.share] as const] : []))));
  const burstersPresent = kits.some((k) => (k.p.moves?.ultAfter ?? []).some((x) => x.kind === "dot-burst"));
  const dotTurns = new Map(kits.flatMap((k) => { const d = k.p.moves?.dot ?? k.p.dot; return d ? [[k.id, d.turns] as const] : []; }));
  // A kit whose Ultimate is a list of hits applies its DoT with that attack too, as its turn move does.
  const dotByUlt = new Set(kits.filter((k) => k.p.moves?.ult?.length && (k.p.moves.dot ?? k.p.dot)).map((k) => k.id));
  const recorders = kits.filter((k) => k.p.record).map((k) => ({ id: k.id, rec: k.p.record!, shares: (k.p.moves?.ultPlay ?? []).flatMap((x) => (x.kind === "tally" && x.tally === "recorded" ? [x] : [])), tally: 0, attack: 0, group: 0, split: null as null | { want: number; got: number[]; n: number; cut: boolean } }));
  const losers = kits.filter((k) => k.p.moves?.ult?.some((h) => h.plus)).map((k) => ({ id: k.id, f: k.f, ult: k.p.moves!.ult!, lost: 0, attack: 0, n: 0 }));
  const setbacks = input.setbacks && { ...input.setbacks, id: `a${input.setbacks.king}`, stacks: 0, seen: new Set<number>(), told: 0 };
  if ((losers.length || setbacks) && !input.flat) throw new Error(`${label}: an amount can be worked out again only in a flat fight`);
  // The rows of a kit that lists several Counters, or several Follow-Up ATKs set off by the squad's attacks.
  const rowId = (owner: string, path: string, i: number) => `${owner}:${path}${i ? `:${i + 1}` : ""}`;
  const counterRows = kits.flatMap((k) => {
    const m = k.p.moves, rows = [...(m?.counter && m.counterRule ? [{ hits: m.counter, rule: m.counterRule }] : []), ...(m?.counters ?? [])];
    if (rows.length < 2) return [];
    if (rows.some((r) => r.rule.victim !== "self" || r.hits.some((h) => h.count !== 1 || h.target !== "one"))) throw new Error(`${label}: ${k.f.name}'s Counter rows are not covered by this reading`);
    return rows.map((r, i) => ({ effect: rowId(k.id, "counter", i), owner: k.id, f: k.f, every: r.rule.every, hits: r.hits, due: [] as number[], got: [] as number[], n: new Map<number, number>() }));
  });
  const chaseRows = kits.flatMap((k) => {
    const m = k.p.moves, rows = [...(m?.followUp ? [m.followUp] : []), ...(m?.followUps ?? [])];
    return rows.length < 2 ? [] : rows.map((r, i) => ({ effect: rowId(k.id, "follow-up", i), owner: k.id, f: k.f, every: r.every, cap: r.cap, own: r.ownTurn, hits: r.hits, count: 0, used: 0, due: null as number | null })).filter((r) => !r.own);
  });
  const struck = new Map<string, Set<number>>();
  const shutAt = new Set(input.flat ? [...(input.affixes?.includes("Frontend Shutdown") ? ["on"] : []), ...(input.affixes?.includes("Backend Shutdown") ? ["off"] : [])] : []);
  const firstAttack = new Map<string, number>();
  const isCut = (e: Timeline["events"][number]) => shutAt.has(ally(e.from)?.place ?? "") && character(e.from) && firstAttack.get(e.from!) === e.attack;

  // ---- The walk.
  const holder = new Map<string, string>();
  const unsettled = new Set(markRule.keys());
  let last: { actor: string; attack: number; t: number; reached: Set<string>; marked: Set<string> } | null = null;
  const aimed = new Map<string, string>();
  const seenAttacks = new Set<number>();
  const paid = new Map<string, { name: string; n: number; t: number }>(), usedUp = new Map<string, { n: number; t: number }>();
  let cast: { from: string; t: number } | null = null;
  const launchedFor = new Map<string, Map<string, number>>();
  const salvos = new Map<number, { effect: string; want: number; hits: number; killed: boolean }>();
  const zoneOn = new Set<string>(), zoneCause = new Map<number, number>(), zoneHits = new Map<number, number>(), eligible: number[] = [];
  // DoTs, for the burst: one per attack of a character with a DoT, on the enemy that attack hit first.
  const dots = new Map<number, { from: string; to: string }>();
  const burstHits = new Set<number>();
  const burstAt: { seq: number; owner: string; share: number; n: number; from: number }[] = [];
  const lastUlt = new Map<string, number>();
  tl.events.forEach((e, at) => {
    const bm = e.kind === "boon" ? /: (.+) becomes the "([^"]+)"$/.exec(e.text ?? "") : null;
    // A mark that is due comes before anything else happens.
    if (!bm && e.kind !== "kill" && e.kind !== "wave" && e.kind !== "end") for (const key of unsettled) if (standing().length) expect.fail(`${label}: no enemy has the mark ${key} at seq ${e.seq}`);
    if (e.kind === "wave") { wave++; for (const key of markRule.keys()) unsettled.add(key); return; }
    if (e.kind === "ultimate" && e.from) {
      cast = { from: e.from, t: e.t }; lastUlt.set(e.from, at);
      // The owner's own Ultimate gives every caster their uses back, except for a count the kit keeps.
      for (const [id, x] of afterUlt) if (x.owner === e.from && !x.kept) launchedFor.set(id, new Map());
      return;
    }
    if (bm) {
      const key = `${e.from}|${bm[2]}`, where = `${label}: the mark at seq ${e.seq}`, rule = markRule.get(key);
      expect(rule, `${where} is of no kit of this fight`).toBeDefined();
      const pool = standing(), had = holder.get(key);
      expect(pool.includes(e.to!), `${where} goes to an enemy that does not stand`).toBe(true);
      expect(had === e.to && !unsettled.has(key), `${where} goes to the enemy that already has it`).toBe(false);
      const byRule = rule === "lowest-hp" ? most(pool, (id) => -hp.get(id)!) : most(pool, maxHp);
      if (unsettled.has(key)) expect(e.to, `${where}: with no holder it goes to the enemy the kit names (${rule})`).toBe(byRule);
      else expect([aimed.get(e.from!), ...(rule === "highest-max-hp" ? [byRule] : [])], `${where} moves to an enemy its owner's move was not aimed at`).toContain(e.to);
      holder.set(key, e.to!); unsettled.delete(key); out.marks++;
      return;
    }
    if (e.kind === "kill" && e.to) {
      down.add(e.to);
      for (const [key, id] of holder) if (id === e.to) { holder.delete(key); unsettled.add(key); }
      for (const s of salvos.values()) if (s.hits > 0) s.killed = true;
      // An attack that defeats an enemy may leave nobody to launch at: what was due is not asked for.
      for (const c of chaseRows) c.due = null;
      return;
    }
    if (e.kind === "heal" && hp.has(e.to ?? "")) hp.set(e.to!, hp.get(e.to!)! + (e.amount ?? 0));
    if (e.kind === "resource") {
      const name = /"([^"]+)"/.exec(e.text ?? "")?.[1] ?? "", cap = pointCap.get(`${e.to}|${name}`);
      expect(e.stacks! >= 0, `${label}: fewer than no "${name}" at seq ${e.seq}`).toBe(true);
      if (cap !== undefined) expect(e.stacks!, `${label}: more "${name}" than the kit allows at seq ${e.seq}`).toBeLessThanOrEqual(cap);
      if (name === "Zone" && e.amount! > 0) zoneOn.add(e.to!);
      const some = / uses (\d+) "/.exec(e.text ?? ""), all = / uses up (\d+) "/.exec(e.text ?? "");
      if (some) { expect(paid.has(e.from!), `${label}: points are taken at seq ${e.seq} while the ones taken before launched nothing`).toBe(false); paid.set(e.from!, { name, n: Number(some[1]), t: e.t }); }
      if (all) usedUp.set(e.from!, { n: Number(all[1]), t: e.t });
      return;
    }
    if (e.kind === "boon" && setbacks && /^Strength Through Setbacks ×(\d+):/.test(e.text ?? "")) {
      const prev = tl.events[at - 1];
      expect(e.to, `${label}: a stack at seq ${e.seq} is not the Counter King's`).toBe(setbacks.id);
      expect(prev.kind === "hit" && prev.to === setbacks.id && pathOf(prev) === "enemy" && prev.t === e.t, `${label}: the stack at seq ${e.seq} does not follow an enemy attack on the Counter King`).toBe(true);
      expect(Number(/×(\d+):/.exec(e.text!)![1]), `${label}: the stack at seq ${e.seq} is miscounted`).toBe(setbacks.stacks);
      expect(e.text, `${label}: the stack at seq ${e.seq} states another amount`).toContain(`+${Math.round(setbacks.stacks * setbacks.per * 100)}%`);
      setbacks.told++; out.stacks++;
      return;
    }
    const burst = e.kind === "boon" ? /: (\d+) DoTs? deals? (\d+)% at once$/.exec(e.text ?? "") : null;
    if (burst) {
      expect(bursters.has(e.from ?? ""), `${label}: the DoTs at seq ${e.seq} are set off by a kit without that clause`).toBe(true);
      expect(Number(burst[2]), `${label}: the DoTs at seq ${e.seq} deal another share than the kit states`).toBe(Math.round(bursters.get(e.from!)! * 100));
      burstAt.push({ seq: e.seq!, owner: e.from!, share: bursters.get(e.from!)!, n: Number(burst[1]), from: lastUlt.get(e.from!) ?? -1 });
      return;
    }
    if (e.kind === "counter" && counterRows.some((x) => x.owner === e.from)) {
      const where = `${label}: the Counter at seq ${e.seq}`, row = counterRows.find((x) => x.effect === e.effect);
      expect(row, `${where} is of no row of its owner's kit`).toBeDefined();
      expect(row!.got.includes(e.answers!), `${where} answers attack ${e.answers} a second time for the same row`).toBe(false);
      expect(row!.due.at(-1), `${where} answers attack ${e.answers}, which is not one its row's count of ${row!.every} names`).toBe(e.answers);
      expect(e.stacks, `${where} counted another number of attacks than its row's ${row!.every}`).toBe(row!.every);
      row!.got.push(e.answers!); out.rowCounters++;
      return;
    }
    if (e.kind !== "hit" || !e.from || !e.to) return;
    const path = pathOf(e), fresh = !seenAttacks.has(e.attack!);
    seenAttacks.add(e.attack!);
    // ---- A hit on an ally: the HP-loss tally and the Counter King's stacks.
    if (units.get(e.to)?.side === "ally") {
      for (const l of losers) if (l.id === e.to) {
        if (l.attack && e.attack !== l.attack) { l.lost = 0; l.attack = 0; }
        l.lost += e.amount!;
      }
      if (setbacks && e.to === setbacks.id && path === "enemy" && !setbacks.seen.has(e.attack!)) {
        setbacks.seen.add(e.attack!);
        if (setbacks.stacks < setbacks.cap) {
          setbacks.stacks++;
          expect(/^Strength Through Setbacks ×/.test(tl.events[at + 1]?.text ?? ""), `${label}: the attack at seq ${e.seq} reaches the Counter King and no stack is counted`).toBe(true);
        }
      }
      // Each Counter row counts the attacks on its owner by itself: this one is due an answer from every row whose
      // number it completes.
      if (path === "enemy" && counterRows.some((x) => x.owner === e.to)) {
        const mine = struck.get(e.to) ?? new Set<number>();
        struck.set(e.to, mine);
        if (!mine.has(e.attack!)) { mine.add(e.attack!); for (const row of counterRows) if (row.owner === e.to && mine.size % row.every === 0) row.due.push(e.attack!); }
      }
      return;
    }
    if (units.get(e.from)?.side !== "ally") return;
    // ---- A Shutdown: the first attack of a character in the cut position, hit by hit. (A DoT's tick carries the
    // number of the attack that applied it and is no part of that attack.)
    if (shutAt.size && character(e.from) && path !== "dot") {
      if (!firstAttack.has(e.from)) firstAttack.set(e.from, e.attack!);
      if (isCut(e)) { expect(e.amount!, `${label}: the hit at seq ${e.seq} deals more than 1 DMG in the attack a Shutdown cuts`).toBeLessThanOrEqual(1 + 1e-9); out.cut++; }
    }
    const isTrue = /: True DMG\b/.test(e.text ?? "");
    // ---- The record of the squad's damage, before this hit changes who has the mark.
    for (const r of recorders) {
      const mine = e.effect === `${r.id}:ultimate`;
      // The record starts again once the Ultimate that released it is over: at the first hit of another attack.
      if (r.attack && e.attack !== r.attack) { r.tally = 0; r.attack = 0; r.group = 0; r.split = null; }
      if (!isTrue && path !== "overkill") r.tally += e.amount! * (holder.get(`${r.id}|${r.rec.mark}`) === e.to ? r.rec.marked : r.rec.others);
      if (!isTrue || !mine) continue;
      const where = `${label}: the True DMG at seq ${e.seq}`;
      const head = /True DMG, (\d+)% of the recorded DMG/.exec(e.text!);
      if (head) {
        const x = r.shares[r.group++];
        expect(x, `${where} is one more than the kit's Ultimate states`).toBeDefined();
        expect(Number(head[1]), `${where} states another share`).toBe(Math.round(x.share * 100));
        r.attack = e.attack!;
        if (x.to === "aimed") {
          expect(e.to, `${where} misses the enemy the Ultimate was aimed at`).toBe(aimed.get(r.id));
          // In the attack a Shutdown cuts it is that share or 1 DMG, whichever is less.
          const want = isCut(e) ? Math.min(1, x.share * r.tally) : x.share * r.tally;
          expect(near(e.amount!, want), `${where} is ${e.amount}, and ${Math.round(x.share * 100)}% of the recorded ${r.tally} is ${x.share * r.tally}${isCut(e) ? ", cut to 1 DMG at most" : ""}`).toBe(true);
        } else r.split = { want: x.share * r.tally, got: [e.amount!], n: standing().length, cut: isCut(e) };
        out.trueDmg++;
      } else {
        expect(r.split, `${where} is a share of no amount`).not.toBeNull();
        r.split!.got.push(e.amount!);
      }
      if (r.split && r.split.got.length === r.split.n) {
        const each = r.split.cut ? Math.min(1, r.split.want / r.split.n) : r.split.want / r.split.n;
        for (const g of r.split.got) expect(near(g, each), `${where}: ${r.split.got.join(" + ")} is not ${r.split.want} shared evenly among ${r.split.n}${r.split.cut ? ", each cut to 1 DMG at most" : ""}`).toBe(true);
        r.split = null;
      }
    }
    // ---- The HP-loss tally sizes the Ultimate.
    for (const l of losers) if (e.effect === `${l.id}:ultimate`) {
      if (l.attack !== e.attack) { l.attack = e.attack!; l.n = 0; }
      const h = l.ult[Math.min(l.n++, l.ult.length - 1)];
      const want = l.f.hit * (h.mult + (h.plus ? h.plus.mult * Math.min(h.plus.cap, l.lost / l.f.maxHp) : 0));
      expect(near(e.amount!, want), `${label}: the Ultimate's hit at seq ${e.seq} is ${e.amount}; with ${l.lost} HP lost since the last one it is ${want}`).toBe(true);
      out.tallies++;
    }
    // ---- A Counter of a kit with several Counter rows: each hit is its own row's listed amount.
    const crow = path === "counter" ? counterRows.find((x) => x.effect === e.effect) : undefined;
    if (path === "counter" && !crow && counterRows.some((x) => x.owner === e.from)) expect.fail(`${label}: the Counter hit at seq ${e.seq} is of no row of its owner's kit`);
    if (crow && input.flat) {
      const i = crow.n.get(e.attack!) ?? 0;
      crow.n.set(e.attack!, i + 1);
      const want = crow.f.hit * (crow.hits[i]?.mult ?? NaN) * (setbacks && e.from === setbacks.id ? 1 + setbacks.per * setbacks.stacks : 1);
      expect(near(e.amount!, want), `${label}: the Counter hit at seq ${e.seq} deals ${e.amount}; hit ${i + 1} of its own row is ${want}`).toBe(true);
    }
    // ---- Counters under Strength Through Setbacks.
    if (setbacks && path === "counter" && !crow) {
      const f = ally(e.from)!, listed = f.profile!.moves!.counter![0].mult;
      const want = f.hit * listed * (e.from === setbacks.id ? 1 + setbacks.per * setbacks.stacks : 1);
      expect(near(e.amount!, want), `${label}: the Counter at seq ${e.seq} deals ${e.amount}; with ${e.from === setbacks.id ? setbacks.stacks : "no"} stack(s) it is ${want}`).toBe(true);
      out.counters++;
    }
    // ---- A turn move or an Ultimate of a character: what the reactions after it are about.
    if ((path === "turn" || path === "ultimate") && character(e.from)) {
      if (fresh || last?.attack !== e.attack) {
        last = { actor: e.from, attack: e.attack!, t: e.t, reached: new Set(), marked: new Set() };
        aimed.set(e.from, e.to);
        // Each Follow-Up ATK row counts this attack by itself; its owner's turn move gives the row its launches back.
        for (const c of chaseRows) {
          if (c.owner === e.from) { if (path === "turn") c.used = 0; continue; }
          expect(c.due, `${label}: attack ${c.due} was to launch the Follow-Up ATK ${c.effect} and did not`).toBeNull();
          c.count++;
          if (c.count % c.every === 0 && (c.cap === undefined || c.used < c.cap)) { c.due = e.attack!; c.used++; }
        }
        if (zoneOn.size) eligible.push(e.attack!);
        if (dotTurns.has(e.from) && (path === "turn" || dotByUlt.has(e.from))) dots.set(e.attack!, { from: e.from, to: e.to });
      }
      const cur = last as NonNullable<typeof last>;
      cur.reached.add(e.to);
      for (const [key, id] of holder) if (id === e.to) cur.marked.add(key);
    }
    // The DoTs read here are the ones a turn move applies, and an Ultimate that is a list of hits. A character with a
    // DoT who attacks in another way would apply more, which this reading does not follow: such a record is refused,
    // not passed.
    if (burstersPresent && dotTurns.has(e.from) && character(e.from) && !["turn", "dot", "break", "overkill", ...(dotByUlt.has(e.from) ? ["ultimate"] : [])].includes(path ?? "")) expect.fail(`${label}: ${units.get(e.from)?.name} has a DoT and attacks through "${path}" at seq ${e.seq}: not covered by this reading`);
    // ---- A Follow-Up ATK for points, at the mark.
    const ch = charged.get(e.effect ?? "");
    if (ch) {
      const where = `${label}: the Follow-Up ATK at seq ${e.seq}`;
      if (fresh) {
        const p = paid.get(ch.owner);
        expect(p && p.t === e.t && p.name === ch.spend.name && p.n === ch.spend.amount, `${where} is launched without its ${ch.spend.amount} "${ch.spend.name}"`).toBe(true);
        paid.delete(ch.owner);
        expect(last && last.t === e.t && character(last.actor) && ally(last.actor)!.place === "on", `${where} follows no attack by an On-Field character`).toBe(true);
        expect(last!.marked.has(ch.key), `${where} follows an attack that did not reach the marked enemy`).toBe(true);
        out.charged++;
      }
      expect(e.to, `${where} misses the enemy that has the mark`).toBe(holder.get(ch.key));
    }
    // ---- A Follow-Up ATK after an Ultimate, and the hits its points pay for.
    const fu = afterUlt.get(e.effect ?? "");
    if (fu) {
      const where = `${label}: the Follow-Up ATK at seq ${e.seq}`;
      if (fresh) {
        expect(cast && cast.t === e.t, `${where} follows no Ultimate`).toBe(true);
        expect(cast!.from === fu.owner, `${where} follows the Ultimate of ${fu.scope === "self" ? "someone else" : "its own owner"}`).toBe(fu.scope === "self");
        if (fu.onField) expect(character(cast!.from) && ally(cast!.from)!.place === "on", `${where} follows the Ultimate of a unit that is no On-Field character`).toBe(true);
        const by = launchedFor.get(e.effect!) ?? new Map<string, number>();
        if (fu.perActor !== undefined) expect(by.get(cast!.from) ?? 0, `${where}: ${units.get(cast!.from)?.name}'s Ultimates have launched it ${fu.perActor} time(s) already`).toBeLessThan(fu.perActor);
        by.set(cast!.from, (by.get(cast!.from) ?? 0) + 1); launchedFor.set(e.effect!, by);
        const used = fu.spends ? usedUp.get(fu.owner) : undefined;
        const points = used && used.t === e.t ? used.n : 0;
        if (fu.spends) usedUp.delete(fu.owner);
        const extra = fu.per ? Math.floor(points / fu.per.every) * fu.per.each : 0;
        // One hit per enemy standing for each hit "to all enemies", the listed count for any other, and the counted ones.
        const want = fu.hits.reduce((n, h) => n + (h.per ? extra : h.target === "all" ? standing().length * h.count : h.count), 0);
        salvos.set(e.attack!, { effect: e.effect!, want, hits: 0, killed: false });
        out.afterUltimate++; out.rockets += extra;
      }
      salvos.get(e.attack!)!.hits++;
    }
    // ---- A Follow-Up ATK of a kit with several rows of them.
    const chase = chaseRows.find((x) => x.effect === e.effect);
    if (chase) {
      const where = `${label}: the Follow-Up ATK at seq ${e.seq}`;
      if (fresh) {
        expect(last && last.t === e.t && last.actor !== chase.owner, `${where} follows no attack by another character`).toBe(true);
        expect(chase.due, `${where} is launched by an attack that is not to launch its row's (every ${chase.every} attack(s), ${chase.cap ?? "any number of"} time(s) between its owner's turns)`).toBe(last!.attack);
        chase.due = null; out.rowFollowUps++;
      }
      if (input.flat) expect(chase.hits.some((h) => near(e.amount!, chase.f.hit * h.mult)), `${where} deals ${e.amount}, which is no amount its own row lists`).toBe(true);
    }
    // ---- A Zone's Additional DMG.
    const zone = zones.get(e.effect ?? "");
    if (zone) {
      const where = `${label}: the Zone's hit at seq ${e.seq}`;
      if (fresh) {
        expect(zoneOn.has(zone), `${where} comes before the Zone is on`).toBe(true);
        expect(last && last.t === e.t, `${where} follows no attack`).toBe(true);
        expect(zoneCause.has(last!.attack), `${where}: the attack it follows was followed already`).toBe(false);
        zoneCause.set(last!.attack, e.attack!); zoneHits.set(e.attack!, 0); out.zone++;
      }
      const cause = last!, pool = [...cause.reached].filter((id) => !down.has(id));
      expect(zoneCause.get(cause.attack), `${where} belongs to no attack of the Zone's`).toBe(e.attack);
      expect(pool.includes(e.to), `${where} lands on an enemy the attack did not reach`).toBe(true);
      expect(near(hp.get(e.to)!, hp.get(most(pool, (id) => hp.get(id)!))!), `${where} lands on ${units.get(e.to)?.name}, which has not the most HP among the enemies the attack reached`).toBe(true);
      zoneHits.set(e.attack!, zoneHits.get(e.attack!)! + 1);
      expect(zoneHits.get(e.attack!)!, `${where} is one more than the enemies the attack reached`).toBeLessThanOrEqual(cause.reached.size);
    }
    hp.set(e.to, hp.get(e.to)! - e.amount!);
  });

  // ---- After the walk.
  // Every attack a Counter row's count names was answered by that row (with no enemy defeated: a defeated attacker
  // is answered by a rule of the kit that is not restated here).
  if (!down.size) for (const row of counterRows) expect(row.got, `${label}: the Counter ${row.effect} did not answer exactly the attacks its count of ${row.every} names`).toEqual(row.due);
  for (const c of chaseRows) expect(c.due === null || !standing().length, `${label}: attack ${c.due} was to launch the Follow-Up ATK ${c.effect} and did not`).toBe(true);
  expect([...paid.keys()], `${label}: points were taken and no Follow-Up ATK was launched for them`).toEqual([]);
  for (const [attack, s] of salvos) expect(s.killed ? s.hits <= s.want : s.hits === s.want, `${label}: the Follow-Up ATK of attack ${attack} has ${s.hits} hit(s); one per enemy standing and one per point counted make ${s.want}`).toBe(true);
  // Every attack after the Zone was on is followed, the fight's last one aside (the fight may have ended on it).
  for (const attack of eligible.slice(0, -1)) expect(zoneCause.has(attack), `${label}: attack ${attack} is not followed by the Zone's Additional DMG`).toBe(true);
  for (const [attack, cause] of [...zoneCause].map(([cause, attack]) => [attack, cause] as const)) expect(zoneHits.get(attack)! >= 1, `${label}: the Zone's attack after attack ${cause} deals nothing`).toBe(true);
  // The bursts, looked at once the whole record is known: which DoT hits were set off, and what a tick is.
  const ticks = new Map<string, Set<number>>();
  for (const b of burstAt) {
    const k = tl.events.findIndex((e) => e.seq === b.seq);
    const set = tl.events.slice(b.from + 1, k).filter((e) => e.kind === "hit" && pathOf(e) === "dot");
    expect(b.from >= 0 && tl.events[b.from].t === tl.events[k].t, `${label}: the DoTs at seq ${b.seq} are set off outside their owner's Ultimate`).toBe(true);
    expect(set.length, `${label}: ${b.n} DoT(s) are announced at seq ${b.seq}`).toBe(b.n);
    for (const e of set) burstHits.add(e.seq!);
    out.bursts += b.n;
  }
  for (const e of tl.events) if (e.kind === "hit" && pathOf(e) === "dot" && !burstHits.has(e.seq!)) { const key = `${e.from}|${e.to}`; ticks.set(key, (ticks.get(key) ?? new Set()).add(e.amount!)); }
  if (burstAt.length) {
    // Replayed in order: the DoTs on standing enemies at each burst are the ones that have not ticked their turns.
    const count = new Map<number, number>(), opened = new Map<number, { from: string; to: string }>();
    const gone = new Set<string>();
    for (const e of tl.events) {
      if (e.kind === "kill" && e.to) gone.add(e.to);
      const b = burstAt.find((x) => x.seq === e.seq);
      if (b) {
        const k = tl.events.findIndex((x) => x.seq === b.seq);
        // The DoT this Ultimate's own attack applied a moment ago is not one the enemies had: it is not set off.
        const own = tl.events.slice(b.from + 1, k).find((x) => x.kind === "hit" && x.from === b.owner && pathOf(x) === "ultimate")?.attack;
        const active = [...opened].filter(([attack, d]) => attack !== own && !gone.has(d.to) && (count.get(attack) ?? 0) < dotTurns.get(d.from)!).map(([attack]) => attack).sort((x, y) => x - y);
        const set = tl.events.slice(b.from + 1, k).filter((x) => x.kind === "hit" && pathOf(x) === "dot");
        expect(set.map((x) => x.attack).sort((x, y) => x! - y!), `${label}: the DoTs set off at seq ${b.seq} are not the ones on the enemies`).toEqual(active);
        for (const x of set) {
          const d = opened.get(x.attack!)!;
          expect([x.from, x.to], `${label}: the DoT hit at seq ${x.seq} is not its own owner's, on the enemy it is on`).toEqual([d.from, d.to]);
          const one = [...(ticks.get(`${x.from}|${x.to}`) ?? [])];
          expect(one.some((v) => near(v * b.share, x.amount!)), `${label}: the DoT hit at seq ${x.seq} is ${x.amount}, which is ${Math.round(b.share * 100)}% of no tick of that DoT (${one.join(", ")})`).toBe(true);
        }
      }
      if (e.kind !== "hit") continue;
      const d = dots.get(e.attack!);
      if (d && (pathOf(e) === "turn" || pathOf(e) === "ultimate") && !opened.has(e.attack!)) opened.set(e.attack!, d);
      if (d && pathOf(e) === "dot" && !burstHits.has(e.seq!)) count.set(e.attack!, (count.get(e.attack!) ?? 0) + 1);
    }
    // Its turns are left alone: no DoT ticks more often than its turns, and one that was set off still ticks them all.
    for (const [attack, n] of count) expect(n, `${label}: the DoT of attack ${attack} ticks more often than its turns`).toBeLessThanOrEqual(dotTurns.get(dots.get(attack)!.from)!);
    const setOff = new Set(tl.events.filter((e) => burstHits.has(e.seq!)).map((e) => e.attack!));
    expect([...setOff].some((attack) => count.get(attack) === dotTurns.get(dots.get(attack)!.from)), `${label}: no DoT that was set off ticks all its turns afterwards`).toBe(true);
  }
  if (setbacks) expect(setbacks.told, `${label}: the stacks announced are not the attacks the Counter King received`).toBe(Math.min(setbacks.cap, setbacks.seen.size));
  for (const r of recorders) expect(r.split, `${label}: a shared True DMG is not dealt to every enemy standing`).toBeNull();
  return out;
}

/**
 * The Energy a page states for its holder's own moves, from the events alone (task 8, fifth review). The facts are
 * restated here from the invented page and the fight's input, not read from the profile: the Ultimate's cost, the
 * Energy at the start, what one turn move gives and what one Follow-Up ATK gives. The holder is Off-Field and no
 * enemy acts in the fight, so nothing else gives Energy.
 * - Each attack through the holder's turn effect gives the turn move's gain, and each attack through a Follow-Up ATK
 *   effect of theirs the Follow-Up ATK's, once per attack whatever the number of enemies hit.
 * - The Ultimate is cast at the start of the first turn on which the ledger has reached its cost, and on no other: a
 *   cast with less is refused, and so is a turn move with the cost in the ledger and no cast at its time.
 */
interface MoveEnergyFacts { holder: string; cost: number; start: number; turn: number; followUp: number }
const MOVE_ENERGY: Record<string, MoveEnergyFacts> = {
  // The page: "Basic ATK regenerates 15 Energy", "Follow-Up ATK regenerates 12 Energy", an Ultimate at 100 Energy.
  // The input takes the half of the cost a character starts with away again (energy: -50).
  "s2-damage-move-energy": { holder: "Appraiser", cost: 100, start: 0, turn: 15, followUp: 12 },
};
function checkMoveEnergy(label: string, tl: Timeline, f: MoveEnergyFacts) {
  const id = tl.units.find((u) => u.name === f.holder)!.id;
  const out = { turns: 0, followUps: 0, ultimates: [] as number[] };
  const seen = new Set<number>();
  let energy = f.start, castAt: number | null = null;
  for (const e of tl.events) {
    if (e.from !== id) continue;
    if (e.kind === "ultimate") {
      expect(energy, `${label}: ${f.holder} casts with ${energy} Energy of ${f.cost} at ${e.t}`).toBeGreaterThanOrEqual(f.cost);
      energy -= f.cost; castAt = e.t; out.ultimates.push(e.t);
      continue;
    }
    if (e.kind !== "hit" || e.attack === undefined || seen.has(e.attack)) continue;
    seen.add(e.attack);
    if (e.effect === `${id}:turn`) {
      if (energy >= f.cost && castAt !== e.t) expect.fail(`${label}: ${f.holder} has ${energy} Energy of ${f.cost} at ${e.t} and casts no Ultimate`);
      energy += f.turn; out.turns++;
    } else if (e.effect?.startsWith(`${id}:follow-up`)) { energy += f.followUp; out.followUps++; }
    else if (e.effect !== `${id}:ultimate`) expect.fail(`${label}: ${f.holder} attacks through "${e.effect}" at seq ${e.seq}: not covered by this reading`);
  }
  return out;
}

describe("Counters against an independent reading of the events (stage 2)", () => {
  const fights = buildStage2();
  const copy = (name: string) => structuredClone(fights.find((r) => r.name === name)!.fight) as Timeline;

  it("every stage 2 character fight keeps the record's rules, and Counters were seen", () => {
    let seen = 0;
    for (const r of fights) { checkRecord(r.name, r.fight); seen += r.fight.events.filter((e) => e.kind === "counter").length; }
    expect(seen).toBeGreaterThan(20);
  });

  it("Dan Heng • Imbibitor Lunae answers every fifth attack on him, and no attack on anyone else counts", () => {
    // Counted here from the hits alone: the distinct enemy attacks that reached a0. Guard (a1) stands beside him.
    for (const name of ["s2-dan-counter-wave", "s2-dan-counter-alone-boss", "s2-dan-counter-flat"]) {
      const tl = copy(name);
      const mine = (e: Timeline["events"][number]) => e.kind === "hit" && e.from!.startsWith("e") && e.to === "a0" && tl.effects!.find((x) => x.id === e.effect)!.path === "enemy";
      const onDan: number[] = [];
      const answers: number[] = [];
      for (const e of tl.events) {
        if (mine(e) && !onDan.includes(e.attack!)) onDan.push(e.attack!);
        if (e.kind === "counter" && e.from === "a0") { answers.push(e.answers!); expect(e.stacks, name).toBe(5); expect(e.answers, `${name}: answered at once`).toBe(onDan.at(-1)); }
      }
      expect(onDan.length, name).toBeGreaterThanOrEqual(5);
      expect(answers, name).toEqual(onDan.filter((_, i) => i % 5 === 4));
      if (name === "s2-dan-counter-wave") expect(tl.events.some((e) => e.kind === "hit" && e.from!.startsWith("e") && e.to === "a1"), "an unrelated ally is attacked too").toBe(true);
    }
  });

  it("refuses a Counter that aims elsewhere, answers nothing, answers twice or was never opened", () => {
    const first = (tl: Timeline) => tl.events.find((e) => e.kind === "counter")!;
    const aimed = copy("s2-dan-counter-flat"); first(aimed).to = first(aimed).to === "e0" ? "e1" : "e0";
    expect(() => checkRecord("aimed elsewhere", aimed)).toThrow(/someone other than its attacker|first hit misses/);
    const nothing = copy("s2-dan-counter-flat"); first(nothing).answers = first(nothing).attack;
    expect(() => checkRecord("answers nothing", nothing)).toThrow(/answers no attack an enemy made/);
    const twice = copy("s2-typical-counter-kit"); const cs = twice.events.filter((e) => e.kind === "counter"); cs[1].answers = cs[0].answers; cs[1].to = cs[0].to;
    expect(() => checkRecord("answered twice", twice)).toThrow(/answered twice|first hit misses/);
    const unopened = copy("s2-dan-counter-flat"); unopened.events = unopened.events.filter((e) => e.kind !== "counter");
    expect(() => checkRecord("never opened", unopened)).toThrow(/no Counter opened/);
    const ally = copy("s2-two-counters-area"); first(ally).effect = first(ally).from === "a0" ? "a1:counter" : "a0:counter";
    expect(() => checkRecord("someone else's effect", ally)).toThrow(/belongs to someone else/);
  });

  it("every summon of a kit is one unit with one owner: it arrives once, acts only after that, and its points add up (defect 2)", () => {
    // The fights of task 4, counted here from the units and events alone.
    const seen = { summons: 0, memosprites: 0, arrivals: 0, points: 0, extra: 0, charged: 0, dismissed: 0 };
    for (const r of fights) {
      const tl = r.fight as Timeline & { penalties?: { cause: string; actor?: string }[] };
      for (const u of tl.units) if (u.summon?.owner) { if (u.summon.kind === "memosprite") seen.memosprites++; else seen.summons++; }
      seen.arrivals += tl.events.filter((e) => e.kind === "summon").length;
      seen.dismissed += tl.events.filter((e) => e.kind === "dismiss").length;
      seen.points += tl.events.filter((e) => e.kind === "resource").length;
      seen.extra += tl.events.filter((e) => e.kind === "boon" && / takes an extra turn$/.test(e.text ?? "")).length;
      seen.charged += (tl.penalties ?? []).filter((p) => p.cause === "Caught in Recollection" && p.actor).length;
    }
    // Pip (twice), Thunder-Lord, Ember, Super Svarog, Blazer, Volt-Lord, Golem, Cinder and Bolt-Lord; Evey, Netherwing,
    // Shade (four times), Glutton, Little Cloud (three times), Wyrm, Summer Chorus and Little Mist. The revision of
    // task 4 added five fights: the counts were 8 and 8. Task 7 (team effects) added one fight with a memosprite,
    // s2-team-state-for-fight (a fifth Shade, whose skill puts its owner in a state): 13 memosprites became 14.
    expect([seen.summons, seen.memosprites]).toEqual([10, 14]);
    // A summon that acts with its owner's Ultimate: read from the events alone, each such attack stands at the moment
    // of one Ultimate of its owner, after it, and there is one per Ultimate.
    const ult = copy("s2-summon-with-ultimate");
    const cinder = ult.units.find((u) => u.summon?.owner)!;
    const casts = ult.events.filter((e) => e.kind === "ultimate" && e.from === cinder.summon!.owner);
    const repeats = new Map<number, { t: number; seq: number }>();
    for (const e of ult.events) if (e.kind === "hit" && e.from === cinder.id && e.effect!.endsWith(":ultimate") && !repeats.has(e.attack!)) repeats.set(e.attack!, { t: e.t, seq: e.seq! });
    expect(casts.length).toBeGreaterThan(1);
    expect([...repeats.values()].map((x) => x.t)).toEqual(casts.map((e) => e.t));
    [...repeats.values()].forEach((x, i) => expect(x.seq).toBeGreaterThan(casts[i].seq!));
    // Its ordinary turns are the only moments it acts otherwise.
    const own = new Set(ult.turns!.filter((x) => x.id === cinder.id).map((x) => x.t));
    // (Break DMG it causes with the Ultimate belongs to that attack, under its Break effect: told apart by the attack id.)
    for (const e of ult.events) if (e.kind === "hit" && e.from === cinder.id && !repeats.has(e.attack!)) expect(own.has(e.t), `Cinder acts at ${e.t}`).toBe(true);
    // A Counter with a share for adjacent targets: within one Counter's attack, every hit but the first lands on an
    // enemy standing beside the attacker it answers, and never on the attacker again.
    const splash = copy("s2-summon-splash");
    const row = splash.units.filter((u) => u.side === "enemy").map((u) => u.id);
    let beside = 0;
    for (const c of splash.events.filter((e) => e.kind === "counter")) {
      const mine = splash.events.filter((e) => e.kind === "hit" && e.attack === c.attack && e.effect === c.effect);
      expect(mine[0].to, "the first hit is the attacker's").toBe(c.to);
      for (const e of mine.slice(1)) { expect(Math.abs(row.indexOf(e.to!) - row.indexOf(c.to!)), `${e.to} beside ${c.to}`).toBe(1); beside++; }
    }
    expect(beside).toBeGreaterThan(10);
    expect(seen.arrivals).toBe(seen.summons + seen.memosprites);
    expect(seen.points).toBeGreaterThan(20);
    expect(seen.extra).toBeGreaterThan(5);
    // One more than before the revision: Little Mist, charged when its owner's Ultimate brings it.
    expect(seen.charged).toBe(4);
    // Bolt-Lord, when its owner falls. From the record alone: it had acted before, and never after.
    expect(seen.dismissed).toBe(1);
    const left = copy("s2-summon-leaves-and-advances");
    const bye = left.events.find((e) => e.kind === "dismiss")!;
    expect(left.events.some((e) => e.kind === "hit" && e.from === bye.to && e.seq! < bye.seq!)).toBe(true);
    expect(left.events.some((e) => e.from === bye.to && e.seq! > bye.seq!)).toBe(false);
    expect(left.turns!.filter((x) => x.id === bye.from && x.t > bye.t).length, "its owner fights on").toBeGreaterThan(0);
    // Every advance of its owner's action stands at the moment of one of its own turns, on which it attacked.
    const pushes = left.events.filter((e) => e.kind === "boon" && e.from === bye.to && / advances .* action by 50%$/.test(e.text ?? ""));
    expect(pushes.length).toBeGreaterThan(1);
    for (const e of pushes) {
      expect(e.to).toBe(bye.from);
      expect(left.turns!.some((x) => x.id === bye.to && x.t === e.t), `an advance at ${e.t} outside its turns`).toBe(true);
      expect(left.events.some((x) => x.kind === "hit" && x.from === bye.to && x.t === e.t && x.seq! < e.seq!), `an advance at ${e.t} without an attack`).toBe(true);
    }
    // The memosprite a Skill and an Ultimate both summon: one arrival, at its owner's first Ultimate, before any turn of theirs.
    const first = copy("s2-memosprite-ultimate-first");
    const came = first.events.filter((e) => e.kind === "summon");
    expect(came).toHaveLength(1);
    expect(first.events.find((e) => e.kind === "ultimate" && e.from === came[0].from)).toMatchObject({ t: came[0].t, seq: came[0].seq! - 1 });
    // Strength in Numbers, counted here: On-Field characters and the memosprites that have arrived, at the boon's moment.
    const crowd = copy("s2-strength-in-numbers");
    const boon = crowd.events.find((e) => /^Strength in Numbers: /.test(e.text ?? ""))!;
    const ids = new Set(crowd.events.filter((e) => e.kind === "summon" && e.seq! < boon.seq!).map((e) => e.to));
    const onField = (crowd as unknown as { units: { side: string; summon?: unknown; place?: string }[] }).units.filter((u) => u.side === "ally" && !u.summon).length - 3;
    const memos = crowd.units.filter((u) => u.summon?.kind === "memosprite" && ids.has(u.id)).length;
    expect([onField, memos, boon.text]).toEqual([7, 2, "Strength in Numbers: 9 on-field characters and memosprites, +25% Strength"]);
    expect(crowd.events.filter((e) => e.kind === "summon" && e.seq! < boon.seq!).length, "an ordinary summon had arrived too, and is not counted").toBe(3);
    // The same records, damaged: each is refused by name.
    const renumber = (tl: Timeline) => { tl.events.forEach((e, i) => { e.seq = i; }); return tl; };
    const points = "s2-memosprite-points-extra-turn";
    const early = copy(points); early.events = early.events.filter((e) => e.kind !== "summon");
    expect(() => checkRecord("never arrives", early)).toThrow(/acts at seq \d+ before it arrives/);
    const twice = copy(points); twice.events.splice(1, 0, { ...twice.events.find((e) => e.kind === "summon")! });
    expect(() => checkRecord("arrives twice", renumber(twice))).toThrow(/arrives twice/);
    const stranger = copy(points); stranger.events.find((e) => e.kind === "summon")!.from = "a0";
    expect(() => checkRecord("brought in by someone else", stranger)).toThrow(/not from the owner of the unit it brings in/);
    const twin = copy(points); twin.units.push({ ...twin.units.find((u) => u.summon?.owner)!, id: "a9" });
    expect(() => checkRecord("fielded twice", twin)).toThrow(/is fielded more than once/);
    const orphan = copy(points); orphan.units.find((u) => u.summon?.owner)!.summon!.owner = "e0";
    expect(() => checkRecord("no owner", orphan)).toThrow(/has no owner among the squad's characters/);
    const sum = copy(points); sum.events.find((e) => e.kind === "resource")!.stacks = 9;
    expect(() => checkRecord("points do not add up", sum)).toThrow(/do not add up/);
    const kept = copy(points); const used = kept.events.find((e) => e.kind === "resource" && e.amount! < 0)!; used.amount = used.amount! + 8; used.stacks = 8;
    expect(() => checkRecord("points kept back", kept)).toThrow(/are not all that were held/);
    const again = copy(points); const at = again.events.findIndex((e) => e.kind === "boon" && / takes an extra turn$/.test(e.text ?? "")); again.events.splice(at, 0, { ...again.events[at] });
    expect(() => checkRecord("two extra turns", renumber(again))).toThrow(/takes two extra turns at one moment/);
    const leaves = "s2-summon-leaves-and-advances";
    const other = copy(leaves); other.events.find((e) => e.kind === "dismiss")!.from = "a1";
    expect(() => checkRecord("dismissed by someone else", other)).toThrow(/not from the owner of the unit that disappears/);
    const dup = copy(leaves); const di = dup.events.findIndex((e) => e.kind === "dismiss"); dup.events.splice(di, 0, { ...dup.events[di] });
    expect(() => checkRecord("disappears twice", renumber(dup))).toThrow(/disappears twice/);
    const standing = copy(leaves); const si = standing.events.findIndex((e) => e.kind === "dismiss"); const [moved] = standing.events.splice(si, 1);
    const before = standing.events.findIndex((e) => e.kind === "fall"); standing.events.splice(before, 0, moved);
    expect(() => checkRecord("disappears while its owner stands", renumber(standing))).toThrow(/while its owner is not knocked down at that moment/);
    const ghost = copy(leaves); const gi = ghost.events.findIndex((e) => e.kind === "dismiss");
    const push = ghost.events.findIndex((e) => e.kind === "boon" && e.from === ghost.events[gi].to); const [after] = ghost.events.splice(push, 1); after.t = ghost.events[gi - 1].t; ghost.events.splice(gi, 0, after);
    expect(() => checkRecord("acts after it disappeared", renumber(ghost))).toThrow(/acts at seq \d+ after it disappeared/);
    const turn = copy(leaves); const dt = turn.events.find((e) => e.kind === "dismiss")!; turn.turns!.push({ t: dt.t + 1, id: dt.to! });
    expect(() => checkRecord("a turn after it disappeared", turn)).toThrow(/takes a turn after it disappeared/);
    const wrong = copy(points) as Timeline & { penalties: { actor?: string }[] }; wrong.penalties[0].actor = "a1";
    expect(() => checkRecord("charged for a character", wrong)).toThrow(/which is no memosprite/);
    const late = copy("s2-memosprite-arrivals") as Timeline & { penalties: { t: number }[] }; late.penalties[1].t = 0;
    expect(() => checkRecord("charged at the start for a later arrival", late)).toThrow(/is not charged when .* arrives/);
    const missed = copy("s2-memosprite-arrivals") as Timeline & { penalties: unknown[] }; missed.penalties.pop();
    expect(() => checkRecord("one arrival not charged", missed)).toThrow(/arrives without its Caught in Recollection penalty/);
    // A summon's hit through its owner's effect (the owner-side half of the old double count) is not a record the engine writes.
    const owners = copy("s2-summon-own-turns");
    const hit = owners.events.find((e) => e.kind === "hit" && owners.units.find((u) => u.id === e.from)?.summon?.owner)!;
    hit.effect = owners.effects!.find((x) => x.id.startsWith(`${owners.units.find((u) => u.id === hit.from)!.summon!.owner}:`))!.id;
    expect(() => checkRecord("a summon's hit through its owner's effect", owners)).toThrow(/the effect belongs to someone else/);
  });

  it("a timed team effect ends at the start of its holder's last counted turn, and at no other moment (task 7)", () => {
    const seen = { put: 0, ended: 0, open: 0, draws: 0 };
    for (const r of fights) { const x = checkTimed(r.name, r.fight); for (const k of ["put", "ended", "open", "draws"] as const) seen[k] += x[k]; }
    // Every way a timed effect is held is in the record: by its owner, by every enemy standing, by each enemy hit;
    // and a base chance that left some enemies out.
    // 100 uses on a unit, 5 of them feed lines of a base chance that left some enemy out. 9 ends: 7 on the fast enemy
    // of s2-team-three-turns, the entry state of s2-team-entry-state, and one stack of s2-team-stacks-on-hit on an
    // enemy its owner stopped hitting. 37 uses were still counting when their holder was defeated or the fight was
    // over, and every other one was followed by a new use before its holder's last counted turn.
    // (The pages of these fights are invented: fixtures/cw/roster-stage2.ts, STAGE2_SYNTHETIC.)
    // 37 was 40 while the invented HP-loss stacks of s2-team-hp-loss-stacks lasted three of their owner's turns. They
    // last two now (the fixture's numbers were changed to be its own), so three uses near the end of that fight have
    // their second turn inside it, each after a newer use; the 16 uses, and no end, are as before.
    expect(seen).toEqual({ put: 100, ended: 9, open: 37, draws: 5 });
    // Three turns of each enemy. The fast enemy outruns the Skill, so it ends on it between two uses, each time at
    // the third turn the enemy takes after the use; the slow ones are covered again before their third turn.
    const hys = copy("s2-team-three-turns");
    const runner = hys.units.find((u) => u.name === "Runner")!.id;
    const used = (e: Timeline["events"][number]) => e.kind === "boon" && / on 3 enemies \(3 turns\)$/.test(e.text ?? "");
    const uses = hys.events.filter(used);
    const ends = hys.events.filter((e) => e.kind === "boon" && / ends$/.test(e.text ?? ""));
    expect(uses.length).toBeGreaterThan(3);
    expect(ends.length).toBeGreaterThan(3);
    expect(new Set(ends.map((e) => e.to))).toEqual(new Set([runner]));
    for (const e of ends) {
      const use = uses.filter((u) => u.seq! < e.seq!).at(-1)!;
      expect(hys.turns!.filter((x) => x.id === runner && x.t > use.t && x.t <= e.t).length, `the end at ${e.t}`).toBe(3);
    }
    // A state from entering combat, counted down at the start of its owner's turns: it ends at her third turn exactly,
    // and it is told before the first entering-combat attack of the squad, which a character listed before her deals.
    const entry = copy("s2-team-entry-state");
    const her = entry.units.find((u) => u.name === "Hall Diva")!.id;
    const encore = entry.events.filter((e) => e.kind === "boon" && /Encore/.test(e.text ?? ""));
    expect(encore.map((e) => [e.text, e.t])).toEqual([["Hall Diva: Encore (3 turns)", 0], ["Hall Diva: Encore ends", entry.turns!.filter((x) => x.id === her)[2].t]]);
    const opening = entry.events.filter((e) => e.kind === "hit" && e.t === 0);
    expect(opening.map((e) => entry.units.find((u) => u.id === e.from)!.name)).toEqual(["Opener"]);
    expect(entry.units.findIndex((u) => u.name === "Opener")).toBeLessThan(entry.units.findIndex((u) => u.name === "Hall Diva"));
    expect(encore[0].seq!).toBeLessThan(opening[0].seq!);
    // The same records, damaged: each is refused by name.
    const renumber = (tl: Timeline) => { tl.events.forEach((e, i) => { e.seq = i; }); return tl; };
    const kept = copy("s2-team-entry-state"); kept.events = kept.events.filter((e) => e.text !== "Hall Diva: Encore ends");
    expect(() => checkTimed("never ends", renumber(kept))).toThrow(/is still on after 3 turns/);
    const early = copy("s2-team-three-turns");
    const first = early.events.find((e) => e.kind === "boon" && / ends$/.test(e.text ?? ""))!;
    const second = early.turns!.filter((x) => x.id === runner && x.t < first.t).at(-1)!;
    early.events.splice(early.events.indexOf(first), 1);
    first.t = second.t;
    early.events.splice(early.events.findIndex((e) => e.t >= second.t), 0, first);
    expect(() => checkTimed("ends a turn early", renumber(early))).toThrow(/ends after 2 turn\(s\)/);
    const twice = copy("s2-team-entry-state"); const end = twice.events.findIndex((e) => e.text === "Hall Diva: Encore ends"); twice.events.splice(end, 0, { ...twice.events[end] });
    expect(() => checkTimed("ends twice", renumber(twice))).toThrow(/ends twice/);
    const fewer = copy("s2-team-three-turns"); const put = fewer.events.find(used)!; put.text = put.text!.replace("on 3 enemies", "on 2 enemies");
    expect(() => checkTimed("an enemy left out", fewer)).toThrow(/3 enemies stand/);
    const stranger = copy("s2-team-three-turns"); stranger.events.find(used)!.from = runner;
    expect(() => checkTimed("applied by an enemy", stranger)).toThrow(/is not an ally's/);
  });

  it("the Elation abilities of a page: every count, grant, cast and forced Skill follows from the events before it (defect 5)", () => {
    // Every Elation fight of the stage 2 record is read, and no other fight of it is an Elation fight.
    expect(fights.filter((r) => r.fight.events.some((e) => e.kind === "punchline" || e.kind === "aha")).map((r) => r.name)).toEqual(Object.keys(ELATION_FIGHTS));
    const by: Record<string, ReturnType<typeof checkElationPages>> = {};
    for (const [name, facts] of Object.entries(ELATION_FIGHTS)) by[name] = checkElationPages(name, copy(name), facts);
    const seen = (name: string) => { const { gated, closed, withheld, forced, casts, converted, instants, aimedSkill, aimedUlt, unaimedUlt } = by[name]; return { gated, closed, withheld, forced, casts, converted, instants, aimedSkill, aimedUlt, unaimedUlt }; };
    // What the five fights hold, as re-recorded with the second version of task 6 (docs/CURRENCY_WARS_STAGE2.md says
    // why each changed). Elation DMG a move added 80 times; 4 turn moves of the fast On-Field Trailblazer added none
    // because their own Certified Banger had run out (the squad's highest was not nothing then); 7 Ultimates were
    // cast: 4 by the Trailblazer, each with its grant, 3 of them followed by a forced Elation Skill and one that had
    // cleared the wave by none; 3 by Evanescia at the 480 Energy her card lists, one of them On-Field. Aha acts 7
    // times in the Trailblazer's fights, at the SPD THEIR page-kit members give THEM (it was 3 or 4 at 80 SPD).
    // On-Field Evanescia is attacked, and each hit taken gives Energy that becomes Certified Banger: 14 notes there.
    expect(Object.keys(by).map((k) => seen(k))).toEqual([
      { gated: 33, closed: 4, withheld: 0, forced: 0, casts: 1, converted: 4, instants: 7, aimedSkill: 4, aimedUlt: 1, unaimedUlt: 0 },
      { gated: 20, closed: 0, withheld: 0, forced: 2, casts: 2, converted: 0, instants: 7, aimedSkill: 0, aimedUlt: 0, unaimedUlt: 0 },
      { gated: 15, closed: 0, withheld: 0, forced: 1, casts: 2, converted: 0, instants: 7, aimedSkill: 0, aimedUlt: 0, unaimedUlt: 0 },
      { gated: 7, closed: 0, withheld: 0, forced: 0, casts: 1, converted: 4, instants: 4, aimedSkill: 4, aimedUlt: 1, unaimedUlt: 0 },
      { gated: 5, closed: 0, withheld: 0, forced: 0, casts: 1, converted: 14, instants: 4, aimedSkill: 4, aimedUlt: 1, unaimedUlt: 0 },
    ]);
    // Whom the second amount of each of Evanescia's Ultimates went to, read from the Ultimate's own hits: Off-Field
    // the last enemy her three random hits struck, which in both fights is the second of the row and not the weakest
    // standing enemy (the first, where the first version put it every time); On-Field the one enemy the typical
    // Ultimate was aimed at.
    expect(Object.keys(by).map((k) => by[k].aimed)).toEqual([[{ to: "e1", random: ["e2", "e1", "e1"] }], [], [], [{ to: "e1", random: ["e0", "e1", "e1"] }], [{ to: "e0", random: [] }]]);
    // The fixed Punchline of a forced Elation Skill, without any number of the fight's own: in the flat fight against
    // one wall Sparxie's first hit is the same hit in an Aha Instant and when an Ultimate forces her Skill, but for
    // the Punchline counted. The wiki's multiplier is 1 + 5P / (P + 240).
    const mult = (n: number) => 1 + (5 * n) / (n + 240);
    const flat = by["s2-elation-forced-skill"];
    expect(flat.forcedFirst.length).toBeGreaterThan(1);
    expect(flat.instantFirst.length).toBeGreaterThan(1);
    for (const f of flat.forcedFirst) for (const i of flat.instantFirst) {
      expect([f.unit, i.unit, f.punchline]).toEqual(["Sparxie", "Sparxie", 20]);
      expect(f.amount / i.amount, `forced with ${f.punchline} against an Instant with ${i.punchline}`).toBeCloseTo(mult(20) / mult(i.punchline), 9);
    }
    // The squad held 10 and 17 Punchline when the two Skills were forced, not 20: the forced Skill did not simply
    // count the squad's. (The first version asked that no Instant of the fight count 20. With Aha at the SPD the
    // page-kit members give, one of the seven Instants happens to; the other six count 8, 15, 16, 15, 11 and 11, so
    // the comparison above is with other amounts of Punchline, and the squad's at the forced Skills is asked here.)
    expect(flat.forcedFirst.map((f) => f.squad)).toEqual([10, 17]);
    expect(flat.instantFirst.map((i) => i.punchline)).toEqual([8, 15, 16, 15, 11, 20, 11]);
    // At 3 stars the page states 40, and the Skill is the ally's with the larger base. The first of the two Ultimates
    // there clears the first wave: its grant is given and, with nobody standing, no Skill is used for it.
    expect(by["s2-elation-forced-skill-designation"].forcedFirst.map((f) => [f.unit, f.punchline])).toEqual([["Silver Wolf LV.999", 40]]);
  });

  it("refuses an Elation record whose count, gate, cast, grant or forced Skill is not what the events before it give (defect 5)", () => {
    const renumber = (tl: Timeline) => { tl.events.forEach((e, i) => { e.seq = i; }); return tl; };
    const read = (name: string, tl: Timeline) => checkElationPages(name, tl, ELATION_FIGHTS[name]);
    const on = "s2-elation-trailblazer-on-field", forced = "s2-elation-forced-skill", off = "s2-elation-evanescia-off-field";
    const COUNT = /\((\d+) Certified Banger counted\)/;
    // The Trailblazer's Skill counting their own Certified Banger where Evanescia holds more.
    const own = copy(on);
    const more = own.events.find((e) => e.kind === "hit" && e.from === "a0" && COUNT.test(e.text ?? "") && Number(COUNT.exec(e.text!)![1]) > 20)!;
    for (const e of own.events) if (e.attack === more.attack && e.from === "a0" && e.text) e.text = e.text.replace(COUNT, "(20 Certified Banger counted)");
    expect(() => read(on, own)).toThrow(/the Certified Banger Trailblazer \(Elation\)'s Skill counts \(their own \d+, the most in the squad \d+\)/);
    // The Skill's Elation DMG left out on a turn the Trailblazer holds Certified Banger, and put in on one they hold none.
    const gone = copy(on);
    const first = gone.events.find((e) => e.kind === "hit" && e.from === "a0" && /with the Skill/.test(e.text ?? ""))!;
    gone.events = gone.events.filter((e) => !(e.from === "a0" && e.attack === first.attack));
    expect(() => read(on, renumber(gone))).toThrow(/adds no Elation DMG while its owner holds Certified Banger/);
    const extra = copy(on);
    // A turn move of the Trailblazer directly followed by its Punchline note: nothing was added there.
    const bare = extra.events.findIndex((e, i) => e.kind === "hit" && e.effect === "a0:turn" && extra.events[i + 1].kind === "punchline");
    expect(bare).toBeGreaterThan(0);
    extra.events.splice(bare + 1, 0, { ...first, t: extra.events[bare].t, attack: 99999 });
    expect(() => read(on, renumber(extra))).toThrow(/adds Elation DMG it has no Certified Banger or no target for/);
    // An Ultimate a turn early: the fixed 10 Energy per attack has not filled it. (With the generic 30 it would have.)
    const early = copy(forced);
    const cast = early.events.findIndex((e) => e.kind === "ultimate" && e.from === "a1");
    const turns = early.events.map((e, i) => (e.kind === "hit" && e.effect === "a1:turn" && i < cast ? i : -1)).filter((i) => i >= 0);
    early.events.splice(turns.at(-1)!, 0, { ...early.events[cast], t: early.events[turns.at(-1)!].t });
    expect(() => read(forced, renumber(early))).toThrow(/casts with 90 Energy of 100/);
    // The notes of an Ultimate without its cast: a grant and a forced Elation Skill that no Ultimate stands behind.
    const late = copy(forced);
    late.events.splice(late.events.findIndex((e) => e.kind === "ultimate" && e.from === "a1"), 1);
    expect(() => read(forced, renumber(late))).toThrow(/one forced Elation Skill per Ultimate/);
    // A forced Elation Skill used twice for one grant.
    const twice = copy(forced);
    const at = twice.events.findIndex((e) => e.kind === "elation" && /forced by an Ultimate/.test(e.text ?? ""));
    const end = twice.events.findIndex((e, i) => i > at && !(e.kind === "hit" && e.effect === "a0:elation"));
    twice.events.splice(end, 0, ...twice.events.slice(at, end).map((e) => ({ ...e, attack: e.attack === undefined ? undefined : 99999 })));
    expect(() => read(forced, renumber(twice))).toThrow(/a forced Elation Skill is followed by a second Elation Skill/);
    // The grant for another ally, and another amount.
    const other = copy(forced);
    const note = other.events.find((e) => e.kind === "banger" && / \(Ultimate\): \+20 Certified Banger → Sparxie\.$/.test(e.text ?? ""))!;
    note.text = note.text!.replace("+20", "+10");
    expect(() => read(forced, other)).toThrow(/the Certified Banger of the forced Elation Skill and who is given it/);
    // Certified Banger from Energy twice for one turn (no second gain of Energy stands behind the second note), and
    // more than the Energy that was kept.
    const again = copy(off);
    const swap = again.events.findIndex((e) => e.kind === "banger" && /Certified Banger from \d+ Energy\.$/.test(e.text ?? ""));
    again.events.splice(swap, 0, { ...again.events[swap] });
    expect(() => read(off, renumber(again))).toThrow(/Certified Banger from Energy that no turn and no hit taken gave Evanescia/);
    const fat = copy(off);
    const one = fat.events.find((e) => e.kind === "banger" && /Certified Banger from \d+ Energy\.$/.test(e.text ?? ""))!;
    one.text = one.text!.replace(/\+\d+ Certified Banger from/, "+60 Certified Banger from");
    expect(() => read(off, fat)).toThrow(/the Energy of the turn that was kept, and as much Certified Banger \(at most 100\)/);
    // The second version of task 6. The second amount of her Ultimate on the weakest standing enemy, where the first
    // version put it, instead of the enemy the Ultimate's last random hit struck; and left out while that enemy stands.
    const eva = (tl: Timeline) => tl.units.find((u) => u.name === "Evanescia")!.id;
    const second = (tl: Timeline) => { const hits = tl.events.filter((e) => e.kind === "hit" && e.from === eva(tl) && /Elation DMG with the Ultimate/.test(e.text ?? "")); return hits.filter((e) => e.attack === hits[0].attack).at(-1)!; };
    const moved = copy(off);
    expect(second(moved).to).toBe("e1");
    second(moved).to = "e0";
    expect(() => read(off, moved)).toThrow(/the second amount of Evanescia's Ultimate goes to .+, the enemy the Ultimate attacked, and not to /);
    const dropped = copy(off);
    dropped.events.splice(dropped.events.indexOf(second(dropped)), 1);
    expect(() => read(off, renumber(dropped))).toThrow(/the second amount of Evanescia's Ultimate was not dealt while .+, whom the Ultimate attacked, still stands/);
    // The same amount a second time, for the other enemy her random hits struck.
    const both = copy(off);
    both.events.splice(both.events.indexOf(second(both)) + 1, 0, { ...second(both), to: "e0" });
    expect(() => read(off, renumber(both))).toThrow(/a second hit for the enemy the Ultimate attacked/);
    // Her Skill's Elation DMG on another enemy than the one the Skill attacked.
    const astray = copy(off);
    const rider = astray.events.find((e) => e.kind === "hit" && e.from === eva(astray) && /Elation DMG with the Skill/.test(e.text ?? ""))!;
    rider.to = astray.units.find((u) => u.side === "enemy" && u.id !== rider.to)!.id;
    expect(() => read(off, astray)).toThrow(/Evanescia's Skill adds Elation DMG for .+, the enemy the Skill attacked, and not for /);
    // On-Field her Ultimate costs the 480 Energy her card lists: a cast a turn early, with the 400 the first version
    // held to be the most a cost can be, is not one the ledger allows.
    const onField = "s2-elation-evanescia-on-field";
    const soon = copy(onField);
    const ult = soon.events.findIndex((e) => e.kind === "ultimate" && e.from === eva(soon));
    const before = soon.events.map((e, i) => (e.kind === "hit" && e.effect === `${eva(soon)}:turn` && i < ult ? i : -1)).filter((i) => i >= 0);
    soon.events.splice(before.at(-1)!, 0, { ...soon.events[ult], t: soon.events[before.at(-1)!].t });
    expect(() => read(onField, renumber(soon))).toThrow(/Evanescia casts with \d+ Energy of 480/);
    // Energy of hits she took whose notes are gone: her next Skill counts Certified Banger the ledger does not hold.
    const kept = copy(onField);
    for (let n = 0; n < 2; n++) kept.events.splice(kept.events.findLastIndex((e) => e.kind === "banger" && /Certified Banger from \d+ Energy\.$/.test(e.text ?? "")), 1);
    expect(() => read(onField, renumber(kept))).toThrow(/the Certified Banger Evanescia's Skill counts \(their own \d+, the most in the squad \d+\)/);
    // The squad's Punchline used up by a forced Elation Skill.
    const used = copy(forced);
    const k = used.events.findIndex((e) => e.kind === "elation" && /forced by an Ultimate/.test(e.text ?? ""));
    const next = used.events.findIndex((e, i) => i > k && e.kind === "punchline");
    used.events[next] = { ...used.events[next], punchline: Number(/\+(\d+) Punchline/.exec(used.events[next].text!)![1]), text: used.events[next].text!.replace(/\(\d+\)$/, `(${/\+(\d+) Punchline/.exec(used.events[next].text!)![1]})`) };
    expect(() => read(forced, used)).toThrow(/\d+ \+ \d+ Punchline/);
  });

  it("refuses a heal, a shield or a hit after the kill that won, and an HP cost paid by someone else", () => {
    const won = fights.filter((r) => r.fight.won);
    expect(won.length).toBeGreaterThan(0);
    for (const kind of ["heal", "shield", "hit"] as const) {
      const tl = structuredClone(won[0].fight) as Timeline;
      const end = tl.events.at(-1)!, model = tl.events.find((e) => e.kind === "hit" && e.from!.startsWith("a") && e.to!.startsWith("e"))!;
      // Put in after everything else and before the end, as the first version of the dispatcher wrote it.
      tl.events.splice(-1, 1, kind === "hit" ? { ...model, t: end.t, seq: end.seq } : { t: end.t, seq: end.seq, kind, from: "a0", to: "a0", amount: 5 }, { ...end, seq: end.seq! + 1 });
      expect(() => checkRecord(`${kind} after the win`, tl), kind).toThrow(/follows the kill that won the fight/);
    }
    // The fight with an HP cost: the same record with the cost landing on a squadmate is not one the engine writes.
    const costs = copy("s2-opening-and-support");
    const cost = costs.events.find((e) => e.kind === "hit" && costs.effects!.find((x) => x.id === e.effect)!.path === "self-cost")!;
    expect(cost.to).toBe(cost.from);
    cost.to = cost.from === "a0" ? "a1" : "a0";
    expect(() => checkRecord("a cost paid by a squadmate", costs)).toThrow(/an HP cost is paid by someone other than its owner/);
  });

  // ---- Task 8: damage clauses with a handler of their own, and Strength Through Setbacks.
  const whole = (name: string) => structuredClone(fights.find((r) => r.name === name)!);
  const clauses = (r: Stage2Record) => checkClauses(r.name, r.input, r.fight);
  it("marks, points, Follow-Up ATKs, a Zone, DoTs set off at once, recorded True DMG, the HP-loss tally and Strength Through Setbacks follow from the input and the events (task 8)", () => {
    const seen: ReturnType<typeof checkClauses> = { marks: 0, charged: 0, afterUltimate: 0, rockets: 0, zone: 0, bursts: 0, trueDmg: 0, tallies: 0, stacks: 0, counters: 0, rowCounters: 0, rowFollowUps: 0, cut: 0 };
    const by: Record<string, ReturnType<typeof checkClauses>> = {};
    for (const r of fights) { const x = clauses(r); by[r.name] = x; for (const k of Object.keys(seen) as (keyof typeof seen)[]) seen[k] += x[k]; }
    // What the fights of the record hold. A count that moves means a fight moved: re-record and say why.
    const none = { marks: 0, charged: 0, afterUltimate: 0, rockets: 0, zone: 0, bursts: 0, trueDmg: 0, tallies: 0, stacks: 0, counters: 0, rowCounters: 0, rowFollowUps: 0, cut: 0 };
    expect(Object.fromEntries(Object.entries(by).filter(([, x]) => Object.values(x).some((n) => n > 0)))).toEqual({
      // The mark at the start and its passing on at a kill; three Follow-Up ATKs for a Charge; two enhanced ones after her Ultimates.
      "s2-damage-mark-charge": { ...none, marks: 2, charged: 3, afterUltimate: 2 },
      // Three Follow-Up ATKs after On-Field Ultimates with 12 rockets between them (9, 4 and 12 points), and the Zone after nine attacks.
      "s2-damage-ultimate-follow-up": { ...none, afterUltimate: 3, rockets: 12, zone: 9 },
      // One DoT at the first Ultimate and four at the second.
      "s2-damage-dot-burst": { ...none, bursts: 5 },
      // The mark at the start and its two moves at each of two Ultimates; two True DMG amounts per Ultimate.
      "s2-damage-record": { ...none, marks: 5, trueDmg: 4 },
      // Four Ultimates of three hits.
      "s2-damage-hp-loss-tally": { ...none, tallies: 12 },
      // Seven attacks on the Counter King, and seven Counters each from him and from the other character.
      "s2-setbacks-counter-king": { ...none, stacks: 7, counters: 14 },
      // Second review. Fourteen attacks on the owner: the first row's Counter answers each and the second row's every second one.
      "s2-damage-two-counters": { ...none, rowCounters: 21 },
      // Eighteen attacks by the two others: the row limited to 3 between its owner's turns is launched by 14, the row limited to 1 by 5.
      "s2-damage-two-follow-ups": { ...none, rowFollowUps: 19 },
      // The six hits of the first Ultimate (two of them True DMG) are the attack Backend Shutdown cuts; the second Ultimate is whole.
      "s2-damage-shutdown-ultimate": { ...none, marks: 5, trueDmg: 4, cut: 6 },
      // Third review. Nothing at the first Ultimate (no DoT was on an enemy before it); three at the second: the page's
      // own from the turn before and two of the other character, and not the one that Ultimate's own attack applied.
      "s2-damage-zone-dot-page": { ...none, bursts: 3 },
      // Fourth review. Four Ultimates of the other character, the owner's own after the third: the first row's
      // Follow-Up ATK after the first, second and fourth (two per character, given back by the owner's Ultimate), the
      // second row's after the first three (three per character, never given back).
      "s2-damage-two-ultimate-follow-ups": { ...none, afterUltimate: 6 },
    });
    expect(seen).toEqual({ marks: 12, charged: 3, afterUltimate: 11, rockets: 12, zone: 9, bursts: 8, trueDmg: 8, tallies: 12, stacks: 7, counters: 14, rowCounters: 21, rowFollowUps: 19, cut: 6 });
  });

  it("the Energy a page states for its Basic ATK and for its Follow-Up ATK is what fills its Ultimate, and nothing else does (task 8, fifth review)", () => {
    const name = "s2-damage-move-energy", facts = MOVE_ENERGY[name];
    // Every seeded fight with such facts is read; this is the one.
    expect(Object.keys(MOVE_ENERGY).filter((k) => fights.some((r) => r.name === k))).toEqual([name]);
    // Eight turns of her own (100 to 800), a Follow-Up ATK between each two of them and one before the first (50 to
    // 750). Before her turn at 100 × k: 12k + 15(k - 1), which is 93 at 400 and 120 at 500. Then 20 + 3 × 27 at 800.
    expect(checkMoveEnergy(name, whole(name).fight, facts)).toEqual({ turns: 8, followUps: 8, ultimates: [500, 800] });
    // The record is not the fight of the generic 30 Energy per action, which the page's Basic ATK gave until the
    // review (its sentence stands behind the Follow-Up ATK's in the Ultimate's row): 138 before her turn at 400.
    expect(() => checkMoveEnergy(name, whole(name).fight, { ...facts, turn: 30 })).toThrow(/Appraiser has 138 Energy of 100 at 400 and casts no Ultimate/);
    // Nor the fight of a Follow-Up ATK that gives nothing: four turns of 15 before the cast at 500.
    expect(() => checkMoveEnergy(name, whole(name).fight, { ...facts, followUp: 0 })).toThrow(/Appraiser casts with 60 Energy of 100 at 500/);
    // An altered record: the first Ultimate left out (its cast and its hits).
    const none = whole(name);
    none.fight.events = none.fight.events.filter((e) => !(e.t === 500 && e.from === "a1" && (e.kind === "ultimate" || e.effect === "a1:ultimate")));
    expect(() => checkMoveEnergy(name, none.fight, facts)).toThrow(/Appraiser has 120 Energy of 100 at 500 and casts no Ultimate/);
    // An altered record: the first Ultimate a turn early, before her turn move at 400.
    const early = whole(name);
    const isCast = (e: Timeline["events"][number]) => e.t === 500 && e.from === "a1" && (e.kind === "ultimate" || e.effect === "a1:ultimate");
    const moved = early.fight.events.filter(isCast).map((e) => ({ ...e, t: 400 }));
    expect(moved.map((e) => e.kind)).toEqual(["ultimate", "hit", "hit"]);
    const rest = early.fight.events.filter((e) => !isCast(e));
    const at = rest.findIndex((e) => e.t === 400 && e.effect === "a1:turn");
    early.fight.events = [...rest.slice(0, at), ...moved, ...rest.slice(at)];
    expect(() => checkMoveEnergy(name, early.fight, facts)).toThrow(/Appraiser casts with 93 Energy of 100 at 400/);
    // An altered record: a Follow-Up ATK of hers taken out before the first Ultimate, twice. 120 - 24 is 96.
    const fewer = whole(name);
    const gone = new Set(fewer.fight.events.filter((e) => e.effect === "a1:follow-up" && e.t < 200).map((e) => e.attack));
    expect(gone.size).toBe(2);
    fewer.fight.events = fewer.fight.events.filter((e) => !gone.has(e.attack));
    expect(() => checkMoveEnergy(name, fewer.fight, facts)).toThrow(/Appraiser casts with 96 Energy of 100 at 500/);
  });

  it("refuses a record whose mark, points, Follow-Up ATK, Zone hit, DoT, True DMG, tally or stack is not what the events before it give (task 8)", () => {
    const hitsOf = (r: Stage2Record, effect: string) => r.fight.events.filter((e) => e.kind === "hit" && e.effect === effect);
    // A Follow-Up ATK at the mark that lands elsewhere, one launched without its Charge, and a mark given to the wrong enemy.
    const astray = whole("s2-damage-mark-charge"); const fu = hitsOf(astray, "a2:follow-up")[0]; fu.to = fu.to === "e0" ? "e1" : "e0";
    expect(() => clauses(astray)).toThrow(/misses the enemy that has the mark/);
    const unpaid = whole("s2-damage-mark-charge"); unpaid.fight.events = unpaid.fight.events.filter((e) => !(e.kind === "resource" && / uses 1 "Charge"/.test(e.text ?? "")));
    expect(() => clauses(unpaid)).toThrow(/is launched without its 1 "Charge"/);
    const misplaced = whole("s2-damage-mark-charge"); const first = misplaced.fight.events.find((e) => /becomes the "Lure"/.test(e.text ?? ""))!; first.to = first.to === "e0" ? "e1" : "e0";
    expect(() => clauses(misplaced)).toThrow(/with no holder it goes to the enemy the kit names/);
    const unmarked = whole("s2-damage-mark-charge"); unmarked.fight.events = unmarked.fight.events.filter((e) => !/becomes the "Lure"/.test(e.text ?? ""));
    expect(() => clauses(unmarked)).toThrow(/no enemy has the mark/);
    // A Follow-Up ATK after an Off-Field character's Ultimate, a second one for the same caster, a rocket too few, and a Zone hit on the wrong enemy.
    const rear = whole("s2-damage-ultimate-follow-up");
    const k = rear.fight.events.findIndex((e) => e.kind === "hit" && e.effect === "a3:follow-up");
    const castAt = rear.fight.events.slice(0, k).map((e) => e.kind).lastIndexOf("ultimate");
    rear.fight.events[castAt].from = "a2";
    expect(() => clauses(rear)).toThrow(/no On-Field character/);
    // The kit's limit is 2 per character (the fixture's own number since the second review). With no Ultimate of the
    // owner between them and Wide's cast written as Caster's, the record's three launches are all for Caster: one
    // more than the kit states.
    const twice = whole("s2-damage-ultimate-follow-up");
    twice.fight.events = twice.fight.events.filter((e) => !(e.kind === "ultimate" && e.from === "a3"));
    for (const e of twice.fight.events) if (e.kind === "ultimate" && e.from === "a1") e.from = "a0";
    expect(() => clauses(twice)).toThrow(/Caster's Ultimates have launched it 2 time\(s\) already/);
    // Fourth review: two rows that each launch one. The record as played is accepted. The first row's launch after
    // the fourth Ultimate written as the second row's: that row's three for Caster are used up and nothing gives them
    // back (a reading that starts every count again with the owner's Ultimate at 300 would accept it).
    expect(() => clauses(whole("s2-damage-two-ultimate-follow-ups"))).not.toThrow();
    const kept = whole("s2-damage-two-ultimate-follow-ups");
    for (const e of hitsOf(kept, "a1:follow-up").filter((x) => x.t === 400)) e.effect = "a1:follow-up:2";
    expect(() => clauses(kept)).toThrow(/Caster's Ultimates have launched it 3 time\(s\) already/);
    // The second row's launch after the first Ultimate written as the first row's: two launches of that row for one
    // cast, and the cast at 200 is then one more than its two per character.
    const merged = whole("s2-damage-two-ultimate-follow-ups");
    for (const e of hitsOf(merged, "a1:follow-up:2").filter((x) => x.t === 100)) e.effect = "a1:follow-up";
    expect(() => clauses(merged)).toThrow(/Caster's Ultimates have launched it 2 time\(s\) already/);
    // The first row's count is given back by its owner's Ultimate: without that cast in the record, its launch after
    // the fourth Ultimate is a third for Caster.
    const never = whole("s2-damage-two-ultimate-follow-ups");
    never.fight.events = never.fight.events.filter((e) => !(e.kind === "ultimate" && e.from === "a1"));
    expect(() => clauses(never)).toThrow(/Caster's Ultimates have launched it 2 time\(s\) already/);
    // (A rocket that deals nothing, so that no enemy's HP and no later Zone hit moves with it.)
    const long = whole("s2-damage-ultimate-follow-up"); const salvo = hitsOf(long, "a3:follow-up"); const rocket = salvo.filter((e) => e.attack === salvo[0].attack).at(-1)!;
    long.fight.events.splice(long.fight.events.indexOf(rocket) + 1, 0, { ...rocket, amount: 0 });
    expect(() => clauses(long)).toThrow(/has 8 hit\(s\); one per enemy standing and one per point counted make 7/);
    const low = whole("s2-damage-ultimate-follow-up"); const z = hitsOf(low, "a3:zone")[0]; z.to = ["e0", "e1", "e2"].find((id) => id !== z.to)!;
    expect(() => clauses(low)).toThrow(/has not the most HP|did not reach/);
    const early = whole("s2-damage-ultimate-follow-up"); early.fight.events = early.fight.events.filter((e) => !(e.kind === "resource" && /"Zone"/.test(e.text ?? "")));
    expect(() => clauses(early)).toThrow(/comes before the Zone is on/);
    // A DoT set off for another amount, by someone else's attack, or announced and not dealt.
    const burst = (r: Stage2Record) => { const at = r.fight.events.findIndex((e) => / at once$/.test(e.text ?? "")); return r.fight.events[at - 1]; };
    // (Not by a tenth: a Weakness Broken enemy takes a tenth more, a state this reading does not follow. It accepts the
    // stated share of any amount that DoT's ticks dealt on that enemy, so 110% of an unbroken tick would pass.)
    const more = whole("s2-damage-dot-burst"); burst(more).amount! *= 1.2;
    expect(() => clauses(more)).toThrow(/% of no tick of that DoT/);
    const other = whole("s2-damage-dot-burst"); burst(other).attack = other.fight.events.find((e) => e.kind === "hit" && e.effect === "a1:turn")!.attack;
    expect(() => clauses(other)).toThrow(/are not the ones on the enemies/);
    // Third review: the DoT an Ultimate's own attack applied a moment ago set off by that Ultimate, in the place of one
    // the enemy had, and as the only DoT of an Ultimate before which the enemy had none.
    const page = whole("s2-damage-zone-dot-page"); const cast = page.fight.events.filter((e) => e.kind === "hit" && e.effect === "a1:ultimate");
    expect(cast).toHaveLength(2);
    const mine = page.fight.events.find((e) => e.kind === "hit" && e.effect === "a1:dot" && e.t === cast[1].t)!; mine.attack = cast[1].attack;
    expect(() => clauses(page)).toThrow(/are not the ones on the enemies/);
    const lone = whole("s2-damage-zone-dot-page"); const c0 = lone.fight.events.findIndex((e) => e.kind === "hit" && e.effect === "a1:ultimate");
    const tick = lone.fight.events.find((e) => e.kind === "hit" && e.effect === "a1:dot")!;
    lone.fight.events.splice(c0 + 1, 0, { ...tick, t: lone.fight.events[c0].t, attack: lone.fight.events[c0].attack, amount: tick.amount! * 1.4 }, { kind: "boon", t: lone.fight.events[c0].t, from: "a1", text: "Siren: 1 DoT deals 140% at once" });
    lone.fight.events.forEach((e, i) => { e.seq = i; });
    expect(() => clauses(lone)).toThrow(/are not the ones on the enemies/);
    const silent = whole("s2-damage-dot-burst"); const b0 = burst(silent); silent.fight.events = silent.fight.events.filter((e) => e !== b0);
    expect(() => clauses(silent)).toThrow(/DoT\(s\) are announced/);
    // True DMG that is not the stated share of the record, an uneven split, and overkill that was recorded.
    const trueHits = (r: Stage2Record) => r.fight.events.filter((e) => /: True DMG/.test(e.text ?? ""));
    const padded = whole("s2-damage-record"); trueHits(padded)[0].amount! += 1;
    expect(() => clauses(padded)).toThrow(/% of the recorded/);
    const uneven = whole("s2-damage-record"); trueHits(uneven)[1].amount! += 1; trueHits(uneven)[2].amount! -= 1;
    expect(() => clauses(uneven)).toThrow(/shared evenly among/);
    const carried = whole("s2-damage-record"); const over = carried.fight.events.find((e) => e.effect === "a0:overkill")!; over.effect = "a0:turn";
    expect(() => clauses(carried)).toThrow(/% of the recorded/);
    const missed = whole("s2-damage-record"); trueHits(missed)[0].to = "e0";
    expect(() => clauses(missed)).toThrow(/misses the enemy the Ultimate was aimed at/);
    // An Ultimate sized from another tally.
    const sized = whole("s2-damage-hp-loss-tally"); hitsOf(sized, "a0:ultimate").at(-1)!.amount! += 1;
    expect(() => clauses(sized)).toThrow(/HP lost since the last one it is/);
    const unpaidCost = whole("s2-damage-hp-loss-tally"); const cost = hitsOf(unpaidCost, "a0:ultimate:self-cost")[1]; unpaidCost.fight.events = unpaidCost.fight.events.filter((e) => e !== cost);
    expect(() => clauses(unpaidCost)).toThrow(/HP lost since the last one it is/);
    // A Counter that did not grow, one that grew for somebody else, and an attack on the Counter King that was not counted.
    const flatKing = whole("s2-setbacks-counter-king"); hitsOf(flatKing, "a0:counter")[2].amount = 100;
    expect(() => clauses(flatKing)).toThrow(/deals 100; with 3 stack\(s\) it is 11[45]/);
    const squire = whole("s2-setbacks-counter-king"); hitsOf(squire, "a1:counter")[0].amount = 105;
    expect(() => clauses(squire)).toThrow(/with no stack\(s\) it is 100/);
    const uncounted = whole("s2-setbacks-counter-king"); const told = uncounted.fight.events.find((e) => /^Strength Through Setbacks ×2/.test(e.text ?? ""))!; uncounted.fight.events = uncounted.fight.events.filter((e) => e !== told);
    expect(() => clauses(uncounted)).toThrow(/reaches the Counter King and no stack is counted/);
    const capped = whole("s2-setbacks-counter-king"); capped.input.setbacks!.cap = 3;
    expect(() => clauses(capped)).toThrow(/does not follow an enemy attack on the Counter King|is miscounted|it is 115/);
    // A fight with a spread cannot have its amounts worked out again, and says so.
    const spread = whole("s2-setbacks-counter-king"); delete spread.input.flat;
    expect(() => clauses(spread)).toThrow(/only in a flat fight/);
  });

  it("refuses a record in which a row's Counter or Follow-Up ATK is not that row's own, or a Shutdown cuts only a part of an attack (second review of task 8)", () => {
    const hitsOf = (r: Stage2Record, effect: string) => r.fight.events.filter((e) => e.kind === "hit" && e.effect === effect);
    const answersOf = (r: Stage2Record, effect: string) => r.fight.events.filter((e) => e.kind === "counter" && e.effect === effect);
    let refused = 0;
    const refuses = (r: Stage2Record, by: RegExp) => { expect(() => clauses(r)).toThrow(by); refused++; };
    // ---- Two Counter rows. The record as it is passes; each damaged copy is refused by name.
    expect(() => clauses(whole("s2-damage-two-counters"))).not.toThrow();
    // The second row's answer written as the first row's: the first row answers that attack twice.
    const merged = whole("s2-damage-two-counters"); answersOf(merged, "a0:counter:2")[0].effect = "a0:counter";
    refuses(merged, /answers attack \d+ a second time for the same row/);
    // The second row left out, as the fight played it before the review: the attacks its count names go unanswered.
    const dropped = whole("s2-damage-two-counters"); dropped.fight.events = dropped.fight.events.filter((e) => e.effect !== "a0:counter:2");
    refuses(dropped, /the Counter a0:counter:2 did not answer exactly the attacks its count of 2 names/);
    // The second row answering the first attack on its owner, which its count of two does not name.
    const eager = whole("s2-damage-two-counters"); answersOf(eager, "a0:counter")[0].effect = "a0:counter:2";
    refuses(eager, /which is not one its row's count of 2 names/);
    // The second row's count written as the first row's.
    const miscounted = whole("s2-damage-two-counters"); answersOf(miscounted, "a0:counter:2")[0].stacks = 1;
    refuses(miscounted, /counted another number of attacks than its row's 2/);
    // The second row dealing the first row's amount, and a Counter of a row the kit does not list.
    const sized = whole("s2-damage-two-counters"); hitsOf(sized, "a0:counter:2")[0].amount = hitsOf(sized, "a0:counter")[0].amount;
    refuses(sized, /deals 75; hit 1 of its own row is 190/);
    const third = whole("s2-damage-two-counters"); answersOf(third, "a0:counter:2")[0].effect = "a0:counter:3";
    refuses(third, /is of no row of its owner's kit/);
    // ---- Two Follow-Up ATK rows.
    expect(() => clauses(whole("s2-damage-two-follow-ups"))).not.toThrow();
    // The row limited to one launch between its owner's turns, launched again by the next attack.
    const again = whole("s2-damage-two-follow-ups"); const echo = hitsOf(again, "a2:follow-up:2")[0];
    const after = again.fight.events.findIndex((e) => e.kind === "hit" && e.effect === "a1:turn");
    again.fight.events.splice(after + 1, 0, { ...echo, attack: 9999 });
    refuses(again, /is launched by an attack that is not to launch its row's \(every 1 attack\(s\), 1 time\(s\) between its owner's turns\)/);
    // The other row's first launch left out while it had all three of its launches.
    const skipped = whole("s2-damage-two-follow-ups"); const volley = hitsOf(skipped, "a2:follow-up")[0].attack;
    skipped.fight.events = skipped.fight.events.filter((e) => e.attack !== volley);
    refuses(skipped, /attack 1 was to launch the Follow-Up ATK a2:follow-up and did not/);
    // One row's launch written through the other row's effect, as if the page had one Follow-Up ATK.
    const single = whole("s2-damage-two-follow-ups"); hitsOf(single, "a2:follow-up:2")[0].effect = "a2:follow-up";
    refuses(single, /is launched by an attack that is not to launch its row's/);
    // A row dealing the other row's amount.
    const swapped = whole("s2-damage-two-follow-ups"); hitsOf(swapped, "a2:follow-up:2")[0].amount = 25;
    refuses(swapped, /deals 25, which is no amount its own row lists/);
    // A launch after its own owner's attack.
    const selfish = whole("s2-damage-two-follow-ups"); const own = selfish.fight.events.findIndex((e) => e.kind === "hit" && e.effect === "a2:turn");
    selfish.fight.events.splice(own + 2, 0, { ...hitsOf(selfish, "a2:follow-up:2")[0], t: selfish.fight.events[own].t, attack: 9999 });
    refuses(selfish, /follows no attack by another character/);
    // ---- A Shutdown over an Ultimate of several parts.
    expect(() => clauses(whole("s2-damage-shutdown-ultimate"))).not.toThrow();
    const trueHits = (r: Stage2Record) => r.fight.events.filter((e) => /: True DMG/.test(e.text ?? ""));
    // As the fight played it before the review: the first hit cut, the rest of the same attack whole.
    const partly = whole("s2-damage-shutdown-ultimate"); hitsOf(partly, "a1:ultimate")[2].amount = 100;
    refuses(partly, /deals more than 1 DMG in the attack a Shutdown cuts/);
    // True DMG of the cut attack at its full share (20% of the recorded 10.1), and at less than its share allows.
    const uncut = whole("s2-damage-shutdown-ultimate"); trueHits(uncut)[0].amount = 2.02;
    refuses(uncut, /deals more than 1 DMG in the attack a Shutdown cuts/);
    const less = whole("s2-damage-shutdown-ultimate"); trueHits(less)[0].amount = 0.5;
    refuses(less, /is 0\.5, and 20% of the recorded 10\.1\d* is 2\.02\d*, cut to 1 DMG at most/);
    const shared = whole("s2-damage-shutdown-ultimate"); trueHits(shared)[2].amount = 3.15;
    refuses(shared, /deals more than 1 DMG in the attack a Shutdown cuts/);
    // The second Ultimate cut as well: the Shutdown is over after the first attack.
    const still = whole("s2-damage-shutdown-ultimate"); trueHits(still)[3].amount = 1;
    refuses(still, /is 1, and 20% of the recorded 220 is 44/);
    // The same record without the affix is the first Ultimate dealing far too little.
    const plainly = whole("s2-damage-shutdown-ultimate"); plainly.input.affixes = [];
    refuses(plainly, /is 1, and 20% of the recorded 10\.1\d* is 2\.02/);
    expect(refused).toBe(17);
  });
});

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
    const t = newTally();
    for (const s of SCENARIOS) settle(s.name, s.state(), t);
    expect(t.fights).toBe(SCENARIOS.length);
    met(t, "falls", "kills", "penalty", "Squad Life Assassin", "no countdown", "Action Value left", "countdown ran out", "Aha Instant", "Hidden MMR", "Elation ore",
      "Elation Lucky Strike", "Punchline at the start", "Aha's SPD", "collision", "Express Fuel", "Light Rail", "Squad HP charged", "Uncleared node", "short of the minimum progress",
      "Store income", "Store income with Fuel", "Hacking Console", "Reward gold", "Encounter equipment", "ore for a kill", "a kill with no ore",
      // Stage 2 (defect 3): every kind of opposition, both Assassins, and a clock under 100 with and without Ultimate Instant.
      "Encounter: ordinary waves", "Boss node: one Boss enemy", "Elite enemies", "Time Assassin stands here", "Squad Life Assassin stands here", "Time Assassin took Action Value",
      "Ultimate Instant", "under 100 left outside a Boss node");
    expect(t.elation).toBeGreaterThan(5);
    expect(t.express).toBeGreaterThan(5);
    expect(t.losses).toBeGreaterThan(5);
  });

  it("the whole seeded runs, battle by battle", () => {
    const t = newTally();
    expect(RUN_WITNESSES.map((r) => r.name)).toEqual(expect.arrayContaining(WHOLE_RUNS.map((r) => r.name)));
    const lengths: Record<string, number> = {};
    for (const run of RUN_WITNESSES) {
      const fought: string[] = [];
      const end = run.play((after, before) => {
        check(`${run.name} #${fought.length + 1}`, before, after, run.pack, t);
        fought.push(`${nodeKind(before)[0]}${after.last!.won ? "W" : "L"}`);
      });
      expect(fought.join(" "), `${run.name}: its fights, in order`).toBe(run.fights);
      expect(end.result, run.name).not.toBeNull();
      lengths[run.name] = fought.length;
    }
    // Each run on its own, not a total: 12, 10 and 14 fights (16, 10 and 15 before stage 3b's Boss value).
    // The original "more than 10" holds for a run on each pack.
    expect(lengths).toEqual({ "run-s3-smart": 12, "run-full47": 10, "run-47-buying": 14 });
    for (const pack of [PACK, P47]) expect(Math.max(...RUN_WITNESSES.filter((r) => r.pack === pack).map((r) => lengths[r.name])), "the longest run on each pack").toBeGreaterThan(10);
    expect(t.fights, "fights in the whole runs").toBe(36);
    for (const kind of ["Reward", "Strategy", "Combat", "Boss"]) expect(t.kinds[kind] ?? 0, `${kind} nodes in the whole runs`).toBeGreaterThan(0);
    met(t, "kills", "Reward gold", "Streak", "Aha Instant", "Squad HP charged", "countdown ran out");
    expect(Math.min(t.wins, t.losses, t.elation, t.rolls), "won, lost and Elation fights and rolls in the whole runs").toBeGreaterThan(5);
  }, 120_000);

  it("extra seeds: every node kind, won and lost", () => {
    const t = newTally();
    // "oracle-7" was added in stage 2 (defect 10): on the wiki's countdown none of the first five runs has a fight in
    // which a character falls, and this one does. The five are all kept.
    for (const [seed, rank, smart] of [["oracle-1", "A0-1", true], ["oracle-2", "A2-1", true], ["oracle-3", "A3-1", true], ["oracle-4", "A2-1", false], ["oracle-5", "A0-1", false], ["oracle-7", "A2-1", false]] as const) {
      let n = 0;
      autoplay(seed, rank, smart, (after, before) => check(`${seed} ${rank} #${++n}`, before, after, PACK, t));
    }
    for (const kind of ["Reward", "Strategy", "Combat", "Encounter", "Boss"]) expect(t.kinds[kind] ?? 0, `${kind} nodes in the extra seeds`).toBeGreaterThan(0);
    expect(t.losses, "lost fights in the extra seeds").toBeGreaterThan(0);
    met(t, "falls", "penalty", "Reward gold", "Streak", "Aha Instant", "Squad HP charged");
    // Stage 2 (defect 3): whole runs from A2 meet Encounter nodes as ordinary waves, and Boss nodes with their one Boss.
    met(t, "Encounter: ordinary waves", "Boss node: one Boss enemy", "Elite enemies", "Ultimate Instant", "under 100 left outside a Boss node");
    expect(t.fights).toBeGreaterThan(60);
    expect(t.rolls, "rolls after a fight that the oracle made itself").toBeGreaterThan(30);
  }, 120_000);

  /**
   * packs.ts autoplay on another pack: the same choices in the same order (the first option everywhere, the easy
   * Encounter, and the buying policy before each fight when `smart`).
   */
  function playOn(pack: CwPack, seed: string, smart: boolean, onBattle: (after: RunState, before: RunState) => void): RunState {
    let s = newRun(pack, seed, "A0-1");
    for (let guard = 0; guard < 600 && s.phase !== "over"; guard++) {
      if (s.phase === "environment") s = chooseEnvironment(s, pack, 0);
      else if (s.phase === "teaBreak") s = pickTea(s, pack, 0);
      else if (s.phase === "plotArmor") s = s.plotArmor!.current!.uid === undefined ? chooseProtagonist(s, pack, eligible(s)[0].uid) : choosePlotArmor(s, pack, 0);
      else if (s.phase === "strategy") s = pickStrategy(s, pack, 0);
      else if (s.phase === "supply") { const n = pickSupply(s, pack, 0); s = n.phase === "supply" ? skipSupply(n, pack) : n; }
      else if (s.phase === "encounter") s = { ...s, phase: "prep", encounter: "easy" };
      else if (s.phase === "result") s = advance(s, pack);
      else { if (smart) s = prepare(s, pack); const before = s; s = battle(s, pack); onBattle(s, before); }
    }
    return s;
  }

  it("the stage 2 fixture cohort: runs on the stage 2 roster are reported and paid from their events, battle by battle", () => {
    // Four of the cohort's forty runs (cw-stage2-measurements.test.ts plays all forty for the clear rate): seeds s0 to
    // s2 with the buying policy and s0 without. Their squads have the kits stage 2 changed, which no run on PACK has.
    // And, since stage 3, s13 without the buying policy: with the stage 3 generic Energy none of the four fields Cipher
    // any more, and s13 is the first seed whose run without buying does (11 fights).
    const t = newTally();
    const names = new Set<string>();
    const kept: { won?: RunState; lost?: RunState; twins?: RunState } = {};
    for (const [seed, smart] of [["s0", true], ["s1", true], ["s2", true], ["s0", false], ["s13", false]] as const) {
      let n = 0;
      const end = playOn(STAGE2_PACK, seed, smart, (after, before) => {
        check(`stage 2 roster ${seed}${smart ? "" : " passive"} #${++n}`, before, after, STAGE2_PACK, t);
        const units = after.last!.timeline?.units ?? [];
        for (const u of units) if (u.side === "ally") names.add(u.name);
        const memos = units.filter((u) => u.summon?.kind === "memosprite");
        if (after.last!.won && memos.length && nodeKind(before) === "Combat") kept.won ??= before;
        if (!after.last!.won && nodeKind(before) !== "Reward") kept.lost ??= before;
        if (new Set(memos.map((u) => u.name)).size < memos.length) kept.twins ??= before;
      });
      expect(end.result, seed).not.toBeNull();
    }
    // Stage 2 had 59 wins and 13 losses. Changing generic Energy gave 55 and 17,
    // plus 2 and 9 for s13 without buying. The shorter kit reference and fractional
    // cast estimates add two wins overall. Stage 3b's Boss value (1.2 -> 1.6): s2 with buying loses its Plane 2 Boss
    // (won before), and s13 without buying is over one fight sooner (its last Combat, a loss, is not reached): 82 fights,
    // 58 won, 24 lost. Every other run plays the same fights. Each report must still follow its events.
    expect([t.fights, t.wins, t.losses, t.kinds]).toEqual([82, 58, 24, { Reward: 20, Strategy: 13, Combat: 38, Boss: 11 }]);
    met(t, "kills", "Reward gold", "Streak", "Interest", "Base income", "Squad HP charged", "Uncleared node", "countdown ran out", "Action Value left", "Boss node: one Boss enemy", "Elite enemies", "Ultimate Instant");
    // The kits of stage 2 fought in them: memosprites as units of their own, a Counter kit, Elation pages, team effects.
    for (const name of ["Evernight", "Evey", "Hyacine", "Little Ica", "Castorice", "Netherwing", "Robin • Summeretto", "Summer Songbirds", "Yunli", "Black Swan", "Jiaoqiu", "Cipher", "Evanescia", "Topaz & Numby"]) expect([...names], name).toContain(name);

    // Payouts and refusals on those fights. Each wrong settlement agrees with itself, as in the last test of this file.
    type Wrong = (after: RunState, report: BattleReport) => void;
    const copy = (s: RunState): RunState => structuredClone(s);
    let refused = 0;
    const refuses = (name: string, by: RegExp, before: RunState | undefined, wrong: Wrong) => {
      expect(before, `${name}: the runs have such a fight`).toBeDefined();
      const after = battle(before!, STAGE2_PACK);
      check(`${name}, as settled`, before!, copy(after), STAGE2_PACK, newTally());
      const bad = copy(after);
      wrong(bad, bad.last!);
      let said = "";
      try { check(name, before!, bad, STAGE2_PACK, newTally()); } catch (e) { said = (e as Error).message; }
      expect(said, `the oracle accepted: ${name}`).toMatch(by);
      refused++;
    };
    const memo = (r: BattleReport) => r.timeline!.units.find((u) => u.summon?.kind === "memosprite")!;
    refuses("a kill left out of the count of a fight with a memosprite", /counts/, kept.won, (_, r) => { r.combat!.kills -= 1; });
    refuses("a memosprite's hits written as its owner's", /the effect belongs to someone else/, kept.won, (_, r) => { const m = memo(r); for (const e of r.timeline!.events) if (e.kind === "hit" && e.from === m.id) e.from = m.summon!.owner; });
    refuses("a second memosprite for the same owner", /is fielded more than once/, kept.won, (_, r) => { const m = memo(r); r.timeline!.units.push({ ...m, id: `a${r.timeline!.units.filter((u) => u.side === "ally").length}` }); });
    refuses("a memosprite that arrives twice", /arrives twice/, kept.won, (_, r) => { const at = r.timeline!.events.findIndex((e) => e.kind === "summon"); r.timeline!.events.splice(at + 1, 0, { ...r.timeline!.events[at] }); r.timeline!.events.forEach((e, k) => { e.seq = k; }); });
    refuses("a streak bonus paid twice", /gold, source by source/, kept.won, (s, r) => { r.payments!.push({ source: "Streak", gold: 1 }); s.gold += 1; });
    refuses("one Squad HP less charged for a lost node", /Squad HP lost/, kept.lost, (s, r) => { r.hpLost -= 1; s.hp += 1; const p = r.payments!.find((x) => x.hp !== undefined && x.hp < 0); if (p) p.hp! += 1; });
    refuses("a lost node reported as won", /result/, kept.lost, (_, r) => { r.won = true; });
    // Two copies of a character each field their own memosprite: accepted as settled, and refused when one is given the other's owner.
    refuses("two memosprites of one name given to one owner", /is fielded more than once/, kept.twins, (_, r) => { const twins = r.timeline!.units.filter((u) => u.summon?.kind === "memosprite"); const same = twins.filter((u) => u.name === twins.find((x) => twins.filter((y) => y.name === x.name).length > 1)!.name); same[1].summon!.owner = same[0].summon!.owner; });
    expect(refused).toBe(8);
  }, 180_000);

  it("a fight that a page's Elation abilities alone make an Elation fight is reported and paid from its events (defect 5)", () => {
    const TB = "Trailblazer (Elation)", EV = "Evanescia";
    // The scenario pack has no page for either character, only Strengths. `paged` adds the two pages of the offline
    // Elation fixture (roster-stage2.ts; synthetic amounts) and nothing else.
    const paged: CwPack = { ...SP, info: { ...SP.info, ...Object.fromEntries([TB, EV].map((name) => [name, { ...SP.info![name], abilities: ELATION_PACK.info![name].abilities, summaries: ELATION_PACK.info![name].summaries }])) } };
    const unit = (uid: number, name: string, stars: 1 | 2 | 3 = 1) => ({ uid, name, cost: SP.characters.find((c) => c.name === name)!.cost, stars, items: [] as string[] });
    const pad = <T,>(list: T[], n: number): (T | null)[] => [...list, ...Array<null>(n).fill(null)].slice(0, n);
    const board = (from: string, on: ReturnType<typeof unit>[], off: ReturnType<typeof unit>[], extra: Partial<RunState> = {}): RunState => ({ ...scenario(from), on: pad(on, 4), off: pad(off, 6), ...extra });
    const t = newTally(), bare = newTally();
    /** The board, who uses an Elation Skill with the pages, and who does without them (null: no Elation fight at all). */
    const boards: [string, RunState, string[], string[] | null][] = [
      // On-Field the fixture page names an Elation Skill and lists none: Aha is there, nobody uses a Skill.
      ["the Trailblazer On-Field, alone of Elation", board("main-combat-p1", [unit(1, TB, 2), unit(2, "Feixiao")], [unit(3, "Natasha")]), [], null],
      ["the Trailblazer Off-Field behind Sparxie", board("main-combat-p1-elite", [unit(1, "Sparxie", 2), unit(2, "Feixiao", 2)], [unit(3, TB, 2)]), [TB, "Sparxie"], ["Sparxie"]],
      ["Evanescia Off-Field, alone of Elation", board("main-combat-p1-elite", [unit(1, "Feixiao"), unit(2, "Welt")], [unit(3, EV, 2)]), [EV], null],
      // At the Elite Combat node (stage 3): at the Strategy node of stage 2, Feixiao's Ultimate, which the stage 3 generic
      // Energy brings to his first turn, ends the fight at 99.9 AV, before Aha's first Instant at 100.
      ["Evanescia On-Field, alone of Elation", board("main-combat-p1-elite", [unit(1, EV, 2), unit(2, "Feixiao")], [unit(3, "Natasha")]), [], null],
      ["both, at a Boss node", board("main-boss-p1", [unit(1, TB), unit(2, "Welt")], [unit(4, EV), unit(5, "Natasha")]), [EV], null],
      // With the Express: the Trailblazer is a Trailblaze Silver Rail member, and the Express fights beside Aha.
      ["the Trailblazer on an Express board", board("express-forward2-boss", [unit(1, "Welt"), unit(2, "Himeko • Nova"), unit(5, TB)], [unit(3, "March 7th (The Hunt)"), unit(4, "Sunday")]), [], null],
    ];
    for (const [label, before, participants, without] of boards) {
      const { report, f } = check(label, before, battle(before, paged), paged, t);
      // check() has compared the Elation report with the events. What these fights must hold besides:
      expect(f.instants, `${label}: Aha Instants`).toBeGreaterThan(0);
      expect([f.elation, f.ahas, report.elation!.participants], label).toEqual([true, 1, participants]);
      // The same board on the pack without the pages: a name, a Bond or a Strength makes no Elation fight, and beside
      // Sparxie the Trailblazer is no participant.
      const plain = check(`${label}, no page`, before, battle(before, SP), SP, bare);
      expect([plain.f.elation, plain.f.ahas, plain.report.elation?.participants], `${label}, no page`).toEqual(without ? [true, 1, without] : [false, 0, undefined]);
    }
    expect([t.fights, t.elation, bare.fights, bare.elation]).toEqual([boards.length, boards.length, boards.length, 1]);
    // The Express board had its collisions with and without the page.
    met(t, "collision", "Aha Instant", "Punchline at the start", "Aha's SPD");
    met(bare, "collision");
  });

  it("the bonuses behind the remaining Action Value, at each starting condition", () => {
    const t = newTally();
    const rules = [rule("Surplus Value"), rule("Cost Control"), rule("Cleared With No DMG Taken")];
    // Max HP that is not a multiple of 5: 40% of it is not a whole number.
    for (const maxHp of [100, 108, 109, 112]) for (const hp of [20, maxHp - 30, maxHp - 3, maxHp]) {
      const { report, f } = settle(`rewards ${hp}/${maxHp}`, { ...scenario("main-boss-p3-rewards"), strategies: rules, advantage: ["victory"], maxHp, hp }, t);
      expect(f.avLeft).toBeGreaterThanOrEqual(100);
      expect(report.payments!.some((p) => p.source === "Victory Commendation")).toBe(hp < maxHp - 8);
    }
    // Inside the last 100 Action Value the Commendation is not due, and the other bonuses shrink with what is left.
    const late = settle("late win", { ...scenario("main-boss-p3"), strategies: rules, advantage: ["victory"], hp: 20 }, t);
    expect(late.f.avLeft).toBeLessThan(100);
    expect(late.report.payments!.some((p) => p.source === "Victory Commendation")).toBe(false);
    // A lost fight has no Action Value to pay from, whatever the clock showed.
    for (const name of ["main-boss-p3-loss", "main-revive35-falls"]) {
      const lost = settle(`${name} with rules`, { ...scenario(name), strategies: rules, advantage: ["victory"] }, t);
      if (lost.report.won) continue;
      expect(lost.report.payments!.filter((p) => ["Surplus Value", "Cost Control", "Victory Commendation"].includes(p.source))).toEqual([]);
    }
    met(t, "Surplus Value", "Cost Control", "Victory Commendation", "Cleared With No DMG Taken", "a heal cut short by Max HP", "Action Value left");
    expect(t.fights).toBe(19);
  });

  it("every heal in the order of the rules, each cut by the ones before it", () => {
    const t = newTally();
    const heals = [rule("Interastral Peace Insurance"), rule("Cost Control"), rule("Struggle Protocol"), rule("Restore Vitality")];
    const won = { ...scenario("main-boss-p3-rewards"), strategies: heals, advantage: ["sustained-combat", "victory"] };
    // From 1 HP every heal fits whole: 10, 8, 50, then what is left of 40 under 100.
    expect(sources(settle("all heals from 1", { ...won, hp: 1 }, t).report, "hp")).toEqual(["Interastral Peace Insurance", "Cost Control", "Struggle Protocol", "Restore Vitality"]);
    // With more Max HP there is room for the later ones too, and each is cut where the squad fills up.
    for (const [hp, maxHp] of [[1, 200], [60, 200], [95, 200], [150, 200], [186, 200], [199, 200], [70, 100], [85, 100], [99, 100]])
      settle(`all heals ${hp}/${maxHp}`, { ...won, hp, maxHp }, t);
    expect(sources(settle("all heals from 1 of 200", { ...won, hp: 1, maxHp: 200 }, t).report, "hp"))
      .toEqual(["Interastral Peace Insurance", "Cost Control", "Struggle Protocol", "Restore Vitality", "Sustained Combat", "Victory Commendation"]);
    // A lost fight that would end the run: the Safety Mechanism leaves 1 HP, Claims Settlement pays once, and the heal that follows starts from there.
    const lost = { ...scenario("main-boss-p3-loss"), strategies: heals, advantage: ["safety", "claims", "sustained-combat"], hp: 3 };
    const caught = settle("caught at 1 HP", lost, t);
    expect([caught.report.won, sources(caught.report, "hp"), sources(caught.report, "gold").includes("Claims Settlement")]).toEqual([false, ["Uncleared node", "Safety Mechanism", "Sustained Combat"], true]);
    const spent = settle("Safety Mechanism already used", { ...lost, advantageUsed: ["safety", "claims"] }, t);
    expect([sources(spent.report, "hp"), sources(spent.report, "gold").includes("Claims Settlement")]).toEqual([["Uncleared node"], false]);
    // Under 50 HP after a lost fight the claim is paid; the rules heal first, in their order.
    const low = settle("claim under 50 HP", { ...lost, strategies: [rule("Interastral Peace Insurance")], hp: 45 }, t);
    expect(sources(low.report, "gold")).toContain("Claims Settlement");
    expect(sources(low.report, "hp")).toEqual(["Uncleared node", "Interastral Peace Insurance", "Sustained Combat"]);
    // Struggle Protocol lifts the squad over 50 first, so no claim is due.
    expect(sources(settle("no claim over 50 HP", { ...lost, hp: 45 }, t).report, "gold")).not.toContain("Claims Settlement");
    met(t, "Interastral Peace Insurance", "Cost Control", "Struggle Protocol", "Restore Vitality", "Safety Mechanism", "Sustained Combat", "Victory Commendation", "Claims Settlement", "a heal cut short by Max HP");
    expect(t.fights).toBe(15);
  });

  it("ores and equipment: which, how many and for which event", () => {
    const t = newTally();
    for (const chance of [1, 0.5, 0.2, 0]) {
      const { report, f } = settle(`ore on kill ${chance}`, { ...scenario("main-ore-on-kill"), oreOnKill: chance }, t);
      if (chance === 1) expect(report.ores!.length).toBe(f.kills.length);
      if (chance === 0) expect(report.ores).toEqual([]);
    }
    // Reward nodes on each plane (the odds differ), with pending ores and with more loot.
    const loots: [string, Partial<RunState>, number][] = [["plain", {}, 2], ["pending ores", { pendingOres: ["Gold Crystal Ore", "White Crystal Ore"] }, 4],
      ["Hyperheat", { strategies: [rule("Economic Hyperheat")] }, 4], ["Overheat", { strategies: [rule("Economic Overheat")] }, 3]];
    for (const plane of [0, 1, 2]) for (const [name, extra, count] of loots) {
      const { report } = settle(`reward on plane ${plane + 1}, ${name}`, { ...scenario("main-reward-p1"), plane, node: plane ? 5 : 1, ...extra }, t);
      expect([report.kind, report.ores!.length]).toEqual(["Reward", count]);
    }
    // An Elation fight whose Aha drops an ore, with an ore for every kill as well: the rolls follow one another.
    const both = settle("Aha ore and kill ores", { ...scenario("elation-malevolent-smirk"), oreOnKill: 1 }, t);
    expect(both.f.oreAt).toBeDefined();
    expect(both.report.payments!.filter((p) => p.source === "Aha" || p.source === "Kill").length).toBe(both.f.kills.length + 1);
    // Trotters leave a Blue ore when the fight is won. Whether they came is not taken on trust: without them the replay is another fight.
    const herd = settle("Trotters", trotters(), t);
    expect([herd.report.won, herd.report.payments!.filter((p) => p.source === "Trotter").map((p) => p.items)]).toEqual([true, [["Blue Crystal Ore"]]]);
    // The Encounter's equipment: none for the easy fight, one for the hard one, the hard reward and a bonus with Complimentary Upgrade.
    const upgrade = { strategies: [rule("Complimentary Upgrade")] };
    expect(settle("easy", scenario("main-encounter-easy"), t).report.item).toBeUndefined();
    expect(settle("hard", scenario("main-encounter-hard"), t).report.item).toBeDefined();
    expect(settle("easy, upgraded", { ...scenario("main-encounter-easy"), ...upgrade }, t).report.gold.drops).toBe(5);
    expect(settle("hard, upgraded", { ...scenario("main-encounter-hard"), ...upgrade }, t).report.payments!.filter((p) => p.items).map((p) => p.source)).toEqual(["Complimentary Upgrade", "Encounter"]);
    expect(settle("hard, boxed", { ...scenario("main-encounter-hard"), strategies: [rule("Free Market")] }, t).report.item).toBe("Basic Weapon Box");
    met(t, "ore for a kill", "a kill with no ore", "Reward gold", "pending ore", "Elation ore", "Aha ore with kill ores", "Trotter ore", "Encounter equipment", "Complimentary Upgrade");
    expect(t.fights).toBe(23);
    expect(t.rolls, "rolls after a fight that the oracle made itself").toBeGreaterThan(50);
  });

  it("a fight Woof Woof Dan saves is paid as a win and still counted as it was played", () => {
    const t = newTally();
    const start = scenario("main-boss-p3-loss");
    const saves = { ...start, strategies: [rule("Surplus Value"), rule("Cost Control")], escapade: { ...start.escapade!, companion: "Woof Woof Dan", variant: "wd-each", savesUsed: [] } };
    const { report, f } = settle("saved loss", saves, t);
    expect([f.won, report.won, report.saved, report.hpLost]).toEqual([false, true, true, 0]);
    expect(report.combat!.cleared).toBeLessThan(1);
    // The save is spent: the same plane is not saved twice.
    const again = settle("save already used", { ...saves, escapade: { ...saves.escapade, savesUsed: [start.plane] } }, t);
    expect([again.report.won, !!again.report.saved]).toEqual([false, false]);
    expect(again.report.hpLost).toBeGreaterThan(0);
    expect([t.fights, t.saved]).toEqual([2, 1]);
  });

  it("rejects a settlement that pays, reports or keeps something else", () => {
    // Each case is a wrong settlement that agrees with itself: the payment, the report and the balance are all changed
    // together, so only an expectation worked out apart from them can tell. The untouched settlement passes first.
    type Wrong = (after: RunState, report: BattleReport) => void;
    const copy = (s: RunState): RunState => structuredClone(s);
    let refused = 0;
    const refuses = (name: string, by: RegExp, before: RunState, wrong: Wrong) => {
      const after = battle(before, SP);
      check(`${name}, as settled`, before, copy(after), SP, newTally());
      const bad = copy(after);
      wrong(bad, bad.last!);
      // Refused by the expectation meant for it, not by chance.
      expect(() => check(name, before, bad, SP, newTally()), `the oracle accepted: ${name}`).toThrow(by);
      refused++;
    };
    const ITEMS = /items, grant by grant/, HP = /Squad HP from \d+ of \d+, source by source/, TP = /Trailblaze Power, source by source/, ELATION = /: Elation: expected/;
    const pay = (r: BattleReport, source: string) => r.payments!.filter((p) => p.source === source);
    const unbag = (s: RunState, item: string) => { s.bag.splice(s.bag.lastIndexOf(item), 1); };
    const dropOre = (source: string): Wrong => (s, r) => {
      const gone = pay(r, source).flatMap((p) => p.items!);
      expect(gone.length).toBeGreaterThan(0);
      r.payments = r.payments!.filter((p) => p.source !== source);
      for (const item of gone) { unbag(s, item); r.ores!.splice(r.ores!.lastIndexOf(item), 1); }
    };
    const withOre = { ...scenario("elation-malevolent-smirk"), oreOnKill: 1 };
    refuses("Aha's ore taken out of the payment, the report and the bag", ITEMS, withOre, dropOre("Aha"));
    refuses("Aha's ore payment left empty", ITEMS, withOre, (s, r) => { const p = pay(r, "Aha")[0]; unbag(s, p.items![0]); r.ores!.splice(r.ores!.indexOf(p.items![0]), 1); p.items = []; });
    refuses("every certain kill ore taken out", ITEMS, withOre, dropOre("Kill"));
    refuses("an ore of another tier", ITEMS, { ...scenario("main-ore-on-kill"), oreOnKill: 1 }, (s, r) => {
      const p = pay(r, "Kill")[0], was = p.items![0], now = was === "Gold Crystal Ore" ? "Blue Crystal Ore" : "Gold Crystal Ore";
      p.items = [now]; r.ores![r.ores!.indexOf(was)] = now; s.bag[s.bag.lastIndexOf(was)] = now;
    });
    refuses("the Trotters' ore taken out", ITEMS, trotters(), dropOre("Trotter"));
    refuses("Trotters reported in a fight that had none", /the stored record is the fight this seed plays/, scenario("main-overkill"), (s, r) => { r.trotter = true; r.payments!.push({ source: "Trotter", items: ["Blue Crystal Ore"] }); r.ores!.push("Blue Crystal Ore"); s.bag.push("Blue Crystal Ore"); });
    refuses("the hard Encounter's equipment taken out", ITEMS, scenario("main-encounter-hard"), (s, r) => {
      unbag(s, r.item!); delete r.item; r.payments = r.payments!.filter((p) => !(p.source === "Encounter" && p.items));
    });
    // 70 of 100 Squad HP: Cost Control owes 8 and the Commendation the 22 that still fit.
    const heals = { ...scenario("main-boss-p3-rewards"), strategies: [rule("Cost Control")], advantage: ["victory"], hp: 70 };
    refuses("Cost Control's heal paid as Victory Commendation", HP, heals, (_, r) => {
      expect([pay(r, "Cost Control")[0].hp, pay(r, "Victory Commendation")[0].hp]).toEqual([8, 22]);
      r.payments = r.payments!.filter((p) => p.source !== "Cost Control"); pay(r, "Victory Commendation")[0].hp = 30;
    });
    refuses("a heal over Max HP", HP, { ...heals, hp: 95 }, (s, r) => { pay(r, "Cost Control")[0].hp = 8; s.hp += 3; });
    refuses("Punchline at the start and Aha's SPD", ELATION, scenario("elation-malevolent-smirk"), (_, r) => { r.elation!.punchlineStart = 99; r.elation!.ahaSpd = 1; });
    refuses("Punchline at the start alone", ELATION, scenario("elation-malevolent-smirk"), (_, r) => { r.elation!.punchlineStart += 1; });
    refuses("Aha's SPD alone", ELATION, scenario("elation-malevolent-smirk"), (_, r) => { r.elation!.ahaSpd += 1; });
    // Another amount the Reward roll allows (2 to 4), carried through the report, the payment, the balance and the statistics.
    refuses("Reward gold of another allowed roll", /Reward gold of another allowed roll: gold: expected/, scenario("main-reward-p1"), (s, r) => {
      const by = r.gold.drops === 4 ? -1 : 1;
      r.gold.drops += by; pay(r, "Reward").find((p) => p.gold !== undefined)!.gold! += by; s.gold += by; s.stats.goldEarned += by;
    });
    refuses("100 more Trailblaze Power from the Store", TP, scenario("express-forward2-fuel-rail"), (s, r) => { pay(r, "Trailblaze Power")[0].tp! += 100; s.tsr!.tp += 100; s.tsr!.earned += 100; });
    refuses("Fuel paid for a crash that gave none", TP, scenario("express-forward2-fuel-rail"), (s, r) => { pay(r, "Express Fuel")[0].tp! += 5; s.tsr!.tp += 5; });
    refuses("a gold bonus paid twice", /gold, source by source/, { ...scenario("main-boss-p3-rewards"), strategies: [rule("Surplus Value")] }, (s, r) => { r.payments!.push({ source: "Surplus Value", gold: 4 }); s.gold += 4; });
    refuses("an event after the end", /nothing follows the end event/, scenario("main-combat-p1"), (_, r) => { const end = r.timeline!.events.at(-1)!; r.timeline!.events.push({ ...end, kind: "wave", seq: end.seq! + 1 }); });
    refuses("a kill left out of the count", /: counts/, scenario("main-combat-p1"), (_, r) => { r.combat!.kills -= 1; });
    refuses("Light Rail stacks that were not played", /: Express/, scenario("express-forward2-fuel-rail"), (_, r) => { r.express!.rail! += 1; });
    refuses("Hidden MMR that was not reached", ELATION, scenario("elation-silver-wolf-mmr"), (_, r) => { r.elation!.hiddenMmr! += 1; });
    // What the squad holds. The page lists characters and equipment a payment names, so neither may appear unasked,
    // and neither may change in the run without a payment either.
    const WORN = /changes what the squad wears/, CHARACTERS = /hands over characters/;
    const fielded = (s: RunState) => s.on.find((u) => !!u)!;
    const recruit = (s: RunState) => {
      const unit = { ...fielded(s), uid: s.nextUid++, stars: 1 as const, items: [] }, at = s.bench.indexOf(null);
      if (at < 0) (s.waiting ??= []).push(unit); else s.bench[at] = unit;
      return unit.name;
    };
    refuses("a second piece of the Encounter's equipment, put on a character", WORN, scenario("main-encounter-hard"), (s, r) => {
      r.payments!.push({ source: "Encounter", equipped: [{ name: r.item!, count: 1 }] }); fielded(s).items.push(r.item!);
    });
    refuses("a character handed over for a kill", CHARACTERS, { ...scenario("main-ore-on-kill"), oreOnKill: 1 }, (s, r) => { pay(r, "Kill")[0].characters = [{ name: recruit(s), count: 1 }]; });
    refuses("a character on the bench that no payment names", /the squad's characters after the fight/, scenario("main-combat-p1"), (s) => { recruit(s); });
    refuses("equipment put on a character that no payment names", /the equipment the squad wears after the fight/, scenario("main-combat-p1"), (s) => { fielded(s).items.push("Tin Shield"); });
    refuses("equipment moved from the bag onto a character", WORN, scenario("main-encounter-hard"), (s, r) => {
      unbag(s, r.item!); fielded(s).items.push(r.item!); r.payments!.push({ source: "Encounter", consumed: [r.item!], equipped: [{ name: r.item!, count: 1 }] });
    });
    refuses("a Reward ore listed on the gold entry as well", ITEMS, scenario("main-reward-p1"), (s, r) => {
      const ore = r.ores![0];
      pay(r, "Reward").find((p) => p.gold !== undefined)!.items = [ore]; r.ores!.push(ore); s.bag.push(ore);
    });
    refuses("an item from a source the oracle does not work out", ITEMS, scenario("main-boss-p1"), (s, r) => { r.payments!.push({ source: "Basic Armament", items: ["Tin Shield"] }); s.bag.push("Tin Shield"); });
    refuses("an item used up with nothing to show for it", ITEMS, scenario("main-encounter-hard"), (s, r) => { unbag(s, r.item!); r.payments!.push({ source: "Whatever Dice", consumed: [r.item!] }); });
    refuses("a payment that pays nothing", /pays nothing/, scenario("main-combat-p1"), (_, r) => { r.payments!.push({ source: "Kill", event: r.timeline!.events.find((e) => e.kind === "kill")!.seq }); });
    // Stage 2 (defect 3): the node's type and the enemies' classes. The record is changed where no payment reads it,
    // so only the restated table of who is fought where, and where Ultimate Instant belongs, can refuse it.
    const foe = (r: BattleReport, k = 0) => r.timeline!.units.filter((u) => u.side === "enemy")[k];
    const OPPONENTS = /the enemies of this \w+ node, by class and wave/;
    refuses("a Boss enemy written into an Encounter", OPPONENTS, scenario("main-encounter-hard"), (_, r) => { foe(r).boss = true; });
    refuses("an Encounter's wave written as Elite enemies", OPPONENTS, scenario("main-encounter-easy"), (_, r) => { foe(r, 4).elite = true; });
    refuses("a follower written into a Boss node", OPPONENTS, scenario("main-boss-p1"), (_, r) => { const boss = foe(r); r.timeline!.units.push({ ...boss, id: "e1", name: "Follower", boss: undefined, phases: undefined }); });
    refuses("a Boss enemy with the wrong number of phases", /phases of /, scenario("main-boss-p3"), (_, r) => { foe(r).phases = 2; });
    refuses("a Squad Life Assassin written into an Encounter", /Squad Life Assassin at this Encounter node/, { ...scenario("main-encounter-easy"), affixes: ["Squad Life Assassin"] }, (_, r) => {
      const foes = r.timeline!.units.filter((u) => u.side === "enemy");
      r.timeline!.units.push({ ...foes[0], id: `e${foes.length}`, name: "Squad Life Assassin" });
    });
    refuses("a Time Assassin the run has no affix for", /Time Assassin at this Combat node/, scenario("main-combat-p1"), (_, r) => {
      const foes = r.timeline!.units.filter((u) => u.side === "enemy");
      r.timeline!.units.push({ ...foes[0], id: `e${foes.length}`, name: "Time Assassin" });
    });
    refuses("Ultimate Instant written into an Encounter", /Ultimate Instant at this Encounter node/, scenario("main-encounter-hard"), (_, r) => {
      const wave = r.timeline!.events.find((e) => e.kind === "wave")!;
      wave.kind = "ultimate"; delete wave.from; wave.text = "Ultimate Instant: the squad deals 200% DMG";
    });
    refuses("Ultimate Instant taken out of a Boss fight that came under 100", /Ultimate Instant at this Boss node, which came under 100/, scenario("main-boss-p3"), (_, r) => {
      r.timeline!.events.find((e) => e.kind === "ultimate" && !e.from)!.kind = "phase";
    });
    // What an Assassin does belongs to that Assassin: the same events under another enemy's name are refused.
    const assassin = (r: BattleReport, name: string) => r.timeline!.units.find((u) => u.name === name)!.id;
    refuses("a Squad HP hit written as another enemy's", /Squad HP was hit by e\d+, not by a Squad Life Assassin standing there/, scenario("main-affix-time-assassin"), (_, r) => {
      // Written consistently, effect and all, so that only the rule about who may hit Squad HP can object.
      const from = assassin(r, "Squad Life Assassin"), to = foe(r).id;
      for (const e of r.timeline!.events) if (e.kind === "squadDamage" && e.from === from) e.from = to;
      for (const x of (r.timeline!.effects ?? []) as readonly { owner?: string }[]) if (x.owner === from) x.owner = to;
    });
    refuses("a Time Assassin's Action Value written as another enemy's", /an enemy other than a Time Assassin took Action Value/, scenario("main-affix-time-assassin"), (_, r) => {
      r.timeline!.events.find((e) => (e.av ?? 0) > 0 && e.from === assassin(r, "Time Assassin"))!.from = foe(r).id;
    });
    expect(refused).toBe(39);
  });
});
