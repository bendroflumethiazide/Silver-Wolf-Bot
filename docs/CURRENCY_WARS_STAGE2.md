# Currency Wars 3.0, stage 2: characters, rules and data on the new battle core

Stage 1 is described in `CURRENCY_WARS_STAGE1.md`. This document is written task by task; each task adds its own
section below. Line numbers in the stage brief are from commit `2a8a40e`.

Words used as in `CURRENCY_WARS_MISSING_AND_ASSUMED.txt`: **VERIFIED** is the HSR Wiki, **ASSUMED** is a reading or a
number the simulator chose (or a source that is not the wiki), **NOT PLAYED** is an effect no fight plays.

## Task 1: the countdown (defect 10)

Done by Claude on stage 1's merge (`794b0a9`). Nothing but the countdown was changed, and nothing was retuned.

### Measured results

Two measurements with the same code and the same seeds: **before**, on stage 1 as merged, and **after**, with the
countdown change alone. Both are frozen in `src/lib/__tests__/fixtures/cw/clear-rates-stage2-countdown.json`
(SHA-256 of its content `4d6e75f35d9665628214b1f9a471a58f61adf579c47c585514f316f27ae66d76`).

**Clear rate, seeds `s0` to `s39` at A0-1 (the small test pack `PACK`).**

| Policy | Before (countdown × 2) | After (the wiki's countdown) |
| --- | --- | --- |
| smart (buys) | **34 of 40** (85%) | **12 of 40** (30%) |
| passive | 0 of 40 | 0 of 40 |

- Smart, before: lost `s3`, `s14`, `s17`, `s19`, `s34`, `s39`, at P3-4 (2), P3-5 (3) and P3-7 (1).
- Smart, after: 22 more seeds lost and none gained. All 28 losses are on the Third Plane: P3-1 (5), P3-2 (4),
  P3-4 (8), P3-5 (8), P3-7 (3). The 12 that still clear are `s2`, `s5`, `s10`, `s11`, `s22`, `s25`, `s27`, `s28`,
  `s29`, `s31`, `s32`, `s36`.
- Passive, before: ended at P2-4 (8), P2-5 (28), P2-6 (2) and P3-4 (2). After: P2-4 (37), P2-5 (1), P3-4 (2).
- The "before" cohorts are equal, seed for seed, to `clear-rates-stage1.json` as stage 1 committed it, and the
  "after" cohorts to that file as re-recorded here. This was checked when this section was written.

**Assembled enemy HP.** 35 fixed boards: one squad (Kafka 1★, Feixiao 2★, Welt 2★ on the field; Natasha 2★ and
Luocha 1★ off it), level 10, no affix, Strategy or item, opponent Strifront Legion, on the scenario pack `SP`. Every
Strategy, Combat, Encounter and Boss node of every plane at A0-1 and at A2-1 (below A2 an Encounter node is played
as a Combat node; at A2-1 both the easy and the hard fight), and one Reward node as a control. HP is the sum over the
enemies `buildFight()` assembles.

| Board | Node kind | Countdown before | after | Enemies | Enemy HP before | after | Ratio |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| A0-1 P1-2 | Reward | none | none | 4 | 1,319 | 1,319 | 1.00 |
| A0-1 P1-3 | Strategy | 300 | 150 | 5 | 16,007 | 8,003 | 0.50 |
| A0-1 P1-4 | Combat | 300 | 150 | 5 | 18,173 | 9,087 | 0.50 |
| A0-1 P1-6 | Combat (last of the plane) | 300 | 150 | 6 | 27,015 | 13,507 | 0.50 |
| A0-1 P1-7 | Combat | 300 | 150 | 5 | 27,224 | 13,612 | 0.50 |
| A0-1 P1-9 | Boss | 360 | 180 | 1 | 52,553 | 26,277 | 0.50 |
| A0-1 P2-1 | Combat | 250 | 125 | 5 | 31,191 | 15,596 | 0.50 |
| A0-1 P2-2 | Strategy | 250 | 125 | 5 | 36,049 | 18,025 | 0.50 |
| A0-1 P2-4 | Combat (last of the plane) | 250 | 125 | 6 | 45,307 | 22,653 | 0.50 |
| A0-1 P2-5 | Combat | 250 | 125 | 5 | 43,878 | 21,939 | 0.50 |
| A0-1 P2-7 | Boss | 300 | 150 | 1 | 78,200 | 39,100 | 0.50 |
| A0-1 P3-1 | Combat | 200 | 100 | 5 | 42,962 | 21,481 | 0.50 |
| A0-1 P3-2 | Strategy | 200 | 100 | 5 | 44,685 | 22,342 | 0.50 |
| A0-1 P3-4 | Combat (last of the plane) | 200 | 100 | 6 | 56,142 | 28,071 | 0.50 |
| A0-1 P3-5 | Combat | 200 | 100 | 5 | 52,968 | 26,484 | 0.50 |
| A0-1 P3-7 | Boss | 300 | 150 | 1 | 107,872 | 53,936 | 0.50 |
| A2-1 P1-2 | Reward | none | none | 4 | 1,541 | 1,541 | 1.00 |
| A2-1 P1-3 | Strategy | 300 | 150 | 5 | 18,692 | 9,346 | 0.50 |
| A2-1 P1-4 | Combat | 300 | 150 | 5 | 21,222 | 10,611 | 0.50 |
| A2-1 P1-6 | Combat (last of the plane) | 300 | 150 | 6 | 31,547 | 15,773 | 0.50 |
| A2-1 P1-7 easy | Encounter | 300 | 150 | 5 | 28,611 | 14,306 | 0.50 |
| A2-1 P1-7 hard | Encounter | 300 | 150 | 5 | 41,328 | 20,664 | 0.50 |
| A2-1 P1-9 | Boss | 360 | 180 | 1 | 61,369 | 30,685 | 0.50 |
| A2-1 P2-1 | Combat | 250 | 125 | 5 | 36,782 | 18,391 | 0.50 |
| A2-1 P2-2 | Strategy | 250 | 125 | 5 | 42,511 | 21,256 | 0.50 |
| A2-1 P2-4 | Combat (last of the plane) | 250 | 125 | 6 | 53,429 | 26,714 | 0.50 |
| A2-1 P2-5 easy | Encounter | 250 | 125 | 5 | 46,569 | 23,285 | 0.50 |
| A2-1 P2-5 hard | Encounter | 250 | 125 | 5 | 67,266 | 33,633 | 0.50 |
| A2-1 P2-7 | Boss | 300 | 150 | 1 | 92,219 | 46,109 | 0.50 |
| A2-1 P3-1 | Combat | 200 | 100 | 5 | 51,315 | 25,658 | 0.50 |
| A2-1 P3-2 | Strategy | 200 | 100 | 5 | 53,373 | 26,687 | 0.50 |
| A2-1 P3-4 | Combat (last of the plane) | 200 | 100 | 6 | 67,058 | 33,529 | 0.50 |
| A2-1 P3-5 easy | Encounter | 200 | 100 | 5 | 56,940 | 28,470 | 0.50 |
| A2-1 P3-5 hard | Encounter | 200 | 100 | 5 | 82,246 | 41,123 | 0.50 |
| A2-1 P3-7 | Boss | 300 | 150 | 1 | 128,846 | 64,423 | 0.50 |

Every node with a countdown has exactly half the HP it had (the test asks for 0.5 to 12 decimal places on each
board; the sum over the 33 boards went from 1,661,550 to 830,775). The Reward node has no countdown and did not
move. The node's strength (`enemyPower`, the difficulty curve) is the same number before and after on all 35 boards.
A test asserts all of this from the frozen file.

**Why the clear rate fell although HP halved with the time.** These are observations from the recorded fights, not
a full analysis; stage 3 owns the answer.

- Turns are whole. A character at base SPD takes its first turn at 100 Action Value. In a First Plane Combat node it
  took 3 turns in 300 and now takes 1 in 150: the squad of `main-combat-p1` had 9 turns and 2 Ultimates, and now has
  3 turns and no Ultimate, against half the HP. It cleared 64.2% before and 33.4% now.
- Energy starts at half the Ultimate's cost, so Ultimates came late in the old countdown. In the 47 scenario fights
  with a countdown there were 28 Ultimates before and there is none now. The three generic Energy values are
  ASSUMED (defect 8); they were chosen on the doubled clock.
- A Boss fight enters Ultimate Instant when less than 100 Action Value is left. That used to be the last 100 of 300
  or 360. It is now everything after 80 (First Plane) or 50 (Second and Third Plane) has passed, which is before a
  base-SPD character's first turn. Boss boards got easier (`main-boss-p1` won at 287.8 of 360, now at 98.6 of 180),
  Combat boards harder.
- A fight on the Third Plane (100) ends at the very moment a base-SPD character's first turn is due. That turn is
  still played (stage 1's ASSUMED rule that an action due exactly when the countdown reaches zero happens).
- Per-kit sizes moved with the reference fight (see "What reads the countdown" below).

### What changed

- `RULES.cycles` is gone, and `countdown()` in `fight/opposition.ts` lost its `cycles` argument. The wiki's table
  (`RULES.actionValue`: 150/180, 125/150, 100/150) is the whole countdown.
- Showdown Impending and Satisfying Brawl are applied where they were, once, to the whole countdown. Before, the
  doubling happened first and the affix was added once after it, so nothing had to be divided.
- Enemy HP is sized by the same line as before, `strength × (countdown.base ÷ 100) × hpScale × dmgScale …`
  (`fight/opposition.ts`). Only `base` is smaller.
- `fight/clock.ts` has `CYCLE_AV` (100), `cycleMark(remaining)` and `cycleText(limit)`. The preparation line
  (`RunSim.tsx`) and the battle viewer (`BattleView.tsx`) both read them. Above 100 left: cycle 1 and the excess.
  Otherwise: cycle 0 and what is left. No countdown: no marker.
- The viewer used to show `Cycle floor(elapsed ÷ 100) + 1`, from elapsed time alone. It now reads
  `avLeftAt(timeline, t)`, which is the limit less elapsed time less penalties, so a penalty moves the marker with no
  time gone by. Elapsed time and penalties are still two separate numbers in the clock and in the record.
- The guide's text (`CurrencyWarsGuide.tsx`) says what the table's number means and no longer says "two cycles".
- The interface is still the app's own: one line of text under the turn order.
- `timeline.ts` needed no change: `avLeftAt()` already gave the Action Value left.

### Evidence and labels

| Fact | Source | Label |
| --- | --- | --- |
| Action Value per node: 150/180, 125/150, 100/150 | HSR Wiki | VERIFIED (unchanged) |
| The table's number is the whole countdown; the last 100 are the final cycle, the rest the first | A recording of real 4.7 fights, `youtube.com/watch?v=g2SUML849uw`, published 17 November 2026. The marker in the action order shows the cycles left and the Action Value left in this cycle. Plane 1 Boss (180) starts at 1 and 80, at 14:07. Plane 1 Encounter (150) starts at 1 and 50, at 10:15. Plane 2 Encounter (125) starts at 1 and 25, at 25:49. In the Plane 1 Boss fight the marker goes from 1 and 5 at 16:12 to 0 and 96 at 16:38 | ASSUMED (a recording, not the wiki). The timestamps are as supplied in the stage brief; this task did not re-watch the recording |
| Plane 2 and Plane 3 Boss fights (150) follow the same rule | Not readable in the recording | ASSUMED |
| A countdown that starts at 100 or less (Plane 3 nodes; 70 under Satisfying Brawl) is in cycle 0 from the start | Not covered by the recording | ASSUMED |
| More than 200 left reads cycle 1 with an excess above 100 | Not covered. Only a fight saved before stage 2 can show it; nothing the table and the affixes give is above 200 | ASSUMED |
| The countdown is never shorter than 50 after affixes | 2.0.1's own floor, kept. The shortest real one is 100 − 30 = 70 | ASSUMED |
| 150 when a plane has no row in the table | 2.0.1's own fallback, kept. Every plane has a row | ASSUMED |
| Each affix changes the whole countdown once (Boss −30, Encounter +20; Combat −30, Boss +20) | Amounts from the wiki; "once, not per cycle" from the stage brief | amounts VERIFIED, unchanged |

The same text is in the code at `RULES.actionValue` (`run.ts`) and `cycleMark()` (`fight/clock.ts`).

`CURRENCY_WARS_MISSING_AND_ASSUMED.txt`, section 4, still has the old entry ("the simulator reads that as the
node's Action Value × 2 cycles"). That file is rebuilt by the document generator (Codex's task), whose generated
block already carries the new reading and says the archived entry is superseded. It was left alone here so the two
tasks do not edit the same file.

### Coefficients left unchanged

`git diff 794b0a9 -- src/lib/currencywars` touches three files: `run.ts` (the comment and the removed `cycles`),
`fight/opposition.ts` (the argument) and `fight/clock.ts` (the new helper). So every number below is as stage 1 left
it.

- The Action Value table, the affix amounts (−30, +20), the floor of 50 and the fallback of 150.
- Enemy sizing: `ENEMY_ASSUMED.hpScale` 1.08, `ENEMY_ASSUMED.openCountdown` 100 (Reward nodes),
  `ENGINE_ASSUMED.dmgScale` 10, and every other entry of `ENEMY_ASSUMED` and `ENGINE_ASSUMED`.
- `profiles.ts` `REF = { limit: 300, spd: 0, boss: true }`, the reference fight behind the kit Strength shown on
  character sheets. It is still 300, which no real countdown now reaches. Stage 3 decides.
- `kitSize.ts`: 200 when a reference has no countdown.
- Penalties: revive 15 (35 from A3), Caught in Recollection 5 per summon, Time Assassin 7.
- Squad HP lost for an uncleared node (`RULES.hpLoss`), the difficulty curve, store odds, gold and XP.
- "One cycle" for Ultimate Instant (`engine.ts`, fewer than 100 left) and for Victory Commendation (`run.ts`, 100 or
  more left) is still the literal 100 in both places, the same value as `CYCLE_AV`.
- The viewer's 12 Action Value per second.

### What reads the countdown, and so moved without being edited

These read the node's countdown and now get half of what they got. None was retuned.

- **The kit's reference fight** (`fight/assemble.ts`, `profileFactor` over `countdown.base`). A kit is measured
  against a plain kit over the node's own countdown, and its ordinary hit is sized so that the kit as a whole is
  worth the character's Strength. Over half the time a kit with an Ultimate or a Follow-Up ATK does less of its
  damage, so its ordinary hit is larger: on the scenario boards Feixiao's is ×1.52 at a First Plane Combat node,
  ×1.66 at an A2 Combat or Encounter node, ×1.77 on the Second Plane and ×1.48 at a Boss; Luocha's is ×1.07 or
  ×0.92. The Belobog Robot's hit follows the squad's (×1.07).
- Bond effects, the Elation preparation estimate and the Robot that are sized from the countdown (`fight/squad.ts`,
  `av`), and Faster, Luckier's average over the countdown (`rules.ts`).
- Strategies that pay per Action Value left (Surplus Value per 30, Cost Control per 10): there is half as much left
  to be paid for.
- Victory Commendation needs 100 or more left at the final Boss (ASSUMED reading, stage 1). On a countdown of 150
  that is a win in the first 50 Action Value.

### Tests

New, in `cw-countdown.test.ts` (12 tests). Each fails on stage 1's code: the table tests on the doubled numbers, the
rest because there was no marker.

- Every plane and node kind gets the table's number at A2 and at A0, and the fight is given exactly that. The table
  is written out again in the test.
- Showdown Impending and Satisfying Brawl, each alone and both in either order, at every node of every plane: the
  limit moves by −30, −10, 0 or +20 and enemy HP does not move.
- Enemy HP is proportional to the node's own Action Value and never to the limit.
- The marker: 180, 150, 125 and 100; the boundary (100.5 is cycle 1, 100 is cycle 0); 0 and below; 200 and 70; none
  without a countdown.
- 103 left, one Caught in Recollection summon: 98, cycle 0, at time 0. Elapsed 98 and penalty 5 stay separate.
- 6 left, a Time Assassin's 7: 0 left, one `end` event, the second Assassin due at the same moment and the ally due
  a moment later do not act, and the settlement reads the same numbers. Events appended after the end do not change
  the settlement.
- Exhaustion at the same moment: exactly 7 left for a 7; time and a penalty together at the last moment; a killing
  blow at the last moment. One end each.
- A whole run charges a fight that ran out once.
- A Reward fight has no countdown, no marker and waives the penalty.
- A fight saved by 2.0.1 keeps its 250 and still reads.

New, in `cw-saved-run.test.tsx` (1 test): the real preparation screen shows "countdown 125 Action Value (cycle 1:
25, then cycle 0: 100)" for the 2.0.1 save, and the real battle viewer shows the marker for 180 at the start and at
the end, for 103 with and without the memosprite charge, for a Reward fight and for the saved 2.0.1 fight.

New, in `cw-stage2-measurements.test.ts` (3 tests and the recorder): the frozen file is unedited, holds both
measurements of the same cohorts and boards, and its HP rows differ only by the countdown.

**Existing tests corrected.** Each encoded the doubled countdown or had lost the fight it needed.

| Test | What it had | What it has now |
| --- | --- | --- |
| `currencywars-run.test.ts`, "Enemy difficulty levels and affixes" (was at 1939-1940) | `RULES.actionValue × RULES.cycles − 30 + 20` | `180 − 30 + 20` and `150 − 30`, and `RULES` has no `cycles` |
| `cw-fight-assembly.test.ts`, "returns the countdown as base, affix delta and limit…" | bases 300 and 360 | bases 150 and 180; the affix amounts are the same |
| `cw-fight-timeline.test.ts`, "countdown affixes change only the clock" | `{ base: 360, affix: −10, limit: 350 }` | `{ base: 180, affix: −10, limit: 170 }` |
| `currencywars-run.test.ts`, "after a won fight, Surplus Value and Cost Control pay for the Action Value the clock shows…" | a Combat node (300) where Welt fell once and the fight was still won | On 150 the same squad does not both fall and win, so the witness was gone. Rebuilt at the First Plane Boss (180) under Boss Enhancement: won, one fall (−35), pays 1 gold and 4 HP where 2.0.1's rule would have paid 2 and 8. The positive case and the comparison with 2.0.1 are both kept |
| `cw-fight-express.test.ts`, the Whistle on `express-forward2-boss` | nine boards at 300 with a cast | At 150 nobody reached an Ultimate, so no Whistle was left to check. Tactical Eyepiece's Energy lets Welt cast. Eighteen boards now: two stars win after three crashes, one star lasts the countdown with five and Light Rail stopped at its cap of four. The count of Whistles is now exact (18), not "more than 0" |
| `cw-fight-express.test.ts`, "a Whistle on a non-caster earns nothing…" | the scenario's own node | On 150 nobody cast, so the refusal refused nothing. Same board at the First Plane Boss with Energy: Welt casts, the wearer does not, nothing is earned |
| `cw-fight-kitsize.test.ts`, the shared-cache check | two boards whose Feixiao measurement differed at 300 | At 150 they measure the same, so the check could not fail. A third board (First Plane Boss) differs and is played in every order, and a Counter kit still tells the two enemy SPDs apart at 150 |
| `cw-report-oracle.test.ts`, whole runs | each run "more than 10" fights | `run-full47`, which buys nothing, now ends after exactly 10 (was 11), and no seed makes that walk longer (31 tried). Each run is now held to its own exact fights in order, written out in the test (node kind, won or lost): `run-s3-smart` 16, `run-full47` 10. A third run, `run-47-buying`, was added so that a 4.7 run of more than 10 fights stays under the oracle: the same walk with the buying policy, seed `oracle-47-11`, 15 fights, both bosses won. "More than 10" is asserted for the longest run on each pack, and the total is exact (41). No run can make up for another |
| `cw-report-oracle.test.ts`, extra seeds | five seeds | None of the five has a fall on the new countdown. A sixth, `oracle-7` (A2-1, passive), has one. All five are kept, and so are all 29 refusal cases |
| `currencywars-run.test.ts`, "a sensible player usually clears A0…", renamed "on the wiki's countdown, untuned, a sensible player clears 12 of 40 A0 runs and a passive one none; the stage 1 cohort cleared more than half…" | live smart clear rate above 0.5, passive below 0.2 | Split in two, neither part looser than before. The original thresholds (above 0.5, below 0.2) are applied unchanged to the cohort they were written for: the stage 1 runs frozen in `clear-rates-stage2-countdown.json` ("before", 34 and 0 of 40, counted from the runs). The live runs are pinned exactly, by seed, in the test itself: `s2 s5 s10 s11 s22 s25 s27 s28 s29 s31 s32 s36` clear (12 of 40) and no passive run does. 12 of 40 does not meet "above 0.5" and this task may not retune, so the title no longer says "usually". **Stage 3 must restore "above 0.5" on live runs when it rebalances.** A later task that moves these runs on purpose corrects the list and gives its reason here |

`cw-settlement.test.ts` needed no change. Its witnesses were checked one by one on the new records and still
qualify: an Elation fight with ore, Instants and Hidden MMR; an Express fight with Fuel and Light Rail; the Squad
Life Assassin; `main-boss-p3-rewards` with 150 left (100 or more); `main-revive35-falls` with 2 falls;
`main-boss-p3` with 51.2 left (under 100, so no Victory Commendation).

### Working records re-recorded

`golden-fights.json` and `clear-rates-stage1.json` were rewritten with `CW_GOLDEN_UPDATE=1`, and the suite was then
run without the flag and compares equal. `baseline-2.0.1.json` and the three files in `saved-runs-2.0.1/` are
untouched (`git diff 794b0a9` lists neither).

**`golden-fights.json`.** The ten engine cases are identical: they give the engine their own limit and never read
the table. `main-reward-p1` is identical. The other 47 scenarios and both whole runs moved, all for one reason: the
countdown is half as long, so enemy HP is half and there are fewer turns. In every one of the 47 the enemy HP total
is exactly half. The table says how that showed in each.

- **A**: won at exactly the same moment as before, compared on the unrounded end time (3).
- **B**: won on both clocks, sooner now (24). In six of them the old win already came inside the new countdown and
  the new one is 0.1 to 1.1 Action Value earlier; those rows show two decimals. In the other eighteen the old win
  came after the new countdown would have ended.
- **C**: won before, not cleared now; the old win came after the new countdown ends (8).
- **D**: not cleared on either clock (12).

The first number in each cell is the countdown. "Turns" are the allies' turns. "Re-measured" names the characters
whose ordinary hit was resized by the kit's reference fight, with the factor.

| Record | Stage 1 | Now | Why |
| --- | --- | --- | --- |
| `main-combat-p1` | 300; lost, 64.2%; 9 turns, 2 Ult | 150; lost, 33.4%; 3 turns | D. Not cleared on either clock. Re-measured: Feixiao ×1.52. |
| `main-strategy-p1` | 300; lost, 76.7%; 9 turns, 2 Ult | 150; lost, 33%; 3 turns | D. Not cleared on either clock. Re-measured: Feixiao ×1.52. |
| `main-combat-p1-elite` | 300; won at 99.78; 5 turns | 150; won at 99.15; 3 turns | B. Won 0.63 Action Value sooner. The old win already came inside the new countdown; with half the enemy HP it comes slightly earlier. Re-measured: Feixiao ×1.52. |
| `main-reward-p1` | no countdown; won at 99.5 | identical | A Reward node has no countdown, so nothing moved. |
| `main-encounter-easy` | 300; won at 191.5; 6 turns | 150; won at 98.8; 4 turns | B. Half the HP is gone sooner. Re-measured: Feixiao ×1.66, Luocha ×1.07. |
| `main-encounter-hard` | 300; won at 199.1; 8 turns | 150; won at 99.1; 3 turns | B. Half the HP is gone sooner. Re-measured: Feixiao ×1.66, Luocha ×1.07. |
| `main-boss-p1` | 360; won at 287.8; 11 turns, 1 Ult | 180; won at 98.6; 2 turns | B. Half the HP is gone sooner. Re-measured: Feixiao ×1.48, Luocha ×0.92. |
| `main-boss-p3` | 300; won at 277.5; 9 turns, 1 Ult | 150; won at 98.8; 3 turns | B. Half the HP is gone sooner. Re-measured: Feixiao ×1.48, Luocha ×0.92. |
| `main-boss-p3-rewards` | 300; won at 0; 0 turns | 150; won at 0; 0 turns | A. Won at exactly the same moment (the unrounded end times are equal). Re-measured: Feixiao ×1.48, Luocha ×0.92. |
| `main-revive35-falls` | 300; lost, 1.4%; 3 turns, 4 falls (−140) | 150; lost, 0%; 0 turns, 2 falls (−70) | D. Not cleared on either clock. Falls 4 → 2: half as long under attack. |
| `main-boss-p3-loss` | 300; lost, 11.4%; 6 turns, 1 Ult, 1 fall (−15) | 150; lost, 10.2%; 3 turns | D. Not cleared on either clock. Falls 1 → 0: half as long under attack. Re-measured: Feixiao ×1.48. |
| `main-star-shifting` | 300; lost, 84.8%; 9 turns, 2 Ult | 150; lost, 44.1%; 3 turns | D. Not cleared on either clock. Re-measured: Feixiao ×1.52. |
| `main-natural-3star` | 300; lost, 83.9%; 9 turns, 2 Ult | 150; lost, 46.1%; 3 turns | D. Not cleared on either clock. Re-measured: Feixiao ×1.52. |
| `main-ftl-4star-page` | 300; lost, 82.9%; 9 turns, 2 Ult | 150; lost, 45.5%; 3 turns | D. Not cleared on either clock. Re-measured: Feixiao ×1.52. |
| `main-ftl-no-4star-page` | 300; won at 199.7; 5 turns | 150; lost, 69.7%; 3 turns | C. The old win came at 199.7, after the new countdown ends. Re-measured: Feixiao ×1.52. |
| `main-wrong-placement` | 300; won at 287.3; 7 turns, 2 Ult | 150; lost, 37.7%; 3 turns | C. The old win came at 287.3, after the new countdown ends. Re-measured: Feixiao ×1.52. |
| `main-store-stats` | 250; won at 177.3; 7 turns | 125; won at 88.5; 4 turns | B. Half the HP is gone sooner. Re-measured: Feixiao ×1.77. |
| `main-summons-dot-quintet` | 250; won at 75; 4 turns | 125; won at 50; 3 turns | B. Half the HP is gone sooner. Re-measured: Feixiao ×1.77. |
| `main-quintet-level2` | 300; won at 299; 12 turns, 1 Ult | 150; lost, 96.4%; 6 turns | C. The old win came at 299, after the new countdown ends. Re-measured: Feixiao ×1.52. |
| `main-twin-dragons` | 250; lost, 79.5%; 8 turns | 125; lost, 92.9%; 4 turns | D. Not cleared on either clock. Re-measured: Feixiao ×1.77. |
| `main-belobog-robot` | 300; won at 133.3; 8 turns | 150; won at 98.6; 4 turns | B. Half the HP is gone sooner. Re-measured: Feixiao ×1.52, Belobog Robot ×1.07. |
| `main-adjacent-kit` | 300; won at 199.6; 5 turns | 150; lost, 84%; 3 turns | C. The old win came at 199.6, after the new countdown ends. |
| `main-overkill` | 300; won at 199.1; 3 turns | 150; won at 99.2; 2 turns | B. Half the HP is gone sooner. Re-measured: Feixiao ×1.52. |
| `main-affix-showdown-boss` | 330; won at 288.4; 11 turns, 2 Ult | 150; won at 98.8; 3 turns | B. Half the HP is gone sooner. Showdown Impending moves the whole countdown once. Re-measured: Feixiao ×1.48, Luocha ×0.92. |
| `main-affix-showdown-encounter` | 320; won at 191.2; 6 turns | 170; won at 99.1; 3 turns | B. Half the HP is gone sooner. Showdown Impending moves the whole countdown once. Re-measured: Feixiao ×1.66, Luocha ×1.07. |
| `main-affix-brawl-combat` | 270; won at 99.57; 4 turns | 120; won at 98.77; 2 turns | B. Won 0.80 Action Value sooner. The old win already came inside the new countdown; with half the enemy HP it comes slightly earlier. Satisfying Brawl moves the whole countdown once. Re-measured: Feixiao ×1.66, Luocha ×1.07. |
| `main-affix-brawl-boss` | 380; won at 288.2; 11 turns, 1 Ult | 200; won at 160.5; 5 turns | B. Half the HP is gone sooner. Satisfying Brawl moves the whole countdown once. Re-measured: Feixiao ×1.48, Luocha ×0.92. |
| `main-affix-jail` | 300; won at 298.7; 12 turns, 2 Ult | 150; lost, 97.2%; 5 turns | C. The old win came at 298.7, after the new countdown ends. Re-measured: Feixiao ×1.66, Luocha ×1.07. |
| `main-lucky-items` | 300; won at 99.94; 5 turns | 150; won at 98.86; 3 turns | B. Won 1.08 Action Value sooner. The old win already came inside the new countdown; with half the enemy HP it comes slightly earlier. Re-measured: Feixiao ×1.66, Luocha ×1.07. |
| `main-affix-lost-luck` | 300; won at 192.1; 6 turns, 1 Ult | 150; won at 99.4; 3 turns | B. Half the HP is gone sooner. Re-measured: Feixiao ×1.66, Luocha ×1.07. |
| `main-affix-lead-by-example` | 300; won at 182; 5 turns | 150; won at 99.1; 3 turns | B. Half the HP is gone sooner. Re-measured: Feixiao ×1.66, Luocha ×1.07. |
| `main-affix-time-assassin` | 300; lost, 27.4%; 6 turns, 1 Ult, 1 fall (−29) | 150; lost, 20.3%; 3 turns (−7) | D. Not cleared on either clock. Falls 1 → 0: half as long under attack. Re-measured: Feixiao ×1.66. |
| `main-ore-on-kill` | 300; won at 98.9; 3 turns | 150; won at 98.9; 3 turns | A. Won at exactly the same moment (the unrounded end times are equal). Re-measured: Feixiao ×1.52. |
| `elation-pearl` | 300; won at 199; 9 turns, 1 Ult | 150; won at 99.4; 5 turns | B. Half the HP is gone sooner. Re-measured: Feixiao ×1.52. |
| `elation-yao-guang` | 250; lost, 60.8%; 15 turns, 1 Ult | 125; lost, 53.3%; 6 turns | D. Not cleared on either clock. Re-measured: Feixiao ×1.77. |
| `elation-bond3-aha1` | 250; lost, 95.2%; 20 turns | 125; lost, 72.7%; 8 turns | D. Not cleared on either clock. Re-measured: Feixiao ×1.77. |
| `elation-bond5-aha2` | 250; won at 178.2; 22 turns | 125; won at 89.2; 10 turns | B. Half the HP is gone sooner. |
| `elation-silver-wolf-mmr` | 250; won at 88.32; 9 turns | 125; won at 88.21; 8 turns | B. Won 0.11 Action Value sooner. The old win already came inside the new countdown; with half the enemy HP it comes slightly earlier. |
| `elation-malevolent-smirk` | 250; won at 178.3; 25 turns | 125; won at 116.8; 14 turns | B. Half the HP is gone sooner. |
| `elation-sparkle-laughter` | 300; lost, 75%; 8 turns, 2 Ult | 150; lost, 50.7%; 3 turns | D. Not cleared on either clock. Re-measured: Feixiao ×1.52. |
| `elation-bond5-boss-early-win` | 360; won at 88.56; 8 turns | 180; won at 88.46; 6 turns | B. Won 0.10 Action Value sooner. The old win already came inside the new countdown; with half the enemy HP it comes slightly earlier. |
| `express-warp` | 300; won at 199.9; 9 turns | 150; lost, 78.1%; 5 turns | C. The old win came at 199.9, after the new countdown ends. |
| `express-forward2-fuel-rail` | 250; won at 198.6; 11 turns | 125; won at 99.2; 5 turns | B. Half the HP is gone sooner. |
| `express-forward2-early-win` | 300; won at 99.58; 5 turns | 150; won at 99.38; 4 turns | B. Won 0.20 Action Value sooner. The old win already came inside the new countdown; with half the enemy HP it comes slightly earlier. |
| `express-forward4-spd` | 200; won at 16.7; 2 turns | 100; won at 16.7; 2 turns | A. Won at exactly the same moment (the unrounded end times are equal). |
| `express-whistle` | 250; won at 199.2; 12 turns | 125; lost, 96.1%; 7 turns | C. The old win came at 199.2, after the new countdown ends. |
| `express-whistle-only` | 300; won at 287; 9 turns, 1 Ult | 150; lost, 84%; 4 turns | C. The old win came at 287, after the new countdown ends. |
| `express-forward2-boss` | 300; won at 199.1; 11 turns | 150; won at 99.1; 4 turns | B. Half the HP is gone sooner. |

| Whole run | Stage 1 | Now | Why |
| --- | --- | --- | --- |
| `run-s3-smart` | 15 fights, 7 won, defeated at P3-4 | 16 fights, 5 won, defeated at P3-5 | The same halved clock in every fight. It now loses P1-3 to P1-7, which it won, wins P3-2 and P3-4, which it lost, and lasts one node longer |
| `run-full47` | 11 fights, 2 won, defeated at P2-5 | 10 fights, 2 won, defeated at P2-4 | The same. Its losses cost Squad HP sooner, so it ends one node earlier |

**`clear-rates-stage1.json`** holds the current measurements of the frozen cohorts and boards.

- Clear rates: as in "Measured results" above (smart 12 of 40, passive 0 of 40). Against 2.0.1 that is 37 → 12.
- `fightOdds` (30 seeds on each of the 48 scenario boards): the win share is the same on 32 boards, lower on 14 and
  higher on 2 (`main-twin-dragons`, `elation-bond5-aha2`). The mean win share went from 0.770 to 0.597.
- `teamLab` (30 seeds, three boards, two ranks, Combat and Boss on each plane): the low board wins nothing and the
  high board everything, before and after. The mid board moved on the later planes: at A0-1, Third Plane Combat
  0.27 → 0.93 and Boss 0.07 → 0.23; at A2-1, Second Plane Combat 0.70 → 1.00 and Boss 0.97 → 0.77, Third Plane
  Combat 0.00 → 0.43.

### The frozen measurement file

`clear-rates-stage2-countdown.json` was recorded once, in two steps, by `cw-stage2-measurements.test.ts`:
`CW_STAGE2_COUNTDOWN_RECORD=before` on stage 1's code, then `=after` on the changed code. The recorder refuses to
write a part the file already has, and refuses everything once the file carries its hash, so setting the variable
now only fails a test. Without the variable the test checks the file's content hash against the value pinned in the
test and checks what the file says. It never compares the file with what the code measures today: later tasks move
fights on purpose, and their numbers go to `clear-rates-stage1.json`.

### Saved runs

- A run saved by 2.0.1 in preparation loads unchanged and its next fight uses the new countdown.
- A fight recorded by 2.0.1 keeps its own limit (250 in the fixture) and is shown as recorded. Its marker reads
  cycle 1 with 150 at the start (ASSUMED, above 200 left). Nothing rewrites it and nothing is paid again.

### Corrections after review

Codex reviewed the first version of this task and asked for four changes. All four were made; no production code
changed except one sentence of the guide, and no record was re-recorded.

- The smart clear-rate test had been loosened to "above passive by 0.2", which 9 of 40 would have passed. It now
  applies the original thresholds to the frozen stage 1 cohort and pins the live result by seed (see the table of
  corrected tests).
- The oracle's whole-run test had been lowered to "at least 10 fights each, 26 in total". It now holds each run to
  its own exact fights, and a longer 4.7 run was added. For that, `fixtures/cw/packs.ts` gained `prepare()` (the
  buying policy, moved out of `autoplay()` unchanged) and `play47(seed, smart)`; `playFull47()` is `play47("full47",
  false)` and plays as before, which the unchanged golden record of `run-full47` confirms.
- The golden comparison called nine wins "at the same moment". On the unrounded end times three are (A) and six are
  0.1 to 1.1 Action Value earlier (B, now 24). The totals and those six rows were corrected.
- The guide said a 180 countdown "ends with 0 cycles left, 100". That is where the final cycle begins; it ends at 0.

### Verification

Run on 18 December 2026 on the finished task.

- The coordinator's command (`tsc --noEmit`, `eslint src`, the whole Vitest suite): passes. 565 tests in 40 files,
  564 passed and 1 skipped. The skipped one is the recorder of the frozen file, which runs only with its variable.
  That count includes the two test files of the coverage record, merged alongside this task; this task alone ended
  on 554 tests in 38 files. Stage 1 ended on 537 tests in 36 files.
- The golden comparison ran in that suite without `CW_GOLDEN_UPDATE`, so both working records replay unflagged.
- The recording guard: with `CW_STAGE2_COUNTDOWN_RECORD=after` set, the recorder fails with "complete and frozen"
  and the file is not written.
- `baseline-2.0.1.json` and `saved-runs-2.0.1/` are byte-identical to stage 1's (`git diff 794b0a9` is empty for
  both).
- End-to-end, as in stage 1 and for the same reasons: `next build` compiled and generated all 31 pages, and its last
  step (copying the standalone desktop server) failed with `EPERM` on symlinks, so the build command itself exits
  with an error, `npm run test:e2e` as written
  cannot run here and no Playwright browser is installed. The same build was served by `next start` on port 3100
  and the tests were run with a temporary, untracked Playwright config pointing at the installed Microsoft Edge:
  all 13 desktop and both mobile tests passed, the Currency Wars ones among them (a played run, the 4.7 run, the
  tools, the phone layout). `local-ai.spec.ts` was **not run** (WebGPU flags; not Currency Wars). The build was
  made before the last test was added to `cw-saved-run.test.tsx`; no production file changed after it.
- **Not run:** the new tests against stage 1's code. `cw-countdown.test.ts` calls `countdown()` without the
  `cycles` argument and imports `cycleMark`, neither of which stage 1 has, so it cannot load there. What stage 1 did
  in each case is said in the tests' comments and in the table of corrected tests above.
- The recording's timestamps were not re-checked; they are the stage brief's.

### Open points this task leaves

- The clear rate. 12 of 40 is the simulator on the game's real countdown with stage 1's balance. Later stage 2
  tasks will move it; stage 3 retunes. The measurements at the end of the stage go in their own section.
- Whether "1 or more Cycles remaining" (Victory Commendation) and "less than one cycle left" (Ultimate Instant) mean
  the marker's cycle number or 100 Action Value. They differ only at exactly 100 left. Both keep stage 1's reading
  (ASSUMED).
- `REF.limit` 300 and the 200 fallback in `kitSize.ts` were chosen when countdowns were 200 to 360 long.
- The second-cycle length of the Plane 2 and 3 Boss fights, and a Third Plane node as a single cycle, are ASSUMED
  until a readable source shows them.

## Task 2: node type and enemy class (defect 3)

Done by Claude on the merge of task 1 (`67efe72`). A node is now described twice, by its type and by the classes of
the enemies fought in it, and every rule reads the one its sentence names. No balance coefficient changed, no working
record changed and nothing was re-recorded.

### What was wrong

Stage 1 had one flag called `boss`. `teamPower` set it for Boss nodes **and** Encounter nodes
(`run.ts:2281` at `67efe72`: `kind === "Boss" || kind === "Encounter"`) and handed it to everything that asked about
the fight. That is the right question for equipment that says "in Encounter and Boss Nodes" and the wrong one for a
rule that names a Boss enemy, because an Encounter is fought as ordinary waves. Three places read the wrong thing:

| Where (at `67efe72`) | Rule | What it read at an Encounter |
| --- | --- | --- |
| `run.ts:1142` `ruleCtx` → `rules.ts:150`, `152`, `194` | Sucker Punch, Precise Demolition, Tactical Eyepiece | a Boss enemy and one wave |
| `squad.ts:251` Bond context → `combat.ts:336` | AoE ATK | a Boss enemy |
| `run.ts:2244` `ahaStats` | Aha's own equipment | always "not an Encounter or Boss node" |

The rest of the fight already asked the right question and was left as it was: `affixStats` (enemy class and
`bossNode` as two arguments), the Assassins, the countdown affixes, Difficulty Modifier, minimum progress, the kit's
reference fight and `FightIn.boss` (all `kind === "Boss"` or the node type), and the engine's per-enemy checks
(`EnemyIn.boss` for phases, Execute and Blazing Vengeance). Those are now pinned by tests so the two meanings cannot
be merged again unnoticed.

### What changed

- **`fight/nodeContext.ts`** (new). `enemyPlan()` says which enemies a node has, as classes and waves, without a
  random number. `nodeContext(kind, plan)` holds the node's type (`kind`, `bossNode`, `encounterNode`, `combatNode`,
  `rewardNode`) beside the enemies (`enemies` per class, `bossEnemy`, `followers`, `waves`). `describeNode()` is the
  two together for a node as the simulator builds it. `encounterOrBossNode(kind)` is the equipment clause.
- **`fight/opposition.ts`**. `buildOpposition` builds exactly the plan: names are drawn in the plan's order, then the
  Time Assassin's roll, as before. The counts that used to be written there (4, 5, 5 + 1, the wave split) are now
  only in `enemyPlan`. It returns the `node` it built from. The wave is built once and the squad's reading of the
  plan draws nothing: the test counts the draws.
- **`fight/squad.ts`**. `SquadContext` takes the node as `node: NodeContext`, or as the `boss` flag it had before (see
  the table below; `squadNode()` turns either into one node context before anything is resolved). Equipment gets the node
  type, Bonds get `bossEnemy`, Hidden MMR and Onboarding Package read equipment with the node type.
- **`run.ts`**. `nodeContextOf(s)` is the one place a run's node is described; `teamPower`, `ruleCtx` and
  `buildFight` use it. `ruleCtx` passes `boss: node.bossEnemy` and `waves: node.waves`. `ahaStats` reads Aha's
  equipment at the node the run stands on. `battle()` calls its flag `bossNode`.
- **`fight/assemble.ts`**. The kit's reference fight is shaped by `bossEnemy`; `FightIn.boss` is `bossNode`. Stage 1
  used `kind === "Boss"` for both, which gives the same values; the two are now named apart.
- **`rules.ts`, `combat.ts`**. See the next table.

Fields that keep the name `boss`, each with its one meaning written on it:

| Field | Means | Read by |
| --- | --- | --- |
| `FightIn.boss` | the node is a Boss node | the engine, for Ultimate Instant only |
| `EnemyIn.boss` / `elite` | this enemy's class | phases, Execute, Blazing Vengeance, AoE cadence |
| `CombatCtx.boss` (`rules.ts`) | a Boss-class enemy fights here | Precise Demolition, Tactical Eyepiece |
| `BondCtx.boss` (`combat.ts`) | a Boss-class enemy fights here | AoE ATK |
| `ItemCtx.boss`, `ItemContext.boss` | the node is an Encounter or Boss node; ignored when `node` is given | equipment with the node clause |
| `SquadContext.boss` (`fight/squad.ts`) | the older input, one flag for both questions: `true` is a Boss node against a Boss enemy, `false` a Combat node against ordinary waves; ignored when `node` is given | `squadNode()`, once, before resolution |

A caller must give `SquadContext` one of the two (the type says so). `boss` gives equipment, Bonds and Hidden MMR
what it gave them before stage 2. It cannot say "Encounter"; only `node` can, and the run passes `node`.

`FightIn.boss` is in `fight/engine.ts`, which the kit task owns in this stage; its meaning is documented in
`assemble.ts` where it is set, and the comment on the field itself was proposed to Codex.

### Each rule, what it reads and why

Wording is the HSR Wiki's 4.7 text as fetched on 18 December 2026. **The snapshot file itself was not available to
this task**; the sentences were taken from the fetch output kept in the run log of the stage's research step, and
nothing was downloaded again. Sentences that were not in that log are marked.

| Rule | Reads | Wording | Label |
| --- | --- | --- | --- |
| Showdown Impending | node type (Boss or Encounter) | affix text in `affixes.ts` | VERIFIED, unchanged |
| Satisfying Brawl | node type (Combat) | affix text | VERIFIED, unchanged |
| Time Assassin, Squad Life Assassin | node type (Combat or Strategy) | affix text ("During Combat Nodes", "in Combat Notes") | VERIFIED; a Strategy node counting as a Combat node and the Time Assassin's 50% chance are ASSUMED, as in stage 1 |
| Star-Siphoning Devil | node type (Boss), any enemy class there | affix text | VERIFIED, unchanged |
| Difficulty Modifier | node type (Encounter or Boss) | sentence not in hand | ASSUMED, unchanged |
| Minimum progress | node type (Boss from A3, Encounter from A4) | the wiki says only "significantly more" Squad HP | the half and the doubling are ASSUMED (`AFFIX_ASSUMED`), unchanged |
| Ultimate Instant | node type (Boss), under 100 left | as in task 1 | unchanged |
| Equipment "an additional X in Encounter and Boss Nodes" | node type | the clause itself | VERIFIED wording; the item's wiki name was not in hand, the code matches the clause |
| Boss Enhancement | enemy class (Boss) | affix text | VERIFIED, unchanged |
| Follower Enhancement, Follower Corrosion | enemy class (Normal or Elite) | affix text | VERIFIED, unchanged |
| Blazing Vengeance | enemy class of the one that died ("non-boss") | affix text | VERIFIED, unchanged |
| Precise Demolition | enemy class | "DMG up to 50% of Max HP can be dealt to the Boss Enemy." | VERIFIED reading. The other branch (one enemy in five) is ASSUMED, unchanged |
| Tactical Eyepiece | enemy class | "When ally squad defeats Normal/Elite and Boss enemies, regenerates 25%/75% Energy." | VERIFIED reading. Amounts ASSUMED, unchanged (30, and 1.5 times that with a Boss enemy). The + and ++ sentences were not in hand: read the same way, ASSUMED |
| Sucker Punch | waves | "At the start of each battle wave, deals 1000% base DMG to the enemy target with the highest Max HP…" | VERIFIED reading. It names neither a node nor a class |
| AoE ATK, levels 4, 6 and 8 | enemy class | "Increases DMG taken by Boss Enemies by 50%." (the same sentence at each level) | VERIFIED reading. Played as 0.5 squad DMG Amplification for the whole fight: an ASSUMED approximation, unchanged (see the open points) |

Left as they are and not part of this defect: Trotter Virus and Mr. Yang's robot read the node type in
`escapade.ts`; nothing in `gear.ts` or `affixes.ts` reads either flag wrongly, so neither file was edited.

### What a player's run now does differently

Only where one of the five things in the first table is in play, and only at an Encounter, except for the last two
rows. The numbers are from the test's A2-1 First Plane board.

| Rule | At an Encounter, stage 1 | Now | Coefficient |
| --- | --- | --- | --- |
| Precise Demolition, enemy HP kept | 0.50 | 0.80 | both branches unchanged |
| Sucker Punch, enemy HP kept | 0.98 (one wave) | 0.96 (two waves) | 1000% per wave, unchanged |
| Tactical Eyepiece, squad Energy | 45 | 30 | 30 and ×1.5, unchanged |
| AoE ATK at level 4 or more, squad DMG Amplification | +0.5 | nothing | 0.5, unchanged |
| Aha's equipment with the node clause (20% + 12% in the fixture) | 0.20 | 0.32 | the item's own numbers |
| AoE ATK against a Boss enemy at level 6, squad DMG Amplification | +1.0 | +0.5 | 0.5, unchanged |
| AoE ATK against a Boss enemy at level 8, squad DMG Amplification | +1.5 | +0.5 | 0.5, unchanged |

The last two rows are a second fault on the same line, found while checking the wording: stage 1 added 50% for each
level reached (1.0 and 1.5 of DMG Amplification), and no level says 100% or 150%. A Bond plays its highest active level, each level's text carries the
sentence once, so it is 50%. The number is now the named constant `AOE_BOSS_DMG_TAKEN` in `combat.ts`. This is the
one change here that touches a Boss node's numbers; it is a correction of how often a VERIFIED number is applied,
not a new number.

### Tests

`cw-fight-nodes.test.ts` is new (20 tests). The oracle gained `checkOpposition` and ten refusal cases (29 → 39).
`cw-fight-assembly.test.ts` keeps its squad context as it was (`boss: false`, the older form) and gained one test,
"takes the node as a legacy boss flag or as a node context, and the node context wins": the flag and the node
context give the same squad for a Boss node and for a Combat node, only the node context gives an Encounter (the
equipment's 20% + 12% and no Boss bonus), and with both given the node context is the one read.

The new tests were run against stage 1's reading by putting the old flag back in the working tree
(`ruleCtx` and the Bond context given "Encounter or Boss node", no wave count, AoE ATK added per level, Aha's
equipment read with `boss: false`) and then restoring the files. Three tests fail there and pass now:

| Defect locus | Test in `cw-fight-nodes.test.ts` | On stage 1's reading |
| --- | --- | --- |
| `ruleCtx`: Precise Demolition, Sucker Punch, Tactical Eyepiece | "the same three rules through a real run, into the enemies the fight is given" | Precise Demolition `[0.8, 0.8, 0.8, 0.5, 0.5]` where `[0.8, 0.8, 0.8, 0.8, 0.5]` is expected (the fourth place is the Encounter) |
| Bond context and the per-level sum: AoE ATK | "AoE ATK: 'Increases DMG taken by Boss Enemies by 50%' needs a Boss enemy, and is 50% at each level that says so" | the Encounter has the bonus |
| `ahaStats`: Aha's equipment | "Aha's own equipment is read at the node too" | 0.20 where 0.32 is expected |

The other seventeen pass on stage 1's reading as well. They pin what was already right and what the task asked to
be crossed, with actual amounts:

| What | Test |
| --- | --- |
| The plan per node type; type and classes kept apart; a Boss enemy outside a Boss node and followers inside one, as contexts | "plans every node's enemies by class and wave…" |
| The fight has exactly the planned enemies; planning draws no random number; an ordinary Encounter is five Normal enemies in two waves | "builds exactly the planned enemies…" |
| Squad, rules and fight get one description at every node of a real run | "gives a real run's squad and fight the same description at every node" |
| Equipment's node clause at Encounter and Boss, not elsewhere | "equipment: 'an additional X in Encounter and Boss Nodes'…" |
| Onboarding Package and Hidden MMR | "Onboarding Package and Hidden MMR read equipment with the node's type" |
| Showdown Impending, Satisfying Brawl | "…move the countdown of the node they name, once" |
| Both Assassins: where they come, the Time Assassin's 7 off the countdown per attack, the Squad Life Assassin's 2 Squad HP per attack and its payment | "both Assassins come to Combat nodes only, and do what their affix says" |
| Star-Siphoning Devil, Boss Enhancement, Follower Enhancement and Corrosion, crossed four ways | "Star-Siphoning Devil reads the Boss node; Boss and Follower Enhancement read the enemy's class" |
| Difficulty Modifier | "…lowers the enemy level at Encounter and Boss nodes only" |
| Minimum progress | "minimum progress: a Boss node from A3 and an Encounter node from A4…" |
| The three rules with crossed contexts (Boss enemy at a non-Boss node, followers at a Boss node) | "Precise Demolition…", "Tactical Eyepiece…", "Sucker Punch counts waves…" |
| Ultimate Instant reads `FightIn.boss` and not `EnemyIn.boss` | "Ultimate Instant follows the node (FightIn.boss), not the enemy (EnemyIn.boss)" |
| Phases belong to the Boss enemy | "a Boss enemy has phases, at any node, and a follower has none" |
| Class-specific death effect | "Blazing Vengeance: a follower's death enrages the others, a Boss enemy's does not, whatever the node" |
| Reference fight shaped by the enemy class | "the kit's reference fight is shaped by the enemy's class, so an Encounter measures like a Combat node" |

A second run with a mistake stage 1 did not make (the Encounter-or-Boss flag also given to `FightIn.boss` and to the
reference fight) fails three more of these and four oracle tests ("Ultimate Instant at this Encounter node"), so the
split is guarded in that direction too.

The oracle (`cw-report-oracle.test.ts`) now also checks, for every fight it reads, from the events alone: the
enemy classes and waves the node type allows, phases only on Boss enemies, Assassins only at Combat and Strategy
nodes that have the affix, Squad HP hit only by a Squad Life Assassin standing there, Action Value taken by an enemy
only by a Time Assassin, and Ultimate Instant only at a Boss node and exactly when under 100 was left.

That an Assassin stands in a fight and that it did something are witnessed under different names. The golden
scenarios must show all of: "Time Assassin stands here", "Squad Life Assassin stands here", "Time Assassin took
Action Value" and "Squad Life Assassin" (Squad HP actually lost, the witness the oracle had before this task).

### Working records

No scenario of `golden-fights.json` and no row of `clear-rates-stage1.json` changed. Both replay unflagged in the
suite, and `CW_GOLDEN_UPDATE` was not used in this task. The reason nothing moved is that no fixture pack or scenario
holds Precise Demolition, Sucker Punch, Tactical Eyepiece, the AoE ATK Bond or a piece of equipment with the node
clause (checked by searching `fixtures/cw/`); the new test file brings its own. The refactoring of the opposition
builder therefore shows as byte-identical records, which is what it should do.

`baseline-2.0.1.json`, `saved-runs-2.0.1/` and `clear-rates-stage2-countdown.json` were not touched (`git diff` is
empty for all three).

### Corrections after review

Codex reviewed the first version of this task and asked for two changes and two corrections of wording. All four
were made. No record changed and nothing was re-recorded.

- The oracle recorded "a Squad Life Assassin stands here" under the same name as "Squad HP was lost to one", so the
  second could be satisfied by the first. They now have different names and both are required, and a Time Assassin's
  Action Value has its own witness too. Checked by taking the damage witness out: "every golden scenario" then fails
  although the Assassin still stands in the fight. Two refusal cases were added (a Squad HP hit, and a Time
  Assassin's Action Value, written as another enemy's), which makes 39.
- `SquadContext` had lost its `boss` field. It is back as a documented older input beside `node`, normalised once by
  `squadNode()`, with `node` taking precedence; both forms and the precedence are tested (see Tests).
- The comment on the AoE ATK Bond said squad DMG Amplification was "the same thing" as DMG taken while the Boss is
  alone. It is not, because of the soft cap; the code and this document now call it an ASSUMED approximation and give
  the size of the difference.
- The equipment note for "an additional X in Encounter and Boss Nodes" said "doubled here". The second amount is its
  own number (20% and 12% in the fixture). The note now reads "+12% more at this node" or "+12% more in Encounter
  and Boss nodes", from the item's own text.

### Verification

Run on 18 December 2026 on the finished task.

- The coordinator's command (`tsc --noEmit`, `eslint src`, the whole Vitest suite): passes. 605 tests in 43 files,
  604 passed and 1 skipped (the recorder of the frozen file). That count includes the two test files of the
  provenance task (defects 4, 7 and 8), which were in the working tree when the corrections after review were made;
  the first version of this task ended on 585 tests in 41 files.
- The golden comparison and the oracle ran in that suite without `CW_GOLDEN_UPDATE`.
- **Not run:** the end-to-end tests and `next build`. No component and no page changed in this task.
- **Not done:** the wording was not re-read from the snapshot file, which was not present; see above.

### Open points this task leaves

- Tactical Eyepiece's wording gives 25% and 75%, a ratio of three; the simulator's two amounts are 30 and 45. Both
  are stage 1's ASSUMED numbers and were not changed here. The sentences of the + and ++ versions should be read
  when the snapshot is at hand.
- Difficulty Modifier's sentence should be read from the snapshot; the reading is stage 1's.
- AoE ATK's bonus is played as 0.5 squad-wide DMG Amplification for the whole fight. This is an ASSUMED
  approximation in two ways. It reaches the right hits only while a Boss enemy is alone, which is how `enemyPlan`
  builds every Boss fight today; a Boss enemy with followers would need the bonus on the enemy. And it is not 50%
  more damage: DMG Amplification goes through `damageFactor`'s soft cap, so 0.5 on a fighter with no other
  amplification is about 44% more (0.5 / (1 + 0.5 / 4)), and less on a fighter who already has some. Playing it as
  the wiki says needs a "DMG taken" multiplier on the enemy, which fights do not have.
- The enemy counts per node type are the simulator's own since 2.0.1 (ASSUMED) and are now in one place,
  `enemyPlan`.

## Task 3: shared ability execution, Counters and target rules (defects 1 and 9)

Every claim below was read in the code or measured by a test run on 2026-12-18. Where something could not be checked, it says so.

### What was wrong

- **Defect 1, Counters.** Stage 1 kept three loose counters on each ally (`fua`, `fuLeft`, `countered`) and answered attacks in `hurt()` with a loop of its own: every Counter in the squad answered every attack on any On-Field ally, with no count, at the weakest enemy of the wave. The page for Dan Heng • Imbibitor Lunae (On-Field) says otherwise (VERIFIED wording, snapshot 2026-12-18): 'After "Dan Heng • Imbibitor Lunae" is attacked for a total of 5 times, uses a 7-hit attack that deals Imaginary DMG equal to 640%/800%/6,400% of … ATK to the attacker. Starting from the 4th hit, simultaneously deals Imaginary DMG equal to 240%/300%/2,400% of … ATK to all other targets.' The reader kept neither the five, nor whose attacks count, nor the attacker, nor the seven hits.
- **Defect 9, "all other targets".** `targetOf` in moves.ts read "other enemy targets" and "all other targets" as `adjacent` (at most two enemies), and "all other enemies" and "all enemy targets except the primary target" as `all` (the main target included). `hitsTotal`, the card summary and the kit's size followed the same reading. The existing test for the Counter above asserted it: `[[6.4, "one", 1], [2.4, "adjacent", 1]]`.

### What changed

| File | Change |
| --- | --- |
| `fight/abilityTypes.ts` (new) | Plain, serialisable ability definitions: `id` (stable per owner), `source`, `path`, `trigger { on, scope, count }`, `conditions`, `target { main, fallback }`, `effects`, `duration`, `caps`, `once`. |
| `fight/abilities.ts` (new) | `compileAbilities(profile)` (a kit as abilities, in a fixed order) and `createAbilities(owners, host)`, the one dispatcher of a fight: per owner and ability a state (count, uses left, used once, last attack counted), `emit(cause)` with the actor, the victim and the attack id, hooks (`on`, `signal`) and a store of timed modifiers. `ABILITY_ASSUMED` holds every Counter and modifier policy the pages do not settle. |
| `fight/targets.ts` (new) | The target patterns in one place: `targetOf` (wording), `reach` (how many enemies a pattern reaches), `reached` (whom one hit reaches), `neighbours`, `weakest`, `TARGET_WORDS`. New pattern `others`. |
| `engine.ts` | The turn move, the Ultimate, Follow-Up ATKs, Counters, entering-combat moves, the opening shield and the turn-end support effects are played by `playAbility` when the dispatcher finds them due. `fua`, `fuLeft`, `countered` and `afterAllyAttack` are gone. `strikeHits` and `attack` take the main target and the effect from the ability; hits with `from` ride on the entry before them. Elation is told through the dispatcher's hooks. `Profile` gains `counter.rule`, `moves.counterRule` and `abilities`. |
| `moves.ts` | `others` target; `CounterRule` and `counterRuleOf` (threshold, victim, fallback); "N-hit attack" and "(Starting) from the Nth hit" as a hit sequence (`Hit.total`, `Hit.from`, `settleRiders`); `hitsTotal` through `reach`; `describeHits` and `describeCounter` for the card; `MOVES_ASSUMED.hitSequence`. A row that only reaches other targets rides on a move, like an adjacent-only row. |
| `kits.ts` | The typical Counter carries the rule of its sentence. A sentence that excepts the primary target is no longer "hits all enemies". |
| `profiles.ts` | The Counter rule is carried into the profile and said on the card. |
| `timeline.ts`, `savedRun.ts`, `BattleView.tsx` | New persisted event kind `counter` with `answers` (see below): typed, validated on load, shown in the feed. |
| `coverage.ts` | The Counter's reason says what is played and what is still ASSUMED. Sentence ids and claim ids are unchanged. |

### The ability system

A kit's `Profile` stays the serialisable description and the kit-size cache key. `compileAbilities` reads it into definitions, always in this order: `turn`, `ultimate`, `follow-up`, `counter`, `entry`, any abilities written out in full (`Profile.abilities`), `shield:start`, `energy`, `heal`, `shield`, `advance`. A damaging ability deals through the effect `<actor>:<id>`. For the five stage 1 parts that is the id they always had (`a0:turn`, `a0:counter`…), so stage 1 damage identity is unchanged; a further ability has an id of its own (`a0:counter:second` in the test), and the registry refuses an id used twice. The effects of a fight are registered in the order stage 1 registered them (tested).

The dispatcher draws no random number and writes no event. The engine tells it what happened and it plays what is due in board order, each owner's list in order:

| Trigger | Emitted by the engine | Abilities |
| --- | --- | --- |
| `fight-start` | once per fighter, in board order, where stage 1 gave the opening shields | opening shield (`once`) |
| `entry` | once per character after Elation's start and Warp | "When entering combat…" moves (`once`) |
| `ultimate` | the turn starts with the Energy the Ultimate costs | the Ultimate's hits |
| `own-turn` | the turn move, when the wave has a living enemy | the turn move: its HP cost and its hits are one attack |
| `own-move` | right after it | a Follow-Up ATK tied to the own Skill or Basic ATK (each use, or every Nth) |
| `ally-attack` | after a turn move or a damaging Ultimate | squadmates' reactive Follow-Up ATKs (count, uses between own turns) |
| `attacked` | an enemy attack reached an ally (attacker, victim, attack id) | Counters |
| `turn-end` | the turn ends and the fight goes on | Energy for allies, heal, the shield of every third action, advance, in that order |

Hooks. `on(event, …)` listeners are told after the abilities of an event were played; `signal` tells them of things that are not triggers. Elation listens on `own-move`, `ally-attack`, `ultimate-cast` and `enemy-attack`, in the order stage 1 called it. The engine also signals `heal` (who, whom, how much), `resource` (every Energy gain), `summon` (each helper, once, as the fight opens) and `modifier`. Nothing listens to those four yet; they are for the later character tasks. Timed modifiers (`dmg-dealt`, `dmg-taken`) are a working effect: `strike` multiplies by them only when one is present, so a fight without one computes exactly what it did. ASSUMED (`ABILITY_ASSUMED.modifier`): "lasting N turns" counts the holder's own turns as each starts, and the same ability on the same holder again starts the time over without adding up. No roster kit uses a modifier yet.

Stopping rules, random order and the cache. The engine still checks `stop()` between the phases of a turn at the same places. The only new draw is a Counter's random fallback, made only when a page asks for it and the attacker is gone (tested: exactly one draw more). The kit cache key is the profile as before; the Counter rule is in it (tested: same sizes cold, warm, in reverse order and after other kits).

Proof that the routing itself changed nothing: `golden-fights.json` (48 scenarios, 10 engine cases, 2 whole runs) and `clear-rates-stage1.json` replay byte for byte without `CW_GOLDEN_UPDATE`, and six of the thirteen stage 2 fights, recorded before the engine was touched, replay unchanged: Jade (adjacent), Topaz, Castorice (random hits), Ashveil (Follow-Up ATK), the three Follow-Up rules side by side, and the opening and support kit (entry, shield, heal, Energy, advance, HP cost, DoT, stacks, Ultimate). The stage 1 packs contain no Counter and no "other targets" wording, which is why nothing of stage 1 moved through the routing. `SMART_CLEARS` and the oracle's `RUN_WITNESSES` are unchanged. (One stage 1 scenario moved later, on purpose, for a fault the routing had carried over from stage 1: see "Corrections after the second review".)

### Existing character paths, and why some stay typed handlers

Routed through the dispatcher: turn move with its HP cost, Ultimate, Follow-Up ATK (reactive, own-turn, typical), Counter (listed, typical), entering-combat move, opening shield, Energy for allies, heal, periodic shield, advance.

Kept as typed handlers in the engine, each for a stated reason:

| Path | Where | Why it is not an ability |
| --- | --- | --- |
| DoT ticks | `enemyTurn` | The DoT is state on the enemy. A tick is played at that enemy's turn and must carry the id of the attack that applied it, which Get Out of Jail Free Card reads. No owner event triggers it. |
| Weakness Break, Break DMG, Break DMG on a broken target | `touch`, `strikeHits` | Consequences of an attack, resolved per enemy reached after its hits, inside the same attack id. |
| Overkill carried on | `attack` | The rest of a hit that has already landed: same attack id, dealt raw, never more than the leftover. |
| Execute, Get Out of Jail Free Card | `strike` | They change the result of one damage instance and have to be decided inside it. |
| Stacks (ramp), own Energy per action and per hit taken, SPD multiple, taunt, no-penalty falls, Toughness multiplier | where each number is read | Stat and resource upkeep, not actions. Energy gains are told through the `resource` hook. |
| The Ultimate's cast (Energy spent, the "ultimate" event, Trailblaze's Whistle) | `allyTurn` | A cast exists without a damaging Ultimate (the Elation stand-in), and the Whistle's place in the order is fixed. The damaging part is the `ultimate` ability. |
| Bond helpers, the Astral Express, the Belobog Robot, Quintet | `areaAction`, the helper branch | They act on clocks of their own and grant stacks; a later task of this stage (defect 2) owns them. Their arrival is signalled (`summon`). |
| Elation | `elation.ts` | Its own state (Punchline, Certified Banger, Aha). It hears the fight through the hooks and opens its own attacks. |
| Enemy attacks, Self-Defense, burns, Assassins, affixes | `enemyTurn`, `hurt`, `strike` | Not part of a character's kit. |

### Counter rules

Read from the page (`counterRuleOf`, VERIFIED wording where the sentence has it):

- **Threshold**: "attacked (for) (a total of) N times" gives N; no number gives 1.
- **Qualifying victim**: "After X is attacked", "After being attacked", "when attacked" count attacks on the character; "an ally / allies / teammates … attacked" count attacks on any ally. A sentence that names no victim keeps the stage 1 convention, any ally, marked `victimFrom: "ASSUMED"`.
- **Target**: the attacker, for listed and typical Counters alike. A listed Counter's "adjacent" hits are the attacker's neighbours and its "others" hits everyone else in the wave.
- **Fallback**: "If there is no target to Counter, Counters a random enemy target" (Yunli, Off-Field, quoted in the research notes) gives a random enemy of the wave when the attacker no longer stands. Only that one sentence is in hand, not Yunli's whole row, so the reading "the attacker is gone" is ASSUMED.

Dan Heng • Imbibitor Lunae therefore answers the fifth qualifying attack on him, at once, at its attacker; attacks on other allies are not counted (tested in the fight and again in the oracle, which counts the attacks from the hit events alone).

The hit sequence is **ASSUMED** (`MOVES_ASSUMED.hitSequence = "total"`): the listed 640% is shared evenly over the seven hits at the attacker (640/7 each) and the listed 240% over hits four to seven on every other target (60 each), each of those landing right after the main hit of the same number ("simultaneously"). **Whether the page's amounts are totals or per hit is unknown.** The simulator keeps the aggregate it always used: against three enemies the move is worth 640% + 2 × 240%, as before. Reading the amounts per hit would multiply the move by its number of hits; nothing in hand supports that.

Policies the pages do not settle, all ASSUMED and all in `ABILITY_ASSUMED.counter`:

| Policy | Rule | Reason |
| --- | --- | --- |
| Reset | The count starts from zero when the Counter is used. It is kept through a wave change and the owner's own fall and revive. | "A total of 5 times" names no reset. |
| Area attacks | One attack is one count for an owner, however many allies it reaches and however many hits it has. | "Attacked 5 times" counts attacks. Stage 1 let the typical Counter answer once per ally reached. |
| Defeated attacker | If the attacker no longer stands when the Counter comes due (another Counter to the same attack defeated it), the Counter is not used and the count is spent. A page's own fallback is followed instead. | There is nobody to Counter; Yunli's sentence is written as an exception to that. Stage 1 skipped it too. |
| No enemy left in the wave | Not used. | As for a Follow-Up ATK with no target. |
| Off-Field owner, page counts attacks on the character | Attacks on any ally count. The rule of a kit read for the Off-Field position says so itself (`victimFrom: "off-field"`), and the card and the coverage reason word it that way. | Enemies only attack On-Field allies in this engine, so the Counter could never trigger; this keeps the stage 1 behaviour for that case. |
| A Counter or other ability that comes due and is not used | The events it counted are spent; a use between own turns and a once flag are not. | Nothing was used. Stage 1 spent the count, and the use as well, which lost a capped Follow-Up ATK its use on an empty wave (corrected after the second review). |
| Strike backs | A Self-Defense strike back and a Squad Life Assassin's hit on Squad HP are not counted. | They reach no ally as an attack; stage 1 did not count them either. |
| Countdown used up | A Counter does not answer a killing blow whose penalty ended the fight. | Stage 1 rule, unchanged. |

A `counter` event opens every Counter: `from` the character, `to` the enemy it aims at, `effect` and `attack` its own, `answers` the id of the enemy attack that completed the count, `stacks` the attacks counted. The event is new in saved fights: `timeline.ts` types it, `savedRun.ts` accepts it and rejects a damaged one, `BattleView.tsx` shows its text in the feed. A fight saved before this task has none and loads as before.

### All-other targets

`others` is every living enemy of the wave except the move's main target, chosen at each hit. Wording read as `others`, tested one by one: "all other targets", "other enemy targets", "all enemy targets except the primary target", "all other enemies", "other enemies", "enemies other than the main target", "all enemies except for the designated target". `adjacent` and `all` keep their wording. Totals: `reach("others", n) = n − 1`, where adjacent is at most two; `hitsTotal`, the card ("to all other enemies") and the kit's size follow. ASSUMED: an `others` hit takes Toughness like an adjacent hit (a full hit per enemy reached), not at the reduced rate of an "all" hit.

A row that only reaches other targets cannot stand alone, like an adjacent-only row: it rides on the turn move, and in an Ultimate's row it belongs to hits the page does not list, so it is NOT PLAYED and is listed with that reason.

Audit of the available occurrences. The wiki snapshot `.cw-data/2026-12-18T15-11-38-790Z.json` is not in this worktree, so only the fixture pages and the sentences quoted in the research notes could be read:

| Occurrence | Source read | Before | Now |
| --- | --- | --- | --- |
| Dan Heng • Imbibitor Lunae, Counter, "to all other targets" | fixture, VERIFIED wording | adjacent, one hit | others, hits 4 to 7 |
| Dan Heng • Imbibitor Lunae, "From the 4th hit onward … to all other targets" (another row) | sentence only | not joined to its move | read as a rider on `others`; the row it belongs to was not in hand, so how it joins was NOT VERIFIED on the page |
| Evernight, Dew, "to other enemy targets" | fixture | adjacent | others |
| Feixiao, "to all enemy targets except the primary target" | fixture | all enemies, played as the whole Ultimate | others; a rider on an unlisted Ultimate, NOT PLAYED |
| Hanya, "to other enemy targets" | sentence only | adjacent | others (reader tested on the sentence) |
| The Herta (two rows), Hyacine (On- and Off-Field) | research notes | buff and healing sentences with no damage amount | no hit is read from them, before or now; NOT VERIFIED on the pages |

The coverage inventory (`coverageOf().inventory.others`) still lists the fixture's three owners. The three generated documents were not regenerated: that needs the snapshot and belongs to the final task.

### Tests

New file `cw-fight-abilities.test.ts` (25 tests in the first version, 30 after the review). Three mutations were run to confirm the tests fail on the old behaviour (threshold ignored: 10 tests fail; aiming at the weakest enemy: 6; "others" read as adjacent: 7), and the files were restored.

| Required | Test |
| --- | --- |
| Four versus five attacks | "four attacks do nothing; the fifth is answered, at once, at its attacker" |
| Reset | "starts the count again after the Counter: the tenth attack is the next one answered" |
| Unrelated allies | "keeps attacks on other allies out of the count…", and the oracle's own count |
| Repeated hits | "counts an attack once however many allies it reaches" |
| Dead attackers | "with the attacker already defeated a Counter is not used, unless the page gives a fallback" (Yunli's wording, one extra draw) |
| Exact amounts and hit order | "deals the listed amounts over seven hits at the attacker, and from the fourth also to every other enemy, in order" |
| End of row and wide waves | "in a fight: the end of a row, the middle of a wide wave and a wave of three" |
| Follow-up caps and timing | the two tests under "Follow-Up ATKs through the dispatcher" |
| Distinct effect ownership | "two abilities of one character deal through two effects, and two characters never share one" |
| Saved reports | `cw-saved-run.test.tsx`: "keeps a saved report whose fight has Counters, rejects a damaged Counter event and plays it back" |
| Cache independence | "measures a Counter kit the same cold, warm, in either order and after other kits, and keys on its rule"; `cw-golden-stage2.test.ts` replays in reverse from an empty cache |

Existing tests corrected because they encoded a defect, each with a comment saying so:

- `currencywars-run.test.ts`, the Counter assertion the task names (at line 2900 before this change): `[[6.4, "one", 1], [2.4, "adjacent", 1]]` is now `[[6.4, "one", 7], [2.4, "others", 4]]`, with the rule, the shares and the unchanged three-enemy total asserted beside it.
- `currencywars-run.test.ts`, Evey's Dew: `[0.06, "adjacent", 8]` is now `[0.06, "others", 8]`.
- `currencywars-run.test.ts`, Clara's typical Counter: it now also carries the rule read from "After being attacked".
- `cw-fight-timeline.test.ts`, two event sequences now include the `counter` event. Nothing was loosened.

The oracle (`cw-report-oracle.test.ts`) is extended, not weakened: for every fight it now checks from the events alone that each Counter opens a new attack of an ally through that ally's Counter effect, answers an attack an enemy made, answers it once, aims at that attacker, and that every Counter hit belongs to an opened Counter whose first hit lands on the enemy named. Five altered records are refused. It also plays the stage 2 fights (thirteen in the first version, fifteen after the review).

### Working records

`golden-stage2.json` is new (`cw-golden-stage2.test.ts`, written only with `CW_GOLDEN_UPDATE=1`). It was recorded first on the untouched stage 1 engine and re-recorded once after the change. Seven fights moved, all on purpose:

| Fight | Before | After | Why |
| --- | --- | --- | --- |
| `s2-dan-counter-wave` | cleared 84.8%, 12 Counters, 34,673 | cleared 43.1%, 3 Counters, 15,249 | The Counter needs five attacks on Dan himself and hits the attacker and, from hit four, everyone else. |
| `s2-dan-counter-alone-boss` | cleared 48.1%, 11 Counters | cleared 25.0%, 3 Counters | Same; the boss's area attack is one attack on him. |
| `s2-dan-counter-flat` | 28 Counters, 25,848 | 5 Counters, 8,000 (5 × 1,600) | Same; five enemies, so 640 + 4 × 240 per Counter. |
| `s2-evernight-other-targets` | Dew's second amount on two neighbours; cleared 32.0% | on all four other enemies; cleared 52.6% | Defect 9. |
| `s2-feixiao-except-primary` | Ultimate "66% to all enemies", typical turn move | typical kit; the rider is not played | Defect 9: the row is a rider on an Ultimate the page does not list. With no played number left on the page the kit is the typical one, as for Topaz & Numby. |
| `s2-typical-counter-kit` | 17 Counters at the weakest enemy | 17 Counters at the attacker | Typical Counters hit the attacker. The input is unchanged. |
| `s2-two-counters-area` | 17 and 15 Counters | 14 and 14 | The attacker is the target, and an area attack counts once. The input is unchanged. |

`baseline-2.0.1.json`, `saved-runs-2.0.1/`, `clear-rates-stage2-countdown.json` and `coverage-before.json` were not written. `golden-fights.json` and `clear-rates-stage1.json` were not written by the first two versions; the second review's fix moved one scenario in them (see "Corrections after the second review").

### Corrections after review

The first version of this task was reviewed and seven points were raised. All seven were right and are fixed; each fix has a test that fails on the first version (run against the committed source of that version: seven tests failed, then the source was restored).

| Point | What was wrong | What changed | Test |
| --- | --- | --- | --- |
| Abilities went on after the last kill | `emit` played every due ability and `playAbility` every effect in the list, whatever the fight's state. A turn that paid 300 HP and defeated the last enemy was followed by an own-move heal of those 300 HP, a shield and a modifier before the end event. Only the turn-end support was held back, by the engine's own `stop()` check. | The dispatcher asks its host whether the fight is decided (`AbilityHost.ended`, the engine's `stop()`): before an event's abilities and again after each one played. A decided fight counts nothing and plays nothing, for opening, own-turn, reactive and end-of-turn abilities alike. `playAbility` checks `stop()` before each effect, so the effect that wins is the ability's last. Listeners (Elation) are still told the event, as in stage 1; what they do after the end is refused by their own checks, as before. | `cw-fight-abilities.test.ts`: "nothing follows the hit that wins the fight…" and "nothing follows a winning Counter or a winning entering-combat move…". Each has the same squad against an enemy that survives, where the support is played. |
| Attack id and cost only for the turn move and Counters | `playAbility` opened an attack id for the `turn` path and for attacker-aimed Counters only. In any other damaging ability each damage effect opened its own id and an `hp-cost` effect was skipped. A second own-turn ability with a cost threw, because every cost was recorded under `<actor>:self-cost`, which was registered only for a kit with `hpCost`. | One activation of a damaging ability is one attack: `playAbility` opens one id, at the point stage 1 opened it, and every `hits` and `attack` effect and the cost share it. Costs are registered from the compiled definitions: each ability with an `hp-cost` effect has its own effect of path `self-cost`. The turn move's keeps `<actor>:self-cost`; another ability's is `<actor>:<ability id>:self-cost` (`abilityCostId`), source "HP cost of <ability>". The cost of an ability that deals no damage is an attack of its own under that effect. | "one activation of a damaging ability is one attack, with the HP it costs, whatever its path or trigger": a Follow-Up ATK with a cost and two damage effects, an own-turn ability with a cost, a turn-end ability with a cost. |
| Entering-combat rows flattened | `moveSet` joined the hits of every "When entering combat…" row into one list, so two separately named rows dealt through `a0:entry` as one attack. | `MoveSet.entryRows` and `Profile.moves.entryRows` keep each row's name and hits when the page has two or more. `compileAbilities` makes one ability per row: `entry` and `entry:2`, `entry:3`… in the page's order, with the source "entering combat: <row name>". A page with one such row, and a hand-written `entry` list, are the one stage 1 ability with the id and source it always had. `entry` still holds every row's hits (the card total and the kit size read it); the card lists the rows one by one when there are several. | "two entering-combat rows of a page are two abilities…", through `profileOf` and `simulateFight` on the invented page "Double Entry"; fight `s2-double-entry`. |
| Coverage gave every rider to the Counter | `assess` gave the Counter's claim to every sentence mentioning a Counter and to every "from the Nth hit" sentence of a character with a Counter. A Basic ATK's rider, correctly compiled into the turn move, was reported as "answers attack N on its owner". | The claim is tied to the Counter that is played: the row of the first Counter move, and in it the sentence the Counter was read from, the sentences whose hits continue it (`Move.more`, recorded where the reader joins them) and its fallback sentence when a random fallback is played. Anything else falls through to the checks below it. | `cw-coverage.test.ts`: "gives the Counter claim to the Counter's own row…", on the invented page "Twin Riders" (a Basic ATK rider, a Counter rider and a sentence that only mentions Counters). |
| Card description read as all-enemy | `profiles.ts` set `ult.aoe` from `/all enem|all targets/` on the card's description alone, so "all enemy targets except the primary target" made an all-enemy Ultimate. | The same exclusion as in `kits.ts`: `namesOthers(description)` rules it out. | "an Ultimate card that names every enemy except the primary target is not an all-enemy Ultimate". Feixiao's fixture sentence stands in for a card; **the real card description was not available**, so whether any real card is worded this way is NOT VERIFIED. |
| Counter fields optional in saved runs | The saved-run schema accepted a `counter` event with only `kind` and `t`. | A `counter` event must name `from`, `to` and `effect` (non-empty) and carry `attack`, `answers` and `stacks` as whole numbers above zero. Other event kinds are unchanged, and a timeline with no Counter event loads as before. | `cw-saved-run.test.tsx`, same test: the bare event, each field missing in turn, nine damaged values, and the same fight without its Counter events. |
| The recorder's guard | `cw-golden-stage2.test.ts` recorded for any value of `CW_GOLDEN_UPDATE` but `"0"`, so `false` overwrote the record. | `recordsGolden(value)` is true for `"1"` alone. | "records only for CW_GOLDEN_UPDATE=1, never for another value of the variable". |

Two conventions the fixes rest on are **ASSUMED** and written down in `ABILITY_ASSUMED.use`. A damaging ability that comes due with no enemy standing in the wave is not used, so nothing is paid for it and none of its other effects happen: stage 1 had this rule for the turn move, and it now holds for every damaging ability. The HP an ability costs is a share of the owner's current HP and is not paid at a tenth of Max HP or less: stage 1's convention for the turn move's cost, now for every cost. No page in hand states either.

Records. `golden-fights.json` and `clear-rates-stage1.json` replay byte for byte after the fixes, and so do all thirteen stage 2 fights recorded by the first version (compared record by record with the committed file). `golden-stage2.json` was rewritten once with `CW_GOLDEN_UPDATE=1` to add two fights; nothing else in it moved:

| Fight | Why it was added |
| --- | --- |
| `s2-won-with-support` | The thirteen fights are all lost at the limit, so none ended on a kill. This one is won over two waves by a squad with an HP cost, a Counter, a heal, a shield, Energy for allies and an advance; its record ends `kill`, `end`. |
| `s2-double-entry` | The invented page with two entering-combat rows: `a0:entry` and `a0:entry:2`, one attack each. |

The oracle is extended again: read from the events alone, nothing that acts follows the last kill of a won fight (no hit, no Counter, no shield, no heal by an ally), and an HP cost is paid by the owner of its effect. Both rules hold for every golden scenario, the whole runs and the extra seeds the oracle plays, and four more altered records are refused (a heal, a shield and a hit after the win; a cost paid by a squadmate). The refusal count of the settlement test (39) and `RUN_WITNESSES` are unchanged.

Not checked after these corrections: the real roster (no snapshot in this worktree), so how many real sentences lose the Counter claim because they only mention a Counter is not known; and no real page with two entering-combat rows was read, so whether the game treats such rows as separate attacks is ASSUMED from the rows being separate abilities on the page.

### Corrections after the second review

Three more points were raised on the corrected version. All three were right.

| Point | What was wrong | What changed | Test |
| --- | --- | --- | --- |
| A use was spent before the ability was used | The dispatcher took a use "between own turns" and set the once flag as soon as an ability came due. `playAbility` could then find nobody to hit (the trigger had cleared the wave) and do nothing. A capped Follow-Up ATK had no use left for the next wave, and a one-time ability was lost for the fight. Stage 1 had the same fault for capped Follow-Up ATKs (`fuLeft` was spent before the attack was tried), which is why the first two versions replayed its records. | `AbilityHost.play` returns whether the ability was really used, and the dispatcher gives the use and the once flag back when it was not. `playAbility` returns false for a damaging ability with no enemy standing in the wave and for a Counter whose attacker is gone with no fallback on the page. The events counted are spent either way, as stage 1 spent them and as the defeated-attacker policy says, so the ability is due again after its full count (**ASSUMED**, `ABILITY_ASSUMED.use.notUsed`). | `cw-fight-abilities.test.ts`, two-wave fights: "a capped Follow-Up ATK whose trigger cleared the wave keeps its use for the next wave" (also the count of two that is due again two attacks later, and the cap still holding), "a one-time ability that comes due on an empty wave is still to come, and is used once" (reactive, own-move with an HP cost, and a one-time Counter whose attacker was already defeated), and the dispatcher's own states. All five new tests of this round fail on the previous version (run against its committed source, then restored). |
| An Off-Field Counter was described as the page words it | A page that counts attacks on the character is played, for an Off-Field owner, as counting attacks on any ally (ASSUMED, in the table above). The card and the coverage reason still said "on this character" / "on its owner". | The reading is carried in the rule. `counterRuleAt(rule, place)` in `moves.ts` turns such a rule into `victim: "ally", victimFrom: "off-field"` for the Off-Field position; `moveSet` (listed Counters) and `kits.ts` (the typical Counter) apply it, so the profile, the card (`describeCounter`), the coverage reason and the compiled ability (scope `squad`) read one rule. The dispatcher still applies the same to a rule written by hand with `victim: "self"` whose owner stands Off-Field; such a profile is not built for a position, so its card text is the rule as written. | "an Off-Field kit whose page counts attacks on the character says that it counts the squad's, and plays that" (invented pages "Rear Riders" and "Rear Guard"), and `cw-coverage.test.ts`: "says what an Off-Field Counter counts…". |
| Warp simulator time limit | The 30 s limit added to `warp-simulator.test.ts` is outside Currency Wars. | Reverted: the file is as it was before this task. Its 300,000-pull test still runs close to the runner's 5 s default under load and failed one full run on time alone during this task. | None. |

One stage 1 record moved, on purpose. `golden-fights.json` and `clear-rates-stage1.json` were rewritten once with `CW_GOLDEN_UPDATE=1`; the diff was read record by record:

| Record | Before | After | Why |
| --- | --- | --- | --- |
| `golden-fights.json`, scenario `main-adjacent-kit` (Serval and Kafka On-Field, Natasha Off-Field, Combat P1-4) | lost, cleared 84%, 4 kills, end 150 of 150, −6 HP | won, cleared 100%, 5 kills, end 99.6, no HP lost | Kafka's Follow-Up ATK has one use between her own turns (her fixture page). Serval's hit at 99.55 defeats the last enemy of wave 1, so the Follow-Up ATK comes due with nobody to hit; stage 1 spent its use there. Natasha's attack on wave 2 at 99.62 was then not answered. Now the use is kept and that attack is answered (300% to all enemies), which defeats one enemy and leaves the other at 7 HP for Kafka's own turn. The input and the seeded state are identical; only `fight`, `report`, `after`, the index line and the entry in the "since 2.0.1" list changed. |
| `clear-rates-stage1.json`, fight odds of `main-adjacent-kit` (30 seeds) | win 50%, cleared 92.2%, end 124.8 | win 86.7%, cleared 99.7%, end 106.3 | The same rule over 30 seeds. |
| `clear-rates-stage1.json`, fight odds of `main-encounter-easy`, `main-store-stats`, `main-affix-showdown-encounter`, `main-affix-brawl-combat`, `main-ore-on-kill` | mean end 99.158, 88.504, 99.174, 99.066, 98.956 | 99.153, 88.415, 99.172, 98.874, 98.812 | Fights that were already won in every seed end a fraction of an Action Value earlier in some seeds, for the same reason. Win and clear rates are unchanged (100%). |

Nothing else in either file moved: the other 47 scenarios, the 10 engine cases, the 2 whole runs, the clear-rate cohorts (smart and passive, seeds s0 to s39) and the team lab are as recorded. `SMART_CLEARS`, the oracle's `RUN_WITNESSES` and its refusal count (39) are unchanged, and the fifteen fights of `golden-stage2.json` replay as recorded. `baseline-2.0.1.json` is byte-identical (checked by hash before and after the rewrite). The earlier statements in this section that the stage 1 records did not move describe the first two versions.

### Verification

Run on 2026-12-18 with the coordinator's command (`tsc --noEmit`, `eslint src`, vitest), after the second review's corrections: exit code 0, 45 test files, 650 tests passed, 1 skipped (645 and 1 after the first review, 637 and 1 after the first version, 604 and 1 before this task). Both golden files replay without the update flag.

Time limits. One of three full runs of the first version failed on time alone, on a busy machine: `warp-simulator.test.ts` and the many-seeds test of `cw-fight-timeline.test.ts` each passed the default 5 s limit. Both took 2.9 to 4.9 s in full runs logged before this task and about 2 s alone. The timeline test has an explicit 30 s limit since then; its assertions are unchanged. `warp-simulator.test.ts` is as it was before this task and can still fail a full run on time under load (it did once more after the first review, at 5.6 s).

### Not checked, and open points

- The real roster. Without the snapshot, how the 4.7 pages word their Counters and other-target sentences was checked only on the fixture and the quoted sentences. A real page with another wording for the count, the victim or the fallback falls back to the ASSUMED defaults; it is not flagged.
- Kit sizes of real characters with a Counter will move (a Counter after five attacks on one character is rare in the reference fight). No fixture pack of stage 1 has one, so no recorded rate moved and the size of that movement was not measured.
- The Yunli fallback is implemented from one quoted sentence.
- `BattleView.tsx` was exercised through its test only, not in a browser.
- The generated coverage documents were not regenerated (no snapshot).
- Only the first Counter and the strongest Follow-Up ATK of a page are played, as in stage 1. The dispatcher can hold several; reading them from a page is left to the character tasks.

## Task 4: one owned action path for every summon and memosprite (defect 2)

Every claim below was read in the code or measured by a test run on 2026-12-18. Where something could not be checked, it says so.

### What was wrong

- **A memosprite's damage could be dealt twice.** The move reader put a Memosprite Skill into its owner's own turn move and made the owner act at the memosprite's SPD (`moves.ts`, "played by the memosprite"). The same page also named the memosprite in `kits.ts`, and `fight/squad.ts` fielded a helper for that name on an ASSUMED share of the owner's Strength. In an assembled fight both acted. Confirmed for Evernight's Evey, and the same two paths existed for Hyacine's Little Ica, Castorice's Netherwing and Robin • Summeretto's Summer Songbirds.
- **A summon's own action was dealt by its owner.** "When taking action, Numby launches Follow-Up ATK…" became Topaz's Follow-Up ATK, Svarog's Counter became Clara's Counter, and Fuyuan's second hit was played once as an entering-combat hit of Lingsha, each beside the named helper.
- **Counts.** The Summon Bond's generic helper and the named summon that replaced it were both counted for Strength in Numbers. Caught in Recollection took 5 Action Value at the start for every named kit summon, memosprite or not, whenever it arrived.
- **An extra turn was read as an advance.** "Immediately grants memosprite Evey an extra turn" and "Numby's action advances by 50%" advanced some other ally.

### What changed

| File | Change |
| --- | --- |
| `fight/summons.ts` (new) | The one place a kit's summons come from. `readSummons` reads who a page summons and the values it states (name, memosprite or not, arrival, Max HP share, SPD, resource, extra turn, Hits Per Action, acting after its owner or with its owner's Ultimate), and keeps the words each value was read from (`said`). `summonRows` says which sentences are a summon's own action. `summonDefs` turns that into `Profile.summons`, one record per summon with its abilities as plain definitions. `fieldSummons` makes exactly one actor per record. `SUMMONS_ASSUMED` holds every simulator-chosen reading with its reason. |
| `fight/abilityTypes.ts`, `fight/abilities.ts` | Scope `master` (a summon answering what its owner does), conditions `resource` and `turn` (extra or not), effects `resource`, `extra-turn`, `tally` and `summon`, and `spends` (a resource an ability uses up). A character gets one `summon:<name>` ability per summon, used once, that brings it in. |
| `engine.ts` | Kit summons are actors after the input's allies, absent until their owner's ability brings them in. A summon's turn is its abilities through the dispatcher. Resources are held by the owner; the healing tally is the healing the fight really applied. Caught in Recollection is charged when a memosprite arrives. `Hit.splash` is played in `strikeHits`. |
| `moves.ts` | A Memosprite Skill and a summon's own action are the summon's (`MoveSet.summons`), not part of the owner's turn move, Follow-Up ATK, Counter or entering-combat hits. `Hit.per` (hits counted from points held or used up) and `Hit.splash`. |
| `kits.ts`, `profiles.ts` | A kit names its summons from the same reader. A summon's extra turn or advance is not an advance for an ally. The card lists each summon with what it does itself. |
| `fight/squad.ts`, `fight/assemble.ts`, `fight/kitSize.ts` | A named kit summon stands in place of the Summon Bond's generic helper, and a kit summon and a Bond helper that are one summon under two names are fielded once. Each instance is counted once. A kit is measured with the summons whose damage its page lists. |
| `timeline.ts`, `savedRun.ts`, `BattleView.tsx` | New persisted event kinds `summon` and `resource`, and `owner` and `kind` on a summon's unit: typed, validated on load, shown in the viewer. |
| `coverage.ts` | Each summon sentence says who deals it and which stated value is played, from the same record the fight uses. |
| `rules.ts` (revision) | Strength in Numbers gives its 15% as a squad stat and hands the conditional 25% to the fight (`RuleCombat.strengthInNumbers`), which counts On-Field characters and arrived memosprites itself. |

The revision after review changed several of these readings. "Corrections after review" below lists each point; the tables in this section show the state after it.

A summon is in exactly one of three states. (1) The page lists what it deals: it deals that, sized like its owner's kit. (2) The page lists damage the fight cannot play: it is on the field, counts as a summon and deals nothing, and no ASSUMED share stands in. (3) The page lists no damage for it at all: it deals the one ASSUMED helper share (`SUMMONS_ASSUMED.helperShare`, 12/16/22/30% of its owner's offence per 100 Action Value, the numbers 2.0.1 used).

### Audited owners

Read from the dated local snapshot (HSR Wiki, Currency Wars 4.7, fetched 2026-12-18T18:19:33Z, 60 pages; not in the repository). Every page whose rows mention a summon or a memosprite was read in full: twelve characters. Kit sizes are at one star, measured again after the revision. Several moved without a change to the owner's own reading: the typical attack is the median of the roster's turn moves, and it moved with the other kits.

| Owner | Position | Summon | Arrives | SPD | What it does itself | Kit size |
| --- | --- | --- | --- | --- | --- | --- |
| Evernight | Off-Field | Evey, memosprite, Max HP 50% of the Max HP Evernight has in the fight | start | 160/200/240/280% of Evernight's (page) | Each turn 50% of its Max HP to one enemy and 10% per 4 "Memoria" held. +8 "Memoria" at the end of its turn. At 24 an extra turn that uses them all up: 12% per point to the primary target, 6% per point to all other enemy targets. | 1.00 (floored from 0.87) |
| Evernight | On-Field | none | | | The page summons nobody here. Her Summon Bond row is listed and not played: she no longer heals from it. | |
| Hyacine | Off-Field | Little Ica, memosprite | with Hyacine's first turn move or first Ultimate, whichever is used first (both rows summon it) | 0 (page) | After each of Hyacine's turns: 20/25/35% of the healing tally to every enemy, then half the tally is cleared. | 1.00 |
| Hyacine | On-Field | none | | | Little Ica is named only in the Summon Bond row. | |
| Castorice | Off-Field | Netherwing, memosprite | start | 100% of Castorice's (ASSUMED) | Nothing. Its only listed damage, "Wings Sweep the Ruins", is used when "Newbud" reaches its limit, which the fight does not keep. | 0.50 |
| Castorice | On-Field | none | | | No row summons Netherwing here, so "Boneclaw, Doomdrake's Embrace" is NOT PLAYED. | |
| Robin • Summeretto | Off-Field | Summer Songbirds, memosprite, one unit, Max HP 70% of Robin's | with Robin's first turn move | 180% of Robin's (page), not used | Nothing, and no turns: the page puts the Songbirds on the Action Order only in the "Fever" state, which the fight does not keep. Its listed 200% of Max HP is NOT PLAYED and no ASSUMED share stands in. Named copies: Bessie. Drummie and Paddie need 6 and 12 Vibes and never arrive. | 1.00 (nothing of the page is measured) |
| Robin • Summeretto | On-Field | none | | | Only the copies that need Vibes are named here. | |
| Topaz & Numby | On-Field | Numby | start | 80 (page) | Each turn 150% to one enemy. Disappears when Topaz is knocked down (page), for the rest of the fight (ASSUMED). | 1.00 (floored from 0.97) |
| Topaz & Numby | Off-Field | Numby | start | 120/180/240/300 (page) | Each turn 240% to one enemy and 160% to adjacent targets. Topaz's own Skill, which names Numby as the one dealing, stays Topaz's move on Topaz's turns. The Off-Field page has no sentence about Numby disappearing. | 1.07 |
| Jing Yuan | On-Field, Off-Field | Lightning-Lord | start | 120/180/240/300 (page) | Each turn 3 hits (the stated Hits Per Action) of 120% (On-Field) or 200% (Off-Field) on random enemies, each with 50% of it to the enemies beside the one hit. After each turn on which it attacked, Jing Yuan's own action advances by 50% (page, both positions). On-Field only (page): it disappears when Jing Yuan is knocked down, and its turn passes while he cannot act. | 1.18, 2.49 |
| Lingsha | On-Field, Off-Field | Fuyuan | start | 90/150/210/270 (page) | Each turn 75% (On-Field) or 100% (Off-Field) to all enemies and the same to one random enemy. The same action once more with each Ultimate of Lingsha. | 1.00 (floored from 0.95), 0.86 |
| Clara | Off-Field | Super Svarog | start | 100% of Clara's (ASSUMED, it has no turns that deal anything) | Its Counter: 600% at the attacker and 50% of that to adjacent targets, after each attack on an On-Field ally. Clara has no Counter of her own. | 2.01 |
| Clara | On-Field | Super Svarog | start | 110 (ASSUMED) | The single ASSUMED helper share: the page lists no damage for it. | 0.50 (from 0.44) |
| Himeko • Nova | On-Field | Starblazer | start | 110 (ASSUMED) | The single ASSUMED helper share: the page lists no damage for it. | 1.00 |
| Cyrene | On-Field | none | | | Her page summons nobody. "Demiurge" appears only in her Summon Bond row, which stays listed as NOT PLAYED and no longer adds squad DMG. "After off-field memosprites take action, Cyrene gains 1 Recollection" is NOT PLAYED: Recollection is not kept. | |
| Sunday | both | none of his own | | | "The target and their summon" take no immediate action and are not "The Beatified": NOT PLAYED. | |
| Dan Heng • Imbibitor Lunae | both | none | | | His group of the page: his own rows and the 7-hit Counter after 5 attacks on him. | 0.83 (On-Field) |
| Dan Heng • Permansor Terrae (Twin Dragons' Call) | Off-Field | Souldragon | with his first turn move (the Skill that designates the "Bondmate") | 220/280/340 (page) | Each turn a Follow-Up ATK of 100/200/400% of his ATK to all enemies. The Additional DMG sized from the Bondmate's ATK, the ATK the Bondmate gains and the 15% advance are NOT PLAYED: the fight designates no Bondmate. The one Shield played is his own, from his Skill's sentence: the kit's ASSUMED share of each ally's Max HP at the start and after every third action of his, not the stated amount or turns. Souldragon's Shield, its dispel and the two sentences on how Shields stack are NOT PLAYED (third revision). He reads the page's second group, which carries his name: 160% SPD, the typical attack, and no Counter. The coverage record lists him as a character of his own (second revision). | 1.00 (floored from 0.97) |

Evey's values. The HSR Wiki snapshot gives 160%/200%/240%/280% of Evernight's SPD by star, Max HP equal to 50% of Evernight's, 8 "Memoria" at the end of her turn and an extra turn at 24, and the app plays those when the pack has the sentences. The supplied one-star values (Max HP 50%, 200% SPD, 8 "Memoria", an extra turn at 16; hsr.nanoka.cc/currency/role/1413, an unofficial site, data version 4.7.55) are kept in `SUMMONS_ASSUMED.evey` and labelled ASSUMED. Since the second revision each of them stands in on its own, only for a sentence Evernight's page lacks, and only for the memosprite Evey of the character named Evernight. A stated value always wins. The site gives one star only, so the 200% is used at every star when the SPD is missing: ASSUMED as well, and too low at higher stars if the SPD grows with them as it does on the wiki. The offline roster's page states the supplied values as sentences, so it plays them as page values. Other pages keep their own numbers apart in the tests: an invented page (`Dusk Maiden`), the synthetic `Eve` of `currencywars-run.test.ts`, and Evernight's own rows under another owner's name, which get none of the four values.

Evey's name. The values are for the memosprite the page calls Evey. Since the third revision a page that has Memosprite Skills and lost the sentence that summons her still fields Evey: her name is read from the word "memosprite" before a name anywhere on the page ("the memosprite Evey's turn", "grants memosprite Evey an extra turn"), and without any such wording, for a reader that knows the owner, from the unit whose stat the Memosprite Skills size their damage from ("…of Evey's Max HP") when that unit is not the owner. Two different names leave the memosprite unnamed ("Memosprite"), and so does a reader that is told no owner in the second case: nothing is guessed. She is then on the field from the start (`SUMMONS_ASSUMED.unsummoned`), and the card says that no sentence summons her.

### ASSUMED readings added (all in `SUMMONS_ASSUMED`, `fight/summons.ts`, each with its reason)

| Name | Reading |
| --- | --- |
| `helperShare`, `helperSpd` | The share and SPD of a named summon with no damage on its page (2.0.1's numbers). Never added to a summon that has amounts. |
| `unstatedSpd`, `ownerSpd` | A summon with listed damage and no stated SPD acts at its owner's SPD. A share of "its owner's SPD" is taken of the SPD the owner plays at. |
| `hpDamage` | A hit the page sizes from a summon's Max HP keeps the stage 1 conversion at the Max HP its owner's own page gives them, and moves in proportion to the Max HP the owner has in the fight. The summon's unit has the stated share of that Max HP. Reason: the mode publishes HP Amplification, not HP points, and the engine's base HP is itself ASSUMED. |
| `gone` | A summon whose page says it disappears when its owner is knocked down is gone for the rest of the fight: the page summons it once and names no way back. |
| `unable` | "When X is unable to take action, its summon is also unable": the summon's turn passes while its owner is Frozen, the only such state the fight has. |
| `advance` | "After the summon takes action, advances its owner's action by 50%": the owner's next turn comes sooner by that share of one interval of theirs, never before the present moment, after each turn on which the summon attacked. |
| `counted` | Strength in Numbers counts every memosprite that has arrived, wherever its owner stands. A summon that is no memosprite, a Bond's helper and Aha are not counted. |
| `extraTurns`, `extraTurnGain` | At most one extra turn after each ordinary turn. The end of an extra turn brings the points too. |
| `bondPower` | Each point of Summon Power adds 25% to what the kit summons of the Bond's members deal (as in 2.0.1). |
| `healing`, `tallyTarget` | The healing tally is the healing its owner and it give, as the fight applies it, without overheal. Every enemy takes the stated share. |
| `arrival` | A summon a Skill row summons arrives with its owner's first turn move, one an Ultimate row summons with the first Ultimate, any other at the start. When rows of both kinds summon it, it arrives once, with whichever is used first. |
| `ownerAbility` | "After its owner uses an ability": once per turn of its owner, at its end. |
| `skillChoice` | Which Memosprite Skill a turn uses when the page has several. |
| `evey` | Second revision. For Evernight's memosprite Evey only, and only for a value her owner's page does not state: Max HP 50% of Evernight's, 200% of Evernight's SPD (at every star), 8 "Memoria" at the end of her turn, an extra turn at 16. Source: hsr.nanoka.cc/currency/role/1413, an unofficial site, one-star values, not the HSR Wiki. Each value is applied on its own. The summon's note and `SummonDef.assumed` name the values that stand on it; no sentence is claimed for them in the coverage record, and since the third revision the reason given for her Max HP hits says the share is ASSUMED when it is. |
| `unsummoned` | Third revision. A page with Memosprite Skills and no sentence that summons anyone: the memosprite is on the field from the start, under the name the rest of the page calls it. With no name, or two, it is fielded as "Memosprite" and gets no value kept for a named one. |

`gatedShare` is gone (and `MOVES_ASSUMED.memospriteShare` with it): a memosprite that only acts in a state the fight does not keep no longer acts on a schedule of the simulator's own.

Also `MOVES_ASSUMED.splash` (`moves.ts`): "50% of the DMG dealt to the primary target to adjacent targets" is that share of the hit's listed amount, taken by each living enemy beside the one hit. The page words it as a share of the damage really dealt.

### Unresolved, and reported as such

- **Hyacine.** Little Ica's tally is played from the fight's own heals, but those heals are the ASSUMED healing share of `kits.ts`, not the amounts on her page, and Little Ica gives none itself: its own healing ("Take Sky in Hand") is part of that approximation. The stacking 50% DMG for Little Ica is NOT PLAYED. With nobody hurt the tally is empty and Little Ica deals nothing (tested).
- **Castorice.** "Newbud" is not kept, so Netherwing never uses "Wings Sweep the Ruins", never disappears and is never summoned again. Caught in Recollection is therefore charged once for it, at the start.
- **Robin • Summeretto.** Vibes and "Fever" are not kept. Drummie and Paddie never arrive. The Songbirds are fielded and counted (Caught in Recollection is charged when they arrive), take no turns and deal nothing. Their damage is a gap until the fight keeps "Fever": no schedule stands in for it. The countdown, the Vibes it deducts and Robin not taking turns in "Fever" are NOT PLAYED. The offline roster's Robin page has no sentence about "Fever", so the Songbirds of that fixture still act; that is the fixture's wording, not evidence.
- **Jing Yuan.** Lightning-Lord always has its initial 3 Hits Per Action and initial SPD. The extra hits after a Skill or Ultimate, +20 SPD per extra hit, the CRIT DMG at 6 hits and the Skill Point the advance sentence recovers are NOT PLAYED. Whether Lightning-Lord comes back after Jing Yuan's revive is not on the page: it does not (ASSUMED).
- **Topaz & Numby.** Numby's 50% advances and "Windfall Bonanza!" are NOT PLAYED. "Proof of Debt" is not kept: Numby's target is the weakest enemy (ASSUMED).
- **Lingsha.** "Fuyuan's Ward" (an ally under 50% HP), Fuyuan's 20% advance and the 10 Energy after it attacks are NOT PLAYED. The healing in Fuyuan's action is Lingsha's ASSUMED kit heal, not Fuyuan's.
- **Clara.** Every attack on an ally is answered. The page grants 4 "enhanced Counter Charge" with the Ultimate and does not say a Counter uses one up, so charges are not counted (ASSUMED, said in the coverage record). "Counter Suppression" (+300%) and "Mark of Counter" are NOT PLAYED.
- **Evernight.** The HP Evey's turn consumes, the healing from it, "Darkest Riddle" and the CRIT bonuses are NOT PLAYED. Evey's hits follow Evernight's Max HP in proportion; they are not a percentage of HP points (see `hpDamage`).
- **Dan Heng • Permansor Terrae.** The fight designates no "Bondmate". Souldragon arrives with his first Skill and deals its ATK-sized hit. The part sized from the Bondmate's ATK, the ATK the Bondmate gains and the 15% advance are NOT PLAYED. The Shield his Skill gives is the kit's ASSUMED share, given by him at the start and after every third action of his; the stated amount, the 3 turns and the stacking up to 300% are not used. Souldragon gives no Shield and dispels nothing: both are NOT PLAYED, and so are the two sentences on how the Shields stack (in the fight a new Shield replaces a smaller one). A Bond's character is assembled apart from the squad's own fighters, so nothing his kit would add to the squad's stats is played. Since the second revision the coverage record lists him as a character of his own, with the page group the fight gives him, and reports the hit and the Bondmate's Additional DMG as two effects of the one sentence.
- **Frontend and Backend Shutdown.** A fielded summon is treated as On-Field for both, as the stage 1 helpers were. The pages do not say which side a summon of an Off-Field owner is on.
- **Height and the Summon Bond rows** stay listed as NOT PLAYED (tested beside a kit that has a summon).

### Tests

`cw-fight-summons.test.ts` (44 tests, and 2 more with `CW_PACK`; 41 after the second revision, 38 after the first, 28 before it). Amounts are worked out by hand in the comments, in flat fights against walls, from invented pages (`STAGE2_SYNTHETIC`) and the offline roster.

| Test | What it checks |
| --- | --- |
| One record per summon (8 tests) | A summon's own action is the summon's and a Skill its owner uses stays the owner's. Hits Per Action, an action without a subject, a sentence that goes on from the action. A Counter given to the summon. The single ASSUMED share. A memosprite's stated values, the offline Evey apart from an invented page. A memosprite whose damage cannot be played. Named copies of a group, and the ones never fielded. Summon Bond and Height rows still visible. The coverage record's reason for each kind of sentence. |
| The fight, hand-calculated (16 tests) | By owner and time: a summon on its own clock; 3 hits per action; an action on all enemies; a Counter from the summon and none from its owner; the share for adjacent targets, at random and as a Counter; the action repeated with the owner's Ultimate; the ASSUMED share and nothing without the squad's figure; Evey (half Max HP, 200% SPD, 8 points, extra turn at 16, all other targets); an invented memosprite with a page's own numbers; one extra turn per ordinary turn however many points a turn brings; the healing tally (20%, half cleared, nothing at zero healing); Little Ica of the offline roster. Added by the revision: the tally's attack with Summon Power 1.25 (damage ×1.25, tally and heals unchanged), under Frontend Shutdown (first attack 1, then whole) and Stalled on Repeat (one attack of 1, the next whole); Evey at 1,000 and 2,000 Max HP with the same ATK hit (55 and 110, unit Max HP 500 and 1,000) and with the hit varied instead; a summon that disappears with its owner's knockdown and is not summoned again; a summon whose turn passes while its owner is Frozen; a summon's action advancing its owner's turn while a second ally's turns stay at 125 and 250. |
| Arrival and Caught in Recollection (3) | Nothing before arrival; a memosprite that only acts in "Fever" never acts; 5 Action Value when a memosprite arrives, none for a summon that is no memosprite or is never fielded. Added: a memosprite that a Skill and an Ultimate both summon arrives once, with a charged Ultimate at 62.5 before the countdown of 65 ends, and the penalty then ends the fight before the Ultimate's hit. |
| The squad (8) | The named summon in place of the Summon Bond's helper, one unit, with Summon Power. One summon under two names fielded once. The penalty in an assembled fight. Strength in Numbers: 15% as a stat, no 25% for four On-Field characters and five ordinary summons (assembled), and in the fight the 25% from the arrival of the ninth On-Field character or memosprite on, with an ordinary summon and Off-Field characters not counted. Twin Dragons' Call assembled: Imbibitor Lunae alone answers after 5 attacks, Permansor Terrae has no Counter, Souldragon is his unit and acts every 10000/220. Summon Bond rows: the same fight with and without the rows, with and without the Bond. A memosprite's Max HP and hits with another kit's 30% Max HP beside its owner. |
| Whole roster (1, and 1 more with `CW_PACK`) | Every position at 1 to 4 stars: the kit, the profile and the move reader name the same summons; each is fielded once under one name; every hit goes through an effect of the actor that dealt it; one penalty per memosprite arrival. |
| Kit sizing (2) | A summon's listed hits are part of its owner's kit, by hand (1 + 7.2). The ASSUMED share, the tally and a summon that deals nothing are not. |

Elsewhere: `currencywars-run.test.ts` (the owner-side memosprite test, corrected, see below), `cw-report-oracle.test.ts` (one test extended: each summon is one unit with one owner, arrives once, acts only after that, its points add up, an Ultimate-triggered action stands at an Ultimate of its owner, a Counter's other hits land beside the attacker; twelve damaged records are refused by name; the revision added the rule for a `dismiss` event (once, after arrival, at its owner's knockdown, nothing from the unit afterwards), five damaged records for it, and readings of the advance, the Ultimate arrival and the Strength in Numbers count from the events alone), `cw-saved-run.test.tsx` (new test: a fight with a memosprite loads unchanged, and a damaged `summon` or `resource` event, kind or owner is refused; the revision added the same for `dismiss`), `cw-coverage.test.ts`, `cw-golden-stage2.test.ts`.

**Tests that encoded a defect, corrected in the revision.** Three: the Strength in Numbers test expected +40% for four On-Field characters and five ordinary summons, and now expects +15% and no fight bonus. The arrival test expected the gated Songbirds-style memosprite to attack on every second turn, and now expects no turn and no hit. `currencywars-run.test.ts` expected `MOVES_ASSUMED.memospriteShare` and scaled hits for a gated memosprite, and now expects the gate's name and the sentence as unplayed.

**A test that encoded the defect, corrected.** `currencywars-run.test.ts`, "a memosprite's skill is its owner's turn move…" expected the memosprite's four hits in its owner's turn move, the memosprite's SPD as its owner's and, for a gated memosprite, hits scaled to half. It now expects the owner to have no such move and the memosprite's record to hold them once, and is renamed.

### Working records

`golden-fights.json`, `clear-rates-stage1.json` and `baseline-2.0.1.json` were not written and replay unchanged: no character of the stage 1 fixture pack has a summon or memosprite on its page. The smart autoplay clear rate for seeds s0 to s39 is therefore what it was before this task.

`golden-stage2.json` was rewritten with `CW_GOLDEN_UPDATE=1`. It went from 15 fights to 26. Twelve are unchanged. Three changed, each for a stated reason:

| Scenario | What moved | Reason |
| --- | --- | --- |
| `s2-evernight-other-targets` | Units Front + Evernight became Front + Evernight + Evey. Evernight dealt 11,866 before; now Evey deals 16,732 and Evernight 3,151. | Evey is its own actor with real points and extra turns, and Evernight acts at her own SPD with the typical attack instead of at Evey's 200% with Evey's hits. Before, the points were averages inside Evernight's turn move. |
| `s2-castorice-random-hits` | Castorice dealt 16,433 before; now Netherwing deals 12,313 and Castorice 3,546. | The offline fixture types Netherwing's row "Memosprite Skill", so Netherwing deals it on its own turns and Castorice keeps the typical attack. (The wiki types that row "Memosprite Talent", used at a "Newbud" limit: there Netherwing deals nothing.) |
| `s2-ashveil-follow-up` | Ashveil's typical attack went from 400% to 356%, and her damage from 5,387 to 4,917. | The typical attack is the median of the roster's own turn moves. Evernight's and Castorice's no longer carry a memosprite's hits, so the median of the offline roster fell. Ashveil has no summon. |

**Revision after review.** `golden-stage2.json` was rewritten once more with `CW_GOLDEN_UPDATE=1`. It went from 26 fights to 31. Thirteen are unchanged, thirteen changed, five are new. The scenario helpers now state the Max HP a summon's owner is sized with (`summons.hp`, equal to the Max HP the scenario gives), so a hit sized from Max HP stays the listed amount in the old scenarios; `s2-memosprite-max-hp` is the fight where the two differ.

| Scenario | What moved | Reason |
| --- | --- | --- |
| `s2-castorice-random-hits`, `s2-summon-own-turns`, `s2-summon-hits-per-action`, `s2-summon-counter`, `s2-summon-assumed-share`, `s2-memosprite-extra-turn-limit`, `s2-summon-splash`, `s2-summon-with-ultimate` | The recorded input only: the owner's `summons.hp`. The fight is identical, event for event. | The scenario states its Max HP reference (point 6). |
| `s2-evernight-other-targets`, `s2-memosprite-points-extra-turn`, `s2-memosprite-healing-tally`, `s2-memosprite-wins` | The same input field, and the memosprite's unit Max HP from 1 to 750 (half of its owner's 1,500). The events are identical. | The memosprite has the stated share of its owner's Max HP (point 6). |
| `s2-memosprite-arrivals` | "Summer Chorus" no longer attacks: cleared 58.8% to 14.5%, 58 events to 36, 4 breaks to 2. Its unit Max HP is 1,050, and the kit line and `about` say it never acts. | It only acts in "Fever", which the fight does not keep; the every-second-turn schedule is gone (point 7). |

New: `s2-memosprite-max-hp` (owner at 3,000 Max HP against the page's 2,000), `s2-summon-leaves-and-advances` (the summon advances its owner, and disappears at the owner's first fall at 159.6), `s2-memosprite-ultimate-first` (arrival and penalty with the Ultimate at 49.6), `s2-memosprite-tally-suppressed` (Summon Power, Frontend Shutdown, Stalled on Repeat) and `s2-strength-in-numbers` (the 25% from 62.4, when the ninth arrives).

`golden-fights.json`, `clear-rates-stage1.json` and `baseline-2.0.1.json` were not written by the revision either and replay unchanged in the suite.

Before the revision, eleven fights were new: `s2-summon-own-turns`, `s2-summon-hits-per-action`, `s2-summon-counter`, `s2-summon-assumed-share`, `s2-memosprite-points-extra-turn`, `s2-memosprite-extra-turn-limit`, `s2-memosprite-healing-tally`, `s2-memosprite-arrivals`, `s2-memosprite-wins`, `s2-summon-splash` and `s2-summon-with-ultimate`. Each has its `about` line in `scenarios-stage2.ts`.

### Coverage counts

Sentences by status, at one star, on the commit before this task and now. Nothing became "played": each summon sentence that is played depends on at least one ASSUMED reading, which the record names.

| Pack | | Played | Partly played | NOT PLAYED | Description |
| --- | --- | --- | --- | --- | --- |
| Offline roster (48 sentences) | before | 2 | 12 | 34 | 0 |
| | after (first version and revision alike) | 2 | 17 | 29 | 0 |
| Local snapshot (1,172 sentences) | before | 7 | 358 | 693 | 114 |
| | after the first version | 7 | 364 | 687 | 114 |
| | after the revision | 7 | 368 | 683 | 114 |
| Local snapshot with Dan Heng • Permansor Terrae (1,183 sentences) | after the second revision | 7 | 375 | 686 | 115 |
| | after the third revision | 7 | 367 | 694 | 115 |

On the snapshot 14 sentences moved from NOT PLAYED to partly played: Evey's points, extra turn and the skill that uses the points up; Lightning-Lord's and the Songbirds' summoning and stated values; Numby's SPD; Little Ica's tally, its 0 SPD and its acting after Hyacine. Eight moved from partly played to NOT PLAYED, because the owner-side approximation that claimed them is gone: Fuyuan's Ward and its 20% advance, Numby's two advances, Clara's two "Mark of Counter" sentences and "Counter Suppression".

The revision moved eight more on the snapshot, counted again from the local copy. Six from NOT PLAYED to partly played: Lightning-Lord disappearing and being unable to act with Jing Yuan (On-Field), its 50% advance of Jing Yuan (both positions), Numby disappearing with Topaz (On-Field), and Hyacine's Ultimate summoning Little Ica. Two from partly played to NOT PLAYED: the Songbirds' Max HP and SPD sentence and their "Chirrup Quartet" damage, which the fight no longer plays. From the commit before the task to now: 19 sentences from NOT PLAYED to partly played and 9 the other way.

The second revision moved no sentence of the roster. It added the eleven sentences of Dan Heng • Permansor Terrae's group, which the record had never listed: 7 partly played, 3 NOT PLAYED and 1 description, so the snapshot's total went from 1,172 to 1,183 and its characters from 60 to 61. Partly played: his 160% SPD; the Skill sentence that designates the "Bondmate" (the designation and the ATK are NOT PLAYED, the Shield is the kit approximation); the two Shield-stacking sentences and Souldragon's dispel-and-Shield sentence (kit approximations); summoning Souldragon with its stated SPD; and Souldragon's Follow-Up ATK, where the hit sized from his ATK is partly played and the Additional DMG sized from the Bondmate's ATK is NOT PLAYED. NOT PLAYED: the automatic target selection, the rule that the "Bondmate" is the most recent target, and the 15% advance from the Bondmate's attacks. The offline roster keeps its 48 sentences: its page of Imbibitor Lunae has no group in his name, so he is listed there with that reason and no sentence. The per-sentence record of every star was compared before and after on the snapshot and on the offline roster: only his sentences differ.

The third revision moved eight sentences of the snapshot from partly played to NOT PLAYED, and none the other way. Each had been claimed because the kit reader recognised it, although no fight is changed by it. Four are Dan Heng • Permansor Terrae's: the two sentences on how his Shields stack, and Souldragon's dispel-and-Shield sentence (now two effects, both NOT PLAYED); his count is 4 partly played, 6 NOT PLAYED and 1 description. Four are the roster's, found by the same check and corrected with it: Aventurine's "Fortified Wager" stacking sentence (both positions), Imbibitor Lunae's "Summon" and "Healing" options of "Chorus of Hundred Forms", which were claimed for a Shield stat nothing reads, and Robin • Summeretto's own 50% advance on leaving "Fever". The per-sentence record of every star was compared before and after: these eight differ on the snapshot, at every star, and nothing differs on the offline roster (2 / 17 / 29 / 0).

### Corrections after review

The review of the first version listed ten blocking points. Each was reproduced from its description, fixed, and given a regression test that fails on the old behaviour. None was disputed.

| # | Point | Fix | Regression |
| --- | --- | --- | --- |
| 1 | Dan Heng • Permansor Terrae read Imbibitor Lunae's rows: both answered with the 7-hit Counter and Souldragon never appeared. | `infoOf` (`fight/squad.ts`) gives him the page group that carries his name and its summary; a page without such a group gives him no rows. The Skill that designates the "Bondmate" brings Souldragon in. The move reader no longer takes a hit "of the Bondmate's ATK" as his. | Assembled Twin Dragons' Call fight in `cw-fight-summons.test.ts`. |
| 2 | Strength in Numbers counted ordinary summons and helpers, before any arrived: +40% with no memosprite. | 15% is the squad stat. The 25% is given by the fight while On-Field characters and arrived memosprites are more than 8, checked at the start, at each arrival and at each disappearance (`engine.ts`, `FightIn.strengthInNumbers`). | Two tests; the test that expected +40% is corrected. Golden `s2-strength-in-numbers`. |
| 3 | Summon Bond rows still changed combat through the generic kit reader (a 12% heal for Evernight On-Field, 4% squad DMG from Cyrene's row). | `kits.ts` lists those rows and reads nothing from them. | Night Warden: the kit, and assembled fights with and without the rows, with and without the Bond. |
| 4 | The tally attack never ended a Shutdown or Stalled on Repeat. | The tally attack clears both flags like every other attack (`engine.ts`). | Frontend Shutdown and Stalled on Repeat, by hand. Golden `s2-memosprite-tally-suppressed`. |
| 5 | The tally's damage ignored Summon Power. | The multiplier is on the damage once; the tally and the half that is cleared are unchanged. | Summon Power 1.25: 500 and 750 against 400 and 600, same heals and tally. |
| 6 | Evey always had 1 Max HP and her Max HP hits followed only her owner's ATK hit. | The unit has the stated share of its owner's Max HP, and a hit sized from Max HP moves in proportion to that Max HP (`SUMMONS_ASSUMED.hpDamage`). The assembler states the reference, the Max HP of the owner's own page. | Owner Max HP and ATK hit varied one at a time; assembled with another kit's 30% Max HP. Golden `s2-memosprite-max-hp`. |
| 7 | "Fever" was replaced by an every-other-turn schedule. | The gate is kept: such a memosprite is fielded, takes no turns and deals nothing, and the coverage record and the card say why. `gatedShare` and `memospriteShare` are removed. | The arrival test, corrected; `currencywars-run.test.ts`, corrected. Golden `s2-memosprite-arrivals` moved. |
| 8 | A summon went on acting after the knockdown its page says removes it. | The reader keeps "disappears when its owner is knocked down" and "unable to act when its owner is"; the fight removes the unit at the killing blow (a `dismiss` event, persisted and shown) and lets its turn pass while its owner is Frozen. | Knockdown, revive and no return; the Frozen owner. Oracle rule and damaged records. Golden `s2-summon-leaves-and-advances`. |
| 9 | Only one of two summoning rows was kept, so a charged Ultimate did not bring the memosprite. | A summon keeps every occasion its rows give (`also`); the first one used brings the single instance. | Charged Ultimate under Caught in Recollection with a countdown of 65. Golden `s2-memosprite-ultimate-first`. |
| 10 | "After Lightning-Lord takes action, advances Jing Yuan's action by 50%" advanced another ally on Jing Yuan's turns. | The sentence is the summon's: after each turn on which it attacked, its owner's next turn comes sooner by the stated share. `summonPace` keeps the generic advance from reading it. | Timing by hand with a second ally whose turns do not move. |

### Corrections after the second review

Two blocking points. Both were reproduced, fixed and given regressions. Neither was disputed.

| # | Point | Fix | Regression |
| --- | --- | --- | --- |
| 1 | The supplied one-star values for Evey existed only as sentences of the offline fixture. With the extra-turn sentence missing from Evernight's page, no extra turn was read, every Memosprite Skill became a move of every turn, and the skill that "consumes all" took the points on each ordinary turn. With the SPD and resource sentences missing she acted at 100% SPD and held no points. | `SUMMONS_ASSUMED.evey` holds the four values with their source. `readSummons` takes the owner's name and fills each value on its own when no sentence states it, for the memosprite Evey of Evernight only; `SummonText.assumed` and `SummonDef.assumed` say which. `moveSet` passes the owner on (the fight, the kit reader, the coverage record and the data check all name it), so they read one page the same way. The note on the card marks each such value ASSUMED and names the source. | `cw-fight-summons.test.ts`: the reader with each sentence left out in turn, the stated values kept, three stars, another owner's name and no owner; and fights by hand: stated 160% SPD and 6 points with the ASSUMED turn at 16 (Dew only at 187.5, 18 points used up once), the bare page equal to the offline roster's Evey hit for hit, a missing SPD alone, and the same rows under the name Eve. Both fail with the fallback switched off (checked, then restored). |
| 2 | The coverage record iterated the pack's roster only. Dan Heng • Permansor Terrae is not on it, so his Skill and "Of Virtue, Forms Unfold" appeared nowhere although Souldragon attacks in the assembled fight. | `coverageOf` adds the character Twin Dragons' Call summons when the roster has Imbibitor Lunae and not him, at the cost and position the Bond uses (`combat.ts` `twinDragon`, now the one place both take him from), and reads every character through `infoOf`, as the fight does. `CharacterCoverage.via` says where he comes from. A sentence with Souldragon's hit and the Bondmate's Additional DMG is two effects, each with its amount and the sentence's target; the designation, the Bondmate's ATK and the advance have their own NOT PLAYED reasons. His three unplayed base stats are marked ASSUMED: they are his source's figures. The app's roster audit and the generated roster table show him. | `cw-fight-summons.test.ts`: the record against the assembled fight's second ally (name, position, cost, summon), the seven fixture sentences one by one, the two effects of the hit sentence, counts by difference, a page without his group, a roster without Imbibitor Lunae, a pack that lists him with a page of his own, and the base stats. `cw-coverage.test.ts`: the offline roster lists him without a sentence, totals with the two-group page, the generated table's row and the roster audit opened on him. With `CW_PACK`: an assembled fight from the snapshot's page (Souldragon owned by him, 220 SPD, arriving with his first turn, 100% of his ATK to both enemies on each of its turns) and his eleven sentences in the record. |

Also changed: `cw-docs.test.ts` compared the whole record with the starting identities and expected exactly 60 characters when run against the snapshot the starting record was taken from. It now compares the roster's own sentences with the starting identities, in order, expects 60 roster characters and names the one summoned character beside them. The offline part of that test is unchanged and still passes: the offline roster gained no sentence. The whole-roster summon test now also plays the summoned character and names the owner when it reads moves.

No working record moved: `golden-stage2.json`, `golden-fights.json`, `clear-rates-stage1.json` and `baseline-2.0.1.json` were not written and replay unchanged.

### Corrections after the third review

Two blocking points and one minor one. All three were reproduced on the local snapshot, fixed and given regressions. None was disputed.

| # | Point | Fix | Regression |
| --- | --- | --- | --- |
| 1 | With only the first sentence of Evernight's Talent removed, nothing on the page summoned anyone, so the reader fielded a nameless "Memosprite": Max HP 1, its owner's SPD, and "grants memosprite Evey an extra turn" played as a 35% action advance for another ally. | `readSummons` names an unsummoned memosprite from the rest of the page (`memospriteName`, `SUMMONS_ASSUMED.unsummoned`): the word "memosprite" before a name, else the unit the Memosprite Skills are sized from when the owner is known and it is not the owner. The supplied values then apply as for any page of Evernight's: here the Max HP share and the SPD, while the page's own 8 "Memoria" and extra turn at 24 are kept. Because she is a named, fielded summon again, the extra-turn sentence is hers and no ally is advanced. | `cw-fight-summons.test.ts`: the reader on that page (name, the two stated and the two supplied values, no advance in the kit, the card's note), with another owner and with none, with the whole Talent gone, and five invented pages where nothing may be guessed; and a fight by hand with a second ally: Evey at 200 SPD and half Max HP, Rain 55 at 50, 100 and 150, the extra turn at 150 using 24 points (316.8 and 158.4 on each other enemy), both allies acting once at 100, no advance. |
| 2 | The record called Permansor Terrae's Shield stacking and Souldragon's dispel partly played through kit approximations that never reach his fight. | A kit line now records where each recognised effect goes (`kits.ts` `KitReach`): the profile, a stat for the squad, a stat for the character alone, or a summoning. The record claims a line only for what reaches the fight: the profile always; a squad stat only for one of the squad's own fighters, not for a character a Bond summons (`fight/squad.ts` adds up the roster's kits only); a stat for the character alone never, because nothing reads `KitEffect.self`. "…dispels 1 debuff(s) … and provides … a Shield" is two effects. `kits.ts` no longer gives an owner a Shield from a sentence that is a fielded summon's own action, so his played Shield comes from his Skill's sentence alone. No fight in the snapshot or the fixtures changed by that: he is the only kit with such a sentence, and his Skill states a Shield too. | `cw-fight-summons.test.ts`, on his group with the real page's Shield sentences: the assembled fight has his Shield at 0 and 187.5 and none from Souldragon; leaving out the stacking sentences, the dispel, Souldragon's Shield, or all of them gives the same fighters and the same events; leaving out his Skill's Shield removes every Shield although Souldragon's sentence stays; the record's status and reason for each of the five effects; and, for contrast, the 2% mitigation a dispel gives when the same rows belong to a fighter of the roster. The seven-sentence fixture, `cw-coverage.test.ts` and the snapshot test are corrected to the new statuses and counts. |
| 3 (minor) | The reason for Evey's Max HP hits said "the stated share of its owner's" when the share was the supplied fallback. | The reason reads `assumed` and says the share is ASSUMED, with the percentage and the source. | Both wordings, in the test of the supplied values. |

Tests that encoded the over-claim, corrected: the seven-sentence Permansor Terrae record in `cw-fight-summons.test.ts` and `cw-coverage.test.ts` expected the dispel as "kit-approximation" (now NOT PLAYED: 3 partly played, 3 NOT PLAYED, 1 description, and the generated table's row `0 | 3 | 3 | 1`), and the snapshot test expected 7 / 3 / 1 for his eleven sentences (now 4 / 6 / 1).

No working record moved: `golden-stage2.json`, `golden-fights.json`, `clear-rates-stage1.json` and `baseline-2.0.1.json` were not written and replay unchanged.

### Verification

Third revision, run on 2026-12-18 on its final files: `tsc --noEmit` clean, `eslint src` clean, and the whole suite through the coordinator's command: 46 files, 697 tests passed, 2 skipped (the two that need the snapshot), none failed. With `CW_PACK` set to the local snapshot the Currency Wars tests all passed (699 passed, 1 skipped, of 701). The six new or corrected tests were also run against the second revision's code and all six failed there. One test outside Currency Wars is sensitive to how busy the machine is: `warp-simulator.test.ts`, "long-run rates…", simulates 300,000 pulls under the default 5-second limit. It takes 3.3 seconds alone and 4.6 in the passing run, and timed out at 5.4 to 5.6 seconds in three other full runs made while other sessions kept the processor at about 76%. This task changed nothing it uses, and it was left as it is. The end-to-end tests were not run.

Second revision, run on 2026-12-18 on its final files: `tsc --noEmit` clean, `eslint src` clean, and the whole suite through the coordinator's command: 46 files, 694 tests passed, 2 skipped (the two that need the snapshot), none failed. With `CW_PACK` set to the local snapshot: 46 files, 697 passed, 1 skipped. Both Evey regressions were run with the fallback switched off and failed; the file was restored. The end-to-end tests were not run.

First revision, run on 2026-12-18 on its final files: `tsc --noEmit` clean, `eslint src` clean, and the whole suite through the coordinator's command: 46 files, 690 tests passed, 1 skipped (the measurement that needs the snapshot), none failed. With `CW_PACK` set to the local snapshot the whole suite passed as well: 46 files, 692 tests, 1 skipped. Three of the fixes were also checked by undoing them one at a time (the Summon Bond rows, the tally's flag clearing, the tally's multiplier): the matching regression failed each time, and the files were restored.

### Not checked, and open points

- **The snapshot is not in the repository.** The coordinator's run plays the offline roster only. The twelve real pages were audited here from the local copy; anyone without it cannot repeat that part.
- **Values above one star** were checked for the reader (SPD by star, the share by star) and through the roster test's structure checks at 1 to 4 stars. Damage amounts were worked out by hand at one star, and at three stars for one SPD.
- **Dan Heng • Permansor Terrae and Souldragon** are fixed by the revision (point 1) and tested on an invented two-group page. Since the second revision a test assembles the fight from the snapshot's page when `CW_PACK` is set (Souldragon owned by him, 220 SPD, 100% of his ATK to every enemy); without the snapshot that test is skipped and only the invented page is played.
- **Other advances that are still not played.** Fuyuan's 20% on Lingsha's Skill, Numby's two 50% advances and Souldragon's 15% are NOT PLAYED. Two generic owner-side advances that are not summon sentences were not touched: Imbibitor Lunae's "extra turn" sentence and Robin's "her action advances". Since the third revision the record says NOT PLAYED for Robin's: the kit reader notes it as a stat for the character alone, which nothing reads.
- **`KitEffect.self` is read by nothing** (third revision, found while checking the Shield claims). The kit reader still fills it (a Shield for the character alone, the character's own action advance) and no fight, estimate or screen uses it. It is now documented as such and never claimed; removing or playing it was left alone.
- **Healing in a summon's own sentence is still its owner's.** A Shield in a summon's own sentence no longer gives its owner the kit's Shield, but healing does: Little Ica's, Netherwing's and Fuyuan's healing sentences still set their owner's ASSUMED heal, as listed under Hyacine and Lingsha above. Changing that would move Hyacine's tally and the fights recorded for it, so it was not done here.
- **A dispel for the squad's own fighters** is still the kit reader's ASSUMED 2% mitigation for the squad. The record's claim for it on other characters' sentences (Natasha, Huohuo, Lingsha) was not re-examined in this revision.
- **What a kit summon now takes from its owner.** A kit summon's damage reads the Strength and DMG its owner earns during the fight (Light Rail, Early Push, the Quintet, Delayed Returns, Strength in Numbers), because it is sized from its owner's hit. Before the revision a summon read none of it.
- **The squad's summon count** (`CombatCtx.summons`) is still computed and no rule reads it now.
- **Strength in Numbers ending.** The 25% ends if the count falls back to 8 or less. No page in the snapshot has a memosprite that disappears, so that branch is not reached by any test.
- **The three generated documents** (`CURRENCY_WARS_ROSTER_AUDIT.md`, `CURRENCY_WARS_MISSING_AND_ASSUMED.txt`, `CURRENCY_WARS_INVESTMENT_COVERAGE.md`) were not regenerated. Their generated blocks still hold two reasons this task removed ("The owner carries memosprite damage…", "a memosprite passive"). The last task of the stage regenerates them from the snapshot of record. They will then also gain Dan Heng • Permansor Terrae's row and his eleven sentences (second revision). The new `SUMMONS_ASSUMED` readings, `evey` included, are listed in this document and in the code, not yet in the gaps file.
- **The unofficial site's Evey page** was not opened in this task. Its four supplied values are in `SUMMONS_ASSUMED.evey` as given in the stage's research notes, and are played only for a sentence Evernight's page lacks. No page in the snapshot lacks one, so on the snapshot nothing stands on them; the partial pages are test pages made from the offline roster's rows.
- **`BattleView.tsx`** was exercised through its tests only. End-to-end tests were not run. The `dismiss` line and the summon list ending at it were not looked at in a browser.
- **Balance.** Kit sizes moved for every owner above (for example Castorice Off-Field now measures 0.50). Nothing was retuned; stage 3 does that.

## Task 5: team buffs and enemy debuffs with real timing and recipients (suggested task 7)

Every claim below was read in the code or measured by a test run on 2026-12-18. Where something could not be checked, it says so.

### What was wrong

- **An average instead of an effect.** `kits.ts` turned a sentence like "Increases DMG taken by all enemies by 30%" or "DMG dealt by the ally squad increases by…" into a permanent stat for every character of the squad at an assumed share of the fight (`KIT_ASSUMED.uptime`, 0.6). Chance, duration, who has it and whose turns count were not read. Other sentences of the same kind were not read at all, because their wording missed the reader's patterns: Black Swan's Talent, Hysilens's Skill, Robin's "Aria", Mydei's Slot 1 bonus and Cipher's "Weaken" changed no fight.
- **Invented damage for mechanics a fight does not have.** A DEF reduction or DEF ignore gave the whole squad DMG Amplification of half its amount at that uptime, while the coverage record said "Enemy DEF reduction is not simulated". The words "deal DMG to all enemies" in a sentence about spending Skill Points made the character's attacks hit every enemy. A sentence about stacks on an enemy gave its owner a ramp of their own damage (12% per attack up to 96%).
- **A bonus with nothing to add to.** `fight/assemble.ts` passed a character's starting Strength and DMG Amplification (`FighterIn.initial`) only with the Astral Express, the Quintet Joint or a timed rule. In any other fight a "DMG dealt" bonus would have been applied to a character as if they had no DMG Amplification at all.

### What changed

| File | Change |
| --- | --- |
| `fight/teamEffects.ts` (new) | `readTeamEffects`: one shape per sentence form of the 4.7 pages, matched as a whole sentence, each an effect only when the page also says what applies it. `createTeamEffects`: the fight-local state (who has what, stacks, turns left) with three questions for the damage calculation: `dealt(attacker)`, `taken(enemy, dot)`, `weakened(enemy)`. `TEAM_ASSUMED`: every reading the pages leave open, each with its reason, named by the effects that lean on it. `describeTeamEffect`: the line on the character card. |
| `engine.ts` | `Profile.effects`, `FighterIn.slot`. The state is created per fight with the fight's own generator. It is told when a fight starts, when a character enters combat, uses their turn move or Ultimate, hits enemies with either, when an ally loses HP and when a summon has used a row. It is read in three places: `earned` (an ally's DMG dealt, added to DMG Amplification), `strike` (an enemy's DMG received) and wherever an enemy damages an ally (`hurt`, burns, the Self-Defense strike back). "When entering combat" is two passes: every character's entry state first, then the entering-combat attacks, so the order of the board does not decide who has the state. States count down at the start of their holder's turn; an enemy takes that turn's DoT first. Each application and each end is a `boon` line of the feed, an event kind that already existed. |
| `kits.ts` | A sentence the fight plays as a team effect goes to `profile.effects` and gives the squad no stat and no generic shape (`KitReach` "team"). `teamReading` is the one reader for the kit, the coverage record and the tests. The DEF conversion is removed. A sentence about Skill Points no longer makes attacks hit all enemies. A sentence the team reader knows and does not play is read by no generic pattern either. A sentence whose only amount is a multiple of Height gives nothing (`heightOnly`). Healing or a Shield named only in a sentence's condition is not a heal or a Shield of its owner's. |
| `fight/assemble.ts` | Every character that fights gets `initial` (their starting Strength and DMG Amplification) and, On-Field, their `slot`. |
| `fight/squad.ts`, `run.ts` | The On-Field place of each unit, from the board (empty places counted) or, without one, from the order of the On-Field entries. An effect its page replaces while a Bond is active is left out while that Bond is. |
| `fight/kitSize.ts` | A kit is sized without its team effects, as it was sized without the squad stat they replace. |
| `profiles.ts` | The character card lists each effect: trigger, base chance, stacks, turns, recipients and amount. |
| `coverage.ts` | A sentence an effect was read from gets the effect's own status and reason (`claimId` "team-effect"); a sentence the reader knows and does not play gets its reason. A clause with a DEF reduction beside a change the kit reader still approximates says both, and so does a clause with a stated amount plus a multiple of Height. A clause about Vibes that nothing plays says so by name. |

### The effect system

An effect (`TeamEffectDef`) is data: its owner, the triggers that apply it, the base chance, who has the state (its owner, every enemy standing, or each enemy hit), what it changes and for whom, the amount for its owner's star, an optional DoT-only part, stacks with the amount each further one adds, a number of turns, and the Bond that switches it off. Its status is "played" or "partly played", with the reason and the list of ASSUMED readings it stands on.

It is a typed handler of its own, beside the dispatcher's timed modifiers (`fight/abilities.ts`), and the reason is what those modifiers cannot say: they always land, last a number of turns, sit on one unit and multiply the hit. These effects need a seeded base chance, stacks, a state with no end, a DoT-only part, "every enemy of every wave" and "Slot 1" as recipients, triggers such as a hit, an HP loss or a summon's row, and an ally's bonus that is added to DMG Amplification instead of multiplying on top of it. The dispatcher's modifiers are unchanged and still multiply separately.

How the amounts enter a hit:

- **An enemy's DMG received**: the hit is multiplied by 1 + the sum of the increases on that enemy (ASSUMED: different effects add up). Not for a True DMG share or a carried overkill: those amounts were worked out with it already (`raw`), so nothing is taken twice.
- **An ally's DMG dealt or DMG Amplification**: added to the DMG Amplification the character starts the fight with and converted like it (`combat.ts` `damageFactor`, the soft cap), together with the Quintet Joint's and Delayed Returns'. A character with 50% from equipment who gets 50% more deals ×1.246, not ×1.5 (ASSUMED: one channel). A kit summon follows its owner. A Bond's helper has no DMG Amplification and gets nothing.
- **An enemy's DMG dealt** (Weaken): what the enemy deals is multiplied by 1 − the sum, for its attacks, its burns and a Self-Defense strike back.
- **A base chance under 100%** is one seeded draw from the fight's generator per enemy it could land on. At 100% or more nothing is drawn, so the fights recorded before this task replay with the same draws.

### What each character plays

Read from the dated local snapshot (HSR Wiki, Currency Wars 4.7, fetched 2026-12-18T18:19:33Z, 60 pages; not in the repository). A test lists exactly these effects and these unplayed sentences for the whole roster when `CW_PACK` names the snapshot. Amounts are by star.

| Character | Effect | Trigger and timing | Recipients and amount | Status |
| --- | --- | --- | --- | --- |
| Black Swan (Off-Field) | Talent, "Loom of Fate's Caprice" | Always, from the start of the fight | Every enemy of every wave takes 20/25/30/35% more DMG | Played |
| Cipher (Off-Field) | Talent, "The Hospitable Dolosian" | Always | Every enemy takes 30/40/50% more DMG | Played |
| Cipher (Off-Field) | "Weaken" | Each use of her Skill ("Use during action"), 120% base chance, no draw | Every enemy standing deals 10/12/15% less and takes 20/25/30% more | Partly played. The page gives no duration: it stays for the rest of the fight (ASSUMED). An enemy of a later wave is Weakened from her next Skill. |
| Hysilens (Off-Field) | Skill, "Overtone Hum: Chorus After Dark Tides" | Each use of her Skill, 100% base chance, three turns of each enemy | Every enemy standing takes 15/20/25/30% more | Partly played. Whose turns count is ASSUMED. Used again before it ends, the three turns start again and the amount is not doubled. |
| Robin (On-Field) | "Aria" | From entering combat, three of Robin's turns, counted at the start of her turns as the page says | Every character of the squad deals 50/70/90/110% more | Partly played. Her Skill row does not say when she uses it, so no later "Aria" is played. Who "the ally squad" is and the conversion are ASSUMED. It is on before any entering-combat attack of the squad, whoever is listed first (ASSUMED, `entry`). |
| Mydei (Off-Field) | Talent, "Master is King" | Always | The character in On-Field Slot 1 has 15/30/45/60% more DMG Amplification; nobody else, and nobody when Slot 1 is empty | Partly played. Slot 1 is the first On-Field place of the board (ASSUMED). While the "Counter" Bond is active it is left out, as the page says; what the page gives "Counter King" instead is NOT PLAYED. |
| Jiaoqiu (On-Field) | "Ashen Roast" | 100% base chance on each enemy her turn attack or Ultimate hits, after the hit; two turns of the enemy from the last stack | 12/15/18% more DMG received and a further 12/15/18% for DoT at one stack; 4/5/6% more of each per further stack; five stacks at most | Partly played. Her page lists no Basic ATK, Skill or Ultimate of her own, so the fight's turn attack and Ultimate stand for them (ASSUMED). What a new stack does to the duration is ASSUMED. |
| Castorice (both positions) | "Desolation Across Palms" | A stack each time an ally loses HP (Off-Field: an On-Field ally only), three stacks at most, three of her turns | Castorice deals 20/30/40% more per stack; Netherwing follows her | Partly played. What counts as an HP loss is ASSUMED: an enemy's hit that takes HP after the Shield, a burn, the HP cost of a move. |
| Sparkle (On-Field) | "Riddle" | Each Ultimate, three of her turns | Every enemy takes 6/12/18/24% more | Partly played. The further 6% × Height is NOT PLAYED: Height is not tracked. |
| Evernight (Off-Field) | "Darkest Riddle" | From Evey's first use of "Dream, Dissolving, as Dew" to the end of the fight | Every enemy takes 10/20/30/40% more; Evernight and Evey deal 60/80/100/120% more | Partly played. Stacking with other increases and the conversion are ASSUMED. |

Known to the reader and NOT PLAYED, each with its reason in the coverage record:

- Evernight (On-Field), the increase of DMG received while she is in the "Darkest Riddle" state: no row of that page puts her into the state.
- Castorice (Off-Field), the 15/25/40% more DMG received after "Wings Sweep the Ruins": the fight never uses that row, because the page ties it to "Newbud", which is not kept. On the offline roster the row is typed as a Memosprite Skill and used every turn, so there the increase is played for two turns after each use.
- Mydei's "instead" sentence, as above.
- A sentence with an amount and no trigger on its page. The reader makes no effect from it, and the kit reader gives it no stat either.

**Jiaoqiu's further stacks.** The task asked for her one-stack amounts without extrapolating growth. Her page on the snapshot states the growth and the cap itself: 4/5/6% more of each for every further stack, five stacks at most, two turns. Further stacks are played only when both sentences are on the page, at the page's own amounts. Without both, one stack's amounts are all that is played however often it is inflicted. A growth sentence without the cap is listed as NOT PLAYED with that reason, and it is not read as a ramp of her own damage (tested on an invented page, and on her real page with the cap sentence taken out when `CW_PACK` is set: 100, 112, 112). A page that states the stack's amounts and not how an enemy gets a stack makes no effect at all, and every sentence about the stack is NOT PLAYED for that reason, the growth and the cap included: 100, 100, 100 (second review; tested the same two ways).

### ASSUMED readings added (all in `TEAM_ASSUMED`, `fight/teamEffects.ts`, each with its reason)

| Name | Reading |
| --- | --- |
| `resistance`, `roll` | Enemies have no Effect RES and nobody has Effect Hit Rate: an effect lands with its base chance as written. Under 100% it is one seeded draw per enemy (per use for a state its owner gains); at 100% or more nothing is drawn. |
| `stacking` | Increases to the same thing from different effects add up. The same effect applied again starts its duration again and does not add, unless the page gives it stacks. |
| `amplification` | An ally's "DMG dealt" or "DMG Amplification" increase is added to the DMG Amplification they start with and converted like it. |
| `received` | An enemy's "DMG received" increase multiplies every hit that reaches it, except True DMG shares and carried overkill. An enemy's "DMG dealt" reduction multiplies what it deals. |
| `countdown` | A duration counts down at the start of the turn of the unit that has the state; an enemy takes the DoT of that turn start first. Robin's page states this for "Aria"; the other pages give a number of turns only. |
| `noDuration` | A state the page gives no duration stays for the rest of the fight (Cipher's "Weaken"). |
| `ownerDown` | A knocked-down owner keeps their effects, and so do the enemies they put one on. A character who takes a killing blow revives at once in this engine. |
| `squad` | "The ally squad" is every character of the squad, On-Field and Off-Field. |
| `slot1` | "On-field Slot 1" is the first On-Field place of the board. |
| `entry` | What a character gains "when entering combat" is on before any entering-combat attack of the squad is dealt, whatever the order of the board. The pages do not order that moment. |
| `order` | An effect a Skill or an Ultimate applies is on before that move's own hits; one a hit inflicts, or a move gives "after use", is on after them. |
| `stackRefresh` | A new stack starts the duration again for all stacks; at the cap a new one only does that. |
| `hpLoss` | What counts as an ally's HP loss, as listed for Castorice. |
| `standIn` | Jiaoqiu's page lists none of the moves that inflict her stack: the fight's turn attack and Ultimate stand for them. |

### Averaged bonuses removed, and the ones that remain

Measured on the snapshot, kit by kit, on the commit before this task and now (one star; the same sentences at three stars moved in proportion).

| Character | Squad DMG stat before | Now | Why |
| --- | --- | --- | --- |
| Cipher | 0.18 | none | Her Talent's 30% at the assumed uptime. Now played from the start of the fight at 30%. |
| Black Swan | 0.06 | none | DEF ignore, converted. Her 20% for all enemies was not read before and is now played. |
| Ashveil | 0.09 | none | DEF reduction, converted. |
| Welt (On-Field / Off-Field) | 0.096 / 0.156 | none / 0.06 | DEF reduction, converted. The 0.06 left is his "Weightless" sentence, still an approximation. |
| Jingliu (Off-Field) | 0.435 | 0.36 | The DEF part. |
| Mortenax Blade (Off-Field) | 0.957 | 0.867 | The DEF part of "Balefire Bind". |
| The Dahlia (Off-Field) | 0.065 | 0.005 | The DEF part. |
| Jiaoqiu, Castorice (On-Field) | a ramp of their own damage, 12% per attack up to 96% | none | The stack sentence is now the effect on the enemy, or on Castorice herself. |
| Dan Heng • Imbibitor Lunae | his attacks counted as hitting all enemies | no | The wording came from a sentence about spending Skill Points. |
| Robin • Summeretto (both positions) | an ASSUMED Shield (18%) and heal (12%) for the squad | none | Both came from the sentence that counts her Vibes, which names healing and Shields that other allies provide. No sentence of hers gives a heal or a Shield. Found in review. |
| Huohuo (both positions) | a ramp noted on a sentence of hers whose only amount is per point of Height | not from that sentence | A multiple of Height is no stated amount. Her profile is unchanged on the snapshot: another sentence still gives it. Found in review. |
| Anaxa (On-Field) | a ramp of his own damage, 12% per attack up to 96% | none | It was read from two sentences taken as one line: a stack he gains in the first, an Additional DMG in the second. Neither says his damage grows. The move reader still compiles the Additional DMG. Found in the second review, when the kit reader took the record's sentence boundaries. |

Not given real timing, and so still the kit reader's ASSUMED share of the fight, said as such in the coverage record: the "DMG received" sentences of Fugue, Topaz & Numby ("Proof of Debt"), Evanescia (Master Fox), Robin • Summeretto, Mortenax Blade and King Pom-Pom, and the "DMG dealt by the ally squad" sentences of Welt, Bailu, Luocha, Hanya and Mortenax Blade. Each depends on a state, a Zone or a mark the fight does not keep. DEF reduction (Fugue, Black Swan and the others above) and Skill Points (Sparkle, Yao Guang, Hysilens, Imbibitor Lunae) are NOT PLAYED and nothing stands in for them. Height, Vibes and the Summon Bond rows stay listed as gaps.

- **Summon Bond rows**: the reader skips every one. NOT PLAYED.
- **Height** is not tracked. Three kinds of sentence name it. Sparkle's "Riddle" is played at its stated amount without the Height part. A sentence with a stated amount plus a multiple of Height that the kit reader still averages is partly played, with the base named as an ASSUMED approximation and the Height part as NOT PLAYED: Fu Xuan's "Universal Prescience" sentence (0.06 squad DMG at one star) and Tribbie's "Numinosity" sentence in both positions (0.09 Lucky Strike DMG and 0.1152 DMG through RES PEN). Every other sentence that names Height is NOT PLAYED and gives the fight nothing: Huohuo's two, and Cerydra's.
- **Vibes** is not counted. Every sentence of Robin • Summeretto that gives, spends or scales with it is NOT PLAYED, and the record says "Vibes is not counted" for it. Her sentences about summoning at a number of Vibes and about DEF keep their more specific reasons.

**Displayed power.** A character's stats, offence and displayed power hold nothing of a team effect, neither the old average nor an estimate of the new timing (tested for Mydei, Black Swan and the invented pages as partners). The fight plays the effect; the number on the board does not forecast it.

### Tests

`cw-fight-team-effects.test.ts` (new, 58 tests and 7 more with `CW_PACK`; 58 and 6 before the fifth review, 56 and 5 before the fourth, 51 and 4 before the third, 47 and 2 before the second). Fights are flat, so each amount is worked out by hand in the comment beside it. Apart from Black Swan and the roster's one-sentence rows, the pages are invented (`STAGE2_SYNTHETIC`): Coin Thief (Weaken and an unconditional Talent), Brine Singer (100% base chance, three turns), Odds Reader (60%), Hall Diva (a state from entering combat), Pit King (Slot 1, with the Bond exception), Ember Cook (stacks on hit), Griever Vale (HP-loss stacks), Jester Mask (a state from the Ultimate, with Height), Maiden Night (a state for the rest of the fight), Spire Seer (Height) and Tempo Keeper (Vibes). The third review's tests write their five invented pages out in the test file: Gambler, Onlooker, Venom, Blaze and Cantor. The fourth review's write two more: Lurker and Dancer. Since the fifth review every sentence of these pages is checked against the snapshot for being a page's own under other names (see "Fixture provenance" under "Corrections after review").

| Group | What it checks |
| --- | --- |
| The reader (5) | Each sentence form with star, chance, stacks and end. The card line names the Bond that switches an effect off and whose HP loss counts. No effect and no squad stat for a sentence without its trigger, on written-out rows and on the roster's own four. No stat for a played sentence, a DEF reduction or a Skill Point move. A kit is sized the same with and without its effects. |
| The state (3) | A draw of 0.5999 lands at 60% and 0.6 does not; no draw at 100% or 120%. Refresh without adding, different effects adding, each ending on its own count, stacks stopping at the cap. Recipients: holder, every enemy, the squad, Slot 1. |
| Black Swan (4) | 100 → 120 with her; a carried overkill of 70, not 84; her own hit; enemies' hits unchanged; a later wave from its first hit; Break DMG and a broken enemy (66 and 132); a DoT tick and a helper's strike. |
| Weaken (3) | 140 before the Skill and 150 after; the second wave at 140 until the next Skill; a Weakened enemy deals 80; without its owner every amount is plain; no draw at 120%; a Self-Defense strike back is Weakened. |
| Three turns (3) | On at 62.5, ended at the enemy's third turn (90), back at 125; refreshed before it ends with the amount not doubled; the next wave from the next use only. |
| A base chance under 100% (2) | 60%: both enemies, one of two, the other one, by the draws given; the same on the same seed and different between seeds. |
| A state from entering combat (3) | ×1.3636 for a character with no DMG Amplification, ×1.2009 with 50% already, ×1.1317 for an Off-Field character with 100%; a helper unchanged; plain amounts from the owner's third turn on. **Entry order**: an entering-combat attack deals 68.18 whether its character is listed before the owner, after her, or on both sides, and 50 without her; the state is told before the first entry attack. |
| Slot 1 (2) | Slot 1 and nobody else, wherever the owner stands in the list; the two characters swapped; an empty Slot 1; ×1.0952 on 60% from equipment, not ×1.2. |
| The squad and the assembler (6) | `initial` and `slot` for every fighter with no Express, Quintet or rule; no static bonus in stats or displayed power; the board's places; the "Counter" Bond leaving the bonus out. **Height**: the assembled squad stat rises by the stated 20% at the assumed uptime (0.12) and the record says partly played with the base named; Height alone leaves the assembled stats and power unchanged and the record says NOT PLAYED. **Vibes**: no Shield, no heal, no squad stat from the sentence that counts Vibes, none in the assembled fight, and the record says "Vibes is not counted"; a sentence that does give a Shield or a heal after such a condition still does. |
| Stacks on hit (9) | The stack after the hit and only on the enemy hit; the stated cap of four; 60, 65 and 70 for a DoT of 50 at one, two and three stacks; the end two enemy turns after the last stack; one stack only without the growth sentence. **A page with the growth sentence and no cap**: one stack (100, 110, 110), the growth sentence NOT PLAYED with the missing cap as the reason, no ramp in the kit or the profile, and the record says the same. **A page without the amount for one stack**: nothing played and no ramp, for four mixes of the other sentences. **A page without the sentence that inflicts the stack** (second review): no effect, every sentence left about the stack NOT PLAYED for the missing trigger, no ramp, and her hits 100, 100, 100 beside sixteen plain hits of another attacker, for four mixes of the other sentences; a cap sentence alone in a row is not this reader's. No ramp on the full page. |
| HP-loss stacks, a state from the Ultimate, a state for the rest of the fight (5) | A stack per HP loss of an On-Field ally, an HP cost included and an Off-Field ally's not, four at most on the invented page (a fifth and a sixth loss add none: 111.59 with two stacks, 122.22 with four, on a character who starts with 40% DMG Amplification), ending after two of the owner's turns; the Ultimate's state at 5% with each Ultimate, refreshed and ended; the state from the memosprite's skill for the rest of the fight (108 for another character, 156 for the owner); a row never used gives nothing and no stat. |
| The coverage record (3) | The offline roster: Black Swan played, Mydei partly played, the four rows without a trigger NOT PLAYED with the reason and no kit approximation. The invented pages: each sentence an effect was read from carries the effect's status and reason. Skill Points, Height, Summon Bond rows and a state with no way in stay NOT PLAYED. |
| Sentence boundaries (3, and 1 with `CW_PACK`) | Second review. On invented pages: an averaged squad buff in the second of two sentences joined by a quoted full stop is its own kit line, claimed in the record for that sentence and not for the one before, and taking either sentence out changes the squad stat as the record says; a stack in one sentence and damage in the next are no ramp, and the turn attack is the same on every turn; every sentence the record lists is one kit line with the same text, for the offline roster and the invented pages. With the snapshot: the same for all 1,183 sentences; Jingliu's squad DMG sentence is partly played as the kit's 60% at the assumed uptime in both positions, it alone, and cutting it removes exactly 0.36; Anaxa On-Field has no ramp. |
| Dropped fallbacks (5, and 1 with `CW_PACK`) | Third review. On invented pages: beside a Follow-Up ATK with its own numbers, a sentence about a point gained after an ally's Follow-Up ATK and one about whom a Follow-Up ATK is aimed at next are NOT PLAYED with the reason, and taking either or both out of the page leaves the profile, the squad stats and every event of a fight the same (the numbered Follow-Up ATK hits for 40 at 200, 400 and 600); the same point sentence on a page with no numbered Follow-Up ATK is the kit's ASSUMED approximation, the fight has the generic one (40 at 300 and 600), and without the sentence it has none; a sentence that only names a DoT beside a numbered DoT is NOT PLAYED; an Ultimate with listed hits keeps its healing claim and names the generic area as unused; a claim names the squad's CRIT DMG and not the reader's note on the character's own SPD. The review's own check as a test: for the offline roster, the invented pages and (with the snapshot) every character at one to four stars, a sentence claimed as a kit approximation is taken out of its page, and the profile or the squad stats must differ, unless a piece the profile still has is also set by another sentence of the same kit. With the snapshot: the three sentences of the review are NOT PLAYED and taking each out changes nothing; Sunday's sentence names the squad's CRIT DMG alone; 144 claimed sentences at each star, none without support. |
| The launching clause and the use limit (2, and 1 with `CW_PACK`) | Fourth review. On invented pages, a numbered Follow-Up ATK whose sentence splits into the clause that launches it and the clause with its amounts. **Clause by clause**: the first is partly played as what launches the Follow-Up ATK the fight plays, with what is ASSUMED and what is not checked; the second is the Follow-Up ATK's damage; the row's sentence that limits the uses is partly played as that limit. The kit line's two generic pieces (area, Follow-Up ATK) are both dropped, so the claim is not theirs. **The fight**: an ally attacks at 50, 100, 150, 200 and 250 and the owner has a turn at 100 and 200; with one use between own turns, 220 to each of two enemies at 50, 150 and 250 and nothing at 100 and 200 (the invented page starts with three uses and regains one; the three are NOT PLAYED). With the launching words taken out the page has no Follow-Up ATK of any kind and nothing answers; with the limit sentence taken out no uses are counted and the reader's ASSUMED every second attack is played (100 and 200). **A limit listed by star** (1, 2 and 3 on the invented page) is 1, 2, 3 and 3 at one to four stars; at one star four hits of 45 at 50, 150 and 250, at two stars after every attack. A second, weaker Follow-Up ATK with the same words in another row launches nothing and both its clauses stay NOT PLAYED. With the snapshot: Kafka's and The Dahlia's On-Field clauses carry these claims, an ally's attack at 50 is answered by Kafka's 300 on both enemies and by The Dahlia's five hits of 30, and without the clause the numbered Follow-Up ATK is gone (Kafka: none at all; The Dahlia: the generic one her row's last sentence then gives, 80 at 150); no other clause of the roster is claimed this way at any star; the five limit sentences each hold the limit the profile has, and without each the profile has none; The Dahlia's limit is 1, 2, 2, 2 by star in both positions. |
| The snapshot (3, with `CW_PACK`) | The eleven effects and three unplayed sentences above, for the whole roster, and nothing else. **Cipher herself in a fight** (second review): an attack of 100 on two enemies is 130 on each before her first Skill and 150 after, 140 and 165 at two stars, 150 and 180 at three; a Weakened enemy deals 90, 88 and 85; plain amounts without her; her own Skill hits take both (300); an enemy of the next wave has the Talent at once and Weaken from her next Skill; nothing is drawn at 120%. The review's cases on the real pages: Jiaoqiu's page without the sentence that inflicts her stack (no effect, 100, 100, 100); Robin's "Aria" on an entry attack listed before and after her; Jiaoqiu's page without its cap sentence (100, 112, 112, no ramp); Robin • Summeretto with no Shield and no heal and her Vibes sentences NOT PLAYED; Fu Xuan's and Tribbie's assembled stats beside a partly played record; every other Height sentence NOT PLAYED with nothing made of it. |

`cw-report-oracle.test.ts`, extended with one test and one reader of its own (`checkTimed`). From the feed and the turn list alone it restates the rule: an effect with a number of turns ends at the start of the turn of the unit that has it, the turn that brings that unit's turns since the last use to the stated number; a new use starts the count again; it ends once; "every enemy standing" is the wave's enemies not yet defeated. It holds for all 42 recorded fights: 100 uses on a unit, 9 ends, 5 feed lines where a base chance left an enemy out. It also reads from the raw events of `s2-team-entry-state` that the entry state is told before the opening hit of a character listed before its owner. Five damaged records are refused by name: an end removed, an end one turn early, an end twice, an enemy left out of the count, a use by an enemy. The count of memosprites in that file went from 13 to 14 for the one new fight that has one.

`cw-golden-stage2.test.ts` asks the scenario list for the new subjects by word. `cw-docs.test.ts` is as it was before the task: the offline roster's identities are the starting ones, one for one.

No existing test encoded the removed conversions, so none was corrected for them.

### Offline roster

The offline roster's pages for Cipher, Hysilens, Robin and Jiaoqiu hold one sentence each: the amount, with no word about when it applies. The reader makes no effect from such a row, so these four are NOT PLAYED on the offline roster, each with its reason. Black Swan's and Mydei's one-sentence Talents need no trigger and are effects. The roster is unchanged by this task: 48 sentences, the starting identities.

The first version of this task added eleven sentences of those rows from the wiki snapshot to give the five pages their triggers. The review refused that: the repository does not redistribute wiki text (`docs/06-licensing.md`), the goal allows only text already in the repository, and the human had not approved more. **They were taken out again.** No sentence of a wiki page was added by this task.

The sentence forms with a trigger, stacks and a duration are exercised on invented pages in `STAGE2_SYNTHETIC`, listed under "Tests": invented owners, rows, states and amounts, written for these tests in the forms the reader has to tell apart. They are evidence for no character. The real pages are checked only from the local snapshot, by the six tests of this file that need `CW_PACK` (listed under "Tests": one on sentence boundaries, one on dropped fallbacks, one on the launching clause and the use limit, and the three of the snapshot group).

### Working records

`baseline-2.0.1.json` and `clear-rates-stage1.json` were not written and replay unchanged. No character of the stage 1 fixture packs has one of these effects or a removed conversion, so no clear rate and no fight odds moved: smart autoplay at A0-1 over seeds s0 to s39 is still 12 of 40 on the corrected countdown, and passive 0 of 40.

`golden-fights.json` was rewritten with `CW_GOLDEN_UPDATE=1`. All 48 scenarios changed in their recorded input only: every fighter now carries `initial`, and On-Field fighters their `slot`. Reason: the assembler passes both in every fight. Compared field by field, nothing else differs in any scenario: units, events, amounts and outcomes are identical, and so are the recorded runs.

`golden-stage2.json` was rewritten with `CW_GOLDEN_UPDATE=1`. It went from 31 fights to 42. Thirty are unchanged, one changed, eleven are new.

| Scenario | What moved | Reason |
| --- | --- | --- |
| `s2-castorice-random-hits` | Castorice's profile gained one effect. Cleared 61.6% → 69.2%; damage by unit 1,391 / 3,546 / 12,313 → 1,696 / 3,305 / 14,363. | The fixture's Netherwing row ends "…and increasing DMG received by all enemies by 25%, lasting for 2 turn(s)", and the fixture's Netherwing uses that row every turn. The increase was not played before. |

New, each with its `about` line in `scenarios-stage2.ts`: `s2-team-black-swan-all-enemies` (the roster's Black Swan), and on invented pages `s2-team-weaken`, `s2-team-three-turns`, `s2-team-entry-state` (with an entering-combat attack by a character listed before the state's owner), `s2-team-slot-1`, `s2-team-stacks-on-hit`, `s2-team-debuffs-add-up`, `s2-team-base-chance`, `s2-team-hp-loss-stacks`, `s2-team-ultimate-state` and `s2-team-state-for-fight`.

The record was written twice in this task. The first version's new fights used the roster's pages with the eleven added sentences, under the names `s2-team-cipher-weaken`, `s2-team-hysilens-three-turns`, `s2-team-robin-aria`, `s2-team-mydei-slot-1`, `s2-team-jiaoqiu-ashen-roast`, `s2-team-riddle-ultimate` and `s2-team-darkest-riddle`. That version was never merged. After the review those seven were replaced by the fights above on invented pages, and `s2-team-debuffs-add-up` and `s2-team-hp-loss-stacks` were recorded again for their new pages and amounts. Reason for each: the fixture text they stood on was removed or rewritten. Against the commit before the task the result is as stated: thirty fights unchanged, `s2-castorice-random-hits` changed for the reason in the table, eleven new. The record holds no sentence and no state name of the five real pages.

It was written a third time after the fifth review, with `CW_GOLDEN_UPDATE=1`, when two invented pages got numbers of their own. Compared scenario by scenario with the record before, two of the 42 differ and forty are identical:

| Scenario | What moved | Reason |
| --- | --- | --- |
| `s2-team-hp-loss-stacks` | The stacks reach four where they stopped at three (1, 2, 3, then 4 for the other thirteen uses), and each lasts two of its owner's turns. Griever Vale's damage 3,772 → 4,046; cleared 2.8% → 2.9%; still lost at 400 of 400, with the same 51 events and the same 16 uses. | The invented page's stack sentence was a wiki page's word for word (three stacks, three turns). It now says four stacks and two turns, which are the fixture's own numbers. |
| `s2-team-stacks-on-hit` | The recorded input only: the effect's base chance is 1.5 where it was 1. Every event, amount and outcome is identical. | The invented page's sentence that inflicts the stack was a wiki page's with the names changed. It now states a 150% base chance. A chance of 100% or more always lands with no draw, so the fight is the same. |

The oracle's count of timed uses still running when their holder fell or the fight ended went from 40 to 37 with the first of the two (`cw-report-oracle.test.ts`): on a two-turn count three uses near the end of that fight reach their last counted turn inside it, each after a newer use. The uses (100), ends (9) and chance lines (5) are unchanged.

### Coverage counts

Sentences by status, at one star, on the commit before this task and now.

| Pack | | Played | Partly played | NOT PLAYED | Description |
| --- | --- | --- | --- | --- | --- |
| Local snapshot (1,183 sentences) | before | 7 | 367 | 694 | 115 |
| | after | 9 | 379 | 680 | 115 |
| Offline roster (48 sentences) | before | 2 | 17 | 29 | 0 |
| | after | 3 | 18 | 27 | 0 |

On the snapshot fifty-one sentences changed status and thirty kept their status with a new reason. (Before the second review the count after was 9 / 381 / 678 / 115, with twenty-one changed. Before the third it was 9 / 393 / 666 / 115, with thirty-three changed: that count included three sentences the third review showed to be wrong, and missed sixteen of the same kind that were partly played before this task as well. Before the fourth it was 9 / 374 / 685 / 115, with forty-six changed.)

- NOT PLAYED to played (1): Black Swan's Talent.
- Partly played to played (1): Cipher's Talent, which had been the average.
- NOT PLAYED to partly played (17): Cipher's "Weaken"; Hysilens's Skill; Mydei's Slot 1 sentence; Robin's "Aria", its countdown and the entering-combat sentence; Jiaoqiu's one-stack, growth and cap sentences; Castorice's two Off-Field sentences; Sparkle's "Riddle"; Evernight's "Darkest Riddle" (Off-Field); Mortenax Blade's "Balefire Bind" sentence; and Fu Xuan's "Universal Prescience" and Tribbie's "Numinosity" sentence in both positions. The last four are not new effects. The record said NOT PLAYED for the whole clause, because of its DEF reduction or because it names Height, while the fight added the averaged part. The record now says what the fight does: the average is an ASSUMED approximation, and the DEF reduction or the Height part is NOT PLAYED.
- NOT PLAYED to partly played, second review (9): sentences behind a quoted full stop, which the record now finds the kit line of. Each is the kit reader's ASSUMED approximation of that sentence alone, and was applied in fights before as well: Jingliu's squad DMG sentence in both positions (60% at the assumed uptime), the two sentences of Sunday's "The Beatified" (Energy for allies; the squad's CRIT DMG), four of Jingliu's sentences that give a generic shape of her own fighting (stacks, an HP cost), and Xueyi's Toughness sentence. No sentence was credited with what its neighbour gives. The second review's count was twelve. Three of them were wrong and are NOT PLAYED again (third review, below): Aventurine's Off-Field sentence about gaining "Blind Bet" and Tribbie's sentence about a defeated target in both positions. Their only kit effect was a generic Follow-Up ATK that the profile drops, because each character has a Follow-Up ATK with its own numbers.
- Partly played to NOT PLAYED (2): the sentence that counts Robin • Summeretto's Vibes, in both positions. It had been credited with a Shield and a heal that it does not give, and the fight had played them.
- Partly played to NOT PLAYED, third review (16): sentences whose only claim was a generic piece of the profile that the page's own numbered move replaces. No fight changed: taking each sentence out of its page leaves the assembled profile and squad stats identical. They were partly played before this task as well; the review's finding on the three sentences above holds for them in the same way, and the same rule now decides all of them. Eleven named a Follow-Up ATK beside a numbered one: The Dahlia (three), Aventurine's Off-Field sentence about an additional Bet, Blade (two), Tribbie's Off-Field sentence about her own DMG after the Follow-Up ATK, and Ashveil (four). Five named a DoT beside a numbered one: Black Swan (two), Hysilens's sentence about Energy from the Zone's DoT in both positions, and Jiaoqiu's sentence about triggering DoT states in her Zone.
- NOT PLAYED to partly played, fourth review (5): the sentence that limits the uses of the Follow-Up ATK the fight plays, for Kafka (On-Field), The Dahlia (both positions), Cipher (Off-Field) and Feixiao (On-Field). The move reader took the limit from that sentence before this task as well, and with a limit stated it lets every attack launch the Follow-Up ATK; the record said "no demonstrated implementation". Taking each sentence out of its page changes the profile (no limit, and the reader's ASSUMED number of attacks). Each reads partly played, with what is ASSUMED: a turn is the owner's own, and the uses come back when it ends. Kafka's also says that the two uses her page starts with are NOT PLAYED.
- Same status, new reason, third review (14): the three sentences of the review above (NOT PLAYED before the task and now, with the dropped fallback named as the reason); eight partly played sentences that keep a claim of their own and now name the dropped piece as NOT PLAYED beside it (Black Swan's "Arcana" cap sentence, Fu Xuan's Ultimate sentence, The Dahlia's On-Field Follow-Up ATK sentence, Blade's HP cost sentence in both positions, Jade's stack sentence, Kafka's Follow-Up ATK sentence and King Pom-Pom's Ultimate sentence; for The Dahlia's and Kafka's the fourth review showed that reason to be wrong, and their first clause now reads partly played as what launches the Follow-Up ATK, see "Corrections after review"); Aventurine's On-Field sentence about an additional Bet, where no numbered Follow-Up ATK is played and the generic one still is (the reader's note "Follow-Up ATK" is gone from its reason); and the two sentences about True DMG as a share of the squad's hits (Cyrene, Huohuo), which now carry the move reader's own claim with its share and uptime instead of the kit reader's note.
- Same status, new reason (16): Jiaoqiu's trigger sentence and Castorice's On-Field sentence (partly played, now the effect instead of the ramp); Huohuo's "When Huohuo provides healing…" sentence (partly played, now the dispel alone: healing in its condition is no longer credited to it); three NOT PLAYED sentences that now say exactly why (Evernight On-Field, Mydei's "instead", Castorice's "Wings Sweep the Ruins"); and ten NOT PLAYED sentences of Robin • Summeretto that now say "Vibes is not counted".

The removed DEF conversion moved no sentence: the record already listed those sentences as NOT PLAYED. It was the fight that disagreed with the record.

On the offline roster two sentences changed status: Black Swan's Talent to played and Mydei's Slot 1 sentence to partly played. Five kept their status with a new reason: the rows of Cipher, Hysilens, Robin and Jiaoqiu (NOT PLAYED, now for the missing trigger) and Castorice's Netherwing sentence (partly played, now with the increase of DMG received as an effect).

### Verification

Fifth review, run on 2026-12-18 on the final files, with the coordinator's command run locally: `tsc --noEmit` clean, `eslint src` clean, 47 test files, 756 tests passed, 9 skipped (the nine that need the snapshot), none failed. With `CW_PACK` set to the local snapshot the 24 test files named `cw-…` or `currencywars…` passed: 637 passed, 1 skipped. `golden-stage2.json` was rewritten for two scenarios (table under "Working records"); `baseline-2.0.1.json`, `golden-fights.json` and `clear-rates-stage1.json` are untouched and replay as they are. No reader, rule or fight code changed: outside the tests and fixtures only comments did, in `coverage.ts`, `moves.ts`, `engine.ts` and `fight/teamEffects.ts`. The coverage counts are the fourth review's, on the snapshot and offline. The new provenance test was also run against the fixture file of the commit before, where it fails and names the four roster sentences replaced here. The end-to-end tests were not run.

Fourth review, run on 2026-12-18 on the final files, with the coordinator's command run locally: `tsc --noEmit` clean, `eslint src` clean, 47 test files, 756 tests passed, 8 skipped (the eight that need the snapshot), none failed. With `CW_PACK` set to the local snapshot the 24 test files named `cw-…` or `currencywars…` passed: 636 passed, 1 skipped. No working record was rewritten: `baseline-2.0.1.json`, `golden-fights.json`, `golden-stage2.json` and `clear-rates-stage1.json` are untouched and replay as they are. The three new tests were run with the new claim rule switched off in the work tree (all three failed) and with the limit read as the last number of its list again (the two that read a limit by star failed); both files were restored. The record was compared with the one before the revision, sentence by sentence, on the snapshot and the offline roster: seven sentences differ, the two of the review and the five limit sentences, and the offline roster's record is identical. Every kit, profile, team reading and move set of the snapshot, the offline roster and the invented pages was compared at one to four stars with the move reader of the commit before: the only difference in 588 views is The Dahlia's limit at one star, 2 before and 1 now, in both positions. The end-to-end tests were not run.

Third review, run on 2026-12-18 on the final files, through the coordinator's command: `tsc --noEmit` clean, `eslint src` clean, 47 test files, 754 tests passed, 7 skipped (the seven that need the snapshot), none failed. With `CW_PACK` set to the local snapshot the 22 Currency Wars `.test.ts` files passed: 612 passed, 1 skipped. No working record was rewritten and no fight changed: the revision touches what the record says, not what is played (`kits.ts` names the piece each "fights as" part sets and reads the same sentences as before). The six new tests were run against the old claim rule put back in the work tree (every "fights as" part counted as played, and the explanation taken from the kit line's whole note): all six failed, and the file was restored. On the snapshot, at one to four stars, every sentence was taken out of its page in turn and the assembled profile and squad stats compared: each of the nineteen sentences that moved to NOT PLAYED changes nothing, and of the 144 sentences still claimed as a kit approximation, 75 change the assembled inputs and 69 share a piece the profile still has with another sentence of the same kit. The end-to-end tests were not run.

Second review, run on 2026-12-18 on the final files, through the coordinator's command: `tsc --noEmit` clean, `eslint src` clean, 47 test files, 749 tests passed, 6 skipped (the six that need the snapshot), none failed. With `CW_PACK` set to the local snapshot the 22 Currency Wars `.test.ts` files passed: 606 passed, 1 skipped. No working record was rewritten: `baseline-2.0.1.json`, `golden-fights.json`, `golden-stage2.json` and `clear-rates-stage1.json` replay as they are. The seven new or corrected tests were run against the sources of the commit before this revision, and failed there: the missing-trigger page, the three boundary tests, the snapshot's boundary test, the snapshot's missing-trigger case and the corrected line count. Cipher's fight passes on both: it is the missing test of a claim, not a change. Every kit, profile, team reading and move set of the snapshot, the offline roster and the invented pages was compared at one to four stars before and after: apart from the lines being listed sentence by sentence, the only difference is Anaxa's On-Field ramp. The end-to-end tests were not run.

Before the second review:

Run on 2026-12-18 on the final files, through the coordinator's command: `tsc --noEmit` clean, `eslint src` clean, 47 test files, 745 tests passed, 4 skipped (the four that need the snapshot), none failed. With `CW_PACK` set to the local snapshot the 24 Currency Wars test files passed: 621 passed, 1 skipped.

Seven changes were undone one at a time in a scratch copy of the tree, and the new tests were run against each. Every one was caught. This was done on the first version of the tests, whose groups were named after the characters whose pages they then used (Cipher is now "Weaken", Hysilens "three turns", Robin "a state from entering combat", Mydei "Slot 1", Jiaoqiu "stacks on hit"). It was not repeated after the review:

| Undone | Tests that failed |
| --- | --- |
| The DEF conversion put back | 2: the reader's "no stat for DEF reduction", and the coverage record's NOT PLAYED list |
| The protection of raw amounts removed | 1: Black Swan's carried overkill (84 instead of 70) |
| `initial` passed only with the Astral Express | 1: the assembler's initial stats |
| A played sentence also read by the generic kit reader | 5: the squad stat, displayed power, and three of Jiaoqiu's (the ramp is back) |
| No countdown | 7: the oracle's timing rule, and the ends of Hysilens, Robin, Jiaoqiu, Castorice and Sparkle |
| Weaken's reduction not read | 2: Cipher's two tests of what a Weakened enemy deals |
| An ally's bonus multiplied instead of added to DMG Amplification | 10: Robin, Mydei, the assembler, Castorice and Evernight |

After the review six more changes were undone one at a time in the work tree, the team-effect, oracle and stage 2 golden tests were run against each with the snapshot, and the file was restored. Every one was caught:

| Undone | Tests that failed |
| --- | --- |
| Entry states and entry attacks in one pass, in board order | 4: the entry-order test, the same on Robin's real page, the oracle's reading of `s2-team-entry-state`, and the golden record |
| A sentence the team reader knows and does not play read by the generic kit reader again | 3: the page with the growth sentence and no cap, the page without the one-stack amount, and Jiaoqiu's real page without its cap |
| Healing or a Shield in a condition read as its owner's | 2: the Vibes test, and Robin • Summeretto's real page |
| A multiple of Height read as a stated amount | 4: the Height test, the NOT PLAYED list, and both snapshot tests |
| The blanket "Height is not tracked" rule in the coverage record | 2: the Height test, and Fu Xuan's and Tribbie's real pages |
| The card line without the Bond exception and the On-Field restriction | 3: the card-line test, the snapshot's list of effects, and the golden record |

The comparison with the commit before the task was made on the coverage record, the kit stats and the golden records, as reported above. The end-to-end tests were not run.

### Corrections after review

The review found five blocking points and one minor one. All six were right, and all six are fixed.

1. **Entry order.** A character's entry state and entry attack were played together, character by character in board order. An entry attack of a character listed before the owner of an entry state was dealt without it, so the same squad dealt different opening damage when two characters swapped places. `engine.ts` now gives every entry state first and plays the entry attacks after. The reading is `TEAM_ASSUMED.entry`, named by the effect that leans on it.
2. **Stack growth without a cap.** With the growth sentence on the page and the cap sentence missing, the growth sentence was no part of the effect and fell through to the generic kit reader, which read "stack increases DMG" as a ramp of the owner's own damage. The reader now lists it as NOT PLAYED with the missing cap as the reason, and `kits.ts` reads nothing generic from any sentence the team reader knows and does not play. The same holds for the sentences about a stack on a page that gives no amount for one stack.
3. **Vibes.** The sentence that counts Robin • Summeretto's Vibes names healing and Shields that other allies provide. The generic readers took those words for a heal and a Shield of hers: an ASSUMED 12% heal and 18% Shield for the squad in both positions. The readers now leave a sentence's condition out. The coverage record says "Vibes is not counted" for every clause about Vibes that nothing plays. This changes fights of real squads with her: she no longer shields or heals.
4. **Height.** The record said "Height is not tracked" for every clause that names Height, while the kit reader gave the squad the stated base of three such sentences. The two are now told apart: a stated amount plus a multiple of Height is partly played, with the base named; a multiple of Height alone is NOT PLAYED and the kit reader makes nothing of it. Looking for the second kind found one more invented bonus: a ramp noted on a Height-only sentence of Huohuo's.
5. **Fixture provenance.** The eleven wiki sentences are out of the fixture, and so are three more that the first version had written into the test file with a character's name swapped. The offline roster is as it was before the task. The tests run on invented pages, and the real pages are checked behind `CW_PACK`.
6. **Card line (minor).** The Slot 1 line says "always, except while the "Counter" Bond is active", and an effect only an On-Field ally's HP loss applies says so.

Found while checking point 4: the coverage record and the kit reader split a row into sentences differently. It was left open in that revision and is fixed in the next one (point 3 of the second review).

**Second review.** Two blocking points and one minor one. All three were right, and all three are fixed.

1. **A stack with no trigger still grew.** With the sentence that inflicts the stack missing, only the "At 1 stack" sentence was named NOT PLAYED. The growth sentence fell through to the generic kit reader as in point 2 above, and the owner's hits were 100, 112, 124 although no effect existed. The reader now names every sentence of an incomplete stack: when the one-stack amount or the trigger is missing, the sentence that inflicts it, the growth sentence and the cap sentence are all NOT PLAYED with the reason, and the kit reader makes nothing of them. A cap sentence in a row that says nothing else about a stack is left alone. Tested on four mixes of an invented page and on Jiaoqiu's real page without her trigger sentence: 100, 100, 100.
2. **Cipher's played claim had no fight of her own.** After the fixtures were replaced, the fights used Coin Thief's amounts and Cipher's page was only read. A test behind `CW_PACK` now plays her: 130 before her first Skill and 150 after on both enemies at one star, with the amounts of two and three stars, what a Weakened enemy deals, her own hits, the next wave and the plain fight without her.
3. **Sentence boundaries (minor).** The kit reader and the team effects now split a row where the record, the move reader and the summon reader do: `sentencesOf` in `abilities.ts` is the one splitter for the three. Each sentence of the record has exactly one kit line with the same text (tested for the offline roster, the invented pages and all 1,183 sentences of the snapshot), so the record claims what the kit reader made of that sentence and nothing of its neighbour. Twelve sentences moved from NOT PLAYED to partly played, among them Jingliu's squad DMG sentence that the review measured (0.36). The lookup of a containing line that the Height rule used is gone. Reading sentence by sentence changed one fight: **Anaxa On-Field loses a ramp of his own damage** (12% per attack up to 96%) that came from a stack in one sentence and an Additional DMG in the next. That ramp was a number no sentence states, so it was removed and not kept as an approximation. Nothing else in any kit, profile, team reading or move set differs, at one to four stars. One existing test counted the kit lines of a Summon Bond row that is two sentences (`cw-fight-summons.test.ts`, "rows of the Summon Bond change nothing…"): its count was corrected from one line to two. Nothing it checks about the fight changed.

**Third review.** One blocking point and one minor one. Both were right, and both are fixed.

1. **Claims for a fallback the profile drops.** The kit reader gives a character a generic Follow-Up ATK, Counter, DoT or area attack from the words of a sentence. `profiles.ts` drops that piece when the page gives the move its own numbers, and an Ultimate with listed hits is played from those hits. The record claimed every such sentence as an ASSUMED kit approximation all the same. The second review's boundary fix let three more sentences reach that rule: Aventurine's Off-Field sentence about gaining "Blind Bet", and Tribbie's sentence about a defeated target in both positions. Neither the point nor the new target is played, and taking either sentence out changes nothing. Each kit part that shapes the profile now names its piece (`KitShape` in `kits.ts`), `shapePlayed` in `profiles.ts` says whether the finished profile still has it, and the record claims a part only then. A sentence whose only part is a dropped piece is NOT PLAYED, with the piece and the reason it is unused. A sentence with another claim keeps it and names the dropped piece as NOT PLAYED. The rule is general, so it also corrected sixteen sentences of the same kind that were partly played before this task (listed under "Coverage counts"). The counts above are corrected: 374 partly played and 685 NOT PLAYED, not 393 and 666.
2. **Sunday's explanation (minor).** The explanation of a kit approximation was the kit line's whole note, which also holds the reader's remarks on what a character's Strength already counts ("self SPD", "Follow-Up ATK"). Nothing plays a remark. The explanation is now built from the line's parts that reach the fight. Sunday's sentence reads "squad CRIT DMG". The same change took the remark "Follow-Up ATK" out of the other reasons that carried it.

**Fourth review.** One blocking point and one minor one. Both were right, and both are fixed. Two related things found while fixing the first were corrected with it, and are named here so they can be judged on their own.

1. **The clause that launches the numbered Follow-Up ATK read NOT PLAYED.** Kafka's and The Dahlia's On-Field sentences say what launches the Follow-Up ATK and what it deals in one sentence, which the record splits in two clauses. The first clause states no amount, so the rule for compiled damage does not see it, and the kit line knows only a generic Follow-Up ATK for it. The third review's rule then rejected it as a fallback the fight does not use, although it is that clause that makes the hits a Follow-Up ATK answering the squad's attacks. `coverage.ts` now recognises the clause first: it is the sentence the selected Follow-Up ATK was read from, it has no amount of its own, and it names the Follow-Up ATK being launched or used. It reads partly played (`follow-up-trigger`) and says what the fight does: after each attack, or every Nth, by another squad member (a turn move, or an Ultimate that deals damage), up to the row's limit between two of the owner's turns. It stays partial and says why: every such attack counts, the state or target the page names for the attacker or the attacked is not checked, and attacks by summons, Follow-Up ATKs and Counters are not counted; a number of attacks the page does not give is ASSUMED. A clause with the same words in a row whose Follow-Up ATK the fight does not select is not claimed. On the snapshot exactly two clauses carry the claim at every star, Kafka's and The Dahlia's On-Field ones. No sentence changed status by this point: both sentences were partly played for their second clause.
2. **The test count in "Offline roster" (minor).** It said two tests need `CW_PACK`. It now says six, which is the number after this revision, and names them.
3. **Found with point 1: the limit sentence.** The new reason names the limit of uses, and the sentence that states it read NOT PLAYED ("no demonstrated implementation") while the move reader took the limit from it. The record now claims that sentence as partly played (`follow-up-limit`) where the Follow-Up ATK the fight plays is in its row and has the limit: five sentences on the snapshot. `limitOfUses` in `moves.ts` is the one reader of the limit for the move reader and the record.
4. **Found with point 1: a limit listed by star was read as its last number.** The Dahlia's page lists her limit per turn by star, and it was read as a limit of 2 at every star. It is 1 at one star now, as her page says, in both positions. **This changes her fights at one star**: her Follow-Up ATK answers one attack between two of her turns, not two. No other character's page lists a limit by star, and nothing else in any kit, profile or move set differs. No recorded fight has her.

**Fifth review.** One blocking point. It was right, and it is fixed.

1. **Fixture provenance, again.** The fourth review's invented page Dancer was a wiki page's attack sentence with the character and the state renamed and the page's own amounts; its limit sentence was a page's word for word; and the stack sentence of Griever Vale, in the fixture since the first review, was a page's word for word too. All three are replaced. Every sentence this task added to a test, a fixture, a code comment or this document was then held against the snapshot with the names left out, and the same fault was found and fixed in more places the review had not named:
   - Lurker's launching clause and its regain sentence (a page's, renamed). Both pages of that test now have wording and numbers of their own: 220/280/340% for Lurker, with three uses of which one is regained; four hits of 45% for Dancer, with a limit of 1/2/3 by star, and 15% for her weaker row. The expected amounts follow (220 where 300 was, four hits of 45 where five of 30 were, 15 where 10 was), and the limit by star is now tested at a third value.
   - Ember Cook's sentence that inflicts the stack: a 150% base chance where it said 100%.
   - The sentence about a point gained after an ally's Follow-Up ATK, and the one about whom a Follow-Up ATK is aimed at next (third review's pages): reworded, and two points where one was.
   - Two sentences that only fill a row and that no reader reads (Jester Mask, Maiden Night): reworded.
   - Six code comments (in `coverage.ts`, `moves.ts`, `engine.ts` and `fight/teamEffects.ts`) and one line of this document that quoted a page's words, names or numbers now describe the sentence form without them.
   - The on-field form of the HP-loss sentence written out in one test got its own numbers as well (5/15/25%, five stacks, two turns), although it already differed from the page in its amounts.

   **Two sentences are kept on purpose**, and the reviewer agreed before this revision was handed in: Hall Diva's countdown sentence and her entering-combat sentence. `fight/teamEffects.ts` reads each as a whole sentence, neither states an amount, and the owner and the state are invented, so there is nothing else a fixture could change. They carry the offline tests of the entry trigger and of the countdown on the owner's turns. A line the roster already had under other invented names before this task ("X acts at 160%/200%/240% SPD.") is used again on the new pages, and Maiden Night's memosprite rows are Dusk Maiden's from the task before.

   **The rule, and its test.** An invented sentence differs from every sentence of every page in a stated number, or in its wording beyond the names. A test behind `CW_PACK` checks it for the eleven team pages of `STAGE2_SYNTHETIC` and the seven pages written out at the end of the test file: the same numbers and four words in five shared in order count as the same sentence. It lists exactly the two kept sentences, and it shows on Kafka's, The Dahlia's and Castorice's own pages that a renamed sentence is found and one with a changed number is not. The pages written inline in single tests of that file are not in the test's list; they were checked by the same kind of comparison run by hand, with a script that is not in the repository.

### Not checked, and open points

- **Fixture sentences keep the wiki's sentence forms.** The team reader matches whole sentences, so its fixtures keep the form of a page's sentence and change the names and the numbers. That is the standard the reviews settled on; it is a review judgment, not a licence opinion. Fixtures from before this task were not examined.
- **The snapshot is not in the repository.** The coordinator's run plays the offline roster and the invented pages. The table of real pages can be repeated only with the local copy.
- **The five real pages are tested only with the snapshot.** On the offline roster Cipher, Hysilens, Robin and Jiaoqiu are NOT PLAYED, because their one-sentence rows state no trigger. If the human approves more of those rows in the repository, the fights on invented pages can be repeated on them.
- **Sentences the record calls NOT PLAYED while their own kit line reaches the fight.** The boundary cause is fixed. Counted on the snapshot after the third review, sentence against the parts of its own kit line that reach the fight: 46 remain, for reasons in the record's claim rules and not in the boundaries. (The count was 60 before the third review. Fourteen of those had only a generic piece that the profile drops, so nothing of them reached a fight.) 20 have a squad stat (Anaxa's squad DMG, whose kit line starts with a note about himself; RES PEN and Lucky Strike Rate sentences of The Dahlia, Yao Guang, Aventurine and Phainon, which the rule that matches a clause to a kit effect does not name; a designated ally's SPD or Combo Rate for Jade and Hanya; Mortenax Blade's "Blade Quenching"; small mitigation for a dispel or a protection for Hyacine, Kafka, Huohuo, Xueyi and Sunday). 26 have only a generic piece of the character's own fighting that the profile still has (Toughness for twelve, hitting all enemies, an extra turn for an ally, a ramp, a Follow-Up ATK, drawing attacks, an HP cost), most of them behind the Elation rule or a move reader's reason. They were NOT PLAYED in the record before this task as well. Not fixed here: each needs its claim rule looked at, which is the audit of the last task.
- **One generic piece, several sentences.** A kit has one "heals the squad", one Toughness multiplier and one ramp, however many of its sentences the reader makes it from. On the snapshot 69 of the 144 sentences claimed as a kit approximation share their piece with another sentence of the same kit (Toughness 39, healing 15, a ramp 5, an HP cost 4, a Counter 3, Energy for the squad 2, a Shield 1): the piece is in the fight, and taking one of those sentences out alone changes nothing. Each still reads partly played with the piece named, as before this task. The reason does not yet say that the piece is shared. Left for the audit of the last task.
- **`docs/CURRENCY_WARS_MISSING_AND_ASSUMED.txt` still lists the old reasons** ("Follow-Up ATK; fights as: Follow-Up ATK" among them). It is not written from the record yet; the generator of the last task rewrites it.
- **Anaxa's On-Field fights are weaker than before** by the ramp he lost. How much was not measured, and nothing was retuned.
- **Robin • Summeretto's real squads lose the Shield and the heal** they had by mistake. How much that changes their fights was not measured.
- **The entry order is a reading, not a source.** The pages do not say whether an entry state precedes another character's entry attack. Before the fix the board order decided it; now the state always comes first (ASSUMED).
- **Fights of real squads were not measured.** How much a real Cipher, Robin or Jiaoqiu squad gains or loses against the old average, and how the kit sizes of Jiaoqiu, Castorice and Imbibitor Lunae moved without their ramp or area flag, was not measured. Nothing was retuned; stage 3 does that.
- **The board's power number is lower for squads with these characters** than before, because the average is gone and no forecast replaced it. The fight is where the effect shows.
- **Robin's later "Aria".** After the three turns from entering combat she never has it again, because her Skill row does not say when it is used. If the game gives it on each of her turns, the fight underplays her.
- **Cipher's "Weaken" has no end.** If the game gives it a duration the page does not state, the fight overplays it.
- **Effect RES, Effect Hit Rate and debuff immunity** do not exist in the fight. A boss that resists or cleanses is not modelled.
- **A knocked-down owner** keeps every effect, because a character revives at once in this engine. What the game removes at a knock-down is not on the pages.
- **The effects of the Elation characters and the remaining damage sentences** are the next two tasks. This task left `elation.ts` alone, and changed the move reader in one place: a limit of uses listed by star (fourth review).
- **Kafka's first two uses.** Her page gives the Follow-Up ATK two uses, one of which comes back at the end of her turn. The fight plays the one that comes back as the limit from the start, so before her first turn it answers one attack where the page allows two. The record says so. Not changed here.
- **"Per turn" is read as between two of the owner's turns**, and the uses come back when that turn ends (Cipher's and Feixiao's pages say at its start, which differs only for what happens during the owner's own turn). ASSUMED, and named in the record.
- **How much The Dahlia's one-star fights lose** by the corrected limit was not measured, and nothing was retuned.
- **Other sentences the move reader reads and the record calls NOT PLAYED** were not looked for beyond the limit sentence. The audit of the last task should take a sentence out of its page and compare the move set as well, not only the kit.
- **The three generated documents** were not regenerated. The gaps file does not yet list `TEAM_ASSUMED`; this document and the code do. The last task of the stage regenerates them from the snapshot.
- **`BattleView.tsx`** shows the new lines as ordinary `boon` lines. It was not looked at in a browser.

## Task 6: Trailblazer (Elation) and Evanescia, from their own pages (defect 5)

Every claim below was read in the code or measured by a test run on 2026-12-18. Where something could not be checked, it says so. The task was reviewed once and changed after it: "Second version, after review" below lists the seven points and what each changed, and the rest of this section describes the files as they are after it.

### What was wrong

- **A claim with nothing behind it.** `elation.ts` plays a hand-written table of seven characters (`ELATION_KITS`). Trailblazer (Elation) and Evanescia are not in it, and nothing of theirs was played. The app said otherwise in three places: the move reader gave "Elation DMG: played by the Elation engine" as the reason for every skipped sentence with an Elation word in it, whoever the character was; the kit reader labelled every such sentence of a table member "Elation engine"; and the data check listed such characters as played by the Elation engine.
- **A word shaped a move.** "to all enemies" in the sentence about the Skill's Elation DMG made the On-Field Trailblazer's ordinary attacks hit every enemy.
- **The generic Energy gain on top of a stated one.** A page that states a fixed 10 Energy per attack still received the simulator's generic gain per action.

### What changed

| File | Change |
| --- | --- |
| `fight/elationAbilities.ts` (new) | The typed abilities, one handler per kind, and the reader that makes them from one position's rows at one star. It also holds both sources for the forced Skill (`ELATION_PAGE_SOURCES`) and the task's ASSUMED readings (`ELATION_PAGE_ASSUMED`). |
| `elation.ts` | A character without a table kit gets the kit their page states (`elationPageOf`, `kitOf`). The fight-local state plays the page's abilities through `ElationCore` on the same Punchline, Certified Banger and hits as the table's kits. New: `followedUp`, `energized`, `dealt`, the forced Skill (`force`), the conversion, `UNKNOWN_PID`, `elationTableClaim`, `elationPlayedSentences`. |
| `engine.ts` | `Profile.elation` and `Profile.energyPerAttack`. A fixed gain per attack replaces the generic gain per action. `energize` signals the Energy really stored. A "follow-up" signal reaches the Elation state. The aura's DMG dealt is added in `earned`. |
| `profiles.ts`, `fight/squad.ts`, `fight/abilities.ts`, `abilities.ts` | The page is read once per profile and passed to the fight; `clausesOf` moved to `abilities.ts` so that the coverage record and the Elation reader split a sentence the same way. |
| `moves.ts` | The reason for a skipped Elation sentence no longer says that anything plays it. |
| `kits.ts` | A line is "Elation engine" only for a sentence with a claim. An Elation DMG sentence no longer gives a generic move shape. |
| `catalog.ts` | The data check names a character under the Elation engine only for claimed sentences. A table member with no claimed sentence gets a note of its own: the engine plays its own kit for them, tied to no sentence of the page. |
| `coverage.ts` | A sentence of these two characters gets the reader's claim for its clause, or its NOT PLAYED reason. |
| `components/currencywars/Elation.tsx` | A participant with no known Participant ID is shown first, dashed, with "(ID unknown, place assumed)". |

### The abilities

Seven kinds (`ElationAbility`), each read from a whole sentence form and never from a name or a word: `attack-gain`, `move-gain`, `gated-hit`, `aura`, `forced-skill`, `energy-banger`, `elation-skill`. A sentence that is none of the forms gives no ability and is NOT PLAYED in the record.

**Participation** comes from the rows of the position the character stands in:

- an Elation Skill row with amounts: the character uses that Skill in each Aha Instant ("listed");
- no such row, and a Talent that says what they gain while using their Elation Skill: they take part, receive Certified Banger at the start and after each Instant, and deal nothing with a Skill ("named");
- neither: they keep their abilities and are no participant.

**Does either character alone make the fight an Elation fight?** Yes, when their page gives the position at least one ability or a participation, and through that alone. A name, the Elation Bond, a Strength value or a page with only NOT PLAYED sentences does not (`kitOf`). Tested in "who makes a fight an Elation fight" and, in whole runs, by the oracle on six boards.

| | On-Field | Off-Field |
| --- | --- | --- |
| Trailblazer (Elation) | Skill adds Lightning Elation DMG to all enemies at 30/37/54% while they hold Certified Banger, counting the highest Certified Banger in the squad. Fixed 10 Energy per attack. Punchline per attack as listed. "That Smile Hits Different": Elation for the squad's Elation members and DMG dealt for the others, 20/40/80%. Takes part in Instants with no Skill of their own (none is listed for the position). | The same Skill sentence, aura and gains where the page repeats them. Certified Banger with the Skill as listed. Ultimate: 5 Punchline, then the designated On-Field ally gains Certified Banger and uses their Elation Skill once with the fixed Punchline. Their own Elation Skill in each Aha Instant. |
| Evanescia | The Skill's Elation DMG for the enemy the Skill attacked, the Ultimate's (counting at least the 480 Energy her card lists) and Master Fox's Follow-Up ATK's, each while she holds Certified Banger. Energy gained gives as much Certified Banger and the reverse, at most 100 in one instance, never back and forth. The position lists no Ultimate row, so the Ultimate the fight casts at 480 Energy is the pack's typical one (ASSUMED, as for every position with a cost and no row). Takes part in Instants with no Skill listed. | The Skill's (for the enemy the Skill attacked), the Ultimate's (for all enemies, then once for an enemy its random hits struck; counting at least the 480 Energy her card lists) and Master Fox's Elation DMG while she holds Certified Banger. Energy gained gives as much Certified Banger and the reverse, at most 100 in one instance, never back and forth. Her Elation Skill in each Instant with its 5 Certified Banger. 5 Punchline with her Skill. |

The amounts in the table are the snapshot's pages'. The fixture's two invented pages (`ELATION_PACK` in `roster-stage2.ts`) keep the sentence forms with numbers of their own, and the offline roster has shorter pages.

On the local snapshot the On-Field page of the Trailblazer lists 3/4/6 Punchline per attack and the Off-Field page 3. The Off-Field page also states "Skill regenerates 30 Energy" in the Ultimate row, which the profile reads as a gain per action: an Off-Field Trailblazer on the real page receives that 30 and the fixed 10 with a turn move that is used, 10 with an Ultimate, and nothing for a turn whose Ultimate cleared the wave and left no Skill to use. The generic gain is added in neither position. Both of Evanescia's cards on the snapshot list 480 Energy, and the fight casts her Ultimate at 480 in both positions.

### The two sources for the forced Skill

| | Certified Banger | Fixed Punchline | Stars shown |
| --- | --- | --- | --- |
| HSR Wiki page, as quoted in `CURRENCY_WARS_MISSING_AND_ASSUMED.txt` (now at lines 1302 to 1304; the task named lines 1103 to 1105, where the file had it earlier) | 20 | 20 / 30 / 40 | 1 to 3 |
| Unofficial values supplied with the task (hsr.nanoka.cc, 4.7.55) | 10 | 20 | 1 only |

Both are kept in `ELATION_PAGE_SOURCES.forcedSkill`. The reader has no value of its own: it plays the amounts of the page it is given. The local snapshot's Currency Wars page states the wiki's 20 and 20/30/40, and so does the offline fixture, which is the chosen fallback (`fallback: "wiki"`). A page that states 10 and 20 is played with 10 and 20 (tested). Unresolved: whether the grant is 10 or 20, and whether the Punchline grows with the star. The unofficial page shows one star, where both give 20 Punchline, so the two sources contradict each other only in the grant. I did not open either site in this task; the unofficial values are the ones the task supplied.

Selected values by star, tested: 20 Certified Banger at every star; 20, 30 and 40 Punchline at one, two and three stars; at four stars the page lists no value and the sentence is NOT PLAYED.

### ASSUMED readings added

In `ELATION_PAGE_ASSUMED`, each with its reason beside it:

| Name | Reading |
| --- | --- |
| `unknownId` | No page gives either character's Participant ID. They use their Skill before the participants with a known ID, in board order. |
| `designated` | The Ultimate designates the On-Field ally with an Elation Skill the fight can play and the largest Elation base, the first on the board among equals. With no such ally nobody is designated. |
| `maxEnergy` | "Max Energy" is the Energy cost the fight casts that Ultimate at, the number the character's card lists. |
| `skillTarget` | Elation DMG "to the attacked enemy target" with the Skill goes to the enemy the turn move was aimed at, when it still stands, and to nobody when it does not. It is not moved to another enemy. |
| `ultimateTarget` | Elation DMG "to the enemy target randomly attacked by the Ultimate" is dealt once, to the last enemy a random hit of that Ultimate struck that still stands; for an Ultimate without a random hit, to the enemy it was aimed at; to nobody when none stands. The page does not say whether each enemy struck at random takes it. |
| `conversionCap` | The page's number bounds the Certified Banger one gain of Energy gives and the Energy one gain of Certified Banger gives. The page's sentence states the first. The second is from the unofficial page (hsr.nanoka.cc/currency/role/150502, 4.7.55: the two "feed each other, at most 100 at a time"), a research finding supplied with the task. I did not open the site. |

In `ENERGY_ASSUMED` (`fight/energy.ts`), with its reason beside it: a card's number is the Energy cost of an Ultimate from 40 to 480 (it was 40 to 400). 480 is the largest number a card of the 4.7 snapshot lists that its page treats as Energy; the others outside 40 to 400 are 8, 9, 12 and 24 (charges) and 120,000 (Castorice's Newbud). Stored Energy is capped at 400 as before, or at the character's own cost when that is more (`energyRoom`).
| `gateBeforeGain` | The gate and the amount counted are read before the same move's own Certified Banger gain. |

Said in the claims' reasons and in the code where they apply:

- "Their Skill" is the turn move and "an attack" is the turn move or an Ultimate the fight plays with damage, as for the table's kits.
- "Elation members" are the squad's characters with an Elation kit in this fight; "other members" are the squad's other characters. Aha and summons are neither.
- Energy the simulator's cap cuts gives only as much Certified Banger as was kept (`energize` in `engine.ts` signals the Energy stored).
- A gain the page itself states for the Skill is given beside the fixed gain per attack, and only on a turn whose turn move is used.

### NOT PLAYED, each with its own reason in the record

- The Off-Field Ultimate's CRIT DMG for the designated ally, and the dispel. A fight has no CRIT DMG and nothing stands in for it. No approximation is used, so nothing is partial here.
- Evanescia's Elation from a share of her CRIT DMG.
- The advance for a designated ally without an Elation Skill, and the Skill launched later on a new enemy.
- The 240 accumulated Energy as the trigger of Master Fox's Follow-Up ATK: the Follow-Up ATK the fight launches is the move reader's.
- The conversion that needs Evanescia's Participant ID.
- Every amount a page leaves blank or lists no value for at a star. No conversion rate, Participant ID or higher-star amount is made up. A list that ends before the star leaves out that amount alone: the fixed Energy of the same sentence is one number for every star and is still given.
- A bound on the conversion on a page with no sentence that converts anything: there is nothing for it to limit, and it gives no ability and does not make the fight an Elation fight.
- The Talent that names an Elation Skill, for a position that lists none.

### Tests

`cw-elation-characters.test.ts` (51 tests, 5 of them only with the snapshot):

- The reader: amounts by star for both characters in both positions, both sources, no made-up amount, wording and not names.
- The state: the gated Skill's percent, recipients and the highest Certified Banger; the gate and its two turns; one Lucky Strike draw for a hit that is played and none for one that is not; the aura's recipients in both positions; the Ultimate's 5 Punchline and one forced Skill with 20 Certified Banger; an Ultimate without damage is no attack; nobody designated, and no Skill on an empty wave; a forced Skill cannot set off another; the Instant's order; Evanescia's conversion with its cap and no way back, the Ultimate's floor, the closed gate, her Elation Skill, the On-Field position.
- Who makes a fight an Elation fight; the table's order and Pearl's and Sparkle's fights unchanged.
- Whole fights: the fixed 10 Energy as the only Energy of the move (casts at the times that follow from it); a page-stated gain beside it; the capped Energy; the forced Skill counted per Ultimate and outside any Instant; the same seed gives the same fight.
- Honest reporting: one claim per typed ability, the NOT PLAYED reasons, kit lines, move explanations, the data check, the preparation panel.

`cw-report-oracle.test.ts` got an independent reading of the Elation abilities: it keeps its own ledgers of Punchline, Certified Banger (with the move it was granted on) and Energy from the events, and checks every gated hit, cast, conversion note, forced Skill and Instant order against them. It accepts the five new fights with exact counts and refuses sixteen altered records with pinned messages (ten from the first version, six added with the second). A third test plays six boards as runs (each character alone in each position, both together on a Boss node, and the Trailblazer on an Express board) with the two fixture pages and without them: with the pages each is an Elation fight with one Aha and the expected participants; without them none is, except the board that also holds Sparxie.

Two expectations in `cw-coverage.test.ts` encoded the defect and were corrected, not loosened: one required "No Elation handler" to be shown for the Trailblazer, the other required every Elation sentence of the two characters to be NOT PLAYED. They now require the typed reasons, no "played" status, a claim id for every partly played clause, and NOT PLAYED at a star with no listed amount and for wording or participation alone.

Eleven changes were undone one at a time and the Elation test files were run against each. Every one was caught:

| Undone | Tests that failed |
| --- | --- |
| `energize` signals the Energy asked for instead of stored | 1 |
| The generic gain per action added beside the fixed gain | 6 |
| A forced Skill may start inside another | 1 |
| The gated Skill counts the holder's own Certified Banger | 4 |
| No cap on one conversion | 1 |
| The gate removed | 6 |
| The data check's note on table kits removed | 1 |
| Designation by board order | 2 (the oracle and the seeded record; no test of the state alone covers it) |
| A page of NOT PLAYED sentences alone gives a kit | 2 |
| Energy from Certified Banger is turned back | 8 |
| The fixed Energy dropped with a Punchline list that has no value for the star | 1 |

### Working records

`baseline-2.0.1.json`, `golden-fights.json` and `clear-rates-stage1.json` were not written and replay unchanged.

`golden-stage2.json` was rewritten with `CW_GOLDEN_UPDATE=1`. It went from 42 fights to 47. Compared record by record, the 42 are identical and five are new:

| Scenario | Why it is recorded |
| --- | --- |
| `s2-elation-trailblazer-on-field` | The pages alone bring Aha (no Elation Bond). The gated Skill counts the highest Certified Banger in the squad and is closed while the Trailblazer holds none; 3 Punchline per attack; the aura's two kinds of recipients. |
| `s2-elation-forced-skill` | A fixed 10 Energy per attack and no generic gain decide when the Ultimate is cast; each cast gives 5 Punchline, 20 Certified Banger and exactly one forced Skill counting a fixed 20 Punchline, outside any Aha Instant. |
| `s2-elation-forced-skill-designation` | At three stars the forced Skill counts 40 Punchline and goes (ASSUMED) to the ally with the larger Elation base; the other is given nothing. |
| `s2-elation-evanescia-off-field` | The conversion in both directions and never back, the three gated hits with the Ultimate's floor, her Elation Skill before Aha's with its 5 Certified Banger, with the Elation Bond's Aha. |
| `s2-elation-evanescia-on-field` | Only the Skill's Elation DMG; participation with no Skill listed; no Ultimate, so no conversion. (As first recorded. The second version records an Ultimate at 480 Energy and the conversion here: see below.) |

The five were recorded again for the second version. The reasons per fight are under "Second version, after review".

### Coverage counts

Sentences by status, at one star, on the commit before this task and now.

| Pack | | Played | Partly played | NOT PLAYED | Description |
| --- | --- | --- | --- | --- | --- |
| Local snapshot (1,183 sentences) | before | 9 | 379 | 680 | 115 |
| | after | 9 | 406 | 653 | 115 |
| | after the second version | 9 | 414 | 645 | 115 |
| Offline roster (48 sentences) | before | 3 | 18 | 27 | 0 |
| | after | 3 | 25 | 20 | 0 |
| | after the second version | 3 | 25 | 20 | 0 |

On the snapshot 41 sentences changed, all of them the two characters'. NOT PLAYED to partly played (27): the Trailblazer On-Field 4 and Off-Field 9, Evanescia On-Field 3 and Off-Field 11. Same status with a new reason (14): thirteen NOT PLAYED sentences that now say exactly why, and the Off-Field Trailblazer's Skill sentence, which keeps its ATK damage and gains a claim for its Certified Banger. On the offline roster ten changed: seven to partly played and three NOT PLAYED with a new reason. Nothing became "played": every claim names its assumption.

The second version changed 15 sentences on the snapshot and one on the offline roster. NOT PLAYED to partly played (8): On-Field Evanescia's two conversion sentences, its bound, her Ultimate's Elation DMG and its Max Energy sentence (the position now casts an Ultimate); and the turn speed sentence of the Off-Field Trailblazer, The Dahlia and Mydei, worded "takes action at", which is now read. Same status with a new reason (7): the Skill's and the Ultimate's Elation DMG and the Max Energy sentence where they were already partly played, the Off-Field bound, and the two "fixed 10 Energy" sentences, which now say whether the page states another gain for the move. The offline roster's one is that sentence.

### Behaviour that moved outside the two characters' Elation effects

Compared on the snapshot between the commit before the task and now, for every character in both positions at one to four stars (480 views): the typical kit, every squad stat and every move set are identical. One profile differs apart from the new fields: the On-Field Trailblazer no longer attacks all enemies with their ordinary attack.

Kit lines of six of the table's members changed label. At one star 51 lines that read "Elation engine" by membership now carry the label the kit reader gives them without it (Aeon ★ Aha 4, Aventurine • Waveflair 6, Yao Guang 11, Silver Wolf LV.999 4, Sparxie 12, Pearl 14). Lines with a claim keep the label.

### Second version, after review

The review found six defects and one wrong explanation. All seven were right and are fixed. Each has a test that fails without the fix: the seven fixes were undone one at a time and the three Elation test files were run against each, offline and with the snapshot.

| Review point | What was wrong | What changed | Tests that failed with the fix undone (offline / snapshot) |
| --- | --- | --- | --- |
| Aha's SPD in the fight | `createElation` left each member's page out when it worked out Aha's SPD, so a fight with page-kit members ran Aha at the bare 80 (or at the table members' share) while the preparation screen showed the full value. | The page is passed through. One function gives both numbers. | 5 / 6 |
| 480 Energy | Both of Evanescia's cards list 480. The reader took a card's number as a cost only up to 400, so On-Field she had no Ultimate and Off-Field the cost fell back to the simulator's 120 for a damaging Ultimate with no cost. | One rule for the profile, the Elation reader and the Energy store (`energyCostOf`, `energyRoom` in `fight/energy.ts`): 40 to 480 is a cost, and a character whose cost is above 400 may hold that much. | 14 / 17 |
| The bound in both directions | The real page states the conversion in separate sentences. Read that way the bound held only for Certified Banger from Energy: an Instant with 111 Punchline gave 111 Energy. | One bound for both directions (`conversionCap`, ASSUMED for the second direction). The reader accepts the separate-sentence form and the one-sentence form. | 1 / 2 |
| Energy stated for the Skill | The page-stated Skill Energy was given on a turn whose Ultimate had cleared the wave, where no Skill is used. | The gain needs the turn move to have happened. This holds for kits with a fixed gain per attack or with Elation page abilities (see the open points). | 3 / 4 |
| The Ultimate's second amount | It went to the weakest standing enemy whatever the Ultimate had hit. | The fight keeps whom each Ultimate and turn move was aimed at and whom its random hits struck (`aims` in `engine.ts`). The second amount goes where `ultimateTarget` says, the Skill's where `skillTarget` says. No random number is drawn for either: a fight with the rider and the same fight without it draw equally often (tested on four seeds). | 4 / 5 |
| A bound alone | A page with the bound and no conversion sentence gave an ability with both directions off, a partly played claim and an Elation fight. | The ability and the claim need a conversion that was read. The bound alone is NOT PLAYED with its own reason. | 1 / 1 |
| The Energy claim | It said the page states no other gain where the Off-Field Trailblazer's page states 30 for the Skill. | The reason names both gains and their sum when the page states the second. | 1 / 2 |

**Found while testing against the real pages.** The Off-Field Trailblazer's page states its turn speed with the words "takes action at". The readers knew only "acts at", so the Trailblazer acted at 100% of their SPD. `moves.ts`, `kits.ts` and `coverage.ts` now read both wordings. The Dahlia's and Mydei's Off-Field pages use the same wording and are read the same way: on the snapshot their profiles gain the stated speed (1.6, 2, 2.4, and 2.8 for Mydei at four stars).

**Tests corrected because they encoded a defect.**

- The snapshot test for Evanescia required that she have no Ultimate On-Field. It now requires 480 on both cards and an Ultimate cost of 480 in both positions.
- The whole-fight test for the On-Field Trailblazer pinned Aha's first Instant at 125 Action Value (80 SPD). Aha runs at 180 SPD there and the test pins 55.56 and 111.11.
- The oracle asked that no Instant of `s2-elation-forced-skill` count exactly 20 Punchline, as a stand-in for "the forced Skill does not count the squad's Punchline". With Aha at the right SPD one of the seven Instants does count 20. The oracle now records the squad's Punchline at each forced Skill and requires 10 and 17 there, which is the statement itself.

**`golden-stage2.json`** was rewritten with `CW_GOLDEN_UPDATE=1`. Compared fight by fight with the file of the commit before: 47 fights in the same order, 42 identical, these five changed.

| Scenario | Why it changed |
| --- | --- |
| `s2-elation-trailblazer-on-field` | Aha acts at 190 SPD, not 80: 7 Instants where there were 3, so the Trailblazer's gate is closed on 4 turn moves where it was on 12. Evanescia's Ultimate costs 480. The scenario gives her 150 Energy at the start so that one cast still falls inside the fight (at 198.88; there were two at the earlier cost). Its second Elation amount goes to the enemy her last random hit struck, the second of the row, where it went to the weakest. Her fixture Ultimate has three random hits now, so that there is such an enemy. |
| `s2-elation-forced-skill` | Aha acts at 190 SPD, not 100: 7 Instants where there were 4. The casts stay at 120 and 300. The pack's typical Ultimate multiplier moved with the fixture Ultimate's new hits, and the Trailblazer's Ultimate, which has no damage row of its own, uses it. |
| `s2-elation-forced-skill-designation` | Aha acts at 176 SPD, not 112: 7 Instants where there were 4. With the larger typical multiplier the first Ultimate clears the first wave: its Certified Banger is given, no Skill is forced on an empty wave, and the Trailblazer's turn move is not used, so the fixed Energy of that attack is not gained and the second cast comes one turn later (399.94, was 374.94). One forced Skill where there were two. |
| `s2-elation-evanescia-off-field` | Aha acts at 100 SPD, not 80 (4 Instants, were 3). The cost is 480, with 200 Energy given at the start: one cast at 199.25 where there were two. The second amount goes to the enemy the last random hit struck. Energy from Certified Banger is bounded at 100. |
| `s2-elation-evanescia-on-field` | Aha acts at 100 SPD, not 80. She has a cost of 480 On-Field, with 150 Energy given at the start: the conversion is played (14 notes, most of them for the Energy of hits she takes), one typical Ultimate is cast at 199.5 and adds Elation DMG to all enemies and to the enemy it was aimed at. The Skill's Elation DMG goes to the enemy the Skill attacked. |

`baseline-2.0.1.json`, `golden-fights.json` and `clear-rates-stage1.json` were not written and replay unchanged.

**The oracle** follows the new rules from the events alone: a store of Energy capped at the larger of 400 and the cost; one conversion note per gain of Energy, for the turn and for each hit taken; the enemy each turn move and each Ultimate hit; and the recipient of each Skill's and each Ultimate's second Elation amount. Its expected counts for the five fights were replaced with the re-recorded ones.

**Outside the two characters.** Profiles, typical kit, squad stats and move sets were compared on the snapshot between the commit before the second version and now, for every character in both positions at one to four stars (480 views). Four characters differ: Evanescia (cost 480 in both positions; On-Field an Ultimate), the Off-Field Trailblazer, The Dahlia and Mydei (the stated turn speed). The data check's counts are the same.

### Verification

Run on 2026-12-18 on the final files of the second version, with the coordinator's command run locally: `tsc --noEmit` clean, `eslint src` clean, 48 test files, 805 tests passed, 14 skipped (the ones that need the snapshot), none failed. With `CW_PACK` set to the local snapshot all 48 files passed: 820 passed, 1 skipped.

Sentences added since the commit before the task were compared with the snapshot's 2,251 sentences. Of 379 added, 28 are close to a snapshot sentence (0.8 or more of its words in order). Seven were in the repository before the task. Thirteen in fixtures and tests keep a page's form with numbers of their own. The other eight are the reader's own patterns in `fight/elationAbilities.ts`, which must match the page's wording to read it; three of them hold no number to differ in. No sentence of this section is among the 28.

### Not checked, and open points

- **Which source is right** for the forced Skill's grant is not settled (above). The fights follow the page they are given.
- **The Off-Field Trailblazer's Energy on the real page** is 40 per turn move (the page's 30 and the fixed 10). If the page's 30 is meant for another move, the Ultimate is cast too often. ASSUMED, and not measured against the game.
- **Skill Energy on a skipped turn, for other kits.** The gate of the second version applies to kits with a fixed gain per attack or with Elation page abilities. Every other kit whose page states a gain for the Skill still receives it on a turn whose Ultimate cleared the wave: a stage 1 Express test ("Whistle follows only the wearer's actual Ultimate") pins a cast time that depends on it. Applying the gate to every kit is the same defect in other characters and moves that test's expectation; not done here.
- **The move reader and "to all enemies, then deals N instance(s)".** A sentence of that form is read as N hits on all enemies. The fixture's Ultimate says "to all enemy targets, then deals 3 instance(s)", which is read as one hit on all and three at random, as the real page's Ultimate is. Not fixed.
- **The Dahlia and Mydei** act faster Off-Field on real data since the "takes action at" wording is read. No fixture fight holds that wording outside the Elation tests, and what it does to their squads was not measured.
- **The second amount of Evanescia's Ultimate** goes to one enemy. If the game deals it to each enemy the random hits struck, the fight deals too little against several enemies. ASSUMED.
- **The table's kits are under-claimed.** The engine plays effects of the seven table characters that no sentence is tied to: Yao Guang's Zone and "Great Boon", the Aha SPD bonuses, the share of Aha's stats on a Basic ATK, Pearl's Repellency and next-attack DMG, Silver Wolf LV.999's Hidden MMR at the start. The record already called those sentences NOT PLAYED ("Participation alone does not establish this Elation effect") and the kit lines now agree with it. The data check says so for the members with no claimed sentence. Tying each to its sentence needs a claim rule and a test per effect in `elationTableClaim`; not done here.
- **A claimed Elation Skill sentence can carry a move label.** Yao Guang's "to all enemies" Elation Skill sentence is claimed in the record and labelled "fights as: hits all enemies" in her kit lines. The table's characters were left as they were in this respect.
- **Designation has no test of the state alone.** The oracle and the seeded record pin it.
- **The three real pages are tested only with the snapshot** (three tests). The coordinator's run plays the offline roster's shorter pages and the fixture's two pages.
- **How much real squads with these two characters gain** was not measured, and nothing was retuned. Stage 3 does that.
- **`ELATION_ASSUMED.damageScale` and the two targets of an area hit** are the table's and apply to these hits as well. The weakest-enemy rule applies to the table's single hits, and no longer to a hit a page gives to an attacked enemy. Otherwise unchanged.
- **The three generated documents** were not regenerated. `CURRENCY_WARS_MISSING_AND_ASSUMED.txt` still has "played by the Elation engine" for the On-Field Trailblazer (line 995) and does not list `ELATION_PAGE_ASSUMED`. The last task of the stage regenerates them from the snapshot.
- **`Elation.tsx`** was rendered in a test, not looked at in a browser. End-to-end tests were not run.

## Task 7: damage clauses and Counter-related investments (suggested task 8)

Every claim below was read in the code or measured by a test run on 2026-12-18 and 2026-12-19. Where something could not be checked, it says so.

### What was wrong

- **Damage clauses that only one generic reading played.** The move reader keeps one Follow-Up ATK and one Counter per page, the strongest, and puts a conditional hit into every use of the move at an ASSUMED share. A page that states its own trigger, cost, target or tally was played with none of it, or not at all. Section 1.4 of `CURRENCY_WARS_MISSING_AND_ASSUMED.txt` lists 30 such rows.
- **A Follow-Up ATK that could never be launched was claimed.** The offline page of Ashveil has one sentence of her Follow-Up ATK (it consumes Charge) and no sentence on the Charge she starts with or on which enemy is the "Bait". The profile still got a generic Follow-Up ATK (375% after every fifth ally attack) and the card and the record said so.
- **Strength Through Setbacks** was a flat average on the squad. The page ties it to the Counter King and to the attacks that character receives.
- **Intern Development Plan** on an older pack reads "Unknown" for its item. Nothing was granted and the plan was shown as partly played with a missing item.
- **Astropolis Merchant Guild** paid its Lucky Strike Rate twice: once from the Bond's own rule and once from the generic reader of the summary (Lucky Strike Rate stood 2 points above Lucky Strike DMG).
- **Acheron** fights with the typical kit and nothing said why.

### What changed

| File | Change |
| --- | --- |
| `fight/damageAbilities.ts` (new) | `readDamagePage(rows, stars, moves, hasUlt)` reads whole sentence forms (the table `F`) for one position at one star and returns typed abilities, effects around the turn move and the Ultimate, marks, the equipment multipliers, the record, card notes and one claim per sentence. It holds this task's ASSUMED readings (`DAMAGE_ASSUMED`) and the reasons of three clauses that were evaluated and stay NOT PLAYED (`DAMAGE_NOT_PLAYED`). |
| `fight/abilityTypes.ts`, `fight/abilities.ts` | New trigger `ally-ultimate`; conditions `actor-place` and `struck` (an attack reached the enemy that has a mark); effects `struck-hits`, `mark`, `dot-burst`, `reset`, a tally of kind `recorded`, an HP cost of Max HP, Energy for the owner, a point maximum; a cap per launching character that the owner's own Ultimate gives back; a stated amount of points spent; target "the enemy with the mark". |
| `engine.ts` | One handler per new effect. Marks are settled when none stands (`settleMarks`). `gearOf` multiplies each instance of a character's DMG by the pieces they wear. `recorded` keeps the record of the squad's DMG. `a.lost` keeps the HP a character lost. Strength Through Setbacks counts the attacks that reach the Counter King (`FightIn.setbacks`). True DMG is dealt as it is. |
| `moves.ts`, `profiles.ts`, `fight/kitSize.ts`, `kits.ts` | The damage page is read once per profile and merged into it. A Follow-Up ATK this reader plays with the page's own trigger is not also compiled from the move reader's selection. The record is left out of the kit that is sized. `TYPICAL_KIT` and `typicalKitReason` say why a page is played with the typical kit. |
| `coverage.ts` | A sentence with a damage claim gets that claim or its NOT PLAYED reason before every other rule. A character on the typical kit shows the reason. |
| `rules.ts`, `fight/assemble.ts` | `SETBACKS_ASSUMED`; the rule gives `{ per: 0.05, cap: 99 }` to the fight and the assembler names the Counter King. Faster, Luckier keeps its average, with the reason beside it. |
| `specialItems.ts`, `run.ts`, `gear.ts` | `UNNAMED_ASSUMED`; the plan's grants; the text shown for an unnamed item. |
| `combat.ts` | The Guild's Lucky Strike Rate is counted once. The gaps are listed beside it. |
| `components/currencywars/CharacterCard.tsx` | Shows the typical kit reason. |

### Section 1.4, row by row

Each of the 30 rows was evaluated on its own on the local snapshot. "Partly played" means the record gives a claim id and names the assumption; nothing became "played".

| Row | Now | What is played, or why nothing is |
| --- | --- | --- |
| Ashveil, the "Bait" and its Follow-Up ATK | partly played, this task | Below, "A mark and a Charge". |
| Tribbie On-Field, Follow-Up ATK and "Rocket Components" | partly played, this task | Below, "After an ally's Ultimate". |
| Tribbie Off-Field, the same | partly played, this task | The same. |
| Tribbie Off-Field, the Zone's Additional DMG on the highest-HP target among those hit | partly played, this task | Below, "The Zone". |
| Welt Off-Field, an instance of the Skill's multiplier | partly played, this task | Below, "A share of the Skill's multiplier". |
| Yunli On-Field, own Follow-Up ATK by equipment | partly played, this task | Below, "Equipment thresholds". |
| Yunli Off-Field, other allies by equipment | partly played, this task | The same. |
| Hysilens Off-Field, every DoT deals damage at once | partly played, this task | Below, "DoT at once". |
| Blade On-Field, the Ultimate's HP-loss tally (two rows) | partly played, this task | Below, "HP-loss tally". |
| Cipher Off-Field, True DMG from the record | partly played, this task | Below, "The record". |
| Hyacine, the healing tally | partly played since Task 4 | Unchanged. |
| Yao Guang (two rows) | partly played since Task 5 and the Elation table | Unchanged. |
| Trailblazer (Elation) On-Field | partly played since Task 6 | Unchanged. |
| Evanescia Off-Field | partly played since Task 6 | Unchanged. |
| Blade Off-Field, the same tally (two rows) | NOT PLAYED | The position lists no Energy cost and uses the Ultimate when HP is below 1% of Max HP. The fight has no such moment: a killing blow revives the character at full HP. The Ultimate is not cast, so nothing is dealt from the tally. |
| Mortenax Blade, "Blade Quenching" | NOT PLAYED | The quantities are tracked: the fight knows what each character wears. Three readings would still be ASSUMED (whether Off-Field and benched characters count, which enemy "the target" is when an attack reaches several, who deals an amount sized from another character's Max HP), and the fight has no state one character's kit gives to another. Evaluated and not implemented. The record gives this reason (`DAMAGE_NOT_PLAYED.mostEquipped`). |
| Rappa, Break DMG at the third hit | NOT PLAYED | The fight has one Break DMG amount per Weakness Break and no Break DMG of a character to take a share of; the move reader does not number a move's hits; the Charge from Weakness Breaks is not counted (`DAMAGE_NOT_PLAYED.breakRider`). Super Break stays a gap. |
| Castorice On-Field, Joint ATK | NOT PLAYED | No attack that two units make together, and the Skill that launches it replaces the ordinary one only while Netherwing is on the battlefield, which nothing switches on. The ordinary Skill is played (`DAMAGE_NOT_PLAYED.jointAttack`). |
| Castorice Off-Field, six hits | NOT PLAYED | The "Newbud" limit is not kept. |
| Hanya | NOT PLAYED | "Burden" stacks and Skill Points are not counted, and "base DMG" has no size. |
| Huohuo | NOT PLAYED | Height is not tracked. |
| Acheron | NOT PLAYED | The clause depends on the enemy's HP. The page gives no ordinary amounts, so the typical kit is used (below). |
| Cyrene (two rows) | NOT PLAYED | They take effect only with the Summon Bond rows the fight does not play. |
| Feixiao (two rows) | NOT PLAYED | They depend on states with no timing in the fight ("Ensign", "Cloud Marshal"). |
| Topaz, the adjacent rider | NOT PLAYED | How often it applies is not stated. |

Height, Super Break, enemy-HP and unsupported Summon Bond rows are gaps as before.

### The clauses that are played

All of them are read from the sentence form and never from a name. The amounts are the page's for the owner's star. The invented pages of the tests keep the forms with numbers of their own (`DAMAGE_PAGES` in `fixtures/cw/scenarios-stage2.ts`).

- **A share of the Skill's multiplier** (Welt Off-Field). After the Skill's hits, the stated number of instances at the stated share of the multiplier the Skill lists for the star, in the Skill's own attack. ASSUMED target (`skillExtraTarget`): the move's main target. NOT PLAYED where the Skill lists two different multipliers: the page does not say which one it is a share of.
- **Equipment thresholds** (Yunli). Off-Field: every other character deals the value for the pieces they wear on every instance of DMG, DoT included (`gear`); a summon or helper wears nothing. Both positions: the owner's Follow-Up ATK deals the value for the pieces the owner wears. The three values are the three thresholds at every star. Yunli's page lists no amounts for a Follow-Up ATK, so the one multiplied is the kit reader's generic one, and the claim says so. It is not applied to her Counters: no Currency Wars source says that a Counter is a Follow-Up ATK.
- **DoT at once** (Hysilens Off-Field). After the Ultimate's hits every DoT on every enemy standing deals the stated share of one tick. Each is dealt as the DoT of the character who applied it and under the attack that applied it, and its remaining turns are unchanged (`dotBurst`). The sentence gives its owner no DoT of their own.
- **After an ally's Ultimate** (Tribbie). A Follow-Up ATK on all enemies after an On-Field character's Ultimate (On-Field the page says another character's), with or without damage, never after an Off-Field one's. The stated number of times per character; the count comes back with the owner's own Ultimate. Points are gained when entering combat, after each attack by the squad (`attack`) and with the owner's Ultimate, up to the page's maximum. The Follow-Up ATK uses up all of them: one more hit on a random enemy per stated number of points, each chosen on its own. The sentence that keeps the Follow-Up ATK for enemies arriving later is NOT PLAYED: the fight has no launch that waits for a target.
- **The Zone** (Tribbie Off-Field). From the Ultimate that activates it to the end of the fight (`zone`; the page gives it no duration in this position): after each attack by the squad, one instance of Additional DMG per enemy the attack reached, each on the enemy with the highest current HP among the reached enemies still standing. It is Additional DMG of its own path, and launches no Follow-Up ATK.
- **A mark and a Charge** (Ashveil Off-Field). One enemy has the "Bait" at a time: the enemy with the lowest HP whenever none has it (first in the wave's line-up among equals, `markTie`), and the enemy the Skill designates. After an On-Field character's attack reaches the marked enemy the owner gains the stated Energy, then spends the stated Charge, if held, on a Follow-Up ATK at the enemy that has the mark then. The Skill's further hit is dealt only when its target already had the mark. After the Ultimate: the stated Charge, then one enhanced Follow-Up ATK on all enemies for no Charge. NOT PLAYED: the "Gluttony" stacks and the instances they pay for (the move reader had put that instance into every Ultimate), and any other way a Follow-Up ATK becomes enhanced. A page without the sentence on the starting Charge, or without one that says which enemy has the mark, launches nothing and its claim says which sentence is missing.
- **HP-loss tally** (Blade On-Field). The Ultimate first consumes the stated share of Max HP, never the last point (`hpCost`), then deals the stated share of Max HP plus the stated share of the HP lost since the last Ultimate, to the main target and to the enemies beside it. The tally counts HP taken by enemies after Shields and HP the character's own abilities consumed (`hpLoss`), up to the page's cap, and starts again after the Ultimate. The underlying quantity is tracked by the fight (`a.lost`). The page must give both the cap and the reset, or none of it is played.
- **The record** (Cipher Off-Field). The enemy with the highest Max HP has the "Patron" whenever none has it and after each Skill; the Ultimate's target has it after the Ultimate. The owner records the stated share of every instance of DMG the squad deals to the marked enemy and the stated smaller share of DMG to the others, as applied: nothing past an enemy's HP, no carried overkill, no True DMG (`record`). The Ultimate deals the stated share of the record to its target and the stated share divided evenly among all enemies standing, as True DMG with no modifier, and the record starts again. Her Follow-Up ATK is launched when another squad member's attack reaches the marked enemy, the stated number of times between her turns (`perTurn`). The underlying quantity is every damage instance the fight applies, which it tracks.

`DAMAGE_STAT_RATIO` repeats `MOVES_ASSUMED.statRatio` (a Max HP amount as a multiple of the same percent of ATK) and a test keeps the two in step.

### Strength Through Setbacks

**Who the Counter King is** comes from Currency Wars evidence: the Counter Bond's summary on the snapshot says that the On-Field Counter character with the most equipment becomes the Counter King. The assembler picks that character while the Counter Bond is active, the first in board order among equals (`SETBACKS_ASSUMED.tie`, `.bond`). With no Counter Bond active or no On-Field member there is no Counter King, nothing is counted, and the rule gives nothing.

**What is played.** Each enemy attack that reaches the Counter King is one stack, absorbed by a Shield or not; an area attack is one; a strike back and a burn are not attacks received (`.attack`). The stack is counted before the Counter that answers the attack (`.order`). Each stack adds 5% of the listed DMG of the Counter the fight plays for the Counter King (`.growth`). The stacks last through the fight and every fight starts from none.

**ASSUMED, in one place (`SETBACKS_ASSUMED` in `rules.ts`):** the 99 is a cap on stacks, so at most +495% (`.cap`); and the 5% is added to the Counter the fight does play, because the Bond's own "Base Counter DMG" has no size in any source and is not in the fight. A Counter King whose kit plays no Counter collects stacks and nothing is multiplied.

The flat average the rule had before is gone.

### Intern Development Plan

The plan gives one item when picked and two more at the fourth node entered after it, once. On the local snapshot the page names the Intern Projector in both sentences, and the run uses the name the text gives. On a pack whose text reads "Unknown", the item is the Intern Projector by the identification supplied with the stage's research (`UNNAMED_ASSUMED`, source hsr.nanoka.cc, not the wiki): ASSUMED, and the run log and the shown text say "name ASSUMED". I did not open that site. An unnamed item of any other plan stays unnamed and is not granted.

### Faster, Luckier

Left as the average it was, and the spreading is NOT PLAYED. The fight works out each actor's interval between turns once when it starts, and a summon's, Aha's and the Express's SPD from the squad's at that moment, so an SPD Amplification gained in the middle of a fight cannot move the holder's and their memosprite's later turns correctly. The page also does not say which character is next. The reason is beside the rule in `rules.ts`.

### Astropolis Merchant Guild

- **Verified and played:** each Guild character gives the Bond's members 2% Lucky Strike Rate and 2% Lucky Strike DMG, more with their star rating, and level 3 raises the star rating's share by 100%. ASSUMED, as before: the page gives no amounts for 2 and 3 stars, so each star counts 2% and level 3 doubles all of it. The summary's flat 2% Lucky Strike Rate that the generic reader added on top is taken out; the two stats are now equal (tested on a board and on the snapshot's Bond).
- **The card:** five Guild characters deployed give the Astropolis Privilege Card once (`run.ts`, tested).
- **NOT PLAYED, kept as gaps:** the page activates one level per 3-star Guild character deployed, and here the level is the number of Guild characters, as for every Bond; level 1 (Experience per paid refresh), level 2 (a free refresh per node), level 3's Guild character in the Store, level 4 (the Treasury), the top level's sale of Store characters upgraded to 2, 3 or 4 stars at the 1-star price (no source gives the odds of each star, and none is invented), and the appearance rate that does not fall with the Store level. Store odds and merging are unchanged.

### Acheron

Her Currency Wars page modifies the normal kit without giving its damage amounts: it names abilities of that kit and says what changes about them. The normal kit's own amounts are not Currency Wars data, so none is used. She fights with a generic kit of typical size: her damage is her page's Strength, counted as a kit of median size and grown by star like the kits of the same cost that list amounts (ASSUMED); each turn is one generic hit on the weakest enemy, and no move and no amount of another page is used. Her card lists 9, which is not an Energy cost (a cost is 40 to 480), so no Ultimate is cast. (The first version of this paragraph and of the explanation said her turn move and Ultimate were the medians of the pages that list amounts. That was wrong; see the second version below.) `typicalKitReason` tells this from the page's wording for any character, the record shows it (`typical`), and the character card shows it. On the snapshot it applies to Acheron in both positions and to Robin • Summeretto On-Field, whose page names a Trace of the normal kit; on the offline roster to Acheron alone. A position with no page amounts for another reason gets "Generic kit of typical size. The page lists no damage amount in a form the simulator plays.", followed by the same account of what is played (30 position views on the snapshot).

### Tests

`cw-fight-sentences.test.ts` (new, 42 tests, 3 of them only with the snapshot):

- For each played clause: a test that the page of the test is the page the seeded record fights on, then exact amounts, targets, order, the cap or count, the star's value, and what is NOT PLAYED when a sentence is missing.
- Three clauses evaluated and NOT PLAYED: each reason exactly, and that nothing of it changes the kit.
- Strength Through Setbacks: who is eligible, exact growth (100, 105, 110 …), the cap, a fresh start in each fight, and that only the Counter King's Counter grows.
- Acheron's explanation, from wording and for anyone.
- With the snapshot: the seven real pages (what each is played with and what stays NOT PLAYED), every roster view assembles and fights at 1 and 4 stars, and the Guild's Bond.

`currencywars-run.test.ts`: four new tests (the immediate grant and two after four new nodes and no more; the number is the plan's own, a named item is used as named and another plan's unnamed item stays unnamed; the Guild's bonus; the card).

**Tests corrected because they encoded the old behaviour, none loosened:**

- `currencywars-run.test.ts`: two expectations required Intern Development Plan's unnamed item to be skipped ("not simulated: an item the wiki hasn't named", an empty bag, a partly played plan with a missing item). They now require the Intern Projector, marked ASSUMED. A third required Tribbie's page to keep one Follow-Up ATK with the reason "only the strongest Follow-Up ATK on the page is played"; it now requires the page's own.
- `cw-fight-team-effects.test.ts`: Cipher's limit sentence is claimed by the damage reader with the ability's own cap, and Tribbie's sentence on the later launch has this reader's NOT PLAYED reason.
- `cw-report-oracle.test.ts`: "points used up are all held" failed for a Charge that is spent by a stated number. The rule is now: an event that states a number must match it and the points must be held; "uses up" still means all.
- `cw-golden-stage2.test.ts`: the list of rules that need a fight was extended.

**The oracle** (`cw-report-oracle.test.ts`, 20 tests) has a new independent reading, `checkClauses`, that works from the input and the events alone: who has each mark and why, each paid Follow-Up ATK and its target, point caps, the Follow-Up ATK after an Ultimate with its scope, cap and number of hits, the Zone's target, each DoT burst's owner, attack and share, the record recomputed from every damage event and the True DMG taken from it, the HP-loss tally, and the Setbacks stacks and Counter amounts. It accepts the eight new fights with exact counts (marks 7, paid Follow-Up ATKs 3, after an Ultimate 5, rockets 12, Zone instances 9, bursts 5, True DMG amounts 4, tally-sized hits 12, stacks 7, Counters 14) and refuses 23 altered records with pinned messages. One limit: a Weakness Broken enemy takes 10% more, so an altered DoT burst within that margin is not told apart.

`cw-coverage.test.ts` got one test: the claims and reasons of the damage clauses on the offline roster, that Ashveil's profile has no Follow-Up ATK, and that only Acheron shows the typical kit reason.

Ten changes were undone one at a time and the whole suite was run against each (offline). Every one was caught:

| Undone | Tests that failed |
| --- | --- |
| 6% per stack | 2 |
| A cap of 5 | 2 |
| A stack for an attack on any ally | 4 |
| Summons multiplied by equipment | 2 |
| The Skill instance without its share | 2 |
| No DoT burst | 6 |
| The Follow-Up ATK launched without a sentence on the mark | 1 |
| Off-Field Ultimates launch the Follow-Up ATK | 5 |
| The HP-loss tally never reset | 3 |
| Another item for Intern Development Plan | 5 |

### Working records

`baseline-2.0.1.json`, `golden-fights.json` and `clear-rates-stage1.json` were not written and replay unchanged. The pinned clear rate did not move: a sensible player clears 12 of 40 runs on the wiki's countdown and a passive one none.

`golden-stage2.json` was rewritten with `CW_GOLDEN_UPDATE=1`. It went from 47 fights to 55. Compared fight by fight with the file of the commit before: 46 identical, one changed, eight new.

| Scenario | Why it changed or is recorded |
| --- | --- |
| `s2-ashveil-follow-up` (changed) | The roster's page has one sentence of her Follow-Up ATK and none on the Charge or on who has the mark. The profile no longer gets the generic Follow-Up ATK (375% after every fifth ally attack), so none is launched. Cleared 19.1% of the enemy HP before, 16.6% now. |
| `s2-damage-skill-extra` | One more instance of 150% of the Skill's own multiplier at the move's main target, in the Skill's attack. |
| `s2-damage-gear-thresholds` | Others deal 104 / 112 / 125% by the pieces they wear, DoT included; the owner's Follow-Up ATK 140%; a helper wears nothing. |
| `s2-damage-dot-burst` | Each DoT deals 160% of a tick as its own owner's, under the attack that applied it, with its turns left alone; the second Ultimate finds several. |
| `s2-damage-ultimate-follow-up` | The Follow-Up ATK after On-Field Ultimates only, once per character until the owner's own, the points used up on rockets, and the Zone. |
| `s2-damage-mark-charge` | The mark over two waves, the Energy, the Follow-Up ATK for a Charge, the Skill's further hit, the enhanced Follow-Up ATK. |
| `s2-damage-hp-loss-tally` | The cost, the tally and its cap, the reset. |
| `s2-damage-record` | The record by who has the mark, as applied; True DMG to the target and shared evenly; the reset. |
| `s2-setbacks-counter-king` | Stacks for attacks on the Counter King only, counted before the Counter; the other character's Counter does not grow. |

### Coverage counts

Sentences by status, at one star, on the commit before this task and now.

| Pack | | Played | Partly played | NOT PLAYED | Description |
| --- | --- | --- | --- | --- | --- |
| Local snapshot (1,183 sentences) | before | 9 | 414 | 645 | 115 |
| | after | 9 | 450 | 612 | 112 |
| Offline roster (48 sentences) | before | 3 | 25 | 20 | 0 |
| | after | 3 | 27 | 18 | 0 |

On the snapshot 56 sentences changed. NOT PLAYED to partly played (34): Welt Off-Field 1, Hysilens Off-Field 1, Yunli On-Field 1 and Off-Field 2, Cipher Off-Field 7, Blade On-Field 4, Tribbie On-Field 6 and Off-Field 7, Ashveil Off-Field 5. Description to partly played (3): two of Cipher's and one of Ashveil's, on the mark and the even split, which now say what is played. Partly played with a new claim (8): Cipher 3, Tribbie 3, Ashveil 2. Partly played to NOT PLAYED (1): Ashveil's "Gluttony" instance, which was in every Ultimate and is not dealt any more. NOT PLAYED with a new reason (10): Blade Off-Field 4, Mortenax Blade 2, Tribbie 2, Rappa 1, Castorice 1. On the offline roster six changed: Hysilens and Yunli (both positions) to partly played, Ashveil to NOT PLAYED, Welt and Blade with a new reason (the roster's short pages lack the Skill row and the cap and reset).

### Fixture sentences

The seven invented pages and the test sentences were held against the snapshot. Every sentence with an amount has numbers of its own. Twelve rule sentences state no amount, and the reader reads each as a whole sentence, so there is no number to change. Seven have an invented owner or state. Four have none to invent and use a wording of the form that no page has; the reader accepts both wordings (two forms were widened by an optional word for this, and the low-HP form now reads any percent). One was in the repository's documents before the task. A test behind `CW_PACK` lists the twelve, fails on any other sentence that is a page's under other names, and proves that it finds a page's own sentence under another name. The sentence on the later launch was taken out of the fixture; its claim is tested on the real page with the snapshot. This is the same exception the team-effects task made for two sentences, at a larger number: see the open points.

### Verification

Run on 2026-12-19 on the final files, with the coordinator's command run locally: `tsc --noEmit` clean, `eslint src` clean, 49 test files, 851 tests passed, 18 skipped (the ones that need the snapshot), none failed. With `CW_PACK` set to the local snapshot all 49 files passed: 870 passed, 1 skipped (the recorder).

### Not checked, and open points

- **Twelve rule sentences without an amount** are in the fixtures in a page's form (above). The agreed rule calls a value-less sentence under other names a copy unless it is excepted. They are listed in a test with the reason. If they are not acceptable, the mark, the record, the points and the two limits can only be tested with the snapshot.
- **Mortenax Blade's "Blade Quenching"** was evaluated and not implemented (the 1.4 table). It is the largest clause left whose quantities the fight tracks.
- **Yunli's equipment multiplier** applies to the generic Follow-Up ATK, because her page lists no amounts for one, and not to her Counters. If the game treats her Counter as the Follow-Up ATK, she deals too little.
- **Tribbie's Zone** lasts to the end of the fight from her first Ultimate. The Off-Field page gives no duration.
- **The record** counts DMG as applied, and a True DMG amount takes no modifier. Whether the game records DMG before or after an enemy's remaining HP beyond "Overflow DMG will not be recorded" was not checked against the game.
- **What 99 counts** in Strength Through Setbacks, and what the 5% is added to, are ASSUMED. The Counter Bond's own Counter DMG is still not in the fight.
- **The oracle's DoT check** does not tell a burst altered by less than 10% from one on a Weakness Broken enemy.
- **The real pages are tested only with the snapshot** (three tests). The coordinator's run plays the offline roster's shorter pages and the invented pages.
- **How much real squads gain** was not measured, and nothing was retuned. Stage 3 does that.
- **The three generated documents** were not regenerated. Section 1.4 of `CURRENCY_WARS_MISSING_AND_ASSUMED.txt` still lists the rows as they were, and the file does not list `DAMAGE_ASSUMED`, `SETBACKS_ASSUMED` or `UNNAMED_ASSUMED`. The last task of the stage regenerates them from the snapshot.
- **The character card** was not looked at in a browser. End-to-end tests were not run.

### Second version, after review

The review made six blocking points and three minor ones. All nine were right and are fixed. For the six blocking points the fix was undone, one at a time, and five test files were run against each (`cw-fight-sentences`, `cw-fight-team-effects`, `cw-report-oracle`, `cw-golden-stage2`, `cw-coverage`), offline and with the snapshot. The explanation and the three minor points are pinned by tests on the exact text.

| Review point | What was wrong | What changed | Tests that failed with the fix undone (offline / snapshot) |
| --- | --- | --- | --- |
| One Follow-Up ATK and one Counter per page | `moves.ts` kept the strongest Follow-Up ATK and the first Counter of a page and dropped every other row that listed one. | Each row that lists one is an ability of its own (`followUps`, `counters` in the move set and the profile), with its own trigger, count, limit, hits and effect: `follow-up:2`, `counter:2` and so on in the page's order. The strongest row's Follow-Up ATK keeps the effect `follow-up` and the first row's Counter keeps `counter`, so a page with one row is played as before. Strength Through Setbacks multiplies each Counter of the Counter King. The card lists each row by name and the record claims each row's sentences for that row. | Follow-Up ATK rows 5 / 5, Counter rows 5 / 5 |
| A Shutdown over a multi-part attack | Each part of an ability (a set of hits, the hits after a struck enemy, a tally) ended the Shutdown or Stalled on Repeat by itself, so only the first part of Cipher's Ultimate was cut to 1 DMG. | The effects of one ability are one attack for both affixes (`holding` in `engine.ts`): the cut is ended once, after the last of them. The True DMG of a share of the record is cut too, to 1 DMG per instance: the affix says that all DMG dealt is reduced to 1. | 5 / 5 |
| Conditional hits in the generic Ultimate | The Zone's Additional DMG and the instance paid for with stacks were taken out of the move only when the typed handler around them was built. A page without the activating sentence, or without the sentence that launches the Follow-Up ATK, dealt them with every Ultimate while the record called them NOT PLAYED. | `conditionalHit` (`fight/damageAbilities.ts`) is asked by the move reader for every sentence before any hit is read from it. Both forms are in no move, whatever else the page lists, and their claims say why. | 8 / 9 |
| Acheron's explanation | It said her turn move and Ultimate were the medians of the pages that list amounts. Her profile has no moves at all, the 9 on her card is no Energy cost, and a fight shows generic attacks and no Ultimate. | The text is built from what is played (`typicalKitReason`, `genericMoves` in `profiles.ts`): why the page gives no amounts, how the kit is sized (ASSUMED, `TYPICAL_KIT.sized`), that each turn is one generic hit on the weakest enemy, and whether an Ultimate is cast and why not. A test plays the fight beside the text. | exact text, with the fight |
| Activation clauses without a claim | The Skill's clause that designates the marked enemy read NOT PLAYED although the fight gives the mark, and the clause that activates the Zone read as a description although the Ultimate activates it. | A typed clause has its own claim (`clauseClaims`, `damageClaimFor(page, sentence, clause)`), beside the claim the ordinary damage clause of the same sentence already had. Both are partly played, or NOT PLAYED with the reason where the position does not play them. | 2 / 3 |
| A fourth star read from three values | A list of three values gave its last one at four stars without saying so. | The value is unchanged and is ASSUMED in one place (`DAMAGE_ASSUMED.fourthStar`). Every claim that uses such a value says "last listed" and ends with the note; a list with a fourth value says "listed" and has none. Each hit carries `fourthSource` ("ASSUMED third star" or "page"). | 2 / 3 |
| Blade's Off-Field reason (minor) | An ordinary quoted string: the reason showed the code of the placeholder instead of the threshold. | A template string. The test compares the whole reason, with the page's percent, and no reason of the record on the snapshot contains a placeholder. | exact text |
| Cipher's mark by the Ultimate (minor) | The claim justified the timing with a statement about the record that is not what the fight does: the Ultimate's own hits are recorded before the record is dealt. | The timing is kept and stated as ASSUMED with what it means (`DAMAGE_ASSUMED.markByUltimate`): the mark is given after the Ultimate's damage, so the Ultimate's own hits are recorded at the share its target had before the cast. | exact text |
| Two limit sentences in the fixtures (minor) | The two sentences that limit a Follow-Up ATK were listed as stating no amount, with the page's own 1. | The fixture states limits of its own (2 per character, 2 times per turn) and the tests play the caps: each limit and variants with 1, 3 and no limit. Ten sentences are left on the list. None states a number, and six were in the repository's documents before this task in the page's words. | the snapshot guard and the limit tests |

**Found while testing.** The Skill's further hit on an enemy that already has the mark was tied to the mark only on a page with the sentence that gives the mark to the enemy with the lowest HP. On a page where only the Skill's own clause gives the mark, the hit was dealt for the move reader's ASSUMED share of the Skills. It now follows the mark wherever an enemy can have it.

**ASSUMED readings added, each in one place with its reason.**

- `MOVES_ASSUMED.versions`: a row is one ability. Two sentences of one row that each list a Follow-Up ATK or a Counter are versions of it: the strongest Follow-Up ATK and the first Counter of the row are played, and the other is listed as unread with that reason. A "For every N … consumed" sentence after a row's "When using … Follow-Up ATK" belongs to another row's Follow-Up ATK and is no ability beside it.
- `DAMAGE_ASSUMED.fourthStar`: a list with no value for the owner's star gives its last value.
- `DAMAGE_ASSUMED.markBySkill`: the designated enemy is the Skill's main target, and the mark is given after the Skill's damage.
- `DAMAGE_ASSUMED.markByUltimate`: above.
- Not a number: True DMG from the record is cut to 1 DMG per instance in an attack a Shutdown or Stalled on Repeat cuts (the comment in `engine.ts` gives the affix's wording).

**Tests corrected because they encoded a defect.**

- `cw-fight-team-effects.test.ts`, the test of a page with two rows that each list a Follow-Up ATK, required that the second row's read NOT PLAYED ("only the strongest Follow-Up ATK on the page is played") and launch nothing. It now requires both rows' claims and the second row's hits through its own effect.
- `cw-coverage.test.ts` and two tests of `cw-fight-sentences.test.ts` pinned the first sentence of the typical-kit text as the whole text. They pin the whole text, and one plays the fight.
- The tests on the two limits used the page's 1; they use the fixture's 2 and the variants.
- The oracle's refusal of a launch past the limit per character was written for a limit of 1. It is written for the fixture's 2: three launches for one caster with no Ultimate of the owner between them.

**New tests.** `cw-fight-sentences.test.ts` has 57 tests (42 before), 3 of them only with the snapshot. Added, all on invented pages in flat fights with the amounts worked out by hand in the comments:

- Two Counter rows with thresholds of one and two attacks: which attacks each answers, the amounts at one and two stars, the two effects, Strength Through Setbacks on both, and two versions in one row.
- Two Follow-Up ATK rows with limits of 1 and 3 between the owner's turns: the launches of each, the two effects, the claims, a part of another row's Follow-Up ATK, and two versions in one row.
- Backend Shutdown over an Ultimate of two sets of hits and two amounts of True DMG: every instance is 1 DMG, in one attack, and the Skill after it is whole. Stalled on Repeat over the same Ultimate, and a Follow-Up ATK set off by a cut Ultimate as an attack of its own.
- Incomplete pages: the Zone's hit without the activating sentence and the stack-paid instance without the sentence that launches the Follow-Up ATK are dealt by nothing, alone in an Ultimate's row too.
- Clause claims for the mark and the Zone, and where neither is played; the mark given by the Skill's clause alone.
- Four stars: the claims and labels for a list of three and for a list of four values.
- The typical-kit text with the fight it describes: a card that lists a count, a card that lists nothing, and a card with an Energy cost.
- With the snapshot: Acheron's text and her fight of 450 Action Value with 400 Energy (four generic attacks, no Ultimate), the clause claims of Ashveil and Tribbie, the four-star notes, and Blade's threshold.

**`golden-stage2.json`** was rewritten with `CW_GOLDEN_UPDATE=1`. It went from 55 fights to 58. Compared fight by fight with the file of the commit before: 53 identical, two changed, three new.

| Scenario | Why it changed or is recorded |
| --- | --- |
| `s2-damage-ultimate-follow-up` (changed) | The fixture page states its own limit, 2 per character. The input, the kit line ("2 per character until their own Ultimate") and the description changed. The 106 events are the same: in this fight no character casts a second Ultimate between two of the owner's, so neither limit is reached. The limit itself is played in `cw-fight-sentences.test.ts`. |
| `s2-damage-record` (changed) | The fixture page states its own limit, 2 times per turn. The input and the kit line ("2 between own turns") changed. The 43 events are the same. |
| `s2-damage-two-counters` (new) | Two rows that each list a Counter: fourteen attacks on the owner, fourteen answers of the first row and seven of the second, each through its own effect. |
| `s2-damage-two-follow-ups` (new) | Two rows that each list a Follow-Up ATK: eighteen attacks by two other characters launch the row limited to 3 between its owner's turns fourteen times and the row limited to 1 five times. |
| `s2-damage-shutdown-ultimate` (new) | Backend Shutdown: the six instances of the first Ultimate, two of them True DMG, deal 1 DMG each; the Skill after it and the second Ultimate are whole. |

`baseline-2.0.1.json`, `golden-fights.json` and `clear-rates-stage1.json` were not written and replay unchanged.

**The oracle** restates three more rules from the kit's rows and the events (`checkClauses` in `cw-report-oracle.test.ts`): each Counter row counts the attacks on its owner by itself and answers the ones its number names, once each, with its own listed amount; each Follow-Up ATK row is launched by the attacks its number names up to its own limit since its owner's last turn move, and an attack that is to launch one does; and in a flat fight under a Shutdown every hit of the first attack of a character in the cut position deals 1 DMG at most, True DMG included, while a later Ultimate's True DMG is its full share again. It counts 21 answers, 19 launches and 6 cut hits in the three new fights, and a new test refuses 17 damaged copies by name: a row's answer or launch written as the other row's, a row left out as before the review, a wrong count, a wrong amount, a launch past the limit, a part of the cut attack left whole, True DMG at its full share, and the second Ultimate cut as well. No existing check was weakened. The refusal count of the settlement test is unchanged at 39.

**Coverage counts.** Sentences by status are the same as after the first version: 9 / 450 / 612 / 112 on the snapshot at one star and 3 / 27 / 18 / 0 on the offline roster. Clause by clause on the snapshot, three claims changed: Ashveil's Skill clause that designates the "Bait" (NOT PLAYED to partly played), Tribbie's clause that activates the Zone (description to partly played), and the reason of Cipher's mark by the Ultimate. Clauses: 16 played, 509 partly played (507), 666 NOT PLAYED (667), 114 description (115).

**Outside the review's points.** Profiles and unread lists were compared on the snapshot between the commit before the second version and now, for every character in both positions at one to four stars (480 views). 18 views differ, and no amount in any of them: the `fourthSource` labels at four stars (Ashveil, Blade On-Field, Cipher, Tribbie, Welt Off-Field), Blade's Off-Field reason, and Ashveil's "Gluttony" sentence, which is now on the unread list with its NOT PLAYED reason. No page of the snapshot has two rows that each list a Counter, or two that each list a Follow-Up ATK, outside the pages with a typed handler (Ashveil, Tribbie), so the first point changes no fight on real data today.

### Verification of the second version

Run on 2026-12-19 on the final files: `tsc --noEmit` clean, `eslint src` clean, 49 test files, 867 tests passed, 18 skipped (the ones that need the snapshot), none failed. With `CW_PACK` set to the local snapshot all 49 files passed: 886 passed, 1 skipped (the recorder).

### Not checked, and open points of the second version

- **Rows as abilities are tested on invented pages only.** No page of the snapshot has two such rows today.
- **Two sentences in one row** that each list a Follow-Up ATK or a Counter are taken as versions of one ability (ASSUMED). A page that means two abilities in one row is played with one.
- **Cipher's mark** is still given after her Ultimate's damage. The page gives no order; the other order would record her Ultimate's own hits at the marked share.
- *(Closed by the third version, below: the next two points.)*
- **The Skill's further hit on a marked enemy** is still the move reader's ASSUMED share of the Skills (`MOVES_ASSUMED.conditional`), as for every "if …, additionally deals" sentence without a handler, on a page where the mark is not played: the mark's handler is built from the sentence that launches the Follow-Up ATK at the mark, so a page without that sentence, or with no sentence that gives the mark, has no mark.
- **An "enhanced" Follow-Up ATK sentence** on a page without the sentence that launches the Follow-Up ATK at the mark is still read by the general reader, as a Follow-Up ATK after an ASSUMED number of ally attacks (every fifth, `MOVES_ASSUMED.chargeDefault`), with both of its amounts.
- **Break DMG in a cut attack** is 1 DMG and then takes the broken enemy's 10%: 1.1 in `s2-memosprite-tally-suppressed`. That was so before this task and is unchanged. The oracle's Shutdown reading is for flat fights for that reason, and it does not read Stalled on Repeat (two fight tests do).
- **An Elation attack and an area action** end a Shutdown by themselves as before; each is one attack.
- **The three generated documents** were not regenerated. The last task of the stage does that.
- **The character card** was not looked at in a browser. End-to-end tests were not run.

### Third version, after the second review

The second review confirmed that the 58 seeded fights replay and made seven blocking points. All seven were right and are fixed. They were one defect seen seven ways: a sentence whose damage has a trigger, a state or a price of its own was read by the typed reader only when a particular other sentence stood beside it, and by the general move reader otherwise, on that reader's own terms (every Skill, every fifth ally attack, the page owner's Max HP).

**The rule now.** Every such sentence is in `conditionalHit` (`fight/damageAbilities.ts`), and the move reader and the kit reader make nothing of a sentence that is: no move, no hit, no DoT, no Follow-Up ATK. `readDamagePage` plays each clause when the page gives what that clause itself needs, independently of the others, and otherwise gives it a NOT PLAYED claim that names what is missing. Two more kinds of amount are no hit of any move (`unplayableHit` in `moves.ts`): one dealt only to enemies in a state the fight does not keep (`STATE_HIT`), and one sized from the HP of the enemy that takes it (`ENEMY_HP_HIT`).

| Review point | What was wrong | What changed | Tests failing with the fix undone |
| --- | --- | --- | --- |
| 1. Two Follow-Up ATKs, one id | The typed reader's Follow-Up ATK and the move reader's both got the id `follow-up`. A page with both made `simulateFight` throw: effect "a1:follow-up" is already registered. | `compileAbilities` (`fight/abilities.ts`) gives every Follow-Up ATK the first id nobody on the page has: the typed one keeps `follow-up`, an ordinary row beside it is `follow-up:2`, a second one `follow-up:3`. Each keeps its own trigger, count and limit. | 6, and the oracle's file fails to load |
| 2. A Zone's DoT as the kit's DoT | The Zone's DoT ("for every 1 instance of DoT taken by an enemy target within the Zone") was the kit's DoT, applied by every attack. The Ultimate then set off the DoT its own attack had just applied. | The sentence is a typed form (`F.zoneDot`) and NOT PLAYED (`DAMAGE_NOT_PLAYED.zoneDot`): the fight keeps no Zone for the page, counts no instances of DoT and has no DoT set off by an attack. A DoT sized from the enemy's Max HP is no DoT either. The Ultimate's clause sets off the DoTs the enemy had before it: the one its own attack applies is left out (`engine.ts`, ASSUMED, `DAMAGE_ASSUMED.dotBurst`). | 6 (Zone form), 6 (enemy HP), 5 (the burst) |
| 3. Damage for Slowed enemies on every Skill | "… deals Additional DMG … to all Slowed enemy targets" was a hit of every Skill at an ASSUMED 60% of its amount, on enemies in no state. | No hit (`stateOnly` in `moves.ts`), NOT PLAYED with `STATE_HIT`. `MOVES_ASSUMED.conditional` is removed: no amount is played at a share for a state. In a sentence that also lists an ordinary amount, the ordinary amount is the hit and the clause for the state has its own NOT PLAYED claim. | 1 |
| 4. Parts of a Follow-Up ATK as attacks | With only the sentences on the points, the hit for the points was launched as an attack of its own after every second ally attack, for no points. | `F.perPoints` is a typed form. Without a sentence that launches the Follow-Up ATK the hit, the points and their gains are NOT PLAYED, each claim naming the missing trigger. `Move.part` and the code that restored such parts are removed. | 4 |
| 5. The mark tied to the charged Follow-Up ATK | The mark, the Skill's hit on an enemy that already has it and the enhanced Follow-Up ATK were read only beside the sentence that launches the Follow-Up ATK for a Charge. Without it the enhanced hits followed every fifth ally attack, and without a sentence that gives the mark the "already marked" hit was dealt with every Skill. | Each is read by itself. A mark is kept when a sentence the position plays gives it (`givers`, `given`). The hit on a marked enemy (`F.markExtra`) needs the mark; the enhanced Follow-Up ATK (`F.enhanced`) needs the Ultimate's sentence that launches it. Otherwise each is NOT PLAYED with the reason. | 5 (enhanced), 4 (marked hit), 8 (charged) |
| 6. Energy given, sentence called NOT PLAYED | Without the sentence on the starting Charge the whole sentence was claimed NOT PLAYED, while its 7 Energy per attack on the marked enemy was still given. | The sentence has two clause claims: the Energy (`mark-energy`), played whenever the mark is; and the Follow-Up ATK for a Charge (`mark-follow-up`), played when the page also says what Charge the owner starts with. | 1 |
| 7. The mark tied to the record | The mark and the Follow-Up ATK after an attack on the marked enemy were read only on a page with the sentence on the record. Without it the general reader launched the Follow-Up ATK after any ally attack. | The mark and this Follow-Up ATK (`F.patronFollowUp`) are read without the record. Without a sentence that gives the mark the Follow-Up ATK is never launched, and no general one stands in. | 10 |

The last column is from undoing each fix in turn (14 mutations) and running `cw-fight-sentences`, `cw-golden-stage2`, `cw-report-oracle`, `cw-coverage` and `currencywars-run` offline. Every mutation failed at least one test.

**Found while fixing, outside the seven points.** Each has a test that fails with the fix undone (1 each).

- **A Follow-Up ATK of typical size in place of a refused one.** On a page with a part of a Follow-Up ATK and no sentence that launches it, the kit reader's generic Follow-Up ATK (80% after every third ally attack, `KIT_ACTIONS.followUp`) could stand in. `ownsFollowUp` now covers that page, so nothing does.
- **A DoT of typical size in place of an enemy-HP Bleed.** Once the Bleed sized from the enemy's Max HP was no DoT, the kit reader's generic DoT (40% for 2 turns) stood in for it on a page that only inflicts that state. A sentence that only inflicts states whose DoT the page sizes from the enemy's HP now gives no generic DoT (`onlyHpStates` in `kits.ts`). A page that states no size for the state keeps the generic DoT, as before.
- **An ordinary hit called NOT PLAYED.** On a page whose record is not played, the sentence that deals an ordinary amount "alongside" True DMG was claimed NOT PLAYED while the Ultimate dealt the ordinary amount. It is now claimed as that hit, with the True DMG named as NOT PLAYED. The True DMG sentences of a page with no sentence on the record say that nothing is recorded, where they used to read "wording the reader does not recognise".

**ASSUMED readings changed.**

- `DAMAGE_ASSUMED.dotBurst` now says that a DoT the Ultimate's own attack applies is not included. Reason: the page says "the DoTs they currently take", and an enemy with no DoT before the Ultimate would otherwise take the clause's damage from the cast alone.
- `MOVES_ASSUMED.conditional` (60%) is gone. Nothing replaced it: those amounts are NOT PLAYED.

**Tests corrected because they encoded a defect, none loosened.**

- `cw-fight-sentences.test.ts`, the charged Follow-Up ATK's sentence: it expected one claim for the sentence. It now expects the two clause claims, and the NOT PLAYED reason that names the missing mark.
- `cw-fight-sentences.test.ts`, "a part of another row's Follow-Up ATK": the part was written in a form the general reader took as a move and only left out beside another Follow-Up ATK. It now uses the typed form and expects no move and the reason.
- `cw-coverage.test.ts`, Ashveil's offline sentence: one NOT PLAYED reason for the sentence became one per clause.
- `currencywars-run.test.ts`, the points fixture: its gain sentence named other points than the ones the Follow-Up ATK consumes, and the test expected them counted. The fixture names the same points, and a new variant expects that points nobody consumes are not counted.

**New tests.** `cw-fight-sentences.test.ts` has 71 tests (57 before), 4 of them only with the snapshot. The new block has one test or group per point, on invented pages in flat fights with the amounts worked out in comments: both Follow-Up ATKs launching by their own triggers on three pages; the page with a Zone's DoT with and without DoTs on the enemy, on one enemy and on all; the two wordings for Slowed enemies and a mixed sentence; the page without the launching sentence; the page without the charged sentence and without any mark; the page without the Charge; the page without the record and without the mark. One test takes every page of the fixture with each single sentence removed (79 pages, 110 typed sentences) and requires that it fights, uses no id twice, puts no typed sentence in a move and claims each. With the snapshot the same is done for nine real pages, and the changed readings of Hysilens, Welt, Clara and Natasha are pinned.

**`golden-stage2.json`** was rewritten with `CW_GOLDEN_UPDATE=1`: 58 fights became 59. The 58 are identical to the commit before, compared fight by fight. Added: `s2-damage-zone-dot-page`, an invented Off-Field page with a DoT of its own, a Zone's DoT and a DoT sized from the enemy's Max HP, behind an On-Field character with a DoT. Reason: point 2 had no seeded fight. Its first Ultimate comes before any DoT is on an enemy and sets off nothing; its second sets off three (its own from the turn before and two of the other character) and not the one its own attack applies. `baseline-2.0.1.json`, `golden-fights.json` and `clear-rates-stage1.json` are untouched.

**The oracle** now reads a DoT from a kit's own DoT as well as a generic one, opens one for an Ultimate that is a list of hits, and at each burst leaves out the DoT of the burster's own Ultimate. It refuses two altered copies of the new fight: one where the Ultimate's own DoT is set off in place of an earlier one, and one where it is set off at the first Ultimate. Its counts gain the new fight (3 DoTs set off; 8 in all).

**Coverage counts.** Offline unchanged: 3 / 27 / 18 / 0 (played / partial / NOT PLAYED / description). Three offline claims have a new wording and the same status. Snapshot at one star: 9 / 450 / 612 / 112 before, 9 / 444 / 618 / 112 after. The six sentences that moved from partial to NOT PLAYED: Welt's amount for Slowed enemies (both positions), Hysilens's Zone DoT (Off-Field) and her Bleed (both positions), Natasha's Bleed. Four claims changed with the same status: Ashveil's charged sentence (two clause ids), Clara's sentence in both positions (its second clause is NOT PLAYED), and the wording of Hysilens's burst.

**What changed on real pages.** Profiles and unread lists were compared on the snapshot between the commit before and now, for every character in both positions at one to four stars (480 views): 372 identical, 108 differ.

- **Welt**, both positions: the amount for Slowed enemies is no longer a hit of every turn move.
- **Clara**, both positions: the amount for marked enemies is no longer a second hit on all enemies.
- **Hysilens**: her DoT is the 25% for 2 turns her Talent states. It was the Zone's 80% to 224% Off-Field and 44% On-Field (the Bleed's share of the enemy's Max HP read as a share of her own).
- **Natasha**: no DoT. It was 22%, from her Bleed's share of the enemy's Max HP read as a share of her own.
- **The typical attack** of the 24 characters that fight with a kit of typical size in some position (76 views, and Hysilens On-Field) is 245% at one star (253% before) and 306% at two (316% before). It is the median of the pages' turn moves, and Welt's and Clara's turn moves are smaller now. Three and four stars are unchanged.
- Ashveil, Tribbie and Cipher are played as before on their whole pages.

### Verification of the third version

Run on 2026-12-19 on the final files: `tsc --noEmit` clean, `eslint src` clean, 49 test files, 880 tests passed, 19 skipped (the ones that need the snapshot), none failed. With `CW_PACK` set to the local snapshot all 49 files passed: 900 passed, 1 skipped (the recorder).

### Not checked, and open points of the third version

- **Hysilens's DoT** is applied by her own attacks to their main target (the general reading of a DoT, claimed as partly played). Her page applies the states when any ally attacks, to each enemy hit, and one of the four states is the Bleed that is NOT PLAYED.
- **The DoT an Ultimate's own attack applies is not set off by that Ultimate** (ASSUMED, above). The other reading, that it counts as a DoT the enemy "currently takes", would add one tick's share per cast.
- **Amounts that depend on the character's own stacks or points** are still read as hits by the general reader where no typed form covers them. A coarse search of the snapshot found three: Serval On-Field (one hit per stack of a state), Jingliu Off-Field ("if this attack reduces … to 0, additionally deals") and Yunli Off-Field (a Counter "if" she has stacks). They are not enemy states and were not part of the review; they were left as they are.
- **Two Follow-Up ATKs on one page carry the same source label** ("Follow-Up ATK") when one is the typed reader's and the other the strongest ordinary row. Their effect ids differ, which is what the fight and the report use.
- **The 108 changed views** were compared by profile, summary and unread list, not fight by fight.
- **The three generated documents** were not regenerated. **The character card** was not looked at in a browser. End-to-end tests were not run.

### Fourth version, after the third review

The third review made five blocking points. All five were right and are fixed. Three of them were again one defect: an amount whose occurrence or count hangs on something the fight does not count was dealt anyway, by a move, a DoT or an attack of its own. The other two were places where the typed reader and the move reader did not agree about one page.

| Review point | What was wrong | What changed |
| --- | --- | --- |
| 1. Only the first Follow-Up ATK after an Ultimate was read | `readDamagePage` took the first sentence of the form "After on-field ally characters use Ultimate, … launches Follow-Up ATK". A second row with the same trigger and another amount launched nothing, and the record called its sentence unrecognised. | Every such sentence is an ability of its own (`fight/damageAbilities.ts`): the first is `follow-up`, the next `follow-up:2`, with the amount of its sentence and the limit and reset of its own row. The same holds for a second row with a Follow-Up ATK at a marked enemy for a Charge, and for one after an attack on a marked enemy: each is an ability with its own amount, Energy and limit, and every row that consumes Charge takes from the one Charge the page gives its owner. A row's count per character comes back with the owner's Ultimate only when that row has the sentence that says so; without it the count is kept (`caps.perActorKept`, honoured by `renew` in `fight/abilities.ts`). |
| 2. A hit paid for with points, under another projectile name | The typed form knew the hit only as "fires 1 extra Rocket". With any other word the general reader made it a hit of every turn, for no points. The third version's test had changed its fixture from "Bolt" to "Rocket", which hid this. | `F.perPoints` takes any word for the projectile, and `F.paid` covers every sentence that opens "For every N "X" consumed,": none is a move or a hit of the general reader. Wording the typed reader has no hit for is claimed NOT PLAYED with the reason. |
| 3. No Energy for an ordinary Follow-Up ATK | "Follow-Up ATK regenerates N Energy" was an effect of the typed reader's Follow-Up ATKs only. An ordinary row beside one, and every page with only ordinary rows, gave none, while the record said each Follow-Up ATK gives it. | The amount is carried to the move reader's rows (`DamagePage.followUpEnergy`, `FollowUpMove.energy`) and compiled as an Energy effect after their hits (`fight/abilities.ts`). The sentence is claimed when a Follow-Up ATK the page's amounts launch gives it, and left to the general record when none does. |
| 4. Jingliu's hit for an attack that empties her stacks | "If this attack reduces "…" to 0, additionally deals" was a third hit of every Off-Field Skill: 220 more on each enemy it reached. | No hit (`uncountedHit`), NOT PLAYED with the reason: the fight does not count that state, so which attacks empty it is not known. |
| 5. Serval's hits counted from stacks as the kit's DoT | "additionally deals DMG a number of times equal to the number of "…" stacks, with each hit dealing … DoT" became the kit's DoT (520% for the 3 turns of the state it inflicts). The DoT "each stack causes the enemy target to take" stood beside it, and the kit reader gave a ramp of its own for the word "stack". | Neither sentence is a hit, a DoT or a ramp. The DoT the page states for Shock in an ordinary sentence is the kit's DoT: 416% for the reader's 2 turns. |

**The rule added.** `uncountedHit` (`fight/damageAbilities.ts`) names the sentences whose amount hangs on stacks, a draw or a designation that no fight counts, each with the reason the record gives. The move reader makes no hit of such a sentence (`readHits`, `unplayableHit` in `moves.ts`), and the kit reader no attack on all enemies, no DoT and no ramp (`kits.ts`). Unlike the forms of `conditionalHit`, no typed handler plays them: nothing a page could add would let one. Six forms are covered. Three are the review's (points 4 and 5). Three more were found by reading every damage sentence of the snapshot that has a condition (94 sentences) and were dealt the same way before:

- **"For every 5 stack(s), after … uses his Skill to attack, deals 1 instance"** (Anaxa): once with every attack, at `MOVES_ASSUMED.stackedExtra`. That constant is removed.
- **"For every 3% …, there is a 1% chance to directly trigger "…", dealing"** (Aventurine, both positions): the amount rode on every turn move as an extra to all enemies.
- **"After the "…" attacks, deals 1 instance of … Additional DMG … to each enemy target hit"** (Jade): the amount was her own turn move, on every enemy, with each of her turns. The page has her designate a character and does not say whom.

**Points and several Follow-Up ATKs.** With more than one Follow-Up ATK after an Ultimate on a page, the points a sentence says "the Talent's Follow-Up ATK" consumes go to the one launched in that sentence's own row; else to the only one the page launches; else to the one whose row gives those points with its reset sentence. Where none of these names one, the points are counted for none and each of their sentences says so. One ability consumes one kind of points.

**ASSUMED readings changed.**

- `MOVES_ASSUMED.stackedExtra` (1 instance per action) is gone. Nothing replaced it: the amount is NOT PLAYED.
- `MOVES_ASSUMED.chanceShare` is no longer applied to an amount behind a draw sized from a stat ("For every N% …, there is a N% chance to trigger"). It still sizes the other "chance to trigger" wordings.
- No new number was chosen. That a count per character without a reset sentence does not come back is read from the page: the reset is a sentence of the row.

**Tests corrected because they encoded a defect, none loosened.**

- `cw-fight-sentences.test.ts`, "a part of another row's Follow-Up ATK": the fixture's original word "Bolt" is restored beside "Rocket". Both are held to the same result, and both now fight: a 245% Skill deals 245 with each turn and nothing else, with no points gained, held or used up. A third wording ("…consumed, deals … to all enemies") is no hit either.
- `cw-fight-sentences.test.ts`, the ordinary Follow-Up ATK beside the charged one: it expected the Ultimate at 300. With the page's 4 Energy for the ordinary row's launch at 200 the Energy is 102 there and the Ultimate is cast at 200; the enhanced Follow-Up ATK and the later launches moved with it. The test also reads the Energy effect off each compiled ability.
- `cw-fight-sentences.test.ts`, the page with no launching sentence: the three reasons name what is missing in new words (points are counted only for a Follow-Up ATK after an ally's Ultimate).
- `currencywars-run.test.ts`, "extras the page gives without the move they ride on": it used the "for every 5 stack(s)" sentence and expected it once with every attack. The mechanism is now tested with an unconditional sentence of invented numbers, and the stack sentence is expected in no move, with its reason.
- `cw-fight-sentences.test.ts`, the snapshot's list of amounts no move deals: seven entries added, of a third kind ("uncounted").
- `cw-fight-sentences.test.ts`, the count of fixture pages with one sentence removed: 79 pages and 110 typed sentences became 87 and 124 with the new fixture page.

**New tests.** `cw-fight-sentences.test.ts` has 82 tests (71 before), 5 of them only with the snapshot. The new block plays, on invented pages in flat fights with the amounts worked out in comments:

- two rows that each launch a Follow-Up ATK after an Ultimate: two abilities, two effects, each row's amount, and both rows claimed in the record and on the card;
- the count per character of each row, with the owner's Ultimate between the casts: the row with the reset sentence launches again, the row without never does, and it does once it has a reset sentence of its own. The timing of the owner's Ultimate in that test also depends on the Energy both rows' Follow-Up ATKs give;
- points with two such rows: in the row of the sentence that consumes them, in the first row by its reset sentence, and for none where the page does not say which, with the reason on each of the four sentences;
- a second row for a Charge (it finds no Charge left after the first row's, and after the Ultimate's 2 Charge each row's takes one; a second sentence on the Charge with other numbers is not counted and says so) and a second row after an attack on the marked enemy (the fixture's row stops at its 2 between own turns, the row without a limit goes on);
- Energy on a page with two ordinary rows and no typed one: both abilities carry the effect, the Ultimate is cast at 300 and 500 where it is cast at 500 without the sentence, and a page with the sentence and no Follow-Up ATK amounts claims nothing;
- each uncounted form: no hit, no DoT, no ramp, the reason in the unread list and in the record, and a fight that is the fight of the page without the sentence. For the stack sentences the ordinary DoT of the same row is kept (40% for 2 turns, one tick per attack), and without that sentence there is no DoT at all, of the page or of typical size.

With the snapshot one new test pins Jingliu (660 and 330 at her first turn and nothing more), Serval (416 per tick, no ramp), Anaxa, Aventurine and Jade, requires that each of the seven such sentences is in no move and NOT PLAYED with every effect, and reads the Energy off the Follow-Up ATKs of The Dahlia, Aventurine and Jade Off-Field.

With the seven source files put back to the commit before, 20 tests fail in `cw-fight-sentences.test.ts`, `currencywars-run.test.ts`, `cw-golden-stage2.test.ts` and `cw-report-oracle.test.ts`: the ten new ones, the new snapshot test, the four corrected ones, the snapshot's list, the test of pages with one sentence removed (the new fixture page's second row has no claim), the seeded record and the oracle's two tests of it. Eighteen fail on the behaviour itself and two on the missing export.

**Fixture sentences.** Every invented sentence added to a test or to the fixture was held against the snapshot with the measure of the provenance test (the same numbers and four words in five shared in order). Two were a page's own and were changed before use: a limit of 1 per character (now 3), and 5 Energy for a Follow-Up ATK (now 7). The one left that the measure matches states no number and was in the repository before ("consumes all "Sparks."").

**`golden-stage2.json`** was rewritten with `CW_GOLDEN_UPDATE=1`: 59 fights became 60. The 59 are identical to the commit before, compared fight by fight. Added: `s2-damage-two-ultimate-follow-ups`, an invented Off-Field page (`Bombardier` in `DAMAGE_PAGES`) with two rows that each launch a Follow-Up ATK after an On-Field character's Ultimate, in a flat fight behind a character who casts four. Reason: point 1 had no seeded fight. The first row's Follow-Up ATK follows the first, second and fourth Ultimate (two per character, given back by its owner's Ultimate after the third); the second row's follows the first three and never again. `baseline-2.0.1.json`, `golden-fights.json` and `clear-rates-stage1.json` are untouched.

**The oracle** reads each Follow-Up ATK after an Ultimate by its own effect, as before, and now keeps a count the kit marks as kept across its owner's Ultimates. It accepts the new fight and refuses three altered copies: the first row's last launch written as the second row's (a fourth for one character), the second row's first launch written as the first row's, and the record without the owner's Ultimate. With the kept rule taken out of the oracle the first refusal fails; with it taken out of the fight the golden test and the oracle both fail. Its counts gain the new fight (6 Follow-Up ATKs after an Ultimate; 11 in all). The oracle does not follow Energy outside the Elation pages: the Energy of a Follow-Up ATK is held by the tests above through the time of the Ultimate.

**Coverage counts.** Offline unchanged: 3 / 27 / 18 / 0 (played / partial / NOT PLAYED / description), with no claim changed. Snapshot at one star: 9 / 444 / 618 / 112 before, 10 / 439 / 622 / 112 after. At four stars: 8 / 431 / 632 / 112 before, 8 / 427 / 636 / 112 after. Eleven sentences changed status at one star:

- partly played to NOT PLAYED (7): Anaxa's instance for every 5 stacks; Jingliu's hit for emptying her stacks (Off-Field); Aventurine's amount behind the draw (both positions); Serval's hits counted from stacks and her DoT per stack; Jade's Additional DMG after the designated character's attacks.
- NOT PLAYED to partly played (3): the sentence that gives Energy for a Follow-Up ATK, for The Dahlia, Aventurine and Jade (Off-Field).
- partly played to played (1): Jade's Basic ATK, which is her whole turn move now that the other amount is not.

**What changed on real pages.** Profiles, card lines and unread lists were compared on the snapshot between the commit before and now, for every character in both positions at one to four stars (480 views): 370 identical, 110 differ, for 27 characters.

- **Jingliu**, Off-Field: each turn is 300% of Max HP to one enemy and 150% to the adjacent ones. The third hit of 100% is gone.
- **Serval**: the DoT is 416% for 2 turns (520% for 3 before), and the ramp of the simulator's own is gone.
- **Anaxa**: no amount of his page is a number of the fight, so he fights with a kit of typical size and his card says why. Before, he had a typical attack with the 70% instance after it.
- **Aventurine**: the typical attack alone on his turn in both positions. Off-Field his Follow-Up ATK gives him 10 Energy.
- **Jade**: each turn is her Basic ATK (320% to one enemy, 160% to the adjacent ones) where it was 160% to all enemies. Her Follow-Up ATK gives her 30 Energy.
- **The Dahlia**, Off-Field: her Follow-Up ATK gives her 30 Energy.
- **The typical attack** of the characters that fight with a kit of typical size in some position is 275% at one star (245% before) and 343.5% at two (306% before); three stars and the typical Ultimate are unchanged. It is the median of the pages' turn moves, and the turn moves above changed. This is what differs for the other 21 characters, at one and two stars only. Which page moved the median was not isolated.
- Tribbie, Ashveil and Cipher are played as before on their whole pages (each has one Follow-Up ATK of each typed kind).

### Verification of the fourth version

Run on 2026-12-19 on the final files: `tsc --noEmit` clean, `eslint src` clean, 49 test files, 890 tests passed, 20 skipped (the ones that need the snapshot), none failed. With `CW_PACK` set to the local snapshot all 49 files passed: 911 passed, 1 skipped (the recorder).

### Not checked, and open points of the fourth version

- **Yunli's Off-Field Counter** ("if Yunli has "…" stacks, immediately launches a Counter") is still played after each attack on an On-Field ally. It was looked at and left: her page gives her a stack when entering combat and more with her Ultimate, and has no sentence that takes one away, so by the page the condition holds for the whole fight.
- **Other readings of the general reader that rest on an ASSUMED number** were found by the same search and left as they are, because the page states the damage and a trigger the fight can follow, and only a rate is the simulator's: a Follow-Up ATK that needs a Charge whose gain the page ties to events the fight does not count (`MOVES_ASSUMED.chargeDefault`: Xueyi, Jade, Blade, Aventurine, Black Swan); Cerydra's extra hit after a chosen ally's attacks (`partnerEvery`); a move with a normal and an enhanced version (`enhancedShare`); Robin's Additional DMG after allies' attacks, played as one hit of her Ultimate. The record has the ones looked at (Robin's, Cerydra's) partly played, with the note that the condition has no complete check.
- **Kafka's Mind Control when entering combat** lists the same DoT for two cases that exclude each other (the enemy can be controlled, or cannot). The reader deals both when the fight starts (2 × 800% to one enemy at one star). It was seen in the same search, is older than this task, and was left as it is.
- **Black Swan's DoT** that is dealt "only when" another of her DoTs deals DMG is claimed partly played and is not the DoT the kit selects.
- **Serval's Ultimate** also extends Shock and makes the DoTs on Shocked enemies deal a share at once. Its wording is not the form of the typed DoT burst: the 200% hit is played, that part is not, and the sentence has one claim for both (partly played).
- **Serval's Shock** is applied by each of her attacks to its main target for 2 turns. Her page gives a base chance to inflict it and applies it to the enemies attacked; the chance is not rolled.
- **A page with several Follow-Up ATKs after an Ultimate** is not on the snapshot: the reading of rows, limits and points for them is tested on invented pages only.
- **The 110 changed views** were compared by profile, card lines and unread list, not fight by fight. No clear-rate cohort was run again.
- **The three generated documents** were not regenerated. The dated archive in `CURRENCY_WARS_MISSING_AND_ASSUMED.txt` still lists `stackedExtra`. **The character card** was not looked at in a browser. End-to-end tests were not run.

### Fifth version, after the fourth review

The fourth review confirmed the five earlier points and that the 60 seeded fights replay, and made one blocking point. It was right, and it is fixed. The same reader lost the same kind of sentence on three more pages; those are fixed with it. (Tests and code comments call this version's changes "fifth review", as the earlier versions numbered theirs.)

| Review point | What was wrong | What changed |
| --- | --- | --- |
| Jade's Basic ATK gives the generic Energy | `moves.ts` searched a row once for the Energy of the Skill or the Basic ATK and kept the find only when "Skill" or "Basic" stood in the row's types or in the first 60 characters of its text. Jade's page states her Follow-Up ATK's Energy and then her Basic ATK's in her Ultimate's row, and the word "Basic" ends past the 60th character. Since the fourth version her turn is her Basic ATK, so each turn gave the generic 30 (ASSUMED) where the page states 20, and her first Ultimate in a flat fight came at 250 Action Value. | `moveEnergyOf(sentence, types)` reads one sentence by itself, wherever it stands and whatever its row. Jade's turn gives 20 and her Follow-Up ATK 30. Her first Ultimate in the same flat fight is at 312.5. |

**The reader.** A page's gain for a move of the character's own turn is read in the four wordings the snapshot has: the Skill or the Basic ATK "regenerates N Energy", the same in the plural ("Basic ATKs regenerate"), the amount first ("Regenerates N Energy after using Basic ATK"), and "this ability regenerates N Energy" in a row typed Skill or Basic ATK. A Follow-Up ATK's Energy stays with `fight/damageAbilities.ts`. A Memosprite, Elation, Assist or Enhanced version's gain and a list by star are not read (no page has one). The move set keeps what was stated per move (`energyStated`), which move the page's amounts make the turn move (`turnKind`: the Skill, or the Basic ATK of a page that lists no Skill amounts) and whose gain the turn gives (`energyMove`).

- The turn gives the gain stated for the turn move. A gain stated for the other move is not given and is NOT PLAYED, with that reason. No page of the snapshot is in this case.
- A page that gives no amounts for a turn move has not said which move the turn is. Its stated gain is given with every turn, the Skill's first. That is ASSUMED, it is what stage 1 did, and the record now says so for the five pages it applies to (Robin • Summeretto, Sunday, Aventurine, Huohuo, Tribbie; each states the Skill's gain alone).
- No number was chosen. The generic 30 per action is as it was (ASSUMED, `fight/energy.ts`) and is used only where the page states nothing for the turn move.
- An Elation page's claim for a fixed gain per attack names the move the other gain is stated for ("Basic ATK" where it said "Skill" for every page). No page of the snapshot has both a fixed gain per attack and a Basic ATK gain.

**What changed on real pages.** The reading was compared on the snapshot before and after for every character in both positions. Four pages differ, in the Energy of the turn and in nothing else:

- **Jade**: 20 Energy per turn, where the generic 30 was given. Beside a character who attacks every 50 Action Value her Ultimates are at 312.5 and 625 (the Follow-Up ATK at 400 gives its 30). Without the Basic ATK sentence they are at 250, 437.5 and 750, which is what was played before.
- **Yao Guang**: 20 Energy per turn, where the generic 30 was given. Her page uses the plural, which was never read. Her first Ultimate in a flat fight is at 375. With the generic 30 it comes at 250 (worked out by hand; the old fight was not replayed).
- **Natasha** and **Aventurine** (Off-Field): the 30 their pages state, which is what the generic gain happens to be. No fight of theirs changes. Natasha's wording puts the amount first and was never read. Aventurine's Skill sentence stands behind his Follow-Up ATK's, as Jade's does.

**Coverage counts.** Offline unchanged: 3 / 27 / 18 / 0. Snapshot at one star: 10 / 439 / 622 / 112 before, 10 / 443 / 618 / 112 after. At four stars: 8 / 427 / 636 / 112 before, 8 / 431 / 632 / 112 after. Four sentences went from NOT PLAYED to partly played: the one that states the turn move's Energy on each of the four pages above. All 16 sentences with this claim have a new reason. It was "The listed gain applies per turn, without checking the actual move type." Eleven now say that the move named is the turn move the page gives amounts for and that its use on each turn is not checked. Five say that the page gives no amounts for a turn move and that the move named is ASSUMED to be the turn move. The claim stays partly played: for a kit without Elation abilities or a fixed gain per attack, the gain is given with every turn, also one on which the move was not used.

**Tests.** No test was changed in what it expects, except the count of fixture pages with one sentence removed (87 became 96 with the new fixture page; the 124 typed sentences are as they were).

- `cw-fight-sentences.test.ts`, seven new tests on the invented page `Appraiser`, whose Ultimate row has the two sentences in Jade's order and with the same lengths, so the 60th character falls inside "Basic" (asserted). Read in either order and from a row of their own: 15 for the turn, 12 for the Follow-Up ATK. In a flat fight from no Energy, beside an attacker twice as fast, the Ultimate is cast at 500 and 800 (12k + 15(k - 1) before her turn at 100 × k). Without the Basic ATK sentence it is cast at 400, 600 and 800, and without the Follow-Up ATK sentence at 800 alone. The record's claim and reason for each sentence. Every wording, and eight sentences that are not a turn move's gain. A gain for the move that is not the turn move, and a page with no turn move that states both. The Elation claim's wording.
- `cw-fight-sentences.test.ts`, one new test with `CW_PACK`: Jade's row is found by a few words, the position of "Basic" around the 60th character is asserted, and the fights above are played on her page, on the page with the two sentences swapped, and on the page without either. Aventurine, Yao Guang and Natasha by reading, claim and (Yao Guang) the time of the first Ultimate. Every page that states such a gain states it for one move, and its turn gives it.
- `cw-report-oracle.test.ts`, one new test and a reading of its own (`checkMoveEnergy`): the Ultimate's cost, the Energy at the start and the two gains are restated there, and the ledger is kept from the events alone. An Ultimate with less than its cost is refused, and so is a turn move with the cost in the ledger and no cast. It accepts the new fight (8 turns, 8 Follow-Up ATKs, Ultimates at 500 and 800) and refuses it read with 30 per turn, read with nothing for a Follow-Up ATK, and three altered copies (the first Ultimate left out, the first Ultimate a turn early, two Follow-Up ATKs taken out).

With `moves.ts`, `coverage.ts`, `elation.ts` and `fight/elationAbilities.ts` put back to the commit before, nine tests fail: six of the seven new ones (the seventh only compares the fixture page with the test's), the snapshot test, the seeded record, and the oracle's test, which refuses the old fight's Ultimate at 400 with 93 Energy.

**Fixture sentences.** The invented page was held against the snapshot by the provenance test, which passes with it: its two Energy sentences state 12 and 15, which no page states for these moves.

**`golden-stage2.json`** was rewritten with `CW_GOLDEN_UPDATE=1`: 60 fights became 61. The 60 are identical to the commit before, compared fight by fight. Added: `s2-damage-move-energy`, the invented Off-Field page `Appraiser` behind an attacker twice as fast, in a flat fight from no Energy against two enemies. Reason: the review's point had no seeded fight, and no fixture page stated a Basic ATK's Energy. `baseline-2.0.1.json`, `golden-fights.json` and `clear-rates-stage1.json` are untouched.

### Verification of the fifth version

Run on 2026-12-19 on the final files: `tsc --noEmit` clean, `eslint src` clean, 49 test files, 898 tests passed, 21 skipped (the ones that need the snapshot), none failed. With `CW_PACK` set to the local snapshot all 49 files passed: 920 passed, 1 skipped (the recorder).

### Not checked, and open points of the fifth version

- **The gain is still the turn's, not the move's**, for a kit without Elation abilities or a fixed gain per attack: a turn on which nobody is left to attack gives it too. This is the stage 1 behaviour the engine's comment names, and it was not changed here.
- **Yao Guang's second Energy sentence** (a gain after "Aha Instant" ends) is NOT PLAYED, as before.
- **Kit sizes** of the four pages were not compared before and after. No clear-rate cohort was run again. The seeded fights and the clear-rate records use the offline fixture, which has none of the four sentences, and are unchanged.
- **The three generated documents** were not regenerated, as in the versions before. Their list of reasons still has the old sentence for this claim. A trial run of the generator on the snapshot added 377 lines and removed 222 across the three files, from every task since they were last written, and was put back.
- **The character card** does not show the Energy a turn gives, before or after this version. It was not looked at in a browser. End-to-end tests were not run.

## Task B: independent verification, the regenerated documents and the final measurements

Task B is the last task of stage 2. It was first written by Claude (2026-12-19, first version `506f49b`). Codex reviewed it and sent it back with eight objections. Two later attempts (`9a7e80b`, `11a3590`) tried to answer the review, then ran out of time and were never reviewed.

Stage 2b (swarm run 261223-a97ada, 2026-12-22 and 23) finished it:
- It merged `11a3590` onto `90c21d8`.
- It checked that commit in nine tasks, each reviewed by the other agent. Codex did the checking tasks and Claude reviewed them.
- It corrected what the checks found.

This section describes the final code. It does not describe the first version. Everything here was read or run in stage 2b. What was not is listed under "Not run, and not checked" at the end.

### The data

There is one snapshot, `.cw-data/2026-12-23T04-26-24-674Z.json`:
- downloaded with human approval in stage 2b;
- 398,282 bytes, SHA-256 `a3f088c3…`;
- Currency Wars 4.7;
- 60 characters with 60 pages, 72 environments and 298 strategies.

Every snapshot figure in this section is on that file.

`coverage-before.json` was captured on an earlier fetch (SHA-256 `3f1817c6…`, 2026-12-18T15:11:38.790Z). That fetch is in no worktree. The two downloads were therefore made equal by their result, not by their bytes. The starting code (commit `bd46866`, exported to a scratch folder) gives exactly the frozen starting record when run on the new file:
- the same 1,172 identities in the same order;
- 7 / 361 / 691 / 113;
- the same inventory.

The earlier version of this section named a second fetch (`827217c1…`). That file is gone too.

### The stage 2b tasks

| Task | By | What it settled |
| --- | --- | --- |
| Import `11a3590`, fix the two failing tests | Claude | The import is exact, and the investment control was made fair (objection 5, below) |
| Verify the baseline, the settlement oracle and the measurement harness | Claude | No code change. The figures under "Final measurements" and "Sentence counts" |
| Wording | Codex | Objection 7 |
| Banger-hit | Codex | Objection 6 |
| Coverage labels | Codex | Objections 2 and 8 |
| Investment grants | Codex | Objection 5, part 1 |
| Claims audit | Codex | Objections 1 and 3 |
| Read and unread behaviour on all 370 investments | Codex | Objection 5, part 2 |
| Per-hit mutations | Codex | Objection 4 |
| Documents, verdicts and measurements (this text) | Claude | The rest of this section |

### The eight objections

Each objection was reproduced on `506f49b` first, with the code of that commit where its test needed it. It was then checked at `11a3590`, and then on the final code.

**1. Exempt claims. Answered at `11a3590`, made stricter after the claims audit.**
- *Case reproduced.* The audit at `506f49b`, run with its own code, passes with five claim ids in `RETURNED`:
  - `banger-action`;
  - `elation-banger-cap`;
  - `elation-banger-energy`;
  - `elation-skill-aha`;
  - `true-share`.

  It also passes with 23 entries in `LOUD`: offline roster 1, Elation pages 3, invented team pages 4, snapshot 15.
- *At `11a3590`* neither list exists, and the audit already requires every claimed variant to have a witness that runs
  ("every variant of every claim has a witness that runs" in its `cw-coverage-claims.test.ts`). The claims audit
  kept that answer. It made the audit stricter: one witness per source, every star, and the removal controls of objection 3.
- *Final.* The snapshot carries 77 claim ids: the 76 of the objection and `reader-input`. Every one has a witness. Nothing is exempt:
  - `cw-coverage-claims.test.ts` requires every claimed variant to have a witness that runs.
  - The two roster-wide tests require their list of unclaimed clauses that act and their list of claims that show nothing to be empty.
- *The five former exemptions* now each play on the snapshot:
  - Pearl's `banger-action` (a table claim: the fight is the table's, and changing the page's number takes the claim off the record);
  - Evanescia's `elation-banger-energy` and `elation-banger-cap`, On-Field at +220 Energy;
  - Evanescia's `elation-skill-aha`, Off-Field;
  - `true-share` from each of its two sources: Cyrene's Zone, 0.24 × 0.75 = 0.18, every squad hit × 1.18; and Huohuo's stacks, 0.08 × 2 × 0.75 = 0.12, × 1.12.
- *Evanescia's numbers.* Her Ultimate costs 480 and she starts with half.
  - 240 + 220 + 20 = 480: she casts.
  - 240 + 219 + 20 = 479: she does not.
  - Both positions are tested.

  The conversion is one for one and capped at 100 in either direction. Single gains of 99, 100, 101 and 200 give 99, 100, 100 and 100 Certified Banger. The reverse direction is checked one short of its threshold and at it.
- *Master Fox.* The Follow-Up ATK after 240 accumulated Energy stays NOT PLAYED. Changing 240 to 1 on both pages leaves every event the same. The Off-Field sentence is partly played only for the listed damage, on the ASSUMED count of ally attacks, and its reason says the Energy trigger is NOT PLAYED.
- *Deletion fails.* Removing the Pearl witness or the Huohuo witness fails the audit, even with Cyrene's still there.

**2. Wrong NOT PLAYED labels. Partly answered at `11a3590` (a generic "partly played"), answered after the labels task.**

*March 7th (The Hunt), Off-Field.*
- The opening count repeats both the 120 and the 200 hit three times on the first enemy, every 62.5 Action Value through 375. That is 36 turn hits against 12 without the sentence.
- The sentence is partly played. The 60% further hits have no roll and no cap in the fight. They were checked separately and stay NOT PLAYED.

*Yunli, On-Field*, with five enemies at SPD 200, every draw at 0.5 and +30 starting Energy on both sides:
- She casts at 200 and 400 with the Taunt, and only at 400 without it. Without the +30 it is two casts against none.
- A draw of 0.6999 against 0.7 decides whether an enemy attacks her or Guard. That is the ASSUMED constant 70% chance of drawing an attack.
- The Taunt is at most partly played: it has no Ultimate gate and no duration.

*Yunli, Off-Field.*
- No Taunt.
- Intuit: Cull fires on the Ultimate.
- She Counters every attack on an On-Field ally, without stacks. Stack gain and the stack limit are NOT PLAYED.
- Each Counter hit and each Cull hit is checked on the real page.

*Defect fixed* (`kits.ts`):
- "immediately acts?" matched "immediately activates" in Cull and advanced an ally that should not move.
- An invented Relay page acted at 100.01 Action Value before the fix and at 125 after it. A true immediate action still acts at 100.01.

No test requires a known error any more. The 23 former LOUD cases were replayed one by one: each is now claimed with its own evidence, or shown to change nothing.

**3. One witness per claim id. Partly answered at `11a3590`, answered after the claims audit.**
- *Case reproduced.* At `506f49b`, one compiled-damage witness and one Counter kit witness stood for every source with the same id (34 kit reasons behind one Counter, 95 compiled damage clauses behind one Skill).
- *Final.* A clause is removed one occurrence at a time, by pack, character, cost, position, ability occurrence, sentence, clause and channel. Repeated wording, a Bond-summoned group or another pack's page cannot stand in for it.
- *Per-source checks with hand-worked amounts, recipients and times:*
  - compiled hit sequences at every star;
  - kit profile fields;
  - squad stats on every fighter of an assembled squad, and the fight that follows;
  - summons, team effects, turn speed, Energy boundaries and reactive attacks;
  - fallbacks for clauses that are read but not played;
  - invariant clauses;
  - claims that first appear at a higher star.
- *Unclaimed clauses* are cut at every star, and none may change a fight.
- *Inventory* over stars 1 to 4, as claim ids / variant keys / distinct source clause × variant:

  | Pack | Claim ids | Variant keys | Source × variant |
  | --- | ---: | ---: | ---: |
  | Offline roster | 25 | 27 | 43 |
  | Elation pages | 35 | 39 | 76 |
  | Invented team pages | 22 | 30 | 141 |
  | Invented damage pages | 27 | 31 | 78 |
  | Invented kit pages | 1 | 17 | 17 |
  | Snapshot | 77 | 108 | 601 |
  | Union | 77 | 110 | 956 |

  There are 110 fight witnesses and 9 squad witnesses.
- *A limit, stated so that it is not overclaimed.* A claim id with no dedicated per-source check is shown on each source by any changed event: the clause removed, or its numbers doubled or cut to a tenth. Its hand-worked amount comes from the witness of its variant key. So not every one of the 956 pairs has its own hand-worked amount.
- *Defects fixed* (`moves.ts`), each with an offline regression on an invented page that fails on the old code:
  - A barrier that only says "offset DMG" was dealt to the enemies at entry (Aventurine, Off-Field).
  - An instance count per star (3/4/5/6) used its last number at every star (Guinaifen).
  - "The first 2 hits deal …" dealt each amount once (Rappa).
  - An N-hit Follow-Up "with each hit dealing" dealt its amount once (Aventurine, Off-Field, 7 hits).

  On the snapshot the 1-star typical turn, the median used where a page has no amount, moved from 275 to 265: the middle pair is now 250 and Guinaifen's 160 + 3 × 40. No frozen fixture golden changed.
- *Labels corrected* (`coverage.ts`):
  - Selected damage is matched to its own row, not to an alternate row with the same percentage (Kafka, Feixiao, Black Swan).
  - The heal, dispel, CRIT and recording clauses of a shared sentence are split.
  - A 5 Energy grant beside a 10 Energy grant is labelled as replaced (Huohuo, Tribbie).
  - A position with no source of Certified Banger cannot claim the gated turn hit (offline Trailblazer, On-Field).
  - The usage note that makes a Skill debuff possible, and the line naming an Elation Skill (participation), are claimed as read, with the Skill bonus NOT PLAYED.

**4. The digest lost per-hit amounts. Partly answered at `11a3590`, answered after the mutation task.**
- *Case reproduced.* The `506f49b` check "turn-adjacent-atk: Jade (Off-Field, fixture)" passes with the 320 on the main target and the 160 on the adjacent one swapped on all four turns. It sees eight hits, 1,920 in total, at 100, 200, 300 and 400, on the same two enemies.
- *At `11a3590`* the swap, a hit redirected from Foe 2 to Foe 1, and a hit moved from 100 to 200 each fail. But two mutations pass:
  - the first adjacent hit moved to another attack at the same Action Value (attack id 1 → 3);
  - the two hits of one attack reversed.
- *Final.* `checkTurns` groups every direct turn hit by attack, in the order the hits happen, keeping repeats. It runs on each witness page, on its control and on both sides of an edge. `listed` keeps duplicates. The snapshot's "turns, Energy and reactive attacks" check no longer uses `toContainEqual`, which had accepted a duplicated 160. It compares the whole attack.
- *Ten mutations, each run in memory and each failing for its own reason:*
  1. the amount swap;
  2. the redirect;
  3. 100 → 200;
  4. 100 → 101;
  5. attack 1 → 3;
  6. reversed hits;
  7. 160 split into two 80s;
  8. Cyrene's squad factor 1.18 → 1 (the squad-level mutation);
  9. Pearl's first Certified Banger hit 19.6364 → 20.6364 at 62.5 on the first enemy (the Elation mutation);
  10. a duplicated hit on the Bannerman squad board.
- *Limit.* Ultimates, Follow-Ups, Counters, entry hits, helpers and DoTs are compared as one ordered list per key. That list keeps each hit's time, target, amount and count, but not which action it belongs to, because independent actions can overlap at one Action Value.

**5. Investment checks covered only the parser's status. Partly answered at `11a3590`, answered after the grants and plans tasks.**

*Case reproduced.* The `506f49b` parser test still passes when a plan pays one Gold too many.

*The two failing tests at the import were the control's fault, not the run's.* Only `drawStrategy` reads the pack's strategies, and it leaves out an owned name at every rarity. Two biases were proven:
- `withControl` added "Audit control" cards at three rarities that only the plan's run could be offered. At fixture node 0.2 the plan's run was offered Gold [Audit control, Buy-Out] and the control's run [Buy-Out].
- The plan's own card stayed in the control's pool.

Each bias, put back alone, fails the regression. The fix:
- The control is the plan's own card under the name "Audit control", played on the pack without the plan's name.
- Later picks take the pack's first card under the control's name.
- A test shows that a card's name alone changes no later offer, while "All Investment Strategies in this round are of Prismatic quality." still shows at the offer.

The old and the new control gave byte-identical snapshot reports.

*Final: the snapshot's 370 plans, all distinct by kind, name and rarity.*

| Type | Read in full | Partly read | Not read |
| --- | ---: | ---: | ---: |
| Environment | 57 | 15 | 0 |
| Silver | 69 | 6 | 1 |
| Gold | 98 | 10 | 5 |
| Prismatic | 95 | 13 | 1 |
| All | 319 | 44 | 7 |

*Paired runs.* Each plan is played to the end of a run on a bare board and on a staffed board, against its control, through real Store, offer, node, fight, payment and settlement transitions. Each fight's gold, HP, EXP, payments and timeline are compared.
- **347** read plans show a difference in those runs. They first show at the pick 230 times, node 13, after a fight 19, Supply 5, offer 12, Store 5, fight 44, preparation 14 and Plot Armor 5.
- **16** read plans show at a trigger made for them.
- The **7** unread plans change nothing: Holiday Giftbox, Talent Bundle, Talent Bundle+, Talent Bundle++, Talent Pool, Talent Vacuum and Insurance. Their thresholds were tested too: bench 4/5/7/8, and HP losses of 19, 20 and 29.
- 347 + 16 + 7 = 370.

*Grants.* What every plan grants at the pick (Gold, items by kind, copies and costs, EXP, HP, Max HP, refreshes, Trailblaze Power) is checked against a reading of its wording with no open field, on all 370 plans. 230 plans show an exact difference at the pick.
- Delayed grants are checked at each node entry.
- Squad stats are checked on 18 plans × 8 fighters.
- The mutations were caught: one Gold too many, an early Wealth Gem, a late Hot-Desking, a 1-cost character instead of a 4-cost one, and a basic item instead of an Emblem.

*Standing rules.* Each is checked at its own trigger, with an absent or ineligible control and the stated amount: 240 plans and 249 checks, with 9 plans checked twice.
- A check that is deleted fails, even where an immediate grant would show the plan anyway. Removing the Full Speed Trailblaze checks failed despite the immediate Trailblaze Power.
- For each of the 44 partial plans, cutting only the unread part leaves both whole runs unchanged.
- The ten unmet cases left by the import are all resolved.
- No plan is checked by finding its name in another test file.

*Defects fixed* (`run.ts`), each with a regression that fails on the old behaviour:
- Insurance, Talent Pool and Talent Vacuum paid at the pick. Their triggers are not supported, so they are now unread.
- Military Supply Chain paid a second box.
- A plain Peppy got an Emblem ("0" counted as 1).
- HP was lost to the old cap when Max HP and HP rose together (Health Recharge, Cost Control).
- Batch Recruitment missed its scheduled "more" characters.
- Recycling Program and Recycling Program+ ran the selection again at the trigger.
- Phantasmoon Assemble left an owned Evanescia out of the second draw. Older saves keep their stored fallback.
- A bonus Supply pick kept only its first item.
- Equipment Liquidation and Equipment Liquidation+ never delivered the scheduled random basic piece.
- Combat Power Level Up, Combat Power Surge and Diamonds Are Eternal counted their bonus but never passed it to the fight. The existing ASSUMED values now reach it: +2% Strength per node and +3% DMG per gem.
- Hype Squad counted inactive slots and NPCs. It now counts deployed player characters who dealt no damage. That reading is ASSUMED, and NPCs, helpers and the bench do not count.

*Labels corrected:*
- Hype Squad+ keeps only its immediate 8 EXP. Its end-of-combat part is unread.
- 37 plans that were read in full now list their unread clauses, among them the Index Funds' drop rates.

*Determinism and time.* The 370-plan audit ran in 173.7 seconds, and three runs gave the same report (SHA-256 `0d545275…`).

**6. The banger-hit check matched the first percentage. Partly answered at `11a3590`, answered after the banger task.**
- *Case reproduced.* `506f49b`'s `elation.ts`, put into today's tests, claims `banger-hit` for the invented "a 20% chance to deal 99% Ice Elation DMG" at 1 star, and for a split chance at every star.
- *At `11a3590`* both are rejected. But the claim is still made for an invented "Without" Certified Banger condition and for a condition on a Frozen target, at every star.
- *Final.* The claim needs three things: the possession trigger, a hit clause with no further condition, and that star's own Elation amount.
- *A second defect, fixed.* `elation-ally` read 1.1 Punchline as 1, and ignored a Punchline of a different case. Both regressions in `cw-fight-elation.test.ts` fail before the fix and pass after it.
- *On the snapshot.* All 16 combinations were checked: Pearl Off-Field, Sparxie On-Field and Off-Field, and Silver Wolf LV.999 On-Field, at stars 1 to 4. Each first Certified Banger hit lands on the first enemy on its first turn. Its amount is 10,000 × 0.006 × the table's share × (1 + 5p / (240 + p)), with p = 35 for Pearl and 20 for the others.
- Only Pearl's Basic ATK makes the claim. Changing it to 99% takes the claim away and leaves the events the same. Her Elation Skill has no chance wording.
- No fight code changed.

**7. Overstated wording. Partly answered at `11a3590`, answered after the wording task and this one.**
- *Case reproduced.* `506f49b`'s announcement ("fully simulated") and its catalog wording ("partly simulated"), put back, fail the two rendered-output regressions.
- *At `11a3590`* the app still said "not simulated" for what the parser leaves out.
- *Final.* `companion/comments.ts`, `catalog.ts`, `Investments.tsx`, `DataCheck.tsx`, `RosterAudit.tsx` and `RunSim.tsx` say "read in full by the run parser", "partly read" and "not read", with the unread clauses in tooltips and notes. Cards with the same name at different rarities no longer borrow each other's labels. An invented Silver/Gold pair fails with the old name-only lookup.
- "Simulated" is left only where a fight is simulated: the Team Builder's 30 fights, the win chance and the battle viewer.
- *This task* also corrected the archived investment tables, which still called the parser's statuses "simulated". In `CURRENCY_WARS_INVESTMENT_COVERAGE.md` and section 2 of `CURRENCY_WARS_MISSING_AND_ASSUMED.txt` they now say "read in full", "partly read" and "not read", with a note. Their totals are unchanged.

**8. The Skill Energy reason. Answered in substance at `11a3590`, now stated exactly.**
- *Case reproduced.* `506f49b` said the 30 Energy is given every turn.
- *Final.* The reason says the 30 Energy comes only on a turn on which the Skill is used, the same condition `engine.ts` uses.
- *On both real Off-Field pages:*
  - The Ultimate at 50 clears a wave and gives no Skill Energy.
  - The Skills come at 100 and 150.
  - Trailblazer's fixed 10 Energy after an attack is separate: the second cast is at 300.
  - Evanescia converts each of the two 30 gains, at 100 and 150.

**Game facts.** The outside review's facts were used only to judge the descriptions. No value was imported from them. One difference with the snapshot was found: Sparxie's Off-Field speed sentence names Fugue. It is reported here and left as the snapshot has it.

### Final measurements

These are recorded in `src/lib/__tests__/fixtures/cw/clear-rates-stage2-final.json`. The file came in with the import and is byte for byte the one of `11a3590`. `cw-stage2-measurements.test.ts` compares it exactly with what the final code measures, without `CW_GOLDEN_UPDATE`, and it is equal. It was not rewritten, because nothing moved.

The boards and seeds are the frozen ones of `clear-rates-stage2-countdown.json`. That file still has its pinned hash, which a separate re-hash in Python confirms. Before the merge, the code of `90c21d8` was also run with today's measuring code and gave the same file, so the import itself moved no figure.

**Clear rate, seeds `s0` to `s39` at A0-1, the small test pack `PACK`.**

| Policy | Stage 1 as merged (countdown × 2) | The countdown change alone | The end of stage 2 |
| --- | --- | --- | --- |
| smart (buys) | 34 of 40 (85%) | 12 of 40 (30%) | **12 of 40 (30%)** |
| passive | 0 of 40 | 0 of 40 | **0 of 40** |

- Between the countdown change alone and the end of the stage, no run changed its result in either cohort. The twelve that clear are still `s2`, `s5`, `s10`, `s11`, `s22`, `s25`, `s27`, `s28`, `s29`, `s31`, `s32` and `s36`.
- Smart losses: P3-1 (5), P3-2 (4), P3-4 (8), P3-5 (8), P3-7 (3). Passive runs end at P2-4 (37), P2-5 (1), P3-4 (2).
- **No figure moved, so no change has to be named.** This was measured, not argued. The stage 2b fixes in `moves.ts`, `kits.ts`, `coverage.ts` and `run.ts` leave these cohorts as they were. `PACK`'s characters have base stats and no pages. Measured on these runs, the investment fixes change nothing either.

**The stage 2 fixture cohort.** The same seeds and policy on `STAGE2_PACK`, the offline stage 2 roster of 23 characters. It is not comparable with the cohorts above.

| Policy | The end of stage 2 |
| --- | --- |
| smart (buys) | 37 of 40 (92.5%). Lost: `s9` at P3-2, `s11` at P3-5, `s28` at P3-7 |
| passive | 0 of 40. Ended at P2-5 (25), P2-4 (10), P2-6 (2), and at P3-2, P3-4 and P3-5 (1 each) |

**Assembled enemy HP of the 35 frozen boards**: 16 at A0-1 and 19 at A2-1, including the easy and hard Encounters.
- On every board, the enemy HP is exactly strength × countdown base / 100 × 1.08 × 10 in all three measurements.
  A Reward node has no countdown. There the base is `ENEMY_ASSUMED.openCountdown`, 100 (`fight/opposition.ts:87`),
  which is why the Reward board (P1-2) did not halve with the countdown change.
- The ratio between the countdown change and stage 1 is exactly 0.5 on every combat board.
- The last two columns are equal on every board, and so are the countdown, the limit and the node's strength (tested).

| Board | Node kind | Stage 1 as merged | The countdown change alone | The end of stage 2 |
| --- | --- | ---: | ---: | ---: |
| A0-1 P1-2 | Reward | 1,319 | 1,319 | 1,319 |
| A0-1 P1-3 | Strategy | 16,007 | 8,003 | 8,003 |
| A0-1 P1-4 | Combat | 18,173 | 9,087 | 9,087 |
| A0-1 P1-6 | Combat | 27,015 | 13,507 | 13,507 |
| A0-1 P1-7 | Combat | 27,224 | 13,612 | 13,612 |
| A0-1 P1-9 | Boss | 52,553 | 26,277 | 26,277 |
| A0-1 P2-1 | Combat | 31,191 | 15,596 | 15,596 |
| A0-1 P2-2 | Strategy | 36,049 | 18,025 | 18,025 |
| A0-1 P2-4 | Combat | 45,307 | 22,653 | 22,653 |
| A0-1 P2-5 | Combat | 43,878 | 21,939 | 21,939 |
| A0-1 P2-7 | Boss | 78,200 | 39,100 | 39,100 |
| A0-1 P3-1 | Combat | 42,962 | 21,481 | 21,481 |
| A0-1 P3-2 | Strategy | 44,685 | 22,342 | 22,342 |
| A0-1 P3-4 | Combat | 56,142 | 28,071 | 28,071 |
| A0-1 P3-5 | Combat | 52,968 | 26,484 | 26,484 |
| A0-1 P3-7 | Boss | 107,872 | 53,936 | 53,936 |
| A2-1 P1-2 | Reward | 1,541 | 1,541 | 1,541 |
| A2-1 P1-3 | Strategy | 18,692 | 9,346 | 9,346 |
| A2-1 P1-4 | Combat | 21,222 | 10,611 | 10,611 |
| A2-1 P1-6 | Combat | 31,547 | 15,773 | 15,773 |
| A2-1 P1-7 easy | Encounter | 28,611 | 14,306 | 14,306 |
| A2-1 P1-7 hard | Encounter | 41,328 | 20,664 | 20,664 |
| A2-1 P1-9 | Boss | 61,369 | 30,685 | 30,685 |
| A2-1 P2-1 | Combat | 36,782 | 18,391 | 18,391 |
| A2-1 P2-2 | Strategy | 42,511 | 21,256 | 21,256 |
| A2-1 P2-4 | Combat | 53,429 | 26,714 | 26,714 |
| A2-1 P2-5 easy | Encounter | 46,569 | 23,285 | 23,285 |
| A2-1 P2-5 hard | Encounter | 67,266 | 33,633 | 33,633 |
| A2-1 P2-7 | Boss | 92,219 | 46,109 | 46,109 |
| A2-1 P3-1 | Combat | 51,315 | 25,658 | 25,658 |
| A2-1 P3-2 | Strategy | 53,373 | 26,687 | 26,687 |
| A2-1 P3-4 | Combat | 67,058 | 33,529 | 33,529 |
| A2-1 P3-5 easy | Encounter | 56,940 | 28,470 | 28,470 |
| A2-1 P3-5 hard | Encounter | 82,246 | 41,123 | 41,123 |
| A2-1 P3-7 | Boss | 128,846 | 64,423 | 64,423 |
| All 35 | | 1,664,410 | 833,635 | 833,635 |

Nothing was retuned. Coefficients, enemy sizing and the clear rate are stage 3's work.

### Sentence counts before and after, on the same snapshot

Sentences are counted by `COUNT_RULE`: one per sentence, position and cost at the chosen star. Each cell is played / partly played / NOT PLAYED / description.

**Sources of each column:**
- "Before" is `coverage-before.json`, which `bd46866` reproduces on this file.
- "90c21d8" is the merged stage 2 code before the import, run from a scratch export.
- "Final" is this code.

| Input | Stars | Before | 90c21d8 | Final |
| --- | --- | --- | --- | --- |
| The whole record | 1, 2, 3 | 1,172: 7 / 361 / 691 / 113 | 1,183: 10 / 443 / 618 / 112 | 1,183: **10 / 491 / 572 / 110** |
| the same | 4 | 1,172: 6 / 358 / 695 / 113 | 1,183: 8 / 431 / 632 / 112 | 1,183: **8 / 479 / 586 / 110** |
| The roster's 1,172 sentences | 1, 2, 3 | 7 / 361 / 691 / 113 | 10 / 439 / 612 / 111 | 10 / 487 / 566 / 109 |
| the same | 4 | 6 / 358 / 695 / 113 | 8 / 427 / 626 / 111 | 8 / 475 / 580 / 109 |
| Dan Heng • Permansor Terrae, 11 sentences | 1 to 4 | not in the record | 0 / 4 / 6 / 1 | 0 / 4 / 6 / 1 |
| The offline fixture, 48 sentences | 1, 2, 3 | 2 / 13 / 33 / 0 | 3 / 27 / 18 / 0 | 3 / 25 / 20 / 0 |
| the same | 4 | 0 / 13 / 35 / 0 | 1 / 23 / 24 / 0 | 1 / 24 / 23 / 0 |

- **Stars.** At 2 and 3 stars every row equals its 1-star row (measured). At 4 stars a page with three listed amounts has no fourth, so a few claims drop.
- **Roster.** The 11 added sentences are all Dan Heng • Permansor Terrae, whom a Bond summons. `roster()` has listed him since stage 2 (commit `278ca2c`). He is not on the snapshot's 60-name roster. The 1,172 identities of the starting record keep their order.
- **From 90c21d8 to the final code**, the identities are the same. The statuses changed as follows:
  - **51 sentences: NOT PLAYED to partly played** (52 at 4 stars): Anaxa, Black Swan, March 7th (The Hunt) (3), Pearl (3), Evanescia, Mydei (2), Sunday, Yunli, Feixiao, Jingliu (2), Rappa (4), The Dahlia (3), Trailblazer (Elation), Yao Guang (2), Aventurine (2), Hanya, Himeko • Nova, Huohuo (2), Hyacine (2), Mortenax Blade (2), Aglaea (2), Dan Heng • Imbibitor Lunae, Jade, Kafka (3), Phainon (2), Xueyi (3) and Aeon ★ Aha (3). These are the relabels of the import and of the labels and claims tasks above. Each is witnessed.
  - **5 sentences: partly played to NOT PLAYED** (6 at 4 stars): Feixiao (2, an alternative Ultimate row that adds nothing), Black Swan (the adjacent DoT), Huohuo and Tribbie (a 5 Energy fallback replaced by 10).
  - **2 descriptions to partly played**: the "Use during action." line of Hysilens and of Cipher, Off-Field. The following Skill debuff depends on it.
- **Fixture.** The offline fixture's two fewer partly played sentences are the short On-Field Trailblazer page. It has no source of Certified Banger, so its gated turn hit cannot trigger.
- **Investments, 370 plans, by the run parser alone**, as read in full / partly read / not read:
  - 366 / 0 / 4 at `90c21d8` (measured in the wording task);
  - 319 / 44 / 7 now (objection 5).

  The starting record's investment counts were not measured again on this file.
- **Gaps kept open**, each with its own place in the generated gaps report:
  - Height (an amount that grows with Height is NOT PLAYED);
  - the conditional Summon Bond rows (NOT PLAYED);
  - the earlier-season formula lead for healing, Shield, Strength and DMG Amplification (NOT PLAYED, unconfirmed for 4.7, no value assumed);
  - the Astropolis Merchant Guild gap.

  `cw-docs.test.ts` requires all four in every regeneration.

### The settlement oracle on the stage 2 roster

`cw-report-oracle.test.ts`, test "the stage 2 fixture cohort". Its imports are still guarded against the settlement and summary code.

- Four of the cohort's runs are played on `STAGE2_PACK`: `s0`, `s1` and `s2` with the buying policy, and `s0` without. Every battle is checked by the oracle's own reading of the events: 72 fights, 59 won and 13 lost, at 18 Reward, 11 Strategy, 33 Combat and 10 Boss nodes.
- This was verified again in stage 2b. The 59 wins are the 41 the final file counts plus 18 Reward fights, which `stats.wins` leaves out.
- The kits of stage 2 are in those fights, and the test requires them.
- A summon is counted once per owner and name. With the old by-name rule the oracle refuses a real fight (`s1`, fight 3, two Evey). With the rule removed, two tests fail.
- Eight refusals, each of a settlement that agrees with itself but is wrong against its events. Each is refused by the intended rule, after the untouched settlement is accepted.

### The three documents

All three were regenerated from the snapshot (`CW_PACK` and `CW_DOCS_UPDATE=1` on `cw-docs.test.ts`).

- **Deterministic.**
  - `cw-docs.test.ts` generates the documents twice, each time from a fresh record of the snapshot, and requires the same SHA-256 for each file. It also requires that generating again from the result changes nothing.
  - Writing them twice gave the same bytes on disk.
  - `CW_DOCS_CHECK=1` passes.
- **Dated.** The generated blocks say Currency Wars 4.7, HSR Wiki (Fandom), 2026-12-23T04:26:24.674Z, 1★ and 61 characters (the roster's 60 and Dan Heng • Permansor Terrae). They are 106, 397 and 104 lines long: roster audit, gaps report and investments.
- **Counts.** The roster audit and the gaps report give 10 played, 491 partly played, 572 NOT PLAYED and 110 descriptions. The investment table gives 319 / 44 / 7.
- **Kept.** Each regeneration must keep, and the test requires:
  - the VERIFIED / ASSUMED / MISSING / NOT PLAYED definitions;
  - "Stage 1 assumptions remain open unless explicitly resolved";
  - Height and the conditional Summon Bond rows, each with its own numbered reason and a paragraph;
  - the earlier-season formula lead, both where the formulas are given and, new in stage 2b, in "Gaps kept open";
  - the Astropolis Merchant Guild gap.
- **No page text.** No sentence of 40 characters or more from any page or plan of the snapshot appears in a generated block: 1,375 sentences were checked.
- **The archive.** Everything after a generated block is what it was, with one exception: the archived investment statuses no longer say "simulated" (objection 7). Their totals, classifications and the rest of the narrative are unchanged.

### Regression map: the ten defects

"Original" was read with `git show 2a8a40e:<file>` at the brief's lines. "Put back" means the old behaviour was written back into the code for one run of the named tests and then removed again. The number is how many of those tests failed.

| Defect | Original code, as read | Regression tests | Put back |
| --- | --- | --- | --- |
| 1. Counters ignore the count and hit the weakest enemy | `moves.ts:390` keeps only the hits; `engine.ts:584` aims at the enemy with least HP; `engine.ts:774-778` answers once per enemy action | `cw-fight-abilities.test.ts`: "Counters: the count (defect 1)", "Counters: whom they hit (defect 1)" | count of 1: 10 failed. Weakest enemy: 16 failed |
| 2. Memosprites deal damage twice | `kits.ts:141,163` add a helper share; `moves.ts:370-374` make the memosprite's skill the owner's turn move; `fight/squad.ts:311-313` field the helper too | `cw-fight-summons.test.ts`: "one record per summon … (defect 2)"; oracle "every summon of a kit is one unit with one owner … (defect 2)"; `cw-saved-run.test.tsx` "keeps a saved report whose fight has a memosprite …" | the memosprite's skill as the owner's turn move: 6 failed (summons 3, oracle 1, stage 2 golden 2) |
| 3. Encounter nodes count as Boss fights | `run.ts:2272` `boss = Boss or Encounter`; `fight/assemble.ts:26` and `fight/opposition.ts:58` `boss = Boss`; `rules.ts:150,152,194` and `combat.ts:183,336` read the one flag | `cw-fight-nodes.test.ts`: "a node is described twice … (defect 3)"; `cw-fight-assembly.test.ts` "takes the node as a legacy boss flag or as a node context … (defect 3)" | an Encounter node given a Boss enemy: 10 failed |
| 4. Healing Strength, Shield Strength and base DMG Amplification shown and never used | `parse.ts:452-453` read them; `stats.ts:111-113,131-132` show them as scaled totals; `engine.ts:405,738` size Shields and healing from `KIT_ACTIONS` (`kits.ts:41-42`) alone | `cw-provenance.test.ts` "base support and damage stats, defect 4"; `cw-coverage.test.ts` "separates the three unplayed base stats …"; `cw-data-check.test.tsx` "renders three separate unused bases …" | the label taken off the sheet: 1 failed |
| 5. The app says the Elation engine plays what it does not | `moves.ts:245` and `kits.ts:187` call any sentence with an Elation word played; `elation.ts:123-143,168` and `fight/squad.ts:182` play a table by character name | `cw-elation-characters.test.ts`, six groups titled "defect 5"; oracle "the Elation abilities of a page …" and "refuses an Elation record …" | the blanket label: 1 failed |
| 6. The roster audit cannot be regenerated | no generator existed | `cw-docs.test.ts` (round trip, markers, starting identities, two generations); `cw-coverage.test.ts` "position and component coverage (defect 6)" | not applicable: a new capability |
| 7. A failed download is called a missing page | `sim.ts:86` swallows the error; `catalog.ts:78` "No wiki page yet for …"; `DataCheck.tsx:19` | `cw-data-check.test.tsx` "character page diagnostics, defect 7" | a failed download called a missing page: 2 failed |
| 8. No source for three generic Energy values | `engine.ts:70` `{ perAction: 30, perHitTaken: 10, …, start: 0.5 }`; comment at `engine.ts:324` "as in the main game" | `cw-provenance.test.ts` "Energy sources and first Ultimate, defect 8" | one source emptied: 1 failed |
| 9. "All other targets" read as "adjacent" | `moves.ts:124` one pattern for "adjacent", "other enemies" and "other targets"; `moves.ts:217` and `engine.ts:596` reach two neighbours | `cw-fight-abilities.test.ts` '"all other targets" is not "adjacent" (defect 9)' | read as adjacent again: 6 failed |
| 10. The countdown doubles the wiki's Action Value | `run.ts:67-74` `cycles: 2`; `run.ts:2351` and `fight/opposition.ts:17` multiply by it | `cw-countdown.test.ts` "the countdown is the wiki's Action Value, whole (defect 10)"; `cw-fight-assembly.test.ts` "returns the countdown as base, affix delta and limit …" | twice the table: 5 failed |

This map was made in the first version of Task B and was not run again in stage 2b. The tests it names all still pass.

### Historical assertions that were corrected

**Before stage 2b.** These tests existed at `2a8a40e` and asserted the old behaviour. They were found with `git diff 2a8a40e -U0` on the test files that existed then: 106 removed lines in 6 files. Each replacement is in the test, with a comment saying what it replaced.

- `currencywars-run.test.ts`
  - "a sensible player usually clears A0 …": `rate(smart) > 0.5` and `rate(idle) < 0.2` held only on the doubled countdown. The same thresholds are now checked against the frozen stage 1 cohort, together with the exact twelve seeds that clear today (defect 10).
  - Surplus Value and Cost Control after a won fight: limit 300, 2 gold and 6 HP became limit 180, 1 gold and 4 HP on a Boss node of the First Plane (defect 10).
  - `countdownOf` on a Boss and a Combat node: `actionValue × RULES.cycles − 30 + 20` became `180 − 30 + 20` and `150 − 30` (defect 10).
  - Dan Heng • Imbibitor Lunae's Counter is now the seven-hit sequence with "others" from the fourth hit (defect 9).
  - The memosprite test "a memosprite's skill is its owner's turn move …": the owner's turn no longer holds the memosprite's hits (defect 2).
  - Clara's typical Counter now has the page's rule (defect 1).
  - Anaxa's stack-paid extra hit and Tribbie's "only the strongest Follow-Up ATK" are now their own clauses or NOT PLAYED (Task 7).
  - Intern Development Plan's unnamed item became the Intern Projector, ASSUMED (Task 7).
  - The Data check note "No wiki page yet for Nobody" became "Download history unknown …" (defect 7).
- `cw-fight-assembly.test.ts`, `cw-fight-timeline.test.ts`, `cw-fight-express.test.ts` and `cw-fight-kitsize.test.ts`: the countdown calls without `cycles`, and two rebuilt boards that kept each check able to fail (defect 10). Three timeline event lists now begin with the `counter` event (defect 1).
- `cw-report-oracle.test.ts`: 10 lines replaced, none weakened.
- `cw-saved-run.test.tsx`: one import line. No assertion on a 2.0.1 save changed.

**In stage 2b**, from `git diff 11a3590 -U0` on the test files. Each change follows from an objection above:
- `cw-coverage.test.ts`: the offline counts 3 / 27 / 18 became 3 / 25 / 20 (the short Trailblazer page, objection 3). "can gain 100% of Aha" became partly played (`reader-input`), with the Skill bonus NOT PLAYED. The Trailblazer reason now says that the position has no source of Certified Banger.
- `cw-elation-characters.test.ts`:
  - the same `reader-input` label;
  - the Off-Field Ultimate test for Trailblazer (Elation) also checks the 10 per attack and the 30 per Skill, and adds Evanescia's conversion at 100 and 150 (objection 8).
- `cw-fight-team-effects.test.ts`:
  - the kit-approximation count 144 became 188 at the import and 187 after the claims task (Kafka's second DoT sentence, minus the replaced 5 Energy grants);
  - Pit King's "instead" sentence went from NOT PLAYED to partly played team-effect, with its fight checked;
  - Kafka's Follow-Up reason now names its DoT approximation.
- `cw-fight-sentences.test.ts`: Mortenax Blade's equipment state and Rappa's third-hit Break DMG remain NOT PLAYED in their reasons. Each sentence's separate approximation (squad DMG, faster break) is now checked by its amount.
- `currencywars-run.test.ts`: the note counter matched "simulated". It now matches the new wording (objection 7).
- `tests/e2e/app.spec.ts`: requires "read in full by the run parser", and no "fully simulated".

No assertion was loosened to make a test pass. The two failing tests of the import were fixed in the control, as shown under objection 5.

### Golden records: a reason for every changed scenario

- `golden-fights.json`, `golden-stage2.json` and `clear-rates-stage1.json`: `git diff 90c21d8` is empty, so stage 2b re-recorded nothing. Their changes within stage 2 are explained in the tasks that made them (Task 1, Task 3, Task 4, Task 5 and Task 7, each under "Working records").
- `clear-rates-stage2-final.json`: new in Task B, written once by `11a3590` and unchanged since.
- `scenarios-stage2.ts`: pages for the audit only (`KIT_PAGES`, `TABLE_PAGES`). No wiki sentence is copied.
  - In `KIT_PAGES` every name and number is invented.
  - In `TABLE_PAGES` the wording is invented: the row name "Gleam", the sentence forms, the 20% chance to deal 99%,
    the 50% chance, the HP-below-50% condition and the 99%/99%/99%/99% amounts.
  - The pages are keyed to Pearl, a name the built-in Elation table knows. Their 20%/25%/36%/56% is that table's
    own value: Pearl's `bangerHit` in `ELATION_KITS` (`elation.ts`), copied from her 4.7 page. The test needs the
    table's real number, so that only the one invented difference decides the claim.
- All comparisons run without `CW_GOLDEN_UPDATE`, and all are equal.

### What did not change

- `baseline-2.0.1.json`: the same blob (`a6a9171f2dbc274290fe3a7be3a083d8aa1d04a6`) at `2a8a40e`, at `90c21d8`, at HEAD and in the work tree.
- `saved-runs-2.0.1/` (`prep.json`, `result-with-report.json`, `unusable.json`): `git diff 2a8a40e` is empty. `cw-saved-run.test.tsx` passes.
- `package.json` and `package-lock.json`: `git diff 2a8a40e` is empty. The version is 2.0.1, and no dependency was added.
- **Coefficients.** Stage 2b changed no constant. Its fixes are in readers, labels and run rules:
  - `moves.ts`, `kits.ts`, `coverage.ts`, `elation.ts` and `run.ts`;
  - `docgen.ts` only gained a line.

  The two ASSUMED values that now reach a fight (+2% Strength per node, +3% DMG per gem) were already in the code and documented as played.
- **Determinism.** No `Math.random` and no clock were added to the simulation. Every audit replays from fixed seeds or draws, and the 370-plan report was identical three times.

### The coverage and provenance handoffs, reconciled

- **Starting counts.** 7 / 361 / 691 / 113 on 1,172 sentences and 2 / 13 / 33 / 0 offline: reproduced on the stage 2b snapshot (above).
- **The three base stats** are in the record apart from the sentence totals, each NOT PLAYED with its own provenance. Shields and healing still use the ASSUMED 18% and 12% of the recipient's Max HP.
- **Energy.** Half the cost to start, 30 per action and 10 per hit taken are ASSUMED, with their stated lack of a source, and printed by the generator.
- **Download diagnostics.** Schema 6 with optional page history; schema 5 packs still play.
- **Snapshot paths.** The two fetches named by earlier notes (`3f1817c6…`, `827217c1…`) are gone. Stage 2b used `a3f088c3…` throughout.

### Verification

On the final code, in this task:
- `tsc --noEmit`: clean. `eslint src`: no warnings.
- **All tests, offline** (the coordinator's command, after typecheck and lint): 51 files, 1,065 passed and 61 skipped. Every skip needs the snapshot or a recording flag.
- **All tests with `CW_PACK` on the snapshot and `CW_DOCS_CHECK=1`**: 51 files, 1,140 passed and 4 skipped, exit code 0. The 4 skips:
  - the snapshot-only standing-rule test, in each of the two fixture groups;
  - the optional claims print-out;
  - the one-time countdown recorder.
- **What had to change for the snapshot run to pass.** Three things, none of them an assertion:
  - *Timeouts in the first runs.* Six snapshot-only tests ran past the 5-second default while all 51 files ran in parallel:
    - `cw-coverage.test.ts` "plays each snapshot turn claim …";
    - `cw-fight-sentences.test.ts` "the seven pages …";
    - three in `cw-fight-team-effects.test.ts`;
    - `cw-docs.test.ts`, which now generates twice.

    Three more were close to the limit: `cw-fight-sentences.test.ts` "third review …" and two snapshot tests of `cw-fight-summons.test.ts`. Alone, each of the nine passes in 2 to 5 seconds. All nine now have a 60-second timeout.
  - *The 370-plan investment test never let the run exit 0.* It ran for about 190 seconds without yielding, so Vitest's worker could not answer the runner, and the run ended with `Timeout calling "onTaskUpdate"`. This happened even with all 42 tests passing, and also with the file run alone. The test now yields once per plan. Its order and its report are unchanged. Alone it gives 42 passed and exit 0.
- **Golden comparisons** without `CW_GOLDEN_UPDATE`: `cw-golden.test.ts`, `cw-golden-stage2.test.ts` and `cw-stage2-measurements.test.ts` pass in both runs.
- **Browser.**
  - `next build` compiles and generates all 31 pages. It then fails at its last step, the standalone copy (`EPERM` on symlinks), as in the earlier tasks.
  - The build was served by `next start` on port 3100 with `ASTRAL_LOCAL_ONLY=1`. The repository's desktop and mobile projects ran in the installed Microsoft Edge, through a temporary configuration in the git-ignored `.cw-data/`: **13 of 13 desktop and 2 of 2 mobile tests passed**, the Currency Wars ones among them, with the new wording.
  - The server was stopped. Nothing was downloaded.

### Not run, and not checked

- **The first two snapshots.** No byte comparison was made with them. Equality rests on `bd46866` reproducing the starting record on the stage 2b file.
- **Starting investment counts on the stage 2b file.** They were not measured again.
- **The mutations of objection 4 and the put-back runs of objections 1, 5, 6 and 7** ran in memory in their tasks and are not in the repository. Their outcomes are recorded above.
- **`local-ai.spec.ts`** (WebGPU flags; not Currency Wars).
- **The app in a browser by eye.**
- **Roster-wide checks on a pack other than the stage 2b snapshot**, and anything that would need a new download.
