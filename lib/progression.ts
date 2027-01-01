import type { Exercise, PlanItem, SetLog } from "@/lib/db/types";
import { barWeight, canBeAssisted, formatWeight, isBodyweight, MAX_WEIGHT, MIN_WEIGHT } from "@/lib/workout/format";

// Weight suggestions. Plain rules, no AI. Everything here is a pure function.

type LoggedSet = Pick<SetLog, "weight_lb" | "reps" | "rir">;

/** One exercise in one past workout, judged against what was planned that day. */
export type PastSession = {
  sets: LoggedSet[];
  planned: number;
  rep_min: number;
  rep_max: number;
};

export type Suggestion = {
  kind: "first" | "lighter" | "up" | "repeat" | "same";
  /** Null means there's no history, so the user has to choose. */
  weight: number | null;
  reason: string;
};

/** The most common weight across the sets. Ties go to the lower one. */
export function workingWeight(sets: LoggedSet[]): number | null {
  const counts = new Map<number, number>();
  for (const { weight_lb } of sets) counts.set(weight_lb, (counts.get(weight_lb) ?? 0) + 1);
  let best: number | null = null;
  for (const [weight, count] of counts) {
    const bestCount = best === null ? 0 : (counts.get(best) ?? 0);
    if (count > bestCount || (count === bestCount && best !== null && weight < best)) best = weight;
  }
  return best;
}

/** `+ 0` turns -0 into 0. */
const toStep = (weight: number, step: number) =>
  Math.round(Math.round(weight / step) * step * 10) / 10 + 0;

function lowestWeight(exercise: Exercise): number {
  if (canBeAssisted(exercise)) return MIN_WEIGHT;
  return isBodyweight(exercise) ? 0 : exercise.weight_step_lb;
}

/**
 * Lighter by a share of the weight, but always at least one step, or rounding could suggest the same
 * weight again. Percentages mean nothing at zero or below, so those move by exactly one step.
 */
function lighter(weight: number, share: number, exercise: Exercise): number {
  const step = exercise.weight_step_lb;
  const oneStep = toStep(weight - step, step);
  const down = weight > 0 ? Math.min(toStep(weight * (1 - share), step), oneStep) : oneStep;
  return Math.min(weight, Math.max(lowestWeight(exercise), down));
}

function heavier(weight: number, exercise: Exercise): number {
  const step = exercise.weight_step_lb;
  const up = toStep(weight + step, step);
  return Math.min(MAX_WEIGHT, up > weight ? up : up + step);
}

const missedMinimum = (session: PastSession) =>
  session.sets.some((set) => set.reps < session.rep_min);

/** Every planned set done, none lighter than the working weight, all at the top of the range. */
function toppedOut(session: PastSession): boolean {
  const working = workingWeight(session.sets);
  return (
    working !== null &&
    session.sets.length >= session.planned &&
    session.sets.every((set) => set.reps >= session.rep_max && set.weight_lb >= working)
  );
}

function describeChange(from: number, to: number, exercise: Exercise): string {
  const amount = Math.abs(to - from);
  if (from < 0) {
    if (to > from) return to >= 0 ? "so try it without assist" : `so take ${amount} lb of assist off`;
    return `so add ${amount} lb of assist`;
  }
  if (to < 0) return `so use ${-to} lb of assist`;
  return to > from ? `so add ${amount} lb` : `so drop to ${formatWeight(to, exercise).toLowerCase()}`;
}

/** What to lift next time. Sessions are newest first. */
export function suggestWeight(sessions: PastSession[], exercise: Exercise): Suggestion {
  const [last, before] = sessions.filter((session) => session.sets.length > 0);
  const working = last ? workingWeight(last.sets) : null;
  if (!last || working === null) {
    const bar = barWeight(exercise);
    return {
      kind: "first",
      weight: bar,
      reason: bar
        ? `First time here. ${bar} lb is the empty bar. Add weight until about 3 reps are left.`
        : "First time here. Start light, with about 3 reps left.",
    };
  }
  const sameWeightBefore = before !== undefined && workingWeight(before.sets) === working;

  // 1. Missed the minimum twice at this weight.
  if (missedMinimum(last) && sameWeightBefore && missedMinimum(before)) {
    const weight = lighter(working, 0.1, exercise);
    const missed = `Under ${last.rep_min} reps two sessions in a row`;
    return weight < working
      ? {
          kind: "lighter",
          weight,
          reason: `${missed}, ${describeChange(working, weight, exercise)} and build back up`,
        }
      : { kind: "same", weight, reason: `${missed}. This is the lightest step, so build reps here` };
  }

  // 2 and 3. Hit the top of the range on every set.
  if (toppedOut(last)) {
    const left = last.sets.at(-1)?.rir ?? null;
    const hit = `Hit ${last.rep_max} on every set`;
    const weight = heavier(working, exercise);
    const change = describeChange(working, weight, exercise);
    if (left === null || left >= 2) {
      const withLeft = left === null ? "" : ` with ${left === 4 ? "4 or more" : left} left`;
      return { kind: "up", weight, reason: `${hit}${withLeft}, ${change}` };
    }
    if (sameWeightBefore && toppedOut(before)) {
      return { kind: "up", weight, reason: `${hit} two sessions in a row, ${change}` };
    }
    return {
      kind: "repeat",
      weight: working,
      reason: `${hit}, but it was close to your limit. Do it once more, then go up`,
    };
  }

  // 4. Anything else.
  if (last.sets.length < last.planned) {
    return {
      kind: "same",
      weight: working,
      reason: `Did ${last.sets.length} of ${last.planned} sets last time, so stay at this weight`,
    };
  }
  if (last.sets.every((set) => set.reps >= last.rep_max)) {
    return {
      kind: "same",
      weight: working,
      reason: "Some sets were lighter last time, so do every set at this weight",
    };
  }
  return { kind: "same", weight: working, reason: "Same weight. Aim for one more rep than last time" };
}

/** Rough reps to expect at a different weight, from Epley. Kept inside the rep range. */
function expectedReps(from: LoggedSet, weight: number, item: PlanItem): number {
  if (from.weight_lb === weight) return from.reps;
  if (from.weight_lb <= 0 || weight <= 0) return item.rep_min;
  const reps = Math.round(30 * ((from.weight_lb * (1 + from.reps / 30)) / weight - 1));
  return Math.min(item.rep_max, Math.max(item.rep_min, reps));
}

export type NextSet = {
  weight: number | null;
  reps: number;
  /** Shown above the weight. Null when there's nothing new to say. */
  reason: string | null;
};

/** The weight and reps to fill in for the next set of today's workout. */
export function nextSet(input: {
  item: PlanItem;
  exercise: Exercise;
  today: LoggedSet[];
  sessions: PastSession[];
}): NextSet {
  const { item, exercise, today, sessions } = input;
  const suggestion = suggestWeight(sessions, exercise);
  const lastSets = sessions.find((session) => session.sets.length > 0)?.sets ?? [];
  const index = today.length;
  const previous = today.at(-1);

  let weight = suggestion.weight;
  let reason: string | null = suggestion.reason;
  if (previous) {
    weight = previous.weight_lb;
    reason = null;
    if (previous.reps < item.rep_min && previous.rir === 0) {
      weight = lighter(previous.weight_lb, 0.075, exercise);
      if (weight < previous.weight_lb) {
        const change = describeChange(previous.weight_lb, weight, exercise);
        reason = `Under ${item.rep_min} reps with nothing left, ${change}`;
      }
      return { weight, reps: expectedReps(previous, weight, item), reason };
    }
  }
  if (weight === null) return { weight, reps: item.rep_min, reason };

  const reference = lastSets[index] ?? lastSets.at(-1) ?? previous;
  if (!reference) return { weight, reps: item.rep_min, reason };
  let reps = expectedReps(reference, weight, item);

  // "One more rep" means one in total: on the first set that wasn't already at the top.
  if (suggestion.kind === "same" && weight === suggestion.weight) {
    const room = lastSets.findIndex((set) => expectedReps(set, weight, item) < item.rep_max);
    if (room === index) reps += 1;
  }
  return { weight, reps, reason };
}
