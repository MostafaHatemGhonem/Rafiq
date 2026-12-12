import { ApiError, getStoredTokens, rafiqApi } from "@/lib/api";
import {
  getOfflineDb,
  isIndexedDbAvailable,
  type RafiqOfflineDatabase,
} from "../db/database";
import { GUEST_USER_ID } from "../db/schema";
import { SyncMetadataRepository } from "../repositories/sync-metadata.repository";
import { SyncConflictResolver } from "./conflict-resolver";
import { withUserSyncLock } from "./sync-lock";
import { type BackoffOptions, SyncQueueManager } from "./sync-queue";
import {
  DEFAULT_SYNC_BATCH_SIZE,
  GLOBAL_SYNC_SCOPE,
  type SyncEngineSnapshot,
  type SyncPushOperationWire,
  type SyncRunSummary,
  type SyncSessionInfo,
  type SyncTransport,
} from "./sync.types";

export type SyncEngineListener = (snapshot: SyncEngineSnapshot) => void;

export interface SyncEngineOptions {
  db?: RafiqOfflineDatabase;
  transport?: SyncTransport;
  getSession?: () => SyncSessionInfo | Promise<SyncSessionInfo>;
  batchSize?: number;
  now?: () => number;
  backoff?: BackoffOptions;
  staleProcessingTimeoutMs?: number;
}

export interface SyncNowOptions {
  /**
   * When `true` (e.g. explicit user "Retry Now" or fresh `online` transition),
   * claims previously failed items immediately even if their backoff timer hasn't elapsed yet.
   */
  ignoreRetrySchedule?: boolean;
  /** Whether to run incremental delta pull after pushing local Outbox items (default: `true`). */
  pullAfterPush?: boolean;
}

export function createDefaultHttpSyncTransport(): SyncTransport {
  return {
    push: (request) => rafiqApi.syncPush(request),
    pull: (sinceRevision) => rafiqApi.syncPull(sinceRevision),
  };
}

function isAuthFailureError(err: unknown): boolean {
  if (err instanceof ApiError && err.status === 401) {
    return true;
  }
  if (
    typeof err === "object" &&
    err !== null &&
    "status" in err &&
    (err as { status?: unknown }).status === 401
  ) {
    return true;
  }
  return false;
}

function isPermanentClientRejectionError(err: unknown): boolean {
  if (err instanceof ApiError) {
    return err.status >= 400 && err.status < 500 && err.status !== 401 && err.status !== 408 && err.status !== 429;
  }
  if (
    typeof err === "object" &&
    err !== null &&
    "status" in err &&
    typeof (err as { status?: unknown }).status === "number"
  ) {
    const st = (err as { status: number }).status;
    return st >= 400 && st < 500 && st !== 401 && st !== 408 && st !== 429;
  }
  return false;
}

function formatSyncError(err: unknown): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return "تعذر إتمام المزامنة مع الخادم؛ سيتم إعادة المحاولة تلقائيًا.";
}

/**
 * Offline-First Transactional Outbox Sync Engine (Plan §5, §6, §8, §10).
 *
 * Strictly decoupled from UI components & feature repositories:
 * - Features write only to Repositories (`runTransactionalOutbox`).
 * - `SyncEngine` drains `syncQueue` in logical order via batch requests,
 *   deduplicates with `idempotencyKey`, applies Exponential Backoff on transient failures,
 *   reconciles server-issued monotonic `serverRevision` conflicts, and pulls remote deltas.
 * - Never trusts `navigator.onLine` as proof of server reachability (Plan §5 note):
 *   actual HTTP response determines sync success or retry scheduling.
 */
export class SyncEngine {
  private readonly dbInstance?: RafiqOfflineDatabase;
  private readonly transport: SyncTransport;
  private readonly customSessionGetter?: () => SyncSessionInfo | Promise<SyncSessionInfo>;
  private readonly batchSize: number;
  private readonly nowFn: () => number;
  private readonly backoffOptions?: BackoffOptions;
  private readonly staleProcessingTimeoutMs?: number;

  private activeSession: SyncSessionInfo = {
    userId: null,
    isAuthenticated: false,
  };

  private snapshot: SyncEngineSnapshot = {
    userId: GUEST_USER_ID,
    isSyncing: false,
    pendingCount: 0,
    failedCount: 0,
    lastSyncedAt: null,
    lastServerRevision: 0,
    lastError: null,
  };

  private readonly listeners = new Set<SyncEngineListener>();

  constructor(options: SyncEngineOptions = {}) {
    this.dbInstance = options.db;
    this.transport = options.transport ?? createDefaultHttpSyncTransport();
    this.customSessionGetter = options.getSession;
    this.batchSize = Math.max(1, options.batchSize ?? DEFAULT_SYNC_BATCH_SIZE);
    this.nowFn = options.now ?? (() => Date.now());
    this.backoffOptions = options.backoff;
    this.staleProcessingTimeoutMs = options.staleProcessingTimeoutMs;
  }

  private get db(): RafiqOfflineDatabase {
    return this.dbInstance ?? getOfflineDb();
  }

  /**
   * Updates the currently authenticated user session (called by Auth/Network providers).
   */
  async setSession(session: SyncSessionInfo): Promise<SyncEngineSnapshot> {
    const cleanedId = session.userId?.trim() || null;
    const isRealUser = Boolean(
      session.isAuthenticated && cleanedId && cleanedId !== GUEST_USER_ID
    );

    this.activeSession = {
      userId: isRealUser ? cleanedId : null,
      isAuthenticated: isRealUser,
    };

    return this.refreshSnapshot();
  }

  private async resolveSession(): Promise<SyncSessionInfo> {
    if (this.customSessionGetter) {
      return this.customSessionGetter();
    }
    // In browser environments without a custom session getter, also verify a stored token exists
    if (typeof window !== "undefined") {
      const hasToken = Boolean(getStoredTokens().access || getStoredTokens().refresh);
      if (!hasToken) {
        return { userId: null, isAuthenticated: false };
      }
    }
    return this.activeSession;
  }

  getSnapshot(): SyncEngineSnapshot {
    return { ...this.snapshot };
  }

  subscribe(listener: SyncEngineListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitSnapshot(patch: Partial<SyncEngineSnapshot>): SyncEngineSnapshot {
    this.snapshot = {
      ...this.snapshot,
      ...patch,
    };
    const copy = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(copy);
    }
    return copy;
  }

  async refreshSnapshot(): Promise<SyncEngineSnapshot> {
    if (!isIndexedDbAvailable() && !this.dbInstance) {
      return this.getSnapshot();
    }

    const session = await this.resolveSession();
    const userId =
      session.isAuthenticated && session.userId && session.userId !== GUEST_USER_ID
        ? session.userId.trim()
        : GUEST_USER_ID;

    if (userId === GUEST_USER_ID) {
      return this.emitSnapshot({
        userId: GUEST_USER_ID,
        isSyncing: false,
        pendingCount: 0,
        failedCount: 0,
        lastSyncedAt: null,
        lastServerRevision: 0,
      });
    }

    const db = this.db;
    const queue = new SyncQueueManager(userId, db);
    const metaRepo = new SyncMetadataRepository(userId, db);

    const [stats, meta] = await Promise.all([
      queue.getQueueStats(),
      metaRepo.getScopeMetadata(GLOBAL_SYNC_SCOPE),
    ]);

    return this.emitSnapshot({
      userId,
      pendingCount: stats.pendingCount + stats.processingCount,
      failedCount: stats.failedCount,
      lastSyncedAt: meta?.lastSyncedAt ?? null,
      lastServerRevision: meta?.lastServerRevision ?? 0,
    });
  }

  /**
   * Executes one full synchronization cycle (Outbox Push -> Delta Pull) for the active user.
   * Safe to invoke concurrently from multiple triggers (`online`, startup, user mutations):
   * protected by per-user `withUserSyncLock`.
   */
  async syncNow(options: SyncNowOptions = {}): Promise<SyncRunSummary> {
    const emptySummary = (
      skippedReason: SyncRunSummary["skippedReason"]
    ): SyncRunSummary => ({
      executed: false,
      skippedReason,
      pushedCount: 0,
      appliedCount: 0,
      conflictCount: 0,
      duplicateCount: 0,
      rejectedCount: 0,
      failedCount: 0,
      pulledCount: 0,
      latestServerRevision: this.snapshot.lastServerRevision,
    });

    if (!isIndexedDbAvailable() && !this.dbInstance) {
      return emptySummary("ssr_unavailable");
    }

    // Rule 1 (Plan §5): Never send operations before verifying a valid user session
    const session = await this.resolveSession();
    if (!session.isAuthenticated || !session.userId) {
      return emptySummary("unauthenticated");
    }
    const userId = session.userId.trim();
    if (!userId || userId === GUEST_USER_ID) {
      return emptySummary("guest_user");
    }

    const db = this.db;
    const lockKey = `${db.name}:${userId}`;

    // Rule 7 (Plan §5): Never run more than one Sync Worker for the same account simultaneously
    const lockOutcome = await withUserSyncLock(lockKey, async () => {
      const queue = new SyncQueueManager(userId, db);
      const resolver = new SyncConflictResolver(userId, db);
      const metaRepo = new SyncMetadataRepository(userId, db);

      await queue.recoverStaleProcessingItems(
        this.nowFn(),
        this.staleProcessingTimeoutMs
      );
      await this.refreshSnapshot();
      this.emitSnapshot({ userId, isSyncing: true, lastError: null });

      let pushedCount = 0;
      let appliedCount = 0;
      let conflictCount = 0;
      let duplicateCount = 0;
      let rejectedCount = 0;
      let failedCount = 0;
      let pulledCount = 0;

      const initialMeta = await metaRepo.getScopeMetadata(GLOBAL_SYNC_SCOPE);
      let latestServerRevision = initialMeta?.lastServerRevision ?? 0;
      let encounteredError: string | null = null;
      let abortedByAuthOrNetwork = false;

      try {
        // 1. Outbox Push Loop (drains ready batches in logical order)
        let ignoreScheduleThisPass = options.ignoreRetrySchedule ?? false;

        while (true) {
          const now = this.nowFn();
          const batch = await queue.claimReadyBatch({
            limit: this.batchSize,
            now,
            ignoreRetrySchedule: ignoreScheduleThisPass,
          });
          // Only apply `ignoreRetrySchedule` on the initial claim pass so newly-failed items
          // from THIS sync cycle respect their newly scheduled backoff!
          ignoreScheduleThisPass = false;

          if (batch.length === 0) {
            break;
          }

          const wireOps: SyncPushOperationWire[] = batch.map((item) => ({
            id: item.id,
            entity: item.entity,
            entityId: item.entityId,
            operation: item.operation,
            payload: item.payload,
            idempotencyKey: item.idempotencyKey,
            conflictStrategy: item.conflictStrategy,
            baseServerRevision: item.baseServerRevision,
            clientUpdatedAt: item.clientUpdatedAt,
          }));

          try {
            const pushRes = await this.transport.push({ operations: wireOps });
            pushedCount += batch.length;
            latestServerRevision = Math.max(
              latestServerRevision,
              pushRes.latestServerRevision
            );

            const resultById = new Map(pushRes.results.map((r) => [r.id, r]));
            const completedIds: string[] = [];
            const missingItems = [];

            for (const item of batch) {
              const itemRes = resultById.get(item.id);
              if (!itemRes) {
                missingItems.push(item);
                continue;
              }

              await resolver.reconcilePushItemResult(item, itemRes);
              completedIds.push(item.id);

              if (itemRes.status === "applied") appliedCount += 1;
              else if (itemRes.status === "conflict_resolved") conflictCount += 1;
              else if (itemRes.status === "duplicate_ignored") duplicateCount += 1;
              else if (itemRes.status === "rejected_permanent") rejectedCount += 1;

              latestServerRevision = Math.max(
                latestServerRevision,
                itemRes.serverRevision
              );
            }

            if (completedIds.length > 0) {
              await queue.acknowledgeCompleted(completedIds);
            }
            if (missingItems.length > 0) {
              failedCount += missingItems.length;
              await queue.scheduleBatchRetry(
                missingItems,
                "لم يؤكد الخادم استلام بعض العمليات في الدفعة.",
                { now: this.nowFn(), backoff: this.backoffOptions }
              );
              abortedByAuthOrNetwork = true;
              break;
            }
          } catch (pushErr) {
            if (isAuthFailureError(pushErr)) {
              // Session expired mid-flight -> release items safely without burning retry attempts
              await queue.releaseBatchWithoutPenalty(
                batch.map((i) => i.id),
                this.nowFn()
              );
              encounteredError = formatSyncError(pushErr);
              abortedByAuthOrNetwork = true;
              break;
            }

            if (isPermanentClientRejectionError(pushErr)) {
              // Entire batch malformed (400/422) -> mark failed up to maxAttempts or schedule
              failedCount += batch.length;
              encounteredError = formatSyncError(pushErr);
              await queue.scheduleBatchRetry(batch, encounteredError, {
                now: this.nowFn(),
                backoff: this.backoffOptions,
              });
              abortedByAuthOrNetwork = true;
              break;
            }

            // Transient Network / 5xx / 429 error -> keep in queue with Exponential Backoff
            failedCount += batch.length;
            encounteredError = formatSyncError(pushErr);
            await queue.scheduleBatchRetry(batch, encounteredError, {
              now: this.nowFn(),
              backoff: this.backoffOptions,
            });
            abortedByAuthOrNetwork = true;
            break;
          }
        }

        // 2. Incremental Delta Pull Phase (`GET /api/v1/sync/pull?since_revision=...`)
        const shouldPull = (options.pullAfterPush ?? true) && !abortedByAuthOrNetwork;
        if (shouldPull) {
          try {
            const currentMeta = await metaRepo.getScopeMetadata(GLOBAL_SYNC_SCOPE);
            const sinceRevision = currentMeta?.lastServerRevision ?? 0;
            const pullRes = await this.transport.pull(sinceRevision);

            pulledCount = await resolver.reconcilePulledChanges(pullRes);
            latestServerRevision = Math.max(
              latestServerRevision,
              pullRes.latestServerRevision
            );

            await metaRepo.saveCursor({
              scope: GLOBAL_SYNC_SCOPE,
              lastSyncedAt: this.nowFn(),
              lastServerRevision: latestServerRevision,
            });
          } catch (pullErr) {
            encounteredError = formatSyncError(pullErr);
          }
        } else if (pushedCount > 0 && !abortedByAuthOrNetwork) {
          await metaRepo.saveCursor({
            scope: GLOBAL_SYNC_SCOPE,
            lastSyncedAt: this.nowFn(),
            lastServerRevision: latestServerRevision,
          });
        }
      } finally {
        const refreshed = await this.refreshSnapshot();
        this.emitSnapshot({
          ...refreshed,
          isSyncing: false,
          lastError: encounteredError,
        });
      }

      return {
        executed: true,
        pushedCount,
        appliedCount,
        conflictCount,
        duplicateCount,
        rejectedCount,
        failedCount,
        pulledCount,
        latestServerRevision,
      } satisfies SyncRunSummary;
    });

    if (!lockOutcome.acquired) {
      return emptySummary("locked");
    }

    return lockOutcome.value;
  }
}

let defaultSyncEngineInstance: SyncEngine | null = null;

export function getDefaultSyncEngine(): SyncEngine {
  if (!defaultSyncEngineInstance) {
    defaultSyncEngineInstance = new SyncEngine();
  }
  return defaultSyncEngineInstance;
}

export function resetDefaultSyncEngineForTests(): void {
  defaultSyncEngineInstance = null;
}
