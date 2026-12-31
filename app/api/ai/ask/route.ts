import { z } from "zod";
import { askHistory } from "@/lib/ai";
import { aiFailure, fail, readBody } from "@/lib/ai/http";
import { historySchema, questionSchema } from "@/lib/coach/schema";
import { isSignedIn } from "@/lib/supabase/server";

export const maxDuration = 60;

const bodySchema = z.object({ question: questionSchema, history: historySchema });

export async function POST(request: Request) {
  // First, so strangers can't use up the Gemini quota.
  if (!(await isSignedIn())) return fail(401, "signed_out", "Log in again to use this.");
  const body = await readBody(request, bodySchema, 80_000);
  if (!body) return fail(400, "bad_request", "Couldn't read that question.");
  try {
    return Response.json(await askHistory(body));
  } catch (error) {
    return aiFailure("ask", error);
  }
}
