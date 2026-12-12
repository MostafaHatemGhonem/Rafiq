export type SyncOperation = "create" | "update" | "delete" | "upsert";

export type SyncQueueStatus = "pending" | "processing" | "failed";

/**
 * Per-entity conflict resolution policy (Plan §6):
 * - `server_revision_lww`: Server issues monotonic `serverRevision`; latest revision wins
 *   (used for reading positions, user settings, and mutable state).
 * - `idempotent_upsert`: Event carries deterministic `idempotencyKey`; server deduplicates
 *   (used for Dhikr completions, Prayer check-ins, and habit completions).
 */
export type ConflictStrategy = "server_revision_lww" | "idempotent_upsert";

export type SyncEntityName =
  | "user_data"
  | "habit_entry"
  | "prayer_record"
  | "quran_progress"
  | "dhikr_session"
  | (string & {});

export type LocalSyncState = "synced" | "pending" | "local_only";

export const MAX_SYNC_QUEUE_ITEMS_PER_USER = 2000;
export const DEFAULT_MAX_SYNC_ATTEMPTS = 8;
export const DEFAULT_SYNC_BATCH_SIZE = 25;
export const MAX_SYNC_BATCH_SIZE = 50;
export const BASE_RETRY_DELAY_MS = 1_500;
export const MAX_RETRY_DELAY_MS = 5 * 60 * 1_000;
export const STALE_PROCESSING_TIMEOUT_MS = 60_000;
export const GLOBAL_SYNC_SCOPE = "global";

export interface EnqueueOutboxInput {
  userId: string;
  entity: SyncEntityName;
  entityId: string;
  operation: SyncOperation;
  payload: Record<string, unknown>;
  idempotencyKey: string;
  conflictStrategy: ConflictStrategy;
  baseServerRevision?: number | null;
  clientUpdatedAt?: number;
}

// ============================================================================
// Wire Contracts: Client Sync Engine <-> Next.js `/api/v1/sync/{push,pull}`
// ============================================================================

export interface SyncPushOperationWire {
  id: string;
  entity: SyncEntityName;
  entityId: string;
  operation: SyncOperation;
  payload: Record<string, unknown>;
  idempotencyKey: string;
  conflictStrategy: ConflictStrategy;
  baseServerRevision: number | null;
  clientUpdatedAt: number;
}

export type SyncPushItemStatus =
  | "applied"
  | "duplicate_ignored"
  | "conflict_resolved"
  | "rejected_permanent";

export interface SyncedUserDataWire {
  kind: "user_data";
  key: string;
  value: unknown;
  isDeleted: boolean;
  serverRevision: number;
  updatedAt: number;
}

export interface SyncedHabitEntryWire {
  kind: "habit_entry";
  goalKey: string;
  date: string;
  completed: boolean;
  achievedValue: number;
  notes: string;
  serverRevision: number;
  updatedAt: number;
}

export type SyncedEntityRecordWire = SyncedUserDataWire | SyncedHabitEntryWire;

export interface SyncPushItemResult {
  id: string;
  idempotencyKey: string;
  entity: SyncEntityName;
  entityId: string;
  status: SyncPushItemStatus;
  winner?: "client" | "server";
  serverRevision: number;
  serverRecord?: SyncedEntityRecordWire;
  errorDetail?: string;
}

export interface SyncPushRequest {
  operations: SyncPushOperationWire[];
}

export interface SyncPushResponse {
  results: SyncPushItemResult[];
  latestServerRevision: number;
  serverTimestamp: number;
}

export interface SyncPullResponse {
  sinceRevision: number;
  latestServerRevision: number;
  serverTimestamp: number;
  userData: SyncedUserDataWire[];
  habitEntries: SyncedHabitEntryWire[];
}

export interface SyncTransport {
  push(request: SyncPushRequest): Promise<SyncPushResponse>;
  pull(sinceRevision: number): Promise<SyncPullResponse>;
}

export interface SyncSessionInfo {
  userId: string | null;
  isAuthenticated: boolean;
}

export interface SyncEngineSnapshot {
  userId: string;
  isSyncing: boolean;
  pendingCount: number;
  failedCount: number;
  lastSyncedAt: number | null;
  lastServerRevision: number;
  lastError: string | null;
}

export type SyncRunSkipReason =
  | "unauthenticated"
  | "guest_user"
  | "locked"
  | "ssr_unavailable";

export interface SyncRunSummary {
  executed: boolean;
  skippedReason?: SyncRunSkipReason;
  pushedCount: number;
  appliedCount: number;
  conflictCount: number;
  duplicateCount: number;
  rejectedCount: number;
  failedCount: number;
  pulledCount: number;
  latestServerRevision: number;
}
