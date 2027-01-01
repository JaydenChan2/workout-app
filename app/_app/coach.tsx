"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { requestAnswer, requestReview, type SavedReview } from "@/lib/coach/api";
import {
  countWorkouts,
  historyFacts,
  lastFullWeek,
  mentionsPain,
  MIN_WORKOUTS_TO_ASK,
  weekFacts,
  type CoachData,
} from "@/lib/coach/facts";
import { SAMPLE_REVIEW } from "@/lib/coach/sample";
import { MAX_QUESTION, type Answer, type WeekFacts } from "@/lib/coach/schema";
import { saveReview } from "@/lib/db/actions";
import { localDate } from "@/lib/workout/format";
import { formatDay } from "./line-chart";
import { PainAdvice } from "./pain-advice";
import { useSession } from "./session";
import { BackLink, Icon, SyncBadge } from "./ui";

export function CoachScreen() {
  const { db, catalog, profile } = useSession();
  const loaded = useLiveQuery(async () => {
    const [workouts, sets, protein, proteinTarget, reviews] = await Promise.all([
      db.workouts.toArray(),
      db.set_logs.toArray(),
      db.protein_logs.toArray(),
      db.getMeta("proteinTarget"),
      db.ai_reviews.orderBy("week_start").reverse().toArray(),
    ]);
    return { workouts, sets, protein, proteinTarget: proteinTarget ?? null, reviews, now: new Date() };
  }, [db]);
  if (!loaded) return null;

  const { reviews, ...rest } = loaded;
  const data: CoachData = { ...rest, catalog, activeSplitId: profile.active_split_id };
  const monday = lastFullWeek(data.now);
  const week = localDate(monday);
  const current = reviews.find((row) => row.week_start === week);
  const older = reviews.filter((row) => row !== current);

  return (
    <main className="screen aura lg:*:max-w-3xl gap-4 pb-(--tabs-space)">
      <div>
        <div className="flex items-center justify-between gap-4">
          <BackLink to="progress">Progress</BackLink>
          <SyncBadge />
        </div>
        <h1 className="title">Coach</h1>
        <p className="mt-2 text-muted">
          Uses Google&apos;s AI. It gets your training and protein numbers, never your name,
          bodyweight or notes. It can be wrong, and it can&apos;t change your plan.
        </p>
      </div>
      <section className="card" aria-label="Weekly review">
        <h2 className="heading">Week of {formatDay(week)}</h2>
        {current ? (
          <ReviewText review={current.review} />
        ) : (
          <ReviewButton week={week} facts={weekFacts(data, monday)} />
        )}
      </section>
      {reviews.length === 0 && (
        <details className="card group">
          <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-4">
            <span>
              <span className="heading block">See a sample review</span>
              <span className="text-muted">What you&apos;ll get after a full week</span>
            </span>
            <Icon name="down" className="size-6 text-muted group-open:rotate-180" />
          </summary>
          <p className="tag mt-4">Made-up numbers, not yours</p>
          <ReviewText review={SAMPLE_REVIEW} />
        </details>
      )}
      <Ask data={data} />
      {older.length > 0 && (
        <section className="card" aria-label="Older reviews">
          <h2 className="heading">Older reviews</h2>
          <div className="mt-1 divide-y divide-line/40">
            {older.map((row) => (
              <details key={row.week_start}>
                <summary className="flex min-h-14 cursor-pointer items-center text-lg font-semibold">
                  Week of {formatDay(row.week_start)}
                </summary>
                <div className="pb-4">
                  <ReviewText review={row.review} />
                </div>
              </details>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}

function ReviewButton({ week, facts }: { week: string; facts: WeekFacts | null }) {
  const { db, runner } = useSession();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!facts) {
    return (
      <p className="mt-1 text-lg text-muted">
        No finished workouts that week, so there&apos;s nothing to review. The next one opens on
        Monday.
      </p>
    );
  }

  async function review() {
    if (!facts || loading) return;
    setLoading(true);
    setError(null);
    const result = await requestReview(week, facts);
    if (result.ok) {
      await saveReview(db, week, result.value);
      void runner.run();
    } else {
      setError(result.message);
    }
    setLoading(false);
  }

  return (
    <>
      <p className="mt-1 text-muted">One review a week, saved so only you can see it.</p>
      <Facts facts={facts} />
      {error && (
        <p role="alert" className="mt-4 text-lg text-danger">
          {error} Your review wasn&apos;t used up.
        </p>
      )}
      <button
        type="button"
        disabled={loading}
        onClick={() => void review()}
        className="btn mt-4 primary"
      >
        {loading ? "Reading your week…" : error ? "Try again" : "Review this week"}
      </button>
      {loading && (
        <p role="status" className="mt-2 text-center text-muted">
          This can take up to a minute.
        </p>
      )}
    </>
  );
}

function ReviewText({ review }: { review: SavedReview }) {
  const list = (title: string, lines: string[]) =>
    lines.length > 0 && (
      <div className="mt-4">
        <h3 className="text-lg font-bold">{title}</h3>
        <ul className="mt-1 flex list-disc flex-col gap-2 pl-5 text-lg">
          {lines.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      </div>
    );
  return (
    <div className="break-words">
      <p className="mt-2 text-lg">{review.summary}</p>
      {list("Wins", review.wins)}
      {list("Stalls", review.stalls)}
      {list("Try next week", review.suggestions)}
      <h3 className="mt-5 text-lg font-bold">The app&apos;s numbers</h3>
      <Facts facts={review.facts} />
    </div>
  );
}

const lb = (value: number) => `${value.toLocaleString()} lb`;

/** Worked out on the phone, so the AI's words can be checked against them. */
function Facts({ facts }: { facts: WeekFacts }) {
  const { protein } = facts;
  const rows: [string, string][] = [
    ["Training days", `${facts.training_days} of ${facts.needed_days}`],
    ["Volume", lb(facts.volume_lb)],
  ];
  if (facts.previous_week_volume_lb !== null) {
    rows.push(["Volume the week before", lb(facts.previous_week_volume_lb)]);
  }
  if (facts.average_reps_left !== null) {
    rows.push(["Average reps left", String(facts.average_reps_left)]);
  }
  if (protein) {
    const days = `${protein.days_logged} ${protein.days_logged === 1 ? "day" : "days"} logged`;
    rows.push(["Average protein", `${protein.average_g} g, ${days}`]);
  }
  return (
    <>
      <dl className="mt-2 divide-y divide-line/40">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 py-2">
            <dt className="text-muted">{label}</dt>
            <dd className="text-right font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {facts.lifts.length > 0 && (
        <details>
          <summary className="flex min-h-12 cursor-pointer items-center font-semibold underline underline-offset-4">
            Lifts and PRs
          </summary>
          <ul className="flex flex-col gap-3 pb-2">
            {facts.lifts.map((lift) => (
              <li key={lift.exercise}>
                <p className="font-semibold">
                  {lift.exercise}
                  {lift.stalled && <span className="font-normal text-muted"> (stalled)</span>}
                </p>
                <p className="text-muted tabular-nums">
                  {lift.best_set}
                  {lift.estimated_1rm_lb !== null && `, est. 1RM ${lb(lift.estimated_1rm_lb)}`}
                  {lift.best_1rm_in_4_weeks_before_lb !== null &&
                    `, was ${lb(lift.best_1rm_in_4_weeks_before_lb)}`}
                </p>
              </li>
            ))}
            {facts.prs.map((pr) => (
              <li key={`pr-${pr.exercise}`}>
                <p className="font-semibold">PR: {pr.exercise}</p>
                <p className="text-muted tabular-nums">{pr.record}</p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function Ask({ data }: { data: CoachData }) {
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const missing = MIN_WORKOUTS_TO_ASK - countWorkouts(data);

  async function ask() {
    const text = question.trim();
    if (!text || loading) return;
    setLoading(true);
    setAsked(text);
    setAnswer(null);
    setError(null);
    const result = await requestAnswer(text, historyFacts(data));
    if (result.ok) setAnswer(result.value);
    else setError(result.message);
    setLoading(false);
  }

  return (
    <section className="card" aria-label="Ask your data">
      <h2 className="heading">Ask your data</h2>
      {missing > 0 ? (
        <p className="mt-1 text-lg text-muted">
          There isn&apos;t enough to go on yet. Finish {missing} more{" "}
          {missing === 1 ? "workout" : "workouts"} first.
        </p>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void ask();
          }}
        >
          <p className="mt-1 text-muted">Answered from your own history. Nothing here is saved.</p>
          <input
            aria-label="Your question"
            autoComplete="off"
            enterKeyHint="send"
            maxLength={MAX_QUESTION}
            placeholder="Why is my bench stuck?"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            className="mt-3 min-h-14 w-full rounded-xl border border-line bg-bg px-4 text-lg placeholder:text-muted"
          />
          <button
            type="submit"
            disabled={!question.trim() || loading}
            className="btn mt-3 quiet"
          >
            {loading ? "Thinking…" : "Ask"}
          </button>
        </form>
      )}
      {asked && (
        <div className="mt-4 break-words">
          <p className="font-semibold">{asked}</p>
          {mentionsPain(asked) && <PainAdvice className="mt-2 font-semibold" />}
          <div role="status" className="mt-2 text-lg">
            {loading && <p className="text-muted">This can take up to a minute.</p>}
            {answer && !answer.enough_data && <p className="text-muted">Not enough to go on.</p>}
            {answer && <p>{answer.answer}</p>}
          </div>
          {error && (
            <p role="alert" className="mt-2 text-lg text-danger">
              {error}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
