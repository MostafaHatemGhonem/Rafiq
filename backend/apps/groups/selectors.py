from datetime import date, timedelta
from uuid import UUID

from django.db.models import QuerySet

from apps.accounts.models import User
from apps.common.timezones import get_date_window_status, get_local_today
from apps.groups.models import Group, GroupMembership


def get_active_membership(user: User, group: Group) -> GroupMembership | None:
    return (
        GroupMembership.objects.select_related("group", "user", "user__profile")
        .filter(user=user, group=group, is_active=True, group__is_active=True)
        .first()
    )


def is_group_member(user: User, group: Group) -> bool:
    return GroupMembership.objects.filter(
        user=user,
        group=group,
        is_active=True,
        group__is_active=True,
    ).exists()


def is_group_admin(user: User, group: Group) -> bool:
    return GroupMembership.objects.filter(
        user=user,
        group=group,
        role=GroupMembership.Role.ADMIN,
        is_active=True,
        group__is_active=True,
    ).exists()


def list_user_active_groups(user: User) -> QuerySet[Group]:
    return (
        Group.objects.filter(
            is_active=True,
            memberships__user=user,
            memberships__is_active=True,
        )
        .select_related("created_by")
        .distinct()
        .order_by("-created_at")
    )


def list_user_active_memberships(user: User) -> QuerySet[GroupMembership]:
    return (
        GroupMembership.objects.filter(
            user=user,
            is_active=True,
            group__is_active=True,
        )
        .select_related("group")
        .order_by("joined_at")
    )


def list_user_active_group_timezones(user: User) -> list[str]:
    """Return ordered unique IANA timezones across all active groups of `user`."""
    seen: list[str] = []
    for membership in list_user_active_memberships(user):
        tz = membership.group.timezone
        if tz not in seen:
            seen.append(tz)
    return seen


def get_member_group_by_id(user: User, group_id: UUID | str) -> Group | None:
    return (
        Group.objects.filter(
            id=group_id,
            is_active=True,
            memberships__user=user,
            memberships__is_active=True,
        )
        .select_related("created_by")
        .first()
    )


def list_active_group_memberships(group: Group) -> QuerySet[GroupMembership]:
    return (
        GroupMembership.objects.filter(group=group, is_active=True)
        .select_related("user", "user__profile")
        .order_by("-role", "joined_at")
    )


def build_privacy_safe_group_dashboard(
    *,
    group: Group,
    target_date: date | None = None,
) -> dict:
    """
    Build the aggregate group progress dashboard strictly enforcing Privacy by Design (PRD §5.2, §5.11, §7):
    - NEVER exposes missed prayers, uncompleted personal goals, or individual member shortcomings.
    - Reports only group-level aggregate indicators (active members count, members who recorded activity,
      aggregate completion percentage per shared GroupGoal, and overall group prayer/activity momentum).
    """
    from apps.goals.selectors import evaluate_group_goals_aggregate_progress
    from apps.tracking.selectors import get_group_aggregate_activity_metrics

    effective_date = target_date or get_local_today(group.timezone)
    window = get_date_window_status(effective_date, group.timezone)
    memberships = list(list_active_group_memberships(group))
    member_users = [m.user for m in memberships]
    total_members = len(member_users)

    shared_goals_summary = evaluate_group_goals_aggregate_progress(
        group=group,
        member_users=member_users,
        target_date=effective_date,
    )
    activity_metrics = get_group_aggregate_activity_metrics(
        member_users=member_users,
        target_date=effective_date,
    )

    # 7-day rolling group consistency trend (aggregate only, no per-user breakdown)
    week_start = effective_date - timedelta(days=6)
    weekly_metrics = get_group_aggregate_activity_metrics(
        member_users=member_users,
        target_date=effective_date,
        start_date=week_start,
    )

    return {
        "group_id": str(group.id),
        "group_name": group.name,
        "timezone": group.timezone,
        "date": effective_date.isoformat(),
        "window": window.to_dict(),
        "members_count": total_members,
        "active_recorders_today": activity_metrics["active_recorders_count"],
        "participation_rate_percent": (
            round((activity_metrics["active_recorders_count"] / total_members) * 100, 1)
            if total_members > 0
            else 0.0
        ),
        "aggregate_prayers_completed_rate_percent": activity_metrics["prayers_completion_rate_percent"],
        "aggregate_quran_pages_today": activity_metrics["total_quran_pages"],
        "shared_goals_progress": shared_goals_summary["goals"],
        "overall_shared_goals_completion_percent": shared_goals_summary["overall_completion_percent"],
        "weekly_summary": {
            "start_date": week_start.isoformat(),
            "end_date": effective_date.isoformat(),
            "prayers_completion_rate_percent": weekly_metrics["prayers_completion_rate_percent"],
            "total_quran_pages": weekly_metrics["total_quran_pages"],
        },
        "privacy_notice": (
            "تُعرض مؤشرات الإنجاز بصورة جماعية فقط تحفيزًا على الطاعة، "
            "دون إظهار أي تفاصيل عن الصلوات غير المسجلة أو جوانب التقصير الفردية لأي عضو."
        ),
    }
