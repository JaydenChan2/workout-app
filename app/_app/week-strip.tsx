"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { weekFor } from "@/lib/crew";
import { weekStart } from "@/lib/progress";
import { localDate } from "@/lib/workout/format";
import { useToday } from "./hooks";
import { useSession } from "./session";
import { finishedSessions } from "./sessions";
import { Icon, Ring } from "./ui";

/**
 * This week at a glance. A trained day opens what you did. Stops counting at the split's minimum, so
 * rest days never look like a loss.
 */
export function WeekStrip() {
  const { db, catalog, profile } = useSession();
  const today = useToday();
  const data = useLiveQuery(async () => {
    const [workouts, sets] = await Promise.all([db.workouts.toArray(), db.set_logs.toArray()]);
    return { workouts, sets };
  }, [db]);
  if (!data) return <div className="my-5 h-32" />;

  const now = new Date();
  const monday = weekStart(now);
  const trained = new Set(data.sets.map((set) => set.workout_id));
  const { days, needed } = weekFor(
    { active_split_id: profile.active_split_id, workouts: data.workouts, trained },
    catalog,
    now,
  );
  const sessions = finishedSessions(data.workouts, data.sets, catalog);
  return (
    <section aria-label="This week" className="my-5">
      <p className="flex justify-between gap-4 font-semibold">
        This week
        <span className={`tabular-nums ${days >= needed ? "text-accent" : "text-muted"}`}>
          {Math.min(days, needed)} of {needed} days{days >= needed && ", done"}
        </span>
      </p>
      <div className="mt-3 grid grid-cols-7 text-center text-sm font-medium text-muted">
        {Array.from({ length: 7 }, (_, i) => {
          const date = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
          const key = localDate(date);
          const isToday = key === today;
          const done = sessions.filter((session) => session.date === key);
          const share = Math.max(0, ...done.map((session) => session.share));
          const circle = `flex size-10 items-center justify-center rounded-full ${
            isToday ? "outline-2 outline-offset-2 outline-accent" : ""
          }`;
          const day = (
            <>
              <span className="tabular-nums">{date.getDate()}</span>
              {done.length === 0 ? (
                <span className={`panel ${circle}`} />
              ) : share >= 1 ? (
                <span className={`bg-text text-bg ${circle}`}>
                  <Icon name="check" className="size-6" />
                </span>
              ) : (
                <span className={`text-text ${circle}`}>
                  <Ring value={share} stroke={10} className="size-10" />
                </span>
              )}
              {date.toLocaleDateString(undefined, { weekday: "narrow" })}
            </>
          );
          const column = `flex flex-col items-center gap-1.5 ${isToday ? "text-text" : ""}`;
          return done.length === 0 ? (
            <div key={key} aria-hidden className={column}>
              {day}
            </div>
          ) : (
            <a
              key={key}
              href={`#day/${key}`}
              aria-label={`${date.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}: ${done
                .map(({ name, detail }) => `${name}, ${detail}`)
                .join(". ")}`}
              className={`touch-manipulation ${column}`}
            >
              {day}
            </a>
          );
        })}
      </div>
    </section>
  );
}
