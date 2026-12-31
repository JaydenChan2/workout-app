"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { skipDay, startWorkout } from "@/lib/db/actions";
import type { SplitDay, Workout } from "@/lib/db/types";
import { formatReps, localDate } from "@/lib/workout/format";
import { buildPlan, daysOf, lastFinished, nextDay, shouldGoLighter } from "@/lib/workout/plan";
import { LighterWeekNote, useHistory } from "./history";
import { go } from "./hooks";
import { useSession } from "./session";
import { Icon, Pips, Scale, Sheet, SyncBadge } from "./ui";
import { WeekStrip } from "./week-strip";

export function TodayScreen() {
  const { db, catalog, profile } = useSession();
  const data = useLiveQuery(
    async () => ({
      workouts: await db.workouts.toArray(),
      skipped: await db.getMeta("skipped"),
    }),
    [db],
  );
  const split = catalog.splits.find((s) => s.id === profile.active_split_id);

  if (!split) {
    return (
      <main className="screen">
        <h1 className="title">Today</h1>
        <p className="mt-3 text-lg text-muted">Pick a split to see your workouts.</p>
        <a href="#splits" className="btn mt-8 bg-accent text-on-accent">
          Choose a split
        </a>
      </main>
    );
  }
  if (!data) return null;

  const active = data.workouts.find((workout) => !workout.finished_at);
  if (active) return <ResumeCard workout={active} />;

  const days = daysOf(catalog, split.id);
  const last = lastFinished(data.workouts, days);
  const skipped =
    data.skipped?.splitId === split.id && data.skipped.afterWorkoutId === (last?.id ?? null)
      ? data.skipped.dayIds
      : [];
  const next = nextDay(days, last?.split_day_id ?? null, skipped);
  if (!next) return null;
  return (
    <DayView
      key={next.id}
      next={next}
      days={days}
      splitName={split.name}
      onSkip={() => void skipDay(db, split.id, next.id, last?.id ?? null)}
    />
  );
}

function ResumeCard({ workout }: { workout: Workout }) {
  const { db, catalog } = useSession();
  const day = catalog.split_days.find((d) => d.id === workout.split_day_id);
  const started = new Date(workout.started_at).toLocaleString(undefined, {
    weekday: "long",
    hour: "numeric",
    minute: "2-digit",
  });
  const sets = useLiveQuery(
    () => db.set_logs.where({ workout_id: workout.id }).toArray(),
    [db, workout.id],
  );
  return (
    <main className="screen pb-(--tabs-space)">
      <div className="flex min-h-12 items-center justify-between gap-4">
        <p className="text-muted">Since {started}</p>
        <SyncBadge />
      </div>
      <h1 className="title">{day?.name ?? "Workout"}</h1>
      <ul className="card mt-5 divide-y divide-line/30 py-2">
        {(workout.plan ?? []).map((item) => {
          const done = sets?.filter((set) => set.exercise_id === item.exercise_id).length ?? 0;
          return (
            <li key={item.exercise_id} className="flex items-center justify-between gap-4 py-3">
              <span className="text-lg">
                {catalog.exercises.find((e) => e.id === item.exercise_id)?.name}
              </span>
              <span className="flex shrink-0 items-center gap-3 text-muted tabular-nums">
                <Pips done={done} total={item.sets} />
                {done}/{item.sets}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+var(--tabs-h))] mt-auto bg-bg pt-4 pb-3">
        <button
          type="button"
          onClick={() => go("workout")}
          className="btn min-h-18 bg-accent text-xl text-on-accent"
        >
          Resume workout
        </button>
      </div>
    </main>
  );
}

function DayView({
  next,
  days,
  splitName,
  onSkip,
}: {
  next: SplitDay;
  days: SplitDay[];
  splitName: string;
  onSkip: () => void;
}) {
  const { db, catalog, runner } = useSession();
  const history = useHistory();
  const [pickedId, setPickedId] = useState(next.id);
  const [picking, setPicking] = useState(false);
  const [sleep, setSleep] = useState<number | null>(null);
  const [soreness, setSoreness] = useState<number | null>(null);
  const [lighter, setLighter] = useState(false);

  const day = days.find((d) => d.id === pickedId) ?? next;
  const suggestLighter = shouldGoLighter(sleep, soreness);
  const plan = buildPlan(catalog, day.id, suggestLighter && lighter);

  async function start() {
    await startWorkout(db, { dayId: day.id, plan, sleep, soreness, today: localDate() });
    void runner.run();
    go("workout");
  }

  return (
    <main className="screen pb-(--tabs-space)">
      <div className="flex min-h-12 items-center justify-between gap-4">
        <p className="text-muted">{splitName}</p>
        <SyncBadge />
      </div>
      <h1 className="title">{day.name}</h1>
      {day.is_optional && <p className="mt-1 text-lg text-muted">Optional day</p>}
      <p className="mt-2 text-lg text-muted">
        {plan.length} exercises, {plan.reduce((sum, item) => sum + item.sets, 0)} sets
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setPicking(true)}
          className="quiet flex min-h-12 items-center gap-2 rounded-xl pr-3 pl-4 font-semibold"
        >
          Pick another day
          <Icon name="down" className="size-5" />
        </button>
        {day.is_optional && day.id === next.id && (
          <button
            type="button"
            onClick={onSkip}
            className="quiet min-h-12 rounded-xl px-4 font-semibold"
          >
            Skip this one
          </button>
        )}
      </div>

      <WeekStrip />
      {history?.lighterWeek && <LighterWeekNote exerciseIds={history.lighterWeek} />}

      <ol className="card divide-y divide-line/30 py-2">
        {plan.map((item) => (
          <li key={item.exercise_id} className="flex justify-between gap-4 py-3 text-lg">
            <span>{catalog.exercises.find((e) => e.id === item.exercise_id)?.name}</span>
            <span className="shrink-0 text-muted tabular-nums">
              {item.sets} × {formatReps(item.rep_min, item.rep_max)}
            </span>
          </li>
        ))}
      </ol>

      <section className="card mt-4 flex flex-col gap-5" aria-label="Check-in">
        <Scale label="How did you sleep?" hint="Optional. 5 is great" from={1} to={5} value={sleep} onChange={setSleep} />
        <Scale label="How sore are you?" hint="Optional. 5 is wrecked" from={1} to={5} value={soreness} onChange={setSoreness} />
        {suggestLighter && (
          <div className="card">
            <p className="text-lg">Rough night and sore. Try one fewer set per exercise today?</p>
            <button
              type="button"
              aria-pressed={lighter}
              onClick={() => setLighter(!lighter)}
              className="btn mt-3 quiet aria-pressed:border-accent aria-pressed:text-accent"
            >
              {lighter ? "One fewer set is on" : "Do one fewer set"}
            </button>
          </div>
        )}
      </section>

      <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+var(--tabs-h))] mt-auto bg-bg pt-4 pb-3">
        <button type="button" onClick={start} className="btn min-h-18 bg-accent text-xl text-on-accent">
          Start workout
        </button>
      </div>

      {picking && (
        <Sheet title="Pick a day" onClose={() => setPicking(false)}>
          <ul className="flex flex-col gap-2">
            {days.map((d) => (
              <li key={d.id}>
                <button
                  type="button"
                  onClick={() => {
                    setPickedId(d.id);
                    setPicking(false);
                  }}
                  className={`btn quiet justify-between ${d.id === day.id ? "text-accent" : ""}`}
                >
                  {d.name}
                  <span className="text-base font-normal text-muted">
                    {d.id === next.id ? "Next up" : d.is_optional ? "Optional" : ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
    </main>
  );
}
