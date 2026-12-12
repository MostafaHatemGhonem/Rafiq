import Dexie, { type DexieOptions, type Table } from "dexie";
import { OfflineRepositoryError } from "../repositories/errors";
import { applyOfflineDatabaseMigrations, OFFLINE_DB_NAME } from "./migrations";
import type {
  AppCacheMetadataRecord,
  HabitLocalEntry,
  PrayerTimesRecord,
  QuranPageRecord,
  QuranSurahRecord,
  SyncMetadataRecord,
  SyncQueueItem,
  UserDataRecord,
} from "./schema";

export class RafiqOfflineDatabase extends Dexie {
  userData!: Table<UserDataRecord, string>;
  syncQueue!: Table<SyncQueueItem, string>;
  syncMetadata!: Table<SyncMetadataRecord, string>;
  appCacheMetadata!: Table<AppCacheMetadataRecord, string>;
  habitEntries!: Table<HabitLocalEntry, string>;
  prayerTimes!: Table<PrayerTimesRecord, string>;
  quranPages!: Table<QuranPageRecord, number>;
  quranSurahs!: Table<QuranSurahRecord, number>;

  constructor(name: string = OFFLINE_DB_NAME, options?: DexieOptions) {
    super(name, options);
    applyOfflineDatabaseMigrations(this);
  }
}

export function isIndexedDbAvailable(): boolean {
  return (
    typeof globalThis !== "undefined" &&
    typeof globalThis.indexedDB !== "undefined" &&
    globalThis.indexedDB !== null
  );
}

let browserDbInstance: RafiqOfflineDatabase | null = null;

/**
 * SSR-safe lazy singleton accessor for the client-side IndexedDB instance.
 * Must only be invoked inside Client Components, event handlers, hooks, or client services.
 */
export function getOfflineDb(): RafiqOfflineDatabase {
  if (!isIndexedDbAvailable()) {
    throw new OfflineRepositoryError(
      "SSR_UNAVAILABLE",
      "IndexedDB غير متاح على الخادم (SSR). يجب استدعاء طبقة البيانات المحلية داخل المتصفح فقط."
    );
  }
  if (!browserDbInstance) {
    browserDbInstance = new RafiqOfflineDatabase();
  }
  return browserDbInstance;
}

/** Reset singleton reference (used strictly in automated test teardown). */
export async function resetOfflineDbSingletonForTests(): Promise<void> {
  if (browserDbInstance) {
    browserDbInstance.close();
    browserDbInstance = null;
  }
}

export interface StorageEstimateSummary {
  supported: boolean;
  usageBytes: number | null;
  quotaBytes: number | null;
  usageRatio: number | null;
}

/** Inspect device storage quota via StorageManager API (Plan §11). */
export async function estimateDeviceStorage(): Promise<StorageEstimateSummary> {
  if (
    typeof navigator === "undefined" ||
    !navigator.storage ||
    typeof navigator.storage.estimate !== "function"
  ) {
    return { supported: false, usageBytes: null, quotaBytes: null, usageRatio: null };
  }
  try {
    const est = await navigator.storage.estimate();
    const usage = est.usage ?? null;
    const quota = est.quota ?? null;
    const ratio = usage !== null && quota && quota > 0 ? usage / quota : null;
    return { supported: true, usageBytes: usage, quotaBytes: quota, usageRatio: ratio };
  } catch {
    return { supported: false, usageBytes: null, quotaBytes: null, usageRatio: null };
  }
}

/** Request browser persistent storage protection against automatic eviction (Plan §11). */
export async function requestPersistentStorage(): Promise<boolean> {
  if (
    typeof navigator === "undefined" ||
    !navigator.storage ||
    typeof navigator.storage.persist !== "function"
  ) {
    return false;
  }
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
