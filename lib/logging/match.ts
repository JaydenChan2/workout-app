import type { Exercise } from "@/lib/db/types";

type Named = Pick<Exercise, "id" | "name" | "aliases">;

const SHORT: Record<string, string> = { db: "dumbbell", dbs: "dumbbell", bb: "barbell" };

/** Lowercase words with plurals trimmed, so "Pull-ups" and "pull up" are the same. */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .map((word) => SHORT[word] ?? word)
    .map((word) => (/^[a-z]{3,}[^s]s$/.test(word) ? word.slice(0, -1) : word))
    .join(" ");
}

const phrasesOf = (exercise: Named) => [
  // "Pull-Up (or Assisted)" is also just "Pull-Up".
  ...new Set([exercise.name, exercise.name.replace(/\(.*\)/, ""), ...exercise.aliases].map(normalize)),
];

/** Exercises with a name that contains every one of these words. */
export function matchPartOfName(words: string[], exercises: Named[]): number[] {
  return exercises
    .filter((e) =>
      phrasesOf(e).some((phrase) => words.every((word) => phrase.split(" ").includes(word))),
    )
    .map((e) => e.id);
}

/** Edits needed to turn one word into another. Swapping two neighbours counts as one. */
function distance(a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
      }
    }
  }
  return rows[a.length][b.length];
}

/**
 * Exact name, then nickname, then part of a name, then close spelling.
 * More than one id means the user has to choose.
 */
export function matchExercise(text: string, exercises: Named[]): number[] {
  const query = normalize(text);
  if (!query) return [];
  const byName = exercises.filter((e) => normalize(e.name) === query);
  if (byName.length) return byName.map((e) => e.id);
  const byAlias = exercises.filter((e) => phrasesOf(e).includes(query));
  if (byAlias.length) return byAlias.map((e) => e.id);

  const partial = matchPartOfName(query.split(" "), exercises);
  if (partial.length) return partial;

  const allowed = query.length < 4 ? 0 : query.length < 8 ? 1 : 2;
  if (!allowed) return [];
  const scored = exercises.map((e) => ({
    id: e.id,
    score: Math.min(...phrasesOf(e).map((phrase) => distance(query, phrase))),
  }));
  const best = Math.min(...scored.map((s) => s.score));
  return best <= allowed ? scored.filter((s) => s.score === best).map((s) => s.id) : [];
}
