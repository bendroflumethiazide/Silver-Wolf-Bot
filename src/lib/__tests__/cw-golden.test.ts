/**
 * Currency Wars golden fights (3.0, stage 1).
 *
 * - golden-fights.json holds every scenario, engine case and whole run of fixtures/cw/scenarios.ts as the code plays
 *   them now: the assembled input, the full fight with its timeline, the battle report and what battle() left behind.
 *   The comparison is exact. After a change that moves a fight on purpose, rewrite the file with
 *   CW_GOLDEN_UPDATE=1 (for example `CW_GOLDEN_UPDATE=1 npx vitest run src/lib/__tests__/cw-golden.test.ts`), read
 *   the diff, and say in the stage 3 notes why it moved. The file's "since 2.0.1" part lists the records
 *   whose results no longer match the frozen baseline.
 * - baseline-2.0.1.json and saved-runs-2.0.1/ were recorded once from the untouched 2.0.1 code and are frozen: nothing
 *   here writes them, and the tests below fail if they are edited. How they were recorded is in the stage document.
 * - clear-rates-stage1.json is frozen at 4eb808d. cw-stage3-live.test.ts measures these same cases on current code.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { advance, battle, deployed, type RunState } from "../currencywars/run";
import { P47 } from "./fixtures/cw/packs";
import {
  buildGolden, canon, ELATION_UNITS, ENGINE_CASES, EXPRESS_ITEM, firstDiff, goldenText, SCENARIOS,
  shaOf, shaText, since, stable, summaries, WHOLE_RUNS,
  type Golden, type Json, type Summaries,
} from "./fixtures/cw/scenarios";
import { rateInputs, type Rates } from "./fixtures/cw/measurements";

const DIR = fileURLToPath(new URL("./fixtures/cw/", import.meta.url));
const GOLDEN_FILE = join(DIR, "golden-fights.json");
/** File text with the line ends git may have changed on checkout put back. */
const read = (name: string): string => readFileSync(join(DIR, name), "utf8").replace(/\r\n/g, "\n");
const UPDATE = process.env.CW_GOLDEN_UPDATE === "1";

/** sha256 of baseline-2.0.1.json's content. The file is frozen; this never changes. */
const BASELINE_SHA256 = "bb22f8c2f368b23f391d06947aebdabd012842bd7dbbb94ec42a03a246916c8a";

interface Baseline extends Rates {
  format: number; sha256: string;
  /** `records`: the complete first golden records, as 2.0.1 played them. `summaries` and `sha256` are worked out from them. */
  golden: { sha256: string; inputDoesNotReplay: string[]; summaries: Summaries; records: Golden };
  savedRuns: { sha256: { prep: string; result: string; unusable: string } };
}
let baselineFile: Baseline | undefined;
const baseline = (): Baseline => (baselineFile ??= JSON.parse(read("baseline-2.0.1.json")) as Baseline);

// Preserve the frozen baseline's build order. Task 8 tests cache independence separately.
let golden: Golden;
beforeAll(() => { golden = buildGolden(); }, 120_000);

describe("Currency Wars golden fights", () => {
  it("lists its scenarios in three families that do not mix", () => {
    const names = [...SCENARIOS.map((s) => s.name), ...ENGINE_CASES.map((c) => c.name), ...WHOLE_RUNS.map((r) => r.name)];
    expect(new Set(names).size).toBe(names.length);
    // One block per family, in a fixed order.
    const blocks = SCENARIOS.map((s) => s.family).filter((f, i, all) => f !== all[i - 1]);
    expect(blocks).toEqual(["main", "elation", "express"]);
    for (const scn of SCENARIOS) {
      expect(scn.name.startsWith(`${scn.family}-`), scn.name).toBe(true);
      const s = scn.state();
      const elation = deployed(s).some((u) => ELATION_UNITS.includes(u.name)) || !!s.aha?.items.length;
      const express = !!s.tsr?.express || deployed(s).some((u) => u.items.includes(EXPRESS_ITEM));
      expect(elation, `${scn.name}: Elation`).toBe(scn.family === "elation");
      expect(express, `${scn.name}: Express`).toBe(scn.family === "express");
    }
  });

  it("plays every scenario, engine case and whole run exactly as recorded", () => {
    const text = goldenText(golden, since(baseline().golden.summaries, summaries(golden)));
    // Only the explicit flag writes the file. A missing file fails and stays missing, so it can never be replaced by accident.
    if (UPDATE) { writeFileSync(GOLDEN_FILE, text, "utf8"); return; }
    if (!existsSync(GOLDEN_FILE)) expect.fail("golden-fights.json is missing. Restore it from the repository; only CW_GOLDEN_UPDATE=1 records it again from the current code.");
    const was = read("golden-fights.json");
    if (was === text) return;
    // Name the records that moved and the first difference in each (the full text is too long to print).
    const old = JSON.parse(was) as { [key: string]: Json }, now = JSON.parse(text) as { [key: string]: Json };
    const lines: string[] = [];
    for (const key of [...new Set([...Object.keys(old), ...Object.keys(now)])].sort()) {
      const a = old[key] ?? null, b = now[key] ?? null;
      if (Array.isArray(a) && Array.isArray(b) && (key === "scenarios" || key === "engine" || key === "runs")) {
        const nameOf = (x: Json) => (x !== null && typeof x === "object" && !Array.isArray(x) && typeof x.name === "string" ? x.name : "?");
        const byName = new Map(a.map((x) => [nameOf(x), x]));
        for (const x of b) { const w = byName.get(nameOf(x)); const d = w === undefined ? "new record" : firstDiff(w, x); if (d) lines.push(`${nameOf(x)}: ${d}`); byName.delete(nameOf(x)); }
        for (const gone of byName.keys()) lines.push(`${gone}: no longer played`);
      } else { const d = firstDiff(a, b, `$.${key}`); if (d) lines.push(d); }
    }
    expect.fail(`golden-fights.json no longer matches (${lines.length} difference${lines.length === 1 ? "" : "s"}). If the change is intended, rewrite it with CW_GOLDEN_UPDATE=1 and say why in the stage 3 notes.\n${lines.slice(0, 80).join("\n")}`);
  });

  it("records every scenario in the listed order, and each recorded input replays the reported fight", () => {
    expect(stable(golden.scenarios.map((r) => r.name))).toBe(stable(SCENARIOS.map((s) => s.name)));
    // The recorded input is the one the reported fight was played from: playing it again gives exactly that fight.
    // If assembly changes, recordScenario() has to follow it; a rewrite of the golden file cannot accept an input that does not.
    for (const r of golden.scenarios) expect(r.inputReplays, `${r.name}: the rebuilt input no longer replays the fight battle() reported`).toBe(true);
  });
});

describe("Currency Wars 2.0.1 baseline (frozen)", () => {
  it("baseline-2.0.1.json has not been edited", () => {
    const { sha256, ...rest } = baseline();
    expect(shaOf(rest)).toBe(sha256);
    expect(sha256).toBe(BASELINE_SHA256);
  });

  it("the baseline holds the complete original golden records, and its summaries are worked out from them", () => {
    const { records, summaries: kept, sha256, inputDoesNotReplay } = baseline().golden;
    expect(records.scenarios.length).toBe(48);
    expect(records.engine.length).toBe(10);
    expect(records.runs.length).toBe(2);
    expect(shaOf(records)).toBe(sha256);
    expect(stable(summaries(records))).toBe(stable(kept));
    // Complete, not digests: every scenario has its board, Strength, assembled input, report, settled result and all its events.
    for (const r of records.scenarios) {
      for (const part of ["state", "strength", "input", "report", "fight", "after"] as const) expect(r[part], `${r.name}.${part}`).toBeTruthy();
      expect(r.input.allies.length, r.name).toBeGreaterThan(0);
      expect(r.input.enemies.length, r.name).toBeGreaterThan(0);
      expect(r.fight.events.length, r.name).toBeGreaterThan(0);
    }
    for (const r of records.engine) expect(r.fight.events.length, r.name).toBeGreaterThan(0);
    expect(inputDoesNotReplay).toEqual([]);
    expect(records.scenarios.every((r) => r.inputReplays)).toBe(true);
  });

  it("the runs saved by 2.0.1 have not been edited", () => {
    const want = baseline().savedRuns.sha256;
    expect(shaOf(JSON.parse(read("saved-runs-2.0.1/prep.json")))).toBe(want.prep);
    expect(shaOf(JSON.parse(read("saved-runs-2.0.1/result-with-report.json")))).toBe(want.result);
    expect(shaOf(JSON.parse(read("saved-runs-2.0.1/unusable.json")))).toBe(want.unusable);
  });

  it("a 2.0.1 run saved in preparation can fight, and one saved on the result page can move on", () => {
    const prep = JSON.parse(read("saved-runs-2.0.1/prep.json")) as RunState;
    expect(prep.phase).toBe("prep");
    const fought = battle(prep, P47);
    expect(fought).not.toBe(prep);
    expect(fought.last?.timeline).toBeTruthy();
    const result = JSON.parse(read("saved-runs-2.0.1/result-with-report.json")) as RunState;
    expect(result.phase).toBe("result");
    expect(result.last?.timeline?.events.length).toBeGreaterThan(0);
    const next = advance(result, P47);
    expect([next.plane, next.node]).not.toEqual([result.plane, result.node]);
    // The damaged copy is still JSON, and is not a run: loading it safely is task 9 (savedRun.ts).
    const bad = canon(JSON.parse(read("saved-runs-2.0.1/unusable.json"))) as { [key: string]: Json };
    expect(Array.isArray(bad.on)).toBe(false);
    expect(bad.bench).toBeUndefined();
  });
});

it("clear-rates-stage1.json is frozen with the original seeds, odds boards and team lab inputs", () => {
  const text = read("clear-rates-stage1.json");
  expect(shaText(text)).toBe("49f17289a29c79c097a50b6025515ba1566509d6c2f274ec0b13b9ac955a5de8");
  const rates = JSON.parse(text) as Rates;
  expect(rateInputs(rates)).toEqual(rateInputs(baseline()));
  expect(rates.clearRates.smart.allOver && rates.clearRates.passive.allOver).toBe(true);
});
