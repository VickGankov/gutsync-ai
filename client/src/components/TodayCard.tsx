// Home "Today" card: a live summary of the day plus the single most useful next action.

import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Link } from "wouter";
import { Activity, ArrowRight, Check, Droplets, Dumbbell, Flame, UtensilsCrossed } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { formatTimeAgo, getSymptomLabel } from "@/lib/store";
import { summarizeToday } from "@shared/today";
import { formatGal, formatGalTarget } from "@/lib/units";
import SupplementChecklist, { useSupplements } from "@/components/SupplementChecklist";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { TONE as T } from "@/lib/tones";

/** Reference used only for the optional Today fiber bar; not advice. */
const FIBER_REFERENCE_G = 25;
const FIBER_PREF_KEY = "gutsync_today_fiber";
export function readFiberPref() {
  try { return localStorage.getItem(FIBER_PREF_KEY) === "1"; } catch { return false; }
}
export function writeFiberPref(on: boolean) {
  try { localStorage.setItem(FIBER_PREF_KEY, on ? "1" : "0"); } catch { /* storage unavailable: preference just won't persist */ }
}

/** Protein and water tiles are on by default; users can hide them from Profile → Today card. */
export type TodayTile = "protein" | "water";
const tileKey = (t: TodayTile) => `gutsync_today_${t}`;
export function readTilePref(t: TodayTile) {
  try { return localStorage.getItem(tileKey(t)) !== "0"; } catch { return true; }
}
export function writeTilePref(t: TodayTile, on: boolean) {
  try { localStorage.setItem(tileKey(t), on ? "1" : "0"); } catch { /* storage unavailable: preference just won't persist */ }
}

interface Props {
  meals: Array<{ loggedAt: number }>;
  symptoms: Array<{ type: string; severity: number; loggedAt: number }>;
  reintroCheckInPending: boolean;
}

const TONE = {
  meals: T.meals.onDark, symptoms: T.symptoms.onDark, protein: T.protein.onDark, water: T.water.onDark, fiber: T.fiber.onDark,
} as const;

function Tile({ href, icon, value, unit, label, progress, tone }: { href: string; icon: React.ReactNode; value: string; unit?: string; label: string; progress?: number; tone: string }) {
  return (
    <Link href={href} className="min-w-0 block">
      <div className="rounded-2xl px-3 py-2.5 active:scale-95 transition-transform cursor-pointer" style={{ background: `color-mix(in oklch, ${tone} 16%, transparent)` }}>
        <div className="flex items-center gap-1.5 [&_svg]:hidden">
          {icon}<span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ background: tone }} />
          <span className="text-[10px] uppercase tracking-wide font-medium truncate text-white/70">{label}</span>
        </div>
        <p className="text-lg font-display text-white mt-0.5 whitespace-nowrap">{value}{unit && <span className="text-xs font-sans text-white/60 ml-1">{unit}</span>}</p>
        {progress !== undefined && (
          <div className="mt-1.5 h-1.5 rounded-full bg-white/15 overflow-hidden">
            <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, progress * 100))}%`, background: tone }} />
          </div>
        )}
      </div>
    </Link>
  );
}

export default function TodayCard({ meals, symptoms, reintroCheckInPending }: Props) {
  const now = Date.now();
  const d = new Date(now);
  const startOfDay = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

  const fitness = trpc.fitness.summary.useQuery({ days: 1, tzOffsetMinutes: d.getTimezoneOffset() });
  const proteinG = fitness.data ? fitness.data.today?.proteinG ?? 0 : null;
  const proteinTarget = fitness.data?.targets.proteinTargetG ?? null;
  const waterMl = fitness.data ? fitness.data.today?.waterMl ?? 0 : null;
  const waterTargetMl = fitness.data?.targets.waterTargetMl ?? null;

  const supps = useSupplements();
  const [editSupps, setEditSupps] = useState(false);
  const showFiber = useMemo(() => readFiberPref(), []);
  const showProtein = useMemo(() => readTilePref("protein"), []);
  const showWater = useMemo(() => readTilePref("water"), []);
  const fiberG = fitness.data?.fiber.todayG ?? null;
  const kcalToday = fitness.data?.today?.calTracked ? fitness.data.today.kcal : null;
  const calorieTarget = fitness.data?.targets.calorieTarget ?? null;

  const s = summarizeToday({
    now, startOfDay, hour: d.getHours(), meals, symptoms,
    proteinG: showProtein ? proteinG : null, proteinTargetG: showProtein ? proteinTarget : null, reintroCheckInPending,
  });

  const lastMealText = s.lastMealAt && now - s.lastMealAt < 48 * 3_600_000 ? `Last meal ${formatTimeAgo(s.lastMealAt).toLowerCase()}.` : "";
  let headline: string;
  if (s.symptomsToday > 0 && s.worst) {
    headline = `${s.symptomsToday} symptom${s.symptomsToday > 1 ? "s" : ""} today, worst: ${getSymptomLabel(s.worst.type)} ${s.worst.severity}/5.`;
  } else if (s.mealsToday > 0) {
    headline = "No symptoms so far today.";
  } else if (s.lastSymptom) {
    headline = `Nothing logged yet today. Last symptom: ${getSymptomLabel(s.lastSymptom.type)}, ${formatTimeAgo(s.lastSymptom.loggedAt).toLowerCase()}.`;
  } else {
    headline = "Nothing logged yet today.";
  }

  const nudgeText =
    s.nudge.kind === "reintro" ? "Check in on your reintroduction test"
    : s.nudge.kind === "meal" ? "Log what you've eaten"
    : s.nudge.kind === "feeling" ? "How are you feeling since your last meal?"
    : s.nudge.kind === "protein" ? `${s.nudge.remainingG} g of protein to go`
    : null;

  return (
    <motion.div
      className="relative overflow-hidden rounded-3xl p-5 mb-4 bg-[oklch(0.25_0.015_265)] text-white shadow-lg shadow-black/10 dark:bg-[oklch(0.27_0.008_265)] dark:border dark:border-border"
    >
      <Activity aria-hidden className="absolute -right-4 -top-4 w-28 h-28 text-white/5 rotate-12" />
      <p className="text-[11px] uppercase tracking-wider font-medium text-white/60">
        Today · {d.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}
      </p>
      <p className="font-display text-lg leading-snug text-white mt-1.5 relative">
        {headline} {lastMealText && <span className="text-white/60 text-sm font-sans">{lastMealText}</span>}
      </p>

      <div className="grid grid-cols-2 gap-2 mt-4 relative">
        <Tile href="/log?tab=food" icon={<UtensilsCrossed className="w-3 h-3" />} tone={TONE.meals} label="Meals" value={String(s.mealsToday)} />
        <Tile href="/log?tab=symptoms" icon={<Activity className="w-3 h-3" />} tone={TONE.symptoms} label="Symptoms" value={String(s.symptomsToday)} />
        {kcalToday !== null && <Tile
          href="/progress?tab=nutrition"
          icon={<Flame className="w-3 h-3" />}
          tone={TONE.fiber}
          label="Calories"
          unit="kcal"
          value={calorieTarget ? `${kcalToday.toLocaleString("en-US")} / ${calorieTarget.toLocaleString("en-US")}` : kcalToday.toLocaleString("en-US")}
          progress={calorieTarget ? kcalToday / calorieTarget : undefined}
        />}
        {showProtein && <Tile
          href="/progress?tab=nutrition"
          icon={<Dumbbell className="w-3 h-3" />}
          tone={TONE.protein}
          label="Protein"
          unit="g"
          value={proteinG === null ? "–" : proteinTarget ? `${proteinG} / ${proteinTarget}` : `${proteinG}`}
          progress={proteinG !== null && proteinTarget ? proteinG / proteinTarget : undefined}
        />}
        {showWater && <Tile
          href="/progress?tab=nutrition"
          icon={<Droplets className="w-3 h-3" />}
          tone={TONE.water}
          label="Water"
          unit="gal"
          value={waterMl === null ? "–" : waterTargetMl ? `${formatGal(waterMl)} / ${formatGalTarget(waterTargetMl)}` : formatGal(waterMl)}
          progress={waterMl !== null && waterTargetMl ? waterMl / waterTargetMl : undefined}
        />}
        {showFiber && (
          <Tile
            href="/progress?tab=nutrition"
            icon={<Activity className="w-3 h-3" />}
            tone={TONE.fiber}
            label="Fiber (est.)"
            unit="g"
            value={fiberG === null ? "–" : `~${fiberG}`}
            progress={fiberG !== null ? fiberG / FIBER_REFERENCE_G : undefined}
          />
        )}
      </div>

      <Sheet open={editSupps} onOpenChange={setEditSupps}>
        <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto rounded-t-3xl px-5 pb-8 text-foreground">
          <SheetHeader className="px-0">
            <SheetTitle className="font-serif">Your supplements</SheetTitle>
            <SheetDescription>Add, change a dose, or remove. Tick what you took today.</SheetDescription>
          </SheetHeader>
          <SupplementChecklist embedded />
        </SheetContent>
      </Sheet>

      {supps.items.length === 0 && !supps.isLoading && (
        <button type="button" onClick={() => setEditSupps(true)} className="mt-2.5 relative text-xs font-medium text-white/70 underline underline-offset-4 decoration-white/30">
          + Add a supplement
        </button>
      )}
      {supps.items.length > 0 && (
        <div className="mt-2.5 relative">
          <div className="flex items-center justify-between mb-1.5">
            <p className="text-[10px] uppercase tracking-wide font-medium text-white/60">Supplements · {supps.takenIds.size}/{supps.items.length}</p>
            <button type="button" onClick={() => setEditSupps(true)} className="rounded-full border border-white/20 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white/80 active:scale-95">Edit</button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {supps.items.map(i => {
              const on = supps.takenIds.has(i.id);
              return (
                <button
                  key={i.id}
                  type="button"
                  onClick={() => supps.toggle(i.id)}
                  aria-pressed={on}
                  className={`rounded-full px-3 py-1.5 text-xs font-medium border active:scale-95 transition-all ${on ? "bg-volt text-volt-foreground border-volt" : "bg-white/10 border-white/15 text-white"}`}
                >
                  {on ? "✓ " : ""}{i.name}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {s.nudge.href && nudgeText ? (
        <Link href={s.nudge.href}>
          <div className="mt-3 flex items-center justify-between rounded-2xl bg-volt text-volt-foreground px-4 py-3 active:scale-[0.98] transition-transform cursor-pointer relative">
            <span className="text-sm font-medium">{nudgeText}</span>
            <ArrowRight className="w-4 h-4" />
          </div>
        </Link>
      ) : (
        <div className="mt-3 flex items-center gap-2 text-sm text-white/70 relative">
          <Check className="w-4 h-4" /> You're all caught up for now.
        </div>
      )}
    </motion.div>
  );
}
