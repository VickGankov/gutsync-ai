// Vial tracker: how much is left in the vial you are using and when it passes the beyond-use date you chose.
// Assumes every dose of that compound logged since mixing came from this vial. The beyond-use days are yours to enter;
// follow the guidance that came with the product or from your pharmacist. This never suggests a dose.

import { useMemo, useState } from "react";
import { AlertTriangle, Plus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { fmtMg, mgToMcg, type DoseRow } from "@shared/dose";
import { vialStatus, type VialRow, type VialState } from "@shared/doseInsights";
import { COMPOUND_PRESETS } from "@shared/dose";

const inputCls = "w-full rounded-xl border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30";
const dateStr = (ms: number) => new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const toDateInput = (ms: number) => new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

const NOTE: Record<VialState, (r: ReturnType<typeof vialStatus>) => string | null> = {
  ok: () => null,
  low: r => `About ${r.dosesLeft} dose${r.dosesLeft === 1 ? "" : "s"} left at your last dose size.`,
  empty: () => "Used up, going by your logged doses.",
  expiring: r => `Reaches your beyond-use date in ${r.daysToExpiry} day${r.daysToExpiry === 1 ? "" : "s"}.`,
  expired: () => "Past the beyond-use date you set.",
};

export default function VialTracker({ vials, doses, defaultCompound }: { vials: VialRow[]; doses: DoseRow[]; defaultCompound: string }) {
  const utils = trpc.useUtils();
  const refresh = () => utils.dose.list.invalidate();
  const add = trpc.dose.addVial.useMutation({
    onSuccess: () => { refresh(); setOpen(false); setTotal(""); setLabel(""); toast.success("Vial added"); },
    onError: e => toast.error(e.message),
  });
  const finish = trpc.dose.finishVial.useMutation({ onSuccess: refresh, onError: e => toast.error(e.message) });
  const remove = trpc.dose.removeVial.useMutation({ onSuccess: refresh, onError: e => toast.error(e.message) });

  const [open, setOpen] = useState(false);
  const [compound, setCompound] = useState(defaultCompound);
  const [total, setTotal] = useState("");
  const [unit, setUnit] = useState<"mg" | "mcg">("mg");
  const [mixed, setMixed] = useState(toDateInput(Date.now()));
  const [bud, setBud] = useState("28");
  const [label, setLabel] = useState("");

  const now = Date.now();
  const rows = useMemo(() => vials.map(v => ({ v, s: vialStatus(v, doses, now) })), [vials, doses, now]);
  const active = rows.filter(r => !r.v.finishedAt);
  const done = rows.filter(r => r.v.finishedAt);

  const submit = () => {
    const amount = Number(total), days = Number(bud);
    if (!compound.trim()) return toast.error("Enter the compound");
    if (!Number.isFinite(amount) || amount <= 0) return toast.error(`Enter the vial amount in ${unit}`);
    if (!Number.isInteger(days) || days < 1 || days > 365) return toast.error("Enter beyond-use days between 1 and 365");
    const mixedAt = new Date(`${mixed}T12:00:00`).getTime();
    add.mutate({ compound: compound.trim(), totalMcg: unit === "mg" ? mgToMcg(amount) : Math.round(amount), beyondUseDays: days, mixedAt: Math.min(mixedAt, Date.now()), ...(label.trim() ? { label: label.trim() } : {}) });
  };

  return (
    <div>
      {active.length === 0 && !open && <p className="text-xs text-muted-foreground">No vial being tracked. Add one to see how much is left and when it passes your beyond-use date.</p>}
      <div className="space-y-2">
        {active.map(({ v, s }) => {
          const pct = Math.max(0, Math.min(100, Math.round((s.remainingMcg / v.totalMcg) * 100)));
          const note = NOTE[s.state](s);
          const warn = s.state === "expired" || s.state === "empty" || s.state === "expiring" || s.state === "low";
          return (
            <div key={v.id} className="rounded-xl border border-border/60 bg-background p-3">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-sm font-medium truncate">{v.compound}{v.label ? <span className="text-muted-foreground font-normal"> · {v.label}</span> : null}</p>
                <p className="text-[11px] text-muted-foreground shrink-0">Mixed {dateStr(v.mixedAt)}</p>
              </div>
              <div className="mt-2 h-1.5 rounded-full bg-muted overflow-hidden"><div className={`h-full rounded-full ${warn ? "bg-coral" : "bg-primary"}`} style={{ width: `${pct}%` }} /></div>
              <p className="mt-1.5 text-xs text-muted-foreground">
                <span className="text-foreground font-medium">{fmtMg(s.remainingMcg)}</span> of {fmtMg(v.totalMcg)} left · {s.dosesTaken} dose{s.dosesTaken === 1 ? "" : "s"} logged
                {s.dosesLeft !== null && s.state !== "empty" ? ` · about ${s.dosesLeft} more` : ""}
              </p>
              <p className="text-[11px] text-muted-foreground">Beyond-use {dateStr(s.expiresAt)} ({v.beyondUseDays} days){s.daysToExpiry > 0 ? ` · ${s.daysToExpiry} left` : ""}</p>
              {note && <p className={`mt-1.5 flex items-center gap-1 text-xs font-medium ${warn ? "text-coral" : ""}`}><AlertTriangle className="h-3 w-3" />{note}</p>}
              <div className="mt-2 flex gap-3 text-[11px]">
                <button type="button" className="underline underline-offset-2" onClick={() => finish.mutate({ id: v.id, finished: true })}>Mark finished</button>
                <button type="button" className="underline underline-offset-2 text-muted-foreground" onClick={() => remove.mutate({ id: v.id })}>Delete</button>
              </div>
            </div>
          );
        })}
      </div>

      {open ? (
        <div className="mt-2 rounded-xl border border-border/60 p-3 space-y-2.5">
          <div className="flex flex-wrap gap-1.5">
            {COMPOUND_PRESETS.slice(0, 5).map(c => (
              <button key={c} type="button" onClick={() => setCompound(c)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium ${compound === c ? "bg-primary text-primary-foreground" : "bg-muted/60 text-muted-foreground"}`}>{c}</button>
            ))}
          </div>
          <input className={inputCls} value={compound} onChange={e => setCompound(e.target.value)} placeholder="Compound" maxLength={80} />
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[11px] text-muted-foreground">
              <span className="flex items-center justify-between">Amount in vial
                <span className="flex gap-1">{(["mg", "mcg"] as const).map(u => (
                  <button key={u} type="button" onClick={() => setUnit(u)} className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${unit === u ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{u}</button>
                ))}</span>
              </span>
              <input className={`${inputCls} mt-1`} type="number" inputMode="decimal" min="0" value={total} onChange={e => setTotal(e.target.value)} placeholder={unit === "mg" ? "e.g. 10" : "e.g. 5000"} />
            </label>
            <label className="text-[11px] text-muted-foreground">Mixed on
              <input className={`${inputCls} mt-1`} type="date" max={toDateInput(Date.now())} value={mixed} onChange={e => setMixed(e.target.value)} />
            </label>
          </div>
          <label className="block text-[11px] text-muted-foreground">Beyond-use days
            <input className={`${inputCls} mt-1`} type="number" inputMode="numeric" min="1" max="365" value={bud} onChange={e => setBud(e.target.value)} />
            <span className="block mt-1">Prefilled with 28, a common figure. Use what your supplier or pharmacist says for this product.</span>
          </label>
          <input className={inputCls} value={label} onChange={e => setLabel(e.target.value)} placeholder="Label (optional): batch or vendor" maxLength={60} />
          <div className="flex gap-2">
            <Button size="sm" className="h-9" onClick={submit} disabled={add.isPending}>{add.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />}Add vial</Button>
            <Button size="sm" variant="ghost" className="h-9" onClick={() => setOpen(false)}>Cancel</Button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => { setCompound(defaultCompound); setOpen(true); }} className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary"><Plus className="h-3.5 w-3.5" />Add a vial</button>
      )}

      {done.length > 0 && (
        <details className="mt-2 text-[11px] text-muted-foreground">
          <summary className="cursor-pointer">Finished vials ({done.length})</summary>
          <ul className="mt-1 space-y-1">
            {done.slice(0, 10).map(({ v, s }) => (
              <li key={v.id} className="flex items-center justify-between gap-2">
                <span>{v.compound}{v.label ? ` · ${v.label}` : ""} · {fmtMg(v.totalMcg)} · {s.dosesTaken} doses · mixed {dateStr(v.mixedAt)}</span>
                <button type="button" className="underline underline-offset-2" onClick={() => remove.mutate({ id: v.id })}>Delete</button>
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="mt-2 text-[10px] text-muted-foreground leading-snug">Estimates assume every dose of that compound logged since mixing came from this vial, and don't account for wasted volume.</p>
    </div>
  );
}
