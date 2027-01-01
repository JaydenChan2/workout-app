import type { Catalog, SetLog, Workout } from "@/lib/db/types";
import { localDate } from "@/lib/workout/format";
import { completion } from "@/lib/workout/plan";

export type FinishedSession = {
  workout: Workout;
  sets: SetLog[];
  /** The local date it was started on. */
  date: string;
  name: string;
  done: number;
  total: number;
  /** Planned sets done, from 0 to 1. */
  share: number;
  /** "21 sets", or "3 of 21 sets" when it was saved partway. */
  detail: string;
};

/** Like Map.groupBy, which iPhones before iOS 17.4 don't have. */
export function groupBy<T>(items: T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

/** Saved workouts with at least one set, newest first. */
export function finishedSessions(workouts: Workout[], sets: SetLog[], catalog: Catalog): FinishedSession[] {
  const byWorkout = groupBy(sets, (set) => set.workout_id);
  return workouts
    .filter((workout) => workout.finished_at && byWorkout.has(workout.id))
    .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at))
    .map((workout) => {
      const own = byWorkout.get(workout.id)!;
      const { done, total } = completion(workout.plan, own);
      const partway = done < total;
      return {
        workout,
        sets: own,
        date: localDate(new Date(workout.started_at)),
        name: catalog.split_days.find((day) => day.id === workout.split_day_id)?.name ?? "Workout",
        done,
        total,
        share: partway ? done / total : 1,
        detail: partway ? `${done} of ${total} sets` : `${own.length} ${own.length === 1 ? "set" : "sets"}`,
      };
    });
}
