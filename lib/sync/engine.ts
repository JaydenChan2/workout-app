import type { LocalDb, OutboxEntry, SyncedTable } from "@/lib/db/local";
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
} from "@/lib/db/types";

export type SyncFailure = "offline" | "signed_out" | "rejected";

export class SyncError extends Error {
  constructor(
    readonly kind: SyncFailure,
    message: string = kind,
  ) {
    super(message);
    this.name = "SyncError";
  }
}

export type Snapshot = {
  catalog: Catalog;
  profile: Profile;
  workouts: Workout[];
  workout_checkins: Checkin[];
  set_logs: SetLog[];
  bodyweight_logs: BodyweightLog[];
  protein_logs: ProteinLog[];
  protein_target: number | null;
  ai_reviews: AiReview[];
};

type RowTable = Exclude<SyncedTable, "profiles" | "protein_targets">;

/** The Supabase side of sync. Methods throw SyncError. */
export interface Remote {
  upsert(table: RowTable, rows: object[]): Promise<void>;
  remove(table: RowTable, ids: string[]): Promise<void>;
  updateProfile(patch: Profile): Promise<void>;
  saveProteinTarget(grams: number): Promise<void>;
  pull(): Promise<Snapshot>;
  pullCrew(): Promise<Omit<Crew, "loadedAt">>;
  /** The code to send a friend. Makes a crew first if there isn't one. */
  crewCode(): Promise<string>;
  joinCrew(code: string): Promise<JoinResult>;
  leaveCrew(): Promise<void>;
  canUseAi(): Promise<boolean>;
}

export type JoinResult = "joined" | "not_found" | "same_crew" | "in_a_crew";
/** What a crew request came back with, or why it didn't. */
export type Attempt<T> = { ok: true; value: T } | { ok: false; problem: SyncFailure };

// Parents before children: a set can't be saved before its workout exists.
const PUT_ORDER: RowTable[] = [
  "workouts",
  "workout_checkins",
  "set_logs",
  "bodyweight_logs",
  "protein_logs",
  "ai_reviews",
];
const DELETE_ORDER: RowTable[] = ["set_logs", "workout_checkins", "workouts", "protein_logs"];
const BATCH = 100;

export async function push(db: LocalDb, remote: Remote): Promise<void> {
  let rejected: SyncError | null = null;

  /** Sends together. If the server rejects a batch, retries one by one so one bad row can't block the rest. */
  async function send(entries: OutboxEntry[], action: (batch: OutboxEntry[]) => Promise<void>) {
    for (let i = 0; i < entries.length; i += BATCH) {
      const batch = entries.slice(i, i + BATCH);
      try {
        await action(batch);
        await markSent(db, batch);
      } catch (error) {
        if (!(error instanceof SyncError) || error.kind !== "rejected") throw error;
        if (batch.length === 1) {
          rejected = error;
          continue;
        }
        for (const entry of batch) await send([entry], action);
      }
    }
  }

  const queued = await db.outbox.toArray();
  const pick = (table: SyncedTable, op: OutboxEntry["op"]) =>
    queued.filter((entry) => entry.table === table && entry.op === op);

  for (const table of PUT_ORDER) {
    await send(pick(table, "put"), async (batch) => {
      const rows = await db.table(table).bulkGet(batch.map((entry) => entry.rowId));
      const present = rows.filter((row) => row !== undefined);
      if (present.length) await remote.upsert(table, present);
    });
  }
  for (const table of DELETE_ORDER) {
    await send(pick(table, "delete"), (batch) =>
      remote.remove(
        table,
        batch.map((entry) => entry.rowId),
      ),
    );
  }
  await send(pick("profiles", "put"), async () => {
    const profile = await db.getMeta("profile");
    if (!profile) return;
    const { display_name, active_split_id, split_started_on } = profile;
    await remote.updateProfile({ display_name, active_split_id, split_started_on });
  });
  await send(pick("protein_targets", "put"), async () => {
    const target = await db.getMeta("proteinTarget");
    if (target !== undefined) await remote.saveProteinTarget(target);
  });

  if (rejected) throw rejected;
}

/** Clears entries unless the row changed again while it was being sent. */
async function markSent(db: LocalDb, sent: OutboxEntry[]) {
  await db.transaction("rw", db.outbox, async () => {
    const current = await db.outbox.bulkGet(sent.map((entry) => entry.key));
    const done = sent.filter((entry, i) => current[i]?.version === entry.version);
    await db.outbox.bulkDelete(done.map((entry) => entry.key));
  });
}

/** Copies server data to the phone. Anything still waiting to sync here wins. */
export async function pull(db: LocalDb, remote: Remote): Promise<void> {
  const snapshot = await remote.pull();
  await db.transaction(
    "rw",
    [
      db.meta,
      db.workouts,
      db.workout_checkins,
      db.set_logs,
      db.bodyweight_logs,
      db.protein_logs,
      db.ai_reviews,
      db.outbox,
    ],
    async () => {
      const waiting = new Set(await db.outbox.toCollection().primaryKeys());
      await db.setMeta("catalog", snapshot.catalog);
      if (!waiting.has("profiles:me")) await db.setMeta("profile", snapshot.profile);
      await db.workouts.bulkPut(snapshot.workouts.filter((w) => !waiting.has(`workouts:${w.id}`)));
      await db.workout_checkins.bulkPut(
        snapshot.workout_checkins.filter(
          (c) =>
            !waiting.has(`workout_checkins:${c.workout_id}`) &&
            !waiting.has(`workouts:${c.workout_id}`),
        ),
      );
      await db.set_logs.bulkPut(snapshot.set_logs.filter((s) => !waiting.has(`set_logs:${s.id}`)));
      await db.bodyweight_logs.bulkPut(
        snapshot.bodyweight_logs.filter((b) => !waiting.has(`bodyweight_logs:${b.logged_on}`)),
      );
      await db.protein_logs.bulkPut(
        snapshot.protein_logs.filter((p) => !waiting.has(`protein_logs:${p.id}`)),
      );
      await db.ai_reviews.bulkPut(
        snapshot.ai_reviews.filter((r) => !waiting.has(`ai_reviews:${r.week_start}`)),
      );
      if (snapshot.protein_target !== null && !waiting.has("protein_targets:me")) {
        await db.setMeta("proteinTarget", snapshot.protein_target);
      }
    },
  );
}

export type SyncStatus = "idle" | "syncing" | SyncFailure;

/** Runs one sync at a time. A request made during a sync triggers one more afterwards. */
export class SyncRunner {
  status: SyncStatus = "idle";
  message: string | null = null;
  private running: Promise<void> | null = null;
  private again = false;
  private pulled = false;
  private listeners = new Set<() => void>();

  constructor(
    private readonly db: LocalDb,
    private readonly remote: Remote,
  ) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  getStatus = () => this.status;

  run = (): Promise<void> => {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.loop().finally(() => {
      this.running = null;
    });
    return this.running;
  };

  /** Kept apart from sync, so a crew problem never looks like unsaved sets. */
  refreshCrew = async (): Promise<SyncFailure | null> => {
    try {
      const crew = await this.remote.pullCrew();
      await this.db.setMeta("crew", { ...crew, loadedAt: Date.now() });
      return null;
    } catch (error) {
      return error instanceof SyncError ? error.kind : "rejected";
    }
  };

  // These need signal, so they aren't queued like everything else.
  crewCode = () => this.attempt(() => this.remote.crewCode());
  joinCrew = (code: string) =>
    this.attempt(async () => {
      const result = await this.remote.joinCrew(code);
      if (result === "joined") await this.refreshAi();
      return result;
    });
  leaveCrew = () =>
    this.attempt(async () => {
      await this.remote.leaveCrew();
      // Their lifts shouldn't stay on this phone.
      await this.db.meta.delete("crew");
      await this.refreshAi();
    });

  /** Only decides which buttons show, since the server checks too. So a failure keeps the last answer. */
  private async refreshAi() {
    const allowed = await this.remote.canUseAi().catch(() => null);
    if (allowed !== null) await this.db.setMeta("canUseAi", allowed);
  }

  private async attempt<T>(action: () => Promise<T>): Promise<Attempt<T>> {
    try {
      return { ok: true, value: await action() };
    } catch (error) {
      return { ok: false, problem: error instanceof SyncError ? error.kind : "rejected" };
    }
  }

  private async loop() {
    this.set("syncing");
    try {
      do {
        this.again = false;
        let rejected: unknown = null;
        await push(this.db, this.remote).catch((error) => {
          if (!(error instanceof SyncError) || error.kind !== "rejected") throw error;
          rejected = error;
        });
        // Once per app open. Still happens when a row was rejected, so the plan can load.
        if (!this.pulled) {
          await pull(this.db, this.remote);
          this.pulled = true;
          await this.refreshAi();
        }
        if (rejected) throw rejected;
      } while (this.again);
      this.set("idle");
    } catch (error) {
      if (error instanceof SyncError) this.set(error.kind, error.message);
      else this.set("rejected", error instanceof Error ? error.message : "Unknown error");
    }
  }

  private set(status: SyncStatus, message: string | null = null) {
    this.status = status;
    this.message = message;
    for (const listener of this.listeners) listener();
  }
}
