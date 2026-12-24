/**
 * The fixture-cohort player: packs.ts `autoplay` with the pack as an argument (the same choices in the same order), and
 * the 40-seed A0-1 cohort it plays. Shared by cw-stage3-live.test.ts (which records it) and cw-stage3-cohorts.test.ts
 * (which asserts on it live).
 */
import { chooseProtagonist, eligible } from "../../../currencywars/plotArmor";
import { advance, battle, chooseEnvironment, choosePlotArmor, newRun, pickStrategy, pickSupply, pickTea, skipSupply, type RunState } from "../../../currencywars/run";
import type { CwPack } from "../../../currencywars/sim";
import type { Cohort } from "./measurements";
import { prepare } from "./packs";
import { COHORT_SEEDS } from "./scenarios";

export function autoplayOn(pack: CwPack, seed: string, smart: boolean, rank = "A0-1"): RunState {
  let s = newRun(pack, seed, rank);
  for (let guard = 0; guard < 600 && s.phase !== "over"; guard++) {
    if (s.phase === "environment") s = chooseEnvironment(s, pack, 0);
    else if (s.phase === "teaBreak") s = pickTea(s, pack, 0);
    else if (s.phase === "plotArmor") s = s.plotArmor!.current!.uid === undefined ? chooseProtagonist(s, pack, eligible(s)[0].uid) : choosePlotArmor(s, pack, 0);
    else if (s.phase === "strategy") s = pickStrategy(s, pack, 0);
    else if (s.phase === "supply") { const n = pickSupply(s, pack, 0); s = n.phase === "supply" ? skipSupply(n, pack) : n; }
    else if (s.phase === "encounter") s = { ...s, phase: "prep", encounter: "easy" };
    else if (s.phase === "result") s = advance(s, pack);
    else { if (smart) s = prepare(s, pack); s = battle(s, pack); }
  }
  return s;
}

export function cohortOn(pack: CwPack, smart: boolean): Cohort {
  const runs = COHORT_SEEDS.map((seed) => { const s = autoplayOn(pack, seed, smart); return { seed, result: s.result, phase: s.phase, plane: s.plane, node: s.node, hp: s.hp, wins: s.stats.wins, losses: s.stats.losses }; });
  const cleared = runs.filter((r) => r.result === "cleared").length;
  return { cleared, of: runs.length, rate: cleared / runs.length, allOver: runs.every((r) => r.phase === "over"), runs };
}
