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
| `engine-waves-win`, `engine-flat-loss`, `engine-boss-phases-instant`, `engine-scripted-helpers` (replaced in task 5 by `engine-elation-helpers`), `engine-assassins-no-penalty`, `engine-delay-freeze-affixes` | The engine's own rules | |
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

**Order.** Until task 8 the rounded key in `engine.profileFactor` let earlier fights change later results
(defect 13). For comparison the golden build still runs first in its worker (`beforeAll`) in the original order,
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

## Task 4. Effect ownership and one forward-only battle clock (defects 4, 14)

### Review of the task 3 fighter and damage inputs

Read at `50d4fa4`, by the agent that did not write them. What was checked, and what was found:

| Where | Checked | Finding |
| --- | --- | --- |
| `fight/squad.ts:112-134`, `stats.ts:76-89` | The combat star is chosen once and every field (Strength by position, HP, SPD, Healing, Shield) is read at that star; a missing fourth value falls back field by field. | As described. A listed fourth-star zero makes the unit idle, which `cw-fight-inputs.test.ts:93` asserts on purpose. No change. |
| `fight/squad.ts:173-191`, `combat.ts:42-46` | `offense` is own Strength × `offenseMult`, which holds Strength, DMG and "dealt" bonuses only. SPD, Lucky Strike, HP and mitigation are separate fields. | As described. No change. |
| `fight/squad.ts:177,250`, `trailblazeStore.ts:238-242` | Store SPD reaches the played `spd` and not `referenceSpd`; mitigation and Lucky Strike keep their own fields. | As described. No change. |
| `elation.ts:126` | `starOf` after its rewrite: could a short table now read 0 where it read its first value? | No. `Star4` always has at least three entries. No change. |
| `fight/assemble.ts:32-34` (at `50d4fa4`) | The kit's reference fight was measured over `limit`, the countdown after affixes. | **Confirmed, fixed here** as part of defect 14. A countdown affix resized ordinary hits, in steps: in the task 3 golden file Feixiao hit for 1365.45 at a plain A2 Encounter, 1251.89 under Showdown Impending (+20) and 1036.33 under Satisfying Brawl at a Combat node (−30). The reference fight now uses the node's own countdown. Regression: "measures a kit over the node's own countdown…" in `cw-fight-assembly.test.ts`. |
| `fight/assemble.ts:27` | `squadMult` multiplies every ordinary hit by `1 + 0.5 × Repellency`. Repellency is Pearl's share of DMG offset, a defensive value from the Elation forecast. | Confirmed, **not fixed here**: it is defect 5's ground (mitigation counted as damage) and task 3 already listed it as left for the Elation task. |
| `fight/squad.ts:224,273,314`, `run.ts:2237,2256,2262`, `engine.ts:442` | What else reads the countdown: Bond effects (`av`), the Elation forecast, the Belobog Robot's action count, Express collisions, countdown-averaged rules, and the one-strike helper's size. | They read the limit after affixes, so a countdown affix still changes these forecast sizes. Left as they are for the `express` and Elation tasks, as this task's brief says. |

### Identities (`fight/effects.ts`)

One registry per fight. It names things and checks them; it decides nothing about when an effect acts.

- **Actors**: `a0…` for allies (helpers and the scripted Aha included), `e0…` for enemies, the ids the timeline's
  units already had.
- **Effects**: an id, an owner, a path and a source. The paths are `turn`, `ultimate`, `follow-up`, `counter`,
  `entry`, `dot`, `break`, `overkill`, `helper`, `enemy`, `burn`, `self-cost`, `elation`, `express`. The id is
  `owner:path`; an actor with two effects on one path gives the second its own id (`e0:self-defense`). Registering
  an id twice throws, and so does an unknown owner.
- **Attacks**: one number per use of a move. Its hits, its Break DMG and its overkill carry it. A DoT tick and a
  Magma Bombardment burn keep the id of the attack that applied them. An "all enemies" scripted hit is one attack.
- Every `hit` event carries `effect` and `attack`. The engine's one `log()` passes each through
  `effects.damage()`, which throws for an unregistered effect, an attack id that was never opened or belongs to
  another actor, an unknown target or an amount that is not a number ≥ 0.
- `FightOut.effects` lists what was registered, so a reader can go from an event to its owner and source.
- Every `hit` event also names its actor in `from`, and `effects.damage()` throws unless that actor is the
  effect's owner. A burn names the enemy whose attack set it; an HP cost names the character who paid it, as
  actor and as target (the viewer says "spends" for that one). Events saved by 2.0.1 have no actor on those
  two and are read as before.

The High-Cloud Quintet, Belobog Robot and other Bond helpers are tagged `helper`, the Express `express`, and the
Elation Skills and Aha's hits `elation`. Their sizes and times are still decided before the fight; the Elation
and Express tasks move them. Defect 7 (two Ahas) is not fixed here: the registry is what that fix will use.

### The clock (`fight/clock.ts`, defect 4)

Checked in the code first: 2.0.1's engine set `t = limit − penalty` whenever the next action came too late
(engine.ts:468-469 at `0a6eecc`), which moved time back after a large penalty, and `battle()` paid Surplus Value,
Cost Control and Victory Commendation from `limit − end` (run.ts:2642,2649). Both were there.

- Action Value left = limit − elapsed − recorded penalties, never below zero: `remainingAv()`. The engine's stop
  condition, Ultimate Instant, `FightOut.avLeft`, `timeline.avLeftAt()`, `battle()` and the battle viewer all use
  it. `BattleView.tsx` no longer has its own sum.
- The clock only moves forward (`reach()` ignores an earlier moment).
- Every penalty is recorded with its time, cause (`fall`, `Time Assassin`, `Caught in Recollection`), amount and
  actor. A waived one is recorded with the amount not charged and why: `kit` (Blade) or `no countdown`.
  `FightOut.penalties` holds the list and the event carries `av`, `cause` and `waived`.
- Caught in Recollection is now an event at time 0. 2.0.1 took its 5 per memosprite off silently, so the viewer
  showed more Action Value than the fight had.
- **A fight without a limit** (Reward nodes): `remaining()` is `null`, penalties are recorded as waived, it never
  enters Ultimate Instant, and it stops at `ENGINE_ASSUMED.openEnd` as before.
- Events get `seq` 0, 1, 2… in the order they happen, at the clock's time. The offsets that kept a fall, a
  revive, a phase change or a boon a few hundredths after their cause are gone, and so is the final sort. After
  the `end` event the log is closed: writing to it throws.
- `timeline.ts`: `penaltyAt()` and `avLeftAt()` are new; `hpAt()`, `turnsOf()` and `turnOrder()` are unchanged.
  None of them needs `seq`, `effect`, `attack` or recorded turns, so 2.0.1 timelines read as before.

ASSUMED, because the wiki only says the countdown loses Action Value (also in the classification document):

- An action due at the very moment the countdown reaches zero still happens (as in 2.0.1).
- A penalty that uses up the countdown ends the fight at once, at the current time. The rest of that enemy action
  (the other targets of an area attack) and any Counter to it are not played. 2.0.1 played them, then moved the
  clock back.
- A fight with no countdown has nothing to take a penalty from.

### After review: nothing after the win, and Ultimate Instant on the clock

The review of the first version reproduced four faults, all confirmed in the code and fixed with a regression
each in `cw-fight-timeline.test.ts`:

- **An area attack went on after a Counter defeated the last enemy** (the boss died at 75, then hit and knocked
  down the second ally: 35 charged after the win, 190 left instead of 225). The loop over targets now stops
  before the next damage roll when the fight is over or the attacker is down. The second half of that rule
  (a defeated enemy stops even when other enemies are alive) is ASSUMED and has its own test.
- **A lethal Ultimate or Follow-Up ATK was followed by the rest of the turn** (turn move, HP cost, heal,
  shield). One function, `stop()`, says whether the fight is over (last enemy of the last wave down, or the
  countdown used up); the turn returns on it after the Ultimate and after the turn move. A wave cleared
  mid-turn with another to come is not a win, and that turn goes on, which the test also shows.
- **Ultimate Instant was read only before each scheduled action**, so a Counter to the blow whose penalty
  crossed 100 dealt ordinary damage. `checkInstant()` is now called after every change of the clock: at the
  start, after each move forward, after a fall's penalty (before the Counters) and after a Time Assassin's cut.
- **Burn and HP-cost events had no actor.** See Identities above.

Also fixed: a burn recorded its full 12% when only part could be taken at 1 HP, so `hpAt()` showed 0 for a
character the engine kept alive. The event now holds the HP really taken, and a tick that takes nothing writes
no event. And a turn move with no enemy left in the wave is not used, so its HP cost is not paid for nothing.

`expectWellFormed()` in that test file, which runs on all 1,392 swept fights, now also requires that every hit
names the owner of its effect, that a won fight's last event before the end is the kill of a last-wave enemy,
and that no burn is recorded as taking a character below 1 HP.

### After the second review: a move that is not used is not counted

The second review reproduced two more faults. Both were confirmed in the code and fixed, each with a regression
in `cw-fight-timeline.test.ts` that fails on the version before:

- **The turn move that was skipped after an Ultimate cleared a wave was still counted** (`afterAllyAttack` ran
  whether or not the move was used). A squadmate's "every N ally attacks" Follow-Up ATK was one count ahead for
  the rest of the fight: with the Ultimate at 100 and turn moves at 200, 300 and 400, "every 2" answered at 300
  only and "every 3" at 200. They now answer at 200 and 400, and at 300. The same held for a Follow-Up ATK
  charged by the character's own Skill (`ownEvery`: "after using Skill … gains 1 point"), which gained a point
  from the Skill that was not used; it is fixed with it. The counting, the own Follow-Up ATK and the HP cost now
  sit inside the one `if (alive().length)` that decides whether the turn move is used. Tests: both Follow-Up
  shapes (kit and wiki move) at both frequencies across the wave change, the same squads against one wave that
  outlasts the Ultimate (where the Ultimate and the turn move are still two attacks), and the own-Skill case.
- **A note moved the clock without Ultimate Instant being read.** With 160 on the clock and a note at 70,
  Ultimate Instant was logged at the next action (100). `checkInstant()` now follows the note's `clock.reach()`
  as it follows every other. No damage changes: every hit already came after a check.

Left as it is, and recorded as ASSUMED in the classification document: a Follow-Up ATK that comes due on the very
attack that cleared a wave has nobody to hit and is spent (2.0.1 did the same). The wiki does not say whether it
would wait for the next wave.

### Defect 14

Checked first: `countdown()` returned one number and `buildOpposition()` sized HP from it (`limit / 100`), so a Boss
under Showdown Impending had 330/360 of its HP. `countdown()` now returns `{ base, affix, limit }`. The fight runs
on `limit`; enemy HP and the kit's reference fight use `base`. `run.countdownPartsOf()` returns the parts and
`countdownOf()` still returns the limit for the page. The floor of 50 on the limit is 2.0.1's own and stays.

### Tests

`cw-fight-timeline.test.ts` (hand-written `FightIn`, no run state): the clock and the registry on their own; every
damage path attributed; time and sequence over 4 fight shapes × 29 affix sets × 12 seeds (1,392 fights, each
checked event by event, with all three endings reached); a penalty larger than the time left; pending Counters and
area attacks that are not played; repeated falls; waived penalties, Time Assassins and Caught in Recollection; an
early win with an actor delayed by It's A Trap and Heavy Footfall and Frozen by Cryogenic Hibernation; a fight
without a limit; Ultimate Instant on the clock with penalties; each countdown affix at each node kind; every
2.0.1 timeline in the frozen baseline and the saved run read by the helpers; the readers without `seq` or
recorded turns.

`cw-fight-assembly.test.ts`: the countdown test now expects the three parts, and two new tests cover HP and kit
size under a changed limit. `currencywars-run.test.ts` has a new test that plays `battle()` on a board that wins
after one fall at A3 and works out Surplus Value and Cost Control from the event list: 2 gold and 6 HP, where
`limit − end` gave 3 and 8. Victory Commendation reads the same value and has no test of its own with a fall.

**Existing assertion corrected.** "a killing blow revives the character at once and takes Action Value off the
countdown" (`currencywars-run.test.ts`, near line 397) asserted only `end = limit − penalty`. That holds when
the countdown runs out between two blows, which is what happens in that fight, and the assertion is kept for it.
It was also what the engine wrote when a blow's penalty was larger than the time left, which put the end before
the blow. The test is renamed ("…; the fight never ends before its last blow") and now also plays the same fight
with 140 on the clock: two falls, the end at the second fall (about 103), not at 140 − 70 = 70.

### Golden comparisons with task 3

Every fight gained `seq`, `effect` and `attack` on its events and `penalties`, `avLeft` and `effects` on its
result, so every record's text and both run digests changed. Beyond those fields:

- `engine-penalty-past-limit`: end 50 → 63.4, the moment of the second fall. The events are the same.
- `main-revive35-falls`: end 160 → 184.2, the moment of the fourth fall, which used up the countdown. The lost
  fight settles the same.
- `main-affix-showdown-boss`, `main-affix-showdown-encounter`, `main-affix-brawl-combat`, `main-affix-brawl-boss`:
  enemy HP is the plain node's again (61,369 at the Boss, 28,611 at the Encounter, 21,222 at the Combat node) and
  the hits are the plain board's. All four are still won.
- Same events in a different order or at slightly different times, results unchanged: `main-boss-p1`,
  `main-boss-p3`, `main-boss-p3-rewards`, `main-boss-p3-loss`, `main-affix-time-assassin`,
  `elation-bond5-boss-early-win`, `express-forward2-boss`, `engine-boss-phases-instant`,
  `engine-assassins-no-penalty`, `engine-delay-freeze-affixes` (phase changes, falls, revives and boons now sit at
  the moment of their cause).
- The other records have the same events at the same times.

### Verification

Typecheck and lint pass, and so does the whole Vitest suite, the golden comparison included. End-to-end tests
could not run (no build, no desktop server, no Playwright browser), as before.

Clear rates, A0-1, baseline order: smart 37/40 (92.5%; losses on `s4`, `s19`, `s34`), passive 0/40. Both are
what 2.0.1 and task 3 gave, on the same seeds. Nothing was retuned. The review fixes did not move them: the
clear-rate assertion passes unchanged and both recorded run digests are identical.

After the second review: typecheck, lint and 406 tests in 29 files pass. The cohort was measured again in
baseline order (golden build first, then smart, then passive): smart 37/40 with the same three losses, passive
0/40. `run-s3-smart` has three Boss fights whose fight hashes moved (below); every result in it is the same.

## Task 5. Elation and Aha played through the fight's events (defects 3, 5, 7)

### Checked first

All three were in the code at `fc1eabf`:

- **Defect 3.** `resolveSquad()` called `simulateElation()` with its own seed and its own schedule over the whole
  countdown (character turns from SPD, "ally attacks" about once per 100 Action Value, Yao Guang's extra turn at
  half the countdown, Sparkle's gain at 40%). `assembleFight()` copied the result into `FightIn.scripted` and
  `FightIn.notes`, and the engine injected them by time. `battle()` paid Aha's ore from the forecast's `ore`, and
  the report's Elation line and Silver Wolf LV.999's Hidden MMR bonus (with the Awesome Shades tiers) came from the
  forecast's end state. None of it depended on how long the fight lasted.
- **Defect 5.** Since task 3 the forecast took each character's offensive Strength, so SPD, Lucky Strike and HP
  were already out of the hit size. Left: `squadMult = (1 + 0.5 × Repellency) × scale` on every ordinary hit
  (Pearl's defensive share counted as damage: ×1.09), the same factor and the forecast's `elationPower` in the
  squad's Strength, and Malevolent Smirk as a flat −20% on Elation DMG.
- **Defect 7.** The Elation Bond listed a summon named Aha with a share of the squad's Strength (2% per star, SPD
  100) and assembly added a second Aha for the forecast's hits. The golden boards showed both: `Aha` at SPD 100 and
  `Aha` at SPD 225.

### What changed

- `elation.ts` is the Elation state of one fight (`createElation`). It has no clock, no schedule and no random
  source of its own. The engine tells it what happened (`start`, `instant`, `acted`, `attacked`, `ultimate`,
  `enemyAttacked`) and it asks the engine to deal damage through a small host interface. Every Elation hit goes
  through the engine's own `strike`, so it has an actor, an attack id and an effect like any other damage.
- Aha is one actor in the fight (`FightIn.elation.aha`). THEIR SPD is `ahaSpeed` over the SPD the eligible
  Elation characters act at in that fight. THEIR turn is an Aha Instant.
- `FightIn.scripted`, `FightIn.notes`, `simulateElation`, `ElationResult`, `SquadContext.elationSeed`,
  `SquadPower.elationPower`, `ELATION_ASSUMED.baseSpd` / `basicShare`, `SUMMON_ASSUMED.ahaSpd` and the kit table's
  `actsAt` are gone. "Acts at X% SPD" has one source: the character's page (`Profile.spdMult`).
- `elationPrep()` is what is known before a fight: who takes part, Aha's SPD, Punchline at the start, Hidden MMR
  at the start, and one estimate (Aha's turns if the fight lasts the whole countdown). `Elation.tsx` shows it and
  labels the estimate. Nothing reads it for damage, bonuses, reports or rewards.
- `timeline.elationSummary()` reads the result back from the events. `battle()` builds the report's Elation line
  and pays the ore from it. `RunSim.tsx` shows a report saved by 2.0.1 as an estimate from an older version.
- Hidden MMR: `fight/squad.ts` works out the DMG multiplier Silver Wolf LV.999 has at 180, 240 and 300 (her kit
  and Awesome Shades, through the usual conversion). The fight applies each when a Punchline gain reaches it.
- Malevolent Smirk: 10 Punchline after each enemy attack.
- Repellency: 60% of the DMG an enemy deals Pearl while she holds Certified Banger (an attack, a Self-Defense
  strike back, a Magma Bombardment burn). It is in no offensive multiplier. The 60% is the kit table's value; that
  it is on whenever she holds any, and uses none up, is ASSUMED.
- Defect 7: the Bond's summon is removed (`combat.ts`). The Aha actor registers "Interplay of Tragicomedy" under
  the id `bond:Elation` (`FighterIn.summon.once`). `fight/effects.ts` rejects a second registration of any id; no
  branch in the registry or the engine names Aha. Each use is one attack and reduces Toughness.
- `BattleView.tsx` reads the live Punchline from `punchline` events only and shows the Elation bar for a fight
  that ended before Aha's first turn.

ASSUMED stand-ins and NOT PLAYED parts are listed in the classification document under "Stage 1, task 5".

### Tests

New, `cw-fight-elation.test.ts` (31 tests):

- The state on its own, with a host that only records: hit size; Participant ID order with Punchline growing
  during the Instant and Aeon ★ Aha's True DMG; fixed extra turns and Sparkle's one gain; Certified Banger grants
  and expiry; Pearl's and Aventurine • Waveflair's grants; Pearl's pending hits; Lucky Strike rolls on both sides
  of 5%, with equipment, Lost Luck, a guaranteed strike, Aha's rate and flat fights; Hidden MMR thresholds;
  Malevolent Smirk; Repellency; "Let There Be Laughter" and idle units; stopping mid-Instant; the ore; the
  preparation record.
- Whole fights from hand-written inputs: Aha's turn times from the SPD characters really act at; exactly one
  attacking Aha with one effect, one attack per use and a Weakness Break; more HP or DMG Mitigation leaves every
  Elation hit unchanged; Ultimates that were really cast; Hidden MMR changing hits only after the threshold;
  Malevolent Smirk and Repellency where they happen; a frozen ally freed by an Instant and a delayed one; a fight
  that ends midway through an Instant; a fight that ends before Aha's first turn; an idle Elation character; and
  192 seeded fights checked for one Punchline ledger, nothing after the end and a summary equal to the events.
- Assembly and settlement of a run's fight: one Aha in the input; the hit base equal to resolved offence with
  Tin Shield, Roller Skates, Lucky Clover and Store DMG Mitigation changing nothing in it; the page's "acts at"
  line driving Aha's SPD; the Hidden MMR thresholds; and 112 settled fights whose report and ore are worked out
  from the event list separately and compared.

Replaced in `currencywars-run.test.ts`. These tested the forecast and now assert the same subjects on fights
played by the engine:

| Was | Now |
| --- | --- |
| Elation combat › nothing happens without Elation characters or Aha | Elation combat › played in the fight: nothing happens without Elation characters or Aha |
| Elation combat › Aha Instant: Elation Skills in Participant ID order, Aha at 199, Aeon ★ Aha last; Punchline grows during it | Elation combat › played in the fight: Aha Instant with Elation Skills in Participant ID order, Aha at 199, Aeon ★ Aha last; Punchline grows during it |
| Elation combat › after an Instant: Certified Banger for participants, Punchline consumed, then +1 per Elation character | Elation combat › played in the fight: after an Instant, Certified Banger for participants, Punchline consumed, then +1 per Elation character |
| Elation combat › Lucky Strike is rolled per hit, separately from Punchline | Elation combat › played in the fight: Lucky Strike is rolled per hit, separately from Punchline |
| Elation combat › Punchline with no Elation Skill users and no Aha: "Let There Be Laughter" | Elation combat › played in the fight: Punchline with no Elation Skill users and no Aha is "Let There Be Laughter" |
| Elation in a run › Aha descends with 3 basic pieces when the Bond activates, takes equipment, and fights in Aha Instants | Elation in a run › played in the fight: Aha descends with 3 basic pieces when the Bond activates, takes equipment, and fights in Aha Instants |

In the last one, `tp.elationPower > 0` (a forecast number) became the report's Elation DMG, which must equal the
sum of the fight's Elation hits. "uses the wiki formulas" and "a squad without Elation characters is unchanged"
are as they were.

Changed for the removed fields: `cw-fight-assembly.test.ts` (no `elationSeed`) and `cw-fight-timeline.test.ts`
(its squads carry an Aha actor and `elation` instead of scripted hits and notes; the "Ultimate Instant is read
when a note moves the clock" test is now "…when Aha's turn moves the clock").

**Existing assertions corrected** in `cw-fight-inputs.test.ts`:

- The fourth-star Pearl test expected Aha's SPD to be `80 + 280 / 5`. The 280 came from the Elation table's own
  copy of "acts at X% SPD", applied to every Pearl, on a test page that does not say so and in a fight where she
  acted at 100. It now expects `80 + 100 / 5` and checks the played fight's Aha against it. Her fourth-star
  Elation values are asserted in `cw-fight-elation.test.ts` (28% and 56%).
- The HP test compared the forecast's `elation.damage` with and without HP. It now compares what the fight is
  given to size Elation hits from (`input.elation`).

On the downloaded 4.7 data the classification document lists "acts at 160% SPD" among what Yao Guang (Off-Field)
and Pearl (Off-Field) play, so with real pages those characters act at that SPD and Aha's SPD follows it. That
list does not show the line for Sparxie; this was not checked against her page.

The new tests were not run against the code before this task: that code has none of the functions they call.
The comments in them say what 2.0.1 did in each case.

### Golden comparisons with task 4

Every scenario lost `input.scripted` and `input.notes`, and its Strength record now holds the preparation record
and the Hidden MMR thresholds instead of the forecast. For the 33 main and 7 Express boards that is all: their
fights, reports and settled results are identical. `run-full47` is identical. Nine engine cases are identical.

| Record | Task 4 | Now |
| --- | --- | --- |
| `elation-pearl` | won at 199.0; Aha SPD 120, 3 Instants | won at 199.4; Aha SPD 100, 2 Instants, 14 Elation DMG |
| `elation-yao-guang` | lost, 60.8%; Aha SPD 150, 4 Instants, Hidden MMR 86 | lost, 60.8%; Aha SPD 130, 3 Instants, Hidden MMR 74 |
| `elation-bond3-aha1` | lost, 95.5%, HP 89; two Ahas (100 and 166) | lost, 82.2%, HP 88; one Aha (144), 3 Instants |
| `elation-bond5-aha2` | won at 178.4; 6 Instants, Hidden MMR 263, a Gold Crystal Ore | won at 178.4; 3 Instants, Hidden MMR 156, no ore |
| `elation-silver-wolf-mmr` | won at 88.3; 6 Instants, Hidden MMR 338 | won at 89.2; 1 Instant, Hidden MMR 106 (the threshold is never reached) |
| `elation-malevolent-smirk` | lost, 95.8%; chance 0.71 | lost, 93.6%; chance 0.21; a White Crystal Ore from a played drop |
| `elation-sparkle-laughter` | lost, 74.9% | lost, 73.9% |
| `elation-bond5-boss-early-win` | won at 88.6; 9 Instants, Hidden MMR 462 | won at 88.6; 1 Instant, Hidden MMR 96 |
| `engine-scripted-helpers` | scripted hits and notes | removed; `engine-elation-helpers` plays the same squad with the Bond's Aha and Sparxie |
| `run-s3-smart` (Pearl) | cleared, 14 fights won, HP 50 | cleared, 11 fights won, HP 19 |

Why they moved:

- Instants, Punchline, Hidden MMR and ore are now what the fight played. The forecast ran the whole countdown:
  `elation-bond5-boss-early-win` reported 9 Instants and Hidden MMR 462 for a fight won at 88.6 of 360.
- The second Aha is gone, with its 2% of the squad's Strength per star.
- Every ordinary hit of a squad with Pearl loses the ×1.09 from Repellency. This is what moves `run-s3-smart`.
- Aha is slower on these boards because the scenario pack's Yao Guang, Sparxie and Pearl pages do not carry the
  "acts at X% SPD" line that the removed table copy supplied to the forecast. Those characters acted at plain SPD
  in the fight before as well.
- Pearl's Elation Skill hits when each On-Field ally next attacks, not at once for every On-Field unit.
- The squad's Strength shown (`report.power`) no longer holds a forecast of Elation DMG, so it is lower on every
  Elation board (2,791 → 1,958 on `elation-bond5-aha2`). It is display only.

### Clear rates

A0-1, baseline order (golden build, then smart, then passive), same seeds:

| Policy | 2.0.1 to task 4 | Now |
| --- | --- | --- |
| smart | 37 of 40 (92.5%); lost `s4`, `s19`, `s34` | 33 of 40 (82.5%); lost `s14`, `s17`, `s19`, `s24`, `s30`, `s34`, `s37`, all on the Third Plane |
| passive | 0 of 40 | 0 of 40 |

The existing assertion (smart > 0.5, passive < 0.2) passes unchanged. Nothing was retuned. The small test pack
has Pearl as a 1-cost character, the buying policy takes her, and her squads lose the 9% Repellency gave every hit
and the forecast's Elation hits.

### Verification

Typecheck and lint pass. Vitest: 437 tests in 30 files pass, the golden comparison included. End-to-end tests
could not run (no build, no desktop server, no Playwright browser), as before.

### Review (Codex): five corrections

Each was reproduced first with a test that fails on the reviewed code (`83daa30`), then fixed.

| Found | Was | Now |
| --- | --- | --- |
| A multi-hit Elation move kept drawing random numbers after it won the fight or cleared the wave (`elation.ts`, `deal` and the "Let There Be Laughter" loop). Sparxie winning on her first hit drew 25 numbers, a one-hit Skill 5; Aha's ore was decided by the 8th number instead of the 2nd. The same numbers go on to settlement. | The Lucky Strike roll came before the check for a target. | No roll is made for a hit that cannot be played. Both cases draw 5; the ore roll is the one that follows the last hit really dealt. |
| Aeon ★ Aha's True DMG took Rusting Treasury and the Weakness Break bonus a second time (`engine.ts`, `strike`). With ten idle pieces: 88.19, then 26.46 for a 50% share. | It went through the DoT path, which skips the attacker's modifiers only. | `strike` has a `raw` path that applies no modifier: 88.19, then 44.10. |
| Pearl's extra hit outlived the attack that should use it when that attack cleared a wave: it was paid on the ally's next attack in the next wave with no Instant in between. | The grant was removed only when a target was left. | The triggering attack spends it, with or without a target (ASSUMED, listed). |
| Elation started (Punchline, Certified Banger) after an opening penalty had used up the countdown. | `start()` was unconditional. | Not called once the clock is spent: the fight is the penalty and the end. |
| A Self-Defense strike back is an enemy attack, but Malevolent Smirk did not follow it. | The cut was applied only in the enemy's own turn. | Once per enemy attack: the enemy's own action and each strike back. |

Also: the preparation panel labels Aha's SPD an estimate (it leaves out Speed Alternation; 186 before the fight,
191 in it, on `elation-bond5-aha2` with that affix, as the reviewer measured), and the classification document
separates Repellency's 60% (the kit table's value) from the ASSUMED rules for when it applies and what it costs.

Tests added to `cw-fight-elation.test.ts` (8, all named "review: …"; 39 in the file): rolls counted on the state
alone for a win and a cleared wave, Skill and "Let There Be Laughter"; the ore decided by the 2nd roll and not the
8th; Pearl's grant across a cleared wave, on the state and in a two-wave fight; rolls counted through the engine
(5 and 5); True DMG exactly half under Rusting Treasury with a Weakness Broken enemy, the 125 HP fight now won, and
under Ultimate Instant; the countdown of 5 with one summon; Self-Defense with Malevolent Smirk, each alone and
together. All eight fail on `83daa30` and pass now.

Nothing recorded moved: rewriting `golden-fights.json` after the fixes left the file byte for byte the same, so no
scenario, engine case or run had one of these situations in it. Clear rates, baseline order, are unchanged: smart
33 of 40 (the same seven seeds lost), passive 0 of 40.

Typecheck and lint pass. Vitest: 445 tests in 30 files pass. End-to-end tests could not run, as before.

### Second review (Codex): two affix interactions

Both were reproduced first with a test that fails on the reviewed code (`eb91019`), then fixed.

| Found | Was | Now |
| --- | --- | --- |
| Repellency did not cover every way an enemy damages Pearl, although the documented rule said every hit. A Self-Defense strike back and a Magma Bombardment burn reached her in full. Off-field Pearl with 1,000 HP: 460 from an attack, 120 from the burn, then down on the next 460 for 35 Action Value. | The offset was applied in `hurt()` only (`engine.ts`). | One `repel(a)` in the engine, read at the three places an enemy damages an ally: `hurt()`, the strike back in `strike()` and the burn tick in `allyTurn()`. The burn takes 48, she is left with 32 HP and no penalty is paid. The HP cost of a character's own move is not an enemy's DMG and is not offset. |
| An Elation hit's text said "(Lucky Strike!)" while the event's `lucky` flag was false and the report counted none, under Frontend Shutdown, Backend Shutdown and Stalled on Repeat. | `elation.ts` wrote the text from its own roll, before `strike()` cut the hit to 1 DMG and dropped the Lucky Strike. | The state hands the engine a function for the text; `strike()` calls it with the result it resolved. The roll for such a hit is still made (the hit is played) and dropped; this is listed in the classification document. |

Tests added to `cw-fight-elation.test.ts` (2 named "review: …"; 41 in the file): Repellency on a strike back
(300 for Pearl with 25% DMG Mitigation, 1,000 for her squadmate) and on a burn (the fight above, beside a
character without Repellency who takes 460, 120 and falls at 160); and the Lucky Strike text, flag and summary under
each Shutdown in each position, under Stalled on Repeat, and on the `elation-bond5-aha2` board with either
Shutdown. `expectElationLedger()` now requires, for every Elation hit of every fight it checks, that the text
announces a Lucky Strike exactly when the event is flagged; the seeded sweep gained a fifth affix set (both
Shutdowns, Self-Defense, Magma Bombardment; 192 → 240 fights). All three fail on `eb91019` and pass now.

Nothing recorded moved: the golden comparison passes against the committed `golden-fights.json`, so no scenario,
engine case or run had one of these situations in it. Clear rates, measured with and without these fixes, are
unchanged: smart 33 of 40 (seeds 14, 17, 19, 24, 30, 34 and 37 lost), passive 0 of 40.

Typecheck and lint pass. Vitest: 447 tests in 30 files pass. End-to-end tests could not run, as before.

## Task 6. Play Express collisions and other helpers in the fight (defect 12)

### Independent review of task 5

I inspected the code at `5e65b3f` before editing. Line numbers in this table refer to that revision.
I also replayed the previous code from git in memory for the clock, helper and rule comparisons.

| Path | Evidence and decision |
| --- | --- |
| Clock | `fight/clock.ts:33,61,68,76` computes remaining AV from elapsed time and charges, rejects rewinds and marks a spent clock. `engine.ts:686-692` checked due times correctly but then charged a display minimum of 1 AV on a win. An entry kill at zero left 299/300. Removed that minimum. The same fight leaves 300/300. |
| Effect ownership | `fight/effects.ts:59,74-76` rejects duplicate ids and checks the effect owner and attack owner. `engine.ts:209-220,292-312` uses one registry per fight and validates each hit. Retained it. Warp, Forward and Whistles now use one effect, `store:express`, with a distinct attack id per collision. |
| Strength and helpers | `fight/squad.ts:197-214,307-328` separates offence from display power, but Robot still multiplied by forecast actions. `fight/assemble.ts:31-53` used the individual offensive hit after kit conversion for the Express and Robot, then included forecast shares. `combat.ts:321-326` both sized Quintet and awarded its average stacks before the first hit. `engine.ts:535` targeted one enemy and multiplied an opening strike by the countdown. Retained the offensive inputs and removed those forecasts. |
| Elation | `fight/assemble.ts:66-73` uses eligible offensive Strength, with its mean for Aha. `elation.ts:355-365` applied Lucky Strike before `engine.ts:373` discarded it. With 500 base, a 1-star Sparxie's 20 hits rose from 0.76556 to 1 under Shutdown. She won an 18 HP fight with zero reported Lucky Strikes. The regression failed on that code. The engine now tells Elation when an attack is suppressed, so the draw still happens and the multiplier is discarded. Both runs lose at 16.31 damage. |
| Store and settlement | `trailblazeStore.ts:222-233` counted scheduled actions plus one per Whistle and averaged Light Rail. `run.ts:2436,2449` reported and paid those counts. `combat.ts:143` also turned the Whistle's component estimate into +10% Strength. The Store and report now use the played events. The component adds no standalone Strength. |
| Rules | `rules.ts:153,159-164,182-186` averaged over the whole countdown. At 300 AV the old Delayed Returns gave 32% DMG from entry. Early Push awarded 6% Strength and 13.33% SPD. Each now uses elapsed time. Faster, Luckier still needs spreading and SPD rescheduling in stage 2. |

### Combat and settlement

- `fight/express.ts` resolves TP spent, levels, multipliers, enhancements, eligible wearer indices and the per-target share. The existing ASSUMED 0.01 conversion applies once per 100% per target. The Express cap of 1.5 bounds each collision's share per target. See the classification document for the assumptions.
- `engine.ts` plays Warp at zero, Forward at exact SPD intervals, and Whistle after a wearer's actual cast with a target left. A Whistle leaves scheduled turns alone. Each area action shares an attack id across the current wave. Light Rail and Quintet grant stacks after damage if combat continues. The Robot advances the current character damage leader through the existing scheduler.
- Delayed Returns adds DMG Amplification at 60 elapsed AV. Early Push advances the first character turn and loses one point of its Strength percentage each elapsed AV. `damageFactor` keeps the previous DMG conversion. Earned stats apply on subsequent character hits, including Elation.
- `timeline.ts` reads collision events, Fuel and Light Rail. `battle()` sends the same Fuel total to the report and to `afterCombat()` once. Reward nodes still skip combat income. The report labels saved 2.0.1 bonus estimates. The battle viewer shows the trigger for Whistle-only trains.

### Regressions and golden comparisons

`cw-fight-express.test.ts` covers configuration, attacks, clocks, Whistles, waves, stack grants, helper turns, rule windows, and settlement including Reward nodes. The settlement test reconstructs the attack count from damage ids and checks both TP and lifetime earned against 45 ordinary TP plus 5 × purchases × attacks.

In `currencywars-run.test.ts`, “the Express fights with you: warp → Forward II → III, Fuel makes TP from crashes” became “played Express collisions: Warp at entry, Forward II → III and Fuel per attack”. The old assertions assumed four collisions over 150 AV and at least four during any full node. They also expected an upfront power increase. The new test checks Warp at zero, the purchased tiers, the actual turn sequence, report and income.

The idle Whistle check now requires no configuration or train actor. The all-paths ownership fixture in `cw-fight-timeline.test.ts` now leaves a 550 HP target for Drone to overkill after Warp and entry. The old train supplied single-target overkill itself. All 14 damage paths remain required. The clock and Elation regressions cover entry kills and fractional suppressed hits.

Comparisons with task 5, using the same seeds. All seven Express boards still win.

| Board | Old reported collisions | Played collisions | Old → new final TP | Why |
| --- | ---: | ---: | --- | --- |
| express-warp | 1 | 1 | 45 → 45 | Both opening targets hit at zero instead of one at AV 1. |
| express-forward2-fuel-rail | 7 | 5 | 110 → 100 | Five attacks before the win at 198.6 AV, two Rail stacks. |
| express-forward2-early-win | 9 | 2 | 120 → 85 | Won before the third attack at 100 AV. |
| express-forward4-spd | 23 | 2 | 345 → 345 | 1199 SPD, full area hits and a win at 16.68 AV. No Fuel purchased. |
| express-whistle | 8 | 5 | 115 → 100 | Five scheduled attacks. Himeko • Nova has no cast in this fixture. Four Rail stacks. |
| express-whistle-only | 1 | 0 | 45 → 45 | Welt casts and the wearer does not. No free collision or component Strength. |
| express-forward2-boss | 9 | 5 | 120 → 100 | Five scheduled attacks before the win at 199.1 AV. |

Other changed fights

- `main-belobog-robot` hit three targets at 66.67 AV and advanced Kafka. The old attack hit one at 65.68.
- `main-summons-dot-quintet` played three Joint turns and won on the third at 75 AV. Two stacks were granted. `main-quintet-level2` played five turns and granted five stacks. Both lose the upfront average.
- `main-boss-p3-rewards` ended at its entry kill with 300 AV left instead of 299. Settlement was unchanged.
- `engine-elation-helpers` lost the countdown multiplier on the generic one-strike helper. All other engine fights and both whole runs are unchanged.
- Inactive Express configuration is now null in the Strength record. No other scenario fight or settlement changed.

### Clear rates

After the golden build, smart clears were 33/40 (82.5%, same seven losses as task 5) and passive clears were 0/40. The original baseline was 37/40 and 0/40. No retuning or change to the threshold test.

### Verification

The coordinator ran typecheck, lint and Vitest. All 472 tests in 31 files passed, including 23 in `cw-fight-express.test.ts`. Rebuilding the golden file in memory matched the checked-in text with the intended updates. I did not run desktop end-to-end tests.

## Task 7. Targets, Lucky Strike, protection and overkill (defects 6, 8, 9, 10)

### Review of the Express, Robot and Quintet damage code (task 6)

Read at `31532bb`, the task 6 merge; line numbers in this section are that revision's. Each point was then played
as a fight, and those fights are kept in `cw-fight-express.test.ts` ("task 7 review: …", five tests). They pass on
the task 6 code as well: they record what was checked, not a correction. No defect was confirmed.

| Code | What was checked | Result |
| --- | --- | --- |
| `engine.ts:532-543` `areaAction` | Targets are the wave's living enemies when the action starts, one hit each, one attack id; nothing is retargeted or carried. | Holds. A 1000 collision on 100 / 5000 / 300 HP deals 100, 1000 and 300 and no overkill event. |
| `engine.ts:542` → `strike` (`:406`) | A helper's hit takes the hit spread and no Lucky Strike. | Holds: every helper is assembled with rate 0 (`fight/assemble.ts:54`), and at 0 no roll is made. With every roll 0, the Express, the Robot and the Joint never strike, and the number of rolls is two for the wave's opening plus one per hit. |
| `engine.ts:337-339` `outMult`, `:384-385` `earned` | Lead by Example, Hog the Stage, Enervation and Differential Treatment skip helpers; Light Rail and Quintet stacks are not applied to the helpers that grant them. | Holds. Lead by Example ranks characters only (ASSUMED, as in 2.0.1): a train that out-damages the squad is not "first" and is neither cut nor raised. |
| `engine.ts:414-415` Get Out of Jail Free Card | A collision is one attack; the next collision, and a Whistle collision that follows an Ultimate at the same moment, are others. | Holds, and it is what defect 9 needs from this code: each `areaAction` opens its own attack id (`:537`). |
| `fight/assemble.ts:52,66,68`, `fight/express.ts:17-35`, `fight/squad.ts` (summon `power`) | Sizes come from eligible characters' ordinary hits (Express, Robot) or offensive Strength (Quintet, Bond summons), never display Strength, and no helper feeds another. | Holds. The Quintet and Bond summons skip the kit divisor the Express and Robot go through; that difference is the one already listed as ASSUMED under task 6, and it is left as it is. |
| `engine.ts:599-606` helper turns | A helper's next turn is a multiple of its gap. Checked whether a Frozen helper could act twice at one moment. | No defect: nothing freezes or delays a helper (Cryogenic Hibernation, Overheat Protection, Heavy Footfall and It's A Trap all pick characters). |

### The four defects, confirmed first

All four were present at `31532bb`.

| Defect | Where | What it did |
| --- | --- | --- |
| 6 | `engine.ts:508-509` | Each hit of a move looked for the main target and its neighbours among the living. Once the main hit had defeated its target, the next enemy became the main target and the "adjacent" hit went to *its* neighbours: lost altogether in a wave of two, and given to an enemy that had never stood beside the target in a longer wave. |
| 8 | `engine.ts:406`, `fight/squad.ts:207`, `elation.ts:77,359` | The fighter's rate was the bonuses alone, so an ordinary hit rolled 0% + equipment and a character without Lucky Strike equipment never struck. Elation added its own 5% (`PUNCHLINE.baseLucky`). The sheet (`stats.ts`, `BASE_LUCKY_RATE`) showed 5% throughout. |
| 9 | `engine.ts:414-417` | The card was spent on the hit that triggered it and held for that hit only: the next hit of the same move, its Break DMG or an Execute defeated the enemy at once. Execute (`:417`) ran after the card and ignored it, and an Execute that finished an enemy from over 1% never used the card at all. |
| 10 | `engine.ts:462-468` | The leftover was `want − HP`, the hit *before* spread, the attacker's modifiers, a Lucky Strike, Ultimate Instant and Rusting Treasury, and the carry was then put through `strike`, which applied every one of them again. A hit that defeated its target only thanks to those modifiers carried nothing. |

### What changed

- **Targets (defect 6, `engine.ts` `strikeHits`).** The main target and its linked neighbours are captured, by position
  in the wave, before the move deals any damage. An "adjacent" hit reaches the linked enemies still standing; a
  defeated one is skipped and never replaced. Hits that choose on purpose still choose per hit: "random", "all" and
  "split" among the living, and a single-target hit whose target is down goes on to the weakest enemy left (ASSUMED,
  as in 2.0.1), while the linked neighbours stay those of the first main target.
- **Lucky Strike (defect 8).** `stats.ts` exports `BASE_LUCKY` (`BASE_LUCKY_RATE / 100`). It is used in one place for
  characters, the resolved fighter's rate in `fight/squad.ts`, and nowhere else. `PUNCHLINE.baseLucky` is gone:
  Elation rolls the resolved rate plus the Bond's own, minus Lost Luck, clamped, and like the engine it draws no roll
  at 0%. The engine has one `luckOf()`: rate − Lost Luck, clamped to 0–1, no roll at 0, no Lucky Strike roll in a flat fight, and
  a result handed in (Elation, Break DMG) is not rolled again. Helpers are assembled with rate 0 (ASSUMED: no
  character sheet), the Bond's Aha included: THEIR hits roll the Bond's listed rate alone (changed in review, see
  "Review of task 7" below). A unit that does not fight has none. Rules that read a character's rate
  (Lucky One, Hit Where It Hurts: Gold, Lucky Dodge EX, Overflowing Luck) now read the sheet's rate too.
- **Protection (defect 9, `engine.ts` `strike`).** An enemy remembers the id of the attack its card is holding against
  (`guard`). Every hit with that id is held at 10% of Max HP: later hits, Break DMG, carried overkill, Elation's True
  DMG and the ticks of the DoT that attack applied, on whatever turn they land. Execute triggers the card like any
  defeat and cannot finish a held enemy. A tick can trigger the card, and the other ticks with its id are then held
  too. A different attack id is not held, even at the same time. (The first version read a tick as outside the
  attack; changed in review, see below.) "Set to 10%" can raise an enemy that was under
  10%; that HP is now recorded as a `heal` event after the hit and taken off the share cleared (2.0.1 raised it
  silently, so the viewer and `cleared` disagreed with the fight). Only the hit that triggers the card sets HP;
  a later held hit never raises it (changed in the second review, see below).
- **Overkill (defect 10, `engine.ts` `strike` and `attack`).** `strike` reports what a hit had left after a defeat,
  with every modifier in it. `attack` carries that (× `ENGINE_ASSUMED.overkillCarry`, still 1, still ASSUMED) as a
  `raw` hit: no spread, no attacker modifier, no Lucky Strike, no Ultimate Instant, no Rusting Treasury, no earned
  Light Rail or Quintet bonus a second time, and no roll. Each further carry is what the one before it had left,
  and every leftover above zero is carried, to as many enemies as it defeats (2.0.1 and the first version dropped
  a leftover of 1 DMG or less and stopped after eight enemies; changed in review, see below).
  ASSUMED: a carry does not Execute (it would deal more than the leftover) and does not gain the next enemy's
  Weakness Break vulnerability; an enemy's card stops the chain. Events record the DMG really applied, and `dealt`
  and `cleared` are sums of those events. A hit a Shutdown or Stalled on Repeat cut to 1 DMG carries what is left
  of that 1 DMG (changed in the second review, see below).

### Tests

`cw-fight-damage.test.ts` (24 tests since the second review, all on `simulateFight` or the assembled input, with a random source the test
writes: `never` fails a fight that asks for a number, `rolls(…)` is a written list, `fixed(r)` answers every
roll with `r`). Expected amounts are worked out by hand in the comments. A flat fight makes no Lucky Strike roll
and has no spread, but it still draws targets: the flat fights in which an enemy gets a turn use `fixed(0)`.

- Defect 6: a killing main hit in waves of two and three, at the end of the line, and with a surviving main target;
  a defeated neighbour skipped and not replaced by a fourth enemy; single-target hits that go on, "random" with
  written picks, "all" and "split" reading the living.
- Defect 8: the assembled rates of a board with Lucky Clovers (25%, 25%, 5%, 5%, 5%) against the character sheet;
  rate 0 for the Express, Robot, Joint, idle units and the Bond's Aha; rolls of 0.0499 / 0.0501 for the base, 0.2499 /
  0.2501 with equipment, Lost Luck (25% → 0%, 35% → 10%), a guaranteed 100% from the Store; the Bond's Aha on the
  assembled `elation-bond5-aha2` board on both sides of its 18% (8% listed + 10% equipment), at 0.2 and under Lost
  Luck; the engine's own contract (Lucky Strike DMG, clamp at both ends, one roll fewer per hit at 0%); a flat fight
  with rate 100% that asks for no number; Elation at 5% not 10%, and one roll fewer per Elation hit at 0%;
  Overflowing Luck reading the sheet's rate.
- Defect 9: three hits of one move with a Follow-Up ATK by another character at the same moment; Execute; Break DMG;
  carried overkill meeting the next enemy's card; DoT ticks of the triggering attack taking nothing until a
  separate attack defeats; a tick that triggers the card and the next tick held with it; the recorded rise to 10%;
  a held tick after another attack has taken the enemy under 10% (it takes nothing and gives nothing back).
- Defect 10: three kills in a row under Lead by Example (as the top dealer and not), a Lucky Strike with Lucky Strike
  DMG and Ultimate Instant, with every carry ≤ the leftover before it and the events adding up to the hit; the
  spread and Rusting Treasury counted once; leftovers of exactly 1, of 0.5 and of 0, and a chain of twelve; no
  Execute on a carry; a hit cut to 1 DMG by Frontend Shutdown, Backend Shutdown and Stalled on Repeat carrying
  what is left of it after target modifiers (0.6 under Rusting Treasury, 1.1 against a broken target).
- The whole: 480 seeded fights (four squads, the third a slow DoT character and the fourth the same with a fast,
  weak second attacker; three line-ups, five affix sets). The events alone reproduce `dealt`, the viewer's HP never
  goes under 0, a `kill` is written exactly when the events have taken all the HP, no card is used twice, and
  during the attack that triggered a card, DoT ticks included, the enemy is left at 10% by the triggering hit and
  by every later hit either at 10% or, when another attack took it lower in between, exactly where it was. An
  enemy is healed only by the hit that triggers its card. The sweep checks that it meets held ticks, recorded
  rises and held hits on an enemy under 10%.

At the first review, nineteen of the then 22 failed on the task 6 code with the five source files swapped back.
The three that passed there pin behaviour this task had to keep, including the engine rolling exactly the rate
it is given, the flat fight, and overkill meeting the next enemy's card.

### Test corrections

Two existing tests encoded defect 8 and were corrected, not loosened:

- `cw-fight-elation.test.ts`, "Lucky Strike: one roll per hit against 5% + the attacker's rate…": the bench now gives
  the member the resolved rate (5% + equipment) instead of the bonus alone, and a new line checks that a resolved
  rate of 0% never strikes (Elation has no 5% of its own). Every threshold in it is unchanged. (The first version
  also gave Aha's bench ally 5%; the review took that back, see below.)
- `cw-fight-inputs.test.ts`, "keeps the copied fighter's gear SPD and HP out of the size of its hits": the fighter
  with 12% bought in the Store was expected to have `lucky: 0.12`; it has 0.17, and the plain copy 0.05.

### Golden comparisons with task 6

Every character now rolls the base 5% on each ordinary hit, so each fight draws one more random number per hit and
every later draw in it moves (the hit spread, who an enemy attacks, drops). All 48 scenario inputs carry the new
rates. 43 of the 48 scenario fights and 6 of the 10 engine fights changed. Five scenario fights are event-for-event
the same. Four are quick wins in which every character hit that draws the new roll defeats its target, so its amount
is the target's HP whatever was rolled (`main-reward-p1`, `main-boss-p3-rewards`, `express-forward2-early-win`,
`express-forward4-spd`; the first still settles differently, 2 gold of drops for 4, because the settlement draws
come later in the same stream). The fifth is `elation-bond5-boss-early-win`, whose Elation rate was 5% + 20% before
and is 25% now: the base is not counted twice. `engine-flat-loss`, `engine-boss-phases-instant`,
`engine-penalty-past-limit` and `engine-delay-freeze-affixes` are untouched.

The records written for these defects, compared event by event:

| Record | Task 6 | Now |
| --- | --- | --- |
| `engine-adjacent-kill` | The main hit defeats the first enemy; the adjacent hit goes to the *third* (a neighbour of the new main target). | The adjacent hit goes to the second, which stood beside the first. |
| `engine-jail-multi-hit` | Four hits: the third triggers the card, the fourth (120) defeats the enemy. 3 kills. | The fourth hit deals 0; the enemy lives to the next turn's attack. 2 kills, cleared 60% → 58%. |
| `engine-overkill-lead-lucky` | Same kills. | Same kills and amounts in the carried chain (every enemy there has less HP than the carry); only later rolls moved. |
| `engine-waves-win` | A 400 HP enemy defeated by an Off-Field hit of about 410: nothing carried (the unmodified hit was under 400). | The 9.9 really left over goes on to the next enemy. |
| `main-affix-jail` | Won at 198.7; six cards used, no hit of 0. | Won at 298.7; the same six cards, and four hits of the triggering attacks deal 0 where they used to defeat. One rise to 10% is recorded as healing. |
| `main-lucky-items`, `main-affix-lost-luck` | Input rates 20% for the two Clover wearers, 0% for the other three. | 25% and 5%. Under Lost Luck the fight rolls 0% for all five (25% − 25%, and 5% − 25% clamped). |

Results that flipped, all from the moved random stream rather than from a rule: `main-star-shifting` and
`main-ftl-4star-page` won and now lose at the 300 limit (cleared 85% and 83%; in the first, the enemies' two attacks
now land on a different character, so the one they used to hit has less Energy and casts a turn later), and
`elation-malevolent-smirk` lost at 250 and now wins at 178.3.
`main-belobog-robot` wins at 133.3 instead of 99.9 and `main-store-stats` at 177.3 instead of 171.5.
`run-s3-smart` is now a defeat on the Third Plane after 15 battles (it cleared in 18), and `run-full47` falls one
node later (11 battles for 10). The carry-does-not-Execute rule moved no record.

### Clear rates

A0-1, baseline order (golden build, then smart, then passive), same seeds, measured with a throwaway test that was
not kept:

| Policy | 2.0.1 | Tasks 5 and 6 | Now |
| --- | --- | --- | --- |
| smart | 37 of 40 (92.5%) | 33 of 40 (82.5%); lost `s14`, `s17`, `s19`, `s24`, `s30`, `s34`, `s37` | 34 of 40 (85%); lost `s3`, `s14`, `s17`, `s19`, `s34`, `s39`, all on the Third Plane |
| passive | 0 of 40 | 0 of 40 | 0 of 40 |

The existing assertion (smart > 0.5, passive < 0.2) passes unchanged and nothing was retuned.

### Review of task 7 (Codex), fixed after `46cf415`

Five findings, all accepted. The first four were reproduced before the change: the new tests below are those
fights, and they fail on `46cf415`.

| Finding | Before | Now |
| --- | --- | --- |
| A DoT tick escaped the card (`engine.ts`, `strike`). The first version read a tick as outside "the current attack" (ASSUMED) and left it out of the guard. | Attack 1 triggered the card at 100, and its own DoT defeated the enemy at 125, a hit carrying attack 1's id. A tick that triggered the card was held alone, so the next tick of the same attack defeated the enemy. | One rule: a hit is held if it carries the id the card is holding against, whatever kind of hit it is, and whichever hit triggers the card sets that id. The ticks of that attack take nothing; a separate attack defeats. What remains ASSUMED is only that a tick on a later turn still belongs to "the current attack". |
| The Bond's Aha rolled a character's base 5% (`fight/assemble.ts`). | On `elation-bond5-aha2` the Bond and equipment give 18%; Aha rolled 23%, and with every roll at 0.2 all of THEIR hits were Lucky Strikes. | Aha is a helper without a character sheet like the others: resolved rate 0, labelled ASSUMED. The Bond's listed rate by star (VERIFIED) and Aha's equipment still join in `elation.ts`. Aeon ★ Aha is a character and is resolved in `fight/squad.ts` as before. This departs from 2.0.1, which added 5% to every Elation hit. |
| A leftover of 1 DMG or less was not carried (`engine.ts`, `attack`: `carry > 1`). | A flat 2 DMG hit on two enemies with 1 HP each defeated the first only, and the fight was lost at the countdown. | Every leftover above zero is carried. The loop's limit of eight carries went with it, because it dropped a real leftover the same way; the chain ends when a carry defeats nobody or nobody is left. |
| Elation drew a Lucky Strike roll at a rate of 0% (`elation.ts`, `deal`), while the engine and the classification document said no roll is made at 0%. | As many draws at 0% as at 5% (the reviewer counted 45 for 21 Elation hits at 0% and at 15%). | No roll at 0%, in both places. A hit a Shutdown or Stalled on Repeat cuts to 1 DMG still draws its roll when the rate is above 0 (unchanged, listed ASSUMED). |
| The table below said 44 scenario fights moved in task 7. | | 43: the reviewer's count against `31532bb`, and what the comparison above says. Not counted again here. |

Tests corrected, not loosened:

- `cw-fight-damage.test.ts`, "ASSUMED: a DoT tick on a later turn is not part of the attack that applied it"
  encoded the first finding. It is now "a DoT tick carries the id of the attack that applied it and is held like
  every other hit of that attack", with a second test for a tick that triggers the card. The seeded sweep no longer
  leaves DoT ticks out of the floor check, and has a third squad so that it meets held ticks.
- The same file expected `lucky: 0.05` for the assembled Aha; it expects 0, and a new test plays the assembled Bond
  board with controlled rolls. `cw-fight-elation.test.ts`: Aha's bench ally has rate 0, and the Lucky Strike test
  checks Aha's hits on both sides of the Bond's 8% while Sparxie's 13% strikes.
- Two `cw-fight-elation.test.ts` tests count random numbers for hits that are or are not played. Their characters
  had rate 0, which now draws nothing, so they are given the sheet's 5%; the counts they assert are unchanged.
- New: leftovers of 1, 0.5 and 0 and a chain of twelve; one roll fewer per Elation hit at 0%.

Eight tests fail on `46cf415` with the three source files swapped back (seven in `cw-fight-damage.test.ts`, one in
`cw-fight-elation.test.ts`).

Golden records: the eight `elation-*` boards moved and nothing else did (no other scenario, no engine case, neither
whole run, and no `since 2.0.1` line). All eight record Aha's resolved rate as 0 instead of 0.05. In the four boards
with the Bond and no early end, Aha strikes less often and the amounts after that differ: `elation-bond3-aha1` (3 →
2 of THEIR 23 hits), `elation-bond5-aha2` (6 → 5 of 24), `elation-silver-wolf-mmr` (2 → 1 of 8) and
`elation-malevolent-smirk` (11 → 5 of 26, one event fewer). No result, end time or kill count changed. The other
three findings moved no record: no golden fight has a DoT under a card, a leftover of 1 or less, or an Elation hit
at 0%.

Clear rates, measured again the same way: smart 34 of 40 with the same six seeds lost (`s3`, `s14`, `s17`, `s19`,
`s34`, `s39`), passive 0 of 40. Unchanged.

### Second review of task 7 (Codex), fixed after `21c7c92`

Three findings, all accepted. The two blocking ones are the reviewer's fights, written as tests that fail on
`21c7c92`.

| Finding | Before | Now |
| --- | --- | --- |
| A held hit set 10% again (`engine.ts`, `strike`: `Math.max(hpAfter, e.max * 0.1)` for every held hit). | A 1,000 HP enemy held at 100 was taken to 40 by another attack; the next tick of the held attack's DoT dealt 0 and raised it to 100, a second healing of 60, and a 50 DMG attack that should have won left 50. | Only the hit that triggers the card sets 10% (and can raise). A later hit of the held attack is limited to `min(HP before it, 10%)`: it takes nothing from an enemy already under 10% and gives nothing back. ASSUMED reading of "won't drop below this value", listed in the classification document. |
| A hit cut to 1 DMG carried no overkill (`engine.ts`, `attack`: `!a.shut && !a.stalled` on the carry). The condition came from 2.0.1, where a carry went through the modifiers again. | Two enemies with 0.5 HP each: the cut hit defeated one, the other 0.5 was dropped and the fight was lost. | The condition is gone. The leftover of the cut hit is carried `raw` like any other, so the attack as a whole is worth the cut hit and no more. A cut hit still applies no DoT (unchanged). |
| "A flat fight rolls nothing" (`engine.ts` header, classification document) said more than the code does. | | Both now say what a flat fight turns off (Lucky Strike rolls, the spread of hits and of Action Value) and what it still draws (a random hit's target, an enemy's target, It's A Trap, Overheat Protection, Elation's Let There Be Laughter and ore). No behaviour changed. |

Tests:

- New, `cw-fight-damage.test.ts`: "only the hit that triggers the card sets HP to 10%: a held tick gives nothing
  back after another attack" (Poison's 995 triggers the card, Chip's 60 takes the enemy to 40, the tick deals 0
  and there is no `heal` event, Finisher's attack wins; without Finisher the second tick leaves 40 too) and "a hit
  a Shutdown or Stalled on Repeat cut to 1 DMG carries what is left of that 1 DMG" (both Shutdowns, Stalled on
  Repeat after seven enemy actions, 0.4 + 0.4 + 0.2 = 1, and 0.6 under Rusting Treasury).
- Corrected, not loosened: the seeded sweep's floor assertion required "10% or more after every held hit", which
  is exactly what the re-healing produced. It now requires 10% after the triggering hit, and after a later held hit
  `min(HP before, 10%)` at least and never more HP than before; an enemy `heal` must follow the hit that triggered
  a card. A fourth squad makes the sweep meet the case (480 fights). On `21c7c92` it fails with "e0 was raised to
  60 by a later hit of attack 8".

Three tests fail on `21c7c92` with `engine.ts` swapped back (the two new ones and the sweep), the other 21 pass.

Golden records: none moved (the comparison passes against the committed file, not rewritten). No recorded fight
has a held enemy taken under 10% by another attack before a held hit, or a cut hit with something left over.

Clear rates, measured again the same way (throwaway test, golden build first): smart 34 of 40 with the same six
seeds lost (`s3`, `s14`, `s17`, `s19`, `s34`, `s39`, all on the Third Plane), passive 0 of 40. Unchanged.

### Verification

Typecheck and lint pass. Vitest: 501 tests in 32 files pass, the golden comparison included (the file was rewritten
for this task and once more for its first review, with `CW_GOLDEN_UPDATE=1`; the second review did not move it).
The clear-rate assertion in `currencywars-run.test.ts` passes as it was. End-to-end tests could not run (no build,
no desktop server, no Playwright browser), as before.

## Task 8. Repeatable reference measurements (defect 13)

### Damage review

Reviewed the merged task 7 code at `8c803d8` before changing the measurement. Line numbers below refer to that
revision. The regressions are in `cw-fight-damage.test.ts`.

| Code | Finding and coverage |
| --- | --- |
| `engine.ts:566-605` | Linked targets survive a killing main hit in waves of two and three. A defeated neighbour is skipped. Controlled random picks still follow the living on each hit. No defect found. |
| `fight/squad.ts:210`, `engine.ts:268,437-444`, `elation.ts:363-365` | The base rate enters once. Rolls on either side of 5% and 25%, Lost Luck, forced results, flat fights and the Bond helper at 18% pass. No defect found. |
| `engine.ts:451-487,783` | **Fixed here.** Execute can trigger the card when HP is still above 10%. At 1,000 HP an 890 hit left 110 before a 12% Execute. The card treated 100 as a minimum even on activation. It left 110 and the next 105 hit lost the fight with 5 HP remaining. Now the card sets 100, the events and totals read 900 and 100, and the second attack wins. Only later hits of the held id use a floor. The interleaved DoT test still prevents a second heal. |
| `engine.ts:447,477,523-542` | Under Lead by Example, Lucky Strike and Ultimate Instant, 3,750 damage lands as 500, 600, 700 and 1,950. The carry uses no modifier twice. Added coverage for the author's open question about Shutdown against a broken target. Its 1 becomes 1.1 once, with 0.5 applied and 0.6 carried. No change to the carry. |

The new Execute fight and the stricter 480-fight sweep both failed before the fix. The sweep now checks exact HP
at activation as well as protection against later damage and repeat healing. No existing expectation was relaxed.

### What was cached

At `engine.ts:863-887` the unbounded map rounded three inputs only for the key. Whichever measurement ran first
supplied both answers. These are independent measurements, rounded here for display.

| Profile and countdown | Inputs sharing one old key | Factors in input order |
| --- | --- | --- |
| Counter ×1, 300 AV | Enemy SPD 96 and 104 | 2.529148 and 3.818182 |
| Ultimate cost 100, 300 AV | SPD bonus −0.001 and +0.001 | 2.330935 and 1.628959 |
| Same Ultimate, 110 AV | Extra Energy 49.99 and 50.01 | 0.821918 and 3.200000 |

`fight/kitSize.ts` applies defaults once and serializes the profile and the exact reference inputs, including
countdown and boss flag. It takes the simulator as an argument and imports only types from the engine.
`engine.ts` binds the shared instance and keeps the existing `profileFactor` export for assembly, profiles and
tests. Its `resetKitSizeCache` and `kitSizeCacheSize` expose test controls. The oldest insertion leaves before a
miss would exceed 1,024 entries. This ASSUMED capacity covers about 100 characters × two positions × four stars
with space for board variations. Reads leave the order alone.

The actual reference always had **one** wave of three enemies or a single boss, despite the old comment about
two waves. The same three plain allies, private target sequence, flat mode, growth, divisor and ASSUMED
Strength conversion remain in place. Stage 3 can revisit the measurement.

**Pack caches.** At `profiles.ts:24,93` both `TYP_MOVES` and `TYPICAL` used the page dictionary as the key
even though both iterate the roster. Two packs sharing pages got whichever roster ran first. With the fixture
pages, Kafka alone gives a third-star turn multiplier of 16 and typical growth of 9.1 for the missing test unit.
Welt alone gives 1.8 and 3.411223. Both WeakMaps now use the pack snapshot. The medians still sort numerically
and fall out of the cache with their pack. The regression checks both orders against independent packs.

`cw-fight-kitsize.test.ts` covers the collisions, normalized defaults and reference shape, FIFO hits and eviction,
the size bound through a second full turnover, reset and the shared-page packs. It rebuilds the real
`main-combat-p1-elite` and `main-affix-lead-by-example` boards and compares the complete seeded `FightOut`
and Feixiao's hit with independent cold measurements, in both orders and at capacity. The original three
measurement tests failed before the change. A separate reverse replay of all 48 scenarios after resetting the
factor cache matched every forward record.

### Golden records and clear rates

Nine scenarios moved. I traced the old keys in baseline order. At the 300 AV reference, `main-combat-p1`
supplied Feixiao's factor and `main-combat-p1-elite` supplied Luocha's at enemy SPD 95.95. The nine boards at
100.7 reused them. Feixiao's factor now goes from 2.34570 to 2.55849 and Luocha's from 0.82192 to 0.87736.
Emulating the old rounded keys in memory reproduced all previous scenario, engine and run records.

- `main-encounter-easy`, `main-encounter-hard`, `main-affix-showdown-encounter`, `main-affix-brawl-combat`,
  `main-affix-jail`, `main-lucky-items`, `main-affix-lost-luck` and `main-affix-lead-by-example` have smaller
  hits for Feixiao (1,365.45 to 1,251.89) and Luocha (2,204.31 to 2,065.02). Lead by Example wins at 182.04 AV
  instead of 99.71. The other seven wins end at the same times.
- `main-affix-time-assassin` changes Feixiao alone (639.47 to 586.28). It still loses at 271 AV, clearing
  27.37% instead of 27.53%. No scenario changed outcome, kill count or settlement.

A0-1 in baseline order after the golden build stayed at **34/40 smart (85%) and 0/40 passive**, unchanged from
task 7. Smart losses were s3, s14, s17, s19, s34 and s39. The 2.0.1 baseline was 37/40 smart and 0/40 passive.
The existing assertion and difficulty settings are unchanged.

### Timing and verification

Timed one `fightOdds(state, SP)` call at a time outside the simulator on Windows, Node v26.13.1, after loading
the TypeScript modules. Used the level 10 Combat board `main-summons-dot-quintet` with Welt, Pearl, Natasha
and Luocha added off-field at two stars without gear (uids 7 to 10). Each call includes team power and the
default 30 replays. Each version ran in a fresh process, followed its first call with five warmups and timed
31 more calls.

| Time per call | Task 7 | Task 8 |
| --- | --- | --- |
| First | 36.03 ms | 38.18 ms |
| Warm median | 2.27 ms | 2.60 ms |
| Warm range | 2.06–4.18 ms | 2.08–4.61 ms |

The first call took 2.15 ms longer and the warm median rose by 0.33 ms (about 15%) in this sample. The ranges
overlap. Every call returned win and cleared 1, falls 0 and end 47.71642131935201. No precision or balance
changes were made for speed. The coordinator passed typecheck, lint and all 508 tests in 33 files, including
the golden comparison. Desktop end-to-end tests were outside that command and were not run.

## Task 9. Settle played battles and restore saved runs

### What settles the fight

`fight/settlement.ts` reads the units, effects, limit and events through the first end event.
It ignores stored outcome and aggregate fields. Defeats determine the outcome. Progress uses
starting enemy HP, damage and healing across all waves. The same pass counts falls, charged
penalties, damage by ally, direct Squad HP damage, Ultimate casts and Weakness Breaks.
`fight/clock.ts` supplies the remaining AV. Elation and Express summaries use the same events.

Two facts needed to be recorded to make that possible. The viewer used rounded enemy Max HP
and assumed enemies started at full HP even with Emergency Hemostasis. The engine now records
exact Max HP and any different starting HP. Squad Life Assassin previously wrote the amount
only in prose. Its squadDamage event now names the actor, attack, effect and HP reduction.

`battle()` combines the played result with the run at the start of settlement and the seeded
reward draws. The report keeps the raw fight alongside any Reward or Woof Woof Dan override.
It labels chance and Strength as estimates. The 5% to 95% loss band still sizes the HP charge.
The report shows the actual progress and the amount of HP available to lose.

Payments record each source's change in gold, applied XP, HP, Trailblaze Power, inventory,
equipment and character copies. XP includes progress spent crossing levels. A level-up grant
has its own source. Inventory reflects conversions, boxes consumed and gear returned on merges.
The four ordinary income fields remain available to old readers. The new breakdown includes
the other awards and post-fight triggers. Aha ore, kill ore and Fuel name their event sequence
numbers. One collision earns Fuel once regardless of its target count. Light Rail reports
the stacks granted. Hidden MMR, Aha Instants and Elation damage share come from playback.

Surplus Value, Cost Control and Victory Commendation use the final AV after penalties.
Cleared With No DMG Taken still checks for zero falls. Victory Commendation lists 40% Squad
HP in `advantage.ts`. A test with 150 Max HP reproduced the flat 40 HP award. It now grants
60 when enough HP is missing, and logs only what fit. Using current Max HP as the basis and
100 AV for the remaining cycle are ASSUMED. The latter is unchanged.

### Save compatibility and tests

`savedRun.ts` checks unknown IndexedDB data with Zod before RunSim mounts a run or pays
completion orbs. It checks the phase, node, required offers, board, nested feature state
and any report and timeline. A restored result advances directly. A damaged save is
cleared and explained in setup without creating an end-of-run state. A storage read
failure is reported separately. Old Elation and Express estimates still render.

- `cw-settlement.test.ts` uses hand-built lists with stale totals, waived penalties, a
  penalty larger than the time remaining, entries after the end and a multi-target
  collision. Independent checks across 48 boards compare played events with reports and
  reconstruct economy changes. Further cases cover all three AV awards, knockdowns, kill
  ore, triggers, level-up grants, a capped XP award, Reward, Encounter and Woof Woof Dan.
- `cw-saved-run.test.tsx` uses jsdom, fake IndexedDB and the actual components. It plays
  from the frozen preparation save, advances the frozen result, opens the legacy viewer
  and starts fresh after the unusable save. It also checks malformed nested records,
  a current run before and after every battle and completion orbs across reloads.
- Separately, I decoded each of the 48 baseline reports with its timeline in the frozen
  result save and all 48 current post-battle states. All passed. No frozen input changed.

### Golden comparisons with task 8

Re-recorded with `CW_GOLDEN_UPDATE=1` and compared to `1319ef8`. All 48 scenario
outcomes and economy balances stayed the same. All 48 fights now retain exact enemy Max HP.
All reports gained combat facts, the estimates flag and payments. Every board was at
level 10, so applied XP is 0 where the old report said 2.

| Record | Reason for the other changes |
| --- | --- |
| `main-affix-time-assassin`, `engine-assassins-no-penalty` | Squad Life Assassin gained a typed event and attack identity, shifting later attack IDs. No other engine case moved. |
| `main-revive35-falls`, `elation-bond3-aha1` | Reported progress went from 5% to about 1.39% and from 95% to about 95.19% respectively. The HP calculation kept its bands. |
| `main-boss-p3-rewards` | Cost Control took HP from 55 to 63. Victory Commendation's log now says +37 to reach 100. This was the only change in a scenario's post-battle state outside the report. |
| `run-s3-smart`, `run-full47` | All 15 and 11 fight hashes changed with enemy precision, and both final state hashes include the new reports. Smart battle 13 (zero-based) shows about 98% cleared instead of 95%. The terminal losses report 12 and 2 HP lost respectively, previously 19 and 18. Both runs ended as before. |

The in-memory golden rebuild matched. With the golden build first and the same A0-1 seeds,
smart cleared 34/40 (85%), unchanged from tasks 7 and 8 and down from 37/40 (92.5%) in
2.0.1. Losses were `s3`, `s14`, `s17`, `s19`, `s34` and `s39`. Passive stayed at
0/40. No retuning or changes to existing assertions. The coordinator check passed
typecheck, lint and 524 tests in 35 files. Desktop end-to-end tests were outside that
command and were not run.

## Golden records moved on purpose

Later tasks: one line per rewrite of `golden-fights.json`: the task, which records moved (family or names), and why.

| Task | Records | Why |
| --- | --- | --- |
| 1 | all | first recording, from 2.0.1 |
| 3 | 48 boards and `run-s3-smart` | Resolved inputs, temporary stars, eligibility, offensive Strength and Store stats. See the comparisons above. |
| 3 review | 48 boards | Recorded permanent and combat stars, eligibility, Strength and sources, offence, defence and reference SPD directly, including the copy. Removing the added fields reproduced the previous golden records exactly. |
| 4 | all (new fields); results of `engine-penalty-past-limit`, `main-revive35-falls` and the four `main-affix-showdown-*` / `main-affix-brawl-*` | Events carry `seq`, `effect` and `attack`; fights carry `penalties`, `avLeft` and `effects`. The two fights ended by a penalty now end at that blow instead of at `limit − penalty` (defect 4). Countdown affixes no longer change enemy HP or kit size (defect 14). Ten more records have the same events reordered or retimed by the removed offsets. See the comparisons above. |
| 4 review | `main-lucky-items`, `main-natural-3star` | Nothing is played after the last kill: `main-lucky-items` loses the heal that followed its win (26 → 25 events). A turn move with no enemy left in the wave is not used, so it opens no attack id: `main-natural-3star` has the same events with attack ids one lower from event 19. Results, reports and both run digests are unchanged. |
| 4 second review | `main-natural-3star`, `run-s3-smart` | A turn move that is not used is not counted. In `main-natural-3star` Welt's Ultimate clears wave 1 at 276.7 and his turn move has no target; it used to give Feixiao's "every 3 ally attacks" Follow-Up ATK its third count, which was spent on the empty wave. The third attack is now Natasha's at 299.4 and the Follow-Up ATK lands (465.5 on the fifth enemy): 25 → 26 events, cleared 80.5% → 83.1%, still lost, settled the same. `run-s3-smart`: the fight hashes of its three Boss fights (battles 6, 11 and 17, counted from 0) moved, and the final state hash with them, because Ultimate Instant is now read at a note; the run keeps hashes, not events, so the moved line was not read directly. Every other field of those battles and of the other 15 is identical (end, cleared, gold, HP). Checked by recording again without the note change: those hashes were the committed ones. No other scenario, no engine case and nothing in `run-full47` moved. |
| 5 | all scenarios (fields); the 8 `elation-*` boards, `run-s3-smart`, `engine-scripted-helpers` → `engine-elation-helpers` | `input.scripted` and `input.notes` are gone and the Strength record holds the preparation record instead of the forecast; main and Express fights, reports and results are identical. Elation is played in the fight: Instants, Punchline, Hidden MMR and ore are the fight's own, there is one Aha, Repellency is no longer ×1.09 on every hit, and Malevolent Smirk takes Punchline. See "Golden comparisons with task 4" under Task 5. |
| 6 | all scenario Strength records, seven Express fights, both Quintet boards, `main-belobog-robot`, `main-boss-p3-rewards`, `engine-elation-helpers` | Played helper actions and stacks, Fuel from collisions, no minimum elapsed AV on entry wins. See task 6. |
| 7 | all 48 scenario inputs; 43 scenario fights, 6 engine fights, both runs | The base 5% Lucky Strike Rate is in every character's resolved rate, so each ordinary hit draws one more random number (defect 8). Linked targets are fixed before a move's damage (defect 6), Get Out of Jail Free Card lasts the whole attack and its rise to 10% is recorded (defect 9), and overkill carries the real leftover once, without a roll (defect 10). See "Golden comparisons with task 6" under Task 7. |
| 7 review | the 8 `elation-*` boards | The Bond's Aha is a helper without a character sheet: resolved Lucky Strike Rate 0 instead of 0.05 in all eight inputs, and in four fights Aha strikes less often (THEIR hits roll the Bond's rate alone). No result moved. See "Review of task 7" under Task 7. |
| 8 | Nine main boards listed under task 8 | Feixiao and Luocha now use enemy SPD 100.7 for their reference instead of reusing 95.95. Only Feixiao changed on Time Assassin. All outcomes stayed the same. |
| 9 | All 48 scenarios, `engine-assassins-no-penalty`, both whole runs | Exact enemy HP, Squad Life Assassin amounts, event-derived combat facts, actual payments, capped losses and corrected progress. The Victory Commendation log shows the healing received. Outcomes stayed the same. |
