/**
 * Currency Wars golden fights, stage 2: seeded character fights (fixtures/cw/scenarios-stage2.ts).
 *
 * golden-stage2.json is separate from golden-fights.json: the 48 scenarios, the engine cases and the whole runs of
 * stage 1 are not touched by anything here. The comparison is exact. After a change that moves one of these fights on
 * purpose, rewrite the file with CW_GOLDEN_UPDATE=1, read the diff, and say per changed fight in
 * docs/CURRENCY_WARS_STAGE2.md why it moved. The file was first recorded on the stage 1 engine, before the ability
 * dispatcher existed; what each later task changed is listed in that document.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { resetKitSizeCache, simulateFight } from "../currencywars/engine";
import { createRng } from "../warp/simulator";
import { firstDiff, plainFight, stable, type Json } from "./fixtures/cw/scenarios";
import { buildStage2, recordsGolden, STAGE2_CASES, stage2Text } from "./fixtures/cw/scenarios-stage2";

const FILE = join(fileURLToPath(new URL("./fixtures/cw/", import.meta.url)), "golden-stage2.json");
// Only the documented value records: "true", "yes" or any other text leaves the file alone and compares.
const UPDATE = recordsGolden(process.env.CW_GOLDEN_UPDATE);

describe("Currency Wars stage 2 golden fights", () => {
  it("plays every stage 2 character fight exactly as recorded", () => {
    const records = buildStage2();
    expect(new Set(records.map((r) => r.name)).size).toBe(records.length);
    const text = stage2Text(records);
    // Only the explicit flag writes the file. A missing file fails and stays missing.
    if (UPDATE) { writeFileSync(FILE, text, "utf8"); return; }
    if (!existsSync(FILE)) expect.fail("golden-stage2.json is missing. Restore it from the repository; only CW_GOLDEN_UPDATE=1 records it again from the current code.");
    const was = readFileSync(FILE, "utf8").replace(/\r\n/g, "\n");
    if (was === text) return;
    const old = JSON.parse(was) as { fights?: Json[] }, now = JSON.parse(text) as { fights: Json[] };
    const nameOf = (x: Json) => (x !== null && typeof x === "object" && !Array.isArray(x) && typeof x.name === "string" ? x.name : "?");
    const byName = new Map((old.fights ?? []).map((x) => [nameOf(x), x]));
    const lines: string[] = [];
    for (const x of now.fights) { const w = byName.get(nameOf(x)); const d = w === undefined ? "new record" : firstDiff(w, x); if (d) lines.push(`${nameOf(x)}: ${d}`); byName.delete(nameOf(x)); }
    for (const gone of byName.keys()) lines.push(`${gone}: no longer played`);
    if (!lines.length) lines.push(firstDiff(JSON.parse(was) as Json, JSON.parse(text) as Json) ?? "the text differs");
    expect.fail(`golden-stage2.json no longer matches (${lines.length} difference${lines.length === 1 ? "" : "s"}). If the change is intended, rewrite it with CW_GOLDEN_UPDATE=1 and say why in docs/CURRENCY_WARS_STAGE2.md.\n${lines.join("\n")}`);
  });

  it("gives the same fights again, in another order and from an empty kit cache", () => {
    const first = buildStage2();
    resetKitSizeCache();
    const again = [...STAGE2_CASES].reverse().map((c) => ({ name: c.name, fight: plainFight(simulateFight(c.input, createRng(c.seed))) }));
    for (const r of first) expect(stable(again.find((x) => x.name === r.name)!.fight), r.name).toBe(stable(r.fight));
  });

  it("records only for CW_GOLDEN_UPDATE=1, never for another value of the variable", () => {
    expect(recordsGolden("1")).toBe(true);
    // The first version of this guard recorded for every text but "0": "false" overwrote the file.
    for (const value of [undefined, "", "0", "false", "true", "no", "yes", "01", " 1", "1 ", "2"]) expect(recordsGolden(value), String(value)).toBe(false);
  });

  it("has a fight for each rule this stage changes or must keep", () => {
    const text = STAGE2_CASES.map((c) => `${c.name}: ${c.about}`).join("\n");
    for (const word of ["Counter", "other enemy targets", "except the primary target", "adjacent", "random", "Follow-Up ATK", "entering-combat", "shield", "heal", "is won", "two separately named entering-combat rows",
      // Task 4 (defect 2): summons and memosprites as actors of their own.
      "summon", "memosprite", "Hits Per Action", "ASSUMED helper share", "extra turn", "healing the fight really applied", "Caught in Recollection", "never arrive", "to adjacent targets", "uses their Ultimate",
      // Task 7: team buffs and enemy debuffs with real timing and recipients.
      "every enemy takes more DMG", "Weaken", "three turns of each enemy", "from entering combat", "listed before its owner", "On-Field Slot 1", "a stack on each enemy its owner hits", "add up", "60% base chance", "HP loss", "Ultimate gives its owner a state", "for the rest of the fight",
      // Task 6 (defect 5): the Elation abilities of Trailblazer (Elation) and Evanescia, in both positions.
      "their pages alone bring Aha", "counts the highest Certified Banger in the squad", "only while the Trailblazer holds some of their own", "a fixed 10 Energy per attack and no generic gain", "exactly one Elation Skill of hers that counts a fixed 20 Punchline",
      "counts 40 Punchline", "the larger Elation base", "Energy gives as much Certified Banger", "counting at least the 480 Energy her card lists as its cost", "to the enemy its last random hit struck that still stands", "Master Fox's Follow-Up ATK", "with its 5 Certified Banger", "no Elation Skill listed for the position",
      // The second version of task 6: her card's 480 Energy is a cost On-Field too, and a hit for the attacked enemy follows the move's own target.
      "the typical Ultimate is cast at 480", "to the enemy the Skill attacked", "to the enemy it was aimed at",
      // Task 8: damage clauses with a typed handler (fight/damageAbilities.ts) and Strength Through Setbacks.
      "150% of the Skill's own multiplier", "by the pieces they wear", "every DoT on every enemy deal 160% of a tick at once", "under the attack that applied it", "never after an Off-Field one's", "twice per character until its owner's own Ultimate",
      "one more hit on a random enemy per 2 points", "on the one with the most HP among them", "a mark that one enemy has at a time", "for 1 Charge", "an enhanced Follow-Up ATK", "a share of the HP lost since the last one", "counted up to 30% of Max HP",
      "nothing past an enemy's HP, no carried overkill, no True DMG", "60% shared evenly among all enemies as True DMG", "Strength Through Setbacks", "counted before the Counter that answers it", "so it is never launched (NOT PLAYED)",
      // The second review of task 8: a Counter and a Follow-Up ATK per row, and a Shutdown over a whole Ultimate.
      "each by its own count and through its own effect", "up to its own limit between its owner's turns", "every part of that Ultimate, her first attack, deals 1 DMG at most"]) expect(text, word).toContain(word);
    // A fight that ends on a kill is in the record: the end-of-fight rules are replayed too.
    expect(buildStage2().filter((r) => r.fight.won).map((r) => r.name)).toEqual(["s2-won-with-support", "s2-memosprite-wins"]);
    for (const c of STAGE2_CASES) expect(c.name.startsWith("s2-"), c.name).toBe(true);
  });
});
