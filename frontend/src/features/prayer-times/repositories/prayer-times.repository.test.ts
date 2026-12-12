import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, describe, expect, it } from "vitest";
import { PrayerTimesRepository } from "./prayer-times.repository";
import {
  CURRENT_OFFLINE_SCHEMA_VERSION,
  RafiqOfflineDatabase,
} from "@/lib/offline";

const activeDbs: Dexie[] = [];

function createDb(): RafiqOfflineDatabase {
  const db = new RafiqOfflineDatabase(
    `PrayerTimesTest_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  );
  activeDbs.push(db);
  return db;
}

afterEach(async () => {
  for (const db of activeDbs) {
    db.close();
    await Dexie.delete(db.name);
  }
  activeDbs.length = 0;
});

describe("PrayerTimesRepository", () => {
  it("persists and retrieves a record by its exact date, coordinates, method, and school", async () => {
    const db = createDb();
    const repository = new PrayerTimesRepository(db);
    const saved = await repository.save({
      date: "2026-12-12",
      latitude: 30.0444,
      longitude: 31.2357,
      method: 3,
      school: 0,
      timings: {
        Fajr: "05:16",
        Sunrise: "06:41",
        Dhuhr: "11:49",
        Asr: "14:38",
        Maghrib: "16:56",
        Isha: "18:16",
      },
      timezone: "Africa/Cairo",
      hijriDate: {
        date: "03-07-1448",
        day: "3",
        month: { number: 7, en: "Rajab", ar: "رَجَب" },
        year: "1448",
      },
      gregorianDate: {
        date: "12-12-2026",
        day: "12",
        month: { number: 12, en: "December", ar: "ديسمبر" },
        year: "2026",
      },
      calculationMethod: { id: 3, name: "Muslim World League" },
      fetchedAt: 1_797_051_600_000,
    });

    expect(await repository.getForRequest(saved)).toEqual(saved);
    expect(await db.syncQueue.count()).toBe(0);
  });

  it("does not reuse cached data for a different coordinate or calculation setting", async () => {
    const db = createDb();
    const repository = new PrayerTimesRepository(db);
    const saved = await repository.save({
      date: "2026-12-12",
      latitude: 30.0444,
      longitude: 31.2357,
      method: 3,
      school: 0,
      timings: {
        Fajr: "05:16",
        Sunrise: "06:41",
        Dhuhr: "11:49",
        Asr: "14:38",
        Maghrib: "16:56",
        Isha: "18:16",
      },
      timezone: "Africa/Cairo",
      hijriDate: {
        date: "03-07-1448",
        day: "3",
        month: { number: 7, en: "Rajab", ar: "رَجَب" },
        year: "1448",
      },
      gregorianDate: {
        date: "12-12-2026",
        day: "12",
        month: { number: 12, en: "December", ar: "ديسمبر" },
        year: "2026",
      },
      calculationMethod: { id: 3, name: "Muslim World League" },
      fetchedAt: 1_797_051_600_000,
    });

    expect(
      await repository.getForRequest({
        date: saved.date,
        latitude: saved.latitude + 0.0000001,
        longitude: saved.longitude,
        method: saved.method,
        school: saved.school,
      })
    ).toBeUndefined();
    expect(
      await repository.getForRequest({
        date: saved.date,
        latitude: saved.latitude,
        longitude: saved.longitude,
        method: 5,
        school: saved.school,
      })
    ).toBeUndefined();
  });

  it("rejects malformed dates and times instead of persisting an invalid cache record", async () => {
    const db = createDb();
    const repository = new PrayerTimesRepository(db);

    await expect(
      repository.save({
        date: "2026-02-30",
        latitude: 30.0444,
        longitude: 31.2357,
        method: 3,
        school: 0,
        timings: {
          Fajr: "25:16",
          Sunrise: "06:41",
          Dhuhr: "11:49",
          Asr: "14:38",
          Maghrib: "16:56",
          Isha: "18:16",
        },
        timezone: "Africa/Cairo",
        hijriDate: {
          date: "03-07-1448",
          day: "3",
          month: { number: 7, en: "Rajab", ar: "رَجَب" },
          year: "1448",
        },
        gregorianDate: {
          date: "30-02-2026",
          day: "30",
          month: { number: 2, en: "February", ar: "فبراير" },
          year: "2026",
        },
        calculationMethod: { id: 3, name: "Muslim World League" },
      })
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(await db.prayerTimes.count()).toBe(0);
  });

  it("adds the prayer-times store in v3 without losing existing v2 data", async () => {
    const dbName = `PrayerTimesMigration_${Date.now()}`;
    const legacy = new Dexie(dbName);
    legacy.version(1).stores({
      userData: "id, userId, [userId+key], syncState, updatedAt",
      syncQueue:
        "id, userId, status, [userId+status], idempotencyKey, [userId+entity+entityId], nextRetryAt, createdAt",
      syncMetadata: "key, userId, [userId+scope]",
      appCacheMetadata: "contentId, status, version",
    });
    legacy.version(2).stores({
      habitEntries:
        "id, userId, [userId+date], [userId+goalKey+date], syncState, updatedAt",
    });
    await legacy.open();
    await legacy.table("userData").put({
      id: "guest:reading-pos",
      userId: "guest",
      key: "reading-pos",
      value: { page: 42 },
      updatedAt: 1,
      localVersion: 1,
      serverRevision: null,
      syncState: "synced",
    });
    legacy.close();

    const upgraded = new RafiqOfflineDatabase(dbName);
    activeDbs.push(upgraded);
    await upgraded.open();

    expect(upgraded.verno).toBe(CURRENT_OFFLINE_SCHEMA_VERSION);
    expect(await upgraded.prayerTimes.count()).toBe(0);
    expect(await upgraded.table("userData").get("guest:reading-pos")).toMatchObject({
      value: { page: 42 },
    });
  });
});
