/**
 * Every summon and memosprite of a kit, once (defect 2).
 *
 * Until stage 2 a memosprite could reach a fight twice: its skill was part of its owner's turn move (moves.ts), and
 * the same page also made a named helper with an ASSUMED share of the owner's Strength (kits.ts, fight/squad.ts). A
 * summon's own Follow-Up ATK ("When taking action, Numby launches…") was dealt by its owner on the owner's turns,
 * beside that helper. This file is now the one place a kit's summons come from:
 *
 * - `readSummons` reads who a page summons: the name, whether it is a memosprite, when it arrives, and the values the
 *   page states for it (Max HP as a share of its owner's, SPD as a share of its owner's or in points, the resource it
 *   feeds, the extra turn that resource grants, Hits Per Action). Rows of the "Summon" Bond are not read.
 * - `summonRows` says which sentences of a row describe a summon's own action, so moves.ts gives their hits to the
 *   summon and not to the owner.
 * - `summonDefs` turns that into `Profile.summons`: one record per summon that is fielded, with its abilities as
 *   plain ability definitions (fight/abilityTypes.ts). The fight's dispatcher plays them like any ability.
 * - `fieldSummons` makes the actors of a fight: exactly one per record, owned by the character whose profile lists
 *   it. Nothing else creates a kit summon, so one instance cannot act through two paths.
 *
 * A summon is in one of three states, and never in two:
 * 1. The page lists what it deals (a Memosprite Skill, or an action of its own). It deals that, sized like its owner's
 *    kit: its hits are multiples of the owner's 100%-of-ATK hit, and the kit is measured with it (fight/kitSize.ts).
 * 2. The page lists damage for it that the fight cannot play (it needs a count the fight does not keep). It is on the
 *    field, counts as a summon and deals nothing. No ASSUMED share stands in for it.
 * 3. The page lists no damage for it at all. It deals the one ASSUMED helper share (SUMMONS_ASSUMED.helperShare).
 *
 * Everything the simulator chooses here is in SUMMONS_ASSUMED, with its reason.
 */
import { SUMMON_ASSUMED } from "../combat";
import type { FighterIn } from "../engine";
import type { CounterRule, Hit } from "../moves";
import type { CwAbility } from "../parse";
import type { AbilityCondition, AbilityDef, AbilityEffect } from "./abilityTypes";
import { allyId } from "./effects";

export const SUMMONS_ASSUMED = {
  /**
   * ASSUMED. A named summon whose page lists no damage for it deals this share of its owner's offensive Strength per
   * 100 Action Value, by its owner's star. The only stand-in for missing amounts; it is never added to a summon that
   * has amounts on the page. (The numbers are the ones 2.0.1 used, from kits.ts.)
   */
  helperShare: [0.12, 0.16, 0.22, 0.3] as readonly number[],
  /** ASSUMED. The SPD of such a helper when the page gives it none: the same as a Summon Bond helper's (combat.ts). */
  helperSpd: SUMMON_ASSUMED.summonSpd,
  /**
   * ASSUMED. A summon whose page lists its damage but not its SPD acts at its owner's SPD. Pages that do state a
   * memosprite's SPD give it as a share of the owner's, so the owner's own is the neutral value.
   */
  unstatedSpd: 1,
  /**
   * ASSUMED. "160% of its owner's SPD": of the SPD the owner plays at in this fight, with everything that changes it
   * (the owner's own "acts at N% SPD" and what the squad adds). The pages do not say which SPD of the owner is meant.
   */
  ownerSpd: "the SPD its owner plays at",
  /**
   * ASSUMED. A memosprite that only acts while a state is on ("Fever") which the fight does not keep: its skill is
   * available on this share of its turns. Played as availability, not as smaller hits: with 0.5 it uses its skill on
   * every second turn, starting with the first. (2.0.1 halved the damage of every turn instead.)
   */
  gatedShare: 0.5,
  /**
   * ASSUMED. An extra turn does not grant the next one: at most this many extra turns follow one ordinary turn, even
   * when the resource is back over its threshold at the end of the extra turn. Without it a page whose gain is not
   * smaller than its threshold would never stop.
   */
  extraTurns: 1,
  /**
   * ASSUMED. "At the end of the memosprite's turn, its owner is granted N points": an extra turn is a turn, so its
   * end brings the points as well. The page does not except it. (With the offline roster's 8 points and threshold of
   * 16 this is an extra turn after every turn but the first; a reading that excepts the extra turn would halve that.)
   */
  extraTurnGain: true as boolean,
  /**
   * ASSUMED. Each point of "Summon Power" of an active Summon Bond adds this to the DMG of the kit summons of the
   * Bond's members, whose named summon stands in place of the Bond's generic helper (as in 2.0.1, fight/squad.ts).
   */
  bondPower: 0.25,
  /**
   * ASSUMED. "The tally of healing done by X and its memosprite": the healing they GIVE, as the fight applies it,
   * without overheal (the amount an ally was really raised by). The page does not say given or received, nor whether
   * overheal counts.
   */
  healing: "effective healing given; overheal excluded",
  /**
   * ASSUMED. "Deals DMG to all enemies by an amount equal to N% of the tally": every enemy of the wave takes that
   * amount (it is not shared out), as for any hit worded "to all enemies".
   */
  tallyTarget: "each enemy takes the amount",
  /**
   * ASSUMED. A summon that a Skill row summons arrives with its owner's first turn move, and one an Ultimate row
   * summons with the first Ultimate. Any other row ("When entering combat", a Talent): at the start of the fight.
   */
  arrival: "with the move of the row that summons it",
  /**
   * ASSUMED. "Gains 1 extra turn … immediately after its owner uses an ability" (a memosprite with 0 SPD): once per
   * turn of its owner, after everything that turn did (its heal included). An Ultimate cast in the same turn is not a
   * second time.
   */
  ownerAbility: "once per owner turn, at its end",
  /**
   * ASSUMED. Which Memosprite Skill a turn uses when the page has several: one that the page names for the extra turn
   * is that turn's move; without a name, one that "consumes all" of the resource the extra turn is granted for. Every
   * other Memosprite Skill is the move of an ordinary turn. With no extra-turn rule on the page all of them are used
   * on every turn.
   */
  skillChoice: "the extra turn's named or consuming skill; the others on ordinary turns",
} as const;

export type SummonKind = "memosprite" | "summon";
/**
 * When a summon joins the fight. "state": only at a count the fight does not keep ("if Vibes is 6 or higher"), so it
 * is never fielded; it stays in the record with the reason.
 */
export type SummonArrival = "start" | "owner-move" | "owner-ultimate" | "state";

/** What a page says about one summon, before its damage is read. */
export interface SummonText {
  /** The unit that acts: 'memosprite Evey' is "Evey"; '"Summer Songbirds" Bessie' is "Summer Songbirds". */
  name: string;
  kind: SummonKind;
  arrives: SummonArrival;
  /** The row and the sentence that summon it. */
  ability: string; sentence: string;
  /** Why it is not fielded (arrives "state"). */
  why?: string;
  /** Named copies of a group ("Summer Songbirds": Bessie, Drummie, Paddie), each with its own arrival. */
  members?: { name: string; arrives: SummonArrival; why?: string }[];
  /** Max HP as a share of its owner's (0.5 = 50%), and the name the page gives that owner. */
  hp?: number; hpOf?: string;
  /** SPD as a share of its owner's (1.6 = 160%), or in points. Absent: the page gives none. */
  spd?: { share: number } | { points: number };
  /** It only acts while a state is on. */
  gated: boolean;
  /** The resource its turns feed: points at the end of each of its turns, and the count that grants an extra turn. */
  resource?: { name: string; gain: number; need?: number; extraSkill?: string };
  /** "clock": it takes turns at its SPD. "owner-ability": it has none and acts after its owner does. */
  acts: "clock" | "owner-ability";
  /** The skill it uses when it acts after its owner. */
  autoSkill?: string;
  /** "initially has … 3 Hits Per Action": how often a hit worded "with each hit dealing" lands. */
  hitsPerAction?: number;
  /** The Ultimate row that has it act at once ('Fuyuan immediately launches its Talent's Follow-Up ATK against enemies'). */
  withUltimate?: string;
  /**
   * The words of the page each stated value was read from, so the coverage record can say which sentence is played:
   * its SPD (and Hits Per Action), its Max HP share, the points its turn brings, the extra turn, acting after its
   * owner, acting with its owner's Ultimate.
   */
  said: { spd?: string; hp?: string; gain?: string; need?: string; auto?: string; ultimate?: string };
}

/** One thing a summon does, with the page's amounts. */
export interface SummonSkill {
  /** The row it is read from. */
  name: string;
  text: string;
  hits: Hit[];
  /** An ordinary turn, the extra turn, after its owner's ability, or a Counter. */
  when: "turn" | "extra" | "owner-ability" | "counter";
  /** The resource it uses up ('Consumes all "Memoria"'). */
  spends?: string;
  /** DMG as a share of the healing tally, and the share of the tally it clears. */
  tally?: { share: number; clear: number };
  counter?: CounterRule;
}
/** A summon with everything the page lists for it (moves.ts fills the skills). */
export interface SummonMoves extends SummonText {
  skills: SummonSkill[];
  /** Damage the page lists for it that no skill plays, with the reason. */
  unplayed: { name: string; text: string; why: string }[];
}

/** One summon of a kit as the fight fields it: plain data, part of the owner's Profile. */
export interface SummonDef {
  name: string;
  kind: SummonKind;
  arrives: Exclude<SummonArrival, "state">;
  /** SPD in points (0: no turns of its own), or as a share of its owner's SPD as the owner plays. */
  spd: { points: number } | { share: number };
  /** Whether the page states that SPD. */
  spdFrom: "page" | "ASSUMED";
  /** Max HP as a share of its owner's, when the page states it (already in the size of its hits). */
  hp?: number;
  /** What it does, played by the fight's dispatcher. Empty: it is on the field and deals nothing. */
  abilities: AbilityDef[];
  /** Set only when the page lists no damage for it: the ASSUMED share of its owner's offence per 100 Action Value. */
  share?: number;
  /** Named copies that are part of it, and the ones that never join ("Drummie: needs 6 Vibes"). */
  members?: string[]; absent?: string[];
  /** In words, for the viewer and the character card. */
  note: string;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const sentences = (text: string) => text.split(/(?<=[.!])\s+|(?<=[.!]["”])\s+(?=[A-Z"“])|\n/).map((x) => x.trim()).filter(Boolean);
/** "160%/200%/240%" or "120/180/240/300" for a star (the last listed value for a higher star). */
const starOf = (text: string, stars: number) => {
  const parts = text.replace(/,/g, "").split(/\/+/).map((x) => parseFloat(x)).filter((x) => Number.isFinite(x));
  return parts[Math.min(Math.max(1, stars) - 1, parts.length - 1)] ?? 0;
};
/** A row that only works with the "Summon" Bond: never part of the kit without it (moves.ts skips the same rows). */
export const summonBondRow = (a: Pick<CwAbility, "types" | "effect">) =>
  /^Summon\b/i.test(a.types.join(" ")) || /^(?:Only takes|Takes) effect (?:only )?when the "Summon" Bond is active/i.test(a.effect.trim());

// 'summons memosprite Evey', 'Summons the memosprite "Summer Songbirds" Bessie', 'summons "Lightning-Lord."',
// 'summoning "Starblazer" to the field', 'summons Super Svarog'.
const NAMED = /\b[Ss]ummon(?:s|ing)? (?:a |an |the )?(memosprite )?((?:"[^".,]{2,40}" )?"?[A-Z][\w'•★-]*(?: (?:of |the )?[A-Z][\w'•★-]*)*)/g;
const NOT_A_SUMMON = /^(?:Aha|Astral Express)\b/;
const RANK: Record<SummonArrival, number> = { start: 0, "owner-move": 1, "owner-ultimate": 2, state: 3 };
/** Names a sentence may use for a summon: the whole name, or its last word ("Super Svarog" is "Svarog" elsewhere on the page). */
const aliases = (name: string) => { const last = name.split(" ").pop()!; return last !== name && last.length >= 5 ? [name, last] : [name]; };
const named = (text: string, name: string) => aliases(name).some((n) => new RegExp(String.raw`(?:^|[^\w])${esc(n)}(?:[^\w]|$)`).test(text));

/** Who a kit summons, from its rows for one position, at a star rating. */
export function readSummons(rows: readonly Pick<CwAbility, "name" | "types" | "effect">[], stars: number): SummonText[] {
  const list = rows.filter((a) => !summonBondRow(a));
  const all = list.map((a) => a.effect).join("\n");
  const out: SummonText[] = [];
  for (const a of list) {
    const types = a.types.join(" ");
    for (const sen of sentences(a.effect)) for (const m of sen.matchAll(NAMED)) {
      const quoted = /^"([^"]+)" (.+)$/.exec(m[2]);
      const name = (quoted?.[1] ?? m[2]).replace(/"/g, "").trim();
      const member = quoted?.[2].replace(/"/g, "").trim();
      if (NOT_A_SUMMON.test(name)) continue;
      // "if Vibes is 6 or higher, immediately summons…": it needs a count the fight does not keep.
      const before = sen.slice(0, m.index);
      const clause = before.slice(Math.max(0, before.lastIndexOf(", and ")));
      const state = /\bif\b[^,]*?\b\d+ or (?:higher|more)\b/i.exec(clause);
      const arrives: SummonArrival = state ? "state"
        : /When entering combat|At the start of (?:the )?(?:battle|combat)/i.test(sen) || /Memosprite/i.test(types) ? "start"
        : /Ultimate/i.test(types) ? "owner-ultimate" : /Skill|Basic ATK/i.test(types) ? "owner-move" : "start";
      const why = state ? `${state[0].replace(/^if\s+/i, "needs ").trim()}, which the fight does not keep` : undefined;
      let s = out.find((x) => x.name === name);
      if (!s) { s = { name, kind: "summon", arrives, ability: a.name, sentence: sen, why, gated: false, acts: "clock", said: {} }; out.push(s); }
      else if (RANK[arrives] < RANK[s.arrives]) { s.arrives = arrives; s.ability = a.name; s.sentence = sen; s.why = why; }
      if (m[1]) s.kind = "memosprite";
      if (member && !s.members?.some((x) => x.name === member)) s.members = [...(s.members ?? []), { name: member, arrives, ...(why && { why }) }];
    }
  }
  const memoRows = list.filter((a) => /Memosprite/i.test(a.types.join(" ")));
  // A page with Memosprite Skills and no sentence that summons anyone: the memosprite is there all the same.
  if (!out.length && memoRows.some((a) => /Memosprite Skill/i.test(a.types.join(" ")))) out.push({ name: "Memosprite", kind: "memosprite", arrives: "start", ability: memoRows[0].name, sentence: "", gated: false, acts: "clock", said: {} });
  for (const s of out) if (new RegExp(String.raw`[Mm]emosprite "?${esc(s.name)}`).test(all)) s.kind = "memosprite";
  const fielded = out.filter((s) => s.arrives !== "state");
  // "summons Netherwing" beside rows typed "Memosprite Talent": the kit's one summon is that memosprite.
  if (memoRows.length && fielded.length === 1 && !out.some((s) => s.kind === "memosprite")) fielded[0].kind = "memosprite";
  const memo = fielded.find((s) => s.kind === "memosprite") ?? out.find((s) => s.kind === "memosprite");
  /** The summon a matched span is about: the one it names, else the kit's memosprite. */
  const about = (span: string) => out.find((s) => named(span, s.name)) ?? memo;

  // 'Max HP equal to 50% of Evernight's', 'has an initial Max HP equal to 70% of Robin • Summeretto's Max HP'.
  const hp = /memosprite[^.]*?Max HP equal to (\d[\d.]*)% of ([^.,]*?)['’]s?(?=[\s.,]|$)/i.exec(all);
  if (hp) { const s = about(hp[0]); if (s) { s.hp = Number(hp[1]) / 100; s.hpOf = hp[2].trim(); s.said.hp = hp[0]; } }
  // 'who initially has 160%/200%/240% of Evernight's SPD', 'an initial SPD equal to 180% of Robin • Summeretto's SPD'.
  const share = /memosprite[^.]*?(?:has|equal to) (\d[\d,.]*%(?:\s*\/+\s*\d[\d,.]*%)*) of (?:(?!Max HP)[^.,])*?SPD/i.exec(all);
  if (share) { const s = about(share[0]); if (s) { s.spd = { share: starOf(share[1], stars) / 100 }; s.said.spd = share[0]; } }
  for (const s of out) {
    // 'Numby initially has 80 SPD', '"Lightning-Lord" initially has 120/180/240/300 SPD', 'Little Ica maintains 0 SPD'.
    for (const n of aliases(s.name)) {
      const pts = new RegExp(String.raw`${esc(n)}"?,? (?:initially has|maintains) (\d[\d,]*(?:\/\d[\d,]*)*) SPD`).exec(all);
      if (pts) { s.spd = { points: starOf(pts[1], stars) }; s.said.spd = pts[0]; break; }
    }
    // 'summons "Fuyuan," with an initial SPD of 90/150/210/270'.
    const init = /with an initial SPD of (\d[\d,]*(?:\/\d[\d,]*)*)/i.exec(s.sentence);
    if (init) { s.spd = { points: starOf(init[1], stars) }; s.said.spd = init[0]; }
    const hits = new RegExp(String.raw`${esc(s.name)}"? initially has[^.]*?(\d+) Hits Per Action`).exec(all);
    if (hits) s.hitsPerAction = Number(hits[1]);
    // 'Fuyuan immediately launches its Talent's Follow-Up ATK against enemies.' in an Ultimate row: its action once
    // more, with its owner's Ultimate.
    for (const a of list) {
      if (!/Ultimate/i.test(a.types.join(" "))) continue;
      const now = aliases(s.name).map((n) => new RegExp(String.raw`"?${esc(n)}"? immediately launches its Talent['’]s Follow-Up ATK`).exec(a.effect)).find(Boolean);
      if (now) { s.withUltimate = a.name; s.said.ultimate = now[0]; break; }
    }
  }
  // 'At the end of the memosprite Evey's turn, … Evernight is granted 8 "Memoria."'
  const gain = /At the end of [^.,]*?turn,[^.]*?(?:is granted|gains?) (\d+) "([^"]+?)[.,]?"/i.exec(all);
  // 'When Evernight has 24 or more "Memoria," immediately grants memosprite Evey an extra turn and uses "Dream, Dissolving, as Dew."'
  const need = /has (\d+) or more "([^"]+?)[.,]?"[^.]*?extra turn(?: and uses "([^"]+?)[.,]?")?/i.exec(all);
  if (gain || need) {
    const s = about((gain ?? need)![0]);
    const res = (gain ?? need)![2];
    if (s) {
      s.resource = { name: res, gain: gain && gain[2] === res ? Number(gain[1]) : 0, ...(need && need[2] === res && { need: Number(need[1]), ...(need[3] && { extraSkill: need[3] }) }) };
      if (gain && gain[2] === res) s.said.gain = gain[0];
      if (need && need[2] === res) s.said.need = need[0];
    }
  }
  // 'Little Ica gains 1 extra turn and automatically casts "Rainclouds, Time to Go!" immediately after Hyacine uses an ability.'
  const auto = /gains 1 extra turn and automatically casts "([^"]+?)[.,]?" immediately after [^.]*?uses an ability/i.exec(all);
  if (auto) { const s = about(all.slice(Math.max(0, auto.index - 60), auto.index + auto[0].length)); if (s) { s.acts = "owner-ability"; s.autoSkill = auto[1]; s.said.auto = auto[0]; } }
  // 'the "Summer Songbirds" and a countdown will appear on the Action Order', 'will not enter her turn until the "Fever" state ends'.
  if (memo && memo.acts === "clock" && /appear on the Action Order|will not enter (?:her|his|their|its) turn until/i.test(all)) memo.gated = true;
  return out;
}

/**
 * Which sentences of one row are a summon's own action: the summon, per sentence.
 *
 * - 'When taking action, Numby launches Follow-Up ATK…', '"Fuyuan" launches a Follow-Up ATK…', 'Svarog immediately
 *   uses Counter…': the sentence names the summon as the one who acts.
 * - 'When taking action, launches Follow-Up ATK…' with no subject, in the row that summons someone: that summon.
 * - A sentence that goes on from one of those in the same paragraph ("Additionally deals…").
 */
export function summonRows(effect: string, rowName: string, summons: readonly SummonText[]): Map<string, SummonText> {
  const out = new Map<string, SummonText>();
  const here = summons.filter((s) => s.arrives !== "state");
  if (!here.length) return out;
  const ACT = String.raw`(?:immediately |additionally |automatically |then )?(?:launch(?:es)?|uses?|deals?|attacks?|fires?)\b`;
  const own = here.find((s) => s.ability === rowName);
  for (const line of effect.split("\n")) {
    let acting: SummonText | undefined;
    for (const sen of sentences(line)) {
      let who = here.find((s) => aliases(s.name).some((n) => new RegExp(String.raw`(?:^|[\s,(])"?${esc(n)}"?(?:['’]s)? ${ACT}`).test(sen)));
      const turn = here.find((s) => aliases(s.name).some((n) => new RegExp(String.raw`When "?${esc(n)}"? takes action`, "i").test(sen)));
      if (!who && turn) who = turn;
      if (!who && own && /^When taking action, (?:additionally )?launch/i.test(sen)) who = own;
      if (who) { if (/taking action|takes action/i.test(sen)) acting = who; out.set(sen, who); continue; }
      if (acting && /^(?:Additionally|Then|Finally|Afterwards?)\b/i.test(sen)) out.set(sen, acting);
    }
  }
  return out;
}

/** The names a sentence summons ('summons memosprite Evey' is "Evey"; 'summons "Summer Songbirds" Drummie' is the group and "Drummie"). */
export function summonedIn(sentence: string): { name: string; member?: string }[] {
  return [...sentence.matchAll(NAMED)].map((m) => {
    const quoted = /^"([^"]+)" (.+)$/.exec(m[2]);
    return { name: (quoted?.[1] ?? m[2]).replace(/"/g, "").trim(), ...(quoted && { member: quoted[2].replace(/"/g, "").trim() }) };
  });
}

/** The sentence names one of the kit's fielded summons ("…enemies marked by Svarog…", "Fuyuan immediately launches…"). */
export const namesSummon = (sentence: string, summons: readonly SummonText[]) =>
  summons.some((s) => s.arrives !== "state" && named(sentence, s.name));

/**
 * The sentence gives a fielded summon an extra turn or moves its action forward ("grants memosprite Evey an extra
 * turn", "Little Ica gains 1 extra turn", "Numby's action advances by 50%"). That is the summon's own pace: the fight
 * plays the extra turn where it keeps what the page ties it to, and it is never an advance for some other ally.
 */
export const summonPace = (sentence: string, summons: readonly SummonText[]) =>
  summons.some((s) => s.arrives !== "state" && aliases(s.name).some((n) => new RegExp(String.raw`${esc(n)}"?(?:['’]s action (?:is )?advance| (?:an |gains \d+ )extra turn)`).test(sentence)));

/** A summon whose damage is part of its owner's measured kit: it deals listed hits (not the ASSUMED share, not a tally). */
export const measuredSummon = (s: SummonDef) => s.share === undefined && s.abilities.some((a) => a.effects.some((x) => x.kind === "hits"));

const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;
/** The summons of a kit as the fight fields them. `stars`: the owner's (for the ASSUMED share). */
export function summonDefs(list: readonly SummonMoves[] | undefined, stars: number): SummonDef[] {
  const out: SummonDef[] = [];
  for (const s of list ?? []) {
    if (s.arrives === "state") continue;
    const abilities: AbilityDef[] = [];
    // Availability in a state the fight does not keep: every 1/gatedShare-th turn, from the first.
    const gate: AbilityCondition[] = s.gated ? [{ kind: "own-action", every: Math.max(1, Math.round(1 / SUMMONS_ASSUMED.gatedShare)), at: 0 }] : [];
    const extra = s.skills.some((k) => k.when === "extra");
    const ids = new Set<string>();
    for (const k of s.skills) {
      const effects: AbilityEffect[] = k.tally ? [{ kind: "tally", tally: "healing", share: k.tally.share, clear: k.tally.clear }] : [{ kind: "hits", hits: k.hits }];
      const source = `${s.name}: ${k.name}`;
      if (k.when === "counter") {
        const rule = k.counter ?? { every: 1, victim: "ally" as const, victimFrom: "ASSUMED" as const, fallback: "none" as const };
        // A summon is never attacked, so its Counter counts attacks on the squad whatever the page names.
        if (!ids.has("counter")) abilities.push({ id: "counter", source, path: "counter", counter: rule, trigger: { on: "attacked", scope: "squad", count: rule.every }, target: { main: "attacker", fallback: rule.fallback }, effects });
        ids.add("counter");
        continue;
      }
      let id = `helper:${k.name}`;
      for (let n = 2; ids.has(id); n++) id = `helper:${k.name}:${n}`;
      ids.add(id);
      const base = { id, source, path: "helper" as const, target: { main: "weakest" as const, fallback: "weakest" as const }, effects, ...(k.spends && { spends: k.spends }) };
      if (k.when === "owner-ability") abilities.push({ ...base, trigger: { on: "turn-end", scope: "master", count: 1 } });
      else if (k.when === "extra") abilities.push({ ...base, trigger: { on: "own-turn", scope: "self", count: 1 }, conditions: [{ kind: "turn", extra: true }] });
      else {
        abilities.push({ ...base, trigger: { on: "own-turn", scope: "self", count: 1 }, ...((gate.length || extra) && { conditions: [...gate, ...(extra ? [{ kind: "turn" as const, extra: false }] : [])] }) });
        // "X immediately launches its Talent's Follow-Up ATK" in its owner's Ultimate row: the same action once more,
        // right after that Ultimate (the summon stands after its owner in the fight's order). An attack of its own.
        if (s.withUltimate && !k.tally) abilities.push({ ...base, id: `${id}:ultimate`, source: `${source}, with its owner's Ultimate (${s.withUltimate})`, trigger: { on: "ultimate", scope: "master", count: 1 } });
      }
    }
    const r = s.resource;
    if (r?.gain) abilities.push({ id: `resource:${r.name}`, source: `${s.name}: ${r.gain} "${r.name}" at the end of its turn`, trigger: { on: "turn-end", scope: "self", count: 1 }, ...(!SUMMONS_ASSUMED.extraTurnGain && { conditions: [{ kind: "turn", extra: false }] }), effects: [{ kind: "resource", name: r.name, amount: r.gain }] });
    if (r?.need) abilities.push({
      id: "extra-turn", source: `${s.name}: an extra turn at ${r.need} "${r.name}"`, trigger: { on: "turn-end", scope: "self", count: 1 },
      conditions: [{ kind: "resource", name: r.name, min: r.need }], caps: { betweenOwnTurns: SUMMONS_ASSUMED.extraTurns }, effects: [{ kind: "extra-turn" }],
    });
    // No damage on the page at all: the one ASSUMED helper share. Damage the fight cannot play: nothing stands in.
    const helper = !s.skills.length && !s.unplayed.length;
    if (helper) abilities.push({ id: "helper", source: `${s.name}: ASSUMED share of its owner's offence`, path: "helper", trigger: { on: "own-turn", scope: "self", count: 1 }, target: { main: "weakest", fallback: "weakest" }, effects: [{ kind: "attack", mult: 1, aoe: false }] });
    const spd = s.spd ?? (helper ? { points: SUMMONS_ASSUMED.helperSpd } : { share: SUMMONS_ASSUMED.unstatedSpd });
    const members = s.members?.filter((m) => m.arrives !== "state").map((m) => m.name);
    const absent = s.members?.filter((m) => m.arrives === "state").map((m) => `${m.name}: ${m.why ?? "not fielded"}`);
    const note = [
      s.kind === "memosprite" ? "memosprite" : "summon",
      members?.length ? members.join(", ") : "",
      "points" in spd ? (spd.points ? `${spd.points} SPD${s.spd ? "" : " (ASSUMED)"}` : "no turns of its own") : `${pct(spd.share)} of its owner's SPD${s.spd ? "" : " (ASSUMED)"}`,
      s.hp !== undefined ? `Max HP ${pct(s.hp)} of its owner's` : "",
      s.arrives === "owner-move" ? "arrives with its owner's first move" : s.arrives === "owner-ultimate" ? "arrives with its owner's first Ultimate" : "",
      s.gated ? `acts on ${pct(SUMMONS_ASSUMED.gatedShare)} of its turns (ASSUMED: the state it needs is not kept)` : "",
      helper ? "ASSUMED share of its owner's offence (the page lists no damage for it)" : "",
      !s.skills.length && s.unplayed.length ? "deals nothing: the damage the page lists for it is not played" : "",
      absent?.length ? `not fielded: ${absent.join("; ")}` : "",
    ].filter(Boolean).join(" · ");
    out.push({
      name: s.name, kind: s.kind, arrives: s.arrives, spd, spdFrom: s.spd ? "page" : "ASSUMED", ...(s.hp !== undefined && { hp: s.hp }), abilities,
      ...(helper && { share: SUMMONS_ASSUMED.helperShare[Math.min(SUMMONS_ASSUMED.helperShare.length, Math.max(1, stars)) - 1] }),
      ...(members?.length && { members }), ...(absent?.length && { absent }), note,
    });
  }
  return out;
}

export interface FieldedSummon { owner: number; def: SummonDef; fighter: FighterIn }
/**
 * The summon actors of a fight: one per record of each fighting character's `profile.summons`, in board order.
 * `ownerSpd`: the SPD (in points) the owner plays at. A summon is sized from its owner:
 * - listed hits: the owner's 100%-of-ATK hit (they are one kit, measured together);
 * - the ASSUMED share: that share of the owner's offence per 100 Action Value (`FighterIn.summons.base`; 0 without one);
 * - neither (a tally, or nothing played): no hit of its own.
 * Both are multiplied by what the squad adds to its summons (`FighterIn.summons.mult`, the Summon Bond).
 */
export function fieldSummons(allies: readonly FighterIn[], ownerSpd: (i: number) => number): FieldedSummon[] {
  const out: FieldedSummon[] = [];
  allies.forEach((f, i) => {
    if (f.idle || f.summon) return;
    for (const def of f.profile?.summons ?? []) {
      const spd = "points" in def.spd ? def.spd.points : ownerSpd(i) * def.spd.share;
      const mult = f.summons?.mult ?? 1;
      const hit = def.share !== undefined ? (spd > 0 ? (f.summons?.base ?? 0) * def.share * mult * 100 / spd : 0) : measuredSummon(def) ? f.hit * mult : 0;
      out.push({ owner: i, def, fighter: {
        name: def.name, cost: 3, stars: 1, place: "on", hit, spd: 0, maxHp: 1, mit: 0, lucky: 0, luckyDmg: 0,
        summon: { emoji: "✨", bond: `${f.name}'s kit`, spd, note: def.note, owner: allyId(i), kind: def.kind },
      } });
    }
  });
  return out;
}
