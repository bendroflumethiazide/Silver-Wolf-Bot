/** The IndexedDB value is untrusted. Decode before mounting any run-dependent hooks,
 * especially the one paying completion rewards. Never replay a saved battle. */
import { z } from "zod";
import { ASSUMED, RULES, nodeKinds, type RunState } from "./run";

const n = z.number(), count = n.int().nonnegative(), str = z.string(), bool = z.boolean();
const strings = z.array(str), numbers = z.array(n);
const opt = n.optional(), flag = bool.optional(), text = str.optional();
const grade = z.enum(["Silver", "Gold", "Prismatic"]);
const phase = z.enum(["environment", "strategy", "supply", "encounter", "prep", "result", "over", "plotArmor", "teaBreak"]);
const kind = z.enum(["Reward", "Strategy", "Combat", "Supply", "Encounter", "Boss"]);
const stars = z.union([z.literal(1), z.literal(2), z.literal(3)]);
const unit = z.object({ uid: count, name: str, cost: n, stars, items: strings, npc: flag, bound: flag, dice: strings.optional() });
const slots = z.array(unit.nullable());
const named = z.object({ name: str, effect: str, cards: strings.optional(), items: strings.optional() });
const strategy = named.extend({ rarity: grade, planes: numbers });
const offers = z.object({
  environments: z.array(named).optional(), strategies: z.array(strategy).optional(),
  strategyMeta: z.object({
    grades: z.array(grade), why: z.array(z.enum(["rolled", "fixed", "position", "guarantee", "shift", "selection", "visionary", "refresh-up"])),
    refreshes: n, perOption: z.array(bool).optional(), refreshable: bool, kind: z.enum(["node", "extra"]), source: text, free: flag,
  }).optional(),
  supply: z.array(z.object({ name: str, cost: n, item: str, stars: stars.optional(), items: strings.optional() })).optional(),
  teaBreak: z.object({ kind: z.enum(["teaBreak", "treasury"]), options: z.array(z.object({ id: str, name: str, text: str })) }).optional(),
});
const interlude = z.enum(["plotArmor", "bonusStrategy", "imagenae", "swap"]);
const tsr = z.object({
  tp: n, consumed: n, earned: n, stock: strings, best: n, express: count.max(4), components: n,
  enh: z.object({ fuel: n, rail: n, spd: n }), stats: z.record(str, n), levelTen: bool, expressMult: opt,
  history: z.array(z.object({ tick: n, id: str, name: str, cost: n, currency: z.enum(["tp", "gold"]) })),
});
const plotStage = z.enum(["protagonist", "imagenae", "swap"]);
const plot = z.object({
  holders: z.array(z.object({ uid: n, name: str, option: str, source: plotStage, plane: n, disabled: flag })),
  done: numbers, free: z.array(z.object({ source: str, left: n })), paid: n, fixedCost: opt, cheapBonus: opt,
  recent: strings.optional(), storeChain: n, early: z.tuple([n, n]).optional(), changes: n, swaps: n, rollCall: flag,
  history: z.array(z.object({ tick: n, plane: n, kind: z.enum(["select", "refresh", "change", "swap", "imagenae", "disabled", "free"]), text: str, cost: opt, free: text })),
  current: z.object({ stage: plotStage, plane: n, uid: opt, options: strings, refreshes: n }).optional(),
});
const escapade = z.object({
  companion: str, variant: str, revealed: bool, history: z.array(z.object({ tick: n, text: str })), done: numbers,
  photo: strings.optional(), autoBuy: opt, saveFrom: opt, savesUsed: numbers.optional(), enemyMult: opt,
  turbulence: n.nullish(), talentSlot: n.nullish(), singularity: opt, refunded: numbers.optional(),
  assignments: z.array(z.object({ id: str, name: str, text: str, tier: z.union([z.literal(1), z.literal(2)]),
    base: z.object({ refreshes: n, losses: n }), reward: str, source: str })).optional(),
  completed: strings.optional(), trotters: flag, powerfulPlot: flag, extraStrategy: flag, boosted: numbers.optional(),
  nextPrismatic: flag, malfunction: flag,
});

const cause = z.enum(["fall", "Time Assassin", "Caught in Recollection"]);
/**
 * What a Counter event must say (3.0 stage 2): who answers, whom, through which effect, with which attack of their
 * own, which enemy attack it answers and how many attacks it counted. A timeline written before Counters were
 * recorded has no such event and loads as before.
 */
const id = n.int().positive(), name = str.min(1);
const counterEvent = z.object({ from: name, to: name, effect: name, attack: id, answers: id, stacks: id });
/**
 * The two event kinds a character's own summons write (3.0 stage 2, fight/summons.ts). "summon": who brings whom in.
 * "resource": whose turn or skill changes which holder's points, by how many (negative: used up) and to what total.
 * "dismiss" has the shape of "summon": the owner who was knocked down and the summon that disappears.
 * A timeline written before them has none of these and loads as before.
 */
const summonEvent = z.object({ from: name, to: name, text: name });
const resourceEvent = z.object({ from: name, to: name, text: name, amount: n.int(), stacks: n.int().nonnegative() });
const timeline = z.object({
  units: z.array(z.object({
    id: str, name: str, side: z.enum(["ally", "enemy"]), maxHp: n.nonnegative(), initialHp: opt,
    cost: opt, stars: count.max(4).optional(), place: z.enum(["on", "off"]).optional(), idle: flag,
    boss: flag, elite: flag, phases: count.max(3).optional(), wave: opt,
    // `scripted` is what 2.0.1 wrote on Aha. Nothing reads it; it is kept so that an old report loads as it was stored.
    summon: z.object({ emoji: str, bond: str, spd: n, note: text, once: text, scripted: flag, owner: text, kind: z.enum(["memosprite", "summon"]).optional() }).optional(),
  })).min(1),
  events: z.array(z.object({
    t: n.nonnegative(), kind: z.enum(["squadDamage", "collision", "rail", "quintet", "hit", "fall", "revive", "kill", "phase", "wave", "ultimate", "end", "aha", "elation", "punchline", "banger", "dispel", "laughter", "ore", "boon", "mmr", "heal", "shield", "break", "counter", "summon", "resource", "dismiss"]),
    from: text, to: text, amount: opt, text, lucky: flag, punchline: opt, mmr: opt, av: opt, seq: opt,
    effect: text, attack: opt, cause: cause.optional(), waived: opt, fuel: opt, wearer: text, stacks: opt, answers: opt,
  }).refine((e) => e.kind !== "counter" || counterEvent.safeParse(e).success)
    .refine((e) => (e.kind !== "summon" && e.kind !== "dismiss") || summonEvent.safeParse(e).success)
    .refine((e) => e.kind !== "resource" || resourceEvent.safeParse(e).success)).min(1),
  end: n.nonnegative(), limit: n.nullable(), won: bool, kills: count, turns: z.array(z.object({ t: n, id: str })).optional(),
  effects: z.array(z.object({ id: str, path: str, owner: str, source: str })).optional(),
  penalties: z.array(z.object({ t: n, cause, amount: n, actor: text, waived: opt, reason: text })).optional(),
  cleared: opt, falls: opt, penalty: opt, avLeft: n.nullish(), dealt: numbers.optional(), squadHpHits: opt, ultimates: opt, breaks: opt,
});
const changes = z.array(z.object({ name: str, count: n.int() })).optional();
const report = z.object({
  kind, won: bool, chance: n, power: n, enemy: n, estimates: z.literal(true).optional(), cleared: n, hpLost: n,
  gold: z.object({ base: n, streak: n, interest: n, drops: n }), xp: n, opponent: str, enemies: strings,
  item: text, ores: strings.optional(), timeline: timeline.optional(), saved: flag, trotter: flag,
  express: z.union([
    z.object({ collisions: count, fuel: n, rail: count }),
    z.object({ collisions: count, bonus: n }),
  ]).optional(),
  elation: z.object({ instants: n, ahaSpd: n, punchlineStart: n, punchlinePeak: n, luckyStrikes: n,
    participants: strings, share: n, hiddenMmr: opt, damage: opt, ore: flag }).optional(),
  combat: z.object({ won: bool, kills: count, falls: count, penalty: n, end: n, avLeft: n.nullable(), cleared: n,
    squadHpHits: n, dealt: numbers, ultimates: count, breaks: count }).optional(),
  payments: z.array(z.object({ source: str, gold: opt, xp: opt, hp: opt, tp: opt, items: strings.optional(),
    consumed: strings.optional(), characters: changes, equipped: changes, event: opt })).optional(),
});

const saved: z.ZodType<RunState> = z.object({
  seed: str, tick: count, rank: str, plane: count.lt(RULES.planes.length), node: count, phase,
  hp: n, gold: n, level: count.min(1).max(ASSUMED.maxLevel), xp: n, streak: count, interestCap: n, xpCost: n,
  xpPerNode: n, freeRefreshes: n, forcedRarity: grade.nullable(), planeGold: numbers.nullable(), twoStarShop: bool, extraDifficulty: n,
  shop: z.array(z.object({ name: str, cost: n, stars: z.union([z.literal(1), z.literal(2)]) }).nullable()),
  locked: bool, shopNote: z.enum(["refreshed", "kept"]).optional(),
  on: slots.length(ASSUMED.onFieldSlots), off: slots.length(ASSUMED.offFieldSlots), bench: slots.min(RULES.benchSlots), bag: strings,
  environment: named.nullable(), strategies: z.array(strategy), opponents: strings, variants: z.record(str, str).optional(),
  nodeOpponent: str, offers, encounter: z.enum(["easy", "hard"]).nullable(), last: report.nullable(), note: str.nullable(), log: strings,
  stats: z.object({ goldEarned: n, interest: n, refreshes: n, xpBought: n, wins: n, losses: n, bestStreak: n, oresOpened: opt }),
  pendingOres: strings.optional(), oreOnKill: opt, oreEcho: flag, dispatchBond: str.nullish(), rosterByCost: z.record(str, strings).optional(),
  triggers: z.array(z.object({ on: z.enum(["node", "plane", "boss", "combat", "encounter", "supply", "levelup", "refresh"]),
    text: str, source: str, after: opt, plane: opt, repeat: flag })).optional(),
  supplyFewer: opt, supplyAll: opt, nextUid: count, result: z.enum(["cleared", "defeated"]).nullable(),
  tsr: tsr.optional(), escapade: escapade.optional(), plotArmor: plot.optional(), layout: z.array(z.array(kind).min(1)).length(RULES.planes.length).optional(),
  interlude: z.object({ queue: z.array(interlude), active: interlude.optional(), uid: opt, resume: z.object({ phase, offers }) }).optional(),
  grades: z.object({ fixed: grade.optional(), positions: z.array(grade).optional(), guarantees: z.record(str, grade).optional(),
    nextShift: opt, refreshBonus: opt, perOptionRefresh: flag, visionary: flag, sources: z.record(str, str).optional() }).optional(),
  pendingSelections: z.array(z.object({ at: opt, grade: grade.optional(), refreshes: n, refreshable: bool, free: flag, source: str })).optional(),
  bankedStrategyRefreshes: z.array(z.object({ at: n, n })).optional(), nodeSelections: opt, goldPerStrategy: opt,
  aha: z.object({ items: strings }).optional(), advantage: strings.optional(), advantageUsed: strings.optional(), maxHp: opt,
  chimeraEnergy: opt, rule: z.record(str, n).optional(), affixes: strings.optional(), affixOff: strings.optional(),
  frenzy: z.array(numbers).optional(), waiting: z.array(unit).optional(), ruleText: z.record(str, str).optional(),
  endorsed: z.object({ item: str, parts: z.tuple([str, str]) }).optional(),
  choices: z.array(z.object({ kind: z.enum(["token", "endorse", "aha"]), title: str, options: strings })).optional(),
}).refine((s) => {
  const nodes = nodeKinds(s.plane, s);
  if (s.node >= nodes.length || (s.phase === "over") !== (s.result !== null)) return false;
  if (s.phase === "over") return s.result === "defeated" ? s.hp <= 0 && !!s.last :
    s.hp > 0 && s.plane === RULES.planes.length - 1 && s.node === nodes.length - 1 && !!s.last;
  if (s.phase === "result") return !!s.last && s.hp > 0 && (s.plane < RULES.planes.length - 1 || s.node < nodes.length - 1);
  // enterNode clears the previous report. A settled node must never reopen for another battle.
  if (s.phase === "prep" && s.last) return false;
  if (s.phase === "strategy") return !!s.offers.strategies?.length;
  if (s.phase === "supply") return !!s.offers.supply?.length;
  if (s.phase === "environment") return !!s.offers.environments?.length;
  if (s.phase === "plotArmor") return !!s.plotArmor?.current && !!s.interlude;
  if (s.phase === "teaBreak") return !!s.escapade && !!s.offers.teaBreak;
  return true;
});

export function loadSavedRun(value: unknown): { run: RunState | null; error?: string } {
  if (value === null) return { run: null };
  const parsed = saved.safeParse(value);
  if (parsed.success) return { run: parsed.data };
  return { run: null, error: "The saved Currency Wars run was incomplete or damaged. It ended without completion rewards. You can start a new run." };
}
