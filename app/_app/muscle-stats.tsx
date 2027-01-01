"use client";

import { useState } from "react";
import type { SetLog } from "@/lib/db/types";
import { muscleStats, stepsFor, type Growth, type Period } from "@/lib/muscle-stats";
import { MUSCLES } from "@/lib/muscles";
import { HeatMap, HEAT } from "./body-map";
import { useSession } from "./session";
import { Segments, Tiles } from "./ui";

const PERIODS = [
  { value: "workout", label: "Workout", since: "the time before", empty: "Nothing logged yet." },
  { value: "week", label: "Week", since: "before this week", empty: "Nothing logged this week yet." },
  { value: "month", label: "Month", since: "before this month", empty: "Nothing logged this month yet." },
  { value: "all", label: "All time", since: "your first sessions", empty: "Nothing logged yet." },
] as const satisfies readonly { value: Period; label: string; since: string; empty: string }[];

const SHOWN = 6;
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
const percent = (value: number) => `${Math.abs(value).toFixed(1).replace(/\.0$/, "")}%`;
const isFlat = (growth: Growth) => Math.abs(growth.percent) < 0.05;

/** Every muscle shaded by how much it was trained, with what was lifted and how much stronger it made you. */
export function MuscleStatsCard({ sets, now }: { sets: SetLog[]; now: Date }) {
  const { catalog } = useSession();
  const [period, setPeriod] = useState<Period>("week");
  const [showAll, setShowAll] = useState(false);
  const stats = muscleStats(sets, catalog, now, period);
  const { since, empty } = PERIODS.find((p) => p.value === period)!;
  const { growth, muscles } = stats;
  const steps = stepsFor(period);
  const scale =
    period === "workout" ? "Sets this workout" : period === "week" ? "Sets this week" : "Average sets a week";

  return (
    <section className="card sheen col-span-full" aria-label="Muscles worked">
      <h2 className="heading">Muscles worked</h2>
      <div className="mt-4 lg:max-w-md">
        <Segments label="Period" options={PERIODS} value={period} onChange={setPeriod} />
      </div>
      <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-10">
        <div>
          <HeatMap muscles={muscles} className="mt-6 h-72 lg:h-96" />
          {/* Every muscle's sets are listed in words too. */}
          <div aria-hidden className="mt-4 flex flex-col items-center gap-1.5 text-sm text-muted">
            {scale}
            <span className="flex gap-1 text-center tabular-nums">
              {HEAT.map(({ dot }, i) => (
                <span key={dot} className="w-11">
                  <span className={`mb-1 block h-2.5 rounded-sm ${dot}`} />
                  {i === 0 ? `<${steps[0]}` : `${steps[i - 1]}+`}
                </span>
              ))}
            </span>
          </div>
        </div>
        {stats.sets === 0 ? (
          <p className="mt-6 text-center text-lg text-muted lg:text-left">{empty}</p>
        ) : (
          <div className="mt-6">
            {growth ? (
              <>
                <p className="text-[2rem] leading-tight tracking-tight">
                  {isFlat(growth)
                    ? "Holding steady"
                    : `${growth.percent > 0 ? "You've grown" : "Down"} ${percent(growth.percent)}`}
                </p>
                <p className="mt-1 text-muted">
                  Strength on {plural(growth.lifts, "lift")}, compared with {since}.
                </p>
              </>
            ) : (
              <p className="text-muted">
                Your growth shows up once you&apos;ve repeated a weighted lift for 12 reps or fewer.
              </p>
            )}
            <div className="mt-4">
              <Tiles
                items={[
                  { icon: "today", text: `${Math.round(stats.volume).toLocaleString()} lb` },
                  { icon: "sets", text: plural(stats.sets, "set") },
                  { icon: "target", text: plural(muscles.length, "muscle") },
                ]}
              />
            </div>
            <ul className="mt-3 divide-y divide-line/20">
              {(showAll ? muscles : muscles.slice(0, SHOWN)).map((m) => (
                <li key={m.muscle} className="flex min-h-14 items-center gap-3 py-2">
                  <span aria-hidden className={`size-3 shrink-0 rounded-full ${HEAT[m.level - 1].dot}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block first-letter:uppercase">{MUSCLES[m.muscle]}</span>
                    <span className="block text-sm text-muted tabular-nums">
                      {plural(m.sets, "set")}
                      {m.volume > 0 && `, ${Math.round(m.volume).toLocaleString()} lb`}
                    </span>
                  </span>
                  {m.growth && (
                    <span className={`shrink-0 font-semibold tabular-nums ${m.growth.percent > 0 ? "" : "text-muted"}`}>
                      {isFlat(m.growth) ? "Steady" : `${m.growth.percent > 0 ? "+" : "−"}${percent(m.growth.percent)}`}
                    </span>
                  )}
                </li>
              ))}
            </ul>
            {muscles.length > SHOWN && (
              <button type="button" onClick={() => setShowAll(!showAll)} className="btn quiet mt-2 min-h-12 text-base">
                {showAll ? "Show fewer" : `Show all ${muscles.length} muscles`}
              </button>
            )}
            <p className="mt-3 text-sm text-muted">
              A muscle that only helps counts as half a set. Bodyweight sets add no weight.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
