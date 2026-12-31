import { expect, test } from "vitest";
import type { Catalog } from "@/lib/db/types";
import { MAX_STREAK, sharedStreak, weekFor, type Person } from "./crew";

const split = (id: number, min_days: number) => ({
  id, slug: "", name: "", description: "", min_days, max_days: 7,
});
const day = (id: number, split_id: number) => ({ id, split_id, position: 1, name: "", is_optional: false });
// Split 1 needs 4 days, split 2 needs 2. Day ids match split ids.
const catalog: Catalog = {
  exercises: [], planned_exercises: [], splits: [split(1, 4), split(2, 2)], split_days: [day(1, 1), day(2, 2)],
};
// Wednesday, January 14. That week's Monday is the 12th.
const now = new Date(2026, 0, 14, 12);

/** Days are counted from Monday of the current week: 0 is Monday, -7 is last Monday. */
function person(splitId: number, days: number[], active = splitId): Person {
  const workouts = days.map((d, i) => {
    const at = new Date(2026, 0, 12 + d, 18).toISOString();
    return { id: `${splitId}:${d}:${i}`, split_day_id: splitId, started_at: at, finished_at: at };
  });
  return { active_split_id: active, workouts, trained: new Set(workouts.map((w) => w.id)) };
}
const week = (n: number, count: number) => Array.from({ length: count }, (_, i) => n * 7 + i);
const join = (a: Person, b: Person, active: number): Person => ({
  active_split_id: active,
  workouts: [...a.workouts, ...b.workouts],
  trained: new Set([...a.trained, ...b.trained]),
});

test("each person is held to their own split", () => {
  const four = person(1, [...week(-1, 4), ...week(-2, 4)]);
  expect(sharedStreak([four, person(2, [...week(-1, 2), ...week(-2, 2)])], catalog, now)).toBe(2);
  expect(sharedStreak([four, person(2, [...week(-1, 2), ...week(-2, 1)])], catalog, now)).toBe(1);
  expect(sharedStreak([four, person(2, week(-2, 2))], catalog, now)).toBe(0);
});

test("the current week can add to a streak but not break it", () => {
  const friend = person(2, [...week(0, 2), ...week(-1, 2)]);
  expect(sharedStreak([person(2, week(-1, 2)), friend], catalog, now)).toBe(1);
  expect(sharedStreak([person(2, [...week(0, 2), ...week(-1, 2)]), friend], catalog, now)).toBe(2);
});

test("two workouts in one day are one training day", () => {
  expect(weekFor(person(2, [0, 0]), catalog, now)).toEqual({ days: 1, needed: 2 });
});

test("unfinished and empty workouts don't count", () => {
  const me = person(2, [0, 1]);
  me.workouts[0].finished_at = null;
  me.trained.delete(me.workouts[1].id);
  expect(weekFor(me, catalog, now).days).toBe(0);
});

test("switching split later doesn't rewrite old weeks", () => {
  const busyThenFour = person(2, week(-1, 2), 1);
  expect(weekFor(busyThenFour, catalog, new Date(2026, 0, 7)).needed).toBe(2);
  expect(weekFor(busyThenFour, catalog, now).needed).toBe(4);
  const mixed = join(person(1, [0]), person(2, [1]), 1);
  expect(weekFor(mixed, catalog, now)).toEqual({ days: 2, needed: 2 });
});

test("weeks run Monday to Sunday", () => {
  expect(weekFor(person(2, [-1, 0, 6, 7]), catalog, now).days).toBe(2);
});

test("works across clock changes and stops at a year", () => {
  const long = person(2, Array.from({ length: 60 }, (_, w) => week(-w - 1, 2)).flat());
  expect(sharedStreak([long, long], catalog, now)).toBe(MAX_STREAK);
});

test("nobody has a streak alone", () => {
  expect(sharedStreak([person(2, week(-1, 2))], catalog, now)).toBe(0);
});
