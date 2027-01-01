"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { skipDay, startWorkout } from "@/lib/db/actions";
import type { Exercise, PlanItem, SplitDay, Workout } from "@/lib/db/types";
import { targetsOf } from "@/lib/muscles";
import { formatReps, localDate } from "@/lib/workout/format";
import {
  buildPlan,
  completion,
  daysOf,
  lastFinished,
  nextDay,
  shouldGoLighter,
} from "@/lib/workout/plan";
import { CoachLink } from "./coach-link";
import { ExerciseSheet } from "./exercise-sheet";
import { LighterWeekNote, useHistory } from "./history";
import { BodyMap, MuscleThumb } from "./body-map";
import { go, useToday } from "./hooks";
import { MuscleKey } from "./muscle-sheet";
import { ReopenButton } from "./past";
import { useSession } from "./session";
import { finishedSessions, type FinishedSession } from "./sessions";
import { Icon, Ring, Scale, Sheet, SyncBadge, Tiles } from "./ui";
import { WeekStrip } from "./week-strip";

export function TodayScreen() {
  const { db, catalog, profile, guest } = useSession();
  const today = useToday();
  const [ahead, setAhead] = useState(false);
  const data = useLiveQuery(
    async () => ({
      workouts: await db.workouts.toArray(),
      sets: await db.set_logs.toArray(),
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
        {guest && (
          <p className="mt-3 text-muted">
            No account needed. Everything stays on this device, so on a phone, add this page to your
            home screen before you start.
          </p>
        )}
        <a href="#splits" className="btn mt-8 primary">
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
  const done = finishedSessions(data.workouts, data.sets, catalog).find((s) => s.date === today);
  if (done && !ahead) return <DoneView session={done} next={next} onAhead={() => setAhead(true)} />;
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
  const at = new Date(workout.started_at);
  const started = at.toLocaleString(undefined, {
    // Only worth saying if it's been open since another day.
    weekday: localDate(at) === localDate() ? undefined : "short",
    hour: "numeric",
    minute: "2-digit",
  });
  const sets = useLiveQuery(
    () => db.set_logs.where({ workout_id: workout.id }).toArray(),
    [db, workout.id],
  );
  const plan = workout.plan ?? [];
  const stale = localDate(at) !== localDate() && Boolean(sets?.length);
  const logged = (item: PlanItem) =>
    sets?.filter((set) => set.exercise_id === item.exercise_id).length ?? 0;
  const targets = targetsOf(
    catalog.exercises.filter((e) => plan.some((item) => item.exercise_id === e.id)),
  );
  const { done: finished, total } = completion(plan, sets ?? []);
  return (
    <main className="screen aura relative pb-(--tabs-space)">
      <Header />
      <div className="mt-5 lg:mt-8 lg:grid lg:grid-cols-[3fr_2fr] lg:items-start lg:gap-6">
      <section className="card sheen pb-2" aria-label="Workout in progress">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-[2rem] leading-tight tracking-tight">{day?.name ?? "Workout"}</h2>
            <p className="mt-1 text-muted">Started {started}</p>
          </div>
          <Ring value={total ? finished / total : 0} className="size-24">
            <p className="text-center text-sm leading-tight text-muted">
              <span className="numeral block text-3xl text-text">{finished}</span>
              of {total} sets
            </p>
          </Ring>
        </div>
        <ul className="mt-2 divide-y divide-line/20">
          {plan.map((item) => {
            const done = logged(item);
            return (
              <li key={item.exercise_id} className="flex min-h-13 items-center justify-between gap-4 py-2">
                <span>
                  {catalog.exercises.find((e) => e.id === item.exercise_id)?.name}
                </span>
                <span className="flex shrink-0 items-center gap-2 text-muted tabular-nums">
                  {done >= item.sets && <Icon name="check" className="size-5 text-accent" />}
                  {done} of {item.sets}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
      <section className="card hidden lg:block" aria-label="Muscles in this workout">
        <h2 className="heading">Muscles</h2>
        <BodyMap targets={targets} className="mt-5 h-72" />
        <MuscleKey targets={targets} />
      </section>
      </div>
      <div className="dock bottom-[calc(env(safe-area-inset-bottom)+var(--tabs-h))] pb-3 lg:absolute lg:top-11 lg:right-10 lg:bottom-auto lg:w-60 lg:bg-none lg:p-0">
        <button
          type="button"
          onClick={() => go("workout")}
          className="btn min-h-18 text-xl primary"
        >
          Resume workout
        </button>
        {stale && (
          <a href="#finish" className="btn mt-2 quiet">
            Save it and move on
          </a>
        )}
      </div>
    </main>
  );
}

function Header() {
  useToday(); // Redraws at midnight.
  return (
    <header>
      <p className="font-medium">
        <span aria-hidden>✦</span>{" "}
        {new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
      </p>
      <h1 className="title mt-1">Today</h1>
      <SyncBadge />
    </header>
  );
}

/** After today's workout: what you did, then what's next. Starting another stays out of the way. */
function DoneView({
  session,
  next,
  onAhead,
}: {
  session: FinishedSession;
  next: SplitDay;
  onAhead: () => void;
}) {
  const { catalog } = useSession();
  const plan = buildPlan(catalog, next.id);
  const exercises = (ids: number[]) => catalog.exercises.filter((e) => ids.includes(e.id));
  const { sets } = session;
  const trained = exercises(sets.map((set) => set.exercise_id));
  const partway = session.share < 1;
  const volume = sets.reduce((sum, set) => sum + Math.max(0, set.weight_lb) * set.reps, 0);
  return (
    <main className="screen aura pb-(--tabs-space)">
      <Header />
      <div className="lg:max-w-2xl">
        <WeekStrip />
      </div>
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6">
        <section className="card sheen" aria-label="Today's workout">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-[2rem] leading-tight tracking-tight">
                {partway ? "Saved partway" : "Done for today"}
              </h2>
              <p className="mt-1 text-lg text-muted">{session.name}</p>
            </div>
            <Ring value={session.share} className="size-24">
              {partway ? (
                <p className="text-center text-sm leading-tight text-muted">
                  <span className="numeral block text-3xl text-text">{session.done}</span>
                  of {session.total} sets
                </p>
              ) : (
                <Icon name="check" className="size-10" />
              )}
            </Ring>
          </div>
          <div className="mt-5">
            <Tiles
              items={[
                { icon: "today", text: `${trained.length} ${trained.length === 1 ? "exercise" : "exercises"}` },
                { icon: "sets", text: `${sets.length} ${sets.length === 1 ? "set" : "sets"}` },
                { icon: "progress", text: `${Math.round(volume).toLocaleString()} lb` },
              ]}
            />
          </div>
          <MuscleKey targets={targetsOf(trained)} />
          <ReopenButton session={session} />
          <a href={`#day/${session.date}`} className="btn mt-3 quiet">
            See or edit your sets
          </a>
        </section>
        <section className="card" aria-label="Next up">
          <p className="tag">Next up</p>
          <div className="flex items-end justify-between gap-2">
            <div className="min-w-0 pt-4">
              <h2 className="text-[2rem] leading-tight tracking-tight">{next.name}</h2>
              <p className="mt-1 text-muted">
                {next.is_optional && "Optional, "}
                {plan.length} exercises, {plan.reduce((sum, item) => sum + item.sets, 0)} sets
              </p>
            </div>
            <BodyMap
              targets={targetsOf(exercises(plan.map((item) => item.exercise_id)))}
              className="-mt-6 h-32 shrink-0"
            />
          </div>
          <button type="button" onClick={onAhead} className="btn mt-4 quiet">
            See {next.name}
          </button>
        </section>
        <CoachLink />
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
  const [showing, setShowing] = useState<Exercise | null>(null);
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

  const exercisesOf = (items: PlanItem[]) =>
    items.flatMap((item) => catalog.exercises.find((e) => e.id === item.exercise_id) ?? []);
  const targets = targetsOf(exercisesOf(plan));

  return (
    <main className="screen aura relative pb-(--tabs-space)">
      <Header />
      <div className="lg:max-w-2xl">
        <WeekStrip />
      </div>
        <div className="lg:grid lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-6">
          <div>
          {history?.lighterWeek && <LighterWeekNote exerciseIds={history.lighterWeek} />}
          <section className="card sheen" aria-label="Today's workout">
            <p className="tag">{splitName}</p>
            <div className="flex items-end justify-between gap-2">
              <div className="min-w-0 pt-4">
                <h2 className="text-[2rem] leading-tight tracking-tight">{day.name}</h2>
                {day.is_optional && <p className="mt-1 text-muted">Optional day</p>}
              </div>
              <BodyMap targets={targets} className="-mt-6 h-40 shrink-0" />
            </div>
            <MuscleKey targets={targets} />
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setPicking(true)}
                className="quiet flex min-h-12 items-center gap-2 rounded-xl pr-3 pl-4 font-semibold"
              >
                Pick another day
                <Icon name="down" className="size-5" />
              </button>
              {day.is_optional && day.id === next.id && (
                <button type="button" onClick={onSkip} className="quiet min-h-12 rounded-xl px-4 font-semibold">
                  Skip this one
                </button>
              )}
            </div>
          </section>

          </div>
          <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <h3 className="heading mt-7 mb-3 lg:mt-0">Exercises</h3>
          <Tiles
            items={[
              { icon: "today", text: `${plan.length} exercises` },
              { icon: "sets", text: `${plan.reduce((sum, item) => sum + item.sets, 0)} sets` },
              { icon: "target", text: `${targets.main.length} muscles` },
            ]}
          />
          <ol className="mt-2.5 flex flex-col gap-2.5">
            {plan.map((item) => {
              const exercise = catalog.exercises.find((e) => e.id === item.exercise_id);
              if (!exercise) return null;
              return (
                <li key={item.exercise_id}>
                  <button
                    type="button"
                    onClick={() => setShowing(exercise)}
                    className="flex w-full touch-manipulation items-center justify-between gap-4 rounded-2xl panel py-2.5 pr-2.5 pl-4 text-left"
                  >
                    <span className="min-w-0">
                      <span className="block text-lg leading-snug font-semibold">{exercise.name}</span>
                      <span className="mt-1 block text-muted tabular-nums">
                        {item.sets} × {formatReps(item.rep_min, item.rep_max)}
                      </span>
                    </span>
                    <MuscleThumb targets={targetsOf([exercise])} className="size-18" />
                  </button>
                </li>
              );
            })}
          </ol>
          </div>

      <section className="card mt-7 flex flex-col gap-5" aria-label="Check-in">
        <Scale label="How did you sleep?" hint="Optional. 5 is great" from={1} to={5} value={sleep} onChange={setSleep} />
        <Scale label="How sore are you?" hint="Optional. 5 is wrecked" from={1} to={5} value={soreness} onChange={setSoreness} />
        {suggestLighter && (
          <div className="card">
            <p className="text-lg">Rough night and sore. Try one fewer set per exercise today?</p>
            <button
              type="button"
              aria-pressed={lighter}
              onClick={() => setLighter(!lighter)}
              className="btn mt-3 quiet aria-pressed:bg-text aria-pressed:text-bg"
            >
              {lighter ? "One fewer set is on" : "Do one fewer set"}
            </button>
          </div>
        )}
      </section>
      <div className="mt-4 lg:col-span-2">
        <CoachLink />
      </div>
        </div>

      <div className="dock bottom-[calc(env(safe-area-inset-bottom)+var(--tabs-h))] pb-3 lg:absolute lg:top-11 lg:right-10 lg:bottom-auto lg:w-60 lg:bg-none lg:p-0">
        <button type="button" onClick={start} className="btn min-h-18 text-xl primary">
          Start workout
        </button>
      </div>

      {showing && <ExerciseSheet exercise={showing} onClose={() => setShowing(null)} />}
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
                  className={`btn justify-between ${d.id === day.id ? "bg-text text-bg" : "quiet"}`}
                >
                  {d.name}
                  <span className="text-base font-normal opacity-70">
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
