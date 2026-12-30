import { useState } from "react";
import { Link } from "wouter";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { getSymptomLabel } from "@/lib/store";
import Paywall from "./Paywall";

const dayLabel = (key: number) => new Date(key).toLocaleDateString(undefined, {
  month: "short", day: "numeric", timeZone: "UTC",
});

export default function FoodWeek() {
  const [weeksAgo, setWeeksAgo] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [upgrade, setUpgrade] = useState(false);
  const input = { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", weeksAgo };
  const report = trpc.insights.foodWeek.useQuery(input, { staleTime: 60_000, retry: false });
  const explain = trpc.insights.explainWeek.useMutation();
  const status = trpc.subscription.status.useQuery();
  const select = (offset: number) => { setWeeksAgo(offset); explain.reset(); };
  if (report.isError) return (
    <button className="mb-5 text-sm text-primary" onClick={() => weeksAgo ? select(0) : report.refetch()}>
      Weekly review unavailable · {weeksAgo ? "Return to this week" : "Try again"}
    </button>
  );
  if (!report.data) return <p className="mb-4 text-xs text-muted-foreground">Loading your week…</p>;
  const { snapshot: s, detail } = report.data;
  const pattern = detail?.pattern;
  const ai = pattern && explain.data?.week === s.start && explain.data.key ===
    (pattern.names.join("|") + ":" + pattern.symptom).slice(0, 255) ? explain.data.explanation : null;
  const count = (n: number, label: string) => n + " " + label + (n === 1 ? "" : "s");
  const empty = !s.meals && !s.checkDays;
  return (
    <section className="mb-5 rounded-3xl border border-primary/25 bg-card p-4 shadow-sm">
      <button className="w-full text-left" aria-expanded={expanded} aria-controls="food-week" onClick={() => setExpanded(!expanded)}>
        <span className="flex items-center gap-2 text-xs font-semibold text-primary">
          <CalendarDays className="size-4" /> {weeksAgo ? "Past week" : "Your week"}
          <span className="font-normal text-muted-foreground">{dayLabel(s.start)} – {dayLabel(s.end)}</span>
          <ChevronDown className={`ml-auto size-4 ${expanded ? "rotate-180" : ""}`} />
        </span>
        <span className="block mt-2 font-display text-xl leading-snug">
          {empty ? "Start with one meal" : count(s.meals, "meal") + " · " + count(s.checkDays, "check-in day")}
        </span>
        <span className="mt-2 flex gap-1" aria-hidden>
          {Array.from({ length: 7 }, (_, i) => <span key={i} className={"h-1.5 flex-1 rounded-full " + (i < s.mealDays ? "bg-primary" : "bg-muted")} />)}
        </span>
        <span className="mt-2 flex justify-between gap-2 text-xs text-muted-foreground">
          <span>Meals on {s.mealDays} of 7 days</span><span className="text-primary">{expanded ? "Close review" : "View review"}</span>
        </span>
      </button>
      <div id="food-week" hidden={!expanded} className="mt-4 border-t pt-3 text-sm">
        {detail ? (
          <>
            <div className="mb-2 flex items-center justify-between gap-2">
              <button disabled={weeksAgo >= 3} onClick={() => select(weeksAgo + 1)} className="flex items-center min-h-10 text-primary disabled:opacity-40"><ChevronLeft className="size-4" /> Earlier</button>
              <button disabled={!weeksAgo} onClick={() => select(weeksAgo - 1)} className="flex items-center min-h-10 text-primary disabled:opacity-40">Later <ChevronRight className="size-4" /></button>
            </div>
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="text-muted-foreground"><tr><th scope="col">Diary</th><th scope="col">Selected</th><th scope="col">Prior week</th></tr></thead>
              <tbody>{([
                ["meals", "Meals"], ["mealDays", "Days with meals"], ["symptomDays", "Days with symptoms"],
                ["positiveDays", "Days with positives"],
              ] as const).map(([k,label]) => (
                <tr className="border-b" key={k}><th scope="row" className="py-2 font-normal">{label}</th>
                  <td>{detail.current[k]}</td><td>{detail.previous[k]}</td></tr>
              ))}</tbody>
            </table>
            <p className="mt-3 text-xs text-muted-foreground">Counts reflect what you logged. A day without a check-in tells us nothing about how you felt.</p>
            {pattern && <div className="mt-4 rounded-xl bg-muted/60 p-3">
              <h3 className="text-sm font-semibold break-words">Possible pattern · {pattern.names.join(" + ")}</h3>
              <p className="my-2">You logged {getSymptomLabel(pattern.symptom).toLowerCase()} within six hours of {pattern.hits} of {pattern.exposures} meals with this food group and {pattern.otherHits} of {pattern.otherMeals} other meals.</p>
              <p className="text-xs text-muted-foreground">A check-in can follow several meals. Timing alone cannot establish a cause.</p>
              {ai ? <div className="mt-3 space-y-2 break-words"><b>AI explanation</b><p>{ai.shows}</p><p>{ai.confidence}</p><p>{ai.nextStep}</p>{ai.seeProfessional && <p>{ai.seeProfessional}</p>}</div> :
                <><button disabled={explain.isPending} onClick={() => explain.mutate(input)} className="py-3 text-primary font-semibold">{explain.isPending ? "Preparing…" : "Explain with AI"}</button>
                <p className="text-xs text-muted-foreground">Shares food names, symptom type and summary counts with the AI provider.</p>
                {explain.isError && <p role="alert">Couldn’t load the explanation. Please try again.</p>}</>}
            </div>}
            {detail.foods.length > 0 && <>
              <h3 className="mt-4 mb-2 font-semibold text-sm">Foods you logged again</h3>
              {detail.foods.map(f => <div key={f.name} className="rounded-xl bg-muted/50 p-3 my-2">
                <div className="flex justify-between gap-2"><strong className="break-words min-w-0">{f.name}</strong><span className="shrink-0 text-xs">{f.meals} meals · {f.days} days</span></div>
                <div className="mt-2 text-xs leading-relaxed">{f.symptoms} with symptoms · {f.positiveOnly} positive only · {f.missing} without a check-in</div>
              </div>)}
              <p className="text-xs text-muted-foreground">Each check-in here goes to the latest meal in the preceding six hours. Meals less than six hours old are still pending.</p>
            </>}
            <p className="mt-4">{!s.meals ? "Log a meal, then check in later, even if you feel fine." :
              detail.current.eligible > detail.current.followed ? count(detail.current.eligible - detail.current.followed, "meal") + " without a follow-up. Try checking in after your next meal, even if you feel fine." :
              "Keep recording meals on different days so you can compare them."}</p>
            <Link className="block pt-3 text-primary font-semibold" href="/log?tab=food">Review meal diary →</Link>
          </>
        ) : (
          <>
            <p>{s.mealDays ? "Keep logging how you feel after meals. Your food comparisons below stay free." : "Log a meal, then come back to see your weekly totals."}</p>
            <p className="mt-3 text-sm">Premium compares four weeks, shows check-ins after repeated foods and explains possible patterns on request.</p>
            {status.data?.billingEnabled ? <button className="mt-3 text-primary font-semibold" onClick={() => setUpgrade(true)}>See Premium plans →</button>
              : <Link className="mt-3 block text-primary font-semibold" href="/billing">Compare plans →</Link>}
          </>
        )}
      </div>
      {upgrade && <Paywall isOpen={upgrade} onClose={() => setUpgrade(false)} />}
    </section>
  );
}
