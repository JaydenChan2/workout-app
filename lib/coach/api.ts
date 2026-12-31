import { z } from "zod";
import { answerSchema, reviewSchema, swapSchema, weekFactsSchema } from "./schema";
import type { Answer, History, SwapPicks, WeekFacts } from "./schema";

/** What's kept for a week: the AI's words beside the numbers they were based on. */
export const savedReviewSchema = reviewSchema.extend({ facts: weekFactsSchema });
export type SavedReview = z.infer<typeof savedReviewSchema>;

export type Result<T> = { ok: true; value: T } | { ok: false; message: string };

/** One request, never a retry. */
async function post<T>(path: string, body: object, schema: z.ZodType<T>): Promise<Result<T>> {
  if (!navigator.onLine) return { ok: false, message: "You're offline, and this needs signal." };
  try {
    const response = await fetch(`/api/ai/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(65_000),
    });
    const reply = await response.json();
    if (!response.ok) {
      return { ok: false, message: reply.error?.message ?? "Something went wrong." };
    }
    const parsed = schema.safeParse(reply);
    if (parsed.success) return { ok: true, value: parsed.data };
    return { ok: false, message: "Couldn't make sense of the reply." };
  } catch {
    return { ok: false, message: "Couldn't reach the server." };
  }
}

export async function requestReview(
  weekStart: string,
  facts: WeekFacts,
): Promise<Result<SavedReview>> {
  const reply = await post(
    "review",
    { weekStart, facts },
    z.union([z.object({ saved: savedReviewSchema }), z.object({ review: reviewSchema })]),
  );
  if (!reply.ok) return reply;
  // Already done on another phone: keep that one, with the numbers it was based on.
  const value = "saved" in reply.value ? reply.value.saved : { ...reply.value.review, facts };
  return { ok: true, value };
}

export const requestAnswer = (question: string, history: History): Promise<Result<Answer>> =>
  post("ask", { question, history }, answerSchema);

type Option = { name: string; muscle: string };
export const requestSwap = (
  request: string,
  current: Option,
  options: Option[],
): Promise<Result<SwapPicks>> => post("swap", { request, current, options }, swapSchema);
