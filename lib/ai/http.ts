import type { z } from "zod";
import { toAiError } from "./errors";

export function fail(status: number, code: string, message: string, upstreamStatus?: number) {
  return Response.json({ error: { code, message, upstreamStatus } }, { status });
}

/** Logs the reason only: never what was said or typed. */
export function aiFailure(route: string, error: unknown) {
  const { status, code, message, upstreamStatus } = toAiError(error);
  console.error(`${route} failed`, code, upstreamStatus ?? "");
  return fail(status, code, message, upstreamStatus);
}

/** Reads a JSON body of a known shape. Null if it's too big, malformed or the wrong shape. */
export async function readBody<T>(
  request: Request,
  schema: z.ZodType<T>,
  maxLength: number,
): Promise<T | null> {
  const raw = await request.text();
  if (raw.length > maxLength) return null;
  try {
    return schema.safeParse(JSON.parse(raw)).data ?? null;
  } catch {
    return null;
  }
}
