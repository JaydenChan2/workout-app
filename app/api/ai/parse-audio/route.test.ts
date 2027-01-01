import { beforeEach, expect, test, vi } from "vitest";

const isSignedIn = vi.hoisted(() => vi.fn());
const mayUseAi = vi.hoisted(() => vi.fn());
const parseWorkoutAudio = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({ isSignedIn, mayUseAi }));
vi.mock("@/lib/ai", () => ({ parseWorkoutAudio }));

import { AiError } from "@/lib/ai/errors";
import { POST } from "./route";

const context = {
  exercises: [{ name: "Bench", aliases: [] }],
  currentExercise: "Bench",
};
const send = (audio: Blob | string, body: unknown = context) => {
  const form = new FormData();
  form.set("audio", audio);
  form.set("context", typeof body === "string" ? body : JSON.stringify(body));
  return POST(new Request("http://x/api", { method: "POST", body: form }));
};
const clip = (type = "audio/mp4;codecs=mp4a.40.2", size = 3) => new Blob([new Uint8Array(size)], { type });

beforeEach(() => {
  isSignedIn.mockReset().mockResolvedValue(true);
  mayUseAi.mockReset().mockResolvedValue(true);
  parseWorkoutAudio.mockReset().mockResolvedValue({ transcript: "", entries: [] });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

test("signed-out and malformed requests never reach Gemini", async () => {
  isSignedIn.mockResolvedValueOnce(false);
  expect((await send(clip())).status).toBe(401);
  expect((await send("not a file")).status).toBe(400);
  expect((await send(clip(), "not json")).status).toBe(400);
  expect((await send(clip(), { ...context, exercises: [] })).status).toBe(400);
  expect((await send(clip("audio/ogg"))).status).toBe(415);
  expect((await send(clip("audio/mp4", 0))).status).toBe(400);
  expect((await send(clip("audio/mp4", 4_000_001))).status).toBe(413);
  expect((await POST(new Request("http://x/api", { method: "POST", body: "raw" }))).status).toBe(400);
  expect(parseWorkoutAudio).not.toHaveBeenCalled();
});

test("passes on the clip and context, and nothing else", async () => {
  const response = await send(clip(), { ...context, email: "a@b.c" });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ parsed: { transcript: "", entries: [] } });
  expect(parseWorkoutAudio).toHaveBeenCalledWith({
    audio: new Uint8Array(3),
    mimeType: "audio/mp4",
    ...context,
  });
});

test("quota errors come through", async () => {
  parseWorkoutAudio.mockRejectedValue(new AiError("quota", 429));
  const response = await send(clip());
  expect(response.status).toBe(429);
  expect((await response.json()).error.code).toBe("quota");
});
