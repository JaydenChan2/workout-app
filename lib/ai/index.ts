import "server-only";
import { GoogleGenAI, ThinkingLevel, type Part } from "@google/genai";
import { z } from "zod";
import { AiError, toAiError } from "./errors";
import { workoutPrompt } from "./prompt";
import { parsedLogSchema, readParsedLog, type ExerciseOption, type ParsedLog } from "./schema";

const TIMEOUT_MS = 25_000;

/** Turns a voice clip into sets. The audio is sent to Gemini and never stored by us. */
export function parseWorkoutAudio(input: {
  audio: Uint8Array;
  mimeType: string;
  exercises: ExerciseOption[];
  currentExercise?: string;
}): Promise<ParsedLog> {
  const { audio, mimeType, exercises, currentExercise } = input;
  const data = Buffer.from(audio).toString("base64");
  return parseWorkout(
    { inlineData: { mimeType, data } },
    workoutPrompt({ source: "audio", exercises, currentExercise }),
    exercises,
  );
}

/** Turns a typed message into sets, for phrasings our own parser can't read. */
export function parseWorkoutText(input: {
  text: string;
  exercises: ExerciseOption[];
  currentExercise?: string;
}): Promise<ParsedLog> {
  const { text, exercises, currentExercise } = input;
  return parseWorkout(
    { text },
    workoutPrompt({ source: "text", exercises, currentExercise }),
    exercises,
  );
}

async function parseWorkout(
  part: Part,
  systemInstruction: string,
  exercises: ExerciseOption[],
): Promise<ParsedLog> {
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_LOGGING_MODEL;
  if (!apiKey || !model) throw new AiError("not_configured");

  try {
    const ai = new GoogleGenAI({
      apiKey,
      // One attempt only, so a quota error can't turn into a retry loop.
      httpOptions: { retryOptions: { attempts: 1 } },
    });
    const response = await ai.models.generateContent({
      model,
      contents: [{ role: "user", parts: [part] }],
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        responseJsonSchema: z.toJSONSchema(parsedLogSchema),
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        abortSignal: AbortSignal.timeout(TIMEOUT_MS),
      },
    });
    const parsed = readParsedLog(response.text, exercises);
    if (!parsed) throw new AiError("bad_output");
    return parsed;
  } catch (error) {
    throw toAiError(error);
  }
}
