import type { Catalog, Checkin, SetLog, Workout } from "@/lib/db/types";
import { localDate } from "@/lib/workout/format";

const DAY = 86_400_000;

/** Epley. Only trustworthy up to 12 reps, and meaningless for bodyweight or assisted sets. */
export function estimateOneRepMax(set: Pick<SetLog, "weight_lb" | "reps">): number | null {
  if (set.weight_lb <= 0 || set.reps < 1 || set.reps > 12) return null;
  return set.weight_lb * (1 + set.reps / 30);
}

export type LiftSession = {
  workoutId: string;
  date: string;
  /** Best estimated 1RM that day, if any set qualified. */
  oneRepMax: number | null;
  /** Heaviest set, then most reps. */
  bestWeight: number;
  bestReps: number;
};

export type Lift = {
  exerciseId: number;
  /** Lifts mostly done for high reps or at bodyweight show weight and reps instead. */
  usesOneRepMax: boolean;
  /** Oldest first. */
  sessions: LiftSession[];
};

export function buildLifts(sets: SetLog[]): Lift[] {
  const byLift = new Map<number, Map<string, SetLog[]>>();
  for (const set of sets) {
    if (set.reps < 1) continue;
    const byWorkout = byLift.get(set.exercise_id) ?? new Map<string, SetLog[]>();
    byLift.set(set.exercise_id, byWorkout);
    byWorkout.set(set.workout_id, [...(byWorkout.get(set.workout_id) ?? []), set]);
  }
  return [...byLift].map(([exerciseId, byWorkout]) => {
    const sessions = [...byWorkout]
      .map(([workoutId, group]) => {
        const best = group.reduce((a, b) =>
          b.weight_lb > a.weight_lb || (b.weight_lb === a.weight_lb && b.reps > a.reps) ? b : a,
        );
        const estimates = group.map(estimateOneRepMax).filter((value) => value !== null);
        const start = group.map((set) => set.logged_at).sort()[0];
        return {
          start,
          session: {
            workoutId,
            date: localDate(new Date(start)),
            oneRepMax: estimates.length ? Math.max(...estimates) : null,
            bestWeight: best.weight_lb,
            bestReps: best.reps,
          },
        };
      })
      .sort((a, b) => a.start.localeCompare(b.start))
      .map(({ session }) => session);
    // Judged on recent sessions, so switching to high reps doesn't leave an old 1RM on show.
    const recent = sessions.slice(-3);
    const estimated = recent.filter((session) => session.oneRepMax !== null).length;
    return { exerciseId, usesOneRepMax: estimated * 2 >= recent.length, sessions };
  });
}

export type PersonalRecord = {
  exerciseId: number;
  date: string;
  /** Set only for the kinds of record broken that day. */
  weight: number | null;
  reps: number;
  oneRepMax: number | null;
};

/** Newest first. A lift's first session is the baseline, not a record. */
export function findRecords(lifts: Lift[]): PersonalRecord[] {
  return lifts
    .flatMap(({ exerciseId, sessions }) => {
      let weight = -Infinity;
      let oneRepMax = -Infinity;
      return sessions.flatMap((session, i): PersonalRecord[] => {
        const heavier = session.bestWeight > weight;
        const stronger =
          session.oneRepMax !== null &&
          oneRepMax !== -Infinity &&
          // Ignore rounding noise.
          session.oneRepMax > oneRepMax + 0.05;
        weight = Math.max(weight, session.bestWeight);
        oneRepMax = Math.max(oneRepMax, session.oneRepMax ?? -Infinity);
        if (i === 0 || (!heavier && !stronger)) return [];
        return [
          {
            exerciseId,
            date: session.date,
            weight: heavier ? session.bestWeight : null,
            reps: session.bestReps,
            oneRepMax: stronger ? session.oneRepMax : null,
          },
        ];
      });
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** Monday of that week, in local time. */
export function weekStart(date: Date): Date {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}

export type MuscleWeek = { muscle: string; thisWeek: number; lastWeek: number };

/** Hard sets had 3 or fewer reps left. Unrated sets count, since skipping the rating is allowed. */
export function hardSetsByMuscle(sets: SetLog[], catalog: Catalog, now: Date): MuscleWeek[] {
  const current = weekStart(now);
  const previous = new Date(current);
  previous.setDate(previous.getDate() - 7);
  const muscles = new Map(catalog.exercises.map((e) => [e.id, e.muscle_group]));
  const weeks = new Map<string, MuscleWeek>();
  for (const set of sets) {
    const muscle = muscles.get(set.exercise_id);
    const at = Date.parse(set.logged_at);
    if (!muscle || set.rir === 4 || set.reps < 1 || at < previous.getTime()) continue;
    const week = weeks.get(muscle) ?? { muscle, thisWeek: 0, lastWeek: 0 };
    if (at >= current.getTime()) week.thisWeek += 1;
    else week.lastWeek += 1;
    weeks.set(muscle, week);
  }
  return [...weeks.values()].sort(
    (a, b) => b.thisWeek - a.thisWeek || b.lastWeek - a.lastWeek || a.muscle.localeCompare(b.muscle),
  );
}

export type BodyweightPoint = { date: string; weight: number; average: number };

/** Each weigh-in with the average of the 7 days ending on it. */
export function bodyweightTrend(logs: { logged_on: string; weight_lb: number }[]): BodyweightPoint[] {
  const sorted = [...logs].sort((a, b) => a.logged_on.localeCompare(b.logged_on));
  return sorted.map(({ logged_on, weight_lb }) => {
    const end = Date.parse(logged_on);
    const recent = sorted.filter((log) => {
      const at = Date.parse(log.logged_on);
      return at <= end && at > end - 7 * DAY;
    });
    const average = recent.reduce((sum, log) => sum + log.weight_lb, 0) / recent.length;
    return { date: logged_on, weight: weight_lb, average: Math.round(average * 10) / 10 };
  });
}

const beats = (a: LiftSession, b: LiftSession, usesOneRepMax: boolean) =>
  usesOneRepMax
    ? (a.oneRepMax ?? 0) > (b.oneRepMax ?? 0) + 0.05
    : a.bestWeight > b.bestWeight || (a.bestWeight === b.bestWeight && a.bestReps > b.bestReps);

/** None of the last 3 sessions beat the best one before them. */
export function isStalled({ sessions, usesOneRepMax }: Lift): boolean {
  const usable = usesOneRepMax ? sessions.filter((s) => s.oneRepMax !== null) : sessions;
  const earlier = usable.slice(0, -3);
  if (!earlier.length) return false;
  return usable.slice(-3).every((s) => earlier.some((e) => !beats(s, e, usesOneRepMax)));
}

const STALLED_LIFTS = 2;
const HARD_AVERAGE = 8;

/** Exercise ids that stalled, when it's also been hard lately. Null means no lighter week needed. */
export function suggestLighterWeek(input: {
  lifts: Lift[];
  workouts: Workout[];
  checkins: Checkin[];
  now: Date;
}): number[] | null {
  const { lifts, workouts, checkins, now } = input;
  const since = now.getTime() - 14 * DAY;
  const recent = new Set(
    workouts
      .filter((w) => w.finished_at && Date.parse(w.finished_at) >= since)
      .map((w) => w.id),
  );
  const efforts = checkins
    .filter((c) => recent.has(c.workout_id))
    .map((c) => c.session_effort)
    .filter((effort) => effort !== null);
  if (!efforts.length) return null;
  if (efforts.reduce((sum, effort) => sum + effort, 0) / efforts.length < HARD_AVERAGE) return null;

  // Lifts not trained in the last 2 weeks aren't stalled, just not being done.
  const stalled = lifts
    .filter((lift) => recent.has(lift.sessions.at(-1)?.workoutId ?? ""))
    .filter(isStalled)
    .map((lift) => lift.exerciseId);
  return stalled.length >= STALLED_LIFTS ? stalled : null;
}
