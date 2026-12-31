import "server-only";
import { GoogleGenAI, ThinkingLevel, type Part } from "@google/genai";
import { z } from "zod";
import {
  answerSchema,
  MAX_SUGGESTIONS,
  reviewSchema,
  swapSchema,
  type Answer,
  type History,
  type Review,
  type SwapPicks,
  type WeekFacts,
} from "@/lib/coach/schema";
import { askPrompt, reviewPrompt, swapPrompt } from "./coach-prompt";
import { AiError, toAiError } from "./errors";
import { workoutPrompt } from "./prompt";
import { parsedLogSchema, readParsedLog, type ExerciseOption, type ParsedLog } from "./schema";

/** Logging has to be quick, because someone is waiting between sets. */
const LOGGING_TIMEOUT_MS = 25_000;
/** The bigger model is slower. Stays under the 60 seconds its routes are allowed. */
const REVIEW_TIMEOUT_MS = 55_000;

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
  return generate({
    model: process.env.GEMINI_LOGGING_MODEL,
    thinking: ThinkingLevel.MINIMAL,
    systemInstruction,
    parts: [part],
    schema: parsedLogSchema,
    read: (text) => readParsedLog(text, exercises),
  });
}

/** Explains a week. Every number in it was already worked out by our own code. */
export async function reviewWeek(facts: WeekFacts): Promise<Review> {
  const review = await generate({
    model: process.env.GEMINI_REVIEW_MODEL,
    thinking: ThinkingLevel.LOW,
    timeoutMs: REVIEW_TIMEOUT_MS,
    systemInstruction: reviewPrompt,
    parts: [{ text: JSON.stringify(facts) }],
    schema: reviewSchema,
  });
  const top = (lines: string[]) => lines.slice(0, MAX_SUGGESTIONS);
  return {
    summary: review.summary,
    wins: top(review.wins),
    stalls: top(review.stalls),
    suggestions: top(review.suggestions),
  };
}

export function askHistory(input: { question: string; history: History }): Promise<Answer> {
  return generate({
    model: process.env.GEMINI_REVIEW_MODEL,
    thinking: ThinkingLevel.LOW,
    timeoutMs: REVIEW_TIMEOUT_MS,
    systemInstruction: askPrompt,
    parts: [
      { text: `History: ${JSON.stringify(input.history)}` },
      { text: `Question: ${JSON.stringify(input.question)}` },
    ],
    schema: answerSchema,
  });
}

export type SwapOption = { name: string; muscle: string };

export async function suggestSwap(input: {
  request: string;
  current: SwapOption;
  options: SwapOption[];
}): Promise<SwapPicks> {
  const { request, current, options } = input;
  const { picks } = await generate({
    model: process.env.GEMINI_LOGGING_MODEL,
    thinking: ThinkingLevel.MINIMAL,
    systemInstruction: `${swapPrompt}\n\nOriginal exercise: ${JSON.stringify(current)}\nAllowed list: ${JSON.stringify(options)}`,
    parts: [{ text: request }],
    schema: swapSchema,
  });
  // The model is told to use the list. Enforce it here too.
  const allowed = new Set(options.map((option) => option.name));
  const seen = new Set<string>();
  return {
    picks: picks
      .filter(({ exercise }) => allowed.has(exercise) && !seen.has(exercise) && seen.add(exercise))
      .slice(0, MAX_SUGGESTIONS),
  };
}

async function generate<T>(input: {
  model: string | undefined;
  thinking: ThinkingLevel;
  timeoutMs?: number;
  systemInstruction: string;
  parts: Part[];
  schema: z.ZodType<T>;
  /** For replies that need more than the schema check. Null means unusable. */
  read?: (text: string | undefined) => T | null;
}): Promise<T> {
  const { model, thinking, systemInstruction, parts, schema, read } = input;
  const { timeoutMs = LOGGING_TIMEOUT_MS } = input;
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !model) throw new AiError("not_configured");

  try {
    const ai = new GoogleGenAI({
      apiKey,
      // One attempt only, so a quota error can't turn into a retry loop.
      httpOptions: { retryOptions: { attempts: 1 } },
    });
    const response = await ai.models.generateContent({
      model,
      contents: [{ role: "user", parts }],
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        responseJsonSchema: z.toJSONSchema(schema),
        thinkingConfig: { thinkingLevel: thinking },
        abortSignal: AbortSignal.timeout(timeoutMs),
      },
    });
    const result = read ? read(response.text) : readJson(response.text, schema);
    if (!result) throw new AiError("bad_output");
    return result;
  } catch (error) {
    throw toAiError(error);
  }
}

function readJson<T>(text: string | undefined, schema: z.ZodType<T>): T | null {
  try {
    return schema.safeParse(JSON.parse(text ?? "")).data ?? null;
  } catch {
    return null;
  }
}
