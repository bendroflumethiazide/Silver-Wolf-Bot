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
