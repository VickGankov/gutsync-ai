/** "2 h 10 min later" for a symptom that started `symptomAt` after a meal at `mealAt`. */
export function sinceMeal(mealAt: number, symptomAt: number): string {
  const mins = Math.max(0, Math.round((symptomAt - mealAt) / 60_000));
  if (mins < 1) return "right away";
  const h = Math.floor(mins / 60), m = mins % 60;
  return (h ? `${h} h ` : "") + (m || !h ? `${m} min ` : "") + "later";
}
