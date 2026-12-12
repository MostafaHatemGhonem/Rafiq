import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, describe, expect, it } from "vitest";
import {
  ContentMetadataRepository,
  CURRENT_OFFLINE_SCHEMA_VERSION,
  GUEST_USER_ID,
  getOfflineDb,
  HabitCheckRepository,
  inspectUserUnsyncedOperations,
  isIndexedDbAvailable,
  OfflineRepositoryError,
  purgeUserScopedLocalData,
  RafiqOfflineDatabase,
  resetOfflineDbSingletonForTests,
  SyncMetadataRepository,
  UserDataRepository,
} from "../index";

let activeDbs: Dexie[] = [];

function createIsolatedTestDb(nameSuffix?: string): RafiqOfflineDatabase {
  const name = `RafiqTestDB_${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${nameSuffix ?? ""}`;
  const db = new RafiqOfflineDatabase(name);
  activeDbs.push(db);
  return db;
}

afterEach(async () => {
  for (const db of activeDbs) {
    db.close();
    await Dexie.delete(db.name);
  }
  activeDbs = [];
  await resetOfflineDbSingletonForTests();
});

describe("Offline Data Layer — Phase 1 (Database, Migrations, User Scope) & Phase 2 (Repositories)", () => {
  it("migrates a v1 IndexedDB store to the current schema without losing user data", async () => {
    const dbName = `MigrationTest_${Date.now()}`;
    const legacyV1 = new Dexie(dbName);
    legacyV1.version(1).stores({
      userData: "id, userId, [userId+key], syncState, updatedAt",
      syncQueue:
        "id, userId, status, [userId+status], idempotencyKey, [userId+entity+entityId], nextRetryAt, createdAt",
      syncMetadata: "key, userId, [userId+scope]",
      appCacheMetadata: "contentId, status, version",
    });
    await legacyV1.open();
    await legacyV1.table("userData").put({
      id: "user-1:quran-progress",
      userId: "user-1",
      key: "quran-progress",
      value: { surah: 18, ayah: 10 },
      updatedAt: 1700000000000,
      localVersion: 1,
    });
    legacyV1.close();

    // Open with the current RafiqOfflineDatabase schema
    const upgraded = new RafiqOfflineDatabase(dbName);
    activeDbs.push(upgraded);
    await upgraded.open();

    expect(upgraded.verno).toBe(CURRENT_OFFLINE_SCHEMA_VERSION);
    expect(upgraded.tables.map((table) => table.name)).toEqual(
      expect.arrayContaining(["quranSurahs", "quranPages"])
    );
    const repo = new UserDataRepository("user-1", upgraded);
    const migrated = await repo.getRecord<{ surah: number; ayah: number }>("quran-progress");
    expect(migrated).toBeDefined();
    expect(migrated?.value).toEqual({ surah: 18, ayah: 10 });
    expect(migrated?.serverRevision).toBeNull();
    expect(migrated?.syncState).toBe("synced");
  });

  it("enforces strict multi-account isolation on the same device", async () => {
    const db = createIsolatedTestDb("isolation");
    const ahmedData = new UserDataRepository("user-ahmed", db);
    const omarData = new UserDataRepository("user-omar", db);

    await ahmedData.setValue("reading-pos", { page: 42 });
    await omarData.setValue("reading-pos", { page: 105 });

    expect(await ahmedData.getValue("reading-pos")).toEqual({ page: 42 });
    expect(await omarData.getValue("reading-pos")).toEqual({ page: 105 });
    expect(await ahmedData.getAll()).toHaveLength(1);

    // Cross-user direct ID lookup returns undefined
    expect(await ahmedData.getById("user-omar:reading-pos")).toBeUndefined();

    // Cross-user save attempt throws CROSS_USER_ACCESS_DENIED
    await expect(
      ahmedData.save({
        id: "user-omar:reading-pos",
        userId: "user-omar",
        key: "reading-pos",
        value: { page: 999 },
        updatedAt: Date.now(),
        localVersion: 2,
        serverRevision: null,
        syncState: "pending",
      })
    ).rejects.toMatchObject({
      code: "CROSS_USER_ACCESS_DENIED",
    });
  });

  it("persists Guest records locally without enqueuing SyncQueue operations", async () => {
    const db = createIsolatedTestDb("guest");
    const guestHabits = new HabitCheckRepository(null, db);
    expect(guestHabits.isGuest).toBe(true);
    expect(guestHabits.userId).toBe(GUEST_USER_ID);

    const saved = await guestHabits.recordHabitCheck({
      goalKey: "morning_adhkar",
      date: "2026-12-12",
      completed: true,
    });

    expect(saved.syncState).toBe("local_only");
    expect(await guestHabits.getForDate("2026-12-12")).toHaveLength(1);
    expect(await db.syncQueue.count()).toBe(0);
  });

  it("atomically writes local state + Transactional Outbox item and coalesces rapid offline toggles", async () => {
    const db = createIsolatedTestDb("outbox");
    const habits = new HabitCheckRepository("user-ahmed", db);

    await habits.recordHabitCheck({
      goalKey: "witr_prayer",
      date: "2026-12-12",
      completed: true,
      achievedValue: 1,
    });

    let queue = await db.syncQueue.where("userId").equals("user-ahmed").toArray();
    expect(queue).toHaveLength(1);
    expect(queue[0].status).toBe("pending");
    expect(queue[0].conflictStrategy).toBe("idempotent_upsert");
    expect(queue[0].payload.completed).toBe(true);

    // User toggles the same habit off while still offline -> coalesces into the SAME pending queue row
    await habits.recordHabitCheck({
      goalKey: "witr_prayer",
      date: "2026-12-12",
      completed: false,
    });

    queue = await db.syncQueue.where("userId").equals("user-ahmed").toArray();
    expect(queue).toHaveLength(1);
    expect(queue[0].payload.completed).toBe(false);
    expect(queue[0].payload.achievedValue).toBe(0);

    const local = await habits.getByGoalAndDate("witr_prayer", "2026-12-12");
    expect(local?.completed).toBe(false);
  });

  it("guards against stale server revisions (Server Revision LWW) and monotonic sync cursors", async () => {
    const db = createIsolatedTestDb("revisions");
    const userData = new UserDataRepository("user-ahmed", db);
    const syncMeta = new SyncMetadataRepository("user-ahmed", db);

    await userData.applyServerRecord({
      key: "quran-position",
      value: { surah: 2, ayah: 35 },
      serverRevision: 10,
    });

    // Older revision (e.g. stale response from mobile rev 7) MUST NOT overwrite rev 10
    const afterStale = await userData.applyServerRecord({
      key: "quran-position",
      value: { surah: 2, ayah: 20 },
      serverRevision: 7,
    });
    expect(afterStale.value).toEqual({ surah: 2, ayah: 35 });
    expect(afterStale.serverRevision).toBe(10);

    // Newer revision 11 wins
    const afterNewer = await userData.applyServerRecord({
      key: "quran-position",
      value: { surah: 2, ayah: 50 },
      serverRevision: 11,
    });
    expect(afterNewer.value).toEqual({ surah: 2, ayah: 50 });
    expect(afterNewer.serverRevision).toBe(11);

    // SyncMetadata cursor never regresses its lastServerRevision
    await syncMeta.saveCursor({ scope: "global", lastSyncedAt: 1000, lastServerRevision: 15 });
    const cursor = await syncMeta.saveCursor({
      scope: "global",
      lastSyncedAt: 2000,
      lastServerRevision: 12,
    });
    expect(cursor.lastServerRevision).toBe(15);
  });

  it("protects pending operations on logout and preserves static content & other accounts when purging", async () => {
    const db = createIsolatedTestDb("logout");
    const ahmedHabits = new HabitCheckRepository("user-ahmed", db);
    const omarHabits = new HabitCheckRepository("user-omar", db);
    const contentRepo = new ContentMetadataRepository(db);

    await ahmedHabits.recordHabitCheck({
      goalKey: "morning_adhkar",
      date: "2026-12-12",
      completed: true,
    });
    await omarHabits.recordHabitCheck({
      goalKey: "morning_adhkar",
      date: "2026-12-12",
      completed: true,
    });
    await contentRepo.updateStatus("azkar-dataset-v1", "available", {
      version: 3,
      sizeBytes: 48_000,
    });

    const inspection = await inspectUserUnsyncedOperations("user-ahmed", db);
    expect(inspection.hasUnsyncedChanges).toBe(true);
    expect(inspection.pendingCount).toBe(1);

    // Default purge blocks when unsynced changes exist
    await expect(purgeUserScopedLocalData("user-ahmed", {}, db)).rejects.toMatchObject({
      code: "LOGOUT_BLOCKED_PENDING_SYNC",
    });

    // Explicit confirmed purge removes ONLY user-ahmed's data, preserving user-omar & static content
    await purgeUserScopedLocalData("user-ahmed", { discardUnsyncedQueue: true }, db);

    expect(await ahmedHabits.getAll()).toHaveLength(0);
    expect((await inspectUserUnsyncedOperations("user-ahmed", db)).totalUnsyncedCount).toBe(0);
    expect(await omarHabits.getAll()).toHaveLength(1);
    expect(await contentRepo.isContentReady("azkar-dataset-v1", 3)).toBe(true);
  });

  it("fails gracefully with SSR_UNAVAILABLE when IndexedDB is absent on the server", () => {
    const originalIdb = globalThis.indexedDB;
    try {
      // @ts-expect-error Simulate Node SSR without IndexedDB
      globalThis.indexedDB = undefined;
      expect(isIndexedDbAvailable()).toBe(false);
      expect(() => getOfflineDb()).toThrowError(OfflineRepositoryError);
    } finally {
      globalThis.indexedDB = originalIdb;
    }
  });
});
