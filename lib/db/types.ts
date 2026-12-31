import type { SavedReview } from "@/lib/coach/api";

export type Exercise = {
  id: number;
  slug: string;
  name: string;
  muscle_group: string;
  swap_group: string;
  aliases: string[];
  weight_step_lb: number;
};
export type Split = {
  id: number;
  slug: string;
  name: string;
  description: string;
  min_days: number;
  max_days: number;
};
export type SplitDay = {
  id: number;
  split_id: number;
  position: number;
  name: string;
  is_optional: boolean;
};
export type PlannedExercise = {
  id: number;
  split_day_id: number;
  exercise_id: number;
  position: number;
  sets: number;
  rep_min: number;
  rep_max: number;
  rest_seconds: number;
};
export type Catalog = {
  exercises: Exercise[];
  splits: Split[];
  split_days: SplitDay[];
  planned_exercises: PlannedExercise[];
};

export type Profile = {
  display_name: string;
  active_split_id: number | null;
  split_started_on: string | null;
};

/** One exercise as planned for a given workout. Saved with the workout in `workouts.plan`. */
export type PlanItem = {
  exercise_id: number;
  sets: number;
  rep_min: number;
  rep_max: number;
  rest_seconds: number;
  /** Swapped away partway through. `sets` still says what was planned. */
  ended?: boolean;
};

export type Workout = {
  id: string;
  split_day_id: number | null;
  started_at: string;
  finished_at: string | null;
  plan: PlanItem[] | null;
};
export type Checkin = {
  workout_id: string;
  sleep: number | null;
  soreness: number | null;
  session_effort: number | null;
  pain_note: string | null;
};
export type BodyweightLog = {
  /** The user's local date. */
  logged_on: string;
  weight_lb: number;
};
export type SetLog = {
  id: string;
  workout_id: string;
  exercise_id: number;
  set_number: number;
  /** Negative means assistance. */
  weight_lb: number;
  reps: number;
  /** 0 to 4, where 4 means "4 or more". Null means skipped. */
  rir: number | null;
  source: "manual" | "text" | "voice";
  note: string | null;
  logged_at: string;
};
export type ProteinLog = {
  id: string;
  /** The user's local date. */
  logged_on: string;
  meal: string | null;
  protein_g: number;
};

/** What a crew member shares: lifts only, never check-ins, bodyweight or food. */
export type CrewMember = {
  id: string;
  display_name: string;
  active_split_id: number | null;
  workouts: Workout[];
  sets: SetLog[];
};
/** The last copy loaded, so the Crew tab still opens offline. */
export type Crew = { linked: boolean; members: CrewMember[]; loadedAt: number };

export type AiReview = {
  /** Monday of the week it covers, as the user's local date. */
  week_start: string;
  review: SavedReview;
};
