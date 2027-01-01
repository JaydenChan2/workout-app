import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import catalog from "./catalog.json";

const read = (name: string) => readFileSync(`supabase/migrations/${name}.sql`, "utf8");
const sql = read("20261230000000_initial_schema");
const added = read("20261231200000_crew_codes_and_more_exercises");

it("has the same exercises as the database", () => {
  const seeded = [...(sql + added).matchAll(/^ {2}\('([a-z-]+)', '([^']+)', '([a-z]+)', '([a-z-]+)', '\{.*\}', ([\d.]+)\)/gm)];
  expect(seeded).toHaveLength(62);
  expect(
    catalog.exercises
      .map((e) => [e.slug, e.name, e.muscle_group, e.swap_group, String(e.weight_step_lb)].join())
      .sort(),
  ).toEqual(seeded.map((row) => row.slice(1).join()).sort());
});

it("has the same workouts as the database", () => {
  const seeded = [
    ...sql.matchAll(/^ {2}\('([a-z0-9-]+)', (\d+), (\d+), '([a-z-]+)', (\d+), (\d+), (\d+), (\d+)\)/gm),
  ].map((row) => row.slice(1).join());
  expect(seeded).toHaveLength(172);
  const planned = catalog.planned_exercises.map((p) => {
    const day = catalog.split_days.find((d) => d.id === p.split_day_id)!;
    const split = catalog.splits.find((s) => s.id === day.split_id)!;
    const exercise = catalog.exercises.find((e) => e.id === p.exercise_id)!;
    return [split.slug, day.position, p.position, exercise.slug, p.sets, p.rep_min, p.rep_max, p.rest_seconds].join();
  });
  expect(planned.sort()).toEqual(seeded.sort());
});
