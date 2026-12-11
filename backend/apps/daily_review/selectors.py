from datetime import date, datetime

from apps.accounts.models import User
from apps.daily_review.models import DailyReview
from apps.goals.selectors import build_user_daily_goals_checklist
from apps.groups.models import Group
from apps.tracking.selectors import build_user_day_tracking_snapshot
from apps.tracking.validators import resolve_user_date_window


def build_daily_review_summary(
    *,
    user: User,
    review_date: date,
    group: Group | None = None,
    now_utc: datetime | None = None,
) -> dict:
    """
    Assemble the private end-of-day review for `user` on `review_date` (PRD §5.7):
    1. Completed items (`completed` / `partial`)
    2. Unrecorded items (`not_recorded` — distinct from not performed!)
    3. Explicitly not-performed items (`missed` / `not_performed`)
    4. Window & 12-hour grace period lock state (based on Group timezone).
    """
    window = resolve_user_date_window(
        user=user,
        target_date=review_date,
        group=group,
        now_utc=now_utc,
    )
    snapshot = build_user_day_tracking_snapshot(
        user=user,
        target_date=review_date,
        group=group,
    )
    goals_checklist = build_user_daily_goals_checklist(
        user=user,
        target_date=review_date,
        group=group,
    )

    completed_items = []
    partial_items = []
    unrecorded_items = []
    not_performed_items = []

    # Classify the 5 daily prayers
    for p in snapshot["prayers"]:
        item = {
            "category": "prayer",
            "key": p["prayer"],
            "title": f"صلاة {p['prayer_display']}",
            "status": p["status"],
            "status_display": p["status_display"],
        }
        if p["status"] in ("on_time", "late"):
            completed_items.append(item)
        elif p["status"] == "missed":
            not_performed_items.append(item)
        else:
            unrecorded_items.append(item)

    # Classify daily Quran wird
    for q in snapshot["quran"]:
        item = {
            "category": "quran",
            "key": q["record_type"],
            "title": q["record_type_display"],
            "status": q["status"],
            "status_display": q["status_display"],
            "pages_count": q["pages_count"],
        }
        if q["status"] == "completed":
            completed_items.append(item)
        elif q["status"] == "partial":
            partial_items.append(item)
        elif q["status"] == "not_performed":
            not_performed_items.append(item)
        else:
            unrecorded_items.append(item)

    # Classify core Adhkar categories
    for a in snapshot["adhkar"]:
        item = {
            "category": "adhkar",
            "key": a["category"],
            "title": a["category_display"],
            "status": a["status"],
            "status_display": a["status_display"],
        }
        if a["status"] == "completed":
            completed_items.append(item)
        elif a["status"] == "not_performed":
            not_performed_items.append(item)
        else:
            unrecorded_items.append(item)

    # Classify custom-tracked goals (avoid double-counting prayers/quran/adhkar already listed above)
    seen_custom_defs: set[str] = set()
    for goal_item in goals_checklist["group_goals"] + goals_checklist["personal_goals"]:
        if goal_item["tracking_type"] != "custom":
            continue
        def_id = goal_item["goal_definition_id"]
        if def_id in seen_custom_defs:
            continue
        seen_custom_defs.add(def_id)
        item = {
            "category": "custom_goal",
            "key": def_id,
            "title": goal_item["title"],
            "scope": goal_item["scope"],
            "status": goal_item["status"],
            "achieved_value": goal_item["achieved_value"],
            "target_value": goal_item["target_value"],
        }
        if goal_item["status"] == "completed":
            completed_items.append(item)
        elif goal_item["status"] == "partial":
            partial_items.append(item)
        elif goal_item["status"] == "not_performed":
            not_performed_items.append(item)
        else:
            unrecorded_items.append(item)

    review_record = DailyReview.objects.filter(user=user, review_date=review_date).first()
    effective_review_status = (
        DailyReview.Status.LOCKED.value
        if window.is_read_only and (review_record is None or review_record.status == DailyReview.Status.PENDING)
        else (review_record.status if review_record else DailyReview.Status.PENDING.value)
    )

    return {
        "review_date": review_date.isoformat(),
        "window": window.to_dict(),
        "review_record": {
            "id": str(review_record.id) if review_record else None,
            "status": effective_review_status,
            "reflection_note": review_record.reflection_note if review_record else "",
            "reviewed_at": review_record.reviewed_at.isoformat()
            if (review_record and review_record.reviewed_at)
            else None,
        },
        "counts": {
            "completed": len(completed_items),
            "partial": len(partial_items),
            "unrecorded": len(unrecorded_items),
            "not_performed": len(not_performed_items),
            "total_items": (
                len(completed_items)
                + len(partial_items)
                + len(unrecorded_items)
                + len(not_performed_items)
            ),
        },
        "completed_items": completed_items,
        "partial_items": partial_items,
        "unrecorded_items": unrecorded_items,
        "not_performed_items": not_performed_items,
        "goals_overview": goals_checklist,
        "guidance_note": (
            "الأنشطة «غير المسجلة» لا تُحتسب تقصيرًا؛ يمكنك استكمال تسجيلها ما دامت مهلة الـ 12 ساعة مفتوحة. "
            "هذا الملخص خاص بك وحدك ولا يظهر لأي عضو في المجموعة."
        ),
    }
