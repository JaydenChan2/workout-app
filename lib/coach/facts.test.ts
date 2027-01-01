import { expect, test } from "vitest";
import type { Catalog, Exercise, SetLog, Workout } from "@/lib/db/types";
import catalogExercises from "@/lib/logging/exercises.fixture.json";
import {
  countWorkouts,
  historyFacts,
  lastFullWeek,
  mentionsPain,
  weekFacts,
  type CoachData,
} from "./facts";
import { savedReviewSchema } from "./api";
import { SAMPLE_REVIEW } from "./sample";
import { historySchema, weekFactsSchema, weekStartSchema } from "./schema";

const exercises = catalogExercises as Exercise[];
const id = (slug: string) => exercises.find((e) => e.slug === slug)!.id;
const catalog: Catalog = {
  exercises,
  planned_exercises: [],
  splits: [{ id: 1, slug: "", name: "", description: "", min_days: 4, max_days: 5 }],
  split_days: [{ id: 1, split_id: 1, position: 1, name: "", is_optional: false }],
};
// Wednesday. Last full week starts on Monday, January 5.
const now = new Date(2026, 0, 14, 12);
const monday = new Date(2026, 0, 5);

type Session = [date: [number, number], slug: string, sets: [number, number, number | null][]];
function build(sessions: Session[], extra: Partial<CoachData> = {}): CoachData {
  const workouts: Workout[] = [];
  const sets: SetLog[] = [];
  sessions.forEach(([[month, day], slug, done], i) => {
    const at = new Date(2026, month - 1, day, 18).toISOString();
    const workout_id = `w${i}`;
    const plan = [{ exercise_id: id(slug), sets: 3, rep_min: 5, rep_max: 8, rest_seconds: 60 }];
    workouts.push({ id: workout_id, split_day_id: 1, started_at: at, finished_at: at, plan });
    done.forEach(([weight_lb, reps, rir], n) =>
      sets.push({
        id: `${workout_id}-${n}`, workout_id, exercise_id: id(slug), set_number: n + 1,
        weight_lb, reps, rir, source: "manual", note: "private note", logged_at: at,
      }),
    );
  });
  return { catalog, activeSplitId: 1, workouts, sets, protein: [], proteinTarget: null, now, ...extra };
}

test("reviews the last full week", () => {
  expect(lastFullWeek(now)).toEqual(monday);
  expect(lastFullWeek(new Date(2026, 0, 12))).toEqual(monday);
  expect(lastFullWeek(new Date(2026, 0, 11, 23))).toEqual(new Date(2025, 11, 29));
  expect(weekStartSchema.safeParse("2026-01-05").success).toBe(true);
  expect(weekStartSchema.safeParse("2026-01-06").success).toBe(false);
});

test("works out a week's numbers", () => {
  const log = (logged_on: string, protein_g: number) => ({ id: logged_on + protein_g, logged_on, meal: "x", protein_g });
  const data = build(
    [
      [[1, 1], "bench-press", [[135, 8, 2]]],
      [[1, 5], "bench-press", [[140, 8, 1], [140, 6, 0]]],
      [[1, 7], "pull-up", [[-40, 8, 4], [0, 5, null]]],
      [[1, 12], "bench-press", [[200, 8, 0]]],
    ],
    {
      protein: [log("2026-01-05", 100), log("2026-01-05", 50), log("2026-01-07", 100), log("2026-01-12", 999)],
      proteinTarget: 160,
    },
  );
  const facts = weekFacts(data, monday)!;
  expect(facts).toMatchObject({
    training_days: 2,
    needed_days: 4,
    missed_days: 2,
    // Assisted and bodyweight sets add nothing.
    volume_lb: 140 * 14,
    previous_week_volume_lb: 135 * 8,
    average_reps_left: 1.7,
    // 4 or more left isn't a hard set.
    hard_sets: [{ muscle: "chest", sets: 2 }, { muscle: "back", sets: 1 }],
    prs: [{ exercise: "Barbell Bench Press", record: "140 lb × 8, 177 lb estimated 1RM" }],
    protein: { average_g: 125, days_logged: 2, target_g: 160 },
  });
  expect(facts.lifts).toEqual([
    {
      exercise: "Barbell Bench Press", best_set: "140 lb × 8", estimated_1rm_lb: 177,
      best_1rm_in_4_weeks_before_lb: 171, sessions_ever: 2, stalled: false,
    },
    {
      exercise: "Pull-Up (or Assisted)", best_set: "Bodyweight × 5", estimated_1rm_lb: null,
      best_1rm_in_4_weeks_before_lb: null, sessions_ever: 1, stalled: false,
    },
  ]);
  expect(weekFactsSchema.parse(facts)).toEqual(facts);
});

test("no workouts means nothing to review, and a first week has no missed days", () => {
  expect(weekFacts(build([]), monday)).toBeNull();
  expect(weekFacts(build([[[1, 12], "bench-press", [[135, 8, 2]]]]), monday)).toBeNull();
  const first = weekFacts(build([[[1, 8], "bench-press", [[135, 8, null]]]]), monday)!;
  expect(first).toMatchObject({
    missed_days: null, previous_week_volume_lb: null, average_reps_left: null, protein: null, prs: [],
  });
  const unfinished = build([[[1, 8], "bench-press", [[135, 8, null]]]]);
  unfinished.workouts[0].finished_at = null;
  expect(weekFacts(unfinished, monday)).toBeNull();
  expect(countWorkouts(unfinished)).toBe(0);
});

test("history has recent sessions, newest first, and nothing private", () => {
  const data = build([
    ...([1, 3, 5, 7, 9] as const).map((d): Session => [[1, d], "bench-press", [[135, 8, 1], [135, 7, 1], [135, 7, 0]]]),
    [[1, 14], "leg-curl", [[90, 20, 3]]],
  ]);
  const history = historyFacts(data);
  expect(history.weeks[0]).toMatchObject({ weeks_ago: 0, training_days: 1 });
  expect(history.weeks[1]).toMatchObject({ weeks_ago: 1, training_days: 3, needed_days: 4 });
  const bench = history.lifts.find((lift) => lift.exercise === "Barbell Bench Press")!;
  expect(bench.stalled).toBe(true);
  expect(bench.app_suggests_next).toContain("Aim for one more rep");
  expect(bench.sessions[0]).toEqual({
    days_ago: 5, planned: "3 sets of 5–8", sets: ["135 lb × 8, 1 left", "135 lb × 7, 1 left", "135 lb × 7, 0 left"], estimated_1rm_lb: 171,
  });
  expect(history.lifts[0].sessions[0].days_ago).toBe(0);
  expect(JSON.stringify(history)).not.toContain("private note");
  expect(historySchema.parse(history)).toEqual(history);
});

test("spots pain, but not normal soreness", () => {
  for (const text of ["my shoulder hurts", "Sharp pain in my knee", "elbow is achy", "I tweaked my back"]) {
    expect(mentionsPain(text)).toBe(true);
  }
  for (const text of ["why is my bench stuck", "legs are sore", "what are my numbers", "painting"]) {
    expect(mentionsPain(text)).toBe(false);
  }
});

test("the sample review fits the real shape", () => {
  expect(savedReviewSchema.parse(SAMPLE_REVIEW)).toEqual(SAMPLE_REVIEW);
});
