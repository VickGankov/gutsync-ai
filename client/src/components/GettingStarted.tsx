import { useState } from "react";
import { Link } from "wouter";
import { Check, ChevronRight } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useSupplements } from "@/components/SupplementChecklist";

const KEY = "tp-getting-started-dismissed";
const read = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };

/** Four-step checklist that ticks itself from the person's data. Dismissible, and gone once finished. */
export default function GettingStarted() {
  const [dismissed, setDismissed] = useState(read);
  const dash = trpc.insights.dashboard.useQuery({ tzOffsetMinutes: new Date().getTimezoneOffset() }, { enabled: !dismissed });
  const supps = useSupplements();
  const doses = trpc.dose.list.useQuery(undefined, { enabled: !dismissed });
  const fit = trpc.fitness.summary.useQuery({ tzOffsetMinutes: new Date().getTimezoneOffset() }, { enabled: !dismissed });
  if (dismissed || !dash.data || !doses.data || !fit.data) return null;

  const steps = [
    { label: "Log your first meal", done: dash.data.totalMeals > 0, href: "/log" },
    { label: "Log a symptom", done: dash.data.totalSymptoms > 0, href: "/log" },
    { label: "Add a supplement or a dose", done: supps.items.length > 0 || doses.data.doses.length > 0, href: "/progress" },
    { label: "Log your weight", done: fit.data.days.some(d => d.weightLb != null), href: "/progress" },
  ];
  const n = steps.filter(s => s.done).length;
  if (n === steps.length) return null;
  const hide = () => { try { localStorage.setItem(KEY, "1"); } catch { /* ignore */ } setDismissed(true); };

  return (
    <section className="tc tc-warm border rounded-2xl p-4 mb-4" aria-label="Getting started">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Getting started <span className="ml-1 text-xs font-normal text-muted-foreground">{n} of {steps.length}</span></h2>
        <button type="button" onClick={hide} className="text-xs font-semibold text-[var(--action)] underline decoration-[var(--action)]/30 underline-offset-4">Hide</button>
      </div>
      <div className="mt-2 h-1.5 rounded-full bg-muted overflow-hidden"><div className="h-full rounded-full bg-[var(--tone-lime)] transition-all" style={{ width: `${(n / steps.length) * 100}%` }} /></div>
      <ul className="mt-3 space-y-1.5">
        {steps.map(s => {
          const inner = (
            <>
              <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${s.done ? "bg-[var(--tone-lime)] border-transparent text-[oklch(0.3_0.08_125)]" : "border-border bg-card"}`}>{s.done && <Check className="h-3 w-3" strokeWidth={3} />}</span>
              <span className={`flex-1 text-sm ${s.done ? "text-muted-foreground line-through" : "font-medium"}`}>{s.label}</span>
              {!s.done && <ChevronRight className="h-4 w-4 text-[var(--action)]" />}
            </>
          );
          return <li key={s.label}>{s.done ? <div className="flex items-center gap-3 px-1 py-1.5">{inner}</div> : <Link href={s.href} className="flex items-center gap-3 rounded-xl border border-[color-mix(in_oklab,var(--action)_25%,var(--border))] bg-card px-3 py-2 shadow-sm active:scale-[0.99]">{inner}</Link>}</li>;
        })}
      </ul>
    </section>
  );
}
