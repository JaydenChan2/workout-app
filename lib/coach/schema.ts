import { z } from "zod";

// Everything here is worked out by our own code. These shapes are also the full list of what
// Google gets: no names, bodyweight, check-ins, pain notes or set notes.

const name = z.string().min(1).max(80);
const number = z.number().finite();

export const weekFactsSchema = z.object({
  training_days: number,
  needed_days: number,
  /** Null in the first week, which may have started partway through. */
  missed_days: number.nullable(),
  volume_lb: number,
  previous_week_volume_lb: number.nullable(),
  average_reps_left: number.nullable(),
  hard_sets: z.array(z.object({ muscle: name, sets: number })).max(20),
  lifts: z
    .array(
      z.object({
        exercise: name,
        best_set: name,
        estimated_1rm_lb: number.nullable(),
        best_1rm_in_4_weeks_before_lb: number.nullable(),
        sessions_ever: number,
        stalled: z.boolean(),
      }),
    )
    .max(40),
  prs: z.array(z.object({ exercise: name, record: name })).max(40),
  protein: z
    .object({ average_g: number, days_logged: number, target_g: number.nullable() })
    .nullable(),
});
export type WeekFacts = z.infer<typeof weekFactsSchema>;

export const historySchema = z.object({
  weeks: z
    .array(
      z.object({
        weeks_ago: number,
        training_days: number,
        needed_days: number,
        volume_lb: number,
        average_reps_left: number.nullable(),
      }),
    )
    .max(12),
  lifts: z
    .array(
      z.object({
        exercise: name,
        stalled: z.boolean(),
        app_suggests_next: z.string().max(200),
        sessions: z
          .array(
            z.object({
              days_ago: number,
              planned: name,
              sets: z.array(name).max(30),
              estimated_1rm_lb: number.nullable(),
            }),
          )
          .max(8),
      }),
    )
    .max(25),
  protein_last_4_weeks: weekFactsSchema.shape.protein,
});
export type History = z.infer<typeof historySchema>;

const line = z.string().trim().min(1);
export const reviewSchema = z.object({
  summary: line,
  wins: z.array(line),
  stalls: z.array(line),
  suggestions: z.array(line),
});
export type Review = z.infer<typeof reviewSchema>;

export const answerSchema = z.object({ enough_data: z.boolean(), answer: line });
export type Answer = z.infer<typeof answerSchema>;

export const swapSchema = z.object({
  picks: z.array(z.object({ exercise: line, reason: line })),
});
export type SwapPicks = z.infer<typeof swapSchema>;

export const MAX_SUGGESTIONS = 3;
export const MAX_QUESTION = 300;
export const questionSchema = z.string().trim().min(1).max(MAX_QUESTION);

/** Monday of the week being reviewed, as the user's local date. */
export const weekStartSchema = z.iso
  .date()
  .refine((date) => new Date(`${date}T00:00:00Z`).getUTCDay() === 1);
