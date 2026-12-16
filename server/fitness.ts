// Pure helpers for fitness tracking (protein, water, weight, lifts).
// Kept free of DB access so they can be unit tested directly.

import type { MealFood } from "../drizzle/schema";
import { recentRate } from "../shared/bodyTrend";
import { mealNutrition } from "../shared/calories";

export const DAY_MS = 24 * 60 * 60 * 1000;

/** Local calendar date (YYYY-MM-DD) for a timestamp, given the client's getTimezoneOffset(). */
export function localDateKey(ts: number, tzOffsetMinutes: number): string {
  return new Date(ts - tzOffsetMinutes * 60_000).toISOString().slice(0, 10);
}

/** Sum of AI/user protein estimates across a meal's food items. */
export function mealProteinGrams(foods: MealFood[] | null | undefined): number {
  if (!Array.isArray(foods)) return 0;
  return foods.reduce((sum, f) => {
    const g = typeof f.proteinGrams === "number" && Number.isFinite(f.proteinGrams) ? f.proteinGrams : 0;
    return sum + Math.max(0, g);
  }, 0);
}

/** Estimated fiber in a meal. `tracked` is false for meals saved before fiber tracking (they have no fiber data). */
export function mealFiber(foods: MealFood[] | null | undefined): { grams: number; tracked: boolean } {
  if (!Array.isArray(foods)) return { grams: 0, tracked: false };
  let grams = 0, tracked = false;
  for (const f of foods) {
    if (typeof f.fiberGrams === "number" && Number.isFinite(f.fiberGrams)) { tracked = true; grams += Math.max(0, f.fiberGrams); }
  }
  return { grams, tracked };
}

/** Total volume of non-alcoholic drinks in a meal, in mL (counts toward water). */
export function mealWaterMl(foods: MealFood[] | null | undefined): number {
  if (!Array.isArray(foods)) return 0;
  return foods.reduce((sum, f) => {
    const v = typeof f.volumeMl === "number" && Number.isFinite(f.volumeMl) ? f.volumeMl : 0;
    return sum + Math.max(0, v);
  }, 0);
}

/** Epley estimated one-rep max. Returns the weight itself for single reps. */
export function estimatedOneRepMax(weightLb: number, reps: number): number {
  if (reps <= 1) return weightLb;
  return Math.round(weightLb * (1 + reps / 30));
}

export interface DaySummary {
  date: string;
  proteinG: number;
  waterMl: number;
  /** Estimated fiber from logged meals (rough; packaged items have none). */
  fiberG: number;
  /** True when at least one meal that day carried fiber data. */
  fiberTracked: boolean;
  /** Latest weigh-in that day, in lb, or null. */
  weightLb: number | null;
  /** Estimated calories and macros from logged meals. `calTracked` is false when no meal that day had calorie data. */
  kcal: number;
  carbsG: number;
  fatG: number;
  /** Protein from meals with calorie data only (quick adds have no calories), for the macro split. */
  macroProteinG: number;
  calTracked: boolean;
}

export interface LiftPoint {
  date: string;
  weightLb: number;
  reps: number;
  sets: number;
  e1rm: number;
}

export function buildFitnessSummary(params: {
  now: number;
  days: number;
  tzOffsetMinutes: number;
  meals: Array<{ foods: MealFood[]; loggedAt: number }>;
  intake: Array<{ kind: "protein" | "water"; amount: number; loggedAt: number }>;
  weights: Array<{ weightLb10: number; loggedAt: number }>;
  lifts: Array<{ exercise: string; weightLb: number; reps: number; sets: number; loggedAt: number }>;
}) {
  const { now, days, tzOffsetMinutes } = params;
  const key = (ts: number) => localDateKey(ts, tzOffsetMinutes);

  const byDate = new Map<string, DaySummary & { weightTs: number }>();
  for (let i = days - 1; i >= 0; i--) {
    const date = key(now - i * DAY_MS);
    if (!byDate.has(date)) byDate.set(date, { date, proteinG: 0, waterMl: 0, fiberG: 0, fiberTracked: false, weightLb: null, kcal: 0, carbsG: 0, fatG: 0, macroProteinG: 0, calTracked: false, weightTs: -1 });
  }

  for (const m of params.meals) {
    const d = byDate.get(key(m.loggedAt));
    if (d) {
      d.proteinG += mealProteinGrams(m.foods);
      d.waterMl += mealWaterMl(m.foods);
      const fb = mealFiber(m.foods);
      d.fiberG += fb.grams;
      if (fb.tracked) d.fiberTracked = true;
      const nu = mealNutrition(m.foods);
      d.kcal += nu.kcal; d.carbsG += nu.carbsG; d.fatG += nu.fatG;
      if (nu.tracked) d.macroProteinG += nu.proteinG;
      if (nu.tracked) d.calTracked = true;
    }
  }
  for (const e of params.intake) {
    const d = byDate.get(key(e.loggedAt));
    if (!d) continue;
    if (e.kind === "protein") d.proteinG += e.amount;
    else d.waterMl += e.amount;
  }
  for (const w of params.weights) {
    const d = byDate.get(key(w.loggedAt));
    if (d && w.loggedAt > d.weightTs) {
      d.weightTs = w.loggedAt;
      d.weightLb = w.weightLb10 / 10;
    }
  }

  const daysOut: DaySummary[] = Array.from(byDate.values()).map(({ weightTs: _ignored, ...rest }) => ({
    ...rest,
    proteinG: Math.round(rest.proteinG),
    fiberG: Math.round(rest.fiberG * 2) / 2,
    kcal: Math.round(rest.kcal),
    carbsG: Math.round(rest.carbsG),
    fatG: Math.round(rest.fatG),
    macroProteinG: Math.round(rest.macroProteinG),
  }));

  // Lifts grouped by exercise (case-insensitive), oldest first, best set per day.
  const liftMap = new Map<string, { name: string; points: Map<string, LiftPoint> }>();
  for (const l of [...params.lifts].sort((a, b) => a.loggedAt - b.loggedAt)) {
    const id = l.exercise.trim().toLowerCase();
    if (!id) continue;
    if (!liftMap.has(id)) liftMap.set(id, { name: l.exercise.trim(), points: new Map() });
    const entry = liftMap.get(id)!;
    const date = key(l.loggedAt);
    const point: LiftPoint = { date, weightLb: l.weightLb, reps: l.reps, sets: l.sets, e1rm: estimatedOneRepMax(l.weightLb, l.reps) };
    const prev = entry.points.get(date);
    if (!prev || point.e1rm >= prev.e1rm) entry.points.set(date, point);
  }
  const lifts = Array.from(liftMap.values()).map(({ name, points }) => {
    const series = Array.from(points.values());
    const first = series[0];
    const last = series[series.length - 1];
    const changePct = first && last && first.e1rm > 0 ? Math.round(((last.e1rm - first.e1rm) / first.e1rm) * 1000) / 10 : 0;
    return { exercise: name, series, changePct };
  });

  // Weekly weight change from the last 14 days of weigh-ins, using a fit that ignores one-off outliers.
  // Null until there are 4 weigh-ins spread over a week: two points can't say what the trend is.
  const weighIns = daysOut.filter(d => d.weightLb !== null).map(d => ({ date: d.date, lb: d.weightLb as number }));
  const rate = recentRate(weighIns, 14);
  const weeklyChangePct = rate ? rate.pctPerWeek : null;

  // Fiber average over the last 7 days, counting only days that have fiber data (older meals have none).
  const fiberDays = daysOut.slice(-7).filter(d => d.fiberTracked);
  const fiber = {
    todayG: daysOut[daysOut.length - 1]?.fiberG ?? 0,
    avg7: fiberDays.length >= 2 ? Math.round((fiberDays.reduce((a, d) => a + d.fiberG, 0) / fiberDays.length) * 10) / 10 : null,
    daysCounted: fiberDays.length,
  };

  return {
    days: daysOut,
    today: daysOut[daysOut.length - 1],
    lifts,
    weeklyChangePct,
    rate,
    fiber,
  };
}
