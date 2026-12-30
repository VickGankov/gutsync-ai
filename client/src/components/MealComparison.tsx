import type { TriggerMealRow } from "@shared/triggers";
import { sinceMeal } from "@shared/triggerMealsText";

export function Outcome({ row, label }: { row: TriggerMealRow; label: string }) {
  return (
    <div className="mt-2 text-xs leading-relaxed">
      <p className="font-semibold first-letter:uppercase">
        {row.hit
          ? label + " " + sinceMeal(row.loggedAt, row.hit.at) + " (" + row.hit.severity + "/5)"
          : "No " + label + " logged"}
      </p>
      {row.positive && <p>Positive check-in recorded</p>}
      {row.otherSymptom && <p>Another symptom recorded</p>}
      {!row.hit && !row.positive && !row.otherSymptom && <p>No check-in recorded</p>}
    </div>
  );
}

/** Newest matching instance and a contrast, preferring a documented check-in over a gap. */
export function MealComparison({ rows, label, name }: { rows: TriggerMealRow[]; label: string; name: string }) {
  const hit = rows.find(r => r.hit);
  const other = rows.find(r => !r.hit && (r.positive || r.otherSymptom)) ?? rows.find(r => !r.hit);
  if (!hit || !other) return null;
  return (
    <section className="mt-4 rounded-2xl border bg-card p-3">
      <h4 className="text-sm font-semibold break-words">Two meals with {name}</h4>
      <p className="mt-1 text-xs text-muted-foreground">What you logged in the next 6 hours</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {[hit, other].map(row => (
          <div key={row.id} className="min-w-0 rounded-xl bg-muted/60 p-2.5 break-words">
            <time className="text-xs text-muted-foreground">{new Date(row.loggedAt).toLocaleString(undefined, {
              month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
            })}</time>
            <p className="mt-1 text-sm">{row.foods.join(", ")}</p>
            <Outcome row={row} label={label} />
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">A missing symptom entry leaves how you felt uncertain. Portions and other ingredients can vary.</p>
    </section>
  );
}
