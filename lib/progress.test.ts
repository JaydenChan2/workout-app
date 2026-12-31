import { describe, expect, test } from "vitest";
import type { Catalog, Checkin, SetLog, Workout } from "@/lib/db/types";
import * as p from "./progress";

/** One set per call, on a given day of January 2026. */
const set = (exercise_id: number, day: number, weight_lb: number, reps: number, rir: number | null = null) =>
  ({
    id: `${exercise_id}-${day}-${weight_lb}-${reps}`, workout_id: `w${day}`, exercise_id, weight_lb, reps, rir,
    logged_at: new Date(2026, 0, day, 18).toISOString(),
  }) as SetLog;

test("Epley only for loaded sets of 12 reps or fewer", () => {
  expect(p.estimateOneRepMax({ weight_lb: 150, reps: 10 })).toBeCloseTo(200);
  expect(p.estimateOneRepMax({ weight_lb: 150, reps: 13 })).toBeNull();
  expect(p.estimateOneRepMax({ weight_lb: 0, reps: 5 })).toBeNull();
  expect(p.estimateOneRepMax({ weight_lb: -40, reps: 5 })).toBeNull();
});

test("groups sets into sessions and picks the right chart", () => {
  const [bench, raise] = p.buildLifts([
    set(1, 8, 140, 5), set(1, 1, 135, 8), set(1, 1, 145, 3), set(2, 1, 20, 15), set(2, 8, 20, 18), set(2, 9, 20, 12),
  ]);
  expect(bench.usesOneRepMax).toBe(true);
  expect(bench.sessions.map((s) => s.date)).toEqual(["2026-01-01", "2026-01-08"]);
  expect(bench.sessions[0]).toMatchObject({ bestWeight: 145, bestReps: 3 });
  expect(bench.sessions[0].oneRepMax).toBeCloseTo(171);
  expect(raise.usesOneRepMax).toBe(false);
});

test("switching to high reps switches the chart, even with older low rep sessions", () => {
  const days = [[1, 8], [2, 8], [3, 8], [4, 15], [5, 15]];
  const [lift] = p.buildLifts(days.map(([day, reps]) => set(1, day, 50, reps)));
  expect(lift.usesOneRepMax).toBe(false);
});

test("records skip the first session and repeats", () => {
  const lifts = p.buildLifts([
    set(1, 1, 135, 5), set(1, 2, 135, 5), set(1, 3, 135, 7), set(1, 4, 140, 1), set(2, 1, -40, 5), set(2, 5, -35, 5),
  ]);
  const records = p.findRecords(lifts);
  expect(records.map((r) => [r.exerciseId, r.date.slice(-2), r.weight, r.oneRepMax !== null])).toEqual([
    [2, "05", -35, false],
    [1, "04", 140, false],
    [1, "03", null, true],
  ]);
});

test("hard sets run Monday to Sunday and leave out easy ones", () => {
  const catalog = {
    exercises: [{ id: 1, muscle_group: "chest" }, { id: 2, muscle_group: "back" }],
  } as Catalog;
  // Thursday 15 January 2026. That week starts on Monday the 12th.
  const now = new Date(2026, 0, 15, 12);
  const sets = [
    set(1, 12, 100, 8, 1), set(1, 14, 100, 8), set(1, 14, 100, 9, 4), set(1, 11, 100, 8, 2), set(2, 5, 90, 8, 3), set(2, 4, 90, 8, 3),
  ];
  expect(p.hardSetsByMuscle(sets, catalog, now)).toEqual([
    { muscle: "chest", thisWeek: 2, lastWeek: 1 },
    { muscle: "back", thisWeek: 0, lastWeek: 1 },
  ]);
  expect(p.weekStart(new Date(2026, 0, 18, 23)).getDate()).toBe(12);
});

test("bodyweight average covers 7 days, not 7 weigh-ins", () => {
  const trend = p.bodyweightTrend([
    { logged_on: "2026-01-08", weight_lb: 182 },
    { logged_on: "2026-01-01", weight_lb: 170 },
    { logged_on: "2026-01-02", weight_lb: 180 },
  ]);
  expect(trend.map((t) => t.average)).toEqual([170, 175, 181]);
});

describe("lighter week", () => {
  const now = new Date(2026, 0, 14);
  const days = [1, 4, 8, 12];
  const workouts = days.map((d) => ({
    id: `w${d}`, finished_at: new Date(2026, 0, d, 19).toISOString(),
  })) as Workout[];
  const checkins = (effort: number | null) =>
    days.map((d) => ({ workout_id: `w${d}`, session_effort: effort })) as Checkin[];
  const flat = (id: number) => days.map((d) => set(id, d, 100, 8));
  const rising = (id: number) => days.map((d) => set(id, d, 100 + d, 8));
  const run = (sets: SetLog[], effort: number | null) =>
    p.suggestLighterWeek({ lifts: p.buildLifts(sets), workouts, checkins: checkins(effort), now });

  test("needs two stalled lifts and hard sessions", () => {
    expect(run([...flat(1), ...flat(2), ...rising(3)], 8)).toEqual([1, 2]);
    expect(run([...flat(1), ...rising(2)], 9)).toBeNull();
    expect(run([...flat(1), ...flat(2)], 7)).toBeNull();
    expect(run([...flat(1), ...flat(2)], null)).toBeNull();
  });
  test("three sessions alone can't be a stall", () => {
    expect(p.isStalled(p.buildLifts(flat(1).slice(1))[0])).toBe(false);
    expect(p.isStalled(p.buildLifts([...flat(1).slice(0, 3), set(1, 12, 100, 9)])[0])).toBe(false);
  });
});
