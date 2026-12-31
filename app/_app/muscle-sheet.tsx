"use client";

import type { Exercise } from "@/lib/db/types";
import { listMuscles, targetsOf, type Targets } from "@/lib/muscles";
import { BodyMap } from "./body-map";
import { Sheet } from "./ui";

/** What the two colours mean, with the muscles named so colour is never the only clue. */
export function MuscleKey({ targets }: { targets: Targets }) {
  const rows = [
    { label: "Main", muscles: targets.main, dot: "bg-accent" },
    { label: "Also works", muscles: targets.also, dot: "bg-accent-soft" },
  ].filter((row) => row.muscles.length > 0);
  return (
    // The drawing already reads this out.
    <ul aria-hidden className="mt-4 flex flex-col gap-1.5">
      {rows.map(({ label, muscles, dot }) => (
        <li key={label} className="flex gap-2.5">
          <span className={`mt-1.5 size-3 shrink-0 rounded-full ${dot}`} />
          <span>
            <span className="text-muted">{label}:</span> {listMuscles(muscles)}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function MuscleSheet({ exercise, onClose }: { exercise: Exercise; onClose: () => void }) {
  const targets = targetsOf([exercise]);
  return (
    <Sheet title={exercise.name} onClose={onClose}>
      <BodyMap targets={targets} className="h-80" />
      <MuscleKey targets={targets} />
    </Sheet>
  );
}
