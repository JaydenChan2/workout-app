"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import { deleteProtein, logProtein, setProteinTarget, updateProtein } from "@/lib/db/actions";
import type { ProteinLog } from "@/lib/db/types";
import {
  clampTarget,
  EASY_MEALS,
  MAX_PROTEIN,
  newestFirst,
  recentMeals,
  suggestTarget,
  type Meal,
} from "@/lib/food";
import { localDate, parseNumber } from "@/lib/workout/format";
import { useToday } from "./hooks";
import { useSession } from "./session";
import { Sheet, Stepper, SyncBadge } from "./ui";

const QUICK = [10, 20, 30, 40];
const RECENT_SHOWN = 6;
const UNDO_MS = 8000;
const field =
  "min-h-14 w-full min-w-0 rounded-xl border border-line bg-bg px-4 text-lg placeholder:text-muted";

/** Whole grams from 1 to 500, or null. */
function readGrams(text: string): number | null {
  const grams = Math.round(parseNumber(text) ?? 0);
  return grams >= 1 && grams <= MAX_PROTEIN ? grams : null;
}

export function FoodScreen() {
  const { db, runner } = useSession();
  const today = useToday();
  const [editing, setEditing] = useState<ProteinLog | null>(null);
  const [changingTarget, setChangingTarget] = useState(false);
  const [added, setAdded] = useState<{ id: string; grams: number } | null>(null);
  useEffect(() => {
    if (!added) return;
    const timer = setTimeout(() => setAdded(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [added]);
  const food = useLiveQuery(async () => {
    const [logs, target, weighIn] = await Promise.all([
      db.protein_logs.toArray(),
      db.getMeta("proteinTarget"),
      db.bodyweight_logs.orderBy("logged_on").last(),
    ]);
    return { logs, target: target ?? null, weight: weighIn?.weight_lb ?? null };
  }, [db]);
  if (!food) return null;

  const { target } = food;
  const eaten = food.logs.filter((log) => log.logged_on === today).sort(newestFirst);
  const total = eaten.reduce((sum, log) => sum + log.protein_g, 0);
  const recent = recentMeals(food.logs, RECENT_SHOWN);

  async function add(meal: string | null, protein_g: number) {
    const id = await logProtein(db, localDate(), { meal, protein_g });
    setAdded({ id, grams: protein_g });
    void runner.run();
  }

  async function undo(id: string) {
    await deleteProtein(db, id);
    setAdded(null);
    void runner.run();
  }

  return (
    <main className="screen desk-grid gap-4 pb-(--tabs-space)">
      <div className="col-span-full flex min-h-12 items-center justify-between gap-4">
        <h1 className="title">Food</h1>
        <SyncBadge />
      </div>

      <div aria-hidden className="fixed inset-x-0 top-0 z-10 h-[env(safe-area-inset-top)] bg-bg" />
      {/* Stays in view, so adding a meal further down still shows the total change. */}
      <section
        aria-label="Protein today"
        className="sticky top-[env(safe-area-inset-top)] z-10 col-span-full -mx-5 bg-bg px-5 pb-3 lg:static lg:mx-0 lg:bg-transparent lg:px-0"
      >
        <div className="flex items-end justify-between gap-4">
          <p role="status" className="text-xl">
            <span className="numeral text-7xl">{total}</span>{" "}
            {target === null ? "g protein today" : `/ ${target} g protein`}
          </p>
          <button
            type="button"
            onClick={() => setChangingTarget(true)}
            className={`min-h-12 shrink-0 rounded-xl px-4 font-semibold ${target === null ? "primary" : "quiet"}`}
          >
            {target === null ? "Set target" : "Target"}
          </button>
        </div>
        {target !== null && (
          <>
            <div aria-hidden className="mt-2 h-4 overflow-hidden rounded-full bg-raised">
              <div
                className="h-full bg-accent"
                style={{ width: `${Math.min(100, (total / target) * 100)}%` }}
              />
            </div>
            <p className="mt-1 text-muted">
              {total >= target ? "Target reached." : `${target - total} g to go`}
            </p>
          </>
        )}
      </section>

      <section aria-label="Quick add" className="grid grid-cols-4 gap-2">
        {QUICK.map((grams) => (
          <button
            key={grams}
            type="button"
            onClick={() => void add(null, grams)}
            className="min-h-16 touch-manipulation rounded-xl text-xl font-bold primary"
          >
            +{grams} g
          </button>
        ))}
      </section>
      <AddForm onAdd={add} />

      {eaten.length + recent.length > 0 && (
        <div className="flex flex-col gap-4 lg:gap-5">
      {eaten.length > 0 && (
        <section className="card" aria-label="Today">
          <h2 className="heading">Today</h2>
          <ul className="mt-1 divide-y divide-line/40">
            {eaten.map((log) => (
              <li key={log.id}>
                <button
                  type="button"
                  onClick={() => setEditing(log)}
                  className="flex min-h-14 w-full items-center justify-between gap-4 py-2 text-left text-lg"
                >
                  <span className="min-w-0 break-words">{log.meal ?? "Quick add"}</span>
                  <span className="shrink-0">
                    <span className="font-bold tabular-nums">{log.protein_g} g</span>
                    <span className="ml-3 text-base text-muted">Edit</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {recent.length > 0 && <MealList title="Recent meals" meals={recent} onAdd={add} />}
        </div>
      )}
      <MealList
        title="Easy high-protein meals"
        hint="Rough amounts. Go by the label if there is one."
        meals={EASY_MEALS}
        onAdd={add}
      />

      {changingTarget && (
        <TargetSheet target={target} weight={food.weight} onClose={() => setChangingTarget(false)} />
      )}
      {editing && <EditSheet key={editing.id} log={editing} onClose={() => setEditing(null)} />}
      <div
        role="status"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--tabs-space)-1.25rem)] z-10 mx-auto max-w-lg px-4 lg:left-60"
      >
        {added && (
          <p className="pointer-events-auto flex items-center justify-between gap-4 rounded-2xl bg-raised py-1 pr-1 pl-5 text-lg font-semibold shadow-lg shadow-black/50">
            Added {added.grams} g
            <button type="button" onClick={() => void undo(added.id)} className="min-h-12 px-5 underline underline-offset-4">
              Undo
            </button>
          </p>
        )}
      </div>
    </main>
  );
}

function MealList({
  title,
  hint,
  meals,
  onAdd,
}: {
  title: string;
  hint?: string;
  meals: Meal[];
  onAdd: (meal: string, grams: number) => Promise<void>;
}) {
  return (
    <section className="card" aria-label={title}>
      <h2 className="heading">{title}</h2>
      {hint && <p className="text-muted">{hint}</p>}
      <ul className="mt-1 divide-y divide-line/40">
        {meals.map(({ meal, protein_g }) => (
          <li key={meal}>
            <button
              type="button"
              aria-label={`Add ${meal}, ${protein_g} g`}
              onClick={() => void onAdd(meal, protein_g)}
              className="flex min-h-14 w-full touch-manipulation items-center justify-between gap-4 py-2 text-left text-lg"
            >
              <span className="min-w-0 break-words">{meal}</span>
              <span className="shrink-0 font-bold text-accent tabular-nums">+{protein_g} g</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function AddForm({ onAdd }: { onAdd: (meal: string | null, grams: number) => Promise<void> }) {
  const [grams, setGrams] = useState("");
  const [meal, setMeal] = useState("");
  const [error, setError] = useState(false);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const amount = readGrams(grams);
        setError(amount === null);
        if (amount === null) return;
        void onAdd(meal.trim() || null, amount);
        setGrams("");
        setMeal("");
      }}
    >
      <div className="grid grid-cols-[5.5rem_1fr_auto] gap-2">
        <input
          aria-label="Grams of protein"
          inputMode="numeric"
          autoComplete="off"
          placeholder="Grams"
          value={grams}
          onChange={(event) => setGrams(event.target.value)}
          className={field.replace("px-4", "px-3")}
        />
        <input
          aria-label="Meal, optional"
          autoComplete="off"
          placeholder="Meal (optional)"
          maxLength={80}
          value={meal}
          onChange={(event) => setMeal(event.target.value)}
          className={field}
        />
        <button type="submit" className="min-h-14 rounded-xl quiet px-5 text-lg font-bold">
          Add
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-danger">
          Enter grams of protein, from 1 to {MAX_PROTEIN}.
        </p>
      )}
    </form>
  );
}

function TargetSheet({
  target,
  weight,
  onClose,
}: {
  target: number | null;
  weight: number | null;
  onClose: () => void;
}) {
  const { db, runner } = useSession();
  const suggested = weight === null ? null : suggestTarget(weight);
  const [grams, setGrams] = useState<number | null>(target ?? suggested?.middle ?? null);
  return (
    <Sheet title="Daily protein target" onClose={onClose}>
      <p className="mb-5 text-lg">
        {suggested ? (
          `For building muscle at ${weight} lb, aim for ${suggested.low} to ${suggested.high} g a day.`
        ) : (
          <>
            <a href="#progress" className="font-semibold underline underline-offset-4">
              Log your bodyweight
            </a>{" "}
            to get a suggestion, or enter your own.
          </>
        )}
      </p>
      <Stepper
        label="Grams a day"
        value={grams}
        step={5}
        placeholder="Grams?"
        onChange={(value) => setGrams(value === null ? null : Math.max(0, Math.round(value)))}
      />
      <button
        type="button"
        disabled={!grams}
        onClick={async () => {
          if (!grams) return;
          await setProteinTarget(db, clampTarget(grams));
          void runner.run();
          onClose();
        }}
        className="btn mt-6 primary"
      >
        Save
      </button>
    </Sheet>
  );
}

function EditSheet({ log, onClose }: { log: ProteinLog; onClose: () => void }) {
  const { db, runner } = useSession();
  const [grams, setGrams] = useState<number | null>(log.protein_g);
  const [meal, setMeal] = useState(log.meal ?? "");
  const finish = async (change: Promise<void>) => {
    await change;
    void runner.run();
    onClose();
  };
  return (
    <Sheet title="Edit" onClose={onClose}>
      <Stepper
        label="Grams of protein"
        value={grams}
        step={5}
        onChange={(value) =>
          setGrams(value === null ? null : Math.min(MAX_PROTEIN, Math.max(0, Math.round(value))))
        }
      />
      <label className="mt-5 flex flex-col gap-1 text-muted">
        Meal
        <input
          autoComplete="off"
          maxLength={80}
          value={meal}
          onChange={(event) => setMeal(event.target.value)}
          className={`${field} text-text`}
        />
      </label>
      <div className="mt-6 flex flex-col gap-3">
        <button
          type="button"
          onClick={() => void finish(deleteProtein(db, log.id))}
          className="btn border border-danger text-danger"
        >
          Delete
        </button>
        <button
          type="button"
          disabled={!grams}
          onClick={() => {
            if (grams) void finish(updateProtein(db, log.id, { meal: meal.trim() || null, protein_g: grams }));
          }}
          className="btn primary"
        >
          Save
        </button>
      </div>
    </Sheet>
  );
}
