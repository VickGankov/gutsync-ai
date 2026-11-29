// What changed in the protocol, and what the user's own log shows before and after a change.
// Counts what was logged. A difference is not proof the change caused it, and it gives no dosing advice.

import { useMemo } from "react";
import { fmtMg, type DoseRow, type SymptomRow } from "@shared/dose";
import { compareAroundChange, protocolChanges, sideEffectsByDoseLevel, type ScheduleHistoryRow } from "@shared/doseInsights";
import { getSymptomLabel } from "@/lib/store";

const fmtDay = (ms: number) => new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" });

export default function ProtocolChanges({ focusKey, focusName, doses, symptoms, history, spaced }: {
  focusKey: string;
  focusName: string;
  doses: DoseRow[];
  symptoms: SymptomRow[];
  history: ScheduleHistoryRow[];
  spaced: boolean;
}) {
  const changes = useMemo(() => protocolChanges(doses, history).filter(c => c.compoundKey === focusKey), [doses, history, focusKey]);
  // Compare around the newest change that is at least a week old; a fresh one waits so both sides are the same length.
  const target = useMemo(() => {
    for (const c of changes) { const r = compareAroundChange(symptoms, c.at); if (r) return { change: c, compare: r }; }
    return null;
  }, [symptoms, changes]);
  const levels = useMemo(() => (spaced ? sideEffectsByDoseLevel(doses, symptoms) : null), [doses, symptoms, spaced]);
  const compare = target?.compare ?? null;
  const shown = target?.change ?? changes[0];

  if (changes.length === 0 && !levels) return null;

  return (
    <div className="mt-3 space-y-3">
      {changes.length > 0 && (
        <div>
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium mb-1">Changes to {focusName}</p>
          <ul className="space-y-1">
            {changes.slice(0, 6).map((c, i) => (
              <li key={i} className="flex items-baseline gap-2 text-xs">
                <span className="w-12 shrink-0 text-muted-foreground">{fmtDay(c.at)}</span>
                <span>{c.text}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {shown && (
        <div className="rounded-xl bg-muted/50 p-3">
          <p className="text-xs font-medium">Before and after {fmtDay(shown.at)} <span className="font-normal text-muted-foreground">· {shown.text}</span></p>
          {compare ? (
            <>
              <div className="mt-2 grid grid-cols-2 gap-2 text-center">
                {([["Before", compare.before], ["After", compare.after]] as const).map(([label, w]) => (
                  <div key={label} className="rounded-lg bg-background px-2 py-2">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label} · {Math.round(w.days)} days</p>
                    <p className="font-display text-xl leading-none mt-1">{w.perWeek}<span className="text-[11px] font-sans text-muted-foreground"> / week</span></p>
                    <p className="text-[10px] text-muted-foreground mt-0.5">{w.symptoms} symptom{w.symptoms === 1 ? "" : "s"}{w.symptoms ? ` · avg ${w.avgSeverity}/5` : ""}</p>
                  </div>
                ))}
              </div>
              {compare.types.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {compare.types.map(t => (
                    <span key={t.type} className="text-[11px] px-2 py-1 rounded-full bg-background">{getSymptomLabel(t.type)} {t.before} → {t.after}</span>
                  ))}
                </div>
              )}
              <p className="text-[10px] text-muted-foreground mt-2">Negative symptoms you logged, all sources. Other things changed too, so treat this as a lead to discuss with your doctor, not a verdict.</p>
            </>
          ) : (
            <p className="text-[11px] text-muted-foreground mt-1">Shows up once a week has passed since the change, so both sides have the same length.</p>
          )}
        </div>
      )}

      {levels && (
        <div>
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground font-medium mb-1">Symptoms in the 3 days after a dose, by dose size</p>
          <div className="rounded-xl border border-border/60 overflow-hidden">
            {levels.map((l, i) => (
              <div key={l.doseMcg} className={`flex items-center justify-between px-3 py-2 text-xs ${i ? "border-t border-border/50" : ""}`}>
                <span className="w-14 shrink-0 font-medium">{fmtMg(l.doseMcg)}</span>
                <span className="text-right">
                  <span className="block text-foreground font-medium">{l.perDose} per dose</span>
                  <span className="block text-[11px] text-muted-foreground">{l.doses} doses · {l.symptoms} symptoms{l.symptoms ? ` · avg ${l.avgSeverity}/5` : ""}</span>
                </span>
              </div>
            ))}
          </div>
          <p className="text-[10px] text-muted-foreground mt-1">Only doses at least 3 days old are counted. Sizes with fewer than 2 doses are left out.</p>
        </div>
      )}
    </div>
  );
}
