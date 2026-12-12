import {
  estimateDeviceStorage,
  getOfflineDb,
  type RafiqOfflineDatabase,
  type StorageEstimateSummary,
} from "../db/database";
import { ContentMetadataRepository } from "../repositories/content-metadata.repository";
import { OfflineRepositoryError } from "../repositories/errors";
import {
  createDefaultContentCacheBackend,
  resolveCacheBucketForKind,
} from "./content-cache-storage";
import {
  type ContentAvailabilityReport,
  type ContentCacheBackend,
  type ContentFetcher,
  type DownloadContentOptions,
  type DownloadContentResult,
  MIN_STORAGE_HEADROOM_BYTES,
  type OfflineStorageOverview,
  RAFIQ_DOWNLOADED_AUDIO_CACHE,
  type StaticContentDescriptor,
} from "./content.types";
import {
  computeSha256Hex,
  verifyDownloadedContentIntegrity,
} from "./integrity-verifier";

export interface OfflineContentDownloadManagerOptions {
  db?: RafiqOfflineDatabase;
  cacheBackend?: ContentCacheBackend;
  fetcher?: ContentFetcher;
  storageEstimator?: () => Promise<StorageEstimateSummary>;
  minStorageHeadroomBytes?: number;
  now?: () => number;
}

export const defaultBrowserContentFetcher: ContentFetcher = async (url: string) => {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "GET",
      credentials: "same-origin",
    });
  } catch (err) {
    throw new OfflineRepositoryError(
      "CONTENT_DOWNLOAD_FAILED",
      "تعذّر الاتصال بالشبكة لتحميل المحتوى الثابت.",
      err
    );
  }

  const buffer = await response.arrayBuffer();
  return {
    ok: response.ok,
    status: response.status,
    contentType:
      response.headers.get("content-type") ||
      (url.endsWith(".json") ? "application/json; charset=utf-8" : "application/octet-stream"),
    bytes: new Uint8Array(buffer),
  };
};

/**
 * Offline Static Content & Optional Audio Download Manager (Plan §9 & §11).
 *
 * Architectural Guarantees:
 * - Completely isolated from `syncQueue`, `SyncEngine`, and user authentication accounts.
 * - Survives user logout so shared datasets (Azkar, Quran) are never re-downloaded per user.
 * - Verifies SHA-256 & domain completeness (e.g., all 114 Surahs / 6236 Ayahs) BEFORE marking available.
 * - Preserves an existing verified v1 offline dataset if a v2 upgrade fails mid-download,
 *   and evicts obsolete v1 cache entries after v2 succeeds (zero duplicate copies).
 * - Blocks automatic downloads of audio recitations unless explicitly initiated by the user,
 *   and supports deleting individual or all downloaded audio files to reclaim storage.
 */
export class OfflineContentDownloadManager {
  private readonly dbInstance?: RafiqOfflineDatabase;
  private readonly cacheBackend: ContentCacheBackend;
  private readonly fetcher: ContentFetcher;
  private readonly storageEstimator: () => Promise<StorageEstimateSummary>;
  private readonly minStorageHeadroomBytes: number;
  private readonly nowFn: () => number;
  private readonly inFlightDownloads = new Map<string, Promise<DownloadContentResult>>();

  constructor(options: OfflineContentDownloadManagerOptions = {}) {
    this.dbInstance = options.db;
    this.cacheBackend = options.cacheBackend ?? createDefaultContentCacheBackend();
    this.fetcher = options.fetcher ?? defaultBrowserContentFetcher;
    this.storageEstimator = options.storageEstimator ?? estimateDeviceStorage;
    this.minStorageHeadroomBytes =
      options.minStorageHeadroomBytes ?? MIN_STORAGE_HEADROOM_BYTES;
    this.nowFn = options.now ?? (() => Date.now());
  }

  private get db(): RafiqOfflineDatabase {
    return this.dbInstance ?? getOfflineDb();
  }

  private get metadataRepo(): ContentMetadataRepository {
    return new ContentMetadataRepository(this.db);
  }

  /**
   * Inspects version, physical cache availability, and update readiness for a static dataset (Plan §9).
   */
  async inspectContentStatus(
    descriptor: StaticContentDescriptor
  ): Promise<ContentAvailabilityReport> {
    const contentId = descriptor.contentId.trim();
    const meta = await this.metadataRepo.getById(contentId);

    if (this.inFlightDownloads.has(contentId)) {
      return {
        contentId,
        kind: descriptor.kind,
        targetVersion: descriptor.version,
        installedVersion: meta?.status === "available" ? meta.version : null,
        status: "downloading",
        isAvailableOffline: false,
        isUpdateAvailable: Boolean(meta && descriptor.version > meta.version),
        sizeBytes: meta?.sizeBytes ?? 0,
        downloadedAt: meta?.downloadedAt ?? null,
        checksum: meta?.checksum ?? null,
        lastError: meta?.lastError ?? null,
      };
    }

    if (!meta) {
      return {
        contentId,
        kind: descriptor.kind,
        targetVersion: descriptor.version,
        installedVersion: null,
        status: "not_downloaded",
        isAvailableOffline: false,
        isUpdateAvailable: false,
        sizeBytes: 0,
        downloadedAt: null,
        checksum: null,
        lastError: null,
      };
    }

    const bucket = resolveCacheBucketForKind(meta.kind ?? descriptor.kind);
    const cachedUrl = meta.cachedUrl ?? descriptor.url;
    const physicallyPresent =
      meta.status === "available"
        ? await this.cacheBackend.has(bucket, cachedUrl)
        : false;

    if (meta.status === "available" && !physicallyPresent) {
      // Browser storage eviction removed the Cache API blob -> report honestly as not_downloaded
      return {
        contentId,
        kind: descriptor.kind,
        targetVersion: descriptor.version,
        installedVersion: null,
        status: "not_downloaded",
        isAvailableOffline: false,
        isUpdateAvailable: false,
        sizeBytes: 0,
        downloadedAt: null,
        checksum: null,
        lastError: null,
      };
    }

    if (meta.status === "available" && physicallyPresent) {
      const isUpdateAvailable = descriptor.version > meta.version;
      return {
        contentId,
        kind: descriptor.kind,
        targetVersion: descriptor.version,
        installedVersion: meta.version,
        status: isUpdateAvailable ? "update_available" : "available",
        isAvailableOffline: true,
        isUpdateAvailable,
        sizeBytes: meta.sizeBytes,
        downloadedAt: meta.downloadedAt,
        checksum: meta.checksum ?? null,
        lastError: meta.lastError ?? null,
      };
    }

    return {
      contentId,
      kind: descriptor.kind,
      targetVersion: descriptor.version,
      installedVersion: null,
      status: meta.status === "downloading" ? "downloading" : "failed",
      isAvailableOffline: false,
      isUpdateAvailable: false,
      sizeBytes: meta.sizeBytes,
      downloadedAt: meta.downloadedAt,
      checksum: meta.checksum ?? null,
      lastError: meta.lastError ?? null,
    };
  }

  /**
   * Downloads, verifies integrity, stores in Cache API, and updates `appCacheMetadata`.
   * Deduplicates concurrent requests and skips redundant downloads when already up-to-date.
   */
  async downloadContent(
    descriptor: StaticContentDescriptor,
    options: DownloadContentOptions = {}
  ): Promise<DownloadContentResult> {
    const contentId = descriptor.contentId.trim();
    if (!contentId) {
      throw new OfflineRepositoryError("VALIDATION_ERROR", "معرّف المحتوى الثابت مطلوب.");
    }

    // Plan §11 Rule: Never auto-download audio recitations without explicit user action
    const autoAllowed =
      descriptor.autoDownloadAllowed ?? descriptor.kind !== "audio_asset";
    if ((descriptor.kind === "audio_asset" || !autoAllowed) && !options.initiatedByUser) {
      throw new OfflineRepositoryError(
        "AUDIO_AUTO_DOWNLOAD_FORBIDDEN",
        "لا يتم تنزيل التلاوات الصوتية تلقائياً حفاظاً على مساحة الجهاز؛ يرجى تأكيد التنزيل يدوياً."
      );
    }

    const existingPromise = this.inFlightDownloads.get(contentId);
    if (existingPromise) {
      return existingPromise;
    }

    const task = this.executeDownload(descriptor, options).finally(() => {
      this.inFlightDownloads.delete(contentId);
    });

    this.inFlightDownloads.set(contentId, task);
    return task;
  }

  private async executeDownload(
    descriptor: StaticContentDescriptor,
    options: DownloadContentOptions
  ): Promise<DownloadContentResult> {
    const contentId = descriptor.contentId.trim();
    const bucket = resolveCacheBucketForKind(descriptor.kind);

    options.onStageChange?.("checking");
    const existing = await this.metadataRepo.getById(contentId);
    const existingUrl = existing?.cachedUrl ?? descriptor.url;
    const hasVerifiedPreviousCopy =
      existing?.status === "available"
        ? await this.cacheBackend.has(bucket, existingUrl)
        : false;

    // Deduplication: if already available at >= target version and physically cached, reuse it!
    if (
      !options.forceRedownload &&
      existing &&
      hasVerifiedPreviousCopy &&
      existing.version >= descriptor.version
    ) {
      options.onStageChange?.("ready");
      return {
        contentId,
        version: existing.version,
        sizeBytes: existing.sizeBytes,
        checksumSha256: existing.checksum ?? "",
        itemCount: existing.itemCount,
        reusedExistingCache: true,
        upgradedFromVersion: null,
      };
    }

    // Device Storage Quota Check (Plan §11)
    await this.assertSufficientStorageQuota(descriptor.estimatedSizeBytes ?? 0);

    // Only flip persistent status to `"downloading"` if we don't already have a working older copy
    // so an interrupted v2 upgrade never breaks offline access to an existing verified v1 copy!
    if (!hasVerifiedPreviousCopy) {
      await this.metadataRepo.updateStatus(contentId, "downloading", {
        version: descriptor.version,
        kind: descriptor.kind,
        cachedUrl: descriptor.url,
        lastError: null,
      });
    }

    try {
      options.onStageChange?.("downloading");
      const fetched = await this.fetcher(descriptor.url);
      if (!fetched.ok) {
        throw new OfflineRepositoryError(
          "CONTENT_DOWNLOAD_FAILED",
          `فشل تنزيل المحتوى (${descriptor.title}) برمز حالة HTTP ${fetched.status}.`
        );
      }

      options.onStageChange?.("verifying");
      const verified = await verifyDownloadedContentIntegrity(descriptor, fetched.bytes);

      options.onStageChange?.("storing");
      const defaultContentType =
        descriptor.kind === "audio_asset"
          ? fetched.contentType || "audio/mpeg"
          : "application/json; charset=utf-8";

      await this.cacheBackend.put(bucket, descriptor.url, {
        bytes: fetched.bytes,
        contentType: defaultContentType,
      });

      const upgradedFromVersion =
        hasVerifiedPreviousCopy && existing && existing.version < descriptor.version
          ? existing.version
          : null;

      await this.metadataRepo.updateStatus(contentId, "available", {
        version: descriptor.version,
        downloadedAt: this.nowFn(),
        sizeBytes: verified.sizeBytes,
        checksum: verified.checksumSha256,
        kind: descriptor.kind,
        cachedUrl: descriptor.url,
        itemCount: verified.itemCount,
        lastError: null,
      });

      // Evict obsolete previous version URL from Cache Storage to prevent duplicate copies (Plan §11)
      if (hasVerifiedPreviousCopy && existingUrl && existingUrl !== descriptor.url) {
        await this.cacheBackend.delete(bucket, existingUrl);
      }

      options.onStageChange?.("ready");
      return {
        contentId,
        version: descriptor.version,
        sizeBytes: verified.sizeBytes,
        checksumSha256: verified.checksumSha256,
        itemCount: verified.itemCount,
        reusedExistingCache: false,
        upgradedFromVersion,
      };
    } catch (err) {
      const errorMsg =
        err instanceof Error ? err.message : "فشل تنزيل المحتوى الثابت أو التحقق من سلامته.";

      if (hasVerifiedPreviousCopy && existing) {
        // Keep the working previous offline version intact while recording the upgrade error
        await this.metadataRepo.updateStatus(contentId, "available", {
          lastError: errorMsg,
        });
      } else {
        await this.metadataRepo.updateStatus(contentId, "failed", {
          version: descriptor.version,
          kind: descriptor.kind,
          sizeBytes: 0,
          lastError: errorMsg,
        });
      }

      if (err instanceof OfflineRepositoryError) {
        throw err;
      }
      throw new OfflineRepositoryError("CONTENT_DOWNLOAD_FAILED", errorMsg, err);
    }
  }

  /**
   * Prefetches a catalog of static datasets that permit automatic background caching,
   * automatically skipping any `"audio_asset"` or `autoDownloadAllowed: false` entries.
   */
  async prefetchAllowedCatalog(
    catalog: readonly StaticContentDescriptor[]
  ): Promise<DownloadContentResult[]> {
    const results: DownloadContentResult[] = [];
    for (const item of catalog) {
      const allowed = item.autoDownloadAllowed ?? item.kind !== "audio_asset";
      if (!allowed || item.kind === "audio_asset") {
        continue;
      }
      const res = await this.downloadContent(item, { initiatedByUser: false });
      results.push(res);
    }
    return results;
  }

  /**
   * Reads and verifies a cached JSON dataset offline (Azkar / Quran).
   * If an older verified version (e.g. v1) is installed while offline and v2 is not yet downloaded,
   * returns the verified v1 copy seamlessly.
   */
  async readJsonContent<T = unknown>(
    descriptor: StaticContentDescriptor,
    options: { autoDownloadIfMissing?: boolean } = {}
  ): Promise<{ data: T; version: number; checksum: string }> {
    if (descriptor.kind === "audio_asset") {
      throw new OfflineRepositoryError(
        "VALIDATION_ERROR",
        "لا يمكن قراءة ملف صوتي كبيانات JSON."
      );
    }

    const contentId = descriptor.contentId.trim();
    const bucket = resolveCacheBucketForKind(descriptor.kind);
    let meta = await this.metadataRepo.getById(contentId);
    let cached =
      meta?.status === "available"
        ? await this.cacheBackend.get(bucket, meta.cachedUrl ?? descriptor.url)
        : undefined;

    if (!cached && options.autoDownloadIfMissing) {
      await this.downloadContent(descriptor, { initiatedByUser: true });
      meta = await this.metadataRepo.getById(contentId);
      cached =
        meta?.status === "available"
          ? await this.cacheBackend.get(bucket, meta.cachedUrl ?? descriptor.url)
          : undefined;
    }

    if (!meta || meta.status !== "available" || !cached) {
      throw new OfflineRepositoryError(
        "CONTENT_NOT_AVAILABLE_OFFLINE",
        `المحتوى (${descriptor.title}) غير متاح للعمل بدون إنترنت بعد؛ يرجى تنزيله أولاً.`
      );
    }

    // Verify stored checksum & JSON integrity on read to guard against silent cache corruption
    if (meta.checksum) {
      const actualHash = await computeSha256Hex(cached.bytes);
      if (actualHash !== meta.checksum) {
        await this.cacheBackend.delete(bucket, meta.cachedUrl ?? descriptor.url);
        await this.metadataRepo.updateStatus(contentId, "failed", {
          lastError: "تم اكتشاف تلف في النسخة المحلية المخزنة.",
        });
        throw new OfflineRepositoryError(
          "CONTENT_INTEGRITY_FAILED",
          "النسخة المخزنة محلياً تالفة؛ يرجى إعادة تنزيل المحتوى."
        );
      }
    }

    const isReadingOlderInstalledVersion = meta.version !== descriptor.version;
    const effectiveDescriptor: StaticContentDescriptor = {
      ...descriptor,
      version: meta.version,
      expectedChecksumSha256: meta.checksum ?? descriptor.expectedChecksumSha256,
      expectedItemCount: isReadingOlderInstalledVersion
        ? meta.itemCount
        : descriptor.expectedItemCount,
    };
    const verified = await verifyDownloadedContentIntegrity(
      effectiveDescriptor,
      cached.bytes
    );

    return {
      data: verified.parsedJson as T,
      version: meta.version,
      checksum: verified.checksumSha256,
    };
  }

  /**
   * Deletes a specific downloaded item (e.g. a single Surah audio file) to free device storage.
   */
  async deleteDownloadedContent(contentId: string): Promise<{ freedBytes: number }> {
    const cleaned = contentId.trim();
    const existing = await this.metadataRepo.getById(cleaned);
    if (!existing) {
      return { freedBytes: 0 };
    }

    const bucket = resolveCacheBucketForKind(existing.kind ?? "static_json");
    if (existing.cachedUrl) {
      await this.cacheBackend.delete(bucket, existing.cachedUrl);
    }
    await this.metadataRepo.delete(cleaned);

    return {
      freedBytes: existing.status === "available" ? existing.sizeBytes : 0,
    };
  }

  /**
   * Deletes ALL downloaded audio recitations while keeping core Azkar & Quran JSON datasets intact
   * (Plan §11: "توفير خيار حذف الملفات الصوتية التي تم تنزيلها").
   */
  async purgeDownloadedAudio(): Promise<{ deletedCount: number; freedBytes: number }> {
    const allRecords = await this.metadataRepo.getAll();
    const audioRecords = allRecords.filter(
      (rec) => rec.kind === "audio_asset" || rec.contentId.startsWith("audio:")
    );

    let freedBytes = 0;
    for (const rec of audioRecords) {
      if (rec.status === "available") {
        freedBytes += rec.sizeBytes;
      }
      await this.metadataRepo.delete(rec.contentId);
    }

    await this.cacheBackend.clearCache(RAFIQ_DOWNLOADED_AUDIO_CACHE);

    return {
      deletedCount: audioRecords.length,
      freedBytes,
    };
  }

  /**
   * Returns a complete breakdown of device quota + tracked offline datasets vs audio bytes (Plan §11).
   */
  async getStorageOverview(): Promise<OfflineStorageOverview> {
    const [deviceEstimate, allRecords] = await Promise.all([
      this.storageEstimator(),
      this.metadataRepo.getAll(),
    ]);

    let trackedDatasetBytes = 0;
    let trackedAudioBytes = 0;
    let downloadedDatasetsCount = 0;
    let downloadedAudioCount = 0;

    for (const rec of allRecords) {
      if (rec.status !== "available") continue;
      const isAudio = rec.kind === "audio_asset" || rec.contentId.startsWith("audio:");
      if (isAudio) {
        trackedAudioBytes += rec.sizeBytes;
        downloadedAudioCount += 1;
      } else {
        trackedDatasetBytes += rec.sizeBytes;
        downloadedDatasetsCount += 1;
      }
    }

    return {
      deviceEstimate,
      trackedDatasetBytes,
      trackedAudioBytes,
      totalTrackedOfflineBytes: trackedDatasetBytes + trackedAudioBytes,
      downloadedDatasetsCount,
      downloadedAudioCount,
    };
  }

  private async assertSufficientStorageQuota(estimatedSizeBytes: number): Promise<void> {
    const est = await this.storageEstimator();
    if (
      !est.supported ||
      est.quotaBytes === null ||
      est.quotaBytes <= 0 ||
      est.usageBytes === null
    ) {
      return;
    }

    const remainingBytes = Math.max(0, est.quotaBytes - est.usageBytes);
    const requiredBytes = Math.max(0, estimatedSizeBytes) + this.minStorageHeadroomBytes;

    if (remainingBytes < requiredBytes) {
      throw new OfflineRepositoryError(
        "INSUFFICIENT_DEVICE_STORAGE",
        "مساحة التخزين المتاحة على الجهاز غير كافية لتنزيل هذا المحتوى؛ يمكنك حذف بعض التلاوات الصوتية المُحمّلة لتوفير مساحة."
      );
    }
  }
}

let defaultContentManagerInstance: OfflineContentDownloadManager | null = null;

export function getDefaultContentDownloadManager(): OfflineContentDownloadManager {
  if (!defaultContentManagerInstance) {
    defaultContentManagerInstance = new OfflineContentDownloadManager();
  }
  return defaultContentManagerInstance;
}
