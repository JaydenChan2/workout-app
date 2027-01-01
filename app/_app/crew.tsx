"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useCallback, useEffect, useState } from "react";
import { MAX_STREAK, sharedStreak, weekFor, type Person } from "@/lib/crew";
import type { CrewMember, SetLog, Workout } from "@/lib/db/types";
import { buildLifts, findRecords } from "@/lib/progress";
import type { SyncFailure } from "@/lib/sync/engine";
import { formatRir, formatWeight, localDate } from "@/lib/workout/format";
import { go, useRouteDetail } from "./hooks";
import { LeaveCrew, LinkUp } from "./invite";
import { formatDay } from "./line-chart";
import { Records } from "./progress";
import { useSession } from "./session";
import { Icon, Pips } from "./ui";

const WORKOUTS_SHOWN = 5;
const FRESH_MS = 5 * 60_000;

const person = (active_split_id: number | null, workouts: Workout[], sets: SetLog[]): Person => ({
  active_split_id,
  workouts,
  trained: new Set(sets.map((set) => set.workout_id)),
});

export function CrewScreen() {
  const { db, runner, profile } = useSession();
  const code = useRouteDetail();
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<SyncFailure | null>(null);
  const data = useLiveQuery(async () => {
    const [crew, workouts, sets] = await Promise.all([
      db.getMeta("crew"),
      db.workouts.toArray(),
      db.set_logs.toArray(),
    ]);
    return { crew: crew ?? null, workouts, sets, now: new Date() };
  }, [db]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setProblem(await runner.refreshCrew());
    setLoading(false);
  }, [runner]);

  useEffect(() => {
    void db.getMeta("crew").then((crew) => {
      // Switching tabs back and forth shouldn't download everything again.
      if (!crew?.members.length || Date.now() - crew.loadedAt > FRESH_MS) void refresh();
    });
  }, [db, refresh]);

  const joined = () => {
    // Drops the used code from the address, so coming back doesn't offer it again.
    go("crew");
    void refresh();
  };

  if (!data) return null;
  const { crew, now } = data;
  const mine = person(profile.active_split_id, data.workouts, data.sets);

  return (
    <main className="screen aura desk-grid gap-4 pb-(--tabs-space)">
      <div className="col-span-full flex min-h-12 items-center justify-between gap-4">
        <h1 className="title">Crew</h1>
        <button
          type="button"
          disabled={loading}
          onClick={() => void refresh()}
          className="min-h-12 rounded-xl quiet px-4 font-semibold disabled:opacity-60"
        >
          {loading ? "Loading…" : "Refresh"}
        </button>
      </div>
      {problem && (
        <p role="status" className="col-span-full text-lg text-muted">
          {problem === "offline"
            ? "You're offline."
            : problem === "signed_out"
              ? "Log in again to update this."
              : "Couldn't update this."}
          {crew
            ? ` Showing what loaded ${new Date(crew.loadedAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}.`
            : problem === "offline"
              ? " Your crew shows up once you have signal."
              : ""}
        </p>
      )}
      {crew && crew.members.length === 0 && (
        <>
          <p className="col-span-full text-lg text-muted">
            {crew.linked
              ? "Nobody else is in your crew yet."
              : "Link up with a friend to see each other's workouts and keep a streak together."}
          </p>
          <LinkUp key={code} startCode={code} onJoined={joined} />
        </>
      )}
      {code && crew && crew.members.length > 0 && (
        <p className="col-span-full text-lg text-muted">
          You&apos;re already in a crew. To use a new code, leave this one first.
        </p>
      )}
      {crew && crew.members.length > 0 && (
        <>
          <Streak mine={mine} members={crew.members} now={now} />
          {crew.members.map((member) => (
            <Member key={member.id} member={member} />
          ))}
          <LeaveCrew onLeft={() => void refresh()} />
        </>
      )}
    </main>
  );
}

function Streak({ mine, members, now }: { mine: Person; members: CrewMember[]; now: Date }) {
  const { catalog } = useSession();
  const people = [
    { id: "me", name: "You", person: mine },
    ...members.map((m) => ({
      id: m.id,
      name: m.display_name,
      person: person(m.active_split_id, m.workouts, m.sets),
    })),
  ];
  const streak = sharedStreak(
    people.map((p) => p.person),
    catalog,
    now,
  );
  return (
    <section className="card sheen col-span-full" aria-label="Shared streak">
      {streak > 0 ? (
        <>
          <p className="text-xl">
            <span className="numeral text-7xl">
              {streak}
              {streak >= MAX_STREAK && "+"}
            </span>{" "}
            {streak === 1 ? "week" : "weeks in a row"}
          </p>
          <p className="mt-1 text-muted">where everyone hit their split&apos;s minimum days.</p>
        </>
      ) : (
        <>
          <h2 className="heading">No streak yet</h2>
          <p className="mt-1 text-muted">
            It starts with a week where everyone hits their split&apos;s minimum days.
          </p>
        </>
      )}
      <h3 className="mt-4 font-semibold">This week</h3>
      <ul className="mt-1 flex flex-col gap-2">
        {people.map(({ id, name, person }) => {
          const { days, needed } = weekFor(person, catalog, now);
          return (
            <li key={id} className="flex min-h-10 items-center justify-between gap-4 text-lg">
              <span className="min-w-0 break-words">{name}</span>
              {/* Days past the minimum aren't shown, so there's nothing to gain from skipping rest. */}
              <span className="flex shrink-0 items-center gap-3">
                <Pips done={days} total={needed} />
                <span className={`tabular-nums ${days >= needed ? "font-bold text-accent" : "text-muted"}`}>
                  {days >= needed ? `Done, ${needed} of ${needed} days` : `${days} of ${needed} days`}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Member({ member }: { member: CrewMember }) {
  const { catalog } = useSession();
  const recent = member.workouts
    .filter((w) => w.finished_at && member.sets.some((set) => set.workout_id === w.id))
    .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at))
    .slice(0, WORKOUTS_SHOWN);
  return (
    <>
      <section className="card" aria-label={`${member.display_name}'s workouts`}>
        <h2 className="heading break-words">{member.display_name}&apos;s workouts</h2>
        {recent.length === 0 ? (
          <p className="mt-1 text-muted">None finished yet.</p>
        ) : (
          <div className="mt-1 divide-y divide-line/40">
            {recent.map((workout) => {
              const sets = member.sets.filter((set) => set.workout_id === workout.id);
              const day = catalog.split_days.find((d) => d.id === workout.split_day_id);
              return (
                <details key={workout.id} className="group">
                  <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-4 text-lg">
                    <span className="font-semibold">{day?.name ?? "Workout"}</span>
                    <span className="flex shrink-0 items-center text-muted">
                      {formatDay(localDate(new Date(workout.started_at)))}, {sets.length}{" "}
                      {sets.length === 1 ? "set" : "sets"}
                      <Icon name="down" className="ml-1 size-5 group-open:rotate-180" />
                    </span>
                  </summary>
                  <WorkoutSets sets={sets} />
                </details>
              );
            })}
          </div>
        )}
      </section>
      <Records
        title={`${member.display_name}'s PRs`}
        empty="None yet. A lift's first session sets the mark."
        records={findRecords(buildLifts(member.sets))}
      />
    </>
  );
}

function WorkoutSets({ sets }: { sets: SetLog[] }) {
  const { catalog } = useSession();
  const inOrder = [...sets].sort((a, b) => a.logged_at.localeCompare(b.logged_at));
  const ids = [...new Set(inOrder.map((set) => set.exercise_id))];
  return (
    <ul className="flex flex-col gap-3 pb-4">
      {ids.map((id) => {
        const exercise = catalog.exercises.find((e) => e.id === id);
        if (!exercise) return null;
        return (
          <li key={id}>
            <p className="font-semibold">{exercise.name}</p>
            <ul>
              {inOrder
                .filter((set) => set.exercise_id === id)
                .map((set) => (
                  <li key={set.id} className="tabular-nums">
                    {formatWeight(set.weight_lb, exercise)} × {set.reps}
                    {set.rir !== null && <span className="text-muted">, {formatRir(set.rir)}</span>}
                    {set.note && <span className="block break-words text-muted">{set.note}</span>}
                  </li>
                ))}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}
