import { getOfflineDb, type RafiqOfflineDatabase } from "../db/database";
import type { AppCacheMetadataRecord, CachedContentStatus } from "../db/schema";
import { OfflineRepositoryError } from "./errors";
import type { ContentMetadataRepositoryContract } from "./repository.types";

/**
 * Static Content Metadata Repository (Plan §3, §9).
 *
 * Completely decoupled from `sync_queue` and user accounts:
 * tracks downloaded/cached static datasets (Azkar JSON, Quran datasets, optional audio)
 * and verifies version & availability before offline consumption.
 */
export class ContentMetadataRepository implements ContentMetadataRepositoryContract {
  private readonly dbInstance?: RafiqOfflineDatabase;

  constructor(db?: RafiqOfflineDatabase) {
    this.dbInstance = db;
  }

  private get db(): RafiqOfflineDatabase {
    return this.dbInstance ?? getOfflineDb();
  }

  async getById(contentId: string): Promise<AppCacheMetadataRecord | undefined> {
    return this.db.appCacheMetadata.get(contentId.trim());
  }

  async getAll(): Promise<AppCacheMetadataRecord[]> {
    return this.db.appCacheMetadata.toArray();
  }

  async save(data: AppCacheMetadataRecord): Promise<void> {
    const contentId = data.contentId.trim();
    if (!contentId) {
      throw new OfflineRepositoryError("VALIDATION_ERROR", "معرّف المحتوى الثابت مطلوب.");
    }
    if (data.version < 1) {
      throw new OfflineRepositoryError("VALIDATION_ERROR", "رقم إصدار المحتوى يجب أن يكون >= 1.");
    }
    await this.db.appCacheMetadata.put({ ...data, contentId });
  }

  async delete(contentId: string): Promise<void> {
    await this.db.appCacheMetadata.delete(contentId.trim());
  }

  async isContentReady(contentId: string, minimumVersion = 1): Promise<boolean> {
    const rec = await this.getById(contentId);
    if (!rec) return false;
    return rec.status === "available" && rec.version >= minimumVersion && rec.sizeBytes >= 0;
  }

  async updateStatus(
    contentId: string,
    status: CachedContentStatus,
    patch: Partial<Omit<AppCacheMetadataRecord, "contentId" | "status">> = {}
  ): Promise<AppCacheMetadataRecord> {
    const id = contentId.trim();
    if (!id) {
      throw new OfflineRepositoryError("VALIDATION_ERROR", "معرّف المحتوى الثابت مطلوب.");
    }
    const existing = await this.getById(id);
    const updated: AppCacheMetadataRecord = {
      contentId: id,
      version: patch.version ?? existing?.version ?? 1,
      downloadedAt: patch.downloadedAt ?? existing?.downloadedAt ?? Date.now(),
      sizeBytes: patch.sizeBytes ?? existing?.sizeBytes ?? 0,
      checksum: patch.checksum ?? existing?.checksum,
      kind: patch.kind ?? existing?.kind,
      cachedUrl: patch.cachedUrl ?? existing?.cachedUrl,
      itemCount: patch.itemCount ?? existing?.itemCount,
      lastError:
        patch.lastError !== undefined ? patch.lastError : (existing?.lastError ?? null),
      status,
    };
    await this.save(updated);
    return updated;
  }
}
