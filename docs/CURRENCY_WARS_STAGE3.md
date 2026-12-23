# Currency Wars 3.0, stage 3: Ultimates, win odds, balance and the 3.0.0 release

This document records the work of stage 3 by Claude: measurements, Energy, the interface, tuning and the release.
The checks by Codex (the test split, odds, kit size and the independent check) are in
[CURRENCY_WARS_STAGE3_CHECKS.md](CURRENCY_WARS_STAGE3_CHECKS.md). The code the stage starts from is `4eb808d`.

## Starting measurements

### What is measured, and how

`scripts/cw-calibrate.ts` holds a scripted player and the sums over its runs. `src/lib/__tests__/cw-calibration.test.ts`
tests the player offline. Behind environment variables it also plays cohorts on a local snapshot, a step that is never
part of a normal test run. The player:

- Before every fight, takes the first option of any pending choice (Good Fortune Token, Exclusive Endorsement, Aha's
  template).
- Follows the test fixtures' buying policy, unchanged (`prepare` in `fixtures/cw/packs.ts`):
  - buys Experience while below level 8 and holding at least the Experience cost + 6 gold;
  - buys every Store slot that leaves at least 4 gold;
  - moves bench characters to a free slot of their wiki position;
  - opens every Crystal Ore;
  - equips items from the bag on the first deployed character holding fewer than 3.
- Takes the first option of every other choice: Environment, Tea Break, Plot Armor, Strategy and Supply. It plays
  every Encounter easy.
- Has three policies:
  - **arranged**: the above, then `autoArrange` before every fight;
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
- On `PACK` the "unarranged" and "passive" runs are identical, state for state, to the fixtures' `autoplay(seed)` and
  `autoplay(seed, …, false)`.
- `autoArrange` runs once before each fight in "arranged" and never in "unarranged".
- Both ways of counting agree on real fights.
- Penalties come off the countdown left.
- A run whose fight cannot start stops there and counts as a run, not as a completed one.
- The 95% Wilson intervals are correct.
- A stopped batch resumes without playing a run twice.

### Commands

The commands run from the repository root in Git Bash, like the coordinator's test command. The snapshot is never
copied into the repository: the results live in `.cw-data/`, which git ignores. Only the derived summary
`src/lib/__tests__/fixtures/cw/calibration-stage3-before.json` is committed.

```sh
V='node --import data:text/javascript,globalThis.__dirname=process.cwd() node_modules/vitest/vitest.mjs run --configLoader runner src/lib/__tests__/cw-calibration.test.ts'
# 2.0.1's code, from its tag (0a6eecc), once:
mkdir -p .cw-data/v201 && git archive v2.0.1 src/lib | tar -x -C .cw-data/v201
# Today's code and 2.0.1's on the same roster (CW_CALIBRATE=<snapshot.json>, or STAGE2_PACK for the offline roster):
CW_CALIBRATE=STAGE2_PACK CW_CALIBRATE_OUT=.cw-data/cal-s2a.json $V -t local
CW_CALIBRATE=STAGE2_PACK CW_CAL_CODE=.cw-data/v201/src/lib/currencywars CW_CAL_LABEL=v2.0.1 CW_CALIBRATE_OUT=.cw-data/cal-s2a.json $V -t local
# Filters: CW_CAL_RANKS=A0-1,A2-1  CW_CAL_SEEDS=s0-s99 (also tune0-tune99, v0-v99)  CW_CAL_POLICIES=arranged,unarranged,passive
# The committed summary from one or more results files:
CW_CAL_SUMMARY=src/lib/__tests__/fixtures/cw/calibration-stage3-before.json CW_CAL_INPUTS=.cw-data/cal-s2a.json CW_CAL_ABOUT="…" $V -t summary
```

On `STAGE2_PACK`, at the default five ranks, both policies and seeds s0–s99, a run takes 0.07–0.08 s on today's code
and 0.04 s on 2.0.1's. 1,000 runs take 73–77 s and 40 s.

The whole table was played twice, into `cal-s2a.json` and `cal-s2b.json`. The 2,000 runs were identical one for one,
and so were the two tables.

### The snapshot

No snapshot was in this worktree or any other on this computer. The one memory names
(`261223-a97ada/claude/.cw-data/…`, sha256 `a3f088c3…`) is gone. Acquisition was requested once through
`propose_action` (`act_888eb42cb6`, the existing "acquire dated CW snapshot" test with `CW_ACQUIRE=approved`). It was
**still waiting for the human when this section was written**, so every number below is on `STAGE2_PACK`, the offline
roster that has ability pages.

**Not measured on the real 60-character roster**, and so not reproduced:

- the brief's four columns ("2.0.1" and "Now", with and without arranging);
- its Ultimates per fight (0.89 → 0.02 at A0-1, 2.19 → 0.23 at A6-1);
- the real roster's Boss-versus-Combat rates.

Once a snapshot is approved, the commands above with `CW_CALIBRATE=<path>` fill them in, and this section gets a
second table.

### Results on STAGE2_PACK (seeds s0–s99, 100 runs per cell, 95% Wilson intervals)

| Rank | Now, arranged | 2.0.1, arranged | Now, unarranged | 2.0.1, unarranged |
| --- | --- | --- | --- | --- |
| A0-1 | 96% (90–98) | 74% (65–82) | 92% (85–96) | 34% (25–44) |
| A2-1 | 91% (84–95) | 58% (48–67) | 79% (70–86) | 25% (18–34) |
| A4-1 | 75% (66–82) | 31% (23–41) | 66% (56–75) | 11% (6–19) |
| A6-1 | 52% (42–62) | 15% (9–23) | 39% (30–49) | 5% (2–11) |
| A8-1 | 27% (19–36) | 4% (2–10) | 24% (17–33) | 0% (0–4) |

Every run completed: 100 of 100 in every cell.

#### Ultimates per fight, arranged (Reward fights left out)

| Rank | Now: Combat / Strategy / Encounter / Boss | 2.0.1: Combat / Strategy / Encounter / Boss |
| --- | --- | --- |
| A0-1 | 0 / 0 / – / 0 | 0.38 / 0.36 / – / 0.91 |
| A2-1 | 0 / 0 / 0 / 0.003 | 0.56 / 0.50 / 0.45 / 0.99 |
| A4-1 | 0.002 / 0.003 / 0.007 / 0.004 | 0.60 / 0.55 / 0.52 / 0.98 |
| A6-1 | 0.002 / 0.004 / 0.008 / 0 | 0.64 / 0.59 / 0.61 / 0.99 |
| A8-1 | 0.006 / 0.008 / 0.009 / 0 | 0.66 / 0.69 / 0.67 / 0.94 |

Averaged over all non-Reward fights, arranged, it is 0 to 0.006 now and 0.48 to 0.71 in 2.0.1. Unarranged gives the
same picture: 0 to 0.006 now, 0.52 to 0.69 in 2.0.1. A0-1 has no Encounter column because the player meets no
Encounter there.

#### Countdown left at the end, arranged (average Action Value left / average countdown)

| Rank | Now: Combat | Now: Boss | 2.0.1: Combat | 2.0.1: Boss |
| --- | --- | --- | --- | --- |
| A0-1 | 18.0 / 125 | 59.2 / 160 | 19.8 / 251 | 21.1 / 321 |
| A4-1 | 11.4 / 125 | 54.1 / 161 | 11.3 / 253 | 12.0 / 324 |
| A8-1 | 7.1 / 128 | 45.4 / 164 | 7.1 / 263 | 9.9 / 334 |

2.0.1's countdowns are about twice today's. This is the doubled clock that stage 2 corrected (defect 10).

#### Boss versus Combat, win rate per fight by plane, arranged

| Rank | Now: P1 Combat / Boss | P2 | P3 | 2.0.1: P1 Combat / Boss | P2 | P3 |
| --- | --- | --- | --- | --- | --- | --- |
| A0-1 | 83% / 97% | 81% / 98% | 94% / 100% | 95% / 86% | 52% / 62% | 67% / 22% |
| A4-1 | 59% / 91% | 55% / 96% | 69% / 93% | 68% / 65% | 32% / 36% | 36% / 9% |
| A8-1 | 35% / 75% | 30% / 93% | 54% / 83% | 38% / 34% | 20% / 19% | 30% / 20% |

The committed summary has the fight counts and the other ranks.

### What these show, and how they compare with the brief

- **Ultimates have almost vanished.** This is reproduced on this roster: at most 0.009 per fight at any rank and
  node kind today, against 0.36 to 0.99 in 2.0.1. The brief's real-roster figures (0.89 → 0.02 at A0-1) say the same.
  Today's few casts are in Encounter and Strategy fights more than in Combat ones, and rise with the rank. I have not
  traced which Energy source gives them.
- **Boss nodes are easier than the Combat nodes before them.** This is reproduced: today every plane's Boss win rate
  is above its Combat rate at every rank (P2 at A8-1: 93% against 30%). A Boss fight ends with 45–59 of its 160 Action
  Value left, against 7–18 of 125 for Combat. In 2.0.1 Boss fights ended as close to the end of their clock as Combat
  fights did, and from Plane 2 on were as hard or harder.
  - **Survivor bias:** the per-plane rates are for the runs that got there, so later planes have fewer, stronger
    boards. Plane 1 has no such bias: all 100 runs fight its Boss. There, Boss is easier than Combat by 14 to 40 points.
- **Clear rates are not comparable with the brief's table.** `STAGE2_PACK` is a test roster with pages, not the real
  one: 23 characters, each with a fixture page written for stage 2's reader. 2.0.1's reader never
  saw those pages.
  - On it, today's code clears far more than 2.0.1's: 96% against 74% at A0-1, 27% against 4% at A8-1. On the real
    roster the brief measured the two at the same level (99% against 100%, 69% against 74% at A4-1).
  - I have not measured why they differ here. A likely reason, not verified, is that stage 2's reader reads much more
    of these pages than 2.0.1's did.
  - So this roster cannot reproduce the 2.0.1 column, and it must not be used to tune toward it. The reproduction of
    the brief's table, and the explanation of any difference, wait for the snapshot.
- **Margin of error.** 100 runs give a 95% interval about ±10 points wide at 50%, and about ±4 near 95% (see the
  intervals above). That is wider than the ±5-point target. The tuning set (tune0–tune99) and the report set (s0–s99)
  are separate, so noise fitted on one shows on the other.
- **The targets are a judgement.** Within about 5 points of the 2.0.1 column with `autoArrange` at A0–A6, and A8 below
  5%, are a judgement, not data from the game. Nothing here was checked against real Currency Wars fights.

### Questions for the human

Both were asked once, through `propose_action`, at the start of the stage:

- `act_cd631eaf09`: from a 4.7 recording, Ultimates and countdown left in ordinary Plane 1 and Plane 2 Combat nodes.
- `act_2d838d859d`: should the Express cap (`EXPRESS_ASSUMED.expressCap` 1.5) limit Forward IV?

No answer had arrived when this section was written. Without one, the Energy task picks its values from the listed
Ultimate costs and the countdowns and labels them ASSUMED, and the Express cap stays as it is.
