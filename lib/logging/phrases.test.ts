import { describe, expect, test } from "vitest";
import type { Exercise } from "@/lib/db/types";
import { draftFromAi, isUnusualWeight, toLb } from "./draft";
import catalog from "./exercises.fixture.json";
import { matchExercise } from "./match";
import { parseText } from "./parse";
import { suggestExercises } from "./read";

const exercises = catalog as Exercise[];
const slug = (id: number | null) => exercises.find((e) => e.id === id)?.slug ?? null;
const current = exercises.find((e) => e.slug === "leg-press")!.id;

/** "bench-press 135x8 135x8@2 (note)": ? is missing, @ is reps left. */
function show(text: string): string {
  const { complete, entries } = parseText(text, exercises, current);
  if (!complete) return "ASK AI";
  return entries
    .map((e) =>
      [
        slug(e.exerciseId) ?? `pick:${e.options.map(slug).join("|")}`,
        ...e.sets.map((s) => `${s.weight ?? "?"}x${s.reps ?? "?"}${s.rir === null ? "" : `@${s.rir}`}`),
        e.note && `(${e.note})`,
      ]
        .filter(Boolean)
        .join(" "),
    )
    .join(" + ");
}

const three = "135x8 135x8 135x8";

describe("read without AI", () => {
  test.each([
    // The shapes people type most
    ["bench 135x8", "bench-press 135x8"],
    ["bench 135 3x8, last set was rough", `bench-press ${three} (last set was rough)`],
    ["Bench press 3x8 @ 135", `bench-press ${three}`],
    ["barbell bench press 3x8 @ 135", `bench-press ${three}`],
    ["3 sets of 8 at 135 on bench, last one was 6", "bench-press 135x8 135x8 135x6"],
    ["bench 3x8 135lbs", `bench-press ${three}`],
    ["bench 135x8x3", `bench-press ${three}`],
    ["bench 3x8x135", `bench-press ${three}`],
    ["bench 135 for 8", "bench-press 135x8"],
    ["bench 135 for 3 sets of 8", `bench-press ${three}`],
    ["bench 135 x 8 for 3 sets", `bench-press ${three}`],
    ["bench 3 sets 135x8", `bench-press ${three}`],
    ["bench 135 8", "bench-press 135x8"],
    ["did 8 reps at 135 on bench", "bench-press 135x8"],
    ["bench 8 at 135", "bench-press 135x8"],
    // Different reps or weights per set
    ["bench 135x8,8,6", "bench-press 135x8 135x8 135x6"],
    ["bench 135 8 8 6", "bench-press 135x8 135x8 135x6"],
    ["bench 135 for 8, 8, 6", "bench-press 135x8 135x8 135x6"],
    ["bench 8, 8 and 6 at 135", "bench-press 135x8 135x8 135x6"],
    ["bench 135x8, 140x6, 145x4", "bench-press 135x8 140x6 145x4"],
    ["bench 135x8 140x6", "bench-press 135x8 140x6"],
    // Effort and notes
    ["bench 135x8 2 left", "bench-press 135x8@2"],
    ["bench 135 3x8, one left", "bench-press 135x8 135x8 135x8@1"],
    ["squat 225x5 to failure", "back-squat 225x5@0"],
    ["squat 225x5 rir 1", "back-squat 225x5@1"],
    ["rdl 185x10, 6 in the tank", "romanian-deadlift 185x10@4"],
    ["squat 225x5 felt heavy", "back-squat 225x5 (felt heavy)"],
    // Units
    ["squat 60kg x 5", "back-squat 132.3x5"],
    ["squat 100 kilos 3x5", "back-squat 220.5x5 220.5x5 220.5x5"],
    ["db curl 22.5x12", "db-curl 22.5x12"],
    ["dumbbell curl 22.5x12", "db-curl 22.5x12"],
    // Bodyweight and assisted
    ["pull ups bw x 8", "pull-up 0x8"],
    ["pullups 3x8 with 40 assist", "pull-up -40x8 -40x8 -40x8"],
    ["assisted pullups 40 3x8", "pull-up -40x8 -40x8 -40x8"],
    ["pull-ups 40 pounds of help 8 reps", "pull-up -40x8"],
    ["pull up -40x8", "pull-up -40x8"],
    ["pull ups +25 x 5", "pull-up 25x5"],
    // Finding the exercise
    ["benhc 135x8", "bench-press 135x8"],
    ["lat puldown 120 3x10", "lat-pulldown 120x10 120x10 120x10"],
    ["one-arm dumbbell row 60x10", "one-arm-db-row 60x10"],
    ["t-bar row 90x8", "chest-supported-row 90x8"],
    ["RDLs 185x10", "romanian-deadlift 185x10"],
    ["incline curls 25x12", "incline-db-curl 25x12"],
    ["calf 90x15", "calf-raise 90x15"],
    ["db bench 60x8", "db-bench-press 60x8"],
    ["machine press 100x10", "pick:machine-chest-press|machine-shoulder-press|smith-incline-press|smith-shoulder-press 100x10"],
    ["row 100x10", "pick:chest-supported-row|seated-cable-row|one-arm-db-row|machine-row|cable-upright-row 100x10"],
    ["270 3x12", "leg-press 270x12 270x12 270x12"],
    ["bench 135x8 and lat pulldown 120x10", "bench-press 135x8 + lat-pulldown 120x10"],
    ["squat 225x5, leg curl 90x12", "back-squat 225x5 + leg-curl 90x12"],
    // Missing values stay missing
    ["bench 3x8", "bench-press ?x8 ?x8 ?x8"],
    ["lat raises 15 reps", "db-lateral-raise ?x15"],
    ["bench 135", "bench-press 135x?"],
  ])("%s", (text, expected) => expect(show(text)).toBe(expected));
});

describe("left to AI instead of guessing", () => {
  test.each([
    "bench one thirty five for eight",
    "same as last time but one less rep",
    "incline bench 60x8",
    "bench 135 8-10",
    "bench 135 3 8",
    "bench 10x10x10",
    "warmed up then bench 135x8",
    "bench 135x8 squat 225x5 calves",
    "bench with 40 assist 3x8",
    "bench -40x8",
    "bench 135x800",
    "zercher carry 100x20",
    "bench",
    "hello",
    "",
  ])("%s", (text) => expect(show(text)).toBe("ASK AI"));
});

test("matches exact names first and never picks between ties", () => {
  const find = (text: string) => matchExercise(text, exercises).map(slug);
  expect(find("Leg Curl")).toEqual(["leg-curl"]);
  expect(find("lateral raise")).toEqual(["db-lateral-raise"]);
  expect(find("lateral")).toEqual([
    "db-lateral-raise", "cable-lateral-raise", "machine-lateral-raise", "seated-db-lateral-raise",
  ]);
  expect(find("xyz")).toEqual([]);
});

test("flags weights far from last time", () => {
  expect(isUnusualWeight(175, 135, 5)).toBe(false);
  expect(isUnusualWeight(180, 135, 5)).toBe(true);
  expect(isUnusualWeight(90, 135, 5)).toBe(true);
  expect(isUnusualWeight(-40, -45, 5)).toBe(false);
  expect(isUnusualWeight(40, -40, 5)).toBe(true);
  expect(toLb(60, "kg")).toBe(132.3);
  expect(toLb(135, null)).toBe(135);
});

test("a weight counted in plates is left for the user", () => {
  const read = (transcript: string, weight: number) =>
    draftFromAi(
      {
        transcript,
        entries: [
          { exercise: "Leg Press", sets: [{ weight, unit: null, reps: 10, rir: null, change: null, same_reps: false }], note: null },
        ],
      },
      exercises,
    )[0].sets[0].weight;
  expect(read("three plates on leg press for ten", 3)).toBe(null);
  expect(read("leg press 270, three plates a side, for ten", 270)).toBe(270);
  expect(read("lateral raise with 5s for ten", 5)).toBe(5);
});

test("a spoken exercise that isn't in today's workout is suggested, never picked", () => {
  const entry = { exerciseId: null, options: [], sets: [], note: null };
  const suggest = (transcript: string) =>
    suggestExercises([entry], transcript, exercises, current).map((e) => [e.exerciseId, e.options.map(slug)])[0];
  expect(suggest("squat 225 for 5")).toEqual([null, ["back-squat"]]);
  expect(suggest("up five, got eight")).toEqual([null, ["leg-press"]]);
  const known = { ...entry, exerciseId: 1 };
  expect(suggestExercises([known], "squat 225x5", exercises, current)).toEqual([known]);
});

test("sets described from the last one are worked out here", () => {
  const read = (name: string, set: object, last?: { weight: number; reps: number }) => {
    const exercise = exercises.find((e) => e.name === name)!;
    const blank = { weight: null, unit: null, reps: null, rir: null, change: null, same_reps: false };
    const parsed = { transcript: "", entries: [{ exercise: name, sets: [{ ...blank, ...set }], note: null }] };
    const [{ sets }] = draftFromAi(parsed, exercises, new Map(last ? [[exercise.id, last]] : []));
    return [sets[0].weight, sets[0].reps];
  };
  const bench = "Barbell Bench Press";
  const last = { weight: 135, reps: 8 };
  expect(read(bench, { change: 0, same_reps: true }, last)).toEqual([135, 8]);
  expect(read(bench, { change: 5, reps: 6 }, last)).toEqual([140, 6]);
  expect(read(bench, { change: -10 }, last)).toEqual([125, null]);
  expect(read(bench, { change: 5, unit: "kg", reps: 6 }, last)).toEqual([146, 6]);
  expect(read(bench, { weight: 150, change: 5, reps: 6 }, last)).toEqual([150, 6]);
  expect(read(bench, { change: -200, reps: 6 }, last)).toEqual([null, 6]);
  // Nothing logged for this exercise today, so there's nothing to go by.
  expect(read(bench, { change: 0, same_reps: true })).toEqual([null, null]);
  const pullUp = "Pull-Up (or Assisted)";
  expect(read(pullUp, { change: 0, same_reps: true }, { weight: -40, reps: 8 })).toEqual([-40, 8]);
  expect(read(pullUp, { change: 5, reps: 8 }, { weight: -40, reps: 8 })).toEqual([null, 8]);
  expect(read(pullUp, { change: 5, reps: 8 }, { weight: 0, reps: 8 })).toEqual([5, 8]);
});
