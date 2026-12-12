import type Dexie from "dexie";

export const OFFLINE_DB_NAME = "RafiqOfflineDB";
export const CURRENT_OFFLINE_SCHEMA_VERSION = 5;

/**
 * Forward-only Dexie schema migration history (Plan §3 & §12).
 *
 * Architectural Rule:
 * NEVER mutate an already-released `db.version(n)` definition.
 * Always append `db.version(n + 1).stores(...).upgrade(...)` so existing client IndexedDB
 * stores migrate cleanly without data loss.
 */
export function applyOfflineDatabaseMigrations(db: Dexie): void {
  // v1: Core Offline Data Layer foundation tables
  db.version(1).stores({
    userData: "id, userId, [userId+key], syncState, updatedAt",
    syncQueue:
      "id, userId, status, [userId+status], idempotencyKey, [userId+entity+entityId], nextRetryAt, createdAt",
    syncMetadata: "key, userId, [userId+scope]",
    appCacheMetadata: "contentId, status, version",
  });

  // v2: Pilot offline habit/worship check-in table + default serverRevision backfill
  db.version(2)
    .stores({
      habitEntries:
        "id, userId, [userId+date], [userId+goalKey+date], syncState, updatedAt",
    })
    .upgrade(async (tx) => {
      await tx
        .table("userData")
        .toCollection()
        .modify((record: Record<string, unknown>) => {
          if (record.serverRevision === undefined) {
            record.serverRevision = null;
          }
          if (record.syncState === undefined) {
            record.syncState = "synced";
          }
        });
    });

  // v3: Device-local prayer times cache (not synchronized to the server)
  db.version(3).stores({
    prayerTimes: "id, date, [date+latitude+longitude+method+school]",
  });

  // v4: Device-local Quran surah text cache (not synchronized to the server)
  db.version(4).stores({
    quranSurahs: "number",
  });

  // v5: Device-local Quran mushaf pages (not synchronized to the server)
  db.version(5).stores({
    quranPages: "number",
  });
}
