"use client";

import { useState } from "react";
import { logBodyweight } from "@/lib/db/actions";
import type { BodyweightLog, Exercise } from "@/lib/db/types";
import {
  bodyweightTrend,
  findRecords,
  hardSetsByMuscle,
  type Lift,
  type MuscleWeek,
  type PersonalRecord,
} from "@/lib/progress";
import { formatWeight, localDate, parseNumber } from "@/lib/workout/format";
import { CoachLink } from "./coach-link";
import { LighterWeekNote, useHistory } from "./history";
import { formatDay, NumbersTable, TrendChart } from "./line-chart";
import { MuscleStatsCard } from "./muscle-stats";
import { useSession } from "./session";
import { Icon, SyncBadge } from "./ui";

const RECORDS_SHOWN = 5;
const WEEKLY_SETS = 10;
const lb = (value: number) => `${Math.round(value * 10) / 10} lb`;
const roundLb = (value: number) => `${Math.round(value)} lb`;

export function ProgressScreen() {
  const { catalog } = useSession();
  const history = useHistory();
  if (!history) return null;
  const { lifts, sets, now, bodyweight, lighterWeek } = history;
  return (
    <main className="screen aura desk-grid gap-4 pb-(--tabs-space)">
      <div className="col-span-full flex min-h-12 items-center justify-between gap-4">
        <h1 className="title">Progress</h1>
        <SyncBadge />
      </div>
      {lighterWeek && <LighterWeekNote exerciseIds={lighterWeek} />}
      <CoachLink />
      {lifts.length > 0 && (
        <a href="#history" className="card col-span-full flex min-h-16 items-center justify-between gap-4">
          <span>
            <span className="heading block">Past workouts</span>
            <span className="text-muted">Open any session to see or fix it</span>
          </span>
          <Icon name="next" className="size-6 text-muted" />
        </a>
      )}
      {lifts.length === 0 ? (
        <p className="text-lg text-muted">
          Log your first workout and your lifts, records and weekly sets show up here.
        </p>
      ) : (
        <>
          <MuscleStatsCard sets={sets} now={now} />
          <LiftSection lifts={lifts} />
          <Records
            title="Recent PRs"
            empty="Your first session of each lift sets the mark. Beat it and it shows up here."
            records={findRecords(lifts)}
          />
          <HardSets weeks={hardSetsByMuscle(sets, catalog, now)} />
        </>
      )}
      <Bodyweight logs={bodyweight} />
    </main>
  );
}

function LiftSection({ lifts }: { lifts: Lift[] }) {
  const { catalog } = useSession();
  const [pickedId, setPickedId] = useState<number | null>(null);
  const options = lifts
    .map((lift) => ({ lift, exercise: catalog.exercises.find((e) => e.id === lift.exerciseId) }))
    .filter((option): option is { lift: Lift; exercise: Exercise } => Boolean(option.exercise))
    .sort((a, b) => a.exercise.name.localeCompare(b.exercise.name));
  // Start on the lift with the most to show.
  const busiest = options.reduce<(typeof options)[number] | undefined>(
    (best, option) =>
      !best || option.lift.sessions.length > best.lift.sessions.length ? option : best,
    undefined,
  );
  const shown = options.find((option) => option.exercise.id === pickedId) ?? busiest;
  if (!shown) return null;
  const { lift, exercise } = shown;
  const weight = (value: number) => formatWeight(value, exercise);
  const estimated = lift.sessions.flatMap(({ date, oneRepMax }) =>
    oneRepMax === null ? [] : [{ date, value: oneRepMax }],
  );

  return (
    <section className="card lg:row-span-3" aria-label="Lift progress">
      <label className="flex flex-col gap-1 text-muted">
        Lift
        <select
          value={exercise.id}
          onChange={(event) => setPickedId(Number(event.target.value))}
          className="min-h-13 w-full rounded-xl border border-line bg-bg px-3 text-lg font-bold text-text"
        >
          {options.map((option) => (
            <option key={option.exercise.id} value={option.exercise.id}>
              {option.exercise.name}
            </option>
          ))}
        </select>
      </label>
      <div className="mt-5 flex flex-col gap-6">
        {lift.usesOneRepMax ? (
          <TrendChart title="Estimated 1 rep max" points={estimated} format={roundLb} />
        ) : (
          <>
            <TrendChart
              title="Best weight"
              points={lift.sessions.map((s) => ({ date: s.date, value: s.bestWeight }))}
              format={weight}
            />
            <TrendChart
              title="Reps at that weight"
              points={lift.sessions.map((s) => ({ date: s.date, value: s.bestReps }))}
              format={(value) => `${value} reps`}
            />
          </>
        )}
      </div>
      <NumbersTable
        head={lift.usesOneRepMax ? ["Date", "Best set", "Est. 1RM"] : ["Date", "Best set"]}
        rows={[...lift.sessions].reverse().map((s) => [
          formatDay(s.date),
          `${weight(s.bestWeight)} × ${s.bestReps}`,
          ...(lift.usesOneRepMax ? [s.oneRepMax === null ? "None" : roundLb(s.oneRepMax)] : []),
        ])}
      />
    </section>
  );
}

export function Records({
  title,
  empty,
  records,
}: {
  title: string;
  empty: string;
  records: PersonalRecord[];
}) {
  const { catalog } = useSession();
  return (
    <section className="card">
      <h2 className="heading break-words">{title}</h2>
      {records.length === 0 ? (
        <p className="mt-1 text-muted">{empty}</p>
      ) : (
        <ul className="mt-2 divide-y divide-line/40">
          {records.slice(0, RECORDS_SHOWN).map((record) => {
            const exercise = catalog.exercises.find((e) => e.id === record.exerciseId);
            if (!exercise) return null;
            const parts = [
              record.weight !== null && `${formatWeight(record.weight, exercise)} × ${record.reps}`,
              record.oneRepMax !== null && `${roundLb(record.oneRepMax)} est. 1RM`,
            ].filter(Boolean);
            return (
              <li key={`${record.exerciseId}-${record.date}-${parts.join()}`} className="py-3">
                <p className="flex justify-between gap-3">
                  <span className="text-lg font-semibold">{exercise.name}</span>
                  <span className="shrink-0 text-muted">{formatDay(record.date)}</span>
                </p>
                <p className="tabular-nums">{parts.join(", ")}</p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function HardSets({ weeks }: { weeks: MuscleWeek[] }) {
  return (
    <section className="card">
      <h2 className="heading">Hard sets this week</h2>
      <p className="text-muted">
        Sets with 3 or fewer reps left, since Monday. About {WEEKLY_SETS} a week is a good target for
        each muscle.
      </p>
      {weeks.length === 0 ? (
        <p className="mt-3 text-lg">None yet.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-3">
          {weeks.map((week) => (
            <li key={week.muscle}>
              <p className="flex items-baseline justify-between gap-3">
                <span className="capitalize">{week.muscle}</span>
                <span>
                  <span className="text-xl font-bold tabular-nums">{week.thisWeek}</span>
                  <span className="text-muted tabular-nums">
                    {" "}
                    / {WEEKLY_SETS} sets (last week {week.lastWeek})
                  </span>
                </span>
              </p>
              <div aria-hidden className="mt-1 h-3 overflow-hidden rounded-full bg-raised">
                <div
                  className="h-full bg-accent"
                  style={{ width: `${Math.min(100, (week.thisWeek / WEEKLY_SETS) * 100)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Bodyweight({ logs }: { logs: BodyweightLog[] }) {
  const { db, runner } = useSession();
  const [text, setText] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const trend = bodyweightTrend(logs);

  async function save() {
    const weight = parseNumber(text);
    // Same limits as the database.
    if (weight === null || weight < 50 || weight > 1000) {
      setMessage("Enter your weight in lb, like 172.5.");
      return;
    }
    await logBodyweight(db, localDate(), weight);
    void runner.run();
    setText("");
    setMessage("Saved for today.");
  }

  return (
    <section className="card">
      <h2 className="heading">Bodyweight</h2>
      <p className="text-muted">Optional, and only you see it.</p>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <input
          aria-label="Today's weight in lb"
          inputMode="decimal"
          autoComplete="off"
          placeholder="Today, in lb"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setMessage(null);
          }}
          className="min-h-14 min-w-0 flex-1 rounded-xl border border-line bg-bg px-4 text-lg placeholder:text-muted"
        />
        <button type="submit" className="min-h-14 rounded-xl primary px-6 text-lg font-bold">
          Save
        </button>
      </form>
      <p role="status" className="mt-2 min-h-6 text-muted">
        {message}
      </p>
      {trend.length > 0 && (
        <>
          <TrendChart
            title="7-day average"
            points={trend.map((t) => ({ date: t.date, value: t.average, dot: t.weight }))}
            format={lb}
            dotLabel="That day"
          />
          <NumbersTable
            head={["Date", "Weight", "7-day avg"]}
            rows={[...trend].reverse().map((t) => [formatDay(t.date), lb(t.weight), lb(t.average)])}
          />
        </>
      )}
    </section>
  );
}
