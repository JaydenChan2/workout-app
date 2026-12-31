"use client";

import { targetsOf } from "@/lib/muscles";
import { hardSetsByMuscle, weekStart } from "@/lib/progress";
import { BodyMap } from "./body-map";
import { useHistory } from "./history";
import { MuscleKey } from "./muscle-sheet";
import { useSession } from "./session";
import { Icon, Tiles } from "./ui";

/** The week so far: what was trained and where it landed. */
export function WeekStats() {
  const { catalog } = useSession();
  const history = useHistory();
  if (!history) return null;
  const from = weekStart(history.now).getTime();
  const sets = history.sets.filter((set) => Date.parse(set.logged_at) >= from);
  const targets = targetsOf(catalog.exercises.filter((e) => sets.some((set) => set.exercise_id === e.id)));
  const hard = hardSetsByMuscle(sets, catalog, history.now).reduce((sum, week) => sum + week.thisWeek, 0);
  const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
  return (
    <div className="flex flex-col gap-2.5 lg:gap-5">
      <Tiles
        items={[
          { icon: "sets", text: plural(sets.length, "set") },
          { icon: "progress", text: plural(hard, "hard set") },
          { icon: "target", text: plural(targets.main.length, "muscle") },
        ]}
      />
      <section className="card" aria-label="Muscles this week">
        <h2 className="heading">Muscles this week</h2>
        {sets.length === 0 ? (
          <p className="mt-1 text-muted">Log a set and the muscles you train light up here.</p>
        ) : null}
        <BodyMap targets={targets} className="mt-4 h-64 lg:h-80" />
        <MuscleKey targets={targets} />
      </section>
      <a href="#progress" className="card flex min-h-16 items-center justify-between gap-4 text-lg font-semibold">
        See all progress
        <Icon name="next" className="size-6 text-muted" />
      </a>
    </div>
  );
}
