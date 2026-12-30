// The meals behind one Insights comparison: same food, same 90-day range, same six-hour window,
// including meals where no symptom followed.

import { ArrowLeft, Loader2 } from "lucide-react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { getSymptomLabel } from "@/lib/store";
import { MealComparison, Outcome } from "@/components/MealComparison";
import { useState } from "react";

const when = (ms: number) =>
  new Date(ms).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export default function TriggerMeals() {
  const { isAuthenticated } = useAuth();
  const [, navigate] = useLocation();
  const q = new URLSearchParams(window.location.search);
  const name = q.get("name") ?? "";
  const symptom = q.get("symptom") ?? "";
  const query = trpc.insights.triggerMeals.useQuery({ name, symptom }, { enabled: isAuthenticated && !!name && !!symptom });
  const rows = query.data?.rows ?? [];
  const label = getSymptomLabel(symptom as never).toLowerCase();
  const [filter, setFilter] = useState<"all" | "logged" | "absent">("all");
  const shown = rows.filter(r => filter === "all" || (filter === "logged") === !!r.hit);
  const back = () => (window.history.length > 1 ? window.history.back() : navigate("/insights"));

  return (
    <div className="px-4 pt-6 pb-28 max-w-lg mx-auto">
      <button type="button" onClick={back} className="flex items-center gap-1.5 text-sm text-muted-foreground mb-4">
        <ArrowLeft className="w-4 h-4" /> Back to Insights
      </button>
      <h1 className="text-2xl tracking-tight break-words first-letter:uppercase">{rows.length || ""} meals with {name}</h1>
      <p className="text-sm text-muted-foreground mt-1">
        Meals from the last {query.data?.lookbackDays ?? 90} days that included {name}, and whether {label} was logged within 6 hours.
        Meals from the last 6 hours aren't counted yet.
      </p>
      {query.isLoading && <div className="flex justify-center py-10"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>}
      {query.isSuccess && rows.length === 0 && <p className="text-sm text-muted-foreground mt-6">No matching meals in this range.</p>}
      {query.isError && <button onClick={() => query.refetch()} className="my-4 text-sm underline">Couldn’t load meals. Try again</button>}
      {rows.length > 0 && (
        <>
          <p className="mt-2 text-sm">Timing alone can’t establish a cause. A blank record doesn’t tell us how you felt.</p>
          <MealComparison rows={rows} label={label} name={name} />
          <h2 className="mt-6 text-lg">Meal history</h2>
          <div role="group" aria-label={"Filter meals by " + label} className="mt-2 flex flex-wrap gap-1.5">
            {(["all", "logged", "absent"] as const).map(f => (
              <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}
                className={"min-h-11 rounded-full px-3 text-xs font-medium " + (filter === f ? "bg-primary text-primary-foreground" : "bg-muted")}>
                {f === "all" ? "All" : f === "logged" ? "Logged " + label : "No " + label + " logged"}
              </button>
            ))}
          </div>
          {!shown.length && <p className="mt-4 text-sm">No meals match this filter.</p>}
        </>
      )}
      <ul className="mt-4 space-y-2.5">
        {shown.map(r => (
          <li key={r.id} className="rounded-2xl border bg-card p-4">
            <p className="text-xs text-muted-foreground">{when(r.loggedAt)}</p>
            <p className="text-sm mt-1">{r.foods.join(", ")}</p>
            <Outcome row={r} label={label} />
          </li>
        ))}
      </ul>
    </div>
  );
}
