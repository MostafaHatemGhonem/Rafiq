from datetime import date, timedelta

from django.db.models import Count, Q, Sum

from apps.accounts.models import User
from apps.common.timezones import get_local_today
from apps.groups.models import Group
from apps.groups.selectors import list_active_group_memberships, list_user_active_group_timezones
from apps.points.models import XP_VALUES, Badge, PointEventType, PointTransaction, UserBadge

ETHICAL_DISCLAIMER = (
    "النقاط والترتيب أدوات تحفيزية وتنظيمية فقط للتعاون على الاستمرار، "
    "ولا تمثل بأي حال مقياسًا للتقوى أو الإخلاص أو قبول العمل عند الله."
)


def get_xp_rules_catalog() -> dict:
    rules = [
        {
            "event_type": event_choice.value,
            "label": event_choice.label,
            "points": XP_VALUES.get(event_choice.value, 25),
        }
        for event_choice in PointEventType
    ]
    return {
        "principle": ETHICAL_DISCLAIMER,
        "no_penalties_policy": "لا يتم خصم أي نقاط عقابًا على عدم أداء عبادة أو عدم تسجيلها.",
        "rules": rules,
    }


def get_user_points_summary(user: User) -> dict:
    group_tzs = list_user_active_group_timezones(user)
    eff_tz = (
        group_tzs[0]
        if group_tzs
        else getattr(getattr(user, "profile", None), "default_timezone", "Africa/Cairo")
    )
    today = get_local_today(eff_tz)
    week_start = today - timedelta(days=6)
    month_start = today.replace(day=1)

    active_tx = PointTransaction.objects.filter(user=user, is_voided=False)
    total_xp = active_tx.aggregate(s=Sum("points"))["s"] or 0
    today_xp = active_tx.filter(activity_date=today).aggregate(s=Sum("points"))["s"] or 0
    weekly_xp = (
        active_tx.filter(activity_date__range=(week_start, today)).aggregate(s=Sum("points"))["s"]
        or 0
    )
    monthly_xp = (
        active_tx.filter(activity_date__range=(month_start, today)).aggregate(s=Sum("points"))["s"]
        or 0
    )

    earned_badges = list(
        UserBadge.objects.select_related("badge").filter(user=user).order_by("-earned_at")
    )
    earned_badge_ids = {ub.badge_id for ub in earned_badges}
    available_badges = list(Badge.objects.filter(is_active=True))

    return {
        "total_xp": total_xp,
        "today_xp": today_xp,
        "weekly_xp": weekly_xp,
        "monthly_xp": monthly_xp,
        "show_on_leaderboard": getattr(getattr(user, "profile", None), "show_on_leaderboard", True),
        "earned_badges": [
            {
                "code": ub.badge.code,
                "name": ub.badge.name,
                "description": ub.badge.description,
                "icon": ub.badge.icon,
                "xp_reward": ub.badge.xp_reward,
                "earned_at": ub.earned_at.isoformat(),
            }
            for ub in earned_badges
        ],
        "available_badges": [
            {
                "code": b.code,
                "name": b.name,
                "description": b.description,
                "icon": b.icon,
                "xp_reward": b.xp_reward,
                "is_earned": b.id in earned_badge_ids,
            }
            for b in available_badges
        ],
        "recent_transactions": [
            {
                "id": str(tx.id),
                "event_type": tx.event_type,
                "event_type_display": tx.get_event_type_display(),
                "points": tx.points,
                "activity_date": tx.activity_date.isoformat(),
                "description": tx.description,
                "created_at": tx.created_at.isoformat(),
            }
            for tx in active_tx[:30]
        ],
        "ethical_notice": ETHICAL_DISCLAIMER,
    }


def build_group_leaderboard(
    *,
    group: Group,
    period: str = "weekly",
    requesting_user: User | None = None,
) -> dict:
    """
    Build the optional Group Leaderboard (PRD §5.11 & §7):
    - Respects `group.enable_leaderboard`.
    - Uses `group.timezone` to determine `daily` / `weekly` / `monthly` boundaries.
    - Respects `group.enable_congregation_bonus` when summing XP.
    - Hides any member who disabled `profile.show_on_leaderboard` OR `membership.show_in_group_leaderboard`.
    - Never exposes missed prayers or private worship details.
    """
    if not group.enable_leaderboard:
        return {
            "group_id": str(group.id),
            "enabled": False,
            "period": period,
            "entries": [],
            "ethical_notice": ETHICAL_DISCLAIMER,
            "detail": "لوحة الترتيب غير مفعلة في هذه المجموعة.",
        }

    today: date = get_local_today(group.timezone)
    if period == "daily":
        start_date = today
    elif period == "monthly":
        start_date = today.replace(day=1)
    else:
        period = "weekly"
        start_date = today - timedelta(days=6)

    memberships = list(list_active_group_memberships(group))
    opted_in_memberships = []
    opted_out_count = 0

    for m in memberships:
        global_opt_in = getattr(getattr(m.user, "profile", None), "show_on_leaderboard", True)
        if global_opt_in and m.show_in_group_leaderboard:
            opted_in_memberships.append(m)
        else:
            opted_out_count += 1

    opted_in_user_ids = [m.user_id for m in opted_in_memberships]
    tx_filter = Q(
        user_id__in=opted_in_user_ids,
        is_voided=False,
        activity_date__range=(start_date, today),
    )
    if not group.enable_congregation_bonus:
        tx_filter &= ~Q(event_type=PointEventType.PRAYER_CONGREGATION_BONUS)

    xp_by_user = {
        row["user_id"]: row["period_xp"] or 0
        for row in PointTransaction.objects.filter(tx_filter)
        .values("user_id")
        .annotate(period_xp=Sum("points"))
    }
    badges_count_by_user = {
        row["user_id"]: row["cnt"]
        for row in UserBadge.objects.filter(user_id__in=opted_in_user_ids)
        .values("user_id")
        .annotate(cnt=Count("id"))
    }

    raw_entries = []
    for m in opted_in_memberships:
        raw_entries.append(
            {
                "user_id": str(m.user_id),
                "username": m.user.username,
                "full_name": m.user.full_name,
                "is_me": bool(requesting_user and requesting_user.id == m.user_id),
                "xp": xp_by_user.get(m.user_id, 0),
                "badges_count": badges_count_by_user.get(m.user_id, 0),
            }
        )

    raw_entries.sort(key=lambda item: (-item["xp"], item["full_name"]))
    for idx, entry in enumerate(raw_entries, start=1):
        entry["rank"] = idx

    return {
        "group_id": str(group.id),
        "group_name": group.name,
        "timezone": group.timezone,
        "enabled": True,
        "period": period,
        "date_range": {
            "start_date": start_date.isoformat(),
            "end_date": today.isoformat(),
        },
        "participants_count": len(raw_entries),
        "hidden_members_count": opted_out_count,
        "entries": raw_entries,
        "ethical_notice": ETHICAL_DISCLAIMER,
    }
