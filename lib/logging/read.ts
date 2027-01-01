import { parsedLogSchema } from "@/lib/ai/schema";
import type { Exercise } from "@/lib/db/types";
import { draftFromAi, type DraftEntry, type LastSets } from "./draft";
import { parseText } from "./parse";

export type Reading = { entries: DraftEntry[]; message: string | null };

/** Our own parser first. Gemini only when that isn't sure, and never a retry. */
export async function readTyped(
  text: string,
  exercises: Exercise[],
  current: Exercise,
  useAi = true,
): Promise<Reading> {
  const local = parseText(text, exercises, current.id);
  if (local.complete) return { entries: local.entries, message: null };

  // Whatever was understood still opens on the card, so nothing typed is wasted.
  const partial = (reason: string): Reading => ({
    entries: local.entries,
    message: `${reason} Fill in the rest below.`,
  });
  if (!useAi) return partial("Only part of that was read.");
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

export type Heard =
  | { ok: true; transcript: string; entries: DraftEntry[] }
  /** The transcript is kept when there is one, so it can be fixed by typing. */
  | { ok: false; transcript: string; message: string };

/** One request per clip, never a retry. The clip isn't kept anywhere. */
export async function readSpoken(input: {
  clip: Blob;
  /** Today's exercises, which is all Gemini gets to choose from. */
  today: Exercise[];
  all: Exercise[];
  current: Exercise;
  /** Stays on the phone. Our code works out "up 5", not Gemini. */
  lastSets: LastSets;
  signal: AbortSignal;
}): Promise<Heard> {
  const { clip, today, all, current, lastSets, signal } = input;
  const failed = (message: string, transcript = ""): Heard => ({ ok: false, transcript, message });
  if (!navigator.onLine) return failed("You're offline, and voice needs signal.");
  const form = new FormData();
  form.set("audio", clip);
  form.set(
    "context",
    JSON.stringify({
      exercises: today.map(({ name, aliases }) => ({ name, aliases })),
      currentExercise: current.name,
    }),
  );
  try {
    const response = await fetch("/api/ai/parse-audio", {
      method: "POST",
      body: form,
      signal: AbortSignal.any([signal, AbortSignal.timeout(35_000)]),
    });
    const body = await response.json();
    if (!response.ok) return failed(body.error?.message ?? "Couldn't read that clip.");
    const parsed = parsedLogSchema.safeParse(body.parsed);
    if (!parsed.success) return failed("Couldn't make sense of that.");
    const transcript = parsed.data.transcript.trim();
    const entries = suggestExercises(draftFromAi(parsed.data, today, lastSets), transcript, all, current.id);
    if (entries.length) return { ok: true, transcript, entries };
    return failed(transcript ? "Couldn't find any sets in that." : "Didn't catch that.", transcript);
  } catch {
    return failed("Couldn't reach the server.");
  }
}

/** An exercise that isn't in today's workout still has to be picked, but the likely one goes first. */
export function suggestExercises(
  entries: DraftEntry[],
  transcript: string,
  all: Exercise[],
  currentId: number,
): DraftEntry[] {
  // "Up 5" on its own isn't a pull-up.
  const own = parseText(transcript.replace(/^\s*(up|down)\b/i, ""), all, null).entries;
  const matched = own.length === entries.length;
  return entries.map((entry, i) => {
    if (entry.exerciseId !== null) return entry;
    const { exerciseId = null, options = [] } = matched ? own[i] : {};
    const likely = exerciseId === null ? options : [exerciseId];
    return { ...entry, options: likely.length ? likely : [currentId] };
  });
}
