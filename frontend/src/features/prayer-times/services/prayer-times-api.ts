import { z } from "zod";
import {
  DEFAULT_ASR_SCHOOL,
  DEFAULT_PRAYER_CALCULATION_METHOD,
} from "../constants/prayer-methods";
import type {
  PrayerCalendarDate,
  PrayerTimes,
  PrayerTimesProvider,
  PrayerTimesProviderOptions,
  PrayerTimesRequest,
  PrayerTimings,
} from "../types/prayer-times.types";

const PRAYER_TIMES_API_BASE_URL = "https://api.aladhan.com/v1/timings";
export const DEFAULT_PRAYER_TIMES_REQUEST_TIMEOUT_MS = 10_000;
const calendarMonthSchema = z.object({
  number: z.number(),
  en: z.string(),
  ar: z.string().optional(),
});

const calendarDateSchema = z.object({
  date: z.string(),
  day: z.string(),
  month: calendarMonthSchema,
  year: z.string(),
});

const hijriCalendarDateSchema = calendarDateSchema.extend({
  month: calendarMonthSchema.extend({ ar: z.string() }),
});

const prayerTimesResponseSchema = z.object({
  code: z.number(),
  status: z.string(),
  data: z.object({
    timings: z.object({
      Fajr: z.string(),
      Sunrise: z.string(),
      Dhuhr: z.string(),
      Asr: z.string(),
      Maghrib: z.string(),
      Isha: z.string(),
    }),
    date: z.object({
      hijri: hijriCalendarDateSchema,
      gregorian: calendarDateSchema,
    }),
    meta: z.object({
      timezone: z.string(),
      method: z.object({
        id: z.number(),
        name: z.string(),
      }),
    }),
  }),
});

export type PrayerTimesApiErrorCode =
  | "INVALID_REQUEST"
  | "NETWORK_ERROR"
  | "HTTP_ERROR"
  | "API_ERROR"
  | "INVALID_RESPONSE"
  | "TIMEOUT";

export class PrayerTimesApiError extends Error {
  readonly code: PrayerTimesApiErrorCode;
  readonly status?: number;
  readonly cause?: unknown;

  constructor(
    code: PrayerTimesApiErrorCode,
    message: string,
    options: { status?: number; cause?: unknown } = {}
  ) {
    super(message);
    this.name = "PrayerTimesApiError";
    this.code = code;
    this.status = options.status;
    this.cause = options.cause;
  }
}

function isValidIsoDate(date: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return false;

  const [, year, month, day] = match;
  const parsedDate = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  return (
    parsedDate.getUTCFullYear() === Number(year) &&
    parsedDate.getUTCMonth() === Number(month) - 1 &&
    parsedDate.getUTCDate() === Number(day)
  );
}

function validateRequest(params: PrayerTimesRequest): void {
  if (
    !isValidIsoDate(params.date) ||
    !Number.isFinite(params.latitude) ||
    params.latitude < -90 ||
    params.latitude > 90 ||
    !Number.isFinite(params.longitude) ||
    params.longitude < -180 ||
    params.longitude > 180 ||
    (params.method !== undefined &&
      (!Number.isInteger(params.method) || params.method < 0)) ||
    (params.school !== undefined &&
      (!Number.isInteger(params.school) || params.school < 0))
  ) {
    throw new PrayerTimesApiError(
      "INVALID_REQUEST",
      "Prayer times require a valid ISO date, coordinates, and integer calculation settings."
    );
  }
}

function toApiDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-");
  return `${day}-${month}-${year}`;
}

function normalizeTime(value: string, prayer: string, date: string): string {
  const normalized = value.trim();
  const isoMatch =
    /^(\d{4}-\d{2}-\d{2})T((?:[01]\d|2[0-3]):[0-5]\d)(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:0\d|1\d|2[0-3]):[0-5]\d)?$/.exec(
      normalized
    );
  const plainMatch = /^(\d{1,2}):([0-5]\d)(?:\s*\([^)]*\))?$/.exec(normalized);
  if (isoMatch && isoMatch[1] !== date) {
    throw new PrayerTimesApiError(
      "INVALID_RESPONSE",
      `AlAdhan returned a ${prayer} time for a different date.`
    );
  }
  const time =
    isoMatch?.[2] ??
    (plainMatch
      ? `${plainMatch[1].padStart(2, "0")}:${plainMatch[2]}`
      : undefined);
  if (!time || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new PrayerTimesApiError(
      "INVALID_RESPONSE",
      `AlAdhan returned an invalid ${prayer} time.`
    );
  }
  const [hours, minutes] = time.split(":");
  return `${hours.padStart(2, "0")}:${minutes}`;
}

function normalizeCalendarDate(date: z.infer<typeof calendarDateSchema>): PrayerCalendarDate {
  return {
    date: date.date,
    day: date.day,
    month: date.month,
    year: date.year,
  };
}

export async function fetchPrayerTimes(
  params: PrayerTimesRequest,
  options: PrayerTimesProviderOptions = {}
): Promise<PrayerTimes> {
  validateRequest(params);
  const timeoutMs = options.timeoutMs ?? DEFAULT_PRAYER_TIMES_REQUEST_TIMEOUT_MS;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new PrayerTimesApiError(
      "INVALID_REQUEST",
      "Prayer-times request timeout must be a positive number."
    );
  }

  const url = new URL(`${PRAYER_TIMES_API_BASE_URL}/${toApiDate(params.date)}`);
  url.searchParams.set("latitude", String(params.latitude));
  url.searchParams.set("longitude", String(params.longitude));
  url.searchParams.set(
    "method",
    String(params.method ?? DEFAULT_PRAYER_CALCULATION_METHOD)
  );
  url.searchParams.set("school", String(params.school ?? DEFAULT_ASR_SCHOOL));
  url.searchParams.set("iso8601", "true");

  const controller = new AbortController();
  let timedOut = false;
  const abortRequest = () => controller.abort(options.signal?.reason);
  if (options.signal?.aborted) {
    abortRequest();
  } else {
    options.signal?.addEventListener("abort", abortRequest, { once: true });
  }
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    let response: Response;
    try {
      response = await fetch(url, {
        cache: "no-store",
        signal: controller.signal,
      });
    } catch (cause) {
      if (timedOut) {
        throw new PrayerTimesApiError(
          "TIMEOUT",
          "The AlAdhan prayer-times request timed out.",
          { cause }
        );
      }
      if (options.signal?.aborted) throw cause;
      throw new PrayerTimesApiError(
        "NETWORK_ERROR",
        "Could not connect to the AlAdhan prayer times service.",
        { cause }
      );
    }

    if (!response.ok) {
      throw new PrayerTimesApiError(
        "HTTP_ERROR",
        `AlAdhan returned HTTP ${response.status}.`,
        { status: response.status }
      );
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch (cause) {
      if (timedOut) {
        throw new PrayerTimesApiError(
          "TIMEOUT",
          "The AlAdhan prayer-times request timed out.",
          { cause }
        );
      }
      if (options.signal?.aborted) throw cause;
      throw new PrayerTimesApiError(
        "INVALID_RESPONSE",
        "AlAdhan returned a response that was not valid JSON.",
        { cause }
      );
    }

    const envelope = z
      .object({ code: z.number(), status: z.string() })
      .passthrough()
      .safeParse(payload);
    if (!envelope.success) {
      throw new PrayerTimesApiError(
        "INVALID_RESPONSE",
        "AlAdhan returned an unexpected response."
      );
    }
    if (envelope.data.code !== 200) {
      throw new PrayerTimesApiError(
        "API_ERROR",
        `AlAdhan rejected the request: ${envelope.data.status}.`,
        { status: envelope.data.code }
      );
    }

    const parsed = prayerTimesResponseSchema.safeParse(payload);
    if (!parsed.success) {
      throw new PrayerTimesApiError(
        "INVALID_RESPONSE",
        "AlAdhan returned prayer times in an unexpected format.",
        { cause: parsed.error }
      );
    }

    const rawTimings = parsed.data.data.timings;
    const timings: PrayerTimings = {
      Fajr: normalizeTime(rawTimings.Fajr, "Fajr", params.date),
      Sunrise: normalizeTime(rawTimings.Sunrise, "Sunrise", params.date),
      Dhuhr: normalizeTime(rawTimings.Dhuhr, "Dhuhr", params.date),
      Asr: normalizeTime(rawTimings.Asr, "Asr", params.date),
      Maghrib: normalizeTime(rawTimings.Maghrib, "Maghrib", params.date),
      Isha: normalizeTime(rawTimings.Isha, "Isha", params.date),
    };

    return {
      date: params.date,
      timings,
      timezone: parsed.data.data.meta.timezone,
      hijriDate: normalizeCalendarDate(parsed.data.data.date.hijri),
      gregorianDate: normalizeCalendarDate(parsed.data.data.date.gregorian),
      calculationMethod: parsed.data.data.meta.method,
    };
  } finally {
    clearTimeout(timeoutId);
    options.signal?.removeEventListener("abort", abortRequest);
  }
}

export const alAdhanPrayerTimesProvider: PrayerTimesProvider = {
  getPrayerTimes: fetchPrayerTimes,
};
