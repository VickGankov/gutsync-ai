export const groups = [
  "lactose",
  "fructans_wheat",
  "fructans_onion",
  "fructans_garlic",
  "gos",
  "mannitol",
] as const;
export function orderFor(answers: number[]) {
  return groups
    .map((key, i) => ({ key, score: answers[i] }))
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map(x => x.key);
}
