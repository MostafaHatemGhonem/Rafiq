import { getOfflineDb, type RafiqOfflineDatabase } from "../db/database";
import type { SyncMetadataRecord } from "../db/schema";
import { type ResolvedUserScope, resolveUserScope } from "../db/user-scope";
import { OfflineRepositoryError } from "./errors";
import type { SyncMetadataRepositoryContract } from "./repository.types";

export class SyncMetadataRepository implements SyncMetadataRepositoryContract {
  private readonly scope: ResolvedUserScope;
  private readonly dbInstance?: RafiqOfflineDatabase;

  constructor(userId?: string | null, db?: RafiqOfflineDatabase) {
    this.scope = resolveUserScope(userId);
    this.dbInstance = db;
  }

  private get db(): RafiqOfflineDatabase {
    return this.dbInstance ?? getOfflineDb();
  }

  private buildKey(scopeName: string): string {
    const cleaned = scopeName.trim();
    if (!cleaned) {
      throw new OfflineRepositoryError("VALIDATION_ERROR", "اسم نطاق المزامنة مطلوب.");
    }
    return `${this.scope.userId}:${cleaned}`;
  }

  async getScopeMetadata(scopeName: string): Promise<SyncMetadataRecord | undefined> {
    const key = this.buildKey(scopeName);
    const rec = await this.db.syncMetadata.get(key);
    if (!rec || rec.userId !== this.scope.userId) return undefined;
    return rec;
  }

  async saveCursor(params: {
    scope: string;
    lastSyncedAt: number;
    lastServerRevision: number;
    cursor?: string;
  }): Promise<SyncMetadataRecord> {
    const cleanedScope = params.scope.trim();
    const key = this.buildKey(cleanedScope);
    const existing = await this.db.syncMetadata.get(key);
    const monotonicRevision = Math.max(
      params.lastServerRevision,
      existing?.lastServerRevision ?? 0
    );

    const record: SyncMetadataRecord = {
      key,
      userId: this.scope.userId,
      scope: cleanedScope,
      lastSyncedAt: params.lastSyncedAt,
      lastServerRevision: monotonicRevision,
      cursor: params.cursor,
    };
    await this.db.syncMetadata.put(record);
    return record;
  }

  async resetScope(scopeName: string): Promise<void> {
    const key = this.buildKey(scopeName);
    await this.db.syncMetadata.delete(key);
  }
}
