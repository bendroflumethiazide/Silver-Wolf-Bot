/** Translate a calculated squad and its opposition into the engine's fight input. */
import { helperShare } from "./express";
import { elationCartridge } from "../combat";
import type { ElationIn } from "../elation";
import { ENGINE_ASSUMED, profileFactor, type FighterIn, type FightIn } from "../engine";
import { describeNode } from "./nodeContext";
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
  const { active } = opposition;
  // The node, described once from the opposition: its type, and the enemy classes it is fought against. The squad
  // (resolveSquad) was resolved against the same description, and buildOpposition below builds the same plan.
  const node = describeNode(opposition);
  // The fight runs on the effective countdown (base + affixes).
  const limit = opposition.countdown?.limit ?? null;
  // Defect 14: a countdown affix changes the clock and nothing else. Like enemy HP, the kit's reference fight is
  // measured over the node's own countdown, so Showdown Impending and Satisfying Brawl cannot resize anyone's hits
  // (2.0.1 measured over the changed limit: +20 Action Value at an Encounter made a kit with an Ultimate hit 8% lighter).
  const referenceLimit = opposition.countdown?.base ?? null;
  // Two different questions that 2.0.1 answered with one `boss` flag (defect 3):
  // - `bossEnemy`: is the squad fighting a Boss-class enemy? The kit's reference fight is shaped by that (one Boss, or
  //   a wave), with that class's SPD.
  // - `bossNode`: is this a Boss node? FightIn.boss is that and nothing else: the engine reads it only for Ultimate
  //   Instant, which the wiki gives to Boss nodes ("in boss fights, with less than one cycle left"). Each enemy's own
  //   class is EnemyIn.boss / EnemyIn.elite, which is what phases, Execute and Blazing Vengeance read.
  const { bossEnemy, bossNode } = node;
  // DMG_SCALE only makes the numbers read like the game's (a 1-cost hits for about a thousand); it scales DMG and enemy HP alike.
  // Nothing else is in it: 2.0.1 also multiplied every hit by a share of Pearl's Repellency, a defensive effect.
  const squadMult = ENGINE_ASSUMED.dmgScale;
  const fighter = (p: ResolvedFighter): FighterIn => {
    const ks = p.measurement;
    // ASSUMED existing conversion: offensive Strength × damage scale / measured kit factor.
    // The reference fight keeps its own clock. Purchased SPD and countdown affixes affect only the played turns.
    const factor = !ks ? 1 : ks.wiki ? ks.power / ks.scale : profileFactor(p.profile, {
      limit: referenceLimit, spd: p.referenceSpd, boss: bossEnemy, enemySpd: enemySpeed(opposition, bossEnemy ? "boss" : "normal"), energy: p.energy,
    }) / ks.scale;
    return {
      name: p.name, cost: p.cost, stars: p.combatStar, place: p.place, hit: (p.offense * squadMult) / factor, spd: p.spd,
      maxHp: (ENGINE_ASSUMED.allyHp.base + ENGINE_ASSUMED.allyHp.perCost * p.cost) * Math.max(0.3, 1 + p.defense.hp),
      mit: p.defense.mit, lucky: p.lucky, luckyDmg: p.luckyDmg, energy: p.energy, brk: p.brk, support: p.support,
      healingStrength: p.healingStrength, shieldStrength: p.shieldStrength,
      // The additive channels played bonuses are added to: the Strength and the DMG Amplification the character starts
      // with. Every character that fights gets them, whatever the squad has: a team effect's "DMG dealt" or "DMG
      // Amplification" (fight/teamEffects.ts) is added to the DMG Amplification here, like the Quintet Joint's, so it
      // combines with equipment as one more piece of equipment would. Until stage 2 they were passed only with the
      // Astral Express, the Quintet Joint or a timed rule, and a fight without one would have applied such a bonus to
      // a character with no DMG Amplification at all.
      ...(p.eligible ? { initial: { strength: 1 + p.stats[p.place] + p.stats.str, dmg: p.stats.dmg } } : {}),
      ...(p.slot !== undefined && { slot: p.slot }),
      items: p.items.length, plotArmor: p.plotArmor, profile: p.profile, idle: !p.eligible,
      // The character's own kit summons are fielded by the fight from `profile.summons` (fight/summons.ts). The squad
      // only adds what they are sized from: the ASSUMED helper share's base, the Summon Bond's multiplier, and the Max
      // HP the character has from their own page alone (a summon's hit sized from Max HP grows with the HP
      // Amplification the squad adds on top of it: SUMMONS_ASSUMED.hpDamage).
      ...(p.eligible && p.profile?.summons?.length ? { summons: {
        base: p.offense * squadMult, mult: tp.summons.find((m) => m.kit?.uid === p.uid)?.kit?.mult ?? 1,
        hp: (ENGINE_ASSUMED.allyHp.base + ENGINE_ASSUMED.allyHp.perCost * p.cost) * Math.max(0.3, 1 + p.ownHp),
      } } : {}),
    };
  };
  const allies = tp.per.map(fighter);
  // ASSUMED base DMG for Express and Robot as before: each eligible fighter
  // contributes its ordinary hit, already converted from its own offence and kit.
  // No display Strength and no helper's damage feeds another helper.
  const ordinary = allies.reduce((n, a) => n + (a.idle ? 0 : a.hit), 0);
  // ASSUMED: a helper has no character sheet, so it has no Lucky Strike Rate: its hits are never rolled. That goes
  // for Bond and kit summons, the Astral Express, the Belobog Robot and the Quintet Joint. (A summoned character,
  // `m.fighter` below, is resolved like any character and has the sheet's rate.)
  const helper = (name: string, hit: number, summon: NonNullable<FighterIn["summon"]>, cost = 3): FighterIn =>
    ({ name, cost, stars: 1, place: "on", hit, spd: 0, maxHp: 1, mit: 0, lucky: 0, luckyDmg: 0, summon });
  for (const m of tp.summons) {
    if (m.fighter) { allies.push(fighter(m.fighter)); continue; }
    // A kit's own summon is not a helper of this list: it has one actor, made from its owner's profile (defect 2).
    if (m.kit) continue;
    // Ordinary Bond shares are per 100 AV. Quintet already has a per-action share.
    const hit = m.power * squadMult;
    const f = helper(m.name, m.quintet || !m.spd ? hit : hit * 100 / m.spd, { emoji: m.emoji, bond: m.bond, spd: m.spd, note: m.note });
    if (m.quintet) f.quintet = m.quintet;
    allies.push(f);
  }
  const ex = tp.express;
  if (ex) {
    const note = ex.spd ? `${ex.spd} SPD` : ex.level ? "Warp at battle start" : "Whistle after Ultimate";
    allies.push({ ...helper("Astral Express", ordinary * ex.share, { emoji: "🚂", bond: "Trailblaze Silver Rail", spd: ex.spd, note, once: "store:express" }, 5), express: ex });
  }
  if (tp.robot) allies.push({ ...helper("Belobog Robot", ordinary * helperShare(tp.robot.mult), { emoji: "🤖", bond: "Mr. Yang", spd: tp.robot.spd, note: `${tp.robot.mult}% base DMG` }, 4), robot: true });
  // Elation. One Aha actor joins the fight: the Aha Instant's clock, and the Elation Bond's attacker when the Bond is
  // active. The Bond's contribution is named (`once`), so a second Aha claiming it would be rejected by the registry.
  // Everything Elation does is played by the engine from this fight's own events (elation.ts); nothing is sized here
  // except what a 100% Elation multiplier stands on:
  // - a character: their own offensive Strength (`offense`: page Strength × offensive bonuses) × the display scale;
  // - Aha, who has no Strength on the wiki: ASSUMED, the mean of the eligible fighters' offensive Strength.
  // SPD, Lucky Strike, HP and mitigation are in neither.
  let elation: ElationIn | undefined;
  if (tp.elation.active && !node.rewardNode) {
    const eligible = tp.per.filter((p) => p.eligible);
    const mmr = Object.fromEntries(tp.per.flatMap((p, i) => (p.hiddenMmr?.length ? [[i, p.hiddenMmr]] : [])));
    elation = {
      aha: allies.length, bond: tp.elation.bond,
      base: [...tp.per.map((p) => (p.eligible ? p.offense * ENGINE_ASSUMED.dmgScale : 0)), ...allies.slice(tp.per.length).map(() => 0)],
      ahaBase: eligible.length ? (eligible.reduce((n, p) => n + p.offense, 0) / eligible.length) * ENGINE_ASSUMED.dmgScale : 0,
      // Elation Cartridge: more Elation and Elation DMG Amplification for the whole squad's Elation DMG.
      cartridge: elationCartridge(tp.per.flatMap((x) => x.items)),
      ...(Object.keys(mmr).length ? { mmr } : {}),
    };
    // ASSUMED: Aha is a helper without a character sheet like the others above, so THEIR resolved Lucky Strike Rate is
    // 0: no base 5% (2.0.1 gave every Elation hit one). The Bond's listed Lucky Strike Rate by star is VERIFIED and
    // is added in the fight (elation.ts), so the Bond's Aha strikes at that rate alone. Aeon ★ Aha is a character
    // with a sheet and is resolved like any other (fight/squad.ts).
    allies.push({ name: "Aha", cost: 5, stars: 1, place: "on", hit: 0, spd: 0, maxHp: 1, mit: 0, lucky: 0, luckyDmg: 0,
      summon: { emoji: "🎭", bond: "Elation", spd: Math.round(tp.elation.ahaSpd), note: tp.elation.bond ? `${tp.elation.bond.star}★ Aha: Interplay of Tragicomedy in every Aha Instant` : "Aha Instant on every turn", ...(tp.elation.bond ? { once: "bond:Elation" } : {}) } });
    elation.base.push(0);
  }
  // Strength Through Setbacks: who the "Counter King" is. VERIFIED (the Counter Bond): "The on-field "Counter"
  // character with the most equipment becomes the "Counter King"". ASSUMED (rules.ts SETBACKS_ASSUMED): only while the
  // Bond is active, and of several with the most equipment the first in board order. Without one, the rule plays nothing.
  const counterBond = tp.rules?.setbacks ? tp.bonds.find((b) => b.bond.name.replace(/: .*$/, "") === "Counter") : undefined;
  let king = -1;
  if (counterBond) tp.per.forEach((p, i) => { if (p.eligible && p.place === "on" && counterBond.bond.members.includes(p.name) && (king < 0 || p.items.length > tp.per[king].items.length)) king = i; });
  const { enemies, enemyNames, weak } = buildOpposition(opposition, rng, tp.rules?.enemyMult ?? 1);
  const input: FightIn = {
    allies, enemies, limit, boss: bossNode,
    reviveCost: Math.max(0, (ctx.rank >= 3 ? 35 : 15) - (ctx.actionRecovery ? 10 : 0) - (tp.rules?.reviveCut ?? 0)),
    // Caught in Recollection is charged by the fight when a memosprite arrives. (2.0.1 passed the number of kit
    // summons here, memosprite or not, and all were charged at the start.) The count stays in the input, at 0, so
    // that a recorded fight input keeps its shape.
    affixes: active, idleItems: ctx.idleItems, summoned: 0,
    ...(tp.rules?.earlyPush ? { earlyPush: true } : {}),
    ...(tp.rules?.delayedReturns ? { delayedReturns: true } : {}),
    ...(tp.rules?.strengthInNumbers ? { strengthInNumbers: tp.rules.strengthInNumbers } : {}),
    ...(tp.rules?.setbacks && king >= 0 ? { setbacks: { king, ...tp.rules.setbacks } } : {}),
    ...(elation ? { elation } : {}),
  };
  return { input, enemyNames, weak, node };
}
