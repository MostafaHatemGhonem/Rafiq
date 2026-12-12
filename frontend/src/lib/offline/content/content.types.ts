import type { StorageEstimateSummary } from "../db/database";
import type { StaticContentKind } from "../db/schema";

export const RAFIQ_STATIC_DATASETS_CACHE = "rafiq-offline-datasets-v1";
export const RAFIQ_DOWNLOADED_AUDIO_CACHE = "rafiq-offline-audio-v1";

/** Minimum remaining storage cushion (8 MB) required before starting a new download (Plan §11). */
export const MIN_STORAGE_HEADROOM_BYTES = 8 * 1024 * 1024;

export interface StaticContentDescriptor {
  contentId: string;
  kind: StaticContentKind;
  title: string;
  version: number;
  url: string;
  estimatedSizeBytes?: number;
  expectedChecksumSha256?: string;
  expectedItemCount?: number;
  expectedTotalAyahs?: number;
  minBytes?: number;
  /**
   * Whether background/startup prefetching is permitted.
   * Audio recitations (`audio_asset`) default to `false` per Plan §11
   * ("عدم تحميل التلاوات الصوتية تلقائياً").
   */
  autoDownloadAllowed?: boolean;
}

export type ResolvedContentStatus =
  | "not_downloaded"
  | "downloading"
  | "available"
  | "update_available"
  | "failed";

export interface ContentAvailabilityReport {
  contentId: string;
  kind: StaticContentKind;
  targetVersion: number;
  installedVersion: number | null;
  status: ResolvedContentStatus;
  isAvailableOffline: boolean;
  isUpdateAvailable: boolean;
  sizeBytes: number;
  downloadedAt: number | null;
  checksum: string | null;
  lastError: string | null;
}

export interface DownloadContentOptions {
  /**
   * Must be `true` when downloading `"audio_asset"` items (Plan §11).
   */
  initiatedByUser?: boolean;
  /**
   * Re-downloads and re-verifies even if `installedVersion >= descriptor.version`.
   */
  forceRedownload?: boolean;
  onStageChange?: (
    stage: "checking" | "downloading" | "verifying" | "storing" | "ready"
  ) => void;
}

export interface DownloadContentResult {
  contentId: string;
  version: number;
  sizeBytes: number;
  checksumSha256: string;
  itemCount?: number;
  reusedExistingCache: boolean;
  upgradedFromVersion: number | null;
}

export interface OfflineStorageOverview {
  deviceEstimate: StorageEstimateSummary;
  trackedDatasetBytes: number;
  trackedAudioBytes: number;
  totalTrackedOfflineBytes: number;
  downloadedDatasetsCount: number;
  downloadedAudioCount: number;
}

export interface CachedPayloadSnapshot {
  bytes: Uint8Array;
  contentType: string;
}

export interface ContentCacheBackend {
  has(cacheName: string, url: string): Promise<boolean>;
  get(cacheName: string, url: string): Promise<CachedPayloadSnapshot | undefined>;
  put(cacheName: string, url: string, payload: CachedPayloadSnapshot): Promise<void>;
  delete(cacheName: string, url: string): Promise<boolean>;
  clearCache(cacheName: string): Promise<void>;
}

export type ContentFetcher = (url: string) => Promise<{
  ok: boolean;
  status: number;
  contentType: string;
  bytes: Uint8Array;
}>;
