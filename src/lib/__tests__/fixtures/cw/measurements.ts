/** Board definitions and comparisons shared by the frozen checks and the stage 3 live records. */
import { buildFight, chooseEnvironment, countdownPartsOf, enemyPower, newRun, nodeKind, nodeKinds, RULES, step, teamPower, type RunState, type Unit } from "../../../currencywars/run";
import { canon, clearCohort, SP, type Json, type labTable, type oddsTable } from "./scenarios";

export type Cohort = ReturnType<typeof clearCohort>;
export interface Rates {
  clearRates: { smart: Cohort; passive: Cohort };
  fightOdds: ReturnType<typeof oddsTable>;
  teamLab: ReturnType<typeof labTable>;
}

/** Inputs held fixed when comparing either set of results to the 2.0.1 baseline. */
export function rateInputs(rates: Rates) {
  return {
    smart: rates.clearRates.smart.runs.map((r) => r.seed),
    passive: rates.clearRates.passive.runs.map((r) => r.seed),
    odds: rates.fightOdds.map((r) => [r.name, r.n]),
    lab: rates.teamLab.map((l) => [l.board, l.rank, l.level, l.n, l.seed, l.rows.map((r) => [r.plane, r.kind])]),
  };
}

const RANKS = ["A0-1", "A2-1"];
const unit = (uid: number, name: string, stars: 1 | 2 | 3): Unit => {
  const c = SP.characters.find((x) => x.name === name);
  if (!c) throw new Error(`scenario pack has no character "${name}"`);
  return { uid, name, cost: c.cost, stars, items: [] };
};

/** A run in preparation at a node, with a fixed mid-run squad and nothing that changes enemies (no affix, Strategy or item). */
function boardAt(rank: string, plane: number, node: number, encounter: "easy" | "hard" | null): RunState {
  const seed = `cw3:stage2:hp:${rank}:P${plane + 1}-${node + 1}${encounter ? `:${encounter}` : ""}`;
  const s = chooseEnvironment(newRun(SP, seed, "A0-1", { companion: "Sundove", variant: "sd-gift" }), SP, 0);
  const pad = (list: Unit[], n: number): (Unit | null)[] => [...list, ...Array<null>(n).fill(null)].slice(0, n);
  return {
    ...s, rank, phase: "prep", interlude: undefined, plane, node, level: 10, xp: 0, gold: 50, hp: 100, streak: 0,
    environment: { name: "Test bench", effect: "" }, strategies: [],
    on: pad([unit(1, "Kafka", 1), unit(2, "Feixiao", 2), unit(3, "Welt", 2)], 4), off: pad([unit(4, "Natasha", 2), unit(5, "Luocha", 1)], 6),
    bench: Array<null>(9).fill(null), bag: [], affixes: [], encounter, nodeOpponent: "Strifront Legion", offers: {}, nextUid: 9000,
  };
}

/**
 * Assembled enemy HP, as battle() would build the fight: every Strategy, Combat, Encounter and Boss node of every plane
 * at A0-1 and A2-1 (an Encounter below A2 is played as a Combat node; at A2-1 both the easy and the hard fight), and one
 * Reward node as a control (it has no countdown).
 */
function hpBoards() {
  const rows: Json[] = [];
  for (const rank of RANKS) {
    RULES.planes.forEach((nodes, plane) => nodes.forEach((listed, node) => {
      if (listed === "Supply" || (listed === "Reward" && !(plane === 0 && node === 1))) return;
      for (const encounter of listed === "Encounter" && rank === "A2-1" ? (["easy", "hard"] as const) : [null]) {
        const [s, rng] = step(boardAt(rank, plane, node, encounter));
        const kind = nodeKind(s);
        const built = buildFight(s, SP, teamPower(s, SP), kind, rng);
        const hp = built.input.enemies.map((e) => e.hp);
        rows.push(canon({
          at: `${rank} P${plane + 1}-${node + 1}${encounter ? ` ${encounter}` : ""}`, listed, kind,
          lastCombat: kind === "Combat" && nodeKinds(plane, s).lastIndexOf("Combat") === node,
          countdown: countdownPartsOf(s, kind), limit: built.input.limit, strength: enemyPower(s, SP, kind),
          enemies: hp.length, enemyHp: hp.reduce((a, b) => a + b, 0), perEnemy: hp,
        }));
      }
    }));
  }
  return rows;
}

export function measure(code: string) {
  return { code, clearRates: { smart: clearCohort(true), passive: clearCohort(false) }, enemyHp: hpBoards() };
}
export type Part = ReturnType<typeof measure>;

export interface CountdownRecord { format: number; about: string; order: string[]; before?: Part; after?: Part; change?: Json; sha256?: string }
export const ORDER = ["1. clearCohort(true): autoplay(seed) for s0 to s39 in that order, A0-1, with the buying policy", "2. clearCohort(false): the same seeds without the buying policy", "3. hpBoards(): buildFight() on a fixed board at every Strategy, Combat, Encounter and Boss node of every plane, at A0-1 then A2-1, plus one Reward node"];

export const points = (before: number, after: number) => Math.round((after - before) * 10000) / 100;
const where = (r: Cohort["runs"][number]) => (r.result === "cleared" ? `cleared with ${r.hp} HP` : `${r.result ?? r.phase} at P${r.plane + 1}-${r.node + 1}`);
type HpRow = { at: string; kind: string; countdown: { base: number; affix: number; limit: number } | null; limit: number | null; enemyHp: number; strength: number; enemies: number };
export const hpRows = (p: Part) => p.enemyHp as unknown as HpRow[];

/** What moved between the two measurements, worked out from them alone. */
export function changeOf(before: Part, after: Part): Json {
  const cohort = (b: Cohort, a: Cohort) => ({
    before: { cleared: b.cleared, of: b.of, rate: b.rate }, after: { cleared: a.cleared, of: a.of, rate: a.rate }, points: points(b.rate, a.rate),
    lost: a.runs.flatMap((r, i) => (b.runs[i].result === "cleared" && r.result !== "cleared" ? [r.seed] : [])),
    gained: a.runs.flatMap((r, i) => (b.runs[i].result !== "cleared" && r.result === "cleared" ? [r.seed] : [])),
    resultChanged: a.runs.flatMap((r, i) => (where(r) === where(b.runs[i]) ? [] : [`${r.seed}: ${where(b.runs[i])} -> ${where(r)}`])),
  });
  const was = hpRows(before);
  return canon({
    clearRates: { smart: cohort(before.clearRates.smart, after.clearRates.smart), passive: cohort(before.clearRates.passive, after.clearRates.passive) },
    enemyHp: hpRows(after).map((a, i) => ({ at: a.at, kind: a.kind, countdown: { before: was[i].countdown?.base ?? null, after: a.countdown?.base ?? null }, enemyHp: { before: was[i].enemyHp, after: a.enemyHp }, ratio: a.enemyHp / was[i].enemyHp })),
  });
}
