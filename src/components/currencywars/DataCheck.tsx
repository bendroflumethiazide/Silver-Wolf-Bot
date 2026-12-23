"use client";

import { CircleAlert, CircleCheck } from "lucide-react";
import { useMemo } from "react";
import { Badge, Button, Panel } from "@/components/ui";
import { catalogOf, type Catalog, type DataNote } from "@/lib/currencywars/catalog";
import type { CwPack } from "@/lib/currencywars/sim";

const AREAS: DataNote["area"][] = ["Characters", "Equipment", "Investments", "Bonds", "Ranks", "Opponents"];
const problemsOf = (c: Catalog) => c.notes.filter((n) => n.level === "problem").length;

/** The header button: the downloaded data is read and cross-checked once, and this says how it went. */
export function DataCheckButton({ pack, open, onToggle }: { pack: CwPack; open: boolean; onToggle: () => void }) {
  const c = useMemo(() => catalogOf(pack), [pack]);
  const bad = problemsOf(c);
  return (
    <Button size="sm" variant="ghost" onClick={onToggle} aria-expanded={open} aria-controls="cw-data-check" title="Every character, item, plan, Bond and rank in the downloaded data, cross-checked">
      {bad ? <CircleAlert size={14} className="text-warn" /> : <CircleCheck size={14} className="text-ok" />}
      Data check: {bad ? `${bad} problem${bad === 1 ? "" : "s"}` : "OK"}{c.notes.length - bad ? ` · ${c.notes.length - bad} notes` : ""}
    </Button>
  );
}

export function DataCheckPanel({ pack, onClose }: { pack: CwPack; onClose: () => void }) {
  const c = useMemo(() => catalogOf(pack), [pack]);
  const n = c.counts;
  const plans = n.environments + n.strategies;
  const facts: [string, string][] = [
    ["Characters", `${n.characters} · ${n.withPage} with a wiki page loaded · ${n.withNumbers} with damage numbers the move reader recognizes`],
    ["Equipment", `${n.basic} basic · ${n.advanced} advanced · ${n.emblems} Emblems · ${n.recipes} recipes that work`],
    // The run parser's reading of each plan (run.ts effectCoverage), approximations included: not a tested fight.
    ["Investments", `${plans} plans · ${n.full} read in full by the run parser · ${n.partly} partly read · ${n.none} not read`],
    ["Bonds", `${n.bonds} Bonds · ${n.bondLevels} levels`],
    ["Ranks", `${n.ranks} rank steps${n.corrected ? ` · ${n.corrected} values smoothed` : ""}`],
    ["Opponents", `${n.opponents}`],
  ];
  return (
    <Panel id="cw-data-check" title="Data check" actions={<Button size="sm" variant="ghost" onClick={onClose}>Close</Button>}>
      <p className="text-sm text-muted">
        The run parser checks each downloaded plan. It counts approximations and conditional grants. The data check also compares characters, equipment, recipes, Bonds, ranks and opponents.
        A <b className="text-text">problem</b> flags a failed download or data that can affect play. A <b className="text-text">note</b> explains the available data or a simulator assumption.
      </p>
      <dl className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
        {facts.map(([k, v]) => <div key={k} className="flex gap-2"><dt className="w-24 shrink-0 text-faint">{k}</dt><dd className="text-text">{v}</dd></div>)}
      </dl>
      {c.notes.length === 0 ? <p className="mt-3 text-sm text-ok">Nothing to report.</p> : (
        <div className="mt-4 space-y-3" aria-label="Data check findings">
          {AREAS.map((area) => {
            const list = c.notes.filter((x) => x.area === area).sort((a, b) => (a.level === b.level ? 0 : a.level === "problem" ? -1 : 1));
            if (!list.length) return null;
            return (
              <section key={area}>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-faint">{area}</h3>
                <ul className="mt-1 space-y-1">
                  {list.map((x, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-muted [overflow-wrap:anywhere]">
                      <Badge tone={x.level === "problem" ? "bad" : "default"} className="mt-0.5 shrink-0">{x.level}</Badge><span>{x.text}</span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </Panel>
  );
}
