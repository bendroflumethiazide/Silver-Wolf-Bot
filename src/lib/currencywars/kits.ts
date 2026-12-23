/**
 * Every character's Currency Wars kit in combat (Version 4.7), read from their wiki ability table for the
 * position they stand in.
 *
 * A character's own damage is already in their wiki On-/Off-Field Strength, so the kit adds what changes
 * the TEAM or the BATTLE: squad buffs (ATK, DMG, CRIT, SPD), enemy vulnerability and DEF reduction,
 * immediate action / action advance for allies, Energy for allies, shields and healing, named summons,
 * "acts at X% SPD", Follow-Up ATK and extra turns. Each ability sentence is classified so the audit shows
 * what is modelled, what the character's strength already covers, and what isn't modelled.
 * How each stat turns into strength uses combat.ts's weights; the uptime/crit assumptions are in KIT_ASSUMED.
 *
 * Since 3.0 stage 2 a team buff or enemy debuff the fight plays with its real timing and recipients
 * (fight/teamEffects.ts) is not also a stat here: its sentence goes to `profile.effects` and gives the squad nothing
 * at an assumed uptime. The sentences that reader does not know keep the approximations below, as ASSUMED.
 * Enemy DEF reduction is NOT PLAYED: until stage 2 it was turned into DMG for the squad (half its amount at the
 * assumed uptime), a number no page gives. Fights have no DEF, so nothing stands in for it.
 */
import { groupFor, sentencesOf } from "./abilities";
import type { Stats } from "./combat";
import type { Profile } from "./engine";
import type { CwCharInfo } from "./parse";
import { elationPageOf, elationPlayedSentences } from "./elation";
import { namesSummon, readSummons, summonBondRow, summonPace, summonRows, SUMMONS_ASSUMED, type SummonKind } from "./fight/summons";
import { namesOthers } from "./fight/targets";
import { readTeamEffects, type TeamReading } from "./fight/teamEffects";
import { conditionalHit, ENEMY_HP_HIT, uncountedHit } from "./fight/damageAbilities";
import { counterRuleAt, counterRuleOf, moveSet, unplayableHit } from "./moves";

export const KIT_ASSUMED = {
  /** Share of a fight a timed buff or debuff is up. */
  uptime: 0.6,
  /** CRIT DMG is worth this share of DMG (about half the hits crit); CRIT Rate at 100% CRIT DMG. */
  critDmgWeight: 0.5,
  critRateWeight: 1,
  /** A named summon whose page lists no damage for it adds this share of its owner's strength per star (kept in fight/summons.ts). */
  summonShare: SUMMONS_ASSUMED.helperShare,
  /** An "immediate action" / action advance for an ally ≈ this much SPD for the squad. */
  actionShare: 0.15,
} as const;

/**
 * What each kind of action is worth in the battle engine before a kit is normalised (engine.profileFactor keeps a
 * character's total DMG at their wiki Strength, so these set the SHAPE of their damage, not its size). Assumed.
 */
export const KIT_ACTIONS = {
  dot: { share: 0.4, turns: 2 },
  followUp: { every: 3, mult: 0.8 },
  counter: { mult: 0.5 },
  ramp: { per: 0.12, max: 0.96 },
  breaker: 2,
  // ASSUMED shares of the recipient's Max HP until 4.7 formulas are known.
  // Equipment support scales both. Base Healing and Shield Strength are NOT PLAYED.
  heal: 0.12,
  shield: 0.18,
  energyGive: 10,
  /** "Immediately takes action" / "action advances by X%" happen on some turns only: this share of the stated advance, each action. */
  advanceShare: 0.35, advanceMax: 0.5,
  hpCost: 0.08,
  execute: 0.1,
} as const;

export type Coverage = "modelled" | "elation" | "strength" | "other";
/**
 * Where a recognised effect of a sentence goes. Recognising it is not playing it:
 * - "profile": it shapes how the character fights (`KitEffect.profile`). Every fighter's profile reaches the fight.
 * - "squad": a stat for the whole squad (`KitEffect.squad`). fight/squad.ts adds up the kits of the roster's fighters
 *   only: the kit of a character a Bond summons (Dan Heng • Permansor Terrae) is not among them, so for him it is not
 *   played at all.
 * - "self": a stat for the character alone (`KitEffect.self`). NOT PLAYED: nothing reads `self`, in a fight or outside
 *   one (a character's own buffs are counted as part of their wiki Strength). "shields" (a Shield that is not for the
 *   squad, and every sentence about how Shields stack) and "action advance" (the character's own) are of this kind.
 * - "summon": the sentence that brings in a named summon (fight/summons.ts plays it).
 * - "team": a team buff or enemy debuff the fight plays with its own timing and recipients (fight/teamEffects.ts,
 *   `profile.effects`). It is no stat: nothing of it is in `squad`.
 */
export type KitReach = "profile" | "squad" | "self" | "summon" | "team";
/**
 * The piece of the profile a "fights as" part sets. A piece is a fallback: profiles.ts drops the generic Follow-Up ATK,
 * Counter, DoT and area attack when the page gives the move its own numbers, and the fight then plays those numbers
 * (fight/abilities.ts). A sentence whose only effect is a dropped piece changes no fight, so the coverage record
 * claims a part only while the finished profile still has its piece (profiles.ts shapePlayed).
 */
/** The DoT states a sentence names, each by one word ("Bleeding" is "Bleed"). */
const dotStates = (sen: string): string[] => [...new Set((sen.match(/Wind Shear|\bShock\b|\bBurn\b|\bBleed(?:ing)?\b|Arcana/g) ?? []).map((w) => (w === "Bleeding" ? "Bleed" : w)))];
/** A sentence that names DoT states, every one of them a state whose DoT the page sizes from the enemy's HP, and states no DoT amount itself. */
const onlyHpStates = (sen: string, hp: ReadonlySet<string>): boolean => { const named = dotStates(sen); return named.length > 0 && named.every((w) => hp.has(w)) && !/\bDoT equal to\b/i.test(sen); };
export type KitShape = "aoe" | "ultAoe" | "dot" | "followUp" | "counter" | "ramp" | "breaker" | "hpCost" | "execute" | "taunt" | "advance" | "energyGive" | "shield" | "heal";
export interface KitLine {
  ability: string; types: string[]; text: string; status: Coverage; effect?: string;
  /**
   * Each effect that made the line "modelled", with where it goes, and for reach "profile" the piece it sets. The
   * coverage record claims only what reaches the fight. `effect` above also holds notes that are no part ("self SPD",
   * "Follow-Up ATK": what the character's Strength already counts), which nothing plays.
   */
  parts?: { effect: string; reach: KitReach; shape?: KitShape }[];
}
export interface KitEffect {
  /** Read by nothing (KitReach "self"): kept for the audit's lines, never added to a fighter. */
  self: Partial<Stats>;
  /** Added to every fighter of the roster (fight/squad.ts); not for a character a Bond summons. */
  squad: Partial<Stats>;
  /**
   * The summons and memosprites the kit fields, by name (fight/summons.ts reads them; one that needs a count the
   * fight does not keep is not listed). What each deals is in the character's profile (`Profile.summons`), nowhere else.
   */
  summons: { name: string; kind: SummonKind; note: string }[];
  lines: KitLine[];
  /** How the kit fights in the battle engine (engine.ts). */
  profile: Profile;
  /** The card ability / Ultimate hits all enemies. */
  ultAoe?: boolean;
}

/** "100%/125%/180%" → the value for a star (1-based), as a number (percent stays percent). */
export function starValue(text: string, stars: number): number {
  const parts = text.replace(/,/g, "").split("/").map((x) => parseFloat(x));
  return parts[Math.min(stars - 1, parts.length - 1)] ?? parts[0] ?? 0;
}
const NUM = String.raw`(\d[\d,.]*%?(?:\s*\/\s*\d[\d,.]*%?)*)`;
const pctOf = (m: RegExpExecArray, i: number, stars: number) => starValue(m[i], stars) / 100;

const ELATION_PART = "Elation engine: a typed ability read from part of this sentence";
const SQUAD = /(ally squad|all allies|all ally|allies'|team|on-field allies|ally characters|other members|teammates)/i;
/**
 * A sentence whose only amount is a multiple of Height ("4% × Height", "For every 1 point of Height …, 2%"). Height is
 * not tracked, so the sentence states no amount a fight has: nothing is read from it. Until stage 2's review the number
 * beside "× Height" was read as a stated amount (squad DMG at the assumed uptime, or a ramp of the character's own
 * damage), while the coverage record called the sentence NOT PLAYED. A sentence with a stated base ("10% + Height ×
 * 10%") keeps the approximation of that base, and the record says the Height part is not played.
 */
export const heightOnly = (sen: string) => /\bHeight\b/.test(sen) && !/\+\s*(?:Height\s*×|[\d.,%/]+\s*×\s*Height)/.test(sen);
/**
 * The condition of a sentence that names healing or a Shield somebody provides ("When an ally provides healing or a
 * Shield, X gains 2 Vibes" in the test fixture's words). What sets a sentence off is not something the sentence
 * gives: the Shield and healing readers look at what follows it. Until stage 2's review the words
 * alone gave Robin • Summeretto an ASSUMED Shield and heal for the squad from the sentence that counts her Vibes.
 */
const PROVIDED_AS_CONDITION = /^(?:When|After|If|Whenever|Each time)\b[^.]*?\b(?:provides?|providing|receives?|receiving) (?:healing(?: or (?:a )?Shields?)?|(?:a )?Shields?(?: or healing)?)\b[^,.]*,\s*/i;

const CACHE = new WeakMap<object, Map<string, KitEffect>>();
/** Read one character's kit for a position (cached per character data). */
export function kitEffect(info: CwCharInfo | null | undefined, name: string, stars: number, place: "on" | "off" | "bench", cost?: number): KitEffect {
  if (!info) return { self: {}, squad: {}, summons: [], lines: [], profile: {} };
  const key = `${name}|${stars}|${place}|${cost ?? ""}`;
  let m = CACHE.get(info);
  if (!m) { m = new Map(); CACHE.set(info, m); }
  const hit = m.get(key);
  if (hit) return hit;
  const k = readKit(info, name, stars, place, cost);
  m.set(key, k);
  return k;
}

function readKit(info: CwCharInfo | null | undefined, name: string, stars: number, place: "on" | "off" | "bench", cost?: number): KitEffect {
  const out: KitEffect = { self: {}, squad: {}, summons: [], lines: [], profile: {} };
  const group = groupFor(info, place, cost);
  const P = out.profile;
  if (!group) return out;
  const add = (to: Partial<Stats>, k: keyof Stats, v: number) => { to[k] = (to[k] ?? 0) + v; };
  // Named summons and memosprites: one reader for the whole simulator (fight/summons.ts).
  const fielded = readSummons(group.list, stars, name).filter((s) => s.arrives !== "state");
  out.summons = fielded.map((s) => ({ name: s.name, kind: s.kind, note: `${name}'s ${s.kind}` }));
  // Team buffs and enemy debuffs the fight plays itself (fight/teamEffects.ts). A character on the bench has none.
  const team = teamReading(info, name, stars, place, cost);
  if (team.effects.length) P.effects = team.effects;
  // The Elation abilities the page states for this position, and the sentences the Elation engine plays something of.
  const elationPage = place === "bench" ? undefined : elationPageOf(info, name, stars, place, cost);
  const elationPlayed = place === "bench" ? new Set<string>() : elationPlayedSentences(info, name, stars, place, cost);
  // Shields and healing count fully once per character (a kit describes them in several lines).
  const seen = new Set<string>();
  const once = (key: string, to: Partial<Stats>, k: keyof Stats, v: number) => { add(to, k, seen.has(key) ? v * 0.15 : v); seen.add(key); };
  // The DoT states whose damage this page sizes from the HP of the enemy that takes it ("While in the Bleed state …
  // DoT equal to N% of their Max HP"): that damage is NOT PLAYED, and a sentence that only inflicts such a state gives
  // the kit no DoT of typical size in its place (third review: the page states the size, and it is one the fight
  // cannot play). A sentence that inflicts another state as well keeps the generic reading for that one.
  const hpStates = new Set(group.list.flatMap((r) => sentencesOf(r.effect)).filter((sen) => unplayableHit(sen) === ENEMY_HP_HIT).flatMap(dotStates));
  for (const a of group.list) {
    // A row that only works with the "Summon" Bond is NOT PLAYED, with the Bond or without it: no Summon Power, no
    // "Memoria" from other summons and no recorded healing or damage is kept. Its sentences are listed and shape
    // nothing. (Until stage 2 the generic patterns below read them like any row: Evernight healed from a row that
    // needs the Bond, and Cyrene's added squad DMG, whatever the Bonds were.)
    if (summonBondRow(a)) {
      for (const sen of sentencesOf(a.effect)) out.lines.push({ ability: a.name, types: a.types, text: sen, status: "other" });
      continue;
    }
    // What a fielded summon does is the summon's (fight/summons.ts): its sentences do not also shape how its owner
    // fights. Defect 2: "When taking action, Numby launches Follow-Up ATK…" gave Topaz a Follow-Up ATK of her own,
    // Little Ica's skill "to all enemies" made Hyacine's own attacks hit everyone, and both stood beside the helper.
    const theirs = [...summonRows(a.effect, a.name, fielded).keys()];
    const memoRow = /Memosprite/i.test(a.types.join(" ")) && fielded.some((s) => s.kind === "memosprite");
    for (const sen of sentencesOf(a.effect)) {
      const summonOwn = memoRow || theirs.some((k) => k.includes(sen) || sen.includes(k));
      const line: KitLine = { ability: a.name, types: a.types, text: sen, status: "other" };
      const done = (effect: string, reach: KitReach = effect.startsWith("summons ") ? "summon" : "squad", shape?: KitShape) => {
        line.status = "modelled"; line.effect = line.effect ? `${line.effect}; ${effect}` : effect; (line.parts ??= []).push({ effect, reach, ...(shape && { shape }) });
      };
      // How the kit fights (battle engine): a generic piece of the profile, named so that the record can tell whether
      // the fight still reads it (KitShape).
      const fights = (what: string, shape: KitShape) => done(`fights as: ${what}`, "profile", shape);
      let m: RegExpExecArray | null;
      // A sentence the fight plays as a team effect is that and nothing else: no stat at an assumed uptime, and no
      // generic shape of the character's own damage ("stacks build up" for a stack that is now counted on the enemy).
      const played = team.effects.find((e) => e.sentences.includes(sen));
      if (played) { done(`team effect: ${played.name}`, "team"); out.lines.push(line); continue; }
      // A sentence the page's Elation reader answers for (fight/elationAbilities.ts) is that and nothing else: its
      // words shape no generic move. Until stage 2's defect 5 "to all enemies" in a sentence about Elation DMG made
      // the character's own attacks hit everyone. It is an "elation" line only when a typed ability is played from
      // it; one the reader names as NOT PLAYED stays unmodelled. A claim for a part alone leaves the rest to the
      // patterns below (a Skill's ATK damage beside the Certified Banger it gives).
      const typed = elationPage?.claims.filter((c) => c.text === sen) ?? [];
      if (typed.length && !typed.some((c) => c.rest)) {
        if (elationPlayed.has(sen)) { line.status = "elation"; line.effect = "Elation engine: a typed ability read from this sentence"; }
        out.lines.push(line);
        continue;
      }
      // Own damage lines, self buffs and the character's own mechanics are part of their wiki strength.
      const settle = (selfBuff: boolean) => {
        if (line.status === "other" && !/(ally|allies|squad|team|teammate|on-field|enem|summon)/i.test(sen)) line.status = "strength";
        if (line.status === "other" && (selfBuff || /(Deals?|dealing) [^.]*DMG equal to|DMG multiplier|deals? .*DMG to/i.test(sen))) line.status = "strength";
        if (line.status === "other" && /^(Use (at|during|when)|Used when|Use when)/i.test(sen)) line.status = "strength";
      };
      // A sentence the team reader knows and the fight does not play (no trigger on the page, a growth of stacks with
      // no cap, a state with no way in) is NOT PLAYED and nothing else: no generic shape is read from its words. The
      // same for a sentence whose only amount is a multiple of Height.
      if (team.unplayed.has(sen) || heightOnly(sen)) { settle(false); out.lines.push(line); continue; }
      // Who a buff is for, clause by clause ("this unit's CRIT DMG …, and DMG dealt by the ally squad …").
      const clauses = sen.split(/,\s*and\s+|;\s*|\.\s+/);
      const clauseOf = (frag: string) => clauses.find((c) => c.includes(frag)) ?? sen;
      const forSquad = (frag: string) => SQUAD.test(clauseOf(frag)) && !/this unit's|(?:^|\s)(?:its|her|his|their) own/i.test(clauseOf(frag));
      let selfBuff = false;
      // A character's buffs to themselves are part of their wiki strength: noted, not added again.
      const buff = (frag: string, k: keyof Stats, v: number, label: string) => {
        if (forSquad(frag)) { add(out.squad, k, v); done(`squad ${label}`); } else { selfBuff = true; line.effect = line.effect ? `${line.effect}; self ${label}` : `self ${label}`; }
      };
      const toSquad = SQUAD.test(sen);
      // Acts at X% SPD.
      if ((m = new RegExp(`(?:acts|takes action) at ${NUM} SPD`, "i").exec(sen))) { selfBuff = true; line.effect = `acts at ${Math.round(pctOf(m, 1, stars) * 100)}% SPD`; }
      // Stat buffs.
      if ((m = new RegExp(`ATK (?:increases|increased) by ${NUM}`, "i").exec(sen)) || (m = new RegExp(`increases (?:the )?(?:ally squad's |all allies' )?ATK by ${NUM}`, "i").exec(sen))) buff(m[0], "dmg", pctOf(m, 1, stars) * 0.4 * KIT_ASSUMED.uptime, "ATK");
      if ((m = new RegExp(`(?<!Lucky Strike |Elation |Ultimate |Skill |Basic ATK |Follow-Up ATK |DoT |Break |CRIT )DMG (?:dealt )?(?:Boost |Amplification )?(?:increases|increased) by ${NUM}`, "i").exec(sen)) || (m = new RegExp(`increases (?:their |its )?DMG dealt by ${NUM}`, "i").exec(sen))) buff(m[0], "dmg", pctOf(m, 1, stars) * KIT_ASSUMED.uptime, "DMG");
      if ((m = new RegExp(`CRIT DMG (?:additionally )?(?:increases|increased) by (?:an amount equal to )?${NUM}`, "i").exec(sen))) buff(m[0], "dmg", pctOf(m, 1, stars) * KIT_ASSUMED.critDmgWeight * KIT_ASSUMED.uptime, "CRIT DMG");
      if ((m = new RegExp(`CRIT Rate (?:increases|increased|by) (?:by )?${NUM}`, "i").exec(sen))) buff(m[0], "dmg", pctOf(m, 1, stars) * KIT_ASSUMED.critRateWeight * KIT_ASSUMED.uptime * 0.5, "CRIT Rate");
      if ((m = new RegExp(`SPD (?:increases|increased|is increased) by ${NUM}(?!\\s*points?)`, "i").exec(sen)) && !/Aha/.test(sen)) { const v = /%/.test(m[1]) ? pctOf(m, 1, stars) : starValue(m[1], stars) / 100; buff(m[0], "spd", v * KIT_ASSUMED.uptime, "SPD"); }
      // Enemy debuffs help everyone.
      if ((m = new RegExp(`DMG taken by (?:the )?(?:enemy|enemies|all enemies|enemy targets?)[^.]*? (?:increases|by) (?:by )?${NUM}`, "i").exec(sen)) || (m = new RegExp(`increases DMG taken by (?:the )?(?:enemies|enemy targets?|all enemies|them) by ${NUM}`, "i").exec(sen)) || (m = new RegExp(`DMG received by enemy targets[^.]*? by ${NUM}`, "i").exec(sen)) || (m = new RegExp(`DMG received increases by ${NUM}`, "i").exec(sen)) || (m = new RegExp(`Vulnerability[^.]*?${NUM}`, "i").exec(sen))) { add(out.squad, "dmg", pctOf(m, 1, stars) * KIT_ASSUMED.uptime); done("enemy vulnerability"); }
      // Enemy DEF reduction and DEF ignore ("DEF reduced by X%", "ignores X% of the target's DEF") are NOT PLAYED: a
      // fight has no DEF. Until stage 2 such a sentence gave the whole squad DMG Amplification of half its amount at
      // the assumed uptime, a conversion no page supports. Nothing stands in for it now, and the line is not "modelled".
      // Allies act sooner. A fielded summon's own extra turn or action advance is not that (defect 2: Evey's extra
      // turn was played as an advance for an ally, and is now a turn Evey takes).
      const paced = summonPace(sen, fielded);
      if (!paced && /immediately take action|take action immediately|immediately acts?\b/i.test(sen) && /ally|unit|target|Bondmate|teammate/i.test(sen) && !/enemy target|Mind Control|causes them/i.test(sen)) { P.advance = Math.max(P.advance ?? 0, Math.min(KIT_ACTIONS.advanceMax, KIT_ACTIONS.advanceShare)); fights("an ally acts sooner", "advance"); }
      else if (!paced && ((m = new RegExp(`(?:action )?advances?(?: [a-z' ]+)? action by ${NUM}`, "i").exec(sen)) || (m = new RegExp(`action advances by ${NUM}`, "i").exec(sen)))) {
        if (toSquad || !/own|their|its|self/i.test(sen)) { P.advance = Math.max(P.advance ?? 0, Math.min(KIT_ACTIONS.advanceMax, pctOf(m, 1, stars) * KIT_ACTIONS.advanceShare)); fights("action advance for an ally", "advance"); }
        else { add(out.self, "spd", pctOf(m, 1, stars) * 0.5); done("action advance", "self"); }
      }
      if (/extra turn/i.test(sen) && !/(ally|teammate|Archetype|target)/i.test(sen)) { selfBuff = true; line.effect = "extra turn"; }
      else if (!paced && /extra turn/i.test(sen)) { P.advance = Math.max(P.advance ?? 0, Math.min(KIT_ACTIONS.advanceMax, KIT_ACTIONS.advanceShare)); fights("an ally gets an extra turn", "advance"); }
      // Energy for allies.
      if (/regenerates? .*Energy for|Energy (?:to|for) (?:one|designated|all|on-field|an?) ally|regenerates Energy by/i.test(sen)) { P.energyGive = Math.max(P.energyGive ?? 0, KIT_ACTIONS.energyGive); fights("Energy for allies", "energyGive"); }
      // Survival.
      // A Shield a fielded summon gives on its own action ('When "Souldragon" takes action, … provides all on-field
      // allies with a Shield') is the summon's, and no summon gives one: NOT PLAYED. It does not become a Shield its
      // owner gives on the owner's turns. (Healing in a summon's sentence still does: unchanged here.)
      // Healing or a Shield named only in the sentence's condition is what somebody else provides (PROVIDED_AS_CONDITION).
      const given = sen.replace(PROVIDED_AS_CONDITION, "");
      const givenToSquad = given === sen ? toSquad : SQUAD.test(given);
      if (/Shield/i.test(given) && /(provides?|grants?|gains?|applies)/i.test(given)) {
        if (givenToSquad || /allies|on-field|ally/i.test(given)) { if (!summonOwn) { P.shield = KIT_ACTIONS.shield; fights("shields the squad", "shield"); } }
        else { once("shield", out.self, "mit", 0.12); done("shields", "self"); }
      }
      if (/restores? HP|heals?|Healing/i.test(given) && /(all|on-field|allies|ally)/i.test(given)) { P.heal = KIT_ACTIONS.heal; fights("heals the squad", "heal"); }
      if ((m = new RegExp(`DMG taken (?:is )?(?:reduced|decreases?) by ${NUM}`, "i").exec(sen)) || (m = new RegExp(`DMG Mitigation (?:increases )?by ${NUM}`, "i").exec(sen))) buff(m[0], "mit", pctOf(m, 1, stars) * KIT_ASSUMED.uptime, "DMG reduction");
      // Their own Follow-Up ATKs are part of their strength.
      if (/Follow-Up ATK/i.test(sen) && /(launch|uses?|deals?|triggers?)/i.test(sen) && !/considered as/i.test(sen)) { selfBuff = true; line.effect = line.effect ? `${line.effect}; Follow-Up ATK` : "Follow-Up ATK"; }
      // Named summons: the sentence that brings one in.
      for (const s of fielded) if (s.ability === a.name && s.sentence === sen) done(`summons ${s.name}`);
      // More team-wide wording.
      if ((m = new RegExp(`(?:ally squad(?:'s| members)?|all allies'?)[^.]*?(?:gain|Lucky Strike Rate (?:increases )?by) ${NUM}(?: Lucky Strike Rate)?`, "i").exec(sen)) && /Lucky Strike Rate/i.test(sen) && !/Aha/i.test(sen)) { add(out.squad, "lucky", pctOf(m, 1, stars) * KIT_ASSUMED.uptime); done("squad Lucky Strike Rate"); }
      if ((m = new RegExp(`Lucky Strike DMG (?:increases )?by \\(?${NUM}`, "i").exec(sen)) && SQUAD.test(sen) && !/Aha/i.test(sen)) { add(out.squad, "luckyDmg", pctOf(m, 1, stars) * KIT_ASSUMED.uptime); done("squad Lucky Strike DMG"); }
      if ((m = new RegExp(`SPD Amplification (?:increases )?by ${NUM}`, "i").exec(sen)) && SQUAD.test(sen) && !/Aha/i.test(sen)) { add(out.squad, "spd", pctOf(m, 1, stars) * KIT_ASSUMED.uptime); done("squad SPD Amplification"); }
      if ((m = new RegExp(`DMG dealt by (?:the )?ally squad(?: in the Zone)? increases by ${NUM}`, "i").exec(sen)) || (m = new RegExp(`increases (?:the )?(?:ally squad's DMG dealt|DMG dealt by the ally squad) by ${NUM}`, "i").exec(sen))) { add(out.squad, "dmg", pctOf(m, 1, stars) * KIT_ASSUMED.uptime); done("squad DMG"); }
      // "all allies' CRIT DMG by 100%/150%/200%" (conditional states count at the usual uptime).
      else if ((m = new RegExp(`all allies' CRIT DMG by ${NUM}`, "i").exec(sen))) { add(out.squad, "dmg", pctOf(m, 1, stars) * KIT_ASSUMED.critDmgWeight * KIT_ASSUMED.uptime); done("squad CRIT DMG"); }
      // Mortenax Blade's "Blade Quenching": one member gets DMG dealt (+ per squad equipment) ≈ a third for the squad.
      if ((m = new RegExp(`team member with the most equipment gains[^.]*?DMG dealt by ${NUM}`, "i").exec(sen))) { add(out.squad, "dmg", (pctOf(m, 1, stars) + 0.3) / 3); done("Blade Quenching on the best-equipped member"); }
      // Energy for the squad after allies act / are attacked / each turn.
      if (/regenerates? \d+ Energy/i.test(sen) && /(on-field ally|ally squad|allies|after an on-field)/i.test(sen) && line.status === "other") { P.energyGive = Math.max(P.energyGive ?? 0, KIT_ACTIONS.energyGive / 2); fights("Energy for the squad", "energyGive"); }
      if ((m = new RegExp(`enemy targets' DMG taken by ${NUM}`, "i").exec(sen)) || (m = new RegExp(`CRIT DMG dealt increases by ${NUM}`, "i").exec(sen))) { add(out.squad, "dmg", pctOf(m, 1, stars) * KIT_ASSUMED.uptime * (/CRIT/.test(m[0]) ? KIT_ASSUMED.critDmgWeight : 1)); done("more DMG on debuffed enemies"); }
      if ((m = new RegExp(`(?:All-Type )?RES PEN (?:increases )?by ${NUM}`, "i").exec(sen)) && SQUAD.test(sen)) { add(out.squad, "dmg", pctOf(m, 1, stars) * 0.8 * KIT_ASSUMED.uptime); done("squad RES PEN"); }
      if ((m = new RegExp(`Max HP by ${NUM}`, "i").exec(sen)) && SQUAD.test(sen)) { add(out.squad, "hp", pctOf(m, 1, stars)); done("squad Max HP"); }
      if ((m = new RegExp(`designated (?:on-field )?ally to gain ${NUM} "?Combo Rate`, "i").exec(sen))) { add(out.squad, "dmg", pctOf(m, 1, stars) * 0.6 / 3); done("a designated ally's Combo Rate"); }
      if ((m = new RegExp(`[Rr]ecords (?:\\()?${NUM}[^.]*?of the non-True DMG dealt by the ally squad`, "i").exec(sen))) { add(out.squad, "dmg", pctOf(m, 1, stars) * 0.5); done("releases recorded squad DMG"); }
      if (/will not take fatal damage|not get knocked down|preventing them from actively attacking|Mind Controls?/i.test(sen)) { once("protect", out.squad, "mit", 0.08); done("protects the squad / disables enemies"); }
      if (/Dispels? \d+ debuff/i.test(sen) && /allies|ally/i.test(sen)) { add(out.squad, "mit", 0.02); done("dispels debuffs"); }
      // A designated ally ("Debt Collector", "The Beatified", "Bondmate", "Aesthetic Archetype"…): one ally's buff ≈ a third for the squad.
      if (line.status === "other" && (m = new RegExp(`(?:Designates|turns|makes|designated|becomes?)[^.]*?(?:increases|increasing) (?:their |its |the target's )?(SPD|CRIT DMG|ATK|DMG dealt)[^.]*?by ${NUM}`, "i").exec(sen))) {
        const v = /%/.test(m[2]) ? pctOf(m, 2, stars) : starValue(m[2], stars) / 100;
        add(out.squad, m[1].toUpperCase() === "SPD" ? "spd" : "dmg", (v * (m[1] === "CRIT DMG" ? KIT_ASSUMED.critDmgWeight : 1)) / 3);
        done(`a designated ally's ${m[1]}`);
      }
      // How the kit fights (battle engine): the shape of the character's own damage and reactions.
      const types = a.types.join(" ");
      // "…to all enemy targets except the primary target" is not an attack on all enemies (fight/targets.ts, "others").
      const dealsToAll = (/(?:Deals?|dealing|deal) [^.]*(?:to all enem|to all enemy targets|all enemies)/i.test(sen) || /attacks all enemies/i.test(sen)) && !namesOthers(sen);
      // A move that only reaches all enemies by spending Skill Points (Dan Heng • Imbibitor Lunae's enhanced Basic
      // ATK) does not make the character's attacks hit everyone: a fight has no
      // Skill Points (NOT PLAYED), and until stage 2 the wording alone gave the kit attacks on all enemies.
      if (dealsToAll && !summonOwn && !/Skill Points?\b/i.test(sen) && !uncountedHit(sen)) { if (/Ultimate/i.test(types)) { out.ultAoe = true; fights("Ultimate hits all enemies", "ultAoe"); } else if (/Skill|Basic ATK|Talent|Follow-Up/i.test(types)) { P.aoe = true; fights("hits all enemies", "aoe"); } }
      // Not a sentence that only makes the DoTs already on an enemy deal damage at once: it applies none, and the fight
      // plays it as what it says (fight/damageAbilities.ts). Until stage 2's damage clauses it gave its owner a generic DoT.
      // Nor a DoT only a typed handler could deal (a Zone's, for each instance of DoT its enemies take), nor one sized
      // from the HP of the enemy that takes it, nor one whose count hangs on stacks no fight counts (uncountedHit): all
      // are NOT PLAYED, and no generic DoT stands in for any of them.
      if (!summonOwn && !/all the DoTs they currently take will instantly deal/i.test(sen) && !conditionalHit(sen) && !uncountedHit(sen) && unplayableHit(sen) !== ENEMY_HP_HIT && !onlyHpStates(sen, hpStates) && /\bDoT\b|Wind Shear|\bShock\b|\bBurn\b|\bBleed\b|Arcana/.test(sen) && /(deal|take|inflict|at the start of each turn|trigger)/i.test(sen)) { P.dot = { ...KIT_ACTIONS.dot }; fights("DoT", "dot"); }
      // A Follow-Up ATK or Counter the sentence gives to the summon by name is the summon's one action path (its listed
      // damage, or the single ASSUMED share when the page lists none): the owner does not get a generic one as well.
      const summonActs = summonOwn || namesSummon(sen, fielded);
      if (!summonActs && /Follow-Up ATK/i.test(sen) && /(launch|uses?|deals?|triggers?|Charge)/i.test(sen) && !/considered as/i.test(sen)) { P.followUp = { ...KIT_ACTIONS.followUp }; fights("Follow-Up ATK", "followUp"); }
      // 'a "Mark of Counter"' is the name of a state (Clara's page: Svarog marks enemies with it), not a Counter the
      // character launches. Stage 1 read "All Marks of Counter will be removed after this Skill is used" as one.
      const counterText = sen.replace(/"?Marks? of Counter[.,]?"?/g, "the mark");
      if (!summonActs && ((/Counter(?! King)/.test(counterText) && /(launch|deal|use|trigger)/i.test(counterText)) || /after being attacked[^.]*deals?/i.test(sen))) { P.counter = { ...KIT_ACTIONS.counter, rule: counterRuleAt(counterRuleOf(sen, a.effect), place) }; fights("Counter", "counter"); }
      // Not a sentence whose damage hangs on stacks no fight counts (uncountedHit): no ramp of the simulator's own stands in for it.
      if (!summonOwn && !uncountedHit(sen) && /stack/i.test(sen) && /(each stack|per stack|for (?:each|every) stack|stack(?:s|ing|able)? up to|stacks? (?:of|increases))/i.test(sen) && /(DMG|multiplier|ATK|CRIT|Strength)/i.test(sen) && !SQUAD.test(sen)) { P.ramp = { ...KIT_ACTIONS.ramp }; fights("stacks build up", "ramp"); }
      if (!summonOwn && (/Toughness|Weakness Break|Super Break|Break DMG/i.test(sen) && !/ignores Weakness Types and reduces/i.test(sen) || /ignores Weakness Types/i.test(sen))) { P.breaker = KIT_ACTIONS.breaker; fights("breaks Toughness faster", "breaker"); }
      // Not the cost of an Ultimate the fight plays with its own cost and its HP-loss tally (fight/damageAbilities.ts):
      // that sentence says what the Ultimate costs, not that every turn spends HP.
      if (!summonOwn && !/plus [\d.,%/]+ of the tally of [^.]*HP loss/i.test(sen) && /consumes? (?:HP|[\d.%/]+ of (?:their|his|her|its|this unit's)?\s*(?:current |Max )?HP)|consumes HP equal/i.test(sen) && !/allies?' HP|on-field ally teammates/i.test(sen)) { P.hpCost = KIT_ACTIONS.hpCost; fights("spends own HP for DMG", "hpCost"); }
      if (!summonOwn && /"?Execut/i.test(sen)) { P.execute = KIT_ACTIONS.execute; fights("executes weak enemies", "execute"); }
      if (!summonOwn && /Taunt|more likely to be attacked|chance of being attacked/i.test(sen) && !/enem(?:y|ies) (?:is|are) Taunt/i.test(sen)) { P.taunt = true; fights("draws attacks", "taunt"); }
      // "True DMG equal to X% of the original DMG" on the squad's hits is applied below from the move reader.
      if (line.status === "other" && /True DMG equal to [\d.%/]+ of the original DMG/i.test(sen) && !/\bHeight\b|"Summon" Bond/.test(sen)) { line.status = "modelled"; line.effect = "extra True DMG as a share of the hit"; }
      // Elation mechanics the Elation engine demonstrably plays (elation.ts elationPlayedSentences): a clause the
      // table's rule claims, or a typed ability of the page. Until stage 2's defect 5 this was every sentence with an
      // Elation word on the page of any character in the table, played or not.
      // A typed claim for a part of the sentence (the Certified Banger a Skill gives beside its ATK damage) is named
      // beside whatever the rest of the sentence was read as.
      if (line.status === "other" && elationPlayed.has(sen)) { line.status = "elation"; line.effect = typed.length ? ELATION_PART : "Elation engine"; }
      else if (typed.length && elationPlayed.has(sen)) line.effect = line.effect ? `${line.effect}; ${ELATION_PART}` : ELATION_PART;
      settle(selfBuff);
      out.lines.push(line);
    }
  }
  // A Zone or mark that adds True DMG to every hit of the squad: that share more DMG dealt (moves.ts reads the number).
  if (place !== "bench") { const sh = moveSet(info, stars, place, cost, name).share; if (sh?.squad) add(out.squad, "dealt", sh.squad); }
  return out;
}

/**
 * A kit's team effects for a position (fight/teamEffects.ts), with the sentences that reader knows and the fight does
 * not play. A sentence in a summon's row is an effect only when the fight really uses that row (moves.ts decides).
 */
export function teamReading(info: CwCharInfo | null | undefined, name: string, stars: number, place: "on" | "off" | "bench", cost?: number): TeamReading {
  const group = place === "bench" ? null : groupFor(info, place, cost);
  if (!info || !group || place === "bench") return { effects: [], unplayed: new Map() };
  const summons = moveSet(info, stars, place, cost, name).summons ?? [];
  return readTeamEffects(group.list, stars, name, (row) => summons.some((s) => s.arrives !== "state" && !s.gated && s.skills.some((k) => k.name === row)));
}

/** How much of a kit is modelled (for the audit). */
export function kitCoverage(k: KitEffect) {
  const n = k.lines.length || 1;
  const by = (s: Coverage) => k.lines.filter((l) => l.status === s).length;
  return { lines: k.lines.length, modelled: by("modelled"), elation: by("elation"), strength: by("strength"), other: by("other"), share: (by("modelled") + by("elation") + by("strength")) / n };
}
