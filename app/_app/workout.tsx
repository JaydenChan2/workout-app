"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useRef, useState } from "react";
import { deleteSet, logSet, recentSessions, swapExercise, updateSet } from "@/lib/db/actions";
import type { Exercise, PlanItem, SetLog, Workout } from "@/lib/db/types";
import { nextSet, type NextSet, type PastSession } from "@/lib/progression";
import {
  canBeAssisted,
  clampReps,
  clampWeight,
  formatReps,
  formatRir,
  formatWeight,
  isBodyweight,
} from "@/lib/workout/format";
import { targetsOf } from "@/lib/muscles";
import { isDone } from "@/lib/workout/plan";
import { formatClock, secondsLeft } from "@/lib/workout/timer";
import { go, useNow, useWakeLock } from "./hooks";
import { MuscleThumb } from "./body-map";
import { ExerciseSheet } from "./exercise-sheet";
import { useSession } from "./session";
import type { Saved } from "./confirm-sheet";
import { SwapSheet } from "./swap-sheet";
import { TypeSheet } from "./type-sheet";
import { BackLink, Icon, Scale, Sheet, Stepper, SyncBadge } from "./ui";
import { useVoice, VoiceSheets } from "./voice";

export function useActiveWorkout() {
  const { db } = useSession();
  return useLiveQuery(async () => {
    const workout = await db.workouts.filter((w) => !w.finished_at).first();
    if (!workout) return null;
    const sets = await db.set_logs.where({ workout_id: workout.id }).sortBy("set_number");
    return { workout, sets, recent: await recentSessions(db, workout) };
  }, [db]);
}

export const setsFor = (sets: SetLog[], exerciseId: number) =>
  sets.filter((set) => set.exercise_id === exerciseId);

export function WorkoutScreen() {
  const active = useActiveWorkout();
  useEffect(() => {
    if (active === null) go("");
  }, [active]);
  if (!active) return null;
  return <ActiveWorkout {...active} />;
}

function ActiveWorkout({
  workout,
  sets,
  recent,
}: {
  workout: Workout;
  sets: SetLog[];
  recent: Map<number, PastSession[]>;
}) {
  const { catalog, db, runner, guest } = useSession();
  const plan = workout.plan ?? [];
  const firstOpen = (items: PlanItem[]) =>
    items.findIndex((item) => !isDone(item, setsFor(sets, item.exercise_id).length));

  const [index, setIndex] = useState(() => Math.max(0, firstOpen(plan)));
  const [ratingId, setRatingId] = useState<string | null>(null);
  const [editing, setEditing] = useState<SetLog | null>(null);
  const [swapping, setSwapping] = useState(false);
  const [listing, setListing] = useState(false);
  const [showing, setShowing] = useState(false);
  const strip = useRef<HTMLElement>(null);
  /** The text the box opens with. Null while it's closed. */
  const [typing, setTyping] = useState<string | null>(null);
  // Follows an exercise by id, because saving typed sets can add one to the plan.
  const [jumpTo, setJumpTo] = useState<number | null>(null);
  const [extraAt, setExtraAt] = useState<string | null>(null);
  useWakeLock();

  const jumpIndex = jumpTo === null ? -1 : plan.findIndex((p) => p.exercise_id === jumpTo);
  const item = plan[jumpIndex >= 0 ? jumpIndex : Math.min(index, plan.length - 1)];
  const show = (i: number) => {
    setJumpTo(null);
    setIndex(i);
  };
  const itemId = item?.exercise_id;
  useEffect(() => {
    // Scrolls the strip only. scrollIntoView could move the whole page.
    const nav = strip.current;
    const button = nav?.querySelector<HTMLElement>("[aria-current]");
    if (nav && button) nav.scrollLeft = button.offsetLeft - (nav.clientWidth - button.clientWidth) / 2;
  }, [itemId]);
  const exercise = catalog.exercises.find((e) => e.id === item?.exercise_id);
  const voice = useVoice({
    today: catalog.exercises.filter((e) => plan.some((p) => p.exercise_id === e.id)),
    current: exercise,
    // Sets come in order, so the latest one wins.
    lastSets: new Map(sets.map((s) => [s.exercise_id, { weight: s.weight_lb, reps: s.reps }])),
  });
  if (!item || !exercise) return null;

  const today = setsFor(sets, exercise.id);
  const sessions = recent.get(exercise.id) ?? [];
  const next = nextSet({ item, exercise, today, sessions });
  const day = catalog.split_days.find((d) => d.id === workout.split_day_id);
  const position = `${exercise.id}-${today.length}`;
  const done = isDone(item, today.length);
  const nextIndex = firstOpen(plan);
  const rating = today.find((set) => set.id === ratingId);

  function showSaved({ exerciseId, setId, rated }: Saved) {
    setJumpTo(exerciseId);
    setExtraAt(null);
    // Same question as after a tapped set, unless they already gave the answer.
    setRatingId(rated ? null : setId);
  }

  async function rate(rir: number | null) {
    if (ratingId && rir !== null) {
      await updateSet(db, ratingId, { rir });
      void runner.run();
    }
    setRatingId(null);
  }

  return (
    <main className="screen pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-0 lg:grid lg:max-w-5xl lg:grid-cols-[minmax(0,1fr)_24rem] lg:grid-rows-[auto_auto_auto_auto_1fr] lg:gap-x-10 lg:pt-8">
      <header className="col-span-full flex items-center justify-between gap-3">
        <BackLink to="">Today</BackLink>
        <SyncBadge />
        <a href="#finish" className="quiet flex min-h-12 items-center rounded-xl px-4 font-semibold">
          Finish
        </a>
      </header>

      <nav ref={strip} aria-label="Exercises" className="col-span-full -mx-5 mt-2 flex overflow-x-auto px-4">
        {plan.map((planItem, i) => {
          const count = setsFor(sets, planItem.exercise_id).length;
          const complete = isDone(planItem, count);
          const name = catalog.exercises.find((e) => e.id === planItem.exercise_id)?.name;
          return (
            <button
              key={planItem.exercise_id}
              type="button"
              aria-label={`${name}${complete ? ", done" : ""}`}
              aria-current={planItem === item ? "step" : undefined}
              onClick={() => {
                show(i);
                setRatingId(null);
              }}
              className="numeral flex h-14 min-w-12 flex-1 flex-col items-center justify-center gap-1.5 px-1 text-2xl text-muted aria-[current]:text-text"
            >
              {complete ? <Icon name="check" className="size-6 text-accent" /> : i + 1}
              {/* Fills up as sets are logged. */}
              <span
                className={`h-1.5 w-full overflow-hidden rounded-full bg-raised ${
                  planItem === item ? "outline-2 outline-offset-2 outline-text" : ""
                }`}
              >
                <span
                  className="block h-full bg-accent"
                  style={{ width: `${complete ? 100 : Math.min(100, (count / planItem.sets) * 100)}%` }}
                />
              </span>
            </button>
          );
        })}
      </nav>

      <div className="mt-2 flex items-center justify-between gap-2">
        <button
          type="button"
          aria-label={`All exercises, ${plan.indexOf(item) + 1} of ${plan.length}`}
          onClick={() => setListing(true)}
          className="flex min-h-12 items-center gap-1 pr-2 font-semibold text-muted tabular-nums"
        >
          {plan.indexOf(item) + 1} of {plan.length}
          <Icon name="down" className="size-5" />
        </button>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTyping("")}
            className="quiet min-h-12 rounded-xl px-4 font-semibold"
          >
            Type it
          </button>
          {!item.ended && (
            <button
              type="button"
              onClick={() => setSwapping(true)}
              className="quiet min-h-12 rounded-xl px-4 font-semibold"
            >
              Swap
            </button>
          )}
        </div>
      </div>
      <div className="mt-2 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="title text-[1.875rem] text-balance">{exercise.name}</h1>
          <p className="mt-1 text-muted">
            {item.sets} {item.sets === 1 ? "set" : "sets"} of {formatReps(item.rep_min, item.rep_max)}{" "}
            reps, rest {formatClock(item.rest_seconds)}
          </p>
        </div>
        <button
          type="button"
          aria-label={`How to do ${exercise.name}`}
          onClick={() => setShowing(true)}
          className="shrink-0 touch-manipulation rounded-2xl panel p-1.5"
        >
          <MuscleThumb targets={targetsOf([exercise])} className="size-18" />
        </button>
      </div>

      <SetTable
        exercise={exercise}
        rows={Math.max(item.ended ? 0 : item.sets, today.length)}
        today={today}
        previous={sessions[0]?.sets ?? []}
        onEdit={setEditing}
      />

      <div className="sticky bottom-0 -mx-5 mt-auto rounded-t-3xl bg-surface px-5 pt-4 lg:static lg:col-start-2 lg:row-span-3 lg:row-start-3 lg:mx-0 lg:mt-4 lg:self-start lg:rounded-3xl lg:pb-5 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">
        <RestBar workoutId={workout.id} />
        {rating ? (
          <RatePanel onRate={rate} />
        ) : done && extraAt !== position ? (
          <div className="flex flex-col gap-3">
            {!item.ended && (
              <button
                type="button"
                onClick={() => setExtraAt(position)}
                className="btn quiet"
              >
                Add another set
              </button>
            )}
            <button
              type="button"
              onClick={() => (nextIndex < 0 ? go("finish") : show(nextIndex))}
              className="btn min-h-18 text-xl primary"
            >
              {nextIndex < 0 ? "Finish workout" : "Next exercise"}
            </button>
          </div>
        ) : (
          <LogPanel
            // Also starts over if the rating or an edit changes the suggestion.
            key={`${position}-${next.weight}-${next.reps}`}
            exercise={exercise}
            start={next}
            setNumber={today.length + 1}
            onSpeak={guest ? null : voice.start}
            onLog={async (weight, reps) => {
              const id = await logSet(db, {
                workoutId: workout.id,
                exerciseId: exercise.id,
                weight,
                reps,
                restSeconds: item.rest_seconds,
              });
              setRatingId(id);
              setExtraAt(null);
              void runner.run();
            }}
          />
        )}
      </div>

      {editing && (
        <EditSheet key={editing.id} set={editing} exercise={exercise} onClose={() => setEditing(null)} />
      )}
      {typing !== null && (
        <TypeSheet
          workoutId={workout.id}
          current={exercise}
          start={typing}
          onClose={() => setTyping(null)}
          onSaved={showSaved}
        />
      )}
      <VoiceSheets voice={voice} workoutId={workout.id} onType={setTyping} onSaved={showSaved} />
      {showing && <ExerciseSheet exercise={exercise} onClose={() => setShowing(false)} />}
      {listing && (
        <Sheet title={day?.name ?? "Exercises"} onClose={() => setListing(false)}>
          <ul className="flex flex-col gap-2">
            {plan.map((planItem, i) => {
              const count = setsFor(sets, planItem.exercise_id).length;
              return (
                <li key={planItem.exercise_id}>
                  <button
                    type="button"
                    aria-current={planItem === item ? "step" : undefined}
                    onClick={() => {
                      show(i);
                      setRatingId(null);
                      setListing(false);
                    }}
                    className="btn quiet justify-between gap-4 py-2 text-left aria-[current]:bg-text aria-[current]:text-bg"
                  >
                    {catalog.exercises.find((e) => e.id === planItem.exercise_id)?.name}
                    <span className="flex shrink-0 items-center gap-1 text-base font-normal opacity-75 tabular-nums">
                      {isDone(planItem, count) && <Icon name="check" className="size-5" />}
                      {count} of {planItem.sets}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Sheet>
      )}
      {swapping && (
        <SwapSheet
          exercise={exercise}
          plan={plan}
          onClose={() => setSwapping(false)}
          onSwap={async (newId) => {
            await swapExercise(db, workout.id, exercise.id, newId);
            // With sets already done, the original keeps its place and the swap follows it.
            show(plan.indexOf(item) + (today.length ? 1 : 0));
            setRatingId(null);
            setSwapping(false);
            void runner.run();
          }}
        />
      )}
    </main>
  );
}

function SetTable({
  exercise,
  rows,
  today,
  previous,
  onEdit,
}: {
  exercise: Exercise;
  rows: number;
  today: SetLog[];
  previous: PastSession["sets"];
  onEdit: (set: SetLog) => void;
}) {
  const text = (set: PastSession["sets"][number]) => `${formatWeight(set.weight_lb, exercise)} × ${set.reps}`;
  return (
    <table className="mt-2 mb-4 w-full self-start border-collapse text-left tabular-nums">
      <thead className="text-muted">
        <tr>
          <th className="w-12 pb-1 font-semibold">Set</th>
          <th className="pb-1 font-semibold">Last time</th>
          <th className="pb-1 pl-3 font-semibold">Today</th>
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: rows }, (_, i) => {
          const now = today[i];
          const before = previous[i];
          return (
            <tr key={now?.id ?? i} className="border-t border-line/30">
              <td>
                <span
                  className={`numeral flex size-8 items-center justify-center rounded-lg text-xl ${
                    i === today.length ? "bg-text text-bg" : "text-muted"
                  }`}
                >
                  {i + 1}
                </span>
              </td>
              <td className="py-2 text-lg text-muted">
                {before ? text(before) : "None"}
                {before && before.rir !== null && (
                  <span className="block text-sm">{formatRir(before.rir)}</span>
                )}
              </td>
              <td className="pl-3">
                {now ? (
                  <button
                    type="button"
                    aria-label={`Edit set ${i + 1}: ${text(now)}`}
                    onClick={() => onEdit(now)}
                    className="min-h-14 w-full text-left text-xl font-bold"
                  >
                    {text(now)}
                    <span className="block text-sm font-normal text-muted">
                      {[formatRir(now.rir), "Edit"].filter(Boolean).join(", ")}
                    </span>
                  </button>
                ) : (
                  <div className="min-h-14" />
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function WeightAndReps({
  exercise,
  weight,
  reps,
  onWeight,
  onReps,
}: {
  exercise: Exercise;
  weight: number | null;
  reps: number | null;
  onWeight: (weight: number | null) => void;
  onReps: (reps: number | null) => void;
}) {
  const [typedAssist, setTypedAssist] = useState((weight ?? 0) < 0);
  const assisted = weight ? weight < 0 : typedAssist;
  const label = assisted
    ? "Assist (lb)"
    : isBodyweight(exercise)
      ? weight
        ? "Added weight (lb)"
        : "Bodyweight, plus (lb)"
      : "Weight (lb)";
  return (
    <div className="flex flex-col gap-3">
      <Stepper
        label={label}
        value={weight}
        step={exercise.weight_step_lb}
        placeholder="Weight?"
        decimal
        negative={assisted}
        onChange={(value) => {
          if (value) setTypedAssist(value < 0);
          onWeight(value === null ? null : clampWeight(value, exercise));
        }}
      />
      {canBeAssisted(exercise) && (
        <button
          type="button"
          onClick={() => {
            setTypedAssist(!assisted);
            if (weight) onWeight(-weight);
          }}
          className="min-h-12 font-semibold underline underline-offset-4"
        >
          {assisted ? "Switch to added weight" : "Switch to assisted"}
        </button>
      )}
      <Stepper
        label="Reps"
        value={reps}
        step={1}
        onChange={(value) => onReps(value === null ? null : clampReps(value))}
      />
    </div>
  );
}

function LogPanel({
  exercise,
  start,
  setNumber,
  onSpeak,
  onLog,
}: {
  exercise: Exercise;
  start: NextSet;
  setNumber: number;
  /** Null without AI, which voice needs. */
  onSpeak: (() => void) | null;
  onLog: (weight: number, reps: number) => Promise<void>;
}) {
  const [weight, setWeight] = useState(start.weight ?? (isBodyweight(exercise) ? 0 : null));
  const [reps, setReps] = useState<number | null>(start.reps);
  const busy = useRef(false);
  const ready = weight !== null && reps !== null;

  async function log() {
    if (!ready || busy.current) return;
    busy.current = true;
    try {
      await onLog(weight, reps);
    } finally {
      busy.current = false;
    }
  }

  return (
    <div>
      {start.reason && <p className="mb-2 text-center text-balance">{start.reason}</p>}
      <WeightAndReps
        exercise={exercise}
        weight={weight}
        reps={reps}
        onWeight={setWeight}
        onReps={setReps}
      />
      <div className="mt-4 flex gap-2">
        {onSpeak && (
        <button
          type="button"
          aria-label="Say it"
          onClick={onSpeak}
          className="flex min-h-18 w-18 shrink-0 touch-manipulation items-center justify-center rounded-xl quiet"
        >
          <svg
            aria-hidden
            viewBox="0 0 24 24"
            className="size-8"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <rect x="9" y="3" width="6" height="11" rx="3" />
            <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
          </svg>
        </button>
        )}
        <button
          type="button"
          onClick={log}
          disabled={!ready}
          className="btn min-h-18 text-xl primary"
        >
          {weight === null ? "Enter a weight" : `Log set ${setNumber}`}
        </button>
      </div>
    </div>
  );
}

function RatePanel({ onRate }: { onRate: (rir: number | null) => void }) {
  return (
    <div role="group" aria-label="Effort">
      <p className="text-center text-lg font-bold tracking-tight">How many more could you have done?</p>
      <div className="mt-3 grid grid-cols-5 gap-2">
        {[0, 1, 2, 3, 4].map((rir) => (
          <button
            key={rir}
            type="button"
            onClick={() => onRate(rir)}
            className="quiet min-h-20 touch-manipulation rounded-xl text-2xl font-medium"
          >
            {rir === 4 ? "4+" : rir}
          </button>
        ))}
      </div>
      {/* Sits where "Log set" was, so an accidental double tap only skips the rating. */}
      <button type="button" onClick={() => onRate(null)} className="btn mt-4 min-h-18 text-muted">
        Skip
      </button>
    </div>
  );
}

function RestBar({ workoutId }: { workoutId: string }) {
  const { db } = useSession();
  const rest = useLiveQuery(async () => (await db.getMeta("rest")) ?? null, [db]);
  const active = rest?.workoutId === workoutId;
  const now = useNow(active);
  if (!rest || !active) return null;
  const left = secondsLeft(rest.endsAt, now);
  return (
    <div className="mb-3 flex items-center justify-between gap-2 rounded-xl bg-raised py-1 pr-1 pl-4">
      <p role="timer" className="numeral text-4xl">
        {left > 0 ? formatClock(left) : <span className="text-accent">Rest done</span>}
      </p>
      <div className="flex">
        {left > 0 && (
          <button
            type="button"
            className="min-h-12 px-4 font-semibold"
            onClick={() => void db.setMeta("rest", { ...rest, endsAt: rest.endsAt + 30_000 })}
          >
            +30 s
          </button>
        )}
        <button
          type="button"
          className="min-h-12 px-4 font-semibold"
          onClick={() => void db.meta.delete("rest")}
        >
          {left > 0 ? "Stop" : "Hide"}
        </button>
      </div>
    </div>
  );
}

export function EditSheet({
  set,
  exercise,
  onlySet = false,
  onClose,
}: {
  set: SetLog;
  exercise: Exercise;
  /** The last one left in a finished workout, which goes with it. */
  onlySet?: boolean;
  onClose: () => void;
}) {
  const { db, runner } = useSession();
  const [weight, setWeight] = useState<number | null>(set.weight_lb);
  const [reps, setReps] = useState<number | null>(set.reps);
  const [rir, setRir] = useState(set.rir);
  const finish = async (change: Promise<void>) => {
    await change;
    void runner.run();
    onClose();
  };
  return (
    <Sheet title={`Set ${set.set_number}`} onClose={onClose}>
      <WeightAndReps
        exercise={exercise}
        weight={weight}
        reps={reps}
        onWeight={setWeight}
        onReps={setReps}
      />
      <div className="mt-5">
        <Scale
          label="Reps left"
          from={0}
          to={4}
          value={rir}
          onChange={setRir}
          format={(value) => (value === 4 ? "4+" : String(value))}
        />
      </div>
      <div className="mt-6 flex flex-col gap-3">
        {onlySet && (
          <p className="text-muted">This is the only set, so deleting it deletes the workout.</p>
        )}
        <button
          type="button"
          onClick={() => void finish(deleteSet(db, set.id))}
          className="btn border border-danger text-danger"
        >
          {onlySet ? "Delete workout" : "Delete set"}
        </button>
        <button
          type="button"
          disabled={weight === null || reps === null}
          onClick={() => {
            if (weight === null || reps === null) return;
            void finish(updateSet(db, set.id, { weight_lb: weight, reps, rir }));
          }}
          className="btn primary"
        >
          Save
        </button>
      </div>
    </Sheet>
  );
}
