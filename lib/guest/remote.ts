import type { LocalDb } from "@/lib/db/local";
import type { Catalog } from "@/lib/db/types";
import { SyncError, type Remote } from "@/lib/sync/engine";

/** Real accounts use a UUID here, so this can't clash with one. */
export const GUEST_ID = "guest";

/** Stands in for Supabase when there's no account. "Sending" a change does nothing: it's already saved here. */
export function guestRemote(db: LocalDb, catalog: Catalog): Remote {
  const nothing = async () => {};
  const noCrew = async () => {
    throw new SyncError("rejected", "The guest version has no crew");
  };
  return {
    upsert: nothing,
    remove: nothing,
    updateProfile: nothing,
    saveProteinTarget: nothing,
    pullCrew: async () => ({ linked: false, members: [] }),
    crewCode: noCrew,
    joinCrew: noCrew,
    leaveCrew: noCrew,
    canUseAi: async () => false,
    pull: async () => ({
      catalog,
      profile: (await db.getMeta("profile")) ?? {
        display_name: "Me",
        active_split_id: null,
        split_started_on: null,
      },
      workouts: [],
      workout_checkins: [],
      set_logs: [],
      bodyweight_logs: [],
      protein_logs: [],
      protein_target: null,
      ai_reviews: [],
    }),
  };
}
