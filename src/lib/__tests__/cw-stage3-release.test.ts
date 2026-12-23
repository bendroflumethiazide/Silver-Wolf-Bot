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

  it("says the simulator has not been checked against real fights, and keeps the parser's caveat", () => {
    const { line, facts } = latestUpdateComment();
    expect(facts.join(" ")).toMatch(/not been checked against real Currency Wars fights/);
    expect(line).toMatch(/Not checked against real Currency Wars fights/);
    expect([line, ...facts].join(" ")).not.toMatch(/(?:fully|partly) simulated/i);
  });
});
