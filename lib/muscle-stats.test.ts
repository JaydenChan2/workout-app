import { describe, expect, it } from "vitest";
import type { Catalog, SetLog } from "@/lib/db/types";
import { muscleStats } from "./muscle-stats";

const catalog = {
  exercises: [
    { id: 1, slug: "bench-press", muscle_group: "chest" },
    { id: 2, slug: "triceps-pushdown", muscle_group: "triceps" },
    { id: 3, slug: "pull-up", muscle_group: "back" },
  ],
} as Catalog;
// A Thursday, so the week began on Monday the 12th.
const now = new Date(2026, 0, 15, 20);
let id = 0;
const set = (exercise_id: number, month: number, day: number, weight_lb: number, reps: number) =>
  ({
    id: String(id++), workout_id: `${month}-${day}`, exercise_id, weight_lb, reps, rir: null,
    logged_at: new Date(2026, month - 1, day, 18).toISOString(),
  }) as SetLog;
const log = [
  set(1, 0, 20, 100, 10), // December
  set(1, 1, 6, 110, 10),
  set(1, 1, 13, 120, 10), set(1, 1, 13, 120, 10), set(2, 1, 13, 50, 15),
  set(1, 1, 15, 121, 10), set(3, 1, 15, -40, 8),
];
const stats = (period: Parameters<typeof muscleStats>[3]) => muscleStats(log, catalog, now, period);

describe("muscleStats", () => {
  it("counts only the period's sets", () => {
    expect(stats("workout").sets).toBe(2);
    expect(stats("week").sets).toBe(5);
    expect(stats("month").sets).toBe(6);
    expect(stats("all").sets).toBe(7);
  });
  it("adds up the weight, with nothing for assisted sets", () => {
    expect(stats("workout").volume).toBe(1210);
    expect(stats("week").volume).toBe(1200 + 1200 + 750 + 1210);
  });
  it("gives a helping muscle half a set, and shades against the most trained", () => {
    const muscles = Object.fromEntries(stats("week").muscles.map((m) => [m.muscle, m]));
    expect(muscles.chest).toMatchObject({ sets: 3, volume: 3610, level: 5 });
    // One set of its own, and half of three bench sets.
    expect(muscles.triceps).toMatchObject({ sets: 2.5, volume: 750, level: 5 });
    expect(muscles["front-delts"]).toMatchObject({ sets: 1.5, volume: 0, level: 3 });
    expect(muscles.biceps).toMatchObject({ sets: 0.5, level: 1 });
    expect(stats("week").muscles[0].muscle).toBe("chest");
  });
  it("compares strength with the last session before the period", () => {
    expect(stats("workout").growth!.percent).toBeCloseTo((121 / 120 - 1) * 100);
    expect(stats("week").growth!.percent).toBeCloseTo(10);
    expect(stats("month").growth!.percent).toBeCloseTo(21);
    expect(stats("all").growth).toEqual({ percent: expect.closeTo(21), lifts: 1 });
  });
  it("can go down", () => {
    const down = muscleStats([set(1, 1, 1, 100, 5), set(1, 1, 14, 90, 5)], catalog, now, "week");
    expect(down.growth!.percent).toBeCloseTo(-10);
  });
  it("has no growth without two sessions to compare", () => {
    const first = [set(1, 1, 15, 100, 5), set(3, 1, 13, -40, 8), set(3, 1, 15, -30, 8)];
    for (const period of ["workout", "week", "month", "all"] as const)
      expect(muscleStats(first, catalog, now, period).growth).toBeNull();
  });
  it("copes with nothing logged", () => {
    expect(muscleStats([], catalog, now, "workout")).toEqual({ sets: 0, volume: 0, growth: null, muscles: [] });
  });
});
