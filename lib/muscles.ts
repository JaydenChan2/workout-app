import type { Exercise } from "@/lib/db/types";

export const MUSCLES = {
  chest: "chest",
  "front-delts": "front delts",
  "side-delts": "side delts",
  "rear-delts": "rear delts",
  biceps: "biceps",
  triceps: "triceps",
  forearms: "forearms",
  abs: "abs",
  obliques: "obliques",
  traps: "traps",
  "upper-back": "upper back",
  lats: "lats",
  "lower-back": "lower back",
  glutes: "glutes",
  quads: "quads",
  "inner-thighs": "inner thighs",
  hamstrings: "hamstrings",
  calves: "calves",
} as const;
export type Muscle = keyof typeof MUSCLES;
export type Targets = { main: Muscle[]; also: Muscle[] };

const t = (main: Muscle[], also: Muscle[] = []): Targets => ({ main, also });
const PRESS = t(["chest"], ["front-delts", "triceps"]);
const FLY = t(["chest"], ["front-delts"]);
const ROW = t(["upper-back", "lats"], ["rear-delts", "traps", "biceps", "forearms"]);
const PULL = t(["lats"], ["upper-back", "biceps", "forearms"]);
const OVERHEAD = t(["front-delts"], ["side-delts", "triceps"]);
const LATERAL = t(["side-delts"], ["traps"]);
const REAR = t(["rear-delts"], ["upper-back", "traps"]);
const CURL = t(["biceps"], ["forearms"]);
const TRICEPS = t(["triceps"]);
const SQUAT = t(["quads"], ["glutes", "inner-thighs"]);
const HINGE = t(["hamstrings"], ["glutes", "lower-back"]);
const GLUTE = t(["glutes"], ["hamstrings"]);

const BY_EXERCISE: Record<string, Targets> = {
  "bench-press": PRESS,
  "incline-db-press": PRESS,
  "machine-chest-press": PRESS,
  "pec-deck": FLY,
  "cable-fly": FLY,
  "chest-supported-row": ROW,
  "seated-cable-row": ROW,
  "one-arm-db-row": ROW,
  "lat-pulldown": PULL,
  "pull-up": PULL,
  "db-shoulder-press": OVERHEAD,
  "machine-shoulder-press": OVERHEAD,
  "db-lateral-raise": LATERAL,
  "cable-lateral-raise": LATERAL,
  "reverse-pec-deck": REAR,
  "face-pull": REAR,
  "db-curl": CURL,
  "incline-db-curl": CURL,
  "cable-curl": CURL,
  "triceps-pushdown": TRICEPS,
  "overhead-triceps-extension": TRICEPS,
  "back-squat": t(["quads"], ["glutes", "inner-thighs", "lower-back"]),
  "hack-squat": SQUAT,
  "leg-press": SQUAT,
  "leg-extension": t(["quads"]),
  "romanian-deadlift": HINGE,
  "db-romanian-deadlift": HINGE,
  "leg-curl": t(["hamstrings"], ["calves"]),
  "hip-thrust": GLUTE,
  "glute-bridge-machine": GLUTE,
  "calf-raise": t(["calves"]),
  "cable-crunch": t(["abs"], ["obliques"]),
  "hanging-knee-raise": t(["abs"], ["obliques"]),
  "db-bench-press": PRESS,
  "smith-incline-press": PRESS,
  "machine-row": ROW,
  "close-grip-pulldown": PULL,
  "straight-arm-pulldown": t(["lats"], ["triceps"]),
  "smith-shoulder-press": OVERHEAD,
  "arnold-press": OVERHEAD,
  "machine-lateral-raise": LATERAL,
  "seated-db-lateral-raise": LATERAL,
  "cable-upright-row": t(["side-delts"], ["traps", "front-delts", "biceps"]),
  "db-reverse-fly": REAR,
  "cable-rear-delt-fly": REAR,
  "hammer-curl": CURL,
  "preacher-curl": CURL,
  "triceps-dip-machine": t(["triceps"], ["chest", "front-delts"]),
  "db-skull-crusher": TRICEPS,
  "one-arm-pushdown": TRICEPS,
  "smith-squat": SQUAT,
  "bulgarian-split-squat": SQUAT,
  "goblet-squat": SQUAT,
  "back-extension": t(["hamstrings", "glutes"], ["lower-back"]),
  "cable-pull-through": t(["hamstrings", "glutes"], ["lower-back"]),
  "cable-kickback": GLUTE,
  "seated-calf-raise": t(["calves"]),
  "leg-press-calf-raise": t(["calves"]),
  "smith-calf-raise": t(["calves"]),
  "ab-crunch-machine": t(["abs"], ["obliques"]),
  "decline-crunch": t(["abs"], ["obliques"]),
  "cable-woodchop": t(["obliques", "abs"]),
};

/** For an exercise added in Supabase that isn't listed above. */
const BY_GROUP: Record<string, Muscle[]> = {
  chest: ["chest"],
  back: ["upper-back", "lats"],
  shoulders: ["front-delts", "side-delts"],
  biceps: ["biceps"],
  triceps: ["triceps"],
  quads: ["quads"],
  hamstrings: ["hamstrings"],
  glutes: ["glutes"],
  calves: ["calves"],
  abs: ["abs"],
};

type Named = Pick<Exercise, "slug" | "muscle_group">;

/** What these exercises work. A main muscle of any one of them counts as main for the group. */
export function targetsOf(exercises: readonly Named[]): Targets {
  const each = exercises.map((e) => BY_EXERCISE[e.slug] ?? t(BY_GROUP[e.muscle_group] ?? []));
  const main = new Set(each.flatMap((targets) => targets.main));
  const also = new Set(each.flatMap((targets) => targets.also).filter((muscle) => !main.has(muscle)));
  return { main: [...main], also: [...also] };
}

const FRONT = new Set<Muscle>([
  "chest", "front-delts", "side-delts", "biceps", "abs", "obliques", "quads", "inner-thighs",
]);
const LEGS = new Set<Muscle>(["quads", "inner-thighs", "hamstrings", "glutes", "calves"]);

/** The side and half of the body that shows the main muscle best, for small pictures. */
export function bestView({ main }: Targets): { side: "front" | "back"; half: "upper" | "lower" } {
  const first = main[0];
  return {
    side: !first || FRONT.has(first) ? "front" : "back",
    half: first && LEGS.has(first) ? "lower" : "upper",
  };
}

export const listMuscles = (muscles: readonly Muscle[]) => muscles.map((m) => MUSCLES[m]).join(", ");

export function describeTargets({ main, also }: Targets): string {
  return [main.length && `Main: ${listMuscles(main)}.`, also.length && `Also works: ${listMuscles(also)}.`]
    .filter(Boolean)
    .join(" ");
}
