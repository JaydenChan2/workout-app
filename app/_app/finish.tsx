"use client";

import { useEffect, useState } from "react";
import { discardEmptyWorkout, finishWorkout } from "@/lib/db/actions";
import { targetsOf } from "@/lib/muscles";
import { completion, daysOf, nextDay } from "@/lib/workout/plan";
import { go } from "./hooks";
import { BodyMap } from "./body-map";
import { MuscleKey } from "./muscle-sheet";
import { PainAdvice } from "./pain-advice";
import { useSession } from "./session";
import { BackLink, Icon, Ring, Scale } from "./ui";
import { useActiveWorkout } from "./workout";

export function FinishScreen() {
  const { db, runner, catalog } = useSession();
  const active = useActiveWorkout();
  const [effort, setEffort] = useState<number | null>(null);
  const [painNote, setPainNote] = useState("");
  useEffect(() => {
    if (active === null) go("");
  }, [active]);
  if (!active) return null;

  const { workout, sets } = active;
  const { done, total, unfinished } = completion(workout.plan, sets);
  const split = catalog.split_days.find((d) => d.id === workout.split_day_id)?.split_id ?? null;
  const upNext = nextDay(daysOf(catalog, split), workout.split_day_id);
  const trained = catalog.exercises.filter((e) => sets.some((set) => set.exercise_id === e.id));
  const worked = targetsOf(trained);
  const last = Math.max(...sets.map((set) => Date.parse(set.logged_at)));
  const minutes = Math.round((last - Date.parse(workout.started_at)) / 60_000);
  const summary = [
    // Left open overnight, the gap would say nothing about the workout.
    ["Time", minutes > 240 ? "Not known" : `${Math.max(1, minutes)} min`],
    ["Sets", sets.length],
    ["Exercises", trained.length],
    ["Total reps", sets.reduce((sum, set) => sum + set.reps, 0)],
  ] as const;
  // Leaving is handled by the effect above, once the workout is no longer active.
  const leave = async (change: Promise<void>) => {
    await change;
    void runner.run();
  };

  const back = (
    <div className="col-span-full">
      <BackLink to="workout">Back to workout</BackLink>
    </div>
  );

  if (sets.length === 0) {
    return (
      <main className="screen">
        {back}
        <h1 className="mt-2 title">Nothing logged yet</h1>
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
    <main className="screen aura pb-0 lg:grid lg:max-w-5xl lg:grid-cols-2 lg:grid-rows-[auto_auto_auto_auto_auto_1fr] lg:gap-x-8">
      {back}
      <div className="relative col-span-full -mt-4 flex flex-col items-center pt-10 text-center">
        <Ring value={total ? done / total : 1} className="size-32">
          {unfinished ? (
            <p className="text-center text-muted">
              <span className="numeral block text-4xl text-text">{done}</span>
              of {total} sets
            </p>
          ) : (
            <Icon name="check" className="size-14" />
          )}
        </Ring>
        <h1 className="relative mt-7 title text-balance">{unfinished ? "Finish later or move on?" : "Training complete!"}</h1>
        {unfinished > 0 && (
          <>
            <p className="mt-1 text-lg text-balance text-muted">
              {unfinished} {unfinished === 1 ? "exercise isn't" : "exercises aren't"} finished. Keep
              this open to come back to, or save it as it is
              {upNext && ` and go to ${upNext.name} next`}.
            </p>
            <button
              type="button"
              onClick={() => {
                void db.meta.delete("rest");
                go("");
              }}
              className="btn mt-5 quiet lg:max-w-sm"
            >
              Finish later
            </button>
          </>
        )}
      </div>
      <section className="card mt-6 lg:row-span-4 lg:self-start" aria-label="Workout summary">
        <dl className="grid grid-cols-2 gap-4">
          {summary.map(([label, value]) => (
            <div key={label}>
              <dt className="text-muted">{label}</dt>
              <dd className="mt-0.5 text-xl font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        <BodyMap targets={worked} className="mt-5 h-52" />
        <MuscleKey targets={worked} />
      </section>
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
      <label className="col-start-1 mt-8 flex lg:col-start-2 flex-col gap-2 font-semibold">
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
        <PainAdvice className="card mt-4 lg:col-start-2" />
      )}
      <div className="dock bottom-0 lg:static lg:col-start-2 lg:mt-0 lg:bg-none pb-[calc(env(safe-area-inset-bottom)+1rem)]">
        <button
          type="button"
          onClick={() => void leave(finishWorkout(db, workout.id, { effort, painNote }))}
          className="btn min-h-18 text-xl primary"
        >
          {unfinished ? "Save and move on" : "Save workout"}
        </button>
      </div>
    </main>
  );
}
