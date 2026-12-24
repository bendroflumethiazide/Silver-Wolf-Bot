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
import { changeProtagonist, refreshPlot, chooseProtagonist, eligible } from "../currencywars/plotArmor";
import {
  addToBag, advance, affixesOf, ahaStats, battle, buildFight, buy, buyXp, chooseEnvironment, choosePlotArmor,
  combineBag, deployed, effectCoverage, enemyLevel, enterNode, equip, maxHpOf, moveUnit, newRun, nodeKind,
  nodeKinds, openOre, pickChoice, pickStrategy, refreshStrategy, sell, sellItem, settle, step, teamSize, useSwap,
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
  return take(base, pack, plan);
}
function take(base: RunState, pack: CwPack, plan: Plan): RunState {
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
  for (let g = 0; g < 40 && s.level < 8 && s.gold >= s.xpCost + 6; g++) { const n = buyXp(s, pack); if (n.level === s.level && n.xp === s.xp) break; s = n; }
  s.shop.forEach((slot, i) => { if (slot && s.gold - slot.cost >= 4) s = settle(buy(s, pack, i), pack); });
  // One refresh of the store a node, when it can be afforded, and what it shows is bought the same way.
  if (s.freeRefreshes > 0 || s.gold >= 8) { s = refresh(s, pack); s.shop.forEach((slot, i) => { if (slot && s.gold - slot.cost >= 4) s = settle(buy(s, pack, i), pack); }); }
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

/** Compare what is offered and played. History can name an inert pick (or log
 * zero swap chances), so it is never evidence of a gameplay difference. */
function trace(s0: RunState, pack: CwPack, fights: number, later: Card): string[] {
  let s = s0;
  const lines: string[] = [`pick ${JSON.stringify(ledger(s))}`];
  let fought = 0;
  for (let guard = 0; guard < 400 && s.phase !== "over" && fought < fights; guard++) {
    if (s.phase === "environment") s = chooseEnvironment(s, pack, 0);
    else if (s.phase === "teaBreak") {
      lines.push(`tea ${JSON.stringify(s.offers)}`);
      s = pickTea(s, pack, 0);
    }
    else if (s.phase === "plotArmor") {
      lines.push(`plot ${JSON.stringify({ ...s.plotArmor, history: undefined })}`);
      s = s.plotArmor!.current!.uid === undefined ? chooseProtagonist(s, pack, eligible(s)[0].uid) : choosePlotArmor(s, pack, 0);
    }
    // A later Strategy node offers what the run does not own yet, which depends on the plan's name: the grades and terms
    // of the offer are noted, and both runs take the same card under the control's name (`later`).
    else if (s.phase === "strategy") { lines.push(`offer ${JSON.stringify([s.offers.strategies?.map((x) => x.rarity), s.offers.strategyMeta, s.offers.strategies?.map(x => x.name)])}`); s = pickStrategy({ ...s, offers: { ...s.offers, strategies: [later] } }, pack, 0); }
    else if (s.phase === "supply") { lines.push(`supply ${JSON.stringify(s.offers.supply)}`); const n = pickSupply(s, pack, 0); s = n.phase === "supply" ? skipSupply(n, pack) : n; }
    else if (s.phase === "encounter") s = { ...s, phase: "prep", encounter: "easy" };
    else if (s.phase === "result") { s = advance(s, pack); lines.push(`node ${s.plane}.${s.node} ${s.phase} ${JSON.stringify(ledger(s))} shop ${JSON.stringify(s.shop.map((x) => x && [x.name, x.cost]))}`); }
    else if (s.phase === "prep") {
      lines.push(`shop ${JSON.stringify([s.shop, s.xpCost, s.choices])}`);
      for (let i = 0; i < 20 && s.choices?.length; i++) s = pickChoice(s, pack, 0);
      s = ready(s, pack);
      lines.push(`ready ${JSON.stringify([s.shop, ledger(s), s.on, s.off, s.bench])}`);
      const kind = nodeKind(s);
      const { input } = buildFight(s, pack, teamPower(s, pack), kind, () => 0.5);
      lines.push(`fight ${s.plane}.${s.node} ${kind} ${JSON.stringify([input.limit, input.allies.map((f) => [f.name, f.hit, f.spd, f.mit, f.lucky, f.luckyDmg, f.maxHp, f.initial?.dmg ?? 0, f.energy ?? 0]), input.enemies.map((e) => [e.hp, e.atk, e.spd]), input.affixes ?? []])}`);
      s = battle(s, pack);
      fought++;
      expect(s.last).toBeDefined();
      lines.push(`after ${JSON.stringify([s.last?.won, s.last?.gold, s.last?.hpLost, s.last?.xp, s.last?.payments, ledger(s), s.last?.timeline?.events])}`);
    } else break;
  }
  expect(s.phase === "over" || fought === fights, `stopped at ${s.phase}`).toBe(true);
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
const statPlans = [
  "Lucky One", "Supply Chain: Prismatic", "Integrated Combat", "Lucky Dodge EX", "Cost of Expansion",
  "Star Rating Suppression", "Lucky Star Blessing", "Folding Knife Blessing", "Peace Pistol Blessing",
  "Strength in Numbers", "Supply Chain Creation: Gold", "Trauma Team", "Hit Where It Hurts: Gold",
  "Elite Talent Investment", "Overflowing Luck", "Hope of the Team", "Lucky Spray", "Intern Development Plan",
];
const key = (p: Plan) => `${p.kind} · ${p.name}${p.rarity ? ` (${p.rarity})` : ""}`;

function inventory(pack: CwPack, plans: Plan[]) {
  const groups = tally(plans.map(p => (p.rarity ?? "Environment") + " " + effectCoverage(pack, p.name, p.effect).status));
  expect(groups).toEqual({
    "Environment full": 57, "Environment partial": 15,
    "Silver full": 69, "Silver partial": 6, "Silver none": 1,
    "Gold full": 98, "Gold partial": 10, "Gold none": 5,
    "Prismatic full": 95, "Prismatic partial": 13, "Prismatic none": 1,
  });
  expect(new Set(plans.map(p => p.name)).size).toBe(370);
  const unread = plans.filter(p => effectCoverage(pack, p.name, p.effect).status === "none");
  expect(unread.map(p => p.name).sort()).toEqual(["Holiday Giftbox", "Insurance", "Talent Bundle", "Talent Bundle+", "Talent Bundle++", "Talent Pool", "Talent Vacuum"]);
  REPORT.push("snapshot inventory " + JSON.stringify(groups));
}

/** Cut only the unsupported portion. Retain timing words needed to schedule the
 * rest, the name/grade and every payment. Compare both whole runs after the cut. */
function withoutOmissions(plan: Plan, missing: string[]): Plan {
  let effect = plan.effect.replace(/"([^"]*?)([,.])"/g, '"$1"$2');
  switch (plan.name) {
    case "Gas Station": effect = effect.replace(/^Now and every time[^,]+, /, ""); break;
    case "Hot-Desking": effect = effect.replace(/you will only have [^.]+/, "wait"); break;
    case "Regular Benefits": effect = effect.replace(/, and gains .+$/, "."); break;
    case "Business Spy": effect = effect.replace(/, refresh .+$/, "."); break;
    case "IPC Curated": effect = effect.replace(/open a Store .+?, and /, ""); break;
    case "Scale Management": effect = effect.replace(/^Changes .+?, /, ""); break;
    case "Golden Trash": effect = effect.replace(/ and \d+ Gold Coins/, ""); break;
    default: {
      const keep = effect.split(/(?<=\.)\s+/).filter(sentence =>
        !missing.some(m => sentence.toLowerCase().includes(m.replace(/…$/, "").toLowerCase())));
      effect = keep.join(" ");
    }
  }
  expect(effect, key(plan)).not.toBe(plan.effect.replace(/"([^"]*?)([,.])"/g, '"$1"$2'));
  return { ...plan, effect };
}

for (const [label, pack0] of PACKS) {
  const pack = pack0;
  const plans = plansOf(pack0);
  /** The card both runs take at a later Strategy node: the pack's first, under the control's name. */
  const LATER: Card = { ...(pack.strategies ?? [])[0], name: CONTROL, effect: "" };
  let verified: Set<string> | undefined;
  const witnesses = () => verified ??= triggers(pack, plans);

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
          // Both walks take LATER in the loop. A free control pick skipped the card's difficulty
          // increase, changing the hit count and the ore rolls before the banked refresh was due.
          if (refresh && p.name === CONTROL) s = { ...s, phase: "strategy", offers: {} };
          if (refresh && p.name !== CONTROL) {
            expect(s.offers.strategyMeta?.refreshes).toBe(num(plan, /with (\d+) refresh/));
            expect(s.bankedStrategyRefreshes).toEqual([{ at: later[0].nodes, n: 1 }]);
          }
          const steps = [];
          const fights: [number, number][] = [];
          for (let g = 0; g < 200 && s.phase !== "over" && steps.length < last; g++) {
            const prev = s;
            if (s.phase === "result") s = advance(s, data);
            else if (s.phase === "prep") {
              fights.push([s.tick, enemyLevel(s, data)]);
              s = battle(s, data);
            }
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
          return { steps, fights };
        };
        const mine = walk(plan, pack), base = walk(control(plan), controlPackOf(pack, plan));
        if (refresh) expect(mine.fights, key(plan) + " battle ticks and difficulty").toEqual(base.fights);
        const pickedLedger = ledger(picked(pack, plan));
        const initial = minus(pickedLedger.bag, bare.bag);
        let previous = pickedLedger;
        let gold = pickedLedger.gold - bare.gold;
        for (const [i, step] of mine.steps.entries()) {
          const node = i + 1, msg = key(plan) + " node " + node;
          const other = base.steps[i];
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
      const tested = label === "snapshot" ? statPlans.map(name => plans.find(p => p.name === name)!) :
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
      expect(fighters).toBe(label === "snapshot" ? 18 * 8 : 8);
      REPORT.push(label + ": " + tested.length + " stat plans, " + fighters + " fighters");
    }, 60_000);

    it("delivers a random piece of basic equipment at the next plane and keeps both items on a bonus Supply pick", () => {
      const base = picked(pack, control(plans.find(p => p.kind === "strategy")!));
      const future = given(base, pack, "At the start of each plane, receive 1 random piece of basic equipment.");
      expect(future.bag).toEqual(base.bag);
      const entered = enterNode({ ...future, node: 0, plane: 1 }, pack);
      expect(entered.bag.length).toBe(base.bag.length + 1);
      expect(pack.equipment!.basic.map(i => i.name)).toContain(entered.bag.at(-1));
      const items = pack.equipment!.basic.slice(0, 2).map(i => i.name);
      expect(items).toHaveLength(2);
      const offers = [slot(pack, 1), slot(pack, 2)].map(c => ({ ...c, item: items[0], items }));
      const takeBoth = (supplyAll: number) => pickSupply({ ...base, node: 4, phase: "supply", bag: [], supplyAll, offers: { supply: offers } }, pack, 0);
      expect(takeBoth(0).bag).toEqual(offers[0].items);
      expect(takeBoth(1).bag).toEqual(offers.flatMap(o => o.items));
    });

    it("carries each character's earned gem bonus into the next fight only on its owner", () => {
      const plan = plans.find(p => p.name === "Diamonds Are Eternal") ??
        { kind: "strategy", name: "Diamonds Are Eternal", effect: "", card: LATER };
      const play = (p: Plan) => {
        const start = staffed(picked(pack, p), pack, []);
        start.on[0]!.items = ["Red Gem", "Blue Gem"];
        const first = enterNode({ ...start, node: 3 }, pack);
        const second = enterNode({ ...first, node: 5 }, pack);
        return [start, first, second].map(s => buildFight(s, pack, teamPower(s, pack), "Combat", () => 0.5).input.allies);
      };
      const base = play(control(plan));
      play(plan).forEach((allies, n) => allies.slice(0, 8).forEach((u, i) => {
        expect(u.initial!.dmg - base[n][i].initial!.dmg).toBeCloseTo(i === 0 ? 2 * n * 0.03 : 0, 8);
      }));
    });

    it("pays Hype Squad for deployed characters who dealt no damage", () => {
      const plan: Plan = { name: "Hype Squad", effect: "", kind: "strategy", card: LATER };
      hype(pack, plan);
    });

    if (label === "snapshot") it("unread thresholds stay inert even when the bench fills or a fight costs 20 HP", () => {
      for (const name of ["Talent Vacuum", "Talent Pool", "Insurance"]) {
        const p = plans.find(p => p.name === name)!;
        expect(effectCoverage(pack, name, p.effect).status).toBe("none");
        const data = controlPackOf(pack, p);
        const a = picked(pack, p, "A2-1"), b = picked(data, control(p), "A2-1");
        if (name === "Insurance") {
          for (const hp of [19, 20, 100]) {
            const lose = (s: RunState, d: CwPack) => battle({ ...party(s, d, ["Welt"]), hp, plane: 2 }, d);
            const mine = lose(a, pack), base = lose(b, data);
            expect(base.last!.hpLost).toBe(Math.min(hp, 29));
            expect(mine.last!.payments).toEqual(base.last!.payments);
            expect(ledger(mine)).toEqual(ledger(base));
          }
        } else {
          for (const count of [4, 5, 7, 8]) {
            const bench = a.bench.map((_, i) => i < count
              ? { ...slot(pack, 1, i), uid: 1000 + i, items: [] } : null);
            const mine = enter(pack)({ ...a, bench }), base = enter(data)({ ...b, bench });
            expect(mine.bench.filter(Boolean)).toHaveLength(count);
            expect(ledger(mine)).toEqual(ledger(base));
          }
        }
      }
    });

    it.skipIf(label !== "snapshot")("shows each standing rule at its own trigger even with an immediate grant", () => {
      inventory(pack, plans);
      const tested = witnesses();
      expect(tested.size).toBe(240);
      expect(plans.filter(p => effectCoverage(pack, p.name, p.effect).status === "partial" && !tested.has(key(p))).map(key)).toEqual([]);
      REPORT.push("snapshot: " + tested.size + " plans with targeted controls in addition to the whole runs");
    }, 120_000);

    it("a plan the parser does not read changes nothing, and one it reads shows at the pick or in the run played on", async () => {
      const silent: Plan[] = [], loud: string[] = [], where: Record<string, number> = {};
      expect(new Set(plans.map(key)).size).toBe(plans.length);
      expect(plans.some(p => p.name === CONTROL)).toBe(false);
      const tested = label === "snapshot" ? witnesses() : new Set<string>();
      const boards: [string, (s: RunState) => RunState][] = [["bare", s => s], ["staffed", s => staffed(s, pack)]];
      const environments = new Map<string, string[]>();
      const unseen: string[] = [];
      let unchanged = 0;
      for (const plan of plans) {
        // The snapshot's 370 whole runs take minutes. Yield between plans so the test worker can answer the runner;
        // otherwise Vitest's 60-second RPC timeout fails the run although every test passes. The order is unchanged.
        await new Promise(resolve => setTimeout(resolve, 0));
        const { status, missing } = effectCoverage(pack, plan.name, plan.effect);
        const stripped = status === "partial" ? withoutOmissions(plan, missing) : undefined;
        if (stripped) expect(effectCoverage(pack, stripped.name, stripped.effect).status, key(plan)).toBe("full");
        const theirs = controlPackOf(pack, plan);
        let first: string | null = null;
        for (const [board, prepare] of boards) {
          const play = (p: Plan, data: CwPack) => trace(prepare(picked(data, p)), data, FIGHTS, LATER);
          // Only environments share a control. A strategy's control must exclude
          // that exact owned name at all rarities, even after an early grant.
          const shared = plan.kind === "environment";
          const base = (shared && environments.get(board)) || play(control(plan), theirs);
          if (shared) environments.set(board, base);
          const mine = play(plan, pack);
          const diff = firstDifference(mine, base);
          if (diff && !first) first = diff.split(" ")[0];
          if (status === "none" && diff) loud.push(`${key(plan)}: not read, and the run differs at ${diff.split(" ")[0]} (${board})`);
          if (stripped) {
            const change = firstDifference(mine, play(stripped, pack));
            if (change) loud.push(`${key(plan)}: removing an unread clause changed ${change.split(" ")[0]} (${board})`);
          }
        }
        if (status === "none") { unchanged++; continue; }
        if (!first) silent.push(plan);
        else where[first] = (where[first] ?? 0) + 1;
        // Everything outside the targeted checks must have its independent
        // pick, countdown or fighter-stat witness in this same suite.
        if (!tested.has(key(plan)) && first !== "pick" &&
            !reading(plan, pack, ledger(newRun(pack, "audit", "A0-1"))).later.length &&
            !(label === "snapshot" && statPlans.includes(plan.name))) unseen.push(key(plan));
      }
      REPORT.push(`${label}: read plans first show at ${JSON.stringify(where)}; ${silent.length} need a trigger; ${unchanged} unread`, ...silent.map(p => "  " + key(p)));
      expect(loud).toEqual([]);
      expect(unseen).toEqual([]);
      expect(silent.filter(p => !tested.has(key(p))).map(key)).toEqual([]);
      expect(Object.values(where).reduce((n, x) => n + x, 0) + unchanged + silent.length).toBe(plans.length);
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
      if (label !== "snapshot") {
        // One owned name removes every grade. A second card with that name
        // still has a distinct status and a separate pick ledger.
        const silver = pack.strategies!.find(c => c.rarity === "Silver")!;
        const gold = pack.strategies!.find(c => c.rarity === "Gold")!;
        const alias = "Audit twin";
        const twins: CwPack = { ...pack, strategies: [...pack.strategies!,
          { ...silver, name: alias, effect: "" },
          { ...gold, name: alias, effect: "Gain 7 Gold Coins." },
        ] };
        const cards = plansOf(twins).filter(p => p.name === alias);
        expect(new Set(cards.map(key)).size).toBe(2);
        for (const p of cards) {
          const data = controlPackOf(twins, p);
          const mine = picked(twins, p), base = picked(data, control(p));
          const paid = p.rarity === "Gold";
          expect(effectCoverage(twins, p.name, p.effect).status).toBe(paid ? "full" : "none");
          expect(mine.gold - base.gold).toBe(paid ? 7 : 0);
          const a = trace({ ...mine, gold: base.gold }, twins, FIGHTS, LATER);
          const b = trace(base, data, FIGHTS, LATER);
          expect(firstDifference(a, b)).toBeNull();
          const offers = a.filter(l => l.startsWith("offer "));
          expect(offers.length).toBeGreaterThan(0);
          expect(offers.some(l => l.includes(alias))).toBe(false);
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
const num = (plan: Plan, re: RegExp) => Number(re.exec(plan.effect)![1]);

function party(s: RunState, pack: CwPack, front: string[], back: string[] = []): RunState {
  let uid = 8000;
  const row = (slots: RunState["on"], names: string[]) => slots.map((_, i) => {
    const name = names[i];
    return name ? { uid: uid++, name, cost: pack.info![name].cost, stars: 1 as const, items: [] as string[] } : null;
  });
  return { ...s, phase: "prep", level: 10, node: 3, on: row(s.on, front), off: row(s.off, back) };
}

function hype(pack: CwPack, plan: Plan) {
  const play = (p: Plan) => battle({ ...staffed(picked(pack, p, "A2-1"), pack, []), node: 3 }, pack);
  const base = play(control(plan)), mine = play(plan);
  const events = base.last!.timeline!.events;
  const dealt = new Set(events.filter(e => e.kind === "hit" && e.to?.startsWith("e") && (e.amount ?? 0) > 0).map(e => e.from));
  const zero = deployed(base).filter((u, i) => !u.npc && !dealt.has("a" + i)).length;
  expect(zero).toBeGreaterThanOrEqual(2);
  expect(mine.last!.timeline!.events).toEqual(events);
  expect(expOf(mine) - expOf(base)).toBe(Math.floor(zero / 2));
  expect(mine.last!.payments?.filter(p => p.source === plan.name)).toEqual([{ source: plan.name, xp: Math.floor(zero / 2) }]);
  // The bench and NPCs contribute no qualifying pair. Leave only one
  // character in the fight, so even zero hits cannot award any EXP.
  const solo = (p: Plan) => {
    const start = staffed(picked(pack, p, "A2-1"), pack, []);
    const on = start.on.map((u, i) => i === 0 ? u : null);
    const off = start.off.map((u, i) => i < 2 && u ? { ...u, name: "Peppy", npc: true } : null);
    return battle({ ...start, on, off, bench: start.on.slice(1), node: 3 }, pack);
  };
  const alone = solo(plan);
  expect(alone.last!.payments?.some(p => p.source === plan.name)).toBe(false);
  expect(expOf(alone)).toBe(expOf(solo(control(plan))));
}

type Check = (name: string, verify: (mine: RunState, base: RunState, plan: Plan) => void, rank?: string) => void;
const enter = (pack: CwPack) => (s: RunState, n = 3, plane = 0) => enterNode({ ...s, plane, node: n }, pack);
const stocked = (pack: CwPack, s: RunState, c: number): RunState =>
  ({ ...rich(s), bench: s.bench.map(() => null), shop: [slot(pack, c), slot(pack, c)] });
const winBoard = (pack: CwPack) => (s: RunState, n = 3, plane = 0) =>
  battle({ ...staffed(s, pack, []), phase: "prep", node: n, plane }, pack);

function triggers(pack: CwPack, plans: Plan[]) {
  const verified = new Set<string>();
  const checks: string[] = [];
  const check: Check = (name, verify, rank = "A2-1") => {
    const found = plans.filter(p => p.name === name);
    expect(found, name).toHaveLength(1);
    const p = found[0];
    try {
      verify(picked(pack, p, rank), picked(controlPackOf(pack, p), control(p), rank), p);
    } catch (err) {
      throw new Error(key(p) + " failed its trigger check", { cause: err });
    }
    verified.add(key(p));
    checks.push(name);
  };
  waitingRules(pack, check);
  omissions(pack, check, plans);
  purchases(pack, check);
  offers(pack, check, plans);
  nodeGrants(pack, check);
  equipmentAndCharacters(pack, check);
  settlements(pack, check);
  combatBonuses(pack, check);
  otherGrants(pack, check);
  // A single plan can have two independent conditions. Deleting the check for
  // one cannot be hidden by the other or by money at selection.
  const repeated = Object.entries(tally(checks)).filter(([, count]) => count > 1);
  const twice = ["Business Spy", "IPC Curated", "Struggle Protocol", "Cut Costs & Increase Revenue",
    "Buy-Out", "Equipment Liquidation", "Equipment Liquidation+", "Complete Disassembly", "Lifetime Employment"];
  expect(Object.fromEntries(repeated)).toEqual(Object.fromEntries(twice.map(name => [name, 2])));
  return verified;
}

function waitingRules(pack: CwPack, check: Check) {
  // Pair each trigger with the same action in a run without the rule. The
  // observation and the expected delta must be supplied together.
  function compare<T>(name: string, act: (s: RunState) => T, derive: (mine: T, base: T) => void, rank?: string) {
    check(name, (a, b) => {
      const mine = act(a), base = act(b);
      expect(mine).not.toEqual(base);
      derive(mine, base);
    }, rank);
  }
  for (const [name, n] of [["Second-Hand Market", 20], ["Long-Term Gains", 30]] as const) {
    compare(name, s => {
      const a = times(n - 1, rich(s), x => refresh(x, pack)), b = refresh(a, pack);
      return [ledger(a), ledger(b), ledger(refresh(b, pack))];
    }, (mine, base) => {
      expect(mine[0]).toEqual(base[0]);
      if (n === 20) {
        expect(mine[1].gold - base[1].gold).toBe(30);
        expect(minus(mine[1].bag, base[1].bag)).toEqual({ "Staff Projector": 1 });
        expect(mine[2].gold - base[2].gold).toBe(30);
        expect(minus(mine[2].bag, base[2].bag)).toEqual({ "Staff Projector": 1 });
      } else {
        expect(mine[1].gold - base[1].gold).toBe(20);
        expect(mine[1].gold - mine[2].gold).toBe(1);
        expect(base[1].gold - base[2].gold).toBe(2);
      }
    });
  }
  for (const name of ["Growth Fund", "Diamond Dealer"]) compare(name, s => {
    let x = rich(s), before = x;
    for (let g = 0; g < 300 && x.level < 9; g++) {
      before = x;
      x = buyXp(x, pack);
    }
    expect([before.level, x.level]).toEqual([8, 9]);
    return [ledger(before), ledger(x)];
  }, (mine, base) => {
    expect(mine[0]).toEqual(base[0]);
    if (name === "Growth Fund") expect(mine[1].gold - base[1].gold).toBe(36);
    else expect(minus(mine[1].bag, base[1].bag)).toEqual({ "Wealth Gem": 1 });
  });
  compare("Cashback", s => {
    const shop = [0, 1, 2].map(i => slot(pack, 5, i));
    let x = rich({ ...s, shop });
    return shop.map((_, i) => ledger(x = settle(buy(x, pack, i), pack)));
  }, (mine, base) => {
    expect(mine.slice(0, 2)).toEqual(base.slice(0, 2));
    expect(mine[2].gold - base[2].gold).toBe(3);
  });
  compare("Economies of Scale", s => {
    const one = slot(pack, 1);
    const more = (x: RunState) => settle(buy({ ...x, shop: [one] }, pack, 0), pack);
    const owned = ledger(s).copies[one.name] ?? 0;
    expect(owned).toBeLessThan(8);
    const seven = times(7 - owned, rich(s), more), eight = more(seven);
    return [seven, eight, more(eight)].map(ledger);
  }, (mine, base) => {
    expect(mine[0]).toEqual(base[0]);
    for (const i of [1, 2]) expect(minus(mine[i].bag, base[i].bag)).toEqual({ "Perfect Projector": 1 });
  });
  compare("Promotion Quota", s => {
    const a = rich({ ...s, shop: [slot(pack, 1), null, slot(pack, 5)] });
    return buyXp(a, pack).shop.map(x => x?.cost);
  }, (mine, base) => {
    expect(mine).toEqual([2, undefined, 5]);
    expect(base).toEqual([1, undefined, 5]);
  });
  compare("Power Refresh", s => {
    const basics = pack.equipment!.basic.map(b => b.name);
    const pair = basics.flatMap(a => basics.map(b => [a, b])).find(([a, b]) => recipe(pack, a, b))!;
    return ledger(combineBag({ ...s, bag: pair }, pack, 0, 1));
  }, (mine, base) => expect({ ...mine, free: mine.free - 2 }).toEqual(base));
  for (const grade of ["Prismatic", "Gold"]) check("Procurement Specialist: " + grade, (a, b, p) => {
    const interval = num(p, /each (\d+) refresh/);
    const store = (s: RunState) => {
      const bench = [4, 1].map((cost, i) => ({ ...slot(pack, cost), uid: 9900 + i, items: [] }));
      let x = rich({ ...s, bench });
      return Array.from({ length: 2 * interval + 1 }, () => {
        x = refresh(x, pack);
        return x.shop.map(c => c?.cost);
      });
    };
    const base = store(b);
    store(a).forEach((costs, i) => {
      const due = (i + 1) % interval === 0;
      expect(costs).toEqual(due ? [4, 4, 4, 4, 4] : base[i]);
      if (due) expect(costs).not.toEqual(base[i]);
    });
  });
  compare("Flank Destruction", s => affixesOf(s).active, (mine, base) => {
    expect(base.length).toBeGreaterThan(0);
    expect(mine).toHaveLength(base.length - 1);
    expect(mine.every(a => base.includes(a))).toBe(true);
  }, "A6-1");
  check("Hype Squad", (_, __, p) => hype(pack, p));
  check("Peppy & Peppi", (a, b, p) => {
    expect(units(a).some(u => u.name === "Peppi")).toBe(false);
    const items = [pack.equipment!.emblems![0].name];
    const owner = { ...b, bench: [{ uid: 770, name: "Peppy", cost: 0, stars: 1 as const, npc: true, items }, ...b.bench.slice(1)] };
    expect(units(take(owner, pack, p)).filter(u => u.name === "Peppi").map(u => u.items)).toEqual([items]);
    expect(units(take(owner, pack, control(p))).some(u => u.name === "Peppi")).toBe(false);
  });
  check("Exclusive Endorsement", (a, b) => {
    expect(a.choices?.[0].options).toHaveLength(3);
    const x = pickChoice(a, pack, 0), { item, parts } = x.endorsed!;
    expect(recipe(pack, parts[0], parts[1])?.name).toBe(item);
    const other = pack.equipment!.basic.find(e => !parts.includes(e.name))!.name;
    const grant = (s: RunState) => addToBag({ ...s, bag: [] }, [...parts, other]).bag;
    expect(grant(x)).toEqual([item, item, other]);
    for (const before of [a, b]) expect(grant(before)).toEqual([...parts, other]);
  });
  for (const name of ["Breed War With War", "Complimentary Upgrade"]) check(name, (a, b) => {
    for (const difficulty of ["easy", "hard", null] as const) {
      const play = (s: RunState) => battle({ ...staffed(s, pack, []), phase: "prep", node: difficulty ? 6 : 3, encounter: difficulty }, pack);
      const mine = play(a), base = play(b);
      expect(mine.last!.won).toBe(true);
      if (!difficulty) { expect(ledger(mine)).toEqual(ledger(base)); continue; }
      const breed = name.startsWith("Breed");
      expect(mine.gold - base.gold).toBe(breed ? 6 : difficulty === "easy" ? 3 : 0);
      const items = mine.bag.slice(a.bag.length);
      if (breed) expect(minus(ledger(mine).bag, ledger(base).bag)).toEqual({ "Basic Weapon Box": 1 });
      else {
        expect(items).toHaveLength(difficulty === "easy" ? 1 : 2);
        for (const item of items) expect(pack.equipment!.basic.some(e => e.name === item)).toBe(true);
      }
    }
  });
  for (const name of ["Onboarding Package", "Rise Above All"]) check(name, (a, b) => {
    const n = name === "Onboarding Package" ? 2 : 3;
    for (const count of [n - 1, n]) {
      const bonus = (s: RunState) => {
        const x = party(s, pack, ["Aglaea"]);
        const items = ["Folding Knife", "Roller Skates", "Anti-Grav Boots"].slice(0, count);
        x.on[0]!.items = items.slice();
        const team = teamPower(x, pack);
        expect(battle(x, pack).on[0]?.items).toEqual(items);
        return team.rules?.per.get(8000)?.spd ?? 0;
      };
      // First recommended / first advanced item is Anti-Grav Boots, 25% plus two assumed 12% stacks.
      expect(bonus(a) - bonus(b)).toBeCloseTo(count === n ? 0.25 + 2 * 0.12 : 0);
    }
  });
  check("Don't Underestimate Our Bond", (a, b) => {
    for (const count of [7, 8]) for (const s of [a, b]) {
      const x = party(s, pack, ["Bailu", "Yao Guang", "Topaz & Numby", "The Herta"], ["Blade", "Natasha", "Dan Heng • Imbibitor Lunae", "Jade", "Serval", "Silver Wolf LV.999"]);
      if (count === 7) x.off[1] = null;
      expect(teamPower(x, pack).bonds).toHaveLength(count);
      const emblems = (u: RunState) => u.bag.filter(i => pack.equipment!.emblems!.some(e => e.name === i)).length;
      const after = battle(x, pack), next = advance(after, pack);
      expect(emblems(after)).toBe(emblems(x));
      expect(emblems(next) - emblems(after)).toBe(s === a && count === 8 ? 5 : 0);
      expect(emblems(enterNode({ ...next, node: 5 }, pack))).toBe(emblems(next));
    }
  });
  check("It's A Wrap", (a, b, p) => {
    expect(a.plotArmor?.swaps ?? 0).toBe(0);
    const enter = enterNode({ ...staffed(b, pack), node: 8 }, pack);
    const holder = choosePlotArmor(chooseProtagonist(enter, pack, eligible(enter)[0].uid), pack, 0);
    expect(holder.plotArmor!.holders[0].disabled).toBeFalsy();
    const x = take(holder, pack, p);
    expect(x.plotArmor!.holders.map(h => h.disabled)).toEqual([true]);
    expect(x.plotArmor!.swaps).toBe(1);
    expect(useSwap(x, pack).plotArmor!.swaps).toBe(0);
  });
  check("Strength Through Setbacks", (a, b) => {
    const play = (s: RunState) => battle({ ...party(s, pack, ["Yunli", "Clara"]), plane: 2, node: 6 }, pack).last!.timeline!.events;
    const mine = play(a), base = play(b);
    const boon = mine.find(e => e.kind === "boon" && e.text?.includes("Strength Through Setbacks"))!;
    expect(boon).toMatchObject({ to: "a0", stacks: 1 });
    for (const effect of ["a0:counter", "a0:turn"]) {
      const hit = mine.find(e => e.effect === effect && e.kind === "hit")!;
      const before = base.find(e => e.effect === effect && e.kind === "hit")!;
      expect(hit).toMatchObject({ t: before.t, to: before.to });
      expect(hit.amount).toBeCloseTo(before.amount! * (effect.endsWith("counter") ? 1.05 : 1));
      if (effect.endsWith("counter")) expect(hit.t).toBe(boon.t);
    }
  });
  for (const plus of [false, true]) check("Full Speed Trailblaze" + (plus ? "+" : ""), (a, b) => {
    const tp = plus ? 80 : 60;
    expect(ledger(a).tp - ledger(b).tp).toBe(tp);
    for (const plane of [1, 2]) {
      const start = enterNode({ ...a, plane, node: 0 }, pack);
      expect(ledger(start).tp - ledger(a).tp).toBe(tp);
      expect(ledger(enterNode({ ...start, node: 1 }, pack)).tp).toBe(ledger(start).tp);
    }
    // Same Express, no accumulated Power scaling. Only its damage multiplier differs.
    const play = (s: RunState) => {
      const tsr = { ...a.tsr!, tp: 0, earned: 0, express: 1, expressMult: s.tsr?.expressMult };
      return battle({ ...party(s, pack, ["Welt"]), plane: 2, node: 6, tsr }, pack).last!.timeline!.events.find(e => e.from === "a1" && e.kind === "hit")!;
    };
    const hit = play(a), base = play(b);
    expect(hit).toMatchObject({ t: 0, to: "e0" });
    expect(hit.amount).toBeCloseTo(base.amount! * (plus ? 2.4 : 2));
  });
}

function omissions(pack: CwPack, check: Check, plans: Plan[]) {
  const node = enter(pack);
  // Unread promises on mixed pages. The pick is checked independently in the ledger test.
  // Draws use the same seed, including the draws after each refresh.
  for (const p of plans.filter(p => p.name.endsWith(" Index Funds"))) check(p.name, (a, b) => {
    expect(effectCoverage(pack, p.name, p.effect).missing.join(" ")).toMatch(/drop rate/i);
    for (const level of [3, 6, 9]) {
      let x = { ...rich(a), level }, y = { ...rich(b), level };
      for (let i = 0; i < 20; i++) {
        x = refresh(x, pack); y = refresh(y, pack);
        expect(x.shop).toEqual(y.shop);
      }
    }
  });
  const partial: Record<string, RegExp> = {
    "Clumsy Peppy": /drops Emblems/, "Business Spy": /steal/, "IPC Curated": /unique/,
    "Wealth Is Power": /additional/, "Customization Service": /recommended/, "Pistol Enthusiast": /Lucky Strike/,
    "Military Supply Chain": /next 5/, "Temp Contract": /unused/, "Armed Entry": /Encounter/,
    "The Great Conquest": /win streak reward/, "Scale Management": /max level/,
    "Diversified Team": /4 characters/, "Focus on the Present": /purchased/,
    "Spread Joy, Not Hoard It": /Aha Equipment/, "Gas Station": /each|every/i,
    "Massive Layoffs": /Sells/, "4-Cost Promotion": /upgrade/, "All-Out Arms": /Lucky Strike/,
    "Regular Benefits": /each time/, "Golden Trash": /15 Gold/, Regression: /affix/,
    "Ship Equipment Upgrade": /privileged/, "Final Encore": /Ultimate/,
    "Companions Mobilization": /Summon/, "Victories After Victories": /4 Gold/,
    "Hot-Desking": /preparation/, "Hype Squad+": /0 damage/, "Peppy's Stroll": /stroll/,
    "Peppy's Stroll+": /stroll/, "Rebate+": /purchased/,
  };
  for (const [name, pattern] of Object.entries(partial)) check(name, (a, b, p) => {
    const result = effectCoverage(pack, name, p.effect);
    expect(result.status).toBe("partial");
    expect(result.missing.join(" ")).toMatch(pattern);
    if (name === "The Great Conquest") expect(result.missing.join(" ")).toMatch(/difficulty/);
    if (name === "Hype Squad+") {
      const fight = (s: RunState) => battle({ ...staffed(s, pack, []), level: 8, xp: 0, node: 3 }, pack);
      expect(expOf(fight(a))).toBe(expOf(fight(b)));
    }
    if (name === "Victories After Victories") expect(a.streak - b.streak).toBe(4);
    if (name === "Rebate+" || name === "4-Cost Promotion" || name === "Focus on the Present") {
      const c = name === "4-Cost Promotion" ? 4 : 5;
      const buyThree = (s: RunState) => times(3, stocked(pack, s, c), x => settle(buy({ ...x, shop: [slot(pack, c)] }, pack, 0), pack));
      expect(ledger(buyThree(a))).toEqual(ledger(buyThree(b)));
    }
    if (name === "Scale Management") expect(buyXp({ ...rich(a), level: 7, xp: xpToNext(7) - 1 }, pack).level).toBe(8);
    if (name === "Hot-Desking") expect(node(a).bench.length).toBe(b.bench.length);
    if (name === "Temp Contract") expect(node(a).bag).toEqual(a.bag);
    if (name === "Gas Station" || name === "Regular Benefits") expect(ledger(node(a))).toEqual(ledger(a));
    if (name === "Armed Entry") {
      const encounter = (s: RunState) => battle({ ...staffed(s, pack), node: 6, encounter: "easy" }, pack);
      expect(encounter(a).last!.gold).toEqual(encounter(b).last!.gold);
    }
    if (name === "Regression") expect(affixesOf(a)).toEqual(affixesOf(b));
  });
}

function purchases(pack: CwPack, check: Check) {
  const node = enter(pack);
  const cost = (s: RunState) => s.shop.map(x => x?.cost);
  check("Business Spy", (a, b) => {
    for (const s of [a, b]) {
      const before = { ...rich(s), xp: xpToNext(s.level) - 1 };
      const after = buyXp(before, pack);
      expect(before.gold - after.gold).toBe(s === a ? 3 : 4);
      expect(after.level).toBe(s.level + 1);
      expect(after.shop).toEqual(before.shop);
      expect(ledger(after).copies).toEqual(ledger(before).copies);
    }
  });
  check("Twin Primes", (a, b) => {
    for (const s of [a, b]) for (const c of [1, 2, 3, 4, 5]) {
      const start = stocked(pack, s, c), first = buy(start, pack, 0);
      expect(expOf(first) - expOf(start)).toBe(s === a ? [2, 3, 5, 7, 11][c - 1] : 0);
      expect(expOf(buy(first, pack, 1))).toBe(expOf(first));
    }
  });
  for (const name of ["The Joy of Growth", "Struggle Protocol", "Climbing the Ranks", "Chimera Growth Log"]) check(name, (a, b) => {
    for (const s of [a, b]) for (const level of [4, 5, 7]) for (const up of [false, true]) {
      const x = { ...rich(s), level, xp: up ? xpToNext(level) - 1 : 0, bench: s.bench.map(() => null) };
      const y = buyXp(x, pack), paid = a === s;
      const climb = paid && up && name === "Climbing the Ranks", chimera = paid && up && name === "Chimera Growth Log";
      const health = paid && name === "Struggle Protocol";
      if (name === "The Joy of Growth") {
        const next = buyXp(y, pack);
        expect(y.gold - next.gold).toBe(paid && up && level === 7 ? 3 : 4);
      }
      expect(x.hp - y.hp).toBe(health ? 6 : 0);
      expect(x.gold - y.gold).toBe((health ? 0 : 4) - (climb ? 1 : chimera ? 6 : 0));
      expect((y.chimeraEnergy ?? 0) - (x.chimeraEnergy ?? 0)).toBe(chimera ? 2 : 0);
      expect(minus(ledger(y).costs, ledger(x).costs)).toEqual(climb ? { [level + 1 - 4]: 3 } : {});
    }
  });
  check("Goldgrubber", (a, b) => {
    for (const s of [a, b]) for (const freeRefreshes of [0, 1]) {
      const x = { ...rich(s), freeRefreshes };
      expect(expOf(refresh(x, pack)) - expOf(x)).toBe(s === a && !freeRefreshes ? 2 : 0);
    }
  });
  check("Market Intervention", (a, b) => {
    let x = a, y = b;
    expect(x.freeRefreshes - y.freeRefreshes).toBe(5);
    for (let i = 1; i <= 9; i++) {
      x = refresh({ ...x, gold: 20 }, pack); y = refresh({ ...y, gold: 20 }, pack);
      if (i === 1 || i === 5 || i === 9) expect(cost(x)).toEqual([3, 3, 3, 3, 3]);
      else expect(x.shop).toEqual(y.shop);
    }
  });
  for (const name of ["Combine Like Terms", "Probability Event"]) check(name, (a, b) => {
    const pair = name === "Combine Like Terms";
    const outcomes = new Set<number>();
    for (let tick = 10; tick < 60; tick++) {
      const x = refresh({ ...rich(a), tick }, pack), y = refresh({ ...rich(b), tick }, pack);
      const gain = x.gold - y.gold;
      outcomes.add(gain);
      if (pair) expect(gain).toBe(new Set(x.shop.map(u => u?.name)).size < x.shop.length ? 1 : 0);
      else expect(gain).toBe(step({ ...a, tick })[1]() < 0.5 ? 2 : 0);
    }
    expect(outcomes).toEqual(new Set([0, pair ? 1 : 2]));
  });
  check("Efficient Decision", (a, b) => {
    expect(a.freeRefreshes - b.freeRefreshes).toBe(9999);
    expect(refresh(a, pack).freeRefreshes).toBe(9998);
    expect(node(a).freeRefreshes).toBe(0);
  });
  check("Market Chaos", (a, b) => {
    const reward = node(a, 7);
    expect(reward.freeRefreshes - node(b, 7).freeRefreshes).toBe(7);
    expect(node(refresh(reward, pack), 8).freeRefreshes).toBe(0);
  });
  check("Bare Minimum", (a, b) => {
    let x = stocked(pack, a, 1);
    expect(buy(stocked(pack, b, 1), pack, 0).gold).toBe(x.gold - 1);
    for (const n of [3, 4, 5]) {
      expect(buy(x, pack, 0).gold).toBe(2000);
      expect(refresh(x, pack).gold).toBe(2000);
      x = node(x, n);
    }
    expect(x.gold).toBe(2020);
    expect(refresh(x, pack).gold).toBe(2018);
  });
}

function offers(pack: CwPack, check: Check, plans: Plan[]) {
  const node = enter(pack);
  // Test every grade and every due node. The normal offer is present on both sides,
  // so forcing a grade cannot pass just because the rolled grade happened to match.
  const grades = (s: RunState) => s.offers.strategies?.map(c => c.rarity);
  const all = (grade: string) => [grade, grade, grade];
  for (const [name, forced, nth] of [
    ["The Rainbow Age", "Prismatic"], ["The Golden Age", "Gold"], ["The Silver Age", "Silver"],
    ["Jackpot", "Prismatic", 1], ["Last Chance", "Prismatic", 3], ["Investment Level Up", "shift", 1],
    ["Silver • Gold • Iridescence", "split"],
  ] as const) check(name, (a, b, p) => {
    let changes = 0;
    for (const nodeSelections of [0, 1, 2]) for (const tick of [1, 4, 8, 19, 34]) {
      const open = (s: RunState) => node({ ...s, tick, nodeSelections }, 2);
      const x = open(a), y = enterNode({ ...b, tick, nodeSelections, node: 2 }, controlPackOf(pack, p));
      const normal = grades(y)![0], split = forced === "split";
      const target = forced !== "shift" && nth && nth !== nodeSelections + 1 ? normal : forced === "shift" ? normal === "Silver" ? "Gold" : "Prismatic" : forced;
      const want = split ? ["Silver", "Gold", "Prismatic"] : all(target);
      expect(grades(x)).toEqual(want);
      if (normal !== want[0]) changes++;
      if (split) {
        expect(x.offers.strategyMeta!.refreshes).toBe(2);
        expect(grades(refreshStrategy(x, pack, 1))).toEqual(want);
      }
      if (forced === "shift") {
        const next = node(x, 1, 1), original = node(y, 1, 1);
        expect(grades(next)).toEqual(grades(original));
      }
    }
    expect(changes).toBeGreaterThan(0);
  });
  for (const name of ["Gold Futures", "Gold Futures+", "Prismatic Futures", "Prismatic Futures+", "Renegotiation: Gold", "Renegotiation: Prismatic"]) check(name, (a, b, p) => {
    const due = num(p, /After (?:entering )?(\d+)/);
    expect(node(a, due - 1).offers.strategyMeta?.source).toBeUndefined();
    expect(node(b, due).offers.strategyMeta?.source).toBeUndefined();
    const x = node(a, due);
    expect(grades(x)).toEqual(all(name.includes("Gold") ? "Gold" : "Prismatic"));
    expect(x.offers.strategyMeta).toMatchObject({ refreshable: false, source: name, refreshes: 0 });
    expect(refreshStrategy(x, pack, 0).offers).toEqual(x.offers);
  });
  for (const grade of ["Gold", "Silver"]) check(grade + " Investment", (a, b) => {
    expect(grades(b)).toBeUndefined();
    for (let left = 3; left >= 0; left--) {
      expect(grades(a)).toEqual(all(grade));
      expect(a.offers.strategyMeta!.refreshes).toBe(left);
      const next = refreshStrategy(a, pack, 0);
      expect(next.offers.strategies![0].name === a.offers.strategies![0].name).toBe(left === 0);
      a = next;
    }
    const first = node(a, 2);
    expect(first.offers.strategyMeta!.refreshes).toBe(0);
    const second = node(first, 1, 1);
    expect(second.offers.strategyMeta!.refreshes).toBe(1);
    expect(node(second, 1, 2).offers.strategyMeta!.refreshes).toBe(0);
  });
  check("Visionary", (a, b) => {
    expect(a.strategies.slice(1).map(x => x.rarity)).toEqual(["Gold"]);
    expect(grades(node(b, 2))).toHaveLength(3);
    const x = node(a, 2);
    expect(x.strategies.slice(2).map(c => c.rarity)).toEqual(["Prismatic"]);
    expect(x.extraDifficulty).toBe(a.extraDifficulty);
    expect(x.offers.strategies).toBeUndefined();
  });
  for (const [name, plane, n] of [["Joint Decision", 1, 5], ["Strategy Master", 2, 4]] as const) check(name, (a, b) => {
    const play = (s: RunState) => {
      const x = node(s, n, plane);
      return x.phase === "teaBreak" ? pickTea(x, pack, 0) : x;
    };
    expect(node(a, n - 1, plane).offers.strategyMeta?.source).toBeUndefined();
    expect(play(b).offers.strategyMeta?.source).toBeUndefined();
    expect(play(a).offers.strategyMeta?.source).toBe(name);
    expect(grades(play(a))).toHaveLength(3);
    if (name === "Strategy Master") {
      const first = given(a, pack, ""), second = given(first, pack, "");
      expect([first.gold - a.gold, second.gold - first.gold]).toEqual([2, 4]);
    }
  });
  check("Early Entrance", (a, b) => {
    for (const [plane, n] of [[0, 5], [1, 3]]) {
      const play = (s: RunState, i: number) => node(staffed(s, pack), i, plane);
      expect(play(a, n - 1).phase).not.toBe("plotArmor");
      expect(play(b, n).phase).not.toBe("plotArmor");
      expect(play(a, n).phase).toBe("plotArmor");
    }
  });
  for (const [name, free, chain] of [
    ["New Cast Performance", 10, 0], ["Plot Armor Procurement", 6, 0], ["Refresh Chain", 3, 1], ["Refresh Chain+", 6, 1],
  ] as const) check(name, (a, b) => {
    const enter = (s: RunState) => {
      const x = node(staffed(s, pack), 8);
      return chooseProtagonist(x, pack, eligible(x)[0].uid);
    };
    const start = enter(a), base = enter(b);
    const last = times(free, start, s => refreshPlot(s, pack));
    expect(last.gold).toBe(start.gold);
    expect(last.freeRefreshes - start.freeRefreshes).toBe(free * chain);
    expect(refreshPlot(base, pack).gold).toBeLessThan(base.gold);
    const paid = refreshPlot(last, pack);
    expect(last.gold - paid.gold).toBe(name === "Plot Armor Procurement" ? 1 : base.gold - refreshPlot(base, pack).gold);
    if (name === "New Cast Performance") {
      const x = choosePlotArmor(last, pack, 0), uid = x.plotArmor!.holders[0].uid;
      const next = eligible(x).find(u => u.uid !== uid)!.uid;
      const y = changeProtagonist(x, uid, next);
      expect(y.plotArmor!.holders[0].uid).toBe(next);
      expect(y.plotArmor!.changes).toBe(0);
    }
  });
  for (const name of ["War Frontier", "Personal Accident Insurance"]) check(name, (a, b) => {
    for (const pl of [0, 1, 2]) {
      const layout = nodeKinds(pl, b).slice();
      if (name === "Personal Accident Insurance") layout.splice(layout.length - 1, 0, "Supply");
      expect(nodeKinds(pl, a)).toEqual(layout.map(n => name === "War Frontier" && pl === 2 && n === "Combat" ? "Encounter" : n));
    }
  });
  for (const name of ["Excess Budget", "Scout Talent Pool", "Scout Talent Pool+", "I Want It ALL: Prismatic", "I Want It ALL: Gold", "I Want It ALL: Silver"]) check(name, (a, b, p) => {
    const extra = name === "Excess Budget", scout = name.startsWith("Scout");
    const limit = name.endsWith("Silver") ? 1 : name.endsWith("Gold") ? 2 : 3;
    for (let round = 1; round <= 3; round++) {
      const open = (s: RunState) => node({ ...s, bench: s.bench.map(() => null), bag: [] }, 4);
      const x = open(a), y = open(b);
      const offers = x.offers.supply!;
      expect(y.offers.supply).toHaveLength(5);
      expect(offers).toHaveLength(extra || scout ? 5 : 3);
      for (const card of offers) expect(card.items ?? [card.item]).toHaveLength(extra ? 2 : 1);
      a = pickSupply(x, pack, 0);
      const copies = minus(ledger(a).copies, ledger(x).copies);
      const count = extra ? 1 : scout ? 2 : round <= limit ? 3 : 1;
      const options = scout ? offers.slice(1).map(o => [offers[0], o]) : [offers.slice(0, count)];
      expect(options.map(os => [tally(os.map(c => c.name)), tally(os.flatMap(o => o.items ?? [o.item!]))])).toContainEqual([copies, tally(a.bag)]);
      expect(pickSupply(y, pack, 0).bag).toHaveLength(1);
    }
    if (extra) return;
    // A second piece on a Supply character must also come with the bonus character.
    const two = picked(pack, plans.find(v => v.name === "Excess Budget")!, "A2-1");
    const x = node({ ...take(two, pack, p), bench: two.bench.map(() => null), bag: [] }, 4);
    expect(pickSupply(x, pack, 0).bag).toHaveLength(scout ? 4 : 6);
  });
}

function nodeGrants(pack: CwPack, check: Check) {
  const node = enter(pack);
  // Shop distributions. For the doubled cost, build a second odds table and replay
  // each draw on the neutral run. No frequency estimate or tolerance is needed.
  check("Shift Rotation", (a, b) => {
    const costs = new Set<number>();
    for (let tick = 5; tick < 45; tick++) {
      const x = node({ ...rich(a), level: 8, tick });
      const c = x.rule!.shift;
      costs.add(c);
      const odds = pack.odds.map(row => ({ ...row, odds: row.odds.map((v, i) => v * (i === c - 1 ? 2 : 1) / (1 + row.odds[c - 1])) }));
      const y = { ...rich(b), level: 8, tick: x.tick };
      expect(refresh(x, pack).shop).toEqual(refresh(y, { ...pack, odds }).shop);
    }
    expect(costs).toEqual(new Set([1, 2, 3, 4, 5]));
  });
  for (const name of ["Downward Mobility of Talent", "Market Vitality"]) check(name, (a, b) => {
    // 10% in every slot, or 2% per level past 2 for low costs only (ASSUMED).
    for (const level of [2, 8]) {
      const rate = name === "Market Vitality" ? (level - 2) * 0.02 : 0.1;
      let upgraded = 0;
      for (let tick = 0; tick < 300; tick++) {
        const roll = (s: RunState) => refresh({ ...rich(s), level, tick }, pack).shop;
        const shop = roll(a), base = roll(b);
        expect(shop.map(c => c?.name)).toEqual(base.map(c => c?.name));
        expect(base.every(c => c!.stars === 1)).toBe(true);
        // Five draws for cost, each followed by a character draw. Only
        // eligible slots then draw for an upgrade, in Store order.
        const [, draw] = step({ ...a, tick });
        expect(shop).toHaveLength(5);
        for (let i = 0; i < 10; i++) draw();
        const stars = base.map(c => {
          if (!rate || (name === "Market Vitality" && c!.cost > 2)) return 1;
          return draw() < rate ? 2 : 1;
        });
        expect(shop.map(c => c!.stars)).toEqual(stars);
        upgraded += stars.filter(star => star === 2).length;
      }
      expect(upgraded > 0).toBe(rate > 0);
    }
  });
  for (const name of ["Surplus Capital", "Surplus Capital+"]) check(name, (a, b) => {
    for (const [gold, free] of [[50, 0], [59, 0], [60, 1], [75, 2], [95, 3]]) {
      expect(node({ ...a, gold }).freeRefreshes - node({ ...b, gold }).freeRefreshes).toBe(free);
    }
  });
  for (const name of ["Cut Costs & Increase Revenue", "Deposit Returns"]) check(name, (a, b) => {
    const cash = name.startsWith("Cut");
    for (const spent of [false, true]) {
      const diff = (s: RunState) => {
        const x = spent ? refresh(rich(s), pack) : rich(s);
        const y = node(x);
        return cash ? y.gold - x.gold : y.freeRefreshes - x.freeRefreshes;
      };
      expect(diff(a) - diff(b)).toBe(spent ? 0 : cash ? 9 : 2);
    }
  });
  for (const name of ["Buy-Out", "Elite Talent Investment", "Success Experience", "Passive Income", "Empty Stock", "Empty Stock+"]) check(name, (a, b) => {
    for (const allowed of [false, true]) {
      const lead = { ...slot(pack, 4), uid: 808, items: [] };
      for (const start of [a, b]) {
        let x: RunState = { ...start, level: allowed ? 8 : 6, xp: 0, bag: allowed ? [] : ["Folding Knife"], bench: [allowed ? lead : null] };
        for (let n = 1; n <= 4; n++) {
          const y = node(x, n);
          const xp = name === "Buy-Out" ? 4 : name === "Elite Talent Investment" ? 2 : !allowed ? 0 :
            name === "Success Experience" ? (n <= 3 ? 12 : 0) : name === "Passive Income" ? 4 : 2;
          expect(expOf(y) - expOf(x)).toBe(start === a ? xp : 0);
          x = y;
        }
      }
    }
  });
  for (const name of ["Complete Chaos", "Complete Chaos +", "Personnel Changes"]) check(name, (a, b) => {
    const bench = [1, 2, 3, 4, 5, 1, 2, 3, 4].map((cost, i) => ({ ...slot(pack, cost, i >= 5 ? 1 : 0), uid: 660 + i, items: [] }));
    for (const s of [a, b]) {
      const after = node({ ...s, bench });
      bench.forEach((u, i) => {
        expect(after.bench[i]?.cost).toBe(u.cost);
        expect(after.bench[i]?.name !== u.name).toBe(s === a && (name === "Personnel Changes" ? i >= 6 : i < 6));
      });
    }
  });
  for (const name of ["Fixed Investment", "Fixed Investment+", "Re-Re-Refresh", "Print More Money", "Privileged Class", "IPC Curated", "Lifelong Learning", "Equipment Liquidation", "Equipment Liquidation+"]) check(name, (a, b) => {
    let x = a, y = b;
    for (const plane of [0, 1, 2]) {
      const before = plane ? x : b;
      if (plane) { x = node(x, 0, plane); y = node(y, 0, plane); }
      const gained = x.bag.slice(before.bag.length);
      if (name.startsWith("Fixed")) {
        const xp = name.endsWith("+") ? 6 : 4;
        expect(expOf(x) - expOf(before)).toBe(xp);
        expect(x.freeRefreshes - before.freeRefreshes).toBe(xp / 2);
      } else if (name === "Re-Re-Refresh") expect(x.freeRefreshes - before.freeRefreshes).toBe(plane + 2);
      else if (name === "Print More Money") {
        const value = [6, 8, 12][plane];
        expect(gained).toEqual([`Crystal Ore (${value} Gold Coins)`]);
        expect(openOre({ ...x, phase: "prep" }, pack, x.bag.length - 1).gold - x.gold).toBe(value);
      } else if (name === "Privileged Class") expect(gained).toEqual(plane === 1 ? ["Privilege Weapon Box"] : []);
      else if (name === "IPC Curated") {
        expect(x.gold - before.gold).toBe(3);
        expect(x.shop).toEqual(y.shop);
      } else if (name === "Lifelong Learning") {
        expect(gained).toHaveLength(1);
        expect(pack.equipment!.emblems!.some(e => e.name === gained[0])).toBe(true);
      } else if (plane) {
        expect(gained).toHaveLength(1);
        expect(pack.equipment!.basic.some(e => e.name === gained[0])).toBe(true);
      }
      const between = node(x, 3, plane);
      expect(ledger(between)).toEqual(ledger(x));
    }
  });
  for (const name of ["Special Ops Fund", "Special Ops Funds+", "Batch Recruitment", "Labor Dispatch Contract", "Final Payment", "Sturdy Relay"]) check(name, (a, b) => {
    for (const [plane, n] of [[0, 3], [0, 4], [0, 8], [2, 2], [2, 6]]) {
      const x = node({ ...a, bench: a.bench.map(() => null) }, n, plane);
      const boss = nodeKind(x) === "Boss";
      const gold = name === "Final Payment" ? (plane === 2 && n === 2 ? 30 : 0) :
        name.startsWith("Special Ops") && boss ? (name.endsWith("+") ? 11 : 7) : 0;
      expect(x.gold - a.gold).toBe(gold);
      const got = x.bench.filter(u => !!u);
      if (name === "Batch Recruitment") expect(got.map(u => u.cost)).toEqual(boss ? [4, 4, 4] : []);
      if (name === "Labor Dispatch Contract") {
        expect(got).toHaveLength(boss ? 1 : 0);
        if (boss) {
          const bond = pack.equipment!.emblems!.find(e => a.bag.includes(e.name))!.bond;
          expect(members(pack, bond)).toContain(got[0].name);
        }
      }
      if (name === "Sturdy Relay") expect(got.map(u => u.cost)).toEqual([3]);
      expect(node(b, n, plane).gold).toBe(b.gold);
    }
  });
  for (const name of ["Value Investing: Prismatic", "Value Investing: Gold"]) check(name, (a, b) => {
    const added = minus(ledger(a).copies, ledger(b).copies);
    const who = Object.keys(added)[0];
    expect(added).toEqual({ [who]: 3 });
    const x = node(a, 4), y = pickSupply(x, pack, 0);
    expect(minus(ledger(x).copies, ledger(a).copies)).toEqual({ [who]: 1 });
    expect(minus(ledger(y).copies, ledger(x).copies)).toEqual(tally([who, who, who, x.offers.supply![0].name]));
    expect(minus(ledger(skipSupply(x, pack)).copies, ledger(x).copies)).toEqual({ [who]: 1 });
  });
}

function equipmentAndCharacters(pack: CwPack, check: Check) {
  const node = enter(pack), eq = pack.equipment!;
  const basic = eq.basic.map(x => x.name), advanced = eq.advanced.map(x => x.name);
  const boots = "Anti-Grav Boots", emblem = eq.emblems![0].name;
  const on = { zone: "on", index: 0 } as const;
  for (const name of ["Equipment Liquidation", "Equipment Liquidation+"]) check(name, (a, b) => {
    for (const [item, price] of [[basic[0], 1], [boots, 3], [boots + ": Privilege", 5], [emblem, 2], ["Wealth Gem", 2], ["Staff Projector", 0]] as const) {
      for (const s of [a, b]) {
        const sale = sellItem({ ...s, bag: [item] }, pack, 0);
        expect(sale.gold - s.gold).toBe(s === a ? price : 0);
        expect(sale.bag).toEqual(s === a && price ? [] : [item]);
      }
    }
  });
  for (const name of ["Recycling Program", "Recycling Program+"]) check(name, (a, b) => {
    for (const s of [a, b]) {
      const x = party(s, pack, ["Aglaea"]);
      x.on[0]!.items = [boots, "Folding Knife"];
      expect(sell({ ...x, bag: [] }, on, pack).bag).toEqual(s === a ? ["Roller Skates", "Roller Skates", "Folding Knife"] : [boots, "Folding Knife"]);
    }
  });
  for (const grade of ["Silver", "Gold", "Prismatic"]) check("IPC Armory Update: " + grade, (a, b) => {
    for (const s of [a, b]) {
      const bag = [basic[0], boots, boots + ": Privilege", "Staff Projector"];
      const after = node({ ...s, bag }).bag;
      expect(after.length).toBe(bag.length);
      if (s === b) expect(after).toEqual(bag);
      else {
        expect(after).not.toEqual(bag);
        expect(basic).toContain(after[0]);
        expect(advanced).toContain(after[1]);
        expect(advanced.map(item => item + ": Privilege")).toContain(after[2]);
        expect(after[3]).toBe(bag[3]);
      }
    }
  });
  check("Boiler Upgrade", (a, b) => {
    for (const s of [a, b]) {
      const made = combineBag({ ...s, bag: ["Smelting Furnace", basic[0]] }, pack, 0, 1);
      expect(made.bag).toHaveLength(1);
      expect(s === a ? advanced : basic).toContain(made.bag[0]);
    }
  });
  check("Free Market", (a, b) => {
    const incoming = [basic[0], boots, emblem];
    for (const s of [a, b]) expect(addToBag({ ...s, bag: [] }, incoming).bag).toEqual(s === a ? ["Basic Weapon Box", boots, emblem] : incoming);
  });
  for (const [name, replacement] of [["Complete Disassembly", "Molecular Solvent"], ["Fortune's Favor", "Good Fortune Token"]]) check(name, (a, b) => {
    for (const s of [a, b]) {
      const bag = ["Roller Skates", "Roller Skates"];
      expect(combineBag({ ...s, bag }, pack, 0, 1).bag).toEqual([s === a ? replacement : boots]);
      const x = party(s, pack, ["Aglaea"]);
      x.on[0]!.items = [bag[0]];
      const result = equip({ ...x, bag: [bag[1]] }, pack, 0, on);
      const stored = s === a && name === "Fortune's Favor";
      expect(result.bag).toEqual(stored ? [replacement] : []);
      expect(result.on[0]!.items).toEqual(stored ? [] : [s === a ? replacement : boots]);
    }
  });
  check("Fusion Summon", (a, b) => {
    for (const s of [a, b]) for (const item of [boots, advanced[1]]) {
      const x = party(s, pack, ["Aglaea"]);
      x.on[0]!.items = [boots];
      const y = equip({ ...x, bag: [item] }, pack, 0, on);
      expect(y.on[0]!.items).toEqual(s === a && item === boots ? [boots + ": Privilege"] : [boots, item]);
    }
  });
  check("Stars To Stars", (a, b) => {
    for (const s of [a, b]) for (const stars of [1, 2] as const) {
      const bench = [771, 772].map(uid => ({ ...slot(pack, 1), uid, stars, items: [] }));
      const x = { ...rich(s), on: s.on.map(() => null), bench: [...bench, null], shop: [{ ...slot(pack, 1), stars }] };
      const bought = buy(x, pack, 0);
      expect(bought.bench[0]?.stars).toBe(stars + 1);
      expect(bought.gold - x.gold + (stars === 1 ? 1 : 3)).toBe(s === a && stars === 2 ? 5 : 0);
    }
  });
  check("Rookie Veterans", (a, b) => {
    for (const s of [a, b]) {
      const bench = [0, 1].map(i => ({ ...slot(pack, 1, i), uid: 765 + i, stars: 3 as const, items: [] }));
      const one = settle({ ...s, bench: [bench[0]] }, pack);
      expect(one.bag).toEqual(s.bag);
      const both = settle({ ...one, bench }, pack);
      expect(both.bag.slice(s.bag.length)).toEqual(s === a ? ["Perfect Projector"] : []);
      expect(settle(both, pack).bag).toEqual(both.bag);
    }
  });
  check("Full Promotion", (_, b, plan) => {
    const start = party(b, pack, ["Welt", "Aglaea"], ["Natasha"]);
    const x = take(start, pack, plan);
    expect(deployed(x).map(u => u.cost)).toEqual([2, 5, 3]);
    expect(x.bench).toEqual(start.bench);
    expect(deployed(take(start, pack, control(plan))).map(u => u.cost)).toEqual([1, 5, 2]);
  });
  check("Aha is Amused", (a, b) => {
    expect(ahaStats(a, pack)).toBeNull();
    const meet = (s: RunState) => settle(party(s, pack, ["Sparxie", "Aventurine • Waveflair"], ["Pearl", "Yao Guang"]), pack);
    const x = meet(a), y = meet(b);
    expect(x.choices![0].options).toHaveLength(3);
    expect(y.choices?.length ?? 0).toBe(0);
    const selected = pickChoice(x, pack, 1);
    expect(selected.aha!.items).toEqual(x.choices![0].options[1].split(" + "));
    expect(ahaStats(selected, pack)!.dmg - ahaStats({ ...y, aha: selected.aha }, pack)!.dmg).toBeCloseTo(0.4);
  });
}

function settlements(pack: CwPack, check: Check) {
  const node = enter(pack), fight = winBoard(pack);
  const eq = pack.equipment!, basic = eq.basic.map(x => x.name), advanced = eq.advanced.map(x => x.name);
  const on = { zone: "on", index: 0 } as const;
  for (const name of ["Easy Mode", "Difficulty Modifier"]) check(name, (a, b) => {
    for (const extraDifficulty of [0, 2, 9]) for (const kind of ["Combat", "Encounter", "Boss"] as const) {
      const cut = name === "Easy Mode" ? 3 : kind === "Combat" ? 0 : 4;
      expect(enemyLevel({ ...b, extraDifficulty }, pack, kind) - enemyLevel({ ...a, extraDifficulty }, pack, kind)).toBe(Math.min(cut, extraDifficulty));
    }
  });
  check('"Get Out of Battle Free" Card', (a, b) => {
    expect(node(b, 3).node).toBe(3);
    const first = node(a, 3), second = node(first, 5);
    expect([first.node, second.node, node(second, 3, 1).node]).toEqual([4, 6, 3]);
  });

  const losing = (s: RunState) => battle({ ...party(s, pack, ["Welt"]), level: 6, plane: 2, node: 6, streak: 4 }, pack);
  for (const name of ["Obstinate", "Cost of Expansion", "Resolution: Planet of Entertainment"]) check(name, (a, b) => {
    const lost = losing(a), base = losing(b);
    expect(lost.last!.won).toBe(false);
    expect(lost.streak).toBe(name === "Obstinate" ? 4 : 0);
    expect(base.streak).toBe(0);
    expect(lost.last!.hpLost).toBe(name === "Obstinate" ? base.last!.hpLost + 5 : base.last!.hpLost * 2);
    if (name === "Cost of Expansion") expect(teamSize(a) - teamSize(b)).toBe(2);
    if (name.startsWith("Resolution")) for (const gold of [179, 180]) {
      const y = fight({ ...a, gold: gold - 60 });
      for (const pl of [0, 1, 2]) expect(nodeKinds(pl, y)).toEqual(nodeKinds(pl, b).map((k, i) => gold === 180 && (pl > 0 || i > 3) && k !== "Boss" ? "Reward" : k));
    }
  });
  check("Ace in the Hole", (a, b) => {
    const x = losing({ ...a, hp: 1 }), y = losing({ ...b, hp: 1 });
    expect([x.hp, y.hp, expOf(x) - expOf(y), x.gold - y.gold]).toEqual([40, 0, 30, 80]);
    expect(losing({ ...x, hp: 1 }).hp).toBe(0);
  });
  for (const name of ["Restore Vitality", "Interastral Peace Insurance", "Struggle Protocol", "Cost Control", "Surplus Value"]) check(name, (a, b, plan) => {
    if (name === "Interastral Peace Insurance") expect(take({ ...b, hp: maxHpOf(b) - 27 }, pack, plan).gold - b.gold).toBe(27);
    for (const [n, plane] of [[3, 0], [8, 0], [6, 2]]) {
      const play = (s: RunState) => fight({ ...s, hp: 40, gold: 5 }, n, plane);
      const x = play(a), base = play(b);
      expect(x.last!.won).toBe(true);
      const av = base.last!.combat!.avLeft!;
      const heal = name === "Struggle Protocol" && n !== 3 ? 50 : name === "Restore Vitality" && plane === 2 ? 40 :
        name === "Interastral Peace Insurance" ? 10 : name === "Cost Control" ? Math.min(8, Math.floor(av / 10)) : 0;
      expect(x.hp - base.hp).toBe(heal);
      expect(x.gold - base.gold).toBe(name === "Surplus Value" ? Math.min(4, Math.floor(av / 30)) : 0);
    }
  });
  // Settle a win, a loss and a repeated victory where relevant. The delta
  // includes the actual transfer, not just the payment's description.
  check("The Sunken Arena", (a, b) => {
    const four = fight({ ...a, streak: 3 }), five = fight(four), six = fight(five);
    expect([four, five, six, fight({ ...b, streak: 4 })].map(s => s.bag.filter(i => i === "Wealth Gem").length)).toEqual([0, 1, 1, 0]);
  });
  check("Top 500", (a, b) => {
    const weak = party(a, pack, ["Welt"]);
    expect(teamPower(weak, pack).per[0].offense).toBeLessThan(500);
    expect(battle(weak, pack).last!.payments!.some(p => p.source === "Top 500")).toBe(false);
    expect(teamPower(staffed(a, pack), pack).per.some(u => u.offense >= 500)).toBe(true);
    const first = fight(a);
    expect(first.gold - fight(b).gold).toBe(30);
    expect(fight(first).last!.payments!.some(p => p.source === "Top 500")).toBe(false);
  });
  check("Network Ascension", (a, b) => {
    const count = teamPower(staffed(a, pack, []), pack).bonds.filter(x => ["School", "Faction"].includes(x.bond.category)).length;
    expect(count).toBe(3);
    const first = fight(a), second = fight(first), third = fight(second);
    const y = fight(b), z = fight(y);
    expect([first.gold - y.gold, second.gold - z.gold, third.gold - fight(z).gold]).toEqual([4, 10, 10]);
    expect(basic).toContain(first.bag.at(-1));
    expect(second.bag.at(-1)).toBe("Blue Crystal Ore");
    expect(third.bag).toEqual(second.bag);
  });
  for (const name of ["Fortune Puppy", "Cleared With No DMG Taken"]) check(name, (a, b) => {
    const x = fight(a);
    expect(x.last!.combat!.falls).toBe(0);
    expect(x.gold - fight(b).gold).toBe(1);
    expect(losing(a).last!.payments!.some(p => p.source === name)).toBe(false);
    if (name === "Fortune Puppy") {
      const bench = a.bench.map(u => u?.name === "Peppy" ? null : u);
      expect(fight({ ...a, bench }).gold).toBe(fight(b).gold);
    }
  });
  check("Peppy's Cameo", (a, b) => {
    const pet = (s: RunState) => units(s).find(u => u.name === "Peppy");
    expect(pet(b)).toBeUndefined();
    expect(pet(a)?.items).toEqual([]);
    const won = fight(a);
    const item = pet(won)!.items[0];
    expect(advanced).toContain(item);
    const four = times(4, won, s => node(s)), five = node(four);
    expect(pet(four)?.items).toEqual([item]);
    expect(pet(five)).toBeUndefined();
    expect(five.bag.slice(four.bag.length)).toEqual([item]);
  });
  check("Lifetime Employment", (a, b) => {
    for (const s of [a, b]) {
      const before = staffed(s, pack, []);
      expect(sell(before, on, pack).on[0]).toBeNull();
      const after: RunState = { ...fight(s), phase: "prep" };
      expect(!!sell(after, on, pack).on[0]).toBe(s === a);
      expect(!!moveUnit(after, on, { zone: "bench", index: 8 }).on[0]).toBe(s === a);
    }
  });
  for (const name of ["Guns Ready", "Guns Ready+", "Extraction Shooter", "Weapon Wholesaler"]) check(name, (a, b) => {
    const start = staffed(a, pack, []);
    const normal = fight(a), boss = fight(a, 8), base = fight(b, 8);
    expect(normal.bag).toEqual(a.bag);
    const items = boss.bag.slice(a.bag.length);
    if (name === "Extraction Shooter") {
      expect(node(a).freeRefreshes - node(b).freeRefreshes).toBe(1);
      const value = units(start).reduce((n, u) => n + u.cost * COPIES[u.stars], 0);
      expect(boss.gold - base.gold).toBe(value);
      expect(fight(boss, 6, 1).last!.payments!.some(p => p.source === name)).toBe(false);
    } else if (name === "Weapon Wholesaler") {
      expect(tally(items)).toEqual(tally(basic));
      expect(fight(boss, 6, 1).bag).toEqual(boss.bag);
    } else {
      expect(items).toHaveLength(1);
      expect(basic).toContain(items[0]);
      expect(base.bag).toEqual(b.bag);
    }
  });
  check("Newbie Reporting In", (a, b) => {
    const grant = (s: RunState) => {
      const x = staffed(s, pack, []);
      return minus(ledger(battle({ ...x, node: 3, phase: "prep" }, pack)).costs, ledger(x).costs);
    };
    expect([{ 1: 1 }, { 2: 1 }]).toContainEqual(grant(a));
    expect(grant(b)).toEqual({});
  });
  for (const name of ["Heroic Entrance", "Gift of Destiny"]) check(name, (a, b) => {
    // The environment enters node 1 on selection. A victory counts as another entry.
    const box = name === "Gift of Destiny";
    const win = fight(a), baseline = fight(b);
    const gained = (s: RunState) => box ? Number(s.bag.includes("Privilege Weapon Box")) : (ledger(s).costs["5"] ?? 0) - (ledger(baseline).costs["5"] ?? 0);
    const before = times((box ? 12 : 19) - 3, win, s => node(s));
    const due = node(before);
    expect([gained(before), gained(due), gained(node(due))]).toEqual([0, box ? 1 : 3, box ? 1 : 3]);
  });
  for (const [name, multiplier] of [["Economic Overheat", 1.5], ["Economic Hyperheat", 2]] as const) check(name, (a, b) => {
    const x = fight(a, 0), y = fight(b, 0);
    expect(x.bag.length - a.bag.length).toBe(2 * multiplier);
    expect(x.last!.gold.drops).toBe(y.last!.gold.drops * multiplier);
    expect(fight(a).last!.gold.drops).toBe(0);
  });
  for (const name of ["Prismatic Ore", "Prismatic Ore+"]) check(name, (a, b) => {
    const x = fight(a), next = fight(x, 7), normal = fight(fight(b), 7);
    expect(x.bag).toEqual(a.bag);
    expect(minus(ledger(next).bag, ledger(normal).bag)).toEqual({ "Prismatic Crystal Ore": 1 });
    expect(fight(next, 0).bag.length - next.bag.length).toBe(2);
  });
  for (const name of ["Bursting Ore: Prismatic", "Bursting Ore: Gold", "Cracked Quartz: Silver"]) check(name, (a, b, p) => {
    const chance = num(p, /(\d+)% chance/) / 100;
    expect(a.oreOnKill).toBe(chance);
    expect(b.oreOnKill).toBeUndefined();
    const rolls = new Set<boolean>();
    for (let tick = 1; tick <= 12; tick++) {
      const x = fight({ ...a, tick });
      const events = x.last!.timeline!.events, drops = x.last!.payments!.filter(d => d.source === "Kill");
      for (const e of events.filter(e => e.kind === "kill")) rolls.add(drops.some(d => d.event === e.seq));
      expect(x.bag.slice(a.bag.length)).toEqual(drops.flatMap(d => d.items!));
      for (const d of drops) {
        expect(events.find(e => e.seq === d.event)?.kind).toBe("kill");
        expect(d.items).toEqual([expect.stringMatching(/Crystal Ore$/)]);
      }
    }
    expect(rolls.size).toBe(2);
  });
  check("Gold Miner", (a, b) => {
    const echoes = new Set<string>();
    for (let tick = 1; tick < 160; tick++) {
      const open = (s: RunState) => openOre({ ...s, tick, bag: ["Gold Crystal Ore"] }, pack, 0);
      const diff = minus(ledger(open(a)).bag, ledger(open(b)).bag);
      expect([{}, { "Blue Crystal Ore": 1 }, { "Prismatic Crystal Ore": 1 }]).toContainEqual(diff);
      echoes.add(Object.keys(diff)[0] ?? "none");
    }
    expect(echoes.size).toBe(3);
  });
}

function combatBonuses(pack: CwPack, check: Check) {
  const node = enter(pack), eq = pack.equipment!, emblem = eq.emblems![0].name;
  for (const name of ["Combat Power Level Up", "Combat Power Surge"]) check(name, (a, b) => {
    const newcomer = units(a).find(u => !units(b).some(old => old.uid === u.uid))!;
    expect([newcomer.stars, newcomer.cost]).toEqual([2, name.endsWith("Surge") ? 2 : 1]);
    const make = (s: RunState) => {
      const x = party(s, pack, ["Welt"]);
      x.bench = x.bench.map(() => null);
      x.on[1] = newcomer;
      return x;
    };
    let x = make(a), y = make(b);
    for (const count of [1, 2, 3]) {
      const strength = (s: RunState) => buildFight(s, pack, teamPower(s, pack), "Combat", () => 0.5).input.allies.slice(0, 2).map(u => u.initial!.strength);
      const mine = strength(x), base = strength(y);
      expect(mine[0]).toBe(base[0]);
      expect(mine[1] - base[1]).toBeCloseTo(count * 0.02, 8);
      x = node(x); y = node(y);
    }
  });
  check("Diamonds Are Eternal", (a, b) => {
    const compare = (s: RunState) => {
      const x = party(s, pack, ["Welt"]);
      x.on[0]!.items = [emblem, "Folding Knife"];
      const y = node(x);
      y.on[0] = { ...y.on[0]!, items: [] };
      return teamPower(node(y), pack).per[0].stats.dmg;
    };
    expect(eq.emblems![0].recipe).toContain("Red Gem");
    expect(compare(a) - compare(b)).toBeCloseTo(0.03);
  });
  // One small board makes per-fighter eligibility explicit. Its active Bonds
  // are AoE ATK, Combo, Astropolis (shared) and Black Market Manager (unique).
  const four = (s: RunState) => party(s, pack, ["Welt", "Aglaea"], ["Jade", "Bailu"]);
  const input = (s: RunState) => buildFight(s, pack, teamPower(s, pack), nodeKind(s), () => 0.5).input;
  type Change = Partial<Record<"str" | "hp" | "mit" | "spd" | "energy" | "dmg" | "lucky" | "luckyDmg" | "dealt", number>>;
  const changes = (a: RunState, b: RunState, want: (i: number) => Change) => {
    const mine = input(a), base = input(b);
    const team = teamPower(a, pack).per, old = teamPower(b, pack).per;
    expect(team.length).toBeGreaterThan(0);
    expect(team.map(u => u.name)).toEqual(old.map(u => u.name));
    team.forEach((unit, i) => {
      const x = mine.allies[i], y = base.allies[i], expected = want(i);
      const check = (k: keyof Change, got: number) => expect(got, unit.name + " " + k).toBeCloseTo(expected[k] ?? 0, 8);
      check("str", x.initial!.strength - y.initial!.strength);
      check("hp", (x.maxHp - y.maxHp) / (800 + x.cost * 200));
      check("dmg", x.initial!.dmg - y.initial!.dmg);
      check("energy", (x.energy ?? 0) - (y.energy ?? 0));
      check("mit", x.mit - y.mit);
      check("spd", x.spd - y.spd);
      check("lucky", x.lucky - y.lucky);
      check("luckyDmg", x.luckyDmg - y.luckyDmg);
      check("dealt", unit.stats.dealt - old[i].stats.dealt);
    });
  };
  for (const [name, amount] of Object.entries({
    "Perfect Start": { str: 0.40 / 2 }, "Positive Energy": { energy: 0.2 * 120 },
    "Power of Bonds": { dmg: 3 * 0.05, mit: 3 * 0.03 }, "Team Strength: Silver": { str: 3 * 0.03 },
    "Team Power: Gold": { str: 4 * 0.06, hp: 4 * 0.04 },
    // 150 AV, one additional holder every 20 AV. Missing shares are 3/4, 2/4, 1/4 for 20 AV each.
    "Faster, Luckier": { spd: 0.08 * 0.8, lucky: 0.12 * 0.8 },
    "Lucky Dodge EX": { lucky: 0.25, mit: 0.30 * ((0.05 + 0.20 + 0.07 + 0.20) / 4 + 0.25) },
  })) check(name, (a, b) => changes(four(a), four(b), () => amount));
  for (const name of ["Tactical Eyepiece", "Tactical Eyepiece+", "Tactical Eyepiece++"]) check(name, (a, b) => {
    changes(four(a), four(b), () => ({ energy: 30 }));
    changes({ ...four(a), node: 8 }, { ...four(b), node: 8 }, () => ({ energy: 45 }));
  });
  for (const [name, own, others] of [
    ["Role Model: Silver", 0.25, 0], ["Role Model: Gold", 0.40, 0.10], ["Role Model: Prismatic", 0.70, 0],
  ] as const) check(name, (a, b) => {
    // Jade leads this board before combat. Prismatic echoes use the ASSUMED
    // average half-total, 2.5 attacks by each of three other fighters.
    const base = teamPower(four(b), pack).per;
    expect(base[2].offense).toBe(Math.max(...base.map(u => u.offense)));
    changes(four(a), four(b), i => ({ str: i === 2 ? own : others,
      dealt: i === 2 && own === 0.70 ? 0.01 * 0.5 * 2.5 * 3 : 0 }));
  });
  check("Tongue Twister", (a, b) => {
    // Leftmost 100 and 200 × 1.08 before the exchange, sharing 30% in each direction.
    changes(four(a), four(b), i => ({ str: i === 0 ? 0.30 * 216 / 100 : i === 2 ? 0.30 * 100 / 216 : 0 }));
  });
  check("Lone Wolf", (a, b) => {
    changes(four(a), four(b), () => ({}));
    changes(party(a, pack, ["Welt"]), party(b, pack, ["Welt"]), () => ({ str: 1.2, mit: 0.36 }));
  });
  check("Eidolon Ascension", (a, b) => changes(four(a), four(b), i => ({ str: i < 2 ? 0.10 : 0 })));
  check("Hit Where It Hurts: Gold", (a, b) => changes(four(a), four(b), i => ({
    lucky: 0.1, dmg: 0.30 * 0.5 * ([0.05, 0.20, 0.07, 0.20][i] + 0.10),
  })));
  for (const name of ["Lucky One", "Overflowing Luck"]) check(name, (a, b) => {
    const high = (s: RunState) => {
      const x = party(s, pack, ["Aglaea", "Welt"]);
      x.on[0]!.items = Array(3).fill("Golden Trash Bag");
      return x;
    };
    const extra = name === "Lucky One" ? 0.25 : 0.12;
    changes(high(a), high(b), i => ({ lucky: extra, luckyDmg: i ? 0 : extra === 0.25 ? 0.6 : (0.05 + 3 * 0.30 + extra - 1) * 3 }));
  });
  for (const name of ["In Threes and Fives", "Logistics Overdrive", "Fan Club", "Savage Growth"]) check(name, (a, b) => {
    for (const n of [2, 3, 4, 5]) {
      const form = (s: RunState) => party(s, pack, ["Welt", "Aglaea", "Acheron"], ["Jade", "Bailu", "Natasha", "Yao Guang", "Cipher"].slice(0, n));
      changes(form(a), form(b), i => {
        switch (name) {
          case "In Threes and Fives": return n >= 5 ? { str: 0.65, spd: 0.30 } : n >= 3 ? { str: 0.15, spd: 0.05 } : {};
          case "Fan Club": return { spd: n >= 4 ? 0.15 : 0 };
          case "Logistics Overdrive": return { str: i >= 3 ? n * 0.12 : 0 };
          default: return { str: i < 3 ? 2 / 3 : 2 / n };
        }
      });
    }
  });
  for (const name of ["Faster-Than-Light Promotion", "Star Shifting"]) check(name, (a, b) => {
    const x = four(a);
    expect(teamPower(four(b), pack).per.map(u => u.combatStar)).toEqual([1, 1, 1, 1]);
    expect(teamPower(x, pack).per.map(u => u.combatStar)).toEqual([name === "Star Shifting" ? 3 : 4, 1, 1, 1]);
    expect(battle(x, pack).on[0]!.stars).toBe(1);
    expect(teamPower(x, pack).per[0].stats.str - teamPower(four(b), pack).per[0].stats.str).toBeCloseTo(name === "Star Shifting" ? 0 : 0.05);
  });
  for (const name of ["Triple Threes", "Middle Class", "Grassroots Contribution", "Talent Reserve", "OOTD: Gold", "Star Rating Suppression"]) check(name, (a, b) => {
    for (const stars of [1, 2, 3] as const) {
      const form = (s: RunState) => {
        const x = party(s, pack, ["Welt", "Feixiao", "Aglaea"]);
        x.on[0]!.stars = stars; x.on[1]!.stars = stars;
        x.on[1]!.items = ["Folding Knife", "Folding Knife", "Peace Pistol"];
        return x;
      };
      changes(form(a), form(b), i => {
        const k = (i < 2 && stars === 3 ? 1 : 0) + (i === 1 ? 2 : 0);
        switch (name) {
          case "Triple Threes": return { spd: k * 0.10, str: k * 0.25 };
          case "Middle Class": return stars === 2 ? { mit: 0.10, str: 0.30 } : {};
          case "Grassroots Contribution": return stars === 3 ? { spd: 0.18, mit: 0.12 } : { spd: 0.06, mit: 0.04 };
          case "Talent Reserve": return stars === 3 ? { spd: 0.0044, dmg: 0.0088 } : stars === 2 ? { spd: 0.0011, dmg: 0.0022 } : {};
          case "OOTD: Gold": return { hp: 0.06, str: 0.12 };
          default: return { spd: 0.10, dealt: i < 2 && stars >= 2 ? 0.20 : 0 };
        }
      });
    }
  });
  for (const name of ["Supply Chain: Prismatic", "Supply Chain Creation: Gold", "Lifetime Employment", "Evolutionary Algorithm"]) check(name, (a, b) => {
    for (const n of [0, 1, 2]) {
      const want = name === "Evolutionary Algorithm" ? { str: 0.0004 * (n + 1), mit: 0.0002 * (n + 1) } :
        name === "Lifetime Employment" ? { str: 0.05 * n, hp: 0.05 * n } :
        name === "Supply Chain: Prismatic" ? { str: 0.15 + 0.04 * n } : { spd: 0.10 + 0.01 * n };
      changes(four(a), four(b), () => want);
      a = node(a); b = node(b);
    }
  });
  check("Complete Disassembly", (a, b) => {
    const form = (s: RunState) => { const x = four(s); x.on[1]!.items = ["Molecular Solvent"]; return x; };
    changes(form(a), form(b), i => ({ mit: 0.04, dealt: i === 1 ? 0.20 : 0 }));
  });
  check("Trauma Team", (a, b) => {
    expect(input(four(a)).reviveCost).toBe(Math.max(0, input(four(b)).reviveCost! - 20));
  });
  for (const name of ["Precise Demolition", "Liquidate", "Sucker Punch", "Volley of Arrows"]) check(name, (a, b) => {
    for (const n of [3, 8]) {
      const form = (s: RunState) => input({ ...four(s), node: n });
      const x = form(a), base = form(b);
      const ratio = name === "Precise Demolition" ? n === 8 ? 0.50 : 0.80 :
        name === "Liquidate" ? 0.84 : name === "Sucker Punch" ? 1 - (n === 8 ? 1 : 2) * 10 * 0.002 :
        1 - (4 + 8) * 16 * 0.002;
      expect(x.enemies.length).toBeGreaterThan(0);
      x.enemies.forEach((foe, i) => expect(foe.hp / base.enemies[i].hp).toBeCloseTo(ratio, 6));
      if (name === "Sucker Punch") changes({ ...four(a), node: n }, { ...four(b), node: n }, () => ({ dmg: 0.30 / 4 }));
    }
  });
  for (const name of ["Early Push", "Delayed Returns"]) check(name, (a, b) => {
    // Jade goes before 60 AV, Welt after. Jade acts before the first enemy
    // in both runs, so her random damage roll stays paired under advance.
    for (const jade of [true, false]) {
      const hit = (s: RunState) => {
        const x = party(s, pack, jade ? [] : ["Welt"], jade ? ["Jade"] : []);
        const events = battle({ ...x, plane: 2, node: 6 }, pack).last!.timeline!.events;
        return events.find(e => e.kind === "hit" && e.from === "a0")!;
      };
      const mine = hit(a), base = hit(b);
      expect(mine.to).toBe("e0");
      expect(base.t < 60).toBe(jade);
      if (name === "Early Push") {
        expect(mine.t).toBeCloseTo(base.t * 0.6);
        if (jade) expect(mine.amount).toBeCloseTo(base.amount! * (1 + (60 - mine.t) / 108));
      } else {
        expect(mine.t).toBe(base.t);
        expect(mine.amount).toBeCloseTo(base.amount! * (jade ? 1 : 1 + 0.40 / (1 + 0.40 / 4)));
      }
    }
  });
  check("Strength in Numbers", (a, b) => {
    // Deliberately oversized identical lines isolate the 8/9 boundary. The
    // summons suite separately crosses it with a memosprite arriving mid-fight.
    for (const count of [8, 9]) {
      const hit = (s: RunState) => {
        const x = party({ ...s, on: Array(count).fill(null) }, pack, Array(count).fill("Welt"));
        const events = battle({ ...x, plane: 2, node: 6 }, pack).last!.timeline!.events;
        const active = events.filter(e => e.text?.includes("Strength in Numbers"));
        expect(active.map(e => e.t)).toEqual(s === a && count === 9 ? [0] : []);
        return events.find(e => e.kind === "hit" && e.from?.startsWith("a"))!;
      };
      const x = hit(a), y = hit(b);
      expect(x).toMatchObject({ from: y.from, to: "e0", t: y.t });
      expect(x.amount).toBeCloseTo(y.amount! * (count === 9 ? 1.40 : 1.15), 8);
    }
  });
}

function otherGrants(pack: CwPack, check: Check) {
  const node = enter(pack), fight = winBoard(pack);
  check("Hiring Spree", (_, b, p) => {
    for (const gold of [3, 4, 11, 40, 48]) {
      const start = { ...b, gold };
      const x = take(start, pack, p), y = take(start, pack, control(p));
      const n = Math.min(10, Math.floor(gold / 4));
      expect(x.gold - y.gold).toBe(10 - n * 4);
      expect(minus(ledger(x).costs, ledger(y).costs)).toEqual(n ? { 4: n } : {});
      expect(minus(ledger(x).bag, ledger(y).bag)).toEqual({ "Perfect Projector": 1 });
    }
  });
  for (const name of ["Inequivalent Exchange", "Hyperinflation"]) check(name, (_, b, p) => {
    const start = { ...b, hp: 63, gold: 48 };
    let x = take(start, pack, p);
    expect(ledger(take(start, pack, control(p)))).toEqual(ledger(start));
    if (name === "Inequivalent Exchange") expect([x.hp, x.gold]).toEqual([48, 63]);
    else {
      for (let i = 0; i <= 6; i++) {
        expect(x.gold).toBe(i < 5 ? 0 : 118);
        x = node(x);
      }
    }
  });
  for (const [name, cap] of [["Interest Rate Increase", 10], ["Buy-Out", 0], ["Cut Costs & Increase Revenue", 9]] as const) check(name, (a, b) => {
    expect(fight(rich(a)).last!.gold.interest).toBe(cap);
    expect(fight(rich(b)).last!.gold.interest).toBe(5);
  });
  check("Blue Ocean", (a, b) => {
    expect(a.environment!.name).not.toBe(b.environment!.name);
    expect(a.environment!.name).not.toBe("Blue Ocean");
    expect(pack.environments!.map(e => e.name)).toContain(a.environment!.name);
    expect(a.gold - b.gold).toBe(6);
  });
  check("Diode", (a, b) => {
    // The app already offers only easy/hard Encounters. There is no
    // additional restriction beyond the existing two choices.
    for (const variant of ["easy", "hard"] as const) {
      const encounter = (s: RunState) => battle({ ...staffed(s, pack), phase: "prep", node: 6, encounter: variant }, pack);
      expect(encounter(a).last!.gold.drops).toBe(variant === "easy" ? 2 : 5);
      expect(encounter(a).last!.gold.drops).toBe(encounter(b).last!.gold.drops);
    }
  });
}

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
