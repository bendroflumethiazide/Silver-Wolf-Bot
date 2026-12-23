/** Pure renderer. Only derived counts, positions, implementation notes and
 * identifiers leave the audit. Page text and the pack stay on the user's disk.
 * The original files remain a dated archive, including the Stage 1 narrative.
 */
import { COUNT_RULE, countSentences, whyOf, type CoverageRecord, type View } from "./coverage";
import { KIT_ACTIONS } from "./kits";
import type { CwPack } from "./sim";

export const ROSTER = "CURRENCY_WARS_ROSTER_AUDIT.md";
export const GAPS = "CURRENCY_WARS_MISSING_AND_ASSUMED.txt";
export const PLANS = "CURRENCY_WARS_INVESTMENT_COVERAGE.md";
export const FILES = [ROSTER, GAPS, PLANS] as const;
export type Documents = Record<typeof FILES[number], string>;

const plain = (s: string) => s.replace(/[\r\n|]/g, " ");
const position = (v: View) => `${plain(v.owner)} · ${v.place === "on" ? "On" : "Off"} · ${v.cost}-cost`;
const totals = (n: CoverageRecord["counts"]) =>
  `${n.played} played, ${n.partial} partly played, ${n["not-played"]} NOT PLAYED and ${n.description} descriptions.`;
const historical = "The 2026-12-03 roster counted 1,119 lines. The gaps list counted 1,106 because it excluded the 13 lines in Dan Heng • Imbibitor Lunae’s unavailable off-field table. Neither total measures behavioral coverage.";
export const RUNNER = "Run cw-docs.test.ts with CW_PACK set to the local snapshot path and CW_DOCS_UPDATE=1 to regenerate all three reports. The normal test run uses offline fixtures.";

function roster(record: CoverageRecord): string {
  const rows = record.characters.flatMap(c => c.views.length ? c.views.map(v => {
    const n = countSentences(v.sentences);
    // A character a Bond summons says so here: the roster of the pack does not list them.
    return `| ${position(v)} | ${n.played} | ${n.partial} | ${n["not-played"]} | ${n.description} | ${[c.via, c.missing ?? v.typical].filter(Boolean).map(x => plain(x!)).join(" ")} |`;
  }) : [`| ${plain(c.owner)} | — | — | — | — | ${[c.via, c.missing].filter(Boolean).map(x => plain(x!)).join(" ")} |`]);
  return [
    "# Currency Wars roster audit", "", COUNT_RULE, historical, "", totals(record.counts), "",
    "| Character · position · cost | Played | Partly | NOT PLAYED | Description | Data or kit note |",
    "|---|---:|---:|---:|---:|---|", ...rows,
    "", "Open Roster audit in the app for source sentences, component effects and reasons. The gaps report indexes the same sentences by position.",
  ].join("\n");
}

function gaps(record: CoverageRecord): string {
  // Number sentences in page order within each view. Group repeated reasons to
  // keep the complete index readable without copying downloaded ability text.
  const reasons = new Map<string, number>();
  const rows: string[] = [];
  for (const c of record.characters) {
    if (c.missing) rows.push(plain(c.owner) + " · " + c.missing);
    for (const v of c.views) {
      const entries: string[] = [];
      v.sentences.forEach((s, i) => s.effects.forEach((e, j) => {
        if (e.status === "played" || e.status === "description") return;
        const reason = plain(whyOf(e));
        if (!reasons.has(reason)) reasons.set(reason, reasons.size + 1);
        entries.push(`${i + 1}.${j + 1} ${e.status === "partial" ? "P" : "N"}${reasons.get(reason)}`);
      }));
      if (entries.length) rows.push(position(v) + " · " + entries.join(", "));
    }
  }
  return [
    "CURRENCY WARS · EFFECTS AND GAPS", "", COUNT_RULE, historical, totals(record.counts), "",
    "VERIFIED identifies HSR Wiki evidence. ASSUMED identifies a simulator reading or another source.",
    "MISSING means unavailable data. NOT PLAYED means the effect has no demonstrated execution.",
    "A VERIFIED value can be NOT PLAYED. Stage 1 assumptions remain open unless explicitly resolved.",
    "", "Stage 2 countdown reading",
    "The node table gives the whole countdown. The last 100 Action Value form cycle 0. Any excess is cycle 1.",
    "The supplied 4.7 recording (youtube.com/watch?v=g2SUML849uw) shows Plane 1 Boss starting at 1 and 80 (14:07),",
    "Plane 1 Encounter at 1 and 50 (10:15), and Plane 2 Encounter at 1 and 25 (25:49). The marker moves from",
    "1 and 5 to 0 and 96 (16:12 to 16:38). The old doubling interpretation in the archive is superseded.",
    "ASSUMED for Plane 2 and 3 bosses, starts at or below 100 and above 200, including legacy saves. The 50 floor is ASSUMED.",
    "", "Stage 2 base stats and Energy",
    "Base Healing Strength, Shield Strength and DMG Amplification are NOT PLAYED, even when VERIFIED.",
    `Generic healing and shielding use ASSUMED shares of recipient Max HP (${KIT_ACTIONS.heal * 100}% and ${KIT_ACTIONS.shield * 100}%). Equipment support still scales both.`,
    "Earlier-season lead only (wiki.biligame.com/sr/货币战争/伤害乘区, edited 2 February 2026). Unconfirmed for 4.7.",
    "It gives raw healing × Healing Strength / 100 and raw shield × Shield Strength / 100 with a node base HP cap,",
    "Strength as base Strength × its increases, and DMG Amplification as (1 + amplification) × (1 + independent amplification).",
    "These formulas are NOT PLAYED.",
    `ASSUMED starting Energy · ${record.energy.start.source}`,
    `ASSUMED ${record.energy.perAction.value} Energy per action · ${record.energy.perAction.source}`,
    `ASSUMED ${record.energy.perHitTaken.value} Energy per hit taken · ${record.energy.perHitTaken.source}`,
    "A listed gain of zero overrides the generic gain. A listed cost of zero has no confirmed casting rule.",
    "Absent character data uses ASSUMED same-cost median Strengths or the built-in table if the cost has no pages.",
    "On a readable page a missing ordinary Strength field counts as zero. Older packs lack download history.",
    "", "Gaps kept open at the end of stage 2",
    "Height is not tracked: an amount that grows with Height is NOT PLAYED, and Emblem passives use the ASSUMED Height of 1.",
    "A conditional Summon Bond row is listed and NOT PLAYED: no reader knows whether the Bond is active for that row.",
    "Healing, Shield, Strength and DMG Amplification formulas: only the earlier-season lead above, unconfirmed for 4.7. They stay NOT PLAYED, and no 4.7 value is assumed for them.",
    "Astropolis Merchant Guild: the Lucky Strike amounts per Guild character are VERIFIED and played, with ASSUMED amounts at 2 and 3 stars.",
    "NOT PLAYED there: levels counted by 3-star Guild characters, the Experience per paid refresh, the free refresh per node,",
    "the Guild character in the Store, the Treasury, and the sale of Store characters upgraded to 2, 3 or 4 stars at the 1-star price.",
    "The upgraded sale is VERIFIED on the page. No source gives the odds of each star, so none is invented.",
    "", "Index by character and position, in page order. In 3.2 P4, sentence 3, component 2 is partly played for reason 4. N means NOT PLAYED.",
    ...rows, "", "Reasons", ...[...reasons].map(([why, n]) => n + ". " + why),
    "", "Inspect the local pack using the app for the underlying text. The following historical notes preserve the original assumptions.",
  ].join("\n");
}

function plans(record: CoverageRecord): string {
  const counts = ["Environment", "Silver", "Gold", "Prismatic"].map(rarity => {
    const list = record.investments.filter(p => p.rarity === rarity);
    const count = (status: string) => list.filter(p => p.parser.status === status).length;
    return `| ${rarity} | ${list.length} | ${count("full")} | ${count("partial")} | ${count("none")} |`;
  });
  const exceptions = record.investments.filter(p => p.parser.status !== "full" || p.approximation);
  return [
    "# Currency Wars investment coverage", "",
    "The run parser checks each plan. Recognition includes approximations and conditional grants. It does not establish that every effect fires as written.",
    "", "| Type | Plans | Full recognition | Partial | None |", "|---|---:|---:|---:|---:|", ...counts,
    "", "## Unresolved plans and approximations", "",
    "See Data check for the source text and the individual omissions in your download.",
    "", "| Plan | Type | Parser result | Recognized parts | Unresolved parts | Approximation |", "|---|---|---|---:|---:|---|",
    ...exceptions.map(p => `| ${plain(p.name)} | ${p.rarity} | ${p.parser.status} | ${p.parser.applied.length} | ${p.parser.missing.length} | ${plain(p.approximation ?? "")} |`),
  ].join("\n");
}

export function generateDocuments(pack: CwPack, record: CoverageRecord, previous: Documents): Documents {
  const header = `Currency Wars ${plain(pack.version)} · ${plain(pack.source)} · ${plain(pack.fetchedAt)} · ${record.stars}★ · ${record.characters.length} characters`;
  const body = { [ROSTER]: roster(record), [GAPS]: gaps(record), [PLANS]: plans(record) };
  function render(file: typeof FILES[number]) {
    const marker = (s: string) => file === GAPS ? "--- " + s + " ---" : "<!-- " + s + " -->";
    const begin = marker("CW GENERATED BEGIN"), end = marker("CW GENERATED END");
    const old = previous[file].replace(/\r\n/g, "\n");
    const start = old.indexOf(begin), stop = old.indexOf(end);
    const block = [begin, header, "", body[file], "", RUNNER, end].join("\n");
    if (start === -1 && stop === -1) {
      const heading = file === GAPS ? "HISTORICAL RECORD" : "## Historical record";
      return [block, "", marker("CW PRESERVED BEGIN"), heading, "",
        "The material below preserves the earlier audit and stage notes. Its old status labels and totals are historical.", "",
        old.trimEnd(), marker("CW PRESERVED END"), ""].join("\n");
    }
    if (start < 0 || stop < start || start !== old.lastIndexOf(begin) || stop !== old.lastIndexOf(end))
      throw Error("Damaged generation markers in " + file);
    return old.slice(0, start) + block + old.slice(stop + end.length);
  }
  return { [ROSTER]: render(ROSTER), [GAPS]: render(GAPS), [PLANS]: render(PLANS) };
}
