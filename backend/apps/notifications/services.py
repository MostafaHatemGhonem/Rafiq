from datetime import datetime, timedelta

from django.db import transaction
from django.utils import timezone

from apps.accounts.models import User
from apps.common.timezones import get_local_now
from apps.notifications.models import (
    Notification,
    NotificationPreference,
    NotificationType,
)


def ensure_notification_preferences(*, user: User) -> NotificationPreference:
    prefs, _ = NotificationPreference.objects.get_or_create(user=user)
    return prefs


@transaction.atomic
def create_notification(
    *,
    recipient: User,
    notification_type: str,
    title: str,
    body: str,
    group=None,
    action_url: str = "",
    dedup_key: str = "",
) -> Notification | None:
    """Create an in-app notification if allowed by the recipient's NotificationPreference."""
    prefs = ensure_notification_preferences(user=recipient)
    if not prefs.allows_type(notification_type):
        return None

    if dedup_key and Notification.objects.filter(recipient=recipient, dedup_key=dedup_key).exists():
        return None

    return Notification.objects.create(
        recipient=recipient,
        notification_type=notification_type,
        title=title,
        body=body,
        group=group,
        action_url=action_url,
        dedup_key=dedup_key,
    )


@transaction.atomic
def mark_notification_as_read(*, notification: Notification, user: User) -> Notification:
    if notification.recipient_id == user.id and not notification.is_read:
        notification.is_read = True
        notification.read_at = timezone.now()
        notification.save(update_fields=["is_read", "read_at", "updated_at"])
    return notification


@transaction.atomic
def mark_all_notifications_as_read(*, user: User) -> int:
    now = timezone.now()
    return Notification.objects.filter(recipient=user, is_read=False).update(
        is_read=True,
        read_at=now,
    )


def dispatch_grace_period_warnings(*, now_utc: datetime | None = None) -> int:
    """
    Scan active groups whose local time is in the final morning hours (08:00..11:59) before the
    12:00 PM grace deadline and notify members who still have unrecorded items for yesterday.
    Idempotent per `(user, yesterday_date)` via `dedup_key`.
    """
    from apps.daily_review.selectors import build_daily_review_summary
    from apps.groups.models import Group
    from apps.groups.selectors import list_active_group_memberships

    sent_count = 0
    for group in Group.objects.filter(is_active=True):
        local_now = get_local_now(group.timezone, now_utc=now_utc)
        if not (8 <= local_now.hour < 12):
            continue
        yesterday = local_now.date() - timedelta(days=1)
        for membership in list_active_group_memberships(group):
            summary = build_daily_review_summary(
                user=membership.user,
                review_date=yesterday,
                group=group,
                now_utc=now_utc,
            )
            if summary["counts"]["unrecorded"] > 0:
                notif = create_notification(
                    recipient=membership.user,
                    notification_type=NotificationType.GRACE_PERIOD,
                    title="تذكير قبل إغلاق مهلة تسجيل الأمس",
                    body=(
                        f"لديك {summary['counts']['unrecorded']} أنشطة غير مسجلة ليوم أمس ({yesterday.isoformat()}). "
                        "يمكنك استكمال تسجيلها قبل الساعة 12:00 ظهرًا بتوقيت المجموعة."
                    ),
                    group=group,
                    action_url=f"/daily-review?date={yesterday.isoformat()}",
                    dedup_key=f"grace_warn:{membership.user_id}:{yesterday.isoformat()}",
                )
                if notif is not None:
                    sent_count += 1
    return sent_count
