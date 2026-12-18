/**
 * Team buffs and enemy debuffs that are played in the fight itself: an effect has an owner, the action that applies
 * it, the units it changes, the amount for its owner's star, the kind of damage it changes, a base chance, stack
 * rules and an end. Nothing here is an average over a fight.
 *
 * Two parts:
 * - `readTeamEffects`: the reader. Each shape below is one sentence form of the 4.7 character pages, matched as a whole
 *   sentence, and it becomes an effect only when the page also says what applies it (the trigger). A sentence whose
 *   trigger the page does not give, or that needs a count the fight does not keep, is listed in `unplayed` with the
 *   reason and changes nothing. No amount is invented and none is scaled.
 * - `createTeamEffects`: the fight-local state. The engine tells it what happened (a move was used, a turn started, an
 *   ally lost HP) and asks it three questions when damage is worked out: what an attacker's DMG dealt is increased by,
 *   what an enemy's DMG received is increased by, and what an enemy's DMG dealt is reduced by.
 *
 * Until stage 2 these sentences were either not read at all, or turned into a permanent stat for the whole squad at an
 * assumed share of the fight (kits.ts, KIT_ASSUMED.uptime). A sentence that is played here gives no such stat.
 */

import { sentencesOf } from "../abilities";

/**
 * ASSUMED: what the pages leave open. Each entry is a rule of the simulator's, kept here and named by the effects that
 * lean on it (`TeamEffectDef.assumed`), so the coverage record can say which effect stands on which reading.
 */
export const TEAM_ASSUMED = {
  /** Currency Wars pages list no Effect RES for enemies and no Effect Hit Rate for anyone. */
  resistance: "enemies have no Effect RES: an effect lands with its base chance as written, and a base chance of 100% or more always lands",
  /** One seeded draw per unit the effect would be put on; none when the chance is certain. */
  roll: "a base chance under 100% is one seeded draw per enemy it could land on (per use for a state its owner gains)",
  /** How two increases meet. The pages give each amount alone. */
  stacking: "increases to the same thing from different effects add up; the same effect applied again starts its duration again and does not add, unless the page gives it stacks",
  /** Where an ally's increase goes. Equipment's "DMG Amplification" already has this conversion (combat.ts damageFactor). */
  amplification: "an ally's \"DMG dealt\" or \"DMG Amplification\" increase is added to the DMG Amplification they start the fight with and converted like it (the soft cap of combat.ts), not multiplied on top",
  /** What an enemy-side change multiplies. */
  received: "an enemy's \"DMG received\" increase multiplies every hit that reaches it by 1 + the sum, except True DMG shares and carried overkill, which are amounts already worked out; an enemy's \"DMG dealt\" reduction multiplies what it deals by 1 − the sum",
  /** Robin's page states this for "Aria" (one less at the start of each of her turns). The other pages give a number of turns only. */
  countdown: "a duration counts down at the start of the turn of the unit that has the state; an enemy takes the DoT of that turn start first",
  /** Cipher's "Weaken" has no duration on the page. */
  noDuration: "a state the page gives no duration stays on the unit that has it for the rest of the fight",
  /** A character who takes a killing blow revives at once (engine.ts). The pages do not say what a knock-down removes. */
  ownerDown: "a knocked-down owner keeps their effects, and so do the enemies they put one on",
  /** Who "the ally squad" is for DMG dealt. */
  squad: "\"the ally squad\" is every character of the squad, On-Field and Off-Field; what a character's own summon or memosprite deals follows its owner; a Bond's helper has no DMG Amplification and gets nothing",
  /** The board's On-Field places are a row of four; the wiki does not number them. */
  slot1: "\"on-field Slot 1\" is the first On-Field place of the board",
  /** "When entering combat" is one moment for the whole squad. The pages do not order what happens in it. */
  entry: "what a character gains \"when entering combat\" is on before any entering-combat attack of the squad is dealt, whatever the order of the board",
  /** A move an effect belongs to lists the effect before or beside its damage. */
  order: "an effect a Skill or an Ultimate applies is on before that move's own hits; one a hit inflicts, or a move gives \"after use\", is on after them",
  /** Jiaoqiu's and Castorice's pages give a cap and a duration, not what a new stack does to the duration. */
  stackRefresh: "a new stack starts the duration again for all stacks; at the cap a new one only does that",
  /** Castorice's stacks: each time an ally loses HP (Off-Field: an On-Field ally). The pages do not say what counts as a loss. */
  hpLoss: "an ally loses HP when an enemy's hit takes HP after the Shield, when a burn takes HP and when the HP cost of a move is paid; each is one stack",
  /** Jiaoqiu's On-Field page lists no Basic ATK, Skill or Ultimate of her own. */
  standIn: "the page lists none of the moves that inflict it: the turn attack and the Ultimate the fight gives the character stand for them, one stack per enemy a use hits",
} as const;
export type TeamAssumption = keyof typeof TEAM_ASSUMED;

/** What an effect changes: an enemy's DMG received, an ally's DMG dealt, or an enemy's DMG dealt. */
export type TeamStat = "dmg-taken" | "dmg-dealt" | "enemy-dmg-dealt";
export interface TeamChange {
  stat: TeamStat;
  /**
   * Whose: the unit that has the state ("holder"), every enemy of the fight whatever its wave ("enemies"), every
   * character of the squad ("squad"), or the character in On-Field Slot 1 ("slot-1").
   */
  who: "holder" | "enemies" | "squad" | "slot-1";
  /** For the owner's star, as written (0.2 = 20%). At one stack when the effect stacks. */
  amount: number;
  /** What each stack after the first adds. */
  perStack?: number;
  /** Only this kind of damage ("DoT received by an additional…"). Absent: all damage. */
  damage?: "dot";
}
/** What applies an effect. */
export type TeamTrigger =
  /** In effect while its owner fights: an unconditional sentence of a Talent. */
  | { on: "always" }
  /** "When entering combat". */
  | { on: "entry" }
  /** The owner's turn move is used (a Skill the page says is used "during action"). */
  | { on: "turn-move" }
  /** The owner's Ultimate is cast. */
  | { on: "ultimate" }
  /** The owner's turn move or Ultimate hits an enemy: applied to each enemy that use hit. */
  | { on: "hit" }
  /** An ally loses HP (`onField`: only an On-Field ally's loss counts). */
  | { on: "hp-loss"; onField: boolean }
  /** A summon or memosprite of the owner has used the row of this name. */
  | { on: "ability"; name: string };

export interface TeamEffectDef {
  /** Unique within a kit. */
  id: string;
  /** The state's name on the page ("Aria", "Weaken"), or the row's when the page names none. */
  name: string;
  /** The ability row it stands in. */
  source: string;
  /** Every sentence of the page it was read from: the amount, the trigger, the stacks and the duration. */
  sentences: string[];
  triggers: TeamTrigger[];
  /** Base chance as written (1.2 = 120%). Absent: the page states none, and it always applies. */
  chance?: number;
  /** Who has the state, and so whose turns count it down: the owner, every enemy standing when it is applied, or each enemy hit. */
  holder: "owner" | "enemies" | "enemy-hit";
  changes: TeamChange[];
  /** The most stacks ("capped at 5 stack(s)"). Absent: it does not stack. */
  stacks?: number;
  /** Turns it lasts. Absent: no duration on the page (TEAM_ASSUMED.noDuration), or "throughout this combat". */
  turns?: number;
  /** 'When the "Counter" Bond is active, instead…': the squad leaves the effect out while that Bond is active (fight/squad.ts). */
  unless?: { bond: string };
  /** "played": condition, target, amount, owner and duration are all the page's. "partial": some of it is, with `reason`. */
  status: "played" | "partial";
  /** What is played, and what of the sentence is not. Ends with the ASSUMED readings it leans on. */
  reason: string;
  assumed: TeamAssumption[];
}

export interface TeamReading {
  effects: TeamEffectDef[];
  /** Sentences the reader knows and the fight does not play, with the reason. */
  unplayed: Map<string, string>;
}

type Row = { name: string; types: string[]; effect: string };
const NUMS = String.raw`(\d[\d,.]*%(?:\s*\/\s*\d[\d,.]*%)*)`;
/** "15%/20%/25%/30%" → the value for a star as a share (0.15). A list shorter than the star keeps its last value. */
export function teamAmount(text: string, stars: number): number {
  const parts = text.replace(/,/g, "").split("/").map((x) => parseFloat(x));
  return (parts[Math.min(Math.max(1, stars), parts.length) - 1] ?? 0) / 100;
}
const re = (source: string) => new RegExp(`^${source}$`);
const quote = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;
/** "Use during action." / "Use when taking action.": the page says the row is what the character does on their turn. */
const USED_ON_TURN = /^Use (?:during action|when taking action)\b/i;

const SHAPES = {
  /** Black Swan, Cipher (Talent): "Increases DMG taken by all enemy targets by 20%/25%/30%/35%." */
  passiveTaken: re(String.raw`Increases DMG (?:taken|received) by all (?:enemies|enemy targets) by ${NUMS}\.`),
  /** Hysilens (Skill): "Has a 100% base chance to increase the DMG received by all enemies by 15%/…, lasting for 3 turn(s)." */
  skillTaken: re(String.raw`Has a (\d+)% base chance to increase the DMG received by all enemies by ${NUMS}, lasting for (\d+) turn\(s\)\.`),
  /** Cipher (Skill): "Has a 120% base chance to Weaken all enemies, reducing their DMG dealt by 10%/… and increasing their DMG received by 20%/…." */
  weaken: re(String.raw`Has a (\d+)% base chance to (Weaken) all enemies, reducing their DMG dealt by ${NUMS} and increasing their DMG received by ${NUMS}\.`),
  /** Robin (Skill): 'Gains "Aria": Increase DMG dealt by the ally squad by 50%/…, lasting for 3 turn(s).' */
  squadDealt: re(String.raw`Gains "([^"]+)": Increase DMG dealt by the ally squad by ${NUMS}, lasting for (\d+) turn\(s\)\.`),
  /** Mydei (Talent): "Increases the on-field Slot 1's DMG Amplification by 15%/30%/45%/60%." */
  slot1: re(String.raw`Increases the on-field Slot 1's DMG Amplification by ${NUMS}\.`),
  /** Jiaoqiu (Talent): the stack's trigger, its amounts at one stack, what each further stack adds, its cap and duration. */
  stackHit: re(String.raw`When (.+?) hits an enemy with Basic ATK, Skill or Ultimate, there is a (\d+)% base chance to inflict 1 stack of "([^"]+)" on them\.`),
  stackOne: re(String.raw`At 1 stack, increases DMG received by the enemy by ${NUMS} and DoT received by an additional ${NUMS}\.`),
  stackMore: re(String.raw`Then, each subsequent stack increases DMG received by ${NUMS} and DoT received by an additional ${NUMS}\.`),
  stackCap: re(String.raw`"([^"]+)" is capped at (\d+) stack\(s\) and lasts for (\d+) turn\(s\)\.`),
  /** Castorice, Off-Field (two sentences) and On-Field (one). */
  hpLossOff: re(String.raw`When an on-field ally target suffers HP loss, DMG dealt by (.+?) and (.+?) increases by ${NUMS}\.`),
  hpLossOffStacks: re(String.raw`This effect can stack up to (\d+) time\(s\), lasting for (\d+) turn\(s\)\.`),
  hpLossOn: re(String.raw`When allies lose HP, the DMG dealt by (.+?) and (.+?) increases by ${NUMS}, stacking up to (\d+) time\(s\) and lasting for (\d+) turn\(s\)\.`),
  /** Sparkle (Ultimate): a named state for its owner, DMG taken by all enemies by a stated amount plus a multiple of Height, for a number of turns. */
  heightTaken: re(String.raw`Additionally, grants (.+?) "([^"]+?),?" increasing DMG taken by all enemies by \(${NUMS} \+ (\d[\d.]*)% × Height\), lasting for (\d+) turn\(s\)\.`),
  /** Evernight, Off-Field (in the memosprite's skill): the state "throughout this combat". */
  stateForFight: re(String.raw`Moreover, (.+?) will remain in the "([^"]+)" state throughout this combat, during which the DMG received by all enemies increases by ${NUMS}, and the DMG dealt by both (.+?) and (.+?) increases by ${NUMS}\.`),
  /** Evernight, On-Field (Talent): the same state's increase, on a page that gives no way into the state. */
  whileState: re(String.raw`When (.+?) is in the "([^"]+)" state, DMG received by all enemy targets additionally increases by ${NUMS}\.`),
  /** Castorice's memosprite: "Deals 6 instance(s) of DMG, …, and increasing DMG received by all enemies by 15.0%/…, lasting for 2 turn(s)." */
  afterHits: re(String.raw`Deals .+, and increasing DMG received by all enemies by ${NUMS}, lasting for (\d+) turn\(s\)\.`),
} as const;

/** A row that states a stack's amounts and not what puts a stack on an enemy. */
const NO_STACK_TRIGGER = "No sentence of the page says how an enemy gets a stack, so the fight never puts one on.";
const said = (list: TeamAssumption[]) => (list.length ? ` ASSUMED: ${list.map((k) => TEAM_ASSUMED[k]).join("; ")}.` : "");

/**
 * The team effects of one ability group, for its owner's star.
 * `plays`: whether a summon or memosprite of the kit uses the row of that name in the fight (moves.ts decides). A
 * sentence in a row the fight never uses is not an effect.
 */
export function readTeamEffects(rows: readonly Row[], stars: number, owner: string, plays: (row: string) => boolean = () => false): TeamReading {
  const effects: TeamEffectDef[] = [];
  const unplayed = new Map<string, string>();
  const all = rows.flatMap((r) => sentencesOf(r.effect));
  const push = (d: Omit<TeamEffectDef, "id" | "reason"> & { says: string }) => {
    const { says, ...def } = d;
    let id = `${def.source}:${def.name}`;
    for (let n = 2; effects.some((e) => e.id === id); n++) id = `${def.source}:${def.name}:${n}`;
    effects.push({ ...def, id, reason: says + said(def.assumed) });
  };
  for (const row of rows) {
    const types = row.types.join(" ");
    // A row of the "Summon" Bond is NOT PLAYED, with the Bond or without it (kits.ts).
    if (/^Summon\b/i.test(types) || /^Takes effect only when the "Summon" Bond is active/i.test(row.effect.trim())) continue;
    const list = sentencesOf(row.effect);
    const memo = /Memosprite/i.test(types);
    const talent = /Talent/i.test(types) && !memo;
    const skill = /Skill/i.test(types) && !memo && !/Elation/i.test(types);
    const ultimate = /Ultimate/i.test(types);
    const onTurn = list.some((s) => USED_ON_TURN.test(s));
    const noUse = `"${row.name}" does not say when it is used (no "Use during action"), so nothing in the fight applies it.`;
    for (const sen of list) {
      let m: RegExpExecArray | null;
      if (talent && (m = SHAPES.passiveTaken.exec(sen))) {
        const amount = teamAmount(m[1], stars);
        push({ name: row.name, source: row.name, sentences: [sen], triggers: [{ on: "always" }], holder: "owner", changes: [{ stat: "dmg-taken", who: "enemies", amount }], status: "played", assumed: [],
          says: `Every enemy of every wave takes ${pct(amount)} more DMG from the start of the fight, as a multiplier on each hit that reaches it (True DMG shares and carried overkill are amounts already worked out and take nothing again). It adds to other increases of DMG received.` });
      } else if (skill && (m = SHAPES.skillTaken.exec(sen))) {
        if (!onTurn) { unplayed.set(sen, noUse); continue; }
        const amount = teamAmount(m[2], stars), turns = Number(m[3]);
        push({ name: row.name, source: row.name, sentences: [sen], triggers: [{ on: "turn-move" }], chance: Number(m[1]) / 100, holder: "enemies", changes: [{ stat: "dmg-taken", who: "holder", amount }], turns, status: "partial",
          assumed: ["resistance", "countdown", "order", "stacking"],
          says: `Each time its owner's Skill is used, every enemy standing takes ${pct(amount)} more DMG for ${turns} of its own turns; using it again starts the ${turns} turns again. An enemy of a later wave has it from the next use.` });
      } else if (skill && (m = SHAPES.weaken.exec(sen))) {
        if (!onTurn) { unplayed.set(sen, noUse); continue; }
        const less = teamAmount(m[3], stars), more = teamAmount(m[4], stars);
        push({ name: m[2], source: row.name, sentences: [sen], triggers: [{ on: "turn-move" }], chance: Number(m[1]) / 100, holder: "enemies",
          changes: [{ stat: "enemy-dmg-dealt", who: "holder", amount: less }, { stat: "dmg-taken", who: "holder", amount: more }], status: "partial",
          assumed: ["resistance", "noDuration", "order", "stacking"],
          says: `Each time its owner's Skill is used, every enemy standing is Weakened: it deals ${pct(less)} less DMG and takes ${pct(more)} more. An enemy of a later wave is Weakened from the next use.` });
      } else if (skill && (m = SHAPES.squadDealt.exec(sen))) {
        const state = m[1], amount = teamAmount(m[2], stars), turns = Number(m[3]);
        const entry = all.find((s) => re(String.raw`When entering combat, gains the Skill's "${quote(state)}" effect\.`).test(s));
        const count = list.find((s) => /^This duration decreases by 1 at the start of .+? every turn\.$/.test(s));
        const triggers: TeamTrigger[] = [...(entry ? [{ on: "entry" as const }] : []), ...(onTurn ? [{ on: "turn-move" as const }] : [])];
        if (!triggers.length) { unplayed.set(sen, `No sentence of the page gives its owner "${state}" at a moment the fight has: ${noUse}`); continue; }
        push({ name: state, source: row.name, sentences: [sen, ...(entry ? [entry] : []), ...(count ? [count] : [])], triggers, holder: "owner", changes: [{ stat: "dmg-dealt", who: "squad", amount }], turns, status: "partial",
          assumed: ["amplification", "squad", ...(entry ? ["entry" as const] : []), ...(count ? [] : ["countdown" as const])],
          says: `Its owner has "${state}" ${entry ? "from entering combat" : "from each use of the Skill"}: the squad's characters deal ${pct(amount)} more DMG for ${turns} turns`
            + (count ? ", counted down at the start of each of its owner's turns as the page says." : ".")
            + (onTurn ? "" : ` After those turns it ends: the page does not say when ${owner} uses the Skill again, so no later "${state}" is played.`) });
      } else if (talent && (m = SHAPES.slot1.exec(sen))) {
        const amount = teamAmount(m[1], stars);
        const instead = list[list.indexOf(sen) + 1];
        const bond = instead && /^When the "([^"]+)" Bond is active, instead /.exec(instead)?.[1];
        push({ name: row.name, source: row.name, sentences: [sen], triggers: [{ on: "always" }], holder: "owner", changes: [{ stat: "dmg-dealt", who: "slot-1", amount }], ...(bond && { unless: { bond } }), status: "partial",
          assumed: ["slot1", "amplification"],
          says: `The character in On-Field Slot 1 has ${pct(amount)} more DMG Amplification for the whole fight, and nobody else has; an empty Slot 1 gives it to nobody.`
            + (bond ? ` While the "${bond}" Bond is active the squad leaves it out, as the next sentence says.` : "") });
        // The "instead" sentence: its first half (no Slot 1 increase with the Bond) is the `unless` above. What it
        // gives instead is NOT PLAYED: no rule of the fight puts DMG Amplification on what the sentence names.
        if (bond) unplayed.set(instead, `While the "${bond}" Bond is active the squad leaves the Slot 1 increase out, as this sentence says. NOT PLAYED: the increase it names instead, which no rule of the fight applies.`);
      } else if (talent && (m = SHAPES.stackOne.exec(sen))) {
        const hit = list.map((s) => SHAPES.stackHit.exec(s)).find(Boolean);
        // No sentence says how an enemy gets a stack: no effect. The row's other stack sentences are named below.
        if (!hit) { unplayed.set(sen, NO_STACK_TRIGGER); continue; }
        const state = hit[3];
        const more = list.map((s) => SHAPES.stackMore.exec(s)).find(Boolean);
        const cap = list.map((s) => SHAPES.stackCap.exec(s)).find((c) => c?.[1] === state);
        const all1 = teamAmount(m[1], stars), dot1 = teamAmount(m[2], stars);
        // Further stacks only as the page states them: the amount each adds and the cap. Without both, one stack's
        // amounts are all that is played, however often it is inflicted again.
        const grows = !!more && !!cap;
        // The growth sentence without the cap is known and NOT PLAYED: it is no stack of the effect, and the kit
        // reader must not take it for a ramp of its owner's own damage either (kits.ts skips every `unplayed` sentence).
        if (more && !cap) unplayed.set(more[0], `NOT PLAYED: the page states what each further stack of "${state}" adds and not how many stacks there can be (no '"${state}" is capped at …' sentence), so no stack after the first is counted and nothing stands in for this amount.`);
        const stacks = grows ? Number(cap![2]) : undefined;
        const turns = cap ? Number(cap[3]) : undefined;
        push({ name: state, source: row.name, sentences: [sen, hit[0], ...(grows ? [more![0]] : []), ...(cap ? [cap[0]] : [])], triggers: [{ on: "hit" }], chance: Number(hit[2]) / 100, holder: "enemy-hit",
          changes: [
            { stat: "dmg-taken", who: "holder", amount: all1, ...(grows && { perStack: teamAmount(more![1], stars) }) },
            { stat: "dmg-taken", who: "holder", amount: dot1, damage: "dot", ...(grows && { perStack: teamAmount(more![2], stars) }) },
          ], ...(stacks && { stacks }), ...(turns && { turns }), status: "partial",
          assumed: ["standIn", "resistance", "countdown", "stackRefresh", "stacking", ...(turns ? [] : ["noDuration" as const])],
          says: `An enemy its owner's turn attack or Ultimate hits gets 1 stack of "${state}": it takes ${pct(all1)} more DMG, and DoT a further ${pct(dot1)}`
            + (grows ? `; each further stack adds ${pct(teamAmount(more![1], stars))} and ${pct(teamAmount(more![2], stars))}, up to the stated ${stacks} stacks`
              : more ? "; the page states an amount for further stacks and no cap on them, so one stack's amounts are all that is played"
              : "; the page states no amount for further stacks, so one stack's amounts are all that is played")
            + (turns ? `, for ${turns} of the enemy's turns.` : ".") });
      } else if ((m = SHAPES.hpLossOff.exec(sen)) || (m = SHAPES.hpLossOn.exec(sen))) {
        const onField = SHAPES.hpLossOff.test(sen);
        const more = onField ? list.map((s) => SHAPES.hpLossOffStacks.exec(s)).find(Boolean) : null;
        const stacks = onField ? Number(more?.[1] ?? 0) : Number(m[4]), turns = onField ? Number(more?.[2] ?? 0) : Number(m[5]);
        // "DMG dealt by Castorice and Netherwing": the owner, named first, and a summon of theirs.
        if (m[1] !== owner && !owner.startsWith(m[1])) { unplayed.set(sen, `The sentence names ${m[1]}, who is not this page's character.`); continue; }
        const amount = teamAmount(m[3], stars);
        push({ name: row.name, source: row.name, sentences: [sen, ...(more ? [more[0]] : [])], triggers: [{ on: "hp-loss", onField }], holder: "owner",
          changes: [{ stat: "dmg-dealt", who: "holder", amount, ...(stacks > 1 && { perStack: amount }) }], ...(stacks > 1 && { stacks }), ...(turns && { turns }), status: "partial",
          assumed: ["hpLoss", "amplification", "countdown", "stackRefresh", ...(turns ? [] : ["noDuration" as const])],
          says: `Each time an ${onField ? "On-Field ally" : "ally"} loses HP, ${m[1]} deals ${pct(amount)} more DMG${stacks > 1 ? `, up to the stated ${stacks} stacks` : ""}${turns ? `, for ${turns} of ${m[1]}'s turns` : ""}; what ${m[2]} deals follows its owner's.` });
      } else if (ultimate && (m = SHAPES.heightTaken.exec(sen))) {
        const amount = teamAmount(m[3], stars), turns = Number(m[5]);
        push({ name: m[2], source: row.name, sentences: [sen], triggers: [{ on: "ultimate" }], holder: "owner", changes: [{ stat: "dmg-taken", who: "enemies", amount }], turns, status: "partial",
          assumed: ["countdown", "order", "stacking"],
          says: `Each Ultimate gives its owner "${m[2]}" for ${turns} of their turns: every enemy takes the stated ${pct(amount)} more DMG while they have it. NOT PLAYED: the further ${m[4]}% × Height (Height is not tracked, so it counts as 0).` });
      } else if (memo && (m = SHAPES.stateForFight.exec(sen))) {
        if (!plays(row.name)) { unplayed.set(sen, `The fight does not use "${row.name}", so its owner never enters the "${m[2]}" state.`); continue; }
        const taken = teamAmount(m[3], stars), dealt = teamAmount(m[6], stars);
        push({ name: m[2], source: row.name, sentences: [sen], triggers: [{ on: "ability", name: row.name }], holder: "owner",
          changes: [{ stat: "dmg-taken", who: "enemies", amount: taken }, { stat: "dmg-dealt", who: "holder", amount: dealt }], status: "partial",
          assumed: ["amplification", "order", "stacking"],
          says: `From the first use of "${row.name}" to the end of the fight ${m[1]} is in the "${m[2]}" state: every enemy takes ${pct(taken)} more DMG, and ${m[4]} and ${m[5]} deal ${pct(dealt)} more.` });
      } else if (talent && (m = SHAPES.whileState.exec(sen))) {
        unplayed.set(sen, `No row of this page puts ${m[1]} into the "${m[2]}" state (the Off-Field page does, through its memosprite's skill), so the state is never on here.`);
      } else if (memo && (m = SHAPES.afterHits.exec(sen))) {
        if (!plays(row.name)) { unplayed.set(sen, `The fight does not use "${row.name}" (the page ties it to a count the fight does not keep), so the increase of DMG received it brings is never applied.`); continue; }
        const amount = teamAmount(m[1], stars), turns = Number(m[2]);
        push({ name: row.name, source: row.name, sentences: [sen], triggers: [{ on: "ability", name: row.name }], holder: "enemies", changes: [{ stat: "dmg-taken", who: "holder", amount }], turns, status: "partial",
          assumed: ["countdown", "order", "stacking"],
          says: `After each use of "${row.name}", every enemy standing takes ${pct(amount)} more DMG for ${turns} of its own turns. The hits of the sentence are the memosprite's own and are claimed apart.` });
      }
    }
    // A stack the row does not complete: no amount at one stack, or no sentence that says how an enemy gets one. No
    // effect was made, so every sentence of the row about the stack is known and NOT PLAYED: how it is inflicted, what
    // further stacks add, its cap and duration. None of them is left to the generic kit reader, which takes "each
    // subsequent stack increases DMG" for a ramp of its owner's own damage (kits.ts reads nothing from an `unplayed`
    // sentence). Until stage 2's second review only the "At 1 stack" sentence was named when the trigger was missing,
    // and a page with the growth sentence and no trigger gave its owner +12% a turn (100, 112, 124 for a hit of 100).
    if (talent) {
      const hit = list.map((s) => SHAPES.stackHit.exec(s)).find(Boolean);
      const one = list.some((s) => SHAPES.stackOne.test(s));
      if (!hit || !one) {
        const state = hit?.[3];
        const why = `NOT PLAYED: the page gives no amount for one stack${state ? ` of "${state}"` : ""} (no "At 1 stack, …" sentence), so a stack would change nothing and none is put on.`;
        // The cap sentence names its state. Without the sentence that inflicts the stack the row does not name the
        // state its amounts belong to, so a cap in the same row is taken to be this stack's.
        const about = (sen: string) => { const cap = SHAPES.stackCap.exec(sen); return SHAPES.stackHit.test(sen) || SHAPES.stackMore.test(sen) || (!!cap && (!state || cap[1] === state)); };
        if (one || list.some((s) => SHAPES.stackHit.test(s) || SHAPES.stackMore.test(s)))
          for (const sen of list) if (about(sen) && !unplayed.has(sen))
            unplayed.set(sen, one ? "NOT PLAYED: no sentence of the page says how an enemy gets a stack, so the fight never puts one on, and nothing stands in for what this sentence states about the stack." : why);
      }
    }
  }
  return { effects, unplayed };
}

/** One effect in words, for the character card ("<state> (entering combat, 3 turns): the squad: 40% more DMG dealt"). */
export function describeTeamEffect(d: TeamEffectDef): string {
  const what = d.changes.map((c) => {
    const amount = `${pct(c.amount)}${c.perStack ? ` (+${pct(c.perStack)} per further stack)` : ""}`;
    const who = c.who === "enemies" ? "all enemies" : c.who === "squad" ? "the squad" : c.who === "slot-1" ? "On-Field Slot 1" : d.holder === "owner" ? "its owner" : d.holder === "enemies" ? "all enemies standing" : "each enemy hit";
    return c.stat === "dmg-dealt" ? `${who}: ${amount} more DMG dealt` : c.stat === "enemy-dmg-dealt" ? `${who}: ${amount} less DMG dealt` : `${who}: ${amount} more ${c.damage === "dot" ? "DoT" : "DMG"} received`;
  }).join(" · ");
  // The condition as it is played: a Bond that switches the effect off and an On-Field restriction are part of it.
  const when = d.triggers.map((t) => (t.on === "always" ? (d.unless ? `always, except while the "${d.unless.bond}" Bond is active` : "always") : t.on === "entry" ? "entering combat" : t.on === "turn-move" ? "each turn move" : t.on === "ultimate" ? "each Ultimate" : t.on === "hit" ? "on hit"
    : t.on === "hp-loss" ? (t.onField ? "when an On-Field ally loses HP" : "when an ally loses HP") : `after "${t.name}"`)).join(" and ");
  return `${d.name} (${when}${d.chance !== undefined ? `, ${Math.round(d.chance * 100)}% base chance` : ""}${d.stacks ? `, up to ${d.stacks} stacks` : ""}${d.turns ? `, ${d.turns} turns` : ""}): ${what}`;
}

// ------------------------------------------------------------------------------------------------ fight-local state

/** One state on one unit. */
export interface TeamInstance {
  /** `<owner id>:<effect id>`. */
  id: string;
  owner: string;
  def: TeamEffectDef;
  /** The unit that has it: its turns count it down. */
  holder: string;
  stacks: number;
  /** Turns left; null = no end. */
  left: number | null;
}
/**
 * What one use did to one unit. `fresh`: the unit did not have the effect. `changed`: the use made a difference (the
 * effect is new, a stack was added or a duration started again); a state without a duration that is applied to a unit
 * that has it already changes nothing, and the fight's feed does not tell it again.
 */
export interface TeamApplied { def: TeamEffectDef; owner: string; holder: string; landed: boolean; stacks: number; fresh: boolean; changed: boolean }
export interface TeamHost {
  /** The fight's seeded generator. Drawn only for a base chance under 100%. */
  rng: () => number;
  /** The enemies standing in the wave now, by id. */
  standing: () => string[];
  /** The character in On-Field Slot 1, by id. */
  slot1: () => string | undefined;
}
export interface TeamEffects {
  /** Give an owner an effect of their kit. Nothing is on until something applies it. */
  add(owner: string, def: TeamEffectDef): void;
  /** Whether an owner has an effect a trigger of this kind applies. */
  listens(owner: string, on: TeamTrigger["on"]): boolean;
  /**
   * Something happened that may apply an owner's effects. `hit`: the enemies the move hit, for an effect put on each
   * enemy hit. Returns what was applied, in order, for the fight's feed.
   */
  fire(owner: string, trigger: TeamTrigger, hit?: readonly string[]): TeamApplied[];
  /** The start of a unit's turn: its states count down. Returns the ones that ended. */
  tick(unit: string): TeamInstance[];
  /** The DMG Amplification a character's effects add at this moment (a share: 0.5 = +50%). */
  dealt(attacker: string): number;
  /** What an enemy's DMG received is increased by, for a DoT tick or any other hit. */
  taken(enemy: string, dot: boolean): number;
  /** What an enemy's DMG dealt is reduced by. */
  weakened(enemy: string): number;
  list(): TeamInstance[];
}

const valueOf = (c: TeamChange, stacks: number) => c.amount + (c.perStack ?? 0) * (stacks - 1);
const matches = (t: TeamTrigger, ev: TeamTrigger) => t.on === ev.on
  && (t.on !== "ability" || (ev.on === "ability" && t.name === ev.name))
  && (t.on !== "hp-loss" || !t.onField || (ev.on === "hp-loss" && ev.onField));

export function createTeamEffects(host: TeamHost): TeamEffects {
  const kits = new Map<string, TeamEffectDef[]>();
  let live: TeamInstance[] = [];
  const put = (owner: string, def: TeamEffectDef, holder: string): TeamApplied => {
    // Certain at 100% or more, with no draw (TEAM_ASSUMED.resistance, roll).
    const p = def.chance ?? 1;
    if (p < 1 && !(host.rng() < p)) return { def, owner, holder, landed: false, stacks: 0, fresh: false, changed: false };
    const id = `${owner}:${def.id}`;
    const have = live.find((x) => x.id === id && x.holder === holder);
    if (have) {
      // The same effect again: one more stack where the page gives stacks, and the duration starts again.
      const before = have.stacks;
      if (def.stacks) have.stacks = Math.min(def.stacks, have.stacks + 1);
      have.left = def.turns ?? null;
      return { def, owner, holder, landed: true, stacks: have.stacks, fresh: false, changed: have.stacks !== before || def.turns !== undefined };
    }
    live.push({ id, owner, def, holder, stacks: 1, left: def.turns ?? null });
    return { def, owner, holder, landed: true, stacks: 1, fresh: true, changed: true };
  };
  return {
    add(owner, def) {
      const list = kits.get(owner) ?? [];
      if (list.some((d) => d.id === def.id)) throw new Error(`team effects: "${def.id}" is given to "${owner}" twice`);
      kits.set(owner, [...list, def]);
    },
    listens: (owner, on) => !!kits.get(owner)?.some((d) => d.triggers.some((t) => t.on === on)),
    fire(owner, trigger, hit) {
      const out: TeamApplied[] = [];
      for (const def of kits.get(owner) ?? []) {
        if (!def.triggers.some((t) => matches(t, trigger))) continue;
        const standing = def.holder === "owner" ? [] : host.standing();
        const holders = def.holder === "owner" ? [owner] : def.holder === "enemies" ? standing : (hit ?? []).filter((id) => standing.includes(id));
        for (const holder of holders) out.push(put(owner, def, holder));
      }
      return out;
    },
    tick(unit) {
      if (!live.length) return [];
      const gone: TeamInstance[] = [];
      live = live.filter((x) => {
        if (x.holder !== unit || x.left === null) return true;
        x.left--;
        if (x.left > 0) return true;
        gone.push(x);
        return false;
      });
      return gone;
    },
    dealt(attacker) {
      let n = 0;
      for (const x of live) for (const c of x.def.changes) {
        if (c.stat !== "dmg-dealt") continue;
        if (c.who === "squad" || (c.who === "holder" && x.holder === attacker) || (c.who === "slot-1" && host.slot1() === attacker)) n += valueOf(c, x.stacks);
      }
      return n;
    },
    taken(enemy, dot) {
      let n = 0;
      for (const x of live) for (const c of x.def.changes) {
        if (c.stat !== "dmg-taken" || (c.damage === "dot" && !dot)) continue;
        if (c.who === "enemies" || (c.who === "holder" && x.holder === enemy)) n += valueOf(c, x.stacks);
      }
      return n;
    },
    weakened(enemy) {
      let n = 0;
      for (const x of live) for (const c of x.def.changes) if (c.stat === "enemy-dmg-dealt" && c.who === "holder" && x.holder === enemy) n += valueOf(c, x.stacks);
      return n;
    },
    list: () => live.map((x) => ({ ...x })),
  };
}
