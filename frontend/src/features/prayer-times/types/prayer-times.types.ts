export type PrayerName = "Fajr" | "Dhuhr" | "Asr" | "Maghrib" | "Isha";

export interface PrayerTimings {
  Fajr: string;
  Sunrise: string;
  Dhuhr: string;
  Asr: string;
  Maghrib: string;
  Isha: string;
}

export interface PrayerTimesLocation {
  latitude: number;
  longitude: number;
}

export interface SelectedPrayerLocation extends PrayerTimesLocation {
  label: string;
  source: "device" | "manual";
}

export interface PrayerCitySearchResult extends PrayerTimesLocation {
  id: string;
  label: string;
}

export interface PrayerTimesRequest extends PrayerTimesLocation {
  /** Calendar date in ISO format: YYYY-MM-DD. */
  date: string;
  method?: number;
  school?: 0 | 1;
}

export interface PrayerTimesProviderOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface PrayerTimesProvider {
  getPrayerTimes(
    request: Required<PrayerTimesRequest>,
    options?: PrayerTimesProviderOptions
  ): Promise<PrayerTimes>;
}

export interface PrayerCalendarDate {
  date: string;
  day: string;
  month: {
    number: number;
    en: string;
    ar?: string;
  };
  year: string;
}

export interface PrayerTimes {
  date: string;
  timings: PrayerTimings;
  timezone: string;
  hijriDate: PrayerCalendarDate;
  gregorianDate: PrayerCalendarDate;
  calculationMethod: {
    id: number;
    name: string;
  };
}

export interface PrayerTimesRecord extends PrayerTimes {
  id: string;
  latitude: number;
  longitude: number;
  method: number;
  school: number;
  fetchedAt: number;
}
