"use client";

import { useEffect } from "react";
import { CoachScreen } from "./coach";
import { CrewScreen } from "./crew";
import { FinishScreen } from "./finish";
import { FoodScreen } from "./food";
import { useRoute, type Route } from "./hooks";
import { ProgressScreen } from "./progress";
import { AccountProvider, SessionGate } from "./session";
import { SettingsScreen } from "./settings";
import { SplitsScreen } from "./splits";
import { TodayScreen } from "./today";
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
  if (route === "splits") return <SplitsScreen />;
  return (
    <>
      {route === "settings" ? (
        <SettingsScreen />
      ) : route === "progress" ? (
        <ProgressScreen />
      ) : route === "coach" ? (
        <CoachScreen />
      ) : route === "food" ? (
        <FoodScreen />
      ) : route === "crew" ? (
        <CrewScreen />
      ) : (
        <TodayScreen />
      )}
      <Tabs route={route} />
    </>
  );
}

function Tabs({ route }: { route: Route }) {
  const tab = (to: Route, label: string) => (
    <a
      href={`#${to}`}
      aria-current={route === to || (route === "coach" && to === "progress") ? "page" : undefined}
      className="flex min-h-14 flex-1 items-center justify-center font-semibold text-muted aria-[current=page]:text-accent"
    >
      {label}
    </a>
  );
  return (
    <nav className="fixed inset-x-0 bottom-0 border-t border-line/50 bg-bg pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto flex max-w-lg">
        {tab("", "Today")}
        {tab("progress", "Progress")}
        {tab("food", "Food")}
        {tab("crew", "Crew")}
        {tab("settings", "Settings")}
      </div>
    </nav>
  );
}
