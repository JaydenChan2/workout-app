import type { ProteinLog } from "@/lib/db/types";

const LB_PER_KG = 2.20462;
/** Same limits as the database. */
export const MIN_TARGET = 30;
export const MAX_TARGET = 400;
export const MAX_PROTEIN = 500;

export const clampTarget = (grams: number) =>
  Math.min(MAX_TARGET, Math.max(MIN_TARGET, Math.round(grams)));

/** 1.6 to 2.2 g per kg of bodyweight, to the nearest 5 g. */
export function suggestTarget(weightLb: number): { low: number; middle: number; high: number } {
  const grams = (perKg: number) => clampTarget(Math.round(((weightLb / LB_PER_KG) * perKg) / 5) * 5);
  return { low: grams(1.6), middle: grams(1.9), high: grams(2.2) };
}

export type Meal = { meal: string; protein_g: number };

/** Newest first. Ids are time-ordered, so they break ties within a day. */
export const newestFirst = (a: ProteinLog, b: ProteinLog) =>
  b.logged_on.localeCompare(a.logged_on) || b.id.localeCompare(a.id);

/** Each named meal once, with the grams used last time. */
export function recentMeals(logs: ProteinLog[], count: number): Meal[] {
  const seen = new Map<string, Meal>();
  for (const { meal, protein_g } of [...logs].sort(newestFirst)) {
    const key = meal?.toLowerCase();
    if (meal && key && !seen.has(key)) seen.set(key, { meal, protein_g });
    if (seen.size === count) break;
  }
  return [...seen.values()];
}

/** Rough amounts for ordinary portions. */
export const EASY_MEALS: Meal[] = [
  { meal: "Chicken and rice, 120 g cooked chicken", protein_g: 40 },
  { meal: "Beef and bean bowl, 120 g cooked beef", protein_g: 38 },
  { meal: "Tuna sandwich, 1 can", protein_g: 34 },
  { meal: "Whey shake with a cup of milk", protein_g: 33 },
  { meal: "Salmon and potatoes, 120 g cooked salmon", protein_g: 30 },
  { meal: "Greek yogurt and granola, 1 cup yogurt", protein_g: 25 },
  { meal: "Cottage cheese and fruit, 1 cup cheese", protein_g: 25 },
  { meal: "Turkey wrap, 100 g turkey", protein_g: 24 },
  { meal: "3 eggs on toast", protein_g: 24 },
  { meal: "Tofu stir-fry, 150 g firm tofu", protein_g: 24 },
  { meal: "Lentils and rice, 1 cup cooked lentils", protein_g: 22 },
  { meal: "Protein bar", protein_g: 20 },
];

/** A UUID (version 7) that starts with the time, because protein_logs has no time column. */
export function timeOrderedId(now = Date.now()): string {
  const time = now.toString(16).padStart(12, "0");
  const random = crypto.randomUUID();
  return `${time.slice(0, 8)}-${time.slice(8)}-7${random.slice(15)}`;
}
