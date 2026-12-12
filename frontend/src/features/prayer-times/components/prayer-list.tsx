import { Check } from "lucide-react";
import type { PrayerName, PrayerTimings } from "../types/prayer-times.types";

const PRAYER_ROWS: Array<{ name: PrayerName; label: string }> = [
  { name: "Fajr", label: "الفجر" },
  { name: "Dhuhr", label: "الظهر" },
  { name: "Asr", label: "العصر" },
  { name: "Maghrib", label: "المغرب" },
  { name: "Isha", label: "العشاء" },
];

export function PrayerList({
  timings,
  nextPrayer,
  formatTime,
}: {
  timings: PrayerTimings;
  nextPrayer: PrayerName | null;
  formatTime: (time: string) => string;
}) {
  return (
    <section className="rafiq-card p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-bold text-[#1A2623]">مواقيت اليوم</h2>
        <span className="text-xs text-[#5D6C68]">حسب التوقيت المحلي</span>
      </div>
      <ul className="divide-y divide-[#EEE8DC]">
        {PRAYER_ROWS.map(({ name, label }) => {
          const isNext = name === nextPrayer;
          return (
            <li
              key={name}
              className={`flex items-center justify-between gap-3 py-3 ${
                isNext ? "font-bold text-[#0F5E4C]" : "text-[#34423E]"
              }`}
              aria-current={isNext ? "time" : undefined}
            >
              <span className="flex items-center gap-2">
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-full ${
                    isNext ? "bg-[#E7F3EF]" : "bg-[#F3EFE6]"
                  }`}
                >
                  {isNext ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <span className="h-1.5 w-1.5 rounded-full bg-[#9AA8A2]" />
                  )}
                </span>
                {label}
              </span>
              <time className="text-sm tabular-nums" dir="auto">
                {formatTime(timings[name])}
              </time>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
