"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { reopenWorkout } from "@/lib/db/actions";
import type { SetLog } from "@/lib/db/types";
import { formatRir, formatWeight } from "@/lib/workout/format";
import { go, useRouteDetail, useToday } from "./hooks";
import { useSession } from "./session";
import { finishedSessions, groupBy, type FinishedSession } from "./sessions";
import { BackLink, Icon, SyncBadge } from "./ui";
import { EditSheet } from "./workout";

const SHOWN = 30;

function useSessions() {
  const { db, catalog } = useSession();
  return useLiveQuery(async () => {
    const [workouts, sets, checkins] = await Promise.all([
      db.workouts.toArray(),
      db.set_logs.toArray(),
      db.workout_checkins.toArray(),
    ]);
    return {
      sessions: finishedSessions(workouts, sets, catalog),
      checkins: new Map(checkins.map((checkin) => [checkin.workout_id, checkin])),
      open: workouts.some((workout) => !workout.finished_at),
    };
  }, [db, catalog]);
}

const parts = (date: string) => {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day);
};

/** Every saved workout, newest first. */
export function HistoryScreen() {
  const data = useSessions();
  const [count, setCount] = useState(SHOWN);
  if (!data) return null;
  const { sessions } = data;
  const months = groupBy(sessions.slice(0, count), (session) => session.date.slice(0, 7));
  return (
    <main className="screen aura lg:*:max-w-3xl gap-4 pb-(--tabs-space)">
      <div>
        <BackLink to="progress">Progress</BackLink>
        <h1 className="title">Past workouts</h1>
      </div>
      {sessions.length === 0 && (
        <p className="text-lg text-muted">Finished workouts show up here.</p>
      )}
      {[...months].map(([month, rows]) => (
        <section key={month} className="card pb-2">
          <h2 className="heading">
            {parts(`${month}-01`).toLocaleDateString(undefined, { month: "long", year: "numeric" })}
          </h2>
          <ul className="mt-1 divide-y divide-line/20">
            {rows.map(({ workout, date, name, detail }) => (
              <li key={workout.id}>
                <a href={`#day/${date}`} className="flex min-h-16 items-center justify-between gap-4 py-2">
                  <span className="min-w-0">
                    <span className="block text-lg font-semibold">{name}</span>
                    <span className="text-muted tabular-nums">
                      {parts(date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
                      , {detail}
                    </span>
                  </span>
                  <Icon name="next" className="size-5 text-muted" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {sessions.length > count && (
        <button type="button" onClick={() => setCount(count + SHOWN)} className="btn quiet">
          Show older
        </button>
      )}
    </main>
  );
}

/** Everything done on one date, with each set open to changes. */
export function DayScreen() {
  const date = useRouteDetail();
  const data = useSessions();
  const [editing, setEditing] = useState<{ set: SetLog; session: FinishedSession } | null>(null);
  const { catalog } = useSession();
  if (!data) return null;
  const sessions = data.sessions.filter((session) => session.date === date);
  const exercise = catalog.exercises.find((e) => e.id === editing?.set.exercise_id);
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(date);
  return (
    <main className="screen aura lg:*:max-w-3xl gap-4 pb-(--tabs-space)">
      <div>
        <div className="flex items-center justify-between gap-4">
          <BackLink to="history">Past workouts</BackLink>
          <SyncBadge />
        </div>
        <h1 className="title">
          {valid
            ? parts(date).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })
            : "No date"}
        </h1>
      </div>
      {sessions.length === 0 && <p className="text-lg text-muted">Nothing saved on this day.</p>}
      {sessions.map((session) => (
        <Session
          key={session.workout.id}
          session={session}
          checkin={data.checkins.get(session.workout.id)}
          canReopen={!data.open}
          onEdit={(set) => setEditing({ set, session })}
        />
      ))}
      {editing && exercise && (
        <EditSheet
          key={editing.set.id}
          set={editing.set}
          exercise={exercise}
          onlySet={editing.session.sets.length === 1}
          onClose={() => setEditing(null)}
        />
      )}
    </main>
  );
}

function Session({
  session,
  checkin,
  canReopen,
  onEdit,
}: {
  session: FinishedSession;
  checkin: { session_effort: number | null; pain_note: string | null } | undefined;
  canReopen: boolean;
  onEdit: (set: SetLog) => void;
}) {
  const { catalog } = useSession();
  const inOrder = [...session.sets].sort(
    (a, b) => a.logged_at.localeCompare(b.logged_at) || a.set_number - b.set_number,
  );
  const ids = [...new Set(inOrder.map((set) => set.exercise_id))];
  const facts = [session.detail, checkin?.session_effort && `effort ${checkin.session_effort} of 10`]
    .filter(Boolean)
    .join(", ");
  return (
    <section className="card" aria-label={session.name}>
      <h2 className="heading">{session.name}</h2>
      <p className="text-muted tabular-nums">{facts}</p>
      {checkin?.pain_note && <p className="mt-2 break-words">Pain: {checkin.pain_note}</p>}
      <ul className="mt-4 flex flex-col gap-4">
        {ids.map((id) => {
          const exercise = catalog.exercises.find((e) => e.id === id);
          if (!exercise) return null;
          return (
            <li key={id}>
              <h3 className="font-semibold">{exercise.name}</h3>
              <ul className="divide-y divide-line/20">
                {inOrder
                  .filter((set) => set.exercise_id === id)
                  .map((set, i) => {
                    const text = `${formatWeight(set.weight_lb, exercise)} × ${set.reps}`;
                    return (
                      <li key={set.id}>
                        <button
                          type="button"
                          aria-label={`Edit ${exercise.name} set ${i + 1}: ${text}`}
                          onClick={() => onEdit(set)}
                          className="flex min-h-13 w-full items-center gap-4 py-2 text-left"
                        >
                          <span className="numeral w-5 shrink-0 text-xl text-muted">{i + 1}</span>
                          <span className="min-w-0 flex-1 text-lg tabular-nums">
                            {text}
                            {set.rir !== null && (
                              <span className="text-base text-muted">, {formatRir(set.rir)}</span>
                            )}
                            {set.note && (
                              <span className="block text-base break-words text-muted">{set.note}</span>
                            )}
                          </span>
                          <span className="text-muted">Edit</span>
                        </button>
                      </li>
                    );
                  })}
              </ul>
            </li>
          );
        })}
      </ul>
      {canReopen && <ReopenButton session={session} />}
    </section>
  );
}

/** Only on the same day. Later, new sets would carry the wrong date. */
export function ReopenButton({ session }: { session: FinishedSession }) {
  const { db, runner } = useSession();
  const today = useToday();
  if (session.share >= 1 || session.date !== today) return null;
  return (
    <button
      type="button"
      onClick={async () => {
        await reopenWorkout(db, session.workout.id);
        void runner.run();
        go("workout");
      }}
      className="btn mt-4 quiet"
    >
      Pick it back up
    </button>
  );
}
