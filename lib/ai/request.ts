import { z } from "zod";

const name = z.string().min(1).max(80);

/** What a phone may ask Gemini to match against. No names, emails or ids of people. */
export const contextSchema = z.object({
  exercises: z
    .array(z.object({ name, aliases: z.array(name).max(12) }))
    .min(1)
    .max(100),
  currentExercise: name.optional(),
});
