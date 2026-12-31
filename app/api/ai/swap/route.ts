import { z } from "zod";
import { suggestSwap } from "@/lib/ai";
import { aiFailure, fail, readBody } from "@/lib/ai/http";
import { questionSchema } from "@/lib/coach/schema";
import { isSignedIn } from "@/lib/supabase/server";

export const maxDuration = 30;

const option = z.object({ name: z.string().min(1).max(80), muscle: z.string().min(1).max(40) });
const bodySchema = z.object({
  request: questionSchema,
  current: option,
  options: z.array(option).min(1).max(100),
});

export async function POST(request: Request) {
  // First, so strangers can't use up the Gemini quota.
  if (!(await isSignedIn())) return fail(401, "signed_out", "Log in again to use this.");
  const body = await readBody(request, bodySchema, 20_000);
  if (!body) return fail(400, "bad_request", "Couldn't read that.");
  try {
    return Response.json(await suggestSwap(body));
  } catch (error) {
    return aiFailure("swap", error);
  }
}
