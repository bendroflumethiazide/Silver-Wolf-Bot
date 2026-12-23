"use client";

import { CheckCircle2, CircleDashed, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { abilityCard } from "@/lib/currencywars/abilities";
import { bondsOf } from "@/lib/currencywars/bonds";
import { coverageOf, COUNT_RULE, countSentences, LABEL, whyOf, type Play, type View } from "@/lib/currencywars/coverage";
import { infoOf } from "@/lib/currencywars/fight/squad";
import { kitScale, profileOf, profileSummary, typicalMoves } from "@/lib/currencywars/profiles";
import type { CwPack } from "@/lib/currencywars/sim";
import { cx, Panel } from "../ui";
import { AbilityTags } from "./CharacterCard";
import { Portrait } from "./shared";
import { Verbose } from "./simple";

const TONE: Record<Play, string> = {
  played: "text-emerald-300", partial: "text-amber-200", "not-played": "text-rose-300", description: "text-muted",
};

function PositionAudit({ pack, view }: { pack: CwPack; view: View }) {
  const { owner, place, stars, cost } = view;
  // As the fight reads the character (a summoned one has no page of their own: fight/squad.ts infoOf).
  const info = infoOf(pack, owner);
  const card = abilityCard(info, place, cost);
  const fights = profileSummary(profileOf(info, owner, stars, place, cost, typicalMoves(pack)));
  const scale = kitScale(pack, owner, stars, place, cost, info);
  return (
    <section>
      <h4 className="mb-1 flex flex-wrap items-center gap-2 text-xs font-semibold">
        {place === "on" ? "On-Field" : "Off-Field"} · {cost}-cost · {stars}★
        {card && <><span className="text-muted">{card.name}</span><AbilityTags size="sm" labels={card.labels} /></>}
      </h4>
      {card?.desc && <p className="mb-1 text-[11px] text-muted">{card.desc}</p>}
      <p className="mb-1 text-[11px] text-violet-200">{view.typical} {fights.join(" · ")}</p>
      <p className="mb-2 text-[11px] text-faint">Kit size is {scale.scale.toFixed(2)}× the typical 1★ kit.
        {scale.relRaw !== scale.rel && <> Measured {scale.relRaw.toFixed(2)}× before limits.</>}</p>
      <ul className="space-y-2 text-[11px]">
        {view.sentences.map(s => (
          <li key={s.id} className="[overflow-wrap:anywhere]">
            <b className={TONE[s.status]}>{LABEL[s.status]}</b> · <b>{s.ability}</b> {s.text}
            {s.effects.map(e => (
              <p key={e.id} className="mt-0.5 text-muted">
                {s.effects.length > 1 && <span className={TONE[e.status]}>{e.kind} · {LABEL[e.status]} · </span>}
                <span title={e.source}>{e.provenance}</span> · {whyOf(e)}
              </p>
            ))}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function RosterAudit({ pack }: { pack: CwPack }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [stars, setStars] = useState(1);
  const record = useMemo(() => coverageOf(pack, stars), [pack, stars]);
  const shown = record.characters.filter(r => r.owner.toLowerCase().includes(q.toLowerCase()));
  return (
    <Panel title={`Roster audit · ${record.characters.length} characters`} actions={
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <select aria-label="Audit star rating" className="rounded border border-line bg-black/50 p-1" value={stars} onChange={e => setStars(Number(e.target.value))}>
          {[1, 2, 3, 4].map(n => <option key={n} value={n}>{n}★</option>)}
        </select>
        <label className="flex items-center gap-1"><Search size={12} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Find" aria-label="Find a character" className="w-32" /></label>
      </div>
    }>
      <Verbose><p className="mb-2 text-xs text-muted">{COUNT_RULE} VERIFIED refers to the wiki source. Played requires a check of the effect’s owner, condition, amount, target and timing.</p></Verbose>
      <div className="mb-3 flex flex-wrap gap-3 text-xs">
        {(Object.keys(LABEL) as Play[]).map(s => <span key={s} className={TONE[s]}>{record.counts[s]} {LABEL[s]}</span>)}
      </div>
      <ul className="space-y-1.5">
        {shown.map(({ owner, cost, views, missing, via }) => {
          const counts = countSentences(views.flatMap(v => v.sentences));
          const cards = views.map(v => abilityCard(infoOf(pack, owner), v.place, v.cost));
          return (
            <li key={owner} className="rounded-lg border border-white/10 bg-black/20">
              <button type="button" onClick={() => setOpen(open === owner ? null : owner)} aria-expanded={open === owner} className="flex w-full flex-wrap items-center gap-2 px-2 py-1.5 text-left text-xs">
                <Portrait name={owner} cost={cost} size={28} />
                <b className="min-w-[8rem] flex-1 text-sm text-text">{owner}</b>
                <span className="text-faint">{cost}-cost</span>
                <Check ok={!!pack.info?.[owner]} label="Page" />
                <Check ok={!!cards.length && cards.every(c => !!c?.desc)} label="Summary" />
                <Check ok={!!cards.length && cards.every(c => !!c?.labels.length)} label="Labels" />
                <Check ok={bondsOf(pack, owner).length > 0} label="Bonds" />
                <span className="ml-auto text-muted">{missing ?? `${counts.played} played · ${counts.partial} partly · ${counts["not-played"]} not played`}</span>
              </button>
              {open === owner && (views.length > 0 || !!via) && <div className="space-y-3 border-t border-white/10 px-2 py-2">
                {via && <p className="text-[11px] text-muted">{via}</p>}
                {views.map(v => <PositionAudit key={v.id} pack={pack} view={v} />)}
              </div>}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function Check({ ok, label }: { ok: boolean; label: string }) {
  return <span className={cx("inline-flex items-center gap-0.5", ok ? "text-emerald-300" : "text-faint")} title={label}>{ok ? <CheckCircle2 size={11} /> : <CircleDashed size={11} />}<span className="hidden sm:inline">{label}</span></span>;
}
