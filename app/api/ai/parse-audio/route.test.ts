import { beforeEach, expect, test, vi } from "vitest";

const isSignedIn = vi.hoisted(() => vi.fn());
const parseWorkoutAudio = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({ isSignedIn }));
vi.mock("@/lib/ai", () => ({ parseWorkoutAudio }));

import { AiError } from "@/lib/ai/errors";
import { MAX_CLIP_BYTES } from "@/lib/audio/format";
import { POST } from "./route";

const send = (body: BodyInit, type = "audio/mp4;codecs=mp4a.40.2") =>
  POST(new Request("http://x/api", { method: "POST", body, headers: { "Content-Type": type } }));

beforeEach(() => {
  isSignedIn.mockReset().mockResolvedValue(true);
  parseWorkoutAudio.mockReset().mockResolvedValue({ transcript: "", entries: [] });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

test("signed-out requests never reach Gemini", async () => {
  isSignedIn.mockResolvedValue(false);
  expect((await send("clip")).status).toBe(401);
  expect(parseWorkoutAudio).not.toHaveBeenCalled();
});

test("rejects wrong, empty and oversized clips before Gemini", async () => {
  expect((await send("clip", "text/plain")).status).toBe(415);
  expect((await send("")).status).toBe(400);
  expect((await send(new Uint8Array(MAX_CLIP_BYTES + 1))).status).toBe(413);
  expect(parseWorkoutAudio).not.toHaveBeenCalled();
});

test("returns the parsed log with format and size", async () => {
  const response = await send("clip");
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    parsed: { transcript: "", entries: [] },
    mimeType: "audio/mp4",
    bytes: 4,
  });
});

test("passes quota errors through as 429", async () => {
  parseWorkoutAudio.mockRejectedValue(new AiError("quota", 429));
  const response = await send("clip");
  expect(response.status).toBe(429);
  expect((await response.json()).error.code).toBe("quota");
});
