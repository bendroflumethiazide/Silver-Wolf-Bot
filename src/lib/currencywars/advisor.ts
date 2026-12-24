/**
 * Tools the game doesn't have: an advisor that tries each sensible move on a copy of the run and replays the next
 * fight to see what it changes, and a test bench for a team (win rates by plane and node type).
 *
 * Every number here comes from the simulator's own fights (engine.ts), so it is as right as the simulator is.
 * Each option is replayed with the same luck (the same random seeds), so the differences come from the move itself.
 */
import { isOre, itemKind, combineResult } from "./items";
import {
  ASSUMED, autoArrange, fightTrial, buy, buyXp, chooseEnvironment, combineBag, deployed, equip, newRun, nodeKind, nodeKinds, RULES, teamPower, teamSize, units, xpToNext,
  planetActivates, type NodeKind, type RunState, type Spot, type Unit,
} from "./run";
import type { CwPack } from "./sim";
import { specialItem } from "./specialItems";

export interface Outlook { win: number; cleared: number; falls: number; end: number; limit: number | null; fight: boolean }
/** How the next fight goes for this board, over `n` replays with fixed luck. */
export function outlook(s: RunState, pack: CwPack, n = 30, kind: NodeKind = nodeKind(s)): Outlook {
  if (kind === "Reward" || !deployed(s).length) return { win: kind === "Reward" ? 1 : 0, cleared: kind === "Reward" ? 1 : 0, falls: 0, end: 0, limit: null, fight: false };
  const tp = teamPower(s, pack);
  let win = 0, cleared = 0, falls = 0, end = 0, limit: number | null = null;
  for (let i = 0; i < n; i++) {
    const out = fightTrial(s, pack, tp, kind, `advisor:${s.seed}:${s.plane}-${s.node}:${i}`);
    if (out.won) win++;
    cleared += out.cleared; falls += out.falls; end += out.end; limit = out.limit;
  }
  return { win: win / n, cleared: cleared / n, falls: falls / n, end: end / n, limit, fight: true };
}
/** One number to compare outlooks: winning first, then how much is cleared, how fast and how safely. */
export const outlookScore = (o: Outlook) => o.win * 100 + o.cleared * 20 - (o.limit ? (o.end / o.limit) * 6 : 0) - o.falls * 1.5;

export interface Advice {
  id: string; label: string; detail: string; cost: number;
  /** Change in the overall score, in the win chance, in the share cleared, and Action Value saved. */
  gain: number; winGain: number; clearedGain: number; faster: number;
  apply: (s: RunState) => RunState;
}
/** What a suggestion changes, in words. */
export const adviceEffect = (a: Advice) => (a.winGain >= 0.01 ? `+${Math.round(a.winGain * 100)}% win chance` : a.clearedGain >= 0.01 ? `+${Math.round(a.clearedGain * 100)}% of the enemy cleared` : a.faster >= 1 ? `wins ${Math.round(a.faster)} Action Value sooner` : "a little safer");
/**
 * Replays per option on the page (advise's default). Its own seeds (`advisor:…`), the same for every option, so its
 * win chance for the board as it is can differ from the preparation strip's (ODDS_TRIALS replays, `…:odds:…` seeds).
 */
export const ADVISOR_TRIALS = 24;
/** `trials`: the replays behind `now` and every option. `node`: the node (on this plane) whose fight they replay, which is
 * a later node than the board's when the board stands at a Reward node (fightAhead). */
export interface AdviceReport { now: Outlook; next: NodeKind; node: number; list: Advice[]; tips: string[]; trials: number }

/** The node whose fight the advice is about: this one, or the next fight when this node has none. */
function fightAhead(s: RunState): { state: RunState; kind: NodeKind } {
  const kinds = nodeKinds(s.plane, s);
  if (nodeKind(s) !== "Reward") return { state: s, kind: nodeKind(s) };
  // Entering this Reward battle can turn every later non-Boss node into a Reward.
  const converts = planetActivates(s);
  const next = kinds.findIndex((k, i) => i > s.node && (converts ? k === "Boss" : k !== "Reward" && k !== "Supply"));
  return next >= 0 ? { state: { ...s, node: next }, kind: nodeKind({ ...s, node: next }) } : { state: s, kind: "Reward" };
}

/**
 * What would help most right now. Tries: your strongest line-up, each character you can afford in the shop, buying
 * Experience, and each piece of equipment (and each pair you can combine) on the characters it could go to.
 */
export function advise(s: RunState, pack: CwPack, n = ADVISOR_TRIALS): AdviceReport {
  const ahead = fightAhead(s);
  const view = (x: RunState) => outlook({ ...x, node: ahead.state.node }, pack, n, ahead.kind);
  const now = view(s);
  const base = outlookScore(now);
  const list: Advice[] = [];
  let changesFight = false;
  // Buying is compared with your best line-up from what you already own, so a purchase is listed for what it adds.
  let ref = { o: now, score: base };
  const consider = (id: string, label: string, detail: string, cost: number, apply: (x: RunState) => RunState, against = { o: now, score: base }) => {
    const after = apply(s);
    if (after === s || after.phase !== "prep") return null;
    // A purchase below the Planet threshold can change the next opponent.
    // A gain against a different fight would not be a like-for-like comparison.
    if (nodeKind(s) === "Reward" && fightAhead(after).state.node !== ahead.state.node) {
      changesFight = true;
      return null;
    }
    const o = view(after);
    const a: Advice = { id, label, detail, cost, apply, gain: outlookScore(o) - against.score, winGain: o.win - against.o.win, clearedGain: o.cleared - against.o.cleared, faster: o.win >= 1 && against.o.win >= 1 ? against.o.end - o.end : 0 };
    list.push(a);
    return { o, score: outlookScore(o) };
  };
  if (s.phase === "prep") {
    const arranged = consider("arrange", "Deploy your strongest line-up", "Puts every character where they are worth most.", 0, (x) => autoArrange(x, pack));
    if (arranged && arranged.score > ref.score) ref = arranged;
    const offered = new Set<string>();
    s.shop.forEach((slot, i) => {
      if (!slot || offered.has(`${slot.name}|${slot.stars ?? 1}`)) return;
      offered.add(`${slot.name}|${slot.stars ?? 1}`);
      const price = slot.cost * (slot.stars === 2 ? 3 : 1);
      if (s.gold < price) return;
      const have = units(s).filter((u) => u.name === slot.name && u.stars === (slot.stars ?? 1)).length;
      consider(`buy-${i}`, `Buy ${slot.name}`, have === 2 ? "Third copy: they merge into the next star." : have === 1 ? "Second copy toward the next star." : "A new character who earns a place on the field.", price, (x) => autoArrange(buy(x, pack, i), pack), ref);
    });
    if (s.gold >= s.xpCost && xpToNext(s.level) && xpToNext(s.level)! - s.xp <= 4 && units(s).filter((u) => !u.npc).length > teamSize(s)) consider("xp", "Buy Experience", `Reaches level ${s.level + 1}: one more character on the field.`, s.xpCost, (x) => autoArrange(buyXp(x, pack), pack), ref);
    // Equipment: each wearable item on the strongest characters with room; each pair of parts you can combine.
    const tp = teamPower(s, pack);
    const spots: { spot: Spot; u: Unit }[] = (["on", "off"] as const).flatMap((zone) => s[zone].map((u, index) => ({ spot: { zone, index } as Spot, u }))).filter((x): x is { spot: Spot; u: Unit } => !!x.u && !x.u.npc)
      .sort((a, b) => (tp.per.find((p) => p.uid === b.u.uid)?.power ?? 0) - (tp.per.find((p) => p.uid === a.u.uid)?.power ?? 0)).slice(0, 4);
    const seen = new Set<string>();
    s.bag.forEach((it, i) => {
      if (isOre(it) || seen.has(it) || specialItem(it)?.kind === "consumable") return;
      seen.add(it);
      for (const { spot, u } of spots) {
        if (u.items.length >= RULES.itemsPerUnit && !u.items.some((x) => combineResult(pack, x, it))) continue;
        const made = u.items.map((x) => combineResult(pack, x, it)).find(Boolean);
        consider(`equip-${i}-${u.uid}`, made ? `Give ${it} to ${u.name}` : `Equip ${it} on ${u.name}`, made ? `Combines with what they hold into ${made}.` : itemKind(pack, it) === "basic" ? "A part now; it can combine later." : "Ready to wear.", 0, (x) => equip(x, pack, x.bag.indexOf(it), spot));
      }
    });
    for (let i = 0; i < s.bag.length; i++) for (let j = i + 1; j < s.bag.length; j++) {
      const made = combineResult(pack, s.bag[i], s.bag[j]);
      if (!made || seen.has(`pair:${made}`) || !spots.length) continue;
      seen.add(`pair:${made}`);
      const a = s.bag[i], b = s.bag[j];
      const top = spots.find((x) => x.u.items.length < RULES.itemsPerUnit);
      if (top) consider(`craft-${i}-${j}`, `Combine ${a} + ${b} → ${made} for ${top.u.name}`, "Made from parts in your Items.", 0, (x) => { const c = combineBag(x, pack, x.bag.indexOf(a), x.bag.lastIndexOf(b)); const k = c.bag.indexOf(made); return k >= 0 ? equip(c, pack, k, top.spot) : c; });
    }
  }
  // One suggestion per purpose, best first; nothing that makes the fight worse.
  const best = new Map<string, Advice>();
  for (const a of list.filter((x) => x.gain > 0.4).sort((x, y) => y.gain - x.gain)) { const key = a.id.startsWith("equip-") ? `equip-${a.id.split("-")[1]}` : a.id; if (!best.has(key)) best.set(key, a); }
  const reminders = tips(s);
  if (changesFight) reminders.push("Planet of Entertainment changes which fight comes next. Purchases that leave less than 180 gold are excluded from this comparison.");
  return { now, next: ahead.kind, node: ahead.state.node, list: [...best.values()].slice(0, 6), tips: reminders, trials: n };
}

/** Plain reminders that need no simulation. */
function tips(s: RunState): string[] {
  const out: string[] = [];
  const interest = Math.min(s.interestCap, Math.floor(s.gold / RULES.interestPer));
  const toNext = RULES.interestPer - (s.gold % RULES.interestPer);
  if (interest < s.interestCap && toNext <= 3) out.push(`${toNext} more gold reaches ${s.gold + toNext}: +1 interest after every fight.`);
  if (interest >= s.interestCap && s.gold >= (s.interestCap + 2) * RULES.interestPer) out.push(`Interest is capped at ${s.interestCap}: gold above ${s.interestCap * RULES.interestPer} earns nothing by waiting.`);
  const fielded = deployed(s).filter((u) => !u.npc).length;
  if (fielded < teamSize(s) && s.bench.some((u) => u && !u.npc)) out.push(`${teamSize(s) - fielded} team slot${teamSize(s) - fielded === 1 ? " is" : "s are"} empty while characters wait on the bench.`);
  const ores = s.bag.filter(isOre).length;
  if (ores) out.push(`${ores} Crystal Ore${ores === 1 ? "" : "s"} unopened: tap to open.`);
  if (s.choices?.length) out.push(`A choice is waiting: ${s.choices[0].title}.`);
  if (s.hp <= 25) out.push(`Squad HP is ${s.hp}: one bad loss can end the run.`);
  return out;
}

export interface LabRow { plane: number; kind: "Combat" | "Boss"; win: number; cleared: number; falls: number }
/**
 * A team on the test bench: its win rate in a Combat node and the Boss node of each plane at a rank and level,
 * with no Investments, items or companion effects. The enemies are the rank's (affixes included, from the seed).
 */
export function teamLab(pack: CwPack, board: { name: string; stars: number; place: "on" | "off" }[], rank: string, level: number, n = 30, seed = "team-lab"): LabRow[] {
  let s = newRun(pack, seed, rank, { companion: "March Bunny", variant: "mb-xp" });
  s = chooseEnvironment({ ...s, offers: { ...s.offers, environments: [{ name: "Test bench", effect: "" }] } }, pack, 0);
  const cost = (name: string) => pack.characters.find((c) => c.name === name)?.cost ?? 1;
  const mk = (list: typeof board, size: number) => { const out: (Unit | null)[] = list.slice(0, size).map((b, i) => ({ uid: 9000 + i + (size === 4 ? 0 : 50), name: b.name, cost: cost(b.name), stars: Math.min(3, Math.max(1, b.stars)) as 1 | 2 | 3, items: [] })); while (out.length < size) out.push(null); return out; };
  // The Store level limits how many can be deployed: On-Field first, then Off-Field, in the order listed.
  const size = ASSUMED.teamSize(level);
  const onList = board.filter((b) => b.place === "on").slice(0, Math.min(4, size));
  const offList = board.filter((b) => b.place === "off").slice(0, Math.max(0, Math.min(6, size - onList.length)));
  const base: RunState = { ...s, phase: "prep", interlude: undefined, level, on: mk(onList, 4), off: mk(offList, 6), bench: Array(RULES.benchSlots).fill(null), bag: [], strategies: [], nextUid: 9999, offers: {} };
  const rows: LabRow[] = [];
  for (let plane = 0; plane < RULES.planes.length; plane++) for (const kind of ["Combat", "Boss"] as const) {
    const node = nodeKinds(plane, base).lastIndexOf(kind);
    if (node < 0) continue;
    const o = outlook({ ...base, plane, node, nodeOpponent: base.opponents[plane] ?? base.opponents[0] ?? "" }, pack, n, kind);
    rows.push({ plane, kind, win: o.win, cleared: o.cleared, falls: o.falls });
  }
  return rows;
}
