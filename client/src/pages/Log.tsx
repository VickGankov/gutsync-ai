// Log: Food and Symptoms tabs, day by day. Each meal shows the symptoms that followed it,
// and each symptom shows the meal it followed (see shared/timeline.ts).

import { openMealCapture } from "@/lib/captureBus";
import { invalidateToday } from "@/lib/invalidateToday";
import { motion, AnimatePresence } from "framer-motion";
import { useEffect, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { attributeSymptoms, formatGap } from "@shared/timeline";
import { CUSTOM_LABEL_MAX, CUSTOM_LABEL_MIN, cleanCustomLabel, isCustomSymptomType } from "@shared/customSymptom";
import { dosesBefore, fmtMg, intervalsByCompound } from "@shared/dose";
import { Check, Plus, Loader2, Leaf, UtensilsCrossed, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import SeverityBubble from "@/components/SeverityBubble";
import OnsetField from "@/components/OnsetField";
import { timeError, timeLabel } from "@shared/entryTime";
import { ONSET_MAX_AGE_DAYS } from "@shared/onset";
import ReminderBell from "@/components/ReminderBell";
import MealTile from "@/components/MealTile";
import type { FoodItem } from "@/lib/store";
import { getSymptomEmoji, getSymptomLabel, formatTimeAgo } from "@/lib/store";

type SymptomType = Parameters<ReturnType<typeof trpc.symptoms.log.useMutation>["mutate"]>[0]["type"];
type Selection = { type: SymptomType; severity: number | null };

const NEGATIVE_SYMPTOMS: { type: SymptomType; emoji: string; label: string }[] = [
  { type: 'bloating', emoji: '🫧', label: 'Bloating' },
  { type: 'abdominal_pain', emoji: '⚡', label: 'Pain' },
  { type: 'gas', emoji: '💨', label: 'Gas' },
  { type: 'nausea', emoji: '🌊', label: 'Nausea' },
  { type: 'fatigue', emoji: '😴', label: 'Fatigue' },
  { type: 'headache', emoji: '🤕', label: 'Headache' },
  { type: 'diarrhea', emoji: '💧', label: 'Diarrhea' },
  { type: 'constipation', emoji: '🧱', label: 'Constipation' },
  { type: 'acid_reflux', emoji: '🔥', label: 'Reflux' },
  { type: 'vomiting', emoji: '🤮', label: 'Vomiting' },
  { type: 'low_appetite', emoji: '🍽️', label: 'Low Appetite' },
  { type: 'injection_site_reaction', emoji: '💉', label: 'Injection Site' },
  { type: 'dizziness', emoji: '💫', label: 'Dizziness' },
  { type: 'racing_heart', emoji: '💓', label: 'Racing Heart' },
  { type: 'flushing', emoji: '🥵', label: 'Flushing' },
  { type: 'water_retention', emoji: '💧', label: 'Water Retention' },
  { type: 'joint_pain', emoji: '🦴', label: 'Joint Pain' },
  { type: 'skin_sensitivity', emoji: '🌡️', label: 'Skin Sensitivity' },
  { type: 'poor_sleep', emoji: '🥱', label: 'Poor Sleep' },
  { type: 'jitteriness', emoji: '🫨', label: 'Jitteriness' },
  { type: 'other_symptom', emoji: '✏️', label: 'Other' },
];

/** Shown first. Everything else sits behind "More symptoms". */
const COMMON_SYMPTOMS: SymptomType[] = ['bloating', 'abdominal_pain', 'gas', 'nausea', 'diarrhea', 'constipation', 'acid_reflux', 'fatigue', 'other_symptom'];

const POSITIVE_OUTCOMES: { type: SymptomType; emoji: string; label: string }[] = [
  { type: 'energy_boost', emoji: '⚡', label: 'Energy Boost' },
  { type: 'better_digestion', emoji: '✨', label: 'Better Digestion' },
  { type: 'improved_mood', emoji: '😊', label: 'Improved Mood' },
  { type: 'better_sleep', emoji: '😴', label: 'Better Sleep' },
  { type: 'clearer_skin', emoji: '🌟', label: 'Clearer Skin' },
  { type: 'reduced_brain_fog', emoji: '🧠', label: 'Reduced Brain Fog' },
  { type: 'less_food_noise', emoji: '🔇', label: 'Less Food Noise' },
  { type: 'fewer_cravings', emoji: '🍃', label: 'Fewer Cravings' },
  { type: 'better_recovery', emoji: '💪', label: 'Better Recovery' },
  { type: 'other_positive', emoji: '➕', label: 'Other' },
];

const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.06 } },
};
const item = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0 },
};

type Entry =
  | { kind: "meal"; at: number; meal: { id: number; photoUrl: string | null; mealType: "breakfast" | "lunch" | "dinner" | "snack"; foods: FoodItem[]; loggedAt: number; notes: string | null } }
  | { kind: "symptom"; at: number; symptom: { id: number; type: string; customLabel?: string | null; severity: number; loggedAt: number } };

/** Newest first, grouped under Today / Yesterday / weekday headings. */
function groupTimeline(entries: Entry[]): Array<[string, Entry[]]> {
  const now = new Date();
  const todayStr = now.toDateString();
  const yesterdayStr = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).toDateString();
  const groups = new Map<string, Entry[]>();
  [...entries].sort((a, b) => b.at - a.at).forEach(e => {
    const d = new Date(e.at);
    const key = d.toDateString();
    const label = key === todayStr ? "Today" : key === yesterdayStr ? "Yesterday"
      : d.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
    groups.set(label, [...(groups.get(label) ?? []), e]);
  });
  return Array.from(groups.entries());
}

type Tab = "food" | "symptoms";
const TAB_KEY = "gutsync_log_tab";

function readTab(search: string): Tab {
  const fromUrl = new URLSearchParams(search).get("tab");
  if (fromUrl === "food" || fromUrl === "symptoms") return fromUrl;
  try {
    const saved = localStorage.getItem(TAB_KEY);
    if (saved === "food" || saved === "symptoms") return saved;
  } catch { /* storage unavailable */ }
  return "food";
}

/** Symptom chip under a meal. Bigger and warmer the more severe it was, so the strip isn't uniform. */
function FollowUpChip({ type, customLabel, severity, afterMs, positive }: { type: string; customLabel?: string | null; severity: number; afterMs: number; positive: boolean }) {
  const size = positive || severity <= 2 ? "text-[10px] px-2 py-0.5" : severity === 3 ? "text-[11px] px-2.5 py-1" : "text-xs px-3 py-1.5 font-medium";
  const tone = positive ? "bg-sage-light/50 text-sage-dark"
    : severity <= 2 ? "bg-muted text-muted-foreground"
    : severity === 3 ? "bg-sand/60 text-foreground"
    : "bg-coral-light/50 text-coral";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full ${size} ${tone}`}>
      <span>{getSymptomEmoji(type)}</span>
      <span>{getSymptomLabel(type, customLabel)}{!positive && ` ${severity}/5`}</span>
      <span className="opacity-60">· {formatGap(afterMs, "later")}</span>
    </span>
  );
}

export default function Log() {
  const { isAuthenticated } = useAuth();
  const search = useSearch();
  const [location, navigate] = useLocation();
  const [tab, setTab] = useState<Tab>(() => readTab(search));
  useEffect(() => { setTab(readTab(search)); }, [search]);
  // Keep the address bar in step with the visible tab (including when saving a meal moves you to Food).
  const switchTab = (t: Tab) => {
    setTab(t);
    try { localStorage.setItem(TAB_KEY, t); } catch { /* ignore */ }
    const params = new URLSearchParams(search);
    if (params.get("tab") !== t) {
      params.set("tab", t);
      navigate(`${location}?${params.toString()}`, { replace: true });
    }
  };
  const [showLogger, setShowLogger] = useState(false);
  // Consume Home shortcuts once so reload and Back do not reopen a closed form.
  useEffect(() => {
    const params = new URLSearchParams(search);
    const add = params.get("add");
    if (!add) return;
    if (add === "meal") openMealCapture();
    if (add === "symptom" || add === "positive") {
      changeMode(add === "positive" ? "positive" : "negative");
      setShowLogger(true);
    }
    params.delete("add");
    navigate(location + "?" + params.toString(), { replace: true });
  }, [search, location, navigate]);
  const [logMode, setLogMode] = useState<'negative' | 'positive'>('negative');
  const [onset, setOnset] = useState<string | null>(null);
  const [showMore, setShowMore] = useState(false);
  const [selected, setSelected] = useState<Selection[]>([]);
  const [customLabel, setCustomLabel] = useState("");

  const symptomsQuery = trpc.symptoms.list.useQuery({ limit: 50 }, { enabled: isAuthenticated });
  const mealsQuery = trpc.meals.list.useQuery({ limit: 30 }, { enabled: isAuthenticated });
  const dosesQuery = trpc.dose.list.useQuery(undefined, { enabled: isAuthenticated });
  const doses = dosesQuery.data?.doses ?? [];
  const doseIntervals = intervalsByCompound(doses, dosesQuery.data?.schedules ?? []);

  const logSymptom = trpc.symptoms.log.useMutation();
  const logMany = trpc.symptoms.logMany.useMutation();
  const saving = logSymptom.isPending || logMany.isPending;
  const hasCustom = selected.some(s => isCustomSymptomType(s.type));
  const needsName = hasCustom && !cleanCustomLabel(customLabel);
  const unrated = selected.filter(s => s.severity === null);
  const extraSymptoms = NEGATIVE_SYMPTOMS.filter(o =>
    !COMMON_SYMPTOMS.includes(o.type) && !selected.some(s => s.type === o.type));
  const single = selected.length === 1 ? getSymptomLabel(selected[0].type, cleanCustomLabel(customLabel)) : null;

  function changeMode(mode: typeof logMode) {
    if (mode === logMode) return;
    setLogMode(mode);
    setSelected([]);
    setCustomLabel("");
    setShowMore(false);
  }

  function toggleSymptom(type: SymptomType) {
    const active = selected.some(s => s.type === type);
    if (active) {
      setSelected(selected.filter(s => s.type !== type));
      if (isCustomSymptomType(type)) setCustomLabel("");
    } else if (logMode === "positive") {
      setSelected([{ type, severity: 3 }]);
      setCustomLabel("");
    } else {
      setSelected([...selected, { type, severity: null }]);
    }
  }

  const symptoms = symptomsQuery.data ?? [];
  // Names this person has used before for the "Other" tile of the current mode, newest first.
  const usedLabels = (() => {
    const want = logMode === 'negative' ? 'other_symptom' : 'other_positive';
    const seen = new Set<string>(); const out: string[] = [];
    for (const sy of symptoms) {
      if (sy.type !== want || !sy.customLabel) continue;
      const k = sy.customLabel.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k); out.push(sy.customLabel);
      if (out.length >= 4) break;
    }
    return out;
  })();
  const [editingId, setEditingId] = useState<number | null>(null);
  const editing = symptoms.find(s => s.id === editingId) ?? null;
  const utils = trpc.useUtils();

  const refreshAll = () => {
    void invalidateToday(utils);
  };
  const updateSymptom = trpc.symptoms.update.useMutation({
    onSuccess: () => { refreshAll(); setEditingId(null); toast.success("Updated"); },
    onError: () => toast.error("Failed to update"),
  });
  const deleteSymptom = trpc.symptoms.delete.useMutation({
    onSuccess: () => { refreshAll(); setEditingId(null); toast.success("Deleted"); },
    onError: () => toast.error("Failed to delete"),
  });


  const meals = (mealsQuery.data ?? []) as Array<{
    id: number; photoUrl: string | null; mealType: "breakfast" | "lunch" | "dinner" | "snack";
    foods: FoodItem[]; loggedAt: number; notes: string | null;
  }>;
  const { byMeal, bySymptom } = attributeSymptoms(meals, symptoms);
  const days = groupTimeline(
    tab === "food"
      ? meals.map(meal => ({ kind: "meal" as const, at: meal.loggedAt, meal }))
      : symptoms.map(symptom => ({ kind: "symptom" as const, at: symptom.loggedAt, symptom })),
  );

  const handleLogSymptom = async () => {
    if (saving || !selected.length) return;
    if (needsName || unrated.length) {
      const id = needsName ? "custom-symptom" : "rate-" + unrated[0].type;
      const target = document.getElementById(id);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    const onsetError = timeError(onset, ONSET_MAX_AGE_DAYS);
    if (onsetError) return toast.error(onsetError);
    const when = onset === null ? {} : { loggedAt: new Date(onset).getTime() };
    const entries = selected.map(({ type, severity }) => ({
      type, severity: severity!,
      ...(isCustomSymptomType(type) ? { customLabel: cleanCustomLabel(customLabel)! } : {}),
    }));
    try {
      if (entries.length === 1) {
        await logSymptom.mutateAsync({ ...entries[0], ...when, source: "manual" });
      } else {
        await logMany.mutateAsync({ entries, ...when });
      }
    } catch {
      toast.error("Couldn’t confirm the save. Check your diary before retrying.");
      refreshAll();
      return;
    }
    refreshAll();
    toast.success((single ?? entries.length + " symptoms") + " logged", { description: timeLabel(onset) });
    setShowLogger(false);
    setSelected([]);
    setCustomLabel("");
    setOnset(null);
    setShowMore(false);
    setLogMode("negative");
    switchTab("symptoms");
  };

  return (
    <motion.div variants={container} initial="hidden" animate="show" className="px-4 pt-6 pb-28 max-w-lg mx-auto">
      {/* Header */}
      <motion.div variants={item} className="flex items-center justify-between mb-6">
        <div className="min-w-0 pr-3">
          <h1 className="text-2xl tracking-tight flex items-center gap-2.5">Log <ReminderBell kind="meals" /></h1>
          <p className="text-sm text-muted-foreground mt-1">{tab === "food" ? "What you ate, and how you felt" : "How you felt, and what came before"}</p>
        </div>
        <div className="flex gap-2 shrink-0">
          <Button
            onClick={openMealCapture}
            variant="outline"
            className="rounded-xl h-10 gap-1.5 px-3"
            size="sm"
          >
            <Plus className="w-4 h-4" />
            Meal
          </Button>
          <Button
            disabled={saving}
            onClick={() => {
              if (!showLogger) {
                switchTab("symptoms");
                changeMode("negative");
              }
              setShowLogger(!showLogger);
            }}
            variant="outline"
            className="rounded-xl h-10 gap-1.5 px-3"
            size="sm"
          >
            <Plus className="w-4 h-4" />
            Symptom
          </Button>
        </div>
      </motion.div>

      {/* Food / Symptoms switch */}
      <motion.div variants={item} className="flex p-1 mb-5 rounded-2xl bg-muted/70">
        {([["food", "Food"], ["symptoms", "Symptoms"]] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => switchTab(key)}
            className={`flex-1 py-2 rounded-xl text-sm font-medium transition-all ${
              tab === key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"
            }`}
          >
            {label}
          </button>
        ))}
      </motion.div>

      {/* Quick Log Panel */}
      <AnimatePresence>
        {showLogger && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden mb-5"
          >
            <fieldset disabled={saving} className="tc tc-warm min-w-0 rounded-2xl border shadow-sm p-4">
              {/* Mode Selector */}
              <div className="flex gap-2 mb-4">
                <button
                  onClick={() => changeMode("negative")}
                  className={`flex-1 py-2 px-3 rounded-lg text-sm font-medium transition-all ${
                    logMode === 'negative'
                      ? 'bg-coral/10 border border-coral text-coral'
                      : 'bg-muted border border-border text-muted-foreground hover:border-border/80'
                  }`}
                >
                  😟 Symptoms
                </button>
                <button
                  onClick={() => changeMode("positive")}
                  className={`flex-1 py-2 px-3 rounded-lg text-sm font-medium transition-all ${
                    logMode === 'positive'
                      ? 'bg-primary/10 border border-primary text-primary'
                      : 'bg-muted border border-border text-muted-foreground hover:border-border/80'
                  }`}
                >
                  😊 Positive
                </button>
              </div>

              <p className="text-sm font-medium mb-3">
                {logMode === "negative" ? "Select one or more symptoms" : "What positive change did you notice?"}
              </p>
              <div className="grid grid-cols-3 gap-2 mb-3">
                {(logMode === "negative"
                  ? NEGATIVE_SYMPTOMS.filter(o => showMore || !extraSymptoms.includes(o))
                  : POSITIVE_OUTCOMES).map(opt => {
                  const active = selected.some(s => s.type === opt.type);
                  return (
                    <button key={opt.type} type="button" aria-pressed={active}
                      onClick={() => toggleSymptom(opt.type)}
                      className={`relative flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl border py-2 px-1 transition-colors ${
                        active ? "border-primary bg-primary/10" : "border-border/50 hover:border-primary/30"
                      }`}>
                      {active && <Check aria-hidden className="absolute top-1 right-1 h-4 w-4 text-primary" />}
                      <span aria-hidden className="text-xl">{opt.emoji}</span>
                      <span className="max-w-full break-words text-xs font-medium leading-tight">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
              {logMode === "negative" && (showMore || extraSymptoms.length > 0) && (
                <button type="button" aria-expanded={showMore} onClick={() => setShowMore(!showMore)}
                  className="mb-2 w-full py-2 text-xs font-medium text-primary">
                  {showMore ? "Show fewer symptoms" : "More symptoms (" + extraSymptoms.length + ")"}
                </button>
              )}

              {hasCustom && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mb-4">
                  <label className="text-sm font-medium block mb-2" htmlFor="custom-symptom">
                    {logMode === 'negative' ? "What would you call it?" : "What changed for the better?"}
                  </label>
                  <input
                    id="custom-symptom"
                    value={customLabel}
                    onChange={e => setCustomLabel(e.target.value.slice(0, CUSTOM_LABEL_MAX))}
                    maxLength={CUSTOM_LABEL_MAX}
                    autoComplete="off"
                    placeholder={logMode === 'negative' ? "e.g. Brain fog, Hot flashes" : "e.g. Steadier focus"}
                    className="w-full h-11 rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary"
                  />
                  {usedLabels.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 mt-2">
                      <span className="text-[11px] text-muted-foreground">Used before:</span>
                      {usedLabels.map(l => (
                        <button key={l} type="button" onClick={() => setCustomLabel(l)}
                          className="text-[11px] px-2.5 py-1 rounded-full bg-muted text-foreground hover:bg-muted/70">{l}</button>
                      ))}
                    </div>
                  )}
                  {customLabel.trim().length > 0 && !cleanCustomLabel(customLabel) && (
                    <p className="text-[11px] text-muted-foreground mt-1.5">Use {CUSTOM_LABEL_MIN} to {CUSTOM_LABEL_MAX} characters: letters, numbers and basic punctuation.</p>
                  )}
                </motion.div>
              )}

              {selected.length > 0 && logMode === "negative" && (
                <div className="mb-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <h3 className="text-sm font-semibold">Rate each symptom</h3>
                    <span className="text-xs text-muted-foreground">1 mild · 5 severe</span>
                  </div>
                  {selected.map(({ type, severity }) => {
                    const label = getSymptomLabel(type, cleanCustomLabel(customLabel));
                    return (
                      <div key={type} role="group" aria-label={label + " severity"}
                        className="rounded-xl border bg-background/50 px-3 pb-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="min-w-0 break-words text-sm font-medium">{label}</span>
                          <button type="button" aria-label={"Remove " + label} onClick={() => toggleSymptom(type)}
                            className="shrink-0 p-2 -mr-2 text-muted-foreground">
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                        <div className="grid grid-cols-5 gap-1.5">
                          {[1, 2, 3, 4, 5].map(level => (
                            <button key={level} type="button" aria-pressed={severity === level}
                              id={level === 1 ? "rate-" + type : undefined}
                              onClick={() => setSelected(prev => prev.map(s => s.type === type ? { ...s, severity: level } : s))}
                              className={`h-11 rounded-xl border text-sm font-semibold transition-colors ${
                                severity === level ? "border-primary bg-primary text-primary-foreground"
                                  : "border-border bg-card hover:border-primary/50"
                              }`}>
                              {level}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {selected.length > 0 && (
                <>
                  {selected.length > 1 && <p className="mb-2 text-xs text-muted-foreground">This start time applies to all {selected.length} symptoms.</p>}
                  <OnsetField value={onset} onChange={setOnset} />
                  <div className="h-24" aria-hidden />
                </>
              )}
            </fieldset>
          </motion.div>
        )}
      </AnimatePresence>

      {/* The save button floats above the nav so it never scrolls out of reach. */}
      {showLogger && selected.length > 0 && (
        <div className="fixed inset-x-0 z-40 px-4 pointer-events-none" style={{ bottom: "calc(7.25rem + env(safe-area-inset-bottom))" }}>
          <div className="max-w-lg mx-auto pointer-events-auto">
            <Button
              className="w-full rounded-xl h-12 shadow-lg"
              onClick={handleLogSymptom}
              disabled={saving || (!needsName && !unrated.length && !!timeError(onset, ONSET_MAX_AGE_DAYS))}
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
              <span className="min-w-0 truncate">
                {needsName ? "Name your entry" : unrated.length
                  ? unrated.length === 1 ? "Rate " + getSymptomLabel(unrated[0].type, cleanCustomLabel(customLabel)) : "Rate " + unrated.length + " symptoms"
                  : single ? "Log " + single : "Save " + selected.length + " symptoms"}
              </span>
              {!needsName && !unrated.length && (
                <span className="shrink-0 text-xs">· {timeError(onset, ONSET_MAX_AGE_DAYS) ? "Check time" : timeLabel(onset)}</span>
              )}
            </Button>
          </div>
        </div>
      )}



      {/* Loading */}
      {(symptomsQuery.isLoading || mealsQuery.isLoading) && (
        <div className="flex justify-center py-8">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </div>
      )}

      {/* Empty state */}
      {!symptomsQuery.isLoading && !mealsQuery.isLoading && days.length === 0 && (
        <motion.div variants={item} className="tc tc-warm rounded-2xl p-6 border  shadow-sm text-center">
          <Leaf className="w-8 h-8 text-primary mx-auto mb-3" />
          <h3 className="font-display text-lg mb-1">{tab === "food" ? "No meals logged yet" : "No symptoms logged yet"}</h3>
          <p className="text-sm text-muted-foreground">
            {tab === "food"
              ? "Tap the camera to scan a meal, or Meal to enter one by hand. Symptoms you log afterwards will show up under it."
              : 'Tap "Symptom" above to track how you feel. Each one will show the meal that came before it.'}
          </p>
        </motion.div>
      )}

      {tab === "symptoms" && days.length > 0 && (
        <Link href="/insights" className="block mb-4 p-3 rounded-xl bg-muted text-sm">
          Meals below show timing only. A single entry can’t establish a cause.
          <span className="block mt-1 font-semibold text-primary">Compare repeated meals →</span>
        </Link>
      )}
      {/* Timeline */}
      {days.map(([day, entries]) => (
        <motion.div key={day} variants={item} className="mb-5">
          <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2.5">{day}</h2>
          <div className="space-y-2.5">
            {entries.map((entry) => {
              if (entry.kind === "meal") {
                const followUps = byMeal.get(entry.meal.id) ?? [];
                return (
                  <div key={`meal-${entry.meal.id}`}>
                    <MealTile
                      meal={entry.meal}
                      onSaved={() => invalidateToday(utils)}
                      onDeleted={() => invalidateToday(utils)}
                    />
                    {followUps.length > 0 && (
                      <div className="ml-6 mt-1.5 pl-3 border-l-2 border-coral/25 flex flex-wrap items-center gap-1.5">
                        {followUps.map(({ symptom, afterMs }) => (
                          <FollowUpChip
                            key={symptom.id}
                            type={symptom.type}
                            customLabel={symptom.customLabel}
                            severity={symptom.severity}
                            afterMs={afterMs}
                            positive={POSITIVE_OUTCOMES.some(o => o.type === symptom.type)}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                );
              }
              const sym = entry.symptom;
              const isPositive = POSITIVE_OUTCOMES.some(o => o.type === sym.type);
              const before = bySymptom.get(sym.id);
              return (
                <div key={`sym-${sym.id}`}>
                <motion.div
                  onClick={() => setEditingId(sym.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === "Enter" && setEditingId(sym.id)}
                  className={`rounded-xl p-4 border shadow-sm cursor-pointer active:scale-[0.99] transition-transform ${
                    isPositive ? 'bg-sage-light/20 border-sage/30' : 'bg-card border-border/50'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <span className="text-2xl">{getSymptomEmoji(sym.type)}</span>
                      <div>
                        <p className="font-medium text-foreground">{getSymptomLabel(sym.type, sym.customLabel)}</p>
                        <p className="text-xs text-muted-foreground">
                          {new Date(sym.loggedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}{" · tap to edit"}
                        </p>
                      </div>
                    </div>
                    {!isPositive && (
                      <div className="flex gap-1">
                        {[1, 2, 3, 4, 5].map((level) => (
                          <div key={level} className={`w-2 h-2 rounded-full ${level <= sym.severity ? 'bg-coral' : 'bg-muted'}`} />
                        ))}
                      </div>
                    )}
                  </div>
                </motion.div>
                {(before || dosesBefore(doses, doseIntervals, sym.loggedAt).length > 0) && (
                  <div className="ml-6 mt-1.5 pl-3 border-l-2 border-sage/30 flex flex-wrap gap-1.5">
                    {dosesBefore(doses, doseIntervals, sym.loggedAt).map(({ dose, day }) => (
                      <span key={dose.id} className="inline-flex items-center gap-1 rounded-full bg-sand/60 text-foreground text-[10px] px-2 py-0.5">
                        💉 Day {day + 1} after {fmtMg(dose.doseMcg)} {dose.compound}
                      </span>
                    ))}
                    {before && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-sage-light/40 text-sage-dark text-[10px] px-2 py-0.5">
                      <UtensilsCrossed className="w-2.5 h-2.5" />
                      <span className="capitalize">{before.meal.mealType}</span>
                      <span className="opacity-70 truncate max-w-[11rem]">· {before.meal.foods.map(f => f.name).join(", ")}</span>
                      <span className="opacity-60">· {formatGap(before.afterMs, "earlier")}</span>
                    </span>
                    )}
                  </div>
                )}
                </div>
              );
            })}
          </div>
        </motion.div>
      ))}

      <SeverityBubble
        open={!!editing}
        emoji={editing ? getSymptomEmoji(editing.type) : ""}
        label={editing ? getSymptomLabel(editing.type, editing.customLabel) : ""}
        current={editing?.severity}
        hideScale={!!editing && POSITIVE_OUTCOMES.some(o => o.type === editing.type)}
        busy={updateSymptom.isPending || deleteSymptom.isPending}
        onSelect={(level) => editing && updateSymptom.mutate({ id: editing.id, severity: level })}
        onsetMs={editing?.loggedAt}
        onOnsetSave={(ms) => editing && updateSymptom.mutate({ id: editing.id, loggedAt: ms })}
        onDelete={() => editing && deleteSymptom.mutate({ id: editing.id })}
        onClose={() => setEditingId(null)}
      />
    </motion.div>
  );
}
