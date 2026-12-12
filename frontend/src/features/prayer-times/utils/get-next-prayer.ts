import type {
  PrayerName,
  PrayerTimes,
  PrayerTimings,
} from "../types/prayer-times.types";

const PRAYER_ORDER: readonly PrayerName[] = [
  "Fajr",
  "Dhuhr",
  "Asr",
  "Maghrib",
  "Isha",
];
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export type NextPrayerErrorCode =
  | "INVALID_DATE"
  | "INVALID_TIME"
  | "INVALID_TIMEZONE"
  | "DATE_MISMATCH"
  | "INVALID_LOCAL_TIME";

export class NextPrayerCalculationError extends Error {
  readonly code: NextPrayerErrorCode;
  readonly cause?: unknown;

  constructor(code: NextPrayerErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = "NextPrayerCalculationError";
    this.code = code;
    this.cause = cause;
  }
}

export interface NextPrayer {
  name: PrayerName;
  time: string;
  nextPrayerAt: Date;
  remainingMilliseconds: number;
}

interface ZonedDateTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function parseIsoDate(date: string): { year: number; month: number; day: number } {
  const match = ISO_DATE_RE.exec(date);
  if (!match) {
    throw new NextPrayerCalculationError(
      "INVALID_DATE",
      "Prayer date must use the YYYY-MM-DD format."
    );
  }

  const [, yearText, monthText, dayText] = match;
  const parts = {
    year: Number(yearText),
    month: Number(monthText),
    day: Number(dayText),
  };
  const parsed = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  if (
    parsed.getUTCFullYear() !== parts.year ||
    parsed.getUTCMonth() !== parts.month - 1 ||
    parsed.getUTCDate() !== parts.day
  ) {
    throw new NextPrayerCalculationError(
      "INVALID_DATE",
      "Prayer date is not a valid calendar date."
    );
  }
  return parts;
}

function getZonedParts(date: Date, timeZone: string): ZonedDateTimeParts {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      calendar: "gregory",
      numberingSystem: "latn",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date);
  } catch (cause) {
    throw new NextPrayerCalculationError(
      "INVALID_TIMEZONE",
      "Prayer times contain an invalid IANA timezone.",
      cause
    );
  }

  const value = (type: Intl.DateTimeFormatPartTypes): number => {
    const part = parts.find((item) => item.type === type)?.value;
    if (part === undefined) {
      throw new NextPrayerCalculationError(
        "INVALID_TIMEZONE",
        "Could not read the local date and time for the prayer timezone."
      );
    }
    return Number(part);
  };

  return {
    year: value("year"),
    month: value("month"),
    day: value("day"),
    hour: value("hour"),
    minute: value("minute"),
    second: value("second"),
  };
}

function toIsoDate(parts: Pick<ZonedDateTimeParts, "year" | "month" | "day">): string {
  return `${String(parts.year).padStart(4, "0")}-${String(parts.month).padStart(
    2,
    "0"
  )}-${String(parts.day).padStart(2, "0")}`;
}

function addOneDay(date: string): string {
  const { year, month, day } = parseIsoDate(date);
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  return toIsoDate({
    year: next.getUTCFullYear(),
    month: next.getUTCMonth() + 1,
    day: next.getUTCDate(),
  });
}

function toTimestampInTimezone(
  date: string,
  time: string,
  timeZone: string
): Date {
  const dateParts = parseIsoDate(date);
  const match = TIME_RE.exec(time);
  if (!match) {
    throw new NextPrayerCalculationError(
      "INVALID_TIME",
      `Prayer time "${time}" must use the HH:mm format.`
    );
  }

  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const desiredUtc = Date.UTC(
    dateParts.year,
    dateParts.month - 1,
    dateParts.day,
    hour,
    minute
  );
  let timestamp = desiredUtc;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const localParts = getZonedParts(new Date(timestamp), timeZone);
    const observedAsUtc = Date.UTC(
      localParts.year,
      localParts.month - 1,
      localParts.day,
      localParts.hour,
      localParts.minute,
      localParts.second
    );
    const offset = observedAsUtc - timestamp;
    const corrected = desiredUtc - offset;
    if (corrected === timestamp) break;
    timestamp = corrected;
  }

  const actual = getZonedParts(new Date(timestamp), timeZone);
  if (
    actual.year !== dateParts.year ||
    actual.month !== dateParts.month ||
    actual.day !== dateParts.day ||
    actual.hour !== hour ||
    actual.minute !== minute
  ) {
    throw new NextPrayerCalculationError(
      "INVALID_LOCAL_TIME",
      `The local prayer time ${date} ${time} does not exist in ${timeZone}.`
    );
  }
  return new Date(timestamp);
}

function validateTimings(timings: PrayerTimings): void {
  for (const prayer of PRAYER_ORDER) {
    if (!TIME_RE.test(timings[prayer])) {
      throw new NextPrayerCalculationError(
        "INVALID_TIME",
        `Prayer time for ${prayer} must use the HH:mm format.`
      );
    }
  }
}

export function getNextPrayer(
  prayerTimes: Pick<PrayerTimes, "date" | "timings" | "timezone">,
  currentDate: Date = new Date()
): NextPrayer {
  if (!Number.isFinite(currentDate.getTime())) {
    throw new NextPrayerCalculationError(
      "INVALID_DATE",
      "Current date must be a valid Date."
    );
  }
  parseIsoDate(prayerTimes.date);
  validateTimings(prayerTimes.timings);

  const localNow = getZonedParts(currentDate, prayerTimes.timezone);
  const localDate = toIsoDate(localNow);
  if (localDate !== prayerTimes.date) {
    throw new NextPrayerCalculationError(
      "DATE_MISMATCH",
      `Prayer times are for ${prayerTimes.date}, but the local date is ${localDate}.`
    );
  }

  const currentMinute = localNow.hour * 60 + localNow.minute;
  for (const name of PRAYER_ORDER) {
    const time = prayerTimes.timings[name];
    const match = TIME_RE.exec(time)!;
    const prayerMinute = Number(match[1]) * 60 + Number(match[2]);
    if (prayerMinute >= currentMinute) {
      const nextPrayerAt = toTimestampInTimezone(
        prayerTimes.date,
        time,
        prayerTimes.timezone
      );
      return {
        name,
        time,
        nextPrayerAt,
        remainingMilliseconds: Math.max(0, nextPrayerAt.getTime() - currentDate.getTime()),
      };
    }
  }

  const time = prayerTimes.timings.Fajr;
  const nextPrayerAt = toTimestampInTimezone(
    addOneDay(prayerTimes.date),
    time,
    prayerTimes.timezone
  );
  return {
    name: "Fajr",
    time,
    nextPrayerAt,
    remainingMilliseconds: Math.max(0, nextPrayerAt.getTime() - currentDate.getTime()),
  };
}
