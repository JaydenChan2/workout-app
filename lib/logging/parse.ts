import type { Exercise } from "@/lib/db/types";
import { canBeAssisted, MAX_REPS, MAX_WEIGHT } from "@/lib/workout/format";
import { toLb, type DraftEntry, type DraftSet } from "./draft";
import { matchExercise, matchPartOfName, normalize } from "./match";

// Reads common ways of writing sets without AI. Anything it isn't sure about is left to Gemini,
// so `null` is always better than a guess.

export type ParseResult = {
  /** False when some of the text wasn't understood. `entries` then holds what was. */
  complete: boolean;
  entries: DraftEntry[];
};

const MAX_SETS = 10;
const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const FILLER = new Set(
  "i did do got get hit my the a an was were is just only on today each per it me made managed".split(" "),
);

type Tok =
  | { code: "N" | "W" | "R" | "S"; value: number }
  | { code: "x" | "a" | "f" | "o" | ","; value: 0 };

export function parseText(
  text: string,
  exercises: Exercise[],
  currentExerciseId: number | null,
): ParseResult {
  // "bench 135x8 and row 100x10" is several entries, but only if each part names its own exercise.
  const parts = text.split(/[;\n]|,\s|\bthen\b|\band\b/i).filter((part) => part.trim());
  if (parts.length > 1) {
    // Parsed with no current exercise, so a part that doesn't name one comes back without any.
    const results = parts.map((part) => parseOne(part, exercises, null));
    const named = results.every(
      ({ complete, entries: [entry] }) => complete && (entry.exerciseId !== null || entry.options.length),
    );
    if (named) return { complete: true, entries: results.flatMap((result) => result.entries) };
  }
  return parseOne(text, exercises, currentExerciseId);
}

function parseOne(text: string, exercises: Exercise[], currentId: number | null): ParseResult {
  let rest = ` ${text.toLowerCase().replace(/[×*]/g, "x").replace(/[’']/g, "")} `;
  const take = (pattern: RegExp): RegExpMatchArray | null => {
    const match = rest.match(pattern);
    if (match) rest = rest.replace(pattern, " ");
    return match;
  };
  rest = rest.replace(/\blast one\b/g, "last set");

  // The name goes first: "one arm dumbbell row" and "assisted pullups" contain words used below.
  const { ids, words, leftover } = takeExercise(rest, exercises);
  rest = leftover;
  const mentionsAssist = /\b(assist(ed|ance)?|help)\b/.test(text.toLowerCase());

  rest = rest.replace(new RegExp(`\\b(${NUMBER_WORDS.join("|")})\\b`, "g"), (word) =>
    String(NUMBER_WORDS.indexOf(word)),
  );

  // Effort.
  let rir: number | null = null;
  const left =
    take(/\b(\d+)\s*\+?\s*(?:more\s+)?(?:reps?\s+)?(?:left(?: in the tank)?|in the tank|in reserve|rir)\b/) ??
    take(/\brir\s*(?:of\s*)?(\d+)\b/);
  if (left) rir = Math.min(4, Number(left[1]));
  else if (take(/\b(?:to failure|nothing left|no reps left|none left)\b/)) rir = 0;

  // "last one was 6" changes the final set.
  const lastReps = take(
    /\b(?:last|final) set\s+(?:(?:was|i|got|only|just|for|of|did|hit)\s+)*(\d+)(?:\s*reps?)?\b(?!\s*(?:x|lb|kg|\.))/,
  );

  // A comment with no numbers in it. It's kept as words, never turned into a rating.
  const comment =
    take(/[,.;-]?\s*\b((?:last set|final set|it|that|they|all|this)?\s*(?:was|were|felt|feels|feeling)\s+[a-z ]+?)[.!]*\s*$/) ??
    take(/,\s+([a-z][a-z ]*[a-z])[.!]*\s*$/);
  const note = comment?.[1].trim() || null;

  const { tokens, unknown } = tokenize(rest);
  let options = ids;
  let understood = true;
  if (unknown.length) {
    // Words beside a nickname have to fit the same name: "bench press" does, "incline bench" doesn't.
    options = ids.length
      ? matchPartOfName([...words, ...normalize(unknown.join(" ")).split(" ")], exercises)
      : matchExercise(unknown.join(" "), exercises);
    if (!options.length) understood = false;
  }
  if (ids.length > 1) understood = false;

  const nobodyNamed = !ids.length && !unknown.length;
  const exerciseId = nobodyNamed ? currentId : options.length === 1 ? options[0] : null;
  const exercise = exercises.find((e) => e.id === exerciseId);

  let sets = readSets(tokens);
  if (!sets) understood = false;
  sets ??= [];
  if (mentionsAssist) {
    // Help only makes sense on an exercise that can be assisted.
    if (exercise && !canBeAssisted(exercise)) understood = false;
    sets = sets.map((set) => ({ ...set, weight: set.weight === null ? null : -Math.abs(set.weight) }));
  } else if (exercise && !canBeAssisted(exercise) && sets.some((set) => (set.weight ?? 0) < 0)) {
    understood = false;
    sets = sets.map((set) => ({ ...set, weight: null }));
  }
  const final = sets.at(-1);
  if (final) {
    if (lastReps) final.reps = Number(lastReps[1]);
    final.rir = rir;
  } else if (lastReps || rir !== null) understood = false;

  return {
    complete: understood && sets.length > 0,
    entries: [
      {
        exerciseId,
        options: options.length > 1 ? options : [],
        sets,
        note,
      },
    ],
  };
}

/** Pulls out a full name or nickname, leaving the numbers around it in place. */
function takeExercise(
  text: string,
  exercises: Exercise[],
): { ids: number[]; words: string[]; leftover: string } {
  const words = [...text.matchAll(/[a-z]+|[^a-z\s]+/g)].map((match) => ({
    raw: match[0],
    norm: /^[a-z]/.test(match[0]) ? normalize(match[0]) : null,
    glued: text[(match.index ?? 0) - 1] !== " ",
  }));
  const phrases = exercises
    .flatMap((e) =>
      [e.name, e.name.replace(/\(.*\)/, ""), ...e.aliases].map((name) => ({
        id: e.id,
        words: normalize(name).split(" "),
      })),
    )
    .sort((a, b) => b.words.length - a.words.length || b.words.join().length - a.words.join().length);
  const ids: number[] = [];
  const taken: string[] = [];
  for (const phrase of phrases) {
    for (let start = 0; start < words.length; start++) {
      const covered: number[] = [];
      for (let i = start; i < words.length && covered.length < phrase.words.length; i++) {
        // "t-bar" and "pull-ups" are written with a hyphen between the words.
        if (words[i].raw === "-" && covered.length) continue;
        if (words[i].norm !== phrase.words[covered.length]) break;
        covered.push(i);
      }
      if (covered.length !== phrase.words.length) continue;
      if (!ids.includes(phrase.id)) ids.push(phrase.id);
      taken.push(...phrase.words);
      for (let i = covered[0]; i <= covered[covered.length - 1]; i++) {
        words[i] = { raw: "", norm: null, glued: false };
      }
    }
  }
  const leftover = words.map((word) => (word.glued ? "" : " ") + word.raw).join("");
  return { ids, words: taken, leftover: ids.length ? ` ${leftover} ` : text };
}

const WORDS: Record<string, string> = {
  x: "x", by: "x", at: "a", with: "a", w: "a", for: "f", of: "o", and: ",", then: ",",
  set: "s", sets: "s", rep: "r", reps: "r",
  lb: "lb", lbs: "lb", pound: "lb", pounds: "lb",
  kg: "kg", kgs: "kg", kilo: "kg", kilos: "kg", kilogram: "kg", kilograms: "kg",
  bw: "bw", bodyweight: "bw", assist: "h", assisted: "h", assistance: "h", help: "h", added: "p", extra: "p",
};

/** Turns text into short codes: N number, W weight, R reps, S sets, x, a (at), f (for), o (of). */
function tokenize(text: string): { tokens: Tok[]; unknown: string[] } {
  const tokens: Tok[] = [];
  const unknown: string[] = [];
  const raw = text.match(/\d+(?:\.\d+)?|[a-z]+|[@+,/&-]/g) ?? [];
  let sign = 1;
  raw.forEach((part, i) => {
    const last = tokens.at(-1);
    if (/^\d/.test(part)) {
      tokens.push({ code: sign < 0 ? "W" : "N", value: sign * Number(part) });
      sign = 1;
      return;
    }
    if (part === "-") {
      // A minus sign only at the start or after a word. "8-10" is a range, which we don't guess at.
      if (last?.code === "N") unknown.push("-");
      else if (/^\d/.test(raw[i + 1] ?? "")) sign = -1;
      return;
    }
    if (part === "@") return void tokens.push({ code: "a", value: 0 });
    if (part === "," || part === "/" || part === "&") {
      if (last && last.code !== ",") tokens.push({ code: ",", value: 0 });
      return;
    }
    if (part === "+") return;
    const kind = WORDS[part];
    if (kind === undefined) {
      if (!FILLER.has(part)) unknown.push(part);
    } else if (kind === "lb" || kind === "kg") {
      if (last?.code === "N" || last?.code === "W") {
        last.code = "W";
        last.value = toLb(last.value, kind);
      }
    } else if (kind === "s" || kind === "r") {
      if (last?.code === "N") last.code = kind === "s" ? "S" : "R";
    } else if (kind === "bw") tokens.push({ code: "W", value: 0 });
    else if (kind === "h" || kind === "p") {
      // "40 of help": drop the "of". The sign is handled by the caller.
      if (last?.code === "o") tokens.pop();
      const amount = tokens.at(-1);
      if (amount?.code === "N") amount.code = "W";
    } else tokens.push({ code: kind as "x" | "a" | "f" | "o" | ",", value: 0 });
  });
  while (tokens.at(-1)?.code === ",") tokens.pop();
  while (tokens[0]?.code === "," || tokens[0]?.code === "f") tokens.shift();
  return { tokens, unknown };
}

const repeat = (count: number, weight: number | null, reps: number | null): DraftSet[] | null =>
  Number.isInteger(count) && count >= 1 && count <= MAX_SETS
    ? Array.from({ length: count }, () => ({ weight, reps, rir: null }))
    : null;

function readSets(tokens: Tok[]): DraftSet[] | null {
  const sets = readGroup(tokens) ?? readList(tokens);
  const valid = sets?.every(
    ({ weight, reps }) =>
      (weight === null || Math.abs(weight) <= MAX_WEIGHT) &&
      (reps === null || (Number.isInteger(reps) && reps >= 0 && reps <= MAX_REPS)),
  );
  return valid ? sets : null;
}

/** "135x8, 135x7, 140x5", or the same with spaces. */
function readList(tokens: Tok[]): DraftSet[] | null {
  const groups: Tok[][] = [[]];
  tokens.forEach((token, i) => {
    const current = groups[groups.length - 1];
    if (token.code === ",") groups.push([]);
    else if (/[NW]/.test(token.code) && tokens[i + 1]?.code === "x" && /[NRW]/.test(tokens[i - 1]?.code ?? "")) {
      groups.push([token]);
    } else current.push(token);
  });
  if (groups.length < 2) return null;
  const read = groups.map(readGroup);
  // Every part needs its own weight, or it's not clear what the numbers mean.
  if (!read.every((group) => group?.every((set) => set.weight !== null && set.reps !== null))) return null;
  return read.flatMap((group) => group ?? []);
}

function readGroup(tokens: Tok[]): DraftSet[] | null {
  const codes = tokens.map((token) => token.code).join("");
  const [a = 0, b = 0, c = 0] = tokens.filter((t) => /[NWRS]/.test(t.code)).map((t) => t.value);
  const is = (pattern: RegExp) => pattern.test(codes);

  if (is(/^So?[NR]$/)) return repeat(a, null, b); // 3 sets of 8
  if (is(/^So[NR][af]?[NW]$/) || is(/^SR[af]?[NW]$/) || is(/^S[NR]a[NW]$/)) return repeat(a, c, b); // 3 sets of 8 at 135
  if (is(/^S[oa]?[NW]x[NR]$/) || is(/^Sa[NW]f?[NR]$/) || is(/^S[oa]?W[xf]?[NR]$/)) return repeat(a, b, c); // 3 sets 135x8
  if (is(/^[NW][xf]?S[ox]?[NR]$/)) return repeat(b, a, c); // 135 for 3 sets of 8
  if (is(/^[NW]f?Nx[NR]$/)) return b <= MAX_SETS ? repeat(b, a, c) : null; // 135 3x8
  if (is(/^Nx[NR][ax]W$/) || is(/^Nx[NR]a?[NW]$/)) return a <= MAX_SETS ? repeat(a, c, b) : null; // 3x8 at 135
  if (is(/^[NW]x[NR][xf]?S$/)) return repeat(c, a, b); // 135x8 for 3 sets
  if (is(/^Wx[NR]xN$/)) return repeat(c, a, b); // 60kg x 5 x 3
  if (is(/^NxNxN$/)) {
    // People write this both ways round. The weight is whichever end is clearly bigger.
    if (c > MAX_SETS && a <= MAX_SETS) return repeat(a, c, b); // 3x8x135
    if (a > MAX_SETS && c <= MAX_SETS) return repeat(c, a, b); // 135x8x3
    return null;
  }
  if (is(/^Nx[NR]$/) && a <= 6 && b <= 30) return repeat(a, null, b); // 3x8 with no weight
  if (is(/^[NW]x[NR]$/) || is(/^[NW]f[NR]$/) || is(/^W[NR]$/) || is(/^NR$/)) return repeat(1, a, b); // 135x8
  if (is(/^NN$/)) return a > 30 && b <= 30 ? repeat(1, a, b) : null; // 135 8
  if (is(/^[NR]aW$/) || is(/^Ra?[NW]$/)) return repeat(1, b, a); // 8 reps at 135
  if (is(/^NaN$/)) return a <= 30 ? repeat(1, b, a) : null; // 8 at 135
  if (is(/^R$/)) return repeat(1, null, a); // 15 reps
  if (is(/^W$/) || (is(/^N$/) && a > 30)) return repeat(1, a, null); // 135

  // One weight, several rep counts: 135x8,8,6 or 135 8 8 6 or 8,8,6 at 135.
  const numbers = tokens.filter((t) => /[NWR]/.test(t.code)).map((t) => t.value);
  let weight: number | undefined;
  let reps: number[] = [];
  if (is(/^[NW][xf][NR](,[NR])+$/) || is(/^[NW][NR](,[NR])+$/) || is(/^[NW][xf]?[NR]{3,}$/)) {
    [weight, ...reps] = numbers;
  } else if (is(/^[NR](,[NR])+a[NW]$/)) {
    reps = numbers.slice(0, -1);
    weight = numbers.at(-1);
  }
  if (weight === undefined || reps.length > MAX_SETS || reps.some((r) => r > 50)) return null;
  // A small first number could be a set count instead.
  if (tokens[0].code === "N" && weight <= 6 && numbers[0] === weight) return null;
  const known = weight;
  return reps.map((r) => ({ weight: known, reps: r, rir: null }));
}
