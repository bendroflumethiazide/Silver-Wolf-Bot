# Currency Wars 3.0, stage 3: Ultimates, win odds, balance and the 3.0.0 release

This document records the work of stage 3 by Claude: measurements, Energy, the interface, tuning and the release.
The checks by Codex (the test split, odds, kit size and the independent check) are in
[CURRENCY_WARS_STAGE3_CHECKS.md](CURRENCY_WARS_STAGE3_CHECKS.md). The code the stage starts from is `4eb808d`.

## Starting measurements

### What is measured, and how

`scripts/cw-calibrate.ts` holds a scripted player and the sums over its runs. `src/lib/__tests__/cw-calibration.test.ts`
tests the player offline. Behind environment variables it also plays cohorts on a local snapshot, a step that is never
part of a normal test run.

The player starts from the test fixtures' buying policy (`prepare` in `fixtures/cw/packs.ts`). That fixture stays as
it is, because the cohorts pinned by earlier stages use it. Codex's review of the first version found five ways in
which it was a poor stand-in for a player, and the calibration player corrects them:

- the starting Disassembly Wrench, first in the bag, was refused and stopped all equipment;
- an ore that paid only equipment was thrown away;
- a refused Experience purchase (Struggle Protocol at 6 HP) looped forever;
- the 4-gold reserve was checked against one copy's price, not a 2-star offer's;
- a choice or a Plot Armor selection opened while preparing was still pending at the fight.

The player:

- **In preparation**, first takes the first option of any pending choice: Good Fortune Token, Exclusive Endorsement
  or Aha's template. A fight starts only from preparation with nothing pending. If preparing opens a choice or a
  selection, that is resolved and the board prepared again.
- **Prepares** (`prepareWith`). Every step counts only if the game accepted it, which shows as the run's tick moving.
  The player:
  - buys Experience while below level 8 and holding at least the Experience cost + 6 gold. It stops at the first
    refusal, and passes the pack, so Promotion Quota works;
  - buys every Store offer that leaves at least 4 gold at its full price. A 2-star offer costs 3 copies;
  - opens every Crystal Ore that opens;
  - moves bench characters to a free slot of their wiki position;
  - hands out each bag item to the first deployed character, On-Field first, who takes it:
    - equipment is worn;
    - a Good Fortune Token, a Privilege Card or an Imagenae Plot Armor is used;
    - a weapon box opens on its first option;
    - wrenches, the Smelting Furnace, projectors, garden items and timers are kept, not used.
- **Takes the first option** of every other choice: Environment, Tea Break, Plot Armor, Strategy and Supply. It plays
  every Encounter easy.
- **Has three policies:**
  - **arranged**: the above, with `autoArrange` before the equipment is handed out and again after;
  - **unarranged**: the above, without `autoArrange`;
  - **passive**: buys nothing. It is kept apart from "unarranged" and is not in the tables below.

What is counted:

- **Ultimates per fight**: casts by a character, taken from `report.combat.ultimates`. A 2.0.1 report has no `combat`,
  so there the Ultimate events that have an actor are counted. Ultimate Instant is never counted.
- **Countdown left**: what the fight's clock leaves, with penalties. For 2.0.1 it is the limit − the end − the fight's
  `penalty` total, which also holds Caught in Recollection's opening charge.
- **Reward fights** have no countdown, so they are left out of every per-fight average below.
- **Per-plane figures** count only the runs that reached that plane, so read them with their fight counts. Those are in
  the committed summary.

The offline tests check:

- The player replays the same run from the same pack, seed, rank and policy.
- "passive" is, state for state, the fixtures' `autoplay(seed, …, false)` on `PACK`.
- "arranged" fights exactly the board `autoArrange` made; "unarranged" never calls it.
- In whole runs on two rosters (`STAGE2_PACK` and the 4.7 pack `P47`), both policies, every fight starts from
  preparation with nothing pending, and every run finishes.
- One regression for each of the five defects above. Each sets the fixtures' `prepare` beside the calibration player
  where that shows the defect.
  - Each regression was checked by putting its defect back into the player: every time, it failed.
  - The Struggle Protocol test also checks that the player stops at 6 HP.
- Both ways of counting agree on real fights.
- Penalties come off the countdown left.
- A run whose fight cannot start stops there and counts as a run, not as a completed one.
- The 95% Wilson intervals are correct.
- A stopped batch resumes without playing a run twice.
- Results files of one snapshot merge run by run, and two files that disagree on a run are refused.

### Commands

The commands run from the repository root in Git Bash, like the coordinator's test command. The snapshot is never
copied into the repository: the results live in `.cw-data/`, which git ignores. Only the derived summary
`src/lib/__tests__/fixtures/cw/calibration-stage3-before.json` is committed.

```sh
V='node --import data:text/javascript,globalThis.__dirname=process.cwd() node_modules/vitest/vitest.mjs run --configLoader runner src/lib/__tests__/cw-calibration.test.ts'
# 2.0.1's code, from its tag (0a6eecc), once:
mkdir -p .cw-data/v201 && git archive v2.0.1 src/lib | tar -x -C .cw-data/v201
# Today's code and 2.0.1's on the same roster (CW_CALIBRATE=<snapshot.json>, or STAGE2_PACK for the offline roster):
CW_CALIBRATE=STAGE2_PACK CW_CALIBRATE_OUT=.cw-data/cal2-a.json $V -t local
CW_CALIBRATE=STAGE2_PACK CW_CAL_CODE=.cw-data/v201/src/lib/currencywars CW_CAL_LABEL=v2.0.1 CW_CALIBRATE_OUT=.cw-data/cal2-a.json $V -t local
# Filters: CW_CAL_RANKS=A0-1,A2-1  CW_CAL_SEEDS=s0-s99 (also tune0-tune99, v0-v99)  CW_CAL_POLICIES=arranged,unarranged,passive
# The committed summary from one or more results files (runs of one snapshot are merged; a disagreement is an error):
CW_CAL_SUMMARY=src/lib/__tests__/fixtures/cw/calibration-stage3-before.json CW_CAL_INPUTS=.cw-data/cal2-a.json,.cw-data/cal2-b.json CW_CAL_ABOUT="…" $V -t summary
```

On `STAGE2_PACK`, at the default five ranks, both policies and seeds s0–s99, a run takes 0.07–0.08 s on today's code
and 0.04 s on 2.0.1's. 1,000 runs take 75–78 s and 42–43 s.

The whole table was played twice, into `cal2-a.json` and `cal2-b.json`. The 2,000 runs were identical one for one,
and so were the two tables. The committed summary merges both files, which would have failed on any difference.

**Limits:**

- One long batch printed Vitest's "Timeout calling onTaskUpdate". The batch is one long synchronous test. Its results
  had been saved and were complete, and the command exited 0.
- No run was left incomplete, and the player took no pending choice on this roster: none arises in these runs.
  The choice and selection paths are covered by the offline regressions.
- The numbers of the first version, before Codex's review, are superseded. That player under-equipped every squad,
  and fixing it raised every clear rate. For example, 2.0.1 unarranged at A0-1 went from 34% to 50%.

### The snapshot

No snapshot was in this worktree or any other on this computer. The one memory names
(`261223-a97ada/claude/.cw-data/…`, sha256 `a3f088c3…`) is gone.

- The first acquisition request (`act_888eb42cb6`, the existing "acquire dated CW snapshot" test with
  `CW_ACQUIRE=approved`) expired unanswered.
- It was asked once more as `act_72d47be8a7`. That request was **still waiting for the human when this section was
  written**.

So every number in this "Starting measurements" section is on `STAGE2_PACK`, the offline roster that has ability
pages. It is kept as the record of what was measured then, with that limit.

**Stage 3b correction.** The stage 3 brief's real-roster table, its Ultimates and its original target were
measured by a player that stopped handing out equipment at the starting wrench. They are wrong and are no longer
repeated here. The approved snapshot (sha256 `a3f088c3…d141af`, 60 characters) became available in stage 3b; the
real-roster figures are measured with this script and recorded in the stage 3b sections below
(`calibration-stage3-final.json`).

### Results on STAGE2_PACK (seeds s0–s99, 100 runs per cell, 95% Wilson intervals)

| Rank | Now, arranged | 2.0.1, arranged | Now, unarranged | 2.0.1, unarranged |
| --- | --- | --- | --- | --- |
| A0-1 | 99% (95–100) | 85% (77–91) | 97% (92–99) | 50% (40–60) |
| A2-1 | 99% (95–100) | 67% (57–75) | 91% (84–95) | 38% (29–48) |
| A4-1 | 88% (80–93) | 47% (38–57) | 75% (66–82) | 26% (18–35) |
| A6-1 | 64% (54–73) | 26% (18–35) | 57% (47–66) | 15% (9–23) |
| A8-1 | 35% (26–45) | 8% (4–15) | 31% (23–41) | 2% (1–7) |

Every run completed: 100 of 100 in every cell.

#### Ultimates per fight, arranged (Reward fights left out)

| Rank | Now: Combat / Strategy / Encounter / Boss | 2.0.1: Combat / Strategy / Encounter / Boss |
| --- | --- | --- |
| A0-1 | 0 / 0 / – / 0 | 0.42 / 0.35 / – / 1.15 |
| A2-1 | 0 / 0 / 0 / 0 | 0.58 / 0.53 / 0.53 / 1.15 |
| A4-1 | 0.002 / 0.003 / 0.003 / 0 | 0.62 / 0.56 / 0.55 / 1.06 |
| A6-1 | 0.005 / 0.007 / 0.004 / 0 | 0.66 / 0.62 / 0.66 / 1.10 |
| A8-1 | 0.008 / 0.008 / 0.009 / 0.005 | 0.68 / 0.72 / 0.78 / 1.11 |

Averaged over all non-Reward fights:

| Policy | Now | 2.0.1 |
| --- | --- | --- |
| Arranged | 0 to 0.007 | 0.55 to 0.78 |
| Unarranged | 0 to 0.006 | 0.51 to 0.69 |

A0-1 has no Encounter column because the player meets no Encounter there.

#### Countdown left at the end, arranged (average Action Value left / average countdown)

| Rank | Now: Combat | Now: Boss | 2.0.1: Combat | 2.0.1: Boss |
| --- | --- | --- | --- | --- |
| A0-1 | 18.8 / 125 | 61.9 / 160 | 20.3 / 251 | 29.2 / 321 |
| A4-1 | 12.7 / 125 | 54.5 / 160 | 11.8 / 251 | 16.8 / 323 |
| A8-1 | 7.8 / 127 | 45.8 / 163 | 6.8 / 261 | 12.0 / 332 |

2.0.1's countdowns are about twice today's. This is the doubled clock that stage 2 corrected (defect 10).

#### Boss versus Combat, win rate per fight by plane, arranged

| Rank | Now: P1 Combat / Boss | P2 | P3 | 2.0.1: P1 Combat / Boss | P2 | P3 |
| --- | --- | --- | --- | --- | --- | --- |
| A0-1 | 83% / 98% | 91% / 100% | 98% / 100% | 96% / 92% | 63% / 88% | 75% / 47% |
| A4-1 | 62% / 94% | 67% / 98% | 79% / 94% | 74% / 69% | 38% / 43% | 50% / 32% |
| A8-1 | 39% / 77% | 39% / 92% | 56% / 84% | 40% / 39% | 24% / 33% | 33% / 13% |

The committed summary has the fight counts and the other ranks. Few runs reach Plane 3 at A8-1: 38 Boss fights
today, 16 in 2.0.1.

### What these show

- **Ultimates have almost vanished.** On this roster: below 0.01 per fight at any rank and node kind today, against
  0.35 to 1.15 in 2.0.1. (The real roster showed the same fall in stage 3b's corrected measurement: 0.90 → 0.07 per
  fight at A0-1, 2.40 → 0.28 at A6-1.)
  - Today's few casts rise with the rank.
  - I have not traced which Energy source gives them.
- **Boss nodes are easier than the Combat nodes before them.** This is reproduced. Today every plane's Boss win rate
  is above its Combat rate at every rank (P2 at A8-1: 92% against 39%).
  - A Boss fight today ends with 46–62 of its 160 Action Value left, against 8–19 of 125 for Combat.
  - In 2.0.1 the picture was mixed, and Boss fights did not stand out the same way:
    - Plane 1's Boss was won a little less often than its Combat nodes, by 1–13 points (92% against 96% at A0-1, 55%
      against 68% at A6-1, 39% against 40% at A8-1);
    - Plane 2's Boss was easier than its Combat nodes at every rank but A6-1, by 5–25 points (A0-1 88% against 63%,
      A4-1 43% against 38%; A6-1 29% against 30%);
    - Plane 3's Boss was harder, by 15–28 points, among the runs that got there.
    - Its Boss fights ended with 12–29 of about 320–330 Action Value left, against 7–20 of about 250–260 for Combat:
      a similar share of the clock.
  - **Survivor bias:** the per-plane rates are for the runs that got there, so later planes have fewer, stronger
    boards. Plane 1 has no such bias: all 100 runs fight its Boss.
    - There, today's Boss is easier than Combat by 15 to 38 points at every rank.
    - In 2.0.1 it was 1 to 13 points harder.
- **Clear rates on this roster are not comparable with the real roster's.** `STAGE2_PACK` is a test roster with
  pages, not the real one: 23 characters, each with a fixture page written for stage 2's reader. 2.0.1's reader never
  saw those pages.
  - On it, today's code clears far more than 2.0.1's: 99% against 85% at A0-1, 35% against 8% at A8-1.
  - I have not measured why. A likely reason, not verified, is that stage 2's reader reads much more of these pages
    than 2.0.1's did.
  - Its difficulty table also has only A0 rows (`cw-stage3-balance.test.ts`), so enemy HP does not grow with the rank
    on it. This roster must not be used to tune toward the 2.0.1 column. The real-roster figures are in the stage 3b
    sections below.
- **Margin of error.** 100 runs give a 95% interval about ±10 points wide at 50%, and about ±4 near 95% (see the
  intervals above). That is wider than the ±5-point target. The tuning set (tune0–tune99) and the report set (s0–s99)
  are separate, so noise fitted on one shows on the other.
- **The target is the human's judgement, not data from the game:** with `autoArrange` on the real wiki snapshot,
  clear rates within about 5 points of 2.0.1 at A0-1 to A6-1, and A8-1 below 5% within its margin of error. Nothing
  here was checked against real Currency Wars fights.

### Questions for the human, and the answers

Two questions were asked through `propose_action` in stage 3 (`act_cd631eaf09`, `act_2d838d859d`, then together as
`act_7f9689a0a9`): Ultimates and countdown left in real Plane 1 and Plane 2 Combat nodes, and whether the Express cap
(`EXPRESS_ASSUMED.expressCap` 1.5) should limit Forward IV. They expired unanswered during stage 3.

The human answered in the stage 3b brief (2026-12-23): no numbers from real fights are available, and the Energy values
and the Express cap stay as they are. Both stay labelled ASSUMED.

## Page timings, before

### What is timed

The page has two heavy calls on its own thread (`RunSim.tsx`):

- On every change of the board in preparation it computes `teamPower`, then the win chance:
  `fightOdds(run, pack, ODDS_RUNS = 40, tp)`.
- "Ask the advisor" calls `advise(run, pack)`, which replays the fight 24 times for every option it considers.

`src/lib/__tests__/cw-stage3-timing.test.ts` times exactly these calls. The odds time includes `teamPower`, as the page
computes both on the same change. Timing is used only in the test, never in the simulation.

The board is `timingBoard()`, the same every time:

- on `STAGE2_PACK`;
- the first four characters by name that can stand On-Field, and the first six of the rest that can stand Off-Field;
- all 2-star;
- each wears one basic item, and the On-Field four also wear an advanced one;
- two basic items in the bag;
- level 10, 20 gold.

Two boards are timed:

- the usual one: A0-1, the first Combat node of Plane 2;
- a harder node: A8-1, the Plane 3 Boss.

Each call is timed two ways:

- **cold**: the kit-size cache emptied (`resetKitSizeCache`) and a fresh copy of the pack, so the caches keyed by the
  pack's objects (moves, kits, Elation pages) start empty too;
- **warm**: the same call again on the same board and pack.

The always-on part of the test checks that the board is reproducible, has 4 + 6 equipped characters at the right
node, and that cold and warm give the same odds and advice. The timing itself runs only with `CW_TIMING=1`:

```sh
CW_TIMING=1 CW_TIMING_REPEATS=7 CW_TIMING_OUT=.cw-data/timing-before.json node --import data:text/javascript,globalThis.__dirname=process.cwd() node_modules/vitest/vitest.mjs run --configLoader runner src/lib/__tests__/cw-stage3-timing.test.ts
```

### Results on the code at `4eb808d`

`git diff 4eb808d -- src/lib/currencywars src/components src/app` was empty when these ran. Node v26.13.1 under
Vitest, on this computer. 7 repeats per cell, run twice; the cells give the median / the maximum in milliseconds.

| Board | Call | First pass | Second pass |
| --- | --- | --- | --- |
| A0-1, Plane 2, Combat | odds, cold | 20.0 / 28.8 | 40.5 / 106.6 |
| A0-1, Plane 2, Combat | odds, warm | 9.0 / 11.2 | 15.3 / 28.9 |
| A0-1, Plane 2, Combat | advisor, cold | 96.3 / 111.5 | 184.8 / 276.4 |
| A0-1, Plane 2, Combat | advisor, warm | 77.8 / 87.0 | 135.2 / 263.6 |
| A8-1, Plane 3, Boss | odds, cold | 20.2 / 31.0 | 26.6 / 42.8 |
| A8-1, Plane 3, Boss | odds, warm | 11.1 / 16.3 | 15.6 / 22.3 |
| A8-1, Plane 3, Boss | advisor, cold | 102.1 / 117.5 | 141.9 / 161.4 |
| A8-1, Plane 3, Boss | advisor, warm | 88.4 / 99.9 | 121.7 / 142.9 |

**What this shows:**

- **The win chance** blocks the page for about 10–40 ms at the median on every board change. The longest single call
  was 107 ms.
- **The advisor** blocks for about 80–185 ms per click. The longest was 276 ms.
- **Cold is slower than warm**, but by less than twice.
- **The second pass was 1.3 to 2 times slower than the first.** Nothing in the code or the board differed between
  them, and the answers were identical. My partner was working on the same computer at the time, so read the
  spread as this machine's noise.

**Limits:**

- These are Node times in a test runner, not browser times on the page. A phone is likely slower. That is not measured.
- Both fights are won on every trial and end early: at about 92 and 98 Action Value. A board that fights to the end
  of its countdown makes longer fights. These boards do not give an upper bound for such fights.
- The advisor listed no option on either board, because none gains more than 0.4. It still replays the fight for
  every option it considers, which is what is timed.
- `STAGE2_PACK`, not the real 60-character roster: no snapshot was available (see "The snapshot" above).

Whether a worker is needed is decided in the 'page' task. It runs the same harness on its code for the 'after'
numbers.

## Energy: Ultimates on the corrected countdowns (defect 1)

### The paths, rechecked

`fight/energy.ts` `GENERIC_ENERGY` holds the generic fallbacks. Each is ASSUMED, and its source and arithmetic stand
beside it. `engine.ts` reads them in four places, and every one of them was left as it was:

- **The start:** at fight assembly, the cost × `start`, plus the character's own Energy (equipment, rules).
- **Per own action:** after the move. A stated gain per attack, or per action, an explicit zero included, replaces
  the generic gain. It is never added to it.
- **Per incoming hit:** `perHitTaken` for each enemy hit.
- **Before an action:** the Ultimate check, at the start of an own turn.

The cap (`energyRoom`: 400, or the cost when that is more), the listed costs, the stated values and the cast order are
unchanged. No enemy was tuned.

### The inputs (STAGE2_PACK, s0–s99, five ranks, arranged, on the values of stage 2)

Measured with `cw-stage3-energy.test.ts` on the calibration player's real fights, played by the code this task started
from (`e4cefc2`):

```sh
CW_ENERGY_INPUTS=.cw-data/energy-inputs-start.json CW_ENERGY_CODE=.cw-data/head/src/lib/currencywars node --import data:text/javascript,globalThis.__dirname=process.cwd() node_modules/vitest/vitest.mjs run --configLoader runner src/lib/__tests__/cw-stage3-energy.test.ts -t "records costs"
```

Of 45,759 fighter-fights, 9,186 belong to a holder of an Ultimate.

The counts are of what gives Energy (`actionTimes` and `energyHitTimes`; two offline tests check them against the
engine's casts):

- an **action** is an own turn on which the character acts. A Frozen turn is recorded as a turn but gives no action
  and no Energy. There was one Frozen turn in these fights.
- an **incoming hit** is an enemy attack that reaches the character (effect `<enemy>:enemy`). A Burn tick (Magma
  Bombardment) or a Self-Defense strike back is enemy damage that gives no Energy. Holders took 159 of those, and all
  fighters 285, beside 9,430 attacks.

The first version of this section counted every turn and every enemy damage event. It said 0.49–1.21 hits per fight;
the action means did not change at two decimals.

- **Costs:** every listed cost is 100. That is the fixture's default for a page with an Ultimate (Topaz & Numby and
  Feixiao On-Field; Cipher, Hysilens and the Trailblazer (Elation) Off-Field). The offline roster has no spread of
  costs to take a median from.
- **Actions per fight:** a holder acts less than once per fight on the corrected countdowns.

  | Node | 100 AV | 125 AV | 150 AV | 180 AV |
  | --- | --- | --- | --- | --- |
  | Combat | 0.84 | 0.93 | 0.94 | – |
  | Strategy | 0.81 | 0.89 | 0.97 | – |
  | Encounter | 0.82 | 0.89 | 0.92 | – |
  | Boss | – | – | 0.82 | 0.89 |

  The column is the countdown that is left after affixes. Of the 9,186 holder fights, 1,158 had no action, 8,006 had
  one and 22 had two (20 of them at Boss nodes).
- **Hits and length:** 0.48–1.19 Energy-granting hits per fight, on average by node kind and countdown. Fights end
  at 98.6–126.8 AV on average.

At SPD 100 a character's first turn is at 100 AV, and the Ultimate is checked before the move. So in the usual case
the gain of the first action cannot lead to a cast in the same fight: only 22 of 9,186 holder fights had a second
action. The start and the hits taken before the first turn are what decide a first Ultimate. On the stage 2 values
that was 50 + 10 per hit, against a cost of 100.

### The values

No observation of real fights arrived. The question was asked twice (`act_7f9689a0a9` and earlier) and expired both
times; in stage 3b the human confirmed that none is available and that these values stay. So the values map 2.0.1's Energy onto the halved clock: the same share of the fight gives the same Energy.
Each is the smallest change that does this. None was fitted to a target.

| Value | Stage 2 | Stage 3 | Arithmetic |
| --- | --- | --- | --- |
| `start` | 0.5 | 0.8 | 0.5 + 30/100. On 2.0.1's doubled clock the second turn followed one action's 30; on the halved clock that turn is the first. 100 is every listed cost on the offline roster. Kept on the real roster too: the human decided in stage 3b that the Energy values stay. |
| `perAction` | 30 | 60 | 30 × 2. The countdown was halved and SPD was not, so one action is twice the share of the fight it was. |
| `perHitTaken` | 10 | 20 | 10 × 2. Half as many incoming hits per fight. |

`FightIn.genericEnergy` is a new optional input. When it is absent the fight uses `GENERIC_ENERGY`, and no fight that
the run, the odds, the advisor or the kit sizing assembles sets it. A hand-written test fight that was worked out with
another set states that set, so the test keeps checking what it was written for.

### Results (STAGE2_PACK, s0–s99, 100 runs per cell, 95% Wilson intervals)

`calibration-stage3-energy.json` holds three versions of the code:

- `stage3-start`: the code this task started from, `e4cefc2`;
- `stage3-energy`: the same code with the values above;
- `v2.0.1`: 2.0.1's runs from `calibration-stage3-before.json`.

`stage3-start` and `stage3-energy` were each played twice. The two files of each were byte-identical, and the summary
merges them. Every run completed: 100 of 100 in every cell.

`stage3-start` gives the same table as the "now" column of `calibration-stage3-before.json` (`4eb808d`).

```sh
mkdir -p .cw-data/head && git archive e4cefc2 src/lib | tar -x -C .cw-data/head
CW_CALIBRATE=STAGE2_PACK CW_CAL_CODE=.cw-data/head/src/lib/currencywars CW_CAL_LABEL=stage3-start CW_CALIBRATE_OUT=.cw-data/cal3s-a.json $V -t local
CW_CALIBRATE=STAGE2_PACK CW_CAL_LABEL=stage3-energy CW_CALIBRATE_OUT=.cw-data/cal3e-a.json $V -t local
# (and again into cal3s-b / cal3e-b); cal2-v201.json is cal2-a.json with only its v2.0.1| runs
CW_CAL_SUMMARY=src/lib/__tests__/fixtures/cw/calibration-stage3-energy.json CW_CAL_INPUTS=.cw-data/cal3s-a.json,.cw-data/cal3s-b.json,.cw-data/cal3e-a.json,.cw-data/cal3e-b.json,.cw-data/cal2-v201.json CW_CAL_ABOUT="…" $V -t summary
```

#### Ultimates per fight (Combat / Strategy / Encounter / Boss; all non-Reward fights in brackets)

| Rank | Start, arranged | Energy, arranged | 2.0.1, arranged |
| --- | --- | --- | --- |
| A0-1 | 0 / 0 / – / 0 (0) | 0.15 / 0.24 / – / 0.37 (0.21) | 0.42 / 0.35 / – / 1.15 (0.55) |
| A2-1 | 0 / 0 / 0 / 0 (0) | 0.40 / 0.45 / 0.44 / 0.50 (0.44) | 0.58 / 0.53 / 0.53 / 1.15 (0.67) |
| A4-1 | 0 / 0 / 0 / 0 (0) | 0.42 / 0.47 / 0.49 / 0.51 (0.46) | 0.62 / 0.56 / 0.55 / 1.06 (0.67) |
| A6-1 | 0.01 / 0.01 / 0 / 0 (0) | 0.41 / 0.47 / 0.49 / 0.57 (0.47) | 0.66 / 0.62 / 0.66 / 1.10 (0.73) |
| A8-1 | 0.01 / 0.01 / 0.01 / 0 (0.01) | 0.52 / 0.58 / 0.63 / 0.65 (0.58) | 0.68 / 0.72 / 0.78 / 1.11 (0.78) |

| Rank | Start, unarranged | Energy, unarranged | 2.0.1, unarranged |
| --- | --- | --- | --- |
| A0-1 | 0 (0) | 0.14 / 0.18 / – / 0.33 (0.19) | 0.38 / 0.36 / – / 1.09 (0.51) |
| A2-1 | 0 (0) | 0.35 / 0.43 / 0.41 / 0.39 (0.39) | 0.53 / 0.49 / 0.51 / 1.07 (0.62) |
| A4-1 | 0 (0) | 0.34 / 0.42 / 0.44 / 0.43 (0.40) | 0.53 / 0.53 / 0.56 / 1.02 (0.63) |
| A6-1 | 0 (0) | 0.39 / 0.46 / 0.44 / 0.46 (0.43) | 0.58 / 0.61 / 0.64 / 1.00 (0.67) |
| A8-1 | 0.01 (0.01) | 0.46 / 0.49 / 0.52 / 0.50 (0.48) | 0.57 / 0.67 / 0.71 / 1.01 (0.69) |

#### Clear rates

| Rank | Start, arranged | Energy, arranged | 2.0.1, arranged | Start, unarranged | Energy, unarranged | 2.0.1, unarranged |
| --- | --- | --- | --- | --- | --- | --- |
| A0-1 | 99% (95–100) | 99% (95–100) | 85% (77–91) | 97% (92–99) | 94% (88–97) | 50% (40–60) |
| A2-1 | 99% (95–100) | 96% (90–98) | 67% (57–75) | 91% (84–95) | 86% (78–91) | 38% (29–48) |
| A4-1 | 88% (80–93) | 85% (77–91) | 47% (38–57) | 75% (66–82) | 70% (60–78) | 26% (18–35) |
| A6-1 | 64% (54–73) | 54% (44–63) | 26% (18–35) | 57% (47–66) | 46% (37–56) | 15% (9–23) |
| A8-1 | 35% (26–45) | 32% (24–42) | 8% (4–15) | 31% (23–41) | 29% (21–39) | 2% (1–7) |

#### Countdown left at the end, arranged (average AV left / average countdown)

| Rank | Start: Combat / Boss | Energy: Combat / Boss | 2.0.1: Combat / Boss |
| --- | --- | --- | --- |
| A0-1 | 18.8 / 125, 61.9 / 160 | 19.5 / 125, 58.2 / 160 | 20.3 / 251, 29.2 / 321 |
| A2-1 | 15.1 / 125, 56.8 / 160 | 15.4 / 125, 52.3 / 160 | 15.0 / 251, 22.6 / 322 |
| A4-1 | 12.7 / 125, 54.5 / 160 | 13.3 / 125, 51.4 / 160 | 11.8 / 251, 16.8 / 323 |
| A6-1 | 9.9 / 126, 49.4 / 162 | 10.3 / 126, 46.6 / 162 | 10.7 / 257, 14.0 / 326 |
| A8-1 | 7.8 / 127, 45.8 / 163 | 7.5 / 128, 41.4 / 164 | 6.8 / 261, 12.0 / 332 |

The committed summary has the unarranged policy, the Strategy and Encounter columns, and the per-plane rates.

#### What these show

- **The cast rate is restored in part.** Per non-Reward fight it rose from 0–0.01 to 0.19–0.58.
  - Arranged, that is 38% of 2.0.1's rate at A0-1 and 64–74% at A2–A8. Unarranged, it is 37% and 63–70%.
  - Boss fights recover least: 0.33–0.65 per fight against 2.0.1's 1.00–1.15. 2.0.1's Boss countdowns were about
    320 AV, with room for later turns; today's are about 160.
  - A0-1 recovers least of the ranks. Why was not measured.
- **Clear rates fell by 0–11 points** (A6-1 arranged: 64% → 54%). They did not rise, though there are more Ultimates.
  - The kit sizing (`profileFactor`) normalises a kit against a plain attacker in its reference fight. That fight now
    casts more, so an Ultimate holder's hit is made smaller. In the golden fights the holders' `hit` falls by up to a
    third: Welt at `main-strategy-p1`, 525.9 → 355.9.
  - Whether the reference fight now credits more Ultimates than the run's fights reach was not measured here.
  - That is a balance question for the tuning task. It is not tuned here: neither the kit sizing nor the enemies.
    (Stage 3b changed only `MODEL.kind.boss`; see "Tuning difficulty".)
- **The countdown left** moved by at most 0.7 AV on Combat. On Boss fights, arranged, 2.8–4.6 fewer AV are left at the
  end, penalties included, out of an average countdown that moved by 0.6 AV at most (A0-1: 61.9 → 58.2 of 160.0).
- **Boss versus Combat** is almost unchanged. Arranged, every plane's Boss is still won more often than its Combat
  nodes, except Plane 3 at A2-1 (87% against 88%).

### Tests and records, and why each changed

New, in `cw-stage3-energy.test.ts`. With 0.5 / 30 / 10 put back, 10 of its 13 offline tests fail, and so do the four
`cw-provenance` tests (14 in all). The three replay and `genericEnergy` tests pass on either set, by design.

- **The measurement's counts** (added after review): two hand fights check `actionTimes` and `energyHitTimes` against
  the engine. Energy worked out from those counts alone gives the casts the engine made.
  - A fight with falls under Cryogenic Hibernation has 6 turns but 2 actions, and 7 Energy-granting hits among 14
    enemy damage events. It casts at 600; counting every turn and every enemy hit would put the cast at 200.
  - A fight under Magma Bombardment and Self-Defense, with a stated zero per action, casts at 400. Counting the Burn
    ticks and the strikes back would put it at 300.
  - Both are worked out with the stage 3 start, so they fail on the stage 2 values too.

- **A STAGE2_PACK board** (Feixiao and Topaz & Numby, P1's first Combat node, A0-1): Topaz & Numby casts at 100. The
  run's fight is the one assembled again from the same tick, and on the stage 1 set the same fight casts nothing.
- **Exact boundaries**, one point either side:
  - the start, for costs of 100, 160 and 480;
  - the gain per action, at a cost of 480;
  - one and two incoming hits, at costs of 100 and 120;
  - the Ultimate before the action.
- **What a character states still wins:**
  - a stated gain per action of 10 casts on the third turn, not the second;
  - a stated zero gains nothing (only the start, equipment Energy and hits fill it);
  - a stated gain per attack is the only gain of the move.
- **Replay and the knob:** the same board, input and seed replay exactly, and so does a whole run. An absent
  `genericEnergy` is `GENERIC_ENERGY`.

Corrected, because they encoded the superseded values. Each keeps what it protects:

- **`cw-provenance`, Energy sources (4 tests):** values 0.8 / 60 / 20, with their arithmetic in the source.
  - The thresholds are recomputed: cost 120 at 23/24 (start) and 3/4 under one hit; cost 160 with a stated 20 at
    11/12 and 31/32; a stated zero at 31/32; the typical 120 at 200.
  - A cost of 400 was added. At 120 the start alone passes the cost after one action, so only 400 separates the gain
    per action (19/20).
- **`cw-run-combat`, "Energy fills as a character acts":** 3 Ultimates at 100, 200 and 250, worked out in the comment.
  The stage 2 values gave 1, at 150.
- **`cw-fight-kitsize`, "separates the last turn and first Ultimate":** the supplied pair 49.99 / 50.01 becomes
  19.99 / 20.01. It is the same boundary, moved with the start (80 of 100).

Hand-written fights whose subject is not the generic Energy now play the stage 1 set, `STAGE1_ENERGY`
(`fixtures/cw/energy.ts`) through `atStage1`. Their timings were worked out with it. This covers:

- the `play` helpers of `cw-fight-sentences`, `cw-fight-summons`, `cw-fight-timeline`, `cw-fight-team-effects`,
  `cw-fight-elation` and `cw-elation-characters`;
- the witness boards of `cw-coverage-claims` (`play`);
- every stage 2 case (`scenarios-stage2.ts` `fight`).

The run's own fight in the claims audit (`assembled`) still plays the generic Energy. Beside those:

- **`cw-elation-characters` defect 5:** `GENERIC_ENERGY.perAction.value === 30` becomes `STAGE1_ENERGY.perAction`,
  which is the set its `play` uses.
- **`cw-coverage-claims`:**
  - the audit's import list gains `./fixtures/cw/energy`, a fixture of written values;
  - one board is added where a claim may show: a slow owner (`{ spd: -0.75, limit: 800 }`), with three attacks of the
    squad between two of the owner's turns. Ledger's "up to 2 times per turn" was shown by the run's fight alone, and
    on the stage 3 values that fight no longer reaches it.
- **`scenarios.ts`, `main-affix-time-assassin`:** tick 6 becomes 7. At tick 6, Welt's Ultimate at 99 AV now defeats
  the Time Assassin before its first turn, and the board no longer shows what it is for. This is used by `cw-countdown`
  ("the run charges a fight that ran out once") and by two oracle refusals. Tick 7 is the next tick with both Assassins
  acting.
- **`cw-report-oracle`:**
  - "Evanescia On-Field, alone of Elation" moves to `main-combat-p1-elite`. At `main-strategy-p1`, Feixiao's Ultimate
    now ends the fight at 99.9, before Aha's first Instant at 100.
  - The stage 2 cohort gains s13 without buying. None of its four runs fields Cipher any more, and s13 is the first
    such run that does.
  - Its counts become 83 fights, 57 won and 26 lost. The same four runs alone have the same 72 fights, now 55 won
    and 17 lost (stage 2: 59 and 13).
  - The restated stage 1 values are kept, and their comments say which fights state them.

Re-recorded:

- **`golden-stage2.json`:** the 61 records gain `input.genericEnergy` (the stage 1 set) and nothing else. Every fight
  is byte-identical.
- **`golden-fights.json`:** every one of the 48 scenario records changed, and one of the 10 engine cases. The other 9
  engine cases and both whole runs are unchanged. There are three shared causes:
  - **The kit sizing.** The generic Energy reaches a fight's input in one place only: `profileFactor`
    (fight/assemble.ts:44), whose reference fights are played by `simulateFight`. Where a scenario's input changed, it
    changed only in the `hit` of some of its allies. The exception is `main-affix-time-assassin`, whose tick changed
    (below); `main-ftl-no-4star-page`'s input did not change at all.
    - Holders of an Ultimate keep 0.37–0.99 of their hit: Welt 0.65–0.70 (525.9 → 355.9 at 1 star), Serval 0.68,
      Kafka 0.97, and Feixiao 0.37–0.39 in some scenarios but 0.99 in others (2072.8 → 814.2 or → 2057.2).
    - Kits without one keep 0.96–1.00.
    - Why Feixiao's share depends on the scenario (its kit-size reference differs by node and board) was not traced.
  - **New Ultimates** in the fight itself, from the generic Energy.
  - **The shared generator.** A fight that draws differently also moves what `battle()` draws from the same generator
    after it (the ore rolls, run.ts:2665). The odds' trials (`report.chance`) are fights too.

  By scenario:
  - **Input only.** Only the allies' `hit` changed; fight, report and state after are byte-identical:
    `main-strategy-p1`, `main-boss-p3-rewards`, `main-revive35-falls`, `main-star-shifting`, `main-natural-3star`,
    `main-ftl-4star-page`, `main-summons-dot-quintet`, `main-overkill`, `elation-silver-wolf-mmr`,
    `elation-bond5-boss-early-win` and `express-forward4-spd`. Every attack of an ally whose `hit` changed is one of
    three kinds (checked event by event):
    - not dealt at all: the ally does not attack before the end;
    - a killing blow, whose recorded amount is the HP that was left (Welt's 375 at `main-strategy-p1`, Feixiao's three
      1817s at `main-overkill`);
    - Elation DMG, which the Elation tables size and not `hit` (Silver Wolf LV.999 and Aventurine • Waveflair at 53
      and 55).
  - **Smaller hits, no new Ultimate, the same result.** The amounts dealt, and with them `dealt`, `cleared` and the
    events, change; some fights also end a moment later or earlier (`main-boss-p1`, `main-boss-p3`):
    `main-combat-p1`, `main-combat-p1-elite`, `main-encounter-easy`, `main-encounter-hard`, `main-boss-p1`,
    `main-boss-p3`, `main-wrong-placement`, `main-store-stats`, `main-quintet-level2`, `main-twin-dragons`,
    `main-belobog-robot`, `main-adjacent-kit`, `main-affix-showdown-boss`, `main-affix-showdown-encounter`,
    `main-affix-brawl-combat`, `main-affix-jail`, `main-affix-lead-by-example`, `elation-pearl`, `elation-bond3-aha1`,
    `elation-bond5-aha2`, `elation-malevolent-smirk`, `express-warp`, `express-forward2-fuel-rail`,
    `express-forward2-early-win`, `express-whistle`, `express-whistle-only` and `express-forward2-boss`. The Elation
    ones also change `report.elation`: the Elation DMG follows the hits.
  - **`main-ore-on-kill`**, in that group as well: 3 ores become 2, though the kills (5, at the same moments), the end
    (98.9) and the Ultimates (none) did not change. Welt's smaller hit (1817 → 1730) no longer defeats e2 at 96, so
    a hit of Kafka's finishes it, and e3 also takes two hits instead of one. The fight has 8 hits instead of 6.
    - Each hit's amount draws a spread from the generator (engine.ts:688), and the ore rolls after the fight use the
      same generator (run.ts:2604 and 2665).
    - So the rolls fall on other draws: White and Blue instead of Blue, White and Blue.
  - **New Ultimates:**
    - `main-reward-p1`, 0 → 1;
    - `main-boss-p3-loss`, 0 → 1 (lost either way, cleared 10.2% → 10.6%);
    - `main-affix-brawl-boss`, 0 → 1 (won at 192 instead of 160.5 of 200; not traced further);
    - `main-lucky-items`, 0 → 1 (won at 95.7 instead of 98.9);
    - `main-affix-lost-luck`, 0 → 2;
    - `elation-sparkle-laughter`, 0 → 1;
    - `engine-boss-phases-instant`, 1 → 3: Ace (cost 120, SPD +30%) is the only holder, and the fight is now won at
      384.4 of 450, still in the last 100 AV and with its Ultimate Instant at 381.9.
  - **`elation-yao-guang`:** Feixiao (cost 100) starts at 80. The enemy hit at 95 brings him to 100, so he casts at
    his first turn (99).
    - The Ultimate and the hits after it at 99 defeat all three enemies of wave 1, and the first of wave 2 falls
      at 100: 4 kills instead of 2, and 90.7% cleared instead of 53.3%. The fight is still lost.
    - Squad HP lost on a loss is the base plus the base × the share not cleared (run.ts:2617): 15 → 11. So the state
      after has 89 HP instead of 85.
  - **`main-affix-time-assassin`:** its tick moved from 6 to 7 (see above), so the enemies' names and rolls are those
    of tick 7. Welt casts at 99 and Feixiao at 100, 2 enemies are defeated instead of 1 (35.6% cleared), and Squad HP
    lost is 10 instead of 11 (90 HP after). The Time Assassin still takes 7 AV and the Squad Life Assassin 2 Squad HP.
  - **The odds only:** `main-ftl-no-4star-page`'s fight, input and state after are unchanged, but its 40 odds trials
    are other fights, in some of which the squad now casts: the chance went from 2.5% to 35%. `report.chance` also
    moved, beside the fight, at `main-encounter-hard`, `main-quintet-level2`, `main-twin-dragons`,
    `main-adjacent-kit` and `express-whistle`.
  - "since 2.0.1" now lists `engine-boss-phases-instant` as moved: cleared, dealt, end, kills, ultimates and won.
- **`clear-rates-stage3.json`:** the PACK cohorts are unchanged (12 of 40 with buying, 0 without). The fight odds
  moved a little: their average win went from 0.605 to 0.607, and 28 of 48 boards are still above one half. The team
  lab's average win went from 0.594 to 0.573. In `golden-fights.json`, the report's chance at `main-ftl-no-4star-page`
  went from 2.5% to 35%.
- **`boards-stage3.json`:** the STAGE2_PACK cohort with buying clears 36 of 40 (37 before). Without buying it still
  clears none, with different nodes reached.
- The frozen files are untouched: `baseline-2.0.1.json`, the 2.0.1 saves and the stage 1 and stage 2 measurement
  files. Their tests pass. No PACK seed pin moved.

## The page: the estimates explained, and page timings after

### What the page now says

All of it is in `src/components/currencywars/RunSim.tsx`. Every number is read from the shared calculations in
`run.ts` (`enemyFactors`, `enemyStrengthOf`, `fightOdds`, `ODDS_TRIALS`) and `advisor.ts`; the page computes none
of its own.

- **The preparation strip** (always shown): "Strength X vs enemy Y · win chance ≈ Z% of 40 simulated fights".
  Below it, also in Simple Mode: "Simulator estimates. This simulator has not been checked against real Currency
  Wars fights.", and a collapsed "How these estimates work" with three points:
  - **the win chance** is the share of `ODDS_TRIALS` (40) simulated replays of this fight won (with the count, e.g.
    "1 of 40"). Each replay plays the fight turn by turn with different luck and rolls any Trotter chance on its own,
    because the real roll stays hidden until the battle. The fight report replays it again knowing whether Trotters
    came;
  - **the enemy**: what this simulator expects of a typical board at this node, scaled by the enemy difficulty level.
    Each stat boost says where it comes from (`boostOrigin` in enemies.ts, returned by `enemyFactors` as `origin`):
    - "on the wiki" only when the wiki has a row for this level and plane and the fight uses it unchanged;
    - "the wiki lists +657%; corrected by the simulator, ASSUMED" when `enemyBoost` replaced the row's value (its ATK
      typo rule, or a row that dips below the level before it: 4.7's A6-7 and A6-8 on Planes 2 and 3);
    - "between the wiki's levels L and H", "past the wiki's last level L, extended", "the wiki's first level" or "no
      wiki table in this data", each ASSUMED, when there is no row to show.

    The HP boost is followed by what the fight applies: "HP +66% on the wiki, +20% applied (ASSUMED)", because it is
    applied as (1 + boost)^`ENEMY_ASSUMED.hpExponent` (0.36). Enemy base ATK, SPD and the HP split are named as
    ASSUMED too;
  - the disclaimer again.
- **The enemy line** (hidden in Simple Mode, as before) shows the same three labelled boosts, and "in 40 simulated
  fights, each rolling any Trotter chance itself: Z% won, …% cleared on average, … knock-downs".
- **When nothing is simulated** the page says so instead of showing replay numbers:
  - with nobody deployed, `fightOdds` returns without playing a trial and `battle()` refuses to start. The strip says
    "no win chance: deploy at least one character", the explanation says there is no fight to simulate, and the enemy
    line gives no replay figures. Before the review fix it showed "0% of 40 simulated fights" and "100% cleared";
  - on a Reward node the strip says "Reward node: always cleared", and the explanation says that 100% is the node's
    rule, not an estimate. The disclaimer and the explanation are shown on Reward nodes too (before, they were not).
- **The fight report** keeps "Estimated strength · vs · estimated win chance" and adds one line. For a 3.0.0 report
  (`estimates: true`): the result is the one fight that was played; the win chance is the share of 40 simulated
  replays won, all with Trotters (or all without), as this fight had them (or had none). The enemy is "the same as
  on the preparation page", or "the preparation page's E × 0.6 for Trotters (ASSUMED)". A 2.0.1 report says
  "Estimate saved by an older version of this simulator, shown as it was saved." Both end with the disclaimer.
- **The advisor** names its own count: "The advisor's own 24 simulated replays, the same luck for every option, so
  its win chance can differ from the 40-fight one above." On the browser test's hard board the strip said 3% and
  the advisor 0%; on a 1-star Boss board 43% and 29%. Before, the page gave two different win chances with no word
  on why. `advisor.ts` now names the count `ADVISOR_TRIALS` (24, unchanged) and reports it as
  `AdviceReport.trials`, and the node it replays as `AdviceReport.node`. No advice changed. On a Reward node the
  advisor replays the next fight (`fightAhead`), so the panel says so instead: "This is a Reward node, so the advisor
  looks ahead to the next fight, the Strategy + Combat node P2-3: its own 24 simulated replays of that fight…". The
  panel's line ends with the disclaimer.
- **"How this simulator works"** says the same about the win chance and the HP exponent, and ends with the
  disclaimer.

The layout and styles are the page's own: the same text sizes and colours as the lines around them, and a plain
`<details>`.

### Tests

- **`src/lib/__tests__/cw-stage3-page.test.tsx`** (component, jsdom), on the A2-1 board of `cw-stage3-enemy.test.ts`
  (rule, Cracking Chip, GM HP, fauna):
  - **both HP values are shown**: "HP +66% on the wiki, +20% applied (ASSUMED)", from `enemyFactors`, in the enemy
    line and the explanation;
  - the strip's strength, enemy and chance, and the explanation's enemy, level and "N of 40", equal
    `teamPower`, `enemyStrengthOf` and `fightOdds`;
  - in Simple Mode the enemy line is gone, while the disclaimer, the HP pair and the explanation are there;
  - a corrected row (an invented A3-2 row below A3-1) is labelled with the wiki's own number and "corrected by the
    simulator, ASSUMED", never "on the wiki", and keeps its applied HP. In-between and extended levels, and a data
    pack without the table, are labelled ASSUMED;
  - with nobody deployed, no simulated fights are claimed;
  - on a Reward node followed by Supply and Strategy (the layout of `cw-stage3-odds.test.ts`), the strip says the
    node is always cleared and the disclaimer is there in Simple Mode. The advisor names the Strategy node it looks
    ahead to (`advise().node` 2) and does not compare itself with a 40-fight estimate;
  - the advisor's rendered win chance and count equal `advise()`'s;
  - **the page's enemy and the report agree** on seed `odds2` (no Trotters: equal) and `odds0` (Trotters: × 0.6). The
    report's chance equals `fightOdds(…, knownTrotter)`, and its line names the condition and the page's enemy;
  - **the disclaimer is present**: the exact sentence, on the strip and in the report;
  - **old 2.0.1 saves load or end cleanly**: the 2.0.1 preparation board opens unchanged, with the explained
    estimates of the shared calculation. The 2.0.1 report is shown as saved and says so. The unusable save is
    explained and ended, and a new run can start.
- **`tests/e2e/cw-estimates.spec.ts`** (Edge, against `next start -p 3100`). Its ten-unit boards are written into
  the page's own saved run (IndexedDB kv `cwRun`) and reloaded: four On-Field and six Off-Field fixture-wiki
  characters at level 10.
  - `hard`: 1-star, unequipped, A8-1 Plane 3 Combat P3-4, 3% win chance;
  - `strong`: 2-star, equipped, A0-1 Plane 2 Combat, 100%.

  The test runs on `hard`, on a 1366×860 window and on Pixel 7's screen and touch. It checks:
  - the labels, and that the explanation and the enemy line repeat the strip's numbers;
  - no horizontal overflow;
  - the Bonds panel beside the board on the desktop window, above it on the phone;
  - the advisor: its count label; "Do it", which applies the option (Undo is enabled) and shows fresh advice; Undo,
    which marks the advice stale; and "Ask again";
  - Simple Mode keeping the disclaimer and the explanation;
  - the battle report's line, with the page's enemy in it.
- **Results:** the whole end-to-end set ran with a temporary Edge config in `.cw-data/pw` (git-ignored, not
  committed). `next build` failed only at the standalone copy (EPERM, as before). 17 passed: `app.spec.ts` 13
  (including "Latest update: Currency Wars 3.0"), `cw-estimates.spec.ts` 2 and `mobile.spec.ts` 2. The timing test
  was skipped there and run on its own (below).

### Page timings, after

**Node harness.** The same harness, boards and command as "Page timings, before", with
`CW_TIMING_OUT=.cw-data/timing-after.json` and then `timing-after-2.json`. The code is `736e92c`, the 'odds' and
Energy tasks merged, plus this task, which changes no calculation. The 'kit' task runs at the same time and is not
in it. Node v26.13.1, 7 repeats, median / maximum in ms:

| Board | Call | Before, 1st | Before, 2nd | After, 1st | After, 2nd |
| --- | --- | --- | --- | --- | --- |
| A0-1, Plane 2, Combat | odds, cold | 20.0 / 28.8 | 40.5 / 106.6 | 19.0 / 25.2 | 29.2 / 31.9 |
| A0-1, Plane 2, Combat | odds, warm | 9.0 / 11.2 | 15.3 / 28.9 | 8.3 / 11.5 | 13.0 / 14.8 |
| A0-1, Plane 2, Combat | advisor, cold | 96.3 / 111.5 | 184.8 / 276.4 | 96.6 / 119.1 | 138.7 / 154.9 |
| A0-1, Plane 2, Combat | advisor, warm | 77.8 / 87.0 | 135.2 / 263.6 | 73.9 / 95.3 | 122.0 / 133.1 |
| A8-1, Plane 3, Boss | odds, cold | 20.2 / 31.0 | 26.6 / 42.8 | 17.9 / 29.3 | 19.1 / 56.7 |
| A8-1, Plane 3, Boss | odds, warm | 11.1 / 16.3 | 15.6 / 22.3 | 9.4 / 16.2 | 12.6 / 28.9 |
| A8-1, Plane 3, Boss | advisor, cold | 102.1 / 117.5 | 141.9 / 161.4 | 88.7 / 129.5 | 101.4 / 208.6 |
| A8-1, Plane 3, Boss | advisor, warm | 88.4 / 99.9 | 121.7 / 142.9 | 79.3 / 100.5 | 83.1 / 134.2 |

Both boards still win every trial, ending at 92.3 and 98.1 Action Value (98.0 before), and the advisor lists no
option. Before and after are the same within this machine's spread between passes. Neither the odds task nor the
Energy task made the page's calls slower.

**Browser: main-thread blocking apart from completion.** `cw-estimates.spec.ts`, "main-thread blocking", with
`CW_BROWSER_TIMING=1 CW_BROWSER_TIMING_REPEATS=5` and the JSON in `.cw-data/browser-timing.json`. Edge
159.0.4402.78, the production build. Two numbers per action:

- **completion**: from the click (or the reload) to the page showing the result, after the next frame;
- **blocking**: the longest Long Task in that window (PerformanceObserver "longtask", tasks over 50 ms; 0 = none
  over 50 ms). The total blocking time is in the JSON.

These run at CPU throttling 1× (this computer) and 4× (Chromium's emulation of a slower device, not a real phone).
5 repeats, median / maximum in ms:

| Board | Action | 1×: completion | 1×: longest task | 4×: completion | 4×: longest task |
| --- | --- | --- | --- | --- | --- |
| hard | reload to the win chance (cold, with page start-up) | 267 / 906 | 0 / 0 | 1290 / 1369 | 194 / 213 |
| hard | board change, win chance recomputed | 37 / 74 | 0 / 0 | 172 / 201 | 101 / 124 |
| hard | undo, win chance recomputed | 35 / 41 | 0 / 0 | 132 / 145 | 74 / 76 |
| hard | Ask the advisor | 115 / 118 | 88 / 106 | 447 / 484 | 392 / 421 |
| hard | Do it (the action, then new advice) | 72 / 85 | 57 / 72 | 355 / 380 | 300 / 318 |
| hard | undo with the advisor open | 23 / 39 | 0 / 0 | 114 / 164 | 64 / 119 |
| hard | Ask again | 71 / 98 | 64 / 90 | 471 / 514 | 421 / 461 |
| strong | reload to the win chance (cold, with page start-up) | 307 / 336 | 0 / 0 | 1265 / 1318 | 183 / 186 |
| strong | board change, win chance recomputed | 34 / 38 | 0 / 0 | 151 / 177 | 95 / 105 |
| strong | undo, win chance recomputed | 33 / 36 | 0 / 0 | 142 / 152 | 69 / 74 |
| strong | Ask the advisor | 71 / 84 | 60 / 72 | 378 / 431 | 323 / 361 |

### The worker: none was needed

**Stage 3b update.** This was the decision on the earlier fixture measurements.
The later production test on the approved wiki snapshot crossed the thresholds below
at 4× CPU throttling. See the final browser table in `CURRENCY_WARS_STAGE3_CHECKS.md`
before using these numbers to judge performance on slower devices.

No `estimates.worker.ts` was added. My yardsticks are the usual web ones, not a project rule: a task over 50 ms
counts as a Long Task, and a response within 200 ms counts as good. The measurements against them:

- **The win chance**, recomputed on every board change, never made a Long Task at 1×. At 4× it does not stay
  inside the yardsticks: its longest task was 124 ms (a Long Task; the median 64–101 ms) and the slowest change
  finished in 201 ms, 1 ms over. The moved board and the new number are drawn together in the same render, so on
  the emulated slow device a move shows up about a fifth of a second late. That is noticeable but short. Moving
  the win chance to a worker would show the board sooner and the number later, at the cost below; at these sizes
  I judged that not worth it.
- **The advisor** runs only when asked. At 1× it blocked for 57–106 ms per click. At 4× it blocked for 300–461 ms:
  over 200 ms, under half a second. Its answer appears when the block ends. Nothing is animating in between, and
  nothing else on the page needs the thread then.
- A worker has its own costs. The advisor's actions are functions (`Advice.apply`) and would have to be re-expressed
  as serialisable descriptions. Results would need a staleness guard, and a second copy of the pack in the worker
  would need loading. Those costs are not justified by blocks that are under 110 ms on this computer and appear only
  in emulation beyond 200 ms.

**What would change this decision:** a measurement on a real phone, or on the real 60-character roster, where one
advisor click blocks for over 500 ms, or the win chance for over 200 ms. Then the place to start is the advisor.
`advise()` already works on a copy of the run and returns plain numbers apart from `apply`. A worker would return
option ids, and the page would map each back to the action on the main thread. It would drop any answer whose run
is no longer the board shown (the page already keeps `advice.at` for that). The seeds are fixed strings, so the
results stay the same.

### Limits

- The browser numbers are for the fixture wiki's nine invented characters, not `STAGE2_PACK` or the real roster:
  the end-to-end test only has the fixture wiki. The Node harness on `STAGE2_PACK` takes about as long per call
  (advisor 74–139 ms at the median), so the two agree in size, but they are different rosters.
- 4× is Chromium's CPU throttling, not a phone. No real phone was measured.
- The cold reload includes the page's whole start-up. It is not the win chance alone.
- **The simulator has not been checked against real Currency Wars fights.** No observation of real fights was
  available (stage 3 Energy task). The page now says this wherever it shows an estimate.

## Tuning difficulty (stage 3b): `MODEL.kind.boss` 1.2 → 1.6

### The decision and the target

**One value changed:** `MODEL.kind.boss` (run.ts), the enemy strength of a Boss node, from **1.2 to 1.6**. The human
chose it on 2026-12-23. The old value and the reason are written beside it in the code. Its status stays ASSUMED.

- **Why:** on the real wiki snapshot with 1.2, Boss nodes were won more often than the Combat nodes before them
  (A6-1 Plane 1, 87% against 72%). With 1.6 they are level or harder on Planes 1 and 2, within noise. On Plane 3 they
  are still won a little more often (A6-1, 57% against 46%). That remaining difference is to be reported on matched
  boards, not tuned away: the overall difficulty is not raised to remove it. It is reported in "Final difficulty
  (stage 3b)", "Boss against Combat by plane".
- **Unchanged:** `ENEMY_ASSUMED.hpScale` 1.08, `ENEMY_ASSUMED.hpExponent` 0.36, `MODEL.kind.combat` 0.95, the generic
  Energy values (`GENERIC_ENERGY` 0.8 / 60 / 20) and the Express cap (`EXPRESS_ASSUMED.expressCap` 1.5). The human
  decided that the Energy values and the Express cap stay as they are, because no numbers from real fights are
  available. VERIFIED Ultimate Instant and the countdowns are untouched.
- **The target is a judgement by the human, not data from the game:** with `autoArrange` on the real wiki snapshot,
  clear rates within about 5 points of 2.0.1 at A0-1 to A6-1, and A8-1 below 5% within its margin of error. Nothing
  here was checked against real Currency Wars fights.
- The human replaced the original target after finding that the old player stopped handing out equipment at the
  starting wrench.

### The real-roster figures

Measured by the human on the approved snapshot, outside the repository, with a corrected player and `autoArrange`
(clear rates in percent; 100 runs use seeds s0–s99, 200 runs add z0–z99):

| Code | A0-1 | A2-1 | A4-1 | A6-1 | A8-1 | Runs per rank |
| --- | --- | --- | --- | --- | --- | --- |
| 2.0.1 | 100 | 98.5 | 93 | 45 | 3 | 200 |
| Start of stage 3 (`4eb808d`) | 100 | 98 | 88 | 31 | 4 | 100 |
| After Energy and kit size (`3a588d9`) | 100 | 99 | 94 | 43 | 6 | 100 |
| The same with `MODEL.kind.boss` 1.6 | 100 | 98 | 89 | 41.5 | 4.5 | 200 |

Ultimates per fight at A0/A2/A4/A6/A8: 2.0.1 0.90/1.18/1.73/2.40/2.39; start of stage 3 0.07/0.10/0.21/0.28/0.36;
`3a588d9` 0.73/1.15/1.64/2.28/2.47.

These are the brief's figures, not reproduced by this task. Their reproduction with `scripts/cw-calibrate.ts`
(`calibration-stage3-reference.json`), the final cohorts of both arranging policies (`calibration-stage3-final.json`)
and the verdict against the target are recorded in "Final difficulty (stage 3b)" below.

### Why the offline rosters are not tuning targets

`PACK` and `STAGE2_PACK` take their difficulty table from the fixture wiki page (`packs.ts`, `OPP`), and that page
lists only A0-1 and A0-2. At A2-1 to A8-1 the enemy difficulty level stays 1 (plus what Strategies add), so the wiki's
rank HP boosts never apply offline, and `hpExponent` does almost nothing there (0.36 → 0.8 moves A8-1 from 60% to
50%). The rank curve offline comes only from the rank rules (affixes, 80 Squad HP from A5, Strategy difficulty ×3
from A7, Frenzy nodes, minimum progress). `cw-stage3-balance.test.ts` pins this: if the fixture ever gains rank rows,
it fails. The difficulty was therefore set on the real snapshot, and no offline clear rate is a target.

### The offline scan (historical, STAGE2_PACK, tune0–tune99, arranged; 95% Wilson intervals)

Measured before the decision, on the code at `5eac971`, on a roster without rank rows (above). It is kept as the
record of what the offline levers do there, not as a basis for the chosen value. `PACK` = how many of PACK's 40 A0-1
sensible runs clear (12 at the time). `live` = STAGE2_PACK arranged A0-1 s0–s39 by the calibration player.

| Values (others as at `5eac971`) | A0-1 | A2-1 | A4-1 | A6-1 | A8-1 | PACK | live |
| --- | --- | --- | --- | --- | --- | --- | --- |
| hpScale 1.08, boss 1.2, hpExponent 0.36 | 100% (96–100) | 100% (96–100) | 87% (79–92) | 77% (68–84) | 60% (50–69) | 12 | 40/40 |
| hpExponent 0.6 | 100% (96–100) | 100% (96–100) | 87% (79–92) | 77% (68–84) | 53% (43–62) | 8 | 40/40 |
| hpExponent 0.8 | 100% (96–100) | 100% (96–100) | 84% (76–90) | 75% (66–82) | 50% (40–60) | 7 | 40/40 |
| hpScale 1.3 | 98% (93–99) | 95% (89–98) | 80% (71–87) | 63% (53–72) | 50% (40–60) | 0 | 40/40 |
| boss 1.6 | 100% (96–100) | 100% (96–100) | 86% (78–91) | 75% (66–82) | 50% (40–60) | 6 | 40/40 |
| boss 1.8 | 100% (96–100) | 99% (95–100) | 85% (77–91) | 72% (63–80) | 48% (38–58) | 2 | 40/40 |
| boss 2.0 | 99% (95–100) | 99% (95–100) | 84% (76–90) | 69% (59–77) | 42% (33–52) | 2 | 40/40 |
| boss 2.2 | 98% (93–99) | 98% (93–99) | 84% (76–90) | 64% (54–73) | 40% (31–50) | 2 | 40/40 |
| hpScale 1.2, boss 2.0 | 99% (95–100) | 96% (90–98) | 73% (64–81) | 56% (46–65) | 35% (26–45) | 0 | 40/40 |
| hpScale 1.3, boss 2.0 | 94% (88–97) | 91% (84–95) | 72% (63–80) | 46% (37–56) | 33% (25–43) | 0 | 38/40 |
| hpScale 1.4, boss 2.0 | 89% (81–94) | 85% (77–91) | 65% (55–74) | 45% (36–55) | 28% (20–37) | 0 | 38/40 |
| hpScale 1.4, boss 1.7 | 92% (85–96) | 86% (78–91) | 70% (60–78) | 50% (40–60) | 31% (23–41) | 0 | 38/40 |
| hpScale 1.5, boss 2.0 | 84% (76–90) | 81% (72–87) | 57% (47–66) | 34% (25–44) | 22% (15–31) | 0 | 34/40 |
| hpScale 1.8, boss 2.0 | 61% (51–70) | 51% (41–61) | 30% (22–40) | 18% (12–27) | 7% (3–14) | 0 | 23/40 |
| hpScale 2.2, boss 2.0 | 32% (24–42) | 25% (18–34) | 16% (10–24) | 7% (3–14) | 4% (2–10) | 0 | 14/40 |
| hpScale 1.3, hpExponent 1.5, boss 2.0 | 78% (69–85) | 74% (65–82) | 50% (40–60) | 34% (25–44) | 17% (11–26) | 0 | 34/40 |
| hpExponent 3.0, boss 2.0 | 74% (65–82) | 61% (51–70) | 44% (35–54) | 29% (21–39) | 12% (7–20) | 0 | 27/40 |

- On this roster, `hpScale` and `MODEL.kind.boss` move every rank together, and the A2→A6 drop is never more than
  47 points.
- **Boss against Combat offline, at 1.2** (fights won / fought, Combat / Boss, all runs): every plane's Boss is won more
  often than its Combat nodes at every rank, for example A6-1 Plane 1 142/200 (71%) / 90/100 (90%), A8-1 Plane 2
  108/199 (54%) / 89/93 (96%). On matched runs (only the runs that reached a plane's Boss, with their own Combat
  fights there) the Boss is still won more often: A8-1 Plane 3 95/120 (79%) against 56/60 (93%). Even boss 2.0 leaves
  Plane 2 at A8-1 with the Boss ahead (Combat 106/193, Boss 52/85). So the Boss rule cannot be asserted offline, and no
  test does.
- The scan overrode the values in memory with a temporary harness that was not kept. It used the same
  `playRun`/`summarize` as the calibration runner, the same seeds and the arranged policy.

### The tests

- **`cw-stage3-boss.test.ts`** (new): the mechanism, on PACK and STAGE2_PACK, on all three planes. Every node kind
  is read at the plane's Boss node, at A0-1, with no affix, Strategy, Environment, Frenzy or companion, so progression,
  board and rank are the same and the Combat there is ordinary (five Normal enemies, no Elite, no affix enemy). It
  checks:
  - a Boss node's strength is exactly 1.6/0.95 of that Combat's, and the default kind there is the Boss;
  - the Boss fight's total enemy HP is that ratio times the Boss node's base Action Value over the Combat node's
    (180/150, 150/125, 150/100), because enemy HP is sized from the node's own base countdown;
  - Combat, Strategy, easy and hard Encounter and Reward strengths equal the values recorded on `5eac971`, and the Boss
    equals its recorded 1.2 value × 1.6/1.2: only the Boss node moved.

  With 1.2 put back in run.ts, all 13 of its tests failed; with 1.6 all 13 pass. It asserts no win rate: the
  "Boss no easier than Combat" rule is a fact about the real roster, and fails offline at every value scanned.
- **`cw-stage3-balance.test.ts`** (from `abdfe40`): the offline difficulty table has exactly A0-1 and A0-2, so level
  and HP factor stay flat by rank on both offline packs; and the four enemy values are pinned at the chosen
  [1.08, 0.36, 0.95, 1.6], so a later change has to come with its reason.
- **`cw-stage3-cohorts.test.ts`** (from `abdfe40`): live on every run, of 40 sensible A0-1 runs on `STAGE2_PACK`
  (s0–s39, the fixture player `cohortOn`), more than half clear and fewer than a fifth of the passive ones; the seeds
  replay. It also pins today's counts exactly, 35 and 0 (37 and 0 at `5eac971`), so a change shows by name. PACK has no ability pages (0) and STAGE2_PACK one for each of its 23 characters. PACK cannot cast an
  Ultimate, so the "more than half" sentence belongs to STAGE2_PACK. `cohortOn` moved from `cw-stage3-live.test.ts`
  into `fixtures/cw/cohorts.ts`, so both tests play the same player.
- **`cw-stage3-live.test.ts`** (and the cohort test above): unchanged in what they measure. Each long pass now hands
  the worker back to the event loop before the next one: one unbroken pass of 60–80 s under load made Vitest report "Timeout calling onTaskUpdate"
  after every test had passed (reported by Codex). The passes run in the same order.

### Records, pins and expectations that changed, and why

Every change below comes from the Boss value alone: each was compared with its old value before it was recorded
again, and every difference is at a Boss node or follows from one. `CW_GOLDEN_UPDATE=1` was used only with
`cw-golden.test.ts` and `cw-stage3-live.test.ts`, and both were run again with recording off.

- **`golden-fights.json`** (13 differences, all Boss fights or the Boss fights of a whole run):
  - `main-boss-p1`: still won, now at 179.6 of 180 instead of 98.9 (more enemy HP, 19 events instead of 15). "Since
    2.0.1" now also lists its chance and enemy as moved.
  - `main-affix-showdown-boss`: **lost** at 90.2% cleared, where it was won at 99 of 150; Squad HP 100 → 89. Its witness
    (Showdown Impending takes 30 off a Boss countdown: 150, not 180) is unchanged.
  - `main-affix-brawl-boss`: still won, at 198.8 of 200 (was 192); Satisfying Brawl's +20 still shows.
  - `main-boss-p3`, `main-boss-p3-rewards`, `main-revive35-falls` and `elation-bond5-boss-early-win`: the same result,
    end, kills, falls and events count in the index; only the damage dealt, the enemy HP and the time left inside the
    fight moved. `express-forward2-boss` is still won at 99.1 of 150, with one event more (14). `main-boss-p3` still wins
    inside the last 100 AV with Ultimate Instant and zero character Ultimates. `main-revive35-falls` still falls twice
    (70 AV of penalty).
  - `main-boss-p3-loss`: still lost, 9.3% cleared instead of 12.5%.
  - `run-s3-smart`: loses its Plane 2 Boss and is over after 12 fights, not 16 (its 7th battle's chance 17.5% → 0).
  - `run-full47`: its Plane 1 Boss, lost before, is lost with 20.3% cleared instead of 27.1%.
- **`cw-report-oracle.test.ts`**, the whole-run witnesses: `run-s3-smart` is now `RW RW SL CL CL CL BL CL SL CL CL BL`
  (12 fights). `run-47-buying` (seed `oracle-47-11`) loses its Plane 1 Boss and still wins Plane 2's: 14 fights, not
  15. It is still the longest of full47 and oracle-47-0 to oracle-47-11 (the others end after 11 to 13), so the seed
  stays, and each pack still has a run of more than 10 fights. Total fights 41 → 36.
- **`cw-report-oracle.test.ts`**, the stage 2 fixture cohort: 83 fights / 59 won → 82 / 58 (24 lost either way;
  Combat 39 → 38). Traced run by run at 1.2 and 1.6: s2 with buying loses its Plane 2 Boss (won before); s13 without
  buying is over one fight sooner (its last Combat, a loss, is not reached); the other three runs play the same fights.
- **`currencywars-run.test.ts`**, PACK's pinned sensible clears: 12 of 40 → **6 of 40**, `s2, s11, s27, s29, s31, s32`.
  The human allowed this list to be recorded again. s5, s10, s22, s25, s28 and s36 no longer clear and now end on
  Plane 3 (s22 and s25 at its Boss); no seed is gained. The passive cohort still clears none. The stage 1 thresholds
  (more than half, under a fifth), counted from the frozen `clear-rates-stage2-countdown.json`, are unchanged. The
  list is a record, not a target: PACK casts no Ultimate.
- **`cw-run-combat.test.ts`**, "Surplus Value and Cost Control pay for the Action Value the clock shows": seed
  `settle:2` now loses the First Plane Boss fight under Boss Enhancement. Of `settle:0`–`settle:39` at A3-1,
  `settle:33` is the only one-fall win, and it gives the same witness: won, 180 AV, one fall, 35 AV of penalty, paid
  1 gold and 4 HP where 2.0.1 would pay 2 and 8. The test uses it and says why.
- **`clear-rates-stage3.json`** (the frozen 2.0.1 seeds and boards on today's code): PACK's sensible cohort 12 → 6 of
  40 (the same six seeds as the pin above; against 2.0.1's record, 31 runs now end differently, 25 before: the file's
  `resultChanged`), the passive one still 0. Of the 48 odds boards, the 7 Boss boards moved and no other:
  `main-boss-p1` 100% → 70%, `main-affix-showdown-boss` 100% → 23%; `main-boss-p3`, `main-affix-brawl-boss` and
  `express-forward2-boss` stay at 100% and `main-revive35-falls` and `main-boss-p3-loss` at 0%, with other fight
  details. Average win 0.589 → 0.567; 25 of 48 boards above one half (26 before). Of the 36 team lab rows, the 4 that
  moved are all Boss rows of the "mid" board: A0-1 P1 100% → 63%, A0-1 P2 33% → 0%, A2-1 P1 50% → 3%, A2-1 P2 3% → 0%.
  Average 0.493 → 0.459.
- **`boards-stage3.json`** (the stage 2 cohorts and boards): the 6 Boss enemy-HP boards rise by exactly 1.6/1.2
  (final / countdown alone 1 → 1.333; Plane 1 Boss 26,277 → 35,035 HP); no Combat board moved. PACK's sensible cohort
  12 → 6, as above. In PACK's passive cohort s9 is defeated one node sooner (P2-5 → P2-4).
  The STAGE2_PACK cohort with buying clears **35 of 40** (37 before, losing s13 and s39), still more than half.
  Without buying it still clears none, with changed records for s13, s18, s24 and s25.
- **Unchanged:** `golden-stage2.json` (its test passes as it was), `baseline-2.0.1.json`, the 2.0.1 saves,
  `clear-rates-stage1.json`, `clear-rates-stage2-final.json` and `clear-rates-stage2-countdown.json`. Their hash and
  content tests pass.

### Commands

```sh
# The Boss regression, and the offline checks that read the Boss value:
node --import "data:text/javascript,globalThis.__dirname=process.cwd()" node_modules/vitest/vitest.mjs run \
  --configLoader runner src/lib/__tests__/cw-stage3-boss.test.ts src/lib/__tests__/cw-stage3-balance.test.ts \
  src/lib/__tests__/cw-stage3-cohorts.test.ts
# Recording an intended change of the working records (then run again without the variable):
CW_GOLDEN_UPDATE=1 node --import "data:text/javascript,globalThis.__dirname=process.cwd()" node_modules/vitest/vitest.mjs \
  run --configLoader runner src/lib/__tests__/cw-golden.test.ts src/lib/__tests__/cw-stage3-live.test.ts
```

## Final difficulty (stage 3b)

The final measurement of `MODEL.kind.boss` 1.6 on the approved wiki snapshot (sha256 `a3f088c3…d141af`, 60
characters), on the merged tune and snapshot code (`0d941a8`). The runs are simulated, not real Currency Wars fights.
The committed summary is `src/lib/__tests__/fixtures/cw/calibration-stage3-final.json`. Every figure below is read
from it or from `calibration-stage3-reference.json`. Clear rates are in percent with 95% Wilson intervals. Ultimates
are character Ultimates per non-Reward fight. Countdown is the average Action Value left at the end of a non-Reward
fight over the average countdown.

### How it was measured

- `scripts/cw-calibrate.ts` through the gated runner in `cw-calibration.test.ts`, one fresh process per rank
  (`CW_CAL_RANKS`), the five even ranks A0-1 to A8-1, each rank into its own results file under `.cw-data/final/`.
- Two labels, so `tableOf` keeps them apart:
  - `final-s100`: `arranged` and `unarranged`, seeds s0–s99, 100 runs per rank and policy;
  - `final-sz200`: `arranged`, seeds s0–s99 then z0–z99, 200 runs per rank, for the comparison with the brief's 200-run
    1.6 row.
- **Checked:**
  - every expected key is present, exactly: 2 × 100 × 5 for `final-s100` and 200 × 5 for `final-sz200`;
  - every run completed;
  - all ten files carry the same snapshot hash;
  - the 500 arranged s0–s99 runs that both labels played, in different processes, are identical fight by fight
    (500 of 500).
  
  The summary was generated twice from the ten files, and the two outputs are byte-identical.
- **Added for this task:** `summarize` now also reports `bossVsCombat`, Boss against Combat by plane, in two ways:
  - over all runs;
  - over only the runs that fought that plane's Boss, with their own Combat fights on that plane.
  
  "Combat" is the Combat node kind alone. Strategy and Encounter stay in `byPlaneAndKind`. The offline test is "Boss
  against Combat by plane: over all runs, and only over the runs that reached that plane's Boss" in
  `cw-calibration.test.ts`. The historical summaries (`calibration-stage3-before`, `-energy`, `-kit`, `-reference`) are
  unchanged.

### The two policies, 100 runs (`final-s100`, s0–s99)

| Policy | | A0-1 | A2-1 | A4-1 | A6-1 | A8-1 |
| --- | --- | --- | --- | --- | --- | --- |
| `arranged` | Clears | 100 (96.3–100) | 99 (94.6–99.8) | 89 (81.4–93.7) | 39 (30.0–48.8) | 7 (3.4–13.7) |
| | Ultimates | 0.82 | 1.18 | 1.65 | 2.33 | 2.51 |
| | Countdown | 52.8 / 132.0 | 43.3 / 132.0 | 33.7 / 131.9 | 21.7 / 133.6 | 8.6 / 139.4 |
| `unarranged` | Clears | 70 (60.4–78.1) | 48 (38.5–57.7) | 22 (15.0–31.1) | 2 (0.6–7.0) | 0 (0–3.7) |
| | Ultimates | 0.98 | 1.29 | 1.52 | 1.66 | 1.76 |
| | Countdown | 20.9 / 132.7 | 15.1 / 133.6 | 9.4 / 136.4 | 3.2 / 142.4 | 0.6 / 146.6 |

The target applies to `arranged` only. `unarranged` is the same player without `autoArrange`, and is reported for
reference.

### The 200-run comparison (`final-sz200`, s0–s99 and z0–z99, `arranged`)

| | A0-1 | A2-1 | A4-1 | A6-1 | A8-1 |
| --- | --- | --- | --- | --- | --- |
| Clears, measured | 100 (98.1–100) | 99.5 (97.2–99.9) | 89.0 (83.9–92.6) | 45.0 (38.3–51.9) | 6.0 (3.5–10.2) |
| Clears, the brief's 1.6 row | 100 | 98 | 89 | 41.5 | 4.5 |
| Ultimates | 0.81 | 1.17 | 1.63 | 2.32 | 2.55 |
| Countdown | 53.3 / 132.0 | 43.9 / 132.0 | 34.2 / 131.8 | 20.8 / 133.2 | 8.3 / 139.3 |

- In runs, the measured clears are 200, 199, 178, 90 and 12 of 200. The brief's row is 200, 196, 178, 83 and 9.
- **Every brief value lies inside the measured interval.** The differences are 3 runs at A2-1, 7 at A6-1 and 3 at
  A8-1. All three are in the same direction as the historical rows below, where this runner also clears more than the
  brief at A6-1 for every revision.
- The same-seed differences are not resolved. The external player's code and per-seed traces are not available.
- What the target needs is the difference between revisions, and it agrees across the two players. 1.6 minus 2.0.1
  at A2/A4/A6/A8:
  - measured here: 0 / −4.5 / −4.0 / +2.0 points;
  - the brief's own figures: −0.5 / −4.0 / −3.5 / +1.5.
- The A6-1 gap between the two cohorts (39% on s0–s99 against 45% on 200 runs) is sampling. The z0–z99 half alone
  clears 51 of 100, and the two halves' intervals overlap.

### The historical rows, reproduced (`calibration-stage3-reference.json`, `arranged`)

These were played by the reference task with `scripts/cw-calibrate.ts` at `8f2f65f`, one fresh process per rank, with
`CW_CAL_CODE` pointing to each revision's archived `src/lib/currencywars`. The brief's figures are in brackets.

| Revision (key) | Runs per rank | A0-1 | A2-1 | A4-1 | A6-1 | A8-1 |
| --- | --- | --- | --- | --- | --- | --- |
| 2.0.1 (`v2.0.1-0a6eecc`) | 200 | 100 (98.1–100) [100] | 99.5 (97.2–99.9) [98.5] | 93.5 (89.2–96.2) [93] | 49.0 (42.2–55.9) [45] | 4.0 (2.0–7.7) [3] |
| Start of stage 3 (`4eb808d`) | 100 | 100 (96.3–100) [100] | 99 (94.6–99.8) [98] | 91 (83.8–95.2) [88] | 32 (23.7–41.7) [31] | 4 (1.6–9.8) [4] |
| Energy and kit size (`3a588d9`) | 100 | 100 (96.3–100) [100] | 99 (94.6–99.8) [99] | 93 (86.3–96.6) [94] | 45 (35.6–54.8) [43] | 6 (2.8–12.5) [6] |
| `MODEL.kind.boss` 1.6 (`0d941a8`) | 200 | 100 (98.1–100) [100] | 99.5 (97.2–99.9) [98] | 89.0 (83.9–92.6) [89] | 45.0 (38.3–51.9) [41.5] | 6.0 (3.5–10.2) [4.5] |

Ultimates at A0/A2/A4/A6/A8, measured [brief]:

| Revision | Ultimates, measured | Ultimates, brief |
| --- | --- | --- |
| 2.0.1 | 0.83/1.17/1.64/2.30/2.47 | 0.90/1.18/1.73/2.40/2.39 |
| `4eb808d` | 0.07/0.10/0.21/0.27/0.38 | 0.07/0.10/0.21/0.28/0.36 |
| `3a588d9` | 0.70/1.05/1.54/2.25/2.48 | 0.73/1.15/1.64/2.28/2.47 |
| 1.6 | 0.81/1.17/1.63/2.32/2.55 | none given |

- 2.0.1's countdown left is 122.7 / 264.0 at A0-1 and 15.8 / 281.1 at A8-1. Its countdowns are on a scale about
  twice as long, so only the fraction left compares with today's: 46% against 1.6's 40% at A0-1, and 5.6% against
  6.0% at A8-1.
- 2.0.1 was played as one s0–s99, z0–z99 batch per rank. Its rounded kit-size cache makes batch order matter. Today's
  exact cache is checked in both orders in `cw-fight-kitsize.test.ts`. The 500 repeated runs check the same seed order.

### Boss against Combat by plane (`arranged`, 200 runs)

Wins / fights. "Combat, all runs" counts every Combat fight on the plane. "Combat, matched" counts only the Combat
fights of the runs that went on to fight that plane's Boss. The Boss column is the same either way.

| Rank | Plane | Combat, all runs | Combat, matched | Boss |
| --- | --- | --- | --- | --- |
| A4-1 | P1 | 379/400 (94.8%) | the same | 194/200 (97.0%) |
| A4-1 | P2 | 361/399 (90.5%) | the same | 175/200 (87.5%) |
| A4-1 | P3 | 289/394 (73.4%) | 288/365 (78.9%, 74.4–82.8) | 140/183 (76.5%, 69.9–82.1) |
| A6-1 | P1 | 291/400 (72.8%) | the same | 145/200 (72.5%) |
| A6-1 | P2 | 259/398 (65.1%) | 258/371 (69.5%, 64.7–74.0) | 111/186 (59.7%, 52.5–66.5) |
| A6-1 | P3 | 152/319 (47.6%) | 149/219 (68.0%, 61.6–73.9) | 65/110 (59.1%, 49.8–67.8) |
| A8-1 | P1 | 132/400 (33.0%) | the same | 46/200 (23.0%) |
| A8-1 | P2 | 89/360 (24.7%) | 83/182 (45.6%) | 25/93 (26.9%) |
| A8-1 | P3 | 21/91 (23.1%) | 17/30 (56.7%) | 5/15 (33.3%) |

- **The Plane 3 comparison depends on which runs are counted.** At A6-1 the Boss win rate is 59.1% against
  47.6% for all Combat fights (the brief reported 57% against 46%). The Combat figure includes runs that ended
  before the Boss.
- Restricting Combat to runs that fought that plane's Boss raises the Combat rate to 68.0% at A6-1. The Boss win rate
  is also lower in this comparison at A4-1 (76.5 against 78.9) and A8-1 (5 of 15 against 17 of 30).
- This matches runs only. Squads, equipment and progression can change between fights, and reaching the Boss depends
  on earlier results. Neither comparison establishes which fight is harder on an identical board.
- **Identical boards, measured later** (`CURRENCY_WARS_STAGE3_CHECKS.md`, "Independent stage 3b check on v0–v99";
  `calibration-stage3-check.json`): every prepared squad was replayed against both kinds with the same 40 seeds. On
  Plane 3 the Boss is still won more often: +9.2 points at A6-1 (95% run-level interval −1.9 to +19.8), +11.3 at
  A2-1 and +16.3 at A4-1 (both intervals above zero), most of it against the plane's last, Elite Combat. So
  selection does not explain the whole gap. Planes 1 and 2 at A6-1 are −2.3 and −5.8, both intervals including zero.
- As decided, no further difficulty change was made for it.
- The 100-run cohort shows the same pattern. At A6-1 Plane 3: Combat 69/152 over all runs, 69/101 matched, Boss
  31/51.

### The verdict against the target

**The target is the human's judgement, not data from the game:** `arranged` within about 5 points of 2.0.1 at A0-1
to A6-1, and A8-1 below 5% within its margin of error.

The comparison uses the 200-run row, the most precise one. It is set against both the corrected 2.0.1 figures of the
brief and 2.0.1 measured here on the same 200 seeds. The ± is an approximate 95% margin of the difference, treating
the two cohorts as independent. Shared seeds can correlate the results, so the paired margin can differ.

| Rank | 1.6 | 2.0.1, brief | Difference | 2.0.1, measured | Difference ± margin |
| --- | --- | --- | --- | --- | --- |
| A0-1 | 100 | 100 | 0 | 100 | 0 |
| A2-1 | 99.5 | 98.5 | +1.0 | 99.5 | 0 ± 1.4 |
| A4-1 | 89.0 | 93 | −4.0 | 93.5 | −4.5 ± 5.5 |
| A6-1 | 45.0 | 45 | 0.0 | 49.0 | −4.0 ± 9.8 |
| A8-1 | 6.0 (3.5–10.2) | 3 | +3.0 | 4.0 (2.0–7.7) | +2.0 ± 4.3 |

- **A0-1 to A6-1: met.** Every difference is within 5 points, against either 2.0.1 figure. The largest is A4-1,
  −4.0 / −4.5.
- **A8-1: met within its margin of error, and the borderline cell.**
  - The point estimate, 6.0%, is 1 point above 5%. Its interval (3.5–10.2) includes values below 5%, so it is not
    missed beyond the margin.
  - The brief's 1.6 row is 4.5%, and 2.0.1 measured here is 4.0% (2.0–7.7), which also straddles 5%.
  - On 100 runs (s0–s99) A8-1 is 7% (3.4–13.7), again with 5% inside its interval.
- **The 100-run A6-1, 39% (30.0–48.8),** is 6 points under the brief's 2.0.1 and 10 under the measured 2.0.1 on point
  estimates. Its interval includes 45% and just excludes 49%. On the same s0–s99 alone the 2.0.1 reference cleared
  46 of 100. The 200-run 1.6 cohort, which contains these 100 runs, is 45.0%.

The target is not missed beyond the margin, so no question was sent to the human.

### Commands

```sh
V='node --import data:text/javascript,globalThis.__dirname=process.cwd() node_modules/vitest/vitest.mjs run --configLoader runner src/lib/__tests__/cw-calibration.test.ts'
S=<path to the approved snapshot .json>   # never copied into the repository
# One fresh process per rank R in A0-1 A2-1 A4-1 A6-1 A8-1:
CW_CALIBRATE=$S CW_CAL_LABEL=final-s100 CW_CAL_RANKS=$R CW_CAL_POLICIES=arranged,unarranged CW_CAL_SEEDS=s0-s99 \
  CW_CALIBRATE_OUT=.cw-data/final/final-s100-$R.json $V -t local
CW_CALIBRATE=$S CW_CAL_LABEL=final-sz200 CW_CAL_RANKS=$R CW_CAL_POLICIES=arranged CW_CAL_SEEDS=s0-s99,z0-z99 \
  CW_CALIBRATE_OUT=.cw-data/final/final-sz200-$R.json $V -t local
# The committed summary from the ten results files (a disagreement between files is an error):
CW_CAL_SUMMARY=src/lib/__tests__/fixtures/cw/calibration-stage3-final.json \
  CW_CAL_INPUTS=.cw-data/final/final-s100-A0-1.json,…,.cw-data/final/final-sz200-A8-1.json CW_CAL_ABOUT="…" $V -t summary
```

A run takes 0.3–0.45 s on the snapshot. A batch of 200 runs at one rank takes 1–1.5 minutes. Vitest may report
"Timeout calling onTaskUpdate" after a long batch. The results file is written before it, and is complete.

## Release check (3.0.0)

Run by Claude on 2026-12-24 on the final tree, `a2944da` (the merged announcement task). The machine is Windows 11,
Node v26.13.1, Git Bash. The snapshot is the approved file (sha256 `a3f088c3…d141af`, checked before use), read in
place and never copied into git. Every output went to the git-ignored `.cw-data/release/`.

```sh
V='node --import data:text/javascript,globalThis.__dirname=process.cwd() node_modules/vitest/vitest.mjs run --configLoader runner'
S=<path to the approved snapshot .json>
node_modules/.bin/tsc --noEmit && node_modules/.bin/eslint src && $V          # the package's typecheck, lint, offline suite
CW_PACK=$S CW_DOCS_CHECK=1 $V --no-cache                                         # the full suite on the snapshot
NODE_PATH="$(node -p "require('path').resolve(require.resolve('eslint-config-next'),'../..')")" node_modules/.bin/next build
PORT=3100 HOSTNAME=127.0.0.1 ASTRAL_LOCAL_ONLY=1 node_modules/.bin/next start -p 3100 -H 127.0.0.1   # after the build stopped
node_modules/.bin/playwright test -c .cw-data/release/playwright.edge.config.ts --project=desktop --project=mobile --trace off
```

| Check | Result |
| --- | --- |
| Typecheck and lint | Pass |
| Offline suite | 72 files; 1,167 passed, 67 skipped (they need the snapshot or an opt-in variable); exit 0 |
| Full suite on the snapshot with `CW_DOCS_CHECK=1` | 72 files; 1,242 passed, 10 skipped (opt-in recording and measurement runs); exit 0; 311 s |
| Generated documents (`cw-docs.test.ts`, `CW_DOCS_CHECK=1`) | Pass, inside the snapshot suite |
| Version 3.0.0 | Pass: package.json, `LATEST_UPDATE`, Dev Status, the browser test's title and the kit summary (`cw-stage3-release.test.ts`, `teams-kits-summary.test.ts`), and every number the announcement states against the committed summaries |
| Same seed, same run | Pass: the replay tests in both suites. The only `new Date()` in `src/lib/currencywars` is the download timestamp (`sim.ts`). |
| 2.0.1 saves | Pass: `cw-saved-run.test.tsx`, 12 tests. The 2.0.1 board loads and plays on, and the unusable save is explained and cleared without granting orbs. |
| Frozen files against `5eac971` | Identical git blobs: `baseline-2.0.1.json`, the three saves in `saved-runs-2.0.1/`, `clear-rates-stage1.json`, `clear-rates-stage2-final.json`, `clear-rates-stage2-countdown.json`, `coverage-before.json`, `golden-stage2.json` and `calibration-stage3-{before,energy,kit}.json`. The working copies differ from the committed bytes only by the CRLF line endings Windows checkout adds (equal after removing CR). |
| `next build`: compile | Pass: "Compiled successfully in 24.6s", lint and type check, 31/31 static pages |
| `next build`: standalone copy | **Fail**, exit 1: `EPERM: operation not permitted, symlink …\node_modules\.pnpm\@next+env@15.5.29\node_modules\@next\env -> …\.next\standalone\…\@next\env` (also refused for react, next and @opentelemetry/api). Standalone packaging, which the desktop app and Playwright's configured `webServer` use, is unverified. |
| Browser tests, desktop and mobile projects | 17 passed, 1 skipped (`CW_BROWSER_TIMING` opt-in), exit 0, 68 s, on `next start` and Edge 159 (fallbacks below) |
| Tracked scratch | None: `git ls-files` lists no snapshot, `.cw-data/`, `.next/`, `test-results/` or `dist-desktop/` |

**Fallbacks and what was not run:**
- **The server.** Playwright's configured server is the standalone `node dist-desktop/server/server.js`, which cannot be built here (EPERM). The tests used `reuseExistingServer` against a `next start` server on the same build, port and environment. It was started only after the build had stopped, and stopped after the tests. `next start` prints that it "does not work with output: standalone", but it served every page the tests opened.
- **The browser.** The first Playwright run failed all 17 tests before any page opened: Playwright 1.63's Chromium (headless shell 1243) is not downloaded on this computer. Downloading it needs network access, which I did not request. The run that passed used the installed Edge 159 (`channel: "msedge"`) through the git-ignored `.cw-data/release/playwright.edge.config.ts`. That config imports `playwright.config.ts` and changes only the channel, the test and output folders' absolute paths and the web server. Projects, the Pixel 7 device, viewports, timeouts and the tests are the repository's.
- **Not run:**
  - the `local-ai` project (WebGPU, opt-in with `E2E_LOCAL_AI`);
  - the opt-in browser timing test. Its numbers are Codex's, on `c7529fd` ("Final production browser timings" in `CURRENCY_WARS_STAGE3_CHECKS.md`). No page or simulation file changed since.
  
  No physical phone was used: "mobile" is Chromium's Pixel 7 emulation.
- **The first snapshot pass.** It passed every test but exited 1 on Vitest's "Timeout calling onTaskUpdate", after the 302-second 370-plan investment test. A `next build` was running at the same time. That test already yields between plans. Rerun with nothing else running, the suite was clean, which is the result in the table. No test was changed.

**Measurements are current.** No file under `src/lib/currencywars`, `src/components` or `src/app`, nor the calibration script, changed after `c7529fd`, the code of the independent v-seed check and the final browser timings. The final cohorts were played on `0d941a8`. From there to `c7529fd` the battle code changed only by exporting `planetActivates`; the other changes are in advice (`advisor.ts`), the report notice (`RunSim.tsx`) and summary fields in the calibration script. So `calibration-stage3-final.json` and `calibration-stage3-check.json` describe the release.

Nothing was tagged, pushed or published.
