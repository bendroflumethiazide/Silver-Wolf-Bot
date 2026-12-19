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
const elation = "Synthetic fixture · cw-elation-characters.test.ts";
const role = (id: string) => "ASSUMED · hsr.nanoka.cc/currency/role/" + id + " · 4.7.55, 1★";
const row = (name: string, type: string, effect: string, source = gap) => ({
  name, types: [type], effect, fixtureSource: source,
});
type Rows = { on?: CwAbility[]; off?: CwAbility[] };
/** `energy`: the number both of the character's cards list, when the page's cards list one whatever rows they have. */
function page(cost: number, { on, off }: Rows, energy?: number): CwCharInfo {
  const strength = [100, 160, 220];
  const groups = [...(on ? [{ group: "On Field", list: on }] : []), ...(off ? [{ group: "Off Field", list: off }] : [])];
  return {
    cost, field: on && off ? "both" : on ? "on" : "off", roles: [], bonds: [], hp: [0, 0, 0],
    onField: on ? strength : [], offField: off ? strength : [], abilities: groups,
    summaries: groups.map(g => ({ name: g.group, types: [], desc: "", energy: energy ?? (g.list.some(a => a.types.includes("Ultimate")) ? 100 : undefined) })),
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

  // ---- Summons and memosprites (fight/summons.ts, defect 2). Invented owners and summons in the sentence forms the
  // summon reader has to tell apart. Evidence for no character: only the forms matter.
  // A summon with a stated SPD and its own listed action, beside a Skill of its owner that names it as the one dealing.
  "Pet Keeper": page(3, { off: [
    row("Collect", "Skill", "Use during action. Keeper acts at 160%/200%/240% SPD.\nPip deals Fire DMG equal to 240%/300%/432% of Keeper's ATK to this target, and Fire DMG equal to 160%/200%/288% of Keeper's ATK to adjacent targets. Using this Skill to deal DMG is considered as launching a Follow-Up ATK.", test),
    row("Market", "Talent", "At the start of battle, summons Pip. Pip initially has 120/180/240 SPD. When taking action, Pip launches Follow-Up ATK on one enemy target, dealing Fire DMG equal to 240%/300%/432% of Keeper's ATK, and dealing Fire DMG equal to 160%/200%/288% of Keeper's ATK to adjacent targets.\nWhen enemy targets receive an ally's Follow-Up ATKs, Pip's action advances by 50%.", test),
  ] }),
  // "Hits Per Action" and an action sentence without a subject, in the row that summons.
  "Storm General": page(4, { on: [
    row("Lance", "Basic ATK", "Deals Lightning DMG equal to 100%/125%/150% of General's ATK to one designated enemy.", test),
    row("Banner", "Talent", 'When entering combat, summons "Thunder-Lord." "Thunder-Lord" initially has 120/180/240 SPD and 3 Hits Per Action. When taking action, launches Follow-Up ATK, with each hit dealing Lightning DMG equal to 120%/150%/216% of General\'s ATK to one random enemy.\n"Thunder-Lord" can accumulate up to a max of 30 Hits Per Action.', test),
  ] }),
  // "with an initial SPD of", an action with an "Additionally deals…" sentence, and a second row that only names the summon.
  "Mist Warden": page(3, { on: [
    row("Censer", "Talent", 'When entering combat, summons "Ember," with an initial SPD of 90/150/210.\nWhen taking action, "Ember" launches a Follow-Up ATK, dealing Fire DMG equal to 75%/93%/135% of Warden\'s ATK to all enemies. Additionally deals Fire DMG equal to 75%/93%/135% of Warden\'s ATK to one random enemy.', test),
    row("Ward", "Talent", 'After an enemy target attacks, "Ember" immediately launches its Talent\'s Follow-Up ATK against enemies.', test),
  ] }),
  // A summon the page lists no damage for (On-Field), and the same summon with a Counter of its own (Off-Field). Its
  // name ends in the name of a Bond's helper ("Svarog", the Ingenious Artificer's): one summon under two names.
  "Mech Ward": page(4, {
    on: [
      row("Volley", "Skill", 'Deals Physical DMG equal to 80%/100%/120% of Ward\'s ATK to all enemies, and additionally deals Physical DMG equal to 80%/100%/120% of Ward\'s ATK to enemies marked by Svarog with a "Mark of Counter."\nAll Marks of Counter will be removed after this Skill is used.', test),
      row("Assembly", "Talent", "When entering combat, summons Super Svarog.", test),
    ],
    off: [
      row("Volley", "Skill", "Use during action. Deals Physical DMG equal to 160%/200%/240% of Ward's ATK to all enemies.\nAll \"Marks of Counter\" are removed after Skill is used.", test),
      row("Promise", "Talent", "After any on-field ally target is attacked, Svarog immediately uses Counter, dealing Physical DMG equal to 600%/750%/900% of Ward's ATK to the enemy target.", test),
      row("Assembly", "Talent", "When entering combat, summons Super Svarog.", test),
    ],
  }),
  // A summon whose hits also reach the enemies beside the one hit, as a share of that hit ("50% of the DMG dealt to
  // the primary target to adjacent targets"): on random enemies with Hits Per Action, and as a Counter.
  "Surge Marshal": page(4, { on: [
    row("Pike", "Basic ATK", "Deals Lightning DMG equal to 100%/125%/150% of Marshal's ATK to one designated enemy.", test),
    row("Standard", "Talent", 'When entering combat, summons "Volt-Lord." "Volt-Lord" initially has 100/150/200 SPD and 2 Hits Per Action. When taking action, launches Follow-Up ATK, with each hit dealing Lightning DMG equal to 120%/150%/216% of Marshal\'s ATK to one random enemy, and dealing Lightning DMG equal to 50% of the DMG dealt to the primary target to adjacent targets.', test),
  ] }),
  "Siege Ward": page(4, { off: [
    row("Volley", "Skill", "Use during action. Deals Physical DMG equal to 160%/200%/240% of Ward's ATK to all enemies.", test),
    row("Promise", "Ultimate", 'Use at max Energy.\nWard gains 4 enhanced Counter Charge, up to a maximum of 4 points. After any on-field ally target is attacked, Golem immediately uses Counter, dealing Physical DMG equal to 600%/750%/900% of Ward\'s ATK to the enemy target and DMG equal to 50% of the DMG dealt to the primary target to adjacent targets.', test),
    row("Assembly", "Talent", "When entering combat, summons Golem.", test),
  ] }),
  // A summon that repeats its own action when its owner uses their Ultimate.
  "Fog Warden": page(1, { off: [
    row("Smoke", "Skill", "Use during action. Warden acts at 160%/200%/240% SPD.\nDeals Fire DMG equal to 110%/137%/198% of Warden's ATK to all enemies.", test),
    row("Mistscape", "Ultimate", "Use at max Energy.\nDeals Fire DMG equal to 200%/250%/360% of Warden's ATK to all enemies. Cinder immediately launches its Talent's Follow-Up ATK against enemies.", test),
    row("Manifest", "Talent", 'When entering combat, summons "Cinder," with an initial SPD of 90/150/210.\nWhen taking action, "Cinder" launches a Follow-Up ATK, dealing Fire DMG equal to 100%/125%/180% of Warden\'s ATK to all enemies.', test),
    row("Ward", "Talent", 'After an enemy target attacks, if any on-field ally character\'s current HP percentage is lower than 50%, "Cinder" immediately launches its Talent\'s Follow-Up ATK against enemies.', test),
  ] }),
  // A summon with no number anywhere on the page.
  "Flare Captain": page(4, { on: [row("Vista", "Talent", 'While Captain is on the field, immediately deploys the Territory "Blaze Vista," summoning "Blazer" to the field.', test)] }),
  // A memosprite with every stated value: a Max HP share, a star-specific SPD share, points per turn, a threshold, a
  // skill counted from the points held and one that uses them all up, named for the extra turn.
  "Dusk Maiden": page(1, { off: [
    row("With Me", "Talent", 'When entering combat, summons memosprite Shade, who initially has 160%/200%/240% of Maiden\'s SPD, and Max HP equal to 50% of Maiden\'s. At the end of the memosprite Shade\'s turn, Maiden is granted 8 "Memoria." When Maiden has 24 or more "Memoria," immediately grants memosprite Shade an extra turn and uses "Dew."', test),
    row("Rain", "Memosprite Skill", 'Use when memosprite takes action.\nDeals Ice DMG equal to 50%/62%/90% of Shade\'s Max HP to one enemy target. For every 4 point(s) of "Memoria" Maiden currently has, further deals Ice DMG equal to 10.0%/12.5%/18.0% of Shade\'s Max HP.', test),
    row("Dew", "Memosprite Skill", 'Consumes all "Memoria" to launch an attack. For each point of "Memoria" consumed, deals Ice DMG equal to 12.0%/15.0%/21.6% of Shade\'s Max HP to the primary target, and Ice DMG equal to 6.0%/7.5%/10.8% of Shade\'s Max HP to other enemy targets.', test),
  ] }),
  // The same memosprite where every turn's points reach the threshold at once (for the extra-turn limit).
  "Greedy Maiden": page(1, { off: [
    row("With Me", "Talent", 'When entering combat, summons memosprite Glutton, who initially has 100% of Maiden\'s SPD. At the end of the memosprite Glutton\'s turn, Maiden is granted 8 "Memoria." When Maiden has 8 or more "Memoria," immediately grants memosprite Glutton an extra turn.', test),
    row("Rain", "Memosprite Skill", "Deals Ice DMG equal to 50%/62%/90% of Maiden's ATK to one enemy target.", test),
    row("Dew", "Memosprite Skill", 'Consumes all "Memoria" to launch an attack. For each point of "Memoria" consumed, deals Ice DMG equal to 10%/15%/20% of Maiden\'s ATK to the primary target.', test),
  ] }),
  // A memosprite with 0 SPD that acts after its owner's ability, dealing a share of the healing tally.
  "Sky Medic": page(4, { off: [
    row("Rainbow", "Skill", "Use during action. Medic acts at 160%/200%/240% SPD\nSummons memosprite Little Cloud. Restores HP equal to 8.0%/11.2%/14.4% of Medic's Max HP plus 160/224/288 for all on-field allies (except Little Cloud).", test),
    row("Showers", "Memosprite Skill", "Deals Wind DMG to all enemies by an amount equal to 20%/25%/35% of the tally of healing done by Medic and Little Cloud in the current battle, and clears 50% of this tally of healing.", test),
    row("Sky in Hand", "Memosprite Talent", 'Little Cloud maintains 0 SPD, is immune to debuffs, and will not appear in the Action Order.\nLittle Cloud gains 1 extra turn and automatically casts "Showers" immediately after Medic uses an ability.', test),
    row("First Light", "Talent", "The memosprite Little Cloud initially has Max HP equal to 50% of Medic's Max HP.", test),
  ] }),
  // A memosprite whose only listed damage is a Memosprite Talent used at a count the fight does not keep.
  "Grave Keeper": page(3, { off: [
    row("Palms", "Talent", 'When entering combat, summons Wyrm. "Newbud" cap is fixed at 120,000. When "Newbud" reaches its maximum limit, Wyrm uses "Sweep" and disappears after use, then Wyrm is summoned again.', test),
    row("Caress", "Skill", "Use during action. Keeper acts at 160%/200%/240% SPD.\nDeals Quantum DMG equal to 80%/100%/144% of Keeper's Max HP to one designated enemy.", test),
    row("Sweep", "Memosprite Talent", "Deals 6 instance(s) of DMG, with each instance dealing Quantum DMG equal to 100.0%/125.0%/180.0% of Keeper's Max HP to one random enemy.", test),
  ] }),
  // A group memosprite: one member arrives with the Skill, two only at a count the fight does not keep, and the group
  // acts only in a state. On-Field the page has no member that arrives without the count.
  "Choir Lead": page(2, {
    on: [row("Borders", "Talent", 'Memosprite "Summer Chorus" has an initial Max HP equal to 70% of Lead\'s Max HP and an initial SPD equal to 180% of Lead\'s SPD. While "Summer Chorus" Alto is on the field, if Lead\'s Vibes is 6 or higher, immediately summons "Summer Chorus" Tenor, and if Vibes is 12 or higher, immediately summons "Summer Chorus" Bass.', test)],
    off: [
      row("Strums", "Skill", 'Use during action. Lead acts at 160%/200%/240% SPD.\nSummons the memosprite "Summer Chorus" Alto.', test),
      row("Borders", "Talent", 'Memosprite "Summer Chorus" has an initial Max HP equal to 70% of Lead\'s Max HP and an initial SPD equal to 180% of Lead\'s SPD. While "Summer Chorus" Alto is on the field, if Lead\'s Vibes is 6 or higher, immediately summons "Summer Chorus" Tenor, and if Vibes is 12 or higher, immediately summons "Summer Chorus" Bass.\nLead will not enter her turn until the "Fever" state ends.', test),
      row("Quartet", "Memosprite Skill", 'Use when memosprites take action. Regenerates 20 Energy.\nDeals Wind DMG equal to 200.0%/250.0%/360.0% of "Summer Chorus\'" Max HP to all enemies.', test),
    ],
  }),
  // A summon that disappears when its owner is knocked down, cannot act while its owner cannot, and advances its
  // owner's action after its own.
  "Bolt General": page(4, { on: [
    row("Lance", "Basic ATK", "Deals Lightning DMG equal to 100%/125%/150% of General's ATK to one designated enemy.", test),
    row("Banner", "Talent", 'When entering combat, summons "Bolt-Lord." "Bolt-Lord" initially has 120/180/240 SPD and 3 Hits Per Action. When taking action, launches Follow-Up ATK, with each hit dealing Lightning DMG equal to 120%/150%/216% of General\'s ATK to one random enemy.\nWhen General is knocked down, "Bolt-Lord" will disappear.\nWhen General is unable to take action, "Bolt-Lord" is also unable to take action.', test),
    row("Resonance", "Talent", "After Bolt-Lord takes action, advances General's action by 50% and recovers 1 Skill Point(s).", test),
  ] }),
  // A memosprite that both a Skill and an Ultimate summon: it arrives with whichever is used first.
  "Dawn Medic": page(4, { off: [
    row("Rainbow", "Skill", "Use during action. Medic acts at 160%/200%/240% SPD\nSummons memosprite Little Mist. Restores HP equal to 8.0%/11.2%/14.4% of Medic's Max HP plus 160/224/288 for all on-field allies (except Little Mist).", test),
    row("Twilight", "Ultimate", "Use at max Energy.\nSummons memosprite Little Mist. Deals Wind DMG equal to 300%/375%/450% of Medic's ATK to one designated enemy.", test),
    row("Showers", "Memosprite Skill", "Deals Wind DMG to all enemies by an amount equal to 20%/25%/35% of the tally of healing done by Medic and Little Mist in the current battle, and clears 50% of this tally of healing.", test),
    row("Sky in Hand", "Memosprite Talent", 'Little Mist maintains 0 SPD, is immune to debuffs, and will not appear in the Action Order.\nLittle Mist gains 1 extra turn and automatically casts "Showers" immediately after Medic uses an ability.', test),
  ] }),
  // Rows of the "Summon" Bond in the wording the generic kit reader would otherwise act on (a heal, squad DMG).
  "Night Warden": page(3, { on: [
    row("Glaive", "Basic ATK", "Deals Ice DMG equal to 100%/125%/150% of Warden's ATK to one designated enemy.", test),
    row("Woven", "Summon (New)", 'Takes effect only when the "Summon" Bond is active: After the summons of other characters in the ally squad take action, Warden additionally gains (1/2/3 + 1 × Summon Power) "Memoria." For every 24 "Memoria" gained, restores HP for all on-field allies equal to 6%/8%/10% of Warden\'s Max HP.', test),
    row("Ablaze", "Summon (New)", 'Takes effect only when the "Summon" Bond is active: Records the non-True DMG dealt by the ally squad to enemies, and provides 20%/30%/50% × Summon Power DMG Amplification for the ally squad. DMG dealt by the ally squad increases by 20%/30%/40%.', test),
  ] }),
  // "Increases the ally squad's Max HP": HP Amplification from another kit, for a memosprite's hits sized from Max HP.
  "Sun Matron": page(2, { off: [row("After Rain", "Talent", "Increases the ally squad's Max HP by 30%/40%/60%.", test)] }),

  // ---- Team buffs and enemy debuffs (fight/teamEffects.ts). Invented owners, rows, states and amounts, written for
  // these tests in the sentence forms the team reader has to tell apart (an amount, what applies it, a base chance,
  // stacks, a duration). Evidence for no character: no sentence of a wiki page is copied here. The roster above keeps
  // the one-sentence rows it had, which state no trigger; the real pages are checked from a local snapshot only (CW_PACK).
  // Provenance, sentence by sentence (cw-fight-team-effects.test.ts checks it against the snapshot when CW_PACK is set):
  // every sentence added here either was in the repository before this task (the memosprite rows of "Maiden Night" are
  // "Dusk Maiden"'s above, and "X acts at 160%/200%/240% SPD." is a line the roster had under other invented names), or differs from every page's
  // sentence in a stated number or in its wording, beyond the names. Two sentences of "Hall Diva" are the exception,
  // and the only one: "This duration decreases by 1 at the start of X's every turn." and 'When entering combat, gains
  // the Skill's "X" effect.' hold no amount, and fight/teamEffects.ts reads each as a whole sentence, so the invented
  // owner and state are all a fixture can change. They are kept for the offline tests of the entry trigger and of the
  // countdown on the owner's turns.
  // A 100% base chance on the Skill the page says is used during action: DMG received for three turns of each enemy.
  "Brine Singer": page(2, { off: [row("Undertow", "Skill", "Use during action. Singer acts at 160%/200%/240% SPD.\nHas a 100% base chance to increase the DMG received by all enemies by 10%/14%/18%, lasting for 3 turn(s).", test)] }),
  // A base chance under 100%: one seeded draw per enemy standing, each time the Skill is used.
  "Odds Reader": page(2, { off: [row("Long Odds", "Skill", "Use during action. Reader acts at 160%/200%/240% SPD.\nHas a 60% base chance to increase the DMG received by all enemies by 20%/25%/30%, lasting for 3 turn(s).", test)] }),
  // Weaken at a 120% base chance with no duration, beside an unconditional Talent for every enemy.
  "Coin Thief": page(3, { off: [
    row("Sleight", "Skill", "Use during action. Thief acts at 160%/200%/240% SPD.\nHas a 120% base chance to Weaken all enemies, reducing their DMG dealt by 20%/24%/30% and increasing their DMG received by 10%/15%/20%.", test),
    row("Open House", "Talent", "Increases DMG taken by all enemies by 40%/50%/60%.", test),
  ] }),
  // A state for the squad that its owner has from entering combat, counted down on the owner's turns. The Skill row
  // does not say when it is used, so there is no later one.
  "Hall Diva": page(2, { on: [
    row("Refrain", "Skill", 'Gains "Encore": Increase DMG dealt by the ally squad by 40%/60%/80%, lasting for 3 turn(s). This duration decreases by 1 at the start of Diva\'s every turn.', test),
    row("Curtain Up", "Talent", 'When entering combat, gains the Skill\'s "Encore" effect.', test),
  ] }),
  // DMG Amplification for the character in On-Field Slot 1, replaced while a Bond is active.
  "Pit King": page(2, { off: [row("Crown", "Talent", 'Increases the on-field Slot 1\'s DMG Amplification by 20%/35%/50%. When the "Counter" Bond is active, instead increases "Counter King" DMG Amplification by 20%/35%/50%.', test)] }),
  // A stack on each enemy hit, at a base chance above 100% (it always lands, with no draw): the amounts at one stack,
  // what each further stack adds, a cap and a duration.
  "Ember Cook": page(3, { on: [row("Slow Fire", "Talent", 'When Cook hits an enemy with Basic ATK, Skill or Ultimate, there is a 150% base chance to inflict 1 stack of "Scald" on them. At 1 stack, increases DMG received by the enemy by 10.0%/14.0%/18.0% and DoT received by an additional 10.0%/14.0%/18.0%. Then, each subsequent stack increases DMG received by 5.0%/6.0%/7.0% and DoT received by an additional 5.0%/6.0%/7.0%.\n"Scald" is capped at 4 stack(s) and lasts for 2 turn(s).', test)] }),
  // Stacks of its owner's own DMG dealt, one for each HP loss of an On-Field ally, four at most, for two turns.
  "Griever Vale": page(3, { off: [
    row("Caress", "Skill", "Use during action. Griever acts at 160%/200%/240% SPD.\nDeals Quantum DMG equal to 80%/100%/144% of Griever's ATK to one designated enemy.", test),
    row("Palms", "Talent", "When an on-field ally target suffers HP loss, DMG dealt by Griever and Wyrm increases by 10%/20%/30%. This effect can stack up to 4 time(s), lasting for 2 turn(s).", test),
  ] }),
  // An Ultimate that gives its owner a state for three turns, with a part that grows with Height (NOT PLAYED).
  "Jester Mask": page(2, { on: [
    row("Jab", "Basic ATK", "Deals Quantum DMG equal to 100%/125%/150% of Jester's ATK to one designated enemy.", test),
    row("Faces", "Ultimate", 'Then, every ally has "Guise" for 2 turn(s). Additionally, grants Jester "Enigma," increasing DMG taken by all enemies by (5%/10%/15% + 5% × Height), lasting for 3 turn(s).', test),
  ] }),
  // A state for the rest of the fight that the memosprite's skill puts its owner in: for every enemy, the owner and
  // the memosprite.
  "Maiden Night": page(1, { off: [
    row("With Me", "Talent", 'When entering combat, summons memosprite Shade, who initially has 160%/200%/240% of Maiden\'s SPD, and Max HP equal to 50% of Maiden\'s. At the end of the memosprite Shade\'s turn, Maiden is granted 8 "Memoria." When Maiden has 16 or more "Memoria," immediately grants memosprite Shade an extra turn and uses "Dew."', test),
    row("Rain", "Memosprite Skill", "Use when memosprite takes action.\nDeals Ice DMG equal to 50%/62%/90% of Shade's Max HP to one enemy target.", test),
    row("Dew", "Memosprite Skill", 'Consumes all "Memoria" to launch an attack. For each point of "Memoria" consumed, deals Ice DMG equal to 12.0%/15.0%/21.6% of Shade\'s Max HP to the primary target. After use, Maiden and Shade are back at full HP. Moreover, Maiden will remain in the "Deep Dusk" state throughout this combat, during which the DMG received by all enemies increases by 8%/16%/24%, and the DMG dealt by both Maiden and Shade increases by 50%/75%/100%.', test),
  ] }),
  // Height beside a stated amount, and Height alone (kits.ts heightOnly; coverage.ts). The first keeps the kit reader's
  // ASSUMED approximation of the stated amount; the second states no amount a fight has.
  "Spire Seer": page(3, { off: [
    row("Foresight", "Talent", 'While "Clear Sight" is active, DMG dealt by the ally squad increases by 20%/30%/40% + Height × 5%.', test),
    row("Vantage", "Talent", "Increases the ally squad's DMG dealt by 4% × Height.", test),
  ] }),
  // A count the fight does not keep, gained when other allies heal or shield: a condition, not a heal or a Shield of
  // its owner's.
  "Tempo Keeper": page(2, { off: [
    row("Metronome", "Talent", "When an ally provides healing or a Shield, Keeper gains 2 Vibes, capped at 40.", test),
    row("Crescendo", "Talent", "The DMG dealt by Keeper increases by an amount equal to (30% + Vibes × 1.0%).", test),
  ] }),
};

/**
 * Twin Dragons' Call (fight/squad.ts infoOf). The real page has one ability group per character, named after them, and
 * Dan Heng • Permansor Terrae has no page of his own. These rows keep the page's sentence forms; the names inside them
 * and the amounts are scaffolding. He reads the second group: his Skill designates a "Bondmate", which summons
 * "Souldragon", whose own action is a Follow-Up ATK on all enemies. The Counter is Imbibitor Lunae's alone.
 */
export const TWIN_DRAGONS: CwCharInfo = {
  cost: 5, field: "both", roles: [], bonds: [], hp: [0, 0, 0], onField: [200, 320, 2000], offField: [0, 0, 0],
  abilities: [
    { group: "Dan Heng • Imbibitor Lunae", list: [
      row("Leap", "Basic ATK", "Deals Imaginary DMG equal to 250%/312%/2,500% of Dan's ATK to one designated enemy.", test),
      row("Chorus", "Talent", '"Counter": After "Dan" is attacked for a total of 5 times, uses a 7-hit attack that deals Imaginary DMG equal to 640%/800%/6,400% of Dan\'s ATK to the attacker. Starting from the 4th hit, simultaneously deals Imaginary DMG equal to 240%/300%/2,400% of Dan\'s ATK to all other targets.', test),
    ] },
    { group: "Dan Heng • Permansor Terrae", list: [
      row("Omnibus", "Skill", 'Use during action. Terrae acts at 160/200/240% SPD.\nDesignates one on-field ally character as the "Bondmate." When the "Bondmate" uses an attack, "Souldragon\'s" action advances by 15%.', test),
      row("Forms Unfold", "Talent", 'When an ally target becomes a "Bondmate," Terrae summons "Souldragon" with an initial SPD of 220/280/340 for them.\nWhen "Souldragon" takes action, dispels 1 debuff(s) from all on-field allies. Additionally, launches a Follow-Up ATK that deals Physical DMG equal to 100%/200%/400% of Terrae\'s ATK and 1 instance of Additional DMG of the corresponding Type equal to 100.0%/200.0%/400.0% of the Bondmate\'s ATK to all enemies.', test),
    ] },
  ],
  summaries: [{ name: "Myriad Forms", types: ["Talent", "Basic ATK"], desc: "" }, { name: "This Vessel", types: ["Skill", "Talent"], desc: "" }],
};

export const STAGE2_PACK: CwPack = {
  ...PACK, info, characters: Object.entries(info).map(([name, c]) => ({ name, cost: c.cost })),
  source: "Offline stage 2 fixtures", fetchedAt: "fixture", environments: [],
  strategies: [
    { name: "Intern Development Plan", rarity: "Silver", planes: [1], effect: 'Obtain 1 "Unknown." After entering 4 new node(s), obtain another 2 "Unknown." On/Off-Field Strength of ally 1-Cost characters increase by 8%.' },
    { name: "Strength Through Setbacks", rarity: "Gold", planes: [1], effect: 'For every 1 attack received by "Counter King," Counter DMG multiplier increases by 5%, lasting until the end of combat. Stackable up to 99 time(s).' },
  ],
};

/**
 * Stage 2, defect 5: the pages cw-elation-characters.test.ts and the Elation scenarios play. The rows marked `elation`
 * are synthetic: the wording a reader needs with amounts of their own, or a shortened sentence. They are NOT evidence
 * for either character. The other rows are STAGE2_PACK's, some repeated for the other position.
 *
 * They are a pack of their own, like STAGE2_SYNTHETIC: a page with ATK numbers moves the typical kit every page
 * without its own turn move is filled with (profiles.ts typicalOf), and so would move fights of STAGE2_PACK that
 * have nothing to do with Elation.
 */
const elationInfo: Record<string, CwCharInfo> = {
  "Trailblazer (Elation)": page(3, { on: [
    row("That Smile Hits Different", "Skill", 'When the Trailblazer possesses "Certified Banger," their Skill additionally deals Lightning Elation DMG equal to 30%/37%/54% to all enemies. This DMG is calculated using the highest "Certified Banger" value among the ally squad.'),
    row("Attack", "Talent", "Attacks give a fixed 10 Energy and 3 Punchline.", role("800902")),
    row("That Smile Hits Different", "Talent", "Increases Elation for Elation members in the ally squad by 20%/40%/80%, and increases the DMG dealt by other members by 20%/40%/80%."),
    row("Quip", "Talent", "While using their Elation Skill, the Trailblazer can gain 100% of Aha's Strength Increase and DMG Amplification.", elation),
  ], off: [
    row("Storm", "Skill", 'Deals Lightning DMG equal to 50%/65%/95% of the Trailblazer\'s ATK to all enemies and gains 15/22/32 point(s) of "Certified Banger."', elation),
    row("May the Trailblaze Fly You Starward", "Ultimate", "Gains 5 Punchline.", role("800902")),
    row("May the Trailblaze Fly You Starward", "Ultimate", 'Increases the CRIT DMG of one designated on-field ally by 50% for 3 turn(s), and dispels Crowd Control debuffs on them. If the target has Elation Skill, they additionally gain 20 point(s) of "Certified Banger" and immediately use their Elation Skill 1 time, taking into account a fixed amount of 20/30/40 Punchline.'),
    row("Attack", "Talent", "Attacks give a fixed 10 Energy and 3 Punchline.", role("800902")),
    row("That Smile Hits Different", "Talent", 'When the Trailblazer possesses "Certified Banger," their Skill additionally deals Lightning Elation DMG equal to 30%/37%/54% to all enemies. This DMG is calculated using the highest "Certified Banger" value among the ally squad.'),
    row("That Smile Hits Different", "Talent", "Increases Elation for Elation members in the ally squad by 20%/40%/80%, and increases the DMG dealt by other members by 20%/40%/80%."),
    row("Encore", "Elation Skill", "Deals 6 instances of DMG, with each instance dealing 25%/32%/48% Lightning Elation DMG to one random enemy. Then, deals a final 80%/100%/150% Lightning Elation DMG that is split evenly among all enemies.", elation),
  ] }),
  Evanescia: page(2, { on: [
    row("Youth: Halcyon Evermore", "Talent", 'While holding "Certified Banger", Skill, Ultimate and Master Fox\'s Follow-Up ATK add Elation DMG. Energy and "Certified Banger" feed each other, at most 100 at a time.', role("150502")),
    // No Ultimate row On-Field, as on her page. Her card lists an Energy cost in both positions (480, below), so the
    // fight casts the typical Ultimate there and what these give to an Ultimate is played.
    row("Evermore", "Talent", 'While Evanescia holds "Certified Banger":\nUsing her Skill deals 18%/22%/31% Physical Elation DMG to the attacked enemy target.\nUsing her Ultimate deals 26%/33%/47% Physical Elation DMG to all enemies and deals 30%/38%/54% Physical Elation DMG to the enemy target randomly attacked by the Ultimate. The Ultimate\'s Elation DMG counts "Certified Banger" at least equal to Max Energy.', elation),
    row("Banter", "Talent", "While Evanescia uses her Elation Skill, she can gain 100% of Aha's Strength Increase and DMG Amplification.", elation),
  ], off: [
    row("Verdict", "Skill", "Deals Physical DMG equal to 300%/380%/540% of Evanescia's ATK to one designated enemy. Additionally gains 4 Punchline.", elation),
    // Hits at random after the hit on all enemies, as her page's Ultimate has (other amounts and another count): the
    // Elation DMG "to the enemy target randomly attacked by the Ultimate" follows one of these.
    row("Swordsong", "Ultimate", "Deals Physical DMG equal to 150%/190%/270% of Evanescia's ATK to all enemy targets, then deals 3 instance(s) of DMG, with each instance dealing Physical DMG equal to 110%/140%/200% of Evanescia's ATK to one random enemy target.", elation),
    row("Youth: Halcyon Evermore", "Talent", 'Energy and "Certified Banger" feed each other, at most 100 at a time.', role("150502")),
    row("Evermore", "Talent", '"Master Fox" launches Follow-Up ATK, dealing Physical DMG equal to 90%/110%/160% of Evanescia\'s ATK to all enemies. While Evanescia holds "Certified Banger":\nUsing her Skill deals 22%/27%/39% Physical Elation DMG to the attacked enemy target.\nUsing her Ultimate deals 32%/40%/58% Physical Elation DMG to all enemies and deals 36%/45%/65% Physical Elation DMG to the enemy target randomly attacked by the Ultimate. The Ultimate\'s Elation DMG counts "Certified Banger" at least equal to Max Energy.\n"Master Fox"\'s Follow-Up ATK deals 28%/35%/50% Physical Elation DMG to all enemies.', elation),
    row("Discipline: Final Verdict", "Elation Skill", 'Deals Physical Elation DMG equal to 140%/175%/252%/392% to all enemies and additionally gains 5 point(s) of "Certified Banger."'),
    // 480: the Energy both of her cards list on the wiki (4.7), above the 400 the simulator read as a cost until the
    // second version of this task. The fixture's other pages have the helper's 100.
  ] }, 480),
};
export const ELATION_PACK: CwPack = { ...STAGE2_PACK, info: { ...info, ...elationInfo }, source: "Offline stage 2 fixtures (Elation pages)" };
