/**
 * Currency Wars 3.0, stage 2, task 1: what the countdown correction did on its own (defect 10).
 *
 * fixtures/cw/clear-rates-stage2-countdown.json is a historical record, measured twice with the same code below:
 *   "before": on the code as stage 1 left it (commit 794b0a9), where the countdown was the wiki's Action Value × 2;
 *   "after":  right after the countdown became the wiki's Action Value itself, with no other change and no coefficient
 *             touched.
 * Each holds the smart and passive clear rates over seeds s0 to s39 at A0-1 and the assembled enemy HP of fixed boards
 * on every plane and combat node kind.
 *
 * The file is frozen. The tests below check that it has not been edited (a hash of its content, pinned here) and that
 * it says what it should. cw-stage3-live.test.ts measures the same boards and cohorts on the current code.
 *
 * Recording was a one-time act, guarded twice: it needs CW_STAGE2_COUNTDOWN_RECORD=before|after, and it refuses to
 * write a part the file already has. With the file complete, setting the variable only makes this test fail.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { changeOf, hpRows, measure, ORDER, type CountdownRecord as Doc, type Part } from "./fixtures/cw/measurements";
import { canon, pretty, shaOf, shaText, type Json } from "./fixtures/cw/scenarios";

const FILE = join(fileURLToPath(new URL("./fixtures/cw/", import.meta.url)), "clear-rates-stage2-countdown.json");
const RECORD = process.env.CW_STAGE2_COUNTDOWN_RECORD;

/** sha256 of the frozen file's content (everything but its own `sha256` field). It never changes. */
const COUNTDOWN_SHA256 = "4d6e75f35d9665628214b1f9a471a58f61adf579c47c585514f316f27ae66d76";

const ABOUT = "Currency Wars 3.0 stage 2, task 1 (defect 10): the smart and passive clear rates over seeds s0 to s39 at A0-1 (PACK) and the assembled enemy HP of fixed boards (the scenario pack SP), measured before and after the countdown became the wiki's Action Value instead of twice that. Nothing else changed between the two and no coefficient was retuned. Recorded once by cw-stage2-measurements.test.ts and frozen; later code is not expected to reproduce it. See docs/CURRENCY_WARS_STAGE2.md.";

const read = (): Doc => JSON.parse(readFileSync(FILE, "utf8")) as Doc;
function text(doc: Doc): string {
  const part = (p: Part) => `{\n  "code": ${JSON.stringify(p.code)},\n  "clearRates": ${pretty(canon(p.clearRates), 3, "  ")},\n  "enemyHp": ${pretty(canon(p.enemyHp), 1, "  ")}\n }`;
  const lines = [` "format": ${doc.format}`, ` "about": ${JSON.stringify(doc.about)}`, ` "order": ${pretty(canon(doc.order), 1, " ")}`];
  if (doc.before) lines.push(` "before": ${part(doc.before)}`);
  if (doc.after) lines.push(` "after": ${part(doc.after)}`);
  if (doc.change !== undefined) lines.push(` "change": ${pretty(doc.change, 3, " ")}`);
  if (doc.sha256) lines.push(` "sha256": ${JSON.stringify(doc.sha256)}`);
  return `{\n${lines.join(",\n")}\n}\n`;
}

const stableJson = (v: unknown) => JSON.stringify(canon(v));

describe("Currency Wars stage 2: the countdown change, measured alone (frozen)", () => {
  it.runIf(!!RECORD)("records one part, once", () => {
    const doc: Doc = existsSync(FILE) ? read() : { format: 1, about: ABOUT, order: ORDER };
    if (doc.sha256) expect.fail("clear-rates-stage2-countdown.json is complete and frozen. It is never recorded again: unset CW_STAGE2_COUNTDOWN_RECORD.");
    if (RECORD === "before") {
      if (doc.before) expect.fail("the \"before\" part is already recorded");
      doc.before = measure("stage 1 as merged (commit 794b0a9): countdown = the table's Action Value × RULES.cycles (2)");
    } else if (RECORD === "after") {
      if (!doc.before) expect.fail("record the \"before\" part first, on the code before the countdown change");
      doc.after = measure("the same code with the countdown change alone: countdown = the table's Action Value");
      doc.change = changeOf(doc.before!, doc.after);
      doc.sha256 = shaOf({ format: doc.format, about: doc.about, order: doc.order, before: doc.before, after: doc.after, change: doc.change });
    } else expect.fail(`CW_STAGE2_COUNTDOWN_RECORD is "before" or "after", not "${RECORD}"`);
    writeFileSync(FILE, text(doc), "utf8");
  }, 600_000);

  it.skipIf(!!RECORD)("the frozen file has not been edited", () => {
    const { sha256, ...rest } = read();
    expect(shaOf(rest)).toBe(sha256);
    expect(sha256).toBe(COUNTDOWN_SHA256);
  });

  it.skipIf(!!RECORD)("it holds both measurements of the same cohorts and boards, and the change follows from them", () => {
    const doc = read();
    const before = doc.before!, after = doc.after!;
    for (const p of [before, after]) {
      for (const c of [p.clearRates.smart, p.clearRates.passive]) {
        expect(c.runs.map((r) => r.seed)).toEqual(Array.from({ length: 40 }, (_, i) => `s${i}`));
        expect(c.of).toBe(40);
        expect(c.cleared).toBe(c.runs.filter((r) => r.result === "cleared").length);
        expect(c.allOver).toBe(true);
      }
    }
    expect(hpRows(after).map((r) => [r.at, r.kind, r.enemies])).toEqual(hpRows(before).map((r) => [r.at, r.kind, r.enemies]));
    expect(stableJson(doc.change)).toBe(stableJson(changeOf(before, after)));
    // Before: stage 1's numbers (34 of 40 with the buying policy, 0 of 40 without).
    expect([before.clearRates.smart.cleared, before.clearRates.passive.cleared]).toEqual([34, 0]);
  });

  it.skipIf(!!RECORD)("only the countdown moved: enemy HP follows it exactly and nothing else about a board changed", () => {
    const doc = read();
    const was = hpRows(doc.before!), now = hpRows(doc.after!);
    expect(now.length).toBeGreaterThan(20);
    now.forEach((a, i) => {
      const b = was[i];
      // The node's strength (the difficulty curve) is untouched.
      expect(a.strength, a.at).toBe(b.strength);
      if (a.kind === "Reward") {
        // No countdown, before or after: the same enemies.
        expect([a.countdown, a.limit, a.enemyHp], a.at).toEqual([null, null, b.enemyHp]);
        return;
      }
      // The countdown is the wiki's table value where it was twice that, and no affix is on these boards.
      expect(a.countdown, a.at).toEqual({ base: b.countdown!.base / 2, affix: 0, limit: b.countdown!.limit / 2 });
      expect(a.limit, a.at).toBe(a.countdown!.limit);
      // Enemy HP is linear in the countdown's base (fight/opposition.ts), so it halves with it.
      expect(a.enemyHp / b.enemyHp, a.at).toBeCloseTo(0.5, 12);
    });
    // Every plane and every combat node kind is there.
    const seen = new Set(now.map((r) => `${r.at.split(" ")[1].slice(0, 2)} ${r.kind}`));
    for (const plane of ["P1", "P2", "P3"]) for (const kind of ["Strategy", "Combat", "Encounter", "Boss"]) expect(seen.has(`${plane} ${kind}`), `${plane} ${kind}`).toBe(true);
    expect(now.map((r) => r.countdown?.base ?? null).filter((x, i, all) => x !== null && all.indexOf(x) === i).sort()).toEqual([100, 125, 150, 180]);
  });
});

// --------------------------------------------------------------------------------------------- the end of stage 2

const FINAL_FILE = join(fileURLToPath(new URL("./fixtures/cw/", import.meta.url)), "clear-rates-stage2-final.json");
interface FrozenFinal {
  final: Part;
  fixtureCohort: { clearRates: Part["clearRates"] };
  "since the countdown change alone": Json;
}

/** Cleared runs of 40 with the buying policy: stage 1, the countdown change alone, the end of stage 2. */
const FINAL_SMART = [34, 12, 12];
/** Cleared runs of 40 on the stage 2 fixture pack: with the buying policy, and without. */
const FIXTURE_CLEARS = [37, 0];

describe("Currency Wars stage 2: the final measurements, on the frozen boards and seeds", () => {
  it.skipIf(!!RECORD)("clear-rates-stage2-final.json is frozen at the end of stage 2", () => {
    const text = readFileSync(FINAL_FILE, "utf8").replace(/\r\n/g, "\n");
    expect(shaText(text)).toBe("7acee2a3ff5bb2d08fb46fe15182a83e9c7acfea7e66c7787e7d70b44a82ca3c");
  });

  it.skipIf(!!RECORD)("the boards and the seeds are the frozen ones, and what moved since the countdown change is stated", () => {
    const frozen = read(), alone = frozen.after!;
    const doc = JSON.parse(readFileSync(FINAL_FILE, "utf8")) as FrozenFinal;
    const { final, fixtureCohort } = doc;
    expect(doc["since the countdown change alone"]).toEqual(changeOf(alone, final));
    // Like for like: the same seeds in the same order, and the same boards with the same enemies.
    for (const c of [final.clearRates.smart, final.clearRates.passive, fixtureCohort.clearRates.smart, fixtureCohort.clearRates.passive]) {
      expect(c.runs.map((r) => r.seed)).toEqual(alone.clearRates.smart.runs.map((r) => r.seed));
      expect([c.of, c.allOver, c.cleared]).toEqual([40, true, c.runs.filter((r) => r.result === "cleared").length]);
    }
    expect(hpRows(final).map((r) => [r.at, r.kind, r.enemies])).toEqual(hpRows(alone).map((r) => [r.at, r.kind, r.enemies]));
    // The countdown, the node's strength and the assembled enemy HP of every board are what the countdown change
    // alone left: nothing after it resized a node. (Stage 2 changed no coefficient; stage 3 retunes.)
    hpRows(final).forEach((f, i) => {
      const a = hpRows(alone)[i];
      expect([f.countdown, f.limit, f.strength], f.at).toEqual([a.countdown, a.limit, a.strength]);
      expect(f.enemyHp, f.at).toBe(a.enemyHp);
    });
    // The cohorts, as numbers: stage 1, the countdown change alone, and the end of stage 2.
    expect([frozen.before!.clearRates.smart.cleared, alone.clearRates.smart.cleared, final.clearRates.smart.cleared]).toEqual(FINAL_SMART);
    expect([frozen.before!.clearRates.passive.cleared, alone.clearRates.passive.cleared, final.clearRates.passive.cleared]).toEqual([0, 0, 0]);
    expect([fixtureCohort.clearRates.smart.cleared, fixtureCohort.clearRates.passive.cleared]).toEqual(FIXTURE_CLEARS);
  });
});
