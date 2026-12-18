# Currency Wars 3.0, stage 1: the battle core

Working notes for stage 1 (a new battle core: how a fight is assembled, played and settled). Each task adds its
section here. The app version stays 2.0.1 until stage 3.

## Task 1: the untouched 2.0.1 baseline

Recorded on 2026-12-17 from commit `0a6eecc` (2.0.1). Nothing under `src/lib/currencywars` or `src/components`
changed in this task.

### Checks

Run with the commands behind the three npm scripts (`tsc --noEmit`, `eslint src`, `vitest run`), chained as the
coordinator's check chains them. Most runs went through the coordinator; the last ones ran in the shell.

| Check | Result on 2.0.1 |
| --- | --- |
| `npm run typecheck` | exit 0, no output shown |
| `npm run lint` | exit 0, no errors or warnings shown |
| `npm test` | 25 files, 332 tests. First run: 332 passed (from the first work session's record; its output was not kept). Later runs: 331 or 330 passed, the rest timed out (below) |
| `npm run test:e2e` | **not run**, see below |

**Existing failure, not Currency Wars, not fixed here.** In `warp-simulator.test.ts`, "RNG output is uniform-ish in
[0,1)" and "long-run rates match published consolidated rates and rules hold" took 4 to 7.5 s on this machine while
other work was running, against vitest's default 5 s limit. One or both timed out in four runs that afternoon, the
first of them before the golden test existed. They passed in the first run.

The two tests are unchanged from 2.0.1 (a first version of this task raised their limits to 30 s; review had that
taken back, because it is outside Currency Wars and loosens a test). What was measured instead:

- Run alone (`vitest run src/lib/__tests__/warp-simulator.test.ts`), they take 1.0 s and 1.5 s and pass.
- With a runner-level limit and nothing changed in the repository (`--testTimeout=30000`), they pass. So the
  assertions hold; only the time limit fails, and only under load.
- The whole suite on this task's tree, with the machine otherwise idle: six runs passed (three with 338 tests, then
  three with 339 after the last golden test was added), and the Warp file took 4.5 to 5.4 s in each. That leaves
  little room, so the timeout can come back whenever the machine is busy (two agents running the suite at once is
  enough). When it does, it is this failure and not a Currency Wars one.

**End-to-end tests could not run.** `npm run test:e2e` is
`node scripts/prepare-desktop.mjs && playwright test --trace off`. It needs:

- a production build (`.next/standalone/server.js` from `next build`); the worktree has no `.next` folder;
- `dist-desktop/server/server.js`, which `prepare-desktop.mjs` copies from that build; there is no `dist-desktop`;
- a Chromium for Playwright; there is no `ms-playwright` folder under `%LOCALAPPDATA%`, and installing one is a
  download that needs approval;
- port 3100 free on 127.0.0.1.

`tests/e2e/app.spec.ts` and `mobile.spec.ts` open the Currency Wars pages, so stage 1 should run them once before it
is called done.

After this task: 26 files, 339 tests (the 7 new ones are in `cw-golden.test.ts`).

### Files

| File (under `src/lib/__tests__/`) | What it is |
| --- | --- |
| `fixtures/cw/packs.ts` | The test packs (`PACK`, `P47`, `STR`, the wiki-text samples), fighter builders (`fa`, `fe`, `waves5`), `at47`/`u47`, and the two drivers `autoplay` and `playFull47`, moved out of `currencywars-run.test.ts` and imported back. The drivers gained an optional `onBattle` callback that the old tests do not pass. No assertion changed. |
| `fixtures/cw/scenarios.ts` | The scenario pack `SP`, the scenarios, the engine-only cases, the whole runs, the stable serializer, and the baseline measurements. |
| `cw-golden.test.ts` | Compares the current code with `golden-fights.json` exactly, and checks that the frozen files are unedited and still load. |
| `fixtures/cw/golden-fights.json` | Every record as the code plays it **now**. Later tasks rewrite it on purpose. |
| `fixtures/cw/baseline-2.0.1.json` | 2.0.1's results, with the complete first golden records. **Frozen.** |
| `fixtures/cw/saved-runs-2.0.1/` | Three values a browser could hold under the `cwRun` key, made by 2.0.1. **Frozen.** |

### What is recorded

`golden-fights.json` holds, in this order:

1. **48 scenarios**, each a seeded board played with `battle()`. Per scenario: the board (`state`), the Strength side
   of the assembly (`strength`, from `teamPower()`), the assembled fight input (`input`, rebuilt the way `battle()`
   builds it), the full fight output, which is also the timeline (`fight`), the battle report without its timeline
   (`report`), and what `battle()` left behind (`after`: gold, Squad HP, streak, bag, Trailblaze Power, level, the log
   lines it added, the phase and result). `inputReplays` says whether playing the rebuilt input again gave exactly the
   fight in the report. It is `true` for all 48 on 2.0.1, and the test requires `true` for every scenario: if a later
   task changes how a fight is assembled, `recordScenario()` has to rebuild the input the new way, and a rewrite of
   the golden file cannot accept an input that does not replay its fight.
2. **10 engine-only cases**: a hand-written `FightIn` played with `simulateFight()` and nothing else.
3. **2 whole runs**: `autoplay("s3")` on `PACK` and `playFull47()` on `P47`, one digest per fight (result, gold, HP,
   streak, and a hash of the full fight) and the final state.

Numbers are written in full (the shortest text that reads back to the same double). Object keys are sorted. One
event sits on one line, so a diff shows single events.

One thing is normalised: the engine writes Lucky Strike amounts with `toLocaleString()` (engine.ts:244), the only
text in the simulator that depends on the machine's locale. The golden file keeps the amount as a plain rounded
number. The saved runs keep the text as this machine wrote it.

The scenarios come in three families that do not mix, so a later task can show which records it moved. The test
"lists its scenarios in three families that do not mix" checks this from the boards.

- **main (33)**: no Elation character, no Aha equipment, no Astral Express, no Trailblaze's Whistle.
- **elation (8)**: no Express.
- **express (7)**: no Elation.

The last column names the defect whose code path the record covers. Where a note follows the number, I looked at
the record and saw the defect there. Where there is only a number, the record covers the path and nothing more is
claimed.

| Scenario | What it is for | Defect it bears on |
| --- | --- | --- |
| `main-combat-p1`, `main-strategy-p1`, `main-combat-p1-elite`, `main-reward-p1` | Combat, Strategy and Reward nodes | |
| `main-encounter-easy`, `main-encounter-hard` | Encounter node, both fights | |
| `main-boss-p1`, `main-boss-p3` | Boss on planes 1 and 3; the second is won inside the last 100 Action Value | |
| `main-boss-p3-rewards` | Victory Commendation, Surplus Value, Cost Control, Cleared With No DMG Taken | 4 |
| `main-revive35-falls` | A3: revive cost 35, four falls, penalty 140 | 4 |
| `main-boss-p3-loss` | A lost Boss: a fall, Squad HP lost, the streak ends | 4 |
| `main-star-shifting`, `main-natural-3star` | The same board with a promoted and a real 3-star | 1 |
| `main-ftl-4star-page`, `main-ftl-no-4star-page` | Faster-Than-Light Promotion with and without 4-star values on the page, On-Field and Off-Field | 1 |
| `main-wrong-placement` | An On-Field character placed Off-Field, wearing a squad item | 2 |
| `main-store-stats` | Store SPD 12, DMG Mitigation 30, Lucky Strike 12 | 11: they arrive as `store.team: 0.39`, a flat damage bonus. Against the same squad in `main-combat-p1-elite`, every fighter's `spd`, `mit` and `lucky` are unchanged and `hit` is larger (Kafka 802.5 to 963.2) |
| `main-summons-dot-quintet`, `main-quintet-level2`, `main-twin-dragons`, `main-belobog-robot` | Bond summons and helpers | |
| `main-adjacent-kit` | Kits that hit one target and its neighbours | 6 |
| `main-overkill` | A board far stronger than the node | 10 |
| `main-affix-showdown-boss`, `-showdown-encounter`, `-brawl-combat`, `-brawl-boss` | Countdown affixes in both directions | 14 |
| `main-affix-jail` | Get Out of Jail Free Card | 9 |
| `main-lucky-items`, `main-affix-lost-luck` | The same board with and without Lost Luck | 8 |
| `main-affix-lead-by-example` | Lead by Example | 10 |
| `main-affix-time-assassin` | Both assassins attack: 14 Action Value and Squad HP lost, plus a fall | 4 |
| `main-ore-on-kill` | An ore chance per defeated enemy | |
| `elation-pearl`, `elation-yao-guang`, `elation-sparkle-laughter` | Elation without the Bond | 3, 5 |
| `elation-bond3-aha1`, `elation-bond5-aha2` | The Bond's Aha at two levels | 3, 5, 7: two Aha entries among the allies, one that "buffs the squad" and acts at SPD 100, one scripted |
| `elation-silver-wolf-mmr` | Silver Wolf LV.999, Hidden MMR | 3 |
| `elation-malevolent-smirk` | Malevolent Smirk | 3 |
| `elation-bond5-boss-early-win` | A Boss won at 88 of 360 Action Value | 3 |
| `express-warp`, `express-forward2-fuel-rail`, `express-forward4-spd`, `express-whistle`, `express-whistle-only`, `express-forward2-boss` | The Express at each level, Fuel, Light Rail, the Whistle | 12 |
| `express-forward2-early-win` | Forward II on a fight that ends at 99 of 300 | 12 |
| `engine-waves-win`, `engine-flat-loss`, `engine-boss-phases-instant`, `engine-scripted-helpers`, `engine-assassins-no-penalty`, `engine-delay-freeze-affixes` | The engine's own rules | |
| `engine-penalty-past-limit` | Two falls at 35 with 120 on the clock | 4: the fight "ends" at 50, and its last event is at 63.4 |
| `engine-adjacent-kill` | A main hit that kills, then the adjacent hit | 6 |
| `engine-jail-multi-hit` | Get Out of Jail Free Card against four hits | 9 |
| `engine-overkill-lead-lucky` | Overkill with Lucky Strikes and Lead by Example | 10 |

The scenario pack `SP` is test data. Its kit multipliers, the A2-1 and A3-1 difficulty rows and the two extra basic
items are fixture values written in the wiki's wording, not wiki data. They do not belong in
`CURRENCY_WARS_MISSING_AND_ASSUMED.txt`.

Three boards were chosen by trying alternatives against 2.0.1 until the fight showed what its name says:
`main-boss-p3` (a board that wins late instead of at once), `main-revive35-falls` (a fragile board with Boss
Enhancement and Third Plane Enhancement, so the Boss acts often enough for four falls) and
`main-affix-time-assassin` (tick 6, a roll on which the Time Assassin spawns; it has a 50% chance).

### Comparing and rewriting

`cw-golden.test.ts` builds every record and compares the text with `golden-fights.json` exactly. On a mismatch it
names each record that moved and the first difference in it.

To rewrite the file after an intended change:

```
CW_GOLDEN_UPDATE=1 npx vitest run src/lib/__tests__/cw-golden.test.ts
```

Then read the diff and add a line under "Golden records moved on purpose" below. Nothing but that flag writes the
file. If the file is missing, the test fails and leaves it missing, so a lost reference cannot be replaced by
whatever the code does at that moment.

The file's `"since 2.0.1"` part lists every record whose plain results (won, cleared, end, kills, falls, penalty,
damage per ally, report numbers, gold, HP, streak, bag, Trailblaze Power) differ from the frozen baseline, with the
fields that moved. Scenario names start with their family. It is empty now. It compares results, not hashes, so a
task that only adds a field to the input or to events does not show up there.

**Order.** `engine.profileFactor` keeps a cache for the life of the test worker (defect 13), so results can depend
on what ran first. The golden build therefore always runs first in its worker (`beforeAll`), in one order:
scenarios as listed, engine cases as listed, whole runs as listed. Add new scenarios at the end of their family's
block.

### The frozen baseline

`baseline-2.0.1.json` holds:

- `checks`: the table above.
- `golden.records`: the complete first golden records, as 2.0.1 played them: for each of the 48 scenarios its board,
  Strength, assembled input, full fight with every event, report and settled result; the 10 engine cases with input
  and fight; the 2 whole runs. They are laid out as `golden-fights.json` lays them out (one event per line), so the
  two files can be compared side by side after later tasks have rewritten the golden file. This is most of the
  file (about 1 MB).
- `golden.summaries`: per record, its plain results and a hash of each part (`strength`, `input`, `fight`, `report`,
  `after`). `golden.sha256` is the hash of `records`. Both are worked out from the records, and a test checks that
  they still are.
- `clearRates`: the cohort of the existing test "a sensible player usually clears A0 and a passive one doesn't"
  (`PACK`, A0-1, seeds `s0` to `s39`), with each run's result.
- `fightOdds`: `fightOdds(n = 30)` for every scenario's board.
- `teamLab`: `teamLab(n = 30, seed "team-lab")` for three fixed boards (`low`, `mid`, `high` in `LAB_BOARDS`) at A0-1
  and A2-1.
- `orderDependence`: see below.
- `savedRuns`: hashes of the three saved runs and what 2.0.1 does with them.
- `order`: the order everything was measured in, in one worker that had run no fight before: the golden build,
  the smart cohort, the passive cohort, `fightOdds`, `teamLab`, the golden build again, the kit cache check, the
  saved runs.

**Clear rates on 2.0.1** (the test asserts smart > 0.5 and passive < 0.2):

| Policy | Cleared | Rate |
| --- | --- | --- |
| smart (buys, levels, equips) | 37 of 40 (all but `s4`, `s19`, `s34`) | 0.925 |
| passive | 0 of 40 | 0 |

**Order dependence on 2.0.1.** The second golden build in the same worker (cache full) gave the same hash for every
record, so these fights did not happen to meet defect 13. The defect is there all the same, and `kitCacheOrder()`
shows it directly: `profileFactor({ counter: { mult: 1 } }, …)` for enemy SPD 96 and 104, which share a cache key,
returns 2.529 for both when 96 is asked first and 3.818 for both when 104 is asked first.

**How it was recorded.** `measureBaseline()` in `scenarios.ts` computes the whole file. For the recording, a
temporary test file ran alone in a new worker: it called `buildGolden()`, then `measureBaseline()` with the checks
above, and wrote the result with `baselineText()` and the saved runs with `savedText()`. That file was then
deleted, so nothing writes these files now.

It was recorded four times, each time from the same untouched code. The second only corrected the wording of the
`checks` note. The third, after review, added `golden.records` (the first two kept only summaries and hashes, which
would have left the original inputs, events and reports unreadable once the golden file is rewritten) and corrected
the note on the Warp tests. The fourth only corrected the test count in that note. The third and fourth compared
themselves with the recording before them and refused to write on any difference: clear rates, `fightOdds`,
`teamLab`, the order check, the saved-run hashes, the summaries and the records' hash were all the same, the
records were equal to `golden-fights.json`, and the three saved runs came out byte-identical, so those files were
left as they were. This is the last recording: the file is frozen from here.

Two tests guard it. "baseline-2.0.1.json has not been edited" checks the file against its own hash and against the
hash kept in the test. "the baseline holds the complete original golden records, and its summaries are worked out
from them" checks that the records are whole (48, 10 and 2; every scenario has its board, Strength, input, report,
fight with events, and settled result), that they hash to `golden.sha256`, and that running `summaries()` over them
gives exactly the stored summaries. `clearCohort()`, `oddsTable()` and `labTable()` stay in `scenarios.ts` so the
last task can measure the same things again and compare.

### Saved runs

From `playFull47()` (seed `full47`, `P47`, Pearliefin, the Trailblaze Store and Plot Armor in play), at its first
Second Plane fight (P2-1, Combat):

- `prep.json`: the run before the fight, in the preparation phase.
- `result-with-report.json`: the state right after `battle()`: result phase, with the battle report and its
  timeline. On 2.0.1, `battle()` on `prep.json` after a JSON round trip gives exactly this value.
- `unusable.json`: a damaged copy of the result: `bench`, `stats` and `strategies` removed; `on` is null; `off`,
  `log` and `hp` are strings; a shop slot has a number for a name; `bag` is an object; `tsr.tp` is a string;
  `last.gold` is null; `last.enemies` is a string; the timeline has a non-event, a null event, no units and a
  string for `end`.

The page stores the run with `kvSet("cwRun", run)` and reads it back with no check (RunSim.tsx:280). On 2.0.1 the
damaged copy throws: `teamPower()` gives "Cannot read properties of null (reading 'map')" and `battle()` gives
"s.on is not iterable". Task 9 has to make it load or end cleanly.

The current tests check that the three files are unedited, that the preparation run can fight and the result run
can move on, and that the damaged copy is still JSON.

### Found while recording

- `main-boss-p3-rewards`: a 3-star Kafka's entry move removes the whole Third Plane Boss (107,872 HP) at time 0. The
  numbers are the fixture's (Strength 2000 at 3 stars, an entry move of 8,000%), so this says nothing about the real
  roster, but the fight is five events long and the timeline shows phases 2 and 3 after the kill.
- `engine-penalty-past-limit`: the end event (t = 50) sorts before the hits and falls that caused it (t = 58.9 and
  63.4). Any test of "timestamps never decrease" on the new clock will fail on 2.0.1 here.
- Healers and plain Off-Field units get large `hit` values (a 3-star Luocha: 23,533 per action against Feixiao's
  7,281 on the same board). I did not trace why; it comes out of the Strength conversion at run.ts:2471-2477 that
  stage 1 keeps and labels ASSUMED. Worth a look when task 3 builds fighter inputs.

## Task 2 — Extract fight assembly

`run.ts` still reads the run, resolves investment and companion choices, and handles settlement. Its existing
exports call three modules under `src/lib/currencywars/fight/`.

- `squad.ts` calculates equipment, Bond, kit and squad contributions. Plot Armor receives the calculated Bond
  shares. The rule callback then receives unit power including Plot Armor. Both callbacks are optional for a
  standalone fight. Elation still uses the original separate seed.
- `opposition.ts` computes the countdown and builds the waves or boss. It draws enemy names before the Time
  Assassin roll from the same random stream that the caller passes on to the battle engine.
- `assemble.ts` builds the engine input from the placed units, calculated squad and opposition parameters.
  The existing forecasts and damage calculations stay in place for parity.

`cw-fight-assembly.test.ts` has five tests using hand-built combat inputs. They cover hit size, SPD, HP, the
order of Plot Armor and rules, countdowns, enemy selection, and a weakened third-plane boss. A search of all
three modules found no references to `RunState` or imports from `run`, `trailblazeStore`, `plotArmor` or `escapade`.

Typecheck and lint passed, and Vitest passed 344 tests in 27 files. All 48 scenarios, 10 engine cases and
two whole runs matched. The SHA-256 of `golden-fights.json` in this checkout was unchanged at
`e785150056ad0d8f8dfb0a7f5b574c8f4f800084bedcd468bb6315adffa5f0ac`. No records were rewritten.

## Task 3. Combat stars, placement and Store stats

All three defects were present in the extracted code at `a9bb810`. Promotion changed the Strength
estimate after equipment and kits had been read. Idle units still fed squad effects, summons and Elation.
The Store combined timing, mitigation and Lucky Strike purchases into a damage bonus.

`fight/squad.ts` now chooses the temporary promotion before reading stats. It checks the page position
and effective Strength before evaluating combat effects. Each character keeps its permanent star and
gets one resolved fighter, including idle characters. Assembly reads these records directly. Bond
counts still come from the full board. The decisions for individual Bonds and the field-by-field
fourth-star fallbacks are in `CURRENCY_WARS_MISSING_AND_ASSUMED.txt`.
The character sheet also offers a fourth star when only some fields have one. Its stat breakdown
labels each fallback ASSUMED and uses the same base values as combat.
Grassroots Contribution and Triple Threes retain their third-star benefits at four stars
(ASSUMED). A literal equality check had dropped both bonuses on promotion. Tests cover promotion
from each of the three permanent stars, including a unit already receiving both benefits.

The ASSUMED ordinary damage conversion uses the character's own offensive Strength, the existing kit
measurement and damage scale. Display power stays available to the UI and advisor. Rules that rank
or transfer Strength and the Top 500 threshold use offensive contributions. The same separation
applies to the missing-page median, summon owners, shared Bond contributions and the temporary
Elation calculation. Top 500 can therefore award gold at a different point in the run. The
threshold excludes the old HP, SPD, Lucky Strike and mitigation weights. The choice of offensive
Strength for that reward is ASSUMED.

Permansor Terrae uses his own Off-Field value, the source character's combat star and copied
equipment. He also receives squad-wide Store purchases, including the Off-Field Strength bonus
(ASSUMED). Mitigation changes incoming damage and Lucky Strike Rate changes the roll. Store SPD
changes turn timing while leaving the reference fight speed unchanged. The measurement still
includes page, equipment, Bond, Plot Armor and rule SPD. Preserve that distinction for the task 8
cache work and revisit the measurement in stage 3.

The preparation screen and fight now share the same wearer checks for Cracking Chip and the GM
Console's enemy HP setting. The other console controls remain available when its wearer is idle.

The page's Healing Strength and Shield Strength are carried separately into combat. The simulator
has no documented way to turn those points into HP. Existing percentage-based kit effects remain.
The Elation forecast, Pearl's Repellency multiplier, duplicate Aha, Quintet stacks, Belobog Robot,
Express collisions, event settlement and the rounded kit cache remain for their scheduled tasks.

### Test corrections

- The team-size and wrong-placement test now expects both On-Field Pearl and Off-Field Kafka to be idle.
- The seven-member Roll-Call test checks zero combat bonus for idle Pearl and retains the full bonus
  assertion with Pearl placed Off-Field.
- The missing-page Permansor Terrae test checks 320 from Imbibitor Lunae's table. The previous
  comparison with `unitBase` included an HP weight.
- “applies Plot Armor before evaluating rules for allies and enemies” expects 150 offensive Strength
  in the rule callback. Its previous 187.5 included HP. The separate display assertion stays in place.

### Golden comparisons with 2.0.1

All 48 boards now record separate Store stats and resolved fighter inputs. The following groups
explain the changes beyond those fields.

- `main-star-shifting` changed from loss to win when the promotion reached the whole kit.
  `main-ftl-4star-page` and `main-ftl-no-4star-page` now use fourth-star data and per-field fallbacks.
- `main-wrong-placement` loses the idle wearer's combat effects and turn scheduling draw.
  `main-store-stats` plays the three purchases through their own stats.
- `main-summons-dot-quintet` and `main-quintet-level2` use offensive contributions for helpers.
  `main-twin-dragons` resolves the copy's stats and measured kit through the character path.
- All eight Elation boards and `run-s3-smart` (Pearl) use offensive inputs for Elation.
  `elation-malevolent-smirk` changed from win to loss.
- `main-boss-p3`, `main-boss-p3-rewards` and all seven Express boards show floating-point differences from computing
  offence directly. The largest absolute change in their hit inputs was below 4e-12. Their reports
  and settled results are unchanged. The remaining main boards have unchanged timelines and reports.
  The ten engine cases and `run-full47` are unchanged.

### Verification

All 24 new cases in `cw-fight-inputs.test.ts` failed when Vitest loaded the Currency Wars
implementation from the extraction commit, keeping the new fixtures. All passed with this change.
The six promotion cases for Grassroots Contribution and Triple Threes also failed against the
first task 3 revision. Typecheck and lint passed. Vitest passed 368 tests across 28 files, including
the golden comparison.
End-to-end tests were unavailable without the standalone build, desktop server and Playwright browser.

In baseline order, the A0-1 smart policy cleared 37/40 (92.5%, losses on s4, s19 and s34).
Passive cleared 0/40 (0%). Both changes were zero percentage points. Difficulty and the existing
clear-rate assertions are unchanged.

## Golden records moved on purpose

Later tasks: one line per rewrite of `golden-fights.json`: the task, which records moved (family or names), and why.

| Task | Records | Why |
| --- | --- | --- |
| 1 | all | first recording, from 2.0.1 |
| 3 | 48 boards and `run-s3-smart` | Resolved inputs, temporary stars, eligibility, offensive Strength and Store stats. See the comparisons above. |
| 3 review | 48 boards | Recorded permanent and combat stars, eligibility, Strength and sources, offence, defence and reference SPD directly, including the copy. Removing the added fields reproduced the previous golden records exactly. |
