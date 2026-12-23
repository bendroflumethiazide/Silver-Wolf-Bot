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
 * it says what it should. They do NOT compare it with what the code measures today: later tasks move fights on purpose,
 * and the current numbers live in clear-rates-stage1.json (cw-golden.test.ts).
 *
 * Recording was a one-time act, guarded twice: it needs CW_STAGE2_COUNTDOWN_RECORD=before|after, and it refuses to
 * write a part the file already has. With the file complete, setting the variable only makes this test fail.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { chooseProtagonist, eligible } from "../currencywars/plotArmor";
import {
  advance, battle, buildFight, chooseEnvironment, choosePlotArmor, countdownPartsOf, enemyPower, newRun, nodeKind, nodeKinds, pickStrategy, pickSupply, pickTea, RULES, skipSupply, step, teamPower,
  type RunState, type Unit,
} from "../currencywars/run";
import type { CwPack } from "../currencywars/sim";
import { prepare } from "./fixtures/cw/packs";
import { STAGE2_PACK } from "./fixtures/cw/roster-stage2";
import { canon, clearCohort, COHORT_SEEDS, firstDiff, pretty, shaOf, SP, type Json } from "./fixtures/cw/scenarios";

const FILE = join(fileURLToPath(new URL("./fixtures/cw/", import.meta.url)), "clear-rates-stage2-countdown.json");
const RECORD = process.env.CW_STAGE2_COUNTDOWN_RECORD;

/** sha256 of the frozen file's content (everything but its own `sha256` field). It never changes. */
const COUNTDOWN_SHA256 = "4d6e75f35d9665628214b1f9a471a58f61adf579c47c585514f316f27ae66d76";

// --------------------------------------------------------------------------------------------- the measurement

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

function measure(code: string) {
  return { code, clearRates: { smart: clearCohort(true), passive: clearCohort(false) }, enemyHp: hpBoards() };
}
type Part = ReturnType<typeof measure>;
type Cohort = Part["clearRates"]["smart"];

// --------------------------------------------------------------------------------------------- the file

interface Doc { format: number; about: string; order: string[]; before?: Part; after?: Part; change?: Json; sha256?: string }

const ABOUT = "Currency Wars 3.0 stage 2, task 1 (defect 10): the smart and passive clear rates over seeds s0 to s39 at A0-1 (PACK) and the assembled enemy HP of fixed boards (the scenario pack SP), measured before and after the countdown became the wiki's Action Value instead of twice that. Nothing else changed between the two and no coefficient was retuned. Recorded once by cw-stage2-measurements.test.ts and frozen; later code is not expected to reproduce it. See docs/CURRENCY_WARS_STAGE2.md.";
const ORDER = ["1. clearCohort(true): autoplay(seed) for s0 to s39 in that order, A0-1, with the buying policy", "2. clearCohort(false): the same seeds without the buying policy", "3. hpBoards(): buildFight() on a fixed board at every Strategy, Combat, Encounter and Boss node of every plane, at A0-1 then A2-1, plus one Reward node"];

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
const points = (before: number, after: number) => Math.round((after - before) * 10000) / 100;
const where = (r: Cohort["runs"][number]) => (r.result === "cleared" ? `cleared with ${r.hp} HP` : `${r.result ?? r.phase} at P${r.plane + 1}-${r.node + 1}`);
type HpRow = { at: string; kind: string; countdown: { base: number; affix: number; limit: number } | null; limit: number | null; enemyHp: number; strength: number; enemies: number };
const hpRows = (p: Part) => p.enemyHp as unknown as HpRow[];

/** What moved between the two measurements, worked out from them alone. */
function changeOf(before: Part, after: Part): Json {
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

/**
 * fixtures/cw/clear-rates-stage2-final.json: the same cohorts and the same boards measured on the code as it is now,
 * next to the two frozen measurements above, and one more cohort on the stage 2 fixture pack.
 *
 * Unlike the countdown file it is a living record: it is compared exactly with what the code measures on every run,
 * and CW_GOLDEN_UPDATE=1 writes it again. A movement is never a reason to retune (stage 3 does that): report it, and
 * if it is intended, write the file again and say why in docs/CURRENCY_WARS_STAGE2.md.
 *
 * "fixtureCohort" is the cohort of seeds s0 to s39 at A0-1 played on STAGE2_PACK (fixtures/cw/roster-stage2.ts): the
 * frozen cohorts' pack with the stage 2 roster and its ability pages in place of the frozen pack's characters, which
 * have base stats and no pages. It is the only cohort whose fighters have the kits this stage changed. It has no
 * earlier measurement to compare with: the pack did not exist before stage 2.
 */
const FINAL_FILE = join(fileURLToPath(new URL("./fixtures/cw/", import.meta.url)), "clear-rates-stage2-final.json");
const UPDATE = process.env.CW_GOLDEN_UPDATE === "1";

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

const FINAL_ABOUT = "Currency Wars 3.0 at the end of stage 2: the smart and passive clear rates over seeds s0 to s39 at A0-1 (PACK) and the assembled enemy HP of the fixed boards of clear-rates-stage2-countdown.json, measured on the current code, next to that file's two frozen measurements; and the same seeds played on the stage 2 fixture pack (STAGE2_PACK). Written by cw-stage2-measurements.test.ts (CW_GOLDEN_UPDATE=1) and compared exactly; never edit by hand. No difficulty value was retuned in stage 2: stage 3 does that.";
const short = (c: Cohort) => ({ cleared: c.cleared, of: c.of, rate: c.rate });
function finalNow(frozen: Doc) {
  const final = measure("the end of stage 2");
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

/** Cleared runs of 40 with the buying policy: stage 1, the countdown change alone, the end of stage 2. */
const FINAL_SMART = [34, 12, 12];
/** Cleared runs of 40 on the stage 2 fixture pack: with the buying policy, and without. */
const FIXTURE_CLEARS = [37, 0];

describe("Currency Wars stage 2: the final measurements, on the frozen boards and seeds", () => {
  let measured: Final | undefined;
  const get = () => (measured ??= finalNow(read()));
  it.skipIf(!!RECORD)("clear-rates-stage2-final.json holds what the cohorts and boards measure now", () => {
    const text = finalText(get());
    if (UPDATE) { writeFileSync(FINAL_FILE, text, "utf8"); return; }
    if (!existsSync(FINAL_FILE)) expect.fail("clear-rates-stage2-final.json is missing. Restore it from the repository; only CW_GOLDEN_UPDATE=1 measures it again.");
    const diff = firstDiff(JSON.parse(readFileSync(FINAL_FILE, "utf8")) as Json, JSON.parse(text) as Json);
    if (diff) expect.fail(`clear-rates-stage2-final.json no longer matches what the code measures. Do not retune to restore it: report the movement, and if it is intended rewrite the file with CW_GOLDEN_UPDATE=1 and say why in docs/CURRENCY_WARS_STAGE2.md.\n${diff}`);
  }, 300_000);

  it.skipIf(!!RECORD)("the boards and the seeds are the frozen ones, and what moved since the countdown change is stated", () => {
    const frozen = read(), alone = frozen.after!;
    const { final, fixtureCohort } = get();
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
    // The cohorts, as numbers: stage 1, the countdown change alone, and now.
    expect([frozen.before!.clearRates.smart.cleared, alone.clearRates.smart.cleared, final.clearRates.smart.cleared]).toEqual(FINAL_SMART);
    expect([frozen.before!.clearRates.passive.cleared, alone.clearRates.passive.cleared, final.clearRates.passive.cleared]).toEqual([0, 0, 0]);
    expect([fixtureCohort.clearRates.smart.cleared, fixtureCohort.clearRates.passive.cleared]).toEqual(FIXTURE_CLEARS);
  });
});
