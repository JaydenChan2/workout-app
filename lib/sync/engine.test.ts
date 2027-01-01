import "fake-indexeddb/auto";
import Dexie from "dexie";
import { beforeEach, expect, test, describe } from "vitest";
import * as a from "@/lib/db/actions";
import { LocalDb } from "@/lib/db/local";
import type { AiReview, BodyweightLog, Catalog, Profile, ProteinLog, SetLog, Workout } from "@/lib/db/types";
import { pull, push, SyncError, SyncRunner, type Remote, type Snapshot } from "./engine";

type Row = Record<string, unknown>;
const KEY = { workouts: "id", workout_checkins: "workout_id", set_logs: "id", bodyweight_logs: "logged_on", protein_logs: "id", ai_reviews: "week_start" } as const;

/** Behaves like Supabase: upserts by key, and refuses children without a parent. */
class FakeServer implements Remote {
  tables = {
    workouts: new Map<string, Row>(),
    workout_checkins: new Map<string, Row>(),
    set_logs: new Map<string, Row>(),
    bodyweight_logs: new Map<string, Row>(),
    protein_logs: new Map<string, Row>(),
    ai_reviews: new Map<string, Row>(),
  };
  target: number | null = null;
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
      if ("workout_id" in row && !this.tables.workouts.has(row.workout_id as string)) {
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
  async saveProteinTarget(grams: number) {
    await this.enter("target");
    this.target = grams;
  }
  async pullCrew() {
    await this.enter("crew");
    return { linked: true, members: [] };
  }
  async crewCode() {
    await this.enter("code");
    return "ABCD2345";
  }
  async joinCrew(code: string) {
    await this.enter("join");
    return code === "ABCD2345" ? ("joined" as const) : ("not_found" as const);
  }
  async leaveCrew() {
    await this.enter("leave");
  }
  ai = false;
  async canUseAi() {
    await this.enter("ai");
    return this.ai;
  }
  async pull(): Promise<Snapshot> {
    await this.enter("pull");
    return structuredClone({
      catalog: { exercises: [], splits: [], split_days: [], planned_exercises: [] } as Catalog,
      profile: this.profile,
      workouts: [...this.tables.workouts.values()] as unknown as Workout[],
      workout_checkins: [],
      set_logs: [...this.tables.set_logs.values()] as unknown as SetLog[],
      bodyweight_logs: [...this.tables.bodyweight_logs.values()] as unknown as BodyweightLog[],
      protein_logs: [...this.tables.protein_logs.values()] as unknown as ProteinLog[],
      protein_target: this.target,
      ai_reviews: [...this.tables.ai_reviews.values()] as unknown as AiReview[],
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
  const recent = await a.recentSessions(db, (await db.workouts.get(second))!);
  expect(recent.get(1)?.map((s) => [s.planned, s.sets.map((x) => x.reps)])).toEqual([[3, [8, 7]]]);
});

test("recent sessions are the last two, newest first, each with that day's plan", async () => {
  for (const [sets, reps] of [[3, 5], [2, 6], [3, 7]]) {
    await a.startWorkout(db, {
      dayId: 1, plan: [{ ...plan[0], sets }], sleep: null, soreness: null, today: "2026-01-01",
    });
    const id = (await db.workouts.filter((w) => !w.finished_at).first())!.id;
    await log(id, reps);
    await a.finishWorkout(db, id, { effort: null, painNote: "" });
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
  const now = (await db.workouts.get(await start(null)))!;
  const recent = (await a.recentSessions(db, now)).get(1);
  expect(recent?.map((s) => [s.planned, s.sets[0].reps])).toEqual([[3, 7], [2, 6]]);
});

test("weighing in twice in a day keeps one entry, and it syncs both ways", async () => {
  await a.logBodyweight(db, "2026-01-01", 180);
  await a.logBodyweight(db, "2026-01-01", 179.5);
  await push(db, server);
  expect([...server.tables.bodyweight_logs.values()]).toEqual([
    { logged_on: "2026-01-01", weight_lb: 179.5 },
  ]);
  server.tables.bodyweight_logs.set("2026-01-02", { logged_on: "2026-01-02", weight_lb: 181 });
  await new SyncRunner(db, server).run();
  expect(await db.bodyweight_logs.count()).toBe(2);
});

test("sets saved by the Milestone 2 app survive the storage upgrade", async () => {
  const old = new Dexie("workout-upgrade");
  old.version(1).stores({
    meta: "key",
    workouts: "id, finished_at",
    workout_checkins: "workout_id",
    set_logs: "id, workout_id, [exercise_id+logged_at]",
    outbox: "key, table",
  });
  await old.table("set_logs").add({ id: "s", workout_id: "w", exercise_id: 1, logged_at: "x" });
  await old.table("outbox").add({ key: "set_logs:s", table: "set_logs", rowId: "s" });
  old.close();
  const upgraded = new LocalDb("upgrade");
  expect(await upgraded.set_logs.count()).toBe(1);
  expect(await upgraded.outbox.count()).toBe(1);
  expect(await upgraded.bodyweight_logs.count()).toBe(0);
});

test("typed sets save together, in order, and add an exercise that wasn't planned", async () => {
  const id = await start(null);
  await log(id);
  const last = await a.logConfirmed(
    db,
    id,
    [
      { exerciseId: 1, sets: [{ weight: 135, reps: 8, rir: null }, { weight: 135, reps: 6, rir: 1 }], note: "rough" },
      { exerciseId: 9, sets: [{ weight: 50, reps: 10, rir: null }], note: null },
    ],
    "text",
  );
  const sets = await db.set_logs.toArray();
  sets.sort((x, y) => x.exercise_id - y.exercise_id || x.set_number - y.set_number);
  expect(sets.map((s) => [s.exercise_id, s.set_number, s.reps, s.source, s.note])).toEqual([
    [1, 1, 8, "manual", null], [1, 2, 8, "text", null], [1, 3, 6, "text", "rough"], [9, 1, 10, "text", null],
  ]);
  expect(last?.exerciseId).toBe(9);
  expect((await db.workouts.get(id))?.plan?.map((p) => [p.exercise_id, p.sets])).toEqual([[1, 3], [9, 3]]);
  await push(db, server);
  expect(server.tables.set_logs.size).toBe(4);
  const second = { ...(await db.workouts.get(id))!, id: "other" };
  expect(await a.lastWorkingWeight(db, 1, second.id)).toBe(135);
  expect(await a.lastWorkingWeight(db, 1, id)).toBeNull();
});

test("food saves offline, syncs once, and unsynced changes win over the server", async () => {
  await a.logProtein(db, "2026-01-02", { meal: "Eggs", protein_g: 24 });
  await a.logProtein(db, "2026-01-02", { meal: null, protein_g: 30 });
  await a.setProteinTarget(db, 150);
  const logs = await db.protein_logs.toArray();
  const eggs = logs.find((log) => log.meal === "Eggs")!;
  const plain = logs.find((log) => log.meal === null)!;
  server.loseReply = true;
  await expect(push(db, server)).rejects.toMatchObject({ kind: "offline" });
  server.loseReply = false;
  await push(db, server);
  expect(server.tables.protein_logs.size).toBe(2);
  expect(server.target).toBe(150);
  await a.updateProtein(db, eggs.id, { meal: "Eggs", protein_g: 18 });
  await a.deleteProtein(db, plain.id);
  await a.setProteinTarget(db, 9999);
  await pull(db, server);
  expect(await db.protein_logs.toArray()).toEqual([{ ...eggs, protein_g: 18 }]);
  expect(await db.getMeta("proteinTarget")).toBe(400);
  await push(db, server);
  expect([...server.tables.protein_logs.values()]).toEqual([{ ...eggs, protein_g: 18 }]);
  expect(await db.outbox.count()).toBe(0);
});

test("a name change syncs without touching the split", async () => {
  await a.setDisplayName(db, "  Sam ");
  await a.setDisplayName(db, "   ");
  await push(db, server);
  expect(server.profile).toEqual({ display_name: "Sam", active_split_id: 1, split_started_on: null });
});

test("the crew copy survives a failed refresh", async () => {
  const runner = new SyncRunner(db, server);
  expect(await runner.refreshCrew()).toBeNull();
  server.before = () => {
    throw new SyncError("offline");
  };
  expect(await runner.refreshCrew()).toBe("offline");
  expect((await db.getMeta("crew"))?.linked).toBe(true);
  expect(runner.status).toBe("idle");
});

test("a weekly review is saved once per week and syncs both ways", async () => {
  const review = { summary: "Good week." } as AiReview["review"];
  await a.saveReview(db, "2026-01-05", review);
  await a.saveReview(db, "2026-01-05", review);
  await push(db, server);
  expect([...server.tables.ai_reviews.values()]).toEqual([{ week_start: "2026-01-05", review }]);
  const other = new LocalDb(`other-${n++}`);
  await pull(other, server);
  expect(await other.ai_reviews.count()).toBe(1);
});

describe("finished workouts", () => {
  const finish = (id: string) => a.finishWorkout(db, id, { effort: 7, painNote: "" });

  test("a workout saved partway can be reopened, but not over another one", async () => {
    const id = await start(null);
    await log(id);
    await finish(id);
    await push(db, server);
    const other = await start(null);
    await a.reopenWorkout(db, id);
    expect((await db.workouts.get(id))?.finished_at).not.toBeNull();
    await a.discardEmptyWorkout(db, other);
    await a.reopenWorkout(db, id);
    await push(db, server);
    expect(server.tables.workouts.get(id)).toMatchObject({ finished_at: null });
  });

  test("deleting the last set deletes the workout, here and on the server", async () => {
    const id = await start(3);
    const [first, second] = [await log(id), await log(id)];
    await finish(id);
    await push(db, server);
    await a.deleteSet(db, first);
    expect(await db.workouts.count()).toBe(1);
    await a.deleteSet(db, second);
    await push(db, server);
    expect(await db.workouts.count()).toBe(0);
    expect(await db.workout_checkins.count()).toBe(0);
    expect(server.tables.workouts.size).toBe(0);
  });

  test("an open workout stays when its only set is deleted", async () => {
    const id = await start(null);
    await a.deleteSet(db, await log(id));
    expect(await db.workouts.count()).toBe(1);
  });
});

test("the first-run answers are saved and sent, and blanks are left alone", async () => {
  await a.saveSetup(db, { name: " Alex ", bodyweight: null, proteinTarget: 150, today: "2026-01-01" });
  await push(db, server);
  expect(server.profile.display_name).toBe("Alex");
  expect(server.target).toBe(150);
  expect(await db.bodyweight_logs.count()).toBe(0);
  expect(await db.getMeta("setupDone")).toBe(true);
});

test("crew requests report problems instead of throwing, and leaving clears their lifts", async () => {
  const runner = new SyncRunner(db, server);
  await runner.refreshCrew();
  expect(await runner.joinCrew("nope")).toEqual({ ok: true, value: "not_found" });
  server.before = () => {
    throw new SyncError("offline");
  };
  expect(await runner.crewCode()).toEqual({ ok: false, problem: "offline" });
  expect(await runner.leaveCrew()).toEqual({ ok: false, problem: "offline" });
  expect(await db.getMeta("crew")).toBeDefined();
  server.before = () => {};
  expect(await runner.leaveCrew()).toMatchObject({ ok: true });
  expect(await db.getMeta("crew")).toBeUndefined();
});

test("joining or leaving a crew rechecks AI access, and a failed check keeps the last answer", async () => {
  const runner = new SyncRunner(db, server);
  await runner.run();
  expect(await db.getMeta("canUseAi")).toBe(false);
  server.ai = true;
  await runner.joinCrew("nope");
  expect(await db.getMeta("canUseAi")).toBe(false);
  await runner.joinCrew("ABCD2345");
  expect(await db.getMeta("canUseAi")).toBe(true);

  server.ai = false;
  server.before = (call) => {
    if (call === "ai") throw new SyncError("rejected", "missing function");
  };
  const next = new SyncRunner(db, server);
  await next.run();
  expect(next.status).toBe("idle");
  expect(await db.getMeta("canUseAi")).toBe(true);
  server.before = () => {};
  await next.leaveCrew();
  expect(await db.getMeta("canUseAi")).toBe(false);
});
