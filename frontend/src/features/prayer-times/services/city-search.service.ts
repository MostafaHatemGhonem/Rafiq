import { z } from "zod";
import { ApiError, apiRequest } from "@/lib/api";
import type {
  PrayerCitySearchResult,
  SelectedPrayerLocation,
} from "../types/prayer-times.types";

const LOCATION_STORAGE_KEY = "rafiq.prayer-times.manual-location.v1";
const SEARCH_CACHE_TTL_MS = 24 * 60 * 60 * 1_000;
const MIN_SEARCH_INTERVAL_MS = 1_000;
const MAX_SEARCH_CACHE_ENTRIES = 50;

const photonResponseSchema = z.object({
  features: z.array(
    z.object({
      geometry: z.object({
        coordinates: z.tuple([z.number(), z.number()]),
      }),
      properties: z
        .object({
          name: z.string().nullish(),
          city: z.string().nullish(),
          district: z.string().nullish(),
          county: z.string().nullish(),
          state: z.string().nullish(),
          country: z.string().nullish(),
        })
        .passthrough(),
    })
  ),
});

const savedLocationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  label: z.string().trim().min(1),
  source: z.literal("manual"),
});

export type CitySearchErrorCode =
  | "INVALID_QUERY"
  | "NETWORK_ERROR"
  | "HTTP_ERROR"
  | "AUTH_ERROR"
  | "TIMEOUT"
  | "INVALID_RESPONSE"
  | "STORAGE_ERROR";

export class CitySearchError extends Error {
  readonly code: CitySearchErrorCode;
  readonly cause?: unknown;

  constructor(code: CitySearchErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = "CitySearchError";
    this.code = code;
    this.cause = cause;
  }
}

interface CachedSearch {
  expiresAt: number;
  results: PrayerCitySearchResult[];
}

const searchCache = new Map<string, CachedSearch>();
let lastSearchStartedAt = 0;
let requestQueue: Promise<void> = Promise.resolve();

function getResultLabel(properties: z.infer<
  typeof photonResponseSchema
>["features"][number]["properties"]): string | null {
  const placeName = properties.name ?? properties.city ?? properties.county;
  if (!placeName) return null;

  return [
    placeName,
    properties.district,
    properties.state,
    properties.country,
  ]
    .filter(
      (part, index, parts): part is string =>
        Boolean(part) && parts.indexOf(part) === index
    )
    .join(", ");
}

function parseSearchResults(payload: unknown): PrayerCitySearchResult[] {
  const parsed = photonResponseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new CitySearchError(
      "INVALID_RESPONSE",
      "The city search service returned an unexpected response.",
      parsed.error
    );
  }

  return parsed.data.features.flatMap((feature) => {
    const [longitude, latitude] = feature.geometry.coordinates;
    const label = getResultLabel(feature.properties);
    if (
      !label ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      return [];
    }
    return [
      {
        id: `${latitude},${longitude}:${label}`,
        latitude,
        longitude,
        label,
      },
    ];
  });
}

async function requestCitySearch(
  query: string,
  normalizedQuery: string
): Promise<PrayerCitySearchResult[]> {
  const cached = searchCache.get(normalizedQuery);
  if (cached && cached.expiresAt > Date.now()) return cached.results;

  const params = new URLSearchParams({ q: query });
  let payload: unknown;
  try {
    payload = await apiRequest<unknown>(`/city-search/?${params.toString()}`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
  } catch (cause) {
    if (cause instanceof ApiError && cause.status === 401) {
      throw new CitySearchError(
        "AUTH_ERROR",
        "Sign in again before searching for a city.",
        cause
      );
    }
    if (cause instanceof ApiError && cause.status === 504) {
      throw new CitySearchError(
        "TIMEOUT",
        "The city search service timed out.",
        cause
      );
    }
    throw new CitySearchError(
      cause instanceof ApiError && cause.status > 0
        ? "HTTP_ERROR"
        : "NETWORK_ERROR",
      cause instanceof Error
        ? cause.message
        : "Could not connect to the city search service.",
      cause
    );
  }

  const results = parseSearchResults(payload);
  if (searchCache.size >= MAX_SEARCH_CACHE_ENTRIES) {
    const oldestEntry = searchCache.keys().next().value;
    if (oldestEntry) searchCache.delete(oldestEntry);
  }
  searchCache.set(normalizedQuery, {
    expiresAt: Date.now() + SEARCH_CACHE_TTL_MS,
    results,
  });
  return results;
}

export function searchPrayerTimesCities(
  query: string
): Promise<PrayerCitySearchResult[]> {
  const trimmedQuery = query.trim();
  if (trimmedQuery.length < 2 || trimmedQuery.length > 120) {
    return Promise.reject(
      new CitySearchError(
        "INVALID_QUERY",
        "Enter a city or place name between 2 and 120 characters."
      )
    );
  }

  const normalizedQuery = trimmedQuery.toLocaleLowerCase();
  const cached = searchCache.get(normalizedQuery);
  if (cached && cached.expiresAt > Date.now()) {
    return Promise.resolve(cached.results);
  }

  const task = requestQueue.then(async () => {
    const queuedCache = searchCache.get(normalizedQuery);
    if (queuedCache && queuedCache.expiresAt > Date.now()) {
      return queuedCache.results;
    }

    const waitMs = Math.max(
      0,
      MIN_SEARCH_INTERVAL_MS - (Date.now() - lastSearchStartedAt)
    );
    if (waitMs > 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, waitMs));
    }
    lastSearchStartedAt = Date.now();
    return requestCitySearch(trimmedQuery, normalizedQuery);
  });
  requestQueue = task.then(
    () => undefined,
    () => undefined
  );
  return task;
}

export function getSavedManualPrayerLocation(): SelectedPrayerLocation | null {
  if (typeof window === "undefined") return null;

  let storedValue: string | null;
  try {
    storedValue = window.localStorage.getItem(LOCATION_STORAGE_KEY);
  } catch (cause) {
    throw new CitySearchError(
      "STORAGE_ERROR",
      "Could not read the saved prayer location from this device.",
      cause
    );
  }
  if (storedValue === null) return null;

  let parsedValue: unknown;
  try {
    parsedValue = JSON.parse(storedValue);
  } catch (cause) {
    throw new CitySearchError(
      "STORAGE_ERROR",
      "The saved prayer location on this device is invalid.",
      cause
    );
  }

  const parsed = savedLocationSchema.safeParse(parsedValue);
  if (!parsed.success) {
    throw new CitySearchError(
      "STORAGE_ERROR",
      "The saved prayer location on this device is invalid.",
      parsed.error
    );
  }
  return parsed.data;
}

export function saveManualPrayerLocation(
  location: PrayerCitySearchResult
): SelectedPrayerLocation {
  if (typeof window === "undefined") {
    throw new CitySearchError(
      "STORAGE_ERROR",
      "Prayer locations can only be saved in the browser."
    );
  }
  const parsedLocation = savedLocationSchema.safeParse({
    ...location,
    source: "manual",
  });
  if (!parsedLocation.success) {
    throw new CitySearchError(
      "INVALID_RESPONSE",
      "The selected city contains invalid coordinates.",
      parsedLocation.error
    );
  }
  const selectedLocation = parsedLocation.data;
  try {
    window.localStorage.setItem(
      LOCATION_STORAGE_KEY,
      JSON.stringify(selectedLocation)
    );
  } catch (cause) {
    throw new CitySearchError(
      "STORAGE_ERROR",
      "Could not save the selected prayer location on this device.",
      cause
    );
  }
  return selectedLocation;
}

export function clearManualPrayerLocation(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(LOCATION_STORAGE_KEY);
  } catch (cause) {
    throw new CitySearchError(
      "STORAGE_ERROR",
      "Could not remove the saved prayer location from this device.",
      cause
    );
  }
}
