import type { SavedReview } from "./api";

/** Made up, to show what a review looks like before there's a real one. Nothing was sent to the AI. */
export const SAMPLE_REVIEW: SavedReview = {
  summary:
    "A solid week: all 4 planned days done and more volume than the week before. Your bench moved up while your squat has been stuck for a few sessions.",
  wins: ["Bench press went up to 140 lb for 8 reps.", "You trained all 4 days your split asks for."],
  stalls: ["Back squat has stayed at 185 lb for 6 for three sessions."],
  suggestions: [
    "On squats, aim for one more rep on your first set before adding weight.",
    "Protein averaged 128 g against a 150 g target, so one more serving a day would cover it.",
  ],
  facts: {
    training_days: 4,
    needed_days: 4,
    missed_days: 0,
    volume_lb: 48200,
    previous_week_volume_lb: 45900,
    average_reps_left: 1.8,
    hard_sets: [
      { muscle: "chest", sets: 10 },
      { muscle: "quads", sets: 9 },
    ],
    lifts: [
      {
        exercise: "Barbell Bench Press",
        best_set: "140 lb × 8",
        estimated_1rm_lb: 177,
        best_1rm_in_4_weeks_before_lb: 171,
        sessions_ever: 12,
        stalled: false,
      },
      {
        exercise: "Barbell Back Squat",
        best_set: "185 lb × 6",
        estimated_1rm_lb: 222,
        best_1rm_in_4_weeks_before_lb: 222,
        sessions_ever: 11,
        stalled: true,
      },
    ],
    prs: [{ exercise: "Barbell Bench Press", record: "140 lb × 8" }],
    protein: { average_g: 128, days_logged: 6, target_g: 150 },
  },
};
