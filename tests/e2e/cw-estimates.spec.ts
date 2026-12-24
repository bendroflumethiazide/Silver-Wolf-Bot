import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { devices, expect, test, type Page } from "@playwright/test";
import { installCwWiki, installGameData } from "./fixtures";

/**
 * Currency Wars 3.0, stage 3 ("Explain the estimates"): the estimate labels, the advisor's actions and the layout on a
 * ten-unit board, on a desktop window and a phone, and (CW_BROWSER_TIMING=1) how long the page's two heavy calls block
 * the main thread, measured apart from how long they take to finish.
 *
 * The ten-unit boards are the run the page saved, rewritten in IndexedDB the way the page stores it (kv "cwRun") and
 * reloaded: four On-Field and six Off-Field characters of the fixture wiki, level 10, 20 gold, two basics in the bag.
 * - `hard`: 1-star and unequipped at the A8-1 Plane 3 Combat P3-4: mostly lost, so the
 *   fights run the whole countdown, the slow case; the advisor has things to suggest, and the fight leads to a report;
 * - `strong`: 2-star and equipped at the A0-1 Plane 2 Combat (as in the Node harness, cw-stage3-timing.test.ts): won
 *   every time, early.
 * With CW_BROWSER_TIMING=1 and CW_PACK, the timing test uses the Node harness's two boards on that snapshot.
 * The desktop and phone assertions always use the fixture wiki.
 */

const UNCHECKED = "This simulator has not been checked against real Currency Wars fights.";
const TRIALS = 40;

async function startRun(page: Page, seed: string) {
  await installGameData(page);
  await installCwWiki(page);
  await page.goto("/currency-wars");
  await page.getByRole("button", { name: "Download Currency Wars data" }).click();
  await page.getByRole("textbox", { name: "Seed" }).fill(seed);
  await page.getByRole("button", { name: "Start run" }).click();
  await page.getByRole("button", { name: "Let's go" }).click();
  await page.locator("section").filter({ has: page.getByRole("heading", { name: /Choose an Investment Environment/ }) }).locator("div.grid > button").filter({ hasText: "Fixture Armory" }).click();
  await expect(page.getByRole("toolbar", { name: "Board tools" })).toBeVisible();
}

/** The two boards; `plane` counts from 0, as in the run state. */
const BOARDS = {
  hard: { label: "ten 1-star, unequipped, A8-1 Plane 3 Combat (P3-4)", rank: "A8-1", plane: 2, node: 3, stars: 1, equipped: false },
  strong: { label: "ten 2-star, equipped, A0-1 Plane 2 Combat", rank: "A0-1", plane: 1, node: 0, stars: 2, equipped: true },
} as const;
type Board = (typeof BOARDS)[keyof typeof BOARDS];

/** Load a local snapshot and its saved squad together, outside the timed reload. */
async function snapshotBoards(page: Page, path: string) {
  const { readPack } = await import("../../scripts/cw-coverage-input");
  const { BOARDS: boards, timingBoard } = await import("../../src/lib/__tests__/fixtures/cw/timing");
  const pack = readPack(path);
  await installGameData(page);
  await page.goto("/currency-wars");
  await expect(page.getByRole("button", { name: "Download Currency Wars data" })).toBeVisible();
  return [boards[1], boards[0]].map(at => ({
    label: `wiki ${pack.version}, ${pack.characters.length} characters, ${at.label}`,
    load: async () => {
      const run = timingBoard(pack, at);
      // The saved squad is already in preparation, past the companion reveal dialog.
      if (run.escapade) run.escapade.revealed = true;
      await page.evaluate(async ({ pack, run }) => {
        const db = await new Promise<IDBDatabase>((ok, ko) => { const r = indexedDB.open("astral-companion"); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
        await new Promise<void>((ok, ko) => {
          const tx = db.transaction("kv", "readwrite");
          tx.objectStore("kv").put({ key: "cwPack", value: pack });
          tx.objectStore("kv").put({ key: "cwRun", value: run });
          tx.oncomplete = () => ok();
          tx.onabort = () => ko(tx.error);
        });
        db.close();
      }, { pack, run });
      await page.reload();
      await expect(page.getByRole("button", { name: /^On-Field slot \d: / })).toHaveCount(4);
      await expect(page.getByRole("button", { name: /^Off-Field slot \d: / })).toHaveCount(6);
    },
  }));
}

/** Rewrites the saved run into a ten-unit board and reloads the page on it. */
async function tenUnits(page: Page, at: Board = BOARDS.hard) {
  await expect.poll(() => page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((ok, ko) => { const r = indexedDB.open("astral-companion"); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
    const rec = await new Promise<{ value?: { phase?: string } } | undefined>((ok, ko) => { const r = db.transaction("kv").objectStore("kv").get("cwRun"); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
    db.close();
    return rec?.value?.phase;
  })).toBe("prep");
  await page.evaluate(async (at) => {
    const db = await new Promise<IDBDatabase>((ok, ko) => { const r = indexedDB.open("astral-companion"); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
    const rec = await new Promise<{ key: string; value: Record<string, unknown> }>((ok, ko) => { const r = db.transaction("kv").objectStore("kv").get("cwRun"); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
    const cost: Record<string, number> = { "Fx Ash": 1, "Fx Birch": 1, "Fx Cedar": 1, "Fx Dune": 2, "Fx Elm": 2, "Fx Fern": 3, "Fx Grove": 3, "Fx Heath": 4, "Fx Iris": 5 };
    const unit = (name: string, k: number, items: string[]) => ({ uid: 900 + k, name, cost: cost[name], stars: at.stars, items: at.equipped ? items : [] });
    const run = rec.value;
    run.on = ["Fx Ash", "Fx Dune", "Fx Fern", "Fx Heath"].map((n, k) => unit(n, k, ["Folding Knife", "Fixture Blade"]));
    run.off = ["Fx Birch", "Fx Cedar", "Fx Elm", "Fx Grove", "Fx Iris", "Fx Birch"].map((n, k) => unit(n, k + 4, ["Roller Skates"]));
    run.bench = Array(9).fill(null);
    run.level = 10;
    run.gold = 20;
    run.nextUid = 1000;
    run.bag = ["Folding Knife", "Roller Skates"];
    run.rank = at.rank;
    run.plane = at.plane;
    run.node = at.node;
    await new Promise<void>((ok, ko) => { const tx = db.transaction("kv", "readwrite"); tx.objectStore("kv").put({ key: "cwRun", value: run }); tx.oncomplete = () => ok(); tx.onerror = () => ko(tx.error); });
    db.close();
  }, at);
  await page.reload();
  const download = page.getByRole("button", { name: "Download Currency Wars data" });
  const tools = page.getByRole("toolbar", { name: "Board tools" });
  await expect(download.or(tools)).toBeVisible();
  if (await download.isVisible()) await download.click();
  await expect(tools).toBeVisible();
  await expect(page.getByRole("button", { name: /^On-Field slot \d: / })).toHaveCount(4);
  await expect(page.getByRole("button", { name: /^Off-Field slot \d: / })).toHaveCount(6);
}

/** The strip's numbers: "Strength X … vs enemy Y · win chance ≈ Z% of 40 simulated fights". */
async function readEstimates(page: Page) {
  const line = (await page.getByText(/vs enemy/).first().textContent())!.replace(/\s+/g, " ");
  const m = /Strength (\d+).* vs enemy (\d+) · win chance ≈ (\d+)% of (\d+) simulated fights/.exec(line);
  expect(m, line).not.toBeNull();
  return { line, power: Number(m![1]), enemy: Number(m![2]), chance: Number(m![3]), trials: Number(m![4]) };
}

/** The new labels, and that the explanation and the enemy line give the strip's own numbers. */
async function checkLabels(page: Page, simple: boolean) {
  const est = await readEstimates(page);
  expect(est.trials).toBe(TRIALS);
  await expect(page.getByTestId("estimates-disclaimer")).toHaveText(`Simulator estimates. ${UNCHECKED}`);
  await expect(page.getByTestId("estimates-disclaimer")).toBeVisible();
  const summary = page.getByText("How these estimates work");
  await summary.click();
  const hp = page.getByTestId("hp-boost");
  await expect(hp).toBeVisible();
  await expect(hp).toHaveText(/^HP \+\d+% on the wiki, \+\d+% applied \(ASSUMED\)$/);
  const notes = page.locator("details").filter({ has: summary });
  await expect(notes).toContainText(`Enemy ${est.enemy}: what this simulator expects of a typical board at this node`);
  await expect(notes).toContainText(`the share of ${TRIALS} simulated replays of this fight won`);
  await expect(notes).toContainText("knowing whether Trotters came");
  await expect(notes).toContainText(UNCHECKED);
  const line = page.getByTestId("enemy-line");
  if (simple) await expect(line).toHaveCount(0);
  else {
    await expect(line).toContainText((await hp.textContent())!);
    await expect(line).toContainText(`in ${TRIALS} simulated fights, each rolling any Trotter chance itself: ${est.chance}% won`);
  }
  await summary.click();
  await expect(hp).toBeHidden();
  return est;
}

/** No horizontal scrolling, and the given parts (by default the preparation strip's disclaimer and tools) inside the window. */
async function noOverflow(page: Page, parts = [page.getByTestId("estimates-disclaimer"), page.getByRole("toolbar", { name: "Board tools" })]) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "horizontal overflow").toBeLessThanOrEqual(1);
  const vw = page.viewportSize()!.width;
  for (const el of parts) {
    const box = (await el.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(vw + 1);
  }
}

/** The advisor: its report, and "Do it" applies the option and refreshes the advice for the new board. */
async function useAdvisor(page: Page) {
  const tools = page.getByRole("toolbar", { name: "Board tools" });
  const undo = tools.getByRole("button", { name: /^Undo/ });
  await expect(undo).toBeDisabled();
  await tools.getByRole("button", { name: "Ask the advisor" }).click();
  const advisor = page.getByRole("region", { name: "Advisor" });
  await expect(advisor).toContainText(/Next fight \(.+\): \d+% win chance/);
  await expect(advisor.getByTestId("advisor-trials")).toHaveText(`The advisor's own 24 simulated replays, the same luck for every option, so its win chance can differ from the ${TRIALS}-fight one above. ${UNCHECKED}`);
  const doIt = advisor.getByRole("button", { name: "Do it" });
  // The hard board on this seed always has suggestions (the strong board has none: it wins every replay).
  const options = await doIt.count();
  expect(options).toBeGreaterThan(0);
  {
    await doIt.first().click();
    // The action was applied (it can be undone), and the advice is for the board after it, not a stale copy.
    await expect(undo).toBeEnabled();
    await expect(advisor).toContainText(/Next fight/);
    await expect(advisor).not.toContainText("The board changed since the advisor looked");
    // A change by hand makes the shown advice stale, and "Ask again" refreshes it.
    await undo.click();
    await expect(advisor).toContainText("The board changed since the advisor looked");
    await advisor.getByRole("button", { name: "Ask again" }).click();
    await expect(advisor).toContainText(/Next fight/);
  }
  await tools.getByRole("button", { name: "Hide advisor" }).click();
  await expect(advisor).toHaveCount(0);
  return options;
}

async function battleReport(page: Page, est: { enemy: number }) {
  await page.getByRole("button", { name: "Battle" }).click();
  await page.getByRole("button", { name: "Skip" }).click();
  await page.getByRole("button", { name: /See results/ }).click();
  const report = page.getByTestId("report-estimates");
  await expect(report).toBeVisible();
  await expect(report).toContainText(`Win chance: the share of ${TRIALS} simulated replays of this fight won, all with`);
  await expect(report).toContainText(UNCHECKED);
  const text = (await report.textContent())!;
  // The report's enemy is the page's, or the page's × the Trotter multiplier when Trotters came.
  if (/all with Trotters/.test(text)) expect(text).toContain(`the preparation page's ${est.enemy} × 0.6 for Trotters (ASSUMED)`);
  else expect(text).toContain(`Enemy ${est.enemy}: the same as on the preparation page.`);
}

const VIEWS = [
  ["desktop", { viewport: { width: 1366, height: 860 } }],
  // Pixel 7's screen and touch, without its browser type, which a describe block cannot set (the project's browser is used).
  ["phone", (({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch }) => ({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch }))(devices["Pixel 7"])],
] as const;

for (const [name, use] of VIEWS) {
  test.describe(`estimates on a ten-unit board (${name})`, () => {
    test.use(use);

    test("labels, layout, the advisor and the report", async ({ page }) => {
      test.setTimeout(180_000);
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      await startRun(page, "estimates-e2e");
      await tenUnits(page);
      await checkLabels(page, false);
      await noOverflow(page);
      // Layout: the Bonds panel beside the board on a desktop window, above it on a phone.
      const bonds = (await page.getByRole("heading", { name: /^Bonds/ }).first().boundingBox())!;
      const board = (await page.getByRole("toolbar", { name: "Board tools" }).boundingBox())!;
      if (name === "desktop") expect(bonds.x + bonds.width).toBeLessThanOrEqual(board.x);
      else expect(bonds.y).toBeLessThan(board.y);
      await useAdvisor(page);
      await noOverflow(page);
      // Simple Mode keeps the disclaimer and the explanation reachable.
      const toggle = page.getByRole("switch", { name: "Simple Mode" });
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-checked", "true");
      const simple = await checkLabels(page, true);
      await noOverflow(page);
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-checked", "false");
      await battleReport(page, simple);
      await noOverflow(page, [page.getByTestId("report-estimates"), page.getByRole("button", { name: /Next node/ })]);
      expect(errors).toEqual([]);
    });
  });
}

/**
 * Main-thread blocking apart from completion time (CW_BROWSER_TIMING=1; CW_BROWSER_TIMING_OUT=<file> writes the JSON).
 * - blocking: Long Tasks (PerformanceObserver "longtask", over 50 ms) in the window: the longest, and the total
 *   blocking time (the sum of each task's time over 50 ms);
 * - completion: from the click (or the reload) to the page showing the result.
 * At CPU throttling 1× (this computer) and 4× (Chromium's emulation of a slower device: not a real phone).
 */
test.describe("main-thread blocking (CW_BROWSER_TIMING=1)", () => {
  test.skip(process.env.CW_BROWSER_TIMING !== "1", "set CW_BROWSER_TIMING=1 to measure");
  test.use({ viewport: { width: 1366, height: 860 } });

  test("win chance and advisor on the ten-unit boards", async ({ page }) => {
    test.setTimeout(900_000);
    const repeats = Number(process.env.CW_BROWSER_TIMING_REPEATS ?? 5);
    await page.addInitScript(() => {
      const w = window as unknown as { __long: { start: number; duration: number }[] };
      w.__long = [];
      new PerformanceObserver((list) => { for (const e of list.getEntries()) w.__long.push({ start: e.startTime, duration: e.duration }); }).observe({ type: "longtask", buffered: true });
    });
    const path = process.env.CW_PACK;
    if (!path) await startRun(page, "estimates-e2e");
    const boards = path ? await snapshotBoards(page, path)
      : [BOARDS.hard, BOARDS.strong].map(at => ({ label: at.label, load: () => tenUnits(page, at) }));
    const cdp = await page.context().newCDPSession(page);
    const out: Record<string, { completionMs: number[]; longestTaskMs: number[]; blockingMs: number[] }> = {};
    const add = (key: string, r: { completion: number; longest: number; blocking: number }) => {
      const row = (out[key] ??= { completionMs: [], longestTaskMs: [], blockingMs: [] });
      row.completionMs.push(Math.round(r.completion)); row.longestTaskMs.push(Math.round(r.longest)); row.blockingMs.push(Math.round(r.blocking));
    };
    /** A finished state: an element matching `selector` is there (with `text` in it), or (`present: false`) is gone. */
    type Done = { selector: string; present: boolean; text?: string };
    /** Clicks the button whose text matches `button`, waits until `done` holds, and reads that window's long tasks. */
    const timeClick = (button: string, done: Done) => page.evaluate(async ({ button, done }) => {
      const w = window as unknown as { __long: { start: number; duration: number }[] };
      const btn = [...document.querySelectorAll("button")].find((b) => new RegExp(button).test((b.textContent ?? "").trim()));
      if (!btn) throw new Error(`no button ${button}`);
      const ok = () => { const el = document.querySelector(done.selector); return done.present ? !!el && (!done.text || (el.textContent ?? "").includes(done.text)) : !el; };
      const t0 = performance.now();
      btn.click();
      await new Promise<void>((resolve, reject) => {
        const check = () => {
          if (ok()) return resolve();
          if (performance.now() - t0 > 15_000) return reject(new Error(`After ${button}, expected ${JSON.stringify(done)}`));
          requestAnimationFrame(check);
        };
        check();
      });
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
      const t1 = performance.now();
      await new Promise((r) => setTimeout(r, 100));
      const tasks = w.__long.filter((e) => e.start + e.duration >= t0 && e.start <= t1);
      return { completion: t1 - t0, longest: Math.max(0, ...tasks.map((e) => e.duration)), blocking: tasks.reduce((n, e) => n + Math.max(0, e.duration - 50), 0) };
    }, { button, done });
    const advisorShown: Done = { selector: '[aria-label="Advisor"]', present: true, text: "Next fight" };
    const advisorHidden: Done = { selector: '[aria-label="Advisor"]', present: false };
    const benched: Done = { selector: '[aria-label^="Bench slot 1: "]', present: true };
    const stale: Done = { selector: '[aria-label="Advisor"]', present: true, text: "The board changed since the advisor looked" };
    const strips: Record<string, string> = {};
    for (const board of boards) for (const rate of [1, 4]) {
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
      await board.load();
      strips[board.label] = (await readEstimates(page)).line;
      console.log(`Timing ${board.label} at ${rate}x: ${strips[board.label]}`);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate });
      const key = (what: string) => `${board.label} · ${rate}x · ${what}`;
      for (let i = 0; i < repeats; i++) {
        // Cold: a reload computes the win chance on the first render, every cache empty. Includes the page's start-up.
        const t0 = Date.now();
        await page.reload();
        await expect(page.getByText(/win chance ≈ \d+% of 40 simulated fights/)).toBeVisible({ timeout: 120_000 });
        const completion = Date.now() - t0;
        const load = await page.evaluate(() => {
          const w = window as unknown as { __long: { start: number; duration: number }[] };
          return { longest: Math.max(0, ...w.__long.map((e) => e.duration)), blocking: w.__long.reduce((n, e) => n + Math.max(0, e.duration - 50), 0) };
        });
        add(key("reload to the win chance (cold, with page start-up)"), { completion, ...load });
        // Warm: a board change recomputes the win chance (On-Field slot 1 to the bench, then undo it).
        await page.getByRole("button", { name: /^On-Field slot 1: / }).click({ timeout: 15_000 });
        add(key("board change, win chance recomputed"), await timeClick("^To bench$", benched));
        add(key("undo, win chance recomputed"), await timeClick("^Undo", { ...benched, present: false }));
        // The advisor: asked, then (where it suggests something) "Do it", which applies the option and asks again.
        add(key("Ask the advisor"), await timeClick("Ask the advisor", advisorShown));
        if (board === boards[0]) {
          add(key("Do it (the action, then new advice)"), await timeClick("^Do it$", { selector: '[aria-label="Board tools"]', present: true, text: "Undo (1)" }));
          add(key("undo with the advisor open (win chance recomputed)"), await timeClick("^Undo", stale));
          add(key("Ask again"), await timeClick("^Ask again$", advisorShown));
        }
        await timeClick("Hide advisor", advisorHidden);
      }
    }
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    const median = (xs: number[]) => { const v = [...xs].sort((a, b) => a - b); const m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
    const summary = Object.fromEntries(Object.entries(out).map(([k, v]) => [k, {
      completion: { median: median(v.completionMs), max: Math.max(...v.completionMs) },
      longestTask: { median: median(v.longestTaskMs), max: Math.max(...v.longestTaskMs) },
      blocking: { median: median(v.blockingMs), max: Math.max(...v.blockingMs) }, raw: v,
    }]));
    const doc = { boards: path ? "CW_PACK, 4 On-Field + 6 Off-Field, level 10 (timingBoard)" : "fixture wiki, 4 On-Field + 6 Off-Field, level 10 (cw-estimates.spec.ts BOARDS, tenUnits)", strips, repeats, browser: page.context().browser()?.version(), summary };
    console.log(JSON.stringify(doc, null, 1));
    if (process.env.CW_BROWSER_TIMING_OUT) writeFileSync(resolve(process.env.CW_BROWSER_TIMING_OUT), JSON.stringify(doc, null, 1) + "\n");
  });
});
