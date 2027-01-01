import { describe, expect, test } from "vitest";
import type { Exercise, PlanItem } from "@/lib/db/types";
import { nextSet, suggestWeight, workingWeight, type PastSession } from "./progression";

const exercise = (slug: string, weight_step_lb = 5): Exercise => ({
  id: 1, slug, name: slug, muscle_group: "m", swap_group: "g", aliases: [], weight_step_lb,
});
const bench = exercise("bench-press");
const pullUp = exercise("pull-up");
const kneeRaise = exercise("hanging-knee-raise", 2.5);
const lateral = exercise("db-lateral-raise", 2.5);

type Raw = [weight: number, reps: number, rir?: number | null];
const sets = (raw: Raw[]) =>
  raw.map(([weight_lb, reps, rir = null]) => ({ weight_lb, reps, rir }));
const session = (raw: Raw[], extra: Partial<PastSession> = {}): PastSession => ({
  sets: sets(raw), planned: 3, rep_min: 5, rep_max: 8, ...extra,
});
/** Three equal sets, with the rating on the last one. */
const three = (weight: number, reps: number, lastRir: number | null = null) =>
  session([[weight, reps, 0], [weight, reps, 0], [weight, reps, lastRir]]);
const suggest = (sessions: PastSession[], on = bench) => suggestWeight(sessions, on);

describe("working weight", () => {
  test("most common wins, ties go lower", () => {
    expect(workingWeight(sets([[145, 5], [135, 8], [135, 8]]))).toBe(135);
    expect(workingWeight(sets([[145, 5], [135, 8]]))).toBe(135);
    expect(workingWeight(sets([[20, 7], [30, 10], [50, 10]]))).toBe(20);
    expect(workingWeight(sets([[-30, 5], [-40, 5]]))).toBe(-40);
    expect(workingWeight([])).toBeNull();
  });
});

describe("rule 1: missed the minimum twice", () => {
  test("goes about 10% lighter", () => {
    expect(suggest([three(135, 4), three(135, 4)])).toEqual({
      kind: "lighter",
      weight: 120,
      reason: "Under 5 reps two sessions in a row, so drop to 120 lb and build back up",
    });
  });
  test("any one missed set counts", () => {
    const missed = session([[135, 8], [135, 6], [135, 4]]);
    expect(suggest([missed, missed]).kind).toBe("lighter");
  });
  test("one miss isn't enough", () => {
    expect(suggest([three(135, 4)])).toMatchObject({ kind: "same", weight: 135 });
    expect(suggest([three(135, 4), three(135, 6)])).toMatchObject({ kind: "same", weight: 135 });
  });
  test("a miss after dropping doesn't drop again straight away", () => {
    expect(suggest([three(120, 4), three(135, 4)])).toMatchObject({ kind: "same", weight: 120 });
  });
  test("always moves at least one step, and never to zero", () => {
    expect(suggest([three(10, 4), three(10, 4)], lateral).weight).toBe(7.5);
    expect(suggest([three(10, 4), three(10, 4)]).weight).toBe(5);
    expect(suggest([three(5, 4), three(5, 4)])).toMatchObject({ kind: "same", weight: 5 });
  });
  test("wins over the top-of-range rules when it matches first", () => {
    const early = session([[135, 8], [135, 8], [135, 4, 2]]);
    expect(suggest([early, early]).kind).toBe("lighter");
  });
});

describe("rule 2: topped out with reps left", () => {
  test("adds one step", () => {
    expect(suggest([three(135, 8, 2)])).toEqual({
      kind: "up", weight: 140, reason: "Hit 8 on every set with 2 left, so add 5 lb",
    });
    expect(suggest([three(135, 9, 4)]).reason).toBe(
      "Hit 8 on every set with 4 or more left, so add 5 lb",
    );
    expect(suggest([three(20, 8, 3)], lateral).weight).toBe(22.5);
  });
  test("a skipped rating counts as fine", () => {
    expect(suggest([three(135, 8, null)])).toEqual({
      kind: "up", weight: 140, reason: "Hit 8 on every set, so add 5 lb",
    });
  });
  test("only the last set's rating matters", () => {
    expect(suggest([session([[135, 8, 0], [135, 8, 0], [135, 8, 2]])]).kind).toBe("up");
    expect(suggest([session([[135, 8, 4], [135, 8, 4], [135, 8, 1]])]).kind).toBe("repeat");
  });
  test("rounds to the step and still goes up", () => {
    expect(suggest([three(132, 8, 2)]).weight).toBe(135);
    expect(suggest([three(137.5, 8, 2)]).weight).toBeGreaterThan(137.5);
  });
});

describe("rule 3: topped out near the limit", () => {
  test("repeats once, then goes up", () => {
    expect(suggest([three(135, 8, 1)])).toMatchObject({ kind: "repeat", weight: 135 });
    expect(suggest([three(135, 8, 0), three(135, 8, 1)])).toEqual({
      kind: "up", weight: 140, reason: "Hit 8 on every set two sessions in a row, so add 5 lb",
    });
  });
  test("topping out at a different weight before doesn't count", () => {
    expect(suggest([three(140, 8, 1), three(135, 8, 1)]).kind).toBe("repeat");
  });
});

describe("rule 4: anything else", () => {
  test("same weight, one more rep", () => {
    expect(suggest([three(135, 7, 3)])).toEqual({
      kind: "same", weight: 135, reason: "Same weight. Aim for one more rep than last time",
    });
  });
  test("missing sets never earn an increase", () => {
    const short = session([[135, 8, 4], [135, 8, 4]]);
    expect(suggest([short])).toEqual({
      kind: "same", weight: 135, reason: "Did 2 of 3 sets last time, so stay at this weight",
    });
    expect(suggest([three(135, 8, 0), short]).kind).toBe("repeat");
  });
  test("a day planned with fewer sets still counts", () => {
    expect(suggest([session([[135, 8], [135, 8, 3]], { planned: 2 })]).kind).toBe("up");
  });
  test("mixed weights: lighter sets block an increase, heavier ones don't", () => {
    expect(suggest([session([[135, 8], [135, 8], [125, 8, 3]])])).toMatchObject({
      kind: "same", weight: 135,
    });
    expect(suggest([session([[135, 8], [135, 8], [145, 8, 3]])])).toMatchObject({
      kind: "up", weight: 140,
    });
  });
});

describe("bodyweight and assisted", () => {
  test("getting stronger means less assist", () => {
    expect(suggest([three(-40, 8, 2)], pullUp)).toMatchObject({
      weight: -35, reason: "Hit 8 on every set with 2 left, so take 5 lb of assist off",
    });
    const toBodyweight = suggest([three(-5, 8, 2)], pullUp);
    expect(toBodyweight.reason).toContain("so try it without assist");
    expect(Object.is(toBodyweight.weight, 0)).toBe(true);
    expect(suggest([three(0, 8, 2)], pullUp)).toMatchObject({ weight: 5 });
  });
  test("going lighter is one step, not a percentage", () => {
    expect(suggest([three(-40, 4), three(-40, 4)], pullUp)).toMatchObject({
      weight: -45,
      reason: "Under 5 reps two sessions in a row, so add 5 lb of assist and build back up",
    });
    expect(suggest([three(0, 4), three(0, 4)], pullUp).weight).toBe(-5);
    expect(suggest([three(5, 4), three(5, 4)], pullUp)).toMatchObject({ weight: 0 });
  });
  test("knee raises can't be assisted, so bodyweight is the floor", () => {
    expect(suggest([three(0, 4), three(0, 4)], kneeRaise)).toMatchObject({ kind: "same", weight: 0 });
  });
});

test("no history asks for a weight, except on a barbell, which starts empty", () => {
  expect(suggest([], pullUp)).toMatchObject({ kind: "first", weight: null });
  expect(suggest([session([])], pullUp)).toMatchObject({ kind: "first", weight: null });
  expect(suggest([])).toMatchObject({ kind: "first", weight: 45, reason: expect.stringContaining("empty bar") });
});

describe("next set", () => {
  const item: PlanItem = { exercise_id: 1, sets: 3, rep_min: 5, rep_max: 8, rest_seconds: 60 };
  const next = (today: Raw[], sessions: PastSession[], on = bench) =>
    nextSet({ item, exercise: on, today: sets(today), sessions });

  test("fills in the suggestion with its reason", () => {
    expect(next([], [three(135, 8, 2)])).toEqual({
      weight: 140, reps: 7, reason: "Hit 8 on every set with 2 left, so add 5 lb",
    });
  });
  test("asks for one more rep in total, on the first set with room", () => {
    const last = [session([[135, 8], [135, 7], [135, 6]])];
    expect(next([], last).reps).toBe(8);
    expect(next([[135, 8]], last).reps).toBe(8);
    expect(next([[135, 8], [135, 8]], last).reps).toBe(6);
  });
  test("keeps the weight used today, even if it was overridden", () => {
    expect(next([[150, 6, 2]], [three(135, 8, 2)])).toMatchObject({ weight: 150, reason: null });
  });
  test("drops 5 to 10% after missing the minimum with nothing left", () => {
    expect(next([[200, 4, 0]], [])).toMatchObject({
      weight: 185, reason: "Under 5 reps with nothing left, so drop to 185 lb",
    });
    expect(next([[135, 4, 0]], []).weight).toBe(125);
    expect(next([[20, 4, 0]], []).weight).toBe(15);
    expect(next([[-40, 4, 0]], [], pullUp).weight).toBe(-45);
  });
  test("doesn't drop if there was something left, or no rating", () => {
    expect(next([[200, 4, 1]], []).weight).toBe(200);
    expect(next([[200, 4]], []).weight).toBe(200);
    expect(next([[200, 5, 0]], []).weight).toBe(200);
  });
  test("no history: starts at the bar, then follows today", () => {
    expect(next([], [])).toMatchObject({ weight: 45, reps: 5 });
    expect(next([[50, 7]], [])).toMatchObject({ weight: 50, reps: 7 });
  });
});
