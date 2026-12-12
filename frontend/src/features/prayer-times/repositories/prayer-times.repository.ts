import type { Table } from "dexie";
import { getOfflineDb, OfflineRepositoryError } from "@/lib/offline";
import type { RafiqOfflineDatabase } from "@/lib/offline/db/database";
import type {
  PrayerTimesRecord,
  PrayerTimings,
} from "../types/prayer-times.types";

export type PrayerTimesCacheKey = Pick<
  PrayerTimesRecord,
  "date" | "latitude" | "longitude" | "method" | "school"
>;

export type SavePrayerTimesInput = Omit<
  PrayerTimesRecord,
  "id" | "fetchedAt"
> & {
  fetchedAt?: number;
};

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const PRAYER_TIMING_KEYS: readonly (keyof PrayerTimings)[] = [
  "Fajr",
  "Sunrise",
  "Dhuhr",
  "Asr",
  "Maghrib",
  "Isha",
];

function isValidDate(date: string): boolean {
  if (!ISO_DATE_RE.test(date)) return false;
  const [year, month, day] = date.split("-").map(Number);
  const parsedDate = new Date(Date.UTC(year, month - 1, day));
  return (
    parsedDate.getUTCFullYear() === year &&
    parsedDate.getUTCMonth() === month - 1 &&
    parsedDate.getUTCDate() === day
  );
}

function buildRecordId(key: PrayerTimesCacheKey): string {
  if (
    !isValidDate(key.date) ||
    !Number.isFinite(key.latitude) ||
    key.latitude < -90 ||
    key.latitude > 90 ||
    !Number.isFinite(key.longitude) ||
    key.longitude < -180 ||
    key.longitude > 180 ||
    !Number.isInteger(key.method) ||
    key.method < 0 ||
    !Number.isInteger(key.school) ||
    key.school < 0
  ) {
    throw new OfflineRepositoryError(
      "VALIDATION_ERROR",
      "مفتاح مواقيت الصلاة يحتوي على تاريخ أو موقع أو إعدادات غير صالحة."
    );
  }

  // Keep the full coordinate values in the key; rounding could mix distinct locations.
  return [
    key.date,
    String(key.latitude),
    String(key.longitude),
    key.method,
    key.school,
  ].join("_");
}

export class PrayerTimesRepository {
  private readonly db: RafiqOfflineDatabase;

  constructor(db: RafiqOfflineDatabase = getOfflineDb()) {
    this.db = db;
  }

  private get table(): Table<PrayerTimesRecord, string> {
    return this.db.prayerTimes;
  }

  getForRequest(key: PrayerTimesCacheKey): Promise<PrayerTimesRecord | undefined> {
    return this.table.get(buildRecordId(key));
  }

  async save(input: SavePrayerTimesInput): Promise<PrayerTimesRecord> {
    const id = buildRecordId(input);
    const fetchedAt = input.fetchedAt ?? Date.now();
    if (
      !input.timezone.trim() ||
      !Number.isFinite(fetchedAt) ||
      fetchedAt < 0 ||
      !PRAYER_TIMING_KEYS.every((key) => TIME_RE.test(input.timings[key]))
    ) {
      throw new OfflineRepositoryError(
        "VALIDATION_ERROR",
        "بيانات مواقيت الصلاة غير صالحة للتخزين."
      );
    }

    const record: PrayerTimesRecord = {
      ...input,
      id,
      fetchedAt,
    };
    await this.table.put(record);
    return record;
  }
}
