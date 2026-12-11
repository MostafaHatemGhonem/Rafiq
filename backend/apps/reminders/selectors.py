from datetime import date

from django.db.models import QuerySet

from apps.reminders.models import Reminder


def list_verified_reminders(
    *,
    topic: str | None = None,
    content_type: str | None = None,
) -> QuerySet[Reminder]:
    qs = Reminder.objects.select_related("source").filter(
        is_active=True,
        is_verified=True,
        source__is_verified=True,
    )
    if topic:
        qs = qs.filter(topic=topic)
    if content_type:
        qs = qs.filter(content_type=content_type)
    return qs.order_by("display_order", "created_at")


def get_daily_reminder(*, target_date: date) -> Reminder | None:
    """Select a deterministic verified Reminder of the Day based on the calendar date."""
    reminders = list(list_verified_reminders())
    if not reminders:
        return None
    index = target_date.toordinal() % len(reminders)
    return reminders[index]
