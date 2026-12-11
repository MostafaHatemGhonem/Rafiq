from datetime import date, datetime

from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.accounts.models import User
from apps.common.timezones import DateWindowStatus, get_date_window_status
from apps.groups.models import Group
from apps.groups.selectors import is_group_member, list_user_active_group_timezones


def resolve_user_date_window(
    *,
    user: User,
    target_date: date,
    group: Group | None = None,
    now_utc: datetime | None = None,
) -> DateWindowStatus:
    """
    Resolve the effective recording window & 12-hour grace deadline for `(user, target_date)`.

    - Timezone is defined at the Group level (`Group.timezone`).
    - If `group` is passed explicitly, verify membership and use `group.timezone`.
    - Otherwise, evaluate across the user's active group timezones; if any active group's window
      is open for `target_date`, allow recording under the widest open group window.
    - If the user has not joined any group yet (solo user), fall back to `user.profile.default_timezone`.
    """
    if group is not None:
        if not is_group_member(user, group):
            raise PermissionDenied("لست عضوًا نشطًا في المجموعة المحددة.")
        return get_date_window_status(target_date, group.timezone, now_utc=now_utc)

    group_timezones = list_user_active_group_timezones(user)
    if group_timezones:
        statuses = [
            get_date_window_status(target_date, tz_name, now_utc=now_utc)
            for tz_name in group_timezones
        ]
        editable_statuses = [s for s in statuses if s.is_editable]
        if editable_statuses:
            return max(editable_statuses, key=lambda s: s.grace_deadline_at)
        return statuses[0]

    fallback_tz = getattr(getattr(user, "profile", None), "default_timezone", "Africa/Cairo")
    return get_date_window_status(target_date, fallback_tz, now_utc=now_utc)


def assert_date_is_editable_for_user(
    *,
    user: User,
    target_date: date,
    group: Group | None = None,
    now_utc: datetime | None = None,
) -> DateWindowStatus:
    """Raise a 400 ValidationError if `target_date` is outside the editable day + 12h grace window."""
    window = resolve_user_date_window(
        user=user,
        target_date=target_date,
        group=group,
        now_utc=now_utc,
    )
    if not window.is_editable:
        raise ValidationError(
            {
                "detail": window.reason,
                "target_date": target_date.isoformat(),
                "timezone": window.timezone_name,
                "is_read_only": window.is_read_only,
                "grace_deadline_at": window.grace_deadline_at.isoformat(),
            }
        )
    return window
