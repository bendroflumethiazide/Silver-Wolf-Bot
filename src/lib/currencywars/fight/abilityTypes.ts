/**
 * What a character's kit does in a fight, as plain data (no functions, safe to serialise and to use as a cache key).
 *
 * A kit is a list of abilities. Each one has an id that is stable for its owner, says what it comes from, when it
 * answers (trigger, whose event counts, how many it takes), what else must hold, whom it aims at and what it does.
 * The dispatcher (fight/abilities.ts) decides when one is due and keeps its counts; the engine carries out the effects.
 * Nothing here decides a number: every amount comes from the kit's Profile (profiles.ts, moves.ts, kits.ts).
 */
import type { CounterRule, Hit } from "../moves";
import type { DamagePath } from "./effects";

export type AbilityTrigger =
  /** The fight opens: once per owner, in board order, before anything acts. */
  | "fight-start"
  /** "When entering combat…": once per owner, in board order, after the opening (shields, Elation, Warp). */
  | "entry"
  /** The owner's turn starts with the Energy their Ultimate costs. */
  | "ultimate"
  /** The owner's turn move. */
  | "own-turn"
  /** Right after the owner used their turn move. */
  | "own-move"
  /** An ally's attack (a turn move or an Ultimate) has been made. Carries the enemies it reached (`AbilityCause.hit`). */
  | "ally-attack"
  /** An ally has cast their Ultimate, with or without damage: after the cast and the Follow-Up ATKs that count it as an attack. */
  | "ally-ultimate"
  /** An enemy's attack has reached an ally. Carries the attacker and the attack's id. */
  | "attacked"
  /** The owner's turn ends and the fight goes on. */
  | "turn-end";

/**
 * Whose event counts: the owner's own, anyone's but the owner's, anyone's in the squad, or (for a summon) the
 * character who summoned it ("master").
 */
export type AbilityScope = "self" | "others" | "squad" | "master";

export type AbilityCondition =
  /** On the owner's actions number `at`, `at + n`, `at + 2n`… (counted from 0). */
  | { kind: "own-action"; every: number; at: number }
  /** The owner has more than this share of their Max HP. */
  | { kind: "hp-above"; share: number }
  /** At least `min` points of a resource are held (by the owner; for a summon, by the character who summoned it). */
  | { kind: "resource"; name: string; min: number }
  /** The turn being played is (or is not) an extra turn the actor was granted. */
  | { kind: "turn"; extra: boolean }
  /** The ally whose event it is (the cause's actor) is a character standing in this position. */
  | { kind: "actor-place"; place: "on" | "off" }
  /** The attack that is the cause reached the enemy that holds the owner's mark of this name ('After "X" is attacked by…'). */
  | { kind: "struck"; mark: string };

export type ModifierStat = "dmg-dealt" | "dmg-taken";

export type AbilityEffect =
  /** A move with listed hits (moves.ts). */
  | { kind: "hits"; hits: Hit[] }
  /** The typical attack: `mult` ordinary hits' worth on one enemy, or the area share on all. */
  | { kind: "attack"; mult: number; aoe: boolean }
  /**
   * Pays this share of current HP into the attack that follows. `of: "max"`: the page states a share of Max HP
   * ("Consumes HP equal to 20% of Max HP"): that amount, and never the last point of HP (DAMAGE_ASSUMED.hpCost).
   */
  | { kind: "hp-cost"; share: number; of?: "max" }
  /** Shields the squad for this share of each one's Max HP. */
  | { kind: "shield"; share: number }
  /** Heals the most hurt ally for this share of their Max HP. */
  | { kind: "heal"; share: number }
  /** Energy for every other ally. `to: "self"`: for the owner alone ("regenerates a fixed amount of 8 Energy"). */
  | { kind: "energy"; amount: number; to?: "self" }
  /**
   * Advances the hardest-hitting other ally by this share of a turn. `to: "master"` (a summon's ability): the
   * character who summoned it, by this share of one interval of theirs (fight/summons.ts, SUMMONS_ASSUMED.advance).
   */
  | { kind: "advance"; share: number; to?: "master" }
  /** A timed modifier on the owner, the squad or the enemies of the wave; lasts the ability's `duration` turns of its holder. */
  | { kind: "modifier"; stat: ModifierStat; value: number; to: "self" | "squad" | "enemies" }
  /** Points of a resource for its holder (the owner; for a summon, the character who summoned it), never more than `max` held. */
  | { kind: "resource"; name: string; amount: number; max?: number }
  /** The actor takes one more turn at once (fight/summons.ts: at most SUMMONS_ASSUMED.extraTurns after each ordinary turn). */
  | { kind: "extra-turn" }
  /**
   * DMG to every enemy of the wave equal to `share` of a tally the fight keeps, of which `clear` is then removed.
   * "healing": the healing given by the actor and by the character who summoned it (fight/summons.ts).
   * "recorded": the DMG the owner has recorded (fight/damageAbilities.ts, the "record" clause), dealt as True DMG:
   * `to: "aimed"` to the enemy the ability was aimed at, `to: "split"` shared evenly among the enemies standing.
   */
  | { kind: "tally"; tally: "healing" | "recorded"; share: number; clear: number; to?: "aimed" | "split" }
  /**
   * "For every 1 target hit, deals 1 instance of … Additional DMG … to the target that has the highest HP among the
   * hit targets": one instance per enemy the attack that is the cause reached, each to the enemy with the most HP
   * among those that still stand (fight/damageAbilities.ts, DAMAGE_ASSUMED.zone).
   */
  | { kind: "struck-hits"; hit: Hit }
  /**
   * The owner's mark of this name is put on an enemy (a state only one enemy has at a time: "only takes effect on the
   * most recently applied target"). "aimed": the enemy this ability was aimed at, when it stands. "highest-max-hp":
   * the standing enemy with the most Max HP.
   */
  | { kind: "mark"; name: string; on: "aimed" | "highest-max-hp" }
  /**
   * Every DoT on each standing enemy deals this share of one of its ticks at once, as its own owner's DoT under the
   * attack that applied it; its turns are left alone (fight/damageAbilities.ts, DAMAGE_ASSUMED.dotBurst).
   */
  | { kind: "dot-burst"; share: number }
  /** The owner's tally of this name starts again from zero ("This value will be reset … after his Ultimate has been used"). */
  | { kind: "reset"; tally: "hp-loss" | "recorded" }
  /** The owner's summon of this name joins the fight (fight/summons.ts). */
  | { kind: "summon"; name: string };

export interface AbilityDef {
  /** Stable for the owner. The effect a damaging ability deals through is `<owner>:<id>`: two abilities never share one. */
  id: string;
  /** What it comes from, as the effect registry shows it ("turn move", "Counter"…). */
  source: string;
  /** Set when the ability deals damage: the damage path its effect is registered on. */
  path?: DamagePath;
  trigger: { on: AbilityTrigger; scope: AbilityScope; /** Qualifying events it takes; the count starts again when it is used. */ count: number };
  conditions?: AbilityCondition[];
  /**
   * The main target of its hits. "weakest": the weakest enemy of the wave (ASSUMED, as in 2.0.1). "attacker": the
   * enemy whose attack triggered it; `fallback` says what happens when that enemy is no longer standing. "mark":
   * the enemy that holds the owner's mark of the name in `mark` (nobody else: fallback "none").
   */
  target?: { main: "weakest" | "attacker" | "mark"; fallback: "none" | "weakest" | "random"; mark?: string };
  effects: AbilityEffect[];
  /** Turns a timed effect of this ability lasts. */
  duration?: number;
  caps?: {
    /** Uses between two of the owner's own turns. */
    betweenOwnTurns?: number;
    /**
     * Uses per ally whose event sets it off ("This effect triggers up to 1 time per character"). They come back when
     * the owner casts their Ultimate ("After X uses Ultimate, resets the trigger count"), and not otherwise.
     */
    perActor?: number;
    /** With `perActor`: the uses do not come back with the owner's Ultimate, because no sentence of the ability's row resets them. */
    perActorKept?: boolean;
  };
  /** Used at most once in a fight. */
  once?: boolean;
  /**
   * A resource this ability uses up when it is used: all the points held. Its hits that count "per point consumed"
   * (Hit.per) land once per point taken.
   */
  spends?: string;
  /** A resource this ability needs and uses up a stated number of points of ("consumes 1 Charge to launch"): not due without them. */
  spend?: { name: string; amount: number };
  /** The page's own rule for a Counter, kept for the summary and the coverage record. */
  counter?: CounterRule;
}

/** One event the dispatcher is told about. */
export interface AbilityCause {
  on: AbilityTrigger;
  /** Who acted: the ally whose turn, move or attack it is; for "attacked", the enemy that attacked. */
  actor: string;
  /** "attacked": the ally the attack reached. */
  victim?: string;
  /** "attacked": the id of the enemy's attack. An area attack reaches several allies with one id. */
  attack?: number;
  /** "ally-attack": the ids of the enemies the attack's hits reached, defeated or not. */
  hit?: readonly string[];
}

/** What the dispatcher remembers about one ability of one owner. */
export interface AbilityState {
  /** Qualifying events since it was last used. */
  count: number;
  /** Uses left before the owner's next turn (Infinity without a cap). */
  left: number;
  /** Times used in this fight. */
  uses: number;
  /** A `once` ability that has been used. */
  done: boolean;
  /** The last attack id counted, so one attack is one count however many allies it reached. */
  lastAttack: number;
  /** Uses per ally whose event set it off, for an ability with `caps.perActor` (absent for every other ability). */
  byActor?: Record<string, number>;
}
