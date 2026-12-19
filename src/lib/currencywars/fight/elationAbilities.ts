/**
 * Elation abilities read from a character's own page, for the position they stand in (stage 2, defect 5).
 *
 * elation.ts holds a hand-written table for seven characters (ELATION_KITS). Until this task the app also said that
 * the Elation engine played Trailblazer (Elation)'s and Evanescia's Elation effects: the move reader said so for any
 * sentence with an Elation word in it, and the kit reader and the data check for any member of that table. Neither
 * character was in the table, and nothing of theirs was played.
 *
 * Here each effect is a typed record (`ElationAbility`) read from one sentence of the page, with the amount for the
 * star, and each record has one handler (`ELATION_HANDLERS`) that the fight's Elation state calls (elation.ts
 * `createElation`, through `ElationCore`). Nothing is taken from a character's name or from an Elation word alone: a
 * sentence that is not one of the forms below gives no ability, and the coverage record says NOT PLAYED for it.
 *
 * Position and participation come from the rows of that position:
 * - an Elation Skill row with amounts: the character uses that Skill in an Aha Instant ("listed");
 * - no such row, and a Talent that says what the character gains while using their Elation Skill: they take part in
 *   the Instant and are given Certified Banger after it, and deal nothing with a Skill, because the page lists no
 *   amount for one in this position ("named");
 * - neither: they hold their abilities and are no participant ("none").
 *
 * Sources. The HSR Wiki pages (4.7) are the page data and are followed where they state a value. The supplied
 * unofficial values (hsr.nanoka.cc, 4.7.55, 1 star) differ in two places, both in the Off-Field Ultimate of
 * Trailblazer (Elation): 10 Certified Banger and a fixed 20 Punchline there, 20 Certified Banger and a fixed 20/30/40
 * Punchline by star on the wiki page. Both are kept in ELATION_PAGE_SOURCES; the reader plays whatever the page it is
 * given states, and `fallback` names the values the offline fixture states when no pack is downloaded.
 *
 * ASSUMED (ELATION_PAGE_ASSUMED; the pages do not settle these):
 * - "Their Skill" and "an attack" are the moments the fight has: the turn move, and an Ultimate the fight plays with
 *   damage. The same reading elation.ts uses for the table's "Basic ATK".
 * - The gate "possesses Certified Banger" and the amount counted are read before the same move's own gain.
 * - A participant whose Participant ID no page gives uses their Skill before the ones with a known ID, in board
 *   order: the place where the least Punchline has been added to the Instant.
 * - The ally the Off-Field Ultimate designates is the On-Field ally with an Elation Skill the fight can play who has
 *   the largest Elation base, the first on the board among equals.
 * - "Max Energy" is the Energy cost the fight casts that Ultimate at: the number the character's card lists
 *   (fight/energy.ts says which card numbers are an Energy cost; Evanescia's 480 is one).
 * - "The attacked enemy target" of a Skill is the enemy the turn move was aimed at. "The enemy target randomly
 *   attacked by the Ultimate" is an enemy a random hit of that Ultimate struck: the fight keeps them and draws no
 *   number of its own. The Elation DMG is dealt once; with several enemies struck at random it goes to the last one
 *   struck that still stands, because the page does not say whether each of them takes it. An Ultimate the fight plays
 *   without a random hit gives the enemy it was aimed at. When that enemy no longer stands, nothing is dealt.
 * - The 100-point bound of the Energy and Certified Banger conversion holds in both directions. The wiki's sentence
 *   bounds the Certified Banger; the unofficial page says the two "feed each other, at most 100 at a time".
 * - "Elation members" are the squad's characters with an Elation kit in this fight (the table's, or a page's
 *   abilities); "other members" are the squad's other characters. Aha and summons are neither.
 * NOT PLAYED, and said so sentence by sentence: CRIT DMG and whatever is a share of it, the dispel and the advance for
 * the designated ally, a Skill launched later on a new enemy, the 240 accumulated Energy as a trigger, the conversion
 * that needs Evanescia's Participant ID, and every amount the page leaves blank or lists no value for at a star.
 */
import { sentencesOf } from "../abilities";
import type { CwAbility } from "../parse";

export const ELATION_PAGE_ASSUMED = {
  /** Where a participant without a known Participant ID stands in the Instant. */
  unknownId: "before the known Participant IDs, in board order",
  /** Whom "one designated on-field ally" is. */
  designated: "the On-Field ally with a playable Elation Skill and the largest Elation base",
  /** What "Max Energy" is for a counted Certified Banger floor. */
  maxEnergy: "the Energy cost the fight casts the Ultimate at",
  /** Whether the gate and the amount are read before the same move's own Certified Banger gain. */
  gateBeforeGain: true,
  /** Whom Elation DMG "to the attacked enemy target" of a Skill reaches. */
  skillTarget: "the enemy the turn move was aimed at, when it still stands; nobody when it does not",
  /** Whom Elation DMG "to the enemy target randomly attacked by the Ultimate" reaches, and how often. */
  ultimateTarget: "once, to the last enemy a random hit of that Ultimate struck that still stands; without a random hit, the enemy the Ultimate was aimed at; nobody when none stands",
  /**
   * The bound of the Energy and Certified Banger conversion in one instance. The wiki's sentence bounds the Certified
   * Banger "gained through this method"; hsr.nanoka.cc/currency/role/150502 (4.7.55) says Energy and Certified Banger
   * "feed each other, at most 100 at a time". The page's number is used for both directions.
   */
  conversionCap: "the page's number, for the Certified Banger one gain of Energy gives and for the Energy one gain of Certified Banger gives",
} as const;

/** The two sources for the forced Elation Skill of Trailblazer (Elation)'s Off-Field Ultimate. They disagree. */
export const ELATION_PAGE_SOURCES = {
  forcedSkill: {
    wiki: { banger: 20, punchline: [20, 30, 40], source: "HSR Wiki, Trailblazer (Elation) (Voyage Into the Canvas), Off-Field Ultimate (docs/CURRENCY_WARS_MISSING_AND_ASSUMED.txt quotes the sentence)" },
    unofficial: { banger: 10, punchline: [20], source: "hsr.nanoka.cc/currency/role/800902, 4.7.55, 1 star only" },
    /** The reader has no values of its own: it plays the page it is given. The offline fixture states the wiki's. */
    fallback: "wiki",
    unresolved: "Whether the grant is 10 or 20 Certified Banger, and whether the fixed Punchline grows with the star. The unofficial page shows 1 star only, where both give 20 Punchline.",
  },
} as const;

/**
 * One hit of an Elation move. "one": a single enemy the page calls random (ASSUMED: the weakest). "attacked": the
 * enemy the holder's own move attacked, which the fight kept (ELATION_PAGE_ASSUMED.skillTarget, .ultimateTarget).
 */
export interface ElationHit { pct: number; target: "all" | "one" | "split" | "attacked"; count: number }
export type ElationMoment = "skill" | "ultimate" | "follow-up";
export type ElationAbility =
  /** After each attack of the holder's own: Punchline. The fixed Energy is the profile's (`Profile.energyPerAttack`). */
  | { kind: "attack-gain"; energy: number; punchline: number }
  /** What a move of the holder gives when it is used. */
  | { kind: "move-gain"; on: "skill" | "ultimate"; punchline: number; banger: number }
  /** Elation DMG a move adds while the holder has Certified Banger. `counts`: whose Certified Banger sizes it. */
  | { kind: "gated-hit"; on: ElationMoment; hits: ElationHit[]; counts: "own" | "highest"; floor?: "max-energy" }
  /** Elation for the squad's Elation members and DMG dealt for the others, in percent. */
  | { kind: "aura"; elation: number; dealt: number }
  /** The holder's Ultimate: one On-Field ally with an Elation Skill gains Certified Banger and uses that Skill once. */
  | { kind: "forced-skill"; banger: number; punchline: number }
  /** Energy gained becomes Certified Banger, or the reverse, or both (never neither): each at most the cap in one instance (no cap: undefined). */
  | { kind: "energy-banger"; toBanger: boolean; toEnergy: boolean; cap?: number }
  /** The holder's own Elation Skill, used in an Aha Instant or when an Ultimate forces it. */
  | { kind: "elation-skill"; hits: ElationHit[]; banger: number };

/** What the coverage record says about one sentence, or about the clause of it that holds `part`. */
export interface ElationClaim {
  text: string; part?: string; status: "partial" | "not-played"; claimId?: string; reason: string;
  /** The claim is for its part alone: the rest of the sentence is another reader's (the ATK damage of the same move). */
  rest?: true;
}

export interface ElationPage {
  /** How this position's rows show that the character uses an Elation Skill. */
  skill: "listed" | "named" | "none";
  /** The page gives the holder Aha's stats while using their Elation Skill. */
  aha: boolean;
  abilities: ElationAbility[];
  claims: ElationClaim[];
}

/** What the fight's Elation state lets a handler do. Every amount is resolved by the state; a handler decides when. */
export interface ElationCore {
  /** Certified Banger this ally holds now, and the most any squad character holds. */
  points(ally: number): number;
  highest(): number;
  /** The Energy cost this ally's Ultimate is cast at. */
  maxEnergy(ally: number): number;
  /** Punchline for the squad, in this ally's name. */
  gain(ally: number, n: number, why: string): void;
  /** Certified Banger for this ally. */
  grant(ally: number, points: number, why: string): void;
  /** One use of an Elation move by this ally: the hits share an attack. `on`: the move an "attacked" hit follows. */
  hits(ally: number, hits: readonly ElationHit[], points: number, label: string, on: ElationMoment): void;
  /** The designated ally gains Certified Banger and uses their Elation Skill once with a fixed Punchline. */
  force(ally: number, banger: number, punchline: number): void;
}

/** A moment of the holder's own: the move that was used, and whether it was an attack. */
export interface ElationEvent { at: ElationMoment; attack: boolean }

const LABEL: Record<ElationMoment, string> = { skill: "Elation DMG with the Skill", ultimate: "Elation DMG with the Ultimate", "follow-up": "Elation DMG with the Follow-Up ATK" };

/** One handler per kind of ability. `aura`, `energy-banger` and `elation-skill` have no moment: the state reads them. */
export const ELATION_HANDLERS: { [K in ElationAbility["kind"]]: (core: ElationCore, ally: number, a: Extract<ElationAbility, { kind: K }>, e: ElationEvent) => void } = {
  "gated-hit": (core, ally, a, e) => {
    if (a.on !== e.at) return;
    const own = core.points(ally);
    // The gate is the holder's own Certified Banger, whoever's amount sizes the hit.
    if (own <= 0) return;
    const counted = Math.max(a.counts === "highest" ? core.highest() : own, a.floor === "max-energy" ? core.maxEnergy(ally) : 0);
    core.hits(ally, a.hits, counted, LABEL[a.on], a.on);
  },
  "move-gain": (core, ally, a, e) => {
    if (a.on !== e.at) return;
    if (a.punchline) core.gain(ally, a.punchline, a.on === "ultimate" ? "Ultimate" : "Skill");
    if (a.banger) core.grant(ally, a.banger, a.on === "ultimate" ? "Ultimate" : "Skill");
  },
  "attack-gain": (core, ally, a, e) => { if (e.attack && e.at !== "follow-up" && a.punchline) core.gain(ally, a.punchline, "attack"); },
  "forced-skill": (core, ally, a, e) => { if (e.at === "ultimate") core.force(ally, a.banger, a.punchline); },
  aura: () => {},
  "energy-banger": () => {},
  "elation-skill": () => {},
};
/** The order a moment's abilities are played in: what the move adds, what the move gives, what any attack gives, then the forced Skill. */
const ORDER: ElationAbility["kind"][] = ELATION_PAGE_ASSUMED.gateBeforeGain ? ["gated-hit", "move-gain", "attack-gain", "forced-skill"] : ["move-gain", "gated-hit", "attack-gain", "forced-skill"];
/** Play every ability of a page that answers this moment of its holder. */
export function playElationMoment(core: ElationCore, ally: number, page: ElationPage, e: ElationEvent): void {
  for (const kind of ORDER) for (const a of page.abilities) if (a.kind === kind) (ELATION_HANDLERS[kind] as (c: ElationCore, i: number, x: ElationAbility, v: ElationEvent) => void)(core, ally, a, e);
}

export const elationSkillOf = (page: ElationPage | undefined) => page?.abilities.find((a): a is Extract<ElationAbility, { kind: "elation-skill" }> => a.kind === "elation-skill");
export const elationConversionOf = (page: ElationPage | undefined) => page?.abilities.find((a): a is Extract<ElationAbility, { kind: "energy-banger" }> => a.kind === "energy-banger");
/** The fixed Energy a page gives after each attack of the holder's own. */
export const elationAttackEnergy = (page: ElationPage | undefined) => page?.abilities.find((a): a is Extract<ElationAbility, { kind: "attack-gain" }> => a.kind === "attack-gain")?.energy;

// ------------------------------------------------------------------------------------------------ the reader

const LIST = String.raw`(\d+(?:\.\d+)?%?(?:\/\d+(?:\.\d+)?%?)*)`;
const TYPE = String.raw`(?:[A-Z][a-z]+ )?Elation DMG`;
const BANGER = String.raw`"Certified Banger[.,]?"`;
const rx = (source: string) => new RegExp(source, "i");
const FORMS = {
  attackGain: [rx(`^Regenerates a fixed (\\d+) Energy and gains ${LIST} Punchline after using an attack\\.$`), rx(`^Attacks give a fixed (\\d+) Energy and ${LIST} Punchline\\.$`)],
  skillRider: rx(`^When [^,"]+ possesses ${BANGER},? (?:their|her|his) Skill additionally deals ${TYPE} equal to ${LIST} to all enemies\\.$`),
  highest: rx(`^This DMG is calculated using the highest ${BANGER} value among the ally squad\\.$`),
  aura: rx(`^Increases Elation for Elation members in the ally squad by ${LIST}, and increases the DMG dealt by other members by ${LIST}\\.$`),
  punchline: rx(`^(?:Additionally )?gains ${LIST} Punchline\\.$`),
  forced: rx(`^If the target has Elation Skill, they additionally gain (\\d+) point\\(s\\) of ${BANGER} and immediately use their Elation Skill 1 time, taking into account a fixed amount of ${LIST} Punchline\\.$`),
  skillBanger: rx(` and gains ${LIST} point\\(s\\) of ${BANGER}\\.?$`),
  skillAll: rx(`^Deals ${TYPE} equal to ${LIST} to all enemies(?: and additionally gains (\\d+) point\\(s\\) of ${BANGER})?\\.?$`),
  skillRandom: rx(`^Deals (\\d+) instances? of DMG, with each instance dealing ${LIST} ${TYPE} to one random enemy\\.$`),
  skillSplit: rx(`^Then, deals a final ${LIST} ${TYPE} that is split evenly among all enemies\\.$`),
  named: /^While (?:using (?:their|her|his) Elation Skill, [^,]+|[^,]+ uses (?:their|her|his) Elation Skill, (?:they|she|he)) can gain 100% of Aha['’]s /i,
  // The second wording of `toBanger` and of `toEnergy` is the tests' (they may not repeat a page's sentence).
  toBanger: rx(`^(?:When [^,"]+ gains Energy, (?:(?:they|she|he) )?simultaneously gains an equal amount of ${BANGER}\\.?|Energy [^,"]+ gains also gives (?:them|her|him) the same amount of ${BANGER}\\.?)$`),
  toEnergy: rx(`^(?:When [^,"]+ gains ${BANGER},? (?:(?:they|she|he) )?simultaneously gains an equal amount of Energy\\.|${BANGER} [^,"]+ gains also gives (?:them|her|him) the same amount of Energy\\.)$`),
  cap: rx(`^The "Certified Banger" (?:gained|calculated) through this method in a single instance cannot exceed (\\d+) points\\.$`),
  both: rx(`^Energy and "Certified Banger" feed each other, at most (\\d+) at a time\\.$`),
  // The second wording of `gate` and of `floor` is the offline fixture's (roster-stage2.ts), which may not repeat a page's sentence.
  gate: rx(`^(?:When [^,"]+ possesses|While [^,"]+ holds) ${BANGER}:$`),
  gatedSkill: rx(`^Using (?:their|her|his) Skill deals ${LIST} ${TYPE} to the attacked enemy target\\.$`),
  gatedUlt: rx(`^Using (?:their|her|his) Ultimate deals ${LIST} ${TYPE} to all enemies and deals ${LIST} ${TYPE} to the enemy target randomly attacked by (?:the )?Ultimate\\.$`),
  floor: rx(`^(?:When (?:the )?Ultimate deals Elation DMG, it takes into account|The Ultimate's Elation DMG counts) "Certified Banger" at least equal to Max Energy\\.$`),
  gatedFollowUp: rx(`^"[^"]+?(?:['’]s)?"(?:['’]s)? Follow-Up ATK deals ${LIST} ${TYPE} to all enemies\\.$`),
  // Named for the record only: what these say is NOT PLAYED.
  critDmg: /^Increases the CRIT DMG of one designated on-field ally by /i,
  critElation: /gains Elation equal to [\d.]+% of (?:their|her|his) CRIT DMG\.$/i,
  retarget: /^If the enemy target is defeated before the Elation Skill is unleashed/i,
  advance: /^If the target does not have Elation Skill, their action advances by /i,
  lowerId: /Participant ID lower than /i,
  summary: /\badd Elation DMG\.$/i,
};

/** The value a list gives at this star: a single number holds for every star; a list has no value beyond its last. */
const pick = (list: string, stars: number): number | undefined => {
  const v = list.split("/").map((x) => Number.parseFloat(x));
  const n = v.length === 1 ? v[0] : v[stars - 1];
  return Number.isFinite(n) ? n : undefined;
};

/** What the fight plays for a position apart from the page's Elation rows: read once by `elationPageOf` and passed in. */
export interface ElationContext {
  /** The position casts an Ultimate, so the fight keeps Energy for it (engine.ts keeps none without a cost). */
  ultimate: boolean;
  /** The Follow-Up ATK the fight plays for the page is one the page gives numbers for. */
  followUp: boolean;
  /** Energy the page states for the position's Skill ("Skill regenerates 30 Energy"), which the fight gives with each turn move that is used. */
  skillEnergy?: number;
  /** The move that gain is stated for, when it is not the Skill ("Basic ATK regenerates 20 Energy"): the claim names it. */
  energyMove?: "Skill" | "Basic ATK";
}

const NO_STAR = "The page lists no amount for this star, and none is made up: NOT PLAYED.";
const NO_ULT = "The fight casts no Ultimate for this position (its page gives no Energy cost the fight reads as one), so nothing this sentence gives to an Ultimate happens.";
const NO_ENERGY = "The fight keeps Energy only for a position that casts an Ultimate, and this one casts none: there is no Energy to turn into Certified Banger, and none is given for it.";
const GATE = "The condition of the sentences under it: each one the fight plays is played only while the character holds Certified Banger of their own. ASSUMED: it is read before the same move's own gain.";
const MOMENT = "ASSUMED: the Skill is the character's turn move, as for every kit whose page does not repeat the move.";
const WEAKEST = "ASSUMED, as for every Elation hit on one enemy: it goes to the weakest enemy.";
const NO_CONVERSION = "No sentence of this position's page that turns Energy into Certified Banger, or the reverse, was read, so there is nothing for this bound to limit.";
const AREA = "ASSUMED, as for every Elation hit on all enemies: it counts for two targets and is shared by the enemies alive.";

/**
 * The Elation abilities of one position's rows at one star, with what the record says about each sentence. Undefined
 * when no sentence is one of the forms. It reads wording alone: who the character is does not matter.
 */
export function readElationPage(rows: readonly CwAbility[], stars: number, has: ElationContext): ElationPage | undefined {
  const abilities: ElationAbility[] = [];
  const claims: ElationClaim[] = [];
  const say = (text: string, status: ElationClaim["status"], reason: string, claimId?: string, part?: string, rest?: true) => { claims.push({ text, ...(part && { part }), status, ...(claimId && { claimId }), reason, ...(rest && { rest }) }); };
  const skill: ElationHit[] = [];
  let skillBanger = 0, named = false;
  // The conversion is settled after every row is read: a bound alone converts nothing and gives no ability.
  const convert: { toBanger: boolean; toEnergy: boolean; cap?: number } = { toBanger: false, toEnergy: false };
  const bounds: ElationClaim[] = [];
  for (const row of rows) {
    const types = row.types.join(" ");
    const own = /Elation Skill/i.test(types);
    const ult = !own && /Ultimate/i.test(types);
    const move = !own && !ult && /\bSkill\b/i.test(types) && !/Memosprite/i.test(types);
    let gated = false;
    // The row's own condition line. It is claimed for what is played under it: NOT PLAYED until one sentence is.
    let gate: ElationClaim | undefined;
    const under = () => { if (gate && gate.status !== "partial") { gate.status = "partial"; gate.claimId = "elation-gate"; gate.reason = GATE; } };
    let rider: Extract<ElationAbility, { kind: "gated-hit" }> | undefined;
    for (const text of sentencesOf(row.effect)) {
      let m: RegExpExecArray | null;
      if ((m = FORMS.attackGain[0].exec(text) ?? FORMS.attackGain[1].exec(text))) {
        // The Energy is one fixed number for every star. A Punchline list that ends before this star gives none, and
        // takes nothing from the Energy the same sentence states.
        const punchline = pick(m[2], stars);
        abilities.push({ kind: "attack-gain", energy: Number(m[1]), punchline: punchline ?? 0 });
        say(text, "partial", "The fixed " + m[1] + " Energy is given after each attack of the character's own, in place of the generic gain per action. "
          + (has.skillEnergy ? "The page also states that the " + (has.energyMove ?? "Skill") + " regenerates " + has.skillEnergy + " Energy: a turn move that is used gives both (" + (Number(m[1]) + has.skillEnergy) + "), and an Ultimate the fixed " + m[1] + " alone." : "The page states no other gain for the move.")
          + " ASSUMED: an attack is the turn move, or an Ultimate the fight plays with damage. A position that casts no Ultimate keeps no Energy.", "elation-attack-energy", "Energy");
        if (punchline === undefined) say(text, "not-played", NO_STAR, undefined, "Punchline");
        else say(text, "partial", "The listed " + punchline + " Punchline is gained after each attack of the character's own. ASSUMED: an attack is the turn move, or an Ultimate the fight plays with damage.", "elation-attack-punchline", "Punchline");
      } else if ((m = FORMS.skillRider.exec(text))) {
        const pct = pick(m[1], stars);
        if (pct === undefined) { say(text, "not-played", NO_STAR); continue; }
        rider = { kind: "gated-hit", on: "skill", hits: [{ pct, target: "all", count: 1 }], counts: "own" };
        abilities.push(rider);
        say(text, "partial", "Dealt with each turn move while the character holds Certified Banger, at the listed " + pct + "%. " + MOMENT + " " + AREA + " ASSUMED: the Certified Banger the same move gives is not counted for it.", "elation-gated-skill");
      } else if (FORMS.highest.test(text)) {
        if (rider?.on === "skill") { rider.counts = "highest"; say(text, "partial", "The Elation DMG of the sentence before counts the most Certified Banger any squad character holds at that moment. The gate stays the character's own.", "elation-highest-banger"); }
        else say(text, "not-played", "No Elation DMG was read in this row for it to size.");
      } else if ((m = FORMS.aura.exec(text))) {
        const elation = pick(m[1], stars), dealt = pick(m[2], stars);
        if (elation === undefined || dealt === undefined) { say(text, "not-played", NO_STAR); continue; }
        abilities.push({ kind: "aura", elation, dealt });
        say(text, "partial", "The listed " + elation + "% Elation is added for the whole fight to every squad character with an Elation kit, the holder included. ASSUMED: those are the \"Elation members\" (the Elation Bond's characters and the others the fight plays Elation abilities for). Aha is not one.", "elation-aura-elation", "Elation for Elation members");
        say(text, "partial", "The listed " + dealt + "% DMG dealt is added for the whole fight to every other squad character, with the DMG bonuses they already have. ASSUMED: every squad character without an Elation kit is one of the \"other members\"; summons and helpers are not.", "elation-aura-dealt", "DMG dealt by other members");
      } else if ((ult || move) && (m = FORMS.punchline.exec(text))) {
        const punchline = pick(m[1], stars);
        if (punchline === undefined) say(text, "not-played", NO_STAR);
        else if (ult && !has.ultimate) say(text, "not-played", NO_ULT);
        else {
          abilities.push({ kind: "move-gain", on: ult ? "ultimate" : "skill", punchline, banger: 0 });
          say(text, "partial", ult ? "The listed " + punchline + " Punchline is gained each time the Ultimate is cast. The cast depends on ASSUMED Energy gains." : "The listed " + punchline + " Punchline is gained with each turn move. " + MOMENT, "elation-move-punchline");
        }
      } else if (ult && (m = FORMS.forced.exec(text))) {
        const punchline = pick(m[2], stars);
        if (punchline === undefined) say(text, "not-played", NO_STAR);
        else if (!has.ultimate) say(text, "not-played", NO_ULT);
        else {
          abilities.push({ kind: "forced-skill", banger: Number(m[1]), punchline });
          say(text, "partial", "The designated ally gains the listed " + m[1] + " Certified Banger each time the Ultimate is cast. ASSUMED: it is designated to " + ELATION_PAGE_ASSUMED.designated + "; with no such ally nobody is designated.", "elation-forced-banger", "Certified Banger");
          say(text, "partial", "That ally then uses their Elation Skill once, at once, counting the listed " + punchline + " Punchline, which is not taken from the squad's. It is one Skill and no Aha Instant: nobody else acts, no Certified Banger follows it and it cannot set off another. With no enemy standing it is not used.", "elation-forced-skill", "Elation Skill 1 time");
        }
      } else if (move && !/Elation DMG/i.test(text) && (m = FORMS.skillBanger.exec(text))) {
        const banger = pick(m[1], stars);
        if (banger === undefined) say(text, "not-played", NO_STAR, undefined, "Certified Banger", true);
        else {
          abilities.push({ kind: "move-gain", on: "skill", punchline: 0, banger });
          say(text, "partial", "The listed " + banger + " Certified Banger is gained with each turn move and lasts like any other (2 of the character's turns). " + MOMENT, "elation-move-banger", "Certified Banger", true);
        }
      } else if (own && (m = FORMS.skillAll.exec(text))) {
        const pct = pick(m[1], stars);
        if (pct === undefined) { say(text, "not-played", NO_STAR); continue; }
        skill.push({ pct, target: "all", count: 1 });
        skillBanger += m[2] ? Number(m[2]) : 0;
        say(text, "partial", "Used in each Aha Instant at the listed " + pct + "%. " + AREA + " ASSUMED: the character's place in the Instant, because no page gives their Participant ID (" + ELATION_PAGE_ASSUMED.unknownId + ").", "elation-skill-page", m[2] ? "Elation DMG" : undefined);
        if (m[2]) say(text, "partial", "The listed " + m[2] + " Certified Banger is gained each time the character uses this Elation Skill.", "elation-skill-banger", "Certified Banger");
      } else if (own && (m = FORMS.skillRandom.exec(text))) {
        const pct = pick(m[2], stars);
        if (pct === undefined) { say(text, "not-played", NO_STAR); continue; }
        skill.push({ pct, target: "one", count: Number(m[1]) });
        say(text, "partial", "Used in each Aha Instant: the listed " + m[1] + " hits of " + pct + "%. " + WEAKEST + " ASSUMED: the character's place in the Instant (" + ELATION_PAGE_ASSUMED.unknownId + ").", "elation-skill-page");
      } else if (own && (m = FORMS.skillSplit.exec(text))) {
        const pct = pick(m[1], stars);
        if (pct === undefined) { say(text, "not-played", NO_STAR); continue; }
        skill.push({ pct, target: "split", count: 1 });
        say(text, "partial", "Used in each Aha Instant after the hits before it: the listed " + pct + "% once, shared evenly by the enemies alive.", "elation-skill-page");
      } else if (FORMS.named.test(text)) {
        named = true;
      } else if (FORMS.both.test(text) || FORMS.toBanger.test(text) || FORMS.toEnergy.test(text) || FORMS.cap.test(text)) {
        if (!has.ultimate) { say(text, "not-played", NO_ENERGY); continue; }
        const c = convert;
        if ((m = FORMS.both.exec(text))) { c.toBanger = c.toEnergy = true; c.cap = Number(m[1]); say(text, "partial", "Energy the character gains gives as much Certified Banger, and Certified Banger gained gives as much Energy, each at most " + m[1] + " in one instance. What one gives is never turned back.", "elation-energy-banger"); }
        else if (FORMS.toBanger.test(text)) { c.toBanger = true; say(text, "partial", "Each gain of Energy the fight gives the character gives as much Certified Banger, which lasts like any other. The Energy is the fight's own, with its ASSUMED gains.", "elation-energy-banger"); }
        else if (FORMS.toEnergy.test(text)) { c.toEnergy = true; say(text, "partial", "Each gain of Certified Banger gives the character as much Energy. Certified Banger that came from Energy gives none back.", "elation-banger-energy"); }
        else {
          // The bound of a conversion. Whether it limits anything is known once every sentence is read (below).
          m = FORMS.cap.exec(text)!;
          c.cap = Number(m[1]);
          const bound: ElationClaim = { text, status: "not-played", reason: NO_CONVERSION };
          bounds.push(bound);
          claims.push(bound);
        }
      } else if (FORMS.gate.test(text)) {
        gated = true;
        gate = { text, status: "not-played", reason: "Nothing under this condition is played for this position, so it holds nothing back." };
        claims.push(gate);
      } else if (gated && (m = FORMS.gatedSkill.exec(text))) {
        const pct = pick(m[1], stars);
        if (pct === undefined) { say(text, "not-played", NO_STAR); continue; }
        abilities.push({ kind: "gated-hit", on: "skill", hits: [{ pct, target: "attacked", count: 1 }], counts: "own" });
        under();
        say(text, "partial", "Dealt with each turn move while the character holds Certified Banger, at the listed " + pct + "% and counting their own Certified Banger. " + MOMENT + " ASSUMED: it goes to " + ELATION_PAGE_ASSUMED.skillTarget + " (it is not moved to another enemy).", "elation-gated-skill");
      } else if (gated && (m = FORMS.gatedUlt.exec(text))) {
        const all = pick(m[1], stars), one = pick(m[2], stars);
        if (all === undefined || one === undefined) { say(text, "not-played", NO_STAR); continue; }
        if (!has.ultimate) { say(text, "not-played", NO_ULT); continue; }
        rider = { kind: "gated-hit", on: "ultimate", hits: [{ pct: all, target: "all", count: 1 }, { pct: one, target: "attacked", count: 1 }], counts: "own" };
        abilities.push(rider);
        under();
        say(text, "partial", "Dealt after each Ultimate while the character holds Certified Banger, at the listed " + all + "%. " + AREA, "elation-gated-ultimate", "to all enemies");
        say(text, "partial", "Dealt after each Ultimate while the character holds Certified Banger, at the listed " + one + "%. The fight keeps whom the Ultimate's random hits struck and draws no number for this. ASSUMED, because the page does not say whether each enemy struck at random takes it: it is dealt " + ELATION_PAGE_ASSUMED.ultimateTarget + ".", "elation-gated-ultimate", "randomly attacked");
      } else if (FORMS.floor.test(text)) {
        if (rider?.on === "ultimate") { rider.floor = "max-energy"; say(text, "partial", "The Ultimate's Elation DMG counts the character's Certified Banger, or their Max Energy when that is more. ASSUMED: Max Energy is " + ELATION_PAGE_ASSUMED.maxEnergy + ", the number the character's card lists.", "elation-max-energy"); }
        else say(text, "not-played", has.ultimate ? "No Elation DMG of an Ultimate was read in this row for it to size." : NO_ULT);
      } else if (gated && (m = FORMS.gatedFollowUp.exec(text))) {
        const pct = pick(m[1], stars);
        if (pct === undefined) { say(text, "not-played", NO_STAR); continue; }
        if (!has.followUp) { say(text, "not-played", "The fight plays no Follow-Up ATK with listed numbers for this position, so there is none for this Elation DMG to follow."); continue; }
        abilities.push({ kind: "gated-hit", on: "follow-up", hits: [{ pct, target: "all", count: 1 }], counts: "own" });
        under();
        say(text, "partial", "Dealt after each Follow-Up ATK the fight launches for this page while the character holds Certified Banger, at the listed " + pct + "%. " + AREA + " That Follow-Up ATK is launched by the move reader's ASSUMED count of attacks, not by the accumulated Energy the page states.", "elation-gated-follow-up");
      } else if (FORMS.critDmg.test(text)) {
        say(text, "not-played", "A fight has no CRIT DMG, and nothing stands in for it: the designated ally's damage is not raised by this sentence.", undefined, "CRIT DMG");
        say(text, "not-played", "The Ultimate dispels nothing: the fight designates an ally only for the Elation Skill it forces.", undefined, "dispels");
      } else if (FORMS.critElation.test(text)) {
        say(text, "not-played", "A fight has no CRIT DMG, so there is nothing to take a share of: the character's Elation is not raised.");
      } else if (FORMS.retarget.test(text)) {
        say(text, "not-played", "A forced Elation Skill with no enemy standing is not used, and it is not kept for an enemy that enters later.");
      } else if (FORMS.advance.test(text)) {
        say(text, "not-played", "Nobody is designated when no On-Field ally has an Elation Skill the fight can play, so no action is advanced.");
      } else if (FORMS.lowerId.test(text)) {
        say(text, "not-played", "No page gives this character's Participant ID, so the fight cannot tell whose is lower: nothing is converted. The Certified Banger other characters lose is not converted either.");
      } else if (FORMS.summary.test(text)) {
        say(text, "not-played", "The sentence names Elation DMG without an amount, and none is made up.");
      }
    }
  }
  if (skill.length) abilities.push({ kind: "elation-skill", hits: skill, banger: skillBanger });
  // A conversion needs a direction. A bound with none (an incomplete page) gives no ability, so it makes no kit and
  // no Elation fight, and its sentence stays NOT PLAYED.
  if (convert.toBanger || convert.toEnergy) {
    abilities.push({ kind: "energy-banger", toBanger: convert.toBanger, toEnergy: convert.toEnergy, ...(convert.cap !== undefined && { cap: convert.cap }) });
    const what = [convert.toBanger && "one gain of Energy gives at most the listed " + convert.cap + " Certified Banger", convert.toEnergy && "one gain of Certified Banger gives at most " + convert.cap + " Energy"].filter(Boolean).join(", and ");
    for (const b of bounds) {
      b.status = "partial"; b.claimId = "elation-banger-cap";
      b.reason = what[0].toUpperCase() + what.slice(1) + "." + (convert.toEnergy ? " The page's sentence bounds the Certified Banger. That the same number bounds the Energy is ASSUMED from the unofficial page (hsr.nanoka.cc/currency/role/150502, 4.7.55: the two \"feed each other, at most 100 at a time\")." : "");
    }
  }
  const listed = skill.length > 0;
  for (const row of rows) for (const text of sentencesOf(row.effect)) if (FORMS.named.test(text))
    say(text, listed ? "partial" : "not-played", listed
      ? "While the character uses the Elation Skill this page lists, the Elation Bond's Aha adds THEIR Strength, DMG Amplification, Lucky Strike Rate and Lucky Strike DMG, when the Bond is active. Break Efficiency and Break Effect are NOT PLAYED: these Skills reduce no Toughness."
      : "This position's page lists no Elation Skill with an amount, so none is used and nothing is added to one. The sentence is why the character takes part in Aha Instants here: they are given Certified Banger after each, and at the start.", listed ? "elation-skill-aha" : undefined);
  if (!abilities.length && !claims.length) return undefined;
  return { skill: listed ? "listed" : named ? "named" : "none", aha: named, abilities, claims };
}

/** The claim a page makes for a clause of a sentence: the one for the clause's part, or the sentence's own. */
export const elationClaimFor = (page: ElationPage | undefined, text: string, clause: string): ElationClaim | undefined => {
  const mine = page?.claims.filter((c) => c.text === text) ?? [];
  return mine.find((c) => c.part && clause.includes(c.part)) ?? mine.find((c) => !c.part);
};
