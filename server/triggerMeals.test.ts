import { describe, expect, it } from "vitest";
import { computeTriggers, mealsBehindTrigger } from "@shared/triggers";
import { sinceMeal } from "@shared/triggerMealsText";

const H = 3_600_000, DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 20, 20, 0);
const food = (name: string, hidden: string[] = []) => [{ name, hiddenIngredients: hidden }];

describe("meals behind a comparison", () => {
  const yogurt = Array.from({ length: 6 }, (_, i) => ({ id: i + 1, loggedAt: NOW - (i + 2) * DAY, foods: food("Yogurt") }));
  const rice = Array.from({ length: 6 }, (_, i) => ({ id: 100 + i, loggedAt: NOW - (i + 2) * DAY + 5 * H, foods: food("Rice") }));
  const justAte = { id: 999, loggedAt: NOW - H, foods: food("Yogurt") }; // outcome not known yet
  const meals = [...yogurt, ...rice, justAte];
  // Bloating 2 hours after four of the six yogurt meals.
  const symptoms = yogurt.slice(0, 4).map(m => ({ type: "bloating", severity: 3, loggedAt: m.loggedAt + 2 * H }));

  it("lists exactly the meals the card counted, including meals with no symptom", () => {
    const stat = computeTriggers(meals, symptoms, NOW).find(t => t.names[0] === "yogurt" && t.symptom === "bloating")!;
    const rows = mealsBehindTrigger(meals, symptoms, "yogurt", "bloating", NOW);
    expect(stat.exposures).toBe(6);
    expect(rows).toHaveLength(stat.exposures);
    expect(rows.filter(r => r.hit)).toHaveLength(stat.hits);
    expect(rows.some(r => r.id === 999)).toBe(false);
    expect(rows.every(r => r.foods.includes("Yogurt"))).toBe(true);
  });

  it("matches a hidden ingredient the same way the card does", () => {
    const m = [{ id: 1, loggedAt: NOW - 2 * DAY, foods: food("Pasta sauce", ["Garlic"]) }, { id: 2, loggedAt: NOW - 3 * DAY, foods: food("Rice") }];
    expect(mealsBehindTrigger(m, [], "garlic", "bloating", NOW).map(r => r.id)).toEqual([1]);
  });

  it("describes how long after the meal a symptom began", () => {
    expect(sinceMeal(0, 130 * 60_000)).toBe("2 h 10 min later");
    expect(sinceMeal(0, 60 * 60_000)).toBe("1 h later");
    expect(sinceMeal(0, 20 * 60_000)).toBe("20 min later");
  });
});

it("distinguishes a missing record, a positive check-in and other symptoms without changing hits", () => {
  const meals = [1, 2, 3, 4].map(id => ({ id, foods: food("Rice"), loggedAt: NOW - id * DAY }));
  const observations = [
    { type: "improved_mood", loggedAt: meals[0].loggedAt + 6 * H, severity: 2 },
    { type: "nausea", loggedAt: meals[1].loggedAt + H, severity: 3 },
    { type: "better_sleep", loggedAt: meals[2].loggedAt + 6 * H + 1, severity: 1 },
    { type: "energy_boost", loggedAt: meals[3].loggedAt + H, severity: 2 },
    { type: "bloating", loggedAt: meals[3].loggedAt + 2 * H, severity: 4 },
  ];
  const rows = mealsBehindTrigger(meals, observations, "rice", "bloating", NOW);
  expect(rows.map(r => [r.positive, r.otherSymptom, r.hit?.severity])).toEqual([
    [true, false, undefined], [false, true, undefined], [false, false, undefined], [true, false, 4],
  ]);
});
