import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RafiqOfflineDatabase } from "@/lib/offline";
import { PrayerTimesRepository } from "../repositories/prayer-times.repository";
import type { PrayerTimesRequest } from "../types/prayer-times.types";
import {
  fetchAndCachePrayerTimes,
  isPrayerTimesCacheStale,
  normalizePrayerTimesRequest,
  PRAYER_TIMES_CACHE_MAX_AGE_MS,
} from "./prayer-times.service";

const activeDbs: Dexie[] = [];

afterEach(async () => {
  vi.unstubAllGlobals();
  for (const db of activeDbs) {
    db.close();
    await Dexie.delete(db.name);
  }
  activeDbs.length = 0;
});

describe("prayer-times query service", () => {
  it("uses Muslim World League and Shafi'i defaults when settings are omitted", () => {
    const request: PrayerTimesRequest = {
      date: "2026-12-12",
      latitude: 30.0444,
      longitude: 31.2357,
    };

    expect(normalizePrayerTimesRequest(request)).toMatchObject({
      method: 3,
      school: 0,
    });
  });

  it("marks missing or six-hour-old records stale but keeps newer records fresh", () => {
    const now = 1_800_000_000_000;

    expect(isPrayerTimesCacheStale(undefined, now)).toBe(true);
    expect(isPrayerTimesCacheStale(null, now)).toBe(true);
    expect(
      isPrayerTimesCacheStale(
        { fetchedAt: now - PRAYER_TIMES_CACHE_MAX_AGE_MS },
        now
      )
    ).toBe(true);
    expect(
      isPrayerTimesCacheStale(
        { fetchedAt: now - PRAYER_TIMES_CACHE_MAX_AGE_MS + 1 },
        now
      )
    ).toBe(false);
  });

  it("fetches AlAdhan timings and persists them to the local repository", async () => {
    const db = new RafiqOfflineDatabase(
      `PrayerTimesServiceTest_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
    );
    activeDbs.push(db);
    const repository = new PrayerTimesRepository(db);
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          code: 200,
          status: "OK",
          data: {
            timings: {
              Fajr: "05:16",
              Sunrise: "06:41",
              Dhuhr: "11:49",
              Asr: "14:38",
              Maghrib: "16:56",
              Isha: "18:16",
            },
            date: {
              hijri: {
                date: "03-07-1448",
                day: "3",
                month: { number: 7, en: "Rajab", ar: "رَجَب" },
                year: "1448",
              },
              gregorian: {
                date: "12-12-2026",
                day: "12",
                month: { number: 12, en: "December", ar: "ديسمبر" },
                year: "2026",
              },
            },
            meta: {
              timezone: "Africa/Cairo",
              method: { id: 3, name: "Muslim World League" },
            },
          },
        }),
        { status: 200 }
      )
    );
    vi.stubGlobal("fetch", fetchMock);
    const request = normalizePrayerTimesRequest({
      date: "2026-12-12",
      latitude: 30.0444,
      longitude: 31.2357,
    });

    const result = await fetchAndCachePrayerTimes(request, repository);

    expect(result.id).toBe(
      "2026-12-12_30.0444_31.2357_3_0"
    );
    expect(result.timings.Fajr).toBe("05:16");
    expect(await repository.getForRequest(request)).toEqual(result);
    expect(new URL(String(fetchMock.mock.calls[0][0])).searchParams.get("method")).toBe(
      "3"
    );
  });
});
