import { weekFor } from "@/lib/crew";
import type { Catalog, ProteinLog, SetLog, Workout } from "@/lib/db/types";
import { buildLifts, estimateOneRepMax, findRecords, isStalled, weekStart } from "@/lib/progress";
import { suggestWeight, type PastSession } from "@/lib/progression";
import { formatReps, formatRir, formatWeight, localDate } from "@/lib/workout/format";
import type { History, WeekFacts } from "./schema";

const DAY = 86_400_000;
const LIFTS_SHOWN = 25;
const SESSIONS_SHOWN = 8;
const WEEKS_SHOWN = 8;
/** Below this, there's no trend to talk about. */
export const MIN_WORKOUTS_TO_ASK = 3;

export type CoachData = {
  catalog: Catalog;
  activeSplitId: number | null;
  workouts: Workout[];
  sets: SetLog[];
  protein: ProteinLog[];
  proteinTarget: number | null;
  now: Date;
};

const shiftDays = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
const round = (value: number, places = 0) => Math.round(value * 10 ** places) / 10 ** places;
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** Last full week, so a half-finished one never looks like missed sessions. */
export const lastFullWeek = (now: Date) => shiftDays(weekStart(now), -7);

/** Finished workouts with at least one set, oldest first. */
function trainedWorkouts({ workouts, sets }: CoachData): Workout[] {
  const trained = new Set(sets.map((set) => set.workout_id));
  return workouts
    .filter((w) => w.finished_at && trained.has(w.id))
    .sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at));
}

export const countWorkouts = (data: CoachData) => trainedWorkouts(data).length;

/** Assisted and bodyweight sets have no meaningful weight to add up. */
const volume = (sets: SetLog[]) =>
  round(sets.reduce((sum, set) => sum + Math.max(0, set.weight_lb) * set.reps, 0));

function averageRepsLeft(sets: SetLog[]): number | null {
  const rated = sets.map((set) => set.rir).filter((rir) => rir !== null);
  return rated.length ? round(mean(rated), 1) : null;
}

/** Averages only the days something was logged. A forgotten day isn't a day without protein. */
function proteinFacts(data: CoachData, from: Date, to: Date): WeekFacts["protein"] {
  const [first, end] = [localDate(from), localDate(to)];
  const days = new Map<string, number>();
  for (const log of data.protein) {
    if (log.logged_on < first || log.logged_on >= end) continue;
    days.set(log.logged_on, (days.get(log.logged_on) ?? 0) + log.protein_g);
  }
  if (!days.size) return null;
  return {
    average_g: round(mean([...days.values()])),
    days_logged: days.size,
    target_g: data.proteinTarget,
  };
}

function weekOf(data: CoachData, monday: Date) {
  const end = shiftDays(monday, 7);
  const workouts = trainedWorkouts(data);
  const during = workouts.filter((w) => {
    const at = Date.parse(w.started_at);
    return at >= monday.getTime() && at < end.getTime();
  });
  const ids = new Set(during.map((w) => w.id));
  const person = {
    active_split_id: data.activeSplitId,
    workouts,
    trained: new Set(workouts.map((w) => w.id)),
  };
  return {
    end,
    ids,
    sets: data.sets.filter((set) => ids.has(set.workout_id)),
    ...weekFor(person, data.catalog, monday),
  };
}

/** Null when nothing was finished that week, so there's nothing to review. */
export function weekFacts(data: CoachData, monday: Date): WeekFacts | null {
  const week = weekOf(data, monday);
  if (!week.ids.size) return null;
  const before = weekOf(data, shiftDays(monday, -7));
  const trained = trainedWorkouts(data);
  const exercises = new Map(data.catalog.exercises.map((e) => [e.id, e]));

  // Up to the end of that week, so opening this later gives the same numbers.
  const known = new Set(
    trained.filter((w) => Date.parse(w.started_at) < week.end.getTime()).map((w) => w.id),
  );
  const lifts = buildLifts(data.sets.filter((set) => known.has(set.workout_id)));
  const [firstDate, endDate] = [localDate(monday), localDate(week.end)];
  const earlierDate = localDate(shiftDays(monday, -28));

  const muscles = new Map<string, number>();
  for (const set of week.sets) {
    const muscle = exercises.get(set.exercise_id)?.muscle_group;
    if (muscle && set.rir !== 4 && set.reps > 0) muscles.set(muscle, (muscles.get(muscle) ?? 0) + 1);
  }

  const best = (values: (number | null)[]) => {
    const numbers = values.filter((value) => value !== null);
    return numbers.length ? round(Math.max(...numbers)) : null;
  };
  return {
    training_days: week.days,
    needed_days: week.needed,
    missed_days:
      Date.parse(trained[0].started_at) < monday.getTime()
        ? Math.max(0, week.needed - week.days)
        : null,
    volume_lb: volume(week.sets),
    previous_week_volume_lb: before.ids.size ? volume(before.sets) : null,
    average_reps_left: averageRepsLeft(week.sets),
    hard_sets: [...muscles].map(([muscle, sets]) => ({ muscle, sets })).sort((a, b) => b.sets - a.sets),
    lifts: lifts.flatMap((lift) => {
      const exercise = exercises.get(lift.exerciseId);
      const during = lift.sessions.filter((s) => week.ids.has(s.workoutId));
      if (!exercise || !during.length) return [];
      const top = during.reduce((a, b) =>
        b.bestWeight > a.bestWeight || (b.bestWeight === a.bestWeight && b.bestReps > a.bestReps) ? b : a,
      );
      const earlier = lift.sessions.filter((s) => s.date >= earlierDate && s.date < firstDate);
      const oneRepMax = (sessions: typeof during) =>
        lift.usesOneRepMax ? best(sessions.map((s) => s.oneRepMax)) : null;
      return [
        {
          exercise: exercise.name,
          best_set: `${formatWeight(top.bestWeight, exercise)} × ${top.bestReps}`,
          estimated_1rm_lb: oneRepMax(during),
          best_1rm_in_4_weeks_before_lb: oneRepMax(earlier),
          sessions_ever: lift.sessions.length,
          stalled: isStalled(lift),
        },
      ];
    }),
    prs: findRecords(lifts)
      .filter((record) => record.date >= firstDate && record.date < endDate)
      .flatMap((record) => {
        const exercise = exercises.get(record.exerciseId);
        if (!exercise) return [];
        const parts = [
          record.weight !== null && `${formatWeight(record.weight, exercise)} × ${record.reps}`,
          record.oneRepMax !== null && `${round(record.oneRepMax)} lb estimated 1RM`,
        ].filter(Boolean);
        return [{ exercise: exercise.name, record: parts.join(", ") }];
      }),
    protein: proteinFacts(data, monday, week.end),
  };
}

/** Recent training in numbers, for answering questions. */
export function historyFacts(data: CoachData): History {
  const { catalog, now } = data;
  const trained = trainedWorkouts(data);
  const byId = new Map(trained.map((w) => [w.id, w]));
  const thisWeek = weekStart(now);
  const today = utcToday(now);
  const sets = data.sets.filter((set) => byId.has(set.workout_id));

  return {
    weeks: Array.from({ length: WEEKS_SHOWN }, (_, i) => {
      const week = weekOf(data, shiftDays(thisWeek, -7 * i));
      return {
        weeks_ago: i,
        training_days: week.days,
        needed_days: week.needed,
        volume_lb: volume(week.sets),
        average_reps_left: averageRepsLeft(week.sets),
      };
    }),
    lifts: buildLifts(sets)
      .sort((a, b) => b.sessions.at(-1)!.date.localeCompare(a.sessions.at(-1)!.date))
      .slice(0, LIFTS_SHOWN)
      .flatMap((lift) => {
        const exercise = catalog.exercises.find((e) => e.id === lift.exerciseId);
        if (!exercise) return [];
        const sessions = lift.sessions
          .slice(-SESSIONS_SHOWN)
          .reverse()
          .map((session) => {
            const done = sets
              .filter((s) => s.workout_id === session.workoutId && s.exercise_id === exercise.id)
              .sort((a, b) => a.set_number - b.set_number);
            const plan = byId
              .get(session.workoutId)
              ?.plan?.find((item) => item.exercise_id === exercise.id);
            return { session, done, plan };
          });
        const past: PastSession[] = sessions.map(({ done, plan }) => ({
          sets: done,
          planned: plan?.sets ?? done.length,
          rep_min: plan?.rep_min ?? 0,
          rep_max: plan?.rep_max ?? Infinity,
        }));
        return [
          {
            exercise: exercise.name,
            stalled: isStalled(lift),
            app_suggests_next: suggestWeight(past, exercise).reason,
            sessions: sessions.map(({ session, done, plan }) => ({
              days_ago: Math.round((today - Date.parse(session.date)) / DAY),
              planned: plan
                ? `${plan.sets} sets of ${formatReps(plan.rep_min, plan.rep_max)}`
                : "not recorded",
              sets: done
                .slice(0, 30)
                .map((s) =>
                  [`${formatWeight(s.weight_lb, exercise)} × ${s.reps}`, formatRir(s.rir)]
                    .filter(Boolean)
                    .join(", "),
                ),
              estimated_1rm_lb: best1rm(done),
            })),
          },
        ];
      }),
    protein_last_4_weeks: proteinFacts(data, shiftDays(now, -27), shiftDays(now, 1)),
  };
}

const best1rm = (sets: SetLog[]) => {
  const values = sets.map(estimateOneRepMax).filter((value) => value !== null);
  return values.length ? round(Math.max(...values)) : null;
};

/** Today's local date as UTC midnight, to count whole days between dates. */
const utcToday = (now: Date) => Date.parse(localDate(now));

/** Shows our own advice whatever the AI says. "Sore" is left out: that's normal after training. */
export const mentionsPain = (text: string) =>
  /\b(pain(s|ful|fully)?|hurt(s|ing)?|ach(e|es|ing|y)|injur\w*|tweak\w*|strain\w*|sprain\w*|pinch\w*|numb(ness)?|tingl\w*|popped)\b/i.test(
    text,
  );
