import { expect, test } from "vitest";
import { recentMeals, suggestTarget, timeOrderedId } from "./food";

test("suggests 1.6 to 2.2 g per kg", () => {
  // 176.4 lb is 80 kg: 128, 152 and 176 g before rounding to 5.
  expect(suggestTarget(176.4)).toEqual({ low: 130, middle: 150, high: 175 });
  expect(suggestTarget(1000).high).toBe(400);
  expect(suggestTarget(30).low).toBe(30);
});

test("ids sort by time and are valid UUIDs", () => {
  const ids = [1, 2, 3].map((n) => timeOrderedId(1_800_000_000_000 + n));
  expect([...ids].sort()).toEqual(ids);
  for (const id of ids) {
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  }
});

test("recent meals are unique, named, and use the latest grams", () => {
  const log = (n: number, logged_on: string, meal: string | null, protein_g: number) => ({
    id: timeOrderedId(n),
    logged_on,
    meal,
    protein_g,
  });
  const logs = [
    log(1, "2026-01-01", "Eggs", 18),
    log(2, "2026-01-02", "eggs", 24),
    log(3, "2026-01-02", null, 30),
    log(4, "2026-01-02", "Shake", 33),
    log(5, "2025-12-01", "Tuna", 34),
  ];
  expect(recentMeals(logs, 5)).toEqual([
    { meal: "Shake", protein_g: 33 },
    { meal: "eggs", protein_g: 24 },
    { meal: "Tuna", protein_g: 34 },
  ]);
  expect(recentMeals(logs, 1)).toHaveLength(1);
});
