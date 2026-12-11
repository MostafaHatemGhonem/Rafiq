from datetime import date, datetime

from django.db import transaction
from django.utils import timezone

from apps.accounts.models import User
from apps.daily_review.models import DailyReview
from apps.daily_review.selectors import build_daily_review_summary
from apps.groups.models import Group
from apps.tracking.validators import assert_date_is_editable_for_user


@transaction.atomic
def complete_daily_review(
    *,
    user: User,
    review_date: date,
    reflection_note: str = "",
    group: Group | None = None,
    now_utc: datetime | None = None,
) -> tuple[DailyReview, dict]:
    """
    Submit/confirm the user's private DailyReview for `review_date` while within the editable
    day or 12-hour grace period. Awards Daily Review XP idempotently once per date.
    """
    window = assert_date_is_editable_for_user(
        user=user,
        target_date=review_date,
        group=group,
        now_utc=now_utc,
    )
    summary = build_daily_review_summary(
        user=user,
        review_date=review_date,
        group=group,
        now_utc=now_utc,
    )
    counts = summary["counts"]

    review, _ = DailyReview.objects.update_or_create(
        user=user,
        review_date=review_date,
        defaults={
            "group": group,
            "timezone_used": window.timezone_name,
            "status": DailyReview.Status.REVIEWED,
            "reflection_note": reflection_note.strip(),
            "completed_count": counts["completed"],
            "partial_count": counts["partial"],
            "not_performed_count": counts["not_performed"],
            "unrecorded_count": counts["unrecorded"],
            "reviewed_at": now_utc or timezone.now(),
        },
    )

    from apps.points.services import award_daily_review_points, evaluate_and_award_badges

    award_daily_review_points(review=review)
    evaluate_and_award_badges(user=user)

    updated_summary = build_daily_review_summary(
        user=user,
        review_date=review_date,
        group=group,
        now_utc=now_utc,
    )
    return review, updated_summary
