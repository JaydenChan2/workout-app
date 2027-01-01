"use client";

import { useSession } from "./session";
import { Icon } from "./ui";

/** The way to the coach. Hidden from anyone who can't use the AI. */
export function CoachLink() {
  const { ai } = useSession();
  if (!ai) return null;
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
