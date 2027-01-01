"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { parseNumber } from "@/lib/workout/format";
import type { Route } from "./hooks";
import { usePendingCount, useSyncStatus } from "./session";

const ICONS = {
  today: "M3 9v6M6.5 6v12M17.5 6v12M21 9v6M6.5 12h11",
  progress: "M4 19V5M4 19h16M8 14l4-4 3 3 5-6",
  food: "M7 3v7a2.5 2.5 0 0 1-5 0V3M4.5 3v18M17 13V3c-3 1-4 4-4 7.5V13h4Zm0 0v8",
  crew: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20a6.5 6.5 0 0 1 13 0M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.2a6.5 6.5 0 0 1 3.5 5.8",
  settings: "M4 7h9M19 7h1M4 17h1M11 17h9M16 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM8 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  back: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  down: "M5 9l7 7 7-7",
  sets: "M4 7h16M4 12h16M4 17h10",
  target: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z",
  check: "M5 12.5l4.5 4.5L19 7",
} as const;

export function Icon({ name, className = "size-6" }: { name: keyof typeof ICONS; className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className={`shrink-0 ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

export function BackLink({ to, children }: { to: Route; children: ReactNode }) {
  return (
    <a
      href={`#${to}`}
      className="-ml-2 flex min-h-12 w-fit items-center gap-1 pr-3 font-semibold text-muted"
    >
      <Icon name="back" />
      {children}
    </a>
  );
}

/** One block per set or day. The number is always written beside it too. */
export function Pips({ done, total }: { done: number; total: number }) {
  return (
    <span aria-hidden className="flex gap-1">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={`h-2.5 w-5 rounded-sm ${i < done ? "bg-accent" : "bg-raised"}`} />
      ))}
    </span>
  );
}

/** Three across: an icon over a short fact. */
export function Tiles({ items }: { items: { icon: keyof typeof ICONS; text: string }[] }) {
  return (
    <ul className="grid grid-cols-3 gap-2.5">
      {items.map(({ icon, text }) => (
        <li key={text} className="flex min-h-22 flex-col items-center justify-center gap-2 rounded-2xl panel px-1 text-center font-medium">
          <Icon name={icon} className="size-6 text-muted" />
          {text}
        </li>
      ))}
    </ul>
  );
}

/** Two choices side by side, with the open one in white. */
export function Segments<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="grid auto-cols-fr grid-flow-col rounded-2xl bg-surface p-1">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className="min-h-13 touch-manipulation rounded-xl text-sm font-semibold whitespace-nowrap min-[22rem]:text-base aria-pressed:bg-text aria-pressed:text-bg"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** A glowing ring that fills clockwise. */
export function Ring({
  value,
  className,
  stroke = 3,
  children,
}: {
  value: number;
  className: string;
  /** Out of 100. Small rings need a thicker line. */
  stroke?: number;
  children?: ReactNode;
}) {
  const length = 2 * Math.PI * 45;
  return (
    <div className={`relative flex shrink-0 items-center justify-center ${className}`}>
      <svg aria-hidden viewBox="0 0 100 100" className="absolute inset-0 overflow-visible">
        <circle cx="50" cy="50" r="45" className="fill-bg stroke-raised" strokeWidth={stroke} />
        {value > 0 && (
          <circle
            cx="50"
            cy="50"
            r="45"
            fill="none"
            stroke="currentColor"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${Math.min(1, value) * length} ${length}`}
            transform="rotate(-90 50 50)"
            style={{ filter: "drop-shadow(0 0 5px rgb(255 255 255 / 0.65))" }}
          />
        )}
      </svg>
      <div className="relative">{children}</div>
    </div>
  );
}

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
            className="min-h-13 touch-manipulation quiet rounded-xl text-xl font-bold tabular-nums aria-pressed:bg-text aria-pressed:text-bg"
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
    "min-h-16 touch-manipulation quiet rounded-xl text-3xl font-bold";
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
          className="min-h-16 w-full min-w-0 rounded-xl bg-transparent text-center numeral text-6xl placeholder:text-2xl placeholder:font-semibold placeholder:text-muted"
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
        <h2 id={id} className="heading">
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
