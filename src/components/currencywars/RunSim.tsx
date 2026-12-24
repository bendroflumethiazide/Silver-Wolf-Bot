"use client";

import { ArrowDownToLine, CalendarDays, Lightbulb, Link2, Search, ThumbsUp, Coffee, Coins, Crown, Dices, Flag, Gift, Heart, Library, Lock, LockOpen, Package, Play, RefreshCw, Skull, Sparkles, Swords, Trash2, Trophy, Undo2, X, Zap, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { WolfComment } from "@/components/SilverWolf";
import { kvGet, kvSet } from "@/lib/db";
import { cycleText } from "@/lib/currencywars/fight/clock";
import { loadSavedRun } from "@/lib/currencywars/savedRun";
import {
  nextNode, ASSUMED, at, autoSpot, battle, buy, buyXp, chooseEnvironment, combineBag, deployed, enemyStrengthOf, equip, lineupValue, openOre, units,
  moveUnit, newRun, nodeKind, nodeKinds, objectives, pickEncounter, pickStrategy, pickSupply, rankGain, refresh, RULES, runBonds, sell, skipSupply, teamPower, teamSize,
  affixesOf, autoArrange, canSellItems, cardUses, countdownOf, gardenItem, gmAction, gmConsole, pickChoice, ODDS_TRIALS, isFrenzied, fightOdds, itemPrice, maxHpOf, strategyDifficultyOf, refreshCostOf, sellItem, toggleLock, unitPower, xpToNext, type NodeKind, type RunState, type Spot, type Unit, type Zone,
  ahaStats, choosePlotArmor, equipAha, gradeRulesOf, rerollEnvironments, rerollSupply, pickTea, placedBondStates, refreshStrategy, settle, useSwap as swapProtagonist,
} from "@/lib/currencywars/run";
import { boxOptions, ESCAPADE_ASSUMED, openBox, specialNode } from "@/lib/currencywars/escapade";
import { ENEMY_ASSUMED } from "@/lib/currencywars/enemies";
import { GRADE_LABEL } from "@/lib/currencywars/strategyGrades";
import { changeProtagonist, chooseProtagonist, PLOT_ARMOR_CONFIG, PLOT_ARMOR_RULES, plotOf, refreshPlot, selectionNode } from "@/lib/currencywars/plotArmor";
import { specialItem } from "@/lib/currencywars/specialItems";
import { buyTsr, refreshTsr, TSR_ASSUMED, TSR_BOND, TSR_RULES } from "@/lib/currencywars/trailblazeStore";
import { companionOf } from "@/lib/currencywars/voyageCompanions";
import { CompanionCard, CompanionCollection, CompanionReveal, TeaBreakPanel, useCollection } from "./Escapade";
import { PlotArmorPanel, PlotArmorStatus } from "./PlotArmor";
import { TrailblazeStorePanel } from "./TrailblazeStore";
import { craftableNow, fillUnknown, gearMark, gearNeeds, type GearTarget } from "@/lib/currencywars/gear";
import { isOre, itemKind, ORE_DROP_ODDS, ORE_REWARDS, ORE_TIERS } from "@/lib/currencywars/items";
import type { CwPack } from "@/lib/currencywars/sim";
import { BattleView } from "./BattleView";
import { CharacterSheet } from "./CharacterSheet";
import { CharacterCard } from "./CharacterCard";
import { ElationPanel } from "./Elation";
import { ADVANTAGE_KEY, loadLayout } from "./AdvantageLayout";
import { payRun } from "@/lib/currencywars/advantage";
import { RecommendedGear } from "./RecommendedGear";
import { ItemDetail } from "./ItemDetail";
import { Badge, Button, cx, Modal, Notice, Panel } from "../ui";
import { BondList, BondMembers, CharCard, COST_CARD, CwImg, ItemIcon, OddsBar, Portrait, WhoFaces } from "./shared";
import { BondTracker, TrackMark, useTracked } from "./tracking";
import { useSimple, Verbose } from "./simple";
import { affix } from "@/lib/currencywars/affixes";
import { advise, adviceEffect, type AdviceReport } from "@/lib/currencywars/advisor";

const RUN_KEY = "cwRun";
const NODE_ICON: Record<NodeKind, LucideIcon> = { Reward: Gift, Strategy: Flag, Combat: Swords, Supply: Package, Encounter: Dices, Boss: Skull };
const NODE_LABEL: Record<NodeKind, string> = { Reward: "Reward", Strategy: "Strategy + Combat", Combat: "Combat", Supply: "Supply", Encounter: "Encounter", Boss: "Boss" };
const RARITY_CARD = { Silver: "border-slate-300/50 from-slate-400/20", Gold: "border-amber-300/60 from-amber-400/20", Prismatic: "border-fuchsia-300/60 from-fuchsia-400/20 via-cyan-400/10" } as const;
const newSeed = () => Math.random().toString(36).slice(2, 8);
/** What a drag carries between the board, the bench, Items and the shop. */
const DND = "application/x-currency-wars";
type Drag = { kind: "unit"; zone: Zone; index: number } | { kind: "item"; index: number } | { kind: "shop"; index: number };
const dragStart = (e: React.DragEvent, d: Drag) => { e.dataTransfer.setData(DND, JSON.stringify(d)); e.dataTransfer.effectAllowed = "move"; };
const dragOver = (e: React.DragEvent) => { if (e.dataTransfer.types.includes(DND)) e.preventDefault(); };
const dragData = (e: React.DragEvent): Drag | null => { try { return JSON.parse(e.dataTransfer.getData(DND)) as Drag; } catch { return null; } };
/** A shareable link that starts the same run: same seed, same rank (same shops, offers, opponents and luck). */
const challengeLink = (seed: string, rank: string) => `${window.location.origin}${window.location.pathname}?seed=${encodeURIComponent(seed)}&rank=${encodeURIComponent(rank)}`;

type Sel = { kind: "unit"; spot: Spot } | { kind: "item"; index: number } | null;

function Setup({ pack, onStart }: { pack: CwPack; onStart: (rank: string, seed: string) => void }) {
  const steps = useMemo(() => pack.difficulty ?? [], [pack.difficulty]);
  const [rank, setRank] = useState(steps[0]?.id ?? "A0-1");
  const [seed, setSeed] = useState(newSeed);
  const ranks = [...new Set(steps.map((d) => d.rank))];
  const step = steps.find((d) => d.id === rank);
  /** A challenge link (?seed=…&rank=…) fills the form in. */
  const [fromLink, setFromLink] = useState(false);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const s = q.get("seed"), r = q.get("rank");
    if (s) { setSeed(s.slice(0, 24)); setFromLink(true); }
    if (r && steps.some((d) => d.id === r)) setRank(r);
  }, [steps]);
  return (
    <Panel title="New run">
      <Verbose><ol className="mb-4 grid gap-2 text-sm sm:grid-cols-3">
        {[
          ["1. Pick an Investment Environment", "A buff for the whole run."],
          ["2. Build your squad", "Buy, merge 3 copies into stars, deploy On-/Off-Field, equip items."],
          ["3. Clear 3 planes", "Each ends in a boss. Lose a fight, lose squad HP. 0 HP ends the run."],
        ].map(([t, d]) => <li key={t} className="rounded-lg border border-line p-2.5"><b className="block text-text">{t}</b><span className="text-xs text-muted">{d}</span></li>)}
      </ol></Verbose>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs text-muted">Difficulty
          <select value={rank} onChange={(e) => setRank(e.target.value)} aria-label="Difficulty">
            {ranks.length ? ranks.map((r) => <optgroup key={r} label={r}>{steps.filter((d) => d.rank === r).map((d) => <option key={d.id} value={d.id}>{d.id}</option>)}</optgroup>) : <option value="A0-1">A0-1</option>}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">Seed
          <span className="flex gap-1"><input value={seed} onChange={(e) => setSeed(e.target.value.slice(0, 24))} aria-label="Seed" className="w-28" /><Button size="sm" variant="ghost" onClick={() => setSeed(newSeed())} aria-label="New seed"><Dices size={14} /></Button></span>
        </label>
        <Button variant="primary" onClick={() => onStart(rank, seed || newSeed())}><Play size={15} /> Start run</Button>
        <Button variant="ghost" onClick={() => { setSeed(`daily-${new Date().toISOString().slice(0, 10)}`); setFromLink(false); }} title="The same seed for everyone today (UTC)"><CalendarDays size={14} /> Daily challenge</Button>
      </div>
      <p className="mt-2 text-xs text-faint">{fromLink ? "Challenge seed from a link: " : ""}A seed fixes the whole run (companion, shops, offers, opponents, luck). Share a seed and rank and anyone can play the same run.</p>
      {step && <p className="mt-3 text-xs text-muted">{step.rank}, step {step.id}: enemies get +{step.planes.map((p) => `${p.hp}%`).join(" / ")} HP on planes 1/2/3.{step.effects.length ? ` ${step.effects.join(" ")}` : ""}</p>}
    </Panel>
  );
}

function Hud({ run }: { run: RunState }) {
  const kinds = nodeKinds(run.plane, run);
  const plotAt = (PLOT_ARMOR_RULES.planes as readonly number[]).includes(run.plane) && !plotOf(run).done.includes(run.plane) ? selectionNode(run, run.plane) : -1;
  const comp = run.escapade ? companionOf(run.escapade.companion) : undefined;
  const need = xpToNext(run.level);
  return (
    <div className="glass space-y-3 p-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <span className="font-semibold">Plane {run.plane + 1}<span className="text-faint">/3</span></span>
        <ol className="flex flex-wrap gap-1" aria-label="Nodes on this plane">
          {kinds.map((k, i) => {
            const real = i === run.node ? nodeKind(run) : nodeKind({ ...run, node: i });
            const special = real === "Reward" && i >= run.node ? specialNode({ ...run, node: i }) : null;
            const Icon = special === "teaBreak" ? Coffee : special === "treasury" ? Library : NODE_ICON[real];
            const label = special === "teaBreak" ? "Backstage Tea Break" : special === "treasury" ? "Pearliefin's Treasury" : NODE_LABEL[real];
            return (
              <li key={i} title={`${i + 1}. ${label}${i === plotAt ? " · Plot Armor selection" : ""}${isFrenzied(run, i) ? " · Frenzied (enemies enhanced)" : ""}`} className={cx("relative flex h-7 w-7 items-center justify-center rounded-md border", isFrenzied(run, i) && i >= run.node && "ring-2 ring-red-500/80", i < run.node ? "border-line text-faint opacity-50" : i === run.node ? "border-cyan bg-cyan/15 text-cyan" : "border-line text-muted", real === "Boss" && i >= run.node && "border-rose-400/60 text-rose-300", special && "border-amber-300/60 text-amber-300")}>
                <Icon size={14} aria-hidden /><span className="sr-only">{label}{i === run.node ? " (now)" : ""}{i === plotAt ? ", Plot Armor selection" : ""}</span>
                {i === plotAt && i >= run.node && <Crown size={10} className="absolute -right-1 -top-1 text-fuchsia-300" aria-hidden />}
              </li>
            );
          })}
        </ol>
        <Badge tone="violet">{run.rank}</Badge>
        {comp && <span className="flex items-center gap-1 text-xs text-muted" title="Voyage Companion"><span aria-hidden>{comp.emoji}</span>{comp.name}</span>}
      </div>
      <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-5">
        <span className="cw-pill" title="Squad HP">
          <span className="flex items-center gap-1.5"><Heart size={15} className="text-rose-400" /> <b>{run.hp}</b><span className="text-faint">/{maxHpOf(run)}</span></span>
          <Meter value={run.hp / maxHpOf(run)} tone={run.hp / maxHpOf(run) > 0.5 ? "bg-emerald-400" : run.hp / maxHpOf(run) > 0.25 ? "bg-amber-400" : "bg-rose-500"} label="Squad HP" />
        </span>
        <span className="cw-pill" title="Gold Coins"><span className="flex items-center gap-1.5"><CwImg kind="resource" name="Gold Coin" size={18} fallback={<Coins size={15} className="text-amber-300" />} /> <b className="text-amber-100">{run.gold}</b> gold</span><span className="text-[10px] text-faint">interest +{Math.min(run.interestCap, Math.floor(run.gold / RULES.interestPer))}</span></span>
        <span className="cw-pill" title="Store level"><span className="flex items-center gap-1.5">Lv.<b>{run.level}</b>{need > 0 && <span className="text-xs text-faint">{run.xp}/{need} XP</span>}</span>{need > 0 && <Meter value={run.xp / need} tone="bg-sky-400" label="Experience" />}</span>
        <span className="cw-pill" title="Characters deployed"><span className="flex items-center gap-1.5"><Swords size={14} className="text-cyan" /> {deployed(run).length}/{teamSize(run)} deployed</span></span>
        <span className="cw-pill" title="Winning streak"><span className="flex items-center gap-1.5">Streak <b className={run.streak >= 3 ? "text-amber-200" : ""}>{run.streak}</b></span></span>
        {run.tsr && <span className="cw-pill" title="Trailblaze Power"><span className="flex items-center gap-1.5"><CwImg kind="resource" name="Trailblaze Power" size={18} fallback={<Zap size={14} className="text-amber-300" />} /> <b>{run.tsr.tp}</b> TP</span></span>}
        {plotOf(run).holders.some((h) => !h.disabled) && <span className="flex items-center gap-1.5" title="Plot Armor holders"><Crown size={14} className="text-fuchsia-300" /> {plotOf(run).holders.filter((h) => !h.disabled).map((h) => h.name).join(", ")}</span>}
      </div>
      <AffixList run={run} />
    </div>
  );
}

/** A thin progress bar (squad HP, experience). */
function Meter({ value, tone, label }: { value: number; tone: string; label: string }) {
  const v = Math.max(0, Math.min(1, value));
  return <span className="mt-1 block h-1 overflow-hidden rounded-full bg-white/10" role="meter" aria-label={label} aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100}><span className={cx("block h-full rounded-full transition-[width]", tone)} style={{ width: `${v * 100}%` }} /></span>;
}

/** This run's enemy affixes (from A2): names as chips, effects on tap. Disabled ones are struck through. */
function AffixList({ run }: { run: RunState }) {
  if (!run.affixes?.length) return null;
  const on = affixesOf(run).active;
  return (
    <details className="text-xs" aria-label="Enemy affixes">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-rose-300">Affixes</span>
        {run.affixes.map((a) => <span key={a} className={cx("rounded border px-1.5 py-0.5 text-[10px]", on.includes(a) ? "border-rose-400/50 bg-rose-500/10 text-rose-100" : "border-white/10 text-faint line-through")}>{a}</span>)}
        <span className="text-[10px] text-faint">tap for effects</span>
      </summary>
      <ul className="mt-1.5 space-y-1">
        {run.affixes.map((a) => { const d = affix(a); return <li key={a} className={on.includes(a) ? "text-muted" : "text-faint line-through"}><b className="text-text">{a}:</b> {d?.text}{d?.approx && <span className="text-faint"> (Simulator: {d.approx}.)</span>}</li>; })}
      </ul>
    </details>
  );
}

function UnitTile({ u, place, pack, selected, onClick, label, crowned, turbulence, index, onDropData }: { u: Unit | null; place: Zone; pack: CwPack; selected: boolean; onClick: () => void; label: string; crowned?: boolean; turbulence?: boolean; index: number; onDropData?: (d: Drag) => void }) {
  // Drag a character to a slot (move or swap); drop equipment or a shop card on a slot. Tapping still works everywhere.
  const dnd = onDropData ? { onDragOver: dragOver, onDrop: (e: React.DragEvent) => { e.preventDefault(); const d = dragData(e); if (d) onDropData(d); } } : {};
  if (turbulence && !u) return <button type="button" onClick={onClick} {...dnd} aria-label={`${label} (Black Hole Turbulence Slot)`} title="Black Hole Turbulence Slot: whoever stands here changes into another character of the same cost at the next node." className={cx("aspect-square min-w-0 rounded-lg border border-dashed border-violet-400/80 bg-violet-500/10", selected && "ring-2 ring-cyan")} />;
  if (!u) return <button type="button" onClick={onClick} {...dnd} aria-label={label} className={cx("aspect-square min-w-0 rounded-lg border border-dashed transition", selected ? "border-cyan bg-cyan/10" : "border-line/70 hover:border-cyan/50")} />;
  const idle = place !== "bench" && unitPower(u, place, pack) === 0;
  return (
    <button type="button" onClick={onClick} aria-label={`${label}: ${u.stars}-star ${u.name}`} aria-pressed={selected} {...dnd}
      draggable={!!onDropData} onDragStart={(e) => dragStart(e, { kind: "unit", zone: place, index })}
      className={cx("relative flex aspect-square min-w-0 flex-col items-center justify-center rounded-lg border bg-gradient-to-b p-0.5 transition", u.npc ? "border-line bg-white/[0.03]" : COST_CARD[u.cost] ?? COST_CARD[1], selected ? "!border-cyan ring-2 ring-cyan" : idle ? "!border-rose-400/70" : "hover:brightness-125")}>
      <span className="absolute left-1 top-0.5 text-[9px] leading-none text-amber-300 drop-shadow">{"★".repeat(u.stars)}</span>
      {crowned && <Crown size={11} className="absolute left-0.5 bottom-0.5 text-fuchsia-300" aria-label="Plot Armor" />}
      {turbulence && <span className="absolute inset-0 rounded-lg ring-2 ring-violet-400/70" title="Black Hole Turbulence Slot" aria-hidden />}
      <Portrait name={u.name} cost={u.cost} size={34} className="!ring-1" />
      <span className="mt-0.5 w-full truncate text-[9px] leading-tight">{u.name}</span>
      {u.items.length > 0 && <span className="absolute bottom-0.5 right-0.5 flex gap-px">{u.items.map((it, i) => <ItemIcon key={i} pack={pack} name={it} size={9} />)}</span>}
      {idle ? <span className="absolute right-0.5 top-0.5 rounded bg-rose-500/80 px-0.5 text-[8px] font-bold">IDLE</span> : <TrackMark pack={pack} name={u.name} items={u.items} />}
    </button>
  );
}

function RewardBreakdown({ run }: { run: RunState }) {
  const payments = run.last?.payments;
  if (!payments?.length) return null;
  return (
    <details className="text-xs sm:col-span-3">
      <summary className="cursor-pointer text-muted">Reward breakdown</summary>
      <ul className="mt-2 space-y-1">{payments.map((p, i) => <li key={i}>
        <b>{p.source}</b> · {[
          p.gold && `${p.gold} gold`, p.xp && `${p.xp} XP`, p.hp && `${p.hp > 0 ? "+" : ""}${p.hp} HP`, p.tp && `${p.tp} TP`,
          ...p.items ?? [], ...p.consumed?.map((x) => `used ${x}`) ?? [],
          ...p.equipped?.map((x) => `${x.count} × ${x.name} equipped`) ?? [],
          ...p.characters?.map((x) => `${x.count} × ${x.name} (one-star copies)`) ?? [],
        ].filter(Boolean).join(" · ")}
      </li>)}</ul>
    </details>
  );
}

/** The plain disclaimer every estimate carries (preparation strip, its explanation and the fight report). */
export const UNCHECKED = "This simulator has not been checked against real Currency Wars fights.";

const pct = (x: number) => `${Math.round(x)}%`;

type Factors = ReturnType<typeof enemyStrengthOf>["factors"];
const STAT = { atk: "ATK", hp: "HP", spd: "SPD" } as const;

/** One enemy stat boost and where it comes from (enemies.ts boostOrigin): the wiki's own row, or what the simulator
 * made of it. The HP one is the boost before the ASSUMED exponent; `hpPair` adds what the fight applies. */
export function boostLabel(f: Factors, k: keyof typeof STAT): string {
  const o = f.origin, used = `${STAT[k]} +${pct(f.boost[k])}`;
  switch (o.source[k]) {
    case "listed": return `${used} on the wiki`;
    case "corrected": return `${used} (the wiki lists +${pct(o.listed![k])}; corrected by the simulator, ASSUMED)`;
    case "between": return `${used} (between the wiki's levels ${o.from} and ${o.to}, ASSUMED)`;
    case "beyond": return `${used} (past the wiki's last level ${o.from}, extended, ASSUMED)`;
    case "first": return `${used} (the wiki's first level, ${o.to}, ASSUMED)`;
    case "none": return `${used} (no wiki table in this data, ASSUMED)`;
  }
}
export const hpPair = (f: Factors) => `${boostLabel(f, "hp")}, +${pct(f.appliedHp)} applied (ASSUMED)`;

/** What a report's strength, enemy and win chance are. A report from 3.0.0 on (`estimates`) replayed its fight
 * knowing the Trotter result (run.ts battle → fightOdds with knownTrotter); a 2.0.1 report is shown as it was saved. */
export function reportBasis(r: NonNullable<RunState["last"]>): string {
  if (!r.estimates) return "Estimate saved by an older version of this simulator, shown as it was saved.";
  const mult = ESCAPADE_ASSUMED.trotterMult;
  const enemy = r.trotter
    ? `Enemy ${Math.round(r.enemy)}: the preparation page's ${Math.round(r.enemy / mult)} × ${mult} for Trotters (ASSUMED).`
    : `Enemy ${Math.round(r.enemy)}: the same as on the preparation page.`;
  return `The result is the one fight that was played. Win chance: the share of ${ODDS_TRIALS} simulated replays of this fight won, all ${r.trotter ? "with Trotters, as this fight had them" : "without Trotters, as this fight had none"}. ${enemy}`;
}

/** Before a fight: how the enemy and win chance are estimated. Rendered in Simple Mode too (collapsed). `fights` is null
 * when nothing was simulated: a Reward node (always cleared) or a board with nobody deployed. */
function EstimateNotes({ factors: f, enemy, fights, kind }: { factors: Factors; enemy: number; fights: ReturnType<typeof fightOdds> | null; kind: NodeKind }) {
  return (
    <div className="text-[11px] text-faint">
      <p data-testid="estimates-disclaimer">Simulator estimates. {UNCHECKED}</p>
      <details>
        <summary className="cursor-pointer text-muted">How these estimates work</summary>
        <ul className="mt-1 list-disc space-y-0.5 pl-4">
          {kind === "Reward"
            ? <li data-testid="win-basis">A Reward node is always cleared: its 100% is the node&apos;s rule, not a simulated estimate.</li>
            : fights
              ? <li data-testid="win-basis">Win chance: the share of {ODDS_TRIALS} simulated replays of this fight won ({Math.round(fights.win * ODDS_TRIALS)} of {ODDS_TRIALS}). Each replay plays the next fight turn by turn in this simulator with different luck, and rolls any Trotter chance on its own, because the real roll stays hidden until the battle. The fight report replays it again knowing whether Trotters came.</li>
              : <li data-testid="win-basis">No win chance yet: nobody is deployed, so there is no fight to simulate. Deploy at least one character.</li>}
          <li>Enemy {Math.round(enemy)}: what this simulator expects of a typical board at this node, scaled by enemy difficulty level {f.level}. Its stat boosts: {boostLabel(f, "atk")}; {boostLabel(f, "spd")}; <span data-testid="hp-boost">{hpPair(f)}</span>. The HP boost is applied as (1 + boost)^{ENEMY_ASSUMED.hpExponent}, because this simulator&apos;s economy does not grow strength the way the real game does. Enemy base ATK, SPD and the HP split between enemies are ASSUMED too.</li>
          <li>{UNCHECKED} Treat every number here as this simulator&apos;s guess.</li>
        </ul>
      </details>
    </div>
  );
}

function Report({ run, pack, onNext }: { run: RunState; pack: CwPack; onNext: () => void }) {
  const r = run.last!;
  const income = r.gold.base + r.gold.streak + r.gold.interest + r.gold.drops;
  const total = r.payments?.reduce((n, p) => n + (p.gold ?? 0), 0) ?? income;
  const xp = r.payments?.reduce((n, p) => n + (p.xp ?? 0), 0) ?? r.xp;
  return (
    <Panel title={<span className={r.won ? "text-ok" : "text-bad"}>{r.kind === "Reward" ? "Reward node cleared" : r.won ? "Node cleared" : "Not cleared in time"}</span>} actions={<Button variant="primary" size="sm" onClick={onNext}>Next node →</Button>}>
      <div className="grid gap-3 text-sm sm:grid-cols-3">
        <div><p className="text-xs text-muted">Fight</p><p>{r.opponent || "Enemies"}{r.enemies.length ? <span className="block text-xs text-faint">{r.enemies.join(", ")}</span> : null}</p>
          {r.kind !== "Reward" && <>
            <p className="mt-1 text-xs text-muted">Estimated strength {Math.round(r.power)} vs {Math.round(r.enemy)} · estimated win chance {Math.round(r.chance * 100)}%</p>
            <p data-testid="report-estimates" className="mt-1 text-[11px] text-faint">{reportBasis(r)} {UNCHECKED}</p>
          </>}</div>
        <div><p className="text-xs text-muted">Gold +{total}</p><p className="text-xs">Base {r.gold.base} · streak {r.gold.streak} · interest {r.gold.interest}{r.gold.drops ? ` · drops ${r.gold.drops}` : ""}{total !== income ? ` · other ${total - income}` : ""}</p>{r.item && <p className="mt-1 flex items-center gap-1 text-xs">Dropped <ItemIcon pack={pack} name={r.item} size={12} /> {r.item}</p>}
          {r.ores && r.ores.length > 0 && <p className="mt-1 flex flex-wrap items-center gap-1 text-xs">Ores: {r.ores.map((o, i) => <span key={i} className="inline-flex items-center gap-1"><ItemIcon pack={pack} name={o} size={11} />{o.replace(" Crystal Ore", "")}</span>)} <span className="text-faint">(in Items: tap to open)</span></p>}</div>
        <div><p className="text-xs text-muted">Squad</p><p className="text-xs">{!r.won && `Cleared ${Math.round(r.cleared * 100)}%. `}{r.hpLost ? `−${r.hpLost} squad HP.` : "No HP lost."} +{xp} XP.</p>
          {r.combat && <p className="text-xs text-muted">{r.combat.kills} defeated · {r.combat.falls} falls{r.combat.avLeft !== null && ` · ${Math.floor(r.combat.avLeft)} AV left`}</p>}
          {r.saved && <p className="mt-1 text-xs text-ok">Woof Woof Dan turned this failed fight into a Perfect Clear!</p>}
          {r.trotter && <p className="mt-1 text-xs text-amber-200">Trotters! (Bubble Wolf) Easier fight{r.won && ", extra ore"}.</p>}
          {r.elation && <p className="mt-1 text-xs text-[#ffb3a5]">Elation: {r.elation.instants} Aha Instant{r.elation.instants === 1 ? "" : "s"} (Aha SPD {r.elation.ahaSpd}), Punchline {r.elation.punchlineStart} → {r.elation.punchlinePeak}, {r.elation.luckyStrikes} Lucky Strike{r.elation.luckyStrikes === 1 ? "" : "s"}, {r.elation.damage === undefined ? `about ${Math.round(r.elation.share * 100)}% of the squad's strength (an estimate from an older version)` : `${r.elation.damage.toLocaleString()} Elation DMG (${Math.round(r.elation.share * 100)}% of the squad's DMG)`}{r.elation.hiddenMmr !== undefined ? `, Hidden MMR ${r.elation.hiddenMmr}` : ""}{r.elation.ore ? ", Aha dropped a crystal ore" : ""}.</p>}
          {r.express && <p className="mt-1 text-xs text-amber-200">Astral Express: {r.express.collisions} collision{r.express.collisions === 1 ? "" : "s"}{r.express.bonus !== undefined ? ` (older estimate, +${Math.round(r.express.bonus * 100)}% strength)` : ` · ${r.express.rail} Light Rail stacks · +${r.express.fuel} TP from Fuel`}.</p>}
          {run.tsr && <p className="mt-1 text-xs text-muted">Trailblaze Power now {run.tsr.tp}.</p>}</div>
        <RewardBreakdown run={run} />
      </div>
    </Panel>
  );
}

function Summary({ run, pack, onNew }: { run: RunState; pack: CwPack; onNew: () => void }) {
  const goals = objectives(run, pack);
  const cleared = run.result === "cleared";
  return (
    <Panel title={<span className="flex items-center gap-2">{cleared ? <Trophy size={16} className="text-gold" /> : <Skull size={16} className="text-bad" />}{cleared ? `Run cleared with ${run.hp} squad HP` : "Run over"}</span>} actions={<Button variant="primary" size="sm" onClick={onNew}>New run</Button>}>
      <div className="grid gap-4 text-sm md:grid-cols-2">
        <div className="space-y-1">
          {cleared && <p>Rank: <b className="text-cyan">+{rankGain(run)}</b> step{rankGain(run) === 1 ? "" : "s"} (70+ HP → 3, 40+ → 2, else 1).</p>}
          <p className="text-muted">Wins {run.stats.wins} · losses {run.stats.losses} · best streak {run.stats.bestStreak}</p>
          <p className="text-muted">Gold earned {run.stats.goldEarned} (interest {run.stats.interest}) · refreshes {run.stats.refreshes} · XP bought {run.stats.xpBought}×</p>
          <p className="text-muted">Level {run.level} · lineup value {lineupValue(run)} gold</p>
          {run.environment && <p className="text-muted">Environment: {run.environment.name}</p>}
          {run.strategies.length > 0 && <p className="text-muted">Strategies: {run.strategies.map((s) => s.name).join(", ")}</p>}
        </div>
        <div>
          <p className="mb-1 text-xs text-muted">Expected Profit goals this run {cleared ? "meets" : "would meet on a clear"}:</p>
          <ul className="space-y-1 text-xs">{goals.map((g) => <li key={g.label} className={cx("flex justify-between gap-2", g.done ? "text-ok" : "text-faint")}><span>{g.done ? "✓" : "·"} {g.label}</span>{g.value && <span>{g.value}</span>}</li>)}</ul>
        </div>
      </div>
    </Panel>
  );
}

function Rules() {
  const lv = Object.entries(ASSUMED.levelXp).map(([l, x]) => `${l}→${Number(l) + 1}: ${x}`).join(", ");
  return (
    <Notice title="How this simulator works">
      <p className="font-medium text-text">From the wiki and the game (Version 4.7):</p>
      <ul className="mb-2 list-disc pl-4">
        <li>Node order per plane, Action Value ({RULES.actionValue.map((a) => a.join("/")).join(", ")}), squad HP 100, HP lost on a failed node {RULES.hpLoss.map((a) => a.join("/")).join(", ")} (combat/boss) plus more the less you cleared.</li>
        <li>Interest: 1 gold per {RULES.interestPer} you hold, up to {RULES.interestCap}. Refresh {RULES.refreshCost} gold, Experience {RULES.xpCost} gold, store auto-refreshes each node unless locked.</li>
        <li>Shop odds by level, 3 copies merge into the next star, 3 items per character, 2 basic items combine by the wiki recipe table.</li>
        <li>Supply: 1 of 5 characters carrying a basic item. Strategies after the first fight of each plane; Gold/Prismatic raise enemy difficulty. Encounters from Jade Steel (A2). 3 random opponents, one boss per plane.</li>
        <li>Characters placed in the wrong position don&apos;t act (shown as IDLE); each character&apos;s On-/Off-Field Strength by star comes from their wiki page.</li>
        <li>Emblems put their wearer in that Bond and count toward it; Red/Blue Gem + a basic item makes an Emblem; owning a Wealth Gem raises the team size by 1. Ore strategies (Prismatic Ore, Bursting Ore, Cracked Quartz, Gold Miner) work as written.</li>
      </ul>
      <p className="font-medium text-text">Version 4.7 mechanics (wiki-verified):</p>
      <ul className="mb-2 list-disc pl-4">
        <li>Trailblaze Silver Rail: after each combat, {TSR_RULES.income.map(([c, v]) => `${v} TP at ${c}`).join(", ")}. Store names, texts and prices as listed; Express Enhancements +{TSR_RULES.enhancementStep} and Components +{TSR_RULES.componentStep} per purchase; level 6 adds Components; level 10 gives 500 TP and Forward IV; spending 500 TP unlocks King Pom-Pom.</li>
        <li>Escapade: one of 11 random Voyage Companions per run, each with the wiki&apos;s effects; Backstage Tea Break replaces the Reward Node before the boss for companions that have one.</li>
        <li>Plot Armor: two protagonists from deployed characters (Plane 1 and Plane 2 bosses), first paid refreshes 1 gold; Plot Armor Procurement, Early Entrance (nodes 1-6 / 2-4), Refresh Chain(+), New Cast Performance, It&apos;s A Wrap; Roll-Call 5 gives Imagenae: Plot Armor and 7 boosts holders by 100% strength and 50% SPD; the five Plot Armor Bonds.</li>
      </ul>
      <p className="font-medium text-text">Not published, so guessed here:</p>
      <ul className="list-disc pl-4">
        <li>Base gold {ASSUMED.baseIncome} per fight, streak bonus {ASSUMED.streakBonus.join("/")}, Reward drops {ASSUMED.rewardGold.join("–")} gold, sell price = what you paid.</li>
        <li>{ASSUMED.xpPerBuy} XP per purchase, {ASSUMED.xpPerBattle} XP per fight, start at level {ASSUMED.startLevel}, deploy = level, XP to level up {lv} (the 84 matches the game).</li>
        <li>Crystal Ores: tiers White, Blue, Gold and Prismatic are real, and ores hold gold, characters or equipment, but what&apos;s inside isn&apos;t published. Here: {ORE_TIERS.map((t) => `${t}: ${ORE_REWARDS[t].map((r) => r.label).join(" / ")}`).join("; ")}. Reward nodes drop {ASSUMED.rewardOres} ores (plane 1 odds {ORE_DROP_ODDS[0].map((x) => `${Math.round(x * 100)}%`).join("/")}).</li>
        <li>4.7: Trailblaze Store unlock levels (other than 2/4/6/10), {TSR_ASSUMED.stockSlots} goods in stock refreshed after each combat, &quot;Others&quot; priced in gold; Plot Armor chosen at the boss node by default, {PLOT_ARMOR_CONFIG.cheapRefreshes} paid refreshes at 1 gold then +{PLOT_ARMOR_CONFIG.escalation} each, and the non-Bond Plot Armor options (the wiki has no list); missing companion numbers (each says so on its card).</li>
        <li>Up to {ASSUMED.onFieldSlots} On-Field slots. Data check lists the parts of each Environment or Strategy that the run parser could not read.</li>
        <li>Battles are played turn by turn (Action Value, Energy, Toughness, waves, boss phases). The roster audit shows which parts of each wiki ability the fight uses. Assumptions include how HP and DEF scaling compare with ATK, how often a Follow-Up ATK triggers, a typical attack for moves the page leaves out, and how enemy HP grows. Win chance is the share of {ODDS_TRIALS} replays of the same fight won; before a fight each replay rolls any Trotter chance itself, and the fight report replays it knowing whether Trotters came. The wiki&apos;s enemy HP boost is applied as (1 + boost)^{ENEMY_ASSUMED.hpExponent} (ASSUMED). {UNCHECKED}</li>
      </ul>
    </Notice>
  );
}

export function RunSim({ pack }: { pack: CwPack }) {
  const [run, setRun] = useState<RunState | null | undefined>(undefined);
  const [sel, setSel] = useState<Sel>(null);
  /** An equipped item whose details are open. */
  const [peek, setPeek] = useState<string | null>(null);
  /** A Bond whose members are shown (from a selected character's Bond tags). */
  const [bondPeek, setBondPeek] = useState<string | null>(null);
  /** The character whose full sheet (stats, abilities) is open. */
  const [sheet, setSheet] = useState<{ name: string; stars: number; items: string[]; place: Zone } | null>(null);
  /** The fight being watched (by tick), so a reload shows the result instead of replaying. */
  const [watching, setWatching] = useState<number | null>(null);
  /** Earlier boards of this preparation phase, for Undo. */
  const history = useRef<RunState[]>([]);
  const [undoable, setUndoable] = useState(0);
  /** The advisor's last answer, and the board it was for. */
  const [advice, setAdvice] = useState<{ at: RunState; report: AdviceReport } | null>(null);
  const [copied, setCopied] = useState(false);
  const [loadError, setLoadError] = useState<string>();
  useEffect(() => {
    let live = true;
    void kvGet<unknown>(RUN_KEY, null).then(async (value) => {
      if (!live) return;
      const restored = loadSavedRun(value);
      if (restored.error) await kvSet(RUN_KEY, null);
      if (live) { setLoadError(restored.error); setRun(restored.run); }
    }).catch(() => {
      if (live) { setLoadError("The saved run could not be read. Starting a new run will replace it."); setRun(null); }
    });
    return () => { live = false; };
  }, []);
  // The ref keeps rapid clicks consistent; the save starts right away (not inside a state updater).
  const runRef = useRef<RunState | null | undefined>(undefined);
  runRef.current = run;
  const update = (fn: (s: RunState) => RunState) => {
    const cur = runRef.current;
    if (!cur) return;
    // settle(): unlocks and grants that happen as soon as the board allows (once each).
    const next = settle(fn(cur), pack);
    if (next === cur) return;
    // Undo covers this preparation phase: moves, purchases and equipment. It stops at anything that rolled dice
    // (a Store refresh, an ore, a box, a choice), so it can't be used to peek at luck and take it back.
    const samePrep = cur.phase === "prep" && next.phase === "prep" && cur.plane === next.plane && cur.node === next.node && !cur.interlude && !next.interlude;
    const rolled = cur.stats.refreshes !== next.stats.refreshes || (cur.stats.oresOpened ?? 0) !== (next.stats.oresOpened ?? 0) || (cur.rule?.boxes ?? 0) !== (next.rule?.boxes ?? 0)
      || (cur.choices?.length ?? 0) !== (next.choices?.length ?? 0) || JSON.stringify(cur.tsr?.stock) !== JSON.stringify(next.tsr?.stock) || cur.shop.some((x, i) => x && next.shop[i] && x.name !== next.shop[i]!.name);
    history.current = samePrep && !rolled ? [...history.current.slice(-39), cur] : [];
    setUndoable(history.current.length);
    runRef.current = next;
    setRun(next);
    void kvSet(RUN_KEY, next);
  };
  const undo = () => {
    const prev = history.current.pop();
    if (!prev) return;
    runRef.current = prev;
    setRun(prev); setSel(null); setPeek(null);
    setUndoable(history.current.length);
    void kvSet(RUN_KEY, prev);
  };
  const undoRef = useRef(undo);
  undoRef.current = undo;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !/INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement)?.tagName ?? "")) { e.preventDefault(); undoRef.current(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const start = (rank: string, seed: string) => {
    // Advantage Layout nodes unlocked now apply to this run.
    setLoadError(undefined);
    void loadLayout(pack.season).then((l) => { const r = newRun(pack, seed, rank, { advantage: l.unlocked, lastPlaneOne: l.lastPlaneOne }); setSel(null); setRun(r); void kvSet(RUN_KEY, r); });
  };
  // Phantasmal Orbs when a run ends (once per run).
  const [orbsEarned, setOrbsEarned] = useState<number | null>(null);
  useEffect(() => {
    if (!run || run.phase !== "over") { setOrbsEarned(null); return; }
    void loadLayout(pack.season).then((l) => {
      const [next, n] = payRun(l, { id: `${run.seed}|${run.rank}`, cleared: run.result === "cleared", rankSteps: rankGain(run), planesReached: run.plane + 1, planeOneCleared: run.plane > 0 || run.result === "cleared" });
      if (n) void kvSet(ADVANTAGE_KEY, next);
      setOrbsEarned(n || null);
    });
  }, [run, pack.season]);
  const quit = () => { setRun(null); setSel(null); history.current = []; setUndoable(0); setAdvice(null); void kvSet(RUN_KEY, null); };

  const tp = useMemo(() => (run ? teamPower(run, pack) : null), [run, pack]);
  // The win chance is the share of simulated fights won (the engine replays this fight with different luck).
  // Null when nothing is simulated: a Reward node, or nobody deployed (fightOdds would return without playing a trial).
  const fights = useMemo(() => (run && tp && run.phase === "prep" && nodeKind(run) !== "Reward" && deployed(run).length > 0 ? fightOdds(run, pack, ODDS_TRIALS, tp) : null), [run, pack, tp]);
  const tsrLevel = useMemo(() => (run ? placedBondStates(run, pack).find((b) => b.bond.name === TSR_BOND)?.count ?? 0 : 0), [run, pack]);
  const collection = useCollection(run);
  const simple = useSimple();
  const { gear: gearTracked, toggleGear } = useTracked();
  /** Characters whose recommended equipment is tracked: the ones you picked, else everyone deployed. */
  const gearTargets = useMemo<GearTarget[]>(() => {
    if (!run) return [];
    const placed = (["on", "off", "bench"] as const).flatMap((zone) => run[zone].filter((u): u is Unit => !!u && !u.npc).map((u) => ({ u, zone })));
    if (gearTracked.length) {
      return gearTracked.map((name) => {
        const hit = placed.find((p) => p.u.name === name);
        return { name, place: hit && hit.zone !== "bench" ? hit.zone : undefined, held: hit?.u.items ?? [] };
      });
    }
    return placed.filter((p) => p.zone !== "bench").map((p) => ({ name: p.u.name, place: p.zone, held: p.u.items }));
  }, [run, gearTracked]);
  const needs = useMemo(() => gearNeeds(pack, gearTargets), [pack, gearTargets]);
  const heldByTargets = gearTargets.flatMap((t) => t.held);
  /** Items your characters hold (a bag item that combines with one of them can be crafted by equipping it). */
  const heldByAll = run ? (["on", "off", "bench"] as const).flatMap((z) => run[z].flatMap((u) => (u && !u.npc ? u.items : []))) : [];
  /** 👍 = a tracked character prefers it (or it's a part of what they prefer); blue = it can be crafted right now. */
  const markOf = (item: string, others: string[]) => {
    const want = gearMark(needs, item, [...others, ...heldByTargets]);
    const craft = craftableNow(pack, item, [...others, ...heldByAll]);
    const notes = [...want.notes.map((n) => `Preferred by ${n}`), ...craft.map((c) => `Craft now: ${item} + ${c.partner} → ${c.makes}`)];
    // Who it's for: characters preferring the item itself, or what it crafts into right now.
    const who = [...new Set([...(needs.get(item) ?? []).map((n) => n.who), ...craft.flatMap((c) => (needs.get(c.makes) ?? []).map((n) => n.who))])];
    return { wanted: want.wanted, ready: craft.length > 0, notes, preferred: want.notes, craft: craft.map((c) => `${c.partner} → ${c.makes}`), who };
  };
  if (run === undefined) return null;
  if (!run) return <div className="space-y-4">{loadError && <p role="alert" className="text-sm text-amber-200">{loadError}</p>}<Setup pack={pack} onStart={start} /><CompanionCollection collection={collection} /><Verbose><Rules /></Verbose></div>;

  const prep = run.phase === "prep";
  const odds = pack.odds.find((o) => o.level === run.level)?.odds ?? [1, 0, 0, 0, 0];
  const kind = nodeKind(run);
  const opposition = prep && tp ? enemyStrengthOf(run, pack, tp, kind) : null;
  const { weakened = 0, gmHp } = opposition?.modifiers ?? {};
  const enemy = opposition?.enemy ?? 0;
  const chance = prep && tp ? (kind === "Reward" ? 1 : fights?.win ?? 0) : 0;
  const forecast = kind !== "Reward" && !fights ? "Deploy someone first" : `I give u ${Math.round(chance * 100)}%`;
  const av = countdownOf(run, kind);
  const selUnit = sel?.kind === "unit" ? at(run, sel.spot) : null;

  const canManage = prep || run.phase === "supply";
  const clickSlot = (spot: Spot) => {
    if (!canManage) return;
    if (!prep) { setSel(at(run, spot) ? { kind: "unit", spot } : null); return; }
    if (sel?.kind === "item") { if (at(run, spot)) update((s) => equip(s, pack, sel.index, spot)); setSel(null); return; }
    if (sel?.kind === "unit") {
      if (sel.spot.zone === spot.zone && sel.spot.index === spot.index) setSel(null);
      else { update((s) => moveUnit(s, sel.spot, spot)); setSel(null); }
      return;
    }
    if (at(run, spot)) setSel({ kind: "unit", spot });
  };
  const clickItem = (index: number) => {
    const it = run.bag[index];
    // Ores open on tap, any time during the run.
    if (it && isOre(it)) { setSel(null); update((s) => openOre(s, pack, index)); return; }
    if (!prep) return;
    setPeek(null);
    if (sel?.kind === "item" && sel.index !== index) {
      const a = run.bag[sel.index];
      const both = [itemKind(pack, a), itemKind(pack, it)];
      const tool = (x: string) => /furnace|privilege/.test(specialItem(x)?.use ?? "");
      if (both.every((k) => k === "basic" || k === "gem") || tool(a) || tool(it)) { update((s) => combineBag(s, pack, sel.index, index)); setSel(null); return; }
    }
    setSel(sel?.kind === "item" && sel.index === index ? null : { kind: "item", index });
  };
  /** Something dragged onto a slot, an item, or the sell area. */
  const dropOn = (target: { slot: Spot } | { item: number } | "sell", d: Drag) => {
    if (!prep) return;
    setSel(null);
    if (target === "sell") {
      if (d.kind === "unit") update((s) => sell(s, { zone: d.zone, index: d.index }, pack));
      else if (d.kind === "item") update((s) => (canSellItems(s) ? sellItem(s, pack, d.index) : { ...s, note: "Equipment can only be sold with Equipment Liquidation." }));
      return;
    }
    if ("slot" in target) {
      if (d.kind === "unit") update((s) => moveUnit(s, { zone: d.zone, index: d.index }, target.slot));
      else if (d.kind === "item") { if (at(run, target.slot)) update((s) => equip(s, pack, d.index, target.slot)); }
      else update((s) => buy(s, pack, d.index));
      return;
    }
    if (d.kind === "item" && d.index !== target.item) update((s) => combineBag(s, pack, d.index, target.item));
  };
  const zoneRow = (zone: Zone, title: string, cols: string) => (
    <div>
      <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted">{title}</p>
      <div className={cx("grid gap-1.5", cols)}>
        {run[zone].map((u, index) => <UnitTile key={index} u={u} place={zone} pack={pack} selected={sel?.kind === "unit" ? sel.spot.zone === zone && sel.spot.index === index : false} onClick={() => clickSlot({ zone, index })} label={`${title} slot ${index + 1}`} index={index} onDropData={prep ? (d) => dropOn({ slot: { zone, index } }, d) : undefined}
          crowned={!!u && plotOf(run).holders.some((h) => h.uid === u.uid && !h.disabled)} turbulence={zone === "bench" && run.escapade?.variant === "my-turbulence" && run.escapade.turbulence === index} />)}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {!simple && <WolfComment comment={run.phase === "over"
        ? { mood: run.result === "cleared" ? "hyped" : "smug", line: run.result === "cleared" ? `Cleared with ${run.hp} HP|Not bad for a sandbox` : "Squad HP gone|Run it back, different econ", facts: [`Seed ${run.seed}, ${run.rank}.`] }
        : { mood: chance >= 0.6 ? "smug" : "neutral", line: prep ? `${NODE_LABEL[kind]} next|${forecast}${tp?.idle.length ? `|${tp.idle[0]} is IDLE there btw` : ""}` : "Pick one|Choices matter", facts: [`Seed ${run.seed}, ${run.rank}.`] }} />}

      <Hud run={run} />
      {run.choices?.length ? (() => {
        const c = run.choices[0];
        return (
          <section role="region" aria-label="Your choice" className="rounded-xl border border-amber-300/50 bg-amber-400/[0.06] p-3">
            <h3 className="text-sm font-semibold text-text">{c.title}: choose 1 of {c.options.length}{run.choices.length > 1 ? <span className="ml-2 text-xs font-normal text-muted">({run.choices.length - 1} more after this)</span> : null}</h3>
            <p className="mt-0.5 text-xs text-muted">{c.kind === "token" ? "The Good Fortune Token gives one of this character's recommended advanced equipment." : c.kind === "endorse" ? "For the rest of the run, the basic equipment this item is made of arrives as the item itself." : "Aha fights with this set; drag matching basic equipment onto Aha to synthesize it."}</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {c.options.map((o, i) => {
                const parts = c.kind === "aha" ? o.split(" + ") : [o];
                const adv = c.kind !== "aha" ? pack.equipment?.advanced.find((a) => a.name === o) : undefined;
                return (
                  <button key={`${o}-${i}`} type="button" onClick={() => update((s) => pickChoice(s, pack, i))} className="flex flex-col justify-start rounded-lg border border-line bg-black/20 p-2 text-left text-xs hover:border-amber-300/70">
                    <span className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-text">{parts.map((x, k) => <span key={k} className="flex items-center gap-1"><ItemIcon pack={pack} name={x} size={18} />{x}</span>)}</span>
                    {adv && <span className="mt-1 block text-muted">{adv.stats.join(" · ")}</span>}
                    {adv && <span className="mt-0.5 block text-faint">Made from {adv.recipe.join(" + ")}</span>}
                  </button>
                );
              })}
            </div>
          </section>
        );
      })() : null}
      {run.note && <p role="status" className={cx("rounded-lg border px-3 py-2 text-sm", run.note.startsWith("Opened") ? "border-cyan/40 bg-cyan/10 text-cyan" : "border-amber-300/40 bg-amber-300/10 text-amber-100")}>{run.note}</p>}

      {run.escapade && !run.escapade.revealed && run.phase !== "over" && <CompanionReveal run={run} onDone={() => update((s) => (s.escapade ? { ...s, escapade: { ...s.escapade, revealed: true } } : s))} />}
      {run.phase === "teaBreak" && <TeaBreakPanel run={run} onPick={(i) => { setSel(null); update((s) => pickTea(s, pack, i)); }} />}
      {run.phase === "plotArmor" && <PlotArmorPanel run={run} pack={pack} onProtagonist={(uid) => update((s) => chooseProtagonist(s, pack, uid))} onRefresh={() => update((s) => refreshPlot(s, pack))} onChoose={(i) => update((s) => choosePlotArmor(s, pack, i))} />}
      {run.phase === "environment" && (
        <Panel title="Choose an Investment Environment" actions={run.advantage?.includes("total-refresh") && !(run.advantageUsed ?? []).includes("env") ? <Button size="sm" variant="ghost" onClick={() => update((s) => rerollEnvironments(s, pack))}><RefreshCw size={12} /> Total Refresh</Button> : undefined}>
          <div className="grid gap-3 sm:grid-cols-3">
            {run.offers.environments?.map((e, i) => (
              <button key={e.name} type="button" onClick={() => update((s) => chooseEnvironment(s, pack, i))} className="rounded-xl border border-cyan/30 bg-gradient-to-b from-cyan/10 to-transparent p-4 text-left hover:border-cyan">
                <span className="flex items-center gap-2"><CwImg kind="environment" name={e.name} size={36} /><b className="block">{e.name}</b></span><span className="mt-1 block text-xs text-muted">{fillUnknown(e.name, e.effect)}</span>
              </button>
            ))}
          </div>
        </Panel>
      )}
      {run.phase === "strategy" && (() => {
        const meta = run.offers.strategyMeta;
        const rules = gradeRulesOf(run);
        const whyText = (w?: string) => {
          if (!w || w === "rolled") return null;
          const src = w === "fixed" ? rules.sources?.fixed : w === "position" ? rules.sources?.positions : w === "guarantee" ? rules.sources?.guarantee : w === "shift" ? rules.sources?.shift : w === "selection" ? meta?.source : w === "refresh-up" ? "Cottontail" : undefined;
          return `${GRADE_LABEL[w as keyof typeof GRADE_LABEL]}${src ? `: ${src}` : ""}`;
        };
        return (
          <Panel title={meta?.kind === "extra" ? `Extra Investment Strategy${meta.source ? ` · ${meta.source}` : ""}` : "Choose an Investment Strategy"}
            actions={meta && <span className="text-xs text-muted">{!meta.refreshable ? "Can't be refreshed" : `${meta.refreshes} refresh${meta.refreshes === 1 ? "" : "es"} left${meta.perOption ? " · 1 free per option" : ""}`}</span>}>
            <div className="grid gap-3 sm:grid-cols-3">
              {run.offers.strategies?.map((st, i) => {
                const why = whyText(meta?.why[i]);
                const canRefresh = !!meta?.refreshable && (meta.refreshes > 0 || (!!meta.perOption && !meta.perOption[i]));
                const diff = meta?.free || rules.fixed === "Silver" ? 0 : strategyDifficultyOf(run.rank, st.rarity);
                return (
                  <div key={st.name} className={cx("cw-grade flex flex-col rounded-xl border bg-gradient-to-b to-transparent", RARITY_CARD[st.rarity])} data-grade={st.rarity}>
                    <button type="button" onClick={() => update((s) => pickStrategy(s, pack, i))} aria-label={`${st.rarity} strategy ${st.name}`} className="flex-1 p-4 text-left hover:brightness-125">
                      <span className="flex flex-wrap items-center gap-1.5 text-[10px] uppercase tracking-wider">
                        <span className={cx("rounded px-1.5 py-0.5 font-bold", st.rarity === "Prismatic" ? "bg-fuchsia-400/30 text-fuchsia-100" : st.rarity === "Gold" ? "bg-amber-400/30 text-amber-100" : "bg-slate-300/25 text-slate-100")}>{st.rarity === "Prismatic" ? "Prism" : st.rarity}</span>
                        {diff ? <span className="text-muted">enemy difficulty +{diff}</span> : null}
                        {why && <span className="normal-case tracking-normal text-cyan">{why}</span>}
                      </span>
                      <span className="mt-1 flex items-center gap-2"><CwImg kind="strategy" name={st.name} size={36} /><b className="block">{st.name}</b></span><span className="mt-1 block text-xs text-muted">{fillUnknown(st.name, st.effect)}</span>
                    </button>
                    {meta?.refreshable && <button type="button" onClick={() => update((s) => refreshStrategy(s, pack, i))} disabled={!canRefresh} aria-label={`Refresh option ${i + 1}`} className="flex items-center justify-center gap-1 border-t border-white/10 py-1.5 text-[11px] text-muted hover:text-text disabled:opacity-40"><RefreshCw size={11} /> Refresh</button>}
                  </div>
                );
              })}
            </div>
          </Panel>
        );
      })()}
      {run.phase === "supply" && (
        <Panel title="Supply: take one character and the item they carry" actions={<span className="flex gap-1">{run.advantage?.includes("total-refresh") && !(run.advantageUsed ?? []).includes(`supply:${run.plane}-${run.node}`) && <Button size="sm" variant="ghost" onClick={() => update((s) => rerollSupply(s, pack))}><RefreshCw size={12} /> Total Refresh</Button>}<Button size="sm" variant="ghost" onClick={() => update((s) => skipSupply(s, pack))}>Skip</Button></span>}>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {run.offers.supply?.map((o, i) => (
              <div key={i} className="flex flex-col gap-1">
                {o.name === "Basic Weapon Box"
                  ? <button type="button" onClick={() => update((s) => pickSupply(s, pack, i))} className="flex aspect-[3/4] flex-col items-center justify-center gap-1 rounded-xl border border-amber-300/50 bg-amber-300/[0.06] p-2 text-[11px]"><CwImg kind="item" name="Basic Weapon Box" size={48} fallback={<Package size={28} className="text-amber-200" />} />{(o.items ?? []).length} × Basic Weapon Box<span className="text-faint">Mummicat</span></button>
                  : <CharCard pack={pack} name={o.name} cost={o.cost} stars={o.stars} onClick={() => update((s) => pickSupply(s, pack, i))} footer={o.stars && o.stars > 1 ? `free ${"★".repeat(o.stars)}` : "free"} />}
                {o.items && o.items.length > 1 && o.name !== "Basic Weapon Box" && <span className="text-center text-[10px] text-amber-100">+ {o.items.slice(1).join(", ")}</span>}
                {o.item && (() => {
                  const mark = markOf(o.item, run.bag);
                  return (
                    <span title={mark.notes.length ? mark.notes.join("\n") : o.item} className={cx("relative flex items-center justify-center gap-1 rounded-md px-1 py-0.5 text-[10px]", mark.ready ? "text-text ring-2 ring-sky-400" : "text-muted", mark.wanted && !mark.ready && "text-text")}>
                      <ItemIcon pack={pack} name={o.item} size={11} /> {o.item}
                      {mark.wanted && <ThumbsUp size={11} className="shrink-0 text-emerald-400" aria-label={`Preferred by ${mark.preferred.join("; ")}`} />}
                      <WhoFaces pack={pack} names={mark.who} size={14} />{mark.ready && <span className="sr-only">Can craft now: {mark.craft.join("; ")}</span>}
                    </span>
                  );
                })()}
              </div>
            ))}
          </div>
        </Panel>
      )}
      {run.phase === "encounter" && (
        <Panel title="Encounter: pick a fight">
          <div className="grid gap-3 sm:grid-cols-2">
            {(["easy", "hard"] as const).map((w) => (
              <button key={w} type="button" onClick={() => update((s) => pickEncounter(s, w))} className={cx("rounded-xl border p-4 text-left hover:brightness-125", w === "hard" ? "border-rose-400/50 bg-rose-500/10" : "border-emerald-400/40 bg-emerald-500/10")}>
                <b className="block capitalize">{w}</b>
                <span className="text-xs text-muted">{w === "easy" ? `Weaker enemies, small reward (+${ASSUMED.encounter.easy.gold} gold).` : `Much stronger enemies, better reward (+${ASSUMED.encounter.hard.gold} gold and a basic item).`}</span>
              </button>
            ))}
          </div>
        </Panel>
      )}
      {watching === run.tick && run.last?.timeline && (run.phase === "result" || run.phase === "over")
        ? <BattleView key={run.tick} timeline={run.last.timeline} title={`P${run.plane + 1}-${run.node + 1} ${NODE_LABEL[run.last.kind]}${run.last.opponent ? ` vs ${run.last.opponent}` : ""}`} onDone={() => setWatching(null)} />
        : <>
          {run.phase === "result" && run.last && <Report run={run} pack={pack} onNext={() => { setSel(null); update((s) => nextNode(s, pack)); }} />}
          {run.phase === "over" && <><Summary run={run} pack={pack} onNew={quit} /><RewardBreakdown run={run} /></>}
          {run.phase === "over" && orbsEarned ? <p role="status" className="rounded-lg border border-violet-300/40 bg-violet-500/10 px-3 py-2 text-sm text-violet-100">+{orbsEarned} Phantasmal Orbs for the Advantage Layout.</p> : null}
        </>}

      <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
        <Panel title={`Bonds${tp?.bonds.length ? ` (${tp.bonds.length} active)` : ""}`}>
          <BondList pack={pack} states={tp?.bonds ?? []} have={new Set(units(run).map((u) => u.name))} effects={tp?.effects} />
          {tp && <BondsInactive run={run} pack={pack} />}
        </Panel>

        <div className="min-w-0 space-y-3">
          <div className="glass space-y-3 p-3">
            {prep && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                <span>Next: <b className="text-text">{NODE_LABEL[kind]}</b>{run.nodeOpponent ? ` vs ${run.nodeOpponent}` : ""}{kind !== "Reward" && av ? ` · countdown ${av} Action Value (${cycleText(av)})` : ""}{run.encounter ? ` (${run.encounter})` : ""}</span>
                {tp && <span>Strength <b className="text-text">{Math.round(tp.power)}</b>{tp.bonus > 0 && <span className="text-cyan"> (+{Math.round(tp.bonus * 100)}% bonds)</span>} vs enemy <b className="text-text">{Math.round(enemy)}</b> · {kind === "Reward" ? <>Reward node: always cleared</> : fights ? <>win chance ≈ <b className={chance >= 0.6 ? "text-ok" : chance >= 0.4 ? "text-amber-300" : "text-bad"}>{Math.round(chance * 100)}%</b><span className="text-faint"> of {ODDS_TRIALS} simulated fights</span></> : <span className="text-amber-200">no win chance: deploy at least one character</span>}</span>}
              </div>
            )}
            {opposition && tp && (() => {
              const f = opposition.factors;
              const idle = tp.idle.length;
              return (<>
                {kind !== "Reward" && <Verbose>
                  <p data-testid="enemy-line" className="text-[11px] text-faint">Enemy difficulty level {f.level} ({f.rank}{f.fromStrategies ? `, +${f.fromStrategies} from Strategies` : ""}): {boostLabel(f, "atk")} · {hpPair(f)} · {boostLabel(f, "spd")}{weakened > 0 ? <span className="text-emerald-300"> · Weakened by the Cracking Chip: enemy Max HP, DMG and SPD −{Math.round(weakened * 100)}%</span> : null}{fights ? ` · in ${ODDS_TRIALS} simulated fights, each rolling any Trotter chance itself: ${Math.round(fights.win * 100)}% won, ${Math.round(fights.cleared * 100)}% cleared on average, ${fights.falls.toFixed(1)} knock-downs` : ""}{idle ? <span className="text-rose-300"> · {idle} idle (wrong position, no strength there)</span> : null}</p>
                </Verbose>}
                <EstimateNotes factors={f} enemy={enemy} fights={fights} kind={kind} />
              </>);
            })()}
            {prep && (() => {
              const gm = gmConsole(run);
              if (!gm) return null;
              return (
                <div role="group" aria-label="GM Console" className="flex flex-wrap items-center gap-1.5 rounded-lg border border-fuchsia-400/40 bg-fuchsia-500/[0.06] px-2.5 py-1.5 text-xs">
                  <CwImg kind="item" name="Administrator Glo⬛!?" size={22} />
                  <b className="text-text">GM Console</b>
                  {gmHp === undefined ? <span className="text-muted">The console can adjust enemy HP once the wearer is active.</span> : <>
                    <span className="text-muted">Enemy HP this combat</span>
                    <Button size="sm" variant="ghost" aria-label="Lower enemy HP" disabled={gmHp <= 50} onClick={() => update((s) => gmAction(s, "hp-"))}>−</Button>
                    <b className="w-10 text-center text-text">{gmHp}%</b>
                    <Button size="sm" variant="ghost" aria-label="Raise enemy HP" disabled={gmHp >= 200} onClick={() => update((s) => gmAction(s, "hp+"))}>+</Button>
                  </>}
                  <Button size="sm" variant="ghost" disabled={gm.gold <= 0} onClick={() => update((s) => gmAction(s, "gold"))}>+1 gold ({gm.gold} left)</Button>
                  <Button size="sm" variant="ghost" disabled={gm.heals <= 0} onClick={() => update((s) => gmAction(s, "heal"))}>Quick Heal +9</Button>
                  <Button size="sm" variant="ghost" disabled={gm.ores <= 0} onClick={() => update((s) => gmAction(s, "ore"))}>Crystal Ore ({gm.ores} left)</Button>
                </div>
              );
            })()}
            {prep && (
              <div role="toolbar" aria-label="Board tools" className="flex flex-wrap items-center gap-1.5">
                <Button size="sm" variant="ghost" onClick={undo} disabled={!undoable} title="Take back your last move, purchase or equip in this preparation phase (Ctrl+Z)"><Undo2 size={13} /> Undo{undoable ? ` (${undoable})` : ""}</Button>
                <Button size="sm" variant="ghost" onClick={() => update((s) => autoArrange(s, pack))} title="Put every character where they are worth most"><Sparkles size={13} /> Strongest line-up</Button>
                <Button size="sm" variant="ghost" aria-expanded={!!advice} onClick={() => setAdvice(advice && advice.at === run ? null : { at: run, report: advise(run, pack) })}><Lightbulb size={13} /> {advice && advice.at === run ? "Hide advisor" : "Ask the advisor"}</Button>
                <span className="ml-auto hidden text-[11px] text-faint sm:inline">Drag characters, equipment and shop cards, or tap them.</span>
                <span role="button" tabIndex={-1} aria-label="Sell area" onDragOver={dragOver} onDrop={(e) => { e.preventDefault(); const d = dragData(e); if (d) dropOn("sell", d); }} className="hidden items-center gap-1 rounded-md border border-dashed border-rose-400/50 px-2 py-1 text-[11px] text-rose-200 sm:flex"><Trash2 size={12} /> Drop here to sell</span>
              </div>
            )}
            {prep && advice && (
              <div role="region" aria-label="Advisor" className="rounded-lg border border-emerald-400/40 bg-emerald-500/[0.05] p-2.5 text-xs">
                {advice.at !== run ? (
                  <p className="flex flex-wrap items-center gap-2 text-muted">The board changed since the advisor looked. <Button size="sm" variant="ghost" onClick={() => setAdvice({ at: run, report: advise(run, pack) })}>Ask again</Button></p>
                ) : (
                  <>
                    {advice.report.now.fight ? (
                      <p className="text-muted">Next fight ({NODE_LABEL[advice.report.next]}): <b className="text-text">{Math.round(advice.report.now.win * 100)}%</b> win chance{advice.report.now.win < 1 ? `, ${Math.round(advice.report.now.cleared * 100)}% of the enemy cleared on average` : ""}. Each option below was tried on a copy of your board and the fight replayed with the same luck.</p>
                    ) : (
                      <p className="text-muted">{advice.report.next === "Reward" ? "No fights left on this plane." : "Deploy at least one character to see your win chance."}</p>
                    )}
                    {advice.report.now.fight && <p data-testid="advisor-trials" className="mt-0.5 text-[11px] text-faint">{advice.report.node !== run.node
                      ? `This is a ${NODE_LABEL[kind]} node, so the advisor looks ahead to the next fight, the ${NODE_LABEL[advice.report.next]} node P${run.plane + 1}-${advice.report.node + 1}: its own ${advice.report.trials} simulated replays of that fight, the same luck for every option. The strip above is about this node.`
                      : `The advisor's own ${advice.report.trials} simulated replays, the same luck for every option, so its win chance can differ from the ${ODDS_TRIALS}-fight one above.`} {UNCHECKED}</p>}
                    {advice.report.list.length ? (
                      <ul className="mt-1.5 space-y-1">
                        {advice.report.list.map((a) => (
                          <li key={a.id} className="flex flex-wrap items-center gap-2 rounded-md border border-line px-2 py-1">
                            <span className="min-w-0 flex-1"><b className="text-text">{a.label}</b>{a.cost ? <span className="text-amber-200"> · {a.cost} gold</span> : null}<span className="block text-muted">{a.detail}</span></span>
                            {advice.report.now.fight && <span className="text-emerald-300">{adviceEffect(a)}</span>}
                            <Button size="sm" onClick={() => { update(a.apply); const cur = runRef.current; if (cur) setAdvice({ at: cur, report: advise(cur, pack) }); }}>Do it</Button>
                          </li>
                        ))}
                      </ul>
                    ) : advice.report.now.fight && <p className="mt-1 text-muted">Nothing in the shop or your Items would improve the next fight. Saving gold for interest is fine here.</p>}
                    {advice.report.tips.length > 0 && <ul className="mt-1.5 list-disc pl-4 text-muted">{advice.report.tips.map((t) => <li key={t}>{t}</li>)}</ul>}
                    {advice.report.now.fight && <Verbose><p className="mt-1 text-[10px] text-faint">The advisor uses this simulator&apos;s own fights, so it is only as right as the simulator. It looks at the next fight, not the whole run.</p></Verbose>}
                  </>
                )}
              </div>
            )}
            {zoneRow("on", "On-Field", "grid-cols-4 max-w-[22rem]")}
            {zoneRow("off", "Off-Field", "grid-cols-3 max-w-[16.5rem] sm:max-w-[33rem] sm:grid-cols-6")}
            {zoneRow("bench", "Bench", "grid-cols-5 max-w-[27.5rem] sm:max-w-[49.5rem] sm:grid-cols-9")}
            {(run.waiting?.length ?? 0) > 0 && (
              <div role="group" aria-label="Waiting for a bench slot">
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-rose-300">Waiting · bench full</p>
                <div className="flex flex-wrap gap-1.5">
                  {run.waiting!.map((u, i) => (
                    <span key={`${u.uid}-${i}`} title={`${u.name} joins when a bench slot frees up (sell or deploy someone).`} className="relative flex h-16 w-16 flex-col items-center justify-center rounded-lg border-2 border-rose-500 bg-rose-500/10 p-0.5">
                      <span className="absolute left-1 top-0.5 text-[9px] leading-none text-amber-300">{"★".repeat(u.stars)}</span>
                      <Portrait name={u.name} cost={u.cost} size={30} className="!ring-1" />
                      <span className="mt-0.5 w-full truncate text-center text-[9px] leading-tight">{u.name}</span>
                    </span>
                  ))}
                </div>
                <Verbose><p className="mt-1 text-[11px] text-muted">These characters take a bench slot as soon as one frees up.</p></Verbose>
              </div>
            )}
            <div>
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted">Items ({run.bag.length})</p>
              <p className="mb-1.5 flex flex-wrap items-center gap-1 text-[11px] text-muted">
                <ThumbsUp size={11} className="text-emerald-400" /> Gear tracking:
                {gearTracked.length ? gearTracked.map((n) => (
                  <span key={n} className="inline-flex items-center gap-0.5 rounded-full border border-emerald-400/50 bg-emerald-400/10 py-0.5 pl-1.5 pr-0.5 text-emerald-100">{n}
                    <button type="button" onClick={() => toggleGear(n)} aria-label={`Stop tracking ${n}'s gear`} className="rounded-full p-0.5 hover:bg-white/10"><X size={10} /></button>
                  </span>
                )) : <span className="text-faint">everyone deployed (select a character → Track gear to choose)</span>}
                <Verbose><span className="text-faint">· 👍 preferred · <span className="rounded px-1 ring-1 ring-sky-400">blue</span> = you can craft it now</span></Verbose>
              </p>
              {run.bag.length ? (
                <div className="flex flex-wrap gap-1.5">
                  {run.bag.map((it, i) => {
                    const mark = isOre(it) ? { wanted: false, ready: false, notes: [] as string[], preferred: [] as string[], craft: [] as string[], who: [] as string[] } : markOf(it, run.bag.filter((_, k) => k !== i));
                    return (
                      <button key={`${it}-${i}`} type="button" onClick={() => clickItem(i)} aria-pressed={sel?.kind === "item" && sel.index === i} title={mark.notes.length ? `${it}\n${mark.notes.join("\n")}` : it}
                        draggable={prep && !isOre(it)} onDragStart={(e) => dragStart(e, { kind: "item", index: i })} onDragOver={dragOver} onDrop={(e) => { e.preventDefault(); const d = dragData(e); if (d) dropOn({ item: i }, d); }}
                        className={cx("flex items-center gap-1 rounded-md border px-1.5 py-1 text-[11px]", sel?.kind === "item" && sel.index === i ? "border-cyan bg-cyan/15" : mark.ready ? "border-sky-400 ring-1 ring-sky-400" : "border-line hover:border-cyan/50", itemKind(pack, it) === "advanced" && "text-violet-200", itemKind(pack, it) === "emblem" && "text-amber-100", isOre(it) && "border-white/20 bg-white/[0.04]")}>
                        <ItemIcon pack={pack} name={it} size={13} /> {it}
                        {mark.wanted && <ThumbsUp size={11} className="text-emerald-400" aria-label={`Preferred by ${mark.preferred.join("; ")}`} />}
                        <WhoFaces pack={pack} names={mark.who} size={16} />{mark.ready && <span className="sr-only">Can craft now: {mark.craft.join("; ")}</span>}
                      </button>
                    );
                  })}
                </div>
              ) : <p className="text-xs text-faint">Reward and Supply nodes give items and Crystal Ores.</p>}
              {run.note?.startsWith("Opened") && <p className="mt-1.5 text-xs text-cyan">{run.note}</p>}
            </div>
            {sel?.kind === "item" && run.bag[sel.index] && (() => {
              const name = run.bag[sel.index];
              const sp = specialItem(name);
              const kindOf = itemKind(pack, name);
              const hint = sp?.use === "box" ? (name.startsWith("Hacking Console") ? "Choose a Hacking Component for Silver Wolf LV.999:" : `Choose the ${name === "Basic Weapon Box" ? "basic" : name === "Privilege Weapon Box" ? "privileged" : "advanced"} equipment inside:`)
                : sp?.use === "garden" ? "Used on the Beast Garden (the Bond must be active)."
                : sp?.use === "timer" ? `Opens by itself in ${run.rule?.surprise ?? 0} node(s); every fight you win takes 1 more off.`
                : name === "Astropolis Privilege Card" ? `Tap a character (their first advanced item) or an advanced item here to make it privileged. Uses left: ${cardUses(run)} (+1 for every 15 Store refreshes).` : sp?.use === "projector" ? "Tap a character to copy them (1-star copy to the bench)." : sp?.use === "plotArmor" ? "Tap a deployed character to give them Plot Armor." : sp?.use === "wrench" ? "Tap a character to take off all their equipment." : sp?.use === "furnace" ? "Tap a character to reroll all their equipment, or tap an item here to reroll it." : sp?.use === "privilege" ? "Tap a character (their first advanced item) or an advanced item here to make it privileged." : sp?.use === "token" ? "Tap a character for one of their recommended advanced items." : kindOf === "basic" || kindOf === "gem" ? "Tap a character to equip it (it combines with a matching item they hold), or tap another item here to combine them." : "Tap a character to equip it.";
              return (
                <ItemDetail pack={pack} name={name} owned={run.bag.filter((_, i) => i !== sel.index)} needs={needs} onClose={() => setSel(null)} hint={hint}
                  actions={sp?.use === "box" ? <>{boxOptions(run, pack, name).map((b) => <Button key={b} size="sm" variant="ghost" onClick={() => { update((s) => openBox(s, pack, sel.index, b)); setSel(null); }}><ItemIcon pack={pack} name={b} size={14} /> {b}</Button>)}</>
                    : sp?.use === "garden" ? <Button size="sm" variant="ghost" onClick={() => { update((s) => gardenItem(s, pack, sel.index)); setSel(null); }}>Use on the Beast Garden</Button>
                    : canSellItems(run) && itemPrice(pack, name) !== null ? <Button size="sm" variant="ghost" onClick={() => { update((s) => sellItem(s, pack, sel.index)); setSel(null); }}><Coins size={12} /> Sell +{itemPrice(pack, name)} (Equipment Liquidation)</Button> : undefined} />
              );
            })()}
            {peek && !sel && <ItemDetail pack={pack} name={peek} owned={run.bag} needs={needs} onClose={() => setPeek(null)} hint={peek === "Coin of Whimsy" ? `Charge: ${run.rule?.whimsy ?? 0} (1 per enemy defeated while Cipher is deployed).` : undefined} />}
            {selUnit && sel?.kind === "unit" && (
              <CharacterCard pack={pack} name={selUnit.name} cost={selUnit.cost} stars={selUnit.stars} items={[...selUnit.items, ...(selUnit.dice ?? []), ...(selUnit.name === "Cipher" ? ["Coin of Whimsy"] : [])]} place={sel.spot.zone}
                plotArmor={plotOf(run).holders.find((h) => h.uid === selUnit.uid && !h.disabled)?.option ?? null}
                onBond={(b) => setBondPeek(bondPeek === b ? null : b)} bondOpen={bondPeek} onItem={(it) => { setPeek(it); setSel(null); }} onClose={() => setSel(null)}
                extra={selUnit.npc ? <p className="text-xs text-muted">Squad member: no strength of its own; its Emblems count for Bonds.</p> : <p className="text-xs text-muted">Strength here: On-Field <b className="text-text">{Math.round(unitPower(selUnit, "on", pack))}</b> · Off-Field <b className="text-text">{Math.round(unitPower(selUnit, "off", pack))}</b>{selUnit.dice?.length ? ` · Whatever Dice: ${selUnit.dice.join(", ")}` : ""}{simple ? "" : " · tap a slot to move it there"}</p>}
                actions={<>
                  {sel.spot.zone === "bench"
                    ? <Button size="sm" onClick={() => { const to = autoSpot(run, pack, selUnit); if (to) update((s) => moveUnit(s, sel.spot, to)); else update((s) => ({ ...s, note: `Team is full: level ${s.level} deploys ${teamSize(s)}.` })); setSel(null); }}><Swords size={13} /> Deploy</Button>
                    : <Button size="sm" onClick={() => { const free = run.bench.findIndex((x) => !x); if (free >= 0) update((s) => moveUnit(s, sel.spot, { zone: "bench", index: free })); setSel(null); }}><ArrowDownToLine size={13} /> To bench</Button>}
                  {pack.info?.[selUnit.name]?.recommended?.length ? <Button size="sm" variant="ghost" aria-pressed={gearTracked.includes(selUnit.name)} onClick={() => toggleGear(selUnit.name)}><ThumbsUp size={13} className={gearTracked.includes(selUnit.name) ? "text-emerald-400" : ""} /> {gearTracked.includes(selUnit.name) ? "Tracking gear" : "Track gear"}</Button> : null}
                  {pack.info?.[selUnit.name] && <Button size="sm" variant="ghost" onClick={() => setSheet({ name: selUnit.name, stars: selUnit.stars, items: selUnit.items, place: sel.spot.zone })}><Search size={13} /> Details</Button>}
                  <Button size="sm" variant="ghost" className="ml-auto" onClick={() => { update((s) => sell(s, sel.spot, pack)); setSel(null); }}><Coins size={13} /> Sell +{ASSUMED.sellRefund(selUnit.cost, selUnit.stars)}</Button>
                </>} />
            )}
            {selUnit && sel?.kind === "unit" && <RecommendedGear pack={pack} name={selUnit.name} place={sel.spot.zone} held={selUnit.items} bag={run.bag} compact />}
            {selUnit && sel?.kind === "unit" && bondPeek && <BondMembers pack={pack} bond={bondPeek} have={new Set(units(run).map((u) => u.name))} />}
          </div>

          <div className={cx("glass space-y-2 p-3", !prep && "pointer-events-none opacity-50")} aria-disabled={!prep}>
            <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs text-muted">Shop · Lv.{run.level} odds · {run.shopNote === "kept" ? <span className="text-amber-300">kept by Lock this node</span> : <span className="text-cyan">new stock for P{run.plane + 1}-{run.node + 1}</span>}</span><div className="w-full sm:w-72"><OddsBar odds={odds} /></div></div>
            <BondTracker pack={pack} />
            <div className="grid grid-cols-5 gap-1.5">
              {run.shop.map((slot, i) => slot
                ? <CharCard key={i} pack={pack} name={slot.name} cost={slot.cost} stars={slot.stars} onClick={() => update((s) => buy(s, pack, i))} onDragStart={prep ? (e) => dragStart(e, { kind: "shop", index: i }) : undefined} disabled={run.gold < slot.cost * (slot.stars === 2 ? 3 : 1)} footer={slot.cost * (slot.stars === 2 ? 3 : 1)} highlight={deployed(run).concat(run.bench.filter(Boolean) as Unit[]).some((u) => u.name === slot.name)} />
                : <span key={i} className="flex items-center justify-center rounded-xl border border-dashed border-line/60 text-[10px] text-faint">{run.rule?.soldOut === i + 1 ? "Sold Out" : ""}</span>)}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Button onClick={() => update((s) => buyXp(s, pack))} disabled={run.level >= ASSUMED.maxLevel}><span className="flex flex-col items-start leading-tight"><span className="text-xs">Buy XP · <Coins size={11} className="inline text-amber-300" /> {run.xpCost}</span><span className="text-[10px] text-faint">Lv.{run.level} {xpToNext(run.level) ? `${run.xp}/${xpToNext(run.level)}` : "max"}</span></span></Button>
              <Button onClick={() => update((s) => refresh(s, pack))}><RefreshCw size={14} /> {run.freeRefreshes ? `Free ×${run.freeRefreshes}` : <>Refresh · <Coins size={11} className="text-amber-300" /> {refreshCostOf(run)}</>}</Button>
              <Button variant="ghost" onClick={() => update(toggleLock)} aria-pressed={run.locked}>{run.locked ? <Lock size={14} className="text-amber-300" /> : <LockOpen size={14} />} {run.locked ? "Locked (next node)" : "Lock shop"}</Button>
              <Button variant="primary" onClick={() => { setSel(null); setPeek(null); const before = runRef.current; update((s) => battle(s, pack)); if (runRef.current !== before && runRef.current?.last?.timeline) setWatching(runRef.current.tick); }}><Swords size={14} /> Battle</Button>
            </div>
          </div>
          {tp?.elation.active && <ElationPanel pack={pack} prep={tp.elation} star={tp.ahaStar} items={run.aha?.items ?? []} ahaStats={ahaStats(run, pack, tp.ahaStar)}
            giving={sel?.kind === "item" && run.bag[sel.index] && /basic|advanced/.test(itemKind(pack, run.bag[sel.index])) ? run.bag[sel.index] : null}
            onGive={() => { if (sel?.kind === "item") { update((s) => equipAha(s, pack, sel.index)); setSel(null); } }} />}
          <TrailblazeStorePanel run={run} pack={pack} level={tsrLevel} onBuy={(id, slot) => update((s) => buyTsr(s, pack, id, tsrLevel, slot))} onRefresh={() => update((s) => refreshTsr(s, pack, tsrLevel))} />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Run log" actions={<span className="flex gap-1">
          <Button size="sm" variant="ghost" title={`Seed ${run.seed}, ${run.rank}: anyone opening the link plays the same run`} onClick={() => { void navigator.clipboard?.writeText(challengeLink(run.seed, run.rank)).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1800); }); }}><Link2 size={13} /> {copied ? "Link copied" : "Challenge link"}</Button>
          <Button size="sm" variant="ghost" onClick={() => { if (window.confirm("Abandon this run?")) quit(); }}><X size={13} /> Abandon</Button>
        </span>}>
          <ol className="max-h-64 space-y-1 overflow-y-auto text-xs text-muted">{[...run.log].reverse().slice(0, 60).map((l, i) => <li key={i}>{l}</li>)}</ol>
        </Panel>
        <div className="space-y-3">
          <CompanionCard run={run} />
          <PlotArmorStatus run={run} pack={pack} onSwap={() => update((s) => swapProtagonist(s, pack))} onChange={(from, to) => update((s) => changeProtagonist(s, from, to))} />
          {(run.environment || run.strategies.length > 0) && (
            <Panel title="Your buffs">
              <ul className="space-y-1.5 text-xs">
                {run.environment && <li title={fillUnknown(run.environment.name, run.environment.effect)}><Badge tone="cyan">Environment</Badge> <b>{run.environment.name}</b> {!simple && <span className="text-muted">{fillUnknown(run.environment.name, run.environment.effect)}</span>}</li>}
                {run.strategies.map((s) => <li key={s.name} title={fillUnknown(s.name, s.effect)}><Badge tone={s.rarity === "Prismatic" ? "violet" : s.rarity === "Gold" ? "gold" : "default"}>{s.rarity}</Badge> <b>{s.name}</b> {!simple && <span className="text-muted">{fillUnknown(s.name, s.effect)}</span>}</li>)}
              </ul>
            </Panel>
          )}
          <Verbose><Rules /></Verbose>
        </div>
      </div>
      <Modal open={!!sheet} onClose={() => setSheet(null)} title={sheet ? `${sheet.name} · details` : "Details"} wide>
        {sheet && <CharacterSheet key={`${sheet.name}-${sheet.stars}`} pack={pack} name={sheet.name} stars={sheet.stars} items={sheet.items} bag={run.bag} place={sheet.place} />}
      </Modal>
    </div>
  );
}

/** Bonds you're one or two characters away from, so the list isn't empty early on. */
function BondsInactive({ run, pack }: { run: RunState; pack: CwPack }) {
  const names = new Set(deployed(run).map((u) => u.name));
  const near = runBonds(run, pack)
    .map((b) => ({ b, count: b.members.filter((m) => names.has(m)).length }))
    .filter((x) => x.count > 0 && x.b.levels[0] && x.count < x.b.levels[0].count)
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);
  if (!near.length) return null;
  return (
    <ul className="mt-2 space-y-0.5 border-t border-line pt-2 text-[11px] text-faint">
      {near.map(({ b, count }) => <li key={b.name} className="flex justify-between gap-2"><span className="truncate">{b.name}</span><span>{count}/{b.levels[0].count}</span></li>)}
    </ul>
  );
}

