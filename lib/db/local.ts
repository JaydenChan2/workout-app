import Dexie, { type EntityTable, type Table } from "dexie";
import type {
  AiReview,
  BodyweightLog,
  Catalog,
  Checkin,
  Crew,
  Profile,
  ProteinLog,
  SetLog,
  Workout,
} from "./types";

export type SyncedTable =
  | "workouts"
  | "workout_checkins"
  | "set_logs"
  | "bodyweight_logs"
  | "protein_logs"
  | "protein_targets"
  | "ai_reviews"
  | "profiles";

/** A row that still has to reach Supabase. The row itself is read when it's sent. */
export type OutboxEntry = {
  key: string;
  table: SyncedTable;
  rowId: string;
  op: "put" | "delete";
  /** New on every change, so an edit made during a sync isn't marked as sent. */
  version: string;
};

export type RestTimer = { workoutId: string; endsAt: number };
export type SkippedDays = { afterWorkoutId: string | null; splitId: number; dayIds: number[] };

type MetaRow =
  | { key: "catalog"; value: Catalog }
  | { key: "profile"; value: Profile }
  | { key: "proteinTarget"; value: number }
  | { key: "crew"; value: Crew }
  /** Missing until the first check. */
  | { key: "canUseAi"; value: boolean }
  | { key: "rest"; value: RestTimer }
  | { key: "skipped"; value: SkippedDays }
  /** Saved or skipped the first-run questions. */
  | { key: "setupDone"; value: boolean };
export type MetaKey = MetaRow["key"];
export type MetaValue<K extends MetaKey> = Extract<MetaRow, { key: K }>["value"];

export class LocalDb extends Dexie {
  meta!: Table<MetaRow, MetaKey>;
  workouts!: EntityTable<Workout, "id">;
  workout_checkins!: EntityTable<Checkin, "workout_id">;
  set_logs!: EntityTable<SetLog, "id">;
  bodyweight_logs!: EntityTable<BodyweightLog, "logged_on">;
  protein_logs!: EntityTable<ProteinLog, "id">;
  ai_reviews!: EntityTable<AiReview, "week_start">;
  outbox!: EntityTable<OutboxEntry, "key">;

  /** One database per account, so two people on one phone never mix. */
  constructor(readonly userId: string) {
    super(`workout-${userId}`);
    this.version(1).stores({
      meta: "key",
      workouts: "id, finished_at",
      workout_checkins: "workout_id",
      set_logs: "id, workout_id, [exercise_id+logged_at]",
      outbox: "key, table",
    });
    // Milestone 3. Dexie keeps the existing tables and their data.
    this.version(2).stores({ bodyweight_logs: "logged_on" });
    // Milestone 5.
    this.version(3).stores({ protein_logs: "id, logged_on" });
    // Milestone 7.
    this.version(4).stores({ ai_reviews: "week_start" });
  }

  async getMeta<K extends MetaKey>(key: K): Promise<MetaValue<K> | undefined> {
    return (await this.meta.get(key))?.value as MetaValue<K> | undefined;
  }

  async setMeta<K extends MetaKey>(key: K, value: MetaValue<K>): Promise<void> {
    await this.meta.put({ key, value } as MetaRow);
  }

  /** Call inside the same transaction as the change itself. */
  async queue(table: SyncedTable, rowId: string, op: OutboxEntry["op"] = "put"): Promise<void> {
    await this.outbox.put({
      key: `${table}:${rowId}`,
      table,
      rowId,
      op,
      version: crypto.randomUUID(),
    });
  }
}
