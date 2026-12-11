"""
Timezone & 12-Hour Grace Period calculation utilities.

Policy (per Product Requirements Document §5.8 & approved Group-level timezone decision):
- Each Group defines its own IANA timezone (`Group.timezone`, e.g., 'Africa/Cairo', 'Asia/Riyadh').
- A day ends at 00:00 (midnight) in the effective timezone.
- Recording and editing previous-day worship records remains open for 12 hours after the start of
  the next day (until 12:00 PM noon local time).
- Once 12:00 PM noon passes, that previous day's records become strictly Read-only.
- Future dates cannot be recorded in advance.
"""
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.conf import settings
from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils import timezone


def validate_timezone_name(value: str) -> None:
    """Validate that `value` is a valid IANA timezone identifier."""
    if not value or not isinstance(value, str):
        raise DjangoValidationError("يرجى تحديد منطقة زمنية صالحة.")
    try:
        ZoneInfo(value)
    except (ZoneInfoNotFoundError, KeyError, ValueError) as exc:
        raise DjangoValidationError(
            f"المنطقة الزمنية '{value}' غير صالحة. استخدم معرف IANA مثل Africa/Cairo أو Asia/Riyadh."
        ) from exc


def get_zoneinfo(tz_name: str | None) -> ZoneInfo:
    """Return a ZoneInfo object, falling back to DEFAULT_FALLBACK_TIMEZONE if invalid/empty."""
    effective = tz_name or getattr(settings, "DEFAULT_FALLBACK_TIMEZONE", "Africa/Cairo")
    try:
        return ZoneInfo(effective)
    except (ZoneInfoNotFoundError, KeyError, ValueError):
        return ZoneInfo("UTC")


def get_local_now(tz_name: str | None = None, now_utc: datetime | None = None) -> datetime:
    """Convert current UTC timestamp (or supplied `now_utc`) into the target IANA timezone."""
    base_now = now_utc if now_utc is not None else timezone.now()
    if timezone.is_naive(base_now):
        base_now = timezone.make_aware(base_now, ZoneInfo("UTC"))
    return base_now.astimezone(get_zoneinfo(tz_name))


def get_local_today(tz_name: str | None = None, now_utc: datetime | None = None) -> date:
    """Return today's calendar date in the target IANA timezone."""
    return get_local_now(tz_name=tz_name, now_utc=now_utc).date()


@dataclass(frozen=True)
class DateWindowStatus:
    target_date: date
    timezone_name: str
    local_now: datetime
    local_today: date
    grace_deadline_at: datetime
    is_editable: bool
    is_read_only: bool
    is_within_grace_period: bool
    is_future: bool
    remaining_grace_seconds: int
    reason: str

    def to_dict(self) -> dict:
        return {
            "target_date": self.target_date.isoformat(),
            "timezone": self.timezone_name,
            "local_now": self.local_now.isoformat(),
            "local_today": self.local_today.isoformat(),
            "grace_deadline_at": self.grace_deadline_at.isoformat(),
            "is_editable": self.is_editable,
            "is_read_only": self.is_read_only,
            "is_within_grace_period": self.is_within_grace_period,
            "is_future": self.is_future,
            "remaining_grace_seconds": self.remaining_grace_seconds,
            "reason": self.reason,
        }


def get_date_window_status(
    target_date: date,
    tz_name: str | None = None,
    now_utc: datetime | None = None,
) -> DateWindowStatus:
    """
    Evaluate whether `target_date` is currently open for recording/editing under `tz_name`.

    Grace deadline for `target_date` is `target_date + 1 day` at `00:00 + DAILY_REVIEW_GRACE_HOURS`
    (12:00 PM noon of the following day by default).
    """
    effective_tz_name = tz_name or getattr(settings, "DEFAULT_FALLBACK_TIMEZONE", "Africa/Cairo")
    tz = get_zoneinfo(effective_tz_name)
    local_now = get_local_now(effective_tz_name, now_utc=now_utc)
    local_today = local_now.date()

    grace_hours = int(getattr(settings, "DAILY_REVIEW_GRACE_HOURS", 12))
    next_day_midnight = datetime.combine(target_date + timedelta(days=1), time(0, 0), tzinfo=tz)
    grace_deadline = next_day_midnight + timedelta(hours=grace_hours)

    if target_date > local_today:
        return DateWindowStatus(
            target_date=target_date,
            timezone_name=effective_tz_name,
            local_now=local_now,
            local_today=local_today,
            grace_deadline_at=grace_deadline,
            is_editable=False,
            is_read_only=True,
            is_within_grace_period=False,
            is_future=True,
            remaining_grace_seconds=0,
            reason="لا يمكن تسجيل أنشطة أو عبادات لتاريخ مستقبلي.",
        )

    if target_date == local_today:
        remaining = max(0, int((grace_deadline - local_now).total_seconds()))
        return DateWindowStatus(
            target_date=target_date,
            timezone_name=effective_tz_name,
            local_now=local_now,
            local_today=local_today,
            grace_deadline_at=grace_deadline,
            is_editable=True,
            is_read_only=False,
            is_within_grace_period=False,
            is_future=False,
            remaining_grace_seconds=remaining,
            reason="التسجيل متاح لليوم الحالي.",
        )

    if local_now < grace_deadline:
        remaining = max(0, int((grace_deadline - local_now).total_seconds()))
        return DateWindowStatus(
            target_date=target_date,
            timezone_name=effective_tz_name,
            local_now=local_now,
            local_today=local_today,
            grace_deadline_at=grace_deadline,
            is_editable=True,
            is_read_only=False,
            is_within_grace_period=True,
            is_future=False,
            remaining_grace_seconds=remaining,
            reason="التسجيل متاح ضمن مهلة السماح (12 ساعة بعد نهاية اليوم).",
        )

    return DateWindowStatus(
        target_date=target_date,
        timezone_name=effective_tz_name,
        local_now=local_now,
        local_today=local_today,
        grace_deadline_at=grace_deadline,
        is_editable=False,
        is_read_only=True,
        is_within_grace_period=False,
        is_future=False,
        remaining_grace_seconds=0,
        reason="انتهت مهلة التسجيل (12 ساعة بعد نهاية اليوم)؛ أصبحت سجلات هذا اليوم للقراءة فقط.",
    )
