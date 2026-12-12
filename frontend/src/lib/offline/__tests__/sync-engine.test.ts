import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import {
  computeExponentialBackoffMs,
  GLOBAL_SYNC_SCOPE,
  HabitCheckRepository,
  RafiqOfflineDatabase,
  STALE_PROCESSING_TIMEOUT_MS,
  SyncEngine,
  type SyncedEntityRecordWire,
  type SyncedHabitEntryWire,
  type SyncedUserDataWire,
  SyncMetadataRepository,
  type SyncPullResponse,
  type SyncPushItemResult,
  type SyncPushRequest,
  type SyncPushResponse,
  type SyncTransport,
  UserDataRepository,
} from "../index";

let activeDbs: Dexie[] = [];

function createIsolatedTestDb(nameSuffix: string): RafiqOfflineDatabase {
  const name = `RafiqSyncTestDB_${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${nameSuffix}`;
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
});

/**
 * Deterministic in-memory Sync Server mirroring `/api/v1/sync/push` & `/api/v1/sync/pull`
 * (`frontend/src/server/modules/sync.ts`) to validate multi-device sync, idempotency, and conflicts.
 */
class SimulatedSyncBackend {
  private revisionByUser = new Map<string, number>();
  private receipts = new Map<
    string,
    { serverRevision: number; snapshot?: SyncedEntityRecordWire }
  >();
  private userDataByUser = new Map<string, Map<string, SyncedUserDataWire>>();
  private habitsByUser = new Map<string, Map<string, SyncedHabitEntryWire>>();

  pushCallCount = 0;
  pullCallCount = 0;

  private nextRev(userId: string): number {
    const next = (this.revisionByUser.get(userId) ?? 0) + 1;
    this.revisionByUser.set(userId, next);
    return next;
  }

  private currentRev(userId: string): number {
    return this.revisionByUser.get(userId) ?? 0;
  }

  createTransportForUser(
    userId: string,
    hooks?: {
      beforePush?: (req: SyncPushRequest) => Promise<void> | void;
      afterServerProcessedBeforeResponse?: (res: SyncPushResponse) => Promise<void> | void;
    }
  ): SyncTransport {
    return {
      push: async (req: SyncPushRequest): Promise<SyncPushResponse> => {
        this.pushCallCount += 1;
        await hooks?.beforePush?.(req);

        const userStore =
          this.userDataByUser.get(userId) ?? new Map<string, SyncedUserDataWire>();
        this.userDataByUser.set(userId, userStore);

        const habitStore =
          this.habitsByUser.get(userId) ?? new Map<string, SyncedHabitEntryWire>();
        this.habitsByUser.set(userId, habitStore);

        const results: SyncPushItemResult[] = [];

        for (const op of req.operations) {
          const receiptKey = `${userId}::${op.idempotencyKey}`;
          const existingReceipt = this.receipts.get(receiptKey);
          if (existingReceipt) {
            results.push({
              id: op.id,
              idempotencyKey: op.idempotencyKey,
              entity: op.entity,
              entityId: op.entityId,
              status: "duplicate_ignored",
              serverRevision: existingReceipt.serverRevision,
              serverRecord: existingReceipt.snapshot,
            });
            continue;
          }

          if (op.entity === "user_data" || op.entity === "quran_progress") {
            const key =
              typeof op.payload.key === "string" && op.payload.key.trim()
                ? op.payload.key.trim()
                : op.entityId;
            const existing = userStore.get(key);
            const baseRev = op.baseServerRevision ?? 0;

            if (existing && baseRev < existing.serverRevision) {
              this.receipts.set(receiptKey, {
                serverRevision: existing.serverRevision,
                snapshot: existing,
              });
              results.push({
                id: op.id,
                idempotencyKey: op.idempotencyKey,
                entity: op.entity,
                entityId: op.entityId,
                status: "conflict_resolved",
                winner: "server",
                serverRevision: existing.serverRevision,
                serverRecord: existing,
              });
              continue;
            }

            const rev = this.nextRev(userId);
            const isDeleted = op.operation === "delete";
            const saved: SyncedUserDataWire = {
              kind: "user_data",
              key,
              value: isDeleted ? null : op.payload.value,
              isDeleted,
              serverRevision: rev,
              updatedAt: Date.now(),
            };
            userStore.set(key, saved);
            this.receipts.set(receiptKey, { serverRevision: rev, snapshot: saved });
            results.push({
              id: op.id,
              idempotencyKey: op.idempotencyKey,
              entity: op.entity,
              entityId: op.entityId,
              status: "applied",
              winner: "client",
              serverRevision: rev,
              serverRecord: saved,
            });
            continue;
          }

          if (op.entity === "habit_entry") {
            const goalKey = String(op.payload.goalKey ?? "");
            const date = String(op.payload.date ?? "");
            const completed = Boolean(op.payload.completed);
            const achievedValue =
              typeof op.payload.achievedValue === "number"
                ? op.payload.achievedValue
                : completed
                  ? 1
                  : 0;
            const notes = String(op.payload.notes ?? "");

            const rev = this.nextRev(userId);
            const saved: SyncedHabitEntryWire = {
              kind: "habit_entry",
              goalKey,
              date,
              completed,
              achievedValue: completed ? achievedValue : 0,
              notes,
              serverRevision: rev,
              updatedAt: Date.now(),
            };
            habitStore.set(`${goalKey}:${date}`, saved);
            this.receipts.set(receiptKey, { serverRevision: rev, snapshot: saved });
            results.push({
              id: op.id,
              idempotencyKey: op.idempotencyKey,
              entity: op.entity,
              entityId: op.entityId,
              status: "applied",
              winner: "client",
              serverRevision: rev,
              serverRecord: saved,
            });
          }
        }

        const response: SyncPushResponse = {
          results,
          latestServerRevision: this.currentRev(userId),
          serverTimestamp: Date.now(),
        };

        await hooks?.afterServerProcessedBeforeResponse?.(response);
        return response;
      },

      pull: async (sinceRevision: number): Promise<SyncPullResponse> => {
        this.pullCallCount += 1;
        const userStore = this.userDataByUser.get(userId) ?? new Map();
        const habitStore = this.habitsByUser.get(userId) ?? new Map();

        const userData = [...userStore.values()]
          .filter((r) => r.serverRevision > sinceRevision && (sinceRevision > 0 || !r.isDeleted))
          .sort((a, b) => a.serverRevision - b.serverRevision);

        const habitEntries = [...habitStore.values()]
          .filter((r) => r.serverRevision > sinceRevision)
          .sort((a, b) => a.serverRevision - b.serverRevision);

        return {
          sinceRevision,
          latestServerRevision: this.currentRev(userId),
          serverTimestamp: Date.now(),
          userData,
          habitEntries,
        };
      },
    };
  }
}

describe("Offline Data Layer — Phase 3 (Sync Engine, Outbox Queue, Backoff, Locking & Conflict Resolution)", () => {
  it("drains offline Outbox operations in batch when online and updates local records to synced", async () => {
    const db = createIsolatedTestDb("drain");
    const backend = new SimulatedSyncBackend();
    const userId = "user-ahmed";

    const userData = new UserDataRepository(userId, db);
    const habits = new HabitCheckRepository(userId, db);
    const meta = new SyncMetadataRepository(userId, db);

    // 1. User performs multiple actions while Offline
    await userData.setValue("quran-progress", { surah: 18, ayah: 10 });
    await habits.recordHabitCheck({
      goalKey: "morning_adhkar",
      date: "2026-12-12",
      completed: true,
    });

    expect((await userData.getRecord("quran-progress"))?.syncState).toBe("pending");
    expect((await habits.getByGoalAndDate("morning_adhkar", "2026-12-12"))?.syncState).toBe(
      "pending"
    );
    expect(await db.syncQueue.count()).toBe(2);

    // 2. User comes Online -> SyncEngine pushes batch and pulls cursor
    const engine = new SyncEngine({
      db,
      transport: backend.createTransportForUser(userId),
      getSession: () => ({ userId, isAuthenticated: true }),
    });

    const summary = await engine.syncNow();
    expect(summary.executed).toBe(true);
    expect(summary.pushedCount).toBe(2);
    expect(summary.appliedCount).toBe(2);
    expect(summary.latestServerRevision).toBe(2);
    expect(backend.pushCallCount).toBe(1); // Batched into a SINGLE request!

    // Queue drained & local records marked synced with monotonic server revisions
    expect(await db.syncQueue.count()).toBe(0);
    const syncedQuran = await userData.getRecord("quran-progress");
    expect(syncedQuran?.syncState).toBe("synced");
    expect(syncedQuran?.serverRevision).toBe(1);

    const syncedHabit = await habits.getByGoalAndDate("morning_adhkar", "2026-12-12");
    expect(syncedHabit?.syncState).toBe("synced");
    expect(syncedHabit?.serverRevision).toBe(2);

    const cursor = await meta.getScopeMetadata(GLOBAL_SYNC_SCOPE);
    expect(cursor?.lastServerRevision).toBe(2);
    expect(engine.getSnapshot().pendingCount).toBe(0);
  });

  it("preserves queued operations on network failure and retries with Exponential Backoff", async () => {
    const db = createIsolatedTestDb("backoff");
    const backend = new SimulatedSyncBackend();
    const userId = "user-ahmed";
    let currentTime = Date.now() + 1_000;
    let shouldFailNetwork = true;

    const habits = new HabitCheckRepository(userId, db);
    await habits.recordHabitCheck({
      goalKey: "evening_adhkar",
      date: "2026-12-12",
      completed: true,
    });

    const engine = new SyncEngine({
      db,
      now: () => currentTime,
      backoff: { baseDelayMs: 1_500, maxDelayMs: 60_000, jitterRatio: 0 },
      transport: backend.createTransportForUser(userId, {
        beforePush: () => {
          if (shouldFailNetwork) {
            throw new ApiError("انقطع الاتصال بالشبكة.", 0);
          }
        },
      }),
      getSession: () => ({ userId, isAuthenticated: true }),
    });

    // 1st attempt fails -> scheduled at +1500ms
    const firstTry = await engine.syncNow();
    expect(firstTry.failedCount).toBe(1);
    let [queued] = await db.syncQueue.toArray();
    expect(queued.status).toBe("failed");
    expect(queued.attempts).toBe(1);
    expect(queued.nextRetryAt).toBe(currentTime + 1_500);
    expect(engine.getSnapshot().failedCount).toBe(1);

    // Calling syncNow() only 500ms later respects backoff (does not hammer server)
    currentTime += 500;
    await engine.syncNow();
    expect(backend.pushCallCount).toBe(1);

    // Advancing past 1500ms -> 2nd attempt still offline -> backoff doubles to +3000ms
    currentTime += 1_100;
    await engine.syncNow();
    expect(backend.pushCallCount).toBe(2);
    [queued] = await db.syncQueue.toArray();
    expect(queued.attempts).toBe(2);
    expect(queued.nextRetryAt).toBe(currentTime + 3_000);

    // Network recovers -> `online` event passes `ignoreRetrySchedule: true` and drains immediately!
    shouldFailNetwork = false;
    const recovered = await engine.syncNow({ ignoreRetrySchedule: true });
    expect(recovered.appliedCount).toBe(1);
    expect(await db.syncQueue.count()).toBe(0);
    expect(engine.getSnapshot().failedCount).toBe(0);
    expect(engine.getSnapshot().lastError).toBeNull();

    // Verify pure backoff helper scaling
    expect(
      computeExponentialBackoffMs(1, { baseDelayMs: 1000, maxDelayMs: 10000, jitterRatio: 0 })
    ).toBe(1000);
    expect(
      computeExponentialBackoffMs(3, { baseDelayMs: 1000, maxDelayMs: 10000, jitterRatio: 0 })
    ).toBe(4000);
    expect(
      computeExponentialBackoffMs(9, { baseDelayMs: 1000, maxDelayMs: 10000, jitterRatio: 0 })
    ).toBe(10000);
  });

  it("deduplicates retried pushes via idempotencyKey when connection drops after server commit", async () => {
    const db = createIsolatedTestDb("idempotency");
    const backend = new SimulatedSyncBackend();
    const userId = "user-ahmed";
    let dropResponseOnce = true;

    const habits = new HabitCheckRepository(userId, db);
    await habits.recordHabitCheck({
      goalKey: "morning_adhkar",
      date: "2026-12-12",
      completed: true,
    });

    const engine = new SyncEngine({
      db,
      backoff: { baseDelayMs: 100, jitterRatio: 0 },
      transport: backend.createTransportForUser(userId, {
        afterServerProcessedBeforeResponse: () => {
          if (dropResponseOnce) {
            dropResponseOnce = false;
            throw new ApiError("انقطع الاتصال قبل استلام تأكيد الخادم.", 0);
          }
        },
      }),
      getSession: () => ({ userId, isAuthenticated: true }),
    });

    // 1st push: Server committed revision 1, but client lost the HTTP response
    const droppedRun = await engine.syncNow();
    expect(droppedRun.failedCount).toBe(1);
    expect(await db.syncQueue.count()).toBe(1);

    // 2nd push (retry): Server detects matching `idempotencyKey`, does NOT double-increment revision!
    const retryRun = await engine.syncNow({ ignoreRetrySchedule: true });
    expect(retryRun.duplicateCount).toBe(1);
    expect(retryRun.appliedCount).toBe(0);
    expect(retryRun.latestServerRevision).toBe(1);
    expect(await db.syncQueue.count()).toBe(0);

    const localHabit = await habits.getByGoalAndDate("morning_adhkar", "2026-12-12");
    expect(localHabit?.syncState).toBe("synced");
    expect(localHabit?.serverRevision).toBe(1);
  });

  it("resolves multi-device reading position conflicts via Server Revision LWW (Mobile Ayah 20 vs Laptop Ayah 35)", async () => {
    const mobileDb = createIsolatedTestDb("mobile");
    const laptopDb = createIsolatedTestDb("laptop");
    const backend = new SimulatedSyncBackend();
    const userId = "user-ahmed";

    const mobileUserData = new UserDataRepository(userId, mobileDb);
    const mobileHabits = new HabitCheckRepository(userId, mobileDb);
    const laptopUserData = new UserDataRepository(userId, laptopDb);
    const laptopHabits = new HabitCheckRepository(userId, laptopDb);

    const mobileEngine = new SyncEngine({
      db: mobileDb,
      transport: backend.createTransportForUser(userId),
      getSession: () => ({ userId, isAuthenticated: true }),
    });
    const laptopEngine = new SyncEngine({
      db: laptopDb,
      transport: backend.createTransportForUser(userId),
      getSession: () => ({ userId, isAuthenticated: true }),
    });

    // Step 1: Initial baseline — User is at Surah 2, Ayah 10 (rev 1) on both Mobile & Laptop
    await mobileUserData.setValue("quran-progress", { surah: 2, ayah: 10 });
    await mobileEngine.syncNow();
    await laptopEngine.syncNow(); // Laptop pulls initial state (rev 1)
    expect(await laptopUserData.getValue("quran-progress")).toEqual({ surah: 2, ayah: 10 });

    // Step 2: Mobile goes OFFLINE and reads up to Ayah 20 (carries baseServerRevision = 1)
    await mobileUserData.setValue("quran-progress", { surah: 2, ayah: 15 });
    await mobileUserData.setValue("quran-progress", { surah: 2, ayah: 20 }); // Coalesced in pending queue!
    expect(await mobileDb.syncQueue.count()).toBe(1);

    // Step 3: User opens Laptop ONLINE, reads further to Ayah 35, AND completes sleep_adhkar
    await laptopUserData.setValue("quran-progress", { surah: 2, ayah: 35 });
    await laptopHabits.recordHabitCheck({
      goalKey: "sleep_adhkar",
      date: "2026-12-12",
      completed: true,
    });
    const laptopSync = await laptopEngine.syncNow();
    expect(laptopSync.appliedCount).toBe(2);
    expect(laptopSync.latestServerRevision).toBe(3);

    // Step 4: Mobile returns ONLINE -> pushes stale Ayah 20 (baseServerRevision: 1 < server rev 2)
    // Server MUST protect Ayah 35 (rev 2) from regressing to Ayah 20, and Mobile pulls sleep_adhkar (rev 3)!
    const mobileSync = await mobileEngine.syncNow();
    expect(mobileSync.conflictCount).toBe(1);
    expect(mobileSync.latestServerRevision).toBe(3);

    // Both Mobile and Laptop have converged on Ayah 35 & completed sleep_adhkar!
    const mobileQuran = await mobileUserData.getRecord<{ surah: number; ayah: number }>(
      "quran-progress"
    );
    expect(mobileQuran?.value).toEqual({ surah: 2, ayah: 35 });
    expect(mobileQuran?.serverRevision).toBe(2);
    expect(mobileQuran?.syncState).toBe("synced");

    const mobilePulledHabit = await mobileHabits.getByGoalAndDate(
      "sleep_adhkar",
      "2026-12-12"
    );
    expect(mobilePulledHabit?.completed).toBe(true);
    expect(mobilePulledHabit?.serverRevision).toBe(3);
  });

  it("blocks unauthenticated/Guest syncs and releases 401 batches without burning retry attempts", async () => {
    const db = createIsolatedTestDb("auth-guard");
    const userId = "user-ahmed";
    const habits = new HabitCheckRepository(userId, db);

    await habits.recordHabitCheck({
      goalKey: "fajr_sunnah",
      date: "2026-12-12",
      completed: true,
    });

    let isAuthenticated = false;
    const engine = new SyncEngine({
      db,
      transport: {
        push: async () => {
          throw new ApiError("انتهت صلاحية الجلسة.", 401);
        },
        pull: async () => ({
          sinceRevision: 0,
          latestServerRevision: 0,
          serverTimestamp: Date.now(),
          userData: [],
          habitEntries: [],
        }),
      },
      getSession: () => ({
        userId: isAuthenticated ? userId : null,
        isAuthenticated,
      }),
    });

    // 1. Unauthenticated pre-flight check skips immediately
    const unauthSummary = await engine.syncNow();
    expect(unauthSummary.executed).toBe(false);
    expect(unauthSummary.skippedReason).toBe("unauthenticated");

    // 2. Token expires mid-flight (401) -> item released back to `pending` with 0 attempts burned
    isAuthenticated = true;
    const expiredSummary = await engine.syncNow();
    expect(expiredSummary.executed).toBe(true);
    const [queued] = await db.syncQueue.toArray();
    expect(queued.status).toBe("pending");
    expect(queued.attempts).toBe(0);
  });

  it("prevents concurrent Sync Workers for the same account and recovers stale crashed processing items", async () => {
    const db = createIsolatedTestDb("lock-and-crash");
    const backend = new SimulatedSyncBackend();
    const userId = "user-ahmed";
    const now = Date.now() + 500_000;

    const habits = new HabitCheckRepository(userId, db);
    await habits.recordHabitCheck({
      goalKey: "duha_prayer",
      date: "2026-12-12",
      completed: true,
    });

    // Simulate a previous browser tab crash that left the item stuck in `processing` 2 minutes ago
    const [stuckItem] = await db.syncQueue.toArray();
    await db.syncQueue.update(stuckItem.id, {
      status: "processing",
      nextRetryAt: now - STALE_PROCESSING_TIMEOUT_MS - 60_000,
    });

    const engine = new SyncEngine({
      db,
      now: () => now,
      transport: backend.createTransportForUser(userId, {
        beforePush: async () => {
          // Small async yield so concurrent syncNow() overlaps while lock is held
          await new Promise((resolve) => setTimeout(resolve, 25));
        },
      }),
      getSession: () => ({ userId, isAuthenticated: true }),
    });

    // Fire two concurrent syncNow() triggers at the exact same moment
    const [runA, runB] = await Promise.all([engine.syncNow(), engine.syncNow()]);

    const executedRuns = [runA, runB].filter((r) => r.executed);
    const lockedRuns = [runA, runB].filter((r) => r.skippedReason === "locked");

    expect(executedRuns).toHaveLength(1);
    expect(lockedRuns).toHaveLength(1);
    expect(executedRuns[0].appliedCount).toBe(1);
    expect(backend.pushCallCount).toBe(1);
    expect(await db.syncQueue.count()).toBe(0);
  });
});
