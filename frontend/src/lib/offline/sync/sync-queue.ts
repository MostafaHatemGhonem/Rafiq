import { getOfflineDb, type RafiqOfflineDatabase } from "../db/database";
import type { SyncQueueItem } from "../db/schema";
import { type ResolvedUserScope, resolveUserScope } from "../db/user-scope";
import {
  BASE_RETRY_DELAY_MS,
  DEFAULT_SYNC_BATCH_SIZE,
  MAX_RETRY_DELAY_MS,
  STALE_PROCESSING_TIMEOUT_MS,
} from "./sync.types";

export interface BackoffOptions {
  baseDelayMs?: number;
  maxDelayMs?: number;
  jitterRatio?: number;
}

export interface SyncQueueStats {
  pendingCount: number;
  processingCount: number;
  failedCount: number;
  exhaustedCount: number;
  totalCount: number;
}

/**
 * Computes Exponential Backoff with bounded positive jitter (Plan §5 rule 4):
 * `min(maxDelayMs, baseDelayMs * 2^(attempts - 1) + jitter)`
 */
export function computeExponentialBackoffMs(
  attempts: number,
  options: BackoffOptions = {}
): number {
  const baseDelayMs = options.baseDelayMs ?? BASE_RETRY_DELAY_MS;
  const maxDelayMs = options.maxDelayMs ?? MAX_RETRY_DELAY_MS;
  const jitterRatio = Math.max(0, Math.min(1, options.jitterRatio ?? 0.2));

  const exponent = Math.max(0, Math.trunc(attempts) - 1);
  const exponential = baseDelayMs * Math.pow(2, Math.min(exponent, 20));
  const cappedBase = Math.min(maxDelayMs, exponential);
  const jitter = jitterRatio > 0 ? Math.round(cappedBase * jitterRatio * Math.random()) : 0;

  return Math.min(maxDelayMs, cappedBase + jitter);
}

/**
 * User-scoped Outbox Queue Manager over `db.syncQueue` (Plan §5 & §8).
 */
export class SyncQueueManager {
  private readonly scope: ResolvedUserScope;
  private readonly dbInstance?: RafiqOfflineDatabase;

  constructor(userId: string, db?: RafiqOfflineDatabase) {
    this.scope = resolveUserScope(userId);
    this.dbInstance = db;
  }

  private get db(): RafiqOfflineDatabase {
    return this.dbInstance ?? getOfflineDb();
  }

  get userId(): string {
    return this.scope.userId;
  }

  get isGuest(): boolean {
    return this.scope.isGuest;
  }

  /**
   * Recovers queue items stuck in `"processing"` (e.g., if the browser tab closed mid-request).
   * Note: `nextRetryAt` is stamped with the claim timestamp when entering `"processing"`.
   */
  async recoverStaleProcessingItems(
    now = Date.now(),
    staleTimeoutMs = STALE_PROCESSING_TIMEOUT_MS
  ): Promise<number> {
    if (this.scope.isGuest) return 0;
    const db = this.db;

    return db.transaction("rw", db.syncQueue, async () => {
      const stuck = await db.syncQueue
        .where("[userId+status]")
        .equals([this.scope.userId, "processing"])
        .filter((item) => now - item.nextRetryAt >= staleTimeoutMs)
        .toArray();

      for (const item of stuck) {
        await db.syncQueue.update(item.id, {
          status: "pending",
          nextRetryAt: now,
        });
      }
      return stuck.length;
    });
  }

  /**
   * Claims up to `limit` ready operations for this user ordered logically by `createdAt ASC`
   * (Plan §5 rules 5 & 6) and marks them `"processing"`.
   */
  async claimReadyBatch(options: {
    limit?: number;
    now?: number;
    ignoreRetrySchedule?: boolean;
  } = {}): Promise<SyncQueueItem[]> {
    if (this.scope.isGuest) return [];
    const limit = Math.max(1, options.limit ?? DEFAULT_SYNC_BATCH_SIZE);
    const now = options.now ?? Date.now();
    const ignoreRetrySchedule = options.ignoreRetrySchedule ?? false;
    const db = this.db;

    return db.transaction("rw", db.syncQueue, async () => {
      const allForUser = await db.syncQueue
        .where("userId")
        .equals(this.scope.userId)
        .toArray();

      const eligible = allForUser
        .filter((item) => {
          if (item.status !== "pending" && item.status !== "failed") return false;
          if (item.attempts >= item.maxAttempts) return false;
          if (!ignoreRetrySchedule && item.nextRetryAt > now) return false;
          return true;
        })
        .sort((a, b) => {
          if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
          if (a.clientUpdatedAt !== b.clientUpdatedAt) {
            return a.clientUpdatedAt - b.clientUpdatedAt;
          }
          return a.id.localeCompare(b.id);
        })
        .slice(0, limit);

      const claimed: SyncQueueItem[] = [];
      for (const item of eligible) {
        // Store `now` in `nextRetryAt` while `"processing"` as a heartbeat for crash recovery
        const updated: SyncQueueItem = {
          ...item,
          status: "processing",
          nextRetryAt: now,
        };
        await db.syncQueue.put(updated);
        claimed.push(updated);
      }

      return claimed;
    });
  }

  /**
   * Releases `"processing"` items back to `"pending"` WITHOUT incrementing `attempts`
   * (used when an auth token expires mid-flight so no operation is ever penalized or lost).
   */
  async releaseBatchWithoutPenalty(itemIds: string[], now = Date.now()): Promise<void> {
    if (itemIds.length === 0 || this.scope.isGuest) return;
    const db = this.db;

    await db.transaction("rw", db.syncQueue, async () => {
      for (const id of itemIds) {
        const existing = await db.syncQueue.get(id);
        if (existing && existing.userId === this.scope.userId) {
          await db.syncQueue.update(id, {
            status: "pending",
            nextRetryAt: now,
          });
        }
      }
    });
  }

  /**
   * Removes acknowledged items from the Outbox queue once confirmed by the server.
   */
  async acknowledgeCompleted(itemIds: string[]): Promise<void> {
    if (itemIds.length === 0 || this.scope.isGuest) return;
    const db = this.db;

    await db.transaction("rw", db.syncQueue, async () => {
      for (const id of itemIds) {
        const existing = await db.syncQueue.get(id);
        if (existing && existing.userId === this.scope.userId) {
          await db.syncQueue.delete(id);
        }
      }
    });
  }

  /**
   * Marks items as `"failed"` and schedules the next retry using Exponential Backoff (Plan §5 rule 4).
   */
  async scheduleBatchRetry(
    items: SyncQueueItem[],
    errorMessage: string,
    options: { now?: number; backoff?: BackoffOptions } = {}
  ): Promise<void> {
    if (items.length === 0 || this.scope.isGuest) return;
    const now = options.now ?? Date.now();
    const db = this.db;

    await db.transaction("rw", db.syncQueue, async () => {
      for (const item of items) {
        const current = await db.syncQueue.get(item.id);
        if (!current || current.userId !== this.scope.userId) continue;

        const nextAttempts = current.attempts + 1;
        const delayMs = computeExponentialBackoffMs(nextAttempts, options.backoff);

        await db.syncQueue.update(current.id, {
          status: "failed",
          attempts: nextAttempts,
          nextRetryAt: now + delayMs,
          lastError: errorMessage,
        });
      }
    });
  }

  async getQueueStats(): Promise<SyncQueueStats> {
    if (this.scope.isGuest) {
      return {
        pendingCount: 0,
        processingCount: 0,
        failedCount: 0,
        exhaustedCount: 0,
        totalCount: 0,
      };
    }

    const items = await this.db.syncQueue
      .where("userId")
      .equals(this.scope.userId)
      .toArray();

    let pendingCount = 0;
    let processingCount = 0;
    let failedCount = 0;
    let exhaustedCount = 0;

    for (const item of items) {
      if (item.status === "pending") pendingCount += 1;
      else if (item.status === "processing") processingCount += 1;
      else if (item.status === "failed") {
        failedCount += 1;
        if (item.attempts >= item.maxAttempts) exhaustedCount += 1;
      }
    }

    return {
      pendingCount,
      processingCount,
      failedCount,
      exhaustedCount,
      totalCount: items.length,
    };
  }
}
