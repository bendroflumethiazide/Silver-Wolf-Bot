/** Translate a calculated squad and its opposition into the engine's fight input. */
import { elationCartridge } from "../combat";
import { ENGINE_ASSUMED, profileFactor, type FighterIn, type FightIn } from "../engine";
import type { TlKind } from "../timeline";
import { buildOpposition, enemySpeed, type OppositionContext } from "./opposition";
import type { ResolvedFighter, SquadPower } from "./squad";

export interface AssemblyContext {
  squad: SquadPower;
  opposition: OppositionContext;
  rank: number;
  actionRecovery: boolean;
  idleItems: number;
}

export function assembleFight(ctx: AssemblyContext, rng: () => number) {
  const { squad: tp, opposition } = ctx;
  const { kind, active } = opposition;
  // The fight runs on the effective countdown (base + affixes).
  const limit = opposition.countdown?.limit ?? null;
  // Defect 14: a countdown affix changes the clock and nothing else. Like enemy HP, the kit's reference fight is
  // measured over the node's own countdown, so Showdown Impending and Satisfying Brawl cannot resize anyone's hits
  // (2.0.1 measured over the changed limit: +20 Action Value at an Encounter made a kit with an Ultimate hit 8% lighter).
  const referenceLimit = opposition.countdown?.base ?? null;
  const boss = kind === "Boss";
  // DMG_SCALE only makes the numbers read like the game's (a 1-cost hits for about a thousand); it scales DMG and enemy HP alike.
  const squadMult = (1 + tp.elation.repellency * 0.5) * ENGINE_ASSUMED.dmgScale;
  const fighter = (p: ResolvedFighter): FighterIn => {
    const ks = p.measurement;
    // ASSUMED existing conversion: offensive Strength × damage scale / measured kit factor.
    // The reference fight keeps its own clock. Purchased SPD and countdown affixes affect only the played turns.
    const factor = !ks ? 1 : ks.wiki ? ks.power / ks.scale : profileFactor(p.profile, {
      limit: referenceLimit, spd: p.referenceSpd, boss, enemySpd: enemySpeed(opposition, boss ? "boss" : "normal"), energy: p.energy,
    }) / ks.scale;
    return {
      name: p.name, cost: p.cost, stars: p.combatStar, place: p.place, hit: (p.offense * squadMult) / factor, spd: p.spd,
      maxHp: (ENGINE_ASSUMED.allyHp.base + ENGINE_ASSUMED.allyHp.perCost * p.cost) * Math.max(0.3, 1 + p.defense.hp),
      mit: p.defense.mit, lucky: p.lucky, luckyDmg: p.luckyDmg, energy: p.energy, brk: p.brk, support: p.support,
      healingStrength: p.healingStrength, shieldStrength: p.shieldStrength,
      items: p.items.length, plotArmor: p.plotArmor, profile: p.profile, idle: !p.eligible,
    };
  };
  const allies = tp.per.map(fighter);
  const squadHit = allies.reduce((n, a) => n + a.hit, 0);
  // Bond summons, the Astral Express and Mr. Yang's Belobog Robot fight alongside the squad: a helper's strength is per 100 Action Value, so a faster one hits lighter and more often.
  const helper = (name: string, powerPer100: number, summon: NonNullable<FighterIn["summon"]>, cost = 3): FighterIn => ({ name, cost, stars: 1, place: "on", hit: summon.spd ? (powerPer100 * 100) / summon.spd : powerPer100, spd: 0, maxHp: 1, mit: 0, lucky: 0, luckyDmg: 0, summon });
  for (const m of tp.summons) {
    if (m.fighter) allies.push(fighter(m.fighter));
    else allies.push(helper(m.name, m.power * squadMult, { emoji: m.emoji, bond: m.bond, spd: m.spd, note: m.note }));
  }
  if (tp.express.bonus > 0) allies.push({ ...helper("Astral Express", squadHit * tp.express.bonus, { emoji: "🚂", bond: "Trailblaze Silver Rail", spd: tp.express.spd, note: tp.express.spd ? `${tp.express.spd} SPD` : "crashes in at the start" }, 5), express: true });
  if (tp.robot) allies.push(helper("Belobog Robot", squadHit * tp.robot.bonus, { emoji: "🤖", bond: "Mr. Yang", spd: tp.robot.spd, note: `${tp.robot.mult}% base DMG` }, 4));
  // Elation: Aha takes part as an attacker; Elation Skills, Punchline and Certified Banger happen at their own times.
  const el = tp.elation;
  let scripted: NonNullable<FightIn["scripted"]> = [];
  let notes: NonNullable<FightIn["notes"]> = [];
  if (el.active && kind !== "Reward") {
    const ahaIndex = allies.length;
    allies.push({ name: "Aha", cost: 5, stars: 1, place: "on", hit: 0, spd: 0, maxHp: 1, mit: 0, lucky: 0, luckyDmg: 0, summon: { emoji: "🎭", bond: "Elation", spd: Math.round(el.ahaSpd), note: `${el.instants} Aha Instant${el.instants === 1 ? "" : "s"}`, scripted: true } });
    const idx = (uid?: number) => (uid === undefined ? ahaIndex : tp.per.findIndex((x) => x.uid === uid));
    // Elation Cartridge: more Elation and Elation DMG Amplification for the whole squad's Elation DMG.
    const cartridge = elationCartridge(tp.per.flatMap((x) => x.items));
    scripted = el.events.filter((e) => (e.kind === "hit" || e.kind === "lucky") && (e.amount ?? 0) > 0).map((e) => ({ t: e.t, ally: idx(e.uid), amount: e.amount! * ENGINE_ASSUMED.dmgScale * cartridge, lucky: e.lucky, text: e.text.replace(/: [\d.]+(?=$| \()/, ""), all: /all enemies/i.test(e.text) })).filter((x) => x.ally >= 0);
    notes = el.events.filter((e) => e.kind !== "hit" && e.kind !== "lucky").map((e) => ({ t: e.t, kind: e.kind as TlKind, text: e.text, punchline: e.punchline, turn: e.kind === "aha" ? ahaIndex : e.kind === "elation" ? idx(e.uid) : undefined }));
  }
  const { enemies, enemyNames, weak } = buildOpposition(opposition, rng, tp.rules?.enemyMult ?? 1);
  const input: FightIn = {
    allies, enemies, limit, boss,
    reviveCost: Math.max(0, (ctx.rank >= 3 ? 35 : 15) - (ctx.actionRecovery ? 10 : 0) - (tp.rules?.reviveCut ?? 0)),
    affixes: active,
    // Malevolent Smirk drains Punchline after enemy attacks: Elation DMG −20% (Punchline is simulated before the fight).
    scripted: active.includes("Malevolent Smirk") ? scripted.map((x) => ({ ...x, amount: x.amount * 0.8 })) : scripted, notes, idleItems: ctx.idleItems, summoned: tp.kits.reduce((n, k) => n + k.kit.summons.length, 0),
  };
  return { input, enemyNames, weak };
}
