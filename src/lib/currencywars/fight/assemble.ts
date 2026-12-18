/** Translate a calculated squad and its opposition into the engine's fight input. */
import { elationCartridge, offenseMult, powerMult, zeroStats } from "../combat";
import { ENGINE_ASSUMED, profileFactor, type FighterIn, type FightIn } from "../engine";
import { kitScale, profileFor, profileOf, typicalMoves } from "../profiles";
import type { CwPack } from "../sim";
import type { TlKind } from "../timeline";
import { buildOpposition, enemySpeed, type OppositionContext } from "./opposition";
import { infoOf, SQUAD_WEIGHTS, type Placed, type SquadPower } from "./squad";

export interface AssemblyContext<P extends Placed = Placed> {
  placed: P[];
  squad: SquadPower;
  holders: ReadonlySet<number>;
  opposition: OppositionContext;
  rank: number;
  actionRecovery: boolean;
  idleItems: number;
}

export function assembleFight<P extends Placed>(pack: CwPack, ctx: AssemblyContext<P>, rng: () => number) {
  const { squad: tp, holders, opposition } = ctx;
  const { kind, limit, active } = opposition;
  const boss = kind === "Boss";
  const placed = ctx.placed.filter((x) => !x.u.npc);
  // DMG_SCALE only makes the numbers read like the game's (a 1-cost hits for about a thousand); it scales DMG and enemy HP alike.
  const squadMult = (1 + tp.elation.repellency * 0.5) * ENGINE_ASSUMED.dmgScale;
  const allies: FighterIn[] = placed.map((x) => {
    const per = tp.per.find((p) => p.uid === x.u.uid);
    const info = pack.info?.[x.u.name];
    const st = per?.stats ?? zeroStats();
    const hpAmp = (info?.hp[x.u.stars - 1] ?? 0) / 100;
    const spd = (info?.spd?.[x.u.stars - 1] ?? 0) / 100 + st.spd;
    const profile = profileFor(pack, x.u.name, x.u.stars, x.place, x.u.cost);
    // The kit's size against the typical one, and its growth with the star rating (profiles.kitScale).
    const ks = kitScale(pack, x.u.name, x.u.stars, x.place, x.u.cost);
    const pm = powerMult(st, x.place);
    const raw = per && pm > 0 ? (per.power * offenseMult(st, x.place)) / pm / (info ? 1 + hpAmp * SQUAD_WEIGHTS.hpWeight : 1) : 0;
    // With wiki numbers, `hit` is one 100%-of-ATK instance, sized so the kit deals Strength × scale in the reference
    // fight (area attacks then pay off against waves as written). Without, the kit keeps its shape and deals Strength × scale.
    const factor = ks.wiki ? ks.power / ks.scale : profileFactor(profile, { limit, spd, boss, enemySpd: enemySpeed(opposition, boss ? "boss" : "normal"), energy: st.energy }) / ks.scale;
    return { name: x.u.name, cost: x.u.cost, stars: x.u.stars, place: x.place, hit: (raw * squadMult) / factor, spd, maxHp: (ENGINE_ASSUMED.allyHp.base + ENGINE_ASSUMED.allyHp.perCost * x.u.cost) * Math.max(0.3, 1 + hpAmp + st.hp),
      mit: st.mit, lucky: st.lucky, luckyDmg: st.luckyDmg, energy: st.energy, brk: st.brk, support: st.support, items: x.u.items.length, plotArmor: holders.has(x.u.uid), profile, idle: !per || per.power <= 0 };
  });
  const squadHit = allies.reduce((n, a) => n + a.hit, 0);
  // Bond summons, the Astral Express and Mr. Yang's Belobog Robot fight alongside the squad: a helper's strength is per 100 Action Value, so a faster one hits lighter and more often.
  const helper = (name: string, powerPer100: number, summon: NonNullable<FighterIn["summon"]>, cost = 3): FighterIn => ({ name, cost, stars: 1, place: "on", hit: summon.spd ? (powerPer100 * 100) / summon.spd : powerPer100, spd: 0, maxHp: 1, mit: 0, lucky: 0, luckyDmg: 0, summon });
  for (const m of tp.summons) {
    if (m.character) { const info = infoOf(pack, m.character.name); const c = m.character; allies.push({ name: c.name, cost: c.cost, stars: c.stars, place: c.place, hit: m.power * squadMult, spd: (info?.spd?.[c.stars - 1] ?? 0) / 100, maxHp: (ENGINE_ASSUMED.allyHp.base + ENGINE_ASSUMED.allyHp.perCost * c.cost) * (1 + (info?.hp[c.stars - 1] ?? 0) / 100), mit: 0, lucky: 0, luckyDmg: 0, profile: profileOf(info, c.name, c.stars, c.place, c.cost, typicalMoves(pack)) }); }
    else allies.push(helper(m.name, m.power * squadMult, { emoji: m.emoji, bond: m.bond, spd: m.spd, note: m.note }));
  }
  if (tp.express.bonus > 0) allies.push(helper("Astral Express", squadHit * tp.express.bonus, { emoji: "🚂", bond: "Trailblaze Silver Rail", spd: tp.express.spd, note: tp.express.spd ? `${tp.express.spd} SPD` : "crashes in at the start" }, 5));
  if (tp.robot) allies.push(helper("Belobog Robot", squadHit * tp.robot.bonus, { emoji: "🤖", bond: "Mr. Yang", spd: tp.robot.spd, note: `${tp.robot.mult}% base DMG` }, 4));
  // Elation: Aha takes part as an attacker; Elation Skills, Punchline and Certified Banger happen at their own times.
  const el = tp.elation;
  let scripted: NonNullable<FightIn["scripted"]> = [];
  let notes: NonNullable<FightIn["notes"]> = [];
  if (el.active && kind !== "Reward") {
    const ahaIndex = allies.length;
    allies.push({ name: "Aha", cost: 5, stars: 1, place: "on", hit: 0, spd: 0, maxHp: 1, mit: 0, lucky: 0, luckyDmg: 0, summon: { emoji: "🎭", bond: "Elation", spd: Math.round(el.ahaSpd), note: `${el.instants} Aha Instant${el.instants === 1 ? "" : "s"}`, scripted: true } });
    const idx = (uid?: number) => (uid === undefined ? ahaIndex : placed.findIndex((x) => x.u.uid === uid));
    // Elation Cartridge: more Elation and Elation DMG Amplification for the whole squad's Elation DMG.
    const cartridge = elationCartridge(placed.flatMap((x) => x.u.items));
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
  return { input, placed, enemyNames, weak };
}
