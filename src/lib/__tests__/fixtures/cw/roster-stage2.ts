/**
 * Small offline excerpts, NOT a roster dump. Section numbers refer to
 * CURRENCY_WARS_MISSING_AND_ASSUMED.txt. The row labels, group placement,
 * Strengths and Energy costs are test scaffolding. Slash lists are in star
 * order unless the sentence specifies equipment counts. No invented 4★ rows.
 */
import type { CwAbility, CwCharInfo } from "../../../currencywars/parse";
import type { CwPack } from "../../../currencywars/sim";
import { PACK } from "./packs";

const gap = "Repository fixture · gaps §§1.4–1.5";
const test = "Synthetic fixture · currencywars-run.test.ts";
const role = (id: string) => "ASSUMED · hsr.nanoka.cc/currency/role/" + id + " · 4.7.55, 1★";
const row = (name: string, type: string, effect: string, source = gap) => ({
  name, types: [type], effect, fixtureSource: source,
});
type Rows = { on?: CwAbility[]; off?: CwAbility[] };
function page(cost: number, { on, off }: Rows): CwCharInfo {
  const strength = [100, 160, 220];
  const groups = [...(on ? [{ group: "On Field", list: on }] : []), ...(off ? [{ group: "Off Field", list: off }] : [])];
  return {
    cost, field: on && off ? "both" : on ? "on" : "off", roles: [], bonds: [], hp: [0, 0, 0],
    onField: on ? strength : [], offField: off ? strength : [], abilities: groups,
    summaries: groups.map(g => ({ name: g.group, types: [], desc: "", energy: g.list.some(a => a.types.includes("Ultimate")) ? 100 : undefined })),
  };
}
const info: Record<string, CwCharInfo> = {
  Jade: page(5, { off: [row("Jade", "Basic ATK", "Deals Quantum DMG equal to 320%/400%/3,200% of Jade's ATK to one designated enemy, and Quantum DMG equal to 160%/200%/1,600% of Jade's ATK to its adjacent targets.", test)] }),
  "Dan Heng • Imbibitor Lunae": page(5, { on: [
    row("Leap", "Basic ATK", "Deals Imaginary DMG equal to 250%/312%/2,500% of Dan's ATK to one designated enemy.", test),
    row("Chorus", "Talent", '"Counter": After "Dan" is attacked for a total of 5 times, uses a 7-hit attack that deals Imaginary DMG equal to 640%/800%/6,400% of Dan\'s ATK to the attacker. Starting from the 4th hit, simultaneously deals Imaginary DMG equal to 240%/300%/2,400% of Dan\'s ATK to all other targets.', test),
  ] }),
  Evernight: page(1, { off: [
    row("With Me", "Talent", 'When entering combat, summons memosprite Evey, who initially has 200% of Evernight\'s SPD, and Max HP equal to 50% of Evernight\'s. At the end of the memosprite Evey\'s turn, Evernight is granted 8 "Memoria." When Evernight has 16 or more "Memoria," immediately grants memosprite Evey an extra turn.', role("1413")),
    // Synthetic attacks for exercising the two target rules. These amounts are NOT evidence for Evey.
    row("Rain", "Memosprite Skill", "Deals Ice DMG equal to 50%/62%/90% of Evey's Max HP to one enemy target.", test),
    row("Dew", "Memosprite Skill", 'Consumes all "Memoria" to launch an attack. For each point of "Memoria" consumed, deals Ice DMG equal to 12.0%/15.0%/21.6% of Evey\'s Max HP to the primary target, and Ice DMG equal to 6.0%/7.5%/10.8% of Evey\'s Max HP to other enemy targets.', test),
  ] }),
  Hyacine: page(4, { off: [
    row("We Who Fly Into Twilight", "Skill", "Summons memosprite Little Ica."),
    row("First Light Heals the World", "Talent", "The memosprite Little Ica initially has Max HP equal to 50% of Hyacine's Max HP."),
    row("Little Ica", "Memosprite Skill", "Deals Wind DMG to all enemies by an amount equal to 20%/25%/35% of the tally of healing done by Hyacine and Little Ica in the current battle, and clears 50% of this tally of healing."),
  ] }),
  Castorice: page(3, { off: [
    row("Netherwing", "Skill", "Summons memosprite Netherwing.", "Synthetic fixture · Netherwing named in §1.4"),
    row("Netherwing", "Memosprite Skill", "Deals 6 instance(s) of DMG, with each instance dealing Quantum DMG equal to 100.0%/125.0%/180.0% of Castorice's Max HP to one random enemy, and increasing DMG received by all enemies by 15.0%/25.0%/40.0%, lasting for 2 turn(s)."),
  ] }),
  "Robin • Summeretto": page(2, { off: [
    row("Summer Strums the Soul", "Skill", 'Summons the memosprite "Summer Songbirds" Bessie.'),
    row("Quartet", "Memosprite Skill", 'Deals Wind DMG equal to 200.0%/250.0%/360.0% of "Summer Songbirds\'" Max HP to all enemies.', test),
  ] }),
  "Trailblazer (Elation)": page(3, { on: [
    row("That Smile Hits Different", "Skill", 'When the Trailblazer possesses "Certified Banger," their Skill additionally deals Lightning Elation DMG equal to 30%/37%/54% to all enemies. This DMG is calculated using the highest "Certified Banger" value among the ally squad.'),
    row("Attack", "Talent", "Attacks give a fixed 10 Energy and 3 Punchline.", role("800902")),
    row("That Smile Hits Different", "Talent", "Increases Elation for Elation members in the ally squad by 20%/40%/80%, and increases the DMG dealt by other members by 20%/40%/80%."),
  ], off: [
    row("May the Trailblaze Fly You Starward", "Ultimate", "Gains 5 Punchline.", role("800902")),
    row("May the Trailblaze Fly You Starward", "Ultimate", 'Increases the CRIT DMG of one designated on-field ally by 50% for 3 turn(s), and dispels Crowd Control debuffs on them. If the target has Elation Skill, they additionally gain 20 point(s) of "Certified Banger" and immediately use their Elation Skill 1 time, taking into account a fixed amount of 20/30/40 Punchline.'),
  ] }),
  Evanescia: page(2, { on: [
    row("Youth: Halcyon Evermore", "Talent", 'While holding "Certified Banger", Skill, Ultimate and Master Fox\'s Follow-Up ATK add Elation DMG. Energy and "Certified Banger" feed each other, at most 100 at a time.', role("150502")),
  ], off: [
    row("Discipline: Final Verdict", "Elation Skill", 'Deals Physical Elation DMG equal to 140%/175%/252%/392% to all enemies and additionally gains 5 point(s) of "Certified Banger."'),
  ] }),
  "Yao Guang": page(3, { off: [
    row("Great Fortune", "Elation Skill", "Deals Physical Elation DMG equal to 120%/150%/216% to all enemies. Afterward, deals Physical Elation DMG equal to 30%/37%/54% to one random enemy 5 time(s)."),
  ] }),
  Jiaoqiu: page(3, { on: [row("Quartet Finesse, Octave Finery", "Talent", "At 1 stack, increases DMG received by the enemy by 12.0%/15.0%/18.0% and DoT received by an additional 12.0%/15.0%/18.0%.")] }),
  Cipher: page(3, { off: [
    row("Hey, Jackpot for the Taking", "Skill", "Has a 120% base chance to Weaken all enemies, reducing their DMG dealt by 10%/12%/15% and increasing their DMG received by 20%/25%/30%."),
    row("Tally", "Ultimate", "Then, deals True DMG equal to 25% of the current tally kept by Talent to the one designated enemy."),
  ] }),
  Hysilens: page(2, { off: [
    row("Overtone Hum: Chorus After Dark Tides", "Skill", "Has a 100% base chance to increase the DMG received by all enemies by 15%/20%/25%/30%, lasting for 3 turn(s)."),
    row("Maelstorm Rhapsody", "Ultimate", "If the enemy target is in a DoT state, all the DoTs they currently take will instantly deal DMG equal to 150%/180%/210%/240% of the original DMG. At the same time, recovers 1 Skill Points for allies."),
  ] }),
  "Black Swan": page(1, { off: [row("Loom of Fate's Caprice", "Talent", "Increases DMG taken by all enemy targets by 20%/25%/30%/35%.")] }),
  Robin: page(2, { on: [row("Pinion's Aria", "Skill", 'Gains "Aria": Increase DMG dealt by the ally squad by 50%/70%/90%/110%, lasting for 3 turn(s).')] }),
  Mydei: page(2, { off: [row("Master is King", "Talent", "Increases the on-field Slot 1's DMG Amplification by 15%/30%/45%/60%.")] }),
  Acheron: page(4, { on: [row("Violet Skybreaker", "Talent", '"Acheron\'s" base On-Field Strength is increased.')] }),
  Ashveil: page(5, { off: [row("Bait", "Talent", 'After "Bait" is attacked by an on-field ally target, Ashveil regenerates a fixed amount of 8 Energy, then consumes 1 Charge to launch a Follow-Up ATK against "Bait," dealing Lightning DMG equal to 300%/375%/3,000% of Ashveil\'s ATK.')] }),
  Tribbie: page(4, { off: [
    row("Lotsa Lotsa Rockets", "Talent", 'After any target in the ally squad attacks, Tribbie gains 1 "Rocket Components," up to a max of 18/24/30.'),
    row("Rockets", "Talent", "After the enemy is hit by an ally squad member's attack, for every 1 target hit, deals 1 instance of Quantum Additional DMG equal to 12.0%/15.0%/21.6%% of Tribbie's Max HP to the target that has the highest HP among the hit targets."),
  ] }),
  Welt: page(1, { off: [row("Edge of the Void", "Talent", "When using Skill, additionally deals 1 instance of Additional DMG equal to 120% of the Skill's DMG multiplier to the enemy target.")] }),
  Yunli: page(2, {
    on: [row("Earthbind, Etherbreak", "Talent", "When equipped with 1/2/3 or more pieces of equipment, Yunli's Follow-Up ATK deals DMG equal to 120%/150%/200% of the original DMG.")],
    off: [row("Earthbind, Etherbreak", "Talent", "When other allies in the squad are equipped with 1/2/3 or more pieces of equipment, they deal DMG equal to 105%/110%/120% of the original DMG.")],
  }),
  Blade: page(4, { on: [row("Tally", "Skill", "Consumes HP equal to 20% of Max HP, deals Wind DMG to one enemy equal to 150%/187%/270% of his Max HP plus 120%/150%/216% of the tally of Blade's HP loss in the current battle.")] }),
  Feixiao: page(3, { on: [row("Cloud Marshal", "Ultimate", 'When Feixiao promotes to "Cloud Marshal," each hit of the Ultimate evolves to deal additional Wind DMG equal to 60%/66%/72% of her ATK to all enemy targets except the primary target.')] }),
  "Topaz & Numby": page(1, { on: [row("Debt Collection", "Ultimate", "Its attacks also deal Fire DMG equal to 37%/46%/67%/105% of Topaz's ATK to adjacent targets.")] }),
};

/**
 * Invented pages for rules no page of the roster above shows together. They are kept out of STAGE2_PACK, so no count
 * of that roster moves. The names, rows and amounts are scaffolding and evidence for no character.
 */
const twinRows = () => [
  row("Cascade", "Basic ATK", "Uses a 5-hit attack that deals Ice DMG equal to 200%/250%/300% of Twin's ATK to one designated enemy. Starting from the 3rd hit, simultaneously deals Ice DMG equal to 90%/110%/130% of Twin's ATK to adjacent targets.", test),
  row("Riposte", "Talent", '"Counter": After "Twin" is attacked for a total of 2 times, uses a 4-hit attack that deals Ice DMG equal to 400%/500%/600% of Twin\'s ATK to the attacker. Starting from the 2nd hit, simultaneously deals Ice DMG equal to 120%/150%/180% of Twin\'s ATK to all other targets.', test),
  row("Poise", "Talent", "After using a Counter, Twin takes 10%/15%/20% less DMG for 2 turn(s).", test),
];
export const STAGE2_SYNTHETIC: Record<string, CwCharInfo> = {
  // A Basic ATK with a "from the Nth hit" rider beside a Counter with one, and a sentence that only mentions Counters.
  "Twin Riders": page(3, { on: twinRows() }),
  // The same rows as an Off-Field kit: the Counter's page counts attacks on a character no attack can reach.
  "Rear Riders": page(3, { off: twinRows() }),
  // An Off-Field kit with a Counter the page gives no numbers for (the typical Counter of kits.ts).
  "Rear Guard": page(2, { off: [row("Stand Behind", "Talent", "After being attacked, Rear deals a Counter to the attacker.", test)] }),
  // Two separately named rows that each act when the fight starts.
  "Double Entry": page(2, { on: [
    row("Strike", "Basic ATK", "Deals Fire DMG equal to 100%/125%/150% of Double's ATK to one designated enemy.", test),
    row("Overture", "Talent", "When entering combat, deals Fire DMG equal to 60%/75%/90% of Double's ATK to all enemies.", test),
    row("Prelude", "Technique", "When entering combat, deals Fire DMG equal to 150%/180%/210% of Double's ATK to one designated enemy.", test),
  ] }),
};

export const STAGE2_PACK: CwPack = {
  ...PACK, info, characters: Object.entries(info).map(([name, c]) => ({ name, cost: c.cost })),
  source: "Offline stage 2 fixtures", fetchedAt: "fixture", environments: [],
  strategies: [
    { name: "Intern Development Plan", rarity: "Silver", planes: [1], effect: 'Obtain 1 "Unknown." After entering 4 new node(s), obtain another 2 "Unknown." On/Off-Field Strength of ally 1-Cost characters increase by 8%.' },
    { name: "Strength Through Setbacks", rarity: "Gold", planes: [1], effect: 'For every 1 attack received by "Counter King," Counter DMG multiplier increases by 5%, lasting until the end of combat. Stackable up to 99 time(s).' },
  ],
};
