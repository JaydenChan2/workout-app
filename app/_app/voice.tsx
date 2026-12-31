"use client";

import { useRef, useState } from "react";
import { MAX_CLIP_SECONDS } from "@/lib/audio/format";
import { useRecorder } from "@/lib/audio/use-recorder";
import type { Exercise } from "@/lib/db/types";
import type { LastSets } from "@/lib/logging/draft";
import { readSpoken, type Heard } from "@/lib/logging/read";
import { ConfirmSheet, type Saved } from "./confirm-sheet";
import { useNow } from "./hooks";
import { useSession } from "./session";
import { Sheet } from "./ui";

/** Shorter than this is an accidental double tap. Not worth a request. */
const MIN_CLIP_SECONDS = 0.7;

/** `start` has to be called straight from a tap, or iOS won't open the mic. */
export function useVoice(input: { today: Exercise[]; current?: Exercise; lastSets: LastSets }) {
  const { catalog } = useSession();
  const [sending, setSending] = useState(false);
  const [heard, setHeard] = useState<Heard | null>(null);
  const request = useRef<AbortController | null>(null);

  const recorder = useRecorder(async ({ blob, seconds }) => {
    if (!input.current) return;
    if (seconds < MIN_CLIP_SECONDS) {
      setHeard({ ok: false, transcript: "", message: "That was too short. Tap stop once you're done talking." });
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setSending(true);
    const result = await readSpoken({
      clip: blob,
      today: input.today,
      all: catalog.exercises,
      current: input.current,
      lastSets: input.lastSets,
      signal: controller.signal,
    });
    if (controller.signal.aborted) return;
    setHeard(result);
    setSending(false);
  });

  return {
    ...recorder,
    sending,
    heard,
    open: recorder.status !== "idle" || recorder.error !== null || sending || heard !== null,
    start: () => {
      setHeard(null);
      if (navigator.onLine) void recorder.start();
      else setHeard({ ok: false, transcript: "", message: "You're offline, and voice needs signal." });
    },
    close: () => {
      request.current?.abort();
      recorder.cancel();
      setSending(false);
      setHeard(null);
    },
  };
}

export function VoiceSheets({
  voice,
  workoutId,
  onType,
  onSaved,
}: {
  voice: ReturnType<typeof useVoice>;
  workoutId: string;
  onType: (transcript: string) => void;
  onSaved: (last: Saved) => void;
}) {
  const { status, error, startedAt, sending, heard } = voice;
  if (!voice.open) return null;

  if (heard?.ok) {
    return (
      <ConfirmSheet
        key="confirm"
        workoutId={workoutId}
        draft={heard.entries}
        heard={heard.transcript}
        source="voice"
        backLabel="Say it again"
        onBack={voice.start}
        onClose={voice.close}
        onSaved={onSaved}
      />
    );
  }

  const message = error ?? heard?.message;
  if (message && status === "idle") {
    return (
      <Sheet key="problem" title="That didn't work" onClose={voice.close}>
        <p role="alert" className="text-lg">
          {message}
        </p>
        {heard?.transcript && (
          <p className="mt-2 text-lg">
            <span className="text-muted">Heard: </span>
            {heard.transcript}
          </p>
        )}
        <div className="mt-6 flex flex-col gap-3">
          <button
            type="button"
            onClick={() => {
              voice.close();
              onType(heard?.transcript ?? "");
            }}
            className="btn border border-line"
          >
            Type it instead
          </button>
          <button
            type="button"
            onClick={voice.start}
            className="btn min-h-18 bg-accent text-xl text-on-accent"
          >
            Try again
          </button>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet key="listen" title={sending ? "Reading your clip" : "Say your sets"} onClose={voice.close}>
      {sending ? (
        <p role="status" className="min-h-40 text-lg text-muted">
          This usually takes a few seconds.
        </p>
      ) : (
        <>
          <Elapsed startedAt={startedAt} />
          <p className="mt-3 text-lg">
            Like &ldquo;135 for 8&rdquo;, &ldquo;same again&rdquo; or &ldquo;up 5, got 6&rdquo;.
          </p>
          <p className="mt-1 text-muted">
            The clip goes to Google&apos;s AI and isn&apos;t saved here, so don&apos;t say names.
          </p>
          <button
            type="button"
            disabled={status !== "recording"}
            onClick={voice.stop}
            className="btn mt-6 min-h-20 bg-text text-xl text-bg"
          >
            {status === "recording" ? "Tap when done" : "Opening mic…"}
          </button>
        </>
      )}
    </Sheet>
  );
}

function Elapsed({ startedAt }: { startedAt: number | null }) {
  const now = useNow(startedAt !== null);
  const seconds = startedAt === null ? 0 : Math.max(0, Math.floor((now - startedAt) / 1000));
  return (
    <p className="text-6xl font-bold tabular-nums">
      {Math.min(MAX_CLIP_SECONDS, seconds)}
      <span className="text-2xl text-muted"> / {MAX_CLIP_SECONDS} s</span>
    </p>
  );
}
