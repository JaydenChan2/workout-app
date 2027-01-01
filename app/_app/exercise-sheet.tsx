"use client";

import { useLiveQuery } from "dexie-react-hooks";
import type { Exercise, SetLog } from "@/lib/db/types";
import { cuesFor, demoLink } from "@/lib/exercise-guide";
import { targetsOf } from "@/lib/muscles";
import { buildLifts } from "@/lib/progress";
import { formatWeight } from "@/lib/workout/format";
import { BodyMap } from "./body-map";
import { formatDay } from "./line-chart";
import { MuscleKey } from "./muscle-sheet";
import { useSession } from "./session";
import { Sheet } from "./ui";

/** How to do it, what you did last, and what it works. */
export function ExerciseSheet({ exercise, onClose }: { exercise: Exercise; onClose: () => void }) {
  const { db } = useSession();
  const targets = targetsOf([exercise]);
  const cues = cuesFor(exercise);
  const sets = useLiveQuery(
    () =>
      db.set_logs
        .where("[exercise_id+logged_at]")
        .between([exercise.id, ""], [exercise.id, "\uffff"])
        .toArray(),
    [db, exercise.id],
  );
  return (
    <Sheet title={exercise.name} onClose={onClose}>
      {sets && <LastNumbers sets={sets} exercise={exercise} />}
      {cues.length > 0 && (
        <>
          <h3 className="mt-5 font-semibold">How to do it</h3>
          <ol className="mt-2 flex flex-col gap-2">
            {cues.map((cue, i) => (
              <li key={cue} className="flex gap-3">
                <span aria-hidden className="numeral w-4 shrink-0 text-xl text-muted">
                  {i + 1}
                </span>
                {cue}
              </li>
            ))}
          </ol>
        </>
      )}
      <a href={demoLink(exercise)} target="_blank" rel="noreferrer" className="btn mt-4 quiet">
        Watch a demo on YouTube
      </a>
      <BodyMap targets={targets} className="mt-6 h-64" />
      <MuscleKey targets={targets} />
    </Sheet>
  );
}

function LastNumbers({ sets, exercise }: { sets: SetLog[]; exercise: Exercise }) {
  const lift = buildLifts(sets)[0];
  const last = lift?.sessions.at(-1);
  if (!last) return <p className="text-muted">You haven&apos;t logged this one yet.</p>;
  const best = lift.sessions.reduce((a, b) =>
    b.bestWeight > a.bestWeight || (b.bestWeight === a.bestWeight && b.bestReps > a.bestReps) ? b : a,
  );
  const show = (weight: number, reps: number) => `${formatWeight(weight, exercise)} × ${reps}`;
  const rows = [
    {
      label: `Last time, ${formatDay(last.date)}`,
      value: sets
        .filter((set) => set.workout_id === last.workoutId)
        .sort((a, b) => a.set_number - b.set_number)
        .map((set) => show(set.weight_lb, set.reps))
        .join(", "),
    },
    { label: "Heaviest", value: show(best.bestWeight, best.bestReps) },
  ];
  return (
    <dl className="flex flex-col gap-3">
      {rows.map(({ label, value }) => (
        <div key={label}>
          <dt className="text-muted">{label}</dt>
          <dd className="text-lg font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
