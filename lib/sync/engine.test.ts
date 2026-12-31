import "fake-indexeddb/auto";
import { beforeEach, expect, test } from "vitest";
import * as a from "@/lib/db/actions";
import { LocalDb } from "@/lib/db/local";
import type { Catalog, Profile, SetLog, Workout } from "@/lib/db/types";
import { push, SyncError, SyncRunner, type Remote, type Snapshot } from "./engine";

type Row = Record<string, unknown>;
const KEY = { workouts: "id", workout_checkins: "workout_id", set_logs: "id" } as const;

/** Behaves like Supabase: upserts by key, and refuses children without a parent. */
class FakeServer implements Remote {
  tables = {
    workouts: new Map<string, Row>(),
    workout_checkins: new Map<string, Row>(),
    set_logs: new Map<string, Row>(),
  };
  profile: Profile = { display_name: "Me", active_split_id: 1, split_started_on: null };
  calls: string[] = [];
  /** Runs before each call, or after the server saved it but before the reply arrives. */
  before: (call: string) => void | Promise<void> = () => {};
  loseReply = false;

  private async enter(call: string) {
    this.calls.push(call);
    await this.before(call);
  }
  async upsert(table: keyof typeof KEY, rows: object[]) {
    await this.enter(`put ${table}`);
    for (const row of rows as Row[]) {
      if (table !== "workouts" && !this.tables.workouts.has(row.workout_id as string)) {
        throw new SyncError("rejected", "23503");
      }
      if ((row.reps as number) > 200) throw new SyncError("rejected", "23514");
    }
    for (const row of rows as Row[]) this.tables[table].set(row[KEY[table]] as string, { ...row });
    if (this.loseReply) throw new SyncError("offline");
  }
  async remove(table: keyof typeof KEY, ids: string[]) {
    await this.enter(`delete ${table}`);
    for (const id of ids) this.tables[table].delete(id);
  }
  async updateProfile(patch: Partial<Profile>) {
    await this.enter("profile");
    Object.assign(this.profile, patch);
  }
  async pull(): Promise<Snapshot> {
    await this.enter("pull");
    return structuredClone({
      catalog: { exercises: [], splits: [], split_days: [], planned_exercises: [] } as Catalog,
      profile: this.profile,
      workouts: [...this.tables.workouts.values()] as unknown as Workout[],
      workout_checkins: [],
      set_logs: [...this.tables.set_logs.values()] as unknown as SetLog[],
    });
  }
}

let db: LocalDb;
let server: FakeServer;
let n = 0;
const plan = [{ exercise_id: 1, sets: 3, rep_min: 5, rep_max: 8, rest_seconds: 60 }];
const start = async (sleep: number | null = 2) => {
  await a.startWorkout(db, { dayId: 1, plan, sleep, soreness: null, today: "2026-01-01" });
  return (await db.workouts.filter((w) => !w.finished_at).first())!.id;
};
const log = (workoutId: string, reps = 8, exerciseId = 1) =>
  a.logSet(db, { workoutId, exerciseId, weight: 135, reps, restSeconds: 60 });

beforeEach(async () => {
  db = new LocalDb(`user-${n++}`);
  server = new FakeServer();
  await db.setMeta("profile", { ...server.profile });
});

test("sends workouts before sets and clears the queue", async () => {
  const id = await start();
  await log(id);
  await push(db, server);
  expect(server.calls).toEqual(["put workouts", "put workout_checkins", "put set_logs", "profile"]);
  expect(await db.outbox.count()).toBe(0);
  expect(server.profile.split_started_on).toBe("2026-01-01");
});

test("a lost reply is retried without duplicates", async () => {
  const id = await start(null);
  await log(id);
  server.loseReply = true;
  await expect(push(db, server)).rejects.toMatchObject({ kind: "offline" });
  expect(await db.outbox.count()).toBeGreaterThan(0);
  server.loseReply = false;
  await push(db, server);
  await push(db, server);
  expect(server.tables.workouts.size).toBe(1);
  expect(server.tables.set_logs.size).toBe(1);
  expect(await db.outbox.count()).toBe(0);
});

test("an edit made during a sync is still sent", async () => {
  const id = await start(null);
  const setId = await log(id);
  server.before = async (call) => {
    if (call !== "put set_logs") return;
    server.before = () => {};
    // The old row was already read. This edit must not be marked as sent.
    await a.updateSet(db, setId, { rir: 1 });
  };
  await push(db, server);
  expect(await db.outbox.count()).toBe(1);
  await push(db, server);
  expect(server.tables.set_logs.get(setId)).toMatchObject({ rir: 1 });
});

test("deletes sync and later sets are renumbered", async () => {
  const id = await start(null);
  const first = await log(id);
  const second = await log(id, 7);
  await push(db, server);
  await a.deleteSet(db, first);
  await push(db, server);
  expect([...server.tables.set_logs.keys()]).toEqual([second]);
  expect(server.tables.set_logs.get(second)).toMatchObject({ set_number: 1 });
});

test("a set logged and deleted offline never appears on the server", async () => {
  const id = await start(null);
  await a.deleteSet(db, await log(id));
  await push(db, server);
  expect(server.tables.set_logs.size).toBe(0);
  expect(await db.outbox.count()).toBe(0);
});

test("one rejected row doesn't block the others", async () => {
  const id = await start(null);
  const good = await log(id);
  const bad = await log(id, 999);
  await expect(push(db, server)).rejects.toMatchObject({ kind: "rejected" });
  expect([...server.tables.set_logs.keys()]).toEqual([good]);
  expect((await db.outbox.toArray()).map((e) => e.rowId)).toEqual([bad]);
});

test("pulling never overwrites unsynced changes or revives a deleted set", async () => {
  const id = await start(null);
  const edited = await log(id);
  const removed = await log(id);
  await push(db, server);
  const runner = new SyncRunner(db, server);
  // Changes land after the push but before the pulled data is saved.
  server.before = async (call) => {
    if (call !== "pull") return;
    await a.updateSet(db, edited, { reps: 5 });
    await a.deleteSet(db, removed);
  };
  await runner.run();
  expect((await db.set_logs.get(edited))?.reps).toBe(5);
  expect(await db.set_logs.get(removed)).toBeUndefined();
  await runner.run();
  expect(server.tables.set_logs.size).toBe(1);
  expect(server.tables.set_logs.get(edited)).toMatchObject({ reps: 5 });
});

test("runner reports offline, keeps data, then recovers", async () => {
  await log(await start(null));
  server.before = () => {
    throw new SyncError("offline");
  };
  const runner = new SyncRunner(db, server);
  await runner.run();
  expect(runner.status).toBe("offline");
  expect(await db.set_logs.count()).toBe(1);
  server.before = () => {};
  await Promise.all([runner.run(), runner.run()]);
  expect(runner.status).toBe("idle");
  expect(server.tables.set_logs.size).toBe(1);
  expect(server.calls.filter((c) => c === "pull")).toHaveLength(1);
});

test("a double tap starts one workout, and only an empty one can be discarded", async () => {
  const input = { dayId: 1, plan, sleep: null, soreness: null, today: "2026-01-01" };
  await Promise.all([a.startWorkout(db, input), a.startWorkout(db, input)]);
  expect(await db.workouts.count()).toBe(1);
  const id = (await db.workouts.toCollection().first())!.id;
  const setId = await log(id);
  await a.discardEmptyWorkout(db, id);
  expect(await db.workouts.count()).toBe(1);
  await a.deleteSet(db, setId);
  await a.discardEmptyWorkout(db, id);
  await push(db, server);
  expect(server.tables.workouts.size).toBe(0);
  expect(await db.outbox.count()).toBe(0);
});

test("last session follows the exercise, not the split, and finish saves check-ins", async () => {
  const first = await start(null);
  await log(first, 8);
  await log(first, 7);
  await a.finishWorkout(db, first, { effort: 7, painNote: "  " });
  expect(await db.workout_checkins.get(first)).toMatchObject({ session_effort: 7, pain_note: null });
  await a.chooseSplit(db, 4, "2026-02-01");
  const second = await start(null);
  await log(second, 6);
  const last = await a.lastSessions(db, (await db.workouts.get(second))!);
  expect(last.get(1)?.map((s) => s.reps)).toEqual([8, 7]);
});
