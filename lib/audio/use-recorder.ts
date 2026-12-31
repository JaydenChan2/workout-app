"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_CLIP_SECONDS, pickRecordingFormat } from "./format";

export type Clip = { blob: Blob; mimeType: string; seconds: number };
type Status = "idle" | "starting" | "recording";

function micError(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError") {
    return "Mic access is off. Allow the microphone for this app in iPhone Settings, then try again.";
  }
  if (name === "NotFoundError") return "No microphone found.";
  return "Couldn't start the mic. Close other apps using it and try again.";
}

/** Records one clip per tap and releases the mic as soon as the clip ends. */
export function useRecorder(onClip: (clip: Clip) => void) {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const busy = useRef(false);
  const cancelled = useRef(false);
  const mounted = useRef(true);
  const onClipRef = useRef(onClip);

  useEffect(() => {
    onClipRef.current = onClip;
  }, [onClip]);

  const stop = useCallback(() => {
    if (recorder.current?.state === "recording") recorder.current.stop();
  }, []);

  /** Ends without sending, even while the permission question is still open. */
  const cancel = useCallback(() => {
    cancelled.current = true;
    setError(null);
    stop();
  }, [stop]);

  useEffect(() => {
    mounted.current = true;
    const onHide = () => {
      if (document.visibilityState === "hidden") stop();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      mounted.current = false;
      document.removeEventListener("visibilitychange", onHide);
      stop();
    };
  }, [stop]);

  // Call this straight from a tap: iOS only opens the mic for a user action.
  const start = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    cancelled.current = false;
    setError(null);
    setStatus("starting");

    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const release = () => {
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
      recorder.current = null;
      busy.current = false;
      if (mounted.current) {
        setStatus("idle");
        setStartedAt(null);
      }
    };

    try {
      if (!navigator.mediaDevices || typeof MediaRecorder === "undefined") {
        throw new Error("unsupported");
      }
      const format = pickRecordingFormat((type) => MediaRecorder.isTypeSupported(type));
      if (!format) throw new Error("unsupported");

      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (!mounted.current || cancelled.current) return release();

      const active = new MediaRecorder(stream, { mimeType: format, audioBitsPerSecond: 64_000 });
      const chunks: Blob[] = [];
      const began = Date.now();
      let failed = false;
      active.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      active.onerror = () => {
        failed = true;
        if (mounted.current) setError("Recording was interrupted. Try again.");
        if (active.state === "inactive") release();
        else active.stop();
      };
      active.onstop = () => {
        release();
        if (failed || cancelled.current || !mounted.current) return;
        const mimeType = active.mimeType || format;
        onClipRef.current({
          blob: new Blob(chunks, { type: mimeType }),
          mimeType,
          seconds: (Date.now() - began) / 1000,
        });
      };
      active.start();
      recorder.current = active;
      timer = setTimeout(stop, MAX_CLIP_SECONDS * 1000);
      setStartedAt(began);
      setStatus("recording");
    } catch (cause) {
      release();
      if (mounted.current && !cancelled.current) setError(micError(cause));
    }
  }, [stop]);

  return { status, error, startedAt, start, stop, cancel };
}
