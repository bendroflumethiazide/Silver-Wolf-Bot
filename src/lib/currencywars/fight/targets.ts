/**
 * Whom a hit reaches: the target patterns a move can name, how the page's wording maps to them, and how many enemies
 * each reaches. One place for the engine (who is hit), the move reader (which pattern a sentence means), the totals
 * (hitsTotal, the kit's size) and the summaries (what the card says).
 *
 * - "one": the move's main target. A turn move, an Ultimate and a Follow-Up ATK aim at the weakest enemy of the wave
 *   (ASSUMED, as in 2.0.1); a Counter aims at its attacker.
 * - "adjacent": the enemies standing beside the main target in the wave's line-up, fixed when the move starts: at
 *   most two, one at the end of a row. One that is down is skipped, never replaced.
 * - "others": every living enemy of the wave except the main target, however wide the wave is ("all other targets",
 *   "other enemy targets", "all enemy targets except the primary target"). Chosen at each hit, like "all".
 *   Stage 1 read this wording as "adjacent" (and "all other enemies" as "all"): right only in a wave of three with the
 *   main target in the middle.
 * - "all": every living enemy. "split": every living enemy, sharing one amount. "random": one living enemy, drawn.
 *
 * ASSUMED: "others" takes Toughness like "adjacent" does (a full hit per enemy reached), not at the reduced rate of
 * an "all" hit. The pages do not say; the rule for "adjacent" is the one already in use for a hit beside the main one.
 */
export type Target = "one" | "adjacent" | "others" | "all" | "random" | "split";

const OTHERS = /\b(?:all )?(?:the )?other (?:enemy |enemies' )?(?:targets?|enem(?:y|ies)\b)|\b(?:except|excluding|other than|besides|apart from) (?:for )?(?:the |its |their )?(?:primary|main|designated|original|chosen) target/i;

/** True when a sentence aims at the enemies other than the main target ("all other targets", "except the primary target"). */
export const namesOthers = (s: string): boolean => OTHERS.test(s);

/** The pattern a damage clause names: what follows the amount decides, then what came before it. */
export function targetOf(after: string, before: string): Target {
  const t = (s: string): Target | null =>
    /evenly distributed|distributed (?:evenly )?(?:across|among)/i.test(s) ? "split"
      : /(?:one|single|designated|chosen|primary)[^,.;]{0,30}\band (?:its |their |the )?adjacent/i.test(s) ? "one"
      : /random/i.test(s) ? "random"
        // Before "all": "all other enemies" and "all enemy targets except the primary target" leave the main target out.
        : OTHERS.test(s) ? "others"
          : /all (?:\w+ )?enem|each enemy|all targets|the all enemies|all enemy targets/i.test(s) ? "all"
            : /adjacent/i.test(s) ? "adjacent"
              : /one (?:designated |single )?enem|single enemy|the (?:chosen |primary |attacked )?target|this target|to them|the attacker|the enemy target/i.test(s) ? "one" : null;
  return t(after) ?? t(before) ?? "one";
}

/** How many of `enemies` standing together one hit of the pattern reaches (a "split" hit shares one amount). */
export function reach(target: Target, enemies: number): number {
  const n = Math.max(0, Math.floor(enemies));
  return target === "all" ? n : target === "others" ? Math.max(0, n - 1) : target === "adjacent" ? Math.min(2, Math.max(0, n - 1)) : Math.min(1, n);
}

/** The pattern in words, for the character card. */
export const TARGET_WORDS: Record<Target, string> = {
  one: "one enemy", adjacent: "adjacent enemies", others: "all other enemies", all: "all enemies", random: "a random enemy", split: "all enemies (shared)",
};

/** The weakest of a line (the first of equals); the line must not be empty. */
export const weakest = <T extends { hp: number }>(line: readonly T[]): T => line.reduce((lo, e) => (e.hp < lo.hp ? e : lo), line[0]);

/** The enemies beside `main` in a line-up: none, one (at an end of the row) or two. */
export function neighbours<T>(line: readonly T[], main: T): T[] {
  const at = line.indexOf(main);
  return at < 0 ? [] : [line[at - 1], line[at + 1]].filter((e): e is T => e !== undefined);
}

/**
 * Whom one hit reaches. `living` is the wave as it stands now, `linked` the main target's neighbours as fixed when the
 * move started. Only a "random" hit draws a number, and exactly one.
 */
export function reached<T extends { hp: number }>(target: Target, o: { living: readonly T[]; main: T; linked: readonly T[]; draw: () => number }): readonly T[] {
  const { living, main } = o;
  if (target === "all" || target === "split") return living;
  if (target === "random") return [living[Math.floor(o.draw() * living.length) % living.length]];
  if (target === "adjacent") return o.linked.filter((e) => e.hp > 0);
  if (target === "others") return living.filter((e) => e !== main);
  return [main];
}
