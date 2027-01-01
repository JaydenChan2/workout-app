import "server-only";
import { isSignedIn, mayUseAi } from "@/lib/supabase/server";
import { fail } from "./http";

/** Call this first in every AI route. Returns the refusal to send, or null to carry on. */
export async function refuseAi(): Promise<Response | null> {
  if (!(await isSignedIn())) return fail(401, "signed_out", "Log in again to use this.");
  try {
    if (await mayUseAi()) return null;
  } catch {
    return fail(503, "unavailable", "Couldn't check your account. Try again in a bit.");
  }
  return fail(403, "no_ai", "AI isn't on for this account.");
}
