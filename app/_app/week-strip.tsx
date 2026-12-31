"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { weekFor } from "@/lib/crew";
import { weekStart } from "@/lib/progress";
import { localDate } from "@/lib/workout/format";
import { useToday } from "./hooks";
import { useSession } from "./session";
import { Icon } from "./ui";

/** This week at a glance. Stops counting at the split's minimum, so rest days never look like a loss. */
export function WeekStrip() {
  const { db, catalog, profile } = useSession();
  const today = useToday();
  const data = useLiveQuery(async () => {
    const [workouts, sets] = await Promise.all([db.workouts.toArray(), db.set_logs.toArray()]);
    return { workouts, trained: new Set(sets.map((set) => set.workout_id)) };
  }, [db]);
  if (!data) return <div className="my-5 h-28" />;

  const now = new Date();
  const monday = weekStart(now);
  const { days, needed } = weekFor({ active_split_id: profile.active_split_id, ...data }, catalog, now);
  const trainedOn = new Set(
    data.workouts
      .filter((w) => w.finished_at && data.trained.has(w.id))
      .map((w) => localDate(new Date(w.started_at))),
  );
  return (
    <section aria-label="This week" className="my-5">
      <p className="flex justify-between gap-4 font-semibold">
        This week
        <span className={`tabular-nums ${days >= needed ? "text-accent" : "text-muted"}`}>
          {Math.min(days, needed)} of {needed} days{days >= needed && ", done"}
        </span>
      </p>
      <div aria-hidden className="mt-2 grid grid-cols-7 gap-1.5">
        {Array.from({ length: 7 }, (_, i) => {
          const date = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
          const key = localDate(date);
          const trained = trainedOn.has(key);
          return (
            <div
              key={key}
              className={`flex h-16 flex-col items-center justify-center gap-0.5 rounded-xl text-sm font-semibold ${
                trained ? "bg-accent text-on-accent" : "bg-surface text-muted"
              } ${key === today ? "outline-2 -outline-offset-2 outline-text" : ""}`}
            >
              {date.toLocaleDateString(undefined, { weekday: "narrow" })}
              {trained ? (
                <Icon name="check" className="size-6" />
              ) : (
                <span className="text-base tabular-nums">{date.getDate()}</span>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
