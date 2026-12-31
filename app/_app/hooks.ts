"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

export type Route = "" | "progress" | "settings" | "splits" | "workout" | "finish";

function onHashChange(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}

/**
 * Screens live in the URL hash, so moving between them never needs the network.
 */
export function useRoute(): Route {
  return useSyncExternalStore(
    onHashChange,
    () => window.location.hash.slice(1) as Route,
    () => "",
  );
}

export function go(route: Route) {
  window.location.hash = route;
}

/** Ticks only to redraw. Time left always comes from the timer's end timestamp. */
export function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick);
    const id = setInterval(tick, 250);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(first);
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [active]);
  return now;
}

/** Keeps the screen on. iOS drops the lock when the app is hidden, so ask again on return. */
export function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let active = true;
    const request = async () => {
      if (document.visibilityState !== "visible" || (lock && !lock.released)) return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (active) lock = next;
        else await next.release();
      } catch {
        // Unsupported or refused, for example in Low Power Mode. Logging still works.
      }
    };
    void request();
    document.addEventListener("visibilitychange", request);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", request);
      void lock?.release().catch(() => {});
    };
  }, []);
}
