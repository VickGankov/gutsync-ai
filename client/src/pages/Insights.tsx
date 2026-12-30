import {openMealCapture} from "@/lib/captureBus";
// Triggerplate — Insights Page
// Triggers are found by counting (shared/triggers.ts). The AI only explains a pattern, on demand.

import FoodWeek from "@/components/FoodWeek";
import { MealComparison } from "@/components/MealComparison";
import ChallengeLink from "@/components/ChallengeLink";
import { patternAction } from "@shared/patternAction";
import DoctorReportCard from "@/components/DoctorReportCard";
import InfoSheet from "@/components/InfoSheet";
import { motion } from "framer-motion";
import { Sparkles, TrendingUp, Info, ArrowRight, BarChart3, Loader2, Leaf, Eye, Stethoscope, FlaskConical, ShieldQuestion } from "lucide-react";
import { useState, useMemo, useRef, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { getSymptomLabel, getSymptomEmoji } from "@/lib/store";
import type { FoodItem } from "@/lib/store";
import {
  BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Cell,
  PieChart, Pie,
} from "recharts";
import { Link } from "wouter";
import { ofMeals, pct, MIN_EXPOSURES, MIN_DAYS, MAX_SHARE, sampleLabel } from "@shared/triggers";
import type { Confirmation } from "@shared/triggerConfirm";
import { declaredStats } from "@shared/sensitivities";

const barColors = ['#8679ab', '#526c83', '#98b4c6', 'oklch(0.65 0.08 80)'];

const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.08 } },
};
const item = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0 },
};

interface TriggerData {
  key: string;
  names: string[];
  symptom: string;
  exposures: number;
  hits: number;
  otherMeals: number;
  otherHits: number;
  rate: number;
  otherRate: number;
  avgSeverity: number;
  hitsNearDose: number;
  nearDoseNames?: string[];
  days: number;
  rateLow: number;
  rateHigh: number;
  status: "trigger" | "watching" | "common";
  confirmation?: Confirmation | null;
}

const mealsHref = (t: TriggerData) =>
  `/insights/meals?name=${encodeURIComponent(t.names[0])}&symptom=${encodeURIComponent(t.symptom)}`;

type Explanation = { shows: string; why: string; confidence: string; nextStep: string; seeProfessional: string };

/** A pattern we are only watching: too few meals to call it a trigger. Smaller and quieter on purpose. */
function WatchingRow({ t }: { t: TriggerData }) {
  return (
    <Link href={mealsHref(t)} className="flex min-h-11 items-center gap-2.5 rounded-xl bg-muted/50 px-3 py-2">
      <Eye className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
      <p className="text-xs text-foreground min-w-0 flex-1">
        <span className="font-medium">{t.names.join(" + ")}</span>
        <span className="text-muted-foreground"> &amp; {getSymptomLabel(t.symptom).toLowerCase()}</span>
      </p>
      <span className="text-[11px] text-muted-foreground whitespace-nowrap">
        {t.exposures >= MIN_EXPOSURES ? `${t.days}/${MIN_DAYS} days` : `${t.exposures}/${MIN_EXPOSURES} meals`}
      </span>
    <ArrowRight aria-hidden className="size-4 shrink-0" />
    </Link>
  );
}

/** Every pattern starts as "possible". Only your own finished reintroduction test can confirm it. */
/** The comparison from your own logs: always a possible pattern, never a result. */
function PatternChip() {
  return (
    <p className="mb-2 mr-2 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-primary">
      <Sparkles className="size-4" /> Possible pattern
    </p>
  );
}

/** What your own finished test of the ingredient said. Shown separately from the comparison. */
function TestChip({ c }: { c?: Confirmation | null }) {
  if (!c) return null;
  const base = "mb-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide";
  if (c.state === "confirmed") return <p className={`${base} bg-coral-light/60 text-coral`}>Your {c.label} test: you reacted</p>;
  if (c.state === "retest") return <p className={`${base} bg-sand/60 text-sand-dark`}>Your {c.label} test: retest (stress or poor sleep logged)</p>;
  return <p className={`${base} bg-sage-light/50 text-sage-dark`}>Your {c.label} test: no reaction</p>;
}

/** Why a test result and a pattern can point different ways. */
function TestVsPattern({ c, foods }: { c: Confirmation; foods: string }) {
  const result = c.state === "tolerated" ? "You didn't react." : c.state === "confirmed" ? "You reacted." : "You reacted, but stress or poor sleep was logged, so it's worth a retest.";
  return (
    <div className="mt-4 rounded-2xl bg-muted/50 p-3 text-xs leading-relaxed">
      <p className="font-semibold text-sm">Why a test and a pattern can differ</p>
      <p className="mt-1.5"><span className="font-medium">This comparison:</span> whole meals that included {foods}. Those meals may contain other ingredients too.</p>
      <p className="mt-1"><span className="font-medium">Your {c.label} test:</span> {c.label.toLowerCase()} on its own, in set amounts over 3 days. {result}</p>
      <p className="mt-1 text-muted-foreground">So the app can't say what caused the symptoms in those meals. Something else in them may play a role.</p>
      <Link href="/reintro?view=map" className="mt-2 inline-block font-semibold text-primary underline underline-offset-4">See test details</Link>
    </div>
  );
}

/** A food eaten in most meals: shown quietly, never as a trigger. */
function CommonRow({ t }: { t: TriggerData }) {
  return (
    <Link href={mealsHref(t)} className="flex min-h-11 items-center gap-2.5 rounded-xl bg-muted/50 px-3 py-2">
      <Eye className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
      <p className="text-xs text-foreground min-w-0 flex-1">
        <span className="font-medium">{t.names.join(" + ")}</span>
        <span className="text-muted-foreground"> &amp; {getSymptomLabel(t.symptom).toLowerCase()}</span>
      </p>
      <span className="text-[11px] text-muted-foreground whitespace-nowrap">too common</span>
    <ArrowRight aria-hidden className="size-4 shrink-0" />
    </Link>
  );
}

const SAMPLE_TEXT = {
  small: "Small sample, so treat this loosely.",
  fair: "Fair sample. The pattern may change with more entries.",
  larger: "Larger sample, but still not proof.",
} as const;

function Comparison({ label, hits, count, other = false }: { label: string; hits: number; count: number; other?: boolean }) {
  if (!count) return <p className="text-sm text-muted-foreground">No other meals to compare yet.</p>;
  const percentage = pct(hits / count);
  return (
    <div className="mt-4">
      <div className="flex flex-wrap justify-between gap-1 text-sm font-semibold">
        <span className="break-words min-w-0">{label}</span>
        <span className="tabular-nums">{hits} of {count} · {percentage}</span>
      </div>
      <div aria-hidden className="mt-2 h-3 bg-muted rounded-full overflow-hidden">
        <div className={other ? "h-full rounded-full bg-violet-400" : "h-full rounded-full bg-primary"} style={{ width: percentage }} />
      </div>
    </div>
  );
}

function TriggerCard({ t, activeGroup, first }: { t: TriggerData; first: boolean; activeGroup?: string | null }) {
  const [open, setOpen] = useState(false);
  const [explanation, setExplanation] = useState<Explanation | null>(null);
  const explain = trpc.insights.explain.useMutation({ onSuccess: setExplanation });

  const action = patternAction(t.names, t.confirmation, activeGroup);
  const foods = t.names.join(" + ");
  const symptom = getSymptomLabel(t.symptom);
  const examples = trpc.insights.triggerMeals.useQuery(
    { name: t.names[0], symptom: t.symptom },
    { enabled: first && t.hits > 0 && t.hits < t.exposures },
  );
  // Restore the comparison without requesting a new AI explanation.
  const cardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let back = false;
    try { back = sessionStorage.getItem("tp_insight_return") === t.key; if (back) sessionStorage.removeItem("tp_insight_return"); } catch { /* ignore */ }
    if (!back) return;
    requestAnimationFrame(() => cardRef.current?.scrollIntoView({ block: "center" }));
  }, [t.key]);
  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && !explanation && !explain.isPending) explain.mutate({ key: t.key });
  };

  return (
    <motion.div ref={cardRef} variants={item} className="bg-card rounded-3xl border shadow-sm overflow-hidden">
      <div className="p-5">
        <PatternChip />
        <TestChip c={t.confirmation} />
        <h3 className="text-2xl break-words first-letter:uppercase">{foods} &amp; {symptom.toLowerCase()}</h3>
        <p className="text-sm text-muted-foreground mt-2">How often you logged {symptom.toLowerCase()} within 6 hours of a meal</p>
        <Comparison label={"With " + foods} hits={t.hits} count={t.exposures} />
        <Comparison label="Other meals" hits={t.otherHits} count={t.otherMeals} other />
        <p className="mt-3 text-sm">These entries show timing. They can’t establish what caused {symptom.toLowerCase()}.</p>
        {first && examples.data && (
          <MealComparison rows={examples.data.rows} label={symptom.toLowerCase()} name={foods} />
        )}
        <Link href={mealsHref(t)}
          onClick={() => { try { sessionStorage.setItem("tp_insight_return", t.key); } catch { /* private mode */ } }}
          className="mt-3 flex min-h-11 items-center justify-between rounded-xl bg-primary/10 px-3 text-sm font-semibold text-primary">
          Compare all {t.exposures} meals <ArrowRight aria-hidden className="size-4" />
        </Link>
        <div className="mt-5 pt-4 border-t">
          <p className="font-semibold text-sm">{sampleLabel(t.exposures) !== "larger" ? "Limited evidence" : "What the numbers mean"}</p>
          <p className="text-sm mt-1 text-muted-foreground">
            Based on {t.exposures} meals across {t.days} days. Other ingredients may play a role.
          </p>
          <details className="mt-2 text-xs text-muted-foreground">
            <summary className="cursor-pointer py-2">Sample size and uncertainty</summary>
            Estimated range {pct(t.rateLow)} to {pct(t.rateHigh)}. {SAMPLE_TEXT[sampleLabel(t.exposures)]}
            {t.hits > 0 && " Average severity " + t.avgSeverity + "/5."}
          </details>
        </div>

        {t.hitsNearDose > 0 && t.hitsNearDose / t.hits >= 0.5 && (
          <p className="mt-2 text-[11px] text-coral">
            💉 {t.hitsNearDose} of these {t.hits} came within 3 days of a logged dose{t.nearDoseNames && t.nearDoseNames.length > 0 ? ` (${t.nearDoseNames.slice(0, 3).join(", ")})` : ""}, so the timing makes this pattern harder to interpret.
          </p>
        )}

        {t.confirmation && <TestVsPattern c={t.confirmation} foods={foods} />}

        {t.names.length > 1 && (
          <p className="mt-2 text-[11px] text-muted-foreground">
            These always show up together, so your data can't tell which one it is.
          </p>
        )}

        <div className="flex flex-wrap gap-x-5 items-center text-sm text-primary font-semibold">
          <button onClick={toggle} aria-expanded={open} className="py-2">{open ? "Hide explanation" : "Explain pattern"}</button>
        </div>
        {action && <Link className="block py-2 text-sm underline underline-offset-4" href={action.href}>{action.label}</Link>}

        {open && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} className="mt-3 space-y-2.5">
            {explain.isPending && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Writing this up from your numbers…
              </div>
            )}
            {explain.isError && (
              <div className="bg-muted/50 rounded-xl p-3">
                <p className="text-xs text-foreground">
                  Couldn't write the explanation right now. The counts above are still accurate.
                </p>
                <button onClick={() => explain.mutate({ key: t.key })} className="mt-1.5 text-xs text-primary font-medium hover:underline">
                  Try again
                </button>
              </div>
            )}
            {explanation && (
              <>
                <div className="bg-muted/50 rounded-xl p-3">
                  <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide mb-1">What your data shows</p>
                  <p className="text-xs text-foreground leading-relaxed">{explanation.shows}</p>
                </div>
                <div className="bg-muted/50 rounded-xl p-3">
                  <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide mb-1">Why it might happen</p>
                  <p className="text-xs text-foreground leading-relaxed">{explanation.why}</p>
                </div>
                <div className="rounded-xl p-3 flex gap-2 border border-border/60">
                  <ShieldQuestion className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
                  <div>
                    <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide mb-1">How sure we are</p>
                    <p className="text-xs text-foreground leading-relaxed">{explanation.confidence}</p>
                  </div>
                </div>
                {explanation.seeProfessional && (
                  <div className="bg-coral-light/30 rounded-xl p-3 flex gap-2">
                    <Stethoscope className="w-4 h-4 text-coral shrink-0 mt-0.5" />
                    <p className="text-xs text-foreground leading-relaxed">{explanation.seeProfessional}</p>
                  </div>
                )}
              </>
            )}
          </motion.div>
        )}
      </div>
    </motion.div>
  );
}

export default function Insights() {
  const { isAuthenticated } = useAuth();
  const challenges = trpc.reintro.list.useQuery(undefined, { enabled: isAuthenticated });
  const active = challenges.data?.find(c => c.status === "active");
  const activeGroup = challenges.isSuccess ? active?.foodGroup ?? null : undefined;
  const triggersQuery = trpc.insights.triggers.useQuery(undefined, { enabled: isAuthenticated });
  const mealsQuery = trpc.meals.list.useQuery({ limit: 50 }, { enabled: isAuthenticated });
  const symptomsQuery = trpc.symptoms.list.useQuery({ limit: 50 }, { enabled: isAuthenticated });

  const allPatterns = (triggersQuery.data?.triggers ?? []) as TriggerData[];
  const triggers = allPatterns.filter(t => t.status === "trigger");
  const watching = allPatterns.filter(t => t.status === "watching").slice(0, 6);
  const common = allPatterns.filter(t => t.status === "common").slice(0, 4);
  const meals = mealsQuery.data ?? [];
  const symptoms = symptomsQuery.data ?? [];

  // Foods the user flagged on Profile: counted separately from the patterns found in their logs.
  const mySensitivities = trpc.auth.me.useQuery().data?.sensitivities ?? [];
  const flagged = useMemo(
    () => declaredStats(mySensitivities, meals as any[], symptoms as any[]),
    [mySensitivities.join(","), meals, symptoms],
  );

  // Compute symptom frequency data
  const symptomChartData = useMemo(() => {
    const freq: Record<string, number> = {};
    symptoms.forEach((s: { type: string }) => {
      const label = getSymptomLabel(s.type);
      freq[label] = (freq[label] || 0) + 1;
    });
    return Object.entries(freq)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
  }, [symptoms]);

  // FODMAP distribution
  const { fodmapData, fodmapCounts } = useMemo(() => {
    const counts = { low: 0, moderate: 0, high: 0, unknown: 0 };
    meals.forEach((m: { foods: unknown }) => {
      const foods = (m.foods ?? []) as FoodItem[];
      foods.forEach((f: FoodItem) => {
        if (f.fodmap in counts) counts[f.fodmap as keyof typeof counts]++;
      });
    });
    const data = [
      { name: 'Low', value: counts.low, fill: 'oklch(0.52 0.12 125)' },
      { name: 'Moderate', value: counts.moderate, fill: 'oklch(0.75 0.04 80)' },
      { name: 'High', value: counts.high, fill: 'oklch(0.7 0.12 25)' },
    ];
    // Unrated foods are shown as a note under the chart and kept out of these three totals.
    return { fodmapData: data, fodmapCounts: counts };
  }, [meals]);

  const isLoading = triggersQuery.isLoading || mealsQuery.isLoading || symptomsQuery.isLoading;

  return (
    <motion.div variants={container} initial="hidden" animate="show" className="px-4 pt-6 pb-28 max-w-lg mx-auto">
      {/* Header */}
      <motion.div variants={item} className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-4xl tracking-tight">Insights</h1>
          <p className="text-sm text-muted-foreground mt-1">Food patterns {triggersQuery.data && `· Last ${triggersQuery.data.lookbackDays} days`}</p>
        </div>
        <InfoSheet topic="triggers" />
      </motion.div>

      {/* Loading */}
      {isLoading && (
        <div className="flex justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </div>
      )}

      {!isLoading && isAuthenticated && (mealsQuery.isSuccess && !meals.length && !triggers.length ?
        <section className="mb-5 rounded-3xl bg-card border p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">Example · Fictional diary</p>
          <h2 className="font-display text-2xl mt-2">A week with and without milk</h2>
          <p className="text-sm mt-2">Bloating within six hours appeared more often after meals with milk in this example. Other ingredients could explain the difference.</p>
          {([["With milk",3,4],["Other meals",1,6]] as const).map(([label,n,total])=><div className="mt-3" key={label}>
            <div className="flex justify-between text-sm"><span>{label}</span><span>{n} of {total} meals</span></div>
            <div className="h-2 rounded-full bg-muted mt-1"><div className="rounded-full h-full bg-primary" style={{width:(100*n/total)+"%"}}/></div>
          </div>)}
          <p className="text-sm my-4">This example stays out of your records. Log a meal to start your own comparison.</p>
          <button onClick={openMealCapture} className="w-full block text-center bg-primary text-primary-foreground p-3 rounded-xl">Log my first meal</button>
        </section> : <FoodWeek />)}

      {/* Correlations */}
      {!isLoading && (
        <>
          <motion.div variants={item} className="mb-6">
            <h2 className="sr-only">Food patterns</h2>
            {triggers.length > 0 ? (
              <div className="space-y-3">
                {triggers.map((t, index) => <TriggerCard first={index === 0} key={t.key} t={t} activeGroup={activeGroup} />)}
              </div>
            ) : (
              <div className="tc tc-warm rounded-2xl p-6 border  shadow-sm text-center">
                <Leaf className="w-8 h-8 text-primary mx-auto mb-3" />
                <h3 className="font-display text-lg mb-1">No clear pattern yet</h3>
                <p className="text-sm text-muted-foreground">
                  Log meals and how you feel, including positive check-ins. We compare a food after at least {MIN_EXPOSURES} meals across {MIN_DAYS} days. A possible pattern needs more frequent symptoms than after other meals.
                </p>
              </div>
            )}
            <div className="mt-4">
              {active && <ChallengeLink challenge={active} />}
              <Link href="/reintro?view=map" className="flex items-center gap-3 p-4 rounded-2xl bg-card border">
                <FlaskConical aria-hidden className="size-5 text-primary" />
                <span className="flex-1 font-display text-xl">Your tolerance map</span>
                <ArrowRight aria-hidden className="size-4" />
              </Link>
              {!active && <Link href="/reintro" className="block text-primary py-3 text-sm">Explore reintroduction challenges →</Link>}
            </div>
            {watching.length > 0 && (
              <div className="mt-5">
                <div className="flex items-center gap-2 mb-2">
                  <Eye className="w-3.5 h-3.5 text-muted-foreground" />
                  <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Still watching</h3>
                </div>
                <div className="space-y-1.5">
                  {watching.map(t => <WatchingRow key={t.key} t={t} />)}
                </div>
                <p className="text-[11px] text-muted-foreground mt-2">Too few meals or days to say anything yet. These are not triggers.</p>
              </div>
            )}
            {common.length > 0 && (
              <div className="mt-5">
                <div className="flex items-center gap-2 mb-2">
                  <Eye className="w-3.5 h-3.5 text-muted-foreground" />
                  <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Too common to tell apart</h3>
                </div>
                <div className="space-y-1.5">
                  {common.map(t => <CommonRow key={t.key} t={t} />)}
                </div>
                <p className="text-[11px] text-muted-foreground mt-2">
                  You eat these in more than {Math.round(MAX_SHARE * 100)}% of your meals (or nearly all of them), so there is nothing to compare them with. To find out, try a few days without one, or test it with a reintroduction challenge.
                </p>
              </div>
            )}
          </motion.div>

          {/* Foods you flagged */}
          {flagged.length > 0 && (
            <motion.div variants={item} className="tc tc-meals rounded-2xl border  shadow-sm p-5 mb-5">
              <div className="flex items-center gap-2 mb-1">
                <Eye className="w-4 h-4 text-primary" />
                <h3 className="text-sm font-semibold">Foods you flagged</h3>
              </div>
              <p className="text-[11px] text-muted-foreground mb-3">
                You chose these, so they are shown apart from the patterns found in your logs. A "symptom after" means any symptom within 6 hours of the meal.
              </p>
              <div className="space-y-3">
                {flagged.map(f => (
                  <div key={f.key}>
                    <p className="text-sm font-medium">{f.label}</p>
                    {f.exposures === 0 ? (
                      <p className="text-xs text-muted-foreground">No meals with this in your recent logs yet.</p>
                    ) : (
                      <>
                        <p className="text-xs text-muted-foreground">
                          {ofMeals(f.hits, f.exposures)} followed by a symptom ({pct(f.hits / f.exposures)})
                          {f.otherMeals > 0 && <> vs {pct(f.otherHits / f.otherMeals)} of your other meals ({ofMeals(f.otherHits, f.otherMeals)})</>}
                        </p>
                        {f.exposures < MIN_EXPOSURES && (
                          <p className="text-[11px] text-amber-700 mt-0.5">Only {f.exposures} meal{f.exposures === 1 ? "" : "s"} so far, too few to say anything.</p>
                        )}
                      </>
                    )}
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-muted-foreground mt-3">Based on your last 50 meals and symptoms.</p>
            </motion.div>
          )}

          {/* Symptom Frequency Chart */}
          {symptomChartData.length > 0 && (
            <motion.div variants={item} className="tc tc-symptoms rounded-2xl border  shadow-sm p-5 mb-5">
              <div className="flex items-center gap-2 mb-4">
                <BarChart3 className="w-4 h-4 text-primary" />
                <h3 className="text-sm font-semibold">Symptom Frequency</h3>
              </div>
              <ResponsiveContainer width="100%" height={Math.max(120, symptomChartData.length * 32)}>
                <BarChart data={symptomChartData} layout="vertical" margin={{ left: 0, right: 10 }}>
                  <XAxis type="number" hide />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={100}
                    tick={{ fontSize: 11, fill: 'oklch(0.5 0.015 60)' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Bar dataKey="count" radius={[0, 6, 6, 0]} barSize={16}>
                    {symptomChartData.map((_, index) => (
                      <Cell key={index} fill={barColors[index % barColors.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </motion.div>
          )}

          {/* Sensitivity Distribution */}
          {meals.length > 0 && (
            <motion.div variants={item} className="tc tc-symptoms rounded-2xl border  shadow-sm p-5 mb-5">
              <div className="flex items-center gap-2 mb-4">
                <Info className="w-4 h-4 text-muted-foreground" />
                <h3 className="text-sm font-semibold">Estimated FODMAP mix</h3>
              </div>
              <div className="flex items-center gap-4">
                <ResponsiveContainer width={120} height={120}>
                  <PieChart>
                    <Pie
                      data={fodmapData}
                      cx="50%"
                      cy="50%"
                      innerRadius={30}
                      outerRadius={55}
                      dataKey="value"
                      strokeWidth={2}
                      stroke="var(--card)"
                    >
                      {fodmapData.map((entry, i) => (
                        <Cell key={i} fill={entry.fill} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <div className="space-y-2 flex-1">
                  {fodmapData.map((d, i) => (
                    <div key={i} className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-3 h-3 rounded-full" style={{ background: d.fill }} />
                        <span className="text-sm text-foreground">{d.name}</span>
                      </div>
                      <span className="text-sm font-mono font-medium">{d.value}</span>
                    </div>
                  ))}
                </div>
              </div>
              <p className="text-xs text-muted-foreground mt-3">
                These levels describe the foods you logged. They don’t measure nutritional quality or predict your reaction.{" "}
                {fodmapCounts.unknown > 0 && ` ${fodmapCounts.unknown} unrated ${fodmapCounts.unknown === 1 ? "food is" : "foods are"} left out.`}
              </p>
            </motion.div>
          )}

          {/* Weekly Trend */}
          {(meals.length > 0 || symptoms.length > 0) && (
            <motion.div variants={item} className="bg-primary/5 border border-primary/15 rounded-2xl p-5">
              <div className="flex items-center gap-2 mb-2">
                <TrendingUp className="w-4 h-4 text-primary" />
                <h3 className="text-sm font-semibold text-primary">Tracking Summary</h3>
              </div>
              <p className="text-sm text-foreground leading-relaxed">
                You've logged <strong>{meals.length} meals</strong> and <strong>{symptoms.length} symptoms</strong>.
                {triggers.length > 0
                  ? ` ${triggers.length} possible trigger${triggers.length === 1 ? '' : 's'} so far. A pattern is only confirmed once you test it with a reintroduction challenge.`
                  : ' Keep logging to see which foods stand out.'}
              </p>
            </motion.div>
          )}

          <motion.div variants={item}><DoctorReportCard /></motion.div>
        </>
      )}
    </motion.div>
  );
}
