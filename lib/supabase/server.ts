import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseEnv } from "./env";

export async function createClient() {
  const cookieStore = await cookies();
  const { url, key } = supabaseEnv();
  return createServerClient(url, key, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components can't set cookies. proxy.ts refreshes the session instead.
        }
      },
    },
  });
}

/** True only if the request carries a session token that Supabase has verified. */
export async function isSignedIn(): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  return !error && Boolean(data?.claims);
}

/** Anyone can sign up, so AI is limited to approved accounts and their crews. Throws if it can't tell. */
export async function mayUseAi(): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("can_use_ai").abortSignal(AbortSignal.timeout(5_000));
  if (error) throw new Error("Couldn't check AI access");
  return data === true;
}

/** This person's saved review for that week, if there is one. Row level security limits it to their own. */
export async function savedReview(weekStart: string): Promise<unknown> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ai_reviews")
    .select("review")
    .eq("week_start", weekStart)
    .abortSignal(AbortSignal.timeout(5_000));
  if (error) throw new Error("Couldn't check for a saved review");
  return data[0]?.review ?? null;
}
