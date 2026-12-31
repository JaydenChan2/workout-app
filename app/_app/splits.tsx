"use client";

import { useState } from "react";
import { chooseSplit } from "@/lib/db/actions";
import type { Split } from "@/lib/db/types";
import { formatReps, localDate } from "@/lib/workout/format";
import { buildPlan, daysOf, shouldNudgeToStay } from "@/lib/workout/plan";
import { go } from "./hooks";
import { useSession } from "./session";
import { BackLink, Icon, Sheet } from "./ui";

export function SplitsScreen() {
  const { db, runner, catalog, profile } = useSession();
  const [confirming, setConfirming] = useState<Split | null>(null);
  const current = catalog.splits.find((s) => s.id === profile.active_split_id);
  const splits = [...catalog.splits].sort((a, b) => a.id - b.id);

  async function switchTo(split: Split) {
    await chooseSplit(db, split.id, localDate());
    void runner.run();
    go("");
  }

  function choose(split: Split) {
    const nudge = shouldNudgeToStay({
      startedOn: profile.split_started_on,
      today: localDate(),
      fromSlug: current?.slug,
      toSlug: split.slug,
    });
    if (nudge) setConfirming(split);
    else void switchTo(split);
  }

  return (
    <main className="screen aura pb-(--tabs-space)">
      <BackLink to="settings">Settings</BackLink>
      <h1 className="mt-2 title">Splits</h1>
      <p className="mt-2 text-lg text-muted">
        Your history follows each exercise, so switching never loses it.
      </p>
      <ul className="mt-6 flex flex-col gap-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-5">
        {splits.map((split) => (
          <li key={split.id} className="card">
            <details>
              <summary className="min-h-12 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="heading">{split.name}</span>
                  <span className="shrink-0 text-muted">
                    {split.min_days === split.max_days
                      ? split.min_days
                      : `${split.min_days} to ${split.max_days}`}{" "}
                    days
                  </span>
                </span>
                <span className="mt-1 block text-muted">{split.description}</span>
                <span className="mt-2 block font-semibold underline underline-offset-4">
                  See the days
                </span>
              </summary>
              {daysOf(catalog, split.id).map((day) => (
                <section key={day.id} className="mt-4">
                  <h2 className="text-lg font-bold">
                    {day.name}
                    {day.is_optional && <span className="font-normal text-muted"> (optional)</span>}
                  </h2>
                  <ul className="mt-1 text-muted">
                    {buildPlan(catalog, day.id).map((item) => (
                      <li key={item.exercise_id} className="flex justify-between gap-4 py-0.5">
                        <span>{catalog.exercises.find((e) => e.id === item.exercise_id)?.name}</span>
                        <span className="shrink-0 tabular-nums">
                          {item.sets} × {formatReps(item.rep_min, item.rep_max)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </details>
            {split.id === current?.id ? (
              <p className="mt-3 flex min-h-12 items-center gap-2 font-bold text-accent">
                <Icon name="check" />
                Your split
              </p>
            ) : (
              <button
                type="button"
                onClick={() => choose(split)}
                className="btn mt-3 min-h-12 quiet"
              >
                Use this split
              </button>
            )}
          </li>
        ))}
      </ul>
      {confirming && (
        <Sheet title={`Switch to ${confirming.name}?`} onClose={() => setConfirming(null)}>
          <p className="text-lg">
            You&apos;ve been on {current?.name} for under 8 weeks. Sticking with it a bit longer makes
            progress easier to see.
          </p>
          <div className="mt-6 flex flex-col gap-3">
            <button type="button" onClick={() => void switchTo(confirming)} className="btn quiet">
              Switch anyway
            </button>
            <button
              type="button"
              onClick={() => setConfirming(null)}
              className="btn primary"
            >
              Stay on {current?.name}
            </button>
          </div>
        </Sheet>
      )}
    </main>
  );
}
