import type { SupabaseClient } from "@supabase/supabase-js";
import type { BodyweightLog, Catalog, Checkin, Profile, SetLog, Workout } from "@/lib/db/types";
import { SyncError, type Remote } from "./engine";

const TIMEOUT_MS = 15_000;
const PAGE = 1000;
const HISTORY_DAYS = 365;
/** The column that identifies a row, once it's limited to this user. */
const KEY = {
  workouts: "id",
  workout_checkins: "workout_id",
  set_logs: "id",
  bodyweight_logs: "logged_on",
} as const;

type Reply<T> = {
  data: T | null;
  error: { message: string; code?: string } | null;
  status: number;
};

function unwrap<T>({ data, error, status }: Reply<T>): T {
  if (!error) return data as T;
  if (status === 401) throw new SyncError("signed_out");
  // Status 0 means no reply at all. Server errors and rate limits are worth retrying too.
  if (!status || status >= 500 || status === 429 || status === 408) throw new SyncError("offline");
  throw new SyncError("rejected", [error.code, error.message].filter(Boolean).join(": "));
}

export function supabaseRemote(supabase: SupabaseClient, userId: string): Remote {
  const limit = () => AbortSignal.timeout(TIMEOUT_MS);

  async function checkSession() {
    if (!navigator.onLine) throw new SyncError("offline");
    const { data, error } = await supabase.auth.getSession();
    if (data.session) {
      // Never push one person's sets into another account.
      if (data.session.user.id !== userId) throw new SyncError("signed_out");
      return;
    }
    const noReply = error && (!error.status || error.status >= 500);
    throw new SyncError(noReply ? "offline" : "signed_out");
  }

  async function all<T>(
    page: (from: number, to: number) => PromiseLike<Reply<unknown>>,
  ): Promise<T[]> {
    const rows: T[] = [];
    for (let from = 0; ; from += PAGE) {
      const batch = unwrap(await page(from, from + PAGE - 1)) as T[];
      rows.push(...batch);
      if (batch.length < PAGE) return rows;
    }
  }

  return {
    async upsert(table, rows) {
      await checkSession();
      const onConflict = table === "bodyweight_logs" ? "user_id,logged_on" : KEY[table];
      unwrap(
        await supabase
          .from(table)
          .upsert(
            rows.map((row) => ({ ...row, user_id: userId })),
            { onConflict },
          )
          .abortSignal(limit()),
      );
    },

    async remove(table, ids) {
      await checkSession();
      unwrap(
        await supabase.from(table).delete().eq("user_id", userId).in(KEY[table], ids).abortSignal(limit()),
      );
    },

    async updateProfile(patch) {
      await checkSession();
      unwrap(await supabase.from("profiles").update(patch).eq("id", userId).abortSignal(limit()));
    },

    async pull() {
      await checkSession();
      const since = new Date(Date.now() - HISTORY_DAYS * 86_400_000).toISOString();
      const read = <T>(table: string, columns: string) =>
        all<T>((from, to) =>
          supabase.from(table).select(columns).order("id").range(from, to).abortSignal(limit()),
        );

      const [
        exercises,
        splits,
        split_days,
        planned_exercises,
        profile,
        workouts,
        checkins,
        sets,
        bodyweight_logs,
      ] = await Promise.all([
          read<Catalog["exercises"][number]>(
            "exercises",
            "id,slug,name,muscle_group,swap_group,aliases,weight_step_lb",
          ),
          read<Catalog["splits"][number]>("splits", "id,slug,name,description,min_days,max_days"),
          read<Catalog["split_days"][number]>("split_days", "id,split_id,position,name,is_optional"),
          read<Catalog["planned_exercises"][number]>(
            "planned_exercises",
            "id,split_day_id,exercise_id,position,sets,rep_min,rep_max,rest_seconds",
          ),
          supabase
            .from("profiles")
            .select("display_name,active_split_id,split_started_on")
            .eq("id", userId)
            .abortSignal(limit())
            .single()
            .then((reply) => unwrap<Profile>(reply)),
          // Crew members' rows are readable too, so always filter to our own.
          all<Workout>((from, to) =>
            supabase
              .from("workouts")
              .select("id,split_day_id,started_at,finished_at,plan")
              .eq("user_id", userId)
              .gte("started_at", since)
              .order("id")
              .range(from, to)
              .abortSignal(limit()),
          ),
          all<Checkin>((from, to) =>
            supabase
              .from("workout_checkins")
              .select("workout_id,sleep,soreness,session_effort,pain_note")
              .eq("user_id", userId)
              .order("workout_id")
              .range(from, to)
              .abortSignal(limit()),
          ),
          all<SetLog>((from, to) =>
            supabase
              .from("set_logs")
              .select("id,workout_id,exercise_id,set_number,weight_lb,reps,rir,source,note,logged_at")
              .eq("user_id", userId)
              .gte("logged_at", since)
              .order("id")
              .range(from, to)
              .abortSignal(limit()),
          ),
          all<BodyweightLog>((from, to) =>
            supabase
              .from("bodyweight_logs")
              .select("logged_on,weight_lb")
              .eq("user_id", userId)
              .gte("logged_on", since.slice(0, 10))
              .order("logged_on")
              .range(from, to)
              .abortSignal(limit()),
          ),
        ]);

      return {
        catalog: { exercises, splits, split_days, planned_exercises },
        profile,
        workouts,
        workout_checkins: checkins,
        bodyweight_logs,
        // Same date format as sets logged here, so sorting by text stays correct.
        set_logs: sets.map((set) => ({ ...set, logged_at: new Date(set.logged_at).toISOString() })),
      };
    },
  };
}
