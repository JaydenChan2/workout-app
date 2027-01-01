"use client";

import { useState } from "react";
import { setDisplayName } from "@/lib/db/actions";
import { eraseGuest, signOut, usePendingCount, useSession, useSyncStatus } from "./session";
import { Icon, Sheet } from "./ui";

export function SettingsScreen() {
  const session = useSession();
  const { catalog, profile, runner, guest } = session;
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

  const row = "flex min-h-16 w-full items-center gap-3 text-left text-lg";
  return (
    <main className="screen aura lg:*:max-w-3xl pb-(--tabs-space)">
      <h1 className="title">Settings</h1>
      <div className="card mt-6 divide-y divide-line/30 py-1">
        <button type="button" onClick={() => setNaming(true)} className={row}>
          <span className="font-semibold">Name</span>
          <span className="ml-auto min-w-0 truncate text-muted">{profile.display_name}</span>
          <Icon name="next" className="size-5 text-muted" />
        </button>
        <a href="#splits" className={row}>
          <span className="font-semibold">Split</span>
          <span className="ml-auto text-muted">{split?.name ?? "Choose one"}</span>
          <Icon name="next" className="size-5 text-muted" />
        </a>
      </div>
      {guest ? (
        <GuestData />
      ) : (
        <>
      <section className="card mt-4" aria-label="Sync">
        <p className="text-lg text-muted">{syncText}</p>
        {status === "signed_out" ? (
          <a href="/login" className="btn mt-3 quiet">
            Log in
          </a>
        ) : (
          <button
            type="button"
            disabled={status === "syncing"}
            onClick={() => void runner.run()}
            className="btn mt-3 quiet"
          >
            Sync now
          </button>
        )}
      </section>
      <div className="mt-auto pt-10 lg:mt-0">
        <p role="alert" className="text-danger">
          {error}
        </p>
        <button
          type="button"
          onClick={() => (pending ? setConfirming(true) : void logOut())}
          className="btn mt-2 quiet"
        >
          Log out
        </button>
      </div>
        </>
      )}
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

function GuestData() {
  const session = useSession();
  const [erasing, setErasing] = useState(false);
  return (
    <>
      <section className="card mt-4" aria-label="Your data">
        <h2 className="heading">Saved on this device only</h2>
        <p className="mt-1 text-muted">
          There&apos;s no account or backup. Clearing your browser data or losing this device loses
          your workouts.
        </p>
        <p className="mt-3 text-muted">
          On a phone, add this page to your home screen and log there. Safari can clear sites you
          haven&apos;t opened in a week.
        </p>
      </section>
      <div className="mt-auto pt-10 lg:mt-0">
        <button type="button" onClick={() => setErasing(true)} className="btn quiet text-danger">
          Erase everything
        </button>
      </div>
      {erasing && (
        <Sheet title="Erase everything?" onClose={() => setErasing(false)}>
          <p className="text-lg">
            This deletes every workout, set and meal saved here. It can&apos;t be undone.
          </p>
          <button
            type="button"
            onClick={() => void eraseGuest(session)}
            className="btn mt-6 border border-danger text-danger"
          >
            Erase it all
          </button>
        </Sheet>
      )}
    </>
  );
}

function NameSheet({ onClose }: { onClose: () => void }) {
  const { db, runner, profile, guest } = useSession();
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
        {!guest && <p className="mt-2 text-muted">Your crew sees this.</p>}
        <button type="submit" disabled={!name.trim()} className="btn mt-4 primary">
          Save
        </button>
      </form>
    </Sheet>
  );
}
