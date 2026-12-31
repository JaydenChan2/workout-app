"use client";

import { useState } from "react";
import { setDisplayName } from "@/lib/db/actions";
import { signOut, usePendingCount, useSession, useSyncStatus } from "./session";
import { Sheet } from "./ui";

export function SettingsScreen() {
  const session = useSession();
  const { catalog, profile, runner } = session;
  const pending = usePendingCount();
  const status = useSyncStatus();
  const [naming, setNaming] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const split = catalog.splits.find((s) => s.id === profile.active_split_id);

  async function logOut() {
    setConfirming(false);
    setError(null);
    if (!(await signOut(session))) setError("Couldn't log out. Check your signal and try again.");
  }

  const changes = `${pending} ${pending === 1 ? "change" : "changes"}`;
  const syncText =
    status === "syncing"
      ? "Syncing…"
      : status === "signed_out"
        ? "Log in again to sync. Your sets are safe on this phone."
        : status === "rejected"
          ? `Sync problem: ${runner.message}`
          : pending
            ? `${changes} not synced yet. Safe on this phone.`
            : status === "offline"
              ? "Offline. Nothing waiting to sync."
              : "Everything is synced.";

  const row = "flex min-h-16 items-center justify-between gap-4 border-b border-line/40 text-lg";
  return (
    <main className="screen pb-28">
      <h1 className="text-4xl font-bold">Settings</h1>
      <div className="mt-6">
        <button type="button" onClick={() => setNaming(true)} className={`${row} w-full text-left`}>
          <span className="font-semibold">Name</span>
          <span className="min-w-0 truncate text-muted">{profile.display_name}</span>
        </button>
        <a href="#splits" className={row}>
          <span className="font-semibold">Split</span>
          <span className="text-muted">{split?.name ?? "Choose one"}</span>
        </a>
        {/* A full page load on purpose: this screen needs a signal anyway. */}
        <a href="/mic-test" className={row}>
          <span className="font-semibold">Mic test</span>
          <span className="text-muted">Needs signal</span>
        </a>
      </div>
      <section className="mt-8" aria-label="Sync">
        <p className="text-lg text-muted">{syncText}</p>
        {status === "signed_out" ? (
          <a href="/login" className="btn mt-3 border border-line">
            Log in
          </a>
        ) : (
          <button
            type="button"
            disabled={status === "syncing"}
            onClick={() => void runner.run()}
            className="btn mt-3 border border-line"
          >
            Sync now
          </button>
        )}
      </section>
      <div className="mt-auto pt-10">
        <p role="alert" className="text-danger">
          {error}
        </p>
        <button
          type="button"
          onClick={() => (pending ? setConfirming(true) : void logOut())}
          className="btn mt-2 border border-line"
        >
          Log out
        </button>
      </div>
      {naming && <NameSheet onClose={() => setNaming(false)} />}
      {confirming && (
        <Sheet title="Log out?" onClose={() => setConfirming(false)}>
          <p className="text-lg">
            {changes} not synced yet. They&apos;ll stay on this phone and sync the next time you log
            in here.
          </p>
          <button
            type="button"
            onClick={() => void logOut()}
            className="btn mt-6 border border-danger text-danger"
          >
            Log out anyway
          </button>
        </Sheet>
      )}
    </main>
  );
}

function NameSheet({ onClose }: { onClose: () => void }) {
  const { db, runner, profile } = useSession();
  const [name, setName] = useState(profile.display_name);
  return (
    <Sheet title="Your name" onClose={onClose} top>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (!name.trim()) return;
          await setDisplayName(db, name);
          void runner.run();
          onClose();
        }}
      >
        <input
          data-autofocus
          aria-label="Your name"
          autoComplete="off"
          maxLength={30}
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="min-h-14 w-full rounded-xl border border-line bg-bg px-4 text-lg"
        />
        <p className="mt-2 text-muted">Your crew sees this.</p>
        <button type="submit" disabled={!name.trim()} className="btn mt-4 bg-accent text-on-accent">
          Save
        </button>
      </form>
    </Sheet>
  );
}
