import { expect, it } from "vitest";
import { cuesFor, demoLink } from "./exercise-guide";
import catalog from "./guest/catalog.json";

it("has form cues for every exercise", () => {
  for (const exercise of catalog.exercises) expect(cuesFor(exercise), exercise.slug).toHaveLength(3);
});

it("links to a search for the exercise", () => {
  expect(demoLink({ name: "Pull-Up (or Assisted)" })).toBe(
    "https://www.youtube.com/results?search_query=Pull-Up%20proper%20form",
  );
});
