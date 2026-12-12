import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearManualPrayerLocation,
  CitySearchError,
  getSavedManualPrayerLocation,
  saveManualPrayerLocation,
  searchPrayerTimesCities,
} from "./city-search.service";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("prayer city search", () => {
  it("searches only after an explicit valid query and normalizes Photon coordinates", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          features: [
            {
              geometry: { coordinates: [31.0982562, 29.0729812] },
              properties: {
                name: "بني سويف",
                city: "بني سويف",
                country: "مصر",
              },
            },
          ],
        }),
        { status: 200 }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(searchPrayerTimesCities(" ")).rejects.toMatchObject({
      code: "INVALID_QUERY",
    });
    expect(fetchMock).not.toHaveBeenCalled();

    const results = await searchPrayerTimesCities("بني سويف");

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      latitude: 29.0729812,
      longitude: 31.0982562,
      label: "بني سويف, مصر",
    });
    const requestedUrl = new URL(
      String(fetchMock.mock.calls[0][0]),
      "https://app-rafiq.vercel.app"
    );
    expect(requestedUrl.pathname).toBe("/api/v1/city-search");
    expect(requestedUrl.searchParams.get("q")).toBe("بني سويف");
    expect(requestedUrl.searchParams.has("limit")).toBe(false);
  });

  it("saves the selected city locally and can clear it", () => {
    const values = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
        removeItem: (key: string) => values.delete(key),
      },
    });

    const selected = saveManualPrayerLocation({
      id: "cairo",
      label: "القاهرة، مصر",
      latitude: 30.0444,
      longitude: 31.2357,
    });

    expect(selected.source).toBe("manual");
    expect(getSavedManualPrayerLocation()).toEqual(selected);
    clearManualPrayerLocation();
    expect(getSavedManualPrayerLocation()).toBeNull();
  });

  it("reports a provider timeout distinctly", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ detail: "timeout" }), { status: 504 })
      )
    );

    await expect(searchPrayerTimesCities("Cairo timeout")).rejects.toMatchObject({
      code: "TIMEOUT",
    });
  });

  it("surfaces invalid saved location data instead of silently ignoring it", () => {
    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => JSON.stringify({ latitude: 400, longitude: 500 }),
      },
    });

    expect(() => getSavedManualPrayerLocation()).toThrowError(CitySearchError);
  });
});
