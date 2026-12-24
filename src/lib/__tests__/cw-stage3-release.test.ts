/**
 * Currency Wars 3.0, stage 3: the app's version reads 3.0.0 wherever the app shows it.
 *
 * The places (found by searching the repository for the version and for code that reads it):
 * - package.json `version`: Electron's app.getVersion() (electron/main.cjs), the Settings badge (DesktopSettings.tsx,
 *   through the desktop status) and the release workflow's tag (.github/workflows/desktop-release.yml) all read it;
 * - LATEST_UPDATE in companion/comments.ts: Silver Wolf's announcement on the home page, its first fact and title;
 * - status.ts: the Dev Status line for the battle core names the major version.
 * The end-to-end test (tests/e2e/app.spec.ts) checks the announcement's title on the page.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { LATEST_UPDATE, latestUpdateComment } from "../companion/comments";
import { bubbles } from "../companion/voice";
import { FEATURES } from "../status";
import { RANKS, wilson } from "../../../scripts/cw-calibrate";
import { GENERIC_ENERGY } from "../currencywars/fight/energy";
import { EXPRESS_ASSUMED } from "../currencywars/fight/express";
import { MODEL } from "../currencywars/run";

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
const VERSION = "3.0.0";

describe("release 3.0.0", () => {
  it("package.json, the update announcement and Dev Status agree on 3.0.0", () => {
    const pkg = JSON.parse(read("../../../package.json")) as { version: string };
    expect(pkg.version).toBe(VERSION);
    expect(LATEST_UPDATE.version).toBe(pkg.version);
    const major = pkg.version.split(".").slice(0, 2).join(".");
    expect(LATEST_UPDATE.title).toBe(`Currency Wars ${major}`);
    const c = latestUpdateComment();
    expect(bubbles(c.line)[0]).toBe(`Latest update: ${LATEST_UPDATE.title}`);
    expect(c.facts[0]).toBe(`Version ${VERSION}: ${LATEST_UPDATE.title}.`);
    const core = FEATURES.filter((f) => /^Currency Wars \d+\.\d+ battle core/.test(f.feature));
    expect(core.map((f) => f.feature.split(" battle core")[0])).toEqual([`Currency Wars ${major}`]);
  });

  it("the end-to-end test checks the same title", () => {
    const e2e = read("../../../tests/e2e/app.spec.ts");
    expect(e2e.split(`"Latest update: ${LATEST_UPDATE.title}"`).length - 1).toBe(2);
    expect(e2e).not.toContain("Latest update: Currency Wars 2.0 Rework");
  });

  it("states the measured figures exactly as the committed summaries record them", () => {
    const { line, facts } = latestUpdateComment();
    const text = facts.join(" ");
    const SHA = "a3f088c3fd64e565494836eac202e75af1ee0bc5895fe3ba27191afe73d141af";
    type Cell = { runs: number; cleared: number; clearRate: number; nonReward: { ultimatesPerFight: number } };
    type Table = Record<string, { arranged: Record<string, Cell> }>;
    const table = (file: string) => (JSON.parse(read(`./fixtures/cw/${file}`)) as { rosters: Record<string, { table: Table }> }).rosters[SHA].table;
    const final = table("calibration-stage3-final.json")["final-sz200"].arranged;
    const reference = table("calibration-stage3-reference.json");
    const v201 = reference["v2.0.1-0a6eecc"].arranged, start = reference["4eb808d"].arranged;
    type Paired = { differencePoints: number; cluster95: number[] };
    const check = JSON.parse(read("./fixtures/cw/calibration-stage3-check.json")) as { pack: { sha256: string }; table: { arranged: Record<string, Cell & { planes: Record<string, { paired: { all: Paired } }> }> } };
    expect(check.pack.sha256).toBe(SHA);
    const v = check.table.arranged;
    const pct = (c: Cell) => String(Math.round(c.clearRate * 1000) / 10);
    const row = (t: Record<string, Cell>, f: (c: Cell) => string) => RANKS.map((r) => f(t[r])).join("/");
    const ults = (t: Record<string, Cell>) => row(t, (c) => c.nonReward.ultimatesPerFight.toFixed(2));
    expect(RANKS.map((r) => [final[r].runs, v201[r].runs, start[r].runs, v[r].runs])).toEqual(RANKS.map(() => [200, 200, 100, 100]));
    // Clear rates: 3.0.0 and 2.0.1 on the same 200 seeds, and the independent v seeds.
    expect(text).toContain(`3.0.0 ${row(final, pct)}%; 2.0.1 on the same seeds ${row(v201, pct)}%`);
    const a8 = final["A8-1"];
    const [lo, hi] = wilson(a8.cleared, a8.runs).map((x) => (Math.round(x * 1000) / 10).toFixed(1));
    expect(text).toContain(`A8 on 3.0.0: ${pct(a8)}% (95% interval ${lo}–${hi}%)`);
    expect(text).toContain(`(v0–v99, 100 runs per rank) cleared ${row(v, pct)}%`);
    // Character Ultimates per non-Reward fight: 2.0.1, the start of stage 3 (4eb808d) and 3.0.0.
    expect(text).toContain(`2.0.1 ${ults(v201)}; start of stage 3 ${ults(start)}; 3.0.0 ${ults(final)}`);
    // Silver Wolf's bubbles quote the same numbers.
    const four = ["A0-1", "A4-1", "A6-1", "A8-1"];
    const at = (t: Record<string, Cell>) => four.map((r) => pct(t[r]));
    expect(line).toContain(`200 runs: ${four.map((r, i) => `${r.slice(0, 2)} ${at(final)[i]}%`).join(", ")}`);
    expect(line).toContain(`2.0.1 on the same seeds: ${at(v201).join(", ")}`);
    expect(line).toContain(`Fresh seeds: ${at(v).join(", ")}`);
    const u0 = (t: Record<string, Cell>) => t["A0-1"].nonReward.ultimatesPerFight.toFixed(2);
    // These are A0 figures, and the bubbles say so.
    expect(line).toContain(`${u0(start)} a fight at A0`);
    expect(line).toContain(`A0: ${u0(final)} now, 2.0.1 had ${u0(v201)}`);
    // Plane 3 Boss against Combat on identical boards (paired replays, run-level bootstrap interval).
    const p3 = (r: string) => v[r].planes.P3.paired.all;
    const signed = (x: number) => `${x < 0 ? "−" : "+"}${Math.abs(x).toFixed(1)}`;
    const [l6, h6] = p3("A6-1").cluster95;
    expect(text).toContain(`${signed(p3("A6-1").differencePoints)} points at A6 (95% interval ${signed(l6)} to ${signed(h6)}), ${signed(p3("A2-1").differencePoints)} at A2 and ${signed(p3("A4-1").differencePoints)} at A4`);
    // The values the facts name are the code's.
    // MODEL.kind sizes enemy HP only (fight/opposition.ts); enemy ATK does not read it, so Bosses are tougher, not harder-hitting.
    expect(text).toContain(`enemy strength, which sets their enemies' HP, is ${MODEL.kind.boss} times the base (was 1.2; Combat nodes ${MODEL.kind.combat}), ASSUMED. Enemy ATK is unchanged.`);
    expect([line, ...facts].join(" ")).not.toMatch(/hit(?:s)? harder/i);
    // Page and report agree on ordinary fights; with a possible Trotter roll the page mixes outcomes and the report conditions on it.
    expect(text).toContain("For an ordinary fight the page and the fight report give the same win chance from the same 40 replays.");
    expect(text).toContain("Where Trotters can appear, the page mixes both outcomes");
    expect(text).toContain("the report replays knowing whether they came, so the two can differ");
    expect(text).toContain(`starts at ${GENERIC_ENERGY.start.value} of the Ultimate cost, +${GENERIC_ENERGY.perAction.value} per action, +${GENERIC_ENERGY.perHitTaken.value} per hit taken; all ASSUMED`);
    expect([GENERIC_ENERGY.start.status, GENERIC_ENERGY.perAction.status, GENERIC_ENERGY.perHitTaken.status]).toEqual(["ASSUMED", "ASSUMED", "ASSUMED"]);
    expect(text).toContain(`Express cap of ${EXPRESS_ASSUMED.expressCap}`);
    // The advisor timing is the snapshot row of the final browser table (median at 1x, maximum at 4x, in ms).
    const timing = read("../../../docs/CURRENCY_WARS_STAGE3_CHECKS.md").match(/\| Wiki A8 \| Ask the advisor \| (\d+) \/ \d+ \| \d+ \/ \d+ \| \d+ \/ (\d+) \|/);
    expect(timing).not.toBeNull();
    expect(text).toContain(`about ${(Number(timing![1]) / 1000).toFixed(1)} s on a desktop and up to ${(Number(timing![2]) / 1000).toFixed(1)} s with 4× CPU throttling`);
    // The target is a judgement, and every classification is named.
    expect(text).toMatch(/is a judgement, not data from the game/);
    for (const word of ["VERIFIED", "ASSUMED", "NOT PLAYED", "MISSING"]) expect(text).toContain(word);
  });

  it("says the simulator has not been checked against real fights, and keeps the parser's caveat", () => {
    const { line, facts } = latestUpdateComment();
    expect(facts.join(" ")).toMatch(/not been checked against real Currency Wars fights/);
    expect(line).toMatch(/Not checked against real Currency Wars fights/);
    expect([line, ...facts].join(" ")).not.toMatch(/(?:fully|partly) simulated/i);
    // The parser's caveat itself: a plan read in full is not proof that every effect works in a fight.
    expect(facts.join(" ")).toMatch(/how much of each plan the run parser reads\. Even a full reading doesn[’']t prove every effect works in a fight/);
  });
});
