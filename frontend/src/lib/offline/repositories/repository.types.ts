import type {
  AppCacheMetadataRecord,
  CachedContentStatus,
  HabitLocalEntry,
  SyncMetadataRecord,
  UserDataRecord,
} from "../db/schema";

/**
 * Core generic Repository contract (Plan §4).
 * Feature-specific domain operations live in dedicated sub-interfaces below
 * rather than bloating this base contract.
 */
export interface Repository<T, ID = string> {
  getById(id: ID): Promise<T | undefined>;
  getAll(): Promise<T[]>;
  save(data: T): Promise<void>;
  delete(id: ID): Promise<void>;
}

export interface SetUserDataOptions {
  /** Whether this key should synchronize to the server when authenticated (default: `true`). */
  syncToServer?: boolean;
}

export interface UserDataRepositoryContract extends Repository<UserDataRecord, string> {
  getValue<TValue = unknown>(key: string): Promise<TValue | undefined>;
  getRecord<TValue = unknown>(key: string): Promise<UserDataRecord<TValue> | undefined>;
  setValue<TValue = unknown>(
    key: string,
    value: TValue,
    options?: SetUserDataOptions
  ): Promise<UserDataRecord<TValue>>;
  removeKey(key: string, options?: SetUserDataOptions): Promise<void>;
  applyServerRecord<TValue = unknown>(params: {
    key: string;
    value: TValue;
    serverRevision: number;
    updatedAt?: number;
  }): Promise<UserDataRecord<TValue>>;
  applyServerDeletion(params: { key: string; serverRevision: number }): Promise<void>;
}

export interface SyncMetadataRepositoryContract {
  getScopeMetadata(scope: string): Promise<SyncMetadataRecord | undefined>;
  saveCursor(params: {
    scope: string;
    lastSyncedAt: number;
    lastServerRevision: number;
    cursor?: string;
  }): Promise<SyncMetadataRecord>;
  resetScope(scope: string): Promise<void>;
}

export interface ContentMetadataRepositoryContract
  extends Repository<AppCacheMetadataRecord, string> {
  isContentReady(contentId: string, minimumVersion?: number): Promise<boolean>;
  updateStatus(
    contentId: string,
    status: CachedContentStatus,
    patch?: Partial<Omit<AppCacheMetadataRecord, "contentId" | "status">>
  ): Promise<AppCacheMetadataRecord>;
}

export interface CompleteHabitInput {
  goalKey: string;
  date: string; // YYYY-MM-DD
  completed: boolean;
  achievedValue?: number;
  notes?: string;
}

export interface HabitOfflineRepositoryContract extends Repository<HabitLocalEntry, string> {
  getForDate(date: string): Promise<HabitLocalEntry[]>;
  getByGoalAndDate(goalKey: string, date: string): Promise<HabitLocalEntry | undefined>;
  recordHabitCheck(input: CompleteHabitInput): Promise<HabitLocalEntry>;
  applyServerHabitSnapshot(params: {
    goalKey: string;
    date: string;
    completed: boolean;
    achievedValue: number;
    notes?: string;
    serverRevision: number;
    updatedAt?: number;
  }): Promise<HabitLocalEntry>;
}
