import { parsedLogSchema } from "@/lib/ai/schema";
import type { Exercise } from "@/lib/db/types";
import { draftFromAi, type DraftEntry } from "./draft";
import { parseText } from "./parse";

export type Reading = { entries: DraftEntry[]; message: string | null };

/** Our own parser first. Gemini only when that isn't sure, and never a retry. */
export async function readTyped(
  text: string,
  exercises: Exercise[],
  current: Exercise,
): Promise<Reading> {
  const local = parseText(text, exercises, current.id);
  if (local.complete) return { entries: local.entries, message: null };

  // Whatever was understood still opens on the card, so nothing typed is wasted.
  const partial = (reason: string): Reading => ({
    entries: local.entries,
    message: `${reason} Fill in the rest below.`,
  });
  if (!navigator.onLine) return partial("You're offline, so only part of that was read.");
  try {
    const response = await fetch("/api/ai/parse-text", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text,
        exercises: exercises.map(({ name, aliases }) => ({ name, aliases })),
        currentExercise: current.name,
      }),
      signal: AbortSignal.timeout(30_000),
    });
    const body = await response.json();
    if (!response.ok) return partial(body.error?.message ?? "Couldn't read all of that.");
    const parsed = parsedLogSchema.safeParse(body.parsed);
    const entries = parsed.success ? draftFromAi(parsed.data, exercises) : [];
    if (!entries.length) return partial("Couldn't find any sets in that.");
    return { entries, message: null };
  } catch {
    return partial("Couldn't reach the server, so only part of that was read.");
  }
}
