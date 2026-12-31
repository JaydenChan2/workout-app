import "server-only";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { z } from "zod";
import { AiError, toAiError } from "./errors";
import { workoutPrompt } from "./prompt";
import { parsedLogSchema, readParsedLog, type ExerciseOption, type ParsedLog } from "./schema";

const TIMEOUT_MS = 25_000;

/** Turns a voice clip into sets. The audio is sent to Gemini and never stored by us. */
export async function parseWorkoutAudio(input: {
  audio: Uint8Array;
  mimeType: string;
  exercises: ExerciseOption[];
}): Promise<ParsedLog> {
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
      contents: [
        {
          role: "user",
          parts: [
            {
              inlineData: {
                mimeType: input.mimeType,
                data: Buffer.from(input.audio).toString("base64"),
              },
            },
          ],
        },
      ],
      config: {
        systemInstruction: workoutPrompt(input.exercises),
        responseMimeType: "application/json",
        responseJsonSchema: z.toJSONSchema(parsedLogSchema),
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        abortSignal: AbortSignal.timeout(TIMEOUT_MS),
      },
    });
    const parsed = readParsedLog(response.text, input.exercises);
    if (!parsed) throw new AiError("bad_output");
    return parsed;
  } catch (error) {
    throw toAiError(error);
  }
}
