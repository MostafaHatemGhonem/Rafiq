import { describe, expect, it } from "vitest";
import {
  getNextPrayer,
  NextPrayerCalculationError,
} from "./get-next-prayer";

const cairoPrayerTimes = {
  date: "2026-12-12",
  timezone: "Africa/Cairo",
  timings: {
    Fajr: "05:16",
    Sunrise: "06:41",
    Dhuhr: "11:49",
    Asr: "14:38",
    Maghrib: "16:56",
    Isha: "18:16",
  },
};

function cairoTime(hour: number, minute: number, second = 0): Date {
  return new Date(
    Date.UTC(2026, 11, 12, hour - 2, minute, second)
  );
}

describe("getNextPrayer", () => {
  it("returns the next prayer and remaining duration using the prayer timezone", () => {
    const next = getNextPrayer(cairoPrayerTimes, cairoTime(13, 5));

    expect(next.name).toBe("Asr");
    expect(next.time).toBe("14:38");
    expect(next.nextPrayerAt.toISOString()).toBe("2026-12-12T12:38:00.000Z");
    expect(next.remainingMilliseconds).toBe(93 * 60 * 1_000);
  });

  it("keeps the prayer current during its starting minute and advances afterward", () => {
    const atPrayerTime = getNextPrayer(cairoPrayerTimes, cairoTime(14, 38, 30));
    const afterPrayerMinute = getNextPrayer(cairoPrayerTimes, cairoTime(14, 39));

    expect(atPrayerTime.name).toBe("Asr");
    expect(atPrayerTime.remainingMilliseconds).toBe(0);
    expect(afterPrayerMinute.name).toBe("Maghrib");
  });

  it("sets Fajr as the next prayer after Isha on the following local day", () => {
    const next = getNextPrayer(cairoPrayerTimes, cairoTime(23, 10));

    expect(next.name).toBe("Fajr");
    expect(next.time).toBe("05:16");
    expect(next.nextPrayerAt.toISOString()).toBe("2026-12-13T03:16:00.000Z");
  });

  it("rejects mismatched dates, invalid timezones, and malformed prayer times", () => {
    expect(() =>
      getNextPrayer(cairoPrayerTimes, new Date("2026-12-13T00:00:00.000Z"))
    ).toThrowError(expect.objectContaining({ code: "DATE_MISMATCH" }));
    expect(() =>
      getNextPrayer(
        { ...cairoPrayerTimes, timezone: "Not/A_Real_Zone" },
        cairoTime(13, 5)
      )
    ).toThrowError(NextPrayerCalculationError);
    expect(() =>
      getNextPrayer(
        {
          ...cairoPrayerTimes,
          timings: { ...cairoPrayerTimes.timings, Fajr: "5:16" },
        },
        cairoTime(13, 5)
      )
    ).toThrowError(expect.objectContaining({ code: "INVALID_TIME" }));
  });
});
