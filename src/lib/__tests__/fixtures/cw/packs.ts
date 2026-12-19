/**
 * Shared Currency Wars test fixtures: the small wiki-text samples, the packs built from them, fighter builders for
 * engine tests, boards for run tests, and the two drivers that play a whole run.
 *
 * Moved here unchanged from currencywars-run.test.ts (Currency Wars 3.0, stage 1) so new test files can use the same
 * data. The drivers gained one optional argument each (`onBattle`), which the existing tests don't pass.
 */
import type { EnemyIn, FighterIn } from "../../../currencywars/engine";
import { parseDifficulty, parseEnvironments, parseEquipment, parseOpponents, parseStrategies } from "../../../currencywars/parse";
import { chooseProtagonist, eligible } from "../../../currencywars/plotArmor";
import {
  advance, battle, buy, buyXp, chooseEnvironment, choosePlotArmor, deployed, equip, moveUnit, newRun, openOre, pickStrategy, pickSupply, pickTea, settle, skipSupply,
  type RunState,
} from "../../../currencywars/run";
import type { CwPack } from "../../../currencywars/sim";

export const EQUIP = `==Equipment==
===Basic Equipment===
{|class="wikitable tdc1 thc1"
! width="100px" | Equipment
! Tags !! Stats
|-
| [[File:Equipment Roller Skates.png|50px]]<br />Roller Skates
| SPD
| {{Icon|SPD Amplification}} SPD Amplification: 5%
|-
| [[File:Equipment Folding Knife.png|50px]]<br />Folding Knife
| On-Field
| {{Icon|On Field}} On-Field Strength: 10%
|}

===Advanced/Privileged Equipment===
{| class="wikitable"
! Equipment !! Tags !! Stats !! Effect !! Users !! Synthesis
|-
| [[File:Equipment Firestorm Surge.png|50px]]<br />Firestorm Surge
| Consecutive Action<br />DPS
| {{Icon|SPD Amplification}} SPD Amplification 10%/20%<br />{{Icon|On Field}} On-Field Strength 25%/50%
| After each attack by the wearer, their strength increases by 6%/12%.
| {{Card List|Kafka,Welt|type=Currency Wars Character}}
| {{nowrap|[[File:Equipment Folding Knife.png|40px]] + [[File:Equipment Roller Skates.png|40px]]}}
|-
| [[File:Equipment Anti-Grav Boots.png|50px]]<br />Anti-Grav Boots
| SPD
| {{Icon|SPD Amplification}} SPD Amplification: 25%/50%
| SPD up each turn.
| {{Card List|Pearl|type=Currency Wars Character}}
| {{nowrap|[[File:Equipment Roller Skates.png|40px]] + [[File:Equipment Roller Skates.png|40px]]}}
|}`;

export const OPP = `==Difficulty==
===Stat Modifiers===
{| class="wikitable"
!Difficulty Level
!Enemy Stat Boosts (Planes 1/2/3)
!Additional Effects
|-
! colspan="3" style="text-align: center;"| A0 Black Iron
|-
|A0-1
|
* Plane 1: ATK 1%/HP 4%/SPD 1%
* Planes 2/3: ATK 1%/HP 5%/SPD 1%
|
* The match starts with a "Precision Disassembly Wrench"
* Enemy difficulty +1 (1)
|-
|A0-2
|
* Plane 1: ATK 2%/HP 8%/SPD \`2%
* Plane 2: ATK 2%/HP 9%/SPD 2%
* Plane 3: Plane: ATK 2%/HP 11%/SPD 2%
|
* Enemy difficulty +1 (2)
|}

==Bosses==
{| class="article-table tdc"
! colspan="2" | Boss
! Elite Enemies
! Normal Enemies
|- id="Strifront Legion"
| Strifront Legion
| {{Card|Savage God, Mad King, Incarnation of Strife|show_caption=1|notext=1}}
| {{Card List|Furiae Praetor; Moonlit Pegasus|delim=;|show_caption=1|notext=1}}
| {{Card List|Furiae Warrior; Furiae Archer|delim=;|show_caption=1|notext=1}}
|- id="Everwinter"
| Everwinter Trade Union
| {{Card|Cocolia (Complete)|show_caption=1|notext=1}}
| {{Card List|Silvermane Lieutenant|delim=;}}
| {{Card List|Silvermane Soldier; Silvermane Gunner|delim=;}}
|- id="Ironwill"
| Ironwill Corps
| {{Card|Alloy Mechatron: King Pom-Pom|show_caption=1|notext=1}}
| {{Card List|Senior Staff: Team Leader|delim=;}}
| {{Card List|Grunt: Field Personnel|delim=;}}
|}`;

export const ENV = `==List of Investment Environments==
{| class="wikitable tdc1"
! Name !! Effect
|-
|{{Icon/Dark|Investment Environment Scent of Gunpowder Icon.png|50}}<br />Scent of Gunpowder
|Starts with 2 Basic Weapon Box(es).
|-
|{{Icon/Dark|X.png|50}}<br />Talent Recruitment
|Start with 1 random {{Color|#927fe7|4-cost character(s)}}.
|}`;

export const STRAT = `==Investment Strategy by Rarity==
===Prismatic===
{| class="wikitable tdc1"
! Name !! Effect !! Plane of Appearance
|-
|{{Icon/Dark|A.png|50}}<br />Interest Rate Increase
|Gain 25 Gold Coin(s). Your maximum Interest is increased to 10 Gold Coins.
|Plane 1
|}
===Gold===
{| class="wikitable tdc1"
! Name !! Effect !! Plane of Appearance
|-
|{{Icon/Dark|B.png|50}}<br />Buy-Out
|You no longer gain Interest. Instantly gain 15 Gold Coins. Gain 4 Experience whenever you enter a new Node.
|Plane 1, Plane 2
|}
===Silver===
{| class="wikitable tdc1"
! Name !! Effect !! Plane of Appearance
|-
|{{Icon/Dark|C.png|50}}<br />Small Help
|When a fight ends, gain 1 Gold Coin(s).
|Plane 1, Plane 2, Plane 3
|}`;

// A small but complete pack: 2 characters per cost so shops and supplies always have something.
export const NAMES: [string, number, "on" | "off" | "both"][] = [
  ["Welt", 1, "both"], ["Pearl", 1, "off"], ["Natasha", 2, "off"], ["Robin", 2, "on"], ["Feixiao", 3, "on"], ["Luocha", 3, "both"],
  ["Serval", 4, "on"], ["Huohuo", 4, "off"], ["Kafka", 5, "on"], ["Jade", 5, "off"], ["Aeon ★ Aha", 7, "on"],
];
export const STR: Record<number, number[]> = { 1: [100, 160, 220], 2: [125, 200, 275], 3: [150, 240, 330], 4: [175, 280, 500], 5: [200, 320, 2000], 7: [175, 280, 385] };
const eq = parseEquipment(EQUIP);
export const PACK: CwPack = {
  schema: 2, season: "Test", version: "4.7",
  characters: NAMES.map(([name, cost]) => ({ name, cost })),
  bonds: [
    { name: "Stellaron Hunters", category: "Faction", members: ["Kafka", "Welt", "Pearl"], summary: "", levels: [{ count: 2, effect: "a", tier: "bronze" }, { count: 3, effect: "b", tier: "gold" }] },
    { name: "Heal", category: "School", members: ["Natasha", "Luocha", "Huohuo"], summary: "", levels: [{ count: 2, effect: "c", tier: "silver" }] },
  ],
  odds: [[1, [1, 0, 0, 0, 0]], [2, [1, 0, 0, 0, 0]], [3, [1, 0, 0, 0, 0]], [4, [0.65, 0.25, 0.1, 0, 0]], [5, [0.45, 0.33, 0.2, 0.02, 0]], [6, [0.3, 0.4, 0.25, 0.05, 0]], [7, [0.19, 0.3, 0.4, 0.1, 0.01]], [8, [0.18, 0.25, 0.32, 0.22, 0.03]], [9, [0.15, 0.2, 0.25, 0.3, 0.1]], [10, [0.05, 0.1, 0.2, 0.4, 0.25]]].map(([level, odds]) => ({ level: level as number, odds: odds as number[] })),
  oddsFrom: "test",
  equipment: {
    ...eq,
    emblems: [
      { name: "Stellaron Hunters Emblem", bond: "Stellaron Hunters", stats: ["DMG Mitigation 15%"], effect: 'Grants wearer the "Stellaron Hunters" Bond.', users: [], recipe: ["Red Gem", "Folding Knife"] },
      { name: "Heal Emblem", bond: "Heal", stats: [], effect: 'Grants the wearer the "Heal" Bond.', users: [], recipe: null },
    ],
    gems: [
      { name: "Red Gem", effect: "Used to synthesize Faction Emblems.", recipes: [] },
      { name: "Blue Gem", effect: "Used to synthesize School Emblems.", recipes: [] },
      { name: "Wealth Gem", effect: "Owning a Gem increases the team size limit by 1.", recipes: [["Red Gem", "Red Gem"], ["Red Gem", "Blue Gem"]] },
    ],
  },
  environments: parseEnvironments(ENV),
  strategies: parseStrategies(STRAT),
  opponents: parseOpponents(OPP),
  difficulty: parseDifficulty(OPP),
  info: Object.fromEntries(NAMES.map(([name, cost, field]) => [name, { cost, field, roles: [], bonds: [], onField: field === "off" ? [100, 160, 220] : STR[cost], offField: field === "on" ? [0, 0, 0] : STR[cost], hp: [0, 30, 60] }])),
  fetchedAt: "2026-11-26", source: "test", license: "test",
};

/** The buying policy: level up, buy what the store shows, deploy the bench, open ores and hand out equipment. */
export function prepare(s: RunState, pack: CwPack): RunState {
  while (s.level < 8 && s.gold >= s.xpCost + 6) { const n = buyXp(s); if (n === s) break; s = n; }
  s.shop.forEach((slot, i) => { if (slot && s.gold - slot.cost >= 4) s = buy(s, pack, i); });
  for (let i = 0; i < s.bench.length; i++) {
    const u = s.bench[i];
    if (!u || !pack.info![u.name]) continue;
    const zone = pack.info![u.name].field === "off" ? "off" : "on";
    const free = s[zone].findIndex((x) => !x);
    if (free >= 0) s = moveUnit(s, { zone: "bench", index: i }, { zone, index: free });
  }
  for (let g = 0; g < 20; g++) { const i = s.bag.findIndex((x) => /Crystal Ore/.test(x)); if (i < 0) break; const n = openOre(s, pack, i); if (n.bag.length >= s.bag.length && n.gold === s.gold) break; s = n; }
  for (let g = 0; g < 20; g++) {
    const bi = s.bag.findIndex((x) => !/Crystal Ore/.test(x));
    const target = deployed(s).find((u) => u.items.length < 3);
    if (bi < 0 || !target) break;
    const spot = (["on", "off"] as const).map((z) => ({ zone: z, index: s[z].findIndex((x) => x?.uid === target.uid) })).find((x) => x.index >= 0)!;
    const n = equip(s, pack, bi, spot);
    if (n.bag.length >= s.bag.length) break;
    s = n;
  }
  return s;
}

/**
 * Plays a run with a simple, sensible policy; returns the final state.
 * `onBattle` (optional) sees the board before each fight and the state right after it.
 */
export function autoplay(seed: string, rank = "A0-1", smart = true, onBattle?: (after: RunState, before: RunState) => void): RunState {
  let s = newRun(PACK, seed, rank);
  for (let guard = 0; guard < 600 && s.phase !== "over"; guard++) {
    if (s.phase === "environment") s = chooseEnvironment(s, PACK, 0);
    else if (s.phase === "teaBreak") s = pickTea(s, PACK, 0);
    else if (s.phase === "plotArmor") {
      const cur = s.plotArmor!.current!;
      s = cur.uid === undefined ? chooseProtagonist(s, PACK, eligible(s)[0].uid) : choosePlotArmor(s, PACK, 0);
    }
    else if (s.phase === "strategy") s = pickStrategy(s, PACK, 0);
    else if (s.phase === "supply") { const n = pickSupply(s, PACK, 0); s = n.phase === "supply" ? skipSupply(n, PACK) : n; }
    else if (s.phase === "encounter") s = { ...s, phase: "prep", encounter: "easy" };
    else if (s.phase === "result") s = advance(s, PACK);
    else {
      if (smart) s = prepare(s, PACK);
      const before = s;
      s = battle(s, PACK);
      onBattle?.(s, before);
    }
  }
  return s;
}

/** A fighter / enemy for engine tests. */
export const fa = (name: string, hit: number, spd = 0, extra: Partial<FighterIn> = {}): FighterIn => ({ name, cost: 3, stars: 2, place: "on", hit, spd, maxHp: 1500, mit: 0, lucky: 0, luckyDmg: 0, ...extra });
export const fe = (name: string, hp: number, extra: Partial<EnemyIn> = {}): EnemyIn => ({ name, hp, atk: 100, spd: 100, wave: 1, ...extra });
export const waves5 = (hp: number) => Array.from({ length: 5 }, (_, i) => fe(`Grunt ${i}`, hp, { wave: i < 3 ? 1 : 2 }));

// --------------------------------------------------------------------------------------------- 4.7: Trailblaze Store, Escapade, Plot Armor

export const TSR_MEMBERS: [string, number][] = [["March 7th (The Hunt)", 1], ["Sunday", 2], ["Trailblazer (Elation)", 3], ["Himeko • Nova", 4], ["Dan Heng • Imbibitor Lunae", 5], ["King Pom-Pom", 5]];
export const PHANTASMOON: [string, number][] = [["Sparxie", 2], ["Evanescia", 3], ["Silver Wolf LV.999", 4], ["Ashveil", 4], ["Mortenax Blade", 5]];
export const P47: CwPack = {
  ...PACK,
  characters: [...PACK.characters, ...[...TSR_MEMBERS, ...PHANTASMOON].map(([name, cost]) => ({ name, cost }))],
  bonds: [
    ...PACK.bonds,
    { name: "Trailblaze Silver Rail", category: "Faction", members: ["Welt", ...TSR_MEMBERS.map(([n]) => n)], summary: "", levels: [
      { count: 2, effect: '20 "Trailblaze Power." Astral Express, all aboard!', tier: "bronze" }, { count: 4, effect: '45 "Trailblaze Power." Goods become better.', tier: "silver" },
      { count: 6, effect: '75 "Trailblaze Power." Goods become better, and Bond-exclusive Components appear.', tier: "gold" }, { count: 8, effect: '125 "Trailblaze Power."', tier: "gold" }, { count: 10, effect: '225 "Trailblaze Power"! Express evolution!', tier: "plat" }] },
    { name: "Phantasmoon Games: Roll-Call", category: "Faction", members: ["Pearl", "Sunday", ...PHANTASMOON.map(([n]) => n)], summary: "", levels: [
      { count: 3, effect: "The strongest character performs Roll-Call.", tier: "bronze" }, { count: 5, effect: 'Immediately gains 1 "Imagenae: Plot Armor."', tier: "silver" }, { count: 7, effect: "All characters with Plot Armor perform Roll-Call.", tier: "gold" }] },
    { name: "Follow-Up ATK", category: "School", members: ["Feixiao", "March 7th (The Hunt)"], summary: "", levels: [{ count: 3, effect: "x", tier: "bronze" }] },
    { name: "Joint Follow-Up ATK", category: "Plot Armor", members: [], summary: 'Only takes effect on "Follow-Up ATK" characters:', levels: [{ count: 1, effect: "After taking action, there is a 15% chance of advancing action by 100%.", tier: "bronze" }, { count: 2, effect: "KO x2", tier: "gold" }] },
    { name: "Deliverer", category: "Plot Armor", members: [], summary: 'Become "Deliverer."', levels: [{ count: 1, effect: "Gains all non-independent Bond effects activated by on-field characters.", tier: "gold" }] },
  ],
  info: { ...PACK.info, ...Object.fromEntries([...TSR_MEMBERS, ...PHANTASMOON].map(([name, cost]) => [name, { cost, field: "both" as const, roles: [], bonds: [], onField: STR[cost], offField: STR[cost], hp: [0, 30, 60] }])) },
};
export const u47 = (uid: number, name: string, stars: 1 | 2 | 3 = 1, items: string[] = []) => ({ uid, name, cost: P47.characters.find((c) => c.name === name)!.cost, stars, items });
/** A run in preparation at a node, with `on` deployed (On-Field first, then Off-Field). */
export function at47(names: string[], extra: Partial<RunState> = {}, opts: { companion?: string; variant?: string } = { companion: "Sundove", variant: "sd-gift" }): RunState {
  const s = chooseEnvironment(newRun(P47, "t47", "A0-1", opts), P47, 0);
  const all = names.map((n, i) => u47(500 + i, n));
  return { ...s, phase: "prep", level: 10, gold: 50, on: [...all.slice(0, 4), ...Array(4).fill(null)].slice(0, 4), off: [...all.slice(4, 10), ...Array(6).fill(null)].slice(0, 6), bench: Array(9).fill(null), bag: [], ...extra };
}

/**
 * A whole run on the 4.7 pack with the Trailblaze Store, a Voyage Companion and Plot Armor all in play (seed "full47").
 * With `roundTrip` the state goes through JSON before every step, as a saved run does.
 * `onBattle` (optional) sees the board before each fight and the state right after it.
 */
export function playFull47(roundTrip: boolean, onBattle?: (after: RunState, before: RunState) => void): RunState {
  return play47("full47", false, onBattle, roundTrip);
}

/**
 * The same walk through a 4.7 run for any seed. With `smart` the squad is prepared before every fight with the buying
 * policy of autoplay(); playFull47() is this with seed "full47" and no buying.
 */
export function play47(seed: string, smart: boolean, onBattle?: (after: RunState, before: RunState) => void, roundTrip = false): RunState {
  let s = newRun(P47, seed, "A0-1", { companion: "Pearliefin", variant: "pf-gifts" });
  for (let g = 0; g < 600 && s.phase !== "over"; g++) {
    if (roundTrip) s = JSON.parse(JSON.stringify(s));
    if (s.phase === "environment") s = chooseEnvironment(s, P47, 0);
    else if (s.phase === "teaBreak") s = pickTea(s, P47, 0);
    else if (s.phase === "plotArmor") s = s.plotArmor!.current!.uid === undefined ? chooseProtagonist(s, P47, eligible(s)[0].uid) : choosePlotArmor(s, P47, 0);
    else if (s.phase === "strategy") s = pickStrategy(s, P47, 0);
    else if (s.phase === "supply") s = skipSupply(s, P47);
    else if (s.phase === "encounter") s = { ...s, phase: "prep", encounter: "easy" };
    else if (s.phase === "result") s = advance(s, P47);
    else {
      const before = settle(smart ? prepare(s, P47) : s, P47);
      s = battle(before, P47);
      onBattle?.(s, before);
    }
  }
  return s;
}

/** Synthetic combat pages. Values differ by position and field so cross-field fallbacks are visible. */
export const promotionPack: CwPack = {
  ...P47,
  equipment: {
    ...P47.equipment!,
    advanced: [
      ...P47.equipment!.advanced,
      { name: "Star Gear", tags: [], stats: [], users: [], recipe: ["Roller Skates", "Folding Knife"],
        effect: "The wearer gains 5% SPD Amplification and 10% DMG Amplification. When the wearer is 2/3-star or higher, these amplifications respectively increase to 3/6 times." },
      { name: "Weapon Master", tags: [], stats: [], users: [], recipe: ["Roller Skates", "Folding Knife"],
        effect: "Increases ally squad's on-field/off-field strength by 25%/50%." },
    ],
  },
  info: {
    ...P47.info,
    Welt: {
      cost: 1, field: "both", roles: [], bonds: [],
      onField: [100, 120, 180, 411], offField: [80, 100, 160, 377],
      hp: [10, 20, 40, 70], spd: [0, 10, 20, 35], healing: [1, 2, 3, 8], shield: [5, 6, 7, 0],
      abilities: [
        { group: "On Field", list: [{ name: "Strike", types: ["Skill"], effect: "Deals Imaginary DMG equal to 100%/120%/180%/320% of Welt's ATK to one enemy." }] },
        { group: "Off Field", list: [{ name: "Volley", types: ["Skill"], effect: "Deals Imaginary DMG equal to 100%/150%/200%/450% of Welt's ATK to one enemy." }] },
      ],
    },
    Pearl: {
      cost: 1, field: "both", roles: [], bonds: [],
      onField: [80, 140, 190], offField: [100, 150, 210, 390],
      hp: [0, 30, 60], spd: [5, 15, 30, 0], healing: [10, 20, 30], shield: [7, 8, 9, 16],
      abilities: [
        { group: "On Field", list: [{ name: "Step", types: ["Skill"], effect: "Deals Ice DMG equal to 100%/130%/170% of Pearl's ATK to one enemy." }] },
        { group: "Off Field", list: [{ name: "Leap", types: ["Skill"], effect: "Deals Ice DMG equal to 100%/130%/170%/240% of Pearl's ATK to one enemy." }] },
      ],
    },
  },
};
