"use client";

import { useState, type FormEvent } from "react";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  WifiOff,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import {
  QuranServiceError,
  useQuranPage,
} from "@/features/quran";
import type { QuranPageAyah } from "@/features/quran";
import { useNetworkStatus } from "@/hooks/use-network-status";

const TOTAL_MUSHAF_PAGES = 604;

function getQuranErrorMessage(error: unknown): string {
  if (!(error instanceof QuranServiceError)) {
    return "تعذر تحميل الصفحة. حاول مرة أخرى.";
  }
  switch (error.code) {
    case "OFFLINE_MISS":
      return "هذه الصفحة غير محفوظة على جهازك بعد. اتصل بالإنترنت وافتحها مرة واحدة لحفظها.";
    case "NETWORK_ERROR":
      return "تعذر الاتصال بخدمة القرآن. تحقق من الاتصال وحاول مرة أخرى.";
    case "HTTP_ERROR":
    case "API_ERROR":
      return "خدمة القرآن غير متاحة حالياً. حاول مرة أخرى لاحقاً.";
    case "INVALID_REQUEST":
    case "INVALID_RESPONSE":
      return "تعذر التحقق من بيانات الصفحة. حاول مرة أخرى لاحقاً.";
  }
}

function groupAyahsBySurah(ayahs: QuranPageAyah[]) {
  const groups: {
    surahNumber: number;
    surahName: string;
    ayahs: QuranPageAyah[];
  }[] = [];

  for (const ayah of ayahs) {
    let group = groups[groups.length - 1];
    if (!group || group.surahNumber !== ayah.surahNumber) {
      group = {
        surahNumber: ayah.surahNumber,
        surahName: ayah.surahName,
        ayahs: [],
      };
      groups.push(group);
    }
    group.ayahs.push(ayah);
  }
  return groups;
}

export default function QuranPage() {
  const [pageNumber, setPageNumber] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [invalidPage, setInvalidPage] = useState(false);
  const { isOnline } = useNetworkStatus();
  const pageQuery = useQuranPage(pageNumber);

  function navigateToPage(nextPage: number) {
    if (nextPage < 1 || nextPage > TOTAL_MUSHAF_PAGES) return;
    setPageNumber(nextPage);
    setPageInput(String(nextPage));
    setInvalidPage(false);
  }

  function submitPage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const requestedPage = Number(pageInput);
    if (
      !Number.isInteger(requestedPage) ||
      requestedPage < 1 ||
      requestedPage > TOTAL_MUSHAF_PAGES
    ) {
      setInvalidPage(true);
      return;
    }
    navigateToPage(requestedPage);
  }

  const groups = pageQuery.data
    ? groupAyahsBySurah(pageQuery.data.ayahs)
    : [];
  const firstAyah = pageQuery.data?.ayahs[0];
  const juzNumber = firstAyah?.juz;

  return (
    <AppShell>
      <div className="space-y-5">
        <header className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#E7F3EF] text-[#0F5E4C]">
            <BookOpen className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-[#1A2623]">
              المصحف الشريف
            </h1>
            <p className="text-sm text-[#5D6C68]">
              تصفح صفحات المصحف واحفظ ما تقرؤه للعودة إليه دون اتصال
            </p>
          </div>
        </header>

        {!isOnline && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <WifiOff className="h-4 w-4 shrink-0" />
            وضع عدم الاتصال — الصفحات التي فتحتها سابقاً متاحة للقراءة.
          </div>
        )}

        <section className="rafiq-card flex flex-col gap-3 p-4 sm:flex-row sm:items-end sm:justify-between">
          <form
            onSubmit={submitPage}
            className="flex items-end gap-2"
            aria-label="الانتقال إلى صفحة"
          >
            <label className="space-y-1.5 text-sm font-semibold text-[#34423E]">
              <span>رقم الصفحة</span>
              <input
                type="number"
                min={1}
                max={TOTAL_MUSHAF_PAGES}
                inputMode="numeric"
                value={pageInput}
                onChange={(event) => {
                  setPageInput(event.target.value);
                  setInvalidPage(false);
                }}
                aria-invalid={invalidPage}
                aria-describedby={invalidPage ? "quran-page-error" : undefined}
                className="h-11 w-28 rounded-xl border border-[#E8E1D3] bg-white px-3 text-sm outline-none focus:border-[#0F5E4C] aria-[invalid=true]:border-rose-500"
              />
            </label>
            <button
              type="submit"
              className="h-11 rounded-xl bg-[#0F5E4C] px-4 text-sm font-bold text-white transition-colors hover:bg-[#0B4A3C]"
            >
              انتقال
            </button>
          </form>

          <div className="flex items-center justify-between gap-3 sm:justify-end">
            <button
              type="button"
              onClick={() => navigateToPage(pageNumber - 1)}
              disabled={pageNumber <= 1}
              className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-[#E8E1D3] px-3 text-xs font-semibold text-[#495854] disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
              الصفحة السابقة
            </button>
            <span className="min-w-20 text-center text-sm font-bold text-[#34423E]">
              {pageNumber.toLocaleString("ar-EG")} /{" "}
              {TOTAL_MUSHAF_PAGES.toLocaleString("ar-EG")}
            </span>
            <button
              type="button"
              onClick={() => navigateToPage(pageNumber + 1)}
              disabled={pageNumber >= TOTAL_MUSHAF_PAGES}
              className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-[#E8E1D3] px-3 text-xs font-semibold text-[#495854] disabled:opacity-40"
            >
              الصفحة التالية
              <ChevronLeft className="h-4 w-4" />
            </button>
          </div>

          {invalidPage && (
            <p
              id="quran-page-error"
              role="alert"
              className="text-xs text-rose-700 sm:basis-full"
            >
              أدخل رقم صفحة من 1 إلى 604.
            </p>
          )}
        </section>

        <section aria-label={`صفحة المصحف ${pageNumber}`}>
          {pageQuery.isPending && (
            <div className="rafiq-card flex min-h-[65vh] items-center justify-center gap-2 text-sm text-[#5D6C68]">
              <LoaderCircle className="h-5 w-5 animate-spin text-[#0F5E4C]" />
              جاري تحميل صفحة المصحف...
            </div>
          )}

          {pageQuery.error && (
            <div
              role="alert"
              className="rafiq-card flex min-h-[45vh] flex-col items-center justify-center gap-3 p-6 text-center text-sm text-rose-700"
            >
              <p>{getQuranErrorMessage(pageQuery.error)}</p>
              {isOnline && (
                <button
                  type="button"
                  onClick={() => void pageQuery.refetch()}
                  className="font-bold underline"
                >
                  إعادة المحاولة
                </button>
              )}
            </div>
          )}

          {pageQuery.data && (
            <article
              className="mx-auto min-h-[68vh] max-w-3xl border-[5px] border-[#D8C89F] bg-[#FFFDF5] p-3 shadow-[0_12px_35px_rgba(54,44,22,0.12)] sm:p-5"
              dir="rtl"
              lang="ar"
            >
              <div className="flex min-h-[calc(68vh-2rem)] flex-col border border-[#E8DDBF] px-4 py-5 sm:px-8 sm:py-7">
                <header className="mb-5 flex items-center justify-between border-b border-[#D8C89F] pb-3 text-xs font-semibold text-[#76643B] sm:text-sm">
                  <span>{firstAyah?.surahName}</span>
                  {juzNumber && (
                    <span>الجزء {juzNumber.toLocaleString("ar-EG")}</span>
                  )}
                </header>

                <div className="flex-1 text-justify font-quran text-[1.35rem] leading-[2.25] text-[#1D211B] sm:text-[1.65rem] sm:leading-[2.15]">
                  {groups.map((group) => (
                    <p key={group.surahNumber} className="mb-3 last:mb-0">
                      {groups.length > 1 && (
                        <span className="mx-1 text-lg font-bold text-[#0F5E4C]">
                          {group.surahName}
                        </span>
                      )}
                      {group.ayahs.map((ayah) => (
                        <span key={ayah.number}>
                          {ayah.text}{" "}
                          <span
                            className="whitespace-nowrap text-[0.8em] text-[#8A6D31]"
                            aria-label={`الآية ${ayah.numberInSurah}`}
                          >
                            ﴿{ayah.numberInSurah.toLocaleString("ar-EG")}﴾{" "}
                          </span>
                        </span>
                      ))}
                    </p>
                  ))}
                </div>

                <footer className="mt-5 flex justify-center border-t border-[#D8C89F] pt-3">
                  <span className="rounded-full border border-[#D8C89F] bg-[#FFFDF5] px-3 py-1 text-xs font-semibold text-[#76643B]">
                    {pageNumber.toLocaleString("ar-EG")}
                  </span>
                </footer>
              </div>
            </article>
          )}
        </section>

        {pageQuery.data && (
          <p className="text-center text-xs text-[#74817C]">
            محفوظة على هذا الجهاز للقراءة دون اتصال
          </p>
        )}
      </div>
    </AppShell>
  );
}
