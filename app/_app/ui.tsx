"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { parseNumber } from "@/lib/workout/format";
import { usePendingCount, useSyncStatus } from "./session";

export function SyncBadge() {
  const pending = usePendingCount();
  const status = useSyncStatus();
  if (status === "signed_out") {
    return (
      <a href="/login" className="flex min-h-12 items-center font-semibold text-danger underline">
        Log in to sync
      </a>
    );
  }
  if (status === "rejected") {
    return (
      <a href="#settings" className="flex min-h-12 items-center font-semibold text-danger underline">
        Sync problem
      </a>
    );
  }
  if (!pending) return null;
  return (
    <p className="flex items-center gap-2 text-muted">
      <span aria-hidden className="size-2.5 rounded-full border-2 border-accent" />
      Not synced yet
    </p>
  );
}

/** A 1 to n row of buttons. Tapping the chosen one clears it. */
export function Scale({
  label,
  hint,
  from,
  to,
  value,
  onChange,
  format = String,
}: {
  label: string;
  hint?: string;
  from: number;
  to: number;
  value: number | null;
  onChange: (value: number | null) => void;
  format?: (value: number) => string;
}) {
  const id = useId();
  const options = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  return (
    <div role="group" aria-labelledby={id}>
      <p id={id} className="flex items-baseline justify-between gap-3 font-semibold">
        {label}
        {hint && <span className="text-sm font-normal text-muted">{hint}</span>}
      </p>
      <div className="mt-2 grid grid-cols-5 gap-2">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={value === option}
            onClick={() => onChange(value === option ? null : option)}
            className="min-h-13 touch-manipulation rounded-xl border border-line text-xl font-bold tabular-nums aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-on-accent"
          >
            {format(option)}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Big number with minus and plus. The number can also be typed. */
export function Stepper({
  label,
  value,
  step,
  placeholder,
  decimal = false,
  negative = false,
  onChange,
}: {
  label: string;
  value: number | null;
  step: number;
  placeholder?: string;
  decimal?: boolean;
  /** Shown without its minus sign. The label says it's assistance instead. */
  negative?: boolean;
  onChange: (value: number | null) => void;
}) {
  const id = useId();
  const [typing, setTyping] = useState<string | null>(null);
  const shown = value === null ? "" : String(Math.abs(value));
  const nudge = (by: number) => {
    setTyping(null);
    // With assistance shown as a positive number, plus has to mean more assistance.
    onChange((value ?? 0) + (negative ? -by : by));
  };
  const button =
    "min-h-16 touch-manipulation rounded-xl border border-line text-3xl font-bold active:bg-line";
  return (
    <div>
      <label htmlFor={id} className="block text-center font-semibold text-muted">
        {label}
      </label>
      <div className="mt-1 grid grid-cols-[4.5rem_1fr_4.5rem] items-center gap-2">
        <button type="button" aria-label={`Less: ${label}`} className={button} onClick={() => nudge(-step)}>
          −
        </button>
        <input
          id={id}
          inputMode={decimal ? "decimal" : "numeric"}
          autoComplete="off"
          placeholder={placeholder}
          value={typing ?? shown}
          onFocus={(event) => {
            setTyping(shown);
            event.currentTarget.select();
          }}
          onChange={(event) => {
            setTyping(event.target.value);
            const number = parseNumber(event.target.value);
            onChange(number === null ? null : negative ? -number : number);
          }}
          onBlur={() => setTyping(null)}
          className="min-h-16 w-full min-w-0 rounded-xl bg-transparent text-center text-5xl font-bold tabular-nums placeholder:text-2xl placeholder:font-semibold placeholder:text-muted"
        />
        <button type="button" aria-label={`More: ${label}`} className={button} onClick={() => nudge(step)}>
          +
        </button>
      </div>
    </div>
  );
}

export function Sheet({
  title,
  onClose,
  top = false,
  children,
}: {
  title: string;
  onClose: () => void;
  /** Pins it to the top, so the iPhone keyboard can't cover a text box. */
  top?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    // Opening a dialog focuses its first button. A text box marked for it should win.
    dialog?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={top ? "sheet sheet-top" : "sheet"}
    >
      <div className="flex items-center justify-between gap-4">
        <h2 id={id} className="text-2xl font-bold">
          {title}
        </h2>
        <button type="button" onClick={onClose} className="-mr-2 min-h-12 px-2 font-semibold text-muted">
          Close
        </button>
      </div>
      <div className="mt-4">{children}</div>
    </dialog>
  );
}
