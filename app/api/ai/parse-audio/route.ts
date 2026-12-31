import { parseWorkoutAudio } from "@/lib/ai";
import { aiFailure, fail } from "@/lib/ai/http";
import { contextSchema } from "@/lib/ai/request";
import { acceptedAudioType, MAX_CLIP_BYTES } from "@/lib/audio/format";
import { isSignedIn } from "@/lib/supabase/server";

export const maxDuration = 30;

/** Room for the exercise list and the form's own wrapping. */
const MAX_CONTEXT = 20_000;

export async function POST(request: Request) {
  // First, so strangers can't use up the Gemini quota.
  if (!(await isSignedIn())) return fail(401, "signed_out", "Log in again to use voice.");
  if (Number(request.headers.get("content-length")) > MAX_CLIP_BYTES + MAX_CONTEXT) {
    return fail(413, "too_large", "That clip is too long.");
  }

  let clip: FormDataEntryValue | null;
  let context: unknown;
  try {
    const form = await request.formData();
    clip = form.get("audio");
    const text = form.get("context");
    if (typeof text !== "string" || text.length > MAX_CONTEXT) throw new Error("bad context");
    context = JSON.parse(text);
  } catch {
    return fail(400, "bad_request", "Couldn't read that clip.");
  }
  const parsedContext = contextSchema.safeParse(context);
  if (!(clip instanceof Blob) || !parsedContext.success) {
    return fail(400, "bad_request", "Couldn't read that clip.");
  }
  const mimeType = acceptedAudioType(clip.type);
  if (!mimeType) return fail(415, "bad_format", "That audio format isn't supported.");
  if (clip.size === 0) return fail(400, "empty", "That clip was empty.");
  if (clip.size > MAX_CLIP_BYTES) return fail(413, "too_large", "That clip is too long.");

  try {
    const audio = new Uint8Array(await clip.arrayBuffer());
    return Response.json({
      parsed: await parseWorkoutAudio({ audio, mimeType, ...parsedContext.data }),
    });
  } catch (error) {
    return aiFailure("parse-audio", error);
  }
}
