import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AiReview,
  BodyweightLog,
  Catalog,
  Checkin,
  CrewMember,
  Profile,
  ProteinLog,
  SetLog,
  Workout,
} from "@/lib/db/types";
import { SyncError, type JoinResult, type Remote } from "./engine";

const TIMEOUT_MS = 15_000;
const PAGE = 1000;
/** 52 full weeks plus the current one, for the shared streak. */
const HISTORY_DAYS = 372;
const WORKOUT_COLUMNS = "id,split_day_id,started_at,finished_at,plan";
const SET_COLUMNS =
  "id,workout_id,exercise_id,set_number,weight_lb,reps,rir,source,note,logged_at";
/** The column that identifies a row, once it's limited to this user. */
const KEY = {
  workouts: "id",
  workout_checkins: "workout_id",
  set_logs: "id",
  bodyweight_logs: "logged_on",
  protein_logs: "id",
  ai_reviews: "week_start",
} as const;
/** Tables keyed by person and date instead of an id made on the phone. */
const PER_PERSON = new Set<keyof typeof KEY>(["bodyweight_logs", "ai_reviews"]);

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

  const historyStart = () => new Date(Date.now() - HISTORY_DAYS * 86_400_000).toISOString();

  // Crew members' rows are readable too, so every read names whose rows it wants.
  const workoutsOf = (id: string, since: string) =>
    all<Workout>((from, to) =>
      supabase
        .from("workouts")
        .select(WORKOUT_COLUMNS)
        .eq("user_id", id)
        .gte("started_at", since)
        .order("id")
        .range(from, to)
        .abortSignal(limit()),
    );
  const setsOf = async (id: string, since: string) => {
    const sets = await all<SetLog>((from, to) =>
      supabase
        .from("set_logs")
        .select(SET_COLUMNS)
        .eq("user_id", id)
        .gte("logged_at", since)
        .order("id")
        .range(from, to)
        .abortSignal(limit()),
    );
    // Same date format as sets logged here, so sorting by text stays correct.
    return sets.map((set) => ({ ...set, logged_at: new Date(set.logged_at).toISOString() }));
  };

  return {
    async upsert(table, rows) {
      await checkSession();
      const onConflict = PER_PERSON.has(table) ? `user_id,${KEY[table]}` : KEY[table];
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

    async saveProteinTarget(grams) {
      await checkSession();
      unwrap(
        await supabase
          .from("protein_targets")
          .upsert({ user_id: userId, target_g: grams }, { onConflict: "user_id" })
          .abortSignal(limit()),
      );
    },

    async pullCrew() {
      await checkSession();
      type Row = Omit<CrewMember, "workouts" | "sets"> & { crew_id: string | null };
      // Row level security returns our own profile and our crew's, nobody else's.
      const profiles = unwrap<Row[]>(
        await supabase
          .from("profiles")
          .select("id,display_name,active_split_id,crew_id")
          .order("id")
          .abortSignal(limit()),
      );
      const linked = Boolean(profiles.find((p) => p.id === userId)?.crew_id);
      const since = historyStart();
      const members = await Promise.all(
        profiles
          .filter((p) => p.id !== userId)
          .map(async ({ id, display_name, active_split_id }) => {
            const [workouts, sets] = await Promise.all([workoutsOf(id, since), setsOf(id, since)]);
            return { id, display_name, active_split_id, workouts, sets };
          }),
      );
      return { linked, members };
    },

    async crewCode() {
      await checkSession();
      return unwrap<string>(await supabase.rpc("crew_code").abortSignal(limit()));
    },

    async joinCrew(code) {
      await checkSession();
      return unwrap<JoinResult>(await supabase.rpc("join_crew", { code }).abortSignal(limit()));
    },

    async leaveCrew() {
      await checkSession();
      unwrap(await supabase.rpc("leave_crew").abortSignal(limit()));
    },

    async canUseAi() {
      await checkSession();
      return unwrap<boolean>(await supabase.rpc("can_use_ai").abortSignal(limit()));
    },

    async pull() {
      await checkSession();
      const since = historyStart();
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
        set_logs,
        bodyweight_logs,
        protein_logs,
        protein_target,
        ai_reviews,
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
          workoutsOf(userId, since),
          all<Checkin>((from, to) =>
            supabase
              .from("workout_checkins")
              .select("workout_id,sleep,soreness,session_effort,pain_note")
              .eq("user_id", userId)
              .order("workout_id")
              .range(from, to)
              .abortSignal(limit()),
          ),
          setsOf(userId, since),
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
          all<ProteinLog>((from, to) =>
            supabase
              .from("protein_logs")
              .select("id,logged_on,meal,protein_g")
              .eq("user_id", userId)
              .gte("logged_on", since.slice(0, 10))
              .order("id")
              .range(from, to)
              .abortSignal(limit()),
          ),
          supabase
            .from("protein_targets")
            .select("target_g")
            .eq("user_id", userId)
            .abortSignal(limit())
            .then((reply) => unwrap<{ target_g: number }[]>(reply)[0]?.target_g ?? null),
          all<AiReview>((from, to) =>
            supabase
              .from("ai_reviews")
              .select("week_start,review")
              .eq("user_id", userId)
              .gte("week_start", since.slice(0, 10))
              .order("week_start")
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
        protein_logs,
        protein_target,
        ai_reviews,
        set_logs,
      };
    },
  };
}
