import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchPrayerTimes, PrayerTimesApiError } from "./prayer-times-api";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchPrayerTimes", () => {
  it("requests AlAdhan with the agreed defaults and returns normalized typed data", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          code: 200,
          status: "OK",
          data: {
            timings: {
              Fajr: "2026-12-12T05:16:00+02:00",
              Sunrise: "06:41",
              Dhuhr: "11:49",
              Asr: "14:38",
              Maghrib: "16:56",
              Isha: "18:16 (EET)",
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
                month: { number: 12, en: "December" },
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

    const result = await fetchPrayerTimes({
      date: "2026-12-12",
      latitude: 30.0444,
      longitude: 31.2357,
    });

    const requestedUrl = new URL(String(fetchMock.mock.calls[0][0]));
    expect(requestedUrl.pathname).toBe("/v1/timings/12-12-2026");
    expect(requestedUrl.searchParams.get("method")).toBe("3");
    expect(requestedUrl.searchParams.get("school")).toBe("0");
    expect(requestedUrl.searchParams.get("iso8601")).toBe("true");
    expect(result.timings.Fajr).toBe("05:16");
    expect(result.timings.Isha).toBe("18:16");
    expect(result.hijriDate.month.en).toBe("Rajab");
    expect(result.gregorianDate.month.ar).toBeUndefined();
    expect(result.timezone).toBe("Africa/Cairo");
  });

  it("rejects invalid dates and coordinates before making a request", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      fetchPrayerTimes({
        date: "2026-02-30",
        latitude: 30.0444,
        longitude: 31.2357,
      })
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });
    await expect(
      fetchPrayerTimes({
        date: "2026-12-12",
        latitude: 91,
        longitude: 31.2357,
      })
    ).rejects.toMatchObject({ code: "INVALID_REQUEST" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports a request timeout separately from cancellation by the caller", async () => {
    const fetchMock = vi.fn(
      (_url: URL, options: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          options.signal?.addEventListener(
            "abort",
            () => reject(new DOMException("Aborted", "AbortError")),
            { once: true }
          );
        })
    );
    vi.stubGlobal("fetch", fetchMock);
    const params = {
      date: "2026-12-12",
      latitude: 30.0444,
      longitude: 31.2357,
    };

    await expect(fetchPrayerTimes(params, { timeoutMs: 5 })).rejects.toMatchObject({
      code: "TIMEOUT",
    });

    const abortController = new AbortController();
    const request = fetchPrayerTimes(params, { signal: abortController.signal });
    abortController.abort();
    await expect(request).rejects.toMatchObject({ name: "AbortError" });
  });

  it("reports invalid API response data instead of returning a success-shaped fallback", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ code: 200, status: "OK", data: {} }), {
          status: 200,
        })
      )
    );

    await expect(
      fetchPrayerTimes({
        date: "2026-12-12",
        latitude: 30.0444,
        longitude: 31.2357,
      })
    ).rejects.toBeInstanceOf(PrayerTimesApiError);
  });
});
