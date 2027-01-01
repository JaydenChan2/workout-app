import type { Exercise } from "@/lib/db/types";

export const MIN_WEIGHT = -300;
export const MAX_WEIGHT = 2000;
export const MAX_REPS = 200;

const BODYWEIGHT = new Set(["pull-up", "hanging-knee-raise", "back-extension", "decline-crunch"]);
const BARBELL = new Set(["bench-press", "back-squat", "romanian-deadlift", "hip-thrust"]);
const BAR_LB = 45;

/** The empty bar, for lifts that can't start any lighter. Null for everything else. */
export const barWeight = (exercise: Exercise) => (BARBELL.has(exercise.slug) ? BAR_LB : null);

/** Zero is a real weight for these: it means bodyweight only. */
export const isBodyweight = (exercise: Exercise) => BODYWEIGHT.has(exercise.slug);
export const canBeAssisted = (exercise: Exercise) => exercise.slug === "pull-up";

export function formatWeight(weight: number, exercise: Exercise): string {
  if (weight < 0) return `${-weight} lb assist`;
  if (isBodyweight(exercise)) return weight === 0 ? "Bodyweight" : `+${weight} lb`;
  return `${weight} lb`;
}

export const formatRir = (rir: number | null) =>
  rir === null ? "" : rir === 4 ? "4+ left" : `${rir} left`;

export const formatReps = (min: number, max: number) => (min === max ? `${min}` : `${min}–${max}`);

/** Accepts "42.5" and "42,5". Null for anything that isn't a plain positive number. */
export function parseNumber(text: string): number | null {
  const clean = text.trim().replace(",", ".");
  return /^(\d+\.?\d*|\.\d+)$/.test(clean) ? Math.round(Number(clean) * 10) / 10 : null;
}

export function clampWeight(weight: number, exercise: Exercise): number {
  const min = canBeAssisted(exercise) ? MIN_WEIGHT : 0;
  return Math.round(Math.min(MAX_WEIGHT, Math.max(min, weight)) * 10) / 10;
}

export const clampReps = (reps: number) => Math.min(MAX_REPS, Math.max(0, Math.round(reps)));

/** The phone's own calendar date, not UTC. */
export function localDate(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
