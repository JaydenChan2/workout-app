export type AiErrorCode = "quota" | "timeout" | "bad_output" | "busy" | "unavailable" | "not_configured";

const DETAILS: Record<AiErrorCode, { status: number; message: string }> = {
  quota: { status: 429, message: "The free AI limit is used up for now." },
  timeout: { status: 504, message: "That took too long. Try again." },
  bad_output: { status: 502, message: "Couldn't make sense of that." },
  busy: { status: 503, message: "Google's AI is busy right now." },
  unavailable: { status: 502, message: "Gemini didn't accept the request." },
  not_configured: { status: 503, message: "Gemini isn't set up on the server." },
};

export class AiError extends Error {
  readonly status: number;
  constructor(
    readonly code: AiErrorCode,
    /** HTTP status Gemini replied with, to help debug format problems. */
    readonly upstreamStatus?: number,
  ) {
    super(DETAILS[code].message);
    this.name = "AiError";
    this.status = DETAILS[code].status;
  }
}

export function toAiError(error: unknown): AiError {
  if (error instanceof AiError) return error;
  if (error instanceof Error && ["AbortError", "TimeoutError"].includes(error.name)) {
    return new AiError("timeout");
  }
  const status =
    typeof error === "object" && error !== null && "status" in error
      ? Number(error.status) || undefined
      : undefined;
  if (status === 429) return new AiError("quota", status);
  if (status === 504) return new AiError("timeout", status);
  if (status && status >= 500) return new AiError("busy", status);
  return new AiError("unavailable", status);
}
