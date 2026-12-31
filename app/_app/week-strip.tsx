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
  if (!data) return <div className="my-5 h-32" />;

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
      <div aria-hidden className="mt-3 grid grid-cols-7 text-center text-sm font-medium text-muted">
        {Array.from({ length: 7 }, (_, i) => {
          const date = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
          const key = localDate(date);
          const isToday = key === today;
          return (
            <div key={key} className={`flex flex-col items-center gap-1.5 ${isToday ? "text-text" : ""}`}>
              <span className="tabular-nums">{date.getDate()}</span>
              <span
                className={`flex size-10 items-center justify-center rounded-full ${
                  trainedOn.has(key) ? "bg-text text-bg" : "bg-surface"
                } ${isToday ? "outline-2 outline-offset-2 outline-accent" : ""}`}
              >
                {trainedOn.has(key) && <Icon name="check" className="size-6" />}
              </span>
              {date.toLocaleDateString(undefined, { weekday: "narrow" })}
            </div>
          );
        })}
      </div>
    </section>
  );
}
