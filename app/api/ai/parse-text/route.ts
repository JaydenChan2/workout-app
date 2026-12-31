import { z } from "zod";
import { parseWorkoutText } from "@/lib/ai";
import { aiFailure, fail } from "@/lib/ai/http";
import { contextSchema } from "@/lib/ai/request";
import { MAX_TEXT_LENGTH } from "@/lib/logging/limits";
import { isSignedIn } from "@/lib/supabase/server";

export const maxDuration = 30;

const MAX_BODY = 20_000;
const bodySchema = contextSchema.extend({
  text: z.string().trim().min(1).max(MAX_TEXT_LENGTH),
});

export async function POST(request: Request) {
  // First, so strangers can't use up the Gemini quota.
  if (!(await isSignedIn())) return fail(401, "signed_out", "Log in again to use this.");

  const raw = await request.text();
  if (raw.length > MAX_BODY) return fail(413, "too_large", "That's too long.");
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return fail(400, "bad_request", "Couldn't read that.");
  }
  const body = bodySchema.safeParse(json);
  if (!body.success) return fail(400, "bad_request", "Couldn't read that.");

  try {
    return Response.json({ parsed: await parseWorkoutText(body.data) });
  } catch (error) {
    return aiFailure("parse-text", error);
  }
}
