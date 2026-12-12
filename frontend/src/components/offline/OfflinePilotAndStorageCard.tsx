"use client";

import {
  BookOpen,
  CheckCircle2,
  Cloud,
  Clock,
  Database,
  Download,
  HardDrive,
  RefreshCw,
  Trash2,
} from "lucide-react";
import React, { useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useNetworkStatus } from "@/hooks/use-network-status";
import {
  PILOT_HABIT_DEFINITIONS,
  useOfflinePilot,
} from "@/hooks/use-offline-pilot";

function formatBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return "غير متاح";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function OfflinePilotAndStorageCard() {
  const { user } = useAuth();
  const { isOnline, isSyncing, pendingCount, lastServerRevision, triggerSync } =
    useNetworkStatus();
  const {
    today,
    habitsByKey,
    bookmarkRecord,
    storageOverview,
    azkarStatus,
    quranStatus,
    isContentBusy,
    togglePilotHabit,
    saveQuranBookmark,
    downloadCoreStaticDatasets,
    clearDownloadedAudio,
  } = useOfflinePilot(user?.id);

  const [surahInput, setSurahInput] = useState<number>(2);
  const [ayahInput, setAyahInput] = useState<number>(255);
  const [audioMsg, setAudioMsg] = useState<string | null>(null);

  useEffect(() => {
    if (bookmarkRecord?.value) {
      setSurahInput(bookmarkRecord.value.surahNumber);
      setAyahInput(bookmarkRecord.value.ayahNumber);
    }
  }, [bookmarkRecord?.value?.surahNumber, bookmarkRecord?.value?.ayahNumber]);

  return (
    <section className="rafiq-card p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-base font-extrabold text-[#1A2623] flex items-center gap-2">
            <Database className="w-5 h-5 text-[#0F5E4C]" />
            طبقة العمل بدون إنترنت والمزامنة المحلية (Offline-First)
          </h2>
          <p className="text-xs text-[#5D6C68]">
            تُقرأ البيانات وتُحفظ فوراً في قاعدة البيانات المحلية (IndexedDB) وتُزامَن تلقائياً بين أجهزتك.
          </p>
        </div>

        <button
          type="button"
          disabled={!isOnline || isSyncing}
          onClick={() => void triggerSync({ forceRetry: true })}
          className="px-3.5 py-2 rounded-xl text-xs font-bold bg-[#E7F3EF] text-[#0F5E4C] hover:bg-[#D8ECE5] disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`} />
          <span>مزامنة الآن (إصدار #{lastServerRevision})</span>
        </button>
      </div>

      {/* 1. Pilot Offline Habits & Reading Position */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-4 rounded-xl bg-[#FAF8F4] border border-[#E8E1D3] space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-extrabold text-[#1A2623]">
              أوراد تجريبية تعمل Offline ({today})
            </h3>
            {pendingCount > 0 && (
              <span className="text-[11px] font-bold text-[#8A6518] bg-[#F8F0DC] px-2 py-0.5 rounded-full">
                معلّق: {pendingCount}
              </span>
            )}
          </div>

          <div className="space-y-2">
            {PILOT_HABIT_DEFINITIONS.map((item) => {
              const entry = habitsByKey.get(item.goalKey);
              const completed = Boolean(entry?.completed);
              const syncState = entry?.syncState;

              return (
                <label
                  key={item.goalKey}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white border border-[#E8E1D3] cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={completed}
                      onChange={(e) => void togglePilotHabit(item.goalKey, e.target.checked)}
                      className="accent-[#0F5E4C] w-4 h-4 shrink-0"
                    />
                    <span className="text-xs font-semibold text-[#1A2623] truncate">
                      {item.label}
                    </span>
                  </span>

                  {entry && (
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                        syncState === "synced"
                          ? "bg-[#E7F3EF] text-[#0F5E4C]"
                          : "bg-[#F8F0DC] text-[#8A6518]"
                      }`}
                    >
                      {syncState === "synced" ? (
                        <>
                          <Cloud className="w-3 h-3" />
                          <span>#{entry.serverRevision ?? 1}</span>
                        </>
                      ) : (
                        <>
                          <Clock className="w-3 h-3" />
                          <span>محلي</span>
                        </>
                      )}
                    </span>
                  )}
                </label>
              );
            })}
          </div>
        </div>

        {/* Pilot Quran Reading Position (Server Revision LWW) */}
        <div className="p-4 rounded-xl bg-[#FAF8F4] border border-[#E8E1D3] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-extrabold text-[#1A2623] flex items-center gap-1.5">
              <BookOpen className="w-4 h-4 text-[#0F5E4C]" />
              موضع القراءة المحلي (حل تعارض الأجهزة)
            </h3>
            {bookmarkRecord && (
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  bookmarkRecord.syncState === "synced"
                    ? "bg-[#E7F3EF] text-[#0F5E4C]"
                    : "bg-[#F8F0DC] text-[#8A6518]"
                }`}
              >
                {bookmarkRecord.syncState === "synced"
                  ? `متزامن #${bookmarkRecord.serverRevision ?? 1}`
                  : "بانتظار المزامنة"}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-[#5D6C68]">رقم السورة (1-114)</label>
              <input
                type="number"
                min={1}
                max={114}
                value={surahInput}
                onChange={(e) => setSurahInput(Number(e.target.value) || 1)}
                className="w-full rounded-xl border border-[#E8E1D3] bg-white px-2.5 py-1.5 text-xs font-semibold"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-[#5D6C68]">رقم الآية</label>
              <input
                type="number"
                min={1}
                max={286}
                value={ayahInput}
                onChange={(e) => setAyahInput(Number(e.target.value) || 1)}
                className="w-full rounded-xl border border-[#E8E1D3] bg-white px-2.5 py-1.5 text-xs font-semibold"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => void saveQuranBookmark(surahInput, ayahInput)}
            className="w-full rafiq-btn-primary py-2 rounded-xl text-xs font-bold cursor-pointer"
          >
            حفظ موضع القراءة محلياً
          </button>
        </div>
      </div>

      {/* 2. Static Content & Device Storage Quota Management (Plan §9 & §11) */}
      <div className="p-4 rounded-xl bg-[#FAF8F4] border border-[#E8E1D3] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-extrabold text-[#1A2623] flex items-center gap-1.5">
            <HardDrive className="w-4 h-4 text-[#0F5E4C]" />
            المحتوى الثابت ومساحة التخزين على الجهاز
          </h3>

          <span className="text-[11px] text-[#5D6C68] font-semibold">
            المستخدم محلياً:{" "}
            {formatBytes(
              storageOverview?.deviceEstimate.usageBytes ??
                storageOverview?.totalTrackedOfflineBytes ??
                0
            )}
            {storageOverview?.deviceEstimate.quotaBytes
              ? ` من ${formatBytes(storageOverview.deviceEstimate.quotaBytes)}`
              : ""}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <div className="p-2.5 rounded-xl bg-white border border-[#E8E1D3] flex items-center justify-between">
            <span className="font-semibold text-[#1A2623]">حزمة الأذكار الأساسية</span>
            <span className="text-[11px] font-bold text-[#0F5E4C] inline-flex items-center gap-1">
              {azkarStatus?.isAvailableOffline ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>متاح Offline (v{azkarStatus.installedVersion})</span>
                </>
              ) : (
                <span className="text-[#8A6518]">غير محمّل بعد</span>
              )}
            </span>
          </div>

          <div className="p-2.5 rounded-xl bg-white border border-[#E8E1D3] flex items-center justify-between">
            <span className="font-semibold text-[#1A2623]">فهرس القرآن (114 سورة)</span>
            <span className="text-[11px] font-bold text-[#0F5E4C] inline-flex items-center gap-1">
              {quranStatus?.isAvailableOffline ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>متاح Offline (v{quranStatus.installedVersion})</span>
                </>
              ) : (
                <span className="text-[#8A6518]">غير محمّل بعد</span>
              )}
            </span>
          </div>
        </div>

        {audioMsg && (
          <div className="text-xs font-semibold text-[#0F5E4C] bg-[#E7F3EF] px-3 py-2 rounded-xl">
            {audioMsg}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            disabled={isContentBusy || !isOnline}
            onClick={() => void downloadCoreStaticDatasets()}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white border border-[#E8E1D3] text-[#1A2623] hover:border-[#0F5E4C] disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#0F5E4C]" />
            <span>تأكيد تحميل/تحديث المحتوى الثابت</span>
          </button>

          <button
            type="button"
            disabled={isContentBusy}
            onClick={async () => {
              const res = await clearDownloadedAudio();
              setAudioMsg(
                res.deletedCount > 0
                  ? `تم حذف ${res.deletedCount} ملف صوتي وتوفير ${formatBytes(res.freedBytes)}.`
                  : "لا توجد تلاوات صوتية محمّلة حالياً على الجهاز."
              );
            }}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>
              حذف الصوتيات المحمّلة ({formatBytes(storageOverview?.trackedAudioBytes ?? 0)})
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}
