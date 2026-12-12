// Database & User Scope (Phase 1)
export {
  estimateDeviceStorage,
  getOfflineDb,
  isIndexedDbAvailable,
  RafiqOfflineDatabase,
  requestPersistentStorage,
  resetOfflineDbSingletonForTests,
  type StorageEstimateSummary,
} from "./db/database";
export {
  applyOfflineDatabaseMigrations,
  CURRENT_OFFLINE_SCHEMA_VERSION,
  OFFLINE_DB_NAME,
} from "./db/migrations";
export {
  type AppCacheMetadataRecord,
  type CachedContentStatus,
  GUEST_USER_ID,
  type HabitLocalEntry,
  type PrayerTimesRecord,
  type QuranPageRecord,
  type QuranSurahRecord,
  type StaticContentKind,
  type SyncMetadataRecord,
  type SyncQueueItem,
  type UserDataRecord,
} from "./db/schema";
export {
  assertRecordBelongsToUser,
  inspectUserUnsyncedOperations,
  type PurgeUserLocalDataOptions,
  purgeUserScopedLocalData,
  type ResolvedUserScope,
  resolveUserScope,
  type UserLogoutInspection,
} from "./db/user-scope";

// Repositories (Phase 2)
export { UserScopedDexieRepository } from "./repositories/base.repository";
export { ContentMetadataRepository } from "./repositories/content-metadata.repository";
export {
  type OfflineErrorCode,
  OfflineRepositoryError,
} from "./repositories/errors";
export { HabitCheckRepository } from "./repositories/habit-check.repository";
export type {
  CompleteHabitInput,
  ContentMetadataRepositoryContract,
  HabitOfflineRepositoryContract,
  Repository,
  SetUserDataOptions,
  SyncMetadataRepositoryContract,
  UserDataRepositoryContract,
} from "./repositories/repository.types";
export { SyncMetadataRepository } from "./repositories/sync-metadata.repository";
export { UserDataRepository } from "./repositories/user-data.repository";

// Sync Engine, Outbox Queue, Locking & Conflict Resolution (Phase 3)
export { SyncConflictResolver } from "./sync/conflict-resolver";
export {
  createDefaultHttpSyncTransport,
  getDefaultSyncEngine,
  resetDefaultSyncEngineForTests,
  SyncEngine,
  type SyncEngineListener,
  type SyncEngineOptions,
  type SyncNowOptions,
} from "./sync/sync-engine";
export {
  isUserSyncLocked,
  type SyncLockResult,
  withUserSyncLock,
} from "./sync/sync-lock";
export {
  type BackoffOptions,
  computeExponentialBackoffMs,
  SyncQueueManager,
  type SyncQueueStats,
} from "./sync/sync-queue";
export {
  BASE_RETRY_DELAY_MS,
  type ConflictStrategy,
  DEFAULT_MAX_SYNC_ATTEMPTS,
  DEFAULT_SYNC_BATCH_SIZE,
  type EnqueueOutboxInput,
  GLOBAL_SYNC_SCOPE,
  type LocalSyncState,
  MAX_RETRY_DELAY_MS,
  MAX_SYNC_BATCH_SIZE,
  MAX_SYNC_QUEUE_ITEMS_PER_USER,
  STALE_PROCESSING_TIMEOUT_MS,
  type SyncedEntityRecordWire,
  type SyncedHabitEntryWire,
  type SyncedUserDataWire,
  type SyncEngineSnapshot,
  type SyncEntityName,
  type SyncOperation,
  type SyncPullResponse,
  type SyncPushItemResult,
  type SyncPushItemStatus,
  type SyncPushOperationWire,
  type SyncPushRequest,
  type SyncPushResponse,
  type SyncQueueStatus,
  type SyncRunSkipReason,
  type SyncRunSummary,
  type SyncSessionInfo,
  type SyncTransport,
} from "./sync/sync.types";

// PWA & Service Worker Caching Policies (Phase 4)
export {
  buildRafiqRuntimeCaching,
  type ClassifyRequestInput,
  classifyServiceWorkerRequest,
  isPrayerTimesEndpoint,
  isPrivateOrUserApiRequest,
  RAFIQ_CACHE_NAMES,
  type SwRequestCategory,
} from "./pwa/caching-policy";

// Offline Static Content Management, Versioning & Download Manager (Phase 5)
export {
  BrowserCacheApiBackend,
  createDefaultContentCacheBackend,
  isBrowserCacheApiAvailable,
  MemoryContentCacheBackend,
  resolveCacheBucketForKind,
} from "./content/content-cache-storage";
export {
  CORE_AZKAR_CONTENT_V2,
  createSurahAudioDescriptor,
  DEFAULT_STATIC_CONTENT_CATALOG,
  QURAN_INDEX_CONTENT_V1,
} from "./content/content-registry";
export {
  type CachedPayloadSnapshot,
  type ContentAvailabilityReport,
  type ContentCacheBackend,
  type ContentFetcher,
  type DownloadContentOptions,
  type DownloadContentResult,
  MIN_STORAGE_HEADROOM_BYTES,
  type OfflineStorageOverview,
  RAFIQ_DOWNLOADED_AUDIO_CACHE,
  RAFIQ_STATIC_DATASETS_CACHE,
  type ResolvedContentStatus,
  type StaticContentDescriptor,
} from "./content/content.types";
export {
  defaultBrowserContentFetcher,
  getDefaultContentDownloadManager,
  OfflineContentDownloadManager,
  type OfflineContentDownloadManagerOptions,
} from "./content/download-manager";
export {
  computeSha256Hex,
  type VerifiedContentSummary,
  verifyDownloadedContentIntegrity,
} from "./content/integrity-verifier";

// Network Awareness & Sync Triggers (Phase 6 — pure non-React exports; React provider lives at `./network/network-provider`)
export type { NetworkContextValue } from "./network/network-provider";
export {
  deriveSyncUiState,
  emitOutboxChanged,
  type NetworkStatusSnapshot,
  NetworkSyncCoordinator,
  type NetworkSyncCoordinatorOptions,
  onOutboxChanged,
  type OutboxChangedListener,
  type SyncUiState,
} from "./network/network-status";
