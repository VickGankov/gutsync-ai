import { describe, expect, it } from "vitest";
import { checkOnset, ONSET_MAX_AGE_DAYS } from "@shared/onset";
import { computeTriggers } from "@shared/triggers";

const H = 3_600_000;
const NOW = Date.UTC(2026, 11, 20, 20, 0);

describe("symptom start time", () => {
  it("accepts now and earlier times, rejects the future and very old entries", () => {
    expect(checkOnset(NOW, NOW)).toBeNull();
    expect(checkOnset(NOW - 5 * H, NOW)).toBeNull();
    expect(checkOnset(NOW + H, NOW)).toMatch(/future/);
    expect(checkOnset(NOW - (ONSET_MAX_AGE_DAYS + 1) * 86_400_000, NOW)).toMatch(/days ago/);
    expect(checkOnset(NaN, NOW)).toMatch(/valid/);
  });

  it("the start time decides whether a symptom counts toward a meal", () => {
    const DAY = 86_400_000;
    const food = (name: string) => [{ name, category: "dairy", fodmap: "high", hiddenIngredients: [] }];
    const yogurt = Array.from({ length: 5 }, (_, i) => ({ id: i + 1, loggedAt: NOW - (i + 2) * DAY, foods: food("yogurt") })) as never[];
    const other = Array.from({ length: 6 }, (_, i) => ({ id: 100 + i, loggedAt: NOW - (i + 2) * DAY + 5 * H, foods: food("rice") })) as never[];
    const meals = [...yogurt, ...other];
    const bloat = (offsetH: number) => (yogurt as { loggedAt: number }[]).map(m => ({ type: "bloating", severity: 3, loggedAt: m.loggedAt + offsetH * H }));
    const yogurtHits = (symptoms: ReturnType<typeof bloat>) =>
      computeTriggers(meals, symptoms, NOW).find(t => t.names.join() === "yogurt" && t.symptom === "bloating")?.hits ?? 0;
    // Started two hours after each meal (even if typed in later): all five count.
    expect(yogurtHits(bloat(2))).toBe(5);
    // Logged eight hours later: outside the six-hour window, so none count.
    expect(yogurtHits(bloat(8))).toBe(0);
  });
});
