/**
 * Currency Wars 3.0, stage 2: the audit of what an Investment Environment or Strategy does in a run.
 *
 * The record and the Investments list give a plan the run parser's status (run.ts effectCoverage): read in full, in
 * part, or not at all. That status is the parser's word. This file picks every plan through the run's own transition
 * (chooseEnvironment, pickStrategy) and holds what the run then does to an independent reading of the plan's wording:
 *
 * 1. The ledger. What a plan gives at once is read here from its own sentences by the small grammar below (Gold Coins,
 *    EXP, named items and characters, random basic equipment, Emblems, characters of a cost, free refreshes), and the
 *    run's Gold, EXP, bag, characters and free refreshes must move by exactly that, against a control plan with another
 *    name and no wording. A ledger the wording does not mention must not move at all.
 * 2. Amount. With 7 more Gold Coins written into the plan, the run has exactly 7 more Gold and nothing else differs.
 * 3. Timing. "After N Node(s), obtains…" gives nothing before the Nth node entered after the pick and exactly the
 *    stated things from then on, node by node, against the control.
 * 4. Eligibility. A plan the parser does not read changes nothing: not the pick, not a node, not a fight of the run
 *    that follows. A plan it reads must show: at the pick, or in the run played on from it (every node's ledger, every
 *    fight's input and outcome), against the same control. A plan that shows nowhere is a claim without behaviour.
 * 5. Fights. Compare squad grants at combat entry, including position and character-cost restrictions.
 *
 * This first ledger covers the pick and elapsed-node grants. Standing rules (shops, offers or the course of
 * a fight) are traced separately. A difference in the trace alone does not verify its amount.
 *
 * Offline it runs on the two fixture packs. With CW_PACK set to an approved snapshot it runs on every plan of it.
 * It imports the run's public transitions and nothing of the parser's internals; a test at the end holds it to that.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { chooseProtagonist, eligible } from "../currencywars/plotArmor";
import {
  advance, affixesOf, battle, buildFight, buy, buyXp, choosePlotArmor, chooseEnvironment, combineBag, deployed, effectCoverage, equip, maxHpOf, moveUnit, newRun, nodeKind, nodeKinds, openOre, pickChoice, pickStrategy,
  pickSupply, pickTea, recipe, refresh, skipSupply, teamPower, units, xpToNext,
  type RunState,
} from "../currencywars/run";
import type { CwPack } from "../currencywars/sim";
import { readPack } from "../../../scripts/cw-coverage-input";
import { P47, PACK } from "./fixtures/cw/packs";

// --------------------------------------------------------------------------------------------- the plans

const SNAPSHOT = process.env.CW_PACK ? readPack(process.env.CW_PACK) : undefined;
const PACKS: [string, CwPack][] = [["fixture", PACK], ["fixture 4.7", P47], ...(SNAPSHOT ? [["snapshot", SNAPSHOT] as [string, CwPack]] : [])];
type Card = NonNullable<CwPack["strategies"]>[number];
/** A plan, and for a Strategy the pack's card it is picked as (its grade and planes). */
interface Plan { kind: "environment" | "strategy"; name: string; effect: string; rarity?: string; card?: Card }
const plansOf = (pack: CwPack): Plan[] => [
  ...(pack.environments ?? []).map((p): Plan => ({ kind: "environment", name: p.name, effect: p.effect })),
  ...(pack.strategies ?? []).map((p): Plan => ({ kind: "strategy", name: p.name, effect: p.effect, rarity: p.rarity, card: p })),
];
/** Amounts the simulator gives by the owner's house rule where the wiki gives none. Each is labelled as one in the app. */
const HOUSE_RULES: Record<string, number> = { "Owlbert, Emissary of Gold": 999, "Owlbert, Emissary of Emblems": 999, "Owlbert, Emissary of Environmental Preservation": 999 };
/**
 * The control: the plan's own card (same kind, grade and planes) under another name (a rule is owned by name) and with
 * no wording. No card of that name is in any pack.
 */
const CONTROL = "Audit control";
const NEUTRAL = { name: "Audit: no environment", effect: "" };

/** A run at its first node with the plan just picked, through the transition the app uses. */
function picked(pack: CwPack, plan: Plan, rank = "A0-1"): RunState {
  const start = newRun(pack, "audit", rank);
  if (plan.kind === "environment") {
    // Index Funds list the eligible cards and picture the starting equipment on the offer itself.
    const offer = { ...pack.environments?.find(e => e.name === plan.name), name: plan.name, effect: plan.effect };
    return chooseEnvironment({ ...start, offers: { ...start.offers, environments: [offer] } }, pack, 0);
  }
  const base = chooseEnvironment({ ...start, offers: { ...start.offers, environments: [NEUTRAL] } }, pack, 0);
  const card = { ...plan.card!, name: plan.name, effect: plan.effect };
  // `free`: the card adds no difficulty, with the plan or with the control.
  return pickStrategy({ ...base, phase: "strategy", offers: { strategies: [card], strategyMeta: { free: true } as NonNullable<RunState["offers"]["strategyMeta"]> } }, pack, 0);
}
const control = (plan: Plan): Plan => ({ ...plan, name: CONTROL, effect: "" });
/**
 * The pack the control's run is played on. A later Strategy offer leaves out every card whose name the run owns, at
 * every grade (run.ts drawStrategy). The plan's run owns the plan's name, so its offers never hold that card; the
 * control's run owns only the control's name, which no pack has. So the control's run is played without the plan's
 * card, and both runs draw from the same cards. (Until stage 2b the control kept the plan's card in its draws and the
 * pack had control cards at three grades that only the plan's run could be offered: an unread plan, Small Help, then
 * showed a different offer.)
 */
const controlPackOf = (pack: CwPack, plan: Plan): CwPack => plan.kind === "strategy" ? { ...pack, strategies: (pack.strategies ?? []).filter((x) => x.name !== plan.name) } : pack;

// --------------------------------------------------------------------------------------------- the ledger

const COPIES = { 1: 1, 2: 3, 3: 9 } as const;
/** EXP ever gained: the levels passed and what stands on the current one. */
const expOf = (s: RunState) => { let n = s.xp; for (let l = 1; l < s.level; l++) n += xpToNext(l); return n; };
const tally = (list: string[]) => { const m: Record<string, number> = {}; for (const x of list) m[x] = (m[x] ?? 0) + 1; return m; };
interface Ledger { gold: number; exp: number; hp: number; maxHp: number; free: number; cap: number; tp: number; bag: Record<string, number>; copies: Record<string, number>; costs: Record<string, number> }
function ledger(s: RunState): Ledger {
  const all = [...units(s), ...(s.waiting ?? [])];
  const copies: Record<string, number> = {}, costs: Record<string, number> = {};
  for (const u of all) { copies[u.name] = (copies[u.name] ?? 0) + COPIES[u.stars]; costs[u.cost] = (costs[u.cost] ?? 0) + COPIES[u.stars]; }
  return { gold: s.gold, exp: expOf(s), hp: s.hp, maxHp: maxHpOf(s), free: s.freeRefreshes, cap: s.interestCap, tp: s.tsr?.tp ?? 0, bag: tally([...s.bag, ...all.flatMap((u) => u.items)]), copies, costs };
}
const minus = (a: Record<string, number>, b: Record<string, number>) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, (a[k] ?? 0) - (b[k] ?? 0)]).filter(([, n]) => n !== 0)) as Record<string, number>;
const total = (m: Record<string, number>) => Object.values(m).reduce((n, x) => n + x, 0);

// --------------------------------------------------------------------------------------------- the wording, read here

/**
 * Start every field at zero. A standing rule in the same sentence never excuses a missing
 * payment or a payment made at the pick instead of at the trigger.
 */
interface Grant {
  gold: number; exp: number; free: number; cap?: number; hp: number; maxHp: number; tp: number;
  named: Record<string, number>; basics: number; emblems: number; advanced: number; privileged: number;
  ofCost: Record<string, number>; bond?: string; half?: string; dps?: boolean; peppy?: number;
}
const blank = (): Grant => ({ gold: 0, exp: 0, free: 0, hp: 0, maxHp: 0, tp: 0,
  named: {}, basics: 0, emblems: 0, advanced: 0, privileged: 0, ofCost: {} });
const GIVES = /^(?:(?:Immediately|Instantly|Additionally) )?(?:Obtains?|Gains?|Gets?|Receives?|Starts? with|Grants?) (.+?)\.?$/i;
const LATER = /^After (?:entering )?(\d+) (?:new )?Node(?:\(s\)|s), (?:obtains?|gains?) (?:another )?(.+?)\.?$/i;
function parts(list: string): string[] { return list.split(/,\s*(?:and\s+)?|\s+and\s+/).map((p) => p.trim()).filter(Boolean); }
function reading(plan: Plan, pack: CwPack, before: Ledger) {
  const r = blank();
  const later: { nodes: number; grant: Grant; repeat?: boolean }[] = [];
  let coinClause: string | undefined;
  const add = (map: Record<string, number>, key: string, n: number) => { map[key] = (map[key] ?? 0) + n; };
  function take(list: string, into: Grant) {
    for (const raw of parts(list)) {
      const part = raw.replace(/^(?:immediately )?(?:gains?|receives?|obtains?) /i, "");
      let m: RegExpExecArray | null;
      if ((m = /^(\d+) Gold Coin(?:\(s\)|s)?$/i.exec(part))) {
        into.gold += +m[1];
        if (into === r) coinClause = part;
      } else if ((m = /^(\d+) (?:EXP|Experience)$/i.exec(part))) into.exp += +m[1];
      else if ((m = /^the interest cap increases to (\d+)$/i.exec(part))) into.cap = +m[1];
      else if ((m = /^(\d+) (?:free )?(?:Store )?(?:reset|refresh)(?:\(es\)|\(s\)|es|s)?$/i.exec(part))) into.free += +m[1];
      else if ((m = /^(\d+) squad HP$/i.exec(part))) into.hp += +m[1];
      else if ((m = /^(?:(\d+) (?:squad )?)?Max HP$/i.exec(part))) into.maxHp += Number(m[1] ?? into.hp);
      else if ((m = /^(\d+) "Trailblaze Power"$/.exec(part))) into.tp += +m[1];
      else if (/^(?:a|1) (?:cute )?"?Peppy"?\b/i.test(part)) {
        into.peppy = /three random/i.test(part) ? 3 : Number(/(\d+) permanently attached/.exec(part)?.[1] ?? 0);
        into.emblems += into.peppy;
        add(into.named, "Peppy", 1);
      } else if ((m = /^(?:(\d+|an?|one) )?"([^"]+)"$/.exec(part))) {
        const n = Number(m[1]) || 1;
        if (m[2] === "Disassembly Wrench" && before.bag["Precision Disassembly Wrench"]) into.gold += n;
        else if (m[2] === "Emblem Codex") into.emblems += n; // ASSUMED random opening
        else add(into.named, m[2], n);
      } else if ((m = /^(\d+) (?:piece\(s\) of )?(?:random )?(?:basic equipment|basic weapon(?:\(s\)| Box\(es\)))$/i.exec(part))) into.basics += +m[1];
      else if ((m = /^(\d+) piece\(s\) of advanced equipment$/i.exec(part))) into.advanced += +m[1];
      else if ((m = /^(\d+) random privileged equipment$/i.exec(part))) into.privileged += +m[1];
      else if ((m = /^(\d+|a) random Emblem(?:\(s\))?$/i.exec(part))) into.emblems += Number(m[1]) || 1;
      else if ((m = /^(\d+|a) (?:random |more )?(?:(\d)-star )?(\d)-cost (damage-dealing )?character(?:\(s\)|s)?$/i.exec(part))) {
        add(into.ofCost, m[3], (Number(m[1]) || 1) * 3 ** (Number(m[2] ?? 1) - 1));
        if (m[4]) into.dps = true;
      } else if ((m = /^(\d+) Employment Contract: Cost (\d)$/i.exec(part))) add(into.ofCost, m[2], +m[1]);
      else if ((m = /^1 of every (\d)-cost character$/i.exec(part))) {
        for (const c of pack.characters) if (c.cost === +m[1]) add(into.named, c.name, 1);
      } else if (part === "a Gold Crystal Ore") add(into.named, "Gold Crystal Ore", 1);
    }
  }
  const text = plan.effect.replace(/"([^"]*?)([,.])"/g, '"$1"$2');
  for (const sentence of text.split(/(?<=[.!])\s+/).map(s => s.trim().replace(/\.$/, ""))) {
    let m: RegExpExecArray | null;
    if ((m = LATER.exec(sentence))) {
      const grant = blank();
      take(m[2], grant);
      if (m[2].includes("other half")) grant.half = r.half;
      later.push({ nodes: +m[1], grant });
    } else if ((m = /^Each time after entering (\d+) Node\(s\), obtains (.+)/.exec(sentence))) {
      const grant = blank();
      take(m[2], grant);
      later.push({ nodes: +m[1], grant, repeat: true });
    } else if ((m = /^After that, obtain (.+)/.exec(sentence))) {
      const grant = blank();
      take(m[1], grant);
      later.push({ nodes: +/next (\d+) Node/.exec(text)![1], grant });
    } else if ((m = /^(Gains .+equipment), and gains (.+equipment) after (\d+) Nodes/.exec(sentence))) {
      take(m[1], r);
      const grant = blank();
      take(m[2], grant);
      later.push({ nodes: +m[3], grant });
    } else if (/^Your maximum Interest/.test(sentence)) r.cap = +/to (\d+)/.exec(sentence)![1];
    else if (/^You no longer gain Interest/.test(sentence)) r.cap = 0;
    else if ((m = /^Loses (\d+) Squad HP/.exec(sentence))) r.hp -= +m[1];
    else if ((m = /^Gains a crystal ore worth (\d+)\//.exec(sentence))) add(r.named, "Crystal Ore (" + m[1] + " Gold Coins)", 1);
    else if ((m = /respectively, gain (\d+),/.exec(sentence))) r.free += +m[1];
    else if ((m = /^Gets a duplicate .* receive (\d+) EXP/.exec(sentence))) r.exp += +m[1];
    else if ((m = /^Obtaining this item grants (\d+) Experience/.exec(sentence))) r.exp += +m[1];
    else if ((m = /^Obtain half of the members of "([^"]+)"/.exec(sentence))) r.half = m[1];
    else if ((m = /^Obtain (\d+) random (.+) characters$/.exec(sentence))) r.bond = m[2];
    else if ((m = /^(?:Now|Immediately) and (?:at the start of each plane|every time you enter a new Node), (.+)/.exec(sentence))) take(m[1], r);
    else if ((m = /^Now and for the next (\d+) time\(s\).*gain (\d+) Gold/.exec(sentence))) {
      r.gold = +m[2];
      for (let nodes = 1; nodes <= +m[1]; nodes++) later.push({ nodes, grant: { ...blank(), gold: r.gold } });
    } else if ((m = /^(?:Changes max level to \d+, gains|Gains a random Gold Investment Strategy and) (.+)/.exec(sentence))) take(m[1], r);
    else if ((m = /^Immediately gains (\d+ Gold Coin\(s\)), and gains .* each time/.exec(sentence))) take(m[1], r);
    else if ((m = GIVES.exec(sentence)) && !/\b(?:when|whenever|after|upon|each|for every|that can be deployed|until|during|instead)\b/i.test(m[1]))
      take(m[1].replace(/, but only lasts .+$/, ""), r);
  }
  if (plan.name in HOUSE_RULES) r.gold += HOUSE_RULES[plan.name];
  if (plan.name === "Blue Ocean") r.gold += num(plan, /gain (\d+) Gold/);
  if (plan.name === "Inequivalent Exchange") { r.gold = before.hp - before.gold; r.hp = Math.max(1, before.gold) - before.hp; }
  if (plan.name === "Peppy's Cameo" || plan.name === "What a Diamond") {
    add(r.named, "Peppy", 1);
    if (plan.name === "What a Diamond") add(r.named, "Wealth Gem", 1);
  }
  if (plan.name === "Free Market") { add(r.named, "Basic Weapon Box", r.basics); r.basics = 0; }
  if (plan.name === "Hyperinflation" || plan.name === "Bare Minimum") {
    const nodes = num(plan, /(\d+) Node/);
    const swap = plan.name === "Hyperinflation";
    if (swap) r.gold = -before.gold;
    later.push({ nodes, grant: { ...blank(), gold: swap ? before.gold + num(plan, /plus (\d+)/) : num(plan, /gains (\d+) Gold/) } });
  }
  return { now: r, later, coinClause };
}

function members(pack: CwPack, bond: string) {
  const listed = pack.bonds.filter(b => b.name.split(": ")[0] === bond).flatMap(b => b.members);
  return pack.characters.filter(c => c.cost <= 5 && (listed.includes(c.name) || pack.info?.[c.name]?.bonds.includes(bond))).map(c => c.name);
}

/** Check the complete multiset. A consumable or an arbitrary name ending in Emblem cannot stand in for equipment. */
function checkItems(pack: CwPack, delta: Ledger["bag"], want: Grant, label: string) {
  const rest = minus(delta, want.named);
  const kinds = { basics: 0, emblems: 0, advanced: 0, privileged: 0 };
  for (const [name, n] of Object.entries(rest)) {
    expect(n, label + " missing " + name).toBeGreaterThan(0);
    const eq = pack.equipment;
    if (eq?.basic.some(b => b.name === name)) kinds.basics += n;
    else if (eq?.emblems?.some(e => e.name === name)) kinds.emblems += n;
    else if (eq?.advanced.some(a => a.name === name)) kinds.advanced += n;
    else if (eq?.advanced.some(a => a.name + ": Privilege" === name)) kinds.privileged += n;
    else throw Error(label + " unexpected item " + name);
  }
  expect(kinds, label).toEqual({ basics: want.basics, emblems: want.emblems, advanced: want.advanced, privileged: want.privileged });
}

function checkUnits(pack: CwPack, delta: Ledger["copies"], costs: Ledger["costs"], want: Grant, label: string) {
  const byCost: Record<string, number> = {};
  for (const [name, n] of Object.entries(delta)) {
    const cost = name === "Peppy" ? 0 : pack.characters.find(c => c.name === name)?.cost;
    expect(cost, label + " " + name).toBeDefined();
    if (want.dps) expect(pack.info?.[name]?.roles, label).toContain("DPS");
    expect(n, label + " missing " + name).toBeGreaterThan(0);
    byCost[cost!] = (byCost[cost!] ?? 0) + n;
  }
  expect(costs, label).toEqual(byCost);
  expect(costs, label).toEqual(want.ofCost);
}

/** Random draws can vary in name. The snapshot defines their eligible sets. */
function checkPick(pack: CwPack, plan: Plan, before: Ledger, state: RunState) {
  const after = ledger(state);
  const { now: want } = reading(plan, pack, before);
  const label = plan.name;
  const copies = minus(after.copies, before.copies);
  const cost = (name: string, n: number) => {
    const c = name === "Peppy" ? 0 : pack.characters.find(x => x.name === name)!.cost;
    want.ofCost[c] = (want.ofCost[c] ?? 0) + n;
  };
  if (label in HOUSE_RULES) expect(effectCoverage(pack, label, plan.effect).applied.join(" ")).toMatch(/house rule: the wiki gives no amount/);
  if (label === "Blue Ocean" || label === "Visionary") {
    const nested = label === "Blue Ocean" ? state.environment! : state.strategies[1];
    if (label === "Visionary") expect(state.strategies[1].rarity).toBe("Gold");
    const child = plansOf(pack).find(p => p.kind === plan.kind && p.name === nested.name && (p.kind === "environment" || p.rarity === "Gold"))!;
    expect(child.name).not.toBe(label);
    // Compare with the selected plan alone. Its own independent ledger is checked in this same loop.
    expect({ ...after, gold: after.gold - want.gold }, label).toEqual(ledger(picked(pack, child)));
    return;
  }
  if (label === "Talent Reserve" || label === "Full Promotion") {
    // The former replaces all starters, the latter promotes each fielded starter by one cost.
    const expected: Record<string, number> = {};
    if (label === "Talent Reserve") {
      expected[num(plan, /random (\d)-cost/)] = num(plan, /with (\d+) random/);
      if (after.copies["Silver Wolf LV.999"]) want.named["Hacking Console Lv. 1"] = 1;
    } else {
      for (const u of units(newRun(pack, "audit", "A0-1"))) {
        const c = Math.min(5, u.cost + 1);
        expected[c] = (expected[c] ?? 0) + 1;
      }
    }
    checkUnits(pack, after.copies, after.costs, { ...blank(), ofCost: expected }, label);
  } else {
    for (const [name, n] of Object.entries(want.named)) {
      if (name !== "Peppy" && !pack.characters.some(c => c.name === name)) continue;
      expect(copies[name], label + " " + name).toBe(n);
      cost(name, n);
      delete want.named[name];
    }
    const star = /(?:a|\d+) random (\d)-star \d-cost/i.exec(plan.effect);
    if (star) {
      const recipients = [...units(state), ...(state.waiting ?? [])].filter(u => u.name in copies);
      expect(recipients.length, label).toBeGreaterThan(0);
      for (const u of recipients) expect(u.stars, label).toBeGreaterThanOrEqual(+star[1]);
    }
    const index = pack.environments?.find(e => e.name === label && e.name.endsWith("Index Funds"));
    if (index || want.half || want.bond) {
      const pool = index?.cards ?? members(pack, want.half ?? want.bond!);
      expect(total(copies), label).toBe(index ? 1 : want.half ? Math.ceil(pool.length / 2) : num(plan, /Obtain (\d+)/));
      for (const [name, n] of Object.entries(copies)) {
        expect(pool, label).toContain(name);
        if (want.half) expect(n, label).toBe(1);
        cost(name, n);
      }
      if (index) want.named = tally(index.items!);
    }
    checkUnits(pack, copies, minus(after.costs, before.costs), want, label);
  }
  if (want.peppy !== undefined) expect(units(state).find(u => u.name === "Peppy" && u.npc)?.items, label).toHaveLength(want.peppy);
  checkItems(pack, minus(after.bag, before.bag), want, label);
  expect({ ...after, bag: {}, costs: {}, copies: {} }, label).toEqual({
    gold: before.gold + want.gold, exp: before.exp + want.exp, free: before.free + want.free, cap: want.cap ?? before.cap,
    hp: before.hp + want.hp, maxHp: before.maxHp + want.maxHp, tp: before.tp + want.tp, bag: {}, costs: {}, copies: {},
  });
}

// --------------------------------------------------------------------------------------------- the run, played on

/**
 * The squad made ready before a fight: level up, buy what the store shows, deploy the bench, open ores and hand out
 * equipment. It is the buying policy of the fixtures' autoplay with every loop bounded (under a plan that pays for EXP
 * in Squad HP the Gold never runs down, and that policy does not stop).
 */
function ready(s: RunState, pack: CwPack): RunState {
  for (let g = 0; g < 40 && s.level < 8 && s.gold >= s.xpCost + 6; g++) { const n = buyXp(s); if (n.level === s.level && n.xp === s.xp) break; s = n; }
  s.shop.forEach((slot, i) => { if (slot && s.gold - slot.cost >= 4) s = buy(s, pack, i); });
  // One refresh of the store a node, when it can be afforded, and what it shows is bought the same way.
  if (s.freeRefreshes > 0 || s.gold >= 8) { s = refresh(s, pack); s.shop.forEach((slot, i) => { if (slot && s.gold - slot.cost >= 4) s = buy(s, pack, i); }); }
  for (let i = 0; i < s.bench.length; i++) {
    const u = s.bench[i];
    if (!u || !pack.info?.[u.name]) continue;
    const zone = pack.info[u.name].field === "off" ? "off" : "on";
    const free = s[zone].findIndex((x) => !x);
    if (free >= 0) s = moveUnit(s, { zone: "bench", index: i }, { zone, index: free });
  }
  for (let g = 0; g < 20; g++) { const i = s.bag.findIndex((x) => /Crystal Ore/.test(x)); if (i < 0) break; const n = openOre(s, pack, i); if (n.bag.length >= s.bag.length && n.gold === s.gold) break; s = n; }
  for (let g = 0; g < 20; g++) {
    const bi = s.bag.findIndex((x) => !/Crystal Ore/.test(x));
    const target = deployed(s).find((u) => u.items.length < 3);
    if (bi < 0 || !target) break;
    const spot = (["on", "off"] as const).map((z) => ({ zone: z, index: s[z].findIndex((x) => x?.uid === target.uid) })).find((x) => x.index >= 0)!;
    const n = equip(s, pack, bi, spot);
    if (n.bag.length >= s.bag.length) break;
    s = n;
  }
  return s;
}

/**
 * The same run with a squad already on the board: level 8, 60 more Gold, and eight characters of the roster at 2 stars
 * (one of each cost in turn, each in a position their page has), the first wearing three pieces of basic equipment.
 * A rule that waits for stars, costs, equipment, a win or Action Value left over meets them here.
 */
function staffed(s: RunState, pack: CwPack, worn?: string[]): RunState {
  const roster = pack.characters.filter((c) => pack.info?.[c.name]).sort((a, b) => a.name.localeCompare(b.name));
  const byCost = [...new Set(roster.map((c) => c.cost))].sort((a, b) => b - a);
  const spread = Array.from({ length: roster.length }, (_, i) => roster.filter((c) => c.cost === byCost[i % byCost.length])[Math.floor(i / byCost.length)]).filter(Boolean);
  const on = spread.filter((c) => pack.info![c.name].field !== "off").slice(0, 4), off = spread.filter((c) => !on.includes(c) && pack.info![c.name].field !== "on").slice(0, 4);
  const basics = (pack.equipment?.basic ?? []).map((b) => b.name).slice(0, 3);
  let uid = 9000;
  const unit = (c: { name: string; cost: number }, i: number) => ({ uid: uid++, name: c.name, cost: c.cost, stars: 2 as const, items: i === 0 ? worn ?? basics : [] });
  const fill = <T,>(list: T[], n: number): (T | null)[] => Array.from({ length: n }, (_, i) => list[i] ?? null);
  return { ...s, level: Math.max(s.level, 8), gold: s.gold + 60, on: fill(on.map(unit), s.on.length), off: fill(off.map((c, i) => unit(c, i + 1)), s.off.length) };
}

/** One line per thing that happened, with every number a plan could move. */
function trace(s0: RunState, pack: CwPack, fights: number, later: Card): string[] {
  let s = s0;
  const lines: string[] = [`pick ${JSON.stringify(ledger(s))}`];
  let fought = 0;
  for (let guard = 0; guard < 400 && s.phase !== "over" && fought < fights; guard++) {
    if (s.phase === "environment") s = chooseEnvironment(s, pack, 0);
    else if (s.phase === "teaBreak") s = pickTea(s, pack, 0);
    else if (s.phase === "plotArmor") { lines.push(`plot ${JSON.stringify(s.plotArmor)}`); s = s.plotArmor!.current!.uid === undefined ? chooseProtagonist(s, pack, eligible(s)[0].uid) : choosePlotArmor(s, pack, 0); }
    // A later Strategy node offers what the run does not own yet, which depends on the plan's name: the grades and terms
    // of the offer are noted, and both runs take the same card under the control's name (`later`).
    else if (s.phase === "strategy") { lines.push(`offer ${JSON.stringify([s.offers.strategies?.map((x) => x.rarity), s.offers.strategyMeta])}`); s = pickStrategy({ ...s, offers: { ...s.offers, strategies: [later] } }, pack, 0); }
    else if (s.phase === "supply") { lines.push(`supply ${s.offers.supply?.length}`); const n = pickSupply(s, pack, 0); s = n.phase === "supply" ? skipSupply(n, pack) : n; }
    else if (s.phase === "encounter") s = { ...s, phase: "prep", encounter: "easy" };
    else if (s.phase === "result") { s = advance(s, pack); lines.push(`node ${s.plane}.${s.node} ${s.phase} ${JSON.stringify(ledger(s))} shop ${JSON.stringify(s.shop.map((x) => x && [x.name, x.cost]))}`); }
    else if (s.phase === "prep") {
      s = ready(s, pack);
      const kind = nodeKind(s);
      const { input } = buildFight(s, pack, teamPower(s, pack), kind, () => 0.5);
      lines.push(`fight ${s.plane}.${s.node} ${kind} ${JSON.stringify([input.limit, input.allies.map((f) => [f.name, f.hit, f.spd, f.mit, f.lucky, f.luckyDmg, f.maxHp, f.initial?.dmg ?? 0, f.energy ?? 0]), input.enemies.map((e) => [e.hp, e.atk, e.spd]), input.affixes ?? []])}`);
      s = battle(s, pack);
      fought++;
      lines.push(`after ${JSON.stringify([s.last?.won, ledger(s)])}`);
    } else break;
  }
  return lines;
}
/** Where two runs first differ: "pick", the node or fight, or null. */
function firstDifference(a: string[], b: string[]): string | null {
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) return (a[i] ?? b[i]).split(" ").slice(0, 2).join(" ");
  return null;
}

// --------------------------------------------------------------------------------------------- the tests

/** As many fights as a run can have: the run is played to its end. */
const FIGHTS = 60;
const REPORT: string[] = [];

for (const [label, pack0] of PACKS) {
  const pack = pack0;
  const plans = plansOf(pack0);
  /** The card both runs take at a later Strategy node: the pack's first, under the control's name. */
  const LATER: Card = { ...(pack.strategies ?? [])[0], name: CONTROL, effect: "" };
  const key = (p: Plan) => `${p.kind} · ${p.name}${p.rarity ? ` (${p.rarity})` : ""}`;

  describe(`Currency Wars stage 2: what every investment does, against its own wording (${label}, ${plans.length} plans)`, () => {
    it("conditions cannot pay on selection, including a future instalment of an immediate grant", () => {
      const start = picked(pack, control(plans[0]));
      for (const effect of [
        "For every 17 Squad HP lost, gain 6 Gold Coins.",
        "At the start of a Node, if the bench is empty, gain 7 EXP.",
        "At the beginning of the next 2 Nodes, gain 6 Gold Coins.",
      ]) {
        expect(ledger(given(start, pack, effect)), effect).toEqual(ledger(start));
        expect(effectCoverage(pack, CONTROL, effect).status).toBe("none");
        const mixed = "Gain 8 Gold Coins. " + effect;
        expect(ledger(given(start, pack, mixed))).toEqual({ ...ledger(start), gold: start.gold + 8 });
        expect(effectCoverage(pack, CONTROL, mixed).status).toBe("partial");
      }
    });

    it("a plain Peppy has no Emblem, and a simultaneous HP increase can fill the new maximum", () => {
      const start = picked(pack, control(plans[0]));
      const pet = given(start, pack, "Obtain a cute Peppy.");
      expect(units(pet).find(u => u.name === "Peppy")?.items).toEqual([]);
      const healed = given(start, pack, "Gain 7 squad HP and 7 Max HP.");
      expect([healed.hp, maxHpOf(healed)]).toEqual([start.hp + 7, maxHpOf(start) + 7]);
    });

    if (label === "snapshot") it("mixed plans distinguish immediate grants from the clauses the run omits", () => {
      const omissions: Record<string, RegExp> = {
        "Massive Layoffs": /sells all/i, "Victories After Victories": /earn.*gold/i,
        "Peppy's Stroll": /stroll/i, "Peppy's Stroll+": /stroll/i,
        "Regular Benefits": /each time.*Node/i, "Military Supply Chain": /next.*Node/i,
      };
      for (const [name, omitted] of Object.entries(omissions)) {
        const plan = plans.find(p => p.name === name)!;
        const mine = picked(pack, plan), base = picked(controlPackOf(pack, plan), control(plan));
        if (name === "Victories After Victories") expect(mine.streak).toBe(num(plan, /streak to (\d+)/));
        if (name.startsWith("Peppy's Stroll")) {
          const hits = (s: RunState) => buildFight(s, pack, teamPower(s, pack), "Combat", () => 0.5).input.allies.map(f => f.hit);
          expect(hits(mine)).toEqual(hits(base));
        }
        if (name === "Regular Benefits") expect(advance(mine, pack).gold).toBe(mine.gold);
        const coverage = effectCoverage(pack, name, plan.effect);
        expect(coverage.status, name).toBe("partial");
        expect(coverage.missing.join(" "), name).toMatch(omitted);
      }
    });

    it("the control changes nothing, and a plan gives at once exactly what its sentences say", () => {
      const bare = ledger(newRun(pack, "audit", "A0-1"));
      const wrong: string[] = [];
      let changed = 0;
      for (const plan of plans) {
        const before = ledger(picked(controlPackOf(pack, plan), control(plan)));
        expect(before, key(plan)).toEqual(bare);
        const state = picked(pack, plan);
        try { checkPick(pack, plan, before, state); }
        catch (err) { wrong.push(key(plan) + " " + (err as Error).message); }
        if (JSON.stringify(ledger(state)) !== JSON.stringify(before)) changed++;
      }
      REPORT.push(`${label}: ${plans.length} complete pick ledgers, ${changed} changed`);
      expect(wrong).toEqual([]);
    }, 600_000);

    it("7 more Gold Coins on the page are 7 more Gold in the run, and nothing else", () => {
      let n = 0;
      for (const plan of plans) {
        const { coinClause } = reading(plan, pack, ledger(newRun(pack, "audit", "A0-1")));
        if (!coinClause) continue;
        const more = { ...plan, effect: plan.effect.replace(coinClause, coinClause.replace(/^\d+/, v => String(+v + 7))) };
        const a = ledger(picked(pack, plan)), b = ledger(picked(pack, more));
        expect({ ...b, gold: b.gold - 7 }, key(plan)).toEqual(a);
        n++;
      }
      REPORT.push(`${label}: ${n} plans held to the amount control`);
      expect(n).toBeGreaterThan(label === "snapshot" ? 20 : 0);
    }, 600_000);

    it("a copied Emblem must already be owned and basic equipment cannot substitute for it", () => {
      const start = picked(pack, control(plans[0]));
      const emblem = pack.equipment!.emblems![0].name, basic = pack.equipment!.basic[0].name;
      const effect = plans.find(p => p.name === "Copy")?.effect ?? "Gain a duplicate of an Emblem you already own.";
      for (const bag of [[basic], [basic, emblem]]) {
        const next = given({ ...start, bag }, pack, effect);
        expect(minus(tally(next.bag), tally(bag))).toEqual(bag.includes(emblem) ? { [emblem]: 1 } : {});
      }
      expect(() => checkItems(pack, { [basic]: 1 }, { ...blank(), emblems: 1 }, "wrong kind")).toThrow();
      expect(() => checkItems(pack, { [emblem]: 1 }, { ...blank(), basics: 1 }, "wrong kind")).toThrow();
      expect(() => checkItems(pack, { "Audit Emblem": 1 }, { ...blank(), emblems: 1 }, "unknown")).toThrow();
    });

    if (label === "snapshot") it("environment countdowns include the first node entered, before any victory can shorten them", () => {
      // Use advance to isolate the node clock from extra ticks on wins.
      expect(plans.map(p => p.name)).toEqual(expect.arrayContaining(["Heroic Entrance", "Gift of Destiny"]));
      for (const plan of plans.filter(p => p.name === "Heroic Entrance" || p.name === "Gift of Destiny")) {
        const due = num(plan, /after (\d+) Node/);
        const hero = plan.name === "Heroic Entrance";
        let s = picked(pack, plan), normal = picked(pack, control(plan));
        for (let i = 1; i <= due + 1; i++) {
          const msg = plan.name + " entry " + i;
          const a = ledger(s), b = ledger(normal);
          const expected = blank();
          if (hero && i >= due) {
            const stars = num(plan, /(\d)-star/);
            expected.ofCost[num(plan, /(\d)-cost/)] = 3 ** (stars - 1);
          } else if (!hero && i < due) expected.named["Surprise Box"] = 1;
          else if (!hero) {
            // ASSUMED contents (rules.ts), absent from the page.
            expected.gold = 30;
            expected.named = tally(["Prismatic Crystal Ore", "Gold Crystal Ore", "Privilege Weapon Box"]);
          }
          expect(a.gold - b.gold, msg).toBe(expected.gold);
          checkItems(pack, minus(a.bag, b.bag), expected, msg);
          checkUnits(pack, minus(a.copies, b.copies), minus(a.costs, b.costs), expected, msg);
          s = advance(s, pack);
          normal = advance(normal, pack);
        }
      }
    });

    it("After N Node(s) pays on entry N, with the whole inventory checked before and afterwards", () => {
      let n = 0;
      const bare = ledger(newRun(pack, "audit", "A0-1"));
      const candidates = label === "snapshot" ? plans : [
        { ...plans.find(p => p.kind === "strategy")!, name: "Audit reserve",
          effect: 'Gain 2 Gold Coins. After 2 Nodes, obtain 1 more 4-cost character and 1 "Folding Knife".' },
      ];
      for (const plan of candidates) {
        const { later } = reading(plan, pack, bare);
        if (!later.length) continue;
        const refresh = /gains another refresh/.test(plan.effect);
        // Keep the original twelve samples including the pick. A longer countdown extends the walk.
        const last = Math.max(11, ...later.map(d => d.nodes * (d.repeat ? 2 : 1) + 1));
        const walk = (p: Plan, data: CwPack) => {
          // Exclude compound interest from the payment comparison. The unmodified cap is checked at selection.
          const start = picked(data, p);
          // Keep both boards alive for the full walk, including a pick that costs HP.
          let s: RunState = { ...start, hp: start.hp + 500, maxHp: maxHpOf(start) + 500, interestCap: 0 };
          // Match the extra Strategy pick and its RNG step on the other side of a banked refresh.
          if (refresh && p.name === CONTROL) s = given(s, data, "");
          if (refresh && p.name !== CONTROL) {
            expect(s.offers.strategyMeta?.refreshes).toBe(num(plan, /with (\d+) refresh/));
            expect(s.bankedStrategyRefreshes).toEqual([{ at: later[0].nodes, n: 1 }]);
          }
          const steps = [];
          for (let g = 0; g < 200 && s.phase !== "over" && steps.length < last; g++) {
            const prev = s;
            if (s.phase === "result") s = advance(s, data);
            else if (s.phase === "prep") s = battle(s, data);
            else if (s.phase === "strategy") s = pickStrategy({ ...s, offers: { ...s.offers, strategies: [LATER] } }, data, 0);
            else if (s.phase === "supply") s = skipSupply(s, data);
            else if (s.phase === "encounter") s = { ...s, phase: "prep", encounter: "easy" };
            else if (s.phase === "teaBreak") s = pickTea(s, data, 0);
            else if (s.phase === "plotArmor") s = s.plotArmor!.current!.uid === undefined ? chooseProtagonist(s, data, eligible(s)[0].uid) : choosePlotArmor(s, data, 0);
            else throw Error(key(p) + " stalled at " + s.phase);
            // Supply can advance directly. Count actual node entries, including plane boundaries.
            if (s.plane !== prev.plane || s.node !== prev.node)
              steps.push({ from: ledger(prev), to: ledger(s), kind: nodeKind(s), at: [s.plane, s.node], refreshes: s.offers.strategyMeta?.refreshes });
          }
          expect(steps, key(p)).toHaveLength(last);
          return steps;
        };
        const mine = walk(plan, pack), base = walk(control(plan), controlPackOf(pack, plan));
        const pickedLedger = ledger(picked(pack, plan));
        const initial = minus(pickedLedger.bag, bare.bag);
        let previous = pickedLedger;
        let gold = pickedLedger.gold - bare.gold;
        for (const [i, step] of mine.entries()) {
          const node = i + 1, msg = key(plan) + " node " + node;
          const other = base[i];
          expect(step.at, msg).toEqual(other.at);
          expect(step.from.copies, msg).toEqual(previous.copies);
          expect(step.from.gold - other.from.gold, msg).toBe(gold);
          previous = step.to;
          const due = later.find(d => d.repeat ? node % d.nodes === 0 : node === d.nodes);
          const want = due?.grant ?? blank();
          if (plan.name === "Batch Recruitment" && step.kind === "Boss")
            want.ofCost[num(plan, /Upon entering a Boss Node, obtain \d+ more (\d)-cost/)] = num(plan, /Upon entering a Boss Node, obtain (\d+)/);
          gold += want.gold;
          if (refresh && (node === 2 || node === 10)) {
            // First Strategy node before the credit matures and first one afterwards.
            expect(step.refreshes! - other.refreshes!, msg).toBe(node < later[0].nodes ? 0 : 1);
          }
          // Compare before and after each transition so a grant at settlement cannot masquerade as a node grant.
          expect(minus(step.from.bag, other.from.bag), msg).toEqual(initial);
          const delta = minus(minus(step.to.bag, other.to.bag), initial);
          checkItems(pack, delta, want, msg);
          for (const [name, count] of Object.entries(delta)) initial[name] = (initial[name] ?? 0) + count;
          for (const field of ["gold", "exp", "free", "cap", "hp", "maxHp", "tp"] as const)
            expect(step.to[field] - step.from[field] - (other.to[field] - other.from[field]), msg + " " + field).toBe(want[field] ?? 0);
          const copies = minus(minus(step.to.copies, step.from.copies), minus(other.to.copies, other.from.copies));
          const costs = minus(minus(step.to.costs, step.from.costs), minus(other.to.costs, other.from.costs));
          if (want.half) {
            // A starter who was not in the first draw still belongs to the other half.
            const first = minus(pickedLedger.copies, bare.copies);
            const rest = members(pack, want.half).filter(name => !first[name]);
            expect(copies, msg).toEqual(tally(rest));
            expect(costs, msg).toEqual(tally(rest.map(name => String(pack.info![name].cost))));
          } else checkUnits(pack, copies, costs, want, msg);
        }
        n++;
      }
      expect(n).toBe(label === "snapshot" ? 21 : 1);
      REPORT.push(`${label}: ${n} plans held to the timing of a later grant`);
    }, 600_000);

    it("the squad grants reach the stated fighters on entering combat", () => {
      // Inventory the unconditional amounts, separately from any extra conditions on the same page.
      // The numbers are read here in page order, including both channels of each Blessing.
      const cases = [
        "Lucky One", "Supply Chain: Prismatic", "Integrated Combat", "Lucky Dodge EX", "Cost of Expansion",
        "Star Rating Suppression", "Lucky Star Blessing", "Folding Knife Blessing", "Peace Pistol Blessing",
        "Strength in Numbers", "Supply Chain Creation: Gold", "Trauma Team", "Hit Where It Hurts: Gold",
        "Elite Talent Investment", "Overflowing Luck", "Hope of the Team", "Lucky Spray", "Intern Development Plan",
      ];
      const tested = label === "snapshot" ? cases.map(name => plans.find(p => p.name === name)!) :
        [{ ...plans.find(p => p.kind === "strategy")!, name: "Lucky Spray", effect: "All allies gain 25% Lucky Strike DMG." }];
      let fighters = 0;
      for (const plan of tested) {
        const [a, b] = [...plan.effect.matchAll(/(\d+)%/g)].map(m => +m[1] / 100);
        const assemble = (p: Plan, data: CwPack) => {
          const s = staffed(picked(data, p), data, []);
          // Include both costs picked out by the two cost-specific plans.
          if (label === "snapshot") {
            const one = data.characters.find(c => c.cost === 1 && data.info?.[c.name]?.field !== "off")!;
            s.on[0] = { ...s.on[0]!, name: one.name, cost: one.cost };
          }
          const team = teamPower(s, data);
          const fight = buildFight(s, data, team, "Combat", () => 0.5).input;
          return fight.allies.filter(f => f.initial);
        };
        const mine = assemble(plan, pack), base = assemble(control(plan), controlPackOf(pack, plan));
        expect(mine.map(f => f.name)).toEqual(base.map(f => f.name));
        expect(new Set(mine.map(f => f.place))).toEqual(new Set(["on", "off"]));
        let benefited = 0;
        for (const [i, f] of mine.entries()) {
          const old = base[i], msg = plan.name + " " + f.name;
          const held = (delta: number, amount: number) => expect(delta, msg).toBeCloseTo(amount, 9);
          const strength = f.initial!.strength - old.initial!.strength, dmg = f.initial!.dmg - old.initial!.dmg;
          const hp = (f.maxHp - old.maxHp) / (800 + 200 * f.cost);
          switch (plan.name) {
            case "Lucky Spray": held(f.luckyDmg - old.luckyDmg, a); break;
            case "Lucky Star Blessing": held(f.spd - old.spd, b); held(f.lucky - old.lucky, a); break;
            case "Folding Knife Blessing": held(strength, f.place === "on" ? a : 0); held(dmg, b); break;
            case "Peace Pistol Blessing":
              held(strength, f.place === "off" ? a : 0);
              held((f.energy ?? 0) - (old.energy ?? 0), num(plan, /(\d+) initial Energy/));
              break;
            case "Integrated Combat": held(f.mit - old.mit, a); held(dmg, a); break;
            case "Cost of Expansion": held(f.mit - old.mit, a); break;
            case "Lucky One": case "Lucky Dodge EX": case "Hit Where It Hurts: Gold": case "Overflowing Luck":
              held(f.lucky - old.lucky, a); break;
            case "Supply Chain Creation: Gold": case "Star Rating Suppression": held(f.spd - old.spd, a); break;
            case "Supply Chain: Prismatic": case "Strength in Numbers": held(strength, a); break;
            case "Trauma Team": held(dmg, a); held(hp, -b); break;
            case "Hope of the Team": held(dmg, i === 0 ? a : 0); held(hp, i === 0 ? b : 0); break;
            case "Elite Talent Investment": case "Intern Development Plan": {
              const eligible = f.cost === num(plan, /(\d)-Cost/);
              held(strength, eligible ? a : 0);
              held(dmg, eligible && plan.effect.includes("DMG Amplification") ? a : 0);
              if (eligible) benefited++;
              break;
            }
            default: throw Error(msg);
          }
          fighters++;
        }
        if (/\d-Cost/.test(plan.effect)) {
          expect(benefited, plan.name).toBeGreaterThan(0);
          expect(benefited, plan.name).toBeLessThan(mine.length);
        }
      }
      REPORT.push(label + ": " + tested.length + " stat plans, " + fighters + " fighters");
    }, 60_000);

    it("a plan the parser does not read changes nothing, and one it reads shows at the pick or in the run played on", () => {
      const silent: string[] = [], loud: string[] = [], where: Record<string, number> = {};
      // The control's run: the plan's card under the control's name, on the pack without the plan's card (controlPackOf).
      // It is the same for every Environment (the pack is the same) and for every Strategy of one name.
      const base = new Map<string, string[]>();
      const boards: [string, (s: RunState) => RunState, number][] = [["pick", (s) => s, 0], ["bare", (s) => s, 3], ["staffed", (s) => staffed(s, pack), 3], ["bare", (s) => s, FIGHTS], ["staffed", (s) => staffed(s, pack), FIGHTS]];
      const controlled = (plan: Plan, i: number) => {
        const k = `${plan.kind}|${plan.kind === "strategy" ? `${plan.name}|${plan.rarity}` : ""}|${i}`, theirs = controlPackOf(pack, plan);
        if (!base.has(k)) base.set(k, trace(boards[i][1](picked(theirs, control(plan))), theirs, boards[i][2], LATER));
        return base.get(k)!;
      };
      for (const plan of plans) {
        if (process.env.CW_INV_DEBUG) writeFileSync(process.env.CW_INV_DEBUG, `${key(plan)} ${Date.now() % 1000000}\n`, { flag: "a" });
        const status = effectCoverage(pack0, plan.name, plan.effect).status;
        // The pick first, then short runs, then the whole run: from an empty board with the buying policy, and from a staffed one.
        let first: string | null = null;
        for (let i = 0; i < boards.length && !first; i++) { first = firstDifference(trace(boards[i][1](picked(pack, plan)), pack, boards[i][2], LATER), controlled(plan, i)); if (first && i > 0) first = `${first.split(" ")[0]} (${boards[i][0]})`; }
        if (status === "none") { if (first) loud.push(`${key(plan)}: not read, and the run differs at ${first}`); continue; }
        if (!first) silent.push(key(plan)); else where[first.split(" ")[0]] = (where[first.split(" ")[0]] ?? 0) + 1;
      }
      REPORT.push(`${label}: read plans first show at ${JSON.stringify(where)}; ${silent.length} show nowhere in a whole run`, ...silent.map((x) => `  silent: ${x}`));
      // Unsupported wording that acts all the same.
      expect(loud).toEqual([]);
      // A rule the run played on never meets is held to the moment made for it below; one with none is a reading with no behaviour behind it.
      const unmet: string[] = [];
      for (const k of silent) {
        const plan = plans.find((p) => key(p) === k)!;
        const made = WAITS[plan.name];
        if (!made) { unmet.push(k); continue; }
        if ("elsewhere" in made) {
          if (readFileSync(fileURLToPath(new URL(made.elsewhere, import.meta.url)), "utf8").includes(plan.name)) REPORT.push(`  not witnessed here: ${k}: ${made.needs} (${made.elsewhere})`);
          else unmet.push(`${k}: ${made.elsewhere} does not name it`);
          continue;
        }
        try {
          const theirs = controlPackOf(pack, plan);
          const mine = made.act(picked(pack, plan, made.rank), pack, plan), base = made.act(picked(theirs, control(plan), made.rank), theirs, plan);
          expect(JSON.stringify(mine), "the moment made for it shows nothing").not.toBe(JSON.stringify(base));
          made.derive?.(mine as never, base as never, plan);
          REPORT.push(`  shown at the moment made for it: ${k}: ${made.needs}`);
        } catch (err) { unmet.push(`${k}: ${made.needs}: ${(err as Error).message.split(String.fromCharCode(10))[0].slice(0, 160)}`); }
      }
      expect(unmet).toEqual([]);
    }, 900_000);

    it("the control is fair: a card's name alone changes no later offer, and wording that changes an offer still shows there", () => {
      const both = (plan: Plan, board: (s: RunState) => RunState, fights: number) => {
        const theirs = controlPackOf(pack, plan);
        return [trace(board(picked(pack, plan)), pack, fights, LATER), trace(board(picked(theirs, control(plan))), theirs, fights, LATER)] as const;
      };
      // Each card of the pack with its wording taken off, under its own name: owning it differs from owning the control in
      // the name alone. No rule of the run names a fixture card, so nothing may differ, to the end of a run. Stage 2b: the
      // control kept the plan's card in its draws, and the pack had control cards only the plan's run could be offered, so
      // the unread Small Help showed a different offer (two Gold cards against one).
      if (label !== "snapshot") for (const card of pack.strategies ?? []) {
        const plan: Plan = { kind: "strategy", name: card.name, effect: "", rarity: card.rarity, card };
        for (const [board, fights] of [[(s: RunState) => s, FIGHTS], [(s: RunState) => staffed(s, pack), FIGHTS]] as const) {
          const [mine, base] = both(plan, board, fights);
          expect(firstDifference(mine, base), `${key(plan)} without wording`).toBeNull();
          expect(mine.filter((l) => l.startsWith("offer ")).length, key(plan)).toBeGreaterThan(0);
        }
      }
      // A rule that does change an offer, read from wording of the audit's own on a card of the pack: the next offer's
      // grades are all Prismatic in the plan's run, and the control's run is offered what it rolls.
      const card = (pack.strategies ?? []).find((x) => x.rarity === "Silver")!;
      const fixed: Plan = { kind: "strategy", name: "Audit: a Prismatic round", effect: "All Investment Strategies in this round are of Prismatic quality.", rarity: "Silver", card };
      expect(effectCoverage(pack0, fixed.name, fixed.effect).status).toBe("full");
      const [mine, base] = both(fixed, (s) => s, 3);
      expect(firstDifference(mine, base)?.split(" ")[0]).toBe("offer");
      const offer = (lines: readonly string[]) => JSON.parse(lines.find((l) => l.startsWith("offer "))!.slice(6)) as [string[], { why?: string[] }];
      expect(offer(mine)[0].length).toBeGreaterThan(0);
      expect(offer(mine)[0].every((g) => g === "Prismatic"), JSON.stringify(offer(mine))).toBe(true);
      expect(offer(base)[0].every((g) => g === "Prismatic"), JSON.stringify(offer(base))).toBe(false);
    }, 600_000);
  });
}

/** A card picked on top of the run as it stands: under the control's name, with wording of the audit's own. */
function given(s: RunState, pack: CwPack, effect: string): RunState {
  return pickStrategy({ ...s, phase: "strategy", offers: { strategies: [{ ...(pack.strategies ?? [])[0], name: CONTROL, effect }], strategyMeta: { free: true } as NonNullable<RunState["offers"]["strategyMeta"]> } }, pack, 0);
}
const times = (n: number, s: RunState, f: (s: RunState) => RunState) => { for (let i = 0; i < n; i++) s = f(s); return s; };
const rich = (s: RunState): RunState => ({ ...s, gold: 2000, freeRefreshes: 0 });
const slot = (pack: CwPack, cost: number, k = 0) => { const c = pack.characters.filter((x) => x.cost === cost && pack.info?.[x.name])[k]; return { name: c.name, cost: c.cost, stars: 1 as const }; };
/** The run with a staffed board standing in preparation at the first Encounter node of its plane, fought once. */
function encounter(s0: RunState, pack: CwPack): Ledger & { won: boolean | undefined } {
  const s = staffed(s0, pack);
  const node = nodeKinds(s.plane, s).indexOf("Encounter");
  const after = battle({ ...s, node, phase: "prep", encounter: "easy" }, pack);
  return { ...ledger(after), won: after.last?.won };
}
/**
 * Rules the run played on above never meets, each with the moment made for it: what it waits for, the transition that
 * brings it about, and what its wording then gives, worked out from the wording. A plan with `elsewhere` is not
 * witnessed in this file: what it waits for is named, and the test file that plays it must name the plan.
 * A silent plan with no entry here fails the audit.
 */
type Wait = { needs: string; rank?: string; act: (s: RunState, pack: CwPack, plan: Plan) => unknown; derive?: (mine: never, base: never, plan: Plan) => void } | { needs: string; elsewhere: string };
const num = (plan: Plan, re: RegExp) => Number(re.exec(plan.effect)![1]);
const refreshes = (n: number) => (s: RunState, pack: CwPack) => { const a = times(n - 1, rich(s), (x) => refresh(x, pack)), b = refresh(a, pack), c = refresh(b, pack); return [ledger(a), ledger(b), ledger(c), b.shop.map((x) => x?.cost)]; };
const restock = (plan: Plan): Wait => ({
  needs: "the stated number of Store refreshes with a character leftmost on the bench",
  act: (s, pack, p) => { const lead = slot(pack, 4); const b = times(num(p, /each (\d+) refresh/), rich({ ...s, bench: [{ uid: 9900, name: lead.name, cost: 4, stars: 1, items: [] }, ...s.bench.slice(1)] }), (x) => refresh(x, pack)); return b.shop.map((x) => x?.cost); },
  // The Store then holds five characters of the leftmost bench character's cost (4).
  derive: (mine: number[]) => expect(mine, plan.name).toEqual([4, 4, 4, 4, 4]),
});
const level9 = (s: RunState): [Ledger, Ledger] => { let x = rich(s), before = x; for (let g = 0; g < 300 && x.level < 9; g++) { before = x; const n = buyXp(x); if (n.level === x.level && n.xp === x.xp) break; x = n; } return [ledger(before), ledger(x)]; };
const WAITS: Record<string, Wait> = {
  "Second-Hand Market": { needs: "20 Store refreshes", act: (s, pack) => refreshes(20)(s, pack),
    // 19 refreshes give nothing; the 20th gives the stated 30 Gold Coins and one Staff Projector.
    derive: (mine: [Ledger, Ledger], base: [Ledger, Ledger]) => { expect(mine[0]).toEqual(base[0]); expect(mine[1].gold - base[1].gold).toBe(30); expect(minus(mine[1].bag, base[1].bag)).toEqual({ "Staff Projector": 1 }); } },
  "Long-Term Gains": { needs: "30 Store refreshes paid in Gold Coins", act: (s, pack) => refreshes(30)(s, pack),
    // 29 paid refreshes give nothing; the 30th gives the stated 20 Gold Coins; the next refresh costs 1.
    derive: (mine: [Ledger, Ledger, Ledger], base: [Ledger, Ledger, Ledger]) => { expect(mine[0]).toEqual(base[0]); expect(mine[1].gold - base[1].gold).toBe(20); expect(mine[1].gold - mine[2].gold).toBe(1); expect(base[1].gold - base[2].gold).toBeGreaterThan(1); } },
  "Growth Fund": { needs: "level 9", act: (s) => level9(s),
    // The purchase that reaches level 9 gives the stated 36 Gold Coins; nothing before it.
    derive: (mine: [Ledger, Ledger], base: [Ledger, Ledger]) => { expect(mine[0]).toEqual(base[0]); expect(mine[1].gold - base[1].gold).toBe(36); } },
  "Diamond Dealer": { needs: "level 9", act: (s) => level9(s),
    derive: (mine: [Ledger, Ledger], base: [Ledger, Ledger]) => { expect(mine[0]).toEqual(base[0]); expect(minus(mine[1].bag, base[1].bag)).toEqual({ "Wealth Gem": 1 }); } },
  Cashback: { needs: "three 5-cost characters bought", act: (s, pack) => { const a = [0, 1].reduce((x, i) => buy(x, pack, i), rich({ ...s, shop: [slot(pack, 5), slot(pack, 5, 1), slot(pack, 5, 2), null, null] })); return [ledger(a), ledger(buy(a, pack, 2))]; },
    // Two bought give nothing; the third gives the stated 3 Gold Coins.
    derive: (mine: [Ledger, Ledger], base: [Ledger, Ledger]) => { expect(mine[0]).toEqual(base[0]); expect(mine[1].gold - base[1].gold).toBe(3); } },
  "Economies of Scale": { needs: "eight copies of one character obtained", act: (s, pack) => { const one = slot(pack, 1); const stock = (x: RunState): RunState => ({ ...x, shop: [one, one, one, one, one] }); const a = [0, 1].reduce((x, i) => buy(x, pack, i), [0, 1, 2, 3, 4].reduce((x, i) => buy(x, pack, i), stock(rich(s)))); const more = stock(a); return [ledger(a), ledger(buy(more, pack, 0))]; },
    // Seven copies give nothing; the eighth gives one Perfect Projector.
    derive: (mine: [Ledger, Ledger], base: [Ledger, Ledger]) => { expect(mine[0]).toEqual(base[0]); expect(minus(mine[1].bag, base[1].bag)).toEqual({ "Perfect Projector": 1 }); } },
  "Promotion Quota": { needs: "EXP bought while the Store shows characters", act: (s) => { const a = rich(s), b = buyXp(a); return [a.shop.map((x) => x?.cost ?? 0), b.shop.map((x) => x?.cost ?? 0)]; },
    // One character of the Store costs 1 more after the purchase; without the plan the Store is as it was.
    derive: (mine: [number[], number[]], base: [number[], number[]]) => { expect(mine[1].reduce((n, x) => n + x, 0) - mine[0].reduce((n, x) => n + x, 0)).toBe(1); expect(base[1]).toEqual(base[0]); } },
  "Power Refresh": { needs: "two pieces of basic equipment synthesized", act: (s, pack) => { const basics = (pack.equipment?.basic ?? []).map((b) => b.name); const pair = basics.flatMap((a) => basics.map((b) => [a, b])).find(([a, b]) => recipe(pack, a, b))!; return ledger(combineBag({ ...s, bag: pair }, pack, 0, 1)); },
    // The stated 2 free refreshes, and nothing else.
    derive: (mine: Ledger, base: Ledger) => expect({ ...mine, free: mine.free - 2 }).toEqual(base) },
  "Procurement Specialist: Prismatic": restock({ kind: "strategy", name: "Procurement Specialist: Prismatic", effect: "" }),
  "Procurement Specialist: Gold": restock({ kind: "strategy", name: "Procurement Specialist: Gold", effect: "" }),
  "Breed War With War": { needs: "a fight at an Encounter node", act: (s, pack) => encounter(s, pack),
    // The stated Basic Weapon Box and 6 Gold Coins after the fight.
    derive: (mine: Ledger, base: Ledger) => { expect(mine.gold - base.gold).toBe(6); expect(minus(mine.bag, base.bag)).toEqual({ "Basic Weapon Box": 1 }); } },
  "Complimentary Upgrade": { needs: "a fight won at an Encounter node", act: (s, pack) => encounter(s, pack) },
  "Onboarding Package": { needs: "a character wearing two pieces of equipment entering a fight", act: (s, pack) => { const x = staffed(s, pack, (pack.equipment?.basic ?? []).map((b) => b.name).slice(0, 2)); return buildFight(x, pack, teamPower(x, pack), "Combat", () => 0.5).input.allies.map((f) => [f.name, f.hit, f.spd, f.mit, f.maxHp, f.lucky, f.luckyDmg]); } },
  "Rise Above All": { needs: "a character wearing three pieces of equipment, one of them advanced, entering a fight", act: (s, pack) => { const x = staffed(s, pack, (pack.equipment?.advanced ?? []).map((b) => b.name).slice(0, 3)); return buildFight(x, pack, teamPower(x, pack), "Combat", () => 0.5).input.allies.map((f) => [f.name, f.hit, f.spd, f.mit, f.maxHp, f.lucky, f.luckyDmg]); } },
  "Flank Destruction": { needs: "a rank whose enemies have affixes", rank: "A6-1", act: (s) => affixesOf(s),
    // One of the run's affixes is off.
    derive: (mine: string[], base: string[]) => { expect(base.length).toBeGreaterThan(0); expect(mine.length).toBe(base.length - 1); expect(mine.every((a) => base.includes(a))).toBe(true); } },
  "Peppy & Peppi": { needs: "a Peppy already in the squad", act: (s, pack) => { const all = (x: RunState) => [...units(x), ...(x.waiting ?? [])].map((u) => u.name).sort(); return all(s).length ? all(s) : all(given(s, pack, "Gains a Peppy.")); } },
  "Exclusive Endorsement": { needs: "its choice made, then both components of the chosen item obtained", act: (s, pack) => { const x = s.choices?.length ? pickChoice(s, pack, 0) : s; const parts = x.endorsed?.parts ?? (() => { const basics = (pack.equipment?.basic ?? []).map((b) => b.name); return basics.slice(0, 2) as [string, string]; })(); return [x.endorsed?.item ?? null, tally(given({ ...x, bag: [] }, pack, `Obtains 1 "${parts[0]}" and 1 "${parts[1]}."`).bag)]; },
    // The chosen advanced item arrives in place of its two components.
    derive: (mine: [string, Record<string, number>]) => { expect(mine[0]).toBeTruthy(); expect(mine[1]).toEqual({ [mine[0]]: 1 }); } },
  "Full Speed Trailblaze": { needs: "the Trailblaze Store open", elsewhere: "./currencywars-run.test.ts" },
  "Full Speed Trailblaze+": { needs: "the Trailblaze Store open", elsewhere: "./currencywars-run.test.ts" },
  "Don't Underestimate Our Bond": { needs: "8 Bonds active in a fight", elsewhere: "./currencywars-run.test.ts" },
  "Strength Through Setbacks": { needs: "the Counter Bond's Counter King attacked in a fight", elsewhere: "./cw-fight-sentences.test.ts" },
  "Hype Squad": { needs: "two characters who dealt no DMG in a fight", elsewhere: "./currencywars-run.test.ts" },
  "It's A Wrap": { needs: "protagonists with Plot Armor", elsewhere: "./currencywars-run.test.ts" },
};

describe("Currency Wars stage 2: the investment audit reports and stays independent", () => {
  it("writes what it measured (CW_INVESTMENTS_PRINT)", () => {
    if (process.env.CW_INVESTMENTS_PRINT) writeFileSync(process.env.CW_INVESTMENTS_PRINT, REPORT.join("\n"), "utf8");
    expect(REPORT.length).toBeGreaterThan(0);
  });
  it("imports the run's transitions and fixtures only", () => {
    const source = readFileSync(fileURLToPath(import.meta.url), "utf8");
    const imports = [...source.matchAll(/^import (?:\{[^}]*\}|[^;]*?) from "([^"]+)";$/gms)].map((m) => m[1]);
    expect(imports.sort()).toEqual(["../../../scripts/cw-coverage-input", "../currencywars/plotArmor", "../currencywars/run", "../currencywars/sim", "./fixtures/cw/packs", "node:fs", "node:url", "vitest"]);
    // The parser's own entry point for a plan's wording is not used: plans are picked as the app picks them.
    expect(source).not.toMatch(/\bapplyEffect\b\(|strategyInvestment\(/);
  });
});
