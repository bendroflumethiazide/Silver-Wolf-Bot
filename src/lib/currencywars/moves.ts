/**
 * A character's moves in a fight, compiled from the numbers on their wiki ability table (Version 4.7).
 *
 * VERIFIED (wiki): every damage sentence of the form "Deals … DMG equal to 240%/300%/432% of X's ATK (or Max HP, DEF)
 * to one designated enemy / adjacent targets / all enemies / one random enemy", the number of instances, which row it
 * belongs to (Basic ATK, Skill, Ultimate, Talent, Follow-Up ATK, Counter, DoT), "acts at 160%/200%/240% SPD" and
 * "regenerates N Energy". The multiplier for the character's star rating is used as written. Since 2.0.1 also: a
 * memosprite's skill (with its Max HP and SPD as stated shares of its owner's), "ATK × (0.3 × Break Effect + 300%)",
 * (Since 3.0 stage 2 a memosprite's skill and a summon's own action are the summon's moves, in `summons`, and no
 * longer part of the character's own: fight/summons.ts.)
 * "True DMG equal to X% of the original DMG", Break DMG on a target that is already Weakness Broken, an extra hit
 * after one chosen ally's attacks, and extra hits on pages that don't list the attack they ride on.
 *
 * ASSUMED (the wiki doesn't say): how often each move is used and how the pieces combine. Those rules are in
 * MOVES_ASSUMED and described where they apply. A character whose page lists no damage numbers (their kit is the main
 * game's, which the Currency Wars pages don't repeat) fights with the typical kit: the median of the characters that
 * do have numbers, at the same star.
 *
 * NOT PLAYED: every damage sentence no move uses is kept in `unread` with the reason (the "Summon" Bond, Height, Super
 * Break, the enemy's HP, an Ultimate's own state), so the Data check and the audit can list it.
 */
import { abilityCard, groupFor } from "./abilities";
import { conditionalHit, ENEMY_HP_HIT, readDamagePage, STATE_HIT, uncountedHit, type DamagePage } from "./fight/damageAbilities";
import { energyCostOf } from "./fight/energy";
import { readSummons, summonRows, type SummonMoves, type SummonSkill } from "./fight/summons";
import { reach, TARGET_WORDS, targetOf, type Target } from "./fight/targets";
import type { CwCharInfo } from "./parse";

export const MOVES_ASSUMED = {
  /** "X% of Max HP" / "of DEF" as a multiple of the same % of ATK (the mode doesn't publish ATK, HP or DEF values). */
  statRatio: { ATK: 1, HP: 2.2, DEF: 1.2 } as Record<Stat, number>,
  /** A Follow-Up ATK "after a teammate attacks" with no stated limit: once per this many ally attacks. */
  followUpEvery: 2,
  /** Charge-based Follow-Up ATKs: 1 Charge per ally attack unless the text says how many points are needed. */
  chargeDefault: 5,
  /** A move with two versions on the wiki (normal / enhanced): the enhanced one is used this share of the time. */
  enhancedShare: 0.5,
  /** "Each missile / each hit" with no stated count. */
  unknownCount: 1,
  /** A DoT with no stated duration lasts this many turns. */
  dotTurns: 2,
  /** A hit behind "a chance to trigger" with no usable number lands this share of the time. */
  chanceShare: 0.1,
  /**
   * How far one kit may differ from the typical kit at 1 star (its size depends on how often each move is used, which
   * the wiki doesn't say). Growth with the star rating is the wiki's own and isn't limited.
   */
  kitRange: [0.5, 3] as [number, number],
  /** Star growth of a kit when a data pack has no numbers to take it from: the wiki's usual 100% / 125% / 180% step. */
  defaultGrowth: [1, 1.25, 1.8],
  /** An extra hit that follows one chosen ally's attacks ("After the character with "Military Merit" uses an attack"): once per this many ally attacks. */
  partnerEvery: 3,
  /** Share of a fight a Zone or mark that adds "True DMG equal to X% of the original DMG" is up. */
  shareUptime: 0.75,
  /**
   * "Uses a 7-hit attack that deals 640% … Starting from the 4th hit, simultaneously deals 240% to all other targets":
   * the page does not say whether an amount is the whole sequence's or each hit's. UNKNOWN. The simulator keeps the
   * amount it has always used for the move, as the total: it is shared evenly over the hits ("total"), the main
   * amount over all of them and the second over the hits from the stated one on. Reading it per hit instead would
   * multiply the move by its number of hits; nothing in hand supports that, so it is not done.
   */
  hitSequence: "total" as "total" | "each",
  /**
   * ASSUMED. "…and DMG equal to 50% of the DMG dealt to the primary target to adjacent targets" (Hit.splash): each
   * enemy beside the one a hit lands on takes that share of the hit's listed amount as a hit of its own, through its
   * own state (its vulnerability, its Toughness). The page's words are a share of the damage the primary target
   * really took; the two differ only where the neighbours' state differs from the target's. "Beside": in the line-up
   * of the living when the hit lands, so each hit of a move on random enemies has its own neighbours.
   */
  splash: "share of the hit's listed amount, to the living neighbours of the enemy hit",
  /**
   * ASSUMED. Each row of a page that lists a Follow-Up ATK or a Counter is one ability, with its own trigger, count
   * and limit. Two sentences of ONE row that each list one are taken as versions of the same ability (a normal and an
   * enhanced Follow-Up ATK; "Intuit: Slash" and "Intuit: Cull"): the strongest Follow-Up ATK of the row and the first
   * Counter of the row are played, as stage 1 chose among a whole page. No page says how often each version is used.
   * A sentence a typed handler plays or refuses (fight/damageAbilities.ts conditionalHit) is no version of anything here.
   */
  versions: "one Follow-Up ATK (the strongest) and one Counter (the first) per row",
} as const;

export type Stat = "ATK" | "HP" | "DEF";
export type { Target };
/** One instance of DMG: `mult` × ATK (already converted from Max HP / DEF) to a target pattern, `count` times. */
export interface Hit {
  mult: number; target: Target; count: number; stat: Stat; raw: number;
  /** "ATK × (0.3 × Break Effect + 300%)": added per 100% of the attacker's Break Effect. */
  brk?: number;
  /** Only fourth-star readings need to distinguish a listed value from an inherited one. */
  fourthSource?: "page" | "ASSUMED third star";
  /**
   * `raw` is the amount the page lists for the whole sequence ("a 7-hit attack that deals 640%"), and `mult` is one
   * hit's share of it. ASSUMED (MOVES_ASSUMED.hitSequence): the page does not say whether its amount is the total or
   * each hit's; the simulator keeps the amount it always used, as the total.
   */
  total?: true;
  /**
   * "Starting from the 4th hit, simultaneously deals…": this hit rides on the hit list's entry before it, once with
   * each of that entry's hits from number `from` on (1 = the first).
   */
  from?: number;
  /**
   * 'For every 4 point(s) of "Memoria" X currently has, further deals…' ("held") and 'For each point of "Memoria"
   * consumed, deals…' ("spent"): `each` instances per `every` points of the resource. Kept on a summon's hits only,
   * whose fight counts the points (fight/summons.ts): the hit then lands for the points really held or taken, and
   * `count` is not read. A character's own hits keep the stage 1 average in `count` and carry no `per`.
   */
  per?: { resource: string; every: number; mode: "held" | "spent"; each: number;
    /** One hit per point counted, each with its own target ("fires 1 extra Rocket … to one random enemy"), where a summon's counted hit is one hit of that many times the amount. */
    separate?: boolean };
  /**
   * "…plus 120% of the tally of X's HP loss in the current battle" (fight/damageAbilities.ts): added to `mult` when
   * the hit is dealt, `mult` per Max HP of tally (the stat ratio is in it), the tally counted up to `cap` of Max HP.
   * `raw` is the page's share of the tally.
   */
  plus?: { tally: "hp-loss"; mult: number; raw: number; cap: number };
  /** 'If the target is already the "Bait," additionally deals…': dealt only when the move's main target has the owner's mark of this name as the hit comes. */
  ifMark?: string;
  /**
   * "…and DMG equal to 50% of the DMG dealt to the primary target to adjacent targets": 0.5. Every landing of this hit
   * also deals this share of its amount to the enemies beside the one it lands on (MOVES_ASSUMED.splash).
   */
  splash?: number;
}

/** When a Counter answers, as the page words it. A part the page leaves out is the stage 1 convention (ASSUMED). */
export interface CounterRule {
  /** Qualifying attacks it takes ("is attacked for a total of 5 times"); 1 when the page gives no number. */
  every: number;
  /** Whose being attacked counts: the character's own ("After X is attacked"), or any ally's. */
  victim: "self" | "ally";
  /**
   * "ASSUMED" when the sentence names no victim: any attacked ally counts, as in stage 1. "off-field" when the page
   * counts attacks on the character and the kit is the Off-Field one: no attack reaches an Off-Field character in
   * this engine, so attacks on any ally count (ASSUMED; see counterRuleAt).
   */
  victimFrom: "page" | "ASSUMED" | "off-field";
  /** With no attacker left standing: nothing, or a random enemy when the page says so ("If there is no target to Counter…"). */
  fallback: "none" | "random";
}
/** "If there is no target to Counter, Counters a random enemy target": what a Counter does with no attacker left, when the page says. */
export const COUNTER_FALLBACK = /no target to Counter[^.]*random|Counters? (?:against )?(?:a|one) random/i;
/** The Counter rule of one sentence; `row` is the whole ability text it stands in (a fallback may be a sentence of its own). */
export function counterRuleOf(sentence: string, row = sentence): CounterRule {
  const n = /attacked (?:for )?(?:a total of )?(\d+) time/i.exec(sentence);
  const ally = /\b(?:ally|allies|allied|teammates?|squad(?: members?)?|characters?)\b[^.;]{0,40}?\b(?:is|are|being|gets?) attacked|\bwhen (?:an? |any )?(?:on-field )?(?:ally|allies|teammates?)\b/i.test(sentence);
  const self = !ally && /\b(?:is|being|gets?) attacked|\bwhen attacked/i.test(sentence);
  return {
    every: n ? Math.max(1, Number(n[1])) : 1,
    victim: self ? "self" : "ally", victimFrom: ally || self ? "page" : "ASSUMED",
    fallback: COUNTER_FALLBACK.test(row) ? "random" : "none",
  };
}
/**
 * A Counter rule as it is played from a position. On-Field: as read. Off-Field, a rule that counts attacks on the
 * character counts attacks on any ally instead (ASSUMED, ABILITY_ASSUMED.counter.offFieldSelf in fight/abilities.ts:
 * enemies only attack On-Field allies here, so the Counter could never come due). The rule says so itself
 * (`victimFrom: "off-field"`), so the card, the coverage record and the fight all read the same thing.
 */
export const counterRuleAt = (rule: CounterRule, place: "on" | "off" | "bench"): CounterRule =>
  place === "off" && rule.victim === "self" ? { ...rule, victim: "ally", victimFrom: "off-field" } : rule;
export type MoveKind = "basic" | "skill" | "ultimate" | "followUp" | "counter" | "dot" | "extra" | "summon" | "memo" | "entry";
export interface Move {
  kind: MoveKind; name: string; hits: Hit[]; text: string; turns?: number; every?: number; cap?: number; ownTurn?: boolean; ownEvery?: number;
  /** A Counter's own rule: how many attacks it takes, on whom, and what it does with no attacker left. */
  counter?: CounterRule;
  /** The sentences that continue this Follow-Up ATK or Counter ("Starting from the 4th hit…", "Finally…"), whose hits were added to it. */
  more?: string[];
  /** A move spread over the turns that build it up ("for each point consumed"): added to the turn move, not an alternative to it. */
  averaged?: boolean;
  /** An extra that belongs to the Ultimate's hits or state, so it doesn't ride on the turn move. */
  ultOnly?: boolean;
  /** "When dealing 1 hit of … Basic ATK DMG, deals Additional DMG…": once per hit of the Basic ATK. */
  perHit?: boolean;
  /** Dealt by this summon of the kit, not by the character (fight/summons.ts). */
  by?: string;
}
/** A Follow-Up ATK as the fight launches it: after `every` ally attacks (or on the character's own turn, each one or every `ownEvery`th); at most `cap` times between their own turns. */
export interface FollowUpMove {
  hits: Hit[]; every: number; ownTurn: boolean; cap?: number; ownEvery?: number;
  /** "Follow-Up ATK regenerates N Energy": what each launch gives its owner, when the page says (fight/damageAbilities.ts followUpEnergy). */
  energy?: number;
}
export interface MoveSet {
  /** What the character does on their own turn (Skill, else Basic ATK), with on-hit extras. */
  turn?: Hit[];
  ult?: Hit[];
  /**
   * The Follow-Up ATK of the page's strongest row that lists one (the fight's ability "follow-up"). A page with such
   * rows has one ability per row (MOVES_ASSUMED.versions): the others are in `followUps`.
   */
  followUp?: FollowUpMove;
  /**
   * The Follow-Up ATKs of the page's other rows, in the page's order: each an ability of its own, with its own trigger,
   * count and limit ("follow-up:2", "follow-up:3"… in fight/abilities.ts). `name` is the row.
   */
  followUps?: (FollowUpMove & { name: string })[];
  /** The Counter of the first row that lists one (the fight's ability "counter"). */
  counter?: Hit[];
  /** When that Counter answers and whom (fight/abilities.ts plays it). Absent with no Counter. */
  counterRule?: CounterRule;
  /** The Counters of the page's other rows, in the page's order: each an ability of its own, with its own rule and count ("counter:2"…). */
  counters?: { name: string; hits: Hit[]; rule: CounterRule }[];
  /** Once, when the fight starts ("When entering combat…"): the hits of every such row together. */
  entry?: Hit[];
  /** The same hits per row, when two or more rows of the page say it: each row is an ability of its own in a fight. */
  entryRows?: { name: string; hits: Hit[] }[];
  dot?: { mult: number; turns: number };
  /** "Acts at X% SPD" (1.6 = 160%). */
  spdMult?: number;
  /** Energy regenerated by the turn move, when the wiki says: the gain `energyStated` lists for the move `turnKind`. */
  energy?: number;
  /** Every gain the page states for a move of the character's own turn, by that move (`moveEnergyOf`). */
  energyStated?: { skill?: number; basic?: number };
  /** Which move the turn move is, when the page gives its amounts: the Skill, or the Basic ATK of a page without one. */
  turnKind?: "skill" | "basic";
  /** The move whose stated gain `energy` is. */
  energyMove?: "skill" | "basic";
  /** Extra hits that ride on the turn move, kept when the page gives no turn move (they go on the typical attack). */
  extras?: Hit[];
  /**
   * "True DMG equal to X% of the original DMG": extra DMG as a share of the squad's hits (a Zone or mark) or of the
   * character's own (after a Joint ATK), already multiplied by how often it applies.
   */
  share?: { squad: number; self: number; note: string };
  /** Break DMG on each attack against a Weakness Broken enemy, as a multiple of a normal Break. */
  brokenHit?: number;
  /**
   * The kit's summons and memosprites, each with what the page lists for it (fight/summons.ts). Their damage is
   * theirs alone: none of it is in `turn`, `followUp`, `counter` or `entry` above (defect 2).
   */
  summons?: SummonMoves[];
  /**
   * The page's damage clauses the move reader cannot place, as typed abilities and their claims
   * (fight/damageAbilities.ts). Where one replaces what the reader made of a sentence, the parts above are already
   * changed: a hit added to `turn`, `ult` read there, `followUp` removed for a Follow-Up ATK with its page's trigger.
   */
  damage?: DamagePage;
  /** Damage sentences on the page that no move uses, with the reason. */
  unread: { text: string; why: string }[];
  /** Every move read from the wiki, for the audit. */
  moves: Move[];
  /** Which parts came from the wiki. */
  from: { turn: boolean; ult: boolean; followUp: boolean };
}

const NUM = String.raw`(\d[\d,.]*%?(?:\s*\/+\s*\d[\d,.]*%?)*)`;
// "DMG equal to 240% of X's ATK", "DMG … up to 700% of X's ATK", 'Additional DMG of "Shifu's" Type equal to 200% of X's ATK'.
const DMG = new RegExp(String.raw`(?:DMG|DoT|damage)(?:(?: of [^.,;]{1,30}? Type)? equal to|[^.;]{0,40}?up to) ${NUM} of [^.,;]*?(ATK|Max HP|DEF|HP)`, "gi");
const starPct = (text: string, stars: number) => {
  const parts = text.replace(/,/g, "").split(/\/+/).map((x) => parseFloat(x)).filter((x) => Number.isFinite(x));
  return (parts[Math.min(stars - 1, parts.length - 1)] ?? 0) / 100;
};

/** Sentences of an ability text (the wiki's line breaks count too; a full stop inside closing quotes ends one as well). */
const sentences = (text: string) => text.split(/(?<=[.!])\s+|(?<=[.!]["”])\s+(?=[A-Z"“])|\n/).map((x) => x.trim()).filter(Boolean);

/** A resource a kit counts ("Memoria"): how many points a turn brings and how many it takes to spend them. */
export type Resources = Record<string, { gain?: number; need?: number }>;
/** A hit sized from the stat of an ally the kit designates ("of the Bondmate's ATK"). */
export const BONDMATE_STAT = /of (?:the )?"?Bondmate"?['’]s (?:ATK|Max HP|DEF)/i;
const FORMULA = /(?:DMG|damage) equal to [^.;(]*?ATK \((\d[\d.]*) × Break Effect \+ (\d[\d.,]*)%\)/i;

/**
 * How often a row lets its Follow-Up ATK or Counter be used between two of its owner's turns, and the words that say
 * so: "M time(s), N of which can be regained…" (the N uses that come back are the limit that is played; the larger
 * number it starts with is not), "N time(s) per turn", or "once per turn". A limit listed by star ("a/b/c time(s) per
 * turn") is the owner's star's, and a star past the list keeps its last value. Until stage 2's fourth review only the
 * last number of such a list was read, so the one page that lists its limit by star had its highest limit at one star.
 */
export function limitOfUses(text: string, stars: number): { uses: number; said: string; regained: boolean } | null {
  const regain = /(\d+) of which (?:can be|is) regained/i.exec(text);
  if (regain) return { uses: Number(regain[1]), said: regain[0], regained: true };
  const perTurn = /(\d+(?:\/\d+)*) time(?:\(s\)|s)? per turn/i.exec(text);
  if (perTurn) { const list = perTurn[1].split("/"); return { uses: Number(list[Math.min(stars, list.length) - 1]), said: perTurn[0], regained: false }; }
  const once = /once per turn|only (?:be )?trigger(?:ed)? once/i.exec(text);
  return once ? { uses: 1, said: once[0], regained: false } : null;
}

/**
 * A hit that is only dealt to enemies in a state, or when the enemy hit is in one ("to all Slowed enemy targets", "to
 * enemies marked by …", "if the target is already …"): no hit of any move (the reason is STATE_HIT, kept in
 * fight/damageAbilities.ts with the other reasons). The reader's moves keep no enemy state, so which enemies would
 * take it, and when, is not known. Until the third review of stage 2's damage clauses such a hit was dealt with every
 * use of its move at an ASSUMED 60% of its amount, to enemies in no state at all. A typed handler that keeps the state
 * deals the hit itself (a mark: fight/damageAbilities.ts).
 */
const stateOnly = (before: string, match: string, after: string) => /already|marked|inflicted with|that (?:is|are) |Slowed|if the target/i.test(after.slice(0, 80)) && /additional/i.test(before + match);
/**
 * A hit sized from the HP of the enemy that takes it ("the enemy target takes Physical DoT equal to 20.0% of their Max
 * HP"): no hit of any move (ENEMY_HP_HIT). An enemy's HP is not a multiple of the attacker's ATK, and the reader has
 * nothing else to size a hit from. Until the third review it was sized from the Max HP of the character on the page.
 */
const enemySized = (before: string, match: string) => /of (?:their|its) (?:current |Max )?HP$|of the (?:enemy(?: target)?|target)['’]s (?:current |Max )?HP$/i.test(match) && /\b(?:enemy|enemies|targets?)\b/i.test(before);
/** The matches of the damage pattern in a sentence, each with the text before and after it. */
const instances = (sen: string) => { const found = [...sen.matchAll(DMG)]; return found.map((m, i) => ({ m, before: sen.slice(found[i - 1] ? (found[i - 1].index ?? 0) + found[i - 1][0].length : 0, m.index ?? 0), after: sen.slice((m.index ?? 0) + m[0].length, found[i + 1]?.index ?? sen.length) })); };
/**
 * Why the reader makes no hit of an amount in this sentence or clause, when one of the two rules above says so, or when
 * the whole sentence is one whose amount hangs on stacks, a draw or a designation no fight counts
 * (fight/damageAbilities.ts uncountedHit: the reason is the one given there).
 */
export const unplayableHit = (sen: string): string | undefined => {
  const list = instances(sen);
  if (!list.length) return undefined;
  return uncountedHit(sen) ?? (list.some((x) => stateOnly(x.before, x.m[0], x.after)) ? STATE_HIT : list.some((x) => enemySized(x.before, x.m[0])) ? ENEMY_HP_HIT : undefined);
};

/** Every damage instance in one ability row, for a star rating. */
export function readHits(text: string, stars: number, res: Resources = {}): { hits: Hit[]; sentence: string; kindHint: MoveKind | null; every?: number; cap?: number; ownTurn?: boolean; ownEvery?: number; turns?: number; averaged?: boolean; counter?: CounterRule }[] {
  const out: ReturnType<typeof readHits> = [];
  // "This attack deals DMG 3 time(s) initially. Each hit deals…": the count is in the sentence before.
  let times = 0, prev = "";
  for (const sen of sentences(text)) {
    const said = times, before0 = prev;
    times = Number(/deals DMG (\d+) time(?:\(s\)|s)/i.exec(sen)?.[1] ?? 0);
    prev = sen;
    // "deals Fire DMG equal to SAM's ATK (0.3 × Break Effect + 300.0%) to all enemies".
    const fm = FORMULA.exec(sen);
    if (fm) {
      const base = parseFloat(fm[2].replace(/,/g, "")) / 100;
      out.push({ hits: [{ mult: base, target: targetOf(sen.slice(fm.index + fm[0].length), sen.slice(0, fm.index)), count: 1, stat: "ATK", raw: base, brk: parseFloat(fm[1]) }], sentence: sen, kindHint: null });
      continue;
    }
    const found = [...sen.matchAll(DMG)];
    if (!found.length) continue;
    // An amount whose occurrence or count hangs on stacks, a draw or a designation no fight counts ("If this attack
    // reduces "Syzygy" to 0, additionally deals…", "a number of times equal to the number of … stacks", "For every 5
    // stack(s) … deals 1 instance"): no hit, no DoT and no part of any move (fight/damageAbilities.ts uncountedHit).
    if (uncountedHit(sen)) continue;
    // 'For every 4 point(s) of "Memoria" X currently has, further deals…': half the points it takes to spend them, on average.
    const held = /For every (\d+) point(?:\(s\)|s)? of "([^"]+)"[^.]*currently has/i.exec(sen);
    // 'For each point of "Memoria" consumed, deals…': spread over the turns that built it up (the points one turn brings).
    const spent = /For each point of "([^"]+)" consumed/i.exec(sen);
    const hits: Hit[] = [];
    found.forEach((m, i) => {
      const start = m.index ?? 0, end = start + m[0].length;
      const after = sen.slice(end, found[i + 1]?.index ?? sen.length);
      const before = sen.slice(found[i - 1] ? (found[i - 1].index ?? 0) + found[i - 1][0].length : 0, start);
      const stat: Stat = /HP/i.test(m[2]) ? "HP" : /DEF/i.test(m[2]) ? "DEF" : "ATK";
      const raw = starPct(m[1], stars);
      // A listed zero at four stars is still a move. Dropping it would substitute the typical attack.
      if (!(raw > 0) && !(stars === 4 && raw === 0)) return;
      // "…Additional DMG … equal to 100% of the Bondmate's ATK": sized from another ally's ATK, and the fight designates
      // no Bondmate. Not a hit of this kit's (the coverage record lists it as NOT PLAYED).
      if (BONDMATE_STAT.test(m[0])) return;
      // Shields ("blocks DMG equal to …"), healing, and DMG re-triggered from other effects aren't hits of their own.
      // A named barrier can say only "offset DMG", without the word Shield anywhere nearby.
      if (/\boffsets?\s*$/i.test(before)) return;
      if (/shield|blocks?\b|absorb|restores? HP|of their original DMG|of the DMG dealt/i.test(before.slice(-60) + m[0])) return;
      // "deals 4 instances of DMG, with each instance dealing …" / "6 additional instance(s) of damage, each dealing …".
      const instances = /(\d+(?:\/\d+)*)\s+(?:additional\s+)?instance(?:\(s\)|s)?/i;
      const c = instances.exec(before) ?? instances.exec(after.slice(0, 40));
      const counts = c?.[1].split("/");
      // A numbered group includes its adjacent damage, but ends at the next
      // ordinal ("the first 2 hits … and the 3rd hit …").
      const opening = /^The first (\d+) hits deal\b/i.exec(sen);
      const repeat = opening && !/\b\d+(?:st|nd|rd|th) hit\b/i.test(sen.slice(0, start));
      // A per-hit Follow-Up lists the full amount for each hit, unlike a
      // sequence with a single total shared over all hits below.
      const perHit = /(\d+)-hit Follow-Up ATK,? with each hit dealing/i.exec(before);
      let count = counts ? Number(counts[Math.min(stars, counts.length) - 1])
        : perHit ? Number(perHit[1]) : repeat ? Number(opening[1]) : said && /^Each hit deals/i.test(sen) ? said : 1;
      // "For every 1 point of "Scourge" consumed, deals 4 instances" after "consumes 4 points".
      const per = /consumes (\d+) point/i.exec(text);
      if (/For every 1 point[^.]*consumed/i.test(sen) && per) count *= Number(per[1]);
      // What the count stands for, for a fight that keeps the resource (a summon's); `count` is the stage 1 average.
      const points: Hit["per"] = held ? { resource: held[2], every: Math.max(1, Number(held[1])), mode: "held", each: count } : spent ? { resource: spent[1], every: 1, mode: "spent", each: count } : undefined;
      if (held) { const need = res[held[2]]?.need; count *= need ? Math.max(1, Math.round(need / 2 / Number(held[1]))) : MOVES_ASSUMED.unknownCount; }
      if (spent) count *= res[spent[1]]?.gain ?? MOVES_ASSUMED.unknownCount;
      // "deals True DMG equal to 8% of X's Max HP and Ice DMG equal to 30% of X's Max HP to all enemies": one target for both.
      // Also "…DMG equal to 100% of X's ATK and 1 instance of Additional DMG … equal to 100% of Y's ATK to all enemies".
      const joined = !!found[i + 1] && /^\s*,?\s*and (?:\d+ instance(?:\(s\)|s)? of )?(?:\w+ )?$/i.test(after);
      const target = targetOf(joined ? sen.slice(end, end + 200) : after.slice(0, 90), before.slice(-70));
      // A hit sized from the HP of the enemy that takes it, and a hit only for enemies in a state: in no move (above).
      if (enemySized(before, m[0]) || stateOnly(before, m[0], after)) return;
      let cond = 1;
      // "there is a 1% chance to directly trigger …": a stated fixed chance counts as written, otherwise a small share.
      const ch = /(\d+)% (?:fixed )?chance to (?:directly )?(?:trigger|launch|deal)/i.exec(before);
      if (ch) cond *= /For every|per /i.test(before) ? MOVES_ASSUMED.chanceShare : Number(ch[1]) / 100;
      const hit: Hit = { mult: raw * MOVES_ASSUMED.statRatio[stat] * cond, target, count: Math.max(1, count), stat, raw, ...(points && { per: points }) };
      // "uses a 7-hit attack that deals … 640%": seven hits sharing the listed amount (MOVES_ASSUMED.hitSequence).
      const seq = c ? null : /(\d+)-hit (?:attack|Counter|strike|combo)/i.exec(before);
      if (seq && Number(seq[1]) > 1) { hit.count = Number(seq[1]); hit.mult /= hit.count; hit.total = true; }
      // "Starting from the 4th hit, simultaneously deals…" / "From the 4th hit onward…": rides on the hits before it.
      // How many hits that is depends on the move it continues: settled where the two are joined (settleRiders).
      const rider = i === 0 ? /^(?:Starting )?from the (\d+)(?:st|nd|rd|th) hit\b/i.exec(sen) : null;
      if (rider) { hit.from = Math.max(1, Number(rider[1])); hit.total = true; }
      if (stars === 4) hit.fourthSource = m[1].split(/\/+/).length === 3 ? "ASSUMED third star" : "page";
      hits.push(hit);
      // "to one enemy and their adjacent targets": the same DMG to both.
      if (target === "one" && /\band (?:its |their |the )?adjacent/i.test(after.slice(0, 70)) && !found[i + 1]) hits.push({ ...hit, target: "adjacent", count: 1 });
    });
    if (!hits.length) continue;
    // "…to one random enemy, and dealing DMG equal to 50% of the DMG dealt to the primary target to adjacent targets".
    const splash = /DMG equal to (\d[\d.]*)% of the DMG dealt to the primary target to (?:its |their |the )?adjacent targets/i.exec(sen);
    if (splash) hits[0].splash = Number(splash[1]) / 100;
    // An extra hit after one chosen ally's attacks behaves like a Follow-Up ATK tied to that ally.
    const partner = /After (?:the|an?) (?:character|ally|teammate)[^.,]*(?:uses an attack|attacks)[^.]*additionally deals/i.test(sen);
    const kindHint: MoveKind | null = /\bDoT\b/.test(found[0][0]) ? "dot" : /Counter(?! King)/.test(sen) && /(launch|uses?|Counter against)/i.test(sen) ? "counter" : /Follow-?[Uu]p ATK/.test(sen) || partner ? "followUp" : /Additional DMG/i.test(sen) ? "extra" : null;
    const lim = limitOfUses(text, stars);
    const pts = /(?:reaching|having|reaches|consumes?) (\d+) points?/i.exec(sen);
    // 'After using Skill, gains 1 point of "Recollection." When having 5 points, … uses a Follow-Up ATK': every 5th turn of their own.
    const ownEvery = pts && /^After using (?:Skill|Basic ATK)[^.]*\bgains? 1 point\b/i.test(before0) ? Number(pts[1]) : undefined;
    const ownTurn = !!ownEvery || /When taking action|after (?:this unit|using|taking) (?:action|Skill|Basic)/i.test(sen);
    const reactive = kindHint === "followUp" || kindHint === "counter";
    const every = !reactive ? undefined : partner ? MOVES_ASSUMED.partnerEvery : pts ? Number(pts[1]) : /Charge|stack reaches|reaches (?:its )?max/i.test(sen) ? MOVES_ASSUMED.chargeDefault : lim ? 1 : MOVES_ASSUMED.followUpEvery;
    const cap = reactive && lim && !pts ? lim.uses : undefined;
    const turns = Number(/(?:lasting|for) (\d+) turn/i.exec(sen)?.[1] ?? 0) || undefined;
    out.push({ hits, sentence: sen, kindHint, every, cap, ownTurn, ownEvery, turns, averaged: !!spent, ...(kindHint === "counter" && { counter: counterRuleOf(sen, text) }) });
  }
  return out;
}

/** Total DMG of a hit list against `enemies` targets standing together, in ATK multiples. */
export function hitsTotal(hits: Hit[] | undefined, enemies = 1): number {
  let n = 0;
  for (const h of hits ?? []) n += h.mult * h.count * ((h.target === "random" || h.target === "split" ? 1 : reach(h.target, enemies)) + (h.splash ?? 0) * reach("adjacent", enemies));
  return n;
}

/**
 * Joins a "from the Nth hit" rider to the hits it rides on: it lands once with each hit of the entry before it from
 * number N on, sharing its listed amount over those hits (MOVES_ASSUMED.hitSequence). With nothing to ride on (no
 * entry before it, or one with fewer than N hits) it is one plain hit after the others, as stage 1 played it.
 */
export function settleRiders(hits: Hit[]): Hit[] {
  let carrier: Hit | undefined;
  return hits.map((h) => {
    if (h.from === undefined) { carrier = h; return h; }
    // Settled already (the list was joined before).
    if (h.count > 1) return h;
    const n = carrier ? carrier.count - h.from + 1 : 0;
    if (n < 1) { const { from: _from, total: _total, ...plain } = h; void _from; void _total; return plain; }
    return { ...h, count: n, mult: h.mult / n };
  });
}

const CACHE = new WeakMap<object, Map<string, MoveSet>>();
const blank = (): MoveSet => ({ moves: [], unread: [], from: { turn: false, ult: false, followUp: false } });
/**
 * The moves of one character in a position at a star rating. `owner`: the character's name. Only the ASSUMED values
 * kept for one named memosprite depend on it (fight/summons.ts, SUMMONS_ASSUMED.evey); a caller that names nobody
 * reads the page alone. Everything that plays or reports a kit names the owner, so that they all read the same.
 */
export function moveSet(info: CwCharInfo | null | undefined, stars: number, place: "on" | "off", cost?: number, owner?: string): MoveSet {
  if (!info) return blank();
  const key = `${stars}|${place}|${cost ?? ""}|${owner ?? ""}`;
  let m = CACHE.get(info);
  if (!m) { m = new Map(); CACHE.set(info, m); }
  const hit = m.get(key);
  if (hit) return hit;
  const out = compile(info, stars, place, cost, owner);
  m.set(key, out);
  return out;
}

/**
 * The Energy a page states for a move of the character's own turn, in the wordings the pages use:
 * "Skill regenerates N Energy", "Basic ATK regenerates N Energy", "Basic ATKs regenerate N Energy",
 * "Regenerates N Energy after using Basic ATK", and "this ability regenerates N Energy" in a row typed Skill or
 * Basic ATK. One sentence is read by itself, wherever it stands in its row and whatever the row is.
 *
 * Until the fifth review of stage 2's damage clauses the whole row was searched once and the result was kept only
 * when "Skill" or "Basic" stood in the row's types or in the first 60 characters of its text. Jade's page states her
 * Follow-Up ATK's Energy and then her Basic ATK's in her Ultimate's row: the 60 characters ended inside the word
 * "Basic", so her Basic ATK gave the generic gain and her Ultimate came a turn early (the same for the Skill's gain
 * on Aventurine's page, which the generic gain happens to equal). The plural and the "after using" wordings (Yao
 * Guang, Natasha) were not read at all.
 *
 * Not this: a Follow-Up ATK's Energy (fight/damageAbilities.ts followUpEnergy), a Memosprite, Elation, Assist or
 * Enhanced version's, and a gain with a list by star (no page states one for these moves).
 */
const MOVE_ENERGY = {
  named: /(?<!(?:Memosprite|Elation|Assist|Enhanced) )\b(Skill|Basic ATK)s? regenerates? (\d+) Energy\b/i,
  after: /^Regenerates (\d+) Energy after using (?:the )?(Skill|Basic ATK)\.?$/i,
  row: /\bthis (?:ability|attack) regenerates (\d+) Energy\b/i,
};
export function moveEnergyOf(sentence: string, types: string): { move: "skill" | "basic"; amount: number } | undefined {
  const move = (word: string) => (/^skill$/i.test(word) ? "skill" as const : "basic" as const);
  let m = MOVE_ENERGY.named.exec(sentence);
  if (m) return { move: move(m[1]), amount: Number(m[2]) };
  if ((m = MOVE_ENERGY.after.exec(sentence))) return { move: move(m[2]), amount: Number(m[1]) };
  if ((m = MOVE_ENERGY.row.exec(sentence)) && !/Memosprite|Elation|Assist|Enhanced|Ultimate/i.test(types)) {
    if (/Skill/i.test(types)) return { move: "skill", amount: Number(m[1]) };
    if (/Basic ATK/i.test(types)) return { move: "basic", amount: Number(m[1]) };
  }
  return undefined;
}

/** A sentence that says someone deals DMG (for the list of sentences no move uses). */
const DEALS = /\bdeal(?:s|ing)?\b[^.,]*?\b(?:DMG|damage)\b(?: (?:of|to) [^.,]{0,60}?)? (?:equal to|up to \d)/i;
const SHARE = new RegExp(String.raw`True DMG equal to ${NUM} of the original DMG`, "i");
const BROKEN = new RegExp(String.raw`deals Break DMG[^.]*?equal to ${NUM} of (?:\w+ )?Break DMG`, "i");
/** Why a damage sentence isn't played, from its wording. */
function whyUnread(sen: string, types: string): string {
  if (/"Summon" Bond/i.test(sen) || /^Summon\b/i.test(types)) return 'only with the "Summon" Bond active, which the reader does not check';
  if (/\bHeight\b/.test(sen)) return "depends on Height, which is not tracked";
  if (/Super Break/i.test(sen)) return "Super Break DMG is not modelled";
  // Not a claim that anything plays it. Until stage 2's defect 5 this read "played by the Elation engine" for every
  // sentence with one of these words, whoever the character was. The move reader only knows that it plays none of it.
  if (/Elation DMG|Punchline|Certified Banger|\bAha\b/i.test(sen)) return "Elation DMG, which is no move of the move reader: the coverage record says per sentence whether a typed Elation handler plays it";
  if (/(?:enemy|target|their|its)(?:'s)? (?:current |Max )?HP|of the (?:enemy|target)/i.test(sen)) return "based on the enemy's HP";
  if (/recorded|Records/i.test(sen)) return "releases recorded DMG";
  if (/of the (?:Skill|Ultimate|Basic ATK)(?:'s)? DMG multiplier|of the original DMG/i.test(sen)) return "a share of another hit's DMG, in a form the reader does not place";
  if (/Memosprite/i.test(types)) return "a memosprite passive";
  return "wording the reader does not recognise";
}

function compile(info: CwCharInfo, stars: number, place: "on" | "off", cost?: number, owner?: string): MoveSet {
  const out = blank();
  const group = groupFor(info, place, cost);
  if (!group) return out;
  const all = group.list.map((a) => a.effect).join("\n");
  // Resources the kit counts: 'has 24 or more "Memoria"', 'is granted 8 "Memoria"'.
  const res: Resources = {};
  for (const m of all.matchAll(/(\d+) or more "([^"]+?)[.,]?"/g)) (res[m[2]] ??= {}).need = Number(m[1]);
  for (const m of all.matchAll(/(?:granted|gains?) (\d+) "([^"]+?)[.,]?"/g)) (res[m[2]] ??= {}).gain ??= Number(m[1]);
  // The kit's summons and memosprites (fight/summons.ts): who they are and what the page states for them. What they
  // deal is collected below as theirs. Defect 2: stage 1 added a memosprite's skill to the character's own turn move
  // and let the character deal a summon's Follow-Up ATK, while kits.ts fielded a helper for the same summon.
  const summons: SummonMoves[] = readSummons(group.list, stars, owner).map((s) => ({ ...s, skills: [], unplayed: [] }));
  const memosprite = summons.find((s) => s.kind === "memosprite" && s.arrives !== "state");
  /** One sentence's hits become a summon's: joined to the skill of the same row and occasion. */
  const give = (s: SummonMoves, a: { name: string; effect: string }, r: ReturnType<typeof readHits>[number], memo: boolean) => {
    // It only acts in a state the fight does not keep ("Fever": every named copy on the field). The damage stays the
    // summon's and is not played: no schedule of the simulator's own stands in for the state.
    if (s.gated) {
      s.unplayed.push({ name: a.name, text: r.sentence, why: `${s.name} only acts in the "${s.gate ?? "its"}" state, which the fight does not keep` });
      out.moves.push({ kind: "summon", name: a.name, hits: r.hits, text: r.sentence });
      return;
    }
    // "X% of Evey's Max HP": the memosprite's own Max HP, the stated share of its owner's. A hit the page sizes from
    // the owner's Max HP ("of Castorice's Max HP") is taken as written (stage 1 applied the share to both).
    const owners = s.hpOf ? new RegExp(String.raw`of ${s.hpOf.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}['’]s Max HP`).test(r.sentence) : false;
    const hp = s.hp !== undefined && !owners ? s.hp : 1;
    // "initially has … 3 Hits Per Action … with each hit dealing": that many hits (the stated starting value).
    const reps = s.hitsPerAction && /with each hit dealing/i.test(r.sentence) ? s.hitsPerAction : 1;
    const hits = r.hits.map((h) => ({ ...h, mult: h.mult * (h.stat === "HP" ? hp : 1), count: h.count * reps, ...(h.per && { per: { ...h.per, each: h.per.each * reps } }) }));
    const spends = /Consumes all "([^"]+?)[.,]?"/i.exec(a.effect)?.[1];
    const rs = s.resource;
    const when: SummonSkill["when"] = r.kindHint === "counter" && !memo ? "counter"
      : s.acts === "owner-ability" ? "owner-ability"
      // SUMMONS_ASSUMED.skillChoice: the skill the page names for the extra turn, else the one that uses the resource up.
      : memo && rs?.need && (rs.extraSkill ? rs.extraSkill === a.name : spends === rs.name) ? "extra" : "turn";
    const skill = s.skills.find((k) => k.name === a.name && k.when === when);
    if (skill) { skill.hits = settleRiders([...skill.hits, ...hits]); skill.text = `${skill.text} ${r.sentence}`; }
    else s.skills.push({ name: a.name, text: r.sentence, hits: settleRiders(hits), when, ...(memo && spends && { spends }), ...(when === "counter" && { counter: r.counter ?? counterRuleOf(r.sentence, a.effect) }) });
    out.moves.push({ kind: memo ? "memo" : "summon", name: a.name, hits, text: r.sentence, by: s.name });
    used.add(r.sentence);
  };
  const used = new Set<string>();
  const skipped = new Map<string, string>();
  // The row each Follow-Up ATK and Counter was read from (two rows may share a name).
  const rowOf = new Map<Move, number>();
  for (const [rowAt, a] of group.list.entries()) {
    const types = a.types.join(" ");
    // Rows that only work with the "Summon" Bond aren't part of the kit without it.
    if (/^Summon\b/i.test(types) || /^Takes effect only when the "Summon" Bond is active/i.test(a.effect.trim())) {
      for (const sen of sentences(a.effect)) if (DEALS.test(sen) || SHARE.test(sen)) skipped.set(sen, whyUnread(sen, "Summon"));
      continue;
    }
    const memoSkill = /Memosprite Skill/i.test(types);
    const memoRow = /Memosprite/i.test(types);
    // Sentences of an ordinary row that are a summon's own action ("When taking action, Numby launches…").
    const theirs = memoRow ? new Map<string, SummonMoves>() : (summonRows(a.effect, a.name, summons) as Map<string, SummonMoves>);
    // "Deals DMG … equal to 20%/25%/35% of the tally of healing done by X and its memosprite …, and clears 50% of this tally".
    if (memoSkill && memosprite) for (const sen of sentences(a.effect)) {
      const t = new RegExp(String.raw`equal to ${NUM} of the tally of healing[^.]*?clears (\d[\d.]*)% of this tally`, "i").exec(sen);
      if (!t) continue;
      const when: SummonSkill["when"] = memosprite.acts === "owner-ability" ? "owner-ability" : "turn";
      memosprite.skills.push({ name: a.name, text: sen, hits: [], when, tally: { share: starPct(t[1], stars), clear: Number(t[2]) / 100 } });
      out.moves.push({ kind: "memo", name: a.name, hits: [], text: sen, by: memosprite.name });
      used.add(sen);
    }
    const rowKind: MoveKind = memoSkill ? "memo" : /Memosprite|Summon/i.test(types) ? "summon" : /Ultimate/i.test(types) ? "ultimate" : /Skill/i.test(types) ? "skill" : /Basic ATK/i.test(types) ? "basic" : "extra";
    // "Deals … up to 700% of X's ATK" is the whole move: its parts further down aren't added again.
    const upTo = /up to \d[\d,.%/]* of [^.]*?(?:ATK|Max HP|DEF)/i.test(a.effect);
    let rowHits: Hit[] = [];
    const rowSentences: string[] = [];
    let averaged = false;
    // The Follow-Up ATK or Counter this row last described: "Finally, deals…" / "Starting from the 4th hit…" continue it.
    let last: Move | undefined;
    const seenLabels = new Set<string>();
    // A row that opens with "When entering combat…" happens once, at the start of the fight.
    const entry = /^(?:When entering combat|At the start of (?:the )?(?:battle|combat)|At the start of (?:a|each|every) wave|When (?:the )?(?:battle|combat) (?:starts|begins))/i.test(a.effect.trim()) && rowKind === "extra";
    for (const r0 of readHits(a.effect, stars, res)) {
      // A sentence whose damage has a trigger, a state or a price of its own that this reader cannot keep (a Zone's
      // Additional DMG, an instance paid for with stacks or points, a Follow-Up ATK launched by an ally's Ultimate or
      // by an attack on a marked enemy, its enhanced version, a hit for a target that already has a mark, a Zone's
      // DoT): no move, and no part of one, whatever else the page says or leaves out. fight/damageAbilities.ts plays
      // each with its own trigger where the page gives everything that needs, and says why not otherwise. Until the
      // second review the reader put such a hit in the Ultimate, and until the third it still made a general Follow-Up
      // ATK, an extra hit of the turn move or the kit's DoT of the others when the handler's other sentences were
      // missing: a page without them dealt the damage on a schedule of the simulator's own.
      if (conditionalHit(r0.sentence)) continue;
      // A Memosprite Skill is the memosprite's move, and a summon's own action is the summon's.
      // A move the character uses themselves stays theirs even where its text says the summon deals the damage
      // ("Use during action. … Numby deals Fire DMG … to this target": Topaz's Skill, on Topaz's turn). Only what the
      // summon does on its own occasion is the summon's: its action, its Follow-Up ATK, its Counter.
      const ownMove = rowKind === "skill" || rowKind === "basic" || rowKind === "ultimate";
      const their = theirs.get(r0.sentence);
      const actor = memoSkill ? memosprite : memoRow ? undefined
        : their && (!ownMove || r0.kindHint === "counter" || r0.kindHint === "followUp" || /tak(?:es|ing) action/i.test(r0.sentence)) ? their : undefined;
      if (actor) { give(actor, a, r0, memoSkill); continue; }
      // Any other row typed "Memosprite …" (a Talent): the page does not say when the fight would use it. It stays
      // the memosprite's, unplayed, and nothing else deals it.
      if (memoRow && !memoSkill && memosprite) {
        // 'When "Newbud" reaches its maximum limit, Netherwing uses "Wings Sweep the Ruins"': the page ties the row to
        // a count the fight does not keep.
        const cue = new RegExp(String.raw`When "([^"]+)" reaches its maximum limit,[^.]*?uses "${a.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).exec(all);
        memosprite.unplayed.push({ name: a.name, text: r0.sentence, why: cue ? `${memosprite.name} uses it when "${cue[1]}" reaches its limit, a count the fight does not keep` : "a Memosprite Talent the page gives no occasion for" });
        out.moves.push({ kind: "summon", name: a.name, hits: r0.hits, text: r0.sentence });
        continue;
      }
      // The character's own hits keep the stage 1 averages for a counted resource (Hit.per is a summon's).
      const r = { ...r0, hits: r0.hits.map((h) => { if (!h.per) return h; const plain = { ...h }; delete plain.per; return plain; }) };
      // …unless the sentence has its own trigger (a Follow-Up ATK "when taking action", a Counter "after an ally is attacked").
      if (entry && !/Follow-?[Uu]p|Counter|When taking action|^After |Each time|Whenever|[Ee]very time/.test(r.sentence)) {
        // A DoT inside it ticks for its duration (once per stated turn); listed twice (the attack and the per-turn text), counted once.
        if (out.moves.some((x) => x.kind === "entry" && x.name === a.name)) { used.add(r.sentence); continue; }
        out.moves.push({ kind: "entry", name: a.name, hits: r.hits.map((h) => ({ ...h, count: h.count * (r.kindHint === "dot" ? (Number(/lasting for (\d+) turn/i.exec(a.effect)?.[1] ?? 0) || MOVES_ASSUMED.dotTurns) : 1) })), text: r.sentence });
        continue;
      }
      // "When dealing 1 hit of Enhanced Basic ATK DMG, deals Additional DMG…" rides on the Basic ATK, whichever row says it.
      const perHit = /^When dealing 1 hit of (?:Enhanced )?Basic ATK DMG, deals/i.test(r.sentence);
      if (perHit) { out.moves.push({ kind: "extra", name: a.name, hits: r.hits, text: r.sentence, perHit: true }); continue; }
      const kind: MoveKind = rowKind === "memo" ? "memo" : r.kindHint && r.kindHint !== "extra" ? r.kindHint : rowKind === "extra" ? (r.kindHint ?? "extra") : rowKind;
      if (kind === "dot") { const h = r.hits[0]; const cur = out.dot; const mult = hitsTotal(r.hits.filter((x) => x.target !== "adjacent" && x.target !== "others")) || h.mult; if (!cur || mult > cur.mult) out.dot = { mult, turns: r.turns ?? MOVES_ASSUMED.dotTurns }; out.moves.push({ kind, name: a.name, hits: r.hits, text: r.sentence, turns: r.turns }); continue; }
      if (kind === "followUp" || kind === "counter" || kind === "summon") { const mv: Move = { kind, name: a.name, hits: settleRiders(r.hits), text: r.sentence, every: r.every, cap: r.cap, ownTurn: r.ownTurn, ownEvery: r.ownEvery, ...(kind === "counter" && { counter: r.counter ?? counterRuleOf(r.sentence, a.effect) }) }; out.moves.push(mv); rowOf.set(mv, rowAt); if (kind !== "summon") last = mv; continue; }
      if (last && /^(?:Finally|Then|Afterwards?|(?:Starting )?[Ff]rom the \d+\w* hit)\b/i.test(r.sentence)) { last.hits = settleRiders([...last.hits, ...r.hits]); last.more = [...(last.more ?? []), r.sentence]; used.add(r.sentence); continue; }
      // Alternatives of one move ("Intuit: Slash" / "Intuit: Cull" with the same numbers) count once.
      const label = JSON.stringify(r.hits.map((h) => [h.raw, h.target, h.count]));
      if (/^[“"][^"”]+[”"]:/.test(r.sentence) && seenLabels.has(label)) { used.add(r.sentence); continue; }
      seenLabels.add(label);
      if (upTo && rowHits.length && !/up to/i.test(r.sentence)) { used.add(r.sentence); continue; }
      // "each hit of the Ultimate additionally deals…": part of the Ultimate, not of every attack.
      if (kind === "extra") { out.moves.push({ kind, name: a.name, hits: r.hits, text: r.sentence, ultOnly: /\b(?:of|during) the Ultimate\b/i.test(r.sentence) }); continue; }
      rowHits = [...rowHits, ...r.hits];
      rowSentences.push(r.sentence);
      averaged ||= !!r.averaged;
    }
    rowHits = settleRiders(rowHits);
    // "Its attacks also deal X% to adjacent targets" can't stand alone: it rides on the turn move (in an Ultimate's
    // row it belongs to the state that Ultimate starts). The same holds for a row that only reaches the targets
    // other than the main one ("each hit of the Ultimate … to all enemy targets except the primary target"): stage 1
    // read that wording as "all enemies" and played it as the whole Ultimate, main target included.
    if (rowHits.length && rowHits.every((h) => h.target === "adjacent" || h.target === "others")) out.moves.push({ kind: "extra", name: a.name, hits: rowHits, text: rowSentences[0], ultOnly: rowKind === "ultimate" });
    else if (rowHits.length) { out.moves.push({ kind: rowKind, name: a.name, hits: rowHits, text: a.name, averaged }); for (const x of rowSentences) used.add(x); }
    // Both wordings the pages use: "X acts at 160% SPD" and "X takes action at 160% SPD". The second was not read
    // until stage 2 (Trailblazer (Elation), The Dahlia and Mydei Off-Field acted at 100% SPD).
    const spd = new RegExp(`(?:acts|takes action) at ${NUM} SPD`, "i").exec(a.effect);
    if (spd) out.spdMult = Math.max(out.spdMult ?? 0, starPct(spd[1], stars));
    for (const sen of sentences(a.effect)) {
      // The Energy the page states for the Skill or the Basic ATK: each sentence by itself (moveEnergyOf).
      const gain = moveEnergyOf(sen, types);
      if (gain) (out.energyStated ??= {})[gain.move] ??= gain.amount;
      // "…deals 1 additional instance of True DMG equal to 24% of the original DMG": a share of the hits it follows.
      const sh = SHARE.exec(sen);
      if (sh && !/\bHeight\b/.test(sen)) {
        const pct = starPct(sh[1], stars);
        // "each stack … up to 3 stack(s)": the average between one stack and the most.
        const max = /stack/i.test(sen) ? Number(/up to (?:a max(?:imum)? of )?(\d+) stack/i.exec(a.effect)?.[1] ?? 1) : 1;
        const stacks = (1 + max) / 2;
        const cur = out.share ?? { squad: 0, self: 0, note: "" };
        if (/Joint ATK/i.test(sen)) {
          // After the character's own Joint ATK: as often as their base "Combo Rate".
          const cr = new RegExp(String.raw`base "Combo Rate" of ${NUM}|${NUM} base "Combo Rate`, "i").exec(all);
          const rate = cr ? starPct(cr[1] ?? cr[2], stars) : MOVES_ASSUMED.chanceShare;
          cur.self += pct * stacks * rate;
          cur.note = `True DMG after a Joint ATK: ${Math.round(pct * 100)}% of the hit per stack (${stacks} of ${max} on average) at ${Math.round(rate * 100)}% Combo Rate`;
        } else {
          cur.squad += pct * stacks * MOVES_ASSUMED.shareUptime;
          cur.note = `True DMG on the squad's hits: ${Math.round(pct * 100)}% of the hit${max > 1 ? ` per stack (${stacks} of ${max} on average)` : ""}, up ${Math.round(MOVES_ASSUMED.shareUptime * 100)}% of the fight`;
        }
        out.share = cur; used.add(sen);
      }
      // "If the target is Weakness Broken while the Enhanced Basic ATK is being used, deals Break DMG equal to 170% of Physical Break DMG".
      const bk = BROKEN.exec(sen);
      if (bk) { out.brokenHit = starPct(bk[1], stars) * (/Enhanced/i.test(sen) ? MOVES_ASSUMED.enhancedShare : 1); used.add(sen); }
      // An amount the reader makes no hit of (a state it does not keep, the enemy's own HP) is listed with that reason,
      // unless another amount of the same sentence is played (the record then says so clause by clause).
      const no = unplayableHit(sen);
      if (no) skipped.set(sen, no);
      else if (DEALS.test(sen) || SHARE.test(sen) || BROKEN.test(sen)) skipped.set(sen, whyUnread(sen, types));
    }
  }
  // A move listed twice (normal and enhanced) is the first row, scaled toward the average of the versions.
  const pick = (kind: MoveKind): Hit[] | undefined => {
    const rows = out.moves.filter((x) => x.kind === kind && !x.averaged);
    if (!rows.length) return undefined;
    const totals = rows.map((r) => hitsTotal(r.hits, 3));
    const base = totals[0] || 1;
    const best = Math.max(...totals);
    const k = rows.length > 1 ? (base * (1 - MOVES_ASSUMED.enhancedShare) + best * MOVES_ASSUMED.enhancedShare) / base : 1;
    return [...rows[0].hits.map((h) => ({ ...h, mult: h.mult * k })), ...out.moves.filter((x) => x.kind === kind && x.averaged).flatMap((x) => x.hits)];
  };
  const basic = pick("basic");
  // A per-hit extra lands as often as the Basic ATK's first hit does.
  for (const x of out.moves) if (x.perHit && basic?.[0]) x.hits = x.hits.map((h) => ({ ...h, count: h.count * basic[0].count }));
  const turn = pick("skill") ?? basic;
  const extras = out.moves.filter((x) => x.kind === "extra" && !x.ultOnly).flatMap((x) => x.hits);
  if (summons.length) out.summons = summons;
  // A memosprite's skill is not part of this move, and the character does not act at the memosprite's SPD: the
  // memosprite is an actor of its own (fight/summons.ts). A character whose page lists no move of their own beside
  // it is like any other whose main attack is not on the page.
  if (turn) { out.turn = [...turn, ...extras]; out.from.turn = true; out.turnKind = turn === basic ? "basic" : "skill"; }
  else if (extras.length) out.extras = extras;
  // The Energy of the turn move: the gain the page states for that move. A gain stated for the other move is not the
  // turn's (the record says so). A page that gives no amounts for a turn move has not said which move the turn is: the
  // gain it states is the turn's, the Skill's first (ASSUMED, as in stage 1: every such page of the snapshot states the
  // Skill's alone).
  const stated = out.energyStated;
  const named = out.turnKind ?? (stated?.skill !== undefined ? "skill" : "basic");
  if (stated?.[named] !== undefined) { out.energy = stated[named]; out.energyMove = named; }
  const ult = pick("ultimate");
  if (ult) { out.ult = ult; out.from.ult = true; }
  // Follow-Up ATKs and Counters: one ability per row of the page that lists one, each with its own trigger, count and
  // limit (MOVES_ASSUMED.versions). Until the second review of stage 2's damage clauses only the strongest Follow-Up
  // ATK and the first Counter of a whole page were played, so a second row's ability was dropped with its trigger.
  const perRow = (list: Move[]) => { const by = new Map<number, Move[]>(); for (const m of list) by.set(rowOf.get(m)!, [...(by.get(rowOf.get(m)!) ?? []), m]); return [...by.values()]; };
  const strength = (m: Move) => hitsTotal(m.hits, 3) / (m.every ?? 1);
  const fus = out.moves.filter((x) => x.kind === "followUp");
  // The strongest version of each row; "when taking action" ones fire on the character's own turn.
  const fuRows = perRow(fus).map((row) => row.reduce((a, b) => (strength(b) > strength(a) ? b : a), row[0]));
  if (fus.length) out.from.followUp = true;
  // Every entering-combat row keeps its name and its own hits: stage 1 put them in one list, so two abilities of a
  // page dealt through one effect and one attack.
  const entryRows = out.moves.filter((x) => x.kind === "entry");
  const entries = entryRows.flatMap((x) => x.hits);
  if (entries.length) out.entry = entries;
  if (entryRows.length > 1) out.entryRows = entryRows.map((x) => ({ name: x.name, hits: x.hits }));
  // The first Counter of each row; the first row's is the ability "counter", as before.
  const counterRows = perRow(out.moves.filter((x) => x.kind === "counter")).map((row) => row[0]);
  const ruleOf = (m: Move) => counterRuleAt(m.counter ?? counterRuleOf(m.text), place);
  if (counterRows.length) { out.counter = counterRows[0].hits; out.counterRule = ruleOf(counterRows[0]); }
  if (counterRows.length > 1) out.counters = counterRows.slice(1).map((m) => ({ name: m.name, hits: m.hits, rule: ruleOf(m) }));
  // The reader's own Follow-Up ATKs: a sentence a typed handler plays with its page's trigger, or refuses with the
  // reason, never became a move (conditionalHit, above), so every row here is the reader's. The strongest is
  // `followUp`, as the strongest of the page was. Beside a typed handler's Follow-Up ATK each still is an ability of
  // its own, under an id of its own (fight/abilities.ts gives every Follow-Up ATK of a kit a different one).
  if (fuRows.length) {
    const best = fuRows.reduce((a, b) => (strength(b) > strength(a) ? b : a), fuRows[0]);
    const move = (m: Move): FollowUpMove => ({ hits: m.hits, every: m.every ?? MOVES_ASSUMED.followUpEvery, ownTurn: !!m.ownTurn, cap: m.cap, ownEvery: m.ownEvery });
    out.followUp = move(best);
    if (fuRows.length > 1) out.followUps = fuRows.filter((m) => m !== best).map((m) => ({ name: m.name, ...move(m) }));
  }
  // Damage sentences nothing above plays, with the reason.
  for (const m of out.moves) {
    const played = m.kind === "skill" || m.kind === "basic" || m.kind === "ultimate" || !!m.by || (m.kind === "extra" && !m.ultOnly) || m.kind === "entry" || m.kind === "dot" || fuRows.includes(m) || counterRows.includes(m);
    if (played) { used.add(m.text); continue; }
    if (!skipped.has(m.text)) continue;
    skipped.set(m.text, m.ultOnly ? "belongs to the Ultimate's hits or state; how often it applies is not stated"
      : m.kind === "followUp" ? "another version of this row's Follow-Up ATK: the strongest one of a row is played"
      : m.kind === "counter" ? "another version of this row's Counter: the first one of a row is played"
      : summons.flatMap((x) => x.unplayed).find((u) => u.text === m.text)?.why ?? whyUnread(m.text, "Memosprite"));
  }
  for (const [text, why] of skipped) if (!used.has(text)) out.unread.push({ text, why });
  // Clauses with a typed handler (fight/damageAbilities.ts): read last, from the whole position, so that each can see
  // what the reader made of its row. An Ultimate is cast where the position's card lists an Energy cost.
  const damage = readDamagePage(group.list, stars, out, energyCostOf(abilityCard(info, place, cost)?.energy) !== undefined);
  if (damage) out.damage = damage;
  // "Follow-Up ATK regenerates N Energy": every Follow-Up ATK the page's amounts launch gives it, the reader's own
  // rows as much as a typed handler's. Until the fourth review of stage 2's damage clauses only the typed ones did.
  const gain = damage?.followUpEnergy;
  if (gain !== undefined) {
    if (out.followUp) out.followUp = { ...out.followUp, energy: gain };
    if (out.followUps) out.followUps = out.followUps.map((x) => ({ ...x, energy: gain }));
  }
  return out;
}

/** True when the wiki page gives this character damage numbers for the position. */
export const hasNumbers = (m: MoveSet) => m.from.turn || m.from.ult || m.from.followUp || !!m.counter || !!m.dot || !!m.entry || !!m.extras || !!m.brokenHit || !!m.share?.self || summonNumbers(m);
/** True when the page lists hits for a summon of the kit that is fielded: part of the kit's size, dealt by the summon. */
export const summonNumbers = (m: MoveSet) => !!m.summons?.some((s) => s.arrives !== "state" && s.skills.some((k) => k.hits.length > 0));
/** True when anything on the page changes damage in a fight (a squad-wide share counts too). */
export const usesNumbers = (m: MoveSet) => hasNumbers(m) || !!m.share?.squad;

/** Hits in words ("240% to one enemy · 120% to adjacent enemies · 640% over 7 hits to one enemy"). */
export function describeHits(hits: Hit[] | undefined): string {
  return (hits ?? []).map((h) => {
    const amount = `${Math.round(h.raw * 100)}%${h.brk ? ` + ${h.brk} × Break Effect` : ""}${h.stat !== "ATK" ? ` ${h.stat === "HP" ? "Max HP" : "DEF"}` : ""}${h.plus ? ` + ${Math.round(h.plus.raw * 100)}% of the HP-loss tally` : ""}`;
    // A listed total shared over the hits is said as such; a per-hit amount keeps "N × amount".
    const lead = h.total && h.count > 1 ? `${amount} over ${h.count} hits${h.from ? ` (from hit ${h.from})` : ""}` : `${h.count > 1 && !h.per ? `${h.count} × ` : ""}${amount}`;
    // A hit counted from a resource the fight keeps: "10% Max HP to one enemy per 4 "Memoria" held".
    const per = h.per ? ` per ${h.per.every > 1 ? `${h.per.every} ` : ""}"${h.per.resource}" ${h.per.mode === "held" ? "held" : "used up"}${h.per.each > 1 ? ` (${h.per.each} hits each)` : ""}` : "";
    return `${lead} to ${TARGET_WORDS[h.target]}${h.ifMark ? ` that already has the "${h.ifMark}"` : ""}${per}${h.splash ? ` (and ${Math.round(h.splash * 100)}% of it to the enemies beside the one hit)` : ""}`;
  }).join(" · ");
}

/** A Counter's rule in words ("after 5 attacks on this character, at the attacker"). */
export function describeCounter(rule: CounterRule | undefined): string {
  const r = rule ?? { every: 1, victim: "ally", victimFrom: "ASSUMED", fallback: "none" };
  const who = r.victim === "self" ? "this character" : r.victimFrom === "off-field" ? "any ally (ASSUMED for an Off-Field owner: the page counts attacks on this character)" : "an ally";
  return `${r.every > 1 ? `after ${r.every} attacks on ${who}` : `after each attack on ${who}`}, at the attacker${r.fallback === "random" ? " (a random enemy when there is none)" : ""}`;
}
