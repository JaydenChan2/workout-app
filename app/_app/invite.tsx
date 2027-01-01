"use client";

import { useState } from "react";
import type { SyncFailure } from "@/lib/sync/engine";
import { useSession } from "./session";
import { Sheet } from "./ui";

const explain = (problem: SyncFailure) =>
  problem === "offline"
    ? "You need signal for this. Try again once you're connected."
    : problem === "signed_out"
      ? "Log in again, then try this."
      : "That didn't work. Try again in a bit.";

/** ABCD2345 reads better as ABCD-2345. The dash is ignored when it's typed in. */
const spaced = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

/** Get a code to send, or type in one you were sent. */
export function LinkUp({ startCode, onJoined }: { startCode: string; onJoined: () => void }) {
  return (
    <>
      <Join startCode={startCode} onJoined={onJoined} />
      <Invite />
    </>
  );
}

function Join({ startCode, onJoined }: { startCode: string; onJoined: () => void }) {
  const { runner } = useSession();
  const [code, setCode] = useState(startCode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function join() {
    setBusy(true);
    setError(null);
    const result = await runner.joinCrew(code);
    setBusy(false);
    if (!result.ok) return setError(explain(result.problem));
    if (result.value === "joined") return onJoined();
    setError(
      result.value === "not_found"
        ? "That code doesn't work. Each one works once, so ask for a new one."
        : result.value === "same_crew"
          ? "That's your own crew's code. Send it to your friend."
          : "You're already in a crew. Leave it first.",
    );
  }

  return (
    <section className="card sheen" aria-label="Join a friend">
      <h2 className="heading">Got a code?</h2>
      <p className="mt-1 text-muted">
        Joining lets you both see each other&apos;s workouts and sets. Check-ins, pain notes,
        bodyweight and food stay private.
      </p>
      <form
        className="mt-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (code.trim() && !busy) void join();
        }}
      >
        <input
          aria-label="Crew code"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={12}
          placeholder="ABCD-2345"
          value={code}
          onChange={(event) => {
            setCode(event.target.value);
            setError(null);
          }}
          className="min-h-14 w-full rounded-xl border border-line bg-bg px-4 text-lg tracking-widest uppercase placeholder:text-muted"
        />
        {error && (
          <p role="alert" className="mt-2 text-danger">
            {error}
          </p>
        )}
        <button type="submit" disabled={!code.trim() || busy} className="btn mt-3 primary">
          {busy ? "Joining…" : "Join"}
        </button>
      </form>
    </section>
  );
}

export function Invite() {
  const { runner } = useSession();
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function load() {
    setBusy(true);
    setMessage(null);
    const result = await runner.crewCode();
    setBusy(false);
    if (result.ok) setCode(result.value);
    else setMessage(explain(result.problem));
  }

  async function send() {
    if (!code) return;
    const link = `${window.location.origin}/#crew/${code}`;
    const text = `Join my crew in the workout app: ${link}\nOr type this code in the Crew tab: ${spaced(code)}`;
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        setMessage("Copied. Paste it to your friend.");
      }
    } catch (error) {
      // Closing the share menu isn't a problem.
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setMessage("Couldn't share it. Send them the code above.");
      }
    }
  }

  return (
    <section className="card" aria-label="Invite a friend">
      <h2 className="heading">Invite a friend</h2>
      {code ? (
        <>
          <p className="numeral mt-3 text-center text-4xl tracking-wider whitespace-nowrap select-all min-[24rem]:text-5xl">{spaced(code)}</p>
          <p className="mt-3 text-muted">
            They can sign up from your link. The code works once, for one person, and then you can see
            each other&apos;s lifts.
          </p>
          <button type="button" onClick={() => void send()} className="btn mt-4 primary">
            Send invite
          </button>
        </>
      ) : (
        <>
          <p className="mt-1 text-muted">Get a code to send them.</p>
          <button type="button" disabled={busy} onClick={() => void load()} className="btn mt-3 quiet">
            {busy ? "Getting a code…" : "Get a code"}
          </button>
        </>
      )}
      <p role="status" className="mt-2 text-muted empty:hidden">
        {message}
      </p>
    </section>
  );
}

export function LeaveCrew({ onLeft }: { onLeft: () => void }) {
  const { runner } = useSession();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button type="button" onClick={() => setAsking(true)} className="btn col-span-full text-muted">
        Leave crew
      </button>
      {asking && (
        <Sheet title="Leave crew?" onClose={() => setAsking(false)}>
          <p className="text-lg">
            You&apos;ll stop seeing each other&apos;s workouts. Your own stay as they are, and you can
            join again with a new code.
          </p>
          {error && (
            <p role="alert" className="mt-3 text-danger">
              {error}
            </p>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const result = await runner.leaveCrew();
              setBusy(false);
              if (!result.ok) return setError(explain(result.problem));
              setAsking(false);
              onLeft();
            }}
            className="btn mt-6 border border-danger text-danger"
          >
            {busy ? "Leaving…" : "Leave"}
          </button>
        </Sheet>
      )}
    </>
  );
}
