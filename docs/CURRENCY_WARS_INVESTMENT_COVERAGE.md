<!-- CW GENERATED BEGIN -->
Currency Wars 4.7 · Honkai: Star Rail Wiki (Fandom) · 2026-12-18T18:19:33.487Z · 1★ · 61 characters

# Currency Wars investment coverage

The run parser checks each plan. Recognition includes approximations and conditional grants. It does not establish that every effect fires as written.

| Type | Plans | Full recognition | Partial | None |
|---|---:|---:|---:|---:|
| Environment | 72 | 72 | 0 | 0 |
| Silver | 76 | 76 | 0 | 0 |
| Gold | 113 | 110 | 0 | 3 |
| Prismatic | 109 | 108 | 0 | 1 |

## Unresolved plans and approximations

See Data check for the source text and the individual omissions in your download.

| Plan | Type | Parser result | Recognized parts | Unresolved parts | Approximation |
|---|---|---|---:|---:|---|
| Combat Power Level Up | Environment | full | 2 | 0 | +2% strength per node |
| Combat Power Surge | Environment | full | 2 | 0 | +2% strength per node |
| Economic Hyperheat | Environment | full | 1 | 0 | 2× Reward loot (the wiki says only "tons") |
| Economic Overheat | Environment | full | 1 | 0 | 1.5× Reward loot (the wiki says only "more") |
| Gift of Destiny | Environment | full | 2 | 0 | its contents aren't on the wiki |
| Aha is Amused | Gold | full | 2 | 0 | 1 of 3 templates assumed |
| Eidolon Ascension | Gold | full | 1 | 0 | counted as +10% On-Field Strength |
| Market Chaos | Gold | full | 1 | 0 | the forced refreshes are free refreshes for that node |
| Market Vitality | Gold | full | 1 | 0 | 2% per level above 2 |
| Role Model: Gold | Gold | full | 1 | 0 | the top dealer is the strongest unit before the fight |
| Strength Through Setbacks | Gold | full | 1 | 0 | ASSUMED: +5% of the Counter the fight plays for the Counter King per stack; 99 is the number of stacks; nothing is added outside a fight |
| Talent Bundle | Gold | none | 0 | 1 |  |
| Talent Bundle+ | Gold | none | 0 | 1 |  |
| Talent Bundle++ | Gold | none | 0 | 1 |  |
| Complete Disassembly | Prismatic | full | 2 | 0 | Solvent's extra hits as +20% DMG dealt |
| Efficient Decision | Prismatic | full | 1 | 0 | 50 seconds = the rest of this node |
| Equipment Liquidation | Prismatic | full | 3 | 0 | sale prices assumed |
| Equipment Liquidation+ | Prismatic | full | 3 | 0 | sale prices assumed |
| Faster, Luckier | Prismatic | full | 1 | 0 | averaged over the full countdown |
| Faster-Than-Light Promotion | Prismatic | full | 1 | 0 | missing 4-star Strength = 3-star × 1.5 |
| Holiday Giftbox | Prismatic | none | 0 | 1 |  |
| Network Ascension | Prismatic | full | 2 | 0 | the rewards and the step aren't on the wiki |
| Onboarding Package | Prismatic | full | 1 | 0 | the first recommended item they don't hold |
| Rise Above All | Prismatic | full | 1 | 0 | their first advanced item |
| Role Model: Prismatic | Prismatic | full | 1 | 0 | echo averaged over the fight |
| Savage Growth | Prismatic | full | 1 | 0 | spread evenly over the position (random in the game) |
| Tactical Eyepiece | Prismatic | full | 1 | 0 | as squad Energy |
| Tactical Eyepiece+ | Prismatic | full | 2 | 0 | as squad Energy |
| Tactical Eyepiece++ | Prismatic | full | 2 | 0 | as squad Energy |
| Volley of Arrows | Prismatic | full | 1 | 0 | base DMG size assumed |
| Intern Development Plan | Silver | full | 2 | 0 | where the text leaves the item unnamed ("Unknown") it is taken to be the Intern Projector (ASSUMED name, hsr.nanoka.cc) |
| Perfect Start | Silver | full | 1 | 0 | counts for half of each fight |
| Role Model: Silver | Silver | full | 1 | 0 | the top dealer is the strongest unit before the fight |
| Sucker Punch | Silver | full | 1 | 0 | base DMG size assumed |

Run cw-docs.test.ts with CW_PACK set to the local snapshot path and CW_DOCS_UPDATE=1 to regenerate all three reports. The normal test run uses offline fixtures.
<!-- CW GENERATED END -->

<!-- CW PRESERVED BEGIN -->
## Historical record

The material below preserves the earlier audit and stage notes. Its old status labels and totals are historical.

# Currency Wars 4.7: Investment Environment and Strategy coverage

Generated from the HSR Wiki data pack by running every text through the run simulator's own parser (`effectCoverage` in `src/lib/currencywars/run.ts`).

- **Simulated**: every part of the text changes the run (gold, XP, items, characters, nodes, shop, combat stats).
- **Partly**: some parts work; the rest are listed.
- **Not simulated**: the wiki doesn't say what it gives (an amount, an unnamed item or a term it never defines). Nothing is invented for these.

Named rules (`src/lib/currencywars/rules.ts`) handle wording the general parser can't; where a rule averages an in-fight condition or the wiki leaves a value open, the value is in `RULE_ASSUMED` and listed below.

## Investment Environments (72): 72 simulated · 0 partly · 0 not simulated

### Investment Environments: simplifications

| Name | How it's modelled |
|---|---|
| Economic Overheat | Reward nodes drop more: 1.5× Reward loot (the wiki says only "more") |
| Economic Hyperheat | Reward nodes drop more: 2× Reward loot (the wiki says only "tons") |
| Gift of Destiny | a Surprise Box that opens after 12 nodes (1 sooner per fight won): its contents aren't on the wiki |
| Combat Power Level Up | the 2-star character gains a random stat each node: +2% strength per node |
| Combat Power Surge | the 2-star character gains a random stat each node: +2% strength per node |

## Investment Strategies (298): 289 simulated · 4 partly · 5 not simulated

| Name | Status | What isn't simulated (and why) |
|---|---|---|
| Holiday Giftbox (Prismatic) | Not simulated | random massive reward |
| Xianzhou Fleet Emblem Set (Prismatic) | Partly | an item the wiki hasn't named |
| The Grand Restaurant Emblem Set (Prismatic) | Partly | an item the wiki hasn't named |
| DoT Emblem Set (Prismatic) | Partly | an item the wiki hasn't named |
| Talent Bundle (Gold) | Not simulated | the wiki text doesn't say exactly what it gives or does |
| Talent Bundle+ (Gold) | Not simulated | the wiki text doesn't say exactly what it gives or does |
| Talent Bundle++ (Gold) | Not simulated | the wiki text doesn't say exactly what it gives or does |
| Strength Through Setbacks (Gold) | Not simulated | For every 1 attack received by "Counter King", Counter DMG multiplier increases by 5%, la… |
| Intern Development Plan (Silver) | Partly | an item the wiki hasn't named |

### Investment Strategies: simplifications

| Name | How it's modelled |
|---|---|
| Faster-Than-Light Promotion | a 1-cost character fights at 4-star (+5% strength): 4-star = 3-star × 1.5 |
| Efficient Decision | unlimited free refreshes this node: 50 seconds = the rest of this node |
| Tactical Eyepiece | Energy on defeating enemies: as squad Energy |
| Role Model: Prismatic | top damage dealer +70% strength; others echo 1% of its damage: echo averaged over the fight |
| Volley of Arrows | (stars + 8) Wind Arrows of 1600% base DMG at the start: base DMG size assumed |
| Tactical Eyepiece++ | Energy on defeating enemies: as squad Energy |
| Savage Growth | 2 on-field and 2 off-field characters +100% strength: spread evenly over the position (random in the game) |
| Onboarding Package | characters with 2 items get a recommended advanced item in combat: the first recommended item they don't hold |
| Tactical Eyepiece+ | Energy on defeating enemies: as squad Energy |
| Complete Disassembly | advanced equipment becomes Molecular Solvent (extra hits, +4% Mitigation each): Solvent's extra hits as +20% DMG dealt |
| Rise Above All | characters with 3 items: one item privileged in combat: their first advanced item |
| Equipment Liquidation | equipment can be sold; a basic item each plane: sale prices assumed |
| Equipment Liquidation+ | equipment can be sold; a basic item each plane: sale prices assumed |
| Network Ascension | a reward each time enough Faction/School Bonds are active in a battle (2 first, then 1 more each time): the rewards and the step aren't on the wiki |
| Market Vitality | 2-star 1/2-cost characters in the shop: 2% per level above 2 |
| Market Chaos | 7 free refreshes at Reward nodes: the forced refreshes are free refreshes for that node |
| Early Push | Advances the first turn by 40%. The Strength bonus starts at 60% and falls one percentage point per elapsed AV until zero. |
| Faster, Luckier | ASSUMED average over the full countdown for both SPD and Lucky Strike Rate until stage 2 implements spreading. |
| Role Model: Gold | top damage dealer +40%, others +10% strength: the top dealer is the strongest unit before the fight |
| Eidolon Ascension | on-field characters Eidolon +1: counted as +10% On-Field Strength |
| Aha is Amused | Aha +40% DMG; you choose Aha's equipment template: 1 of 3 templates assumed |
| Perfect Start | +40% strength for the first half of the fight: counts for half of each fight |
| Role Model: Silver | top damage dealer +25% strength: the top dealer is the strongest unit before the fight |
| Sucker Punch | 1000% base DMG and Fragility on the biggest enemy each wave: base DMG size assumed |

## Assumed values (`RULE_ASSUMED`)

```json
{
  "baseDmgShare": 0.002,
  "baseDmgCap": 0.5,
  "firstHalf": 0.5,
  "fragileTarget": 0.25,
  "eidolonStr": 0.1,
  "fourStar": 1.5,
  "networkAscension": {
    "start": 2,
    "step": 1,
    "rewards": [
      {
        "gold": 4,
        "items": [
          "basic"
        ]
      },
      {
        "gold": 6,
        "items": [
          "Blue Crystal Ore"
        ]
      },
      {
        "gold": 8,
        "items": [
          "Advanced Weapon Box"
        ]
      },
      {
        "gold": 10,
        "items": [
          "Gold Crystal Ore"
        ]
      },
      {
        "gold": 12,
        "items": [
          "Privilege Weapon Box"
        ]
      }
    ]
  },
  "surpriseBox": {
    "gold": 30,
    "items": [
      "Prismatic Crystal Ore",
      "Gold Crystal Ore",
      "Privilege Weapon Box"
    ]
  },
  "ahaTemplates": 3,
  "maxEnergy": 120,
  "eyepieceEnergy": 30,
  "initialEnergy": 15,
  "vitalityPerLevel": 0.02,
  "hyperheatLoot": 2,
  "overheatLoot": 1.5,
  "executeAt": 0.16,
  "randomStat": 0.02,
  "solventDealt": 0.2,
  "sellItem": {
    "basic": 1,
    "advanced": 3,
    "privileged": 5,
    "emblem": 2,
    "gem": 2
  }
}
```
<!-- CW PRESERVED END -->
