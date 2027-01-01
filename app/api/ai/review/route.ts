import { z } from "zod";
import { reviewWeek } from "@/lib/ai";
import { refuseAi } from "@/lib/ai/gate";
import { aiFailure, fail, readBody } from "@/lib/ai/http";
import { weekFactsSchema, weekStartSchema } from "@/lib/coach/schema";
import { savedReview } from "@/lib/supabase/server";

export const maxDuration = 60;

const bodySchema = z.object({ weekStart: weekStartSchema, facts: weekFactsSchema });

export async function POST(request: Request) {
  // First, so strangers can't use up the Gemini quota.
  const refused = await refuseAi();
  if (refused) return refused;
  const body = await readBody(request, bodySchema, 30_000);
  if (!body) return fail(400, "bad_request", "Couldn't read that week.");

  try {
    // Once per week, even from another phone.
    const saved = await savedReview(body.weekStart);
    if (saved) return Response.json({ saved });
  } catch {
    return fail(503, "unavailable", "Couldn't check your saved reviews.");
  }
  try {
    return Response.json({ review: await reviewWeek(body.facts) });
  } catch (error) {
    return aiFailure("review", error);
  }
}
