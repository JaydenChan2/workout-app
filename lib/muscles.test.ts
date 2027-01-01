import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bestView, describeTargets, targetsOf } from "./muscles";

const sql = ["20261230000000_initial_schema", "20261231200000_crew_codes_and_more_exercises"]
  .map((name) => readFileSync(`supabase/migrations/${name}.sql`, "utf8"))
  .join("\n");
const seeded = [...sql.matchAll(/^ {2}\('([a-z-]+)', '[^']+', '([a-z]+)', '[a-z-]+', '\{/gm)].map(
  ([, slug, muscle_group]) => ({ slug, muscle_group }),
);

describe("targetsOf", () => {
  it("knows every exercise in the app, not just its group", () => {
    expect(seeded).toHaveLength(62);
    for (const exercise of seeded) {
      // An unknown group means only the exercise's own entry can answer.
      const { main, also } = targetsOf([{ slug: exercise.slug, muscle_group: "none" }]);
      expect(main, exercise.slug).not.toHaveLength(0);
      expect(also.filter((muscle) => main.includes(muscle)), exercise.slug).toEqual([]);
    }
  });
  it("falls back to the muscle group for one added later", () => {
    expect(targetsOf([{ slug: "new-press", muscle_group: "chest" }]).main).toEqual(["chest"]);
    expect(targetsOf([{ slug: "new", muscle_group: "neck" }])).toEqual({ main: [], also: [] });
  });
  it("counts a muscle as main if any exercise in the workout does", () => {
    const { main, also } = targetsOf([
      { slug: "bench-press", muscle_group: "chest" },
      { slug: "triceps-pushdown", muscle_group: "triceps" },
    ]);
    expect(main).toEqual(["chest", "triceps"]);
    expect(also).toEqual(["front-delts"]);
  });
});

it("shows the side of the body with the main muscle", () => {
  const view = (slug: string) => bestView(targetsOf([{ slug, muscle_group: "" }]));
  expect(view("bench-press")).toEqual({ side: "front", half: "upper" });
  expect(view("lat-pulldown")).toEqual({ side: "back", half: "upper" });
  expect(view("leg-curl")).toEqual({ side: "back", half: "lower" });
});

it("names the muscles in words", () => {
  expect(describeTargets(targetsOf([{ slug: "pec-deck", muscle_group: "chest" }]))).toBe(
    "Main: chest. Also works: front delts.",
  );
});
