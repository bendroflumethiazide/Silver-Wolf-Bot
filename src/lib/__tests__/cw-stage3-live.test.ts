/**
 * Current code on the historical seeds and boards. Only the two stage 3 records can be written here.
 * Run with CW_GOLDEN_UPDATE=1 to record an intentional change, then inspect the diff and explain it
 * in the stage 3 notes. The stage 1 and 2 tests separately check the historical files and their hashes.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { kitSizeCacheSize, profileFactor, resetKitSizeCache } from "../currencywars/engine";
import { KIT_SIZE_CAPACITY } from "../currencywars/fight/kitSize";
import { chooseProtagonist, eligible } from "../currencywars/plotArmor";
import { advance, battle, chooseEnvironment, choosePlotArmor, newRun, pickStrategy, pickSupply, pickTea, skipSupply, type RunState } from "../currencywars/run";
import type { CwPack } from "../currencywars/sim";
import { prepare } from "./fixtures/cw/packs";
import { STAGE2_PACK } from "./fixtures/cw/roster-stage2";
import { buildGolden, canon, clearCohort, COHORT_SEEDS, firstDiff, labTable, MEASURE_ORDER, oddsTable, pretty, stable, type Json } from "./fixtures/cw/scenarios";
import { changeOf, hpRows, measure, ORDER, points, rateInputs, type Cohort, type CountdownRecord, type Rates } from "./fixtures/cw/measurements";

const DIR = fileURLToPath(new URL("./fixtures/cw/", import.meta.url));
const UPDATE = process.env.CW_GOLDEN_UPDATE === "1";
function checkRecord(name: "clear-rates-stage3.json" | "boards-stage3.json", text: string) {
  const file = join(DIR, name);
  if (UPDATE) { writeFileSync(file, text, "utf8"); return; }
  if (!existsSync(file)) expect.fail(name + " is missing. Restore it from the repository or record with CW_GOLDEN_UPDATE=1.");
  const diff = firstDiff(JSON.parse(readFileSync(file, "utf8")) as Json, JSON.parse(text) as Json);
  if (diff) expect.fail(name + " changed. Investigate first. Record intentional changes with CW_GOLDEN_UPDATE=1 and document why.\n" + diff);
}

const moved = (before: number, after: number) => ({ before, after });

/** The frozen cohorts and boards on the current code, in the baseline's order (after the golden build), next to 2.0.1. */
function ratesNow(was: Rates) {
  const smart = clearCohort(true), passive = clearCohort(false);
  const odds = oddsTable(), lab = labTable();
  const where = (r: Cohort["runs"][number]) => (r.result === "cleared" ? `cleared with ${r.hp} HP` : `${r.result ?? r.phase} at P${r.plane + 1}-${r.node + 1}`);
  const cohort = (before: Cohort, after: Cohort) => ({
    before: { cleared: before.cleared, of: before.of, rate: before.rate }, after: { cleared: after.cleared, of: after.of, rate: after.rate },
    points: points(before.rate, after.rate),
    resultChanged: after.runs.flatMap((r, i) => (r.result === before.runs[i].result ? [] : [`${r.seed}: ${where(before.runs[i])} -> ${where(r)}`])),
  });
  const oddsRows = odds.map((r, i) => ({ r, b: was.fightOdds[i] }));
  const labRows = lab.flatMap((l, i) => l.rows.map((r, j) => ({ at: `${l.board} ${l.rank} P${r.plane + 1} ${r.kind}`, r, b: was.teamLab[i].rows[j] })));
  return {
    format: 1,
    about: "Stage 3 on the frozen 2.0.1 seeds and boards. Recorded by cw-stage3-live.test.ts with CW_GOLDEN_UPDATE=1.",
    order: MEASURE_ORDER.slice(0, 5),
    "against 2.0.1": {
      about: "`points` are percentage points of the clear rate or the win share (after minus before). Rows that did not move are counted, not listed.",
      clearRates: { smart: cohort(was.clearRates.smart, smart), passive: cohort(was.clearRates.passive, passive) },
      fightOdds: {
        same: oddsRows.filter(({ r, b }) => stable(r) === stable(b)).length,
        moved: oddsRows.filter(({ r, b }) => stable(r) !== stable(b)).map(({ r, b }) => ({ name: r.name, points: points(b.win, r.win), win: moved(b.win, r.win), cleared: moved(b.cleared, r.cleared), falls: moved(b.falls, r.falls), end: moved(b.end, r.end) })),
      },
      teamLab: {
        same: labRows.filter(({ r, b }) => stable(r) === stable(b)).length,
        moved: labRows.filter(({ r, b }) => stable(r) !== stable(b)).map(({ at, r, b }) => ({ at, points: points(b.win, r.win), win: moved(b.win, r.win), cleared: moved(b.cleared, r.cleared), falls: moved(b.falls, r.falls) })),
      },
    },
    clearRates: { smart, passive },
    fightOdds: odds,
    teamLab: lab,
  };
}
type LiveRates = ReturnType<typeof ratesNow>;
const ratesText = (v: LiveRates): string => {
  const part = (key: string, x: unknown, expand: number) => ` ${JSON.stringify(key)}: ${pretty(canon(x), expand, " ")}`;
  return `{\n${[part("format", v.format, 0), part("about", v.about, 0), part("order", v.order, 1), part("against 2.0.1", v["against 2.0.1"], 4),
    part("clearRates", v.clearRates, 3), part("fightOdds", v.fightOdds, 1), part("teamLab", v.teamLab, 3)].join(",\n")}\n}\n`;
};

/** packs.ts autoplay with the pack as an argument: the same choices in the same order. */
function autoplayOn(pack: CwPack, seed: string, smart: boolean): RunState {
  let s = newRun(pack, seed, "A0-1");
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
function cohortOn(pack: CwPack, smart: boolean): Cohort {
  const runs = COHORT_SEEDS.map((seed) => { const s = autoplayOn(pack, seed, smart); return { seed, result: s.result, phase: s.phase, plane: s.plane, node: s.node, hp: s.hp, wins: s.stats.wins, losses: s.stats.losses }; });
  const cleared = runs.filter((r) => r.result === "cleared").length;
  return { cleared, of: runs.length, rate: cleared / runs.length, allOver: runs.every((r) => r.phase === "over"), runs };
}

const FINAL_ABOUT = "Stage 3 on the stage 2 boards and cohorts, including the STAGE2_PACK roster with ability pages. Recorded by cw-stage3-live.test.ts with CW_GOLDEN_UPDATE=1.";
const short = (c: Cohort) => ({ cleared: c.cleared, of: c.of, rate: c.rate });
function finalNow(frozen: CountdownRecord) {
  const final = measure("stage 3");
  const fixture = { smart: cohortOn(STAGE2_PACK, true), passive: cohortOn(STAGE2_PACK, false) };
  const stage1 = frozen.before!, alone = frozen.after!;
  return {
    format: 1, about: FINAL_ABOUT,
    order: [...ORDER, "4. cohortOn(STAGE2_PACK, true), then cohortOn(STAGE2_PACK, false): the same seeds and the same policy on the stage 2 fixture pack"],
    summary: canon({
      clearRates: {
        smart: { "stage 1": short(stage1.clearRates.smart), "countdown alone": short(alone.clearRates.smart), final: short(final.clearRates.smart) },
        passive: { "stage 1": short(stage1.clearRates.passive), "countdown alone": short(alone.clearRates.passive), final: short(final.clearRates.passive) },
        fixture: { smart: short(fixture.smart), passive: short(fixture.passive) },
      },
      enemyHp: hpRows(final).map((f, i) => ({ at: f.at, kind: f.kind, "stage 1": hpRows(stage1)[i].enemyHp, "countdown alone": hpRows(alone)[i].enemyHp, final: f.enemyHp, "final / countdown alone": f.enemyHp / hpRows(alone)[i].enemyHp })),
    }),
    "since the countdown change alone": changeOf(alone, final),
    final,
    fixtureCohort: { pack: STAGE2_PACK.source, characters: STAGE2_PACK.characters.length, clearRates: fixture },
  };
}
type Final = ReturnType<typeof finalNow>;
const finalText = (v: Final): string => {
  const part = (key: string, x: unknown, expand: number) => ` ${JSON.stringify(key)}: ${pretty(canon(x), expand, " ")}`;
  return `{\n${[part("format", v.format, 0), part("about", v.about, 0), part("order", v.order, 1), part("summary", v.summary, 3), part("since the countdown change alone", v["since the countdown change alone"], 3),
    part("final", v.final, 3), part("fixtureCohort", v.fixtureCohort, 4)].join(",\n")}\n}\n`;
};

describe("Currency Wars stage 3 live measurements", () => {
  it("replays the original cohorts, odds and team lab with warm, empty and full kit caches", () => {
    const baseline = JSON.parse(readFileSync(join(DIR, "baseline-2.0.1.json"), "utf8")) as Rates;
    resetKitSizeCache();
    buildGolden(); // Preserve the first step of MEASURE_ORDER before measuring the cohorts.
    const now = ratesNow(baseline);
    expect(rateInputs(now)).toEqual(rateInputs(baseline));
    expect(now.clearRates.smart.allOver && now.clearRates.passive.allOver).toBe(true);
    checkRecord("clear-rates-stage3.json", ratesText(now));
    // Measured again in the same worker with the kit cache as the first measurement left it (warm, not full), then
    // from an empty cache, then with the cache filled to its capacity by other kits so every new size pushes an old
    // one out: the numbers do not depend on what ran before (defect 13).
    const warm = kitSizeCacheSize();
    expect(warm).toBeGreaterThan(0);
    expect(warm).toBeLessThan(KIT_SIZE_CAPACITY);
    const again = () => { expect(stable(clearCohort(true))).toBe(stable(now.clearRates.smart)); expect(stable(oddsTable())).toBe(stable(now.fightOdds)); };
    again();
    resetKitSizeCache();
    again();
    resetKitSizeCache();
    for (let i = 0; i < KIT_SIZE_CAPACITY; i++) profileFactor({ ult: { cost: 100, aoe: false } }, { limit: 200, spd: 100 + i / 1000, boss: false });
    expect(kitSizeCacheSize()).toBe(KIT_SIZE_CAPACITY);
    again();
    expect(kitSizeCacheSize()).toBe(KIT_SIZE_CAPACITY);
  }, 300_000);

  it("replays the stage 2 cohorts and measures enemy HP on the same boards", () => {
    const frozen = JSON.parse(readFileSync(join(DIR, "clear-rates-stage2-countdown.json"), "utf8")) as CountdownRecord;
    const alone = frozen.after!;
    resetKitSizeCache();
    const now = finalNow(frozen);
    const { final, fixtureCohort } = now;
    // Like for like: the same seeds in the same order, and the same boards with the same enemies.
    for (const c of [final.clearRates.smart, final.clearRates.passive, fixtureCohort.clearRates.smart, fixtureCohort.clearRates.passive]) {
      expect(c.runs.map((r) => r.seed)).toEqual(alone.clearRates.smart.runs.map((r) => r.seed));
      expect([c.of, c.allOver, c.cleared]).toEqual([40, true, c.runs.filter((r) => r.result === "cleared").length]);
    }
    // Stage 3 may tune enemy strength and HP. Their exact values are in the live record.
    const inputs = (p: typeof final) => hpRows(p).map((r) => [r.at, r.kind, r.enemies, r.countdown, r.limit]);
    expect(inputs(final)).toEqual(inputs(alone));
    checkRecord("boards-stage3.json", finalText(now));
  }, 300_000);
});
