# Development progress log

## 2026-11-25 · Session 1 (Phases 1–8 foundation)

### Decisions confirmed with you
- Keep code in a GitHub repo you create (name pending; local commits until then).
- Game data downloaded on demand from StarRailRes; nothing bundled.
- IndexedDB-only storage.
- Enka.Network showcase sync built, opt-in.
- Companion is **Silver Wolf** (replaces Pom-Pom), commenting everywhere in her voice.

### Completed
- Research: StarRailRes format and coverage (v4.7.0), HSR Scanner v4 format, UIGF v4/SRGF v1, Enka API rules.
- Warp engine: published rules, calibrated soft-pity model, exact DP planner, seeded simulator, Monte Carlo, history/pity/50-50 analysis.
- Relic engine: stat vocabulary, roll tables derived from game data, per-character scoring profiles with templates, potential projection.
- Materials engine: ascension + trace costs from game tables; original/enhanced kit separation (bug found and fixed on real data: 10 characters would have had doubled costs).
- Importers with keyed diff, manual-entry conflict protection, undo log and rollback; backup/restore/delete.
- All 19 navigation areas plus Import Center and Dev Status, functional with empty/loading/error states.
- Silver Wolf: data-grounded commentary on every page; local retrieval terminal with facts and sources.
- Docs 01–10.

### Verified against real data
- Silver Wolf Lv 80 base stats in-app: HP 1048 / ATK 640 / DEF 461 / SPD 107, and Incessant Rain Lv 80: 1058 / 582 / 463. These match the in-game values.
- Game-data download of 25 files (~5 MB) through the browser with validation: 99 character entries (94 playable), 172 Light Cones, 64 relic sets, 1,993 achievements.

### Test results
- `pnpm typecheck`: pass · `pnpm lint`: pass · `pnpm build`: pass (25 routes)
- `pnpm test`: **70/70 passed** (12 files)
- `pnpm test:e2e`: **9/9 passed** (desktop + mobile), stable over repeated runs

### Known limitations
See docs/08-roadmap.md → "Cannot currently be implemented".

### Next
See docs/08-roadmap.md → "Next tasks".

## 2026-11-25 · Session 1, part 2 (your feedback)

### Completed
- **Silver Wolf's voice rewritten** to match her in-game texts (your screenshots): short bursts as separate Messages-style bubbles, shorthand, "just pull" streak. Bubbles type in one by one on every page; terminal redesigned as her Messages window with her signature.
- **Build ratings (D → WTF with −/+)** on the character page: total stats (verified against your in-game build card within rounding), a graded card per relic with roll markers, overall rating, "what this build lacks", her stat-match recommended build, and saved guide builds checked ✓/✗ against your gear. Relic Database cards show the same letter grades. Terminal: "rate my builds".
- **Claude chat** (your choice "use whatever fits"): `claude-opus-5-5`, streaming, low effort for snappy texts, server-side refusal fallbacks, prompt-cached persona, API key server-side only, minimal facts block.
- **HoYoLAB Battle Chronicle sync** (your choice "add it"): read-only; stats, real-time note (Trailblaze Power, Daily Training, SU weekly, Echo of War, assignments) shown on the dashboard, Memory of Chaos / Pure Fiction / Apocalyptic Shadow into Endgame history; cookies only in `.env.local`; CAPTCHA never bypassed.
- **MIT licence** (your choice "whatever you like"), `.env.example`, docs 04/05/06/08/09 updated, new doc 11.

### Test results
- typecheck ✓ · lint ✓ · build ✓ · unit **87/87** · E2E **9/9** (repeat runs stable)

### Blocked
- Push: `bendroflumethiazide/Silver-Wolf-Bot` doesn't exist on GitHub yet, and this session can't create repos.

## 2026-11-25 · Session 1, part 3 (desktop app)

### Completed
- **Warp tracker is now a button** (your request): **Open Warp Tracker** opens [Star Rail Station](https://starrailstation.com/en/warp#import) from Warp, Import Center and Dashboard. The internal history tracker and UIGF/SRGF/CSV importer were removed. You enter your current pity and 50/50 guarantee per pool (My pity tab); the planner, dashboard objective and Silver Wolf use it.
- **Silver Wolf as family** (your request): a phone button at the bottom right opens a chat with her on every page; small talk (greetings, late-night nagging, "I'm tired", jokes, thanks, bye...), "what should I do today?", build ratings, pull advice. Settings in the chat: she's your little sister, big sister or daughter, and what she calls you. Strictly familial in local lines and in the Claude prompt. History is saved per profile; she greets you when you come back after a while or something urgent is up. The full-size chat (/terminal) shares the same thread.
- **Desktop app**: Electron, Windows installer + portable exe, Linux AppImage; secrets encrypted by the OS; local server on 127.0.0.1 only; external links open in your browser. GitHub Actions workflow builds the Windows installer on a Windows runner.
- **Bug pass**: API routes reject cross-site requests (and non-loopback Hosts in the desktop app); exact-origin checks for navigation and IPC; repeated small-talk replies varied; packaged-server layout fixed (electron-builder was dropping the server's `node_modules`).

### Test results
- typecheck ✓ · lint ✓ · build ✓ · unit **90/90** · E2E **10/10** against the standalone server the desktop app ships · packaged Linux app smoke-tested (window opens, tracker button, secrets save/remove, server restarts and exits cleanly).

### Not possible here
- NSIS installer: needs Windows (Wine crashes in this sandbox), so the release workflow builds it. The portable exe built here has the default Electron icon for the same reason.
- macOS build: needs a Mac.

## 2026-11-26 · Session 1, part 5 (Prydwen/Fribbels-style overhaul, 1.2.0)

### Completed
- **Community builds (Fribbels, MIT):** substat weights, main stats, relic/ornament sets, teammates and default Light Cone for 96 characters, extracted by script at a pinned commit and validated against game data. Default scoring profile; picture build box on every character page (owned or not); Silver Wolf answers "how do I build X?".
- **Prydwen-style UI:** plain-language menu groups, Home hub with image cards and next steps, Guides hub (own text), Endgame hub, compact Silver Wolf comments, icon filters, "How this works" folds.
- **Enemies with pictures** (HSR Wiki, ~270, type and weakness filters), bigger NPC portraits, **Codes** tracker.
- **Simulated Universe run simulator** (blessing Path/rarity decoded from ids; stated assumptions for odds) and **Currency Wars simulator** (wiki characters, bonds, shop odds; live bonds, gold, shop practice).
- **Fribbels save import** in the Import Center.
- Bugs found and fixed on the way: nested wiki template text lost in cleanup; date-dependent small-talk test; enemy names matched inside other words.

### Test results
- typecheck ✓ · lint ✓ · unit **136/136** · E2E **11/11** on both the server build and the static web edition; phone-width checks for every new page; live downloads checked (enemies 269, Currency Wars 60 characters / 36 bonds).

### Not possible / limits
- Prydwen blocks automated access (Cloudflare) and its content isn't licensed, so nothing is copied; the user supplied screenshots for layout reference.
- SU offer odds and Currency Wars shop slot counts aren't published; the simulators state their assumptions.

## 2026-12-24 · 3.0.0 Currency Wars 3.0

A rebuilt battle core for the Currency Wars simulator, and everything that rests on it: characters, rules, Ultimates, odds, the advisor and difficulty. It was built in five stages by Claude and Codex, each change reviewed by the agent that did not write it. The working notes are `docs/CURRENCY_WARS_STAGE1.md`, `STAGE2.md`, `STAGE3.md` and `STAGE3_CHECKS.md`. Every figure below is from the simulator. **Nothing here was checked against real Currency Wars fights.**

### Stage 1: the battle core
- 2.0.1 was recorded untouched first (`baseline-2.0.1.json`, its saves and the stage 1 measurements stay byte-identical).
- A fight is assembled in one place (`fight/assemble.ts`) and played on **one forward-only clock**. Every effect has an owner.
- Combat stars, eligibility and Store stats are resolved once. Elation and Aha, the Express and the other helpers, targets, Lucky Strike, protection and overkill play on the fight's own timeline (defects 1–14).
- Kit sizes are repeatable, from a bounded cache. Played battles settle the run from their events. **A run saved by 2.0.1 loads**, or is explained and ended cleanly.

### Stage 2: characters, rules and data on the new core
- **Countdowns follow the game.** 2.0.1's were twice as long.
- A node's kind (Combat, Strategy, Encounter, Boss) is kept apart from its enemy class.
- Abilities share one execution path, with corrected Counters and target rules. Every summon and memosprite acts on its own. Team buffs and enemy debuffs have real timing and real recipients.
- Trailblazer (Elation) and Evanescia are read from their own pages. Damage clauses and the Counter-related investments that can be supported are played.
- One coverage record generates the three documents: the roster audit, investment coverage, and missing and assumed.

### Stage 2b: the independent verification
- Codex checked the stage 2 result in nine tasks against the approved wiki snapshot (4.7, 60 characters, SHA-256 `a3f088c3…`): the baseline, wording, Certified Banger hits, coverage labels, investment grants, every claim id, all 370 investments read and unread, and per-hit mutations.
- All eight review objections were reproduced and then answered. "Simulated" in investment coverage became "Read in full": it is the parser's reading, not a tested result.

### Stage 3: Ultimates, win odds, kit size and the page
- **Ultimates came back.** On the halved countdowns the old generic Energy left characters casting about 0.07 Ultimates per fight at A0. The generic gains now map 2.0.1's Energy onto the shorter clock: a fight starts at 0.8 of the cost, +60 per action and +20 per hit taken. All three are ASSUMED.
- **Kit size is estimated smoothly** across Energy and SPD thresholds, through an exact bounded cache. On the real roster, the largest change in kit ratio across an SPD boundary is 12.5, against 788 with a single sample (`CW_KIT_SWEEP`).
- **Odds:**
  - for an ordinary fight, the preparation strip and the fight report give the same win chance from the same 40 replays;
  - Trotters are rolled apart from a fight's own luck. Where they can appear, the strip mixes both outcomes, because the roll stays hidden until the battle. The report replays knowing whether they came, so the two can differ (on two offline test boards, 47.5% on the strip against 100% in the report when Trotters came, 45% against 32.5% when they didn't);
  - the advisor looks past Reward nodes, keeps the same luck for every option and gives no 0% on an empty board.
- **Enemy strength, explained on the page:** the wiki's HP boost and the ASSUMED applied value sit side by side, each with its source.

### Stage 3b: difficulty, the independent check and the release
- **Boss nodes are tougher.** `MODEL.kind.boss` went 1.2 → 1.6, with Combat at 0.95 and `hpScale` kept at 1.08 (all ASSUMED). The factor sizes enemy HP only; enemy ATK is unchanged (Plane 1 Boss: 26,277 → 35,035 HP). This was the human's decision, because Boss nodes had been won more often than Combat nodes.
- The Energy values and the Express cap (1.5) stay as they are. No numbers from real fights are available.
- **Codex's challenge** found and fixed two defects:
  - Planet of Entertainment advice on a Reward node;
  - a Trotter notice that credited Bubble Wolf without evidence.
- Each stage 3 regression was shown to fail on the old behaviour: 65 distinct failures from 40 restored faults.
- **The correction:** the stage 3 brief's real-roster table and its target of 100/97/74/31 came from a player that stopped equipping at the starting wrench. They are wrong and are no longer used.

### Clear rates (real wiki roster, simulated)
The player buys and equips. "Arranged" uses Strongest line-up (`autoArrange`); "unarranged" does not. Each cell is the percentage of runs cleared, with its 95% Wilson interval.

| Code | Policy | Runs per rank | A0 | A2 | A4 | A6 | A8 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2.0.1 (`0a6eecc`) | arranged | 200 (s0–s99, z0–z99) | 100 (98.1–100) | 99.5 (97.2–99.9) | 93.5 (89.2–96.2) | 49.0 (42.2–55.9) | 4.0 (2.0–7.7) |
| Start of stage 3 (`4eb808d`) | arranged | 100 (s0–s99) | 100 (96.3–100) | 99 (94.6–99.8) | 91 (83.8–95.2) | 32 (23.7–41.7) | 4 (1.6–9.8) |
| **3.0.0** | arranged | 200 (s0–s99, z0–z99) | 100 (98.1–100) | 99.5 (97.2–99.9) | 89.0 (83.9–92.6) | 45.0 (38.3–51.9) | 6.0 (3.5–10.2) |
| 3.0.0 | arranged | 100 (v0–v99, independent) | 100 (96.3–100) | 98 (93.0–99.4) | 89 (81.4–93.7) | 50 (40.4–59.6) | 2 (0.6–7.0) |
| 3.0.0 | unarranged | 100 (s0–s99) | 70 (60.4–78.1) | 48 (38.5–57.7) | 22 (15.0–31.1) | 2 (0.6–7.0) | 0 (0–3.7) |

- **Character Ultimates per fight**, arranged, Reward fights left out, A0/A2/A4/A6/A8:
  - 2.0.1: 0.83/1.17/1.64/2.30/2.47;
  - start of stage 3: 0.07/0.10/0.21/0.27/0.38;
  - 3.0.0: 0.81/1.17/1.63/2.32/2.55.
- **The target is the human's judgement, not data from the game:** arranged within about 5 points of 2.0.1 from A0 to A6, and A8 below 5% within its margin of error.
  - **It is met within the margins.** A0–A6 are within 5 points of 2.0.1, whether compared with the brief's figures or with 2.0.1 measured on the same seeds. The largest gap is A4 (−4.5).
  - **A8 is the closest call:** 6.0% on 200 runs, but its interval includes values below 5%. 2.0.1's own A8 interval also straddles 5%.
- **The brief's own figures differ slightly.** The human measured outside the repository, with another corrected player. Those figures (2.0.1 100/98.5/93/45/3) lie inside every interval above, but the same-seed differences are unexplained: that player's code and traces aren't available. The difference between versions agrees within 0.5 points.
- Sources: `calibration-stage3-reference.json`, `calibration-stage3-final.json` and `calibration-stage3-check.json` under `src/lib/__tests__/fixtures/cw/`. They are reproducible with `scripts/cw-calibrate.ts` and `cw-stage3-independent.test.ts`. The release test checks the announcement's numbers against them.

### Boss against Combat, on identical boards
- **Planes 1 and 2:** with 1.6 the Boss is level with Combat or harder, within noise. On the independent seeds at A6, paired on identical boards: −2.3 and −5.8 points, both intervals including zero.
- **Plane 3 Bosses are still won more often than Plane 3 Combat on identical boards.** Each prepared squad was replayed against both kinds with the same 40 seeds:
  - A6: +9.2 points (95% interval −1.9 to +19.8, from 82 runs and 206 boards);
  - A2: +11.3 (+6.6 to +16.3);
  - A4: +16.3 (+10.3 to +22.4).
  
  The gap is largest against the last Combat of the plane, the one with Elites.
- **Selection explains only part of it.** Counted over all runs, Plane 3 Combat looks harder still, because runs that fall early pull its rate down.
- As decided, this is **reported, not tuned away.**

### Page timings (final code)
- **Node harness, seven repetitions on a Ryzen 5 5600X** (medians in ms; win chance = team power plus 40 trials, advisor = 24 trials per option):

  | Roster | Win chance, cold | Win chance, warm | Advisor, cold | Advisor, warm |
  | --- | --- | --- | --- | --- |
  | Offline roster | 19.5–24.7 | 8.5–11.4 | 94–109 | 74–96 |
  | Real 60-character roster | 170–192 | 14–29 | 322–416 | 139–262 |
- **Production browser** (Edge 159; median / max over five repeats; desktop at 1× and Chromium's 4× CPU throttling):

  | Roster | Change one slot, 1× | Change one slot, 4× | Ask the advisor, 1× | Ask the advisor, 4× |
  | --- | --- | --- | --- | --- |
  | Fixture | 31 / 59 ms, no Long Task | 165 / 177 ms | 97 / 122 ms | 526 / 541 ms |
  | Real roster, A8 Plane 3 Boss | 63 / 95 ms | 318 / 388 ms | 280 / 295 ms | 1,689 / 1,809 ms |

  The real-roster reload to the first win chance takes 775 ms at 1× and 2,846 ms at 4× (medians).
- **Known follow-up:** at 4× the real roster crosses stage 3's threshold for reconsidering background work. The advisor is the first candidate. No worker was added. No physical phone was measured.

### Verified (release check on the final tree, `a2944da`, 2026-12-24)
Commands and details are in `docs/CURRENCY_WARS_STAGE3.md`, "Release check (3.0.0)".
- **Typecheck and lint** (`tsc --noEmit`, `eslint src`, the package's `typecheck` and `lint` scripts) pass.
- **Offline suite:** 72 files, 1,167 passed, 67 skipped. The skipped tests need the snapshot or an opt-in variable.
- **Full suite on the approved snapshot, with `CW_DOCS_CHECK=1`:** 72 files, 1,242 passed, 10 skipped (opt-in recording and measurement runs), exit 0, 311 s. This includes the 370-plan investment audit and the generated-documents check.
  - The first attempt also passed every test but exited 1, on Vitest's "Timeout calling onTaskUpdate". A `next build` was running alongside it. Rerun alone, it was clean.
- **Version 3.0.0:** package.json, the announcement, Dev Status, the browser test's title and the kit summary agree (`cw-stage3-release.test.ts`, `teams-kits-summary.test.ts`). The release test also checks every number in the announcement against the committed summaries.
- **Same seed, same run, and no clock or `Math.random` in the simulation.**
  - The 500 runs the two final cohorts share are identical fight by fight. The 1,000 independent v-seed runs replayed exactly in a second process.
  - Replay tests pass in the suites: cohorts, the calibration player, Energy and Plot Armor save/load.
  - The only `new Date()` under `src/lib/currencywars` is the download timestamp in `sim.ts`.
- **2.0.1 saves:** `cw-saved-run.test.tsx` passes (12 tests). The 2.0.1 preparation board opens unchanged and plays on; the old result is not replayed or paid again; the unusable save is explained, cleared without granting orbs, and a new run can start.
- **Frozen files are byte-identical to the starting tree `5eac971`** (same git blobs): `baseline-2.0.1.json`, the three 2.0.1 saves, `clear-rates-stage1.json`, `clear-rates-stage2-final.json`, `clear-rates-stage2-countdown.json`, `coverage-before.json`, `golden-stage2.json` and the earlier stage 3 summaries. The working copies differ only by the CRLF line endings Windows checkout adds.
- **Production build:** `next build` compiled in 24.6 s and passed lint, the type check and generation of all 31 pages. It then **failed at the standalone copy**: `EPERM: operation not permitted, symlink` (the final error is on `@next/env`; react, next and @opentelemetry/api were refused too). Standalone packaging, and so the desktop app's server, is **unverified** on this computer.
- **Browser tests:** desktop and mobile projects from `playwright.config.ts` on a `next start` production server: **17 passed**, 1 skipped (the opt-in timing test, measured separately at the stage 3b challenge). This used two fallbacks:
  - the configured standalone server doesn't exist (EPERM above), so the tests ran against `next start`;
  - Playwright's own Chromium isn't installed here and downloading it needs network access, so the tests ran on the installed Edge 159 through a git-ignored config that changes only `channel`.
  
  The `local-ai` project (WebGPU) was not run.
- **Measurements are current.** No simulation, page or calibration-script file changed after `c7529fd`, the code the independent check and the browser timings measured. The final cohorts' battle code (`0d941a8`) differs from it only in advice and display.
- **Nothing raw is tracked:** no snapshot, `.cw-data/`, `.next/`, `test-results/` or scratch output is in git.
- Not tagged, pushed or published.

### Still assumed or missing
- **Every value says where it comes from:** VERIFIED (the HSR Wiki), ASSUMED (chosen by the simulator), NOT PLAYED (read, but no fight plays it) or MISSING (no data). See `docs/CURRENCY_WARS_MISSING_AND_ASSUMED.txt` and the roster audit.
- **ASSUMED:**
  - the generic Energy (0.8 / 60 / 20) and the Express cap (1.5);
  - the Boss and Combat strengths (1.6 / 0.95) and enemy HP scale and growth (1.08 / 0.36);
  - the interpolated kit size, the wave sizes, and the moves the wiki leaves out.
- **Not checked against real fights:** no real Currency Wars fight was observed. The difficulty target is a judgement.
- **Unexplained:** the small same-seed differences from the human's external figures (see above).
- **The parser's limit:** investments and Data check show how much of each plan the run parser reads. A full reading doesn't prove every effect works in a fight.

## 2026-12-03 · 2.0.1 Damage forms the move reader skipped

### Why
2.0.0 said "19 of 60 characters have no damage numbers on their page". That was wrong. Only 4 pages have none and 4 more deal Elation DMG only (played by the Elation engine). The rest had numbers in forms the move reader skipped, so those characters fought with a typical kit when their page said otherwise.

### What the reader plays now (`moves.ts`, verified wiki text)
- **Memosprite skills** as their owner's turn: the memosprite's own SPD and its Max HP share (Evernight's Evey at 50% Max HP; Robin • Summeretto's Summer Songbirds at 70%), with counts from the page ("for every 4 Memoria held", "for each point consumed").
- **"ATK × (0.3 × Break Effect + 300%)"** (Firefly's Ultimate): the Break Effect part grows with the attacker's own.
- **"True DMG equal to X% of the original DMG"**: Cyrene's Zone and Huohuo's Spiritscorch add that share to the squad's damage; Aglaea's follows her Joint ATK.
- **Break DMG on an already broken target** (Boothill).
- **A partner's follow-up** (Cerydra's "Military Merit"), **extra hits after each attack** (Anaxa, Aventurine's jackpot), **"deals DMG 3 times… each hit deals"** and per-hit extras (March 7th (The Hunt)), **"Finally…" / "Starting from the 4th hit…"** tails of a Follow-Up ATK or Counter (Xueyi, Dan Heng • Imbibitor Lunae), "Additional DMG of X's Type equal to…", and hits "at the start of each wave".
- **A Follow-Up ATK paid for with points from the character's own Skill** comes every Nth turn of their own (Black Swan: every 5th), not after every action.
- "All other targets" is the main target's neighbours, not the main target (Dan Heng • Imbibitor Lunae was too strong).

### Rules that changed
- A page that leaves out the main attack now counts as **at least a typical kit**. Without this, reading one more sentence from such a page made the character weaker than reading nothing.
- **Enemy HP scale 0.95 → 1.08**, because squads deal more of their real damage. Bot clear rates over 100 runs each: A0 98%, A2 93%, A4 63%, A6 16%, A8 0% (2.0.0: A2 87%, A4 66%, A6 14%).

### Result on today's wiki data
- **50 of 60 characters** fight with their own damage numbers (41 before). Typical kit: Himeko • Nova, Bailu, Sunday, The Herta (no damage numbers on the page); Aeon ★ Aha, Aventurine • Waveflair, Silver Wolf LV.999, Sparkle (Elation only); Acheron, Hyacine (numbers in a form the reader can't play).
- The Data check now says which of those three reasons applies, and counts the damage sentences nobody plays (30 on 20 pages). The roster audit lists each with its reason.

### New document
- `docs/CURRENCY_WARS_MISSING_AND_ASSUMED.txt`: everything the simulator is missing, doesn't play or assumes, generated from the code and today's data: characters on the typical kit, partly read kits, the 30 unplayed damage sentences, 156 ability sentences with no effect (68 of them real effects with amounts), unsimulated plans, readings of unclear wiki text, every assumed number printed from its source file, missing pictures, features not built, and what was never checked against the game.

### Found while writing it, not fixed in this version
- **68 ability sentences with an amount aren't played** by the buff reader (`kits.ts`), mostly because of wording it doesn't recognise ("Increases DMG taken by all enemy targets by…", "Gains "Aria": Increase DMG dealt by the ally squad by…"). They are listed in section 1.5a of the new document. Fixing them needs another balance pass.
- Rows that only work with the "Summon" Bond: their damage is never played, but their squad buffs are read as always on.

### Verified
- 332 unit tests (12 new for the forms above), lint and type-check pass. 15 on-screen scenarios pass on the server build and on the static (web) build.
- Scripted sweeps on today's wiki data, rerun on this version: all 60 characters at every star and position, all items and 100 recipes, all 370 plans in a bot run each, Plot Armor, all 43 affixes, 36 Bonds, companion variants, 604 battle replays, 68 rank steps, 150 random runs (14,387 actions): no crashes, no broken states, and the same review items as 2.0.0.

## 2026-12-03 · 2.0.0 Currency Wars rework

A rework of the simulator's three weakest parts: how battles are decided, how the board is used, and how the wiki data is trusted. It follows the game's rules and numbers as far as the wiki gives them; the interface is this app's own, not a copy of the game's screens.

### 1. Battle core 2: moves from the wiki's own numbers (`moves.ts`)
- Each character's ability table on the wiki is compiled into moves: multipliers for the character's star level, targets (one enemy, adjacent, all, random, split evenly), hit counts ("N instances"), Follow-Up ATK with its trigger and per-turn cap, counters, DoT, and one-time hits on entering combat. Shields and heals are not counted as damage.
- The engine plays those moves turn by turn. A character whose page says "200% to all enemies" now does exactly that, instead of a generic attack scaled by a strength number.
- **41 of 60 characters** had damage numbers this version could play. The other 19 fought with a typical kit, and their card said so. (This line first said those 19 had no damage numbers on their page. That was wrong for 10 of them: the numbers were there in forms the reader skipped. 2.0.1 below reads them.)
- Kit size relative to the median kit is clamped to 0.5×–3× so one outlier page can't decide a run.

### 2. Board tools
- Drag and drop for characters, items and shop cards (tapping still works on phones). Undo with a button or Ctrl+Z; it is cleared whenever dice are rolled, so it can't be used to reroll.
- **Strongest line-up** arranges the squad; **Ask the advisor** tries each affordable purchase, Experience, each item on your strongest characters and each craftable pair, replays the next fight with fixed seeds for each, and lists what actually raises the win rate.
- Team builder **test bench**: win rate, share cleared and falls on every plane for a team at a chosen rank and level.
- **Challenge links** (`?seed=…&rank=…`) and a **daily challenge** seed give everyone the same run.

### 3. Data check (`catalog.ts`)
- When data is downloaded, every Investment Environment and Strategy is read by the same parser a run uses and recorded with what it does and what it can't; characters, equipment, recipes, Bonds, rank steps and opponents are cross-checked. A "Data check" button in the header shows the result.
- Honest scope: the run still reads plan text with one parser. A full rewrite of that parser into stored data was judged too risky for no visible gain; instead it is now validated against every plan on every download.

### What the data check and the final sweep found
- **Two character pages were silently missing.** Pages that only point to another page (March 7th (The Hunt), Trailblazer (Elation)) came back empty from the batch download and were treated as "no page", so those characters fought with a typical kit. All 60 pages load now. (Earlier notes said Evanescia and Trailblazer (Elation) had no wiki page. Both have one and both are read now.)
- **Index Funds** (13 Environments): the wiki lists the characters you can start with and pictures the basic equipment. Both are now read and used. Before, any member of the Bond and a random piece were given, and the picture left "80px" at the end of the text.
- **Imploding Singularity**: the wiki's Equipment page gives its stats (10% On-/Off-Field Strength, Lucky Strike Rate, Lucky Strike DMG, SPD and DMG Amplification) and rules (+2% after a Perfect Clear, −5% after failing). These replace the earlier estimate (+3% strength per stack).
- A name with a template option glued to it on the wiki ("Yunlitype=…") is cleaned.
- Data format 5: the app asks for an Update once, so everyone gets the corrected data.

### Verified
- 320 unit tests, lint and type-check pass. 15 on-screen scenarios pass on the server build and on the static (web) build.
- Sweep on today's wiki data: all 60 characters at every star and position (360 cases), all items and 100 recipes, all 370 plans in a bot run each, Plot Armor, all 43 affixes, 36 Bonds, 47 companion variants, 615 battle replays, 68 rank steps, 150 random runs (about 14,000 actions): no crashes, no broken states.
- Bot clear rates (50 runs each): A0 96%, A2 84%, A4 70%, A6 12%, A8 0%.

### Assumed (labelled in the app and in code)
- `MOVES_ASSUMED`: HP and DEF scaling compared with ATK (2.2 and 1.2), a Follow-Up ATK every 2 ally attacks when the page gives no trigger, half of turns use an enhanced move, a typical attack for moves the page leaves out, star growth for kits without numbers, the 0.5×–3× kit clamp.
- `ENEMY_ASSUMED`: enemy HP scale and growth (calibrated so a sensible bot clears A0 almost always and A8 almost never). `ENGINE_ASSUMED`, `KIT_ACTIONS`, `AFFIX_ASSUMED`, `COMPONENT_ASSUMED`, `ITEM_ASSUMED`, `RULE_ASSUMED` as before.
- Index Funds: the text says one character and the list shows two; one of the listed is given. Imploding Singularity: "+2%" is read as percentage points on each stat, a won fight counts as a Perfect Clear, and the bonus can't drop below 0%.
- 11 rank-table values that dip below the step before are treated as slips on the wiki and smoothed.

### Not simulated
- 5 Strategies whose text gives no amounts (Holiday Giftbox, Talent Bundle ×3, Strength Through Setbacks) and 4 that are partly simulated (an item the wiki hasn't named). They are tagged in the Investments tab and listed in the Data check.
- A new wiki note says a 7-cost Aeon ★ Aha counts as 5-cost in the Store; it is shown on Aha's sheet but changes nothing here, because Aha does not appear in this simulator's Store.

## 2026-11-28 · 1.13.1 Currency Wars bug sweep

Every part of Currency Wars was pushed through the real engine on real wiki data by scripts, then clicked through in the browser.

### What was checked
- **Characters:** all 60, at 1/2/3 stars, On- and Off-Field, alone and in a squad, on Combat and Boss nodes (360 cases): strength, fight profile, kit, a simulated fight and a battle each.
- **Items:** all 126 (8 basic, 36 advanced and their privileged versions, 21 Emblems, 3 gems, 58 special items and consumables): picture, description, equip rules, stats, team strength before/after, a fight; all 100 recipes in the bag and on a character, both orders; every consumable used as intended; every Weapon Box, console and ore.
- **Plans:** all 72 Investment Environments and 298 Strategies picked in a full bot run each, with the run state checked after every step; every character or item a plan names was checked to arrive.
- **Plot Armor:** all 17 options on three protagonists, refresh prices, selling and benching a protagonist.
- **Enemy affixes:** all 43, alone on Combat, Encounter and Boss nodes (with their effect on the fight measured), and 300 random sets of four.
- **Bonds:** all 36 at every level (108 cases). **Voyage Companions:** all 47 variants, three runs each. **Advantage Layout:** each of the 43 nodes and all together. **Trailblaze Store:** all 42 goods.
- **Battle replay:** 617 fights: the viewer's replay always ends the way the result says.
- **On screen:** three whole runs clicked through in the browser (easy rank, hard rank, phone layout), every tab with every button clicked once on desktop and phone (all 43 Advantage nodes unlocked, every Roster row and Equipment cell opened), and all 60 character sheets at every star and ability tab (309 views each on desktop and phone): no errors, no "NaN"/"undefined" text, no broken pictures, no storage writes while idle.
- **Ranks:** all 68 rank steps (starting HP, Wrench, affix count, frenzied nodes, enemy boosts rising with the rank), the five run-level affixes, recommended equipment for every character.
- **Random play:** 620 runs, about 58,000 random actions (including nonsense ones and save/load round trips) with the state frozen against accidental mutation: no crashes, no broken states, no soft locks.

### Bugs found and fixed
- **Endless re-render and save loop during a run.** Once the Voyage Companion was revealed, the companion collection made a new object on every pass, so the run screen re-rendered and wrote to storage non-stop (constant CPU and battery use for as long as a run was open; found because the on-screen test run got slower with every node). It now changes only when the run adds something; an on-screen run that took up to 20 s per step now takes 0.2–0.5 s.
- **Plans lost their item.** The wiki writes `Obtains 1 "Lucky Star." The ally squad gains…`; the full stop inside the quotes hid the sentence break, so a rule for the second sentence swallowed the first. Lucky Star / Folding Knife / Peace Pistol Blessing, Rookie Veterans (2 Intern Projectors), Good Fortune Token: Prismatic (the first token), Complete Disassembly (Molecular Solvent), Diamonds Are Eternal (Red Gem) and Renegotiation: Gold (Basic Weapon Box) now give it. Intern Development Plan's unnamed item is now reported as not simulated instead of silently skipped.
- **Dan Heng • Permansor Terrae never joined** on real data: the wiki's character list has no entry for him, and the code looked him up there. He now joins Off-Field with the numbers from Dan Heng • Imbibitor Lunae's page.
- **Dan Heng • Imbibitor Lunae** was treated as usable Off-Field (the wiki lists "On/Off Field" because of Permansor Terrae), where he has no strength; he is On-Field only now, in auto-placement, the team builder, the roster and his card.
- **Aeon ★ Aha** arrived at 7-cost (the list's final cost); it now joins at 4-cost and ascends to 5 and 7.
- **Missed merges:** Plot Twist and Mr. Yang's Black Hole Turbulence could leave three copies of the same star unmerged; Turbulence also left components on a character who can't wear them.
- **Moving a character to a slot that doesn't exist** added a slot to the row (not reachable by clicking, but unsafe).
- **Rank table slips:** the wiki's table lists A6-7 and A6-8 with Plane 2/3 enemy values below A6-6's, and A3-3 with "SPD 4" and "ATK 10"; values that dip below the previous rank are now smoothed between their neighbours (11 values), so those ranks are no longer easier than the one before.
- **Phone layout:** Robin • Summeretto's long unbroken ability values made the Roster row and her character sheet wider than the screen.
- The Trailblaze Store's two Projectors had no picture.

### Checked and left as they are
- Evanescia and Trailblazer (Elation) have no wiki page; the five Plot Armor Bonds and seven Voyage Companions have no picture.
- "Stalled on Repeat" rarely triggers because enemies seldom reach 7 actions in a simulated fight; Emblem Codex still gives a random Emblem (the wiki doesn't say what it offers); Talent Bundle, Holiday Giftbox and Strength Through Setbacks stay "not simulated".

### Test results
- typecheck ✓ · lint ✓ · unit **300/300** (9 new regression tests) · E2E **14/14** on the server build and the static web edition.

## 2026-11-28 · 1.13.0 A real battle engine, enemies and affixes, kits as actions, the missing items

Done in six segments, each tested and committed on its own.

- **Battle engine** (`engine.ts`): the fight is simulated turn by turn and decides the result. Everyone acts every 10000 / SPD Action Value; Energy fills (30 per action, 10 when hit) and fires the card ability at its wiki Energy cost; enemies have Toughness and can be Weakness Broken; waves, boss phases (2, or 3 on the last plane), Ultimate Instant, knock-downs that cost countdown (15 Action Value, 35 from A3). Damage stays anchored to the wiki's Strength numbers: a character's kit changes *how* the damage arrives, and a reference fight (`profileFactor`) keeps the total the same. **Win chance** is the share of 40 replays of the same fight that are won.
- **Enemies** (`enemies.ts`): the wiki's difficulty table drives enemy ATK, HP and SPD by level (rank step + Strategy rarity: Gold +1, Prismatic +3; ×3 from A7). Enemies attack, bosses and elites use area attacks, and the squad can be knocked down.
- **Affixes** (`affixes.ts`): all 43 from the wiki, rolled from A2 (1/2/3/4 at A2/A4/A6/A8, one an Enhancement), shown on the run screen and applied in the fight; A5+ starts with 80 squad HP; frenzied nodes from A7; minimum progress on Boss (A3) and Encounter (A4) nodes.
- **Kits as actions** (`kits.ts`, `profiles.ts`): each character's ability text becomes a fight profile (card ability, area attacks, DoT, follow-up, counter, ramp, break, heal, shield, Energy for allies, action advance, HP cost, execute, taunt). The Roster tab and character card show "In a fight: …".
- **New items**: 6 Meal Components (The Grand Restaurant: today's menu at Bond 2 and 3, Star Rating scaling, the Bond 4 bonus); Silver Wolf LV.999's console on first deployment and at 2 and 3 stars with all 21 Hacking Components (Data Copier, Virus Firewall, Cracking Chip, Awesome Shades, Trotter Virus, the three Cartridges, Administrator Glo and its GM Console); Cipher's Coin of Whimsy; the Astropolis Privilege Card (recharges every 15 Store refreshes); Chimera Projector and Trick Snack (used on the Beast Garden).
- **Choices and gaps**: the Good Fortune Token, Exclusive Endorsement and Aha is Amused now ask you to choose; Network Ascension pays its rewards; Gift of Destiny's Surprise Box counts down and opens. Coverage: Environments **72/72**, Strategies **290/298** fully simulated.

### Assumed (the wiki doesn't give these; all are named constants)
- `RULES.cycles = 2`: the countdown is read as the node's Action Value × 2 cycles.
- `ENGINE_ASSUMED`: base SPD 100, ally HP, Energy per action / per hit, card ability ×3, Toughness, Break delay and DMG, area-attack shares.
- `ENEMY_ASSUMED`: enemy base SPD and ATK shares, `hpScale`, `hpExponent` (how much of the table's HP % counts), calibrated so a simple bot clears A0 ≈ 98%, A2 ≈ 93%, A4 ≈ 50%, A6 ≈ 10%, A8 ≈ 0%.
- `KIT_ACTIONS`: sizes of DoT, follow-up, counter, ramp, heal and shield where the ability text gives no number the engine can use directly.
- `AFFIX_ASSUMED`, `COMPONENT_ASSUMED`, `ITEM_ASSUMED`: Time Assassin chance, frenzy size, Trotter Virus chance (15% / 30%), the Astropolis card's first use (1), the GM Console's heal once per node, the console's choice of 1 of 3.
- `RULE_ASSUMED`: Network Ascension's rewards and +1 step, the Surprise Box's contents, 3 Aha templates.
- Evanescia and Trailblazer (Elation) have no wiki page yet (cost-median strength); Trick Snack has no listed source.

### Test results
- typecheck ✓ · lint ✓ · unit **291/291** · E2E **14/14** on the server build and the static web edition · balance on real wiki data over 40 seeded runs per rank: A0 98%, A2 93%, A4 53%, A6 10% cleared by a simple bot.

## 2026-11-27 · 1.12.0 Real pictures, Wrenches from the start, Weapon Boxes, battle realism

- **Pictures** (supplied by the owner from the HSR Wiki, `public/cw`, credited in THIRD_PARTY_NOTICES): every equipment piece, Emblem, gem, Trash Bag, consumable and Weapon Box; all 60 characters plus Peppy and Dan Heng • Permansor Terrae; 29 Bonds; Investment Environments and Strategies (Gold/Prismatic versions share their base picture, "X's Invitation" uses the X Emblem, "X Index Funds" the X Bond); 4 Voyage Companions; Gold Coin, Trailblaze Power, Phantasmal Orb; Punchline, Aha Instant, Astral Express. Privileged equipment gets a gold frame.
- **Disassembly Wrench, Precision Disassembly Wrench, Smelting Furnace** (wiki research): every match starts with a Precision Disassembly Wrench at A0–A5 and a Disassembly Wrench from A6-1 (difficulty table); Smelting Furnaces also come from Wishpower rewards, Master Smith and Aeon ★ Aha's 3-star 7-cost reward (30 Furnaces, 30 Wrenches). **Phantasmoon Games: Wishpower** now earns Wishpower after each fight (doubled on a Perfect Clear) and its crystal ore rewards (Smelting Furnace, Special Privilege Card, Weapon Boxes, Wealth Gem…).
- **Weapon Boxes:** Basic, Advanced and Privilege Weapon Boxes are items you open and choose from (Advanced/Privilege: 1 of 3, assumed). The item panel's buttons sit on their own row, so nothing overlaps.
- **Full bench:** characters you're given wait in a red-bordered row and take the next free slot (buying from the shop still needs space).
- **Owlbert** (all three): 999 Gold Coins (house rule).
- **Battle realism:** turns follow Action Value (one every 10000 / SPD, SPD = 100 × (1 + SPD Amplification)); a quick win no longer leaves anyone without a turn; Pearl's empowered "next attack" lands on that ally's turn. Energy effects now count (they were ~0). Kits: squad DMG/CRIT DMG, Blade Quenching and Energy regeneration now apply (Luocha, Jingliu, Himeko • Nova, Mortenax Blade, Huohuo, Tribbie, Fu Xuan); healing and shields count more; Elation damage halved (it outweighed everything else). Characters without a wiki page yet (Evanescia, Trailblazer (Elation)) use their cost's median strength. The board shows the enemy's strength and what makes it up.
- **Stats audit:** all 113 items and 76 combat Strategies checked; Emblem passives (Follow-Up ATK, DoT, AoE, Combo, Break, Summon, Elation, Counter, Energy, Healing, Defender, Little Giant) now apply.

### Test results
- typecheck ✓ · lint ✓ · unit **257/257** · E2E **14/14** on both builds · web build checked under the GitHub Pages path (all pictures load) · calibration A0 ≈ 85%, A4 ≈ 55%.

## 2026-11-26 · 1.11.1 Silver Wolf announces the update

- Home page only: Silver Wolf opens with "Latest update: Currency Wars 2.0 Rework" and what changed, with a "Play Currency Wars" button and the facts under "data" (`latestUpdateComment` in `companion/comments.ts`). No other page shows it.

### Test results
- unit 247/247 · E2E 14/14 (now checks the announcement is on the home page and not elsewhere).

## 2026-11-26 · 1.11.0 Every Investment works, Advantage Layout, consumables, honest coverage

- **Investment Environments and Strategies** (`rules.ts`, run.ts "named rules"): the effects the text parser couldn't turn into mechanics now work by name, from their wiki text — combat stats (Role Model, Lone Wolf, Lucky Strike strategies, Bond-count strategies, Triple Threes, Savage Growth, Early Push, star-ups such as Star Shifting, Heavy Strike / Volley of Arrows / executes), economy and node events (Growth Fund, Cashback, Twin Primes, Bare Minimum, Market Intervention, Procurement Specialist, Longtermism, Hyperinflation, Surplus Capital, Struggle Protocol, Ace in the Hole, "Get Out of Battle Free" Card, Value Investing, Batch Recruitment, Stars To Stars, Fusion Summon, Recycling Program, Free Market, Fortune's Favor, Complete Disassembly, Peppy's Cameo…) and environments (Personal Accident Insurance adds a Supply node before each Boss, War Frontier, Excess Budget, Shift Rotation, Blue Ocean, Long-Term Gains, Talent Reserve, The Sunken Arena…).
- **Bug fixed:** conditional sentences the parser didn't recognise were dropped silently, so ~45 Environments/Strategies looked simulated but weren't (The Sunken Arena and Diamond Dealer even gave their Wealth Gem at once). Unhandled conditions are now reported, and the **Investments** tab tags every entry Simulated / Partly / Not simulated with what applies. Coverage: **70/72 Environments, 285/298 Strategies** fully simulated; the rest need amounts or definitions the wiki doesn't give (Owlberts, Holiday Giftbox, Talent Bundles, Surprise Box, enemy affixes, "Counter King", Chimera Projector, unnamed "Unknown" items) — see `docs/CURRENCY_WARS_INVESTMENT_COVERAGE.md`.
- **Consumables** (wiki tutorials and Zero-Sum Equipment page): Disassembly Wrench, Precision Disassembly Wrench (reusable; another Wrench becomes 1 gold), Smelting Furnace (reroll an item or a character's items; Boiler Upgrade turns basics advanced), Special Privilege Card (**privileged equipment**, "X: Privilege", uses the second values), Good Fortune Token (a recommended advanced item). Trash Bag / Golden Trash Bag with their stats. Squad Max HP can rise (Health Recharge, Cost Control, Diode). Chimera Energy feeds Beast Garden.
- **Advantage Layout and Phantasmal Orbs** (`advantage.ts`, Advantage tab): every Permanent and Seasonal node from the wiki, Combat Ability Boosts (20 Orbs, verified), Seasonal nodes only after all Permanent ones, reset refunds every Orb, a new season refunds Seasonal nodes. Unlocked nodes change the next run (Strategy Refresh, Sustained Combat, Bonus Supply, Safety Mechanism, Total Refresh, Gold Blessing, Master Smith, Risk Hedging, Fantastic Fauna…). Orbs are paid once per finished run. **Aeon ★ Aha** becomes 5-cost then 7-cost per Master of Phantasia.
- **GUI:** in-game style HUD counters with squad HP and XP bars and interest; board tiles framed by cost tier; tool icons for consumables; no horizontal overflow on any Currency Wars tab at 390 px.
- Assumed (configurable, labelled): non-boost Advantage node costs and Orbs per run (`ADVANTAGE_ASSUMED`); how in-fight conditions average and the sizes the wiki leaves open (`RULE_ASSUMED`). Calibration unchanged (A0 ≈ 88%, A4 ≈ 59%).

### Test results
- typecheck ✓ · lint ✓ · unit **246/246** · E2E **14/14** on both builds (server and static web).

## 2026-11-26 · 1.10.0 Elation combat and the full roster kit audit

- **Elation engine** (`elation.ts`, event by event in every fight): Aha acts on THEIR SPD (80 + fastest Elation allies' SPD /5 /10 /20 /40 + Yao Guang / Aventurine • Waveflair bonuses × Aha's SPD Amplification); each turn is an Aha Instant — Crowd Control dispelled, Elation Skills once each in Participant ID order (Pearl 104, Yao Guang 116, Sparxie 144, Aventurine • Waveflair 156, Aha 199, Silver Wolf LV.999 999, Aeon ★ Aha last), team-shared Punchline that grows during the Instant, Elation DMG × (1 + 5P/(P+240)), Certified Banger to participants (2 turns each, tracked separately), Punchline reset then +1 per Elation character; "Let There Be Laughter" with no Elation Skill users. Lucky Strike rolled per hit, separately. Character kits from the 4.7 pages (Pearl's Repellency and Elation Skill buff, Yao Guang's Great Boon and Aha extra turn, Sparxie, Aventurine • Waveflair, Silver Wolf LV.999's Hidden MMR, Aeon ★ Aha's True DMG, Sparkle) and Aha's "Interplay of Tragicomedy". Aha descends with 3 random basic pieces; drag basic pieces onto Aha to synthesize THEIR gear; Aha's support gear works for the squad. Battle viewer: Aha on the turn order, live Punchline, Aha Instant banner, Lucky Strikes; Elation panel before fights.
- Not in 4.7: "Prize Draw / Grand Prize" (Aha's Lottery Machine) belongs to the previous season (Zero-Sum Game); 4.7's Aha uses "Interplay of Tragicomedy" instead.
- **Every character's kit** (`kits.ts`): each Currency Wars ability line for the position is classified and team/battle effects are applied — squad ATK/DMG/CRIT/SPD/Lucky Strike/RES PEN/Max HP, enemy vulnerability and DEF reduction, immediate actions and action advance, Energy for allies, shields and healing (once each), designated-ally buffs, recorded-DMG releases, named summons (Numby, Lightning-Lord, Little Ica… fight and show on the turn order; Summon Power boosts them). A character's own damage and self-buffs stay in their wiki strength (no double counting). 1,031 lines across 58 characters: 80% modelled / Elation engine / in strength, 20% listed as not modelled. **Roster** tab and `docs/CURRENCY_WARS_ROSTER_AUDIT.md` show the per-character checklist.
- Enemy strength recalibrated (0.74 → 1.0) so difficulty stays the same with kit buffs.

### Test results
- unit 234/234 · E2E 14/14 on both builds.

## 2026-11-26 · 1.9.0 Strategy grades fixed, ability labels, game-style character card

- **Investment Strategy grades (bug fix).** Root cause: only "All Investment Strategies … are of X quality" was parsed (into one forced grade). Jackpot / Last Chance ("The first/third investment strategy …") were skipped as conditional sentences; Silver • Gold • Iridescence, Investment Level Up, Gold/Silver Investment, Gold/Prismatic Futures(+), Renegotiation, Visionary, Joint Decision and Strategy Master did nothing, and there was no Strategy refresh. Now one function (`offerGrades`, strategyGrades.ts) decides every offer's grades — Silver < Gold < Prismatic with clamping, fixed (Ages), by position (left/middle/right), guaranteed by selection number, one-shot +1 — and the offer stores its grades, so the card, the pick, the difficulty and the save all agree. Strategy refresh keeps each option's grade (Cottontail's first refresh per plane upgrades it); extra selections arrive at their node or immediately.
- **Ability labels** per character and position from the wiki's Currency Wars ability types, in the game's order and colours: Pearl "Basic ATK · Ultimate · Elation Skill · Talent · Innate Trace", Sunday On-Field "Ultimate · Talent", Silver Wolf LV.999 "Talent", Topaz & Numby Off-Field "Skill · Talent" (all four match the game screenshots; all 58 characters have labels). Fixed: the parser kept only 3 infobox types.
- **Character card** like the game's (star bar, portrait, cost, position, roles, Bonds, ability box with labels and summary, equipment slots, Details/Sell).

### Test results
- unit 222/222 (grade rules, every grade Investment, refresh, save/load, labels) · E2E 14/14 on both builds.

## 2026-11-26 · 1.8.0 Summons in battle, real equipment and Bond effects, Simple Mode

- **Bond summons fight** and show on the turn order and in a "Summons" list in the battle viewer, acting on their own SPD (never targeted): Crimson Thorns (DoT; 200 → 300 → 500 SPD), Starskiff (Xianzhou Fleet; +20 SPD per member equipment), Quintet Joint (High-Cloud Quintet; 200–400 SPD, stacking squad DMG), Soul (AoE ATK 6+), Aha (Elation), chimeras (Beast Garden, from Chimera Energy), Svarog (Clara), each Summon-school member's summon, and Dan Heng • Permansor Terrae (Twin Dragons' Call, off-field with copied equipment), next to the Astral Express and Belobog Robot.
- **Equipment works as written** (`combat.ts`): every stat line and every advanced item's passive is read from the wiki, e.g. Weapon Master gives the whole squad +25% strength, Meteor Wings +15% SPD, Sturdy Plate +18% DMG Mitigation, Codex of Combat ×3/×6 at 2★/3★, Decapitation Operation doubles in Encounter/Boss nodes, stacking effects, Fragility, Whatever Dice (two random items each node). Item details say what applies in battle.
- **Bonds work as written**: each active Bond's level text becomes stats for its members or the squad (not a flat bonus for everyone any more), plus specific rules (Xianzhou Fleet's equipment conversion, Stellaron Hunters' Script Equipment, Intertwined Dreamscapes' dancers, Galaxy Ranger, Astropolis Lucky Strike, Roll-Call, Little Giant…). Opened Bonds show "In this fight".
- **Simple Mode** switch (saved) hides explanations, assumptions, long Bond/item/store descriptions and Silver Wolf's comments.
- Bugs fixed: summons could miss a quick fight entirely (now always act at least once); Bond bonuses applied to non-members; equipment passives (Weapon Master etc.) did nothing; two flaky E2E selectors. Enemy strength recalibrated (0.66 → 0.74) so difficulty stays the same (A0 ≈ 82%, A4 ≈ 54%).

### Test results
- typecheck ✓ · lint ✓ · unit **211/211** · E2E **14/14** on both builds (now checking Crimson Thorns on the turn order and Simple Mode) · real data: 1,469 simulated fights, summons in 500, each acting, none targeted; all 36 advanced items' passives modelled.

## 2026-11-26 · 1.7.0 Version 4.7 mechanics: Trailblaze Store, Escapade, Plot Armor

Added to the existing run simulator (nothing rebuilt or removed). Verified rules come from the HSR Wiki's 4.7 Currency Wars pages; everything else is a labelled, configurable assumption (`TSR_ASSUMED`, `ESCAPADE_ASSUMED`, `PLOT_ARMOR_CONFIG`).

- **Trailblaze Silver Rail** (`trailblazeStore.ts`): Trailblaze Power after each combat (20/45/75/125/225 at Bond 2/4/6/8/10, read from the Bond text). The **Trailblaze Store** sells Bond characters, stat bonuses I–IV, DMG Amplification/Mitigation IV, Projectors, Bond-exclusive Components (from level 6) and TP packs, plus the **Astral Express** (warp → Forward II → III; Fuel, Light Rail, SPD Boost). Prices rise by 40 (Enhancements) and 60 (Components) per purchase; level 10 gives 500 TP and Forward IV once; spending 500 TP unlocks King Pom-Pom. Purchases change real systems: stats and the Express raise fight strength (the Express fights in the battle viewer), Fuel makes TP from crashes, Overload Energy Module makes TP each node, Projectors copy characters.
- **Escapade** (`voyageCompanions.ts`, `escapade.ts`): one of the 11 Voyage Companions per run, with one of its wiki effects (equipment, resource or node), revealed with an animation once. All 40 effects work in play: Backstage Tea Break replaces the Reward Node before the boss (Photo Op copies, auto-buying, It Takes Three, Woof Woof Dan's affix/difficulty/star cuts, Himekat's coffees, Sundove moving nodes, Cottontail's transformation, Ashwolf's assignments, Bubble Wolf's bonus Strategy / powerful Plot Armor / Trotters, Pearliefin's Projectors and copies), Pearliefin's Treasury, Woof Woof Dan's Perfect Clears, Mr. Yang's Imploding Singularity, Turbulence slot, Talent slot and Belobog Robot, Evanefox's Supply changes, Mummicat's refunds and Basic Weapon Boxes. A collection remembers companions, effects and Plot Armor across runs.
- **Plot Armor** (`plotArmor.ts`): two protagonists chosen from deployed characters, before the Plane 1 and Plane 2 bosses; two options (character, Bond, resource) with target, duration and difficulty; refreshes use free ones first (by source), then gold (1 for the first paid ones, then rising); history. Investments: Plot Armor Procurement, Early Entrance (nodes 1-6 / 2-4), Refresh Chain/Refresh Chain+, New Cast Performance (change protagonist), It's A Wrap (disable + swaps). Roll-Call 5 gives an Imagenae: Plot Armor item (a separate holder, not a third protagonist); Roll-Call 7 gives holders +100% strength and +50% SPD. The five Plot Armor Bonds join the protagonist to that Bond with their effects. Bubble Wolf makes powerful options likelier and free of difficulty.
- Save/load: all of it lives in the saved run; one-time grants are flagged, so reloading never repeats a reward (tested by replaying a full run with a save/load round-trip at every step).

### Corrections to the request (from the wiki)
- 20/45/75/125/225 are the Trailblaze Power you **receive after each combat** at Bond levels 2/4/6/8/10, not purchase thresholds.
- Moving the Plot Armor selection to nodes 1-6 / 2-4 is the **Early Entrance** environment; **Plot Armor Procurement** fixes the refresh price at 1 gold and gives 6 free refreshes.
- The wiki has no complete list of Plot Armor effects, so apart from the five Plot Armor Bonds the options are labelled stand-ins. No verified "replacement" mechanic exists beyond New Cast Performance, It's A Wrap and the Advantage Layout's Reselect Protagonist (not part of the simulator), so no others were added.

### Test results
- typecheck ✓ · lint ✓ · unit **205/205** (69 Currency Wars run tests, 18 new) · E2E **14/14** on the server build and the static web edition (new: a real run through the companion reveal, Trailblaze Store, Plot Armor selection with a paid refresh, reload and collection) · real wiki data checked in a browser, no page errors, no phone overflow · calibration bot unchanged (A0 ≈ 84%, A4 ≈ 53%).

## 2026-11-26 · 1.6.6 Store refresh every node

- The store gets new stock at the start of every node: after a fight, a Supply pick or skip, a Strategy or Encounter. The shop header says so ("new stock for P1-4").
- Lock now works like the game's tutorial says: it keeps the stock through the *next* node only, then releases itself ("kept by Lock this node"; the button reads "Locked (next node)"). Before, a lock stayed on for the rest of the run, so the store never refreshed again.

## 2026-11-26 · 1.6.5 Who it's for

- Marked items (bag and Supply) show small portraits of the tracked characters they're for, next to the 👍; the blue outline's craft result counts too.
- Item details show those portraits in the header and on each combination that makes a tracked character's recommended equipment; those combinations (and ones you can make now) are listed first.

## 2026-11-26 · 1.6.4 Clearer marks

- 👍 = equipment (or a part of it) a tracked character prefers. **Blue outline** = anything you can craft right now: its other part is in your bag or held by one of your characters (equipping combines), for any recipe, recommended or not. Both show in the bag at all times and on Supply picks. Tooltips list who prefers it and what it crafts into.

## 2026-11-26 · 1.6.3 Equipment Tracking, "Unknown" fixed on plan cards

- **Equipment Tracking** (like the game's): pick characters with "Track gear" (selected character or their sheet), or leave it on everyone deployed. Items in Supply and in your bag get a 👍 when they are, or are a crafting part of, a tracked character's recommended equipment (hover/long-press: who needs it and for what). A part gets a **blue outline** when you already have the other part, so you can craft right away.
- **"Unknown" on plan cards:** the cards, "Your buffs" and the Investments tab now show the filled-in name ("Obtains 1 "Elation Emblem" and 1 "Sparxie.""); the log no longer mentions "Unknown" either.
- Found while fixing it: some Emblem Sets have a second "Unknown" (an unnamed item, not a second Emblem); "Topaz" in plan text now means Topaz & Numby and "SAM" means Firefly.

### Test results
- typecheck ✓ · lint ✓ · unit **184/184** · E2E **13/13** on both builds; real-data Supply check on a phone: 4 of 5 Supply items marked with who needs them.

## 2026-11-26 · 1.6.2 Investment grant audit

Reported: the Gold strategy "Elation Emblem" gave neither the Emblem (shown as "Unknown") nor Sparxie. An audit of all 228 Strategies/Environments that grant something found 201 that gave nothing. Fixed:
- **"Unknown" items:** the wiki itself writes "Unknown{{verify}}" for some items. In an "X Emblem"/"X Emblem Set" strategy it's the X Emblem, so that's what you get (the log says so). Elsewhere it's named as not simulated.
- **Named characters and items in quotes** ("Sparxie", "Peace Pistol", "Wealth Gem"…), whole lists ("1 X, 1 Y, and 1 Z"), gold anywhere in a sentence, XP, free refreshes.
- **Random grants:** N-cost and N-star characters, "damage-dealing" ones, random members of a Bond, "1 of every 2-cost character", half of a Bond's members (and the other half later), random Emblems, basic/advanced/privileged equipment, "N of each type of basic equipment", Weapon Boxes, Employment Contracts (as a random character of that cost), Emblem Codex (a random Emblem).
- **Index Funds** environments: a character of that Bond plus basic equipment.
- **Peppy** (and Peppi): a non-character squad member wearing its Emblems, which count for Bonds; it has no strength of its own, never merges, and its Emblems can't be swapped.
- **Later and repeated grants** now fire on time: after N Nodes, at the start of a given plane or each plane, after the next Boss, after each combat, after Encounters, on level-up (Climbing the Ranks), after N refreshes, extra Supply picks (Scout Talent Pool, I Want It ALL with fewer options), Hiring Spree (gold → 4-costs), squad HP costs.
- **A full bench** no longer silently loses a granted character: the log says "(bench full)".
- Anything still not modelled (Staff Projector, Smelting Furnace, Good Fortune Token, Trailblaze Power, Surprise Box…) is named in the log as "not simulated" instead of disappearing.

Result: 182 fully handled, 38 partly (the unmodelled consumables), 8 that only have conditional effects.

### Test results
- typecheck ✓ · lint ✓ · unit **180/180** · E2E **13/13** on both builds. Balance on real data: A0 ~84%, A4 ~51%; a passive player never clears.

## 2026-11-26 · 1.6.1 Recommended equipment

- Every character's recommended equipment (from their wiki page, by On-Field / Off-Field, or by form for Dan Heng) now shows on the selected character in the simulator (like the game's card), near the top of the character sheet with each item's recipe, and as icons on team-builder rows.
- Each item says whether it's equipped, can be made now from your items, or you have one part; tapping it opens the item's details and combinations.
- Bag items that are (or make) recommended equipment for a deployed character get a ★, with who it's for.
- Checked: all 58 characters have recommendations and all 249 recommended items match the equipment data.

### Test results
- typecheck ✓ · lint ✓ · unit **172/172** · E2E **13/13** on both builds; real data checked at desktop and phone width.

## 2026-11-26 · 1.6.0 Character stats and abilities

- **Character sheets** (Details on a selected unit in the simulator; the ⓘ button in the team builder): every stat from the game's Stats Details: On-/Off-Field Strength, DMG Amplification with its eight parts, DMG Mitigation, Lucky Strike Rate (base 5%) and DMG (base 100%), SPD Amplification, Healing and Shield Strength, HP Amplification, each with base by star and the boost from held equipment. Checked against the game's screen for Topaz & Numby.
- **Abilities** from each character's wiki page, grouped On Field / Off Field (or by cost for Aeon ★ Aha), with the selected star's value highlighted in "a/b/c" numbers; infobox summaries with Energy; Off-Field Eidolons, signature Light Cone, recommended equipment (held ones marked) and gameplay notes. Hidden damage multipliers (base DMG Amplification and per-Eidolon) shown from the wiki's damage formula.
- Battle viewer: characters with higher SPD Amplification now take more turns.
- Parser fixes found on real pages: a wiki typo ("||" inside a template) split a table cell; names in {{Enemy}}/{{Extra Effect}} templates were dropped.

### Test results
- typecheck ✓ · lint ✓ · unit **170/170** · E2E **13/13** on the server build and the static web edition (character sheet: stats, ability tabs, star highlighting). All 58 character pages parse; desktop and phone checked on real data with no errors or overflow.

## 2026-11-26 · 1.5.0 Bond Tracking, turn order, Bond members

- **Bond Tracking** (like the game's): pick Bonds to track in the shop bar or the team builder; every character in a tracked Bond (or wearing its Emblem) gets a thumbs-up in the shop, Supply, board, bench and character list. Saved on the device, shared by both tabs.
- **Turn order** in the battle viewer, like the game's left-hand bar: who's acting, the next turns of squad and enemies, Action Value until each (toggle "AV"), and the current cycle. Vertical on desktop, a strip on phones.
- **Bond members:** opening a Bond (in the Bonds list, or a selected character's Bond tags) shows every member as a small portrait, owned ones bright, with a Track button.

### Test results
- typecheck ✓ · lint ✓ · unit **166/166** · E2E **13/13** on the server build and the static web edition (tracking marks, member portraits, turn order and AV toggle). Checked on real wiki data at desktop and phone width: no console errors, no horizontal overflow.

## 2026-11-26 · 1.4.0 Currency Wars items, ores and battle viewer

- **Bug fixed:** Investment Environments that grant Emblems (e.g. "Labor Dispatch Contract": "Gain a random emblem…") gave nothing, because Emblems weren't modelled. Emblems are now parsed from the wiki (21), land in Items, put their wearer in their Bond (counting toward it), and Labor Dispatch Contract also gives a character of that Bond at each Boss node. "Obtain a X Emblem" environments and Lottery Purchase work too.
- **Gems:** Red/Blue Gem + a basic item makes an Emblem; two gems make a Wealth Gem, which raises team size by 1 (wiki).
- **Crystal Ores:** White, Blue, Gold and Prismatic orbs in Items; tap to open. Reward nodes drop them; Print More Money, Prismatic Ore(+), Bursting Ore, Cracked Quartz and Gold Miner work as written. What's inside a random ore isn't published, so the contents are listed in the app as guesses.
- **Item details:** tap an item for what it does, what it's made from, and every combination (ones you can make now first, each result expandable).
- **Battle viewer:** every Battle plays out with squad and enemy HP bars, waves, boss phases, Ultimate Instant, falls and revives, elapsed time, Action Value left, 1×/2×/4× speed, pause and skip. It replays the simulated result, so the outcome always matches.
- **Crystal Ore guide** (8 sections) in Guides, separating what the wiki confirms from what it doesn't.
- Found and fixed while testing: Gold Miner's text gave a Prismatic ore instead of the Gold one; a boss hit crossing two phase lines showed one phase change; the battle viewer and ore results appeared off-screen on phones.

### Test results
- typecheck ✓ · lint ✓ · unit **162/162** · E2E **13/13** on the server build and the static web edition (emblem environment, item details, battle viewer at 4× with skip, opening ores; phone-width checks). Calibration over 150 seeded runs on real wiki data: a simple bot clears A0 ~81%, A4 ~29%; a passive player never clears.

## 2026-11-26 · 1.3.0 Currency Wars update

- **Bug fixed:** on phones the Currency Wars search box overlapped the "All" chip. Search now has its own row (checked by an E2E test).
- **Run simulator, laid out like the game:** node track, squad HP, gold, level/XP, streak; bonds list with thresholds; On-Field (4), Off-Field and a 9-slot bench; shop of 5 with level odds, Buy XP, Refresh, Lock and Battle; item bag with combining; Environment, Strategy, Supply and Encounter choices; result and end-of-run screens with rank gain and Expected Profit goals. Seeded, saved, replayable.
- **Rules from the wiki (4.7):** node order, Action Value, HP loss per plane, interest 1/10 up to 5, refresh 2, Experience 4, odds by level, 3-copy merges, 3 items per character, 36 recipes, Supply 1 of 5, Strategy rarity and difficulty, Encounters from A2, 3 random opponents and their bosses, 68 difficulty steps, rank gain by HP, idle wrong-position characters, per-character strength by star. Unpublished numbers (base and streak gold, XP curve except the 84 at Lv.9, Reward drops) are listed in the app as guesses.
- **More detail:** equipment combination grid (the in-game "Weapon Combinations" table) with effects and recommended users; all ~70 Environments and ~300 Strategies; team builder with positions, strength by star and a picker for Phantasmoon Games' per-game rule.
- **Guide:** "Currency Wars" in Guides, 10 sections with beginner/advanced and permanent/4.7 labels. "Escapade" and "Employee Bonds" from the request couldn't be found on the 4.7 wiki pages, so the guide says so instead of guessing.
- Found and fixed while testing: a full bench could lock a Supply node; starters could be three copies of one character; Phantasmoon Games' three rule variants were counted as three bonds; table labels widened the phone layout; the last action could be lost on an instant reload.

### Test results
- typecheck ✓ · lint ✓ · unit **154/154** · E2E **13/13** on the server build and the static web edition, including a played run and phone-width checks for every Currency Wars tab. Calibration over 150 seeded runs on real wiki data: a simple bot clears A0 ~71%, A4 ~25%; a passive player never clears.

## 2026-11-26 · 1.2.1 bug sweep

A scripted real-data sweep (every page and tab, Fribbels import, both wiki downloads, a full SU run, chat) found:
- **Enemy pictures never loaded**: the wiki's image host answers 404 to requests from other sites (hotlink protection). Not worked around; cards now show type and large weakness icons, and link to the wiki page for the picture.
- Missing guide / unknown character pages had no heading or way back: fixed.
- Element, Path and weakness icon buttons had no accessible names: fixed.
No other console errors, crashes or failed requests.
