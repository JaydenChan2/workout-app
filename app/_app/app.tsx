"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, type ComponentProps, type ReactNode } from "react";
import { formatClock, secondsLeft } from "@/lib/workout/timer";
import { CoachScreen } from "./coach";
import { CrewScreen } from "./crew";
import { FinishScreen } from "./finish";
import { FoodScreen } from "./food";
import { useNow, useRoute, type Route } from "./hooks";
import { ProgressScreen } from "./progress";
import { AccountProvider, SessionGate, useSession } from "./session";
import { SettingsScreen } from "./settings";
import { SplitsScreen } from "./splits";
import { TodayScreen } from "./today";
import { Icon } from "./ui";
import { WorkoutScreen } from "./workout";

const loading = (
  <main className="screen justify-center text-center text-lg text-muted" aria-busy="true">
    Loading…
  </main>
);

export function App() {
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
    }
  }, []);

  return (
    <AccountProvider fallback={loading}>
      <SessionGate fallback={loading}>
        <Screens />
      </SessionGate>
    </AccountProvider>
  );
}

function Screens() {
  const route = useRoute();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route]);

  if (route === "workout") return <WorkoutScreen />;
  if (route === "finish") return <FinishScreen />;
  return <Tabbed route={route} />;
}

function Tabbed({ route }: { route: Route }) {
  const { db, catalog } = useSession();
  const active = useLiveQuery(
    async () => (await db.workouts.filter((w) => !w.finished_at).first()) ?? null,
    [db],
  );
  // Today already shows the workout in full.
  const resume = route !== "" && active ? active : null;
  const day = catalog.split_days.find((d) => d.id === resume?.split_day_id);
  const screens: Partial<Record<Route, ReactNode>> = {
    settings: <SettingsScreen />,
    splits: <SplitsScreen />,
    progress: <ProgressScreen />,
    coach: <CoachScreen />,
    food: <FoodScreen />,
    crew: <CrewScreen />,
  };
  return (
    <div className={resume ? "has-resume" : undefined}>
      {screens[route] ?? <TodayScreen />}
      <div className="fixed inset-x-0 bottom-0 z-20">
        {resume && <ResumeBar workoutId={resume.id} name={day?.name ?? "Workout"} />}
        <Tabs route={route} />
      </div>
    </div>
  );
}

/** The way back to a workout from any other tab, with the rest timer still in view. */
function ResumeBar({ workoutId, name }: { workoutId: string; name: string }) {
  const { db } = useSession();
  const rest = useLiveQuery(async () => (await db.getMeta("rest")) ?? null, [db]);
  const resting = rest?.workoutId === workoutId;
  const now = useNow(resting);
  const left = rest && resting ? secondsLeft(rest.endsAt, now) : 0;
  return (
    <div className="mx-auto max-w-lg px-3 pb-2">
      <a
        href="#workout"
        className="flex min-h-15 items-center justify-between gap-4 rounded-2xl bg-accent py-2 pr-3 pl-5 text-on-accent"
      >
        <span className="heading min-w-0 truncate">{name}</span>
        <span className="flex shrink-0 items-center gap-1 text-lg font-bold tabular-nums">
          {left > 0 ? `Rest ${formatClock(left)}` : resting ? "Rest done" : "Resume"}
          <Icon name="next" />
        </span>
      </a>
    </div>
  );
}

const TABS = [
  { to: "", label: "Today", icon: "today", also: [] },
  { to: "progress", label: "Progress", icon: "progress", also: ["coach"] },
  { to: "food", label: "Food", icon: "food", also: [] },
  { to: "crew", label: "Crew", icon: "crew", also: [] },
  { to: "settings", label: "Settings", icon: "settings", also: ["splits"] },
] as const satisfies readonly {
  to: Route;
  label: string;
  icon: ComponentProps<typeof Icon>["name"];
  /** Screens reached from this tab, so it stays lit there. */
  also: readonly Route[];
}[];

function Tabs({ route }: { route: Route }) {
  return (
    <nav className="rounded-t-[1.75rem] bg-surface pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto grid h-(--tabs-h) max-w-lg grid-cols-5">
        {TABS.map(({ to, label, icon, also }) => (
          <a
            key={to}
            href={`#${to}`}
            aria-current={
              route === to ? "page" : (also as readonly Route[]).includes(route) ? "true" : undefined
            }
            onClick={() => {
              if (route === to) window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className="tab relative flex touch-manipulation flex-col items-center justify-center gap-1 text-[0.8125rem] font-medium text-muted aria-[current]:text-text"
          >
            <Icon name={icon} className="size-7" />
            {label}
          </a>
        ))}
      </div>
    </nav>
  );
}
