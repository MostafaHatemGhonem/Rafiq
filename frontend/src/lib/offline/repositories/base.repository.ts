import type { Table } from "dexie";
import { getOfflineDb, type RafiqOfflineDatabase } from "../db/database";
import type { SyncQueueItem } from "../db/schema";
import {
  assertRecordBelongsToUser,
  type ResolvedUserScope,
  resolveUserScope,
} from "../db/user-scope";
import { emitOutboxChanged } from "../sync/outbox-events";
import {
  DEFAULT_MAX_SYNC_ATTEMPTS,
  type EnqueueOutboxInput,
  MAX_SYNC_QUEUE_ITEMS_PER_USER,
} from "../sync/sync.types";
import { OfflineRepositoryError } from "./errors";
import type { Repository } from "./repository.types";

function generateUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `outbox-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Base user-scoped Dexie Repository (Plan §4, §5, §8):
 * - Guarantees strict account isolation (`this.scope.userId`) on every read/write/delete.
 * - Provides an atomic `runTransactionalOutbox` primitive that writes local state and
 *   enqueues/coalesces the `SyncQueueItem` within a single IndexedDB transaction.
 * - Automatically keeps Guest writes local-only (`isGuest === true`) without touching `syncQueue`.
 */
export abstract class UserScopedDexieRepository<
  TRecord extends { id: string; userId: string },
> implements Repository<TRecord, string>
{
  protected readonly scope: ResolvedUserScope;
  protected readonly dbInstance?: RafiqOfflineDatabase;

  constructor(userId?: string | null, db?: RafiqOfflineDatabase) {
    this.scope = resolveUserScope(userId);
    this.dbInstance = db;
  }

  protected get db(): RafiqOfflineDatabase {
    return this.dbInstance ?? getOfflineDb();
  }

  protected abstract get table(): Table<TRecord, string>;

  get userId(): string {
    return this.scope.userId;
  }

  get isGuest(): boolean {
    return this.scope.isGuest;
  }

  async getById(id: string): Promise<TRecord | undefined> {
    const record = await this.table.get(id);
    if (!record) return undefined;
    if (record.userId !== this.scope.userId) {
      return undefined;
    }
    return record;
  }

  async getAll(): Promise<TRecord[]> {
    return this.table.where("userId").equals(this.scope.userId).toArray();
  }

  async save(data: TRecord): Promise<void> {
    assertRecordBelongsToUser(data.userId, this.scope.userId);
    const existing = await this.table.get(data.id);
    if (existing) {
      assertRecordBelongsToUser(existing.userId, this.scope.userId);
    }
    await this.table.put(data);
  }

  async delete(id: string): Promise<void> {
    const existing = await this.table.get(id);
    if (!existing) return;
    assertRecordBelongsToUser(existing.userId, this.scope.userId);
    await this.table.delete(id);
  }

  /**
   * Execute a local table write AND enqueue its Outbox event inside ONE atomic
   * IndexedDB transaction (Transactional Outbox Pattern — Plan §5).
   *
   * - If `this.isGuest` is true (or `outbox` returns `null`), only the local table write runs.
   * - If a pending `SyncQueueItem` with the same `idempotencyKey` already exists for this user,
   *   updates its payload/timestamp in place instead of creating duplicate queue entries.
   */
  protected async runTransactionalOutbox<TResult>(
    mutation: () => Promise<TResult>,
    buildOutbox: (result: TResult) => Omit<EnqueueOutboxInput, "userId"> | null
  ): Promise<TResult> {
    const db = this.db;
    let didEnqueueOutbox = false;
    const txResult = await db.transaction("rw", [this.table, db.syncQueue], async () => {
      const result = await mutation();
      if (this.scope.isGuest) {
        return result;
      }

      const outboxSpec = buildOutbox(result);
      if (!outboxSpec) {
        return result;
      }

      const now = Date.now();
      const existingPending =
        (await db.syncQueue
          .where("idempotencyKey")
          .equals(outboxSpec.idempotencyKey)
          .filter((item) => item.userId === this.scope.userId && item.status === "pending")
          .first()) ??
        (await db.syncQueue
          .where("[userId+entity+entityId]")
          .equals([this.scope.userId, outboxSpec.entity, outboxSpec.entityId])
          .filter((item) => item.status === "pending")
          .first());

      if (existingPending) {
        await db.syncQueue.update(existingPending.id, {
          operation: outboxSpec.operation,
          payload: outboxSpec.payload,
          idempotencyKey: outboxSpec.idempotencyKey,
          conflictStrategy: outboxSpec.conflictStrategy,
          // Preserve original baseServerRevision so cross-device conflict checks stay accurate
          baseServerRevision:
            existingPending.baseServerRevision ?? outboxSpec.baseServerRevision ?? null,
          clientUpdatedAt: outboxSpec.clientUpdatedAt ?? now,
        });
        didEnqueueOutbox = true;
        return result;
      }

      const userQueueCount = await db.syncQueue
        .where("userId")
        .equals(this.scope.userId)
        .count();
      if (userQueueCount >= MAX_SYNC_QUEUE_ITEMS_PER_USER) {
        throw new OfflineRepositoryError(
          "QUEUE_LIMIT_EXCEEDED",
          "تجاوزت قائمة المزامنة المحلية الحد الأقصى المسموح به؛ يرجى الاتصال بالإنترنت لمزامنة التغييرات أولاً."
        );
      }

      const queueItem: SyncQueueItem = {
        id: generateUuid(),
        userId: this.scope.userId,
        entity: outboxSpec.entity,
        entityId: outboxSpec.entityId,
        operation: outboxSpec.operation,
        payload: outboxSpec.payload,
        idempotencyKey: outboxSpec.idempotencyKey,
        conflictStrategy: outboxSpec.conflictStrategy,
        baseServerRevision: outboxSpec.baseServerRevision ?? null,
        clientUpdatedAt: outboxSpec.clientUpdatedAt ?? now,
        createdAt: now,
        attempts: 0,
        maxAttempts: DEFAULT_MAX_SYNC_ATTEMPTS,
        nextRetryAt: now,
        lastError: null,
        status: "pending",
      };

      await db.syncQueue.add(queueItem);
      didEnqueueOutbox = true;
      return result;
    });

    if (didEnqueueOutbox) {
      emitOutboxChanged(this.scope.userId);
    }

    return txResult;
  }
}
