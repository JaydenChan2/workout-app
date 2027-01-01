import { beforeEach, expect, test, vi } from "vitest";

const isSignedIn = vi.hoisted(() => vi.fn());
const mayUseAi = vi.hoisted(() => vi.fn());
const parseWorkoutText = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({ isSignedIn, mayUseAi }));
vi.mock("@/lib/ai", () => ({ parseWorkoutText }));

import { AiError } from "@/lib/ai/errors";
import { POST } from "./route";

const good = { text: "bench 135", exercises: [{ name: "Bench", aliases: [] }] };
const send = (body: unknown) =>
  POST(new Request("http://x/api", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));

beforeEach(() => {
  isSignedIn.mockReset().mockResolvedValue(true);
  mayUseAi.mockReset().mockResolvedValue(true);
  parseWorkoutText.mockReset().mockResolvedValue({ transcript: "", entries: [] });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

test("signed-out and malformed requests never reach Gemini", async () => {
  isSignedIn.mockResolvedValueOnce(false);
  expect((await send(good)).status).toBe(401);
  mayUseAi.mockResolvedValueOnce(false);
  expect((await send(good)).status).toBe(403);
  mayUseAi.mockRejectedValueOnce(new Error("down"));
  expect((await send(good)).status).toBe(503);
  expect((await send("not json")).status).toBe(400);
  expect((await send({ ...good, text: " " })).status).toBe(400);
  expect((await send({ ...good, text: "a".repeat(301) })).status).toBe(400);
  expect((await send("a".repeat(20_001))).status).toBe(413);
  expect(parseWorkoutText).not.toHaveBeenCalled();
});

test("returns the parsed log, and passes quota errors through", async () => {
  expect(await (await send(good)).json()).toEqual({ parsed: { transcript: "", entries: [] } });
  parseWorkoutText.mockRejectedValue(new AiError("quota", 429));
  expect((await send(good)).status).toBe(429);
});
