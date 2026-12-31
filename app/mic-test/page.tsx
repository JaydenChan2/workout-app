"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MAX_CLIP_SECONDS } from "@/lib/audio/format";
import { useRecorder, type Clip } from "@/lib/audio/use-recorder";

type Result = {
  format: string;
  seconds: number;
  kilobytes: number;
  totalMs: number;
  geminiMs: number | null;
  error: string | null;
  json: unknown;
};

async function sendClip(clip: Clip): Promise<Result> {
  const startedAt = performance.now();
  let json: unknown = null;
  let error: string | null = null;
  let geminiMs: number | null = null;
  try {
    const response = await fetch("/api/ai/parse-audio", {
      method: "POST",
      headers: { "Content-Type": clip.mimeType },
      body: clip.blob,
      signal: AbortSignal.timeout(35_000),
    });
    const body = await response.json();
    if (response.ok) {
      json = body.parsed;
      geminiMs = body.geminiMs;
    } else {
      json = body;
      error = body.error?.message ?? `Server error ${response.status}.`;
    }
  } catch {
    error = "Couldn't reach the server. Check your signal and try again.";
  }
  return {
    format: clip.mimeType,
    seconds: clip.seconds,
    kilobytes: clip.blob.size / 1000,
    totalMs: performance.now() - startedAt,
    geminiMs,
    error,
    json,
  };
}

function Elapsed({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(startedAt);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  const seconds = Math.min(MAX_CLIP_SECONDS, Math.max(0, Math.floor((now - startedAt) / 1000)));
  return (
    <p className="text-6xl font-bold tabular-nums">
      {seconds}
      <span className="text-2xl text-muted"> / {MAX_CLIP_SECONDS} s</span>
    </p>
  );
}

export default function MicTestPage() {
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const { status, error, startedAt, start, stop } = useRecorder(async (clip) => {
    setSending(true);
    setResult(await sendClip(clip));
    setSending(false);
  });
  const recording = status === "recording";

  const label = sending
    ? "Reading clip…"
    : { idle: "Tap to record", starting: "Opening mic…", recording: "Tap to stop" }[status];

  return (
    <main className="screen">
      <Link href="/" className="-ml-2 flex min-h-12 w-fit items-center px-2 font-semibold text-muted">
        Back
      </Link>
      <h1 className="mt-2 text-3xl font-bold">Mic test</h1>
      <p className="mt-2 text-muted">
        Works with bench, lat pulldown, pull-ups, squat and lateral raises. Clips go to Google and
        aren&apos;t saved here, so don&apos;t say anyone&apos;s name.
      </p>

      <div className="flex-1 py-6">
        {startedAt !== null && <Elapsed startedAt={startedAt} />}
        <p role="alert" className="text-lg text-danger">
          {error ?? (recording || sending ? null : result?.error)}
        </p>
        {result && !recording && !sending && (
          <section className="mt-4" aria-label="Result">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
              <Stat label="Total wait" value={`${(result.totalMs / 1000).toFixed(1)} s`} />
              <Stat
                label="Gemini"
                value={result.geminiMs === null ? "None" : `${(result.geminiMs / 1000).toFixed(1)} s`}
              />
              <Stat label="Clip" value={`${result.seconds.toFixed(1)} s`} />
              <Stat label="Size" value={`${Math.round(result.kilobytes)} KB`} />
            </dl>
            <p className="mt-3 break-all text-muted">Format: {result.format}</p>
            {result.json !== null && (
              <pre className="mt-4 rounded-xl bg-surface p-4 font-mono text-sm break-words whitespace-pre-wrap">
                {JSON.stringify(result.json, null, 2)}
              </pre>
            )}
          </section>
        )}
      </div>

      <div className="sticky bottom-0 bg-bg pt-3 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]">
        <button
          type="button"
          onClick={recording ? stop : start}
          disabled={sending || status === "starting"}
          className={`btn min-h-20 text-xl ${recording ? "bg-text text-bg" : "bg-accent text-on-accent"}`}
        >
          {label}
        </button>
      </div>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted">{label}</dt>
      <dd className="text-2xl font-bold tabular-nums">{value}</dd>
    </div>
  );
}
