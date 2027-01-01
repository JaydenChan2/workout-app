import { beforeEach, expect, test, vi } from "vitest";

const server = vi.hoisted(() => ({ isSignedIn: vi.fn(), mayUseAi: vi.fn(), savedReview: vi.fn() }));
const ai = vi.hoisted(() => ({ reviewWeek: vi.fn(), askHistory: vi.fn(), suggestSwap: vi.fn() }));
vi.mock("@/lib/supabase/server", () => server);
vi.mock("@/lib/ai", () => ai);

import { AiError } from "@/lib/ai/errors";
import { POST as ask } from "./ask/route";
import { POST as review } from "./review/route";
import { POST as swap } from "./swap/route";

const facts = {
  training_days: 1, needed_days: 4, missed_days: null, volume_lb: 1, previous_week_volume_lb: null,
  average_reps_left: null, hard_sets: [], lifts: [], prs: [], protein: null,
};
const option = { name: "Cable Fly", muscle: "chest" };
const good = {
  review: { weekStart: "2026-01-05", facts },
  ask: { question: "why?", history: { weeks: [], lifts: [], protein_last_4_weeks: null } },
  swap: { request: "no cables", current: option, options: [option] },
};
const send = (route: typeof ask, body: unknown) =>
  route(new Request("http://x/api", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  server.isSignedIn.mockReset().mockResolvedValue(true);
  server.mayUseAi.mockReset().mockResolvedValue(true);
  server.savedReview.mockReset().mockResolvedValue(null);
  for (const fn of Object.values(ai)) fn.mockReset().mockResolvedValue({ ok: true });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const routes = [
  ["review", review, ai.reviewWeek, good.review],
  ["ask", ask, ai.askHistory, good.ask],
  ["swap", swap, ai.suggestSwap, good.swap],
] as const;

test.each(routes)("%s: signed-out and malformed requests never reach Gemini", async (_, route, fn, body) => {
  server.isSignedIn.mockResolvedValueOnce(false);
  expect((await send(route, body)).status).toBe(401);
  server.mayUseAi.mockResolvedValueOnce(false);
  expect((await send(route, body)).status).toBe(403);
  expect((await send(route, {})).status).toBe(400);
  expect((await send(route, { ...body, junk: "a".repeat(80_001) })).status).toBe(400);
  expect(fn).not.toHaveBeenCalled();
});

test.each(routes)("%s: works, and passes quota errors through", async (_, route, fn, body) => {
  expect((await send(route, { ...body, email: "a@b.c" })).status).toBe(200);
  expect(JSON.stringify(fn.mock.calls)).not.toContain("a@b.c");
  fn.mockRejectedValue(new AiError("quota", 429));
  expect((await send(route, body)).status).toBe(429);
  expect(fn).toHaveBeenCalledTimes(2);
});

test("a week that's already reviewed returns the saved one without asking Gemini", async () => {
  server.savedReview.mockResolvedValue({ summary: "old" });
  expect(await (await send(review, good.review)).json()).toEqual({ saved: { summary: "old" } });
  server.savedReview.mockRejectedValue(new Error("down"));
  expect((await send(review, good.review)).status).toBe(503);
  expect((await send(review, { ...good.review, weekStart: "2026-01-06" })).status).toBe(400);
  expect(ai.reviewWeek).not.toHaveBeenCalled();
});
