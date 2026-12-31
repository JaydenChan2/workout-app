import type { Catalog, Workout } from "@/lib/db/types";
import { weekStart } from "@/lib/progress";
import { localDate } from "@/lib/workout/format";

/** A year of history is kept, so a longer streak can't be counted exactly. */
export const MAX_STREAK = 52;

export type Person = {
  active_split_id: number | null;
  workouts: Pick<Workout, "id" | "split_day_id" | "started_at" | "finished_at">[];
  /** Workouts with at least one set. Finishing an empty one doesn't count. */
  trained: Set<string>;
};
export type Week = { days: number; needed: number };

/** Training days in the week holding `date`, against the minimum of the split trained that week. */
export function weekFor(person: Person, catalog: Catalog, date: Date): Week {
  const start = weekStart(date);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7);
  const done = person.workouts
    .filter((w) => w.finished_at && person.trained.has(w.id))
    .filter((w) => {
      const at = Date.parse(w.started_at);
      return at >= start.getTime() && at < end.getTime();
    })
    .sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at));
  // The split comes from the workouts, so switching later doesn't rewrite old weeks.
  const trainedDay = catalog.split_days.find((d) => d.id === done.at(-1)?.split_day_id);
  const splitId = trainedDay?.split_id ?? person.active_split_id;
  return {
    // Two workouts in one day are one training day.
    days: new Set(done.map((w) => localDate(new Date(w.started_at)))).size,
    needed: catalog.splits.find((s) => s.id === splitId)?.min_days ?? 1,
  };
}

const hit = ({ days, needed }: Week) => days >= needed;

/** Weeks in a row where everyone hit their minimum. An unfinished week can add to it, never break it. */
export function sharedStreak(people: Person[], catalog: Catalog, now: Date): number {
  if (people.length < 2) return 0;
  const all = (date: Date) => people.every((person) => hit(weekFor(person, catalog, date)));
  let streak = all(now) ? 1 : 0;
  const week = weekStart(now);
  for (;;) {
    week.setDate(week.getDate() - 7);
    if (streak >= MAX_STREAK || !all(week)) return streak;
    streak += 1;
  }
}
