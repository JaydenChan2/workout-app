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
