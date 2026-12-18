/** One audit per star. Position, cost group and sentence occurrence belong to the
 * identity. Changing a multiplier or a translation does not rename its slot.
 * Parser recognition alone never licenses a "played" claim. */
import { groupFor } from "./abilities";
import { ELATION_KITS } from "./elation";
import { kitEffect, type KitLine } from "./kits";
import { COUNTER_FALLBACK, counterRuleAt, hasNumbers, moveSet, readHits, type MoveSet } from "./moves";
import { fieldOf, type CwAbility } from "./parse";
import { effectCoverage, type EffectCoverage } from "./run";
import { RULE_INFO } from "./rules";
import { WIKI } from "../wiki/fandom";
import type { CwPack } from "./sim";
import { unusedBases } from "./stats";
import { GENERIC_ENERGY } from "./fight/energy";

export type Play = "played" | "partial" | "not-played" | "description";
export type Position = "on" | "off";
export const LABEL: Record<Play, string> = { played: "Played", partial: "Partly played", "not-played": "NOT PLAYED", description: "Description" };
export const COUNT_RULE = "Count each sentence once per available position and cost variant at the selected star. Mixed effects count once as partly played. Conditions that change play count even without an amount. Descriptions and missing pages are separate.";
export type Source = { provenance: "VERIFIED" | "ASSUMED" | "MISSING"; source: string };
type Execution = { status: "played"; claimId: string } | { status: Exclude<Play, "played">; claimId?: string };
export type Component = Source & Execution & {
  id: string; owner: string; kind: string; clause: string; reason: string;
  condition: string | null; target: string | null; amount: string | null; timing: string | null;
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

type Context = Pick<View, "owner" | "place" | "cost" | "stars"> & {
  row: CwAbility; line?: KitLine; moves: MoveSet; text: string; clause: string;
};
type Assessment = Execution & { reason: string };
const absent = (reason: string): Assessment => ({ status: "not-played", reason });
const partial = (reason: string, claimId?: string): Assessment => ({ status: "partial", reason, claimId });

// Keep narrow witnesses next to their recognition criteria. A match must also
// survive move selection. e.g. a Skill can displace a Basic ATK from the turn.
function assess(c: Context): Assessment {
  const { clause, text, row, stars, moves, owner, line, place } = c;
  const types = row.types.join(" ");
  if (/^Summon\b/i.test(types) || /"Summon" Bond/.test(text)) return absent("The conditional Summon Bond row has no verified execution path.");
  if (/\bHeight\b/.test(clause)) return absent("Height is not tracked.");
  if (/Skill Points?\b/i.test(clause)) return absent("Fights have no Skill Point balance.");
  if (/\bDEF\b/.test(clause) && /reduc|ignore|decreas/i.test(clause)) return absent("Enemy DEF reduction is not simulated.");
  if (/Elation DMG|Punchline|Certified Banger|\bAha\b|\bElation\b/i.test(clause) || /Elation Skill/.test(types)) {
    const kit = ELATION_KITS[owner];
    if (!kit) return absent("No Elation handler for this character and effect.");
    // Match both the triggering action and the selected value. In particular
    // ultPunch exists on the kit table but ultimate() never awards it.
    const points = clause.match(/(\d+(?:\/\d+)*) Punchline/i)?.[1].split("/")[stars - 1];
    if (points && /Basic ATK/i.test(text) && Number(points) === kit.punchOnAction?.[stars - 1])
      return partial("The listed Punchline gain runs after the turn move, even when the attack type is unspecified.", "punch-action");
    if (points && /Ultimate/i.test(types) && /extra turn/i.test(clause) && Number(points) === kit.ultAhaTurn?.[stars - 1])
      return partial("The fixed Punchline turn runs on Ultimate. Casting time depends on ASSUMED Energy gains.", "aha-extra");
    if (points && /Ultimate/i.test(types) && Number(points) === kit.punchOnce?.[stars - 1])
      return partial("The first Ultimate gives Punchline once. The field condition is not checked.", "punch-once");
    if (/ally squad uses an attack/i.test(text) && (/Punchline/.test(clause) && kit.punchPerAllyAttack || /Certified Banger/.test(clause) && kit.bangerPerAllyAttack))
      return partial("Only qualifying ally attack notifications grant the resource.", "elation-ally");
    if (kit.bangerOnAction && /Basic ATK/i.test(types) && clause.includes("Gains " + kit.bangerOnAction + " points of \"Certified Banger"))
      return partial("Granted on the owner's turn move with a cap. Other grant conditions remain separate.", "banger-action");
    if (kit.bangerHit && /Certified Banger/.test(text) && /Elation DMG/.test(clause) && /Basic ATK/i.test(types))
      return partial("Only the weakest enemy receives the extra hit.", "banger-hit");
    if (/Elation Skill/.test(types) && kit.canElationSkill) {
      const pct = clause.match(/Elation DMG equal to ([\d./%]+)%/i)?.[1].split("/")[stars - 1];
      if (pct && /to all enem/i.test(clause) && Number.parseFloat(pct) === kit.aoe?.[stars - 1])
        return partial("Aha Instant uses the listed multiplier, but divides an estimated area total among living enemies.", "elation-area");
      if (pct && /random enemy/i.test(clause) && Number.parseFloat(pct) === kit.hit?.[stars - 1] && kit.hits)
        return partial("The Instant uses the listed hit multiplier but selects the weakest enemy.", "elation-single");
    }
    return absent("Participation alone does not establish this Elation effect.");
  }
  const skipped = moves.unread.find(u => u.text === text);
  if (skipped) return absent(/played by the Elation engine/i.test(skipped.why) ? "No demonstrated Elation handler for this clause." : skipped.why);
  if (/^Use (?:at|during|when)\b/i.test(text)) return { status: "description", reason: "Usage note for the following ability." };
  if (moves.energy !== undefined && text.includes("regenerates " + moves.energy + " Energy"))
    return partial("The listed gain applies per turn, without checking the actual move type.", "energy-action");
  if (moves.spdMult && /acts at [\d%./]+ SPD/i.test(clause))
    return partial("The turn interval uses this speed with the ASSUMED base SPD.", "turn-speed");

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
  // The Counter that is played is the first one on the page (moves.ts). The claim belongs to that row: the sentence
  // the Counter was read from, the sentences whose hits continue it ("Starting from the 4th hit…", "Finally…") and
  // the one that says what it does with no attacker left, when that is played. A "From the Nth hit" rider of another
  // move (a Basic ATK's) is part of that move, and a sentence that only mentions Counters is not the Counter.
  const counter = moves.counter && moves.moves.find(m => m.kind === "counter");
  if (counter && counter.name === row.name && (text === counter.text || counter.more?.includes(text) || (moves.counterRule?.fallback === "random" && COUNTER_FALLBACK.test(text)))) {
    // The rule as this position plays it (moves.ts counterRuleAt): an Off-Field owner whose page counts attacks on
    // the character counts the squad's, and the reason says that, not what the page alone would mean.
    const rule = moves.counterRule && counterRuleAt(moves.counterRule, place);
    const victim = rule?.victim === "self" ? "its owner"
      : rule?.victimFrom === "off-field" ? "any ally (ASSUMED: the page counts attacks on its owner, whom no attack reaches Off-Field)"
      : "an ally" + (rule?.victimFrom === "ASSUMED" ? " (ASSUMED victim)" : "");
    // The count, the victim, the attacker as the target and the hit order are played and tested (cw-fight-abilities).
    // It stays partial: the listed amount is used as the total of the hits (ASSUMED, total versus per hit is unknown),
    // and the reset of the count, an area attack's count and a defeated attacker follow ASSUMED policies.
    return partial("The Counter answers attack " + (rule?.every ?? 1) + " on " + victim
      + " at the attacker, hit by hit. ASSUMED: the listed amount is the total over the hits; the count's reset, area attacks and a defeated attacker.", "counter");
  }
  // A summon's own damage (fight/summons.ts): a Memosprite Skill, or an action the page gives the summon. Since
  // stage 2 the summon deals it as one actor; its owner deals none of it and no helper stands beside it (defect 2).
  const actor = moves.summons?.find(s => s.arrives !== "state" && s.skills.some(k => k.name === row.name && k.text.includes(text)));
  const skill = actor?.skills.find(k => k.name === row.name && k.text.includes(text));
  if (actor && skill?.tally)
    return partial("Dealt by " + actor.name + " itself from the fight's own healing: the listed share of the tally to every enemy, then the listed share is cleared. ASSUMED: the tally is the healing its owner and it give, as applied, without overheal.", "summon-tally");
  if (actor && skill)
    return partial("Dealt by " + actor.name + " itself, one actor with its own turns; its owner deals none of it. The stated Max HP share, SPD, resource and extra turn are played."
      + (actor.gated ? " ASSUMED: it may act on half of its turns (the state it needs is not kept)." : "") + " ASSUMED: the main target is the weakest enemy.", actor.kind === "memosprite" ? "memo" : "summon-action");
  if (hits.length && moves.moves.some(m => m.name === row.name && m.hits.some(h => hits.some(r => r.raw === h.raw)))) {
    if (moves.followUp && /Follow-Up ATK/i.test(text)) return partial("Only the selected follow-up runs, with an estimated trigger unless explicitly specified.", "follow-up");
    return partial("Damage is compiled, but the condition, timing or target has no complete behavioral check.", "compiled-damage");
  }
  if (line?.status === "modelled" && line.effect && !/^self /.test(line.effect)) {
    if (/summon/i.test(clause) && /summons /i.test(line.effect)) {
      const s = moves.summons?.find(x => x.arrives !== "state" && x.ability === row.name && x.sentence === text);
      if (s?.skills.length) return partial("Fielded once, as an actor of its own that arrives as the page says and deals what the page lists for it.", "summon");
      if (s?.unplayed.length) return partial("Fielded once and counted as a summon. It deals nothing: the damage the page lists for it is not played, and no ASSUMED share stands in.", "summon-idle");
      return partial("A named helper uses an ASSUMED damage share and speed.", "helper");
    }
    if (/DMG|ATK|SPD|Shield|heal|Energy|DoT|Toughness|HP|action|Counter|Follow-Up/i.test(clause) && (text === clause ||
        /Energy/.test(clause) && /Energy/.test(line.effect) ||
        /DMG|ATK/.test(clause) && /DMG|ATK|vulnerability/.test(line.effect) ||
        /HP|heal/i.test(clause) && /HP|heal/i.test(line.effect)))
      return partial("ASSUMED kit approximation · " + line.effect, "kit-approximation");
  }
  if (moves.share && /True DMG.*original DMG/i.test(clause)) return partial(moves.share.note, "true-share");
  if (!/\d|\b(if|while|when|after|before|upon|during|each|every|gain\w*|increase\w*|decrease\w*|deal\w*|summon\w*|attack\w*|use\w*|grant\w*|remove\w*|trigger\w*|restore\w*|consume\w*|dispels?|cannot|will|becomes?)\b/i.test(clause))
    return { status: "description", reason: "No independent effect identified." };
  return absent("No demonstrated implementation of this clause. Strength alone is insufficient evidence.");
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

function viewOf(pack: CwPack, owner: string, place: Position, cost: number, stars: number): View {
  const info = pack.info![owner];
  const group = groupFor(info, place, cost);
  const kit = kitEffect(info, owner, stars, place, cost);
  const moves = moveSet(info, stars, place, cost);
  const id = key(owner, place, cost, stars);
  const sentences: Sentence[] = [];
  const occurrences = new Map<string, number>();
  for (const row of group?.list ?? []) {
    const occurrence = (occurrences.get(row.name) ?? 0) + 1;
    occurrences.set(row.name, occurrence);
    const fixture = "fixtureSource" in row ? String(row.fixtureSource) : undefined;
    const source: Source = { source: fixture ?? pack.source, provenance: !fixture && pack.source === WIKI.name ? "VERIFIED" : "ASSUMED" };
    // Keep quoted full stops and decimals intact. Split distinct component
    // effects only at action boundaries, never at a list of recipients.
    const parts = row.effect.split(/(?<=[.!])\s+|(?<=[.!]["”])\s+(?=[A-Z"“])|\n/).map(s => s.trim()).filter(Boolean);
    parts.forEach((text, i) => {
      const sid = id + "/" + key(row.name, occurrence, i + 1);
      const line = kit.lines.find(l => l.ability === row.name && l.text === text);
      const clauses = text.split(/;\s+|,? (?:and |then )(?=(?:additionally |immediately )?(?:gain|grant|use|deal|increase|increasing|DoT received|reduce|restore|consume|dispel|clear|summon|(?:\w+ )?DMG equal|\d+ Punchline))/i);
      const effects = clauses.map((clause, j) => component({ owner, place, cost, stars, row, text, clause, moves, line }, sid + "/" + (j + 1), source));
      sentences.push({ id: sid, owner, place, cost, stars, ability: row.name, text, effects, status: sentenceStatus(effects) });
    });
  }
  const typical = hasNumbers(moves) ? undefined : owner === "Acheron"
    ? "Typical kit. The Currency Wars page modifies her normal kit without giving its damage amounts."
    : "Typical kit for missing ordinary damage amounts.";
  // `memoHits`: the character's own moves carry a memosprite's hits. With a summon beside them that was defect 2
  // (`inventory.memoAndHelper`); since stage 2 a memosprite's skill belongs to the memosprite, so it is false.
  return { id, owner, place, cost, stars, sentences, typical, summons: kit.summons.map(s => s.name), memoHits: moves.moves.some(m => m.kind === "memo" && !m.by) && !!moves.turn };
}

export function coverageOf(pack: CwPack, stars = 1) {
  const characters: CharacterCoverage[] = [...pack.characters].sort((a,b) => a.cost - b.cost || compare(a.name,b.name)).map(({ name: owner, cost }) => {
    const info = pack.info?.[owner];
    if (!info) return { owner, cost, views: [], missing: "MISSING · no character data in this pack." };
    const field = fieldOf(info);
    const places: Position[] = field === "both" ? ["on", "off"] : [field ?? "on"];
    const variants = info.abilities?.flatMap(g => {
      const n = /^(\d+)-Cost/i.exec(g.group);
      return n ? [Number(n[1])] : [];
    }) ?? [];
    const costs = [...new Set(variants.length ? variants : [cost])].sort((a,b) => a - b);
    const views = places.flatMap(place => costs.map(n => viewOf(pack, owner, place, n, stars)));
    return { owner, cost, views, missing: views.every(v => !v.sentences.length) ? "MISSING · no ability rows." : undefined };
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
  const stats = characters.flatMap(({ owner, cost }) => unusedBases(pack, owner, stars).map(base => ({
    id: key(owner, cost, stars, "base", base.key), owner, cost, stars, ...base,
  })));
  return { stars, characters, sentences, counts: countSentences(sentences), investments, stats, energy: GENERIC_ENERGY,
    inventory: {
      memoAndHelper: views.filter(v => v.memoHits && v.summons.length).map(v => v.id),
      others: sentences.filter(s => /other (?:enemy )?(?:targets?|enem\w*)|except (?:the )?(?:primary|main) target/i.test(s.text)).map(s => s.id),
    },
  };
}
export type CoverageRecord = ReturnType<typeof coverageOf>;
