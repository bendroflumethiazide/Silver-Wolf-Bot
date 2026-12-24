/**
 * Currency Wars 3.0, stage 1: the fights the golden file records.
 *
 * - SCENARIOS: named, seeded boards in a fixed, explicit order, played with battle(). Three families that do not mix:
 *   "main" (no Elation character, no Aha, no Astral Express), "elation" (no Express) and "express" (no Elation).
 *   A later task that only touches Elation should move only "elation" records, and so on.
 * - ENGINE_CASES: hand-written FightIn values played with simulateFight() alone.
 * - WHOLE_RUNS: two whole seeded runs, one digest per fight.
 * - Measurements for the frozen 2.0.1 baseline (measureBaseline): clear rates, fightOdds, teamLab, the kit cache's
 *   order dependence and three saved runs. The baseline was recorded once; nothing writes it now.
 *
 * How the files are used and what each scenario is for: docs/CURRENCY_WARS_STAGE1.md.
 *
 * Everything here is test data. The scenario pack SP extends the test pack P47; its numbers (kit multipliers, the
 * A2-1/A3-1 difficulty rows, the two extra basic items) are fixture values, not wiki data.
 *
 * Keep the baseline build order for comparison. In 2.0.1 a rounded kit key let earlier fights change later ones.
 */
import { createHash } from "node:crypto";
import { teamLab } from "../../../currencywars/advisor";
import { profileFactor, simulateFight, type FightIn, type FightOut, type Profile } from "../../../currencywars/engine";
import type { Hit } from "../../../currencywars/moves";
import type { CwCharInfo, CwStrategy } from "../../../currencywars/parse";
import { battle, buildFight, chooseEnvironment, fightOdds, newRun, nodeKind, step, teamPower, type BattleReport, type NodeKind, type RunState, type Unit } from "../../../currencywars/run";
import type { CwPack } from "../../../currencywars/sim";
import { emptyTsr, type TsrState } from "../../../currencywars/trailblazeStore";
import { createRng } from "../../../warp/simulator";
import { autoplay, fa, fe, P47, playFull47, STR, waves5 } from "./packs";

// --------------------------------------------------------------------------------------------- stable serialization

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

/**
 * A value as plain JSON data with a fixed shape: object keys sorted by code unit, undefined and functions dropped,
 * Maps as sorted [key, value] rows, numbers kept exactly (JSON prints the shortest text that reads back to the same
 * double; non-finite numbers become their names).
 */
export function canon(v: unknown): Json {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return Number.isFinite(v) ? (Object.is(v, -0) ? 0 : v) : String(v);
  if (typeof v === "string" || typeof v === "boolean") return v;
  if (Array.isArray(v)) return v.map(canon);
  if (v instanceof Map) {
    const rows = [...v.entries()].map(([k, x]): [string, Json] => [String(k), canon(x)]);
    rows.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    return rows.map(([k, x]): Json => [k, x]);
  }
  if (typeof v === "object") {
    const out: { [key: string]: Json } = {};
    for (const k of Object.keys(v).sort()) {
      const x = (v as Record<string, unknown>)[k];
      if (x !== undefined && typeof x !== "function") out[k] = canon(x);
    }
    return out;
  }
  return null;
}
/** One line of JSON with the fixed shape above. */
export const stable = (v: unknown): string => JSON.stringify(canon(v));
export const shaText = (text: string): string => createHash("sha256").update(text, "utf8").digest("hex");
export const shaOf = (v: unknown): string => shaText(stable(v));

/** Canonical data as text: containers are opened for `expand` levels, deeper ones stay on one line (one event per line). */
export function pretty(v: Json, expand: number, indent = ""): string {
  if (v === null || typeof v !== "object" || expand <= 0) return JSON.stringify(v);
  const inner = `${indent} `;
  if (Array.isArray(v)) return v.length ? `[\n${v.map((x) => inner + pretty(x, expand - 1, inner)).join(",\n")}\n${indent}]` : "[]";
  const keys = Object.keys(v);
  return keys.length ? `{\n${keys.map((k) => `${inner}${JSON.stringify(k)}: ${pretty(v[k], expand - 1, inner)}`).join(",\n")}\n${indent}}` : "{}";
}

/** Where two canonical values first differ, or null. */
export function firstDiff(was: Json, now: Json, path = "$"): string | null {
  if (was === now) return null;
  const short = (x: Json) => { const t = JSON.stringify(x); return t.length > 90 ? `${t.slice(0, 90)}…` : t; };
  if (was === null || now === null || typeof was !== "object" || typeof now !== "object" || Array.isArray(was) !== Array.isArray(now)) return `${path}: ${short(was)} → ${short(now)}`;
  if (Array.isArray(was) && Array.isArray(now)) {
    for (let i = 0; i < Math.min(was.length, now.length); i++) { const d = firstDiff(was[i], now[i], `${path}[${i}]`); if (d) return d; }
    return was.length === now.length ? null : `${path}: ${was.length} entries → ${now.length}`;
  }
  const a = was as { [key: string]: Json }, b = now as { [key: string]: Json };
  for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
    if (!(k in a)) return `${path}.${k}: (absent) → ${short(b[k])}`;
    if (!(k in b)) return `${path}.${k}: ${short(a[k])} → (absent)`;
    const d = firstDiff(a[k], b[k], `${path}.${k}`);
    if (d) return d;
  }
  return null;
}

/**
 * The engine writes Lucky Strike amounts with toLocaleString() (engine.ts, the only locale-dependent text in the
 * simulator), so that text differs between machines. The record keeps the amount as a plain rounded number instead.
 */
const LUCKY_TEXT = /^(.*: Lucky Strike! ).*$/;
export function plainFight(out: FightOut): FightOut {
  return { ...out, events: out.events.map((e) => (e.kind === "hit" && e.lucky && typeof e.text === "string" && typeof e.amount === "number" && LUCKY_TEXT.test(e.text) ? { ...e, text: e.text.replace(LUCKY_TEXT, `$1${Math.round(e.amount)}`) } : e)) };
}

// --------------------------------------------------------------------------------------------- the scenario pack

const row = (name: string, type: string, effect: string) => ({ name, types: [type], effect });
const plain = (cost: number, field: "on" | "off" | "both"): CwCharInfo => ({ cost, field, roles: [], bonds: [], onField: field === "off" ? [0, 0, 0] : STR[cost], offField: field === "on" ? [0, 0, 0] : STR[cost], hp: [0, 30, 60] });

/** Characters with a written kit (fixture numbers in the wiki's wording). */
const KITS: Record<string, CwCharInfo> = {
  // One target plus adjacent targets, an area Ultimate, a capped follow-up and an entry DoT.
  Kafka: {
    ...P47.info!.Kafka,
    summaries: [{ name: "Twilight Trill", types: ["Ultimate"], desc: "Deals Lightning DMG to all enemies.", energy: 120 }],
    abilities: [{ group: "On Field", list: [
      row("Caressing Moonlight", "Skill (Change)", "Deals Lightning DMG equal to 160%/200%/1,600% of Kafka's ATK to one designated enemy and Lightning DMG equal to 60%/75%/600% of Kafka's ATK to adjacent targets."),
      row("Twilight Trill", "Ultimate (Change)", "Deals Lightning DMG equal to 80%/100%/800% of Kafka's ATK to all enemies."),
      row("Gentle but Cruel", "Talent (Change)", "After Kafka's teammate uses an attack on an enemy target, Kafka immediately launches Follow-Up ATK and deals Lightning DMG equal to 300%/375%/3,000% of Kafka's ATK to the all enemies. This effect can trigger up to 2 time(s), 1 of which can be regained at the end of Kafka's turn."),
      row("Dominance", "Talent (New)", "When entering combat, Kafka Mind Controls 1 enemy target, lasting for 2 turn(s). Their action is replaced by an attack, dealing Lightning DoT equal to 800%/1,000%/8,000% of Kafka's ATK."),
    ] }],
  },
  // One target plus adjacent targets, and an area Ultimate.
  Serval: {
    ...P47.info!.Serval,
    summaries: [{ name: "Here Comes the Mechanical Fever", types: ["Ultimate"], desc: "Deals Lightning DMG to all enemies.", energy: 100 }],
    abilities: [{ group: "On Field", list: [
      row("Lightning Flash", "Skill (Change)", "Deals Lightning DMG equal to 140%/175%/252% of Serval's ATK to one designated enemy and Lightning DMG equal to 60%/75%/108% of Serval's ATK to adjacent targets."),
      row("Here Comes the Mechanical Fever", "Ultimate (Change)", "Deals Lightning DMG equal to 180%/225%/324% of Serval's ATK to all enemies."),
    ] }],
  },
  // A kit with no numbers on the page: the simulator's own shape for it (follow-ups, an Ultimate with an Energy cost).
  Feixiao: {
    ...P47.info!.Feixiao,
    summaries: [{ name: "Terrasplit", types: ["Ultimate"], desc: "Deals Wind DMG to one designated enemy.", energy: 100 }],
    abilities: [{ group: "On Field", list: [
      row("Thunderhunt", "Talent (Change)", "After Feixiao's teammates attack 2 time(s), Feixiao immediately launches Follow-Up ATK against the primary target."),
      row("Terrasplit", "Ultimate (Change)", "Deals Wind DMG to one designated enemy."),
    ] }],
  },
  // A healer with no numbers.
  Luocha: { ...P47.info!.Luocha, abilities: [{ group: "On Field", list: [row("Prayer of Abyss Flower", "Skill (Change)", "Restores HP for all on-field allies.")] }] },
  // A 1-cost character whose page lists 4-star values (Faster-Than-Light Promotion), with an On-Field and an Off-Field kit.
  Welt: {
    cost: 1, field: "both", roles: [], bonds: [], onField: [100, 160, 220, 340], offField: [100, 160, 220, 340], hp: [0, 30, 60, 90], spd: [0, 4, 8, 12],
    summaries: [{ name: "Synthetic Black Hole", types: ["Ultimate"], desc: "Deals Imaginary DMG to all enemies.", energy: 120 }, { name: "Edge of the Void", types: ["Skill"], desc: "Deals Imaginary DMG to all enemies." }],
    abilities: [
      { group: "On Field", list: [row("Synthetic Black Hole", "Ultimate (Change)", "Deals Imaginary DMG equal to 72%/90%/129%/201% of Welt's ATK to all enemies, and additionally deals 4 instances of Imaginary DMG equal to 36%/45%/64%/100% of Welt's ATK to one random enemy.")] },
      { group: "Off Field", list: [row("Edge of the Void", "Skill (Change)", "Use during action. Welt acts at 160%/200%/240%/280% SPD. Skill regenerates 30 Energy. Deals Imaginary DMG equal to 100%/125%/180%/280% of Welt's ATK to all enemies.")] },
    ],
  },
};

const EXTRA: [string, number, "on" | "off" | "both"][] = [
  ["Dan Heng • Permansor Terrae", 4, "off"], ["Yao Guang", 3, "off"], ["Aventurine • Waveflair", 4, "on"], ["Sparkle", 4, "on"],
];
const adv = (name: string, stats: string[], effect: string) => ({ name, tags: [], stats, effect, users: [], recipe: ["Folding Knife", "Roller Skates"] as [string, string] });

/** The pack every scenario uses: P47 plus written kits, summon Bonds, the Elation Bond and two more rank steps. */
export const SP: CwPack = {
  ...P47,
  characters: [...P47.characters, ...EXTRA.map(([name, cost]) => ({ name, cost }))],
  bonds: [
    // Roll-Call (Plot Armor) is left out so an Elation squad shows only Elation.
    ...P47.bonds.filter((b) => !b.name.startsWith("Phantasmoon Games")),
    { name: "DoT", category: "School", members: ["Kafka", "Serval", "Huohuo", "Jade"], summary: '"DoT" members\' DoT Amplification increases, and "Crimson Thorns" are summoned to attack all enemy targets. Ally squad gains 20% DMG Mitigation.', levels: [
      { count: 3, effect: "20% DoT Amplification.", tier: "bronze" }, { count: 5, effect: '50% DMG Amplification. Increases the action SPD of "Crimson Thorns" to 300', tier: "silver" }] },
    { name: "High-Cloud Quintet", category: "Faction", members: ["Feixiao", "Robin", "Serval", "Jade", "Huohuo"], summary: 'Summons the "Quintet Joint" to attack all enemy targets.', levels: [
      { count: 2, effect: 'The "Quintet Joint" joins the battle.', tier: "bronze" }, { count: 3, effect: 'The "Quintet Joint" acts faster and hits harder.', tier: "silver" },
      { count: 4, effect: 'The "Quintet Joint" acts faster and hits harder still.', tier: "gold" }, { count: 5, effect: 'The "Quintet Joint" is at its strongest.', tier: "plat" }] },
    { name: "Twin Dragons' Call", category: "Unique", members: ["Dan Heng • Imbibitor Lunae", "Dan Heng • Permansor Terrae"], summary: "", levels: [{ count: 1, effect: 'When entering combat, summons "Dan Heng • Permansor Terrae" to the off-field area.', tier: "gold" }] },
    { name: "Elation", category: "School", members: ["Sparxie", "Yao Guang", "Silver Wolf LV.999", "Aventurine • Waveflair", "Sparkle"], summary: "Increases the Lucky Strike Rate and SPD Amplification of Elation members.", levels: [
      { count: 3, effect: "10% Lucky Strike Rate and 6% SPD Amplification.", tier: "bronze" }, { count: 5, effect: "20% Lucky Strike and 12% SPD Amplification. 2-Star Aha, 2 equipment slots.", tier: "silver" },
      { count: 6, effect: "30% and 18%.", tier: "gold" }, { count: 8, effect: "40% and 24%.", tier: "plat" }] },
  ],
  equipment: {
    ...P47.equipment!,
    basic: [...P47.equipment!.basic, { name: "Lucky Clover", tags: ["Lucky Strike"], stats: "Lucky Strike Rate: 10%" }, { name: "Tin Shield", tags: ["Survival"], stats: "DMG Mitigation: 10% · HP Amplification: 20%" }],
    advanced: [...P47.equipment!.advanced, adv("Weapon Master", ["On-Field Strength 20%/40%", "Off-Field Strength 20%/40%"], "Increases ally squad's on-field/off-field strength by 25%/50%.")],
  },
  difficulty: [
    ...(P47.difficulty ?? []),
    { id: "A2-1", rank: "A2 Jade Steel", planes: [{ atk: 12, hp: 60, spd: 6 }, { atk: 13, hp: 66, spd: 6 }, { atk: 14, hp: 72, spd: 7 }], difficulty: 13, effects: [] },
    { id: "A3-1", rank: "A3 Cobalt Silver", planes: [{ atk: 18, hp: 95, spd: 9 }, { atk: 19, hp: 104, spd: 9 }, { atk: 20, hp: 112, spd: 10 }], difficulty: 19, effects: [] },
  ],
  info: {
    ...P47.info,
    ...Object.fromEntries(EXTRA.map(([name, cost, field]) => [name, plain(cost, field)])),
    // He has no Off-Field Strength of his own (Permansor Terrae fights Off-Field for him).
    "Dan Heng • Imbibitor Lunae": plain(5, "on"),
    ...KITS,
  },
};

// --------------------------------------------------------------------------------------------- scenarios

export type Family = "main" | "elation" | "express";
export interface Scenario { name: string; family: Family; about: string; state: () => RunState }

/** Names that belong to Elation and to the Express; a "main" board has none of them. */
export const ELATION_UNITS = ["Pearl", "Yao Guang", "Sparxie", "Aventurine • Waveflair", "Silver Wolf LV.999", "Aeon ★ Aha", "Sparkle"];
export const EXPRESS_ITEM = "Trailblaze's Whistle";

const U = (uid: number, name: string, stars: 1 | 2 | 3 = 1, items: string[] = []): Unit => {
  const c = SP.characters.find((x) => x.name === name);
  if (!c) throw new Error(`scenario pack has no character "${name}"`);
  return { uid, name, cost: c.cost, stars, items };
};
const strat = (name: string): CwStrategy => ({ name, effect: "", rarity: "Silver", planes: [1, 2, 3] });

interface Board { rank?: string; plane: number; node: number; on: Unit[]; off?: Unit[]; extra?: Partial<RunState> | ((s: RunState) => Partial<RunState>) }
/** A run in preparation at a node. The seed is the scenario's name, so every scenario has its own luck. */
function board(name: string, o: Board): RunState {
  const s = chooseEnvironment(newRun(SP, `cw3:${name}`, "A0-1", { companion: "Sundove", variant: "sd-gift" }), SP, 0);
  const pad = (list: Unit[], n: number): (Unit | null)[] => [...list, ...Array<null>(n).fill(null)].slice(0, n);
  const base: RunState = {
    ...s, rank: o.rank ?? "A0-1", phase: "prep", interlude: undefined, plane: o.plane, node: o.node, level: 10, xp: 0, gold: 50, hp: 100, streak: 0,
    environment: { name: "Test bench", effect: "" }, strategies: [], on: pad(o.on, 4), off: pad(o.off ?? [], 6), bench: Array<null>(9).fill(null), bag: [], affixes: [],
    encounter: null, nodeOpponent: "Strifront Legion", offers: {}, nextUid: 9000,
  };
  return { ...base, ...(typeof o.extra === "function" ? o.extra(base) : o.extra) };
}

// Squads. A: early and weak. B: a mid-run board. C: a late, strong board. None has a summon Bond.
const squadA = () => ({ on: [U(1, "Feixiao"), U(2, "Welt")], off: [U(3, "Natasha")] });
const squadB = () => ({ on: [U(1, "Kafka"), U(2, "Feixiao", 2), U(3, "Welt", 2)], off: [U(4, "Natasha", 2), U(5, "Luocha")] });
const squadC = () => ({ on: [U(1, "Kafka", 3), U(2, "Feixiao", 3), U(3, "Welt", 3), U(4, "Luocha", 3)], off: [U(5, "Natasha", 3)] });
const lucky = () => ({ on: [U(1, "Kafka", 1, ["Lucky Clover", "Lucky Clover"]), U(2, "Feixiao", 2, ["Lucky Clover", "Lucky Clover"]), U(3, "Welt", 2)], off: [U(4, "Natasha", 2), U(5, "Luocha")] });
// Elation boards.
const bond3 = () => ({ on: [U(1, "Silver Wolf LV.999", 2), U(2, "Aventurine • Waveflair", 2), U(3, "Feixiao", 2)], off: [U(4, "Sparxie", 2)] });
const bond5 = (stars: 1 | 2 | 3 = 2, swItems: string[] = []) => ({ on: [U(1, "Silver Wolf LV.999", stars, swItems), U(2, "Aventurine • Waveflair", stars), U(3, "Sparkle", stars)], off: [U(4, "Sparxie", stars), U(5, "Yao Guang", stars)] });
const AHA_BASICS = { aha: { items: ["Roller Skates", "Folding Knife", "Lucky Clover"] } };
// Express boards: four Trailblaze Silver Rail members.
const rail = (stars: 1 | 2 | 3 = 2, whistle = false) => ({ on: [U(1, "Welt", stars), U(2, "Himeko • Nova", stars, whistle ? [EXPRESS_ITEM] : [])], off: [U(3, "March 7th (The Hunt)", stars), U(4, "Sunday", stars)] });
const tsr = (more: Partial<TsrState>): { tsr: TsrState } => ({ tsr: { ...emptyTsr(), ...more } });
const FORWARD2 = tsr({ express: 2, enh: { fuel: 1, rail: 1, spd: 0 }, consumed: 90, tp: 30, earned: 120, best: 4 });

const sc = (name: string, family: Family, about: string, o: () => Board): Scenario => ({ name, family, about, state: () => board(name, o()) });

/** The scenarios, in the order they are always played. Add new ones at the end of their family's block or the file moves for no reason. */
export const SCENARIOS: Scenario[] = [
  // ---- (a) main: no Elation, no Express
  sc("main-combat-p1", "main", "Combat node, First Plane, an early board", () => ({ plane: 0, node: 3, ...squadA() })),
  sc("main-strategy-p1", "main", "Strategy node fight, First Plane", () => ({ plane: 0, node: 2, ...squadA() })),
  sc("main-combat-p1-elite", "main", "last Combat node of the First Plane (elites, second wave)", () => ({ plane: 0, node: 5, ...squadB() })),
  sc("main-reward-p1", "main", "Reward node: no countdown, gold and ores", () => ({ plane: 0, node: 1, ...squadA() })),
  sc("main-encounter-easy", "main", "Encounter node at A2, the easy fight", () => ({ rank: "A2-1", plane: 0, node: 6, ...squadB(), extra: { encounter: "easy" } })),
  // Stage 3 kit sizes: ticks 2 and 3 lose, so use the next win to keep the equipment settlement checks.
  sc("main-encounter-hard", "main", "Encounter node at A2, the hard fight", () => ({ rank: "A2-1", plane: 0, node: 6, ...squadB(), extra: { encounter: "hard", tick: 4 } })),
  sc("main-boss-p1", "main", "Boss node, First Plane (2 phases)", () => ({ plane: 0, node: 8, ...squadB() })),
  sc("main-boss-p3", "main", "Boss node, Third Plane (3 phases), the last node of the run: won inside the last 100 Action Value (Ultimate Instant)", () => ({ plane: 2, node: 6, on: [U(1, "Feixiao", 3), U(2, "Welt", 3), U(3, "Luocha", 3)], off: [U(4, "Natasha", 3)] })),
  sc("main-boss-p3-rewards", "main", "the same Boss won at once (3-star Kafka's entry move), with after-fight rewards: Victory Commendation, Surplus Value, Cost Control, Cleared With No DMG Taken", () => ({ plane: 2, node: 6, ...squadC(), extra: { hp: 55, advantage: ["victory"], strategies: [strat("Surplus Value"), strat("Cost Control"), strat("Cleared With No DMG Taken")] } })),
  sc("main-revive35-falls", "main", "A3: a killing blow costs 35 Action Value; a fragile board that falls several times to a fast Boss (Boss and Third Plane Enhancement)", () => ({ rank: "A3-1", plane: 2, node: 6, on: [U(1, "Welt"), U(2, "March 7th (The Hunt)")], off: [U(3, "Natasha")], extra: { affixes: ["Boss Enhancement", "Third Plane Enhancement"] } })),
  sc("main-boss-p3-loss", "main", "a lost Boss fight: falls, Squad HP lost, the win streak ends", () => ({ plane: 2, node: 6, ...squadA(), extra: { streak: 3 } })),
  sc("main-star-shifting", "main", "Star Shifting: the 1-cost character fights at 3-star", () => ({ plane: 0, node: 3, on: [U(1, "Welt"), U(2, "Feixiao")], off: [U(3, "Natasha")], extra: { strategies: [strat("Star Shifting")] } })),
  sc("main-natural-3star", "main", "the same board with a real 3-star Welt and no Strategy", () => ({ plane: 0, node: 3, on: [U(1, "Welt", 3), U(2, "Feixiao")], off: [U(3, "Natasha")] })),
  sc("main-ftl-4star-page", "main", "Faster-Than-Light Promotion on a character whose page lists 4-star values (Welt)", () => ({ plane: 0, node: 3, on: [U(1, "Welt"), U(2, "Feixiao")], off: [U(3, "Natasha")], extra: { strategies: [strat("Faster-Than-Light Promotion")] } })),
  sc("main-ftl-no-4star-page", "main", "Faster-Than-Light Promotion on a character with no 4-star values (March 7th, Off-Field)", () => ({ plane: 0, node: 3, on: [U(1, "Feixiao")], off: [U(2, "March 7th (The Hunt)"), U(3, "Natasha")], extra: { strategies: [strat("Faster-Than-Light Promotion")] } })),
  sc("main-wrong-placement", "main", "an On-Field character placed Off-Field (Kafka, wearing Weapon Master)", () => ({ plane: 0, node: 5, on: [U(1, "Feixiao", 2), U(2, "Welt", 2)], off: [U(3, "Kafka", 2, ["Weapon Master"]), U(4, "Natasha", 2)] })),
  sc("main-store-stats", "main", "Trailblaze Store SPD, DMG Mitigation and Lucky Strike purchases (no Express)", () => ({ plane: 1, node: 0, ...squadB(), extra: tsr({ stats: { spd: 12, mitigation: 30, lucky: 12 } }) })),
  sc("main-summons-dot-quintet", "main", "Bond summons: Crimson Thorns (DoT 3) and the Quintet Joint (High-Cloud Quintet 5)", () => ({ plane: 1, node: 3, on: [U(1, "Kafka", 2), U(2, "Serval", 2), U(3, "Feixiao", 2), U(4, "Robin", 2)], off: [U(5, "Huohuo", 2), U(6, "Jade", 2)] })),
  sc("main-quintet-level2", "main", "the Quintet Joint at Bond level 2", () => ({ plane: 0, node: 3, on: [U(1, "Feixiao", 2), U(2, "Robin", 2)], off: [U(3, "Natasha")] })),
  sc("main-twin-dragons", "main", "Twin Dragons' Call: Dan Heng • Permansor Terrae joins Off-Field with copied equipment", () => ({ plane: 1, node: 0, on: [U(1, "Dan Heng • Imbibitor Lunae", 2, ["Folding Knife", "Roller Skates"]), U(2, "Feixiao", 2)], off: [U(3, "Natasha", 2)] })),
  sc("main-belobog-robot", "main", "Mr. Yang's Belobog Robot", () => ({ plane: 0, node: 5, ...squadB(), extra: (s) => ({ escapade: s.escapade ? { ...s.escapade, variant: "my-robot" } : undefined }) })),
  sc("main-adjacent-kit", "main", "kits that hit one target and its adjacent targets (Serval, Kafka)", () => ({ plane: 0, node: 3, on: [U(1, "Serval", 2), U(2, "Kafka")], off: [U(3, "Natasha")] })),
  sc("main-overkill", "main", "a board far stronger than the node: single-target hits carry over", () => ({ plane: 0, node: 3, on: [U(1, "Feixiao", 3), U(2, "Luocha", 3)] })),
  sc("main-affix-showdown-boss", "main", "Showdown Impending at a Boss node (countdown −30)", () => ({ rank: "A2-1", plane: 0, node: 8, ...squadB(), extra: { affixes: ["Showdown Impending"] } })),
  sc("main-affix-showdown-encounter", "main", "Showdown Impending at an Encounter node (countdown +20)", () => ({ rank: "A2-1", plane: 0, node: 6, ...squadB(), extra: { affixes: ["Showdown Impending"], encounter: "easy" } })),
  sc("main-affix-brawl-combat", "main", "Satisfying Brawl at a Combat node (countdown −30)", () => ({ rank: "A2-1", plane: 0, node: 3, ...squadB(), extra: { affixes: ["Satisfying Brawl"] } })),
  sc("main-affix-brawl-boss", "main", "Satisfying Brawl at a Boss node (countdown +20)", () => ({ rank: "A2-1", plane: 0, node: 8, ...squadB(), extra: { affixes: ["Satisfying Brawl"] } })),
  sc("main-affix-jail", "main", "Get Out of Jail Free Card", () => ({ rank: "A2-1", plane: 0, node: 5, ...squadB(), extra: { affixes: ["Get Out of Jail Free Card"] } })),
  sc("main-lucky-items", "main", "Lucky Strike Rate from equipment", () => ({ rank: "A2-1", plane: 0, node: 5, ...lucky() })),
  sc("main-affix-lost-luck", "main", "the same board under Lost Luck", () => ({ rank: "A2-1", plane: 0, node: 5, ...lucky(), extra: { affixes: ["Lost Luck"] } })),
  sc("main-affix-lead-by-example", "main", "Lead by Example", () => ({ rank: "A2-1", plane: 0, node: 5, ...squadB(), extra: { affixes: ["Lead by Example"] } })),
  // Tick 6 is a roll on which the Time Assassin spawns (it has a 50% chance); the early board lets both assassins attack.
  // Tick 7 (stage 3): at tick 6, with the stage 3 generic Energy, Welt's Ultimate at 99 AV defeats the Time Assassin
  // before its first turn, and the board no longer shows what it is for. Tick 7 is the next one whose fight has both.
  // Stage 3 kit sizes: tick 7 kills the Squad Life Assassin early. At 8 both charges land.
  sc("main-affix-time-assassin", "main", "Time Assassin and Squad Life Assassin at a Combat node: countdown and Squad HP lost to their attacks", () => ({ rank: "A2-1", plane: 0, node: 3, ...squadA(), extra: { affixes: ["Time Assassin", "Squad Life Assassin"], tick: 8 } })),
  sc("main-ore-on-kill", "main", "settlement: an ore chance per defeated enemy", () => ({ plane: 0, node: 3, ...squadB(), extra: { oreOnKill: 0.5 } })),

  // ---- (b) Elation: no Express
  sc("elation-pearl", "elation", "Pearl alone (no Elation Bond): her Elation Skill and Repellency", () => ({ plane: 0, node: 5, on: [U(1, "Kafka"), U(2, "Feixiao", 2)], off: [U(3, "Pearl", 2)] })),
  sc("elation-yao-guang", "elation", "Yao Guang with one more Elation character (Bond not active): extra Aha turn, Great Boon", () => ({ plane: 1, node: 0, on: [U(1, "Silver Wolf LV.999"), U(2, "Feixiao", 2)], off: [U(3, "Yao Guang", 2)] })),
  sc("elation-bond3-aha1", "elation", "Elation Bond 3: 1-star Aha with three basic pieces", () => ({ plane: 1, node: 0, ...bond3(), extra: AHA_BASICS })),
  sc("elation-bond5-aha2", "elation", "Elation Bond 5: 2-star Aha with an advanced piece", () => ({ plane: 1, node: 3, ...bond5(), extra: { aha: { items: ["Roller Skates", "Lucky Clover", "Firestorm Surge"] } } })),
  sc("elation-silver-wolf-mmr", "elation", "Silver Wolf LV.999 at 3 stars with Awesome Shades: Hidden MMR", () => ({ plane: 1, node: 3, ...bond5(3, ["Awesome Shades Lv. 2"]), extra: AHA_BASICS })),
  sc("elation-malevolent-smirk", "elation", "Malevolent Smirk against the Bond 5 board", () => ({ rank: "A2-1", plane: 1, node: 3, ...bond5(), extra: { ...AHA_BASICS, affixes: ["Malevolent Smirk"] } })),
  sc("elation-sparkle-laughter", "elation", "Sparkle only: no Elation Skill users, so Aha uses Let There Be Laughter", () => ({ plane: 0, node: 3, on: [U(1, "Sparkle", 2), U(2, "Feixiao")] })),
  sc("elation-bond5-boss-early-win", "elation", "a strong Bond 5 board at the First Plane Boss: the fight ends long before the countdown", () => ({ plane: 0, node: 8, ...bond5(3), extra: AHA_BASICS })),

  // ---- (c) Express: no Elation
  sc("express-warp", "express", "Astral Express, warp!: one crash at the start", () => ({ plane: 0, node: 5, ...rail(), extra: tsr({ express: 1, best: 4 }) })),
  sc("express-forward2-fuel-rail", "express", "Forward II with Fuel and Light Rail", () => ({ plane: 1, node: 0, ...rail(), extra: FORWARD2 })),
  sc("express-forward2-early-win", "express", "Forward II on a board that wins early", () => ({ plane: 0, node: 3, ...rail(3), extra: FORWARD2 })),
  sc("express-forward4-spd", "express", "Forward IV with an SPD Boost", () => ({ plane: 2, node: 3, ...rail(3), extra: tsr({ express: 4, levelTen: true, enh: { fuel: 0, rail: 0, spd: 1 }, consumed: 200, tp: 300, earned: 500, best: 10 }) })),
  sc("express-whistle", "express", "Trailblaze's Whistle on top of Forward II", () => ({ plane: 1, node: 3, ...rail(2, true), extra: FORWARD2 })),
  sc("express-whistle-only", "express", "Trailblaze's Whistle with no Express bought", () => ({ plane: 0, node: 5, ...rail(2, true) })),
  sc("express-forward2-boss", "express", "Forward II with Fuel and Light Rail at the Second Plane Boss", () => ({ plane: 1, node: 6, ...rail(3), extra: FORWARD2 })),
];

// --------------------------------------------------------------------------------------------- recording a scenario

/** The Strength side of the assembly (teamPower), kept apart from the fight input so a change to one shows as such. */
function strengthOf(tp: ReturnType<typeof teamPower>) {
  const el = tp.elation;
  const fighter = (p: typeof tp.per[number]) => ({
    uid: p.uid, name: p.name, place: p.place, permanentStar: p.permanentStar, combatStar: p.combatStar,
    eligible: p.eligible, ownStrength: p.ownStrength, sources: p.sources, offense: p.offense, defense: p.defense,
    referenceSpd: p.referenceSpd, spd: p.spd, power: p.power, noBonds: p.noBonds, plot: p.plot, stats: p.stats,
  });
  return {
    power: tp.power, raw: tp.raw, bonus: tp.bonus, idle: tp.idle,
    bonds: tp.bonds.map((b) => ({ name: b.bond.name, count: b.count, level: b.active?.count ?? 0 })),
    per: tp.per.map(fighter),
    summons: tp.summons.map((m) => ({ name: m.name, bond: m.bond, spd: m.spd, share: m.share, power: m.power, character: m.character ?? null, fighter: m.fighter && fighter(m.fighter) })),
    express: tp.express, robot: tp.robot, store: tp.store,
    rules: tp.rules ? { enemyMult: tp.rules.enemyMult, reviveCut: tp.rules.reviveCut, starUp: tp.rules.starUp, notes: tp.rules.notes } : null,
    // Preparation information only (ElationPrep). What Elation does is in the fight's own events and the report.
    elation: { active: el.active, ahaSpd: el.ahaSpd, participants: el.participants, punchlineStart: el.punchlineStart, hiddenMmrStart: el.hiddenMmrStart ?? null, turnsEstimate: el.turnsEstimate, bond: el.bond },
    hiddenMmr: tp.per.filter((p) => p.hiddenMmr).map((p) => ({ name: p.name, tiers: p.hiddenMmr })),
    ahaStar: tp.ahaStar,
  };
}

/** What battle() left behind: the settled result. */
function afterOf(after: RunState, before: RunState) {
  return {
    phase: after.phase, result: after.result, plane: after.plane, node: after.node, tick: after.tick,
    gold: after.gold, hp: after.hp, maxHp: after.maxHp ?? null, streak: after.streak, level: after.level, xp: after.xp, bag: after.bag,
    trailblazePower: after.tsr ? { tp: after.tsr.tp, earned: after.tsr.earned, consumed: after.tsr.consumed } : null,
    stats: after.stats, log: after.log.slice(before.log.length), note: after.note,
  };
}

export interface ScenarioRecord {
  name: string; family: Family; about: string;
  state: { seed: string; tick: number; rank: string; plane: number; node: number; kind: NodeKind; affixes: string[]; enemyLevel: number; boost: { atk: number; hp: number; spd: number }; frenzied: boolean; weak: number; deployed: { name: string; stars: number; place: "on" | "off"; items: string[] }[] };
  strength: ReturnType<typeof strengthOf>;
  /** The assembled fight input, rebuilt the way battle() builds it. */
  input: FightIn;
  /** True when playing `input` again gives exactly the fight battle() reported. */
  inputReplays: boolean;
  report: Omit<BattleReport, "timeline">;
  /** The full fight output; it is also the timeline the page shows. */
  fight: FightOut;
  after: ReturnType<typeof afterOf>;
}

export function recordScenario(scn: Scenario): ScenarioRecord {
  const s0 = scn.state();
  const after = battle(s0, SP);
  const report = after.last;
  if (after === s0 || !report?.timeline) throw new Error(`${scn.name}: no fight was played (${after.note ?? "no note"})`);
  // battle() advances the tick, measures the win chance, then assembles and plays the fight with that tick's RNG.
  const [s1, rng] = step(s0);
  const kind = nodeKind(s1);
  const tp = teamPower(s1, SP);
  const built = buildFight(s1, SP, tp, kind, rng, !!report.trotter);
  const replay = simulateFight(built.input, rng);
  const fight = plainFight(report.timeline as FightOut);
  const { timeline: _timeline, ...rest } = report;
  void _timeline;
  const deployed = [...s0.on.map((u) => ({ u, place: "on" as const })), ...s0.off.map((u) => ({ u, place: "off" as const }))].flatMap(({ u, place }) => (u ? [{ name: u.name, stars: u.stars, place, items: u.items }] : []));
  return {
    name: scn.name, family: scn.family, about: scn.about,
    state: { seed: s0.seed, tick: s0.tick, rank: s0.rank, plane: s0.plane, node: s0.node, kind, affixes: s0.affixes ?? [], enemyLevel: built.level, boost: built.boost, frenzied: built.frenzied, weak: built.weak, deployed },
    strength: strengthOf(tp),
    input: built.input,
    inputReplays: stable(plainFight(replay)) === stable(fight),
    report: rest, fight, after: afterOf(after, s0),
  };
}

// --------------------------------------------------------------------------------------------- engine-only cases

export interface EngineCase { name: string; about: string; seed: string; input: FightIn }
const hit = (mult: number, target: Hit["target"], count = 1): Hit => ({ mult, target, count, stat: "ATK", raw: mult });
const brutes = (n: number, hp: number, atk: number, spd = 100) => Array.from({ length: n }, (_, i) => fe(`Brute ${i}`, hp, { atk, spd }));

/** Hand-written fights for simulateFight() alone: nothing of the run is involved. */
export const ENGINE_CASES: EngineCase[] = [
  { name: "engine-waves-win", about: "two waves, an On-Field and an Off-Field attacker", seed: "cw3:engine:waves",
    input: { allies: [fa("Striker", 900), fa("Support", 400, 0.2, { place: "off" })], enemies: waves5(400), limit: 300, reviveCost: 15, boss: false } },
  { name: "engine-flat-loss", about: "a reference fight (no luck, no spread) that runs out of time", seed: "cw3:engine:flat",
    input: { allies: [fa("Lone", 150)], enemies: [fe("Wall", 40000, { boss: true, phases: 2 })], limit: 300, reviveCost: 15, boss: true, flat: true } },
  { name: "engine-boss-phases-instant", about: "a 3-phase boss that lasts into the last 100 Action Value (Ultimate Instant)", seed: "cw3:engine:boss",
    input: { allies: [fa("Ace", 1400, 0.3, { profile: { ult: { cost: 120, aoe: false } } }), fa("Medic", 500, 0, { place: "off", profile: { heal: 0.1 } })], enemies: [fe("Tyrant", 26000, { boss: true, phases: 3, atk: 420, spd: 130 })], limit: 450, reviveCost: 15, boss: true } },
  { name: "engine-penalty-past-limit", about: "killing blows whose penalty is larger than the time left", seed: "cw3:engine:penalty",
    input: { allies: [fa("Glass", 300, 0, { maxHp: 200 }), fa("Glass II", 300, 0, { maxHp: 200 })], enemies: brutes(2, 9000, 900, 160), limit: 120, reviveCost: 35, boss: false } },
  { name: "engine-adjacent-kill", about: "a move on one target and its adjacent targets, where the main hit kills", seed: "cw3:engine:adjacent",
    input: { allies: [fa("Cleaver", 1000, 0, { profile: { moves: { turn: [hit(2, "one"), hit(1, "adjacent")] } } })], enemies: [fe("Left", 1500), fe("Mid", 1500), fe("Right", 1500), fe("Far", 3000, { wave: 2 })], limit: 300, reviveCost: 15, boss: false } },
  { name: "engine-jail-multi-hit", about: "Get Out of Jail Free Card against a move of four hits", seed: "cw3:engine:jail",
    input: { allies: [fa("Flurry", 900, 0, { profile: { moves: { turn: [hit(0.5, "one", 4)] } } })], enemies: waves5(1200), limit: 300, reviveCost: 15, boss: false, affixes: ["Get Out of Jail Free Card"] } },
  { name: "engine-overkill-lead-lucky", about: "overkill carried to the next enemy, with Lucky Strikes and Lead by Example", seed: "cw3:engine:overkill",
    input: { allies: [fa("Crusher", 6000, 0, { lucky: 0.4, luckyDmg: 0.5 }), fa("Second", 800)], enemies: waves5(1500), limit: 300, reviveCost: 15, boss: false, affixes: ["Lead by Example"] } },
  { name: "engine-elation-helpers", about: "the Elation Bond's Aha and an Elation character played by the engine, a helper that strikes once (SPD 0) and one that acts (SPD 300)", seed: "cw3:engine:helpers",
    input: {
      allies: [fa("Sparxie", 600, 0, { lucky: 0.2, luckyDmg: 0.3 }), fa("Crash", 2500, 0, { summon: { emoji: "🚂", bond: "Test", spd: 0 } }), fa("Drone", 300, 0, { summon: { emoji: "🤖", bond: "Test", spd: 300 } }), fa("Aha", 0, 0, { summon: { emoji: "🎭", bond: "Elation", spd: 0, once: "bond:Elation" } })],
      enemies: waves5(1800), limit: 300, reviveCost: 15, boss: false,
      elation: { aha: 3, bond: { star: 2, strength: 0.16, dmg: 0.08, lucky: 0.08, luckyDmg: 0.08, spdAmp: 0 }, base: [6000, 0, 0, 0], ahaBase: 6000, cartridge: 1 },
    } },
  { name: "engine-assassins-no-penalty", about: "Time and Squad Life Assassins, and a character whose falls cost no time", seed: "cw3:engine:assassins",
    input: { allies: [fa("Blade", 700, 0, { maxHp: 400, profile: { noPenalty: true } }), fa("Guard", 500, 0, { maxHp: 900 })], enemies: [...brutes(3, 2500, 600), fe("Time Assassin", 1500, { atk: 0, assassin: "time" }), fe("Squad Life Assassin", 1500, { atk: 0, assassin: "squad" })], limit: 300, reviveCost: 15, boss: false } },
  { name: "engine-delay-freeze-affixes", about: "affixes that delay, freeze and stall the squad", seed: "cw3:engine:delays",
    input: { allies: [fa("One", 800, 0.5, { maxHp: 500 }), fa("Two", 700, 0, { maxHp: 500 })], enemies: brutes(5, 3000, 500), limit: 300, reviveCost: 15, boss: false, affixes: ["Heavy Footfall", "Cryogenic Hibernation", "Overheat Protection", "It's A Trap", "Stalled on Repeat"] } },
];

export interface EngineRecord { name: string; about: string; seed: string; input: FightIn; fight: FightOut }
export const recordEngine = (c: EngineCase): EngineRecord => ({ name: c.name, about: c.about, seed: c.seed, input: c.input, fight: plainFight(simulateFight(c.input, createRng(c.seed))) });

// --------------------------------------------------------------------------------------------- whole runs

type Driver = (onBattle: (after: RunState, before: RunState) => void) => RunState;
export const WHOLE_RUNS: { name: string; about: string; play: Driver }[] = [
  { name: "run-s3-smart", about: 'autoplay("s3") on the small pack PACK at A0-1 with the buying policy', play: (on) => autoplay("s3", "A0-1", true, on) },
  { name: "run-full47", about: 'playFull47(): seed "full47" on P47 with the Trailblaze Store, a Voyage Companion and Plot Armor', play: (on) => playFull47(false, on) },
];

const plainState = (s: RunState): RunState => (s.last?.timeline ? { ...s, last: { ...s.last, timeline: plainFight(s.last.timeline as FightOut) } } : s);

export function recordRun(run: (typeof WHOLE_RUNS)[number]) {
  const battles: Json[] = [];
  const final = run.play((after, before) => {
    const r = after.last;
    if (after === before || !r) return;
    const f = r.timeline as FightOut | undefined;
    battles.push(canon({
      at: `P${before.plane + 1}-${before.node + 1}`, kind: r.kind, won: r.won, chance: r.chance, power: r.power, enemy: r.enemy, cleared: r.cleared, hpLost: r.hpLost, earned: r.gold,
      end: f?.end ?? null, limit: f?.limit ?? null, kills: f?.kills ?? null, falls: f?.falls ?? null, penalty: f?.penalty ?? null,
      gold: after.gold, hp: after.hp, streak: after.streak, level: after.level, bag: after.bag.length, trailblazePower: after.tsr?.tp ?? null, fight: f ? shaOf(plainFight(f)) : null,
    }));
  });
  return {
    name: run.name, about: run.about, battles,
    final: { phase: final.phase, result: final.result, plane: final.plane, node: final.node, tick: final.tick, hp: final.hp, gold: final.gold, level: final.level, streak: final.streak, stats: final.stats, trailblazePower: final.tsr?.tp ?? null, state: shaOf(plainState(final)) },
  };
}
export type RunRecord = ReturnType<typeof recordRun>;

// --------------------------------------------------------------------------------------------- the golden file

export interface Golden { scenarios: ScenarioRecord[]; engine: EngineRecord[]; runs: RunRecord[] }
/** Everything the golden file holds, always played in this order: scenarios as listed, engine cases, whole runs. */
export const GOLDEN_ORDER = ["SCENARIOS in listed order (battle, then the input rebuilt and replayed)", "ENGINE_CASES in listed order", "WHOLE_RUNS in listed order"];
export function buildGolden(): Golden {
  return { scenarios: SCENARIOS.map(recordScenario), engine: ENGINE_CASES.map(recordEngine), runs: WHOLE_RUNS.map(recordRun) };
}

const n1 = (x: number | null) => (x === null ? "none" : (Math.round(x * 10) / 10).toString());
const scenarioLine = (r: ScenarioRecord) => `${r.name} | ${r.state.kind} P${r.state.plane + 1}-${r.state.node + 1} ${r.state.rank} | ${r.report.won ? "won" : "lost"} | cleared ${n1(r.fight.cleared * 100)}% | end ${n1(r.fight.end)} of ${n1(r.fight.limit)} | kills ${r.fight.kills} | falls ${r.fight.falls} | penalty ${n1(r.fight.penalty)} | events ${r.fight.events.length}`;
const engineLine = (r: EngineRecord) => `${r.name} | ${r.fight.won ? "won" : "lost"} | cleared ${n1(r.fight.cleared * 100)}% | end ${n1(r.fight.end)} of ${n1(r.fight.limit)} | kills ${r.fight.kills} | falls ${r.fight.falls} | penalty ${n1(r.fight.penalty)} | events ${r.fight.events.length}`;

/**
 * The golden file's text: an index for readers, what moved since the frozen 2.0.1 baseline, then every record in
 * order, numbers in full. Ends with a newline.
 */
export function goldenText(g: Golden, sinceBaseline: Since | null): string {
  const part = (key: string, v: unknown, expand: number) => ` ${JSON.stringify(key)}: ${pretty(canon(v), expand, " ")}`;
  return `{\n${[
    part("format", 1, 0),
    part("about", "Currency Wars golden fights. Written by cw-golden.test.ts; never edit by hand. See docs/CURRENCY_WARS_STAGE1.md.", 0),
    part("index", [...g.scenarios.map(scenarioLine), ...g.engine.map(engineLine), ...g.runs.map((r) => `${r.name} | ${r.battles.length} fights | ${r.final.result ?? r.final.phase} | HP ${r.final.hp}`)], 1),
    part("since 2.0.1", sinceBaseline, 3),
    part("scenarios", g.scenarios, 4),
    part("engine", g.engine, 4),
    part("runs", g.runs, 4),
  ].join(",\n")}\n}\n`;
}

// --------------------------------------------------------------------------------------------- results and the baseline

/**
 * One entry per record for the frozen baseline. `results` are the plain outcomes (they keep their meaning when a later
 * task adds fields to the input or to events); `sha256` is a hash of each part of the full record, which moves on any
 * change at all, a new field included.
 */
export function summaries(g: Golden) {
  const fightOf = (f: FightOut, allies: FightIn["allies"], enemies: FightIn["enemies"]) => ({
    won: f.won, cleared: f.cleared, end: f.end, limit: f.limit, kills: f.kills, falls: f.falls, penalty: f.penalty, squadHpHits: f.squadHpHits, ultimates: f.ultimates, breaks: f.breaks,
    dealt: allies.map((a, i): [string, number] => [a.name, f.dealt[i] ?? 0]), enemyHp: enemies.reduce((n, e) => n + e.hp, 0),
  });
  return {
    scenarios: g.scenarios.map((r) => ({
      name: r.name, family: r.family, kind: r.state.kind, events: r.fight.events.length, inputReplays: r.inputReplays,
      sha256: { record: shaOf(r), strength: shaOf(r.strength), input: shaOf(r.input), fight: shaOf(r.fight), report: shaOf(r.report), after: shaOf(r.after) },
      results: {
        ...fightOf(r.fight, r.input.allies, r.input.enemies),
        reportWon: r.report.won, chance: r.report.chance, power: r.report.power, enemy: r.report.enemy, hpLost: r.report.hpLost, earned: r.report.gold, ores: r.report.ores, item: r.report.item ?? null,
        express: r.report.express ?? null, elation: r.report.elation ?? null,
        gold: r.after.gold, hp: r.after.hp, streak: r.after.streak, bag: r.after.bag, trailblazePower: r.after.trailblazePower,
      },
    })),
    engine: g.engine.map((r) => ({ name: r.name, events: r.fight.events.length, sha256: { record: shaOf(r), input: shaOf(r.input), fight: shaOf(r.fight) }, results: fightOf(r.fight, r.input.allies, r.input.enemies) })),
    runs: g.runs.map((r) => {
      const { state, ...final } = r.final;
      const wins = r.battles.filter((b) => b !== null && typeof b === "object" && !Array.isArray(b) && b.won === true).length;
      return { name: r.name, sha256: { record: shaOf(r), state }, results: { fights: r.battles.length, wins, final } };
    }),
  };
}
export type Summaries = ReturnType<typeof summaries>;

interface Row { name: string; results: unknown }
export interface Moved { same: number; moved: string[]; added: string[]; removed: string[] }
/** Which records' plain results differ from an older list: "name: the fields that moved". */
function movedRows(was: Row[], now: Row[]): Moved {
  const old = new Map(was.map((r) => [r.name, canon(r.results)]));
  const names = new Set(now.map((r) => r.name));
  const out: Moved = { same: 0, moved: [], added: [], removed: was.filter((r) => !names.has(r.name)).map((r) => r.name) };
  for (const r of now) {
    const a = old.get(r.name), b = canon(r.results);
    if (a === undefined) { out.added.push(r.name); continue; }
    const fields = a !== null && b !== null && typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)
      ? [...new Set([...Object.keys(a), ...Object.keys(b)])].sort().filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]))
      : JSON.stringify(a) === JSON.stringify(b) ? [] : ["results"];
    if (fields.length) out.moved.push(`${r.name}: ${fields.join(", ")}`); else out.same++;
  }
  return out;
}
/**
 * What the current fights do differently from the frozen 2.0.1 baseline, by plain results. It is part of the golden
 * file, so a record that starts or stops matching 2.0.1 shows there. Scenario names start with their family.
 */
export function since(baseline: Summaries, now: Summaries) {
  return { scenarios: movedRows(baseline.scenarios, now.scenarios), engine: movedRows(baseline.engine, now.engine), runs: movedRows(baseline.runs, now.runs) };
}
export type Since = ReturnType<typeof since>;

/** The cohort of the existing clear-rate test: seeds s0 to s39 at A0-1 on PACK, with and without the buying policy. */
export const COHORT_SEEDS = Array.from({ length: 40 }, (_, i) => `s${i}`);
export function clearCohort(smart: boolean) {
  const runs = COHORT_SEEDS.map((seed) => { const s = autoplay(seed, "A0-1", smart); return { seed, result: s.result, phase: s.phase, plane: s.plane, node: s.node, hp: s.hp, wins: s.stats.wins, losses: s.stats.losses }; });
  const cleared = runs.filter((r) => r.result === "cleared").length;
  return { cleared, of: runs.length, rate: cleared / runs.length, allOver: runs.every((r) => r.phase === "over"), runs };
}

/** fightOdds (30 replays) for every scenario's board, in the listed order. */
export const oddsTable = () => SCENARIOS.map((scn) => ({ name: scn.name, n: 30, ...fightOdds(scn.state(), SP, 30) }));

export const LAB_BOARDS: { name: string; level: number; board: { name: string; stars: number; place: "on" | "off" }[] }[] = [
  { name: "low", level: 5, board: [{ name: "Welt", stars: 1, place: "on" }, { name: "Feixiao", stars: 1, place: "on" }, { name: "Natasha", stars: 1, place: "off" }] },
  { name: "mid", level: 7, board: [{ name: "Kafka", stars: 1, place: "on" }, { name: "Feixiao", stars: 2, place: "on" }, { name: "Welt", stars: 2, place: "on" }, { name: "Natasha", stars: 2, place: "off" }, { name: "Luocha", stars: 1, place: "off" }] },
  { name: "high", level: 9, board: [{ name: "Kafka", stars: 3, place: "on" }, { name: "Feixiao", stars: 3, place: "on" }, { name: "Welt", stars: 3, place: "on" }, { name: "Natasha", stars: 3, place: "off" }, { name: "Luocha", stars: 3, place: "off" }] },
];
export const LAB_RANKS = ["A0-1", "A2-1"];
/** teamLab (30 replays, seed "team-lab") for each board at each rank: boards in the listed order, ranks inside. */
export const labTable = () => LAB_BOARDS.flatMap((b) => LAB_RANKS.map((rank) => ({ board: b.name, rank, level: b.level, n: 30, seed: "team-lab", rows: teamLab(SP, b.board, rank, b.level, 30, "team-lab") })));

// --------------------------------------------------------------------------------------------- saved runs

/**
 * Three values a browser could hold under the saved-run key, made by the untouched 2.0.1 code from playFull47():
 * the board before a fight, the state right after it (result phase, with report and timeline), and a damaged copy.
 * The fight is the first one on the Second Plane that ends in the result phase (else the last such fight).
 */
export function savedRuns() {
  const pairs: { before: RunState; after: RunState }[] = [];
  playFull47(false, (after, before) => { pairs.push({ before, after }); });
  const ok = pairs.filter((p) => p.after.phase === "result" && !!p.after.last?.timeline && p.after.last.kind !== "Reward");
  const pick = ok.find((p) => p.before.plane === 1) ?? ok[ok.length - 1];
  if (!pick) throw new Error("playFull47 has no fight that ends in the result phase");
  const bad = JSON.parse(JSON.stringify(pick.after)) as Record<string, unknown>;
  const last = bad.last as Record<string, unknown>;
  delete bad.bench; delete bad.stats; delete bad.strategies;
  bad.on = null; bad.off = "oops"; bad.shop = [null, { name: 7 }]; bad.bag = { 0: "Folding Knife" }; bad.tsr = { tp: "many" }; bad.log = "lost"; bad.hp = "full";
  bad.last = { ...last, gold: null, enemies: "none", timeline: { events: [{ t: "soon", kind: 5 }, null], units: null, end: "never" } };
  return {
    at: `P${pick.before.plane + 1}-${pick.before.node + 1}`, kind: pick.after.last!.kind,
    prep: JSON.stringify(pick.before), result: JSON.stringify(pick.after), unusable: JSON.stringify(bad),
    damage: ["bench, stats and strategies removed", "on is null, off and log are strings, hp is a string", "shop holds a slot whose name is a number", "bag is an object, not a list", "tsr.tp is a string", "last.gold is null, last.enemies is a string", "last.timeline has a non-event, a null event, no units and a string for end"],
  };
}
/** A saved run as file text: the value as the code made it (key order kept), one timeline event per line. */
export const savedText = (json: string): string => `${pretty(JSON.parse(json) as Json, 4)}\n`;

// --------------------------------------------------------------------------------------------- the frozen baseline

/** The order the baseline was measured in, in one test worker that had run no fight before. */
export const MEASURE_ORDER = [
  `1. buildGolden() with an empty kit cache: ${GOLDEN_ORDER.join("; ")}`,
  "2. clearCohort(true): autoplay(seed) for s0 to s39 in that order, A0-1, with the buying policy",
  "3. clearCohort(false): the same seeds in the same order without the buying policy",
  "4. oddsTable(): fightOdds(n = 30) for every scenario's board in the listed order",
  "5. labTable(): teamLab(n = 30, seed \"team-lab\") for LAB_BOARDS in the listed order, LAB_RANKS inside each",
  "6. buildGolden() a second time (the kit cache now full), compared with the first",
  "7. kitCacheOrder(): four profileFactor() calls",
  "8. savedRuns(): playFull47(false), then battle() on the saved preparation state after a JSON round trip, then the damaged copy",
];

/**
 * Defect 13 probe. In 2.0.1 the key rounded enemy SPD to the nearest 10 while the measurement used exact SPD.
 * Whichever SPD was asked first decided the answer for both. The two
 * kits fight the same way (`taunt: false` changes nothing) and differ only so each has its own cache entries.
 */
export function kitCacheOrder() {
  const ctx = (enemySpd: number) => ({ limit: 300, spd: 0, boss: false, enemySpd });
  const kit: Profile = { counter: { mult: 1 } }, twin: Profile = { counter: { mult: 1 }, taunt: false };
  const a96 = profileFactor(kit, ctx(96)), a104 = profileFactor(kit, ctx(104));
  const b104 = profileFactor(twin, ctx(104)), b96 = profileFactor(twin, ctx(96));
  return {
    about: "profileFactor({ counter: { mult: 1 } }, { limit: 300, spd: 0, boss: false, enemySpd }) for enemy SPD 96 and 104, asked in both orders (the second order on a twin kit with its own cache entries).",
    askedFirst96: { at96: a96, at104: a104 }, askedFirst104: { at104: b104, at96: b96 },
    dependsOnOrder: a96 !== b96 || a104 !== b104,
  };
}

const tried = (f: () => unknown): string => { try { f(); return "returned"; } catch (e) { return `threw ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`; } };

/**
 * Everything baseline-2.0.1.json holds, measured from the code as it is now, in MEASURE_ORDER. `g` must be the first
 * buildGolden() of the worker. Used once, on the untouched 2.0.1 code; the file is never written again. Later tasks
 * can call the parts (clearCohort, oddsTable, labTable) to compare with it.
 */
export function measureBaseline(g: Golden, header: { [key: string]: Json }) {
  const first = summaries(g);
  const smart = clearCohort(true);
  const passive = clearCohort(false);
  const odds = oddsTable();
  const lab = labTable();
  const second = summaries(buildGolden());
  const parts = (a: Record<string, string>, b: Record<string, string>) => Object.keys(a).filter((k) => a[k] !== b[k]);
  const differs = [
    ...first.scenarios.flatMap((r, i) => { const p = parts(r.sha256, second.scenarios[i].sha256); return p.length ? [`${r.name}: ${p.join(", ")}`] : []; }),
    ...first.engine.flatMap((r, i) => { const p = parts(r.sha256, second.engine[i].sha256); return p.length ? [`${r.name}: ${p.join(", ")}`] : []; }),
    ...first.runs.flatMap((r, i) => { const p = parts(r.sha256, second.runs[i].sha256); return p.length ? [`${r.name}: ${p.join(", ")}`] : []; }),
  ];
  const kitCache = kitCacheOrder();
  const saved = savedRuns();
  const replayed = battle(JSON.parse(saved.prep) as RunState, P47);
  const bad = JSON.parse(saved.unusable) as RunState;
  const body = {
    format: 1,
    about: "Currency Wars as played by the untouched 2.0.1 code. Frozen: recorded once and never rewritten. See docs/CURRENCY_WARS_STAGE1.md.",
    ...header,
    order: MEASURE_ORDER,
    golden: {
      about: "The first golden-fights.json. `records` are its complete records as 2.0.1 played them (every assembled input, fight, event and report, in the layout of golden-fights.json). `sha256` is the hash of `records`. `summaries` are worked out from the records: per record, the plain results and a hash of each part.",
      sha256: shaOf({ scenarios: g.scenarios, engine: g.engine, runs: g.runs }),
      inputDoesNotReplay: first.scenarios.filter((r) => !r.inputReplays).map((r) => r.name),
      summaries: first,
      records: { scenarios: g.scenarios, engine: g.engine, runs: g.runs },
    },
    orderDependence: {
      about: "Defect 13. `differs`: records whose hash differs when the same golden build runs a second time in the same worker (kit cache full instead of empty), with the parts that differ; an empty list means these fights did not happen to meet the defect. `kitCache` shows it directly.",
      differs,
      kitCache,
    },
    clearRates: {
      about: "The cohort of the test \"a sensible player usually clears A0 and a passive one doesn't\" in currencywars-run.test.ts: PACK, A0-1, seeds s0 to s39.",
      asserted: { smart: "rate > 0.5", passive: "rate < 0.2" },
      smart, passive,
    },
    fightOdds: odds,
    teamLab: lab,
    savedRuns: {
      about: "saved-runs-2.0.1/: prep.json is the run before a fight, result-with-report.json the state right after it, unusable.json a damaged copy of the latter.",
      at: saved.at, kind: saved.kind, damage: saved.damage,
      sha256: { prep: shaOf(JSON.parse(saved.prep)), result: shaOf(JSON.parse(saved.result)), unusable: shaOf(JSON.parse(saved.unusable)) },
      prepReplaysToResult: JSON.stringify(replayed) === saved.result,
      unusableAt201: { teamPower: tried(() => teamPower(bad, P47)), battle: tried(() => battle({ ...bad, phase: "prep" }, P47)), fightOdds: tried(() => fightOdds(bad, P47, 2)) },
    },
  };
  return { doc: { ...body, sha256: shaOf(body) }, saved };
}
/**
 * The baseline file's text. Its parts are opened four levels deep; `golden.records` is laid out as golden-fights.json
 * lays out the same records (one event per line), so the two files can be read side by side.
 */
export function baselineText(doc: unknown): string {
  type Obj = { [key: string]: Json };
  const isObj = (v: Json): v is Obj => v !== null && typeof v === "object" && !Array.isArray(v);
  const open = (v: Obj, indent: string, each: (key: string, value: Json, inner: string) => string) =>
    `{\n${Object.keys(v).map((k) => `${indent} ${JSON.stringify(k)}: ${each(k, v[k], `${indent} `)}`).join(",\n")}\n${indent}}`;
  const top = canon(doc);
  if (!isObj(top)) throw new Error("the baseline is an object");
  return `${open(top, "", (k, v, i) => (k === "golden" && isObj(v)
    ? open(v, i, (k2, v2, i2) => (k2 === "records" && isObj(v2) ? open(v2, i2, (_k3, v3, i3) => pretty(v3, 4, i3)) : pretty(v2, 3, i2)))
    : pretty(v, 4, i)))}\n`;
}
