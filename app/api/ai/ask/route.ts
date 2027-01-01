import { z } from "zod";
import { askHistory } from "@/lib/ai";
import { refuseAi } from "@/lib/ai/gate";
import { aiFailure, fail, readBody } from "@/lib/ai/http";
import { historySchema, questionSchema } from "@/lib/coach/schema";

export const maxDuration = 60;

const bodySchema = z.object({ question: questionSchema, history: historySchema });

export async function POST(request: Request) {
  // First, so strangers can't use up the Gemini quota.
  const refused = await refuseAi();
  if (refused) return refused;
  const body = await readBody(request, bodySchema, 80_000);
  if (!body) return fail(400, "bad_request", "Couldn't read that question.");
  try {
    return Response.json(await askHistory(body));
  } catch (error) {
    return aiFailure("ask", error);
  }
}
