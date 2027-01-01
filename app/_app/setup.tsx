"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { saveSetup } from "@/lib/db/actions";
import { clampTarget, suggestTarget } from "@/lib/food";
import { localDate, parseNumber } from "@/lib/workout/format";
import { useSession } from "./session";
import { Stepper } from "./ui";

/** What the database calls a new account. */
const NO_NAME = "New lifter";
const field =
  "min-h-14 w-full rounded-xl border border-line bg-bg px-4 text-lg font-normal placeholder:text-muted";

/** True until the first-run questions are answered or skipped. Undefined while that's being read. */
export function useNeedsSetup(): boolean | undefined {
  const { db, profile, guest } = useSession();
  const done = useLiveQuery(async () => (await db.getMeta("setupDone")) ?? false, [db]);
  if (done === undefined) return undefined;
  return !done && (guest || profile.display_name === NO_NAME);
}

export function SetupScreen() {
  const { db, runner, guest } = useSession();
  const [name, setName] = useState("");
  const [weightText, setWeightText] = useState("");
  const [typedTarget, setTypedTarget] = useState<number | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  const typed = parseNumber(weightText);
  // Same limits as the database.
  const weight = typed !== null && typed >= 50 && typed <= 1000 ? typed : null;
  const suggested = weight === null ? null : suggestTarget(weight);
  const target = typedTarget === undefined ? (suggested?.middle ?? null) : typedTarget;

  async function save() {
    if (!name.trim()) return setError("Enter your name.");
    if (weightText.trim() && weight === null) {
      return setError("Enter your weight in lb, like 172.5, or leave it blank.");
    }
    await saveSetup(db, {
      name,
      bodyweight: weight,
      proteinTarget: target ? clampTarget(target) : null,
      today: localDate(),
    });
    void runner.run();
  }

  return (
    <main className="screen aura lg:max-w-lg">
      <h1 className="title mt-4">Before you start</h1>
      <p className="mt-2 text-lg text-muted">You can change all of this later.</p>
      <form
        className="mt-8 flex flex-1 flex-col gap-7"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <label className="flex flex-col gap-2 font-semibold">
          Your name
          <input
            autoComplete="off"
            maxLength={30}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setError(null);
            }}
            className={field}
          />
          {!guest && <span className="font-normal text-muted">Your crew sees this.</span>}
        </label>
        <label className="flex flex-col gap-2 font-semibold">
          Your weight in lb (optional)
          <input
            inputMode="decimal"
            autoComplete="off"
            placeholder="172.5"
            value={weightText}
            onChange={(event) => {
              setWeightText(event.target.value);
              setError(null);
            }}
            className={field}
          />
          <span className="font-normal text-muted">
            Only you see it. It&apos;s used to suggest a protein target.
          </span>
        </label>
        <div>
          <Stepper
            label="Protein a day, in grams (optional)"
            value={target}
            step={5}
            placeholder="Grams?"
            onChange={(value) => setTypedTarget(value === null ? null : Math.max(0, Math.round(value)))}
          />
          {suggested && (
            <p className="mt-1 text-center text-muted">
              {suggested.low} to {suggested.high} g suits your weight.
            </p>
          )}
        </div>
        <div className="mt-auto pt-4">
          <p role="alert" className="min-h-6 text-danger">
            {error}
          </p>
          <button type="submit" className="btn mt-2 primary">
            Save
          </button>
          <button
            type="button"
            onClick={() => void db.setMeta("setupDone", true)}
            className="btn mt-2 text-muted"
          >
            Skip for now
          </button>
        </div>
      </form>
    </main>
  );
}
