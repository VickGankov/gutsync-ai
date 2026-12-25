// Every logged dose, newest first, grouped by month. Filter by compound; tap a dose to edit or delete it.

import { useMemo, useState } from "react";
import { ArrowLeft, Loader2, Pencil } from "lucide-react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { SITE_LABEL, compoundKey, fmtMg, type Site } from "@shared/dose";
import DoseEditor from "@/components/protocol/DoseEditor";

const chip = (on: boolean) =>
  `px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${on ? "bg-primary text-primary-foreground border-primary" : "bg-muted/60 text-muted-foreground border-transparent"}`;

export default function DoseLog() {
  const { isAuthenticated } = useAuth();
  const [, navigate] = useLocation();
  const query = trpc.dose.list.useQuery(undefined, { enabled: isAuthenticated });
  const doses = query.data?.doses ?? [];
  const [filter, setFilter] = useState<string | null>(null);
  const [editId, setEditId] = useState<number | null>(null);

  const compounds = useMemo(() => {
    const m = new Map<string, string>();
    for (const d of doses) if (!m.has(compoundKey(d.compound))) m.set(compoundKey(d.compound), d.compound);
    return Array.from(m.entries());
  }, [doses]);
  const shown = filter ? doses.filter(d => compoundKey(d.compound) === filter) : doses;
  const groups = useMemo(() => {
    const out: { label: string; rows: typeof shown }[] = [];
    for (const d of shown) {
      const label = new Date(d.loggedAt).toLocaleDateString(undefined, { month: "long", year: "numeric" });
      const last = out[out.length - 1];
      if (last && last.label === label) last.rows.push(d); else out.push({ label, rows: [d] });
    }
    return out;
  }, [shown]);
  const back = () => (window.history.length > 1 ? window.history.back() : navigate("/progress"));

  return (
    <div className="px-4 pt-6 pb-28 max-w-lg mx-auto">
      <button type="button" onClick={back} className="flex items-center gap-1.5 text-sm text-muted-foreground mb-4">
        <ArrowLeft className="w-4 h-4" /> Back to Progress
      </button>
      <h1 className="text-3xl tracking-tight">Dose log</h1>
      <p className="text-sm text-muted-foreground mt-1">{shown.length} {shown.length === 1 ? "dose" : "doses"}{filter ? "" : " in total"}. Tap one to edit or delete it.</p>
      {compounds.length > 1 && (
        <div className="flex flex-wrap gap-1.5 mt-4">
          <button type="button" aria-pressed={!filter} className={chip(!filter)} onClick={() => setFilter(null)}>All</button>
          {compounds.map(([k, name]) => (
            <button key={k} type="button" aria-pressed={filter === k} className={chip(filter === k)} onClick={() => setFilter(filter === k ? null : k)}>{name}</button>
          ))}
        </div>
      )}
      {query.isLoading && <div className="flex justify-center py-10"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>}
      {query.isSuccess && doses.length === 0 && <p className="text-sm text-muted-foreground mt-6">No doses logged yet.</p>}
      {groups.map(g => (
        <section key={g.label} className="mt-5">
          <h2 className="text-xs uppercase tracking-wider text-muted-foreground font-medium mb-1">{g.label}</h2>
          <div className="divide-y divide-border/50">
            {g.rows.map(d => editId === d.id ? (
              <div key={d.id} className="py-2"><DoseEditor dose={d} onClose={() => setEditId(null)} /></div>
            ) : (
              <button key={d.id} type="button" onClick={() => setEditId(d.id)} aria-label={`Edit ${d.compound} dose`}
                className="w-full flex items-center justify-between gap-2 py-2.5 text-left hover:bg-muted/40">
                <span className="min-w-0 text-sm">
                  <span className="font-medium">{fmtMg(d.doseMcg)}</span> {d.compound}
                  <span className="block text-xs text-muted-foreground">
                    {new Date(d.loggedAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                    {d.site && ` · ${SITE_LABEL[d.site as Site] ?? d.site}`}
                    {d.notes && ` · ${d.notes}`}
                  </span>
                </span>
                <Pencil className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
