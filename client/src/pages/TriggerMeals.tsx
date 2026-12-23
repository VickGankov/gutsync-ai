// The meals behind one Insights comparison: same food, same 90-day range, same six-hour window,
// including meals where no symptom followed.

import { ArrowLeft, Loader2 } from "lucide-react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { getSymptomLabel } from "@/lib/store";
import { sinceMeal } from "@shared/triggerMealsText";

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
      <ul className="mt-5 space-y-2.5">
        {rows.map(r => (
          <li key={r.id} className="rounded-2xl border bg-card p-4">
            <p className="text-xs text-muted-foreground">{when(r.loggedAt)}</p>
            <p className="text-sm mt-1">{r.foods.join(", ")}</p>
            <p className={`text-xs mt-2 font-medium ${r.hit ? "text-coral" : "text-muted-foreground"}`}>
              {r.hit
                ? `${label[0].toUpperCase()}${label.slice(1)} ${sinceMeal(r.loggedAt, r.hit.at)} (severity ${r.hit.severity}/5)`
                : `No ${label} logged within 6 hours`}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
