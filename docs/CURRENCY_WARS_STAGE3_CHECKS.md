# Currency Wars 3.0, stage 3 checks

## Run test split at `4eb808d`

The original `currencywars-run.test.ts` contained **42 top-level suites**. The brief counted 41.
All 42 are accounted for. The two suites left in the original file cover the run simulator
(including the exact `SMART_CLEARS` list) and store refresh.

| File under `src/lib/__tests__/` | Suites | Cases | Passed offline | Skipped offline |
| --- | ---: | ---: | ---: | ---: |
| `currencywars-run.test.ts` | 2 | 13 | 13 | 0 |
| `cw-run-advisor.test.ts` | 1 | 3 | 3 | 0 |
| `cw-run-combat.test.ts` | 5 | 29 | 29 | 0 |
| `cw-run-elation.test.ts` | 3 | 9 | 9 | 0 |
| `cw-run-equipment.test.ts` | 10 | 46 | 46 | 0 |
| `cw-run-escapade.test.ts` | 4 | 20 | 20 | 0 |
| `cw-run-investments.test.ts` | 6 | 33 | 32 | 1 |
| `cw-run-moves.test.ts` | 4 | 25 | 25 | 0 |
| `cw-run-parsing.test.ts` | 7 | 23 | 23 | 0 |
| **Total after the split** | **42** | **201** | **200** | **1** |
| **Before the split** | **42** | **201** | **200** | **1** |

Vitest 3.2.7 listed 200 runnable tests offline on each side. The JSON run reports also include
the skipped Intern Development Plan test in `cw-run-investments.test.ts`, which needs `CW_PACK`.
The sorted lists matched exactly, including duplicates. Each entry in the run comparison was
`[ancestorTitles, title, status]`. The TypeScript printer also gave identical code for all 42
suite bodies after removing comments and normalizing line endings. The cohort comment now describes
the new recording rules. Shared packs and board builders moved to `fixtures/cw/run-subjects.ts`.

No approved `CW_PACK` path was available for this check. The snapshot-only comparison remains unverified.

## Historical and live records

The historical files under `src/lib/__tests__/fixtures/cw/` stay at their starting contents.
In particular, `clear-rates-stage1.json` was a working record through stage 2. Its name reflects
when the harness was introduced. It contains **12** smart clears at this commit. The **34**
stage 1 clears used for the original threshold are in the `before` part of
`clear-rates-stage2-countdown.json`.

| Frozen file | SHA-256 of the text with Git checkout line endings normalized to LF |
| --- | --- |
| `clear-rates-stage1.json` | `49f17289a29c79c097a50b6025515ba1566509d6c2f274ec0b13b9ac955a5de8` |
| `clear-rates-stage2-final.json` | `7acee2a3ff5bb2d08fb46fe15182a83e9c7acfea7e66c7787e7d70b44a82ca3c` |

`cw-golden.test.ts` checks the first hash and the original seeds, odds boards and team lab inputs.
It still checks the 2.0.1 baseline and saves. `cw-stage2-measurements.test.ts` checks the second
hash, the frozen countdown correction, the unchanged stage 2 enemy HP and the original cohort
totals. The stage 1 smart and passive thresholds remain in `currencywars-run.test.ts`.

`cw-stage3-live.test.ts` repeats the measurements on the running code. The first recording
matched the old JSON exactly after excluding the two `about` descriptions and the stage label
`final.code`. Both live records include the same 40 seeds, `s0` through `s39`, at A0-1.

- `clear-rates-stage3.json` includes the buying and passive PACK runs, 48 odds boards and 36
  team lab rows. The test builds the golden scenarios first and repeats the buying cohort and
  odds table with warm, empty and full kit caches.
- `boards-stage3.json` includes the PACK runs, 35 enemy HP boards and both STAGE2_PACK cohorts.
  The first recording gave 12/40 and 0/40 on PACK and 37/40 and 0/40 on STAGE2_PACK.
  These are the historical buying and passive policies. The calibration player's two modes
  both buy units.

### Recording an intentional change

Run the comparisons first. Investigate any movement and explain it in the stage 3 notes.
To update only the two live measurements in PowerShell, run the following from the repository root.

```powershell
$env:CW_GOLDEN_UPDATE = "1"
try {
  node --import 'data:text/javascript,globalThis.__dirname=process.cwd()' node_modules/vitest/vitest.mjs run --configLoader runner cw-stage3-live.test.ts
} finally {
  Remove-Item Env:CW_GOLDEN_UPDATE
}
```

Review the diff and run again with the variable unset. Leave `CW_STAGE2_COUNTDOWN_RECORD`
unset. Only an exact `CW_GOLDEN_UPDATE=1` enables the live writers. Select `cw-golden.test.ts`
or `cw-golden-stage2.test.ts` separately to update `golden-fights.json` or `golden-stage2.json`.
Explain the reason for each changed scenario. Recording the live measurements leaves the
independent PACK seed list in the core test untouched.

### Verification

- With recording enabled, ran the live tests alongside the historical checks, filtering out the
  working golden writer. Compared raw file SHA-256 values before and after. All ten pre-existing
  JSON files were byte-identical, including both working goldens, the 2.0.1 baseline, the three
  saves, the three clear-rate files and `coverage-before.json`. No golden scenario changed.
- In-memory probes added one space to each historical hash input, increased the first live win
  share by 0.01 and increased the first live board's enemy HP by 1. All four checks failed at
  the intended comparisons. The probes left the fixtures unchanged.
- Coordinator check with recording disabled passed typecheck, lint and the full offline suite.
  All 60 files passed with 1,067 tests passing and 61 skipped. The two additional tests outside
  the split are the two live comparisons.

## Odds, Trotters, lookahead and enemy strength

Checked the merged starting code at `f01f103`. The simulator files still matched `4eb808d`.
Ten regression cases failed before the changes. The separate Elation check already passed.

- **Ordinary odds.** The page used 40 trials on the preparation tick and the report used 24
  on the next tick. On `main-twin-dragons` this gave 6/40 and 2/24. Both now use
  `ODDS_TRIALS` (40) and the same `seed:tick:odds:i` streams from preparation.
  Explicit counts and the 30-trial defaults for `fightOdds` and `outlook` remain available.
- **Hidden fights.** The real Trotter roll still uses `seed:trotter:postStepTick`. Bubble Wolf
  goes first, followed on misses by Fantastic Fauna and the eligible Trotter Virus or Virus+
  wearer. Each preview trial uses its own seed with `:trotter` appended. Its combat stream
  remains independent. Advisor seeds depend on the run seed, plane, node and trial index,
  so moving the tick with a candidate action keeps the same luck. Neither preview reads
  the real Trotter stream.
  - A report conditions all trials on the known result, including a miss. Consequently the
    mixed preview and the conditional report can differ. With Fantastic Fauna on the
    Twin Dragons board, `odds0` gave a Trotter fight. The old report had 5/24, the
    new preview 15/40 and the new report 40/40. On `odds2` the roll missed and the
    report went from 2/24 to 8/40. These are simulator results on the starting model.
- **Lookahead.** After Reward, the advisor skips Supply and further Rewards. It now selects
  the intervening Strategy fight before a later Combat. With no fight left on the plane,
  it returns a no-fight outlook and no moves.
- **Elation.** The first Elation hit on `elation-bond3-aha1` showed both Lucky Strike and
  ordinary hits across 12 trials. Repeating the same indices reproduced the sequence.
  Elation already drew inside each fight and needed no engine change.
- **Enemy strength.** The page omitted the rule multiplier. The report omitted weakening
  and the GM HP setting. Both now use the same calculation as the enemy HP budget before
  per-enemy affixes. The page shows ordinary enemy strength while a Trotter is unknown.
  The fight and report apply the actual Trotter multiplier. The HP calculation keeps the
  original multiplication order to preserve floating-point results. The test combines
  Precise Demolition, a level 3 Cracking Chip and 75% GM HP with both Trotter outcomes.
  The fixture's +66% table HP boost gives about +20.02% applied HP at the existing
  ASSUMED exponent of 0.36. Both percentages are available in `enemyFactors`.
- **Planet of Entertainment.** With 180 gold, converting future nodes to Rewards can make
  this Combat the last one, changing the Elite wave and strength. The preview now anticipates
  this without changing the saved layout. Battle still performs the conversion on entry.

### Golden changes and replay

Only `golden-fights.json` changed. Every row below changed for the same reason. The report
now samples the page's 40 preparation trials in place of 24 post-step trials. None of these
boards needed a Trotter adjustment. The numbers are trials won.

| Scenario | Old / 24 | New / 40 |
| --- | ---: | ---: |
| main-ftl-no-4star-page | 0 | 1 |
| main-quintet-level2 | 0 | 1 |
| main-twin-dragons | 2 | 6 |
| main-adjacent-kit | 22 | 35 |
| main-affix-jail | 0 | 1 |
| elation-bond3-aha1 | 7 | 9 |
| elation-malevolent-smirk | 10 | 16 |
| express-warp | 1 | 1 |
| express-whistle | 2 | 5 |
| express-whistle-only | 2 | 6 |
| run-s3-smart P1-3 | 8 | 13 |
| run-s3-smart P1-4 | 2 | 4 |
| run-s3-smart P1-6 | 4 | 0 |
| run-s3-smart P1-7 | 0 | 3 |
| run-s3-smart P1-9 | 2 | 7 |
| run-s3-smart P2-1 | 2 | 5 |
| run-s3-smart P2-2 | 4 | 2 |
| run-s3-smart P2-7 | 19 | 34 |
| run-s3-smart P3-1 | 8 | 10 |
| run-s3-smart P3-4 | 0 | 7 |
| run-s3-smart P3-5 | 8 | 4 |

The only other diff was the final state digest of `run-s3-smart`. Substituting just the
old P3-5 chance into the final report in memory restored the original digest. All fight
digests, settlement fields, the stage 2 golden, both stage 3 live records and the frozen
measurements stayed unchanged.

For a separate before/after comparison, played every `SCENARIOS` board as given and again
with Fantastic Fauna and Bubble Wolf's Trotters enabled. Then used `playRun` on `STAGE2_PACK`
for both buying policies, s0–s9, A0-1 through A8-1 at even ranks. Hashed each post-battle
state excluding only `last.chance` and `last.enemy`, plus the calibration rows. Both passes
gave 1,893 fights including 37 Trotter fights, 100 completed runs and 74 clears. The SHA-256
was `37304b0fb74336582bfc4c8a656b28f5f805547484c036d5fbaae0364b8063ad` on both passes.
These offline checks cover replay and rewards. They do not measure the real wiki roster.
