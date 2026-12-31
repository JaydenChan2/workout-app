import type { ParsedLog } from "@/lib/ai/schema";
import type { Exercise } from "@/lib/db/types";
import { canBeAssisted, MAX_REPS, MAX_WEIGHT, MIN_WEIGHT } from "@/lib/workout/format";

/** What we understood, always shown to the user before anything is saved. Weights are in lb. */
export type DraftSet = { weight: number | null; reps: number | null; rir: number | null };
export type DraftEntry = {
  /** Null means the user has to pick. */
  exerciseId: number | null;
  /** The likely ones, when more than one fits. */
  options: number[];
  sets: DraftSet[];
  note: string | null;
};

const LB_PER_KG = 2.20462;

/** No unit means lb. */
export const toLb = (weight: number, unit: "lb" | "kg" | null) =>
  Math.round((unit === "kg" ? weight * LB_PER_KG : weight) * 10) / 10;

export function draftFromAi(parsed: ParsedLog, exercises: Exercise[]): DraftEntry[] {
  // "Three plates" must be asked about, never saved as 3 lb.
  const plates = /\bplates?\b/i.test(parsed.transcript);
  return parsed.entries.map((entry) => {
    const exercise = exercises.find((e) => e.name === entry.exercise);
    const min = exercise && !canBeAssisted(exercise) ? 0 : MIN_WEIGHT;
    return {
      exerciseId: exercise?.id ?? null,
      options: [],
      sets: entry.sets.map(({ weight, unit, reps, rir }) => {
        const lb = weight === null || (plates && Math.abs(weight) < 10) ? null : toLb(weight, unit);
        return {
          weight: lb !== null && lb >= min && lb <= MAX_WEIGHT ? lb : null,
          reps: reps !== null && reps <= MAX_REPS ? reps : null,
          rir,
        };
      }),
      note: entry.note?.trim() || null,
    };
  });
}

/** Far from last time? Percentages mean nothing at zero or below, so those compare by steps. */
export function isUnusualWeight(weight: number, last: number, step: number): boolean {
  if (weight <= 0 || last <= 0) return Math.abs(weight - last) > step * 3;
  return Math.abs(weight - last) / last > 0.3;
}
