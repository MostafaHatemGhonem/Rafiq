import { Clock3 } from "lucide-react";
import type { NextPrayer } from "../utils/get-next-prayer";

const PRAYER_LABELS = {
  Fajr: "الفجر",
  Dhuhr: "الظهر",
  Asr: "العصر",
  Maghrib: "المغرب",
  Isha: "العشاء",
} as const;

function formatNumber(value: number): string {
  return new Intl.NumberFormat("ar-EG", { minimumIntegerDigits: 2 }).format(value);
}

function formatRemaining(milliseconds: number): string {
  const totalSeconds = Math.ceil(Math.max(0, milliseconds) / 1_000);
  const hours = Math.floor(totalSeconds / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  return `${formatNumber(hours)}:${formatNumber(minutes)}:${formatNumber(seconds)}`;
}

export function NextPrayerCard({
  prayer,
  formattedTime,
}: {
  prayer: NextPrayer;
  formattedTime: string;
}) {
  return (
    <section className="overflow-hidden rounded-3xl bg-[#0F5E4C] p-5 text-white shadow-sm sm:p-7">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-[#F5ECD7]">
            <Clock3 className="h-4 w-4" />
            الصلاة القادمة
          </div>
          <div>
            <h2 className="text-3xl font-extrabold sm:text-4xl">
              {PRAYER_LABELS[prayer.name]}
            </h2>
            <p className="mt-1 text-sm text-white/75">{formattedTime}</p>
          </div>
        </div>
        <div className="rounded-2xl bg-white/10 p-3 text-[#F5ECD7]">
          <Clock3 className="h-7 w-7" />
        </div>
      </div>
      <div className="mt-6 border-t border-white/15 pt-4">
        <p className="text-xs text-white/70">متبقي</p>
        <p
          className="mt-1 text-2xl font-bold tabular-nums tracking-wider"
          dir="ltr"
          aria-live="polite"
        >
          {formatRemaining(prayer.remainingMilliseconds)}
        </p>
      </div>
    </section>
  );
}
