import { describe, expect, test } from "vitest";
import type { Catalog, Exercise, PlanItem, SplitDay, Workout } from "@/lib/db/types";
import { clampWeight, formatWeight, localDate, parseNumber } from "./format";
import guestCatalog from "@/lib/guest/catalog.json";
import * as p from "./plan";
import { formatClock, secondsLeft } from "./timer";

const day = (id: number, is_optional = false): SplitDay => ({
  id, split_id: 1, position: id, name: `Day ${id}`, is_optional,
});
const days = [day(1), day(2), day(3), day(4), day(5, true)];
const exercise = (id: number, slug: string, swap_group = "g"): Exercise => ({
  id, slug, name: slug, muscle_group: "m", swap_group, aliases: [], weight_step_lb: 5,
});
const item = (exercise_id: number, sets = 3): PlanItem => ({
  exercise_id, sets, rep_min: 5, rep_max: 8, rest_seconds: 180,
});
const workout = (id: string, split_day_id: number, finished_at: string | null): Workout => ({
  id, split_day_id, finished_at, started_at: "2026-01-01T00:00:00Z", plan: null,
});

describe("next day", () => {
  test("starts at the first day, moves on, and wraps", () => {
    expect(p.nextDay(days, null)?.id).toBe(1);
    expect(p.nextDay(days, 2)?.id).toBe(3);
    expect(p.nextDay(days, 4)?.id).toBe(5);
    expect(p.nextDay(days, 5)?.id).toBe(1);
  });
  test("skips only optional days", () => {
    expect(p.nextDay(days, 4, [5])?.id).toBe(1);
    expect(p.nextDay(days, 1, [2])?.id).toBe(2);
    expect(p.nextDay([], null)).toBeNull();
  });
  test("ignores unfinished workouts and other splits", () => {
    const list = [
      workout("a", 1, "2026-01-01T10:00:00Z"),
      workout("b", 2, "2026-01-02T10:00:00+00:00"),
      workout("c", 3, null),
      workout("d", 99, "2026-01-05T10:00:00Z"),
    ];
    expect(p.lastFinished(list, days)?.id).toBe("b");
  });
});

test("suggests a lighter day only for bad sleep and high soreness", () => {
  expect(p.shouldGoLighter(2, 4)).toBe(true);
  expect(p.shouldGoLighter(3, 5)).toBe(false);
  expect(p.shouldGoLighter(1, 3)).toBe(false);
  expect(p.shouldGoLighter(null, 5)).toBe(false);
});

test("builds the plan in order, optionally one set lighter but never zero", () => {
  const planned = [
    { id: 1, split_day_id: 1, position: 2, ...item(11, 1) },
    { id: 2, split_day_id: 1, position: 1, ...item(10, 3) },
    { id: 3, split_day_id: 2, position: 1, ...item(12, 3) },
  ];
  const catalog = { planned_exercises: planned } as unknown as Catalog;
  expect(p.buildPlan(catalog, 1)).toEqual([item(10, 3), item(11, 1)]);
  expect(p.buildPlan(catalog, 1, true).map((i) => i.sets)).toEqual([2, 1]);
});

describe("swaps", () => {
  test("offers the same group, minus what's already in the workout", () => {
    const catalog = {
      exercises: [exercise(1, "a"), exercise(2, "b"), exercise(3, "c"), exercise(4, "d", "other")],
    } as Catalog;
    expect(p.swapOptions(catalog, [item(1), item(2)], 1).map((e) => e.id)).toEqual([3]);
  });
  test("has at least 3 options for every exercise on every day", () => {
    for (const day of guestCatalog.split_days) {
      const plan = p.buildPlan(guestCatalog, day.id);
      for (const { exercise_id } of plan) {
        const options = p.swapOptions(guestCatalog, plan, exercise_id);
        const name = guestCatalog.exercises.find((e) => e.id === exercise_id)!.name;
        expect(options.length, `${day.name}: ${name}`).toBeGreaterThanOrEqual(3);
        expect(options.length).toBeLessThanOrEqual(4);
      }
    }
  });
  test("puts the same movement before others for that muscle", () => {
    const id = (slug: string) => guestCatalog.exercises.find((e) => e.slug === slug)!.id;
    const options = p.swapOptions(guestCatalog, [item(id("leg-extension"))], id("leg-extension"));
    expect(options.every((e) => e.swap_group === "squat")).toBe(true);
    const curls = p.swapOptions(guestCatalog, [item(id("leg-curl"))], id("leg-curl"));
    expect(curls[0].slug).toBe("romanian-deadlift");
  });
  test("replaces an untouched exercise", () => {
    expect(p.swapInPlan([item(1), item(2)], 0, 3, 0)).toEqual([item(3), item(2)]);
  });
  test("keeps the original's planned sets when it was stopped early", () => {
    expect(p.swapInPlan([item(1), item(2)], 0, 3, 1)).toEqual([
      { ...item(1), ended: true }, item(3, 2), item(2),
    ]);
  });
});

describe("how much of a workout got done", () => {
  const sets = (...ids: number[]) => ids.map((exercise_id) => ({ exercise_id }));
  test("extra sets don't cover for another exercise", () => {
    expect(p.completion([item(1, 2), item(2, 3)], sets(1, 1, 1, 1, 2))).toEqual({ done: 3, total: 5, unfinished: 1 });
  });
  test("a swap partway isn't a miss", () => {
    const plan = p.swapInPlan([item(1)], 0, 2, 1);
    expect(p.completion(plan, sets(1, 2, 2))).toEqual({ done: 3, total: 3, unfinished: 0 });
  });
  test("copes without a saved plan", () => {
    expect(p.completion(null, sets(1))).toEqual({ done: 0, total: 0, unfinished: 0 });
  });
});

test("8 week nudge, except for Busy Week", () => {
  const base = { today: "2026-03-01", fromSlug: "ppl", toSlug: "arnold" };
  expect(p.shouldNudgeToStay({ ...base, startedOn: "2026-02-01" })).toBe(true);
  expect(p.shouldNudgeToStay({ ...base, startedOn: "2026-01-04" })).toBe(false);
  expect(p.shouldNudgeToStay({ ...base, startedOn: null })).toBe(false);
  expect(p.shouldNudgeToStay({ ...base, startedOn: "2026-02-01", toSlug: "busy-week" })).toBe(false);
  expect(p.shouldNudgeToStay({ ...base, startedOn: "2026-02-01", fromSlug: "busy-week" })).toBe(false);
});

test("weights read naturally and stay in range", () => {
  const pullUp = exercise(1, "pull-up");
  const bench = exercise(2, "bench-press");
  expect(formatWeight(-40, pullUp)).toBe("40 lb assist");
  expect(formatWeight(0, pullUp)).toBe("Bodyweight");
  expect(formatWeight(25, pullUp)).toBe("+25 lb");
  expect(formatWeight(135, bench)).toBe("135 lb");
  expect(clampWeight(-5, bench)).toBe(0);
  expect(clampWeight(-5, pullUp)).toBe(-5);
  expect(parseNumber("42,5")).toBe(42.5);
  expect(parseNumber("")).toBeNull();
  expect(parseNumber("1e3")).toBeNull();
});

test("uses the phone's date and the timer's end time", () => {
  expect(localDate(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  expect(secondsLeft(10_000, 500)).toBe(10);
  expect(secondsLeft(10_000, 3_600_000)).toBe(0);
  expect(formatClock(125)).toBe("2:05");
});
