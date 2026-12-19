/**
 * Who dealt what in a fight: fight-local actor ids, effects with an owner and a source, and one attack id per use of
 * a move. One registry per fight; it only names things and checks them. It decides nothing about when an effect acts.
 *
 * - An actor may own several effects (its turn move, its Ultimate, its DoT…).
 * - An attack is one use of a move. Every hit of that use shares its id, and so do the Break DMG and the overkill it
 *   causes. Damage that lands later (a DoT, a burn) keeps the id of the attack that applied it.
 * - An effect id can be registered once. Damage from an effect that was never registered is rejected.
 * - Every instance of damage names its actor, and that actor must be the owner of the effect. That holds for damage
 *   with no attacker on screen too: a burn names the enemy that set it, an HP cost the character who paid it.
 */

export type ActorId = string;
export const allyId = (i: number): ActorId => `a${i}`;
export const enemyId = (i: number): ActorId => `e${i}`;

/** Every way damage is dealt in a fight. */
export type DamagePath =
  | "turn" | "ultimate" | "follow-up" | "counter" | "entry" | "dot" | "break" | "overkill"
  | "helper" | "enemy" | "burn" | "self-cost" | "elation" | "express"
  /** Additional DMG a state of the kit deals after the squad's attacks (a Zone): no Follow-Up ATK and no move of its owner's. */
  | "additional";

export interface Effect {
  id: string;
  owner: ActorId;
  path: DamagePath;
  /** What it comes from: the kit part, the Bond, the affix. */
  source: string;
}

/** What a damage event carries. */
export interface DamageTag { effect: string; attack: number }

export interface Effects {
  /** Add an effect. The id is `owner:path` unless `id` names another effect of the same path for the same owner. */
  register(owner: ActorId, path: DamagePath, source: string, id?: string): Effect;
  has(id: string): boolean;
  get(id: string): Effect;
  /** One use of a move by a registered effect: a new attack id. */
  open(effect: string): number;
  /** Check one instance of damage and return its tag. Throws when the effect, the attack or the target is unknown, or the actor is not the effect's owner. */
  damage(d: { effect?: string; attack?: number; from?: ActorId; to?: ActorId; amount?: number }): DamageTag;
  list(): Effect[];
}

export function createEffects(actors: readonly ActorId[]): Effects {
  const known = new Set(actors);
  if (known.size !== actors.length) throw new Error("fight effects: an actor id is used twice");
  const effects = new Map<string, Effect>();
  /** Attack id → the actor that made it. */
  const attacks = new Map<number, ActorId>();
  const get = (id: string) => {
    const e = effects.get(id);
    if (!e) throw new Error(`fight effects: effect "${id}" is not registered`);
    return e;
  };
  return {
    register(owner, path, source, id = `${owner}:${path}`) {
      if (!known.has(owner)) throw new Error(`fight effects: effect "${id}" has an unknown owner "${owner}"`);
      if (effects.has(id)) throw new Error(`fight effects: effect "${id}" is already registered`);
      const e: Effect = { id, owner, path, source };
      effects.set(id, e);
      return e;
    },
    has: (id) => effects.has(id),
    get,
    open(effect) {
      const id = attacks.size + 1;
      attacks.set(id, get(effect).owner);
      return id;
    },
    damage(d) {
      if (d.effect === undefined) throw new Error("fight effects: damage with no effect");
      const e = get(d.effect);
      if (d.from !== e.owner) throw new Error(`fight effects: damage from "${d.effect}" names "${d.from}" as its actor, but the effect belongs to "${e.owner}"`);
      if (d.attack === undefined || !attacks.has(d.attack)) throw new Error(`fight effects: damage from "${d.effect}" has no known attack (${d.attack})`);
      if (attacks.get(d.attack) !== e.owner) throw new Error(`fight effects: attack ${d.attack} was not made by "${e.owner}"`);
      if (d.to === undefined || !known.has(d.to)) throw new Error(`fight effects: damage from "${d.effect}" has an unknown target "${d.to}"`);
      if (typeof d.amount !== "number" || !Number.isFinite(d.amount) || d.amount < 0) throw new Error(`fight effects: damage from "${d.effect}" has an invalid amount (${d.amount})`);
      return { effect: d.effect, attack: d.attack };
    },
    list: () => [...effects.values()],
  };
}
