"use client";

import { AlertCircle, LocateFixed, MapPin, RefreshCw, Sun } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import {
  clearManualPrayerLocation,
  CitySearchError,
  formatPrayerTime,
  getSavedManualPrayerLocation,
  getCurrentLocation,
  LocationServiceError,
  PrayerTimesApiError,
  usePrayerTimes,
} from "@/features/prayer-times";
import { CitySearch } from "@/features/prayer-times/components/city-search";
import { NextPrayerCard } from "@/features/prayer-times/components/next-prayer-card";
import { PrayerList } from "@/features/prayer-times/components/prayer-list";
import { PrayerTimesCard } from "@/features/prayer-times/components/prayer-times-card";
import {
  getNextPrayer,
  NextPrayerCalculationError,
} from "@/features/prayer-times/utils/get-next-prayer";
import { formatLocalIsoDate } from "@/features/prayer-times/utils/format-local-iso-date";
import type { SelectedPrayerLocation } from "@/features/prayer-times/types/prayer-times.types";
import { useNetworkStatus } from "@/hooks/use-network-status";

function formatHijriDate(record: {
  hijriDate: { day: string; month: { ar?: string; en: string }; year: string };
}): string {
  return `${record.hijriDate.day} ${record.hijriDate.month.ar ?? record.hijriDate.month.en} ${record.hijriDate.year}`;
}

function getLocationErrorMessage(error: unknown): string {
  if (error instanceof CitySearchError) {
    return "تعذر قراءة الموقع المحفوظ على هذا الجهاز. يمكنك البحث عن المدينة مجدداً.";
  }
  if (!(error instanceof LocationServiceError)) {
    return "تعذر تحديد موقعك. تحقق من إعدادات الموقع وحاول مرة أخرى.";
  }
  switch (error.code) {
    case "PERMISSION_DENIED":
      return "لم تسمح بالوصول إلى موقعك. فعّل إذن الموقع من إعدادات المتصفح ثم أعد المحاولة.";
    case "POSITION_UNAVAILABLE":
      return "تعذر على المتصفح تحديد موقع جهازك. تحقق من تفعيل خدمات الموقع، أو اختر مدينتك يدوياً من البحث الظاهر أدناه.";
    case "TIMEOUT":
      return "استغرق تحديد الموقع وقتاً أطول من اللازم. حاول مرة أخرى.";
    case "UNSUPPORTED":
      return "المتصفح لا يدعم تحديد الموقع.";
    case "INVALID_POSITION":
    case "UNKNOWN":
      return "تعذر قراءة موقع صالح من الجهاز. حاول مرة أخرى.";
  }
}

function getCalculationErrorMessage(error: NextPrayerCalculationError): string {
  if (error.code === "DATE_MISMATCH") {
    return "يتم تحديث مواقيت اليوم حسب منطقتك الزمنية...";
  }
  return "تعذر حساب الصلاة القادمة بسبب بيانات وقت غير صالحة.";
}

function getPrayerTimesErrorMessage(error: unknown): string {
  if (!(error instanceof PrayerTimesApiError)) {
    return "تعذر تحميل مواقيت الصلاة. تحقق من الاتصال بالإنترنت والتخزين المحلي ثم حاول مرة أخرى.";
  }
  switch (error.code) {
    case "NETWORK_ERROR":
      return "تعذر الاتصال بخدمة مواقيت الصلاة. تحقق من اتصالك أو من قيود الشبكة على هذا الموقع.";
    case "TIMEOUT":
      return "تأخر رد خدمة مواقيت الصلاة. تحقق من الاتصال وحاول مرة أخرى.";
    case "HTTP_ERROR":
      return `أعادت خدمة مواقيت الصلاة خطأ HTTP ${error.status ?? "غير معروف"}. حاول مرة أخرى لاحقاً.`;
    case "API_ERROR":
      return `رفضت خدمة مواقيت الصلاة الطلب (رمز ${error.status ?? "غير معروف"}). تحقق من إعدادات الموقع وحاول مرة أخرى.`;
    case "INVALID_REQUEST":
      return "تعذر طلب المواقيت بسبب بيانات موقع أو تاريخ غير صالحة.";
    case "INVALID_RESPONSE":
      return "وصل رد غير متوقع من خدمة مواقيت الصلاة. حاول مرة أخرى لاحقاً.";
  }
}

export default function PrayerTimesPage() {
  const [location, setLocation] = useState<SelectedPrayerLocation | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(true);
  const [isCitySearchOpen, setIsCitySearchOpen] = useState(false);
  const [now, setNow] = useState<Date | null>(null);
  const [deviceTimeZone, setDeviceTimeZone] = useState("UTC");
  const [locationTimeZone, setLocationTimeZone] = useState<string | null>(null);
  const { isOnline } = useNetworkStatus();

  const requestLocation = useCallback(async (replaceManualLocation = false) => {
    setIsLocating(true);
    setLocationError(null);
    try {
      const currentLocation = await getCurrentLocation();
      if (replaceManualLocation) clearManualPrayerLocation();
      setLocation({
        ...currentLocation,
        label: "موقعي الحالي",
        source: "device",
      });
      setLocationTimeZone(null);
      setIsCitySearchOpen(false);
    } catch (error) {
      setLocationError(getLocationErrorMessage(error));
      setIsCitySearchOpen(true);
    } finally {
      setIsLocating(false);
    }
  }, []);

  useEffect(() => {
    setDeviceTimeZone(
      Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
    );
    setNow(new Date());
    let hasSavedManualLocation = false;
    try {
      const savedLocation = getSavedManualPrayerLocation();
      if (savedLocation) {
        setLocation(savedLocation);
        hasSavedManualLocation = true;
      }
    } catch (error) {
      setLocationError(getLocationErrorMessage(error));
    }
    void requestLocation(hasSavedManualLocation);
  }, [requestLocation]);

  useEffect(() => {
    const updateNow = () => setNow(new Date());
    const updateWhenVisible = () => {
      if (document.visibilityState === "visible") updateNow();
    };
    const intervalId = window.setInterval(updateNow, 1_000);
    window.addEventListener("focus", updateNow);
    document.addEventListener("visibilitychange", updateWhenVisible);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", updateNow);
      document.removeEventListener("visibilitychange", updateWhenVisible);
    };
  }, []);

  const request = useMemo(() => {
    if (!location || !now) return null;
    return {
      ...location,
      date: formatLocalIsoDate(now, locationTimeZone ?? deviceTimeZone),
    };
  }, [location, now, deviceTimeZone, locationTimeZone]);
  const prayerQuery = usePrayerTimes(request);
  const timezone =
    locationTimeZone ?? prayerQuery.data?.timezone ?? deviceTimeZone;

  useEffect(() => {
    if (prayerQuery.data?.timezone) {
      setLocationTimeZone((current) =>
        current === prayerQuery.data?.timezone ? current : prayerQuery.data?.timezone ?? null
      );
    }
  }, [prayerQuery.data?.timezone]);
  const prayerDate = useMemo(
    () => (now ? formatLocalIsoDate(now, timezone) : null),
    [now, timezone]
  );

  const calculation = useMemo(() => {
    if (!prayerQuery.data || !now || prayerQuery.data.date !== prayerDate) {
      return null;
    }
    try {
      return {
        prayer: getNextPrayer(prayerQuery.data, now),
        error: null,
      };
    } catch (error) {
      if (error instanceof NextPrayerCalculationError) {
        return { prayer: null, error };
      }
      throw error;
    }
  }, [prayerQuery.data, now, prayerDate]);

  const showEmptyLocation = !isLocating && !location && Boolean(locationError);
  const showOfflineMiss = prayerQuery.isUnavailableOffline;
  const isPrayerDateChanging = Boolean(
    prayerQuery.data &&
      prayerDate &&
      prayerQuery.data.date !== prayerDate
  );

  return (
    <AppShell>
      <div className="space-y-5">
        <header className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#E7F3EF] text-[#0F5E4C]">
            <Sun className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-[#1A2623]">
              مواقيت الصلاة
            </h1>
            <p className="text-sm text-[#5D6C68]">
              مواقيت يومك حسب موقعك
            </p>
          </div>
        </header>

        {isLocating && (
          <section className="rafiq-card flex items-center gap-3 p-5 text-sm text-[#5D6C68]">
            <LocateFixed className="h-5 w-5 animate-pulse text-[#0F5E4C]" />
            جارٍ تحديد موقعك...
          </section>
        )}

        {showEmptyLocation && (
          <section className="rafiq-card space-y-4 p-5">
            <div className="flex items-start gap-3 text-sm text-[#7C4A11]">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
              <p>{locationError}</p>
            </div>
            <button
              type="button"
              onClick={() => void requestLocation(false)}
              className="rafiq-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold"
            >
              <RefreshCw className="h-4 w-4" />
              إعادة المحاولة
            </button>
          </section>
        )}

        {location && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            {location.source === "manual" && (
              <span className="rounded-full bg-[#F3EFE6] px-3 py-1 text-xs font-semibold text-[#5D6C68]">
                موقع محفوظ على هذا الجهاز
              </span>
            )}
            <div className="mr-auto flex flex-wrap gap-2">
              {location.source === "manual" && (
                <button
                  type="button"
                  onClick={() => void requestLocation(true)}
                  disabled={isLocating}
                  className="rounded-xl border border-[#E8E1D3] bg-white px-3 py-2 text-xs font-semibold text-[#495854] disabled:opacity-50"
                >
                  استخدام موقعي الحالي
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsCitySearchOpen((open) => !open)}
                className="rounded-xl border border-[#E8E1D3] bg-white px-3 py-2 text-xs font-semibold text-[#495854]"
              >
                {isCitySearchOpen ? "إغلاق البحث" : "تغيير الموقع"}
              </button>
            </div>
          </div>
        )}

        {location && locationError && (
          <div
            role="status"
            className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            {locationError} ما زلنا نعرض المواقيت للموقع المحفوظ.
          </div>
        )}

        {isCitySearchOpen && (
          <CitySearch
            isOnline={isOnline}
            onSelect={(selectedLocation) => {
              setLocation(selectedLocation);
              setLocationTimeZone(null);
              setLocationError(null);
              setIsCitySearchOpen(false);
              setNow(new Date());
            }}
            onCancel={location ? () => setIsCitySearchOpen(false) : undefined}
            onUseDeviceLocation={() => void requestLocation(location?.source === "manual")}
          />
        )}

        {location && (
          <>
            <PrayerTimesCard
              locationLabel={location.label}
              timezone={timezone}
              hijriDate={
                prayerQuery.data ? formatHijriDate(prayerQuery.data) : "—"
              }
              gregorianDate={
                now
                  ? new Intl.DateTimeFormat("ar-EG", {
                      timeZone: timezone,
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    }).format(now)
                  : "—"
              }
              fetchedAt={prayerQuery.data?.fetchedAt ?? 0}
              isOnline={isOnline}
              formatUpdatedAt={(timestamp) =>
                timestamp
                  ? new Intl.DateTimeFormat("ar-EG", {
                      timeZone: timezone,
                      hour: "numeric",
                      minute: "2-digit",
                    }).format(timestamp)
                  : "لم يتم التحديث بعد"
              }
            />

            {prayerQuery.isLoading && !prayerQuery.data && (
              <section className="rafiq-card p-6 text-center text-sm text-[#5D6C68]">
                جارٍ تحميل مواقيت الصلاة...
              </section>
            )}

            {showOfflineMiss && (
              <section className="rafiq-card flex items-start gap-3 p-5 text-sm text-[#7C4A11]">
                <MapPin className="mt-0.5 h-5 w-5 shrink-0" />
                <p>
                  لا توجد مواقيت محفوظة لهذا اليوم والموقع. اتصل بالإنترنت
                  لتحميلها.
                </p>
              </section>
            )}

            {isPrayerDateChanging && (
              <div
                role="status"
                className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
              >
                جارٍ تحديث المواقيت لتاريخ منطقتك الزمنية...
              </div>
            )}

            {prayerQuery.error && prayerQuery.data && (
              <div
                role="status"
                className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
              >
                تعذر تحديث المواقيت؛ نعرض آخر بيانات محفوظة على جهازك.
              </div>
            )}

            {prayerQuery.error && !prayerQuery.data && !showOfflineMiss && (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
              >
                {getPrayerTimesErrorMessage(prayerQuery.error)}
                <button
                  type="button"
                  onClick={() => void prayerQuery.refetch()}
                  className="mr-2 inline-flex items-center gap-1 font-bold underline"
                >
                  إعادة المحاولة
                </button>
              </div>
            )}

            {prayerQuery.data && (
              <>
                {calculation?.error && (
                  <div
                    role="status"
                    className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
                  >
                    {getCalculationErrorMessage(calculation.error)}
                  </div>
                )}
                {calculation?.prayer && (
                  <NextPrayerCard
                    prayer={calculation.prayer}
                    formattedTime={formatPrayerTime(calculation.prayer.time)}
                  />
                )}
                <PrayerList
                  timings={prayerQuery.data.timings}
                  nextPrayer={calculation?.prayer?.name ?? null}
                  formatTime={formatPrayerTime}
                />
              </>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
