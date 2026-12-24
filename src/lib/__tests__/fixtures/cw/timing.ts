import { chooseEnvironment, newRun, RULES, type RunState, type Unit } from "../../../currencywars/run";
import type { CwPack } from "../../../currencywars/sim";

/**
 * The two boards timed: the usual one, and the hardest node of the run (A8-1, the Plane 3 Boss). On STAGE2_PACK this
 * squad still wins it well before the countdown ends (see docs/CURRENCY_WARS_STAGE3.md, "Page timings, before").
 * `plane` counts from 0, as in the run state.
 */
export const BOARDS = [
  { label: "A0-1, Plane 2, Combat", rank: "A0-1", plane: 1, kind: "Combat" },
  { label: "A8-1, Plane 3, Boss", rank: "A8-1", plane: 2, kind: "Boss" },
] as const;

/**
 * The board: the first four roster characters (by name) that can stand On-Field, then the first six of the rest
 * that can stand Off-Field, all 2-star, each wearing one basic item and the On-Field four also an advanced one; two
 * basics in the bag; by default at the first Combat node of Plane 2 at A0-1 (ten characters at level 10 are usual there), level 10, 20 gold, the shop the seed gives.
 */
export function timingBoard(pack: CwPack, at: Partial<typeof BOARDS[number]> = {}): RunState {
  const { rank, plane, kind } = { ...BOARDS[0], ...at };
  const s0 = newRun(pack, "cw3:timing", rank);
  const s = s0.phase === "environment" && pack.environments?.length ? chooseEnvironment(s0, pack, 0) : s0;
  const info = pack.info!;
  const names = Object.keys(info).sort((a, b) => a.localeCompare(b, "en"));
  const on = names.filter((n) => info[n].field !== "off").slice(0, 4);
  const off = names.filter((n) => !on.includes(n) && info[n].field !== "on").slice(0, 6);
  const basics = (pack.equipment?.basic ?? []).map((b) => b.name);
  const advanced = (pack.equipment?.advanced ?? []).map((a) => a.name);
  const unit = (name: string, k: number): Unit => ({ uid: 900 + k, name, cost: info[name].cost, stars: 2, items: [basics[k % basics.length], ...(k < 4 ? [advanced[k % advanced.length]] : [])] });
  const node = RULES.planes[plane].findIndex((k) => k === kind);
  return {
    ...s, phase: "prep", plane, node, level: 10, gold: 20,
    on: on.map((n, k) => unit(n, k)),
    off: off.map((n, k) => unit(n, k + 4)),
    bench: Array(9).fill(null), bag: [...basics.slice(0, 2)],
  };
}
