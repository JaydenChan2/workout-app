"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, type ComponentProps, type ReactNode } from "react";
import type { Catalog } from "@/lib/db/types";
import { formatClock, secondsLeft } from "@/lib/workout/timer";
import { CoachScreen } from "./coach";
import { CrewScreen } from "./crew";
import { FinishScreen } from "./finish";
import { FoodScreen } from "./food";
import { useNow, useRoute, useRouteDetail, type Route } from "./hooks";
import { DayScreen, HistoryScreen } from "./past";
import { ProgressScreen } from "./progress";
import { AccountProvider, SessionGate, useSession } from "./session";
import { SettingsScreen } from "./settings";
import { SetupScreen, useNeedsSetup } from "./setup";
import { SplitsScreen } from "./splits";
import { TodayScreen } from "./today";
import { Icon } from "./ui";
import { WorkoutScreen } from "./workout";

const loading = (
  <main className="screen justify-center text-center text-lg text-muted" aria-busy="true">
    Loading…
  </main>
);

export function App({ guestCatalog }: { guestCatalog?: Catalog }) {
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
    }
  }, []);

  return (
    <AccountProvider fallback={loading} guestCatalog={guestCatalog}>
      <SessionGate fallback={loading}>
        <Screens />
      </SessionGate>
    </AccountProvider>
  );
}

function Screens() {
  const route = useRoute();
  const detail = useRouteDetail();
  const needsSetup = useNeedsSetup();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route, detail]);

  if (needsSetup === undefined) return loading;
  if (needsSetup) return <SetupScreen />;
  if (route === "workout") return <WorkoutScreen />;
  if (route === "finish") return <FinishScreen />;
  return <Tabbed route={route} />;
}

function Tabbed({ route }: { route: Route }) {
  const { db, catalog, guest, ai } = useSession();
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
    history: <HistoryScreen />,
    day: <DayScreen />,
    food: <FoodScreen />,
    ...(ai && { coach: <CoachScreen /> }),
    ...(!guest && { crew: <CrewScreen /> }),
  };
  return (
    <div className={`desk lg:pl-60 ${resume ? "has-resume" : ""}`}>
      {screens[route] ?? <TodayScreen />}
      <div className="fixed inset-x-0 bottom-0 z-20 lg:inset-y-0 lg:right-auto lg:flex lg:w-60 lg:flex-col lg:border-r lg:border-white/8 lg:bg-surface">
        {resume && <ResumeBar workoutId={resume.id} name={day?.name ?? "Workout"} />}
        <Tabs route={route} guest={guest} />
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
    <div className="mx-auto max-w-lg px-3 pb-2 lg:order-last lg:mx-0 lg:mt-auto lg:w-full lg:pb-4">
      <a
        href="#workout"
        className="flex min-h-15 items-center justify-between gap-4 rounded-2xl bg-accent py-2 pr-3 pl-5 text-on-accent lg:flex-col lg:items-start lg:gap-0 lg:py-3"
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
  { to: "progress", label: "Progress", icon: "progress", also: ["coach", "history", "day"] },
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

function Tabs({ route, guest }: { route: Route; guest: boolean }) {
  const tabs = TABS.filter((tab) => !guest || tab.to !== "crew");
  return (
    <nav className="rounded-t-[1.75rem] bg-surface pb-[env(safe-area-inset-bottom)] lg:rounded-none lg:bg-transparent lg:px-3 lg:pt-8">
      <p className="heading mb-6 hidden px-3 lg:block">Workout</p>
      <div className="mx-auto grid h-(--tabs-h) max-w-lg auto-cols-fr grid-flow-col lg:h-auto lg:grid-flow-row lg:gap-1">
        {tabs.map(({ to, label, icon, also }) => (
          <a
            key={to}
            href={`#${to}`}
            aria-current={
              route === to ? "page" : (also as readonly Route[]).includes(route) ? "true" : undefined
            }
            onClick={() => {
              if (route === to) window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className="tab relative flex touch-manipulation flex-col items-center justify-center gap-1 text-[0.8125rem] font-medium text-muted aria-[current]:text-text lg:min-h-12 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-xl lg:px-3 lg:text-base"
          >
            <Icon name={icon} className="size-7 lg:size-6" />
            {label}
          </a>
        ))}
      </div>
    </nav>
  );
}
