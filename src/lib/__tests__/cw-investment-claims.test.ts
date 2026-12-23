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
 * 5. Fights. The plans whose whole wording is a stat for the squad ("The ally squad gains N% …") are held to the fight
 *    a run assembles: every fighter is given the stated amount, and none without the plan.
 *
 * What this does not do: it does not work out the amount of every standing rule (a rule that changes shops, offers or
 * a fight's course is shown to act, at the moment it first acts, and not held to a number here). The tests of each
 * such rule are in currencywars-run.test.ts and the settlement oracle; the stage document lists which is which.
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
  if (plan.kind === "environment") return chooseEnvironment({ ...start, offers: { ...start.offers, environments: [{ name: plan.name, effect: plan.effect }] } }, pack, 0);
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
 * What a plan gives at once, read from its sentences. A sentence counts when it opens with a verb of giving and every
 * part of it is one of the forms below; any other sentence is left unread, and the ledgers it speaks of are then
 * `open`: nothing exact is expected of them.
 */
interface Reading {
  gold: number; exp: number; free: number; cap?: number; named: Record<string, number>; basics: number; emblems: number; ofCost: Record<string, number>;
  /** "After N Node(s), obtains…": the same forms, due N nodes after the pick. */
  later: { nodes: number; named: Record<string, number> }[];
  open: Set<"gold" | "exp" | "free" | "bag" | "units">;
  read: number; sentences: number;
}
const GIVES = /^(?:Immediately )?(?:Obtains?|Gains?|Gets?|Receives?|Starts? with) (.+?)\.?$/;
const LATER = /^After (?:entering )?(\d+) (?:new )?Node\(s\), (?:obtains?|gains?) (.+?)\.?$/;
/** Words that make a grant depend on something: such a sentence is not a plain grant. */
const DEPENDS = /\b(?:when|whenever|each|every|per|if|next|until|during|chance|after|before|while|for each|at the|instead|can|will|then)\b/i;
function parts(list: string): string[] { return list.split(/,\s*(?:and\s+)?|\s+and\s+/).map((p) => p.trim()).filter(Boolean); }
function reading(effect: string): Reading {
  const r: Reading = { gold: 0, exp: 0, free: 0, named: {}, basics: 0, emblems: 0, ofCost: {}, later: [], open: new Set(), read: 0, sentences: 0 };
  // A page closes a quoted name inside the sentence's full stop or comma: "Red Gem." and "Emblem," are those names.
  const text = effect.replace(/"([^"]*?)([,.])"/g, "\"$1\"$2");
  for (const sentence of text.split(/(?<=[.!])\s+/).map((s) => s.trim()).filter(Boolean)) {
    r.sentences++;
    const take = (list: string, into: Pick<Reading, "named">, plain: boolean): boolean => {
      const got: (() => void)[] = [];
      for (const part of parts(list)) {
        let m: RegExpExecArray | null;
        if ((m = /^(\d+) Gold Coin(?:\(s\)|s)?$/.exec(part)) && plain) got.push(() => { r.gold += Number(m![1]); });
        else if ((m = /^(\d+) EXP$/.exec(part)) && plain) got.push(() => { r.exp += Number(m![1]); });
        else if ((m = /^the interest cap increases to (\d+)$/.exec(part)) && plain) got.push(() => { r.cap = Number(m![1]); });
        else if ((m = /^(\d+) free (?:reset|refresh)\(?(?:es|s)?\)?$/.exec(part)) && plain) got.push(() => { r.free += Number(m![1]); });
        else if ((m = /^(?:(\d+)|an?) "([^"]+)"$/.exec(part))) got.push(() => { into.named[m![2]] = (into.named[m![2]] ?? 0) + Number(m![1] ?? 1); });
        else if ((m = /^(\d+) (?:piece\(s\) of )?random basic equipment$/.exec(part)) && plain) got.push(() => { r.basics += Number(m![1]); });
        else if ((m = /^(\d+) random Emblem\(s\)$/.exec(part)) && plain) got.push(() => { r.emblems += Number(m![1]); });
        else if ((m = /^(\d+) random (\d)-cost character\(s\)$/.exec(part)) && plain) got.push(() => { r.ofCost[m![2]] = (r.ofCost[m![2]] ?? 0) + Number(m![1]); });
        else return false;
      }
      got.forEach((g) => g());
      return got.length > 0;
    };
    const now = GIVES.exec(sentence), then = LATER.exec(sentence);
    if (now && !DEPENDS.test(now[1]) && take(now[1], r, true)) { r.read++; continue; }
    if (then && !DEPENDS.test(then[2])) { const due = { nodes: Number(then[1]), named: {} as Record<string, number> }; if (take(then[2], due, false)) { r.later.push(due); r.read++; continue; } }
    const cap = /^Your maximum Interest is increased to (\d+) Gold Coins\.?$/.exec(sentence);
    if (cap) { r.cap = Number(cap[1]); r.read++; continue; }
    // Another plan drawn at random gives whatever that plan gives.
    if (/investment environment|Investment Strateg/i.test(sentence)) for (const k of ["gold", "exp", "free", "bag", "units"] as const) r.open.add(k);
    // Not read here: whatever the sentence speaks of is left open.
    if (/Gold|interest|sell|sold|price|value/i.test(sentence)) r.open.add("gold");
    if (/EXP|level/i.test(sentence)) r.open.add("exp");
    if (/refresh|reset/i.test(sentence)) r.open.add("free");
    if (/equipment|Emblem|Box|Ore|Gem|Projector|Token|item|"|weapon|Furnace|Wrench|Dice|Card|Contract|suppl|Peppy/i.test(sentence)) r.open.add("bag");
    if (/character|star|cost|"|Peppy|member|Contract|team|Protagonist/i.test(sentence)) r.open.add("units");
  }
  return r;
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
    it("the control changes nothing, and a plan gives at once exactly what its sentences say", () => {
      const wrong: string[] = [];
      let exact = 0, held = 0;
      for (const plan of plans) {
        const before = ledger(picked(controlPackOf(pack, plan), control(plan))), after = ledger(picked(pack, plan));
        const r = reading(plan.effect);
        for (const [name, k] of Object.entries(r.named)) {
          // The wiki's rule, restated: a Disassembly Wrench obtained while a Precision Disassembly Wrench is held is 1 Gold Coin instead.
          if (name === "Disassembly Wrench" && before.bag["Precision Disassembly Wrench"]) { r.gold += k; delete r.named[name]; }
          // ASSUMED by the simulator and said in the plan's label: an Emblem Codex is opened at once into a random Emblem (the player would choose).
          if (name === "Emblem Codex") { r.emblems += k; delete r.named[name]; }
        }
        // The owner's house rule, said in the plan's label and in the gaps document: an Owlbert gives 999 Gold Coins, the wiki giving no amount.
        if (plan.name in HOUSE_RULES) { r.gold += HOUSE_RULES[plan.name]; r.open.delete("gold"); expect(effectCoverage(pack0, plan.name, plan.effect).applied.join(" "), plan.name).toMatch(/house rule: the wiki gives no amount/); }
        const bag = minus(after.bag, before.bag), copies = minus(after.copies, before.copies), costs = minus(after.costs, before.costs);
        const say = (what: string, got: unknown, want: unknown) => { if (JSON.stringify(got) !== JSON.stringify(want)) wrong.push(`${key(plan)}: ${what} ${JSON.stringify(got)}, the wording gives ${JSON.stringify(want)}`); else held++; };
        if (!r.open.has("gold")) say("Gold", after.gold - before.gold, r.gold);
        if (!r.open.has("exp")) say("EXP", after.exp - before.exp, r.exp);
        if (!r.open.has("free")) say("free refreshes", after.free - before.free, r.free);
        // The interest cap is the stated one, or the control's.
        if (!r.open.has("gold")) say("interest cap", after.cap, r.cap ?? before.cap);
        // A named thing is a character of the roster (a one-star copy) or something in the bag.
        const isUnit = (name: string) => pack.characters.some((c) => c.name === name);
        const namedUnits = Object.fromEntries(Object.entries(r.named).filter(([n]) => isUnit(n))), namedItems = Object.fromEntries(Object.entries(r.named).filter(([n]) => !isUnit(n)));
        if (!r.open.has("units")) {
          // Named characters by name; "N random C-cost character(s)" by cost; nobody else.
          const named = Object.fromEntries(Object.entries(copies).filter(([n]) => n in namedUnits));
          say("named characters", named, namedUnits);
          const others = { ...costs };
          for (const [n, k] of Object.entries(namedUnits)) { const c = String(pack.characters.find((x) => x.name === n)!.cost); others[c] = (others[c] ?? 0) - k; if (!others[c]) delete others[c]; }
          say("characters of a cost", others, r.ofCost);
        }
        if (!r.open.has("bag")) {
          const named = Object.fromEntries(Object.entries(bag).filter(([n]) => n in namedItems));
          say("named items", named, namedItems);
          // Whatever else arrives is the random basic equipment and the Emblems the wording counts.
          const rest = Object.entries(bag).filter(([n]) => !(n in namedItems));
          const emblems = total(Object.fromEntries(rest.filter(([n]) => /Emblem$/.test(n)))), basics = total(Object.fromEntries(rest.filter(([n]) => !/Emblem$/.test(n))));
          say("random Emblems", emblems, r.emblems);
          say("random basic equipment", basics, r.basics);
        }
        if (r.read === r.sentences && !r.open.size) exact++;
      }
      REPORT.push(`${label}: ${plans.length} plans; ${exact} whose every sentence is read here as a grant; ${held} ledger checks held`);
      expect(wrong).toEqual([]);
      // The control against the bare run: nothing is given by picking a plan as such.
      for (const kind of ["environment", "strategy"] as const) {
        const as = (rarity: Card["rarity"]): Plan => ({ kind, name: CONTROL, effect: "", rarity, card: { ...(pack.strategies ?? [])[0], rarity } });
        const none = ledger(picked(pack, as("Silver"))), other = ledger(picked(pack, as(kind === "strategy" ? "Gold" : "Silver")));
        expect(none).toEqual(other);
      }
    }, 600_000);

    it("7 more Gold Coins on the page are 7 more Gold in the run, and nothing else", () => {
      let n = 0;
      for (const plan of plans) {
        const r = reading(plan.effect);
        const said = /(\d+) Gold Coin/.exec(plan.effect);
        if (!r.gold || r.open.has("gold") || !said) continue;
        const more = { ...plan, effect: plan.effect.replace(said[0], `${Number(said[1]) + 7} Gold Coin`) };
        const a = ledger(picked(pack, plan)), b = ledger(picked(pack, more));
        expect({ ...b, gold: b.gold - 7 }, key(plan)).toEqual(a);
        n++;
      }
      REPORT.push(`${label}: ${n} plans held to the amount control`);
      if (label === "snapshot") expect(n).toBeGreaterThan(20);
    }, 600_000);

    it("\"After N Node(s), obtains…\" gives nothing before the Nth node and exactly the stated things from it", () => {
      let n = 0;
      for (const plan of plans) {
        const r = reading(plan.effect);
        if (!r.later.length || r.read !== r.sentences) continue;
        // Node by node: the bag of the run with the plan, less the bag of the control's run.
        const walk = (p: Plan, pack: CwPack) => { let s = picked(pack, p); const bags: Record<string, number>[] = [ledger(s).bag]; for (let g = 0; g < 200 && s.phase !== "over" && bags.length < 12; g++) {
          if (s.phase === "result") { s = advance(s, pack); bags.push(ledger(s).bag); }
          else if (s.phase === "prep") s = battle(s, pack);
          else if (s.phase === "strategy") s = pickStrategy({ ...s, offers: { ...s.offers, strategies: [LATER] } }, pack, 0);
          else if (s.phase === "supply") s = skipSupply(s, pack);
          else if (s.phase === "encounter") s = { ...s, phase: "prep", encounter: "easy" };
          else if (s.phase === "teaBreak") s = pickTea(s, pack, 0);
          else if (s.phase === "plotArmor") s = s.plotArmor!.current!.uid === undefined ? chooseProtagonist(s, pack, eligible(s)[0].uid) : choosePlotArmor(s, pack, 0);
          else break;
        } return bags; };
        const mine = walk(plan, pack), base = walk(control(plan), controlPackOf(pack, plan));
        const now = Object.fromEntries(Object.entries(r.named).filter(([name]) => !pack.characters.some((c) => c.name === name)));
        for (let i = 0; i < Math.min(mine.length, base.length); i++) {
          const want = { ...now };
          for (const due of r.later) if (i >= due.nodes) for (const [name, k] of Object.entries(due.named)) want[name] = (want[name] ?? 0) + k;
          const got = minus(mine[i], base[i]);
          expect(Object.fromEntries(Object.entries(got).filter(([name]) => name in want)), `${key(plan)}, ${i} node(s) after the pick`).toEqual(want);
        }
        expect(Math.min(mine.length, base.length), key(plan)).toBeGreaterThan(Math.max(...r.later.map((d) => d.nodes)));
        n++;
      }
      REPORT.push(`${label}: ${n} plans held to the timing of a later grant`);
    }, 600_000);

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
