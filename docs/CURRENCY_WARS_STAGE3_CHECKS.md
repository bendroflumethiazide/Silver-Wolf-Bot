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

## Kit size after the Energy correction (defect 2)

### Reproduction and method

At `736e92c` the kit reference still played one countdown and used its exact damage ratio.
The generic Energy correction was already in place. On `STAGE2_PACK`, 1-star Topaz & Numby
On-Field against one Boss at 150 AV, a 100-cost Ultimate starts with 80 Energy.

* At equal SPD 100 the ally acts first. Moving the bonus from 19.99 to 20.01 raised
  the factor from 1 to 4. The only turn gained a whole Ultimate.
* With no bonus, changing ally SPD from 99.9 to 100.1 moved the incoming hit past that
  turn. The factor dropped from 4 to 1. The two estimates now differ by 0.03.
* These remain real thresholds in the battle. Only the estimate used to size a hit changes.

**ASSUMED choice.** Calculate an expected number of casts per reference countdown using
neighbouring discrete fight outcomes. For an input x between L and H, set w = (x − L)/(H − L).
The estimated rate is (1 − w) × casts(L) + w × casts(H). Price the extra fraction of a cast
at its measured change in *whole kit* output. Equivalently use the same weighted average
of the two damage ratios. This includes the effects of an earlier cast, even when the count
is constant. Dividing total Energy by cost would also count Energy gained after the last
chance to cast.

Interpolate independently over bonus Energy (one generic incoming hit, 20),
ally SPD and enemy SPD (10 points, the normal-to-Elite gap). Exact multiples take one
sample on that axis. Non-casters skip the extra Energy sample. This assumes linear change
between samples. It can credit some damage before a real cast is possible and can miss
a narrow trigger between samples. It leaves differences between countdowns intact.

**Shared reference.** The 300 AV in `profiles.ts` belonged to the doubled clock. Use a single
target for 150 AV, the Plane 2 and 3 Boss countdown. At base ally SPD, the midpoint of normal
and Boss SPD (105) weights 100 and 110 equally. This gives a first hit before the turn in
one of the two orders. A tie at 100 would always give the ally priority. This is an ASSUMED
comparison for all listed kits in the pack, independent of node and purchases. For example,
1-star Jade Off-Field has power 3.2 instead of 2.953846. Serval in the scenario pack gets
1.4 + ½ × 1.8 on one target. The same per-pack medians and cost/position growth rules apply.

`assembleFight` still uses that shared power for kits with numbers. Other kits still use
the node's base countdown, reference SPD, class and bonus Energy. Countdown affixes and
purchased SPD retain their effects on played turns. A Boss-class enemy shapes the reference
even outside a Boss node. Ultimate Instant stays off in the reference. Team effects and
records of squad damage stay excluded. No changes to assembly, Energy, enemies or played
turn order were needed.

### Comparison on the offline roster

Set `CW_KIT_SWEEP=1` and run `cw-stage3-kit-rate.test.ts` under Vitest. With an approved
snapshot, `CW_PACK` adds it to the same sweep. There was no approved snapshot available.
The real roster's factors, costs, timings and clear rates could not be checked here.

23 characters, 26 legal character/position pairs and stars 1–3 gave 78 profiles. Each
used three targets for 100, 125 and 150 AV and a single Boss for 150 and 180 AV.
Enemy SPD was 100. With no Energy bonus, test ±0.1 SPD point around 90, 100, 110, 125
and 133⅓. At SPD 100 test ±0.01 Energy around bonuses of 10, 20, 30, 40, 60, 80 and 100,
including the first-cast boundary. The long method plays eight consecutive countdown
lengths as one fight, giving a base-speed attacker at least eight turns.

Absolute differences in factor units follow. Changes compare each request with the
single-countdown result on the same inputs. Two timings in ms cover the sweep including
cache lookups in Node/Vitest. They depend on machine load and order of execution.

| Method | Largest SPD jump | SPD jump among Ultimate holders | Largest Energy jump | Mean / max change | Fight samples | ms, two passes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Single countdown | 38.452055 | 3 | 3 | 0 / 0 | 4,680 | 574 / 326 |
| Eight countdowns | 2.519547 | 0.252475 | 0.296440 | 1.590758 / 42.667265 | 4,680 | 2,661 / 1,464 |
| Calculated rate | 0.384521 | 0.030000 | 0.003000 | 0.097821 / 38.067534 | 7,190 | 499 / 352 |

All three methods had 9,360 requests, 4,680 misses requiring simulation and 1,024
retained entries. Empty profiles can bypass the cache. Each entry stores one final
factor against the exact effective profile, countdown, shape, both speeds and Energy.
One miss can require up to eight samples. They share no random stream with a run.
FIFO eviction, reverse-order replay, cold, warm and full cache checks still apply.
The old key already distinguished the inputs. Rounding a request to one of the
sample points would lose that property.

The largest single-clock SPD jump was 3-star Jade Off-Field on the 100 AV wave.
At SPD 99.9 no plain attacker acts and the old fallback was 1. At 100.1 the factor
was 39.452055. The new pair is 39.067534 and 39.452055, which also explains the
large maximum change. The long method's largest SPD jump was 3-star Dan Heng • Imbibitor
Lunae On-Field on that wave. Its largest Energy jump was 1-star Trailblazer (Elation)
Off-Field on a 100 AV wave around 40 bonus Energy. Extending the window still leaves
discrete casts and gives later actions much more influence.

Some separate checks at 150 AV, SPD 100 against 105, no bonus, 1 star. The Counter
control is a profile with just a ×1 Counter. Listed damaging summons are measured
with their owner. The existing exclusions for assumed helpers and healing tallies remain.

| Subject | Shape | Single | Eight | Rate |
| --- | --- | ---: | ---: | ---: |
| Topaz & Numby On-Field | Boss | 4 | 3.012 | 2.500 |
| Topaz & Numby On-Field | wave | 3.200 | 2.673 | 2.011 |
| Castorice Off-Field | Boss | 2.850 | 15.133 | 2.850 |
| Evernight Off-Field | wave | 10.784 | 11.554 | 10.678 |
| Counter | Boss | 2.000 | 1.775 | 2.000 |
| Counter | wave | 3.200 | 3.442 | 3.244 |

For Topaz the cast rates per countdown were 1, 1 and 0.5 on a Boss, and 1, 1.125 and 0.5
on a wave. At equal SPD a bonus of 5 gives 0.25 casts and factor 1.75 on a Boss. The
19.99 / 20.01 pair now gives 3.9985 / 4. With no incoming attacks over 200 AV,
a listed gain of 20 gives a second-turn cast and a listed zero gives none. Over
300 AV a listed 10 per attack casts on turn three, whereas the generic 60 per action
casts on turns two and three. Each sample plays the listed rules and cap.

The calculated rate had smaller jumps and less average change, preserved the short
clock's treatment of summons and opening Energy, and took less time than the long
window in both passes. No timing threshold is part of the tests.

### Before tuning

`calibration-stage3-kit.json` compares the Energy correction at `736e92c` with this
kit change. The starting table matches `stage3-energy` in `calibration-stage3-energy.json`
exactly. The player in `scripts/cw-calibrate.ts` buys Experience towards level 8, buys
affordable offers keeping 4 gold, hands out equipment, takes first choices and plays
easy Encounters. The arranged policy also calls `autoArrange` before and after equipment.
100 completed runs per rank and policy, seeds s0–s99. Clear rates are percentages.
Brackets give 95% Wilson intervals for the new clears. Casts count character Ultimates
per non-Reward fight. The file also gives both intervals and results by kind and plane.

| Rank | Arranged clears | Casts | Unarranged clears | Casts |
| --- | --- | --- | --- | --- |
| A0-1 | 99 → 100 [96–100] | 0.2103 → 0.1800 | 94 → 97 [92–99] | 0.1866 → 0.1760 |
| A2-1 | 96 → 98 [93–99] | 0.4378 → 0.4163 | 86 → 93 [86–97] | 0.3874 → 0.3574 |
| A4-1 | 85 → 92 [85–96] | 0.4631 → 0.4019 | 70 → 79 [70–86] | 0.3950 → 0.3723 |
| A6-1 | 54 → 70 [60–78] | 0.4699 → 0.4335 | 46 → 55 [45–64] | 0.4272 → 0.4100 |
| A8-1 | 32 → 50 [40–60] | 0.5766 → 0.5229 | 29 → 34 [25–44] | 0.4826 → 0.4688 |

The offline roster clears more runs and casts slightly less often in each cell. The
size and direction of a change to a particular hit depend on its kit. Earlier kills
can remove a cast opportunity, and different wins also change the boards reached.
The difficulty target is a judgement for the wiki roster. These figures alone do
not justify tuning to that target on this fixture.

To replay, use the calibration commands in `CURRENCY_WARS_STAGE3.md` with
`CW_CALIBRATE=STAGE2_PACK`, `CW_CAL_LABEL=stage3-kit` and a fresh `CW_CALIBRATE_OUT`.
The full pass saved the file before a Vitest task-update timeout. Repeating
`cw-calibration.test -t local` with `CW_CAL_RANKS` set to one rank at a time and a
second shared output path passed all five batches. All 1,000 individual run records
matched exactly by key. The batch file orders the keys by rank first and the single
pass orders them by policy first. The summary test merged both with the earlier
Energy run file.

### Checks and reasons for re-recording

* `cw-stage3-kit-rate` checks the two Topaz jumps, real casts either side of the
  boundary, overrides, Jade and Serval's reference, and every cache input in both
  orders. The previous estimates fail the jump bounds, Jade's power and the
  distinct estimates for 19.990 and 19.991. A separate three-axis check works out
  the eight weights independently and checks the second request plays no fights.
* `cw-fight-kitsize` still requires distinct values on each side of the old rounded
  keys and now bounds the difference. Filling the FIFO plays 2 × capacity − 1 samples
  because only the first enemy speed lands exactly on the grid. Re-reading it plays
  zero, the next insertion plays two and the evicted first request plays one.
* In `cw-run-combat`, `settle:0` now loses with 92.47% cleared. `settle:2` is the next
  one-fall win. At 99.19 of 180 with 35 AV charged it still earns exactly 1 gold
  and 4 HP. Ignoring the charge would still give 2 and 8.
* `cw-report-oracle` keeps the same 83 fights and node counts. The changed damage
  gives 59 wins and 24 losses overall, previously 57 and 26. The checks against
  individual events and all required witnesses remain.
* `boards-stage3.json` changes only the fixture cohort and its summary. Buying
  clears 37/40, previously 36. Only s12 changes outcome, with 12 wins instead of 4.
  The other changed buying rows are s0, 2, 9, 10, 11, 14, 16, 20, 21, 22, 24, 28,
  35, 36, 37 and 39. Passive s9, 17, 32 and 33 change, still 0/40 clears.
  All 35 enemy HP boards are unchanged.
* In `clear-rates-stage3.json` the `PACK` cohorts and exact seed pins stay unchanged
  (12/40 buying and 0/40 passive). Changed damage moves 36/48 odds rows. Average
  win rate goes from 0.606944 to 0.588889 and 28 → 26 boards exceed one half.
  Five win counts change out of 30 trials each. Hard Encounter goes 22 → 12,
  adjacent kit 22 → 9, Jail 1 → 0, Pearl 30 → 27 and Whistle 4 → 5. In the team
  lab 12 low and 8 mid rows change. The mean goes from 0.573148 to 0.49259.
  The frozen stage 1 and 2 measurements, baseline and saves remain untouched.

#### Working goldens against `736e92c`

Every one of the 48 `golden-fights.json` scenarios changes its input. With the same
offensive Strength, assembly divides by the new kit power relative to its scale.
The shorter shared clock gives entry hits more weight per plain action and changes
the pack medians used for typical kits. Interpolation also changes the factors
measured on the node itself. For example, 1-star Welt's hit rises from 355.9 to
714.3, Serval's in the adjacent kit rises from 996.6 to 1,302.3, and Kafka's in the
hard Encounter falls from 774.3 to 400.5. The input differences are ally hit sizes
apart from the two tick changes below. The index and comparison with 2.0.1 follow
the new records. All ten direct engine cases, both whole runs and `golden-stage2.json`
remain unchanged.

* **Input only.** The resized hits have no effect on the recorded fight, report or
  settlement (including attacks capped by the HP left and turns never reached).
  This covers `main-strategy-p1`, `main-reward-p1`, `main-boss-p3-rewards`,
  `main-revive35-falls`, `main-star-shifting`, `main-natural-3star`,
  `main-ftl-4star-page`, `main-ftl-no-4star-page`, `main-summons-dot-quintet`,
  `main-overkill`, `elation-bond5-boss-early-win` and `express-forward4-spd`.
* **Damage or timing changes with unchanged result, kills, casts and settlement.**
  `main-combat-p1`, `main-combat-p1-elite`, `main-encounter-easy`, `main-boss-p1`,
  `main-boss-p3`, `main-boss-p3-loss`, `main-wrong-placement`, `main-store-stats`,
  `main-quintet-level2`, `main-twin-dragons`, `main-affix-showdown-encounter`,
  `main-affix-brawl-combat`, `main-affix-brawl-boss`, `main-lucky-items`,
  `main-affix-lead-by-example`, `main-ore-on-kill`, `elation-yao-guang`,
  `elation-bond3-aha1`, `elation-bond5-aha2`, `elation-silver-wolf-mmr`,
  `elation-sparkle-laughter`, `express-warp`, `express-forward2-fuel-rail`,
  `express-forward2-early-win` (last digit of damage), `express-whistle`
  (also 10% → 12.5% in its 40 report trials), `express-whistle-only` and
  `express-forward2-boss`.
* **Fixtures preserving a specific settlement.** In `main-encounter-hard` the
  squad with the smaller Kafka hit loses on ticks 2 and 3. Tick 4 is the next win,
  keeping the equipment rewards and oracle checks. Odds move from 77.5% to 40%.
  In `main-affix-time-assassin` tick 7 no longer charges Squad HP through the
  assassin. Tick 8 still takes 7 AV and 2 Squad HP and ends in defeat at 143.
  The different draws give one kill instead of two, zero casts instead of two
  and 11 HP lost instead of 10. The old description also mentioned a fall absent
  from the previous record.
* **Fewer kills.** Smaller Kafka hits leave the last enemy alive in
  `main-adjacent-kit` and `elation-pearl`. Wins become losses with 4/5 and 5/6 kills,
  94.7% and 86.4% cleared, 5 and 6 HP lost. Odds move from 70% to 27.5% and 100%
  to 92.5%. In `main-affix-jail` the loss goes from five kills to four, 97.2% to
  76.4% cleared, 5 to 6 HP lost and 2.5% to 0% odds.
* **Different casts.** `main-belobog-robot` and `main-affix-showdown-boss` run
  past the previous ends of 98.58 and 98.76. Feixiao gets an Ultimate at 99.65
  and 99.01 respectively. In `main-affix-lost-luck` Welt finishes at 95.98,
  before Feixiao's former cast at 99.04.
* **Ore roll.** `elation-malevolent-smirk` finishes at the same time but has
  84 hit events instead of 88. The changed fight consumes different draws from
  the stream used for settlement and the ore changes from Blue to White.

## Stage 3b snapshot suite

These checks started on `9f70a00`, the same tree as `5eac971`, before the Boss change.
`CW_PACK` pointed to the approved 60-character snapshot dated 2026-12-23
(SHA-256 `a3f088c3fd64e565494836eac202e75af1ee0bc5895fe3ba27191afe73d141af`).
Both assertion failures reproduced individually. The traces below use the simulator.
No real fight was available for comparison.

### Two outdated tests

* **Yunli On-Field** in `cw-coverage`. The On-Field card lists 240 Energy.
  The ability text says it consumes 120. The existing reader uses the card for the
  cast threshold and the engine deducts that cost. This check describes that behaviour.
  With the ASSUMED stage 3 defaults, Yunli starts at 0.8 × 240 + 30 bonus = 222.
  At a fixed draw of 0.5, Taunt directs five hits to her at 50 AV, adding 100.
  She casts at 100 before acting. Each following check comes after a gain of 60
  for her action and ten hits worth 200. She casts again at 200, 300 and 400.
  Removing the Taunt sentence sends every hit to the guard. The four checks then
  see 222, 282, 102 and 162 Energy, so she casts only at 200. The old expectations
  (200 and 400 with Taunt, 400 without) used 0.5/30/10. Both profiles still have
  the same cost. The 0.6999 and 0.7 target checks and partial-coverage evidence remain.
* **Gold Investment** in `cw-investment-claims`. The delayed-payment test took an
  extra Strategy on both sides. The blank card used for later picks inherits the
  first snapshot Strategy's Prismatic grade. Only the control took it free.
  Both sides entered the second Reward fight at `audit:6`. Replaying assembly
  and the fight with a counted copy of that stream showed why the inventories
  already differed before the second node entry.

  | Before the correction | Enemy level | HP per enemy | Hits | Draws through fight | Second ore draw (one-based) | Ore |
  | --- | ---: | ---: | ---: | ---: | ---: | --- |
  | Plan | 4 | 343.58 | 7 | 28 | 31 (0.973896) | Gold |
  | Control | 1 | 329.53 | 6 | 25 | 28 (0.518118) | White |

  Reward gold and the first ore consume the two intervening draws. Both walks now
  take the same blank card through the same selection step. The banked-refresh
  cases compare every battle's tick and enemy level as well as the original
  inventory, grant timing and refresh checks. All 21 snapshot plans with delayed
  grants passed the focused check. Neither correction changed the game rules.

### Regression checks

* **Kit size.** At enemy SPD 130 the Topaz reference gave a factor of
  1.0000000000000004 for a bonus of `0.1 + 0.2` and 1 for `0.3`.
  Both expressions near the 30-point boundary, `0.1 + 0.2` and `0.7 - 0.4`, now sample
  only 30. The estimator snaps only within two machine epsilons scaled to the
  point magnitude or one grid step, whichever is greater. All three requests
  keep separate exact cache entries. A bonus of 0.299999 still samples 20 and 30
  and gives a distinct factor. Repeating each cached request plays no extra fight.
* **Advisor.** On an empty field the panel claimed 0% and a +100% gain from
  deploying the bench. Silver Wolf also gave 0% in the full view. With only
  Rewards and Supply left the advisor claimed 100% and a replay. The new page
  tests reproduced each message before the fix. The panel now checks whether
  the advisor actually simulated the current squad. It distinguishes a missing
  deployment from the end of the plane's fights, and keeps the deployment action
  without claiming a measured gain. A deployed squad losing every trial still
  shows 0% and the trial count. A Reward before a Strategy still shows the
  Strategy forecast, even though the Reward itself has no trials.
* **Elation settlement.** The 112-fight comparison took 6.204 s in the initial
  suite and 2.167 s alone. Only this test gets a 20 s timeout. Its event,
  report and ore checks are unchanged.

### Suite results before tuning

The original snapshot run had 1,209 passes, 9 skips and 4 failures in 68 files.
Besides the two assertions and Elation above, the unrelated warp simulator's
long-run rates test took 5.625 s and hit its 5 s timeout. It passed alone in
3.900 s and was left unchanged. Vitest also reported two worker timeouts
calling `onTaskUpdate`. After the fixes, both coordinator runs got through
typecheck and lint and passed all 1,142 active offline tests, but each exited
with one such worker timeout. The two-worker snapshot run likewise passed
1,217 tests with 9 skips and exited with one worker timeout.

The focused snapshot run after the fixes passed all 11 selected cases across
the five test files. The kit and page regressions include controls that passed
before and after the fix, including the valid 0% forecast and Reward look-ahead.

For a clean exit I repeated the full suite with a single Vitest worker.
The command from the repository root was
`node --import 'data:text/javascript,globalThis.__dirname=process.cwd()' node_modules/vitest/vitest.mjs run --configLoader runner --pool=threads --minWorkers=1 --maxWorkers=1`.
Both runs exited 0 with all 68 files passing.

| Run | Passed | Skipped | Duration |
| --- | ---: | ---: | ---: |
| Offline | 1,142 | 66 | 193.79 s |
| `CW_PACK` set to the approved snapshot, with `--reporter=verbose` | 1,217 | 9 | 583.43 s |

Both runs included the golden fights, live measurements and 2.0.1 save checks.
Recording was off. The entire `src/lib/__tests__/fixtures/cw/` directory was
unchanged against `5eac971`.

## Stage 3b independent checks before the v seeds

I checked the merged code at `272c8a9` with Boss 1.6, HP scale 1.08, the chosen
ASSUMED Energy values and the existing Express cap. The wiki tests used the
approved 4.7 snapshot (60 characters, SHA-256
`a3f088c3fd64e565494836eac202e75af1ee0bc5895fe3ba27191afe73d141af`).
All fights here are simulator fights. No classification or balance value changed.

### Two defects reproduced and fixed

- On a Reward node with Resolution: Planet of Entertainment and 180 gold,
  `battle` converts later non-Boss nodes to Rewards. The advisor forecast Strategy
  at index 2 even though the next fight was the Boss at index 4. The regression
  in `cw-stage3-odds.test.ts` checks the actual converted layout, forecast and
  24-trial outlook. The advisor now uses the same activation condition as battle.
  A purchase that would change the forecast opponent is excluded with a reminder,
  so it cannot earn a gain by switching fights. At 179 gold the forecast stays
  Strategy. At 185 the five-gold purchase keeps the Boss. This remains a replay
  with the current squad, without predicting intervening rewards.
- The `odds0` page test rolled Trotters from Fantastic Fauna with Bubble Wolf
  inactive. The old notice credited Bubble Wolf. The save records a boolean only,
  so the notice now reports the easier fight and the extra ore on a win without
  naming a source. The new assertion failed on the old notice and passed after
  the change. The `odds2` miss showed no such notice in either version.

The changes affect the advice and displayed report only. The battle still applies
the original conversion, the calibration player never asks for advice and no save,
golden, seed pin or calibration cohort needed rewriting.

### How the regressions failed

I used a fresh Vitest process per change, recording disabled. An ignored Vite
pre-transform supplied the historical file from `git show` where a revision is
listed below. Otherwise it replaced just the specified expression or values in
memory. All 40 such runs failed assertions. Together with the direct check of
the old Bubble Wolf notice, the failure logs named 65 distinct tests. I matched
each name to a pass in the unmodified snapshot suite. Running without the
transform uses the checked-out files. The extra fault injections exercise
invariants and do not imply that every fault shipped in a previous version.

| Test file or group | Isolated change | Failure on that change |
| --- | --- | --- |
| `cw-stage3-energy` | Restore 0.5 / 30 / 10 | The run lost its cast at 100 AV. The opening, action, incoming hit and pre-action checks also failed. |
| Energy boundaries | Require more than the cost instead of allowing equality | The cast exactly at the cost at 100 AV disappeared. |
| Energy overrides, three separate changes | Ignore the fight override, default a listed zero by truthiness, ignore the per-attack exception | The old-Energy control cast, the zero-gain case cast at 200, and the per-attack case cast at 200 instead of 300. |
| `cw-coverage`, snapshot Yunli | Restore 0.5 / 30 / 10 | Casts reverted to 200 and 400. The current 100, 200, 300 and 400 expectation and 70% targeting checks remain. |
| `cw-investment-claims`, Gold Investment | Use the free control grant again | At matching ticks 4 and 6 the Prismatic run faced level 4 and the control level 1. The new check catches this before the shifted ore roll can obscure the payment test. |
| `cw-stage3-kit-rate` | Use a single discrete sample | The opening Energy boundary jumped by 3 where the test requires less than 0.01. |
| Kit reference | Restore 300 AV and enemy SPD 100 | Listed move sizing gave 2.953846 instead of 3.2. |
| `cw-fight-kitsize` and kit rate | Round SPD, enemy SPD and Energy in the cache key | Distinct requests collided. The profile/input case kept four entries where seven were needed. |
| FIFO, two changes | Remove eviction, then separately move entries on read | The oldest request was still cached when it should have been replayed. Refreshing on read also changed the expected simulation count. |
| SPD boundary | Load `fight/kitSize.ts` from `5eac971` | The computed 0.1 + 0.2 grid request gave 1.0000000000000004 instead of exactly 1. The merged fix already handles this, including one sample, distinct nearby keys and replay. |
| `cw-stage3-odds` and `cw-stage3-page` | Use the stepped tick, 24 trials and no known outcome in the report | On `main-twin-dragons` the report had 0.125 against 0.20 on the page. Changing only the tick gave 0.225. Changing only the count gave 0.25. The mounted page now checks the strip, saved chance and opened report. |
| Trotter previews | Force all preview rolls to miss | The `odds0` mixture fell from 0.475 to 0.275. |
| Conditional reports | Omit the known roll | `odds0` had 0.475 instead of 1 and `odds2` had 0.45 instead of 0.325. Using truthiness for the known roll separately broke just the miss. |
| Hidden stream | Use the battle's hidden seed in preview | The RNG spy saw `odds0:trotter:3` before battle and the mixture became 1. |
| Lucky Strike | Reuse one combat seed for all trials | The 12 first Elation hits lost their variation. The historical test already passed with separate seeds. |
| Advisor options | Insert the candidate tick into the replay seed | The Bubble Wolf and Fauna outlook shifted from 0.65 to 0.40. The new spy checks every block of 24 combat and Trotter seeds for the original squad, arrangement and item choices. |
| Advisor count and target, separate changes | Use 30 trials or skip Strategy | The forecast returned 30 instead of 24, or Combat at index 3 instead of Strategy at 2. Restoring `advisor.ts` from `272c8a9` separately failed the Planet case above. |
| `cw-stage3-enemy` and page | Omit weakness and GM HP in the report, or show raw strength on the page | Report strength was about 653.91 instead of 411.96 on the hit case. The separate page change failed the preparation strip comparison. |
| Applied HP | Show the listed boost as the applied one | 66% replaced the ASSUMED 20.016% for the test row. |
| Layout | Ignore Planet when deciding the last Combat | Preview strength 1155.22 disagreed with battle's 1270.75. |
| `cw-stage3-boss`, `cw-stage3-balance` | Restore Boss 1.2, then separately scale only Boss HP by 1.2/1.6 | The first change failed the model pin and strength comparisons. The HP-only change passed the strength checks but failed all six countdown-scaled HP comparisons across both packs and all planes. |
| Empty-board advice | Load `RunSim.tsx` from `5eac971` | False 0% odds appeared with nobody deployed, including in the companion line. Reward with no upcoming fight showed 100%. The deployed 0% and valid Reward forecast controls still passed. |
| Separate luck, three changes | Reuse the combat seed for Trotters, remove the active Virus, or roll the real encounter at the preparation tick | The mixture changed to 0.425. Removing the item broke the Virus and Virus+ witnesses. Moving the tick turned an expected hit into a miss. |
| Wiki origin | Treat every boost as listed | The corrected 104% was credited to the wiki even though the listed value was 60%. The missing and interpolated row test also failed. |
| Explanation, three changes | Clear the disclaimer, hide the Reward look-ahead, or label both reports as misses | The page lost the unchecked warning, the Strategy target explanation or the known Trotter hit wording respectively. |
| Saved report | Ignore the older report marker | A 2.0.1 report claimed current replays instead of identifying the saved estimate. |

### Whole-roster kit sweep

`CW_KIT_SWEEP=1` with `CW_PACK` set to the snapshot passed all eight tests in
`cw-stage3-kit-rate.test.ts`. Each method saw the same pairs at ±0.001 SPD
bonus and ±0.01 Energy around the sampled points. These are maximum absolute
changes in the kit damage ratio, with all legal positions and stars 1–3.

| Roster | Profiles | Requests per method | Axis | Single sample | Eight countdowns | Current interpolation |
| --- | ---: | ---: | --- | ---: | ---: | ---: |
| STAGE2_PACK | 78 | 9,360 | SPD | 38.4521 | 2.5195 | 0.3845 |
| STAGE2_PACK | 78 | 9,360 | Energy | 3 | 0.2964 | 0.0030 |
| Wiki | 258 | 32,760 | SPD | 788.0411 | 166.5249 | 12.5112 |
| Wiki | 258 | 32,760 | Energy | 73.3091 | 44.8 | 0.2150 |

The wiki includes much larger ratios. The largest remaining SPD change was
King Pom-Pom Off-Field, three stars, 125 AV wave, around a one-third bonus
(1195.14 to 1207.65). The Energy peak was Jade Off-Field, three stars,
100 AV wave, around 10 Energy (188.82 to 189.04). For Ultimate holders alone,
the fixture SPD peak was 0.03 with interpolation. The sweep measures smoothness
at these boundaries. It cannot validate the absolute ratios against real fights.

### Seven repetitions of the preparation calculations

Run `cw-stage3-timing.test.ts` with `CW_TIMING=1 CW_TIMING_REPEATS=7` once
without `CW_PACK`, then with the approved snapshot. I ran them sequentially
on a Ryzen 5 5600X (12 logical CPUs), Node v26.13.1, without a concurrent
build, browser, suite or calibration job of my own. Machine-wide busy time
from the idle and total CPU counter deltas was about 48% and 50% respectively
in pass 1 and 49% and 47% in pass 2, including the tests. I repeated the
measurements after extracting the same board setup for Playwright.
The board uses the first eligible names on each roster,
four On-Field and six Off-Field, two stars, equipped. Cold uses a fresh pack
copy and empty kit cache. Warm immediately repeats that call. Results agreed
cold and warm. Times are median / maximum milliseconds for team power plus
40 trials or the advisor's 24 trials per option, excluding setup and rendering.

| Pass | Roster | Board | Odds cold | Odds warm | Advisor cold | Advisor warm |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| 1 | STAGE2_PACK | A0-1 P2 Combat | 19.5 / 27.7 | 8.5 / 11.0 | 93.7 / 113.2 | 73.7 / 87.4 |
| 1 | STAGE2_PACK | A8-1 P3 Boss | 19.7 / 38.1 | 10.6 / 19.8 | 108.6 / 115.8 | 96.3 / 115.7 |
| 1 | Wiki | A0-1 P2 Combat | 181.1 / 329.8 | 14.2 / 27.2 | 321.8 / 421.0 | 154.0 / 169.7 |
| 1 | Wiki | A8-1 P3 Boss | 170.0 / 251.8 | 29.2 / 37.3 | 411.3 / 511.3 | 261.7 / 264.4 |
| 2 | STAGE2_PACK | A0-1 P2 Combat | 24.7 / 31.4 | 10.4 / 12.3 | 106.6 / 132.2 | 95.3 / 99.1 |
| 2 | STAGE2_PACK | A8-1 P3 Boss | 20.3 / 37.6 | 11.4 / 21.1 | 108.3 / 142.8 | 94.6 / 120.6 |
| 2 | Wiki | A0-1 P2 Combat | 191.6 / 328.8 | 16.3 / 25.6 | 338.9 / 510.7 | 138.8 / 180.1 |
| 2 | Wiki | A8-1 P3 Boss | 171.7 / 216.5 | 28.1 / 38.4 | 415.6 / 469.2 | 261.1 / 270.1 |

All four boards won 40/40, ending at 91.9, 102.7, 41.4 and 89.2 AV respectively.
Only the wiki Boss board listed improvements (two). Comparing the first pass
after the stage 3 page change with pass 1 here, STAGE2_PACK warm odds medians moved from 8.3 and 9.4 ms
to 8.5 and 10.6 ms. Warm advisor medians went from 73.9 and 79.3 ms to 73.7
and 96.3 ms. The earlier pass preceded the kit and Boss changes. The full
wiki roster costs substantially more, especially for a cold estimate. The
fixture browser figures below cannot establish responsiveness on the wiki.

### Final production browser timings

I ran `tests/e2e/cw-estimates.spec.ts` in Edge 159.0.4402.78, one Playwright
worker, with `CW_BROWSER_TIMING=1 CW_BROWSER_TIMING_REPEATS=5`. The production
server ran on loopback with `next start` after the build finished. No build,
calibration or suite ran alongside the reported browser passes. Machine-wide
CPU busy time including the browser and server averaged about 50% for the
snapshot and 53% for the fixture.

- With `CW_PACK` the timing test puts the approved pack and the two Node
  boards from `fixtures/cw/timing.ts` in IndexedDB before the measured reload.
  The first setup left the companion dialog open, blocking the slot click.
  The saved preparation board now marks the reveal complete, and waits for
  clicks are bounded. Both boards displayed 100% over 40 fights.
- Without `CW_PACK` the browser fixture retains its own two boards. A8 is a
  one-star unequipped Plane 3 Combat squad (0% over 40 fights). A0 is the
  two-star equipped Plane 2 Combat squad (100%). All boards have ten units.
  Only the A8 boards exercise applying a suggested action and asking again.
- The fixture's desktop and phone layout, interaction and report tests passed
  at 1366×860 and with Playwright's Pixel 7 viewport, mobile mode, scale, user
  agent and touch. Both timing runs use the desktop viewport. 4× means CPU
  throttling in Chromium. No physical phone was measured.
- Each cell is median / maximum ms over five repeats. Completion ends after
  the visible update and next frame for clicks. Reload includes startup through
  the visible win chance. Longest is the longest observed main-thread Long Task
  in that window, with 0 when none reached 50 ms.

| Roster | Action | 1× completion | 1× longest | 4× completion | 4× longest |
| --- | --- | ---: | ---: | ---: | ---: |
| Fixture A8 | reload to the win chance (cold, with page start-up) | 255 / 305 | 0 / 0 | 1308 / 1434 | 217 / 225 |
| Fixture A8 | board change, win chance recomputed | 31 / 59 | 0 / 0 | 165 / 177 | 106 / 117 |
| Fixture A8 | undo, win chance recomputed | 27 / 33 | 0 / 0 | 143 / 162 | 80 / 96 |
| Fixture A8 | Ask the advisor | 97 / 122 | 87 / 102 | 526 / 541 | 466 / 484 |
| Fixture A8 | Do it (the action, then new advice) | 64 / 76 | 53 / 67 | 379 / 387 | 319 / 324 |
| Fixture A8 | undo with the advisor open (win chance recomputed) | 18 / 24 | 0 / 0 | 116 / 175 | 71 / 127 |
| Fixture A8 | Ask again | 73 / 82 | 67 / 72 | 427 / 477 | 388 / 437 |
| Fixture A0 | reload to the win chance (cold, with page start-up) | 312 / 517 | 0 / 0 | 1297 / 1399 | 193 / 201 |
| Fixture A0 | board change, win chance recomputed | 26 / 34 | 0 / 0 | 154 / 161 | 95 / 101 |
| Fixture A0 | undo, win chance recomputed | 28 / 37 | 0 / 0 | 143 / 151 | 74 / 83 |
| Fixture A0 | Ask the advisor | 68 / 74 | 60 / 63 | 388 / 390 | 329 / 331 |
| Wiki A8 | reload to the win chance (cold, with page start-up) | 775 / 824 | 232 / 296 | 2846 / 2972 | 1358 / 1409 |
| Wiki A8 | board change, win chance recomputed | 63 / 95 | 0 / 54 | 318 / 388 | 261 / 311 |
| Wiki A8 | undo, win chance recomputed | 55 / 90 | 0 / 0 | 279 / 297 | 204 / 226 |
| Wiki A8 | Ask the advisor | 280 / 295 | 267 / 284 | 1689 / 1809 | 1639 / 1757 |
| Wiki A8 | Do it (the action, then new advice) | 174 / 193 | 167 / 186 | 1078 / 1193 | 1034 / 1135 |
| Wiki A8 | undo with the advisor open (win chance recomputed) | 34 / 37 | 0 / 0 | 213 / 274 | 170 / 216 |
| Wiki A8 | Ask again | 222 / 223 | 214 / 218 | 1414 / 1496 | 1396 / 1461 |
| Wiki A0 | reload to the win chance (cold, with page start-up) | 516 / 764 | 213 / 215 | 2749 / 2805 | 1273 / 1374 |
| Wiki A0 | board change, win chance recomputed | 41 / 49 | 0 / 0 | 220 / 274 | 163 / 211 |
| Wiki A0 | undo, win chance recomputed | 34 / 42 | 0 / 0 | 211 / 229 | 135 / 140 |
| Wiki A0 | Ask the advisor | 177 / 193 | 168 / 177 | 1006 / 1025 | 957 / 976 |

On the fixture, board changes and undo again showed no Long Task at 1×.
At 4× the worst such task was 127 ms and completion reached 177 ms
(previously 124 and 201 ms). The longest advisor task went from 106 to
102 ms at 1× and from 461 to 484 ms at 4×. These are separate passes on
a shared machine.

**The snapshot changes the performance assessment.** At 1× the A8 Boss board
change completed within 95 ms, but asking the advisor took up to 295 ms.
At 4× those maxima rose to 388 and 1,809 ms, including individual tasks of
311 and 1,757 ms. This crosses the earlier thresholds for reconsidering
background work on slower devices. The advisor is the first candidate.
The simulation stays synchronous in this check. The two rosters also differ
in board composition and the A8 fight type, so the gap cannot be attributed
to roster size alone.

### Checks and packaging

- The coordinator's `run_tests` passed typecheck, `eslint src` and the full
  offline suite on the final code. All 71 files passed, with 1,163 tests
  passing and 66 skipped (66.03 s for Vitest).
- The complete suite with `CW_PACK` set to the approved snapshot passed
  twice, including the 370-plan investment audit. The final run after the
  report and timing test changes used `--configLoader runner --no-cache
  --reporter=verbose`. All 71 files passed, with 1,238 tests passing and
  9 skipped (345.27 s, exit 0). The kit sweep and timings ran separately.
- For the production server I ran `next build` before launching Playwright.
  The first build could not resolve `eslint-plugin-react-hooks` in Next's
  lint step. On the final UI I set the build process's `NODE_PATH` to the
  existing pnpm dependencies of `eslint-config-next` with
  `$env:NODE_PATH = node -p "require('path').resolve(require.resolve('eslint-config-next'),'../..')"`.
  Compilation (13.2 s), lint, type checks and generation of 31/31 pages
  succeeded. The build exited 1 at standalone copying because Windows denied
  the `@next/env` symlink (EPERM). Standalone packaging remains unverified.
  Both Playwright runs exited 0 against the compiled app. The fixture pass
  covered desktop, phone emulation and timing. The snapshot pass covered
  timing. The server was stopped after the runs.
- Recording stayed off. The only addition under `fixtures/cw` is the shared
  timing helper. No existing fixture changed against `272c8a9`. The baseline,
  2.0.1 saves and frozen stage 1 and 2 measurements also match `5eac971`.

## Independent stage 3b check on v0–v99

I used the merged simulation at `c7529fd` and the approved 60-character wiki 4.7
snapshot (SHA-256 `a3f088c3fd64e565494836eac202e75af1ee0bc5895fe3ba27191afe73d141af`).
These are simulated runs. No real battle observations were available. Boss
strength stays at 1.6, HP scale at 1.08 and all other balance settings stay
fixed. No parameter was fitted to these seeds.

### Clear rates and fights

The corrected `scripts/cw-calibrate.ts` player buys and equips in both policies.
It keeps looking through the bag after the starting wrench. Arranged uses
`autoArrange` before equipment and again afterwards. Unarranged skips both calls.
Each row uses all 100 seeds, so the number cleared is also the percentage.
The intervals are 95% Wilson score intervals. Fight averages exclude Reward
and count character Ultimates only. AV left includes penalties.

| Policy | Rank | Cleared out of 100 (95% interval, %) | Fights | Ultimates per fight | Mean AV left / limit |
| --- | --- | ---: | ---: | ---: | ---: |
| Arranged | A0-1 | 100 (96.3–100) | 1,498 | 0.80 | 52.7 / 132.0 |
| Arranged | A2-1 | 98 (93.0–99.4) | 1,499 | 1.15 | 44.2 / 132.0 |
| Arranged | A4-1 | 89 (81.4–93.7) | 1,489 | 1.64 | 34.6 / 131.9 |
| Arranged | A6-1 | 50 (40.4–59.6) | 1,331 | 2.19 | 22.4 / 133.6 |
| Arranged | A8-1 | 2 (0.6–7.0) | 963 | 2.57 | 8.6 / 139.6 |
| Unarranged | A0-1 | 72 (62.5–79.9) | 1,440 | 1.03 | 20.7 / 132.4 |
| Unarranged | A2-1 | 40 (30.9–49.8) | 1,320 | 1.36 | 13.0 / 134.1 |
| Unarranged | A4-1 | 19 (12.5–27.8) | 1,187 | 1.69 | 8.2 / 136.0 |
| Unarranged | A6-1 | 1 (0.2–5.4) | 845 | 1.91 | 3.3 / 143.0 |
| Unarranged | A8-1 | 0 (0–3.7) | 667 | 1.80 | 0.7 / 146.7 |

**The target is the human's judgement.** It applies to arranged runs on
the snapshot. It asks for clears within about five percentage points of
2.0.1 through A6 and below 5% at A8 within sampling uncertainty. No game
data establishes that target.

The historical comparison uses `v2.0.1-0a6eecc` in
`calibration-stage3-reference.json`. The final comparison uses
`final-sz200` in `calibration-stage3-final.json`. Both use s0–s99 and z0–z99.
Differences are v minus the indicated reference in percentage points.
Approximate 95% intervals use independent samples because v shares no seeds
with either reference. For rates p and q with Wilson bounds L and U, subtract
the root sum of squares of (p − Lp) and (Uq − q) from p − q for the lower end.
For the upper end add the root sum of squares of (Up − p) and (q − Lq).
All intervals here use counts before rounding.

| Rank | v (%) | 2.0.1 (%) | Difference vs 2.0.1 (95%) | Final (%) | Difference vs final (95%) |
| --- | ---: | ---: | ---: | ---: | ---: |
| A0-1 | 100 | 100 | 0 (−3.7 to +1.9) | 100 | 0 (−3.7 to +1.9) |
| A2-1 | 98 | 99.5 | −1.5 (−6.5 to +1.2) | 99.5 | −1.5 (−6.5 to +1.2) |
| A4-1 | 89 | 93.5 | −4.5 (−12.6 to +1.9) | 89 | 0 (−8.4 to +7.0) |
| A6-1 | 50 | 49 | +1 (−10.8 to +12.8) | 45 | +5 (−6.9 to +16.7) |
| A8-1 | 2 | 4 | −2 (−6.0 to +3.4) | 6 | −4 (−8.4 to +1.6) |

**Verdict.** The point estimates meet the target. Through A6 the gaps
against the brief's separate corrected 2.0.1 row are 0, −0.5, −4 and +5
points. Neither comparison establishes equivalence within five points.
A8's interval includes 5%, so the true rate could still be above it. The
final s-only cohort cleared 100/99/89/39/7%. Its biggest difference from v
is A6 (+11 points for v, approximate interval −2.7 to +24.2). There was no
miss beyond uncertainty to escalate.

### What was paired

1. **All** counts each played Combat and Boss on its own plane using the
   settled report. Strategy and actual Encounter fights stay out. A0's
   Encounter slots play as Combat and count as such.
2. **Reached** keeps only runs that fought that plane's Boss, including
   Boss losses. The Boss column is unchanged. This removes early exits
   from the Combat denominator but selects on survival. A run can buy,
   deploy and equip between fights. This is the same-run comparison called
   “matched” in the final calibration. Neither observed column bounds the
   effect of switching fight type on a fixed squad.
3. **Paired** intercepts `playRun` at the supplied `battle` function after
   preparation on every observed Combat and Boss, including early exits.
   It copies the layout and changes only the current slot for the other
   kind. The plane, node, tick, rank, purchases, deployment, equipment,
   affixes, Frenzy and other outside modifiers stay fixed. Each side
   calls `teamPower` separately before `fightTrial` builds the fight.
   Kind-specific rules, stats, waves, phases and countdowns therefore
   apply on the correct side. Only the original battle advances the run.

The ordinary Combat plan has five Normal enemies. The last Combat plan
adds two Elites in wave two in place of one Normal. A Boss slot converted
to Combat becomes the last Combat. The summary splits boards by original
kind into ordinary Combat, Elite Combat and Boss so that this distinction
is visible. The simulation's wave sizes are ASSUMED. Boss phase counts
are VERIFIED. The original A0 layout is retained when an Encounter slot
already plays as Combat.

Each board gets 40 paired trials. Both sides start with
`paired:<rank>:<run seed>:<plane>:<node>:<tick>:<trial>` (zero-based
indices). Different enemies and action orders can consume different
numbers of draws. Combat rolls eligible Trotters on the separate
`:trotter` stream. Boss has none. A third replay forces Trotters off for
Combat with the same combat seed. Paired wins are engine wins before
settlement. The played reports can also include a Woof Woof Dan save.
The trial comparison measures fight type at boards the player actually
prepared. It does not measure how the player would have prepared for a
different fight or how a change would affect later fights.

Every prepared board has equal weight. Δ is 100 × (Boss wins − Combat wins)
divided by the number of trial pairs. For each rank, plane, policy and
subgroup, 5,000 bootstrap draws resample contributing runs with replacement.
All visits and trials from one run stay together, and the denominator is
recomputed per draw. The interval uses the 2.5th and 97.5th percentiles.
This avoids treating repeated boards or the 40 trials as independent runs.
An absent interval means fewer than two runs or no variation in run-level
differences. Small samples and near-ceiling rates make these pointwise
intervals fragile. No correction for multiple comparisons was applied.

### Results by plane

The first three count columns show observed wins / fights. The last four
columns show matched trials. “Runs” counts seeds with at least one board
in that comparison. Both paired win counts use the same denominator
(“pairs”). A positive Δ means Boss was won more often. The two policies
together gave 7,919 boards and 316,760 trial pairs. The two policies use
the same seeds and are reported separately.

#### Arranged

| Rank | Plane | Combat all | Combat reached | Boss | Runs / boards / pairs | Combat wins | Boss wins | Δ points (95%) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A0-1 | P1 | 298/300 | 298/300 | 100/100 | 100 / 400 / 16000 | 15900 | 15955 | +0.3 (0.0 to +0.9) |
| A0-1 | P2 | 298/298 | 298/298 | 100/100 | 100 / 398 / 15920 | 15897 | 15920 | +0.1 (0.0 to +0.4) |
| A0-1 | P3 | 292/300 | 292/300 | 98/100 | 100 / 400 / 16000 | 15368 | 15879 | +3.2 (+0.04 to +6.8) |
| A2-1 | P1 | 198/200 | 198/200 | 97/100 | 100 / 300 / 12000 | 11711 | 11822 | +0.9 (−0.3 to +2.3) |
| A2-1 | P2 | 195/200 | 195/200 | 95/100 | 100 / 300 / 12000 | 11547 | 11635 | +0.7 (−1.4 to +2.6) |
| A2-1 | P3 | 168/198 | 168/196 | 96/99 | 100 / 297 / 11880 | 9920 | 11258 | +11.3 (+6.6 to +16.3) |
| A4-1 | P1 | 192/200 | 192/200 | 89/100 | 100 / 300 / 12000 | 11161 | 10995 | −1.4 (−5.3 to +2.5) |
| A4-1 | P2 | 181/200 | 181/200 | 89/100 | 100 / 300 / 12000 | 10456 | 10191 | −2.2 (−6.3 to +1.9) |
| A4-1 | P3 | 136/197 | 136/188 | 79/95 | 100 / 292 / 11680 | 7697 | 9597 | +16.3 (+10.3 to +22.4) |
| A6-1 | P1 | 144/200 | 144/200 | 70/100 | 100 / 300 / 12000 | 8555 | 8277 | −2.3 (−8.6 to +4.0) |
| A6-1 | P2 | 131/199 | 130/183 | 56/92 | 100 / 291 / 11640 | 7424 | 6748 | −5.8 (−12.9 to +0.8) |
| A6-1 | P3 | 80/149 | 75/111 | 39/57 | 82 / 206 / 8240 | 4042 | 4802 | +9.2 (−1.9 to +19.8) |
| A8-1 | P1 | 77/200 | 77/200 | 30/100 | 100 / 300 / 12000 | 4739 | 3161 | −13.2 (−19.5 to −6.8) |
| A8-1 | P2 | 35/185 | 35/101 | 11/51 | 100 / 236 / 9440 | 1889 | 1434 | −4.8 (−11.1 to +1.4) |
| A8-1 | P3 | 8/36 | 5/8 | 1/4 | 27 / 40 / 1600 | 309 | 338 | +1.8 (−9.6 to +14.2) |

#### Unarranged

| Rank | Plane | Combat all | Combat reached | Boss | Runs / boards / pairs | Combat wins | Boss wins | Δ points (95%) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A0-1 | P1 | 203/300 | 203/300 | 87/100 | 100 / 400 / 16000 | 10785 | 13656 | +17.9 (+12.8 to +23.3) |
| A0-1 | P2 | 227/297 | 227/294 | 81/98 | 99 / 395 / 15800 | 11473 | 13562 | +13.2 (+8.0 to +18.7) |
| A0-1 | P3 | 153/273 | 150/228 | 66/76 | 97 / 349 / 13960 | 7482 | 11775 | +30.8 (+24.0 to +38.1) |
| A2-1 | P1 | 89/200 | 89/198 | 72/99 | 100 / 299 / 11960 | 5418 | 8627 | +26.8 (+20.5 to +33.4) |
| A2-1 | P2 | 95/195 | 95/191 | 64/97 | 99 / 292 / 11680 | 5325 | 7879 | +21.9 (+15.7 to +28.3) |
| A2-1 | P3 | 55/149 | 54/96 | 33/49 | 87 / 198 / 7920 | 2680 | 5499 | +35.6 (+27.4 to +43.9) |
| A4-1 | P1 | 64/200 | 64/198 | 55/99 | 100 / 299 / 11960 | 3375 | 6776 | +28.4 (+21.2 to +35.3) |
| A4-1 | P2 | 60/195 | 59/169 | 38/85 | 99 / 280 / 11200 | 3294 | 5049 | +15.7 (+8.9 to +22.7) |
| A4-1 | P3 | 26/107 | 23/46 | 16/23 | 63 / 130 / 5200 | 1132 | 2600 | +28.2 (+17.3 to +39.0) |
| A6-1 | P1 | 31/200 | 31/200 | 15/100 | 100 / 300 / 12000 | 1473 | 2506 | +8.6 (+2.7 to +14.5) |
| A6-1 | P2 | 15/169 | 12/47 | 7/24 | 99 / 193 / 7720 | 564 | 1089 | +6.8 (+2.4 to +11.6) |
| A6-1 | P3 | 2/12 | 2/2 | 1/1 | 9 / 13 / 520 | 144 | 289 | +27.9 (+6.6 to +56.1) |
| A8-1 | P1 | 4/200 | 4/198 | 2/99 | 100 / 299 / 11960 | 203 | 362 | +1.3 (+0.3 to +2.5) |
| A8-1 | P2 | 4/109 | 1/4 | 0/2 | 84 / 111 / 4440 | 61 | 31 | −0.7 (−2.9 to +1.3) |
| A8-1 | P3 | 0/1 | — | — | 1 / 1 / 40 | 0 | 0 | 0.0 (—) |

### What changed when the boards were held fixed

**Arranged A6-1, Plane 3.** The brief saw roughly 57% Boss wins against
46% Combat wins. On v seeds the played fights gave 68.4% against 53.7%.
Restricting Combat to Boss-reaching runs raised Combat to 67.6%. That
almost closes the observed gap. Earlier Combat wins help a run survive
to face the Boss, and the surviving squad can change before it gets there.

On the **same prepared squads** the Boss won 58.3% and Combat 49.1%.
There were 2,116 pairs won only against the Boss and 1,356 won only against
Combat. The 760 extra Boss wins give **+9.2 points** across 8,240 pairs.
The run-level interval (−1.9 to +19.8) includes zero. These results are
compatible with the Boss being easier, but A6 alone does not settle it.

| Source | Runs / boards / pairs | Combat wins | Boss wins | Δ points (95%) | Boss only | Combat only | Δ without Trotters |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| all | 82 / 206 / 8240 | 4042 | 4802 | +9.2 (−1.9 to +19.8) | 2116 | 1356 | +9.6 |
| ordinary | 80 / 80 / 3200 | 1755 | 1905 | +4.7 (−5.1 to +14.8) | 594 | 444 | +5.1 |
| elite | 69 / 69 / 2760 | 1204 | 1524 | +11.6 (−2.3 to +25.0) | 804 | 484 | +12.0 |
| boss | 57 / 57 / 2280 | 1083 | 1373 | +12.7 (−3.7 to +28.0) | 718 | 428 | +13.1 |

The three source rows can include the same runs. Ordinary boards show
a smaller difference than boards facing Elites on the Combat side.
Forcing Trotters off changes the overall A6 Plane 3 gap by less than half
a point (4,011 Combat wins instead of 4,042). Six of the 5,669 originally
played Combat fights across both policies had Trotters. The trial stream
rolls its own, independently of those six.

On arranged A6 the paired differences on Planes 1 and 2 are −2.3 and
−5.8 points, both intervals including zero. On Plane 3 at A2 and A4 the
paired differences are +11.3 and +16.3 points with intervals above zero.
At A4 the gap was +5.0 on ordinary boards, +22.4 on Elite boards and
+21.6 on Boss boards. Selection affects the observed comparisons, but
the easier Boss on some fixed boards remains visible. The earlier
same-run comparison in `CURRENCY_WARS_STAGE3.md` cannot establish that
selection alone explains the difference. At A8 only four arranged runs
reached the last Boss. The single unarranged A8 Plane 3 board tells us
very little. No difficulty change was made.

### Reproduction and checks

`cw-stage3-independent.test.ts` requires both `CW_PACK` and
`CW_INDEPENDENT=1` for the sweep. From a clean PowerShell session at the
repository root, with `CW_PACK` set to the approved JSON, run

```powershell
$env:CW_INDEPENDENT = '1'
node --import 'data:text/javascript,globalThis.__dirname=process.cwd()' node_modules/vitest/vitest.mjs run --configLoader runner --no-cache cw-stage3-independent.test.ts
```

That command plays the plain and instrumented cohorts and compares the
derived summary with `src/lib/__tests__/fixtures/cw/calibration-stage3-check.json`.
Only `CW_CHECK_WRITE=1` in an explicit sweep writes the summary. The
offline tests check the two layouts and their resolved squads, the
run-level bootstrap on synthetic data and the counts in the record.

For the first pass I used the existing `cw-calibration.test.ts -t local`
runner with `CW_CALIBRATE` set to the same path as `CW_PACK`. For each
policy and rank I ran `CW_CAL_SEEDS=v0-v49` then `v50-v99` into one fresh
`CW_CALIBRATE_OUT` at `.cw-data/v-c7529fd/<policy>-<rank>.json`. I set
`CW_CAL_POLICIES` and `CW_CAL_RANKS` to the individual policy and rank.
Labels were `v100-arranged-c7529fd` and `v100-unarranged-c7529fd`.
All 20 batches exited successfully. The recording sweep used
`CW_CHECK_INPUT=.cw-data/v-c7529fd` to read those ten plain results,
checking the hash and exact keys before replay. Only derived summaries
are tracked. The snapshot and individual runs stay outside Git.

Both explicit sweeps passed. All 1,000 instrumented runs matched the plain
runs by key, including every recorded fight, choices taken, ending node,
HP and result. A second process with neither `CW_CHECK_INPUT` nor
`CW_CHECK_WRITE` replayed both policies from the snapshot and matched
the entire derived JSON by value. The recording sweep took 679 seconds
and the self-contained verification took 912 seconds. The two overlapped.

I also checked all 30 plane groups against the plain batches. With
`CW_PACK` alone, the independent test file passed its three short tests
and skipped the sweep. The coordinator's typecheck, lint and complete
offline suite passed (72 files, 1,166 passed, 67 skipped). This check
ran the gated snapshot measurement and focused snapshot tests. It leaves
the full release snapshot suite to the release task. No simulation or
existing fixture changed. The 2.0.1 baseline and saves and the frozen
stage 1 and 2 measurements still match `5eac971`.
