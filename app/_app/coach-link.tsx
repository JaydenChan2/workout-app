"use client";

import { useSession } from "./session";
import { Icon } from "./ui";

/** The way to the coach. Hidden without an account, which the AI needs. */
export function CoachLink() {
  const { guest } = useSession();
  if (guest) return null;
  return (
    <a href="#coach" className="card col-span-full flex min-h-16 items-center justify-between gap-4">
      <span>
        <span className="heading block">Coach</span>
        <span className="text-muted">Review your week or ask a question</span>
      </span>
      <Icon name="next" className="size-6 text-muted" />
    </a>
  );
}
