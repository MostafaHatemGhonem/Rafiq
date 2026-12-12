import type {
  ConflictStrategy,
  LocalSyncState,
  SyncEntityName,
  SyncOperation,
  SyncQueueStatus,
} from "../sync/sync.types";

/**
 * Reserved scope identifier for unauthenticated Guest usage (Plan §8).
 * Guest records are persisted locally (`syncState = "local_only"`) and never enter `sync_queue`.
 */
export const GUEST_USER_ID = "__guest__";

export interface UserDataRecord<TValue = unknown> {
  /** Composite deterministic key: `${userId}:${key}` */
  id: string;
  userId: string;
  key: string;
  value: TValue;
  updatedAt: number;
  localVersion: number;
  serverRevision: number | null;
  syncState: LocalSyncState;
}

export interface SyncQueueItem {
  id: string;
  userId: string;
  entity: SyncEntityName;
  entityId: string;
  operation: SyncOperation;
  payload: Record<string, unknown>;
  idempotencyKey: string;
  conflictStrategy: ConflictStrategy;
  baseServerRevision: number | null;
  clientUpdatedAt: number;
  createdAt: number;
  attempts: number;
  maxAttempts: number;
  nextRetryAt: number;
  lastError: string | null;
  status: SyncQueueStatus;
}

export interface SyncMetadataRecord {
  /** Composite key: `${userId}:${scope}` */
  key: string;
  userId: string;
  scope: string;
  lastSyncedAt: number | null;
  lastServerRevision: number;
  cursor?: string;
}

export type CachedContentStatus = "available" | "downloading" | "failed";

export type StaticContentKind =
  | "azkar_json"
  | "quran_json"
  | "audio_asset"
  | "static_json";

/**
 * Static content metadata (Plan §3 & §9).
 * Intentionally device-scoped (NO `userId`) so shared static datasets (Azkar, Quran JSON)
 * survive user logout and are never duplicated across accounts on the same device.
 */
export interface AppCacheMetadataRecord {
  contentId: string;
  version: number;
  downloadedAt: number;
  sizeBytes: number;
  checksum?: string;
  kind?: StaticContentKind;
  cachedUrl?: string;
  itemCount?: number;
  lastError?: string | null;
  status: CachedContentStatus;
}

/**
 * Pilot feature table (`habit_entries`) added via Schema Migration v2 (Plan §15 recommendation)
 * to validate the entire Offline Data Layer end-to-end before building Quran & Azkar features.
 */
export interface HabitLocalEntry {
  /** Composite deterministic key: `${userId}:${goalKey}:${date}` */
  id: string;
  userId: string;
  goalKey: string;
  date: string; // YYYY-MM-DD
  completed: boolean;
  achievedValue: number;
  notes: string;
  updatedAt: number;
  serverRevision: number | null;
  syncState: LocalSyncState;
}
