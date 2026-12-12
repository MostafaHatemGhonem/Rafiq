import { AppError } from "./http";

export const DEFAULT_FALLBACK_TIMEZONE =
  process.env.DEFAULT_TIMEZONE || "Africa/Cairo";
export const DAILY_REVIEW_GRACE_HOURS = 12;

export function isValidTimezoneName(tz: string): boolean {
  if (!tz || typeof tz !== "string") return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function assertValidTimezoneName(tz: string): string {
  if (!isValidTimezoneName(tz)) {
    throw new AppError(
      `المنطقة الزمنية '${tz}' غير صالحة. استخدم معرف IANA مثل Africa/Cairo أو Asia/Riyadh.`,
      400
    );
  }
  return tz;
}

export interface LocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  dateStr: string; // YYYY-MM-DD
}

export function getLocalParts(tzName: string, nowUtc: Date = new Date()): LocalParts {
  const safeTz = isValidTimezoneName(tzName) ? tzName : DEFAULT_FALLBACK_TIMEZONE;
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: safeTz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const map: Record<string, string> = {};
  for (const part of fmt.formatToParts(nowUtc)) {
    if (part.type !== "literal") map[part.type] = part.value;
  }
  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const hour = Number(map.hour) % 24;
  const minute = Number(map.minute);
  const second = Number(map.second);
  const dateStr = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return { year, month, day, hour, minute, second, dateStr };
}

export function getLocalToday(tzName: string, nowUtc: Date = new Date()): string {
  return getLocalParts(tzName, nowUtc).dateStr;
}

export function addDays(dateStr: string, deltaDays: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

export function isValidIsoDate(val: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(val) && !Number.isNaN(Date.parse(`${val}T00:00:00Z`));
}

export interface DateWindowStatus {
  target_date: string;
  timezone: string;
  local_now: string;
  local_today: string;
  grace_deadline_at: string;
  is_editable: boolean;
  is_read_only: boolean;
  is_within_grace_period: boolean;
  is_future: boolean;
  remaining_grace_seconds: number;
  reason: string;
}

/**
 * Evaluate the 12-hour grace period window for `targetDate` under IANA `tzName`.
 * - Today (`targetDate === localToday`): open (remaining = seconds until tomorrow 12:00 PM).
 * - Yesterday (`targetDate === localToday - 1`): open ONLY IF local hour < 12 (before 12:00 PM noon).
 * - Future (`targetDate > localToday`): rejected.
 * - Older or yesterday >= 12:00 PM: strictly Read-only.
 */
export function getDateWindowStatus(
  targetDate: string,
  tzName: string = DEFAULT_FALLBACK_TIMEZONE,
  nowUtc: Date = new Date()
): DateWindowStatus {
  const effectiveTz = isValidTimezoneName(tzName) ? tzName : DEFAULT_FALLBACK_TIMEZONE;
  const parts = getLocalParts(effectiveTz, nowUtc);
  const localToday = parts.dateStr;
  const yesterday = addDays(localToday, -1);
  const nextDayAfterTarget = addDays(targetDate, 1);

  const localNowIso = `${localToday}T${String(parts.hour).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")}:${String(parts.second).padStart(2, "0")}`;
  const graceDeadlineIso = `${nextDayAfterTarget}T${String(DAILY_REVIEW_GRACE_HOURS).padStart(2, "0")}:00:00`;

  const secondsSinceMidnight = parts.hour * 3600 + parts.minute * 60 + parts.second;
  const graceNoonSeconds = DAILY_REVIEW_GRACE_HOURS * 3600;

  if (targetDate > localToday) {
    return {
      target_date: targetDate,
      timezone: effectiveTz,
      local_now: localNowIso,
      local_today: localToday,
      grace_deadline_at: graceDeadlineIso,
      is_editable: false,
      is_read_only: true,
      is_within_grace_period: false,
      is_future: true,
      remaining_grace_seconds: 0,
      reason: "لا يمكن تسجيل أنشطة أو عبادات لتاريخ مستقبلي.",
    };
  }

  if (targetDate === localToday) {
    const remaining = 86400 - secondsSinceMidnight + graceNoonSeconds;
    return {
      target_date: targetDate,
      timezone: effectiveTz,
      local_now: localNowIso,
      local_today: localToday,
      grace_deadline_at: graceDeadlineIso,
      is_editable: true,
      is_read_only: false,
      is_within_grace_period: false,
      is_future: false,
      remaining_grace_seconds: Math.max(0, remaining),
      reason: "التسجيل متاح لليوم الحالي.",
    };
  }

  if (targetDate === yesterday && secondsSinceMidnight < graceNoonSeconds) {
    return {
      target_date: targetDate,
      timezone: effectiveTz,
      local_now: localNowIso,
      local_today: localToday,
      grace_deadline_at: graceDeadlineIso,
      is_editable: true,
      is_read_only: false,
      is_within_grace_period: true,
      is_future: false,
      remaining_grace_seconds: Math.max(0, graceNoonSeconds - secondsSinceMidnight),
      reason: "التسجيل متاح ضمن مهلة السماح (12 ساعة بعد نهاية اليوم).",
    };
  }

  return {
    target_date: targetDate,
    timezone: effectiveTz,
    local_now: localNowIso,
    local_today: localToday,
    grace_deadline_at: graceDeadlineIso,
    is_editable: false,
    is_read_only: true,
    is_within_grace_period: false,
    is_future: false,
    remaining_grace_seconds: 0,
    reason: "انتهت مهلة التسجيل (12 ساعة بعد نهاية اليوم)؛ أصبحت سجلات هذا اليوم للقراءة فقط.",
  };
}
