// What calorie data says about a person's gut and body. These are associations from their own logs, never proof,
// and nothing here says what anyone should eat. Each insight only appears once there is enough data behind it.

import { mealNutrition } from "./calories";
import { NEGATIVE_SYMPTOMS } from "./triggers";

export interface InsightMeal { mealType: string; foods: Array<{ calories?: number; carbsGrams?: number; fatGrams?: number; proteinGrams?: number }>; loggedAt: number }
export interface InsightSymptom { type: string; loggedAt: number }
export interface InsightWeight { weightLb10: number; loggedAt: number }
export interface CalorieInsight { id: "big_dinner" | "late_eating" | "late_symptoms" | "protein_density" | "weight_trend"; text: string }

export const BIG_DINNER_KCAL = 900;
export const LATE_HOUR = 19;
const H = 3_600_000, DAY = 86_400_000;
const NEG = new Set<string>(NEGATIVE_SYMPTOMS);

const hourOf = (ts: number, tz: number) => new Date(ts - tz * 60_000).getUTCHours();
const dateKey = (ts: number, tz: number) => new Date(ts - tz * 60_000).toISOString().slice(0, 10);

/** A meal is "followed by a symptom" when a negative symptom is logged 1 to 10 hours after it. */
function followed(meal: InsightMeal, symptoms: InsightSymptom[]): boolean {
  return symptoms.some(s => NEG.has(s.type) && s.loggedAt >= meal.loggedAt + H && s.loggedAt <= meal.loggedAt + 10 * H);
}

function rate(meals: InsightMeal[], symptoms: InsightSymptom[]) {
  const hits = meals.filter(m => followed(m, symptoms)).length;
  return { hits, n: meals.length, r: meals.length ? hits / meals.length : 0 };
}

export function calorieInsights(p: { now: number; tzOffsetMinutes: number; meals: InsightMeal[]; symptoms: InsightSymptom[]; weights: InsightWeight[] }): CalorieInsight[] {
  const { now, tzOffsetMinutes: tz } = p;
  const out: CalorieInsight[] = [];
  const tracked = p.meals.filter(m => mealNutrition(m.foods).tracked).map(m => ({ m, nu: mealNutrition(m.foods) }));

  // 1. Big dinners vs lighter dinners.
  const dinners = tracked.filter(t => t.m.mealType === "dinner");
  const big = dinners.filter(t => t.nu.kcal >= BIG_DINNER_KCAL).map(t => t.m);
  const light = dinners.filter(t => t.nu.kcal < BIG_DINNER_KCAL).map(t => t.m);
  if (big.length >= 4 && light.length >= 4) {
    const a = rate(big, p.symptoms), b = rate(light, p.symptoms);
    if (a.r - b.r >= 0.25) out.push({ id: "big_dinner", text: `Dinners over ${BIG_DINNER_KCAL} kcal were followed by a symptom ${a.hits} of ${a.n} times. Lighter dinners: ${b.hits} of ${b.n}.` });
  }

  // 2. Share of calories eaten in the evening, and whether late meals are followed by symptoms more often.
  const days = new Set(tracked.map(t => dateKey(t.m.loggedAt, tz)));
  const totalKcal = tracked.reduce((s, t) => s + t.nu.kcal, 0);
  const lateKcal = tracked.filter(t => hourOf(t.m.loggedAt, tz) >= LATE_HOUR).reduce((s, t) => s + t.nu.kcal, 0);
  if (days.size >= 5 && totalKcal > 0) {
    const share = Math.round((lateKcal / totalKcal) * 100);
    if (share >= 30) out.push({ id: "late_eating", text: `${share}% of your logged calories came after ${LATE_HOUR - 12} PM.` });
  }
  const late = tracked.filter(t => hourOf(t.m.loggedAt, tz) >= 20).map(t => t.m);
  const earlier = tracked.filter(t => hourOf(t.m.loggedAt, tz) < 20).map(t => t.m);
  if (late.length >= 4 && earlier.length >= 4) {
    const a = rate(late, p.symptoms), b = rate(earlier, p.symptoms);
    if (a.r - b.r >= 0.25) out.push({ id: "late_symptoms", text: `Meals after 8 PM were followed by a symptom ${a.hits} of ${a.n} times. Earlier meals: ${b.hits} of ${b.n}.` });
  }

  // 3. Protein per 1,000 kcal, this week against the week before.
  const perThousand = (from: number, to: number) => {
    const ms = tracked.filter(t => t.m.loggedAt >= from && t.m.loggedAt < to);
    const d = new Set(ms.map(t => dateKey(t.m.loggedAt, tz)));
    const kcal = ms.reduce((s, t) => s + t.nu.kcal, 0), prot = ms.reduce((s, t) => s + t.nu.proteinG, 0);
    return d.size >= 4 && kcal > 0 ? (prot / kcal) * 1000 : null;
  };
  const thisWk = perThousand(now - 7 * DAY, now + 1), lastWk = perThousand(now - 14 * DAY, now - 7 * DAY);
  if (thisWk !== null && lastWk !== null && Math.abs(thisWk - lastWk) >= 2) {
    out.push({ id: "protein_density", text: `Protein per 1,000 kcal: ${Math.round(thisWk)} g this week, ${thisWk > lastWk ? "up" : "down"} from ${Math.round(lastWk)} g.` });
  }

  // 4. Average calories next to the weight change over the same stretch.
  const ws = p.weights.filter(w => w.loggedAt >= now - 14 * DAY).sort((a, b) => a.loggedAt - b.loggedAt);
  if (ws.length >= 2 && ws[ws.length - 1].loggedAt - ws[0].loggedAt >= 5 * DAY) {
    const from = ws[0].loggedAt, to = ws[ws.length - 1].loggedAt;
    // Whole local days, so a weigh-in at 3 PM doesn't cut its own day's meals in half.
    const dayStart = (ts: number) => ts - (((ts - tz * 60_000) % DAY) + DAY) % DAY;
    const ms = tracked.filter(t => t.m.loggedAt >= dayStart(from) && t.m.loggedAt < dayStart(to) + DAY);
    const d = new Set(ms.map(t => dateKey(t.m.loggedAt, tz)));
    if (d.size >= 5) {
      const avg = Math.round(ms.reduce((s, t) => s + t.nu.kcal, 0) / d.size);
      const delta = Math.round((ws[ws.length - 1].weightLb10 - ws[0].weightLb10)) / 10;
      const span = Math.round((to - from) / DAY);
      out.push({ id: "weight_trend", text: `Averaging ${avg.toLocaleString("en-US")} kcal a day. Weight ${delta === 0 ? "unchanged" : `${delta > 0 ? "up" : "down"} ${Math.abs(delta)} lb`} over ${span} days.` });
    }
  }
  return out;
}
