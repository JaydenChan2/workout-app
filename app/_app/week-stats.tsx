"use client";

import { useHistory } from "./history";
import { MuscleStatsCard } from "./muscle-stats";
import { Icon } from "./ui";

export function WeekStats() {
  const history = useHistory();
  if (!history) return null;
  return (
    <div className="flex flex-col gap-2.5 lg:gap-5">
      <MuscleStatsCard sets={history.sets} now={history.now} />
      <a href="#progress" className="card flex min-h-16 items-center justify-between gap-4 text-lg font-semibold">
        See all progress
        <Icon name="next" className="size-6 text-muted" />
      </a>
    </div>
  );
}
