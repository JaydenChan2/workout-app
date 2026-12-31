"use client";

import { useEffect, useState } from "react";
import { discardEmptyWorkout, finishWorkout } from "@/lib/db/actions";
import { isDone } from "@/lib/workout/plan";
import { go } from "./hooks";
import { useSession } from "./session";
import { Scale } from "./ui";
import { setsFor, useActiveWorkout } from "./workout";

export function FinishScreen() {
  const { db, runner } = useSession();
  const active = useActiveWorkout();
  const [effort, setEffort] = useState<number | null>(null);
  const [painNote, setPainNote] = useState("");
  useEffect(() => {
    if (active === null) go("");
  }, [active]);
  if (!active) return null;

  const { workout, sets } = active;
  const unfinished = (workout.plan ?? []).filter(
    (item) => !isDone(item, setsFor(sets, item.exercise_id).length),
  ).length;
  // Leaving is handled by the effect above, once the workout is no longer active.
  const leave = async (change: Promise<void>) => {
    await change;
    void runner.run();
  };

  const back = (
    <a href="#workout" className="-ml-2 flex min-h-12 w-fit items-center px-2 font-semibold text-muted">
      Back to workout
    </a>
  );

  if (sets.length === 0) {
    return (
      <main className="screen">
        {back}
        <h1 className="mt-2 text-4xl font-bold">Nothing logged yet</h1>
        <p className="mt-3 text-lg text-muted">
          If you started this by mistake, discard it. Your next workout stays the same.
        </p>
        <button
          type="button"
          onClick={() => void leave(discardEmptyWorkout(db, workout.id))}
          className="btn mt-auto border border-danger text-danger"
        >
          Discard workout
        </button>
      </main>
    );
  }

  return (
    <main className="screen">
      {back}
      <h1 className="mt-2 text-4xl font-bold">Finish workout</h1>
      <p className="mt-2 text-lg text-muted">
        {sets.length} {sets.length === 1 ? "set" : "sets"} logged.
        {unfinished > 0 &&
          ` ${unfinished} ${unfinished === 1 ? "exercise isn't" : "exercises aren't"} finished.`}
      </p>
      <div className="mt-8">
        <Scale
          label="How hard was that?"
          hint="10 is everything you had"
          from={1}
          to={10}
          value={effort}
          onChange={setEffort}
        />
      </div>
      <label className="mt-8 flex flex-col gap-2 font-semibold">
        Any pain? (optional, only you see this)
        <textarea
          value={painNote}
          onChange={(event) => setPainNote(event.target.value)}
          rows={3}
          maxLength={500}
          placeholder="Where, and on which exercise"
          className="w-full rounded-xl border border-line bg-surface p-4 text-lg font-normal placeholder:text-muted"
        />
      </label>
      {painNote.trim() && (
        <p role="status" className="card mt-4 text-lg">
          Stop or swap the exercise that caused it. If the pain continues, see a professional.
        </p>
      )}
      <div className="mt-auto pt-8">
        <button
          type="button"
          onClick={() => void leave(finishWorkout(db, workout.id, { effort, painNote }))}
          className="btn min-h-18 bg-accent text-xl text-on-accent"
        >
          Save workout
        </button>
      </div>
    </main>
  );
}
