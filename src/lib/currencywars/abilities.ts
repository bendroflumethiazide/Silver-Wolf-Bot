/**
 * The character card's ability box (as in the game): ability name, category labels and summary.
 *
 * Labels come from the wiki's Currency Wars ability table for the position the character is in
 * ("On Field" / "Off Field" groups; one group when the character has a single kit): each ability row's
 * Type with "(Change)"/"(New)" removed, in the game's order. This matches the game's cards, e.g. Pearl
 * "Basic ATK · Ultimate · Elation Skill · Talent · Innate Trace", Sunday (On-Field) "Ultimate · Talent",
 * Silver Wolf LV.999 "Talent", Topaz & Numby (Off-Field) "Skill · Talent".
 */
import type { CwCharInfo } from "./parse";

/** The game's label order. */
export const LABEL_ORDER = ["Basic ATK", "Enhanced Basic ATK", "Skill", "Ultimate", "Elation Skill", "Follow-Up ATK", "Talent", "Innate Trace", "Memosprite Skill", "Memosprite Talent", "Summon", "Technique", "Character Empowerment", "Bond Effect"];

export const normalizeLabel = (t: string) => t.replace(/\s*\((?:Change|New)\)\s*$/i, "").replace(/^Elation$/i, "Elation Skill").trim();

/** The ability group for a position. */
export function groupFor(info: CwCharInfo | null | undefined, place: "on" | "off" | "bench", cost?: number) {
  const groups = info?.abilities ?? [];
  if (!groups.length) return null;
  const want = place === "off" ? /off/i : /on/i;
  const byCost = cost ? groups.find((g) => new RegExp(`^${cost}-Cost`, "i").test(g.group)) : undefined;
  return byCost ?? groups.find((g) => want.test(g.group) && !(place !== "off" && /off/i.test(g.group))) ?? groups[0];
}

/** Wiki typos corrected to the in-game names (checked against the game's card). */
const NAME_FIX: Record<string, string> = { "Blezzed Brushwork": "Blessed Brushwork" };

export interface AbilityCard { name: string; labels: string[]; desc: string; energy?: number }

/** The card's ability box for a character in a position. */
export function abilityCard(info: CwCharInfo | null | undefined, place: "on" | "off" | "bench", cost?: number): AbilityCard | null {
  if (!info) return null;
  const sums = info.summaries ?? [];
  const field = info.field;
  // Infobox order: ability1 = On-Field kit, ability2 = Off-Field kit (for On/Off-Field characters); cost tabs for Aeon ★ Aha.
  const costIdx = cost && sums.length > 2 ? Math.max(0, [4, 5, 7].indexOf(cost)) : -1;
  const sum = costIdx >= 0 ? sums[costIdx] : field === "both" && sums.length >= 2 ? sums[place === "off" ? 1 : 0] : sums[0];
  const group = groupFor(info, place, cost);
  const fromRows = group ? group.list.flatMap((a) => a.types.map(normalizeLabel)) : [];
  const raw = fromRows.length ? fromRows : (sum?.types ?? []).map(normalizeLabel);
  const labels = [...new Set(raw)].sort((a, b) => (LABEL_ORDER.indexOf(a) + 1 || 99) - (LABEL_ORDER.indexOf(b) + 1 || 99));
  if (!sum && !group) return null;
  const name = sum?.name ?? group?.list[0]?.name ?? "";
  return { name: NAME_FIX[name] ?? name, labels, desc: sum?.desc ?? "", energy: sum?.energy };
}

/**
 * The sentences of an ability row: the one set of boundaries for the kit reader (kits.ts), the team effects
 * (fight/teamEffects.ts) and the coverage record (coverage.ts), so that each sentence the record lists is the sentence
 * a reader made something of. The wiki's line breaks count, and a full stop inside closing quotes ends a sentence too
 * ('Gains "X." While …' is two). moves.ts and fight/summons.ts split at the same places.
 *
 * Until stage 2's second review the kit reader and the team effects did not split inside closing quotes. Two
 * sentences joined that way were read as one: a stack named in the first and an amount of damage in the second made a
 * ramp of the character's own damage that neither states, and the record, which listed them apart, found no kit line
 * for either and called an averaged squad buff in one of them NOT PLAYED.
 */
export const sentencesOf = (effect: string): string[] => effect.split(/(?<=[.!])\s+|(?<=[.!]["”])\s+(?=[A-Z"“])|\n/).map((x) => x.trim()).filter(Boolean);

const CLAUSE_SPLIT = /;\s+|,? (?:and |then )(?=(?:additionally |immediately )?(?:gain|grant|use|deal|increase|increasing|DoT received|reduce|restore|consume|dispel|clear|summon|(?:\w+ )?DMG equal|\d+ Punchline))/i;
/**
 * The component effects of one sentence, for the coverage record (coverage.ts) and for whoever must agree with it clause
 * by clause (the kit lines and the data check ask the Elation engine about the same clauses). Split at action
 * boundaries only, never at a list of recipients.
 */
export function clausesOf(text: string): string[] {
  // "…deals DMG equal to A of X's ATK and 1 instance of Additional DMG … of the Bondmate's ATK to all enemies": two
  // effects with one target. The first is the summon's own hit, the second needs the Bondmate.
  const rider = /,? and (\d+ instance(?:\(s\)|s)? of Additional DMG\b.*?of (?:the )?"?Bondmate"?['’]s (?:ATK|Max HP|DEF))( to [^.]*?)?\.$/i.exec(text);
  if (rider) return [...clausesOf(text.slice(0, rider.index) + (rider[2] ?? "") + "."), rider[1] + (rider[2] ?? "") + "."];
  // 'Designates one … ally … as the "Bondmate," gaining increased ATK …, and the ability provides … a Shield …'.
  const mark = /^(Designates [^.]*?"Bondmate[.,]?"[^.]*?),? and (the ability provides .+)$/i.exec(text);
  if (mark) return [mark[1], ...clausesOf(mark[2])];
  // '…dispels 1 debuff(s) from all on-field allies and provides all on-field allies with a Shield…': two effects. A
  // dispel and a Shield are played, or not, each on its own.
  const dispel = /^(.*?\bdispels? \d+ debuff(?:\(s\)|s)?(?: from [^,.]*?)?),? and (provides? .+)$/i.exec(text);
  if (dispel) return [dispel[1], ...clausesOf(dispel[2])];
  return text.split(CLAUSE_SPLIT);
}
