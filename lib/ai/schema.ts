import { z } from "zod";

export const parsedLogSchema = z.object({
  transcript: z.string(),
  entries: z.array(
    z.object({
      exercise: z.string().nullable(),
      sets: z.array(
        z.object({
          weight: z.number().min(-300).max(2000).nullable(),
          unit: z.enum(["lb", "kg"]).nullable(),
          reps: z.number().int().min(0).max(200).nullable(),
          rir: z.number().int().min(0).max(4).nullable(),
          /** Difference from their previous set, for "up 5". Our code does the sum. */
          change: z.number().min(-500).max(500).nullable(),
          same_reps: z.boolean(),
        }),
      ),
      note: z.string().nullable(),
    }),
  ),
});

export type ParsedLog = z.infer<typeof parsedLogSchema>;

export type ExerciseOption = { name: string; aliases: string[] };

/** Parses the model's reply. Returns null if it isn't valid. */
export function readParsedLog(
  text: string | undefined,
  exercises: ExerciseOption[],
): ParsedLog | null {
  let json: unknown;
  try {
    json = JSON.parse(text ?? "");
  } catch {
    return null;
  }
  const result = parsedLogSchema.safeParse(json);
  if (!result.success) return null;

  // The model is told to use listed names only. Enforce it here too.
  const names = new Map(exercises.map((e) => [e.name.toLowerCase(), e.name]));
  return {
    ...result.data,
    entries: result.data.entries.map((entry) => ({
      ...entry,
      exercise: names.get(entry.exercise?.trim().toLowerCase() ?? "") ?? null,
    })),
  };
}
