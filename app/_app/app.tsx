"use client";

import { useEffect } from "react";
import { FinishScreen } from "./finish";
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
      ) : (
        <TodayScreen />
      )}
      <Tabs route={route} />
    </>
  );
}

function Tabs({ route }: { route: Route }) {
  const tab = (href: string, label: string, active: boolean) => (
    <a
      href={href}
      aria-current={active ? "page" : undefined}
      className="flex min-h-14 flex-1 items-center justify-center text-lg font-semibold text-muted aria-[current=page]:text-accent"
    >
      {label}
    </a>
  );
  return (
    <nav className="fixed inset-x-0 bottom-0 border-t border-line/50 bg-bg pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto flex max-w-lg">
        {tab("#", "Today", route !== "settings" && route !== "progress")}
        {tab("#progress", "Progress", route === "progress")}
        {tab("#settings", "Settings", route === "settings")}
      </div>
    </nav>
  );
}
