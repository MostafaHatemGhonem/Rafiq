import {
  DEFAULT_ASR_SCHOOL,
  DEFAULT_PRAYER_CALCULATION_METHOD,
} from "../constants/prayer-methods";
import type { PrayerTimesRepository } from "../repositories/prayer-times.repository";
import { alAdhanPrayerTimesProvider } from "./prayer-times-api";
import type {
  PrayerTimesRecord,
  PrayerTimesProvider,
  PrayerTimesProviderOptions,
  PrayerTimesRequest,
} from "../types/prayer-times.types";

export const PRAYER_TIMES_CACHE_MAX_AGE_MS = 6 * 60 * 60 * 1_000;

export function normalizePrayerTimesRequest(
  request: PrayerTimesRequest
): Required<PrayerTimesRequest> {
  return {
    ...request,
    method: request.method ?? DEFAULT_PRAYER_CALCULATION_METHOD,
    school: request.school ?? DEFAULT_ASR_SCHOOL,
  };
}

export function isPrayerTimesCacheStale(
  record: Pick<PrayerTimesRecord, "fetchedAt"> | null | undefined,
  now = Date.now()
): boolean {
  return !record || now - record.fetchedAt >= PRAYER_TIMES_CACHE_MAX_AGE_MS;
}

export async function fetchAndCachePrayerTimes(
  request: Required<PrayerTimesRequest>,
  repository: PrayerTimesRepository,
  options: PrayerTimesProviderOptions & { provider?: PrayerTimesProvider } = {}
): Promise<PrayerTimesRecord> {
  const { provider = alAdhanPrayerTimesProvider, ...providerOptions } = options;
  const prayerTimes = await provider.getPrayerTimes(request, providerOptions);
  return repository.save({
    ...prayerTimes,
    latitude: request.latitude,
    longitude: request.longitude,
    method: request.method,
    school: request.school,
    fetchedAt: Date.now(),
  });
}
