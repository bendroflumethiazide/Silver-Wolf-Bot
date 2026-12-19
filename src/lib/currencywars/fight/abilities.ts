/**
 * The one place a fight decides that an ability of a kit is due.
 *
 * - `compileAbilities` turns a kit's Profile into ability definitions (fight/abilityTypes.ts): plain data, in a fixed
 *   order, each with an id that is stable for its owner. The effect a damaging ability deals through is
 *   `<owner>:<id>`, so two abilities of one character never share an effect, and the five stage 1 parts keep the ids
 *   they had ("a0:turn", "a0:ultimate", "a0:follow-up", "a0:counter", "a0:entry").
 * - `createAbilities` is the dispatcher of one fight. The engine tells it what happened (`emit`): whose turn, whose
 *   attack, which enemy attack reached whom. It keeps one state per owner and ability (count, uses left, used once,
 *   last attack counted), finds the abilities that are due in board order, and has the engine play them. It draws no
 *   random number and writes no event: the order of everything it starts is the order of its owners and their lists.
 *   Once the fight is decided (`host.ended()`) it counts nothing and starts nothing: no opening, reactive or
 *   end-of-turn ability follows the last kill or the end of the countdown, whichever ability brought it about.
 *   The engine says whether a due ability was really used (`host.play` returns it). One that was not, because there
 *   was nobody to hit, keeps its uses between own turns and its once flag (ABILITY_ASSUMED.use.notUsed).
 * - Hooks: `on(event, …)` is told after the abilities of an event were played, and `signal` tells listeners of things
 *   that are not triggers of this file (a heal, a resource gain, a helper's arrival, an Ultimate cast, an enemy's
 *   attack ending). Elation listens through them; later kits can.
 * - Timed modifiers: a small store with one rule for how long they last (see ABILITY_ASSUMED.modifier).
 *
 * Counters (defect 1). VERIFIED wording (Dan Heng • Imbibitor Lunae, On-Field): 'After "Dan Heng • Imbibitor Lunae"
 * is attacked for a total of 5 times, uses a 7-hit attack … to the attacker.' So a Counter counts the attacks that
 * qualify, answers the one that completes the count and aims at the enemy that made it. Stage 1 answered every attack
 * on any ally, with every Counter in the squad, at the weakest enemy. What the pages do not settle is ASSUMED and kept
 * in ABILITY_ASSUMED.counter.
 */
import type { Profile } from "../engine";
import type { CounterRule } from "../moves";
import type { AbilityCause, AbilityCondition, AbilityDef, AbilityState, AbilityTrigger, ModifierStat } from "./abilityTypes";

export const ABILITY_ASSUMED = {
  counter: {
    /** A page that names no victim ("launches a Counter"): an attack on any ally counts, as in stage 1. */
    unnamedVictim: "ally" as CounterRule["victim"],
    /** A page with no number of attacks: every qualifying attack is answered. */
    every: 1,
    /**
     * One attack is one count, however many allies it reaches and however many hits it has: a boss's area attack is
     * one attack on the character it reaches (stage 1 let the typical Counter answer once per ally reached).
     */
    perAttack: 1,
    /**
     * The count starts again from zero when the Counter is used. It is kept through a wave change and through the
     * owner's own fall and revive ("a total of 5 times" names no reset).
     */
    reset: "when used",
    /**
     * The attacker is no longer standing when the Counter comes due (another Counter to the same attack defeated it):
     * there is nobody to Counter, so it is not used and the count is spent. Stage 1 skipped it too. A page that says
     * otherwise is followed (Yunli: "If there is no target to Counter, Counters a random enemy target"). Not being
     * used, it spends no use and no once flag (see `use.notUsed`).
     */
    defeatedAttacker: "none" as CounterRule["fallback"],
    /**
     * An Off-Field character whose page counts attacks on the character: enemies only attack On-Field allies in this
     * engine, so an Off-Field owner could never be attacked. Attacks on any ally count for them, as in stage 1.
     * A kit read from a page for the Off-Field position carries this reading in its rule (moves.ts counterRuleAt:
     * `victim: "ally"`, `victimFrom: "off-field"`), so the card and the coverage record say what is played. The
     * dispatcher applies the same to a rule written by hand with `victim: "self"` whose owner stands Off-Field.
     */
    offFieldSelf: "squad" as "squad" | "never",
    /** A Self-Defense strike back and a Squad Life Assassin's hit on Squad HP reach no ally as an attack: not counted (as in stage 1). */
    strikeBackCounts: false,
  },
  use: {
    /**
     * A damaging ability that comes due with no enemy standing in the wave is not used: nothing is paid for it and
     * none of its other effects happen. Stage 1 had this rule for the turn move ("the move is not used, so nothing
     * is paid"); it holds for every damaging ability, whatever its trigger.
     */
    emptyWave: "not used",
    /**
     * The HP an ability costs is a share of the HP its owner has at that moment, and is not paid at or under a tenth
     * of their Max HP. Stage 1's convention for the turn move's cost, applied to every ability that lists a cost.
     */
    hpCost: "share of current HP, not paid at 10% of Max HP or less",
    /**
     * An ability that comes due and is not used (a damaging one with no enemy standing in the wave; a Counter whose
     * attacker is gone and whose page gives no fallback): the events it counted are spent, as stage 1 spent them and
     * as the defeated-attacker policy above says, so it is due again after its full count. A use "between own turns"
     * and a once flag are spent only by a real use. The first version spent both, so a capped Follow-Up ATK whose
     * trigger cleared the wave had no use left for the next wave, and a one-time ability was lost for the fight.
     */
    notUsed: "count spent; a capped use and the once flag are kept",
  },
  modifier: {
    /** "Lasting for N turn(s)": N of the holder's own turns, counted down as each of them starts. */
    countsAt: "the holder's turn start",
    /** The same ability on the same holder again: the time starts over; the amounts do not add up. */
    again: "refresh",
  },
} as const;

/** The Counter rule of a kit that states none. */
export const DEFAULT_COUNTER: CounterRule = { every: ABILITY_ASSUMED.counter.every, victim: ABILITY_ASSUMED.counter.unnamedVictim, victimFrom: "ASSUMED", fallback: ABILITY_ASSUMED.counter.defeatedAttacker };

/**
 * A kit's abilities, in the order they are registered and looked at. `ultMult` is the engine's size of an Ultimate
 * whose page lists no hits. A helper (a Bond summon) has one ability of its own, its strike (`strikes`; the Astral
 * Express, the Belobog Robot, the Quintet Joint and Aha have a typed action instead), and of a Profile only keeps
 * the opening shield. A kit's own summons are not compiled here: their abilities are written out in their records
 * (fight/summons.ts), and the character gets one ability per summon that brings it into the fight.
 */
export function compileAbilities(p: Profile | undefined, o: { ultMult: number; helper?: boolean; strikes?: boolean }): AbilityDef[] {
  const out: AbilityDef[] = [];
  if (!p) p = {};
  const mv = p.moves;
  // A helper's turn: one ordinary hit on the weakest enemy, through its one effect (`<actor>:helper`, as in stage 1).
  if (o.helper && o.strikes) out.push({
    id: "helper", source: "helper's strike", path: "helper", trigger: { on: "own-turn", scope: "self", count: 1 }, target: { main: "weakest", fallback: "weakest" },
    effects: [{ kind: "attack", mult: 1, aoe: false }],
  });
  if (!o.helper) {
    // The kit's summons arrive once each: at the start, or with the move of the row that summons them (before its hits).
    // A summon that more than one row summons (a Skill and an Ultimate) has one ability per occasion: the first that
    // is used brings it in, and the other finds it on the field already and does nothing.
    for (const s of p.summons ?? []) for (const [k, when] of [s.arrives, ...(s.also ?? [])].entries()) out.push({
      id: k ? `summon:${s.name}:${when === "owner-ultimate" ? "ultimate" : "move"}` : `summon:${s.name}`, source: `summons ${s.name}`, once: true,
      trigger: { on: when === "start" ? "fight-start" : when === "owner-move" ? "own-turn" : "ultimate", scope: "self", count: 1 },
      effects: [{ kind: "summon", name: s.name }],
    });
    // The turn move: the HP it costs and the hits it deals are one attack.
    // `turnAfter`: what the page's damage clauses add after the turn move's hits (a mark for the enemy it attacked).
    out.push({
      id: "turn", source: "turn move", path: "turn", trigger: { on: "own-turn", scope: "self", count: 1 }, target: { main: "weakest", fallback: "weakest" },
      effects: [...(p.hpCost ? [{ kind: "hp-cost" as const, share: p.hpCost }] : []), mv?.turn ? { kind: "hits", hits: mv.turn } : { kind: "attack", mult: 1 + (p.hpCost ?? 0) * 2, aoe: !!p.aoe }, ...(mv?.turnAfter ?? [])],
    });
    // `ultBefore`, `ultPlay`, `ultAfter`: what the page's damage clauses put around the Ultimate's hits, or in their place.
    if (p.ult) out.push({
      id: "ultimate", source: "Ultimate", path: "ultimate", trigger: { on: "ultimate", scope: "self", count: 1 }, target: { main: "weakest", fallback: "weakest" },
      effects: [...(mv?.ultBefore ?? []), ...(mv?.ultPlay ?? [mv?.ult ? { kind: "hits" as const, hits: mv.ult } : { kind: "attack" as const, mult: p.ult.mult ?? o.ultMult, aoe: p.ult.aoe }]), ...(mv?.ultAfter ?? [])],
    });
    // A Follow-Up ATK with the page's numbers replaces the typical one. Each row of the page that lists one is an
    // ability of its own (`followUps`: the page's other rows, in its order), with its own trigger, count and limit:
    // the first keeps the stage 1 id "follow-up", the others are numbered from 2 ("follow-up:2"…), as entry rows are.
    // The abilities written out in full (`p.abilities`, added last) may hold Follow-Up ATKs too: the ones a page's
    // damage clauses launch with the page's own trigger (fight/damageAbilities.ts), under "follow-up", "follow-up:2"….
    // Every Follow-Up ATK of a kit gets an id none of the others has: a row here takes the next number that is free.
    // Until the third review of stage 2's damage clauses a page with both kinds had two abilities "follow-up", and
    // the fight refused to start ("effect … is already registered").
    const taken = new Set((p.abilities ?? []).map((x) => x.id));
    const freeId = () => { let id = "follow-up"; for (let n = 2; taken.has(id); n++) id = `follow-up:${n}`; taken.add(id); return id; };
    const launched = (fu: NonNullable<NonNullable<Profile["moves"]>["followUp"]>, name?: string): AbilityDef => ({
      id: freeId(), source: name ? `Follow-Up ATK: ${name}` : "Follow-Up ATK", path: "follow-up", target: { main: "weakest", fallback: "weakest" },
      trigger: fu.ownTurn ? { on: "own-move", scope: "self", count: fu.ownEvery || 1 } : { on: "ally-attack", scope: "others", count: fu.every },
      ...(!fu.ownTurn && fu.cap !== undefined && { caps: { betweenOwnTurns: fu.cap } }),
      // "Follow-Up ATK regenerates N Energy": after its hits, like the Follow-Up ATKs a page's damage clauses launch.
      effects: [{ kind: "hits", hits: fu.hits }, ...(fu.energy ? [{ kind: "energy" as const, amount: fu.energy, to: "self" as const }] : [])],
    });
    const fu = mv?.followUp;
    if (fu) out.push(launched(fu));
    else if (p.followUp) out.push({
      id: freeId(), source: "Follow-Up ATK", path: "follow-up", trigger: { on: "ally-attack", scope: "others", count: p.followUp.every }, target: { main: "weakest", fallback: "weakest" },
      effects: [{ kind: "attack", mult: p.followUp.mult, aoe: false }],
    });
    for (const x of mv?.followUps ?? []) out.push(launched(x, x.name));
    // A Counter with the page's numbers replaces the typical one. Both answer by the same rule. Each further row of
    // the page that lists a Counter is an ability of its own too (`counters`), with its own rule and its own count.
    const answers = (rule: CounterRule, effect: AbilityDef["effects"][number], k: number, name?: string): AbilityDef => ({
      id: k ? `counter:${k + 1}` : "counter", source: name ? `Counter: ${name}` : "Counter", path: "counter", counter: rule,
      trigger: { on: "attacked", scope: rule.victim === "self" ? "self" : "squad", count: rule.every }, target: { main: "attacker", fallback: rule.fallback },
      effects: [effect],
    });
    const rule = mv?.counter ? mv.counterRule ?? DEFAULT_COUNTER : p.counter ? p.counter.rule ?? DEFAULT_COUNTER : null;
    if (rule) out.push(answers(rule, mv?.counter ? { kind: "hits", hits: mv.counter } : { kind: "attack", mult: p.counter!.mult, aoe: false }, 0));
    (mv?.counters ?? []).forEach((x, k) => out.push(answers(x.rule, { kind: "hits", hits: x.hits }, k + 1, x.name)));
    // "When entering combat…": each row of the page that says so is an ability of its own, with its own effect and
    // its own attack (`entryRows`, two rows or more). One row, or a list written out by hand, is the one stage 1
    // ability "entry". The first row keeps that id; the others are numbered in the page's order.
    const rows = mv?.entryRows && mv.entryRows.length > 1 ? mv.entryRows : mv?.entry ? [{ name: "", hits: mv.entry }] : [];
    rows.forEach((r, i) => out.push({
      id: i ? `entry:${i + 1}` : "entry", source: r.name ? `entering combat: ${r.name}` : "entering combat", path: "entry",
      trigger: { on: "entry", scope: "self", count: 1 }, once: true, target: { main: "weakest", fallback: "weakest" }, effects: [{ kind: "hits", hits: r.hits }],
    }));
    // Further abilities written out in full (a kit with more than the stage 1 parts): each keeps its own id. The
    // abilities a page's damage clauses give are among them (fight/damageAbilities.ts, through profiles.ts).
    for (const extra of p.abilities ?? []) out.push(extra);
  }
  // Not attacks. In the order stage 1 played them at the end of a turn.
  if (p.shield) out.push({ id: "shield:start", source: "opening shield", trigger: { on: "fight-start", scope: "self", count: 1 }, once: true, effects: [{ kind: "shield", share: p.shield }] });
  if (o.helper) return out;
  if (p.energyGive) out.push({ id: "energy", source: "Energy for allies", trigger: { on: "turn-end", scope: "self", count: 1 }, effects: [{ kind: "energy", amount: p.energyGive }] });
  if (p.heal) out.push({ id: "heal", source: "heal", trigger: { on: "turn-end", scope: "self", count: 1 }, effects: [{ kind: "heal", share: p.heal }] });
  if (p.shield) out.push({ id: "shield", source: "shield", trigger: { on: "turn-end", scope: "self", count: 1 }, conditions: [{ kind: "own-action", every: 3, at: 2 }], effects: [{ kind: "shield", share: p.shield }] });
  if (p.advance) out.push({ id: "advance", source: "advance", trigger: { on: "turn-end", scope: "self", count: 1 }, effects: [{ kind: "advance", share: p.advance }] });
  return out;
}

export interface AbilityOwner { id: string; place: "on" | "off"; abilities: readonly AbilityDef[]; /** A summon: the character it belongs to (scope "master"). */ master?: string }
export interface AbilityHost {
  /**
   * Carry out a due ability; `counted` is the number of events it took. Returns whether it was really used: false
   * when there was nobody to use it on, so no use and no once flag is spent (ABILITY_ASSUMED.use.notUsed).
   */
  play(owner: string, def: AbilityDef, cause: AbilityCause, counted: number): boolean;
  /** Whether a condition holds for the owner now; `cause` is the event being counted (some conditions are about it). */
  holds(owner: string, condition: AbilityCondition, cause: AbilityCause): boolean;
  /** Whether the fight is decided (won, or the countdown used up). Nothing is counted or played from then on. */
  ended(): boolean;
}
/** Something that happened which is not a trigger of this file. */
export type AbilitySignal = "heal" | "resource" | "summon" | "modifier" | "ultimate-cast" | "enemy-attack" | "follow-up";
export interface AbilityNote { event: AbilityTrigger | AbilitySignal; actor?: string; victim?: string; attack?: number; to?: string; amount?: number; what?: string }
export interface TimedModifier { id: string; holder: string; stat: ModifierStat; value: number; turns: number }

export const abilityEffectId = (owner: string, def: Pick<AbilityDef, "id">) => `${owner}:${def.id}`;
/**
 * The effect the HP cost of an ability is recorded under (an `hp-cost` effect in its list). The turn move's is the
 * stage 1 id `<owner>:self-cost`; any other ability's cost is its own effect, `<owner>:<ability id>:self-cost`.
 */
export const abilityCostId = (owner: string, def: Pick<AbilityDef, "id">) => (def.id === "turn" ? `${owner}:self-cost` : `${owner}:${def.id}:self-cost`);

export function createAbilities(owners: readonly AbilityOwner[], host: AbilityHost) {
  const states = new Map<string, AbilityState>();
  const fresh = (def: AbilityDef): AbilityState => ({ count: 0, left: def.caps?.betweenOwnTurns ?? Infinity, uses: 0, done: false, lastAttack: 0, ...(def.caps?.perActor !== undefined && { byActor: {} }) });
  const place = new Map<string, "on" | "off">();
  for (const o of owners) {
    if (place.has(o.id)) throw new Error(`fight abilities: owner "${o.id}" is listed twice`);
    place.set(o.id, o.place);
    for (const def of o.abilities) {
      const key = abilityEffectId(o.id, def);
      if (states.has(key)) throw new Error(`fight abilities: ability "${key}" is defined twice`);
      if (!Number.isInteger(def.trigger.count) || def.trigger.count < 1) throw new Error(`fight abilities: ability "${key}" needs a whole number of events, at least 1 (${def.trigger.count})`);
      states.set(key, fresh(def));
    }
  }
  const listeners = new Map<string, ((n: AbilityNote) => void)[]>();
  const tell = (n: AbilityNote) => { for (const fn of listeners.get(n.event) ?? []) fn(n); };
  /** Whether the event is one this ability of this owner counts. */
  const counts = (o: AbilityOwner, def: AbilityDef, c: AbilityCause) => {
    const scope = def.trigger.scope;
    if (c.on === "attacked") {
      if (scope === "squad") return true;
      if (scope === "others") return c.victim !== o.id;
      return c.victim === o.id || (o.place === "off" && ABILITY_ASSUMED.counter.offFieldSelf === "squad");
    }
    if (scope === "master") return o.master !== undefined && c.actor === o.master;
    return scope === "squad" || (scope === "self") === (c.actor === o.id);
  };
  let modifiers: TimedModifier[] = [];
  return {
    /** Tell the fight's abilities what happened. Due ones are played in board order, then the listeners are told. */
    emit(c: AbilityCause) {
      // A decided fight counts and plays nothing (asked again after each ability: it may be the one that decided it).
      // The listeners are still told, as in stage 1: what they do after the end is theirs to refuse.
      let ended = host.ended();
      if (!ended) each: for (const o of owners) for (const def of o.abilities) {
        if (def.trigger.on !== c.on || !counts(o, def, c)) continue;
        const st = states.get(abilityEffectId(o.id, def))!;
        if (st.done) continue;
        // One attack is one count for an owner, however many allies it reached (ABILITY_ASSUMED.counter.perAttack).
        if (c.on === "attacked" && c.attack !== undefined) { if (st.lastAttack === c.attack) continue; st.lastAttack = c.attack; }
        if (def.conditions?.some((x) => !host.holds(o.id, x, c))) continue;
        // "Up to N time(s) per character": an ally who has set it off that often does not count again until the
        // owner's Ultimate gives the uses back (`renew`).
        const per = def.caps?.perActor;
        const by = st.byActor ?? {};
        if (per !== undefined && (by[c.actor] ?? 0) >= per) continue;
        st.count++;
        // A use the cap holds back keeps its count: it is due again at the next event once a use is free.
        if (st.count < def.trigger.count || st.left <= 0) continue;
        const counted = st.count;
        // The events counted are spent either way. The use and the once flag are taken before the ability is played
        // (nothing it sets off can use it a second time) and given back when it turns out not to have been used.
        st.count = 0; st.left--; st.uses++;
        if (per !== undefined) by[c.actor] = (by[c.actor] ?? 0) + 1;
        if (def.once) st.done = true;
        if (!host.play(o.id, def, c, counted)) { st.left++; st.uses--; if (def.once) st.done = false; if (per !== undefined) by[c.actor]--; }
        ended = host.ended();
        if (ended) break each;
      }
      tell({ event: c.on, actor: c.actor, victim: c.victim, attack: c.attack });
    },
    /**
     * The owner has cast their Ultimate: the uses "per character" of their abilities come back (`caps.perActor`),
     * except for an ability whose page has no sentence that gives them back (`caps.perActorKept`).
     */
    renew(owner: string) {
      for (const o of owners) if (o.id === owner) for (const def of o.abilities) if (def.caps?.perActor !== undefined && !def.caps.perActorKept) states.get(abilityEffectId(owner, def))!.byActor = {};
    },
    /** The owner's own turn recharges the uses "between own turns". */
    recharge(owner: string) {
      for (const o of owners) if (o.id === owner) for (const def of o.abilities) if (def.caps?.betweenOwnTurns !== undefined) states.get(abilityEffectId(owner, def))!.left = def.caps.betweenOwnTurns;
    },
    on(event: AbilityTrigger | AbilitySignal, fn: (n: AbilityNote) => void) { listeners.set(event, [...(listeners.get(event) ?? []), fn]); },
    signal(n: AbilityNote & { event: AbilitySignal }) { if (listeners.has(n.event)) tell(n); },
    /** A copy of one ability's state (for tests and the record). */
    state: (owner: string, id: string): AbilityState | undefined => { const s = states.get(`${owner}:${id}`); return s && { ...s, ...(s.byActor && { byActor: { ...s.byActor } }) }; },
    modifiers: {
      /** Put a timed modifier on a holder; the same one again starts its time over (ABILITY_ASSUMED.modifier.again). */
      add(m: TimedModifier) {
        if (!(m.turns >= 1)) return;
        modifiers = [...modifiers.filter((x) => !(x.id === m.id && x.holder === m.holder && x.stat === m.stat)), { ...m }];
        tell({ event: "modifier", actor: m.id, to: m.holder, amount: m.value, what: m.stat });
      },
      /** 1 + everything the holder carries for the stat (exactly 1 with nothing). */
      factor(holder: string, stat: ModifierStat) { let n = 0; for (const m of modifiers) if (m.holder === holder && m.stat === stat) n += m.value; return n === 0 ? 1 : 1 + n; },
      /** The holder's turn starts: their modifiers count down; the ones that ran out are returned. */
      tick(holder: string): TimedModifier[] {
        if (!modifiers.length) return [];
        const gone: TimedModifier[] = [];
        modifiers = modifiers.filter((m) => { if (m.holder !== holder) return true; m.turns--; if (m.turns > 0) return true; gone.push(m); return false; });
        return gone;
      },
      list: (): TimedModifier[] => modifiers.map((m) => ({ ...m })),
    },
  };
}
export type Abilities = ReturnType<typeof createAbilities>;
