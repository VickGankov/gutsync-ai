import { describe, expect, it } from "vitest";
import { calorieInsights } from "../shared/calorieInsights";
import { macroSplit, mealNutrition } from "../shared/calories";

const DAY = 86_400_000, H = 3_600_000;
const NOW = Date.UTC(2026, 11, 16, 20, 0);
const meal = (dayAgo: number, hour: number, kcal: number, mealType = "dinner", protein = 30) =>
  ({ mealType, loggedAt: NOW - dayAgo * DAY - (20 - hour) * H, foods: [{ calories: kcal, proteinGrams: protein, carbsGrams: 50, fatGrams: 20 }] });

describe("calories", () => {
  it("totals a meal and flags old meals as untracked", () => {
    expect(mealNutrition([{ calories: 300, carbsGrams: 30, fatGrams: 10, proteinGrams: 20 }, { calories: 100 }])).toMatchObject({ kcal: 400, carbsG: 30, fatG: 10, proteinG: 20, tracked: true });
    expect(mealNutrition([{ proteinGrams: 20 }]).tracked).toBe(false);
    expect(mealNutrition(null).kcal).toBe(0);
  });
  it("splits macros by energy and sums to 100", () => {
    const s = macroSplit({ proteinG: 60, carbsG: 140, fatG: 46 })!;
    expect(s.protein + s.carbs + s.fat).toBe(100);
    expect(macroSplit({ proteinG: 0, carbsG: 0, fatG: 0 })).toBeNull();
  });
});

describe("calorie insights", () => {
  it("says nothing with too little data", () => {
    expect(calorieInsights({ now: NOW, tzOffsetMinutes: 0, meals: [meal(1, 19, 1000)], symptoms: [], weights: [] })).toEqual([]);
  });
  it("reports big dinners followed by symptoms more often, and only then", () => {
    const meals = [...[1, 2, 3, 4, 5].map(d => meal(d, 19, 1100)), ...[6, 7, 8, 9, 10].map(d => meal(d, 19, 600))];
    const sym = [1, 2, 3, 4].map(d => ({ type: "bloating", loggedAt: NOW - d * DAY - 20 * H + 22 * H }));
    const got = calorieInsights({ now: NOW, tzOffsetMinutes: 0, meals, symptoms: sym, weights: [] });
    expect(got.find(i => i.id === "big_dinner")?.text).toMatch(/4 of 5.*0 of 5/);
    const none = calorieInsights({ now: NOW, tzOffsetMinutes: 0, meals, symptoms: [], weights: [] });
    expect(none.find(i => i.id === "big_dinner")).toBeUndefined();
  });
  it("reports evening share and weight alongside calories", () => {
    const meals = [1, 2, 3, 4, 5, 6, 7].flatMap(d => [meal(d, 12, 500, "lunch"), meal(d, 21, 900, "dinner")]);
    const weights = [{ weightLb10: 1850, loggedAt: NOW - 7 * DAY }, { weightLb10: 1838, loggedAt: NOW - 1 * DAY }];
    const got = calorieInsights({ now: NOW, tzOffsetMinutes: 0, meals, symptoms: [], weights });
    expect(got.find(i => i.id === "late_eating")?.text).toMatch(/64%/);
    expect(got.find(i => i.id === "weight_trend")?.text).toMatch(/1,400 kcal.*down 1\.2 lb over 6 days/);
  });
});
