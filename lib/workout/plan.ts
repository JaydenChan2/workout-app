import type { Catalog, Exercise, PlanItem, SetLog, SplitDay, Workout } from "@/lib/db/types";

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

/** Same swap group, and not already part of today's workout. */
export function swapOptions(catalog: Catalog, plan: PlanItem[], exerciseId: number): Exercise[] {
  const group = catalog.exercises.find((e) => e.id === exerciseId)?.swap_group;
  const used = new Set(plan.map((item) => item.exercise_id));
  return catalog.exercises.filter((e) => e.swap_group === group && !used.has(e.id));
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

/** What to show in the weight and reps boxes before the next set. */
export function prefill(
  item: PlanItem,
  today: SetLog[],
  last: SetLog[],
): { weight: number | null; reps: number } {
  const index = today.length;
  const lastSame = last[index] ?? last.at(-1);
  const previous = today.at(-1);
  if (!previous) {
    return { weight: lastSame?.weight_lb ?? null, reps: lastSame?.reps ?? item.rep_min };
  }
  // If today's weight already differs from last time, keep what they're using today.
  const lastPrevious = last[index - 1] ?? last.at(-1);
  const followingLast = lastPrevious?.weight_lb === previous.weight_lb;
  return {
    weight: followingLast && lastSame ? lastSame.weight_lb : previous.weight_lb,
    reps: lastSame?.reps ?? previous.reps,
  };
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
