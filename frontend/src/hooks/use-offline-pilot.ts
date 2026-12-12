"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  type ContentAvailabilityReport,
  CORE_AZKAR_CONTENT_V1,
  getDefaultContentDownloadManager,
  HabitCheckRepository,
  type HabitLocalEntry,
  isIndexedDbAvailable,
  type OfflineStorageOverview,
  QURAN_INDEX_CONTENT_V1,
  UserDataRepository,
  type UserDataRecord,
} from "@/lib/offline";

export interface QuranBookmarkValue {
  surahNumber: number;
  ayahNumber: number;
}

export const PILOT_HABIT_DEFINITIONS = [
  { goalKey: "pilot_morning_adhkar", label: "أذكار الصباح (محلي + مزامنة)" },
  { goalKey: "pilot_istighfar_100", label: "ورد الاستغفار (100 مرة)" },
  { goalKey: "pilot_duha_prayer", label: "صلاة الضحى" },
] as const;

function getTodayIsoLocal(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * SSR-safe Offline-First Pilot Hook (Plan §15 Recommendation):
 * - Reads exclusively from Local IndexedDB via Repositories (`useLiveQuery`).
 * - Never performs direct `fetch` calls from UI components.
 * - Writes atomically to local tables + Outbox (`runTransactionalOutbox`),
 *   automatically triggering `NetworkProvider` background synchronization when online.
 */
export function useOfflinePilot(userId?: string | null) {
  const [today] = useState<string>(() => getTodayIsoLocal());
  const [storageOverview, setStorageOverview] = useState<OfflineStorageOverview | null>(null);
  const [azkarStatus, setAzkarStatus] = useState<ContentAvailabilityReport | null>(null);
  const [quranStatus, setQuranStatus] = useState<ContentAvailabilityReport | null>(null);
  const [isContentBusy, setIsContentBusy] = useState(false);

  const habitRepo = useMemo(
    () => (isIndexedDbAvailable() ? new HabitCheckRepository(userId) : null),
    [userId]
  );

  const userDataRepo = useMemo(
    () => (isIndexedDbAvailable() ? new UserDataRepository(userId) : null),
    [userId]
  );

  const liveHabits = useLiveQuery(
    async (): Promise<HabitLocalEntry[]> => {
      if (!habitRepo) return [];
      return habitRepo.getForDate(today);
    },
    [habitRepo, today],
    []
  );

  const liveBookmarkRecord = useLiveQuery(
    async (): Promise<UserDataRecord<QuranBookmarkValue> | null> => {
      if (!userDataRepo) return null;
      const rec = await userDataRepo.getRecord<QuranBookmarkValue>("quran-progress");
      return rec ?? null;
    },
    [userDataRepo],
    null
  );

  const refreshContentAndStorage = useCallback(async () => {
    if (!isIndexedDbAvailable()) return;
    const contentMgr = getDefaultContentDownloadManager();
    const [overview, azkar, quran] = await Promise.all([
      contentMgr.getStorageOverview(),
      contentMgr.inspectContentStatus(CORE_AZKAR_CONTENT_V1),
      contentMgr.inspectContentStatus(QURAN_INDEX_CONTENT_V1),
    ]);
    setStorageOverview(overview);
    setAzkarStatus(azkar);
    setQuranStatus(quran);
  }, []);

  useEffect(() => {
    void refreshContentAndStorage();
  }, [refreshContentAndStorage]);

  const togglePilotHabit = useCallback(
    async (goalKey: string, completed: boolean) => {
      if (!habitRepo) return;
      await habitRepo.recordHabitCheck({
        goalKey,
        date: today,
        completed,
        achievedValue: completed ? 1 : 0,
      });
    },
    [habitRepo, today]
  );

  const saveQuranBookmark = useCallback(
    async (surahNumber: number, ayahNumber: number) => {
      if (!userDataRepo) return;
      const clampedSurah = Math.max(1, Math.min(114, Math.trunc(surahNumber) || 1));
      const clampedAyah = Math.max(1, Math.min(286, Math.trunc(ayahNumber) || 1));
      await userDataRepo.setValue<QuranBookmarkValue>("quran-progress", {
        surahNumber: clampedSurah,
        ayahNumber: clampedAyah,
      });
    },
    [userDataRepo]
  );

  const downloadCoreStaticDatasets = useCallback(async () => {
    if (!isIndexedDbAvailable()) return;
    setIsContentBusy(true);
    try {
      const contentMgr = getDefaultContentDownloadManager();
      await contentMgr.downloadContent(CORE_AZKAR_CONTENT_V1, { initiatedByUser: true });
      await contentMgr.downloadContent(QURAN_INDEX_CONTENT_V1, { initiatedByUser: true });
      await refreshContentAndStorage();
    } finally {
      setIsContentBusy(false);
    }
  }, [refreshContentAndStorage]);

  const clearDownloadedAudio = useCallback(async () => {
    if (!isIndexedDbAvailable()) return { deletedCount: 0, freedBytes: 0 };
    setIsContentBusy(true);
    try {
      const contentMgr = getDefaultContentDownloadManager();
      const result = await contentMgr.purgeDownloadedAudio();
      await refreshContentAndStorage();
      return result;
    } finally {
      setIsContentBusy(false);
    }
  }, [refreshContentAndStorage]);

  const habitsByKey = useMemo(() => {
    const map = new Map<string, HabitLocalEntry>();
    for (const entry of liveHabits ?? []) {
      map.set(entry.goalKey, entry);
    }
    return map;
  }, [liveHabits]);

  return {
    today,
    habitsByKey,
    bookmarkRecord: liveBookmarkRecord,
    storageOverview,
    azkarStatus,
    quranStatus,
    isContentBusy,
    togglePilotHabit,
    saveQuranBookmark,
    downloadCoreStaticDatasets,
    clearDownloadedAudio,
    refreshContentAndStorage,
  };
}
