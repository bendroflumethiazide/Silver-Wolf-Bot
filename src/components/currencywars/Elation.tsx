"use client";

import { Sparkles } from "lucide-react";
import { AHA, ELATION_ASSUMED, ELATION_KITS, PUNCHLINE, UNKNOWN_PID, type ElationPrep } from "@/lib/currencywars/elation";
import type { CwPack } from "@/lib/currencywars/sim";
import { cx, Panel } from "../ui";
import { CwImg, ItemIcon } from "./shared";
import { useSimple } from "./simple";

const pct = (x: number) => `${Math.round(x * 100)}%`;

/**
 * Elation and Aha before a fight: Aha's star, SPD and equipment, Punchline at the start, who joins Aha Instant and in
 * what order. This is preparation information (`ElationPrep`). What Elation really does is played in the fight and
 * shown in the fight view and the battle report; the two figures here that the fight can change are labelled
 * estimates: Aha's SPD (an affix such as Speed Alternation changes the SPD it is worked out from) and Aha's turns.
 */
export function ElationPanel({ pack, prep: elation, star, items, ahaStats, onGive, giving }: {
  pack: CwPack; prep: ElationPrep; star: number; items: string[];
  ahaStats: { strength: number; dmg: number; lucky: number; luckyDmg: number; spdAmp: number } | null;
  onGive?: () => void; giving?: string | null;
}) {
  const simple = useSimple();
  if (!elation.active) return null;
  // A participant whose Participant ID no page gives stands first, as in the fight (ASSUMED), and is marked.
  const unknown = new Set(elation.unknownId ?? []);
  const order = [...elation.participants.map((n) => ({ n, pid: unknown.has(n) ? UNKNOWN_PID : ELATION_KITS[n]?.last ? 1000 : ELATION_KITS[n]?.pid ?? 0 })), ...(star ? [{ n: "Aha", pid: AHA.pid }] : [])].sort((a, b) => a.pid - b.pid).map((o) => o.n);
  return (
    <Panel title={<span className="flex items-center gap-2"><Sparkles size={15} className="text-[#e8735e]" /> Elation · Aha</span>}
      actions={<span className="flex items-center gap-1 text-xs text-muted"><CwImg kind="misc" name="Punchline" size={18} />Punchline at start <b className="text-text">{elation.punchlineStart}</b></span>}>
      <div className="space-y-2 text-xs">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="Aha" value={star ? `${"★".repeat(star)} (${star} slot${star === 1 ? "" : "s"})` : "not summoned"} />
          <Stat label="Aha SPD (estimate)" value={`≈ ${Math.round(elation.ahaSpd)}`} title="An estimate from the squad's SPD before the fight. Rules that change SPD inside the fight (Speed Alternation) are not in it. The battle report shows the SPD Aha really had." />
          <Stat label="Aha turns (estimate)" value={`≈ ${elation.turnsEstimate}`} title="An estimate: Aha's own turns if the fight lasts the whole countdown. The fight itself decides." />
          <Stat label="Punchline at start" value={String(elation.punchlineStart)} />
        </div>
        {ahaStats && (
          <p className="text-muted">Aha gives Elation characters during Elation Skills: strength +{pct(ahaStats.strength)}, DMG Amp +{pct(ahaStats.dmg)}, Lucky Strike Rate +{pct(ahaStats.lucky)}, Lucky Strike DMG +{pct(ahaStats.luckyDmg)}{ahaStats.spdAmp ? `; Aha SPD Amp +${pct(ahaStats.spdAmp)}` : ""}.</p>
        )}
        {star > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-muted">Aha&apos;s equipment:</span>
            {items.map((it, i) => <span key={i} className="inline-flex items-center gap-1 rounded border border-white/15 px-1.5 py-0.5" title={it}><ItemIcon pack={pack} name={it} size={12} />{it}</span>)}
            {onGive && giving && <button type="button" onClick={onGive} className="rounded border border-[#e8735e]/60 px-2 py-0.5 text-[#ffb3a5] hover:bg-[#e8735e]/15">Give {giving} to Aha</button>}
          </div>
        )}
        <div>
          <p className="mb-1 text-muted">Aha Instant order (Participant ID):</p>
          <ol className="flex flex-wrap gap-1">{order.map((n, i) => <li key={n} title={unknown.has(n) ? "No page gives this character's Participant ID. Assumed: before the known IDs, in board order." : undefined} className={cx("rounded-full border px-2 py-0.5", n === "Aha" ? "border-[#e8735e]/60 text-[#ffb3a5]" : unknown.has(n) ? "border-dashed border-white/30" : "border-white/20")}>{i + 1}. {n}{unknown.has(n) ? " (ID unknown, place assumed)" : ""}</li>)}</ol>
        </div>
        {elation.hiddenMmrStart !== undefined && <p className="text-muted">Silver Wolf LV.999 starts each fight with <b className="text-text">{elation.hiddenMmrStart}</b> Hidden MMR. It rises with the Punchline the squad gains in the fight; her DMG Amplification starts when it reaches 180.</p>}
        <p className="text-faint">Before the fight. Punchline, Lucky Strikes and Elation DMG come from the fight itself: see the battle report.</p>
        {!simple && <p className="text-faint">Punchline is shared; Elation DMG × (1 + 5·P / (P + 240)). After each Aha Instant, participants get Certified Banger equal to the Punchline counted (2 turns each). Battle start: {PUNCHLINE.startPerElation} Punchline per Elation character and {PUNCHLINE.startBanger} Certified Banger each. Assumed: Elation DMG scale, &quot;Let There Be Laughter&quot; {ELATION_ASSUMED.laughterMult}% per hit.</p>}
      </div>
    </Panel>
  );
}

function Stat({ label, value, title }: { label: string; value: string; title?: string }) {
  return <div title={title} className="rounded border border-white/10 bg-black/25 px-2 py-1.5"><p className="text-[10px] uppercase tracking-wider text-faint">{label}</p><p className="font-semibold text-text">{value}</p></div>;
}
