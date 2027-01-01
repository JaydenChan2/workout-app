import type { Catalog, Exercise, PlanItem, SetLog, SplitDay, Workout } from "@/lib/db/types";
import { targetsOf } from "@/lib/muscles";

export function daysOf(catalog: Catalog, splitId: number | null): SplitDay[] {
  return catalog.split_days
    .filter((day) => day.split_id === splitId)
    .sort((a, b) => a.position - b.position);
}

/** The most recently finished workout that belongs to one of these days. */
export function lastFinished(workouts: Workout[], days: SplitDay[]): Workout | null {
  const ids = new Set(days.map((day) => day.id));
  return workouts.reduce<Workout | null>((latest, workout) => {
    if (!workout.finished_at || workout.split_day_id === null) return latest;
    if (!ids.has(workout.split_day_id)) return latest;
    const newer =
      !latest?.finished_at || Date.parse(workout.finished_at) > Date.parse(latest.finished_at);
    return newer ? workout : latest;
  }, null);
}

/** The day after the last finished one, wrapping around and passing over skipped optional days. */
export function nextDay(
  days: SplitDay[],
  lastDayId: number | null,
  skippedDayIds: number[] = [],
): SplitDay | null {
  const start = days.findIndex((day) => day.id === lastDayId) + 1;
  for (let i = 0; i < days.length; i++) {
    const day = days[(start + i) % days.length];
    if (!(day.is_optional && skippedDayIds.includes(day.id))) return day;
  }
  return null;
}

export function shouldGoLighter(sleep: number | null, soreness: number | null): boolean {
  return sleep !== null && soreness !== null && sleep <= 2 && soreness >= 4;
}

export function buildPlan(catalog: Catalog, dayId: number, oneFewerSet = false): PlanItem[] {
  return catalog.planned_exercises
    .filter((planned) => planned.split_day_id === dayId)
    .sort((a, b) => a.position - b.position)
    .map(({ exercise_id, sets, rep_min, rep_max, rest_seconds }) => ({
      exercise_id,
      sets: oneFewerSet ? Math.max(1, sets - 1) : sets,
      rep_min,
      rep_max,
      rest_seconds,
    }));
}

const SWAPS_SHOWN = 4;

/**
 * Up to 4 exercises that aren't already part of today's workout: the same kind of movement first,
 * then others for the same main muscle.
 */
export function swapOptions(catalog: Catalog, plan: PlanItem[], exerciseId: number): Exercise[] {
  const exercise = catalog.exercises.find((e) => e.id === exerciseId);
  if (!exercise) return [];
  const main = new Set(targetsOf([exercise]).main);
  const used = new Set(plan.map((item) => item.exercise_id)).add(exerciseId);
  const free = catalog.exercises.filter((e) => !used.has(e.id));
  const similar = free.filter((e) => e.swap_group === exercise.swap_group);
  const sameMuscle = free.filter(
    (e) => !similar.includes(e) && targetsOf([e]).main.some((muscle) => main.has(muscle)),
  );
  return [...similar, ...sameMuscle].slice(0, SWAPS_SHOWN);
}

/**
 * Swaps one exercise for this workout. If sets were already done, the original stays in the plan
 * with its full set count, so stopping early never looks like a completed exercise.
 */
export function swapInPlan(
  plan: PlanItem[],
  index: number,
  newExerciseId: number,
  setsDone: number,
): PlanItem[] {
  const item = plan[index];
  const replacement: PlanItem = {
    ...item,
    exercise_id: newExerciseId,
    sets: Math.max(1, item.sets - setsDone),
  };
  return plan.flatMap((current, i) => {
    if (i !== index) return [current];
    return setsDone > 0 ? [{ ...item, ended: true }, replacement] : [replacement];
  });
}

export function isDone(item: PlanItem, setsDone: number): boolean {
  return Boolean(item.ended) || setsDone >= item.sets;
}

/**
 * Planned sets done out of planned sets. Extra sets on one exercise don't stand in for another's,
 * and sets dropped by a swap aren't missed: the replacement has them.
 */
export function completion(
  plan: PlanItem[] | null,
  sets: Pick<SetLog, "exercise_id">[],
): { done: number; total: number; unfinished: number } {
  const result = { done: 0, total: 0, unfinished: 0 };
  for (const item of plan ?? []) {
    const logged = sets.filter((set) => set.exercise_id === item.exercise_id).length;
    const done = Math.min(item.sets, logged);
    result.done += done;
    result.total += item.ended ? done : item.sets;
    if (!isDone(item, logged)) result.unfinished += 1;
  }
  return result;
}

const NUDGE_DAYS = 56;

/** Suggest sticking with a split for 8 weeks, except when Busy Week is involved. */
export function shouldNudgeToStay(input: {
  startedOn: string | null;
  today: string;
  fromSlug: string | undefined;
  toSlug: string;
}): boolean {
  const { startedOn, today, fromSlug, toSlug } = input;
  if (!startedOn || fromSlug === "busy-week" || toSlug === "busy-week") return false;
  return (Date.parse(today) - Date.parse(startedOn)) / 86_400_000 < NUDGE_DAYS;
}
