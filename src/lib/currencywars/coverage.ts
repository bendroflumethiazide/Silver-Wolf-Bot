/** One audit per star. Position, cost group and sentence occurrence belong to the
 * identity. Changing a multiplier or a translation does not rename its slot.
 * Parser recognition alone never licenses a "played" claim. */
import { clausesOf, groupFor, sentencesOf } from "./abilities";
import { TWIN_CALL, twinDragon } from "./combat";
import { ELATION_KITS, elationTableClaim } from "./elation";
import { damageClaimFor } from "./fight/damageAbilities";
import { elationClaimFor } from "./fight/elationAbilities";
import { heightOnly, KIT_ACTIONS, KIT_ASSUMED, kitEffect, teamReading, type KitLine } from "./kits";
import type { Profile } from "./engine";
import { profileOf, shapeDropped, shapePlayed, typicalKitReason, typicalMoves } from "./profiles";
import { BONDMATE_STAT, COUNTER_FALLBACK, counterRuleAt, moveEnergyOf, moveSet, readHits, limitOfUses, unplayableHit, type MoveSet } from "./moves";
import { fieldOf, type CwAbility, type CwCharInfo } from "./parse";
import { effectCoverage, type EffectCoverage } from "./run";
import { RULE_INFO } from "./rules";
import { WIKI } from "../wiki/fandom";
import type { CwPack } from "./sim";
import { unusedBases } from "./stats";
import { GENERIC_ENERGY } from "./fight/energy";
import { infoOf } from "./fight/squad";
import { summonedIn, summonRows, SUMMONS_ASSUMED } from "./fight/summons";
import type { TeamReading } from "./fight/teamEffects";

export type Play = "played" | "partial" | "not-played" | "description";
export type Position = "on" | "off";
export const LABEL: Record<Play, string> = { played: "Played", partial: "Partly played", "not-played": "NOT PLAYED", description: "Description" };
export const COUNT_RULE = "Count each sentence once per available position and cost variant at the selected star. Mixed effects count once as partly played. Conditions that change play count even without an amount. Descriptions and missing pages are separate.";
export type Source = { provenance: "VERIFIED" | "ASSUMED" | "MISSING"; source: string };
type Execution = { status: "played"; claimId: string } | { status: Exclude<Play, "played">; claimId?: string };
export type Component = Source & Execution & {
  id: string; owner: string; kind: string; clause: string; reason: string;
  condition: string | null; target: string | null; amount: string | null; timing: string | null;
  /**
   * Set on a clause that is not played and still decides how its page is read (a usage note that says when a row is
   * used; an amount the fight does not play, whose presence is why no stand-in is used): what the fight's inputs take
   * from it. A change in the inputs alone is insufficient evidence for a claim.
   */
  reads?: string;
};
export interface Sentence {
  id: string; owner: string; place: Position; cost: number; stars: number; ability: string;
  text: string; status: Play; effects: Component[];
}
export interface View {
  id: string; owner: string; place: Position; cost: number; stars: number;
  sentences: Sentence[]; typical?: string; summons: string[]; memoHits: boolean;
}
export interface CharacterCoverage {
  owner: string; cost: number; views: View[]; missing?: string;
  /**
   * Set for a character the pack's roster does not list and a Bond brings into the fight (Dan Heng • Permansor
   * Terrae): who summons them, and where their rows come from. Their sentences count like anyone's.
   */
  via?: string;
}
export interface Investment {
  id: string; name: string; rarity: string; parser: EffectCoverage; approximation?: string;
}

const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const key = (...parts: (string | number)[]) => parts.map(p => encodeURIComponent(p)).join("/");
export function countSentences(rows: readonly Sentence[]) {
  const result = { played: 0, partial: 0, "not-played": 0, description: 0 };
  for (const row of rows) result[row.status]++;
  return result;
}
export function sentenceStatus(effects: readonly Pick<Component, "status">[]): Play {
  const statuses = new Set(effects.map(e => e.status).filter(s => s !== "description"));
  if (!statuses.size) return "description";
  return statuses.size > 1 ? "partial" : [...statuses][0];
}

/**
 * "Bondmate" (Dan Heng • Permansor Terrae). His Skill designates one on-field ally, who gains ATK, whose attacks
 * advance "Souldragon" and whose ATK sizes Souldragon's Additional DMG. The fight designates nobody. What is played is
 * Souldragon itself (fight/summons.ts): its arrival, its stated SPD and the hit sized from its owner's ATK. Everything
 * that needs the designated ally is NOT PLAYED, and the record says so effect by effect, so that a sentence holding
 * both is not read as played because Souldragon attacks.
 */
const BONDMATE = /"Bondmate[.,]?"|\bBondmate['’]s\b/;
const NO_BONDMATE = "The fight makes no ally the \"Bondmate\"";
type Context = Pick<View, "owner" | "place" | "cost" | "stars"> & {
  row: CwAbility; line?: KitLine; moves: MoveSet; text: string; clause: string;
  /** The kit's team buffs and enemy debuffs as the fight plays them, and the ones it knows and does not play (fight/teamEffects.ts). */
  team: TeamReading;
  /**
   * The character is one of the squad's own fighters, whose kit fight/squad.ts adds to the squad's stats. False for a
   * character a Bond summons (Dan Heng • Permansor Terrae through Twin Dragons' Call): he is assembled apart, with his
   * profile and without that sum, so nothing his kit would give the squad as a stat is played.
   */
  inSquad: boolean;
  /**
   * The profile the fight is assembled with (profiles.ts profileOf, as fight/squad.ts calls it). The kit reader's
   * generic pieces are fallbacks, and the finished profile has dropped the ones the page's own numbered move replaces.
   */
  profile: Profile;
};
type Assessment = Execution & { reason: string };
const NO_VIBES = "the fight keeps no such count, so nothing that gives it, spends it, is set off by it or grows with it is played";
/** Whether a clause is about what a kit effect of its sentence changes (a sentence of several clauses is claimed clause by clause). */
const claimsKit = (clause: string, text: string, effect: string) => /DMG|ATK|SPD|Shield|heal|Energy|DoT|Toughness|HP|action|Counter|Follow-Up/i.test(clause) && (text === clause ||
  /Energy/.test(clause) && /Energy/.test(effect) ||
  /DMG|ATK/.test(clause) && /DMG|ATK|vulnerability/.test(effect) ||
  /HP|heal/i.test(clause) && /HP|heal/i.test(effect) ||
  /Shield/.test(clause) && /shields/.test(effect) && BONDMATE.test(text));
type Part = NonNullable<KitLine["parts"]>[number];
/**
 * Why a part of a kit line is in no fight, or undefined when it reaches one (kits.ts KitReach). A stat for the
 * character alone is read by nothing. A stat for the squad is added up for the squad's own fighters only. A generic
 * piece of the profile is a fallback: where the page's own numbered move replaced it (profiles.ts), the sentence it
 * was read from changes nothing, so the record does not claim it. Until stage 2's third review every "fights as" part
 * counted as played: a sentence that only names a Follow-Up ATK (a point gained after one, whom it is aimed at next)
 * was partly played for a generic Follow-Up ATK the fight never launches.
 */
const lostWhy = (p: Part, { inSquad, profile }: Pick<Context, "inSquad" | "profile">): string | undefined =>
  p.reach === "self" ? "a stat for the character alone, which nothing reads"
  : p.reach === "squad" && !inSquad ? "a stat for the squad, which is not added up for a character a Bond summons"
  : p.shape === "energyGive" && p.effect === "fights as: Energy for the squad" && (profile.energyGive ?? 0) > KIT_ACTIONS.energyGive / 2
    ? "a stronger ASSUMED Energy grant replaces this one on the same page"
  : p.reach === "profile" && p.shape && !shapePlayed(profile, p.shape) ? "a generic fallback the fight does not use: " + shapeDropped(profile, p.shape)
  : undefined;
/** The effects the kit reader made of the sentence that reach the fight: what still shapes the profile, and a squad stat for one of the squad's own fighters. */
const reaching = (c: Context) => c.line?.parts?.filter(p => (p.reach === "profile" || p.reach === "squad") && !lostWhy(p, c)).map(p => p.effect) ?? [];
const absent = (reason: string): Assessment => ({ status: "not-played", reason });
const partial = (reason: string, claimId?: string): Assessment => ({ status: "partial", reason, claimId });
/**
 * Every Follow-Up ATK the fight plays for a page, each with the move it was read from. moves.ts makes one per row that
 * lists one: the strongest row's is `MoveSet.followUp`, the other rows' are `MoveSet.followUps`, abilities of their
 * own. Each holds its move's own hit list, so the move is the one that holds the same list: its `name` is the row and
 * its `text` the sentence it was read from. Likewise for the page's Counters.
 */
const playedFollowUps = (moves: MoveSet) => [moves.followUp, ...(moves.followUps ?? [])].flatMap(fu => { const move = fu && moves.moves.find(m => m.kind === "followUp" && m.hits === fu.hits); return fu && move ? [{ fu, move }] : []; });
const playedCounters = (moves: MoveSet) => [...(moves.counter && moves.counterRule ? [{ hits: moves.counter, rule: moves.counterRule }] : moves.counter ? [{ hits: moves.counter, rule: undefined }] : []), ...(moves.counters ?? [])]
  .flatMap(c => { const move = moves.moves.find(m => m.kind === "counter" && m.hits === c.hits); return move ? [{ rule: c.rule, move }] : []; });
/**
 * What launches the selected Follow-Up ATK, as the fight plays it (fight/abilities.ts compileAbilities, engine.ts):
 * tied to its owner's own turn move, or counted from the attacks of the other squad members. Only an attack count is
 * kept, so whatever else the page asks of the attack is not checked, and the reason says so: the claim stays partial.
 */
function followUpTrigger(fu: NonNullable<MoveSet["followUp"]>, text: string, limit: ReturnType<typeof limitOfUses>, several = false): string {
  const what = "Launches the Follow-Up ATK the fight plays for this " + (several ? "row (each row's is an ability of its own)" : "page") + ": ";
  if (fu.ownTurn)
    return what + (fu.ownEvery ? "with every " + fu.ownEvery + " turn moves of its owner" : "with each turn move of its owner") + ". Nothing else the sentence asks for is checked.";
  // The number of attacks is the page's where the sentence counts points, or where the row limits the uses per turn
  // (every attack, up to that limit). Any other number is the move reader's (moves.ts MOVES_ASSUMED).
  const stated = fu.every === 1 || /(?:reaching|having|reaches|consumes?) \d+ points?/i.test(text);
  return what + "after " + (fu.every > 1 ? "every " + fu.every + " attacks" : "each attack") + " by another squad member (their turn move, or an Ultimate that deals damage)"
    + (fu.cap !== undefined && limit ? ", " + limitText(fu.cap) + " (the limit is the row's own sentence on it)" : "")
    + ". ASSUMED: every such attack counts. Who the page says must attack or be attacked (a named state, a chosen target) is not checked, and attacks by summons, Follow-Up ATKs and Counters are not counted."
    + (stated ? "" : " ASSUMED: the number of attacks, which the page does not give.");
}
const limitText = (uses: number) => "at most " + uses + " time" + (uses === 1 ? "" : "s") + " between two of its owner's turns";
/**
 * The sentence of the selected Follow-Up ATK's row that limits its uses (moves.ts limitOfUses), as the fight plays it
 * (fight/abilities.ts `caps.betweenOwnTurns`, given back by engine.ts when the owner's turn ends). With a limit stated
 * the move reader also lets every attack launch it, where a page with none waits for an ASSUMED number of attacks.
 */
function followUpLimit(fu: NonNullable<MoveSet["followUp"]>, limit: NonNullable<ReturnType<typeof limitOfUses>>, several = false): string {
  return "Limits the Follow-Up ATK the fight plays for this " + (several ? "row" : "page") + ": it is launched " + limitText(fu.cap!) + (fu.every === 1 ? ", and by every attack that counts until then" : "")
    + ". ASSUMED: a turn is its owner's own, and the uses come back when that turn ends."
    + (limit.regained ? " ASSUMED: the uses regained each turn are the limit. The larger number the page starts it with is NOT PLAYED." : "");
}

// Keep narrow witnesses next to their recognition criteria. A match must also
// survive move selection. e.g. a Skill can displace a Basic ATK from the turn.
function assess(c: Context): Assessment {
  const { clause, text, row, stars, moves, owner, line, place, inSquad, team } = c;
  const types = row.types.join(" ");
  if (/^Summon\b/i.test(types) || /"Summon" Bond/.test(text)) return absent("The conditional Summon Bond row has no verified execution path.");
  // An Elation ability of the character's own page (fight/elationAbilities.ts): a typed record the fight's Elation
  // state plays, read from this sentence for this position and star, or a sentence that reader names as NOT PLAYED.
  // The claim is the reader's, clause by clause. No Elation word and no membership makes one (defect 5).
  const typed = elationClaimFor(c.profile.elation, text, clause);
  const page = c.profile.elation;
  if (typed?.status === "partial" && page?.skill === "none" && /^elation-(?:gated-skill|highest-banger)$/.test(typed.claimId ?? "")
    && !page.abilities.some(a => (a.kind === "move-gain" && a.banger > 0) || (a.kind === "energy-banger" && a.toBanger)))
    return absent("This position has no Elation Skill participation or other source of Certified Banger. The turn hit cannot trigger.");
  if (typed) return typed.status === "partial" ? partial(typed.reason, typed.claimId) : absent(typed.reason);
  // A damage clause with a typed handler (fight/damageAbilities.ts): the reader's own claim for the sentence it was
  // read from, with what is played of it and each ASSUMED reading, or why nothing is. It comes before every rule
  // below: the move reader and the kit reader know these sentences only as wording they cannot place, or as a generic
  // shape ("fights as: DoT"), and neither is what the fight does with them.
  const clauseOf = damageClaimFor(moves.damage, text, clause);
  if (clauseOf) return clauseOf.status === "partial" ? partial(clauseOf.reason, clauseOf.claimId) : absent(clauseOf.reason);
  // A team buff or enemy debuff the fight plays with its own timing and recipients (fight/teamEffects.ts): the claim
  // is the effect's own status and reason, for every sentence it was read from (its amount, what applies it, its
  // stacks and its duration). It comes before the Height rule: a sentence with a stated amount "+ 6% × Height" is
  // played for the stated amount, and says that the Height part is not. In a sentence that also deals damage ("Deals
  // 6 instance(s) of DMG …, and increasing DMG received by all enemies…") only the clause about the change is this.
  if (clause === text || /DMG (?:received|taken|dealt)|DoT received|DMG Amplification|\bWeaken\b/i.test(clause)) {
    const effect = team.effects.find(e => e.sentences.includes(text));
    if (effect) return effect.status === "played" ? { status: "played", reason: effect.reason, claimId: "team-effect" } : partial(effect.reason, "team-effect");
    const not = team.unplayed.get(text);
    // The replacement buff is unsupported, but the Bond really does suppress the Slot 1 effect.
    if (not && team.effects.some(e => e.unless && text.startsWith(`When the "${e.unless.bond}" Bond is active, instead `)))
      return partial(not, "team-effect");
    if (not) return absent(not);
  }
  if (/\bHeight\b/.test(clause)) {
    // Height is not tracked. A sentence that states an amount and adds a multiple of Height to it ("10%/20%/30% +
    // Height × 10%") is still read by the kit reader for the stated amount, and the fight applies that: the record
    // says both. Until stage 2's review every clause that names Height read NOT PLAYED, while the squad fought with
    // the averaged base. A sentence whose only amount is a multiple of Height gives the fight nothing (kits.ts heightOnly).
    const base = heightOnly(text) ? [] : reaching(c);
    if (base.length && claimsKit(clause, text, base.join("; ")))
      return partial("ASSUMED kit approximation · " + base.join("; ") + ", from the amount the sentence states without Height" + (base.some(e => /^squad |vulnerability/.test(e)) ? ", at the assumed uptime of " + Math.round(KIT_ASSUMED.uptime * 100) + "%" : "")
        + ". NOT PLAYED: the part that grows with Height (Height is not tracked, so it counts as 0), and anything else in the sentence.", "kit-approximation");
    return absent("Height is not tracked.");
  }
  // A summon's action that advances its owner's is played (fight/summons.ts) even where the same sentence also
  // recovers a Skill Point, which is not: the claim says both, before the Skill Point rule can drop the sentence.
  const advancing = moves.summons?.find(s => s.arrives !== "state" && !s.gated && !!s.said.advance && text.includes(s.said.advance) && clause.includes(s.said.advance));
  if (advancing)
    return partial("After each turn on which " + advancing.name + " attacked, its owner's next turn comes sooner by the stated " + Math.round((advancing.advancesOwner ?? 0) * 100) + "% of one interval of theirs. "
      + (/Skill Points?\b/i.test(clause) ? "The Skill Point the sentence recovers is NOT PLAYED: fights have no Skill Point balance." : "Anything else in the sentence is NOT PLAYED."), "summon-advance");
  if (/Skill Points?\b/i.test(clause)) return absent("Fights have no Skill Point balance.");
  // The Bondmate's effects, apart from the sentence that summons a fielded summon for them (summonClaim below).
  if (BONDMATE.test(clause) && !(/\bsummon(?:s|ing)?\b/i.test(clause) && moves.summons?.some(s => s.arrives !== "state" && s.sentence === text))) {
    if (BONDMATE_STAT.test(clause)) return absent(NO_BONDMATE + ", so there is no ATK to size this Additional DMG from. The hit sized from the owner's ATK in the same sentence is a separate effect.");
    if (/^Designates\b/i.test(clause)) return absent(NO_BONDMATE + ": nobody is designated, and the ATK the sentence gives them is not given.");
    if (/action advances/i.test(clause)) return absent(NO_BONDMATE + ", so no attack of theirs advances the summon's action. It acts at its stated SPD alone.");
    return absent(NO_BONDMATE + ", so nothing that depends on one is played.");
  }
  if (/\bDEF\b/.test(clause) && /reduc|ignore|decreas/i.test(clause)) {
    // Nothing stands in for a DEF reduction (kits.ts gives the squad no stat for one since stage 2). A clause that
    // holds one beside another change the kit reader still approximates ("the target's DEF decreases by 30% and DMG
    // received increases by 50%") is that approximation, and the record says both: until this was checked the whole
    // clause read NOT PLAYED while the fight added the averaged increase.
    const kept = (line?.parts ?? []).filter(p => p.reach === "squad" && !lostWhy(p, c)).map(p => p.effect).join("; ");
    if (kept) return partial("ASSUMED kit approximation · " + kept + ". NOT PLAYED: the DEF reduction in the same clause (a fight has no DEF, and nothing stands in for it).", "kit-approximation");
    return absent("Enemy DEF reduction is not simulated.");
  }
  if (/Elation DMG|Punchline|Certified Banger|\bAha\b|\bElation\b/i.test(clause) || /Elation Skill/.test(types)) {
    const kit = ELATION_KITS[owner];
    if (!kit) return absent("No Elation handler for this character and effect.");
    // The table's kits: a claim only where the triggering action and the selected value are the ones the engine
    // plays (elation.ts elationTableClaim, which the kit lines and the data check ask too).
    const claim = elationTableClaim(owner, types, text, clause, stars);
    if (claim) return partial(claim.reason, claim.claimId);
    return absent("Participation alone does not establish this Elation effect.");
  }
  const skipped = moves.unread.find(u => u.text === text);
  if (skipped) return absent(/^Elation DMG/i.test(skipped.why) ? "No demonstrated Elation handler for this clause." : skipped.why);
  // A clause whose only amount the move reader makes no hit of (for enemies in a state the fight does not keep, or sized
  // from the enemy's own HP), in a sentence whose other clause is played: NOT PLAYED, with the reader's reason.
  const refused = unplayableHit(clause);
  if (refused && !readHits(clause, stars).some(r => r.hits.length)) return absent(refused);
  if (/^Use (?:at|during|when)\b/i.test(text)) return { status: "description", reason: "Usage note for the following ability." };
  // The Energy the page states for the Skill or the Basic ATK (moves.ts moveEnergyOf): the turn's gain when that move
  // is the turn move, and nothing when the page's amounts make the other move the turn move.
  const gain = moveEnergyOf(text, types);
  if (gain && moves.energyStated?.[gain.move] === gain.amount) {
    const said = gain.move === "skill" ? "Skill" : "Basic ATK";
    const other = gain.move === "skill" ? "Basic ATK" : "Skill";
    if (moves.energyMove !== gain.move)
      return absent("The page states this gain for the " + said + ". " + (moves.turnKind ? "The turn move the fight plays from the page's amounts is the " + other + ", so the gain is not given."
        : "The page gives no amounts for a turn move and states a gain for the " + other + " as well: that one is given with every turn, and this one is not."));
    // The engine gives a stated gain only on a turn whose move was used when the kit has a fixed gain per attack or
    // Elation abilities of its page (engine.ts, the same two conditions); for every other kit it is the turn's.
    const moved = c.profile.energyPerAttack !== undefined || (c.profile.energyPerAction !== undefined && !!c.profile.elation?.abilities.length);
    const when = moved ? `The listed ${gain.amount} Energy is given only on a turn when the ${said} was used. ` : "The listed gain is given with every turn. ";
    if (moves.turnKind) return partial(when + "The " + said + " it names is the turn move the page gives amounts for." + (moved ? "" : " Whether the move was used on that turn is not checked."), "energy-action");
    return partial(when + "The page gives no amounts for a turn move, so the " + said + " it names is ASSUMED to be the turn move.", "energy-action");
  }
  if (moves.spdMult && /(?:acts|takes action) at [\d%./]+ SPD/i.test(clause))
    return partial("The turn interval uses this speed with the ASSUMED base SPD.", "turn-speed");
  if (/fixed chance to deal .*extra hit/i.test(clause))
    return absent("The fight makes no extra-hit chance roll after the final hit and applies no extra-hit limit.");
  if (c.profile.taunt && /Taunts? all enemies/i.test(clause) && reaching(c).includes("fights as: draws attacks"))
    return partial("ASSUMED kit approximation · fights as: draws attacks. For ordinary single-target attacks, enemies have a 70% chance to choose among allies drawing attacks. Otherwise they choose among all eligible allies. This applies for the whole fight. Gating Taunt on the Ultimate and ending it after the next turn are NOT PLAYED.", "kit-approximation");

  const hits = readHits(clause, stars).flatMap(r => r.hits);
  const adjacent = /to (?:its )?adjacent targets\.$/i.test(clause);
  const direct = moves.turn?.[adjacent ? 1 : 0];
  if (/^Deals [a-z]+ DMG equal to [\d%,./]+ of [^.,]+ ATK to one designated enemy(?:,? and [a-z]+ DMG equal to [\d%,./]+ of [^.,]+ ATK to (?:its )?adjacent targets)?\.$/i.test(text)
      && /Basic ATK|Skill/.test(types) && !/Memosprite|Elation|Enhanced/.test(types)
      && hits.length === 1 && direct?.target === (adjacent ? "adjacent" : "one")
      && direct.count === 1 && direct.mult === hits[0].raw && direct.fourthSource !== "ASSUMED third star"
      && moves.moves.filter(m => m.kind === "basic" || m.kind === "skill").length === 1) {
    return { status: "played", reason: "One turn hit at the listed ATK multiplier per selected target.", claimId: adjacent ? "turn-adjacent-atk" : "turn-one-atk" };
  }
  // A Counter that is played: the first one of each row that lists one (moves.ts), each an ability of its own. The
  // claim belongs to that row: the sentence
  // the Counter was read from, the sentences whose hits continue it ("Starting from the 4th hit…", "Finally…") and
  // the one that says what it does with no attacker left, when that is played. A "From the Nth hit" rider of another
  // move (a Basic ATK's) is part of that move, and a sentence that only mentions Counters is not the Counter.
  const counters = playedCounters(moves);
  const counter = counters.find(c => c.move.name === row.name && (text === c.move.text || c.move.more?.includes(text) || (c.rule?.fallback === "random" && COUNTER_FALLBACK.test(text))));
  if (counter) {
    // The rule as this position plays it (moves.ts counterRuleAt): an Off-Field owner whose page counts attacks on
    // the character counts the squad's, and the reason says that, not what the page alone would mean.
    const rule = counter.rule && counterRuleAt(counter.rule, place);
    const victim = rule?.victim === "self" ? "its owner"
      : rule?.victimFrom === "off-field" ? "any ally (ASSUMED: the page counts attacks on its owner, whom no attack reaches Off-Field)"
      : "an ally" + (rule?.victimFrom === "ASSUMED" ? " (ASSUMED victim)" : "");
    // The count, the victim, the attacker as the target and the hit order are played and tested (cw-fight-abilities).
    // It stays partial: the listed amount is used as the total of the hits (ASSUMED, total versus per hit is unknown),
    // and the reset of the count, an area attack's count and a defeated attacker follow ASSUMED policies.
    return partial("The Counter answers attack " + (rule?.every ?? 1) + " on " + victim
      + " at the attacker, hit by hit. ASSUMED: the listed amount is the total over the hits; the count's reset, area attacks and a defeated attacker."
      + (/Bladed Retaliation/i.test(text) ? " The Counter needs no stacks. Gaining, holding and spending Bladed Retaliation stacks are NOT PLAYED." : "")
      + (counters.length > 1 ? " It is one of the " + counters.length + " Counters this page lists in rows of their own: each is an ability of its own, with its own count." : ""), "counter");
  }
  // A summon's own damage (fight/summons.ts): a Memosprite Skill, or an action the page gives the summon. Since
  // stage 2 the summon deals it as one actor; its owner deals none of it and no helper stands beside it (defect 2).
  const actor = moves.summons?.find(s => s.arrives !== "state" && s.skills.some(k => k.name === row.name && k.text.includes(text)));
  const skill = actor?.skills.find(k => k.name === row.name && k.text.includes(text));
  if (actor && skill?.tally)
    return partial("Dealt by " + actor.name + " itself from the fight's own healing: the listed share of the tally to every enemy, then the listed share is cleared. ASSUMED: the tally is the healing its owner and it give, as applied, without overheal.", "summon-tally");
  if (actor && skill) {
    // Who deals it and when, then only what this skill really uses, then each ASSUMED reading it depends on.
    const rule = skill.counter;
    const when = skill.when === "counter"
      ? "as its Counter at the attacker, after " + ((rule?.every ?? 1) > 1 ? "every " + rule!.every + " attacks" : "each attack") + " on an ally"
        + (rule?.victim === "self" || rule?.victimFrom === "ASSUMED" ? " (ASSUMED: a summon is never attacked itself, so attacks on the squad count)" : "")
        + (/Counter Charge/i.test(row.effect) ? " (ASSUMED: every attack is answered; the \"Counter Charge\" the page grants is not counted)" : "")
      : skill.when === "owner-ability" ? "at the end of each of its owner's turns"
      : skill.when === "extra" ? "on its extra turn" : "on its own turns";
    // A Max HP share that stands on the supplied value (fight/summons.ts readSummons) is not one the page states.
    const hpShare = actor.assumed?.includes("hp")
      ? "which no sentence of the page states: ASSUMED " + Math.round((actor.hp ?? 0) * 100) + "% of its owner's (" + SUMMONS_ASSUMED.evey.source + ")."
      : "the stated share of its owner's.";
    const notes = [
      skill.hits.some(h => h.stat === "HP") && actor.hp !== undefined ? "Its amounts are shares of its own Max HP, " + hpShare + " ASSUMED: sized like any Max HP hit at the Max HP its owner's page gives, and in proportion to the Max HP its owner has in the fight." : "",
      BONDMATE_STAT.test(text) ? "This is the hit sized from its owner's ATK alone; the Additional DMG sized from the Bondmate's ATK is the sentence's other effect, NOT PLAYED." : "",
      skill.hits.some(h => h.per) ? "The points it counts are the ones the fight keeps." : "",
      actor.hitsPerAction && /each hit/i.test(text) ? "It lands the stated " + actor.hitsPerAction + " Hits Per Action; later changes to that number are NOT PLAYED." : "",
      skill.hits.some(h => h.splash) && /of the DMG dealt to the primary target/i.test(text) ? "ASSUMED: the share for adjacent targets is taken of the hit's listed amount, for the enemies beside the one hit." : "",
      skill.when !== "counter" && skill.hits.some(h => h.target === "one") ? "ASSUMED: the main target is the weakest enemy." : "",
    ].filter(Boolean).join(" ");
    return partial("Dealt by " + actor.name + " itself, " + when + "; its owner deals none of it." + (notes ? " " + notes : ""), actor.kind === "memosprite" ? "memo" : "summon-action");
  }
  const summon = summonClaim(c);
  if (summon) return summon;
  const ultimate = c.profile.moves?.ult;
  if (place === "off" && /Ultimate/i.test(types) && /^Immediately activates "Intuit: Cull"/i.test(text) && ultimate) {
    if (clause.startsWith("Immediately activates"))
      return { status: "description", reason: "Intuit: Cull is the damage of the Ultimate itself. There is no separate Counter action." };
    if (/Bladed Retaliation/.test(clause) && hits.some(h => ultimate.some(u => u.raw === h.raw)))
      return partial("Intuit: Cull deals the listed damage immediately on the Ultimate. The Bladed Retaliation stacks are NOT PLAYED.", "compiled-damage");
  }
  // Match the actual source. Equal percentages in different sentences need not belong to the same move.
  const source = moves.moves.find(m => m.name === row.name && (m.text === row.name || m.text === text || m.more?.includes(text))
    && m.hits.some(h => hits.some(r => r.raw === h.raw)));
  if (source?.kind === "dot" && source.hits.every(h => h.target === "adjacent" || h.target === "others") && !source.hits.some(h => h.mult === moves.dot?.mult))
    return absent("Only the stronger DoT on the main target is used. There is no separate DoT on adjacent targets.");
  if (source?.kind === "ultimate" && !source.averaged && moves.ult && !moves.ult.some(h => source.hits.some(x => x.raw === h.raw))) {
    // The first row supplies the hit pattern and the strongest can still increase its amounts.
    const versions = moves.moves.filter(m => m.kind === "ultimate" && !m.averaged);
    if (versions[0] !== source && moves.ult.every((h, i) => h.mult === versions[0].hits[i]?.mult))
      return absent("The first Ultimate row already supplies the strongest total. This alternative adds no hit or damage.");
  }
  if (source) {
    // One Follow-Up ATK per row that lists one (moves.ts MOVES_ASSUMED.versions): with several rows, each runs.
    const rows = playedFollowUps(moves).length;
    if (moves.followUp && /After accumulating [\d,]+ Energy/i.test(text))
      return partial("The Follow-Up ATK uses the listed damage after the ASSUMED count of ally attacks. The accumulated Energy trigger and spending that Energy are NOT PLAYED.", "follow-up");
    if (moves.followUp && /Follow-Up ATK/i.test(text)) return partial(rows > 1
      ? "Each of the " + rows + " rows of this page that list a Follow-Up ATK runs its own, with its own count and limit and an estimated trigger unless explicitly specified."
      : "Only the selected follow-up runs, with an estimated trigger unless explicitly specified.", "follow-up");
    return partial("Damage is compiled, but the condition, timing or target has no complete behavioral check.", "compiled-damage");
  }
  // The clause that launches the Follow-Up ATK the fight plays, in a sentence the clause split parts from its amounts
  // ("…, X launches Follow-Up ATK" | "deals … DMG equal to …"). It states
  // no amount, so the rule above does not see it, and all the kit line knows of it is the generic Follow-Up ATK, which
  // is dropped beside a numbered one. But it is this clause that makes the sentence's hits a Follow-Up ATK set off by
  // the squad's attacks: taken out of the page, nothing is launched. The fourth review found Kafka's and The Dahlia's
  // On-Field clauses NOT PLAYED as "a generic fallback the fight does not use" while the fight launched both. It is
  // claimed here, before the kit-line rule can reject the fallback, and only for the selected move's own sentence.
  const chasers = playedFollowUps(moves);
  const launched = chasers.find(x => x.move.name === row.name);
  if (launched && launched.move.text === text && !hits.length && /Follow-?[Uu]p ATK/.test(clause) && /\b(?:launch(?:es|ing)?|uses?|using)\b/i.test(clause))
    return partial(followUpTrigger(launched.fu, text, limitOfUses(row.effect, stars), chasers.length > 1), "follow-up-trigger");
  // The sentence of the same row that limits its uses ("… N time(s) per turn", with N listed by star or not). The
  // move reader takes the limit from the row (moves.ts limitOfUses) and gives it to the Follow-Up ATK of that row, so the
  // sentence is played wherever that Follow-Up ATK is one that answers the squad's attacks. Until the fourth review
  // it read NOT PLAYED while the fight counted the uses by it.
  const limit = launched && !launched.fu.ownTurn && launched.fu.cap !== undefined ? limitOfUses(row.effect, stars) : null;
  if (limit && limit.uses === launched!.fu.cap && clause.includes(limit.said))
    return partial(followUpLimit(launched!.fu, limit, chasers.length > 1), "follow-up-limit");
  // A Shield a fielded summon gives on its own action. kits.ts gives its owner none for such a sentence, and no summon
  // gives one: the fight's only Shield for the squad is the one an owner's own sentence gives (profile.shield).
  const theirs = moves.summons?.length ? summonRows(row.effect, row.name, moves.summons) : undefined;
  const giver = theirs && ([...theirs].find(([sen]) => sen.includes(text) || text.includes(sen))?.[1]
    ?? (/Memosprite/i.test(types) ? moves.summons!.find(s => s.kind === "memosprite" && s.arrives !== "state") : undefined));
  if (giver && /Shield/i.test(clause) && /\b(?:provides?|grants?|gains?|applies)\b/i.test(clause))
    return absent(giver.name + " gives no Shield: what a summon does on its own action is the summon's, and the fight plays no Shield for one. "
      + "The Shield its owner's own sentence gives the squad is a separate effect (an ASSUMED share, on its owner's turns); the amount, the turns and the stacking stated here are not used.");
  // A kit line is claimed only for what reaches the fight (kits.ts KitReach): what shapes the profile always does, a
  // stat for the squad only for one of the squad's own fighters, a stat for the character alone never. Until this was
  // checked, a sentence about how Shields stack and a dispel by a character a Bond summons were "partly played"
  // because the kit reader had recognised them, although no fight was changed by either.
  // The claim names the line's parts only (kits.ts KitLine.parts). `line.effect` also holds the reader's notes on what
  // the character's Strength already counts ("self SPD", "Follow-Up ATK"): nothing plays a note, and until the third
  // review the record repeated them as if the fight did (Sunday's squad CRIT DMG sentence read "squad CRIT DMG; self SPD").
  if (line?.status === "modelled" && line.effect && !/^self /.test(line.effect)) {
    const claims = (effect: string) => claimsKit(clause, text, effect);
    const parts = line.parts ?? [];
    const lost = parts.filter(p => lostWhy(p, c));
    // A shared sentence does not give every clause all of its effects. In particular a heal can sit next to
    // a dispel and a second CRIT bonus can apply only to Skills.
    const kept = parts.filter(p => !lost.includes(p) && (text === clause ||
      (p.effect === "dispels debuffs" ? /dispels?/i.test(clause) :
        p.shape === "heal" ? /restores? HP|heals?|healing/i.test(clause) && (/all|on-field|ally|allies/i.test(clause) ||
          /dispels?.*from .*allies/i.test(text) && /^restores? HP/i.test(clause)) :
        p.effect === "releases recorded squad DMG" ? /records? [\d(]/i.test(clause) :
        p.effect === "squad CRIT DMG" ? /allies|ally squad/i.test(clause) :
        claims(p.effect)))).map(p => p.effect).join("; ");
    const unread = lost.map(p => p.effect + " (" + lostWhy(p, c) + ")").join("; ");
    // A stated amount with a multiple of Vibes added to it: the stated amount is what the kit reader approximates.
    const vibes = /\bVibes\b/.test(clause) ? (lost.length ? " " : ". ") + "NOT PLAYED: the part that grows with Vibes (" + NO_VIBES + ")." : "";
    if (kept && claims(kept)) return partial("ASSUMED kit approximation · " + kept + (lost.length ? ". NOT PLAYED: " + unread + "." : "") + vibes, "kit-approximation");
    if (lost.length && (claims(line.effect) || !inSquad && /\bdispels?\b/i.test(clause) && lost.some(p => p.effect === "dispels debuffs"))) {
      if (/Shield/i.test(clause) && /\bstack/i.test(clause)) return absent("Shields do not stack in the fight: a new Shield replaces a smaller one, and no cap is counted. The kit reader recognises the sentence and nothing reads what it notes.");
      if (/\bdispels?\b/i.test(clause) && !inSquad) return absent("Debuffs on allies are not kept, so nothing is dispelled. For one of the squad's own fighters the kit reader counts a dispel as a small ASSUMED mitigation for the squad; the kit of a character a Bond summons is not part of that sum (fight/squad.ts), so nothing stands in for it here.");
      return absent("Recognised by the kit reader and not played: " + unread + ".");
    }
  }
  if (moves.share && /True DMG.*original DMG/i.test(clause)) return partial(moves.share.note, "true-share");
  // Vibes (Robin • Summeretto): a count the fight does not keep. Whatever gives it, spends it or is set off by it is NOT
  // PLAYED, and the record says that by name. It comes after every claim above on purpose: a clause the fight does
  // play something of keeps that claim (a blanket rule in front would hide it, as the Height rule once did).
  if (/\bVibes\b/.test(clause)) return absent("Vibes is not counted: " + NO_VIBES + ".");
  if (!/\d|\b(if|while|when|after|before|upon|during|each|every|gain\w*|increase\w*|decrease\w*|deal\w*|summon\w*|attack\w*|use\w*|grant\w*|remove\w*|trigger\w*|restore\w*|consume\w*|dispels?|cannot|will|becomes?)\b/i.test(clause))
    return { status: "description", reason: "No independent effect identified." };
  return absent("No demonstrated implementation of this clause. Strength alone is insufficient evidence.");
}

/**
 * What the page states about a summon of the kit, other than its damage (fight/summons.ts): that it is summoned, its
 * SPD, Hits Per Action and Max HP, the points its turn brings, its extra turn, acting after its owner or with its
 * owner's Ultimate, and the points a skill uses up. Each is claimed only for the sentence the value was read from.
 */
function summonClaim({ text, clause, row, moves }: Context): Assessment | undefined {
  for (const s of moves.summons ?? []) {
    const fielded = s.arrives !== "state";
    const about = (said?: string) => !!said && text.includes(said);
    const called = /\bsummon(?:s|ing)?\b/i.test(clause) ? summonedIn(text).filter(x => x.name === s.name) : [];
    if (called.length) {
      const waiting = s.members?.filter(m => m.arrives === "state" && called.some(x => x.member === m.name)) ?? [];
      if (waiting.length) return absent("Not fielded: " + waiting.map(m => m.name + " " + (m.why ?? "needs a state the fight does not keep")).join("; ") + ".");
      if (!fielded) return absent("Not fielded: " + s.name + " " + (s.why ?? "needs a state the fight does not keep") + ".");
      // A second row that summons it (its owner's Ultimate beside their Skill) is a second occasion for the one arrival.
      const types = row.types.join(" ");
      const second = s.ability !== row.name && !!s.also?.some(w => w === "owner-ultimate" ? /Ultimate/i.test(types) : /Skill|Basic ATK/i.test(types));
      if (!second && (s.ability !== row.name || s.sentence !== text))
        return absent(s.name + " is already on the field (it arrives with \"" + s.ability + "\"): nothing is summoned a second time.");
      const arrives = s.also?.length ? "with its owner's first turn move or first Ultimate, whichever is used first"
        : s.arrives === "owner-move" ? "with its owner's first turn move" : s.arrives === "owner-ultimate" ? "with its owner's first Ultimate" : "when the fight starts";
      const mated = BONDMATE.test(text);
      if (s.skills.length) return partial("Fielded once, as an actor of its own: it arrives " + arrives
        + (s.arrives === "start" ? "" : mated ? " (ASSUMED: the first use of the row that designates the \"Bondmate\"; the fight designates nobody, so it is summoned for no ally in particular)" : " (ASSUMED: the first use of the row that summons it)")
        + " and deals what the page lists for it" + (mated ? " that needs no Bondmate." : ".")
        + (about(s.said.spd) || about(s.said.hp) ? " It plays with the " + [about(s.said.spd) ? "SPD" : "", about(s.said.hp) ? "Max HP share" : ""].filter(Boolean).join(" and ") + " this sentence states." : ""), "summon");
      if (s.unplayed.length || s.gated) return partial("Fielded once and counted as a summon: it arrives " + arrives + ". It deals nothing: the damage the page lists for it is not played, and no ASSUMED share stands in."
        + (s.gated ? " It takes no turns: it only acts in the \"" + (s.gate ?? "its") + "\" state, which the fight does not keep." : ""), "summon-idle");
      return partial("A named helper uses an ASSUMED damage share and speed.", "helper");
    }
    if (!fielded) {
      if (about(s.said.spd) || about(s.said.hp)) return absent(s.name + " is not fielded in this position: it " + (s.why ?? "needs a state the fight does not keep") + ".");
      continue;
    }
    if (s.gated && (about(s.said.spd) || about(s.said.hp)))
      return absent(s.name + " takes no turns and deals nothing: it only acts in the \"" + (s.gate ?? "its") + "\" state, which the fight does not keep. Its SPD and Max HP are not used.");
    if (about(s.said.leaves))
      return partial(s.name + " disappears the moment its owner takes a killing blow: it takes no further turn and answers nothing. ASSUMED: it is gone " + SUMMONS_ASSUMED.gone + " (the page names no way back after the revive).", "summon-leaves");
    if (about(s.said.needsOwner))
      return partial(s.name + "'s turn passes without an action while its owner is Frozen. ASSUMED: Frozen is the only state here that stops a character from acting.", "summon-unable");
    if (about(s.said.spd)) {
      const spd = s.spd && "points" in s.spd
        ? (s.spd.points ? s.name + " takes its turns at the stated SPD for its owner's star." : s.name + " has no turns of its own (the stated 0 SPD): it acts only when the page says so.")
        : s.name + " takes its turns at the stated share of its owner's SPD, for its owner's star (ASSUMED: of " + SUMMONS_ASSUMED.ownerSpd + ").";
      return partial(spd + (s.hitsPerAction && /Hits Per Action/i.test(text) ? " It starts every action with the stated " + s.hitsPerAction + " Hits Per Action." : "")
        + (about(s.said.hp) ? " Its Max HP is the stated share of its owner's, and its hits sized from Max HP stand on it (ASSUMED: " + SUMMONS_ASSUMED.hpDamage + ")." : "") + " Anything else in the sentence is NOT PLAYED.", "summon-stat");
    }
    if (about(s.said.hp)) {
      if (s.skills.some(k => k.hits.some(h => h.stat === "HP"))) return partial(s.name + "'s Max HP is the stated share of its owner's, and its hits sized from Max HP stand on it (ASSUMED: " + SUMMONS_ASSUMED.hpDamage + ").", "summon-stat");
      return absent(s.name + "'s Max HP is shown and not used: it is never attacked, and nothing the fight plays for it is a share of its Max HP.");
    }
    const r = s.resource;
    if (r && about(s.said.gain))
      return partial("At the end of each of " + s.name + "'s turns its owner is given the stated " + r.gain + " \"" + r.name + "\", which the fight counts"
        + (SUMMONS_ASSUMED.extraTurnGain ? " (ASSUMED: an extra turn brings them too)" : "") + "." + (/consumes|restore/i.test(text) ? " The HP the sentence consumes and the healing from it are NOT PLAYED." : ""), "summon-resource");
    if (r?.need && about(s.said.need))
      return partial("With the stated " + r.need + " \"" + r.name + "\" held when its turn ends, " + s.name + " takes an extra turn at once" + (r.extraSkill ? " and uses \"" + r.extraSkill + "\"" : "")
        + ". ASSUMED: at most " + SUMMONS_ASSUMED.extraTurns + " extra turn after each ordinary turn.", "summon-extra-turn");
    if (about(s.said.auto))
      return partial(s.name + " uses \"" + s.autoSkill + "\" at the end of each of its owner's turns. ASSUMED: once per turn of its owner; an Ultimate cast in the same turn is not a second time.", "summon-owner-ability");
    if (about(s.said.ultimate) && s.withUltimate === row.name)
      return partial(s.name + " repeats its own action right after each Ultimate of its owner, as an attack of its own, with the same readings as that action.", "summon-ultimate");
    const spent = s.skills.find(k => k.name === row.name && k.spends);
    if (spent && /^Consumes all /i.test(text))
      return partial("All the \"" + spent.spends + "\" held is used up when " + s.name + " uses this skill, and its hits are counted per point taken.", "summon-spend");
  }
  return undefined;
}

function component(c: Context, id: string, source: Source): Component {
  const { clause, text, owner } = c;
  const condition = text.match(/^(?:(?:[^:]+): )?((?:if|when|while|after|before|at|for every|each time|starting from)\b[^,]+)/i)?.[1] ?? null;
  const target = clause.match(/(?:all )?other (?:enemy )?targets|all enem\w*(?: targets)?(?: except the primary target)?|primary target|to the attacker|one (?:designated |random )?enemy|adjacent targets|on-field slot 1|ally squad|on-field ally|all allies|the enemy|the target/i)?.[0] ?? null;
  const timing = text.match(/(?:last(?:ing|s) )?(?:for )?\d+ turn(?:\(s\)|s)?|(?:start|end) of [^,]+/i)?.[0] ?? condition ?? c.row.types[0] ?? null;
  const amount = clause.match(/\d[\d,.]*(?:%(?:\/[\d,.]+%)*)|\d+(?:\/\d+)* (?:point(?:\(s\)|s)? of )?["“]?(?:Punchline|Energy|Certified Banger|Memoria|Skill Points?)/gi)?.join(" · ") ?? null;
  const kind = clause.match(/Elation DMG|DMG (?:received|taken|dealt)|DoT received|Counter\b|Follow-Up ATK|DMG|DoT|summons?|Energy|Skill Points?|Punchline|Certified Banger|Memoria|Shield|healing|SPD|DEF|HP/i)?.[0] ?? c.row.types[0] ?? "Other";
  return { id, owner, kind, clause, amount, target, condition, timing, ...source, ...assess(c) };
}

/**
 * What a fight is assembled from, of one page in one position: the profile (profiles.ts profileOf, which fight/squad.ts
 * and every fight use) and the stats the kit gives the squad (kits.ts, added up by fight/squad.ts for the squad's own
 * fighters). The words kept beside the values (the sentence a value was read from, a note, a reason) are left out:
 * no fight reads them.
 */
const WORDS_ONLY = new Set(["claims", "notes", "note", "text", "sentence", "sentences", "said", "says", "why", "reason", "unplayed", "absent", "more"]);
const shown = (v: unknown) => JSON.stringify(v, (k, x: unknown) => WORDS_ONLY.has(k) ? undefined : x) ?? "";
function inputsOf(info: CwCharInfo, owner: string, place: Position, cost: number, stars: number, typical: ReturnType<typeof typicalMoves>, inSquad: boolean) {
  const profile = profileOf(info, owner, stars, place, cost, typical);
  const kit = kitEffect(info, owner, stars, place, cost);
  const parts = kit.lines.flatMap(l => (l.parts ?? []).filter(p =>
    (p.reach === "squad" || p.reach === "profile") && !lostWhy(p, { profile, inSquad })).map(p => p.effect));
  return { profile: profile as Record<string, unknown>, squad: (inSquad ? kit.squad : {}) as Record<string, unknown>, parts };
}
type Inputs = ReturnType<typeof inputsOf>;
const READS: Record<string, string> = {
  "moves.turn": "the turn move's hits", "moves.ult": "the Ultimate's hits", "moves.followUp": "the Follow-Up ATK", "moves.followUps": "the Follow-Up ATKs of the other rows",
  "moves.counter": "the Counter", "moves.counters": "the Counters of the other rows", "moves.dot": "the DoT the page sizes", "moves.entry": "the hits at the start of the fight",
  "moves.extras": "the extra hits", "moves.share": "the True DMG share", "moves.assumed": "which moves are the ASSUMED typical ones", "moves.damage": "a damage ability",
  effects: "a team effect", elation: "the Elation abilities and whether an Elation Skill is used", summons: "a summon", taunt: "drawing the enemies' attacks", advance: "an ally acting sooner",
  aoe: "the ordinary hit landing on every enemy", dot: "the generic DoT", ult: "the Ultimate", moves: "the moves the page gives amounts for",
};
/** Where two sets of inputs differ: the profile's pieces by name (a move of the page by its own), and the squad's stats. */
function inputsDiffer(a: Inputs, b: Inputs): string[] {
  const keys = (x: Record<string, unknown> | undefined, y: Record<string, unknown> | undefined) => [...new Set([...Object.keys(x ?? {}), ...Object.keys(y ?? {})])].filter(k => !WORDS_ONLY.has(k) && shown(x?.[k]) !== shown(y?.[k])).sort();
  const moves = (p: Inputs["profile"]) => p.moves as Record<string, unknown> | undefined;
  return [
    ...keys(a.profile, b.profile).flatMap(k => k === "moves" && moves(a.profile) && moves(b.profile) ? keys(moves(a.profile), moves(b.profile)).map(m => "moves." + m) : [k]).map(k => READS[k] ?? "\"" + k + "\" of the profile"),
    ...keys(a.squad, b.squad).map(k => "the squad's \"" + k + "\" stat"),
  ];
}
/** The page with one sentence put differently, or taken off it. Its rows keep their lines (a page's line breaks carry meaning). */
function reworded(info: CwCharInfo, text: string, to: string): CwCharInfo {
  return { ...info, abilities: info.abilities?.map(g => ({ ...g, list: g.list.map(a => a.effect.includes(text) ? { ...a, effect: a.effect.replace(text, to).replace(/ {2,}/g, " ").replace(/ ?\n ?/g, "\n").trim() } : a) })) };
}
/** The page with one clause of one sentence taken off it. */
const without = (info: CwCharInfo, text: string, clause: string) => reworded(info, text, text.replace(clause, ""));
/** A component's reason as it is shown: with what the fight's inputs take from a clause that is not played (`reads`). */
export const whyOf = (e: Pick<Component, "reason" | "reads">) => e.reads === undefined ? e.reason
  : e.reason.replace(/([^.])$/, "$1.") + " Removing this clause changes how the fight is set up (" + e.reads + ").";
/** A reason that only says nothing was found for the clause. One that names what is missing (a state, a balance, a mark) says more, and stays. */
const NOTHING_FOUND = /^(?:No demonstrated implementation|Participation alone|No independent effect|No Elation handler|No demonstrated Elation handler|Recognised by the kit reader|Fights have no Skill Point balance)/;
/**
 * A clause no rule above claims is checked against what the fight is assembled from: the page is read again without
 * the clause. Where the inputs then differ the record may not call it NOT PLAYED and leave it there (Task B's second
 * review: "deals DMG 3 time(s) initially" tripled March 7th's hits and read NOT PLAYED; Yunli's Taunt, Sunday's
 * immediate action and a squad stat in a sentence that starts with a stat of the character's own likewise).
 * - What the kit reader made of the clause and the fight uses is that approximation, claimed as one.
 * - A usage note, and a clause with a named reason for not being played, keep their status and say what is read
 *   from them (`reads`). For example, a displayed summon stat can change without changing any event.
 * - Other differences need a reader-input witness showing the behaviour that changes in a fight.
 */
function readAnyway(e: Component, base: Inputs, cut: Inputs): Component {
  const differs = inputsDiffer(base, cut);
  if (!differs.length) return e;
  const lost = [...base.parts]; for (const p of cut.parts) { const i = lost.indexOf(p); if (i >= 0) lost.splice(i, 1); }
  const what = differs.join(", ");
  const named = !NOTHING_FOUND.test(e.reason) && !/^Usage note/.test(e.reason);
  const count = /deals DMG (\d+) time(?:\(s\)|s) initially/i.exec(e.clause);
  if (count && differs.includes(READS["moves.turn"]))
    return { ...e, status: "partial", claimId: "reader-input", reason: `The fight repeats each listed turn hit ${count[1]} times. The readers take the turn move's hits from this clause. The chance for further hits is NOT PLAYED.` };
  // The ally named in one clause can make a later dispel count. Attribute the mitigation to the dispel.
  if (lost.includes("dispels debuffs")) {
    if (/dispels? \d+ debuff/i.test(e.clause))
      return { ...e, status: "partial", claimId: "kit-approximation", reason: "ASSUMED kit approximation · squad DMG reduction. The squad gains 2% mitigation throughout the fight. Removing debuffs is NOT PLAYED." };
    lost.splice(lost.indexOf("dispels debuffs"), 1);
  }
  if (lost.includes("Blade Quenching on the best-equipped member"))
    return { ...e, status: "partial", claimId: "kit-approximation", reason: "ASSUMED kit approximation · squad DMG. The fight adds 30 percentage points to the listed increase and gives one third of that sum to the whole squad. The equipment-dependent state and additional hit are NOT PLAYED. " + e.reason };
  if (lost.length)
    return { ...e, status: "partial", claimId: "kit-approximation", reason: "ASSUMED kit approximation · " + [...new Set(lost)].join("; ") + ". The kit reader takes it from this clause; whatever else the clause says is NOT PLAYED." + (named ? " Of the rest: " + e.reason : "") };
  if (/^Usage note/.test(e.reason) && what === "a team effect")
    return { ...e, status: "partial", claimId: "reader-input", reason: "The readers take a team effect from this clause. The action cue enables the following Skill debuff on each use." };
  if (what === READS.elation && /why the character takes part in Aha Instants/.test(e.reason))
    return { ...e, status: "partial", claimId: "reader-input", reason: "The readers take Aha participation from this clause. The Skill bonus is NOT PLAYED. " + e.reason };
  if (named || /^Usage note/.test(e.reason))
    return { ...e, reads: what };
  return { ...e, status: "partial", claimId: "reader-input", reason: "Read, not played as written: the fight's readers take " + what + " from this clause (without it the fight is assembled differently). ASSUMED: their reading of it. Whatever else the clause says is NOT PLAYED." };
}

/**
 * A generic piece of the profile (kits.ts KitShape: a heal, faster Toughness reduction, stacks…) is there or not, and
 * more than one sentence of a page can be enough for it. Taking one of them off then changes nothing, so the rule above
 * does not see it, and until Task B's second review such a clause read NOT PLAYED beside the one that was claimed
 * (Feixiao's Weakness Break Efficiency beside her Toughness reduction, Jingliu's stacks consumed, Mydei's extra turn).
 * So each clause is also read by itself: the page with the other sentences that give the same piece taken off and this
 * sentence cut down to the clause, against the same page without the clause. What the kit reader then makes of the
 * clause, and the fight is assembled with, is this clause's as much as the other sentence's.
 */
function heldBy(info: CwCharInfo, text: string, clause: string, others: string[], read: (page: CwCharInfo) => Inputs): string[] {
  let alone = reworded(info, text, clause), gone = reworded(info, text, "");
  for (const other of others) { alone = reworded(alone, other, ""); gone = reworded(gone, other, ""); }
  const a = read(alone), b = read(gone);
  if (!inputsDiffer(a, b).length) return [];
  const held = [...a.parts]; for (const p of b.parts) { const i = held.indexOf(p); if (i >= 0) held.splice(i, 1); }
  return [...new Set(held)];
}
const JOINTLY = " Another sentence of the page gives the same, and either is enough for it.";
function heldToo(e: Component, held: string[], joint: boolean): Component {
  if (!held.length) return e;
  const what = "ASSUMED kit approximation · " + held.join("; ") + ". The kit reader takes it from this clause" + (joint ? " as well." + JOINTLY : ".");
  // A clause with a claim of its own keeps it, and says what else is made of it.
  if (e.claimId) return { ...e, reason: e.reason.replace(/([^.])$/, "$1.") + " Also: " + what };
  const named = !NOTHING_FOUND.test(e.reason) && !/^Usage note/.test(e.reason);
  const rest = { ...e };
  delete rest.reads;
  return { ...rest, status: "partial", claimId: "kit-approximation", reason: what + " Whatever else the clause says is NOT PLAYED." + (named ? " Of the rest: " + e.reason : "") };
}

function viewOf(pack: CwPack, owner: string, place: Position, cost: number, stars: number, inSquad: boolean): View {
  // As the fight reads it (fight/squad.ts): a character's own page, or for one without a page the group another gives them.
  const info = infoOf(pack, owner)!;
  const group = groupFor(info, place, cost);
  const kit = kitEffect(info, owner, stars, place, cost);
  const moves = moveSet(info, stars, place, cost, owner);
  const team = teamReading(info, owner, stars, place, cost);
  const typical = typicalMoves(pack);
  const profile = profileOf(info, owner, stars, place, cost, typical);
  const read = (page: CwCharInfo) => inputsOf(page, owner, place, cost, stars, typical, inSquad);
  const inputs = read(info);
  const pieces = (l?: KitLine) => (l?.parts ?? []).flatMap(p => p.reach === "profile" && p.shape && !lostWhy(p, { profile, inSquad }) ? [p.shape] : []);
  const id = key(owner, place, cost, stars);
  const sentences: Sentence[] = [];
  const occurrences = new Map<string, number>();
  for (const row of group?.list ?? []) {
    const occurrence = (occurrences.get(row.name) ?? 0) + 1;
    occurrences.set(row.name, occurrence);
    const fixture = "fixtureSource" in row ? String(row.fixtureSource) : undefined;
    const source: Source = { source: fixture ?? pack.source, provenance: !fixture && pack.source === WIKI.name ? "VERIFIED" : "ASSUMED" };
    // Keep quoted full stops and decimals intact. Split distinct component
    // effects only at action boundaries, never at a list of recipients. The kit reader splits at the same places
    // (abilities.ts sentencesOf), so each sentence here has the kit line that was made of it and of nothing else.
    sentencesOf(row.effect).forEach((text, i) => {
      const sid = id + "/" + key(row.name, occurrence, i + 1);
      const line = kit.lines.find(l => l.ability === row.name && l.text === text);
      const clauses = clausesOf(text);
      const effects = clauses.map((clause, j) => component({ owner, place, cost, stars, row, text, clause, moves, line, inSquad, team, profile }, sid + "/" + (j + 1), source))
        .map(e => e.claimId || !text.includes(e.clause) ? e : readAnyway(e, inputs, read(without(info, text, e.clause))))
        .map(e => {
          // The pieces of the profile this sentence's kit line sets and the fight uses, and the other sentences that set one of them.
          const mine = pieces(line);
          if (!mine.length || e.claimId === "kit-approximation" || !text.includes(e.clause)) return e;
          const others = kit.lines.filter(l => l !== line && l.text !== text && pieces(l).some(s => mine.includes(s))).map(l => l.text);
          // Only what the fight of the whole page uses: cut down, a page can fall back on a piece its own moves otherwise replace.
          const used = (line?.parts ?? []).filter(p => p.reach === "profile" && p.shape && mine.includes(p.shape)).map(p => p.effect);
          return heldToo(e, heldBy(info, text, e.clause, others, read).filter(p => used.includes(p)), others.length > 0);
        });
      sentences.push({ id: sid, owner, place, cost, stars, ability: row.name, text, effects, status: sentenceStatus(effects) });
    });
  }
  // Why the typical kit, from the page's own wording and for anyone (profiles.ts): until stage 2's damage clauses this
  // asked for one character by name, and the character card said nothing of it.
  const typicalWhy = typicalKitReason(info, owner, stars, place, cost)?.text;
  // `memoHits`: the character's own moves carry a memosprite's hits. With a summon beside them that was defect 2
  // (`inventory.memoAndHelper`); since stage 2 a memosprite's skill belongs to the memosprite, so it is false.
  return { id, owner, place, cost, stars, sentences, typical: typicalWhy, summons: kit.summons.map(s => s.name), memoHits: moves.moves.some(m => m.kind === "memo" && !m.by) && !!moves.turn };
}

/**
 * The characters a fight can field: the pack's roster, and the one a Bond summons who is not on it. Twin Dragons' Call
 * brings Dan Heng • Permansor Terrae in Off-Field at Dan Heng • Imbibitor Lunae's cost (combat.ts twinDragon, the
 * selection the fight is assembled with), and he fights with the group named after him on that character's page
 * (fight/squad.ts infoOf). Until this was added the record listed only `pack.characters`, so his Skill, his
 * "Bondmate" and "Souldragon" were played in an assembled fight and appeared nowhere in the record.
 */
function roster(pack: CwPack): { name: string; cost: number; via?: string; summoned?: true }[] {
  const via = `Not in the roster: "${TWIN_CALL.bond}" summons him Off-Field while ${TWIN_CALL.source} fights. His rows are the ability group named after him on ${TWIN_CALL.source}'s page.`;
  const source = pack.characters.find(c => c.name === TWIN_CALL.source);
  const listed = pack.characters.some(c => c.name === TWIN_CALL.name);
  const joined = source && !listed ? twinDragon(pack, source.cost) : undefined;
  // `summoned`: he is not one of the squad's own fighters (Context.inSquad).
  return [...pack.characters, ...(joined ? [{ ...joined, summoned: true as const }] : [])].map(c => c.name === TWIN_CALL.name && !pack.info?.[c.name] ? { ...c, via } : c);
}

export function coverageOf(pack: CwPack, stars = 1) {
  const characters: CharacterCoverage[] = roster(pack).sort((a,b) => a.cost - b.cost || compare(a.name,b.name)).map(({ name: owner, cost, via, summoned }) => {
    const info = infoOf(pack, owner);
    if (!info) return { owner, cost, views: [], missing: "MISSING · no character data in this pack.", ...(via && { via }) };
    const field = fieldOf(info);
    const places: Position[] = field === "both" ? ["on", "off"] : [field ?? "on"];
    const variants = info.abilities?.flatMap(g => {
      const n = /^(\d+)-Cost/i.exec(g.group);
      return n ? [Number(n[1])] : [];
    }) ?? [];
    const costs = [...new Set(variants.length ? variants : [cost])].sort((a,b) => a - b);
    const views = places.flatMap(place => costs.map(n => viewOf(pack, owner, place, n, stars, !summoned)));
    const empty = views.every(v => !v.sentences.length);
    return { owner, cost, views, missing: !empty ? undefined : via ? "MISSING · no ability group in his name on that page: he fights with the typical moves." : "MISSING · no ability rows.", ...(via && { via }) };
  });
  const views = characters.flatMap(c => c.views);
  const sentences = views.flatMap(v => v.sentences);
  const plans = [...(pack.environments ?? []).map(p => ({ ...p, rarity: "Environment" })), ...pack.strategies ?? []];
  const investments: Investment[] = plans.map(({ name, rarity, effect }) => {
    let parser: EffectCoverage;
    try { parser = effectCoverage(pack, name, effect); }
    catch { parser = { status: "none", applied: [], missing: ["Unable to read plan"] }; }
    return { id: key(rarity, name), name, rarity, parser, approximation: RULE_INFO[name]?.approx };
  }).sort((a,b) => compare(a.id,b.id));
  // Base stats are character-wide. Keep them outside the ability sentence totals.
  // A summoned character has the base stats of the page they are read from (fight/squad.ts infoOf).
  const paged = (owner: string): CwPack => { const info = pack.info?.[owner] ? undefined : infoOf(pack, owner); return info ? { ...pack, info: { ...pack.info, [owner]: info } } : pack; };
  // They are his source's figures: the page states none under his own name, so a value is ASSUMED for him.
  const stats = characters.flatMap(({ owner, cost, via }) => unusedBases(paged(owner), owner, stars).map(base => ({
    id: key(owner, cost, stars, "base", base.key), owner, cost, stars, ...base,
    ...(via && base.provenance !== "MISSING" && { provenance: "ASSUMED" as const, source: base.source + " · " + TWIN_CALL.source + "'s page; none is stated for him" }),
  })));
  return { stars, characters, sentences, counts: countSentences(sentences), investments, stats, energy: GENERIC_ENERGY,
    inventory: {
      memoAndHelper: views.filter(v => v.memoHits && v.summons.length).map(v => v.id),
      others: sentences.filter(s => /other (?:enemy )?(?:targets?|enem\w*)|except (?:the )?(?:primary|main) target/i.test(s.text)).map(s => s.id),
    },
  };
}
export type CoverageRecord = ReturnType<typeof coverageOf>;
