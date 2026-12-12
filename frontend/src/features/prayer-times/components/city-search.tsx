"use client";

import { AlertCircle, LoaderCircle, Search } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  saveManualPrayerLocation,
  searchPrayerTimesCities,
  CitySearchError,
} from "../services/city-search.service";
import type {
  PrayerCitySearchResult,
  SelectedPrayerLocation,
} from "../types/prayer-times.types";

function getErrorMessage(error: unknown): string {
  if (!(error instanceof CitySearchError)) {
    return "تعذر البحث عن المدينة. حاول مرة أخرى.";
  }
  switch (error.code) {
    case "INVALID_QUERY":
      return "اكتب اسم مدينة أو مكان واضحاً (حرفان على الأقل).";
    case "NETWORK_ERROR":
      return "تعذر الاتصال بخدمة البحث عن المدن.";
    case "HTTP_ERROR":
    case "INVALID_RESPONSE":
      return "خدمة البحث عن المدن غير متاحة حالياً.";
    case "AUTH_ERROR":
      return "انتهت جلسة الدخول. سجّل الدخول مجدداً ثم أعد البحث.";
    case "TIMEOUT":
      return "تأخر رد خدمة البحث عن المدن. حاول مرة أخرى.";
    case "STORAGE_ERROR":
      return "تعذر حفظ الموقع على هذا الجهاز. تحقق من مساحة التخزين وإعدادات الخصوصية.";
  }
}

export function CitySearch({
  isOnline,
  onSelect,
  onCancel,
  onUseDeviceLocation,
}: {
  isOnline: boolean;
  onSelect: (location: SelectedPrayerLocation) => void;
  onCancel?: () => void;
  onUseDeviceLocation?: () => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PrayerCitySearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setResults([]);
    setHasSearched(true);
    if (!isOnline) {
      setErrorMessage("يلزم الاتصال بالإنترنت للبحث عن مدينة جديدة.");
      return;
    }

    setIsSearching(true);
    try {
      setResults(await searchPrayerTimesCities(query));
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setIsSearching(false);
    }
  }

  function chooseCity(result: PrayerCitySearchResult) {
    try {
      onSelect(saveManualPrayerLocation(result));
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    }
  }

  return (
    <section className="rafiq-card space-y-4 p-4 sm:p-5">
      <div>
        <h2 className="font-bold text-[#1A2623]">اختيار المدينة يدوياً</h2>
        <p className="mt-1 text-xs leading-relaxed text-[#5D6C68]">
          اكتب اسم المدينة والدولة، ثم اختر الموقع الصحيح من النتائج.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor="prayer-city-search" className="sr-only">
          اسم المدينة أو الدولة
        </label>
        <input
          id="prayer-city-search"
          type="search"
          autoComplete="off"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setResults([]);
            setErrorMessage(null);
            setHasSearched(false);
          }}
          placeholder="مثال: القاهرة، مصر"
          maxLength={120}
          className="min-h-11 flex-1 rounded-xl border border-[#E8E1D3] bg-white px-3 text-sm text-[#1A2623] outline-none focus:border-[#0F5E4C]"
        />
        <button
          type="submit"
          disabled={isSearching || !isOnline || query.trim().length < 2}
          className="rafiq-btn-primary inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSearching ? (
            <LoaderCircle className="h-4 w-4 animate-spin" />
          ) : (
            <Search className="h-4 w-4" />
          )}
          {isSearching ? "جارٍ البحث..." : "بحث"}
        </button>
      </form>

      {errorMessage && (
        <p
          role="alert"
          className="flex items-start gap-2 text-sm text-rose-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {errorMessage}
        </p>
      )}

      {results.length > 0 && (
        <ul className="divide-y divide-[#EEE8DC] overflow-hidden rounded-xl border border-[#E8E1D3]">
          {results.map((result) => (
            <li key={result.id}>
              <button
                type="button"
                onClick={() => chooseCity(result)}
                className="w-full px-3 py-3 text-right text-sm text-[#34423E] transition-colors hover:bg-[#F3EFE6] focus-visible:bg-[#F3EFE6]"
                dir="auto"
              >
                {result.label}
              </button>
            </li>
          ))}
        </ul>
      )}

      {hasSearched &&
        results.length === 0 &&
        !isSearching &&
        !errorMessage && (
        <p className="text-sm text-[#5D6C68]">لم نعثر على نتائج. جرّب إضافة اسم الدولة.</p>
      )}

      <div className="border-t border-[#EEE8DC] pt-3 text-[11px] leading-relaxed text-[#74817C]">
        <p>
          يُرسل نص البحث إلى خدمة Photon عبر خادم رفيق للعثور على الإحداثيات،
          ويُحفظ اختيارك على هذا الجهاز فقط.
        </p>
        <p className="mt-1">
          بيانات الخرائط ©{" "}
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noreferrer"
            className="font-semibold underline"
          >
            OpenStreetMap contributors
          </a>
          {" · "}
          <a
            href="https://photon.komoot.io/"
            target="_blank"
            rel="noreferrer"
            className="font-semibold underline"
          >
            Photon
          </a>
        </p>
      </div>

      {(onCancel || onUseDeviceLocation) && (
        <div className="flex flex-col gap-2 sm:flex-row">
          {onUseDeviceLocation && (
            <button
              type="button"
              onClick={onUseDeviceLocation}
              className="flex-1 rounded-xl border border-[#E8E1D3] px-4 py-2.5 text-sm font-semibold text-[#495854] hover:bg-[#F8F6F0]"
            >
              استخدام موقعي الحالي
            </button>
          )}
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 rounded-xl border border-[#E8E1D3] px-4 py-2.5 text-sm font-semibold text-[#495854] hover:bg-[#F8F6F0]"
            >
              إلغاء
            </button>
          )}
        </div>
      )}
    </section>
  );
}
