"use client";

import { useState } from "react";
import type { Exercise } from "@/lib/db/types";
import { MAX_TEXT_LENGTH } from "@/lib/logging/limits";
import { readTyped, type Reading } from "@/lib/logging/read";
import { ConfirmSheet, type Saved } from "./confirm-sheet";
import { useSession } from "./session";
import { Sheet } from "./ui";

export function TypeSheet({
  workoutId,
  current,
  start = "",
  onClose,
  onSaved,
}: {
  workoutId: string;
  current: Exercise;
  /** What voice heard, when that needs fixing by hand. */
  start?: string;
  onClose: () => void;
  onSaved: (last: Saved) => void;
}) {
  const { catalog, guest } = useSession();
  const [typed, setTyped] = useState(start.slice(0, MAX_TEXT_LENGTH));
  const [reading, setReading] = useState(false);
  const [result, setResult] = useState<Reading | null>(null);

  async function read() {
    if (!typed.trim() || reading) return;
    setReading(true);
    setResult(await readTyped(typed.trim(), catalog.exercises, current, !guest));
    setReading(false);
  }

  if (result) {
    return (
      <ConfirmSheet
        // A separate dialog from the text box, so it opens at the bottom.
        key="confirm"
        workoutId={workoutId}
        draft={result.entries}
        message={result.message}
        source="text"
        backLabel="Change the text"
        onBack={() => setResult(null)}
        onClose={onClose}
        onSaved={onSaved}
      />
    );
  }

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
          Leave out the exercise to use {current.name}.
          {!guest && " Tricky wording goes to Google's AI, so don't type names."}
        </p>
        <button
          type="submit"
          disabled={!typed.trim() || reading}
          className="btn mt-4 primary"
        >
          {reading ? "Reading…" : "Check it"}
        </button>
      </form>
    </Sheet>
  );
}
