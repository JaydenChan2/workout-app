import { parseWorkoutAudio } from "@/lib/ai";
import { toAiError } from "@/lib/ai/errors";
import type { ExerciseOption } from "@/lib/ai/schema";
import { acceptedAudioType, MAX_CLIP_BYTES } from "@/lib/audio/format";
import { isSignedIn } from "@/lib/supabase/server";

export const maxDuration = 30;

// Mic test only. Milestone 6 sends today's exercises instead.
const TEST_EXERCISES: ExerciseOption[] = [
  { name: "Barbell Bench Press", aliases: ["bench", "flat bench"] },
  { name: "Lat Pulldown", aliases: ["pulldown", "pulldowns", "lats"] },
  { name: "Pull-Up (or Assisted)", aliases: ["pullups", "pull ups", "assisted pullups"] },
  { name: "Barbell Back Squat", aliases: ["squat", "squats"] },
  { name: "Dumbbell Lateral Raise", aliases: ["lat raise", "lateral raises", "side raises"] },
];

function fail(status: number, code: string, message: string, upstreamStatus?: number) {
  return Response.json({ error: { code, message, upstreamStatus } }, { status });
}

export async function POST(request: Request) {
  // First, so strangers can't use up the Gemini quota.
  if (!(await isSignedIn())) return fail(401, "signed_out", "Log in again to use voice.");

  const mimeType = acceptedAudioType(request.headers.get("content-type"));
  if (!mimeType) return fail(415, "bad_format", "That audio format isn't supported.");
  if (Number(request.headers.get("content-length")) > MAX_CLIP_BYTES) {
    return fail(413, "too_large", "That clip is too long.");
  }

  const audio = new Uint8Array(await request.arrayBuffer());
  if (audio.byteLength === 0) return fail(400, "empty", "That clip was empty.");
  if (audio.byteLength > MAX_CLIP_BYTES) return fail(413, "too_large", "That clip is too long.");

  const startedAt = performance.now();
  try {
    const parsed = await parseWorkoutAudio({ audio, mimeType, exercises: TEST_EXERCISES });
    return Response.json({
      parsed,
      mimeType,
      bytes: audio.byteLength,
      geminiMs: Math.round(performance.now() - startedAt),
    });
  } catch (error) {
    const aiError = toAiError(error);
    // Log the reason only: never the audio or what was said.
    console.error("parse-audio failed", aiError.code, aiError.upstreamStatus ?? "");
    return fail(aiError.status, aiError.code, aiError.message, aiError.upstreamStatus);
  }
}
