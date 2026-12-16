// Calorie and macro helpers. Every number is an estimate (photo and text analysis is typically off by
// 20 to 30%), so views show trends and say "estimated". Nothing here suggests a target or a deficit.

export interface NutriFood { calories?: number; carbsGrams?: number; fatGrams?: number; proteinGrams?: number }
export interface MealNutrition { kcal: number; carbsG: number; fatG: number; proteinG: number; tracked: boolean }

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);

/** Totals for one meal. `tracked` is false for meals saved before calories existed. */
export function mealNutrition(foods: NutriFood[] | null | undefined): MealNutrition {
  const out: MealNutrition = { kcal: 0, carbsG: 0, fatG: 0, proteinG: 0, tracked: false };
  if (!Array.isArray(foods)) return out;
  for (const f of foods) {
    if (typeof f.calories === "number" && Number.isFinite(f.calories)) out.tracked = true;
    out.kcal += num(f.calories); out.carbsG += num(f.carbsGrams); out.fatG += num(f.fatGrams); out.proteinG += num(f.proteinGrams);
  }
  return out;
}

/** Share of calories from protein, carbs and fat (4/4/9 kcal per gram), as whole percents. Null when there are none to split. */
export function macroSplit(m: { carbsG: number; fatG: number; proteinG: number }): { protein: number; carbs: number; fat: number } | null {
  const p = m.proteinG * 4, c = m.carbsG * 4, f = m.fatG * 9;
  const total = p + c + f;
  if (total <= 0) return null;
  const protein = Math.round((p / total) * 100), carbs = Math.round((c / total) * 100);
  return { protein, carbs, fat: Math.max(0, 100 - protein - carbs) };
}

export const CALORIE_TARGET_MIN = 800;
export const CALORIE_TARGET_MAX = 6000;
