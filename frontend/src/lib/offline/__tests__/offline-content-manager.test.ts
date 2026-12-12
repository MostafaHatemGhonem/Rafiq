import "fake-indexeddb/auto";
import fs from "node:fs";
import path from "node:path";
import Dexie from "dexie";
import { afterEach, describe, expect, it } from "vitest";
import {
  CORE_AZKAR_CONTENT_V1,
  createSurahAudioDescriptor,
  MemoryContentCacheBackend,
  OfflineContentDownloadManager,
  purgeUserScopedLocalData,
  QURAN_INDEX_CONTENT_V1,
  RAFIQ_STATIC_DATASETS_CACHE,
  RafiqOfflineDatabase,
  type StaticContentDescriptor,
  UserDataRepository,
} from "../index";

let activeDbs: Dexie[] = [];

function createIsolatedTestDb(nameSuffix: string): RafiqOfflineDatabase {
  const name = `RafiqContentTestDB_${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${nameSuffix}`;
  const db = new RafiqOfflineDatabase(name);
  activeDbs.push(db);
  return db;
}

afterEach(async () => {
  for (const db of activeDbs) {
    db.close();
    await Dexie.delete(db.name);
  }
  activeDbs = [];
});

function readPublicAssetBytes(relativeUrl: string): Uint8Array {
  const cleanRel = relativeUrl.replace(/^\/+/, "");
  const fullPath = path.resolve(process.cwd(), "public", cleanRel);
  return new Uint8Array(fs.readFileSync(fullPath));
}

describe("Offline Data Layer — Phase 5 (Static Content Management, Versioning, Integrity & Storage)", () => {
  it("downloads, verifies completeness of shipped Azkar & 114-Surah Quran datasets, and serves them offline without touching SyncQueue", async () => {
    const db = createIsolatedTestDb("real-datasets");
    const cacheBackend = new MemoryContentCacheBackend();
    let fetchCalls = 0;

    const manager = new OfflineContentDownloadManager({
      db,
      cacheBackend,
      minStorageHeadroomBytes: 0,
      fetcher: async (url) => {
        fetchCalls += 1;
        return {
          ok: true,
          status: 200,
          contentType: "application/json; charset=utf-8",
          bytes: readPublicAssetBytes(url),
        };
      },
    });

    const results = await manager.prefetchAllowedCatalog([
      CORE_AZKAR_CONTENT_V1,
      QURAN_INDEX_CONTENT_V1,
    ]);

    expect(results).toHaveLength(2);
    expect(fetchCalls).toBe(2);
    // Core architectural rule: Static datasets NEVER enter SyncQueue!
    expect(await db.syncQueue.count()).toBe(0);

    const quranStatus = await manager.inspectContentStatus(QURAN_INDEX_CONTENT_V1);
    expect(quranStatus.status).toBe("available");
    expect(quranStatus.isAvailableOffline).toBe(true);
    expect(quranStatus.installedVersion).toBe(1);
    expect(quranStatus.isUpdateAvailable).toBe(false);

    const quranRead = await manager.readJsonContent<{
      totalSurahs: number;
      totalAyahs: number;
      surahs: Array<{ number: number; arabicName: string; ayahCount: number }>;
    }>(QURAN_INDEX_CONTENT_V1);

    expect(quranRead.version).toBe(1);
    expect(quranRead.data.totalSurahs).toBe(114);
    expect(quranRead.data.totalAyahs).toBe(6236);
    expect(quranRead.data.surahs[0].arabicName).toBe("الفاتحة");
    expect(quranRead.data.surahs[113].arabicName).toBe("الناس");

    // Survives user logout purge completely unscathed (Plan §8 & §9)
    const userRepo = new UserDataRepository("user-ahmed", db);
    await userRepo.setValue("theme", "dark");
    await purgeUserScopedLocalData("user-ahmed", { discardUnsyncedQueue: true }, db);

    const afterLogout = await manager.inspectContentStatus(QURAN_INDEX_CONTENT_V1);
    expect(afterLogout.isAvailableOffline).toBe(true);
  });

  it("rejects truncated/incomplete Quran downloads and SHA-256 mismatches before marking content available", async () => {
    const db = createIsolatedTestDb("integrity-reject");
    const cacheBackend = new MemoryContentCacheBackend();

    // Case 1: Truncated Quran JSON (only 2 Surahs instead of 114)
    const truncatedQuranBytes = new TextEncoder().encode(
      JSON.stringify({
        contentId: "quran-index",
        version: 1,
        surahs: [
          { number: 1, arabicName: "الفاتحة", ayahCount: 7 },
          { number: 2, arabicName: "البقرة", ayahCount: 286 },
        ],
      })
    );

    const manager = new OfflineContentDownloadManager({
      db,
      cacheBackend,
      minStorageHeadroomBytes: 0,
      fetcher: async () => ({
        ok: true,
        status: 200,
        contentType: "application/json",
        bytes: truncatedQuranBytes,
      }),
    });

    await expect(manager.downloadContent(QURAN_INDEX_CONTENT_V1)).rejects.toMatchObject({
      code: "CONTENT_INTEGRITY_FAILED",
    });

    const report = await manager.inspectContentStatus(QURAN_INDEX_CONTENT_V1);
    expect(report.isAvailableOffline).toBe(false);
    expect(report.status).toBe("failed");
    expect(
      await cacheBackend.has(RAFIQ_STATIC_DATASETS_CACHE, QURAN_INDEX_CONTENT_V1.url)
    ).toBe(false);

    // Case 2: SHA-256 mismatch
    const pinnedAzkar: StaticContentDescriptor = {
      ...CORE_AZKAR_CONTENT_V1,
      expectedChecksumSha256:
        "0000000000000000000000000000000000000000000000000000000000000000",
    };
    const badHashManager = new OfflineContentDownloadManager({
      db,
      cacheBackend,
      minStorageHeadroomBytes: 0,
      fetcher: async (url) => ({
        ok: true,
        status: 200,
        contentType: "application/json",
        bytes: readPublicAssetBytes(url),
      }),
    });

    await expect(badHashManager.downloadContent(pinnedAzkar)).rejects.toMatchObject({
      code: "CONTENT_INTEGRITY_FAILED",
    });
  });

  it("deduplicates concurrent downloads, preserves working v1 on failed v2 upgrade, and evicts v1 after v2 succeeds", async () => {
    const db = createIsolatedTestDb("version-upgrade");
    const cacheBackend = new MemoryContentCacheBackend();
    let fetchCount = 0;
    let shouldCorruptV2 = true;

    const azkarV1: StaticContentDescriptor = {
      contentId: "azkar-pack",
      kind: "azkar_json",
      title: "حزمة الأذكار",
      version: 1,
      url: "/content/azkar-pack.v1.json",
      expectedItemCount: 1,
    };

    const azkarV2: StaticContentDescriptor = {
      ...azkarV1,
      version: 2,
      url: "/content/azkar-pack.v2.json",
      expectedItemCount: 2,
    };

    const v1Payload = new TextEncoder().encode(
      JSON.stringify({
        contentId: "azkar-pack",
        version: 1,
        items: [{ id: "z1", category: "morning", arabicText: "سبحان الله وبحمده" }],
      })
    );

    const validV2Payload = new TextEncoder().encode(
      JSON.stringify({
        contentId: "azkar-pack",
        version: 2,
        items: [
          { id: "z1", category: "morning", arabicText: "سبحان الله وبحمده" },
          { id: "z2", category: "evening", arabicText: "سبحان الله العظيم" },
        ],
      })
    );

    const manager = new OfflineContentDownloadManager({
      db,
      cacheBackend,
      minStorageHeadroomBytes: 0,
      fetcher: async (url) => {
        fetchCount += 1;
        await new Promise((r) => setTimeout(r, 15));
        if (url.includes(".v1.")) {
          return { ok: true, status: 200, contentType: "application/json", bytes: v1Payload };
        }
        return {
          ok: true,
          status: 200,
          contentType: "application/json",
          bytes: shouldCorruptV2 ? new TextEncoder().encode("{broken-json") : validV2Payload,
        };
      },
    });

    // 1. Concurrent downloads of v1 deduplicate into ONE network fetch
    const [dlA, dlB] = await Promise.all([
      manager.downloadContent(azkarV1),
      manager.downloadContent(azkarV1),
    ]);
    expect(fetchCount).toBe(1);
    expect(dlA.version).toBe(1);
    expect(dlB.version).toBe(1);

    // Calling downloadContent(v1) again reuses cache with zero network requests
    const cachedRepeat = await manager.downloadContent(azkarV1);
    expect(cachedRepeat.reusedExistingCache).toBe(true);
    expect(fetchCount).toBe(1);

    // 2. Inspecting against v2 reports `update_available` while still available offline
    const beforeUpgrade = await manager.inspectContentStatus(azkarV2);
    expect(beforeUpgrade.status).toBe("update_available");
    expect(beforeUpgrade.installedVersion).toBe(1);
    expect(beforeUpgrade.isUpdateAvailable).toBe(true);
    expect(beforeUpgrade.isAvailableOffline).toBe(true);

    // 3. Corrupted v2 upgrade fails WITHOUT destroying working v1 offline copy!
    await expect(manager.downloadContent(azkarV2)).rejects.toMatchObject({
      code: "CONTENT_INTEGRITY_FAILED",
    });
    const offlineFallbackRead = await manager.readJsonContent<{ items: unknown[] }>(azkarV2);
    expect(offlineFallbackRead.version).toBe(1);
    expect(offlineFallbackRead.data.items).toHaveLength(1);

    // 4. Healthy v2 upgrade succeeds and evicts old v1 URL from Cache Storage (no duplicates!)
    shouldCorruptV2 = false;
    const upgraded = await manager.downloadContent(azkarV2);
    expect(upgraded.version).toBe(2);
    expect(upgraded.upgradedFromVersion).toBe(1);
    expect(await cacheBackend.has(RAFIQ_STATIC_DATASETS_CACHE, azkarV1.url)).toBe(false);
    expect(await cacheBackend.has(RAFIQ_STATIC_DATASETS_CACHE, azkarV2.url)).toBe(true);
  });

  it("enforces audio recitation download consent, supports audio-only deletion, and guards low device storage", async () => {
    const db = createIsolatedTestDb("audio-and-quota");
    const cacheBackend = new MemoryContentCacheBackend();

    const fatihahAudio = createSurahAudioDescriptor({
      reciterId: "alafasy",
      reciterNameAr: "مشاري العفاسي",
      surahNumber: 1,
      surahNameAr: "الفاتحة",
      audioUrl: "https://cdn.rafiq.example/audio/alafasy/001.mp3",
      estimatedSizeBytes: 4_096,
    });

    const fakeMp3Bytes = new Uint8Array(4_096);
    fakeMp3Bytes.fill(0x49); // Non-HTML binary audio payload

    let simulatedQuotaBytes = 50 * 1024 * 1024; // 50 MB
    let simulatedUsageBytes = 5 * 1024 * 1024; // 5 MB

    const manager = new OfflineContentDownloadManager({
      db,
      cacheBackend,
      minStorageHeadroomBytes: 2 * 1024 * 1024,
      storageEstimator: async () => ({
        supported: true,
        usageBytes: simulatedUsageBytes,
        quotaBytes: simulatedQuotaBytes,
        usageRatio: simulatedUsageBytes / simulatedQuotaBytes,
      }),
      fetcher: async (url) => ({
        ok: true,
        status: 200,
        contentType: url.endsWith(".mp3") ? "audio/mpeg" : "application/json",
        bytes: url.endsWith(".mp3") ? fakeMp3Bytes : readPublicAssetBytes(url),
      }),
    });

    // 1. Background / non-user-initiated audio download MUST be blocked (Plan §11)
    await expect(
      manager.downloadContent(fatihahAudio, { initiatedByUser: false })
    ).rejects.toMatchObject({
      code: "AUDIO_AUTO_DOWNLOAD_FORBIDDEN",
    });

    // `prefetchAllowedCatalog` skips audio automatically while downloading Azkar JSON
    const prefetched = await manager.prefetchAllowedCatalog([
      CORE_AZKAR_CONTENT_V1,
      fatihahAudio,
    ]);
    expect(prefetched).toHaveLength(1);
    expect(prefetched[0].contentId).toBe(CORE_AZKAR_CONTENT_V1.contentId);

    // 2. Explicit user-initiated audio download succeeds
    const audioRes = await manager.downloadContent(fatihahAudio, {
      initiatedByUser: true,
    });
    expect(audioRes.sizeBytes).toBe(4_096);

    let overview = await manager.getStorageOverview();
    expect(overview.downloadedDatasetsCount).toBe(1);
    expect(overview.downloadedAudioCount).toBe(1);
    expect(overview.trackedAudioBytes).toBe(4_096);

    // 3. Purging downloaded audio frees audio bytes while keeping Azkar JSON untouched!
    const purged = await manager.purgeDownloadedAudio();
    expect(purged.deletedCount).toBe(1);
    expect(purged.freedBytes).toBe(4_096);

    overview = await manager.getStorageOverview();
    expect(overview.downloadedAudioCount).toBe(0);
    expect(overview.downloadedDatasetsCount).toBe(1);
    expect((await manager.inspectContentStatus(CORE_AZKAR_CONTENT_V1)).isAvailableOffline).toBe(
      true
    );

    // 4. Low device storage headroom blocks new downloads safely
    simulatedQuotaBytes = 10 * 1024 * 1024;
    simulatedUsageBytes = 9 * 1024 * 1024; // Only 1 MB left (< 2 MB headroom)
    await expect(
      manager.downloadContent(fatihahAudio, { initiatedByUser: true })
    ).rejects.toMatchObject({
      code: "INSUFFICIENT_DEVICE_STORAGE",
    });
  });
});
