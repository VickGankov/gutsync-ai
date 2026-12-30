import { attributeSymptoms, FOLLOW_UP_WINDOW_MS } from "./timeline";
import { POSITIVE_SYMPTOM_TYPES } from "./today";
import { computeTriggers, type TriggerMeal, type TriggerSymptom } from "./triggers";

type Check = TriggerSymptom & { id: number };
const DAY = 86_400_000;

/** Local calendar weeks ending today. A daylight saving change need not be a 24-hour day. */
export function foodWeek(meals: TriggerMeal[], checks: Check[], now: number, zone: string, weeksAgo = 0) {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" });
  const day = (ms: number) => {
    const parts = fmt.formatToParts(ms);
    const part = (key: string) => Number(parts.find(p => p.type === key)!.value);
    return Date.UTC(part("year"), part("month") - 1, part("day"));
  };
  const end = day(now) - weeksAgo * 7 * DAY;
  const saved = meals.filter(m => m.loggedAt <= now);
  const events = checks.filter(s => s.loggedAt <= now);
  const { byMeal } = attributeSymptoms(saved, events);
  const during = (last: number) => {
    const start = last - 6 * DAY;
    const inside = (r: { loggedAt: number }) => {
      const d = day(r.loggedAt);
      return start <= d && d <= last;
    };
    const week = saved.filter(inside);
    const symptoms = events.filter(inside);
    const days = (rows: { loggedAt: number }[]) => new Set(rows.map(s => day(s.loggedAt))).size;
    const eligible = week.filter(m => m.loggedAt + FOLLOW_UP_WINDOW_MS <= now);
    const followed = eligible.filter(m => byMeal.has(m.id));
    const counts = {
      start, end: last, meals: week.length, mealDays: days(week),
      checkDays: days(symptoms), symptomDays: days(symptoms.filter(s => !POSITIVE_SYMPTOM_TYPES.has(s.type))),
      positiveDays: days(symptoms.filter(s => POSITIVE_SYMPTOM_TYPES.has(s.type))),
      eligible: eligible.length, followed: followed.length,
    };
    return { counts, week, eligible };
  };
  const current = during(end);
  const previous = during(end - 7 * DAY);
  // Compare repeat foods only across different dates. Never infer a good outcome from a missing entry.
  const repeats = new Map<string, { name: string; dates: Set<number>; meals: number; symptoms: number; positiveOnly: number; missing: number }>();
  for (const m of current.eligible) {
    const after = byMeal.get(m.id) ?? [];
    const names = new Map<string, string>();
    for (const f of m.foods) {
      const key = f.name.trim().toLowerCase();
      if (!names.has(key)) names.set(key, f.name.trim());
    }
    for (const [key, name] of Array.from(names)) {
      if (!key) continue;
      const r = repeats.get(key) ?? { name, dates: new Set<number>(), meals: 0, symptoms: 0, positiveOnly: 0, missing: 0 };
      r.dates.add(day(m.loggedAt));
      r.meals++;
      if (after.some(e => !POSITIVE_SYMPTOM_TYPES.has(e.symptom.type))) r.symptoms++;
      else if (after.length) r.positiveOnly++;
      else r.missing++;
      repeats.set(key, r);
    }
  }
  const foods = Array.from(repeats.values()).filter(r => r.dates.size >= 2)
    .sort((a,b) => b.dates.size - a.dates.size || b.meals - a.meals || a.name.localeCompare(b.name))
    .slice(0, 3).map(({ dates, ...r }) => ({ ...r, days: dates.size }));
  // The standard pattern test considers every eligible meal in the six hours before a symptom.
  const pattern = computeTriggers(current.week, events, now).find(t => t.status === "trigger");
  return { current: current.counts, previous: previous.counts, foods, pattern };
}
