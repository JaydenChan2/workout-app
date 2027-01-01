"use client";

import { useState } from "react";
import { requestSwap } from "@/lib/coach/api";
import { mentionsPain } from "@/lib/coach/facts";
import { MAX_QUESTION } from "@/lib/coach/schema";
import type { Exercise, PlanItem } from "@/lib/db/types";
import { swapOptions } from "@/lib/workout/plan";
import { PainAdvice } from "./pain-advice";
import { useSession } from "./session";
import { Sheet } from "./ui";

type Pick = { exercise: Exercise; reason: string | null };

export function SwapSheet({
  exercise,
  plan,
  onSwap,
  onClose,
}: {
  exercise: Exercise;
  plan: PlanItem[];
  onSwap: (exerciseId: number) => Promise<void>;
  onClose: () => void;
}) {
  const { catalog, guest } = useSession();
  const options = swapOptions(catalog, plan, exercise.id);
  return (
    <Sheet title={`Swap ${exercise.name}`} onClose={onClose}>
      <p className="mb-3 text-muted">Just for this workout.</p>
      <Choices picks={options.map((option) => ({
          exercise: option,
          reason: option.swap_group === exercise.swap_group ? null : "Different movement, same main muscle",
        }))} onSwap={onSwap} />
      {options.length === 0 && (
        <p className="text-lg">Every similar exercise is already in this workout.</p>
      )}
      {!guest && <SomethingElse exercise={exercise} plan={plan} onSwap={onSwap} />}
    </Sheet>
  );
}

function Choices({ picks, onSwap }: { picks: Pick[]; onSwap: (id: number) => Promise<void> }) {
  return (
    <ul className="flex flex-col gap-2">
      {picks.map(({ exercise, reason }) => (
        <li key={exercise.id}>
          <button
            type="button"
            className="btn justify-start quiet py-2 text-left"
            onClick={() => void onSwap(exercise.id)}
          >
            <span className="min-w-0">
              {exercise.name}
              {reason && <span className="block text-base font-normal text-muted">{reason}</span>}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function SomethingElse({
  exercise,
  plan,
  onSwap,
}: {
  exercise: Exercise;
  plan: PlanItem[];
  onSwap: (id: number) => Promise<void>;
}) {
  const { catalog } = useSession();
  const [request, setRequest] = useState("");
  const [loading, setLoading] = useState(false);
  const [picks, setPicks] = useState<Pick[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pain, setPain] = useState(false);

  async function ask() {
    const text = request.trim();
    if (!text || loading) return;
    const used = new Set(plan.map((item) => item.exercise_id));
    const free = catalog.exercises.filter((e) => !used.has(e.id));
    const describe = (e: Exercise) => ({ name: e.name, muscle: e.muscle_group });
    const hurts = mentionsPain(text);
    setLoading(true);
    setPicks(null);
    setError(null);
    setPain(hurts);
    const result = await requestSwap(text, describe(exercise), free.map(describe));
    if (result.ok) {
      setPicks(
        result.value.picks.flatMap((pick) => {
          const match = free.find((e) => e.name === pick.exercise);
          // With pain involved, a reason could sound like a promise that the exercise is safe.
          return match ? [{ exercise: match, reason: hurts ? null : pick.reason }] : [];
        }),
      );
    } else {
      setError(result.message);
    }
    setLoading(false);
  }

  return (
    <form
      className="mt-6"
      onSubmit={(event) => {
        event.preventDefault();
        void ask();
      }}
    >
      <label className="flex flex-col gap-2 font-semibold">
        Something else
        <input
          autoComplete="off"
          enterKeyHint="send"
          maxLength={MAX_QUESTION}
          placeholder="All the cables are taken"
          value={request}
          onChange={(event) => setRequest(event.target.value)}
          className="min-h-14 w-full rounded-xl border border-line bg-bg px-4 text-lg font-normal placeholder:text-muted"
        />
      </label>
      <p className="mt-2 text-muted">Goes to Google&apos;s AI, so don&apos;t type names.</p>
      {pain && <PainAdvice className="mt-3 font-semibold" />}
      <div role="status" className="mt-3">
        {picks && picks.length > 0 && <Choices picks={picks} onSwap={onSwap} />}
        {picks?.length === 0 && <p className="text-lg">Nothing in the app fits that.</p>}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-lg text-danger">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={!request.trim() || loading}
        className="btn mt-3 quiet"
      >
        {loading ? "Looking…" : "Find a swap"}
      </button>
    </form>
  );
}
