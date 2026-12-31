"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { buildLifts, suggestLighterWeek } from "@/lib/progress";
import { useSession } from "./session";

/** Everything the Progress tab is worked out from, read from the phone. */
export function useHistory() {
  const { db } = useSession();
  return useLiveQuery(async () => {
    const [sets, workouts, checkins, bodyweight] = await Promise.all([
      db.set_logs.toArray(),
      db.workouts.toArray(),
      db.workout_checkins.toArray(),
      db.bodyweight_logs.toArray(),
    ]);
    const now = new Date();
    const lifts = buildLifts(sets);
    return {
      now,
      sets,
      lifts,
      bodyweight,
      lighterWeek: suggestLighterWeek({ lifts, workouts, checkins, now }),
    };
  }, [db]);
}

export function LighterWeekNote({ exerciseIds }: { exerciseIds: number[] }) {
  const { catalog } = useSession();
  const names = exerciseIds
    .map((id) => catalog.exercises.find((e) => e.id === id)?.name)
    .filter(Boolean);
  const list =
    names.length > 3 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more` : names.join(", ");
  return (
    <section className="card col-span-full my-4" aria-label="Lighter week">
      <h2 className="heading">Consider a lighter week</h2>
      <p className="mt-1 text-lg">
        Your sessions have been hard and these haven&apos;t improved in 3 sessions: {list}. Try about
        10% less weight and one fewer set per exercise for a week.
      </p>
    </section>
  );
}
