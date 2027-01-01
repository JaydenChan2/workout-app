"use client";

import { useLiveQuery } from "dexie-react-hooks";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { LocalDb } from "@/lib/db/local";
import type { Catalog, Profile } from "@/lib/db/types";
import { createClient } from "@/lib/supabase/client";
import { GUEST_ID, guestRemote } from "@/lib/guest/remote";
import { SyncRunner } from "@/lib/sync/engine";
import { supabaseRemote } from "@/lib/sync/supabase-remote";

/** Remembers whose data to open when there's no signal to ask Supabase. */
const USER_KEY = "workout.user";
const RETRY_MS = 30_000;

type Account = {
  db: LocalDb;
  runner: SyncRunner;
  /** No account: everything stays on this device, with no AI and no crew. */
  guest: boolean;
};
type Session = Account & {
  catalog: Catalog;
  profile: Profile;
  /** Whether to show anything that uses AI. */
  ai: boolean;
};

const AccountContext = createContext<Account | null>(null);
const SessionContext = createContext<Session | null>(null);

function openAccount(userId: string): Account {
  const db = new LocalDb(userId);
  return { db, runner: new SyncRunner(db, supabaseRemote(createClient(), userId)), guest: false };
}

function openGuest(catalog: Catalog): Account {
  const db = new LocalDb(GUEST_ID);
  return { db, runner: new SyncRunner(db, guestRemote(db, catalog)), guest: true };
}

export async function eraseGuest({ db }: Account) {
  await db.delete();
  window.location.replace("/guest");
}

export function useAccount(): Account {
  const account = useContext(AccountContext);
  if (!account) throw new Error("useAccount needs AccountProvider");
  return account;
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession needs SessionGate");
  return session;
}

export function useSyncStatus() {
  const { runner } = useAccount();
  return useSyncExternalStore(runner.subscribe, runner.getStatus, runner.getStatus);
}

export function usePendingCount(): number {
  const { db } = useAccount();
  return useLiveQuery(() => db.outbox.count(), [db]) ?? 0;
}

export async function signOut({ db }: Account): Promise<boolean> {
  const { error } = await createClient().auth.signOut({ scope: "local" });
  if (error) return false;
  localStorage.removeItem(USER_KEY);
  // Anything unsynced stays on the phone and syncs at this person's next login.
  if ((await db.outbox.count()) === 0) await db.delete();
  window.location.replace("/login");
  return true;
}

export function AccountProvider({
  children,
  fallback,
  guestCatalog,
}: {
  children: ReactNode;
  fallback: ReactNode;
  /** Passing this opens the guest version. */
  guestCatalog?: Catalog;
}) {
  const [account, setAccount] = useState<Account | null>(null);

  useEffect(() => {
    let active = true;
    async function boot() {
      if (guestCatalog) {
        setAccount(openGuest(guestCatalog));
        return;
      }
      const saved = localStorage.getItem(USER_KEY);
      // Open local data first: this has to work with no signal.
      if (saved) setAccount(openAccount(saved));

      const { data, error } = await createClient().auth.getSession();
      if (!active) return;
      const userId = data.session?.user.id;
      if (userId && userId !== saved) {
        localStorage.setItem(USER_KEY, userId);
        setAccount(openAccount(userId));
      } else if (!userId && !saved && !error) {
        window.location.replace(`/login${window.location.hash}`);
      }
    }
    void boot();
    return () => {
      active = false;
    };
  }, [guestCatalog]);

  useEffect(() => {
    if (!account) return;
    const { db, runner } = account;
    const sync = () => void runner.run();
    const syncIfVisible = () => {
      if (document.visibilityState === "visible") sync();
    };
    const retry = async () => {
      if (document.visibilityState !== "visible") return;
      if (runner.status === "offline" || (await db.outbox.count())) sync();
    };

    void navigator.storage?.persist?.().catch(() => false);
    sync();
    window.addEventListener("online", sync);
    document.addEventListener("visibilitychange", syncIfVisible);
    const timer = setInterval(retry, RETRY_MS);
    return () => {
      window.removeEventListener("online", sync);
      document.removeEventListener("visibilitychange", syncIfVisible);
      clearInterval(timer);
    };
  }, [account]);

  return account ? (
    <AccountContext.Provider value={account}>{children}</AccountContext.Provider>
  ) : (
    fallback
  );
}

/** Waits for the plan and profile, which only need a signal the first time. */
export function SessionGate({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const account = useAccount();
  const { db } = account;
  const status = useSyncStatus();
  const loaded = useLiveQuery(
    async () => ({
      catalog: await db.getMeta("catalog"),
      profile: await db.getMeta("profile"),
      canUseAi: await db.getMeta("canUseAi"),
    }),
    [db],
  );
  if (loaded?.catalog && loaded.profile) {
    return (
      <SessionContext.Provider
        value={{
          ...account,
          catalog: loaded.catalog,
          profile: loaded.profile,
          ai: !account.guest && loaded.canUseAi === true,
        }}
      >
        {children}
      </SessionContext.Provider>
    );
  }
  if (!loaded || status === "idle" || status === "syncing") return fallback;
  return (
    <main className="screen justify-center">
      <h1 className="text-3xl font-bold">Can&apos;t load your plan yet</h1>
      <p className="mt-3 text-lg text-muted">
        {status === "offline"
          ? "The first load needs a connection. After that, the app opens without one."
          : status === "signed_out"
            ? "You've been logged out."
            : `Something went wrong: ${account.runner.message}`}
      </p>
      {status === "signed_out" ? (
        <a href="/login" className="btn mt-8 primary">
          Log in
        </a>
      ) : (
        <button
          type="button"
          onClick={() => void account.runner.run()}
          className="btn mt-8 primary"
        >
          Try again
        </button>
      )}
    </main>
  );
}
