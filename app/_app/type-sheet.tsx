"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useId, useState } from "react";
import { lastWorkingWeight, logConfirmed } from "@/lib/db/actions";
import type { Exercise } from "@/lib/db/types";
import { isUnusualWeight, type DraftEntry } from "@/lib/logging/draft";
import { MAX_TEXT_LENGTH } from "@/lib/logging/limits";
import { readTyped } from "@/lib/logging/read";
import {
  canBeAssisted,
  clampReps,
  clampWeight,
  formatWeight,
  parseNumber,
} from "@/lib/workout/format";
import { useSession } from "./session";
import { Sheet } from "./ui";

type Row = { key: string; weight: string; reps: string; rir: string };
type CardEntry = {
  key: string;
  exerciseId: number | null;
  options: number[];
  assisted: boolean;
  rows: Row[];
  /** Null when nothing was said, so there's no box to show. */
  note: string | null;
};

const text = (value: number | null) => (value === null ? "" : String(Math.abs(value)));
const blankRow = (): Row => ({ key: crypto.randomUUID(), weight: "", reps: "", rir: "" });

const toCard = (entry: DraftEntry): CardEntry => ({
  key: crypto.randomUUID(),
  exerciseId: entry.exerciseId,
  options: entry.options,
  assisted: entry.sets.some((set) => (set.weight ?? 0) < 0),
  rows: entry.sets.length
    ? entry.sets.map((set) => ({
        key: crypto.randomUUID(),
        weight: text(set.weight),
        reps: text(set.reps),
        rir: text(set.rir),
      }))
    : [blankRow()],
  note: entry.note,
});

/** The row as numbers, or null while something is missing. */
function readRow(row: Row, exercise: Exercise | undefined, assisted: boolean) {
  const weight = parseNumber(row.weight);
  const reps = parseNumber(row.reps);
  if (!exercise || weight === null || reps === null) return null;
  const signed = assisted && canBeAssisted(exercise) ? -weight : weight;
  return {
    weight: clampWeight(signed, exercise) + 0,
    reps: clampReps(reps),
    rir: row.rir === "" ? null : Number(row.rir),
  };
}

export function TypeSheet({
  workoutId,
  current,
  onClose,
  onSaved,
}: {
  workoutId: string;
  current: Exercise;
  onClose: () => void;
  onSaved: (last: { exerciseId: number; setId: string; rated: boolean }) => void;
}) {
  const { db, runner, catalog } = useSession();
  const [typed, setTyped] = useState("");
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [entries, setEntries] = useState<CardEntry[] | null>(null);

  async function read() {
    if (!typed.trim() || reading) return;
    setReading(true);
    const result = await readTyped(typed.trim(), catalog.exercises, current);
    setMessage(result.message);
    setEntries(result.entries.map(toCard));
    setReading(false);
  }

  if (!entries) {
    return (
      <Sheet title="Type your sets" onClose={onClose} top>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void read();
          }}
        >
          <input
            data-autofocus
            aria-label="Your sets"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            maxLength={MAX_TEXT_LENGTH}
            enterKeyHint="go"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            placeholder="bench 135 3x8"
            className="min-h-14 w-full rounded-xl border border-line bg-bg px-4 text-lg placeholder:text-muted"
          />
          <p className="mt-2 text-muted">
            Leave out the exercise to use {current.name}. Tricky wording goes to Google&apos;s AI, so
            don&apos;t type names.
          </p>
          <button
            type="submit"
            disabled={!typed.trim() || reading}
            className="btn mt-4 bg-accent text-on-accent"
          >
            {reading ? "Reading…" : "Check it"}
          </button>
        </form>
      </Sheet>
    );
  }

  const change = (key: string, patch: Partial<CardEntry>) =>
    setEntries(entries.map((entry) => (entry.key === key ? { ...entry, ...patch } : entry)));
  const ready = entries.map((entry) => {
    const exercise = catalog.exercises.find((e) => e.id === entry.exerciseId);
    const sets = entry.rows.map((row) => readRow(row, exercise, entry.assisted));
    return exercise && sets.every((set) => set !== null)
      ? { exerciseId: exercise.id, sets, note: entry.note?.trim() || null }
      : null;
  });
  const complete = ready.every((entry) => entry !== null);
  const count = entries.reduce((sum, entry) => sum + entry.rows.length, 0);

  async function save() {
    if (!complete || saving) return;
    setSaving(true);
    const confirmed = ready.filter((entry) => entry !== null);
    const last = await logConfirmed(db, workoutId, confirmed, "text");
    void runner.run();
    if (last) onSaved({ ...last, rated: confirmed.at(-1)?.sets.at(-1)?.rir !== null });
    onClose();
  }

  return (
    <Sheet title="Is this right?" onClose={onClose}>
      {message && (
        <p role="status" className="mb-4 text-lg">
          {message}
        </p>
      )}
      <div className="flex flex-col gap-6">
        {entries.map((entry) => (
          <EntryCard
            key={entry.key}
            entry={entry}
            workoutId={workoutId}
            onChange={(patch) => change(entry.key, patch)}
            onRemove={
              entries.length > 1
                ? () => setEntries(entries.filter((other) => other.key !== entry.key))
                : undefined
            }
          />
        ))}
      </div>
      <div className="mt-6 flex flex-col gap-3">
        <button type="button" onClick={() => setEntries(null)} className="btn border border-line">
          Change the text
        </button>
        <button
          type="button"
          disabled={!complete || saving}
          onClick={() => void save()}
          className="btn min-h-18 bg-accent text-xl text-on-accent"
        >
          {complete ? `Save ${count} ${count === 1 ? "set" : "sets"}` : "Fill in what's missing"}
        </button>
      </div>
    </Sheet>
  );
}

const box = "min-h-13 w-full min-w-0 rounded-xl border bg-bg text-center text-xl font-bold tabular-nums";
const edge = (missing: boolean) => (missing ? "border-danger" : "border-line");

function EntryCard({
  entry,
  workoutId,
  onChange,
  onRemove,
}: {
  entry: CardEntry;
  workoutId: string;
  onChange: (patch: Partial<CardEntry>) => void;
  onRemove?: () => void;
}) {
  const { db, catalog } = useSession();
  const exercise = catalog.exercises.find((e) => e.id === entry.exerciseId);
  const noteId = useId();
  const history = useLiveQuery(
    async () =>
      entry.exerciseId === null
        ? null
        : {
            exerciseId: entry.exerciseId,
            last: await lastWorkingWeight(db, entry.exerciseId, workoutId),
          },
    [db, entry.exerciseId, workoutId],
  );
  const last = history?.exerciseId === entry.exerciseId ? history?.last : null;
  const likely = catalog.exercises.filter((e) => entry.options.includes(e.id));
  const others = catalog.exercises
    .filter((e) => !entry.options.includes(e.id))
    .sort((a, b) => a.name.localeCompare(b.name));
  const option = (e: Exercise) => (
    <option key={e.id} value={e.id}>
      {e.name}
    </option>
  );
  const changeRow = (key: string, patch: Partial<Row>) =>
    onChange({ rows: entry.rows.map((row) => (row.key === key ? { ...row, ...patch } : row)) });

  const unusual =
    exercise && last !== null && last !== undefined
      ? entry.rows
          .map((row) => readRow(row, exercise, entry.assisted)?.weight)
          .find((w) => w !== undefined && isUnusualWeight(w, last, exercise.weight_step_lb))
      : undefined;

  return (
    <section aria-label={exercise?.name ?? "Pick the exercise"}>
      <select
        aria-label="Exercise"
        value={entry.exerciseId ?? ""}
        onChange={(event) => onChange({ exerciseId: Number(event.target.value) })}
        className={`min-h-13 w-full rounded-xl border bg-bg px-3 text-lg font-bold ${edge(!exercise)}`}
      >
        {!exercise && <option value="">Which exercise?</option>}
        {likely.length > 0 ? (
          <>
            <optgroup label="Did you mean">{likely.map(option)}</optgroup>
            <optgroup label="Everything else">{others.map(option)}</optgroup>
          </>
        ) : (
          others.map(option)
        )}
      </select>

      <div className="mt-3 grid grid-cols-[1.25rem_1fr_1fr_1fr_3rem] items-center gap-2">
        <span />
        <span className="text-center text-muted">
          {exercise && canBeAssisted(exercise) && entry.assisted ? "Assist" : "Weight"} (lb)
        </span>
        <span className="text-center text-muted">Reps</span>
        <span className="text-center text-muted">Left</span>
        <span />
        {entry.rows.map((row, i) => (
          <div key={row.key} className="contents">
            <span className="font-bold text-muted">{i + 1}</span>
            <input
              aria-label={`Set ${i + 1} weight`}
              inputMode="decimal"
              autoComplete="off"
              placeholder="?"
              value={row.weight}
              onChange={(event) => changeRow(row.key, { weight: event.target.value })}
              className={`${box} ${edge(parseNumber(row.weight) === null)}`}
            />
            <input
              aria-label={`Set ${i + 1} reps`}
              inputMode="numeric"
              autoComplete="off"
              placeholder="?"
              value={row.reps}
              onChange={(event) => changeRow(row.key, { reps: event.target.value })}
              className={`${box} ${edge(parseNumber(row.reps) === null)}`}
            />
            <select
              aria-label={`Set ${i + 1} reps left`}
              value={row.rir}
              onChange={(event) => changeRow(row.key, { rir: event.target.value })}
              className={`${box} border-line`}
            >
              <option value="">–</option>
              {[0, 1, 2, 3, 4].map((rir) => (
                <option key={rir} value={rir}>
                  {rir === 4 ? "4+" : rir}
                </option>
              ))}
            </select>
            {entry.rows.length > 1 ? (
              <button
                type="button"
                aria-label={`Remove set ${i + 1}`}
                onClick={() => onChange({ rows: entry.rows.filter((other) => other.key !== row.key) })}
                className="min-h-12 text-2xl text-muted"
              >
                ×
              </button>
            ) : (
              <span />
            )}
          </div>
        ))}
      </div>

      {unusual !== undefined && exercise && (
        <p role="status" className="mt-3 rounded-xl border border-accent p-3 text-lg">
          {formatWeight(unusual, exercise)} is a big change from {formatWeight(last ?? 0, exercise)}{" "}
          last time. Check it&apos;s right.
        </p>
      )}

      <div className="mt-1 flex flex-wrap gap-x-6">
        <button
          type="button"
          onClick={() =>
            onChange({
              rows: [...entry.rows, { ...blankRow(), weight: entry.rows.at(-1)?.weight ?? "" }],
            })
          }
          className="min-h-12 font-semibold underline underline-offset-4"
        >
          Add a set
        </button>
        {exercise && canBeAssisted(exercise) && (
          <button
            type="button"
            onClick={() => onChange({ assisted: !entry.assisted })}
            className="min-h-12 font-semibold underline underline-offset-4"
          >
            {entry.assisted ? "Switch to added weight" : "Switch to assisted"}
          </button>
        )}
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            className="min-h-12 font-semibold text-danger underline underline-offset-4"
          >
            Remove exercise
          </button>
        )}
      </div>

      {entry.note !== null && (
        <div className="mt-1">
          <label htmlFor={noteId} className="text-muted">
            Note on the last set. Your crew can see it, so put pain on the finish screen.
          </label>
          <input
            id={noteId}
            value={entry.note}
            maxLength={300}
            onChange={(event) => onChange({ note: event.target.value })}
            className="mt-1 min-h-13 w-full rounded-xl border border-line bg-bg px-3 text-lg"
          />
        </div>
      )}
    </section>
  );
}
