import type { Catalog, SetLog } from "@/lib/db/types";
import { targetsOf, type Muscle } from "@/lib/muscles";
import { buildLifts, weekStart, type Lift } from "@/lib/progress";
import { localDate } from "@/lib/workout/format";

export type Period = "workout" | "week" | "month" | "all";

/** Average change in estimated 1RM, over the lifts that have something to compare with. */
export type Growth = { percent: number; lifts: number };

export type MuscleTotal = {
  muscle: Muscle;
  /** A muscle that only helps gets half a set. */
  sets: number;
  /** Only from exercises where it's a main muscle. */
  volume: number;
  growth: Growth | null;
  /** 1 to 5, against the most trained muscle in the same period. */
  level: number;
};

export type MuscleStats = {
  sets: number;
  volume: number;
  growth: Growth | null;
  /** Most trained first. */
  muscles: MuscleTotal[];
};

/** Assisted and bodyweight sets have no weight of their own to add. */
const lifted = (set: SetLog) => Math.max(0, set.weight_lb) * set.reps;

const average = (changes: number[]): Growth | null =>
  changes.length
    ? { percent: changes.reduce((sum, change) => sum + change, 0) / changes.length, lifts: changes.length }
    : null;

/** The lift's latest session in the period against the last one before it. Over all time, against its first. */
function changeIn(lift: Lift, from: string | null, workoutId: string | null): number | null {
  const sessions = lift.sessions.filter((s) => s.oneRepMax !== null);
  const isInside = (s: Lift["sessions"][number]) =>
    workoutId ? s.workoutId === workoutId : from === null || s.date >= from;
  const now = sessions.findLastIndex(isInside);
  const before = workoutId || from ? sessions.findIndex(isInside) - 1 : 0;
  if (now < 0 || before < 0 || before >= now) return null;
  return (sessions[now].oneRepMax! / sessions[before].oneRepMax! - 1) * 100;
}

export function muscleStats(all: SetLog[], catalog: Catalog, now: Date, period: Period): MuscleStats {
  const done = all.filter((set) => set.reps > 0);
  const latest = done.reduce<SetLog | null>((a, b) => (a && a.logged_at >= b.logged_at ? a : b), null);
  const workoutId = period === "workout" ? (latest?.workout_id ?? null) : null;
  const start =
    period === "week"
      ? weekStart(now)
      : period === "month"
        ? new Date(now.getFullYear(), now.getMonth(), 1)
        : null;
  const sets = done.filter((set) =>
    workoutId ? set.workout_id === workoutId : !start || Date.parse(set.logged_at) >= start.getTime(),
  );

  const changes = new Map<number, number>();
  for (const lift of buildLifts(done)) {
    const change = changeIn(lift, start && localDate(start), workoutId);
    if (change !== null) changes.set(lift.exerciseId, change);
  }

  const totals = new Map<Muscle, { sets: number; volume: number; changes: number[] }>();
  const totalFor = (muscle: Muscle) => {
    const total = totals.get(muscle) ?? { sets: 0, volume: 0, changes: [] };
    totals.set(muscle, total);
    return total;
  };
  for (const exercise of catalog.exercises) {
    const own = sets.filter((set) => set.exercise_id === exercise.id);
    if (!own.length) continue;
    const { main, also } = targetsOf([exercise]);
    const change = changes.get(exercise.id);
    for (const muscle of main) {
      const total = totalFor(muscle);
      total.sets += own.length;
      total.volume += own.reduce((sum, set) => sum + lifted(set), 0);
      if (change !== undefined) total.changes.push(change);
    }
    for (const muscle of also) totalFor(muscle).sets += own.length / 2;
  }
  const most = Math.max(...[...totals.values()].map((total) => total.sets));

  return {
    sets: sets.length,
    volume: sets.reduce((sum, set) => sum + lifted(set), 0),
    growth: average([...changes.values()]),
    muscles: [...totals]
      .map(([muscle, total]) => ({
        muscle,
        sets: total.sets,
        volume: total.volume,
        growth: average(total.changes),
        level: Math.ceil((total.sets / most) * 5),
      }))
      .sort((a, b) => b.sets - a.sets || b.volume - a.volume || a.muscle.localeCompare(b.muscle)),
  };
}
