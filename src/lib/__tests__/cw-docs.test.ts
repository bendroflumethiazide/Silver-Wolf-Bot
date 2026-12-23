/** Local runner. No network in the test suite. For acquisition only, set
 * CW_ACQUIRE=approved after human approval and select "acquire dated CW snapshot".
 * CW_PACK=<path> inspects a dated snapshot. CW_DOCS_UPDATE=1 also writes docs.
 * CW_CAPTURE_BEFORE=1 is a one-time operation on the unchanged stage 1 readers.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { acquirePack, readPack } from "../../../scripts/cw-coverage-input";
import { coverageOf, type CoverageRecord } from "../currencywars/coverage";
import { FILES, GAPS, generateDocuments, PLANS, ROSTER } from "../currencywars/docgen";
import { STAGE2_PACK } from "./fixtures/cw/roster-stage2";

if (process.env.CW_ACQUIRE === "approved") it("acquire dated CW snapshot", acquirePack, 180_000);

const read = (file: string) => readFileSync(file, "utf8").replace(/\r\n/g, "\n");
const doc = (file: string) => read(join("docs", file));
const previous = () => ({ [GAPS]: doc(GAPS), [PLANS]: doc(PLANS), [ROSTER]: doc(ROSTER) });
const baseline = "src/lib/__tests__/fixtures/cw/coverage-before.json";
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const shortId = (id: string) => hash(id).slice(0, 24);
const ids = (record: CoverageRecord) => record.sentences.map(s => shortId(s.id));
const inventory = (record: CoverageRecord) => ({
  stars: record.stars, counts: record.counts, ids: ids(record),
  inventory: { memoAndHelper: record.inventory.memoAndHelper, others: record.inventory.others.map(shortId) },
});

const HEIGHT_GAP = "Height is not tracked.", SUMMON_BOND_GAP = "The conditional Summon Bond row has no verified execution path.";
const rowsOf = (record: CoverageRecord, why: string) => record.sentences.filter(s => s.effects.some(e => e.status === "not-played" && e.reason === why)).length;
/** The gaps report numbers each reason once, on a line of its own. */
const reasonListed = (gaps: string, why: string) => gaps.split("\n").some(line => /^\d+\. /.test(line) && line.replace(/^\d+\. /, "") === why);

it("round trips all three reports with preserved narrative and offline fixtures", () => {
  const pack = STAGE2_PACK;
  const record = coverageOf(pack);
  const manual = "A preserved stage note.\n";
  const once = generateDocuments(pack, record, { [GAPS]: manual, [PLANS]: manual, [ROSTER]: manual });
  const twice = generateDocuments(pack, record, once);
  expect(twice).toEqual(once);
  for (const file of FILES) {
    expect(once[file].split(manual)).toHaveLength(2);
    expect(once[file]).toContain(pack.source);
    for (const s of record.sentences) expect(once[file]).not.toContain(s.text);
  }
  expect(once[ROSTER]).toContain(record.counts.partial + " partly played");
  expect(once[GAPS]).toContain("1,106");
  expect(once[GAPS]).toContain("NOT PLAYED");
  // What a regeneration must keep saying whatever the pack holds (the end of stage 2): the classifications, the open
  // stage 1 assumptions, Height, the Summon Bond rows, the earlier-season formula lead and the Astropolis gap.
  const block = once[GAPS].slice(0, once[GAPS].indexOf("CW GENERATED END"));
  for (const kept of [
    "VERIFIED identifies HSR Wiki evidence. ASSUMED identifies a simulator reading or another source.",
    "Stage 1 assumptions remain open unless explicitly resolved.",
    "Height is not tracked: an amount that grows with Height is NOT PLAYED",
    "A conditional Summon Bond row is listed and NOT PLAYED",
    "Earlier-season lead only (wiki.biligame.com/sr/货币战争/伤害乘区, edited 2 February 2026). Unconfirmed for 4.7.",
    "These formulas are NOT PLAYED.",
    "Healing, Shield, Strength and DMG Amplification formulas: only the earlier-season lead above, unconfirmed for 4.7. They stay NOT PLAYED",
    "Astropolis Merchant Guild: the Lucky Strike amounts per Guild character are VERIFIED and played",
    "No source gives the odds of each star, so none is invented.",
  ]) expect(block, kept).toContain(kept);
  // A roster with such rows lists each under its own reason, and one without them lists neither (the full roster
  // has both: the test below).
  for (const why of [HEIGHT_GAP, SUMMON_BOND_GAP]) expect(reasonListed(once[GAPS], why), why).toBe(rowsOf(record, why) > 0);
  expect(once[PLANS]).toContain("| Silver | 1 |");
  expect(() => generateDocuments(pack, record, { ...once, [GAPS]: once[GAPS].replace("CW GENERATED END", "") })).toThrow(/markers/);
});

it("reproduces the starting sentence identities and generates the local audit only on explicit request", () => {
  const fixture = coverageOf(STAGE2_PACK);
  const path = process.env.CW_PACK;
  const pack = path ? readPack(path) : undefined;
  const whole = pack && coverageOf(pack);
  const snapshot = path && whole && pack ? {
    ...inventory(whole), sha256: hash(read(path)), date: pack.fetchedAt, version: pack.version,
  } : undefined;
  if (process.env.CW_CAPTURE_BEFORE === "1") {
    writeFileSync(baseline, JSON.stringify({ fixture: inventory(fixture), snapshot }, null, 2) + "\n", { flag: "wx" });
  }
  const bytes = read(baseline);
  expect(hash(bytes)).toBe("6212957a9cab9d2cd56cf65dba8016fb5f99ea62d23256e0d940592ed712782b");
  const before = JSON.parse(bytes);
  for (const { ids, counts, inventory } of [before.fixture, before.snapshot]) {
    expect(ids.length).toBe(counts.played + counts.partial + counts["not-played"] + counts.description);
    for (const id of inventory.others) expect(ids).toContain(id);
  }
  expect(ids(fixture)).toEqual(before.fixture.ids);
  if (process.env.CW_DOCS_UPDATE === "1" && !pack) throw Error("Set CW_PACK to the approved local snapshot");
  if (!pack || !whole || !snapshot) return;
  if (before.snapshot?.sha256 === snapshot.sha256) {
    // The starting record listed the pack's roster alone. A character a Bond summons (Dan Heng • Permansor Terrae)
    // was added to the record afterwards: the roster's own identities are still the starting ones, in their order,
    // and his sentences are further identities beside them.
    const joined = new Set(whole.characters.filter(c => c.via).map(c => c.owner));
    expect(whole.sentences.filter(s => !joined.has(s.owner)).map(s => shortId(s.id))).toEqual(before.snapshot.ids);
    expect(whole.characters.filter(c => !c.via)).toHaveLength(60);
    expect([...joined]).toEqual(["Dan Heng • Permansor Terrae"]);
    expect(whole.investments).toHaveLength(370);
  }
  expect(new Set(snapshot.ids).size).toBe(snapshot.ids.length);
  console.log("Local audit", snapshot.date, snapshot.counts, whole.inventory);
  const old = previous();
  const docs = generateDocuments(pack, whole, old);
  expect(generateDocuments(pack, whole, docs)).toEqual(docs);
  // Two separate generations, each from a fresh record of the same snapshot, give the same bytes.
  const again = generateDocuments(pack, coverageOf(pack), old);
  expect(FILES.map(file => hash(again[file]))).toEqual(FILES.map(file => hash(docs[file])));
  // The full roster has rows of both kinds, and the report keeps both reasons.
  for (const why of [HEIGHT_GAP, SUMMON_BOND_GAP]) {
    expect(rowsOf(whole, why), why).toBeGreaterThan(0);
    expect(reasonListed(docs[GAPS], why), why).toBe(true);
  }
  if (process.env.CW_DOCS_UPDATE === "1") {
    for (const file of FILES) writeFileSync(join("docs", file), docs[file]);
  } else if (process.env.CW_DOCS_CHECK === "1") expect(docs).toEqual(old);
}, 60_000);
