import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import {
  deriveSyncUiState,
  HabitCheckRepository,
  inspectUserUnsyncedOperations,
  MemoryContentCacheBackend,
  NetworkSyncCoordinator,
  OfflineContentDownloadManager,
  RafiqOfflineDatabase,
  SyncEngine,
  type SyncedHabitEntryWire,
  type SyncedUserDataWire,
  type SyncPullResponse,
  type SyncPushItemResult,
  type SyncPushRequest,
  type SyncPushResponse,
  type SyncTransport,
  type SyncUiState,
  UserDataRepository,
} from "../index";

let activeDbs: Dexie[] = [];
let activeCoordinators: NetworkSyncCoordinator[] = [];

async function waitUntil(
  predicate: () => boolean,
  timeoutMs = 1500
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, 15));
  }
}

function createTestDb(label: string): RafiqOfflineDatabase {
  const name = `RafiqPhase6DB_${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${label}`;
  const db = new RafiqOfflineDatabase(name);
  activeDbs.push(db);
  return db;
}

afterEach(async () => {
  for (const coord of activeCoordinators) {
    coord.stop();
  }
  activeCoordinators = [];

  for (const db of activeDbs) {
    db.close();
    await Dexie.delete(db.name);
  }
  activeDbs = [];
});

class InMemoryCloudHub {
  private revByUser = new Map<string, number>();
  private userData = new Map<string, Map<string, SyncedUserDataWire>>();
  private habits = new Map<string, Map<string, SyncedHabitEntryWire>>();
  private receipts = new Map<string, number>();
  shouldFailRequests = false;

  transportFor(userId: string): SyncTransport {
    return {
      push: async (req: SyncPushRequest): Promise<SyncPushResponse> => {
        if (this.shouldFailRequests) {
          throw new ApiError("الخادم غير متاح مؤقتاً.", 503);
        }

        const uMap = this.userData.get(userId) ?? new Map<string, SyncedUserDataWire>();
        this.userData.set(userId, uMap);
        const hMap = this.habits.get(userId) ?? new Map<string, SyncedHabitEntryWire>();
        this.habits.set(userId, hMap);

        const results: SyncPushItemResult[] = [];
        for (const op of req.operations) {
          const idem = `${userId}:${op.idempotencyKey}`;
          const prevRev = this.receipts.get(idem);
          if (prevRev !== undefined) {
            results.push({
              id: op.id,
              idempotencyKey: op.idempotencyKey,
              entity: op.entity,
              entityId: op.entityId,
              status: "duplicate_ignored",
              serverRevision: prevRev,
            });
            continue;
          }

          const nextRev = (this.revByUser.get(userId) ?? 0) + 1;
          this.revByUser.set(userId, nextRev);
          this.receipts.set(idem, nextRev);

          if (op.entity === "user_data") {
            const key = String(op.payload.key ?? op.entityId);
            const rec: SyncedUserDataWire = {
              kind: "user_data",
              key,
              value: op.operation === "delete" ? null : op.payload.value,
              isDeleted: op.operation === "delete",
              serverRevision: nextRev,
              updatedAt: Date.now(),
            };
            uMap.set(key, rec);
            results.push({
              id: op.id,
              idempotencyKey: op.idempotencyKey,
              entity: op.entity,
              entityId: op.entityId,
              status: "applied",
              winner: "client",
              serverRevision: nextRev,
              serverRecord: rec,
            });
          } else if (op.entity === "habit_entry") {
            const goalKey = String(op.payload.goalKey ?? "");
            const date = String(op.payload.date ?? "");
            const completed = Boolean(op.payload.completed);
            const rec: SyncedHabitEntryWire = {
              kind: "habit_entry",
              goalKey,
              date,
              completed,
              achievedValue: completed ? Number(op.payload.achievedValue ?? 1) : 0,
              notes: String(op.payload.notes ?? ""),
              serverRevision: nextRev,
              updatedAt: Date.now(),
            };
            hMap.set(`${goalKey}:${date}`, rec);
            results.push({
              id: op.id,
              idempotencyKey: op.idempotencyKey,
              entity: op.entity,
              entityId: op.entityId,
              status: "applied",
              winner: "client",
              serverRevision: nextRev,
              serverRecord: rec,
            });
          }
        }

        return {
          results,
          latestServerRevision: this.revByUser.get(userId) ?? 0,
          serverTimestamp: Date.now(),
        };
      },

      pull: async (sinceRevision: number): Promise<SyncPullResponse> => {
        if (this.shouldFailRequests) {
          throw new ApiError("الخادم غير متاح مؤقتاً.", 503);
        }
        const uMap = this.userData.get(userId) ?? new Map<string, SyncedUserDataWire>();
        const hMap = this.habits.get(userId) ?? new Map<string, SyncedHabitEntryWire>();

        return {
          sinceRevision,
          latestServerRevision: this.revByUser.get(userId) ?? 0,
          serverTimestamp: Date.now(),
          userData: [...uMap.values()].filter((r) => r.serverRevision > sinceRevision),
          habitEntries: [...hMap.values()].filter((r) => r.serverRevision > sinceRevision),
        };
      },
    };
  }
}

describe("Offline Data Layer — Phase 6 (End-to-End Integration, Network Transitions, Browser Reload & Multi-Device Sync)", () => {
  it("auto-triggers sync on repository writes, survives browser reload while offline, and drains automatically on reconnect", async () => {
    const db = createTestDb("e2e-flow");
    const dbName = db.name;
    const cloud = new InMemoryCloudHub();
    const userId = "user-ahmed";

    const engine = new SyncEngine({
      db,
      transport: cloud.transportFor(userId),
    });
    const contentManager = new OfflineContentDownloadManager({
      db,
      cacheBackend: new MemoryContentCacheBackend(),
    });
    const coordinator = new NetworkSyncCoordinator({
      syncEngine: engine,
      contentManager,
      initialOnline: true,
      autoPrefetchStaticCatalog: false,
      debounceMutationSyncMs: 15,
    });
    activeCoordinators.push(coordinator);

    const observedStates: SyncUiState[] = [];
    coordinator.subscribe((s) => {
      if (observedStates[observedStates.length - 1] !== s.uiState) {
        observedStates.push(s.uiState);
      }
    });

    coordinator.start();
    await coordinator.updateSession({ userId, isAuthenticated: true });

    // 1. Online User Action -> Repository write auto-notifies coordinator and syncs!
    const habits = new HabitCheckRepository(userId, db);
    await habits.recordHabitCheck({
      goalKey: "pilot_morning_adhkar",
      date: "2026-12-12",
      completed: true,
    });

    await waitUntil(
      () =>
        coordinator.getSnapshot().pendingCount === 0 &&
        coordinator.getSnapshot().lastServerRevision === 1
    );
    expect(coordinator.getSnapshot().pendingCount).toBe(0);
    expect(coordinator.getSnapshot().lastServerRevision).toBe(1);
    expect(coordinator.getSnapshot().uiState).toBe("online");

    // 2. User goes Offline -> performs multiple worship updates -> closes browser tab!
    coordinator.setOnlineStateForTests(false);
    expect(coordinator.getSnapshot().uiState).toBe("offline");

    const userData = new UserDataRepository(userId, db);
    await habits.recordHabitCheck({
      goalKey: "pilot_istighfar_100",
      date: "2026-12-12",
      completed: true,
    });
    await userData.setValue("quran-progress", { surahNumber: 36, ayahNumber: 83 });

    await waitUntil(() => coordinator.getSnapshot().pendingCount === 2);
    expect(coordinator.getSnapshot().pendingCount).toBe(2);

    // Simulate closing the browser tab completely (stop coordinator & close DB)
    coordinator.stop();
    db.close();

    // 3. Reopen browser tab (Refresh) while STILL Offline -> zero data loss!
    const reopenedDb = new RafiqOfflineDatabase(dbName);
    activeDbs.push(reopenedDb);

    const reopenedHabits = new HabitCheckRepository(userId, reopenedDb);
    const reopenedUserData = new UserDataRepository(userId, reopenedDb);
    expect(
      (await reopenedHabits.getByGoalAndDate("pilot_istighfar_100", "2026-12-12"))?.completed
    ).toBe(true);
    expect(await reopenedUserData.getValue("quran-progress")).toEqual({
      surahNumber: 36,
      ayahNumber: 83,
    });

    // 4. Reconnect Online -> automatic sync pushes pending changes to cloud
    const reopenedEngine = new SyncEngine({
      db: reopenedDb,
      transport: cloud.transportFor(userId),
    });
    const reopenedCoordinator = new NetworkSyncCoordinator({
      syncEngine: reopenedEngine,
      contentManager: new OfflineContentDownloadManager({
        db: reopenedDb,
        cacheBackend: new MemoryContentCacheBackend(),
      }),
      initialOnline: false,
      autoPrefetchStaticCatalog: false,
    });
    activeCoordinators.push(reopenedCoordinator);

    reopenedCoordinator.start();
    await reopenedCoordinator.updateSession({ userId, isAuthenticated: true });
    expect(reopenedCoordinator.getSnapshot().pendingCount).toBe(2);

    // Transition Offline -> Online
    reopenedCoordinator.setOnlineStateForTests(true);
    await waitUntil(
      () =>
        reopenedCoordinator.getSnapshot().pendingCount === 0 &&
        reopenedCoordinator.getSnapshot().lastServerRevision === 3
    );

    expect(reopenedCoordinator.getSnapshot().pendingCount).toBe(0);
    expect(reopenedCoordinator.getSnapshot().lastServerRevision).toBe(3);
    expect(reopenedCoordinator.getSnapshot().uiState).toBe("online");
  });

  it("transitions to sync_failed on server 503 even when navigator.onLine is true, and recovers on retry", async () => {
    const db = createTestDb("sync-failed-ui");
    const cloud = new InMemoryCloudHub();
    cloud.shouldFailRequests = true;
    const userId = "user-ahmed";

    const engine = new SyncEngine({
      db,
      transport: cloud.transportFor(userId),
      backoff: { baseDelayMs: 5_000, jitterRatio: 0 },
    });
    const coordinator = new NetworkSyncCoordinator({
      syncEngine: engine,
      contentManager: new OfflineContentDownloadManager({
        db,
        cacheBackend: new MemoryContentCacheBackend(),
      }),
      initialOnline: true,
      autoPrefetchStaticCatalog: false,
    });
    activeCoordinators.push(coordinator);
    coordinator.start();
    await coordinator.updateSession({ userId, isAuthenticated: true });

    const habits = new HabitCheckRepository(userId, db);
    await habits.recordHabitCheck({
      goalKey: "pilot_duha_prayer",
      date: "2026-12-12",
      completed: true,
    });

    await coordinator.triggerSync();
    expect(coordinator.getSnapshot().uiState).toBe("sync_failed");
    expect(coordinator.getSnapshot().failedCount).toBe(1);

    // Server recovers -> manual user retry (`forceRetry: true`) clears failure immediately
    cloud.shouldFailRequests = false;
    await coordinator.triggerSync({ forceRetry: true });
    expect(coordinator.getSnapshot().uiState).toBe("online");
    expect(coordinator.getSnapshot().failedCount).toBe(0);
    expect(coordinator.getSnapshot().pendingCount).toBe(0);

    expect(
      deriveSyncUiState({
        isOnline: false,
        isSyncing: true,
        failedCount: 1,
        lastError: "err",
      })
    ).toBe("offline");
  });

  it("isolates accounts across logout on Device 1 and restores full user progress upon login on Device 2", async () => {
    const device1Db = createTestDb("device-1");
    const device2Db = createTestDb("device-2");
    const cloud = new InMemoryCloudHub();

    // 1. User Ahmed saves progress offline on Device 1
    const ahmedHabitsD1 = new HabitCheckRepository("user-ahmed", device1Db);
    const ahmedDataD1 = new UserDataRepository("user-ahmed", device1Db);
    await ahmedHabitsD1.recordHabitCheck({
      goalKey: "pilot_morning_adhkar",
      date: "2026-12-12",
      completed: true,
    });
    await ahmedDataD1.setValue("quran-progress", { surahNumber: 18, ayahNumber: 110 });

    // Logout inspection warns Ahmed about 2 unsynced items
    const logoutCheck = await inspectUserUnsyncedOperations("user-ahmed", device1Db);
    expect(logoutCheck.hasUnsyncedChanges).toBe(true);
    expect(logoutCheck.totalUnsyncedCount).toBe(2);

    // 2. User Omar logs in on Device 1 -> sees ZERO data from Ahmed!
    const omarHabitsD1 = new HabitCheckRepository("user-omar", device1Db);
    const omarDataD1 = new UserDataRepository("user-omar", device1Db);
    expect(await omarHabitsD1.getAll()).toHaveLength(0);
    expect(await omarDataD1.getValue("quran-progress")).toBeUndefined();
    expect((await inspectUserUnsyncedOperations("user-omar", device1Db)).totalUnsyncedCount).toBe(
      0
    );

    // 3. Ahmed logs back in on Device 1 while Online -> pending queue syncs to Cloud
    const ahmedEngineD1 = new SyncEngine({
      db: device1Db,
      transport: cloud.transportFor("user-ahmed"),
      getSession: () => ({ userId: "user-ahmed", isAuthenticated: true }),
    });
    await ahmedEngineD1.syncNow();

    // 4. Ahmed logs in on a brand-new Device 2 -> recovers all synced progress from Cloud!
    const ahmedEngineD2 = new SyncEngine({
      db: device2Db,
      transport: cloud.transportFor("user-ahmed"),
    });
    const coordinatorD2 = new NetworkSyncCoordinator({
      syncEngine: ahmedEngineD2,
      contentManager: new OfflineContentDownloadManager({
        db: device2Db,
        cacheBackend: new MemoryContentCacheBackend(),
      }),
      initialOnline: true,
      autoPrefetchStaticCatalog: false,
    });
    activeCoordinators.push(coordinatorD2);
    coordinatorD2.start();
    await coordinatorD2.updateSession({ userId: "user-ahmed", isAuthenticated: true });

    const ahmedHabitsD2 = new HabitCheckRepository("user-ahmed", device2Db);
    const ahmedDataD2 = new UserDataRepository("user-ahmed", device2Db);

    expect(
      (await ahmedHabitsD2.getByGoalAndDate("pilot_morning_adhkar", "2026-12-12"))?.completed
    ).toBe(true);
    expect(await ahmedDataD2.getValue("quran-progress")).toEqual({
      surahNumber: 18,
      ayahNumber: 110,
    });
  });
});
