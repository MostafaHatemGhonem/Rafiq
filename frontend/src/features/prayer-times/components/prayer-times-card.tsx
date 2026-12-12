import { CalendarDays, MapPin, Wifi, WifiOff } from "lucide-react";

export function PrayerTimesCard({
  locationLabel,
  timezone,
  hijriDate,
  gregorianDate,
  fetchedAt,
  isOnline,
  formatUpdatedAt,
}: {
  locationLabel: string;
  timezone: string;
  hijriDate: string;
  gregorianDate: string;
  fetchedAt: number;
  isOnline: boolean;
  formatUpdatedAt: (timestamp: number) => string;
}) {
  return (
    <section className="rafiq-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2 text-sm font-semibold text-[#34423E]">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#0F5E4C]" />
          <div className="min-w-0">
            <p className="truncate" dir="auto" title={locationLabel}>
              {locationLabel}
            </p>
            <p className="mt-0.5 truncate text-xs font-normal text-[#74817C]" dir="ltr">
              {timezone}
            </p>
          </div>
        </div>
        <div
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
            isOnline
              ? "bg-[#E7F3EF] text-[#0F5E4C]"
              : "bg-[#F8F0DC] text-[#8A6518]"
          }`}
        >
          {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
          {isOnline ? "متصل" : "دون اتصال"}
        </div>
      </div>

      <div className="my-4 grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-[#F8F6F0] p-3">
          <div className="mb-1 flex items-center gap-1.5 text-xs text-[#5D6C68]">
            <CalendarDays className="h-3.5 w-3.5" />
            التاريخ الهجري
          </div>
          <p className="text-sm font-bold text-[#1A2623]">{hijriDate}</p>
        </div>
        <div className="rounded-2xl bg-[#F8F6F0] p-3">
          <div className="mb-1 flex items-center gap-1.5 text-xs text-[#5D6C68]">
            <CalendarDays className="h-3.5 w-3.5" />
            التاريخ الميلادي
          </div>
          <p className="text-sm font-bold text-[#1A2623]">{gregorianDate}</p>
        </div>
      </div>

      <p className="text-xs text-[#74817C]">
        آخر تحديث: {formatUpdatedAt(fetchedAt)}
      </p>
    </section>
  );
}
