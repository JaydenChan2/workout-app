import type { SavedReview } from "@/lib/coach/api";
import { clampTarget, timeOrderedId } from "@/lib/food";
import { workingWeight, type PastSession } from "@/lib/progression";
import { swapInPlan } from "@/lib/workout/plan";
import type { LocalDb } from "./local";
import type { Checkin, PlanItem, SetLog, Workout } from "./types";

// Every change is saved on the phone and queued for sync in one transaction.

export async function startWorkout(
  db: LocalDb,
  input: {
    dayId: number;
    plan: PlanItem[];
    sleep: number | null;
    soreness: number | null;
    today: string;
  },
): Promise<void> {
  await db.transaction("rw", [db.workouts, db.workout_checkins, db.meta, db.outbox], async () => {
    // Guards against a double tap creating two workouts.
    if (await db.workouts.filter((workout) => !workout.finished_at).first()) return;
    const id = crypto.randomUUID();
    await db.workouts.add({
      id,
      split_day_id: input.dayId,
      started_at: new Date().toISOString(),
      finished_at: null,
      plan: input.plan,
    });
    await db.queue("workouts", id);
    if (input.sleep !== null || input.soreness !== null) {
      await saveCheckin(db, id, { sleep: input.sleep, soreness: input.soreness });
    }
    const profile = await db.getMeta("profile");
    if (profile && !profile.split_started_on) {
      await db.setMeta("profile", { ...profile, split_started_on: input.today });
      await db.queue("profiles", "me");
    }
  });
}

async function saveCheckin(db: LocalDb, workoutId: string, patch: Partial<Checkin>) {
  const existing = await db.workout_checkins.get(workoutId);
  await db.workout_checkins.put({
    sleep: null,
    soreness: null,
    session_effort: null,
    pain_note: null,
    ...existing,
    ...patch,
    workout_id: workoutId,
  });
  await db.queue("workout_checkins", workoutId);
}

export async function logSet(
  db: LocalDb,
  input: {
    workoutId: string;
    exerciseId: number;
    weight: number;
    reps: number;
    restSeconds: number;
  },
): Promise<string> {
  const id = crypto.randomUUID();
  await db.transaction("rw", [db.set_logs, db.meta, db.outbox], async () => {
    const count = await db.set_logs
      .where({ workout_id: input.workoutId })
      .filter((set) => set.exercise_id === input.exerciseId)
      .count();
    const now = Date.now();
    await db.set_logs.add({
      id,
      workout_id: input.workoutId,
      exercise_id: input.exerciseId,
      set_number: count + 1,
      weight_lb: input.weight,
      reps: input.reps,
      rir: null,
      source: "manual",
      note: null,
      logged_at: new Date(now).toISOString(),
    });
    await db.queue("set_logs", id);
    // Starts now, not after the effort rating, so a slow tap doesn't cost rest time.
    await db.setMeta("rest", { workoutId: input.workoutId, endsAt: now + input.restSeconds * 1000 });
  });
  return id;
}

const DEFAULT_ITEM = { sets: 3, rep_min: 8, rep_max: 12, rest_seconds: 90 };

/**
 * Saves sets the user confirmed on the card. An exercise that isn't part of today's workout is added
 * to it. Returns the last saved set of the last entry.
 */
export async function logConfirmed(
  db: LocalDb,
  workoutId: string,
  entries: {
    exerciseId: number;
    sets: { weight: number; reps: number; rir: number | null }[];
    note: string | null;
  }[],
  source: "text" | "voice",
): Promise<{ exerciseId: number; setId: string } | null> {
  return db.transaction("rw", [db.workouts, db.set_logs, db.meta, db.outbox], async () => {
    const workout = await db.workouts.get(workoutId);
    const catalog = await db.getMeta("catalog");
    if (!workout || workout.finished_at) return null;
    const plan = [...(workout.plan ?? [])];
    const now = Date.now();
    let order = 0;
    let last: { exerciseId: number; setId: string } | null = null;

    for (const { exerciseId, sets, note } of entries) {
      let item = plan.find((p) => p.exercise_id === exerciseId);
      if (!item) {
        const usual = catalog?.planned_exercises.find((p) => p.exercise_id === exerciseId);
        const { sets: count, rep_min, rep_max, rest_seconds } = usual ?? DEFAULT_ITEM;
        item = {
          exercise_id: exerciseId,
          sets: Math.max(count, sets.length),
          rep_min,
          rep_max,
          rest_seconds,
        };
        plan.push(item);
        await db.workouts.update(workoutId, { plan: [...plan] });
        await db.queue("workouts", workoutId);
      }
      const done = await db.set_logs
        .where({ workout_id: workoutId })
        .filter((set) => set.exercise_id === exerciseId)
        .count();
      for (const [i, set] of sets.entries()) {
        const id = crypto.randomUUID();
        await db.set_logs.add({
          id,
          workout_id: workoutId,
          exercise_id: exerciseId,
          set_number: done + i + 1,
          weight_lb: set.weight,
          reps: set.reps,
          rir: set.rir,
          source,
          note: i === sets.length - 1 ? note : null,
          logged_at: new Date(now + order++).toISOString(),
        });
        await db.queue("set_logs", id);
        last = { exerciseId, setId: id };
      }
      await db.setMeta("rest", { workoutId, endsAt: now + item.rest_seconds * 1000 });
    }
    return last;
  });
}

export async function updateSet(
  db: LocalDb,
  id: string,
  patch: Partial<Pick<SetLog, "weight_lb" | "reps" | "rir">>,
): Promise<void> {
  await db.transaction("rw", [db.set_logs, db.outbox], async () => {
    if (await db.set_logs.update(id, patch)) await db.queue("set_logs", id);
  });
}

/** Call inside a transaction. The server removes the check-in along with the workout. */
async function removeWorkout(db: LocalDb, workoutId: string) {
  await db.workouts.delete(workoutId);
  await db.workout_checkins.delete(workoutId);
  await db.outbox.delete(`workout_checkins:${workoutId}`);
  await db.queue("workouts", workoutId, "delete");
}

/** Deleting the only set of a finished workout deletes the workout too. */
export async function deleteSet(db: LocalDb, id: string): Promise<void> {
  await db.transaction("rw", [db.set_logs, db.workouts, db.workout_checkins, db.outbox], async () => {
    const set = await db.set_logs.get(id);
    if (!set) return;
    await db.set_logs.delete(id);
    await db.queue("set_logs", id, "delete");
    // A finished workout with nothing in it would be hidden but still move the split along.
    const finished = (await db.workouts.get(set.workout_id))?.finished_at;
    if (finished && !(await db.set_logs.where({ workout_id: set.workout_id }).count())) {
      await removeWorkout(db, set.workout_id);
      return;
    }
    const later = await db.set_logs
      .where({ workout_id: set.workout_id })
      .filter((s) => s.exercise_id === set.exercise_id && s.set_number > set.set_number)
      .toArray();
    for (const s of later) {
      await db.set_logs.update(s.id, { set_number: s.set_number - 1 });
      await db.queue("set_logs", s.id);
    }
  });
}

export async function swapExercise(
  db: LocalDb,
  workoutId: string,
  exerciseId: number,
  newExerciseId: number,
): Promise<void> {
  await db.transaction("rw", [db.workouts, db.set_logs, db.outbox], async () => {
    const plan = (await db.workouts.get(workoutId))?.plan;
    const index = plan?.findIndex((item) => item.exercise_id === exerciseId) ?? -1;
    if (!plan || index < 0) return;
    const done = await db.set_logs
      .where({ workout_id: workoutId })
      .filter((set) => set.exercise_id === exerciseId)
      .count();
    await db.workouts.update(workoutId, { plan: swapInPlan(plan, index, newExerciseId, done) });
    await db.queue("workouts", workoutId);
  });
}

export async function finishWorkout(
  db: LocalDb,
  workoutId: string,
  input: { effort: number | null; painNote: string },
): Promise<void> {
  await db.transaction("rw", [db.workouts, db.workout_checkins, db.meta, db.outbox], async () => {
    await db.workouts.update(workoutId, { finished_at: new Date().toISOString() });
    await db.queue("workouts", workoutId);
    const painNote = input.painNote.trim() || null;
    if (input.effort !== null || painNote) {
      await saveCheckin(db, workoutId, { session_effort: input.effort, pain_note: painNote });
    }
    await db.meta.delete("rest");
  });
}

/** Opens a workout saved partway, to carry on. Does nothing while another one is open. */
export async function reopenWorkout(db: LocalDb, workoutId: string): Promise<void> {
  await db.transaction("rw", [db.workouts, db.outbox], async () => {
    if (await db.workouts.filter((workout) => !workout.finished_at).first()) return;
    if (await db.workouts.update(workoutId, { finished_at: null })) {
      await db.queue("workouts", workoutId);
    }
  });
}

/** Only for a workout started by mistake: does nothing once a set is logged. */
export async function discardEmptyWorkout(db: LocalDb, workoutId: string): Promise<void> {
  await db.transaction(
    "rw",
    [db.workouts, db.workout_checkins, db.set_logs, db.meta, db.outbox],
    async () => {
      if (await db.set_logs.where({ workout_id: workoutId }).count()) return;
      await removeWorkout(db, workoutId);
      await db.meta.delete("rest");
    },
  );
}

export async function skipDay(
  db: LocalDb,
  splitId: number,
  dayId: number,
  afterWorkoutId: string | null,
): Promise<void> {
  await db.transaction("rw", db.meta, async () => {
    const current = await db.getMeta("skipped");
    const same = current?.splitId === splitId && current.afterWorkoutId === afterWorkoutId;
    await db.setMeta("skipped", {
      splitId,
      afterWorkoutId,
      dayIds: [...(same ? current.dayIds : []), dayId],
    });
  });
}

export async function chooseSplit(db: LocalDb, splitId: number, today: string): Promise<void> {
  await db.transaction("rw", [db.meta, db.outbox], async () => {
    const profile = await db.getMeta("profile");
    if (!profile) return;
    await db.setMeta("profile", {
      ...profile,
      active_split_id: splitId,
      split_started_on: today,
    });
    await db.queue("profiles", "me");
  });
}

export async function logBodyweight(db: LocalDb, date: string, weight: number): Promise<void> {
  await db.transaction("rw", [db.bodyweight_logs, db.outbox], async () => {
    await db.bodyweight_logs.put({ logged_on: date, weight_lb: weight });
    await db.queue("bodyweight_logs", date);
  });
}

export async function setDisplayName(db: LocalDb, name: string): Promise<void> {
  await db.transaction("rw", [db.meta, db.outbox], async () => {
    const profile = await db.getMeta("profile");
    if (!profile || !name.trim()) return;
    await db.setMeta("profile", { ...profile, display_name: name.trim() });
    await db.queue("profiles", "me");
  });
}

type ProteinInput = { meal: string | null; protein_g: number };

/** Returns the new id, so the entry can be undone. */
export async function logProtein(db: LocalDb, date: string, input: ProteinInput): Promise<string> {
  const id = timeOrderedId();
  await db.transaction("rw", [db.protein_logs, db.outbox], async () => {
    await db.protein_logs.add({ id, logged_on: date, ...input });
    await db.queue("protein_logs", id);
  });
  return id;
}

export async function updateProtein(db: LocalDb, id: string, input: ProteinInput): Promise<void> {
  await db.transaction("rw", [db.protein_logs, db.outbox], async () => {
    if (await db.protein_logs.update(id, input)) await db.queue("protein_logs", id);
  });
}

export async function deleteProtein(db: LocalDb, id: string): Promise<void> {
  await db.transaction("rw", [db.protein_logs, db.outbox], async () => {
    await db.protein_logs.delete(id);
    await db.queue("protein_logs", id, "delete");
  });
}

export async function setProteinTarget(db: LocalDb, grams: number): Promise<void> {
  await db.transaction("rw", [db.meta, db.outbox], async () => {
    await db.setMeta("proteinTarget", clampTarget(grams));
    await db.queue("protein_targets", "me");
  });
}

/** The first-run answers, saved together. Anything left blank stays as it was. */
export async function saveSetup(
  db: LocalDb,
  input: { name: string; bodyweight: number | null; proteinTarget: number | null; today: string },
): Promise<void> {
  await db.transaction("rw", [db.meta, db.bodyweight_logs, db.outbox], async () => {
    await setDisplayName(db, input.name);
    if (input.bodyweight !== null) await logBodyweight(db, input.today, input.bodyweight);
    if (input.proteinTarget !== null) await setProteinTarget(db, input.proteinTarget);
    await db.setMeta("setupDone", true);
  });
}

export async function saveReview(db: LocalDb, weekStart: string, review: SavedReview): Promise<void> {
  await db.transaction("rw", [db.ai_reviews, db.outbox], async () => {
    await db.ai_reviews.put({ week_start: weekStart, review });
    await db.queue("ai_reviews", weekStart);
  });
}

const SESSIONS_NEEDED = 2;

/** The last two sessions of each exercise in this workout, newest first, from any split. */
export async function recentSessions(
  db: LocalDb,
  current: Workout,
): Promise<Map<number, PastSession[]>> {
  const result = new Map<number, PastSession[]>();
  await Promise.all(
    (current.plan ?? []).map(async (item) => {
      const seen = new Set([current.id]);
      const sessions: PastSession[] = [];
      while (sessions.length < SESSIONS_NEEDED) {
        const latest = await db.set_logs
          .where("[exercise_id+logged_at]")
          .between([item.exercise_id, ""], [item.exercise_id, "\uffff"])
          .reverse()
          .filter((set) => !seen.has(set.workout_id))
          .first();
        if (!latest) break;
        seen.add(latest.workout_id);
        const sets = await db.set_logs
          .where({ workout_id: latest.workout_id })
          .filter((set) => set.exercise_id === item.exercise_id)
          .sortBy("set_number");
        // Judge it by what was planned that day, not by today's plan.
        const workout = await db.workouts.get(latest.workout_id);
        const then = workout?.plan?.find((p) => p.exercise_id === item.exercise_id) ?? item;
        sessions.push({ sets, planned: then.sets, rep_min: then.rep_min, rep_max: then.rep_max });
      }
      result.set(item.exercise_id, sessions);
    }),
  );
  return result;
}

/** The working weight from the last other workout with this exercise. Null with no history. */
export async function lastWorkingWeight(
  db: LocalDb,
  exerciseId: number,
  workoutId: string,
): Promise<number | null> {
  const latest = await db.set_logs
    .where("[exercise_id+logged_at]")
    .between([exerciseId, ""], [exerciseId, "\uffff"])
    .reverse()
    .filter((set) => set.workout_id !== workoutId)
    .first();
  if (!latest) return null;
  const sets = await db.set_logs
    .where({ workout_id: latest.workout_id })
    .filter((set) => set.exercise_id === exerciseId)
    .toArray();
  return workingWeight(sets);
}
