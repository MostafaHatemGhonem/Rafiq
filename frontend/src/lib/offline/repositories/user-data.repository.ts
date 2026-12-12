import type { Table } from "dexie";
import type { RafiqOfflineDatabase } from "../db/database";
import type { UserDataRecord } from "../db/schema";
import { UserScopedDexieRepository } from "./base.repository";
import { OfflineRepositoryError } from "./errors";
import type { SetUserDataOptions, UserDataRepositoryContract } from "./repository.types";

/**
 * User-scoped Key/Value & Settings Repository (Plan §3, §4, §6, §8).
 *
 * Uses `server_revision_lww` conflict policy:
 * - Local mutations increment `localVersion`, mark `syncState = "pending"`, and atomically
 *   enqueue an Outbox operation carrying `baseServerRevision`.
 * - Server snapshots (`applyServerRecord`) only overwrite local state when the incoming
 *   `serverRevision` is >= current `serverRevision` and the record has no newer pending edit.
 */
export class UserDataRepository
  extends UserScopedDexieRepository<UserDataRecord>
  implements UserDataRepositoryContract
{
  constructor(userId?: string | null, db?: RafiqOfflineDatabase) {
    super(userId, db);
  }

  protected get table(): Table<UserDataRecord, string> {
    return this.db.userData;
  }

  private makeRecordId(key: string): string {
    const cleaned = key.trim();
    if (!cleaned) {
      throw new OfflineRepositoryError("VALIDATION_ERROR", "مفتاح البيانات المحلية مطلوب.");
    }
    return `${this.userId}:${cleaned}`;
  }

  async getRecord<TValue = unknown>(key: string): Promise<UserDataRecord<TValue> | undefined> {
    const id = this.makeRecordId(key);
    const rec = await this.getById(id);
    return rec as UserDataRecord<TValue> | undefined;
  }

  async getValue<TValue = unknown>(key: string): Promise<TValue | undefined> {
    const rec = await this.getRecord<TValue>(key);
    return rec?.value;
  }

  async setValue<TValue = unknown>(
    key: string,
    value: TValue,
    options: SetUserDataOptions = {}
  ): Promise<UserDataRecord<TValue>> {
    const cleanedKey = key.trim();
    const id = this.makeRecordId(cleanedKey);
    const shouldSync = (options.syncToServer ?? true) && !this.isGuest;
    const now = Date.now();

    return this.runTransactionalOutbox(
      async () => {
        const existing = await this.table.get(id);
        const nextVersion = (existing?.localVersion ?? 0) + 1;
        const record: UserDataRecord<TValue> = {
          id,
          userId: this.userId,
          key: cleanedKey,
          value,
          updatedAt: now,
          localVersion: nextVersion,
          serverRevision: existing?.serverRevision ?? null,
          syncState: shouldSync ? "pending" : "local_only",
        };
        await this.table.put(record);
        return record;
      },
      (saved) =>
        shouldSync
          ? {
              entity: "user_data",
              entityId: cleanedKey,
              operation: "upsert",
              payload: {
                key: cleanedKey,
                value: saved.value,
                localVersion: saved.localVersion,
              },
              idempotencyKey: `${this.userId}:user_data:${cleanedKey}:v${saved.localVersion}`,
              conflictStrategy: "server_revision_lww",
              baseServerRevision: saved.serverRevision,
              clientUpdatedAt: saved.updatedAt,
            }
          : null
    );
  }

  async removeKey(key: string, options: SetUserDataOptions = {}): Promise<void> {
    const cleanedKey = key.trim();
    const id = this.makeRecordId(cleanedKey);
    const shouldSync = (options.syncToServer ?? true) && !this.isGuest;
    const now = Date.now();

    await this.runTransactionalOutbox(
      async () => {
        const existing = await this.table.get(id);
        if (existing) {
          await this.table.delete(id);
        }
        return existing;
      },
      (deleted) =>
        shouldSync && deleted
          ? {
              entity: "user_data",
              entityId: cleanedKey,
              operation: "delete",
              payload: { key: cleanedKey },
              idempotencyKey: `${this.userId}:user_data:${cleanedKey}:del:${now}`,
              conflictStrategy: "server_revision_lww",
              baseServerRevision: deleted.serverRevision,
              clientUpdatedAt: now,
            }
          : null
    );
  }

  async applyServerRecord<TValue = unknown>(params: {
    key: string;
    value: TValue;
    serverRevision: number;
    updatedAt?: number;
  }): Promise<UserDataRecord<TValue>> {
    const cleanedKey = params.key.trim();
    const id = this.makeRecordId(cleanedKey);
    const existing = await this.table.get(id);

    // Server Revision LWW guard (Plan §6): never regress to an older server revision
    if (existing) {
      if (
        existing.serverRevision !== null &&
        params.serverRevision < existing.serverRevision
      ) {
        return existing as UserDataRecord<TValue>;
      }
      if (
        existing.syncState === "pending" &&
        existing.serverRevision !== null &&
        params.serverRevision <= existing.serverRevision
      ) {
        return existing as UserDataRecord<TValue>;
      }
    }

    const updated: UserDataRecord<TValue> = {
      id,
      userId: this.userId,
      key: cleanedKey,
      value: params.value,
      updatedAt: params.updatedAt ?? Date.now(),
      localVersion: existing?.localVersion ?? 1,
      serverRevision: params.serverRevision,
      syncState: "synced",
    };
    await this.table.put(updated);
    return updated;
  }

  async applyServerDeletion(params: { key: string; serverRevision: number }): Promise<void> {
    const cleanedKey = params.key.trim();
    const id = this.makeRecordId(cleanedKey);
    const existing = await this.table.get(id);
    if (!existing) return;

    if (
      existing.serverRevision !== null &&
      params.serverRevision < existing.serverRevision
    ) {
      return;
    }
    if (
      existing.syncState === "pending" &&
      existing.serverRevision !== null &&
      params.serverRevision <= existing.serverRevision
    ) {
      return;
    }

    await this.table.delete(id);
  }
}
