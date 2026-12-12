import { getOfflineDb, type RafiqOfflineDatabase } from "../db/database";
import type { SyncQueueItem } from "../db/schema";
import { type ResolvedUserScope, resolveUserScope } from "../db/user-scope";
import { HabitCheckRepository } from "../repositories/habit-check.repository";
import { UserDataRepository } from "../repositories/user-data.repository";
import type {
  SyncedEntityRecordWire,
  SyncPullResponse,
  SyncPushItemResult,
} from "./sync.types";

/**
 * Client-side Conflict Resolver & Server Snapshot Reconciler (Plan §6).
 *
 * Reconciles server push results (`applied`, `duplicate_ignored`, `conflict_resolved`,
 * `rejected_permanent`) and incremental pull deltas onto local Dexie tables while
 * protecting newer in-flight local edits from being clobbered.
 */
export class SyncConflictResolver {
  private readonly scope: ResolvedUserScope;
  private readonly dbInstance?: RafiqOfflineDatabase;
  private readonly userDataRepo: UserDataRepository;
  private readonly habitRepo: HabitCheckRepository;

  constructor(userId: string, db?: RafiqOfflineDatabase) {
    this.scope = resolveUserScope(userId);
    this.dbInstance = db;
    this.userDataRepo = new UserDataRepository(this.scope.userId, db);
    this.habitRepo = new HabitCheckRepository(this.scope.userId, db);
  }

  private get db(): RafiqOfflineDatabase {
    return this.dbInstance ?? getOfflineDb();
  }

  /**
   * Reconciles a single pushed Outbox item's server response with local IndexedDB state.
   */
  async reconcilePushItemResult(
    queueItem: SyncQueueItem,
    result: SyncPushItemResult
  ): Promise<void> {
    if (this.scope.isGuest) return;
    const db = this.db;

    // Check if the user made *another* subsequent local mutation to the exact same entity
    // while `queueItem` was in flight (`status === "processing"`).
    const newerQueuedItems = await db.syncQueue
      .where("[userId+entity+entityId]")
      .equals([this.scope.userId, queueItem.entity, queueItem.entityId])
      .filter((item) => item.id !== queueItem.id)
      .toArray();

    if (newerQueuedItems.length > 0) {
      // Advance `baseServerRevision` on follow-up queued items so the next push knows
      // the latest server revision without losing the user's newer local edit!
      for (const followUp of newerQueuedItems) {
        const nextBase = Math.max(
          followUp.baseServerRevision ?? 0,
          result.serverRevision
        );
        await db.syncQueue.update(followUp.id, {
          baseServerRevision: nextBase,
        });
      }

      if (queueItem.entity === "user_data" || queueItem.entity === "quran_progress") {
        const localId = `${this.scope.userId}:${queueItem.entityId}`;
        const existing = await db.userData.get(localId);
        if (existing) {
          await db.userData.update(localId, {
            serverRevision: Math.max(
              existing.serverRevision ?? 0,
              result.serverRevision
            ),
          });
        }
      } else if (queueItem.entity === "habit_entry") {
        const localId = `${this.scope.userId}:${queueItem.entityId}`;
        const existing = await db.habitEntries.get(localId);
        if (existing) {
          await db.habitEntries.update(localId, {
            serverRevision: Math.max(
              existing.serverRevision ?? 0,
              result.serverRevision
            ),
          });
        }
      }
      return;
    }

    if (result.status === "rejected_permanent" && !result.serverRecord) {
      // Mark local record as `local_only` so UI does not falsely report `"synced"`
      if (queueItem.entity === "user_data" || queueItem.entity === "quran_progress") {
        const localId = `${this.scope.userId}:${queueItem.entityId}`;
        const existing = await db.userData.get(localId);
        if (existing && existing.syncState === "pending") {
          await db.userData.update(localId, { syncState: "local_only" });
        }
      } else if (queueItem.entity === "habit_entry") {
        const localId = `${this.scope.userId}:${queueItem.entityId}`;
        const existing = await db.habitEntries.get(localId);
        if (existing && existing.syncState === "pending") {
          await db.habitEntries.update(localId, { syncState: "local_only" });
        }
      }
      return;
    }

    if (result.serverRecord) {
      await this.applyWireRecord(result.serverRecord);
    }
  }

  /**
   * Reconciles incremental `/api/v1/sync/pull` deltas onto local Dexie repositories,
   * skipping any entity that currently has an unpushed local edit in `syncQueue`.
   */
  async reconcilePulledChanges(pullResponse: SyncPullResponse): Promise<number> {
    if (this.scope.isGuest) return 0;
    const db = this.db;

    const queuedItems = await db.syncQueue
      .where("userId")
      .equals(this.scope.userId)
      .toArray();

    const dirtyKeys = new Set<string>();
    for (const item of queuedItems) {
      dirtyKeys.add(`${item.entity}:${item.entityId}`);
      if (item.entity === "quran_progress") {
        const key =
          typeof item.payload.key === "string" && item.payload.key.trim()
            ? item.payload.key.trim()
            : "quran-progress";
        dirtyKeys.add(`user_data:${key}`);
      }
    }

    let appliedCount = 0;

    for (const entry of pullResponse.userData) {
      if (dirtyKeys.has(`user_data:${entry.key}`)) {
        continue;
      }
      await this.applyWireRecord(entry);
      appliedCount += 1;
    }

    for (const habit of pullResponse.habitEntries) {
      const entityKey = `habit_entry:${habit.goalKey}:${habit.date}`;
      if (dirtyKeys.has(entityKey)) {
        continue;
      }
      await this.applyWireRecord(habit);
      appliedCount += 1;
    }

    return appliedCount;
  }

  private async applyWireRecord(record: SyncedEntityRecordWire): Promise<void> {
    if (record.kind === "user_data") {
      if (record.isDeleted) {
        await this.userDataRepo.applyServerDeletion({
          key: record.key,
          serverRevision: record.serverRevision,
        });
      } else {
        await this.userDataRepo.applyServerRecord({
          key: record.key,
          value: record.value,
          serverRevision: record.serverRevision,
          updatedAt: record.updatedAt,
        });
      }
      return;
    }

    if (record.kind === "habit_entry") {
      await this.habitRepo.applyServerHabitSnapshot({
        goalKey: record.goalKey,
        date: record.date,
        completed: record.completed,
        achievedValue: record.achievedValue,
        notes: record.notes,
        serverRevision: record.serverRevision,
        updatedAt: record.updatedAt,
      });
    }
  }
}
