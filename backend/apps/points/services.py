from datetime import date
from decimal import Decimal

from django.db import transaction
from django.db.models import Q, Sum

from apps.accounts.models import User
from apps.common.timezones import get_local_today
from apps.daily_review.models import DailyReview
from apps.groups.models import Group
from apps.points.models import XP_VALUES, Badge, PointEventType, PointTransaction, UserBadge
from apps.tracking.models import (
    AdhkarRecord,
    HabitRecord,
    PrayerRecord,
    PrayerStatus,
    QuranRecord,
)


def _upsert_or_void_transaction(
    *,
    user: User,
    idempotency_key: str,
    should_be_active: bool,
    event_type: str,
    points: int,
    activity_date: date,
    reference_type: str,
    reference_id: str,
    description: str,
) -> PointTransaction | None:
    """
    Server-side idempotent ledger synchronization:
    - Never creates duplicate transactions for the same `idempotency_key`.
    - Never deducts penalty points; if a previously earned transaction is reverted during the
      12-hour edit window (e.g., user resets an accidental click back to `not_recorded`), marks
      `is_voided=True` cleanly.
    """
    existing = PointTransaction.objects.filter(idempotency_key=idempotency_key).first()
    if should_be_active:
        if existing is not None:
            changed = False
            if (
                existing.event_type != event_type
                or existing.points != points
                or existing.is_voided
                or existing.description != description
            ):
                existing.event_type = event_type
                existing.points = points
                existing.is_voided = False
                existing.description = description
                changed = True
            if changed:
                existing.save(
                    update_fields=["event_type", "points", "is_voided", "description", "updated_at"]
                )
            return existing
        return PointTransaction.objects.create(
            user=user,
            event_type=event_type,
            points=points,
            activity_date=activity_date,
            reference_type=reference_type,
            reference_id=reference_id,
            idempotency_key=idempotency_key,
            description=description,
            is_voided=False,
        )

    if existing is not None and not existing.is_voided:
        existing.is_voided = True
        existing.save(update_fields=["is_voided", "updated_at"])
    return existing


@transaction.atomic
def sync_points_for_prayer_record(*, record: PrayerRecord, group: Group | None = None) -> None:
    base_key = f"{record.user_id}:prayer:{record.date.isoformat()}:{record.prayer}"
    cong_key = f"{record.user_id}:prayer_cong:{record.date.isoformat()}:{record.prayer}"

    if record.status == PrayerStatus.ON_TIME:
        _upsert_or_void_transaction(
            user=record.user,
            idempotency_key=base_key,
            should_be_active=True,
            event_type=PointEventType.PRAYER_ON_TIME,
            points=XP_VALUES[PointEventType.PRAYER_ON_TIME],
            activity_date=record.date,
            reference_type="prayer_record",
            reference_id=str(record.id),
            description=f"صلاة {record.get_prayer_display()} في وقتها",
        )
    elif record.status == PrayerStatus.LATE:
        _upsert_or_void_transaction(
            user=record.user,
            idempotency_key=base_key,
            should_be_active=True,
            event_type=PointEventType.PRAYER_LATE,
            points=XP_VALUES[PointEventType.PRAYER_LATE],
            activity_date=record.date,
            reference_type="prayer_record",
            reference_id=str(record.id),
            description=f"تسجيل صلاة {record.get_prayer_display()}",
        )
    else:
        _upsert_or_void_transaction(
            user=record.user,
            idempotency_key=base_key,
            should_be_active=False,
            event_type=PointEventType.PRAYER_ON_TIME,
            points=XP_VALUES[PointEventType.PRAYER_ON_TIME],
            activity_date=record.date,
            reference_type="prayer_record",
            reference_id=str(record.id),
            description=f"صلاة {record.get_prayer_display()}",
        )

    earned_congregation = record.status in (PrayerStatus.ON_TIME, PrayerStatus.LATE) and (
        record.in_congregation or record.in_mosque
    )
    _upsert_or_void_transaction(
        user=record.user,
        idempotency_key=cong_key,
        should_be_active=earned_congregation,
        event_type=PointEventType.PRAYER_CONGREGATION_BONUS,
        points=XP_VALUES[PointEventType.PRAYER_CONGREGATION_BONUS],
        activity_date=record.date,
        reference_type="prayer_record",
        reference_id=str(record.id),
        description=f"صلاة {record.get_prayer_display()} في جماعة",
    )


@transaction.atomic
def sync_points_for_quran_record(*, record: QuranRecord) -> None:
    key = f"{record.user_id}:quran:{record.date.isoformat()}:{record.record_type}"
    event_map = {
        QuranRecord.RecordType.READING: PointEventType.QURAN_WIRD,
        QuranRecord.RecordType.MEMORIZATION: PointEventType.QURAN_MEMORIZATION,
        QuranRecord.RecordType.REVISION: PointEventType.QURAN_REVISION,
    }
    ev_type = event_map.get(record.record_type, PointEventType.QURAN_WIRD)
    active = record.status in (QuranRecord.Status.COMPLETED, QuranRecord.Status.PARTIAL) and (
        record.pages_count > Decimal("0.00") or record.status == QuranRecord.Status.COMPLETED
    )
    _upsert_or_void_transaction(
        user=record.user,
        idempotency_key=key,
        should_be_active=active,
        event_type=ev_type,
        points=XP_VALUES[ev_type],
        activity_date=record.date,
        reference_type="quran_record",
        reference_id=str(record.id),
        description=record.get_record_type_display(),
    )


@transaction.atomic
def sync_points_for_adhkar_record(*, record: AdhkarRecord) -> None:
    key = f"{record.user_id}:adhkar:{record.date.isoformat()}:{record.category}"
    active = record.status == AdhkarRecord.Status.COMPLETED
    _upsert_or_void_transaction(
        user=record.user,
        idempotency_key=key,
        should_be_active=active,
        event_type=PointEventType.ADHKAR_COMPLETED,
        points=XP_VALUES[PointEventType.ADHKAR_COMPLETED],
        activity_date=record.date,
        reference_type="adhkar_record",
        reference_id=str(record.id),
        description=record.get_category_display(),
    )


@transaction.atomic
def sync_points_for_habit_record(*, record: HabitRecord) -> None:
    key = f"{record.user_id}:habit:{record.date.isoformat()}:{record.goal_definition_id}"
    active = record.status == HabitRecord.Status.COMPLETED
    _upsert_or_void_transaction(
        user=record.user,
        idempotency_key=key,
        should_be_active=active,
        event_type=PointEventType.HABIT_COMPLETED,
        points=XP_VALUES[PointEventType.HABIT_COMPLETED],
        activity_date=record.date,
        reference_type="habit_record",
        reference_id=str(record.id),
        description=f"إتمام هدف: {record.goal_definition.name}",
    )


@transaction.atomic
def award_daily_review_points(*, review: DailyReview) -> None:
    key = f"{review.user_id}:daily_review:{review.review_date.isoformat()}"
    _upsert_or_void_transaction(
        user=review.user,
        idempotency_key=key,
        should_be_active=review.status == DailyReview.Status.REVIEWED,
        event_type=PointEventType.DAILY_REVIEW_COMPLETED,
        points=XP_VALUES[PointEventType.DAILY_REVIEW_COMPLETED],
        activity_date=review.review_date,
        reference_type="daily_review",
        reference_id=str(review.id),
        description=f"إتمام المراجعة اليومية ({review.review_date.isoformat()})",
    )


@transaction.atomic
def evaluate_and_award_badges(*, user: User) -> list[UserBadge]:
    """Check all active Badge milestones for `user` and award any newly unlocked badges."""
    already_earned_ids = set(
        UserBadge.objects.filter(user=user).values_list("badge_id", flat=True)
    )
    candidate_badges = list(
        Badge.objects.filter(is_active=True).exclude(id__in=already_earned_ids)
    )
    if not candidate_badges:
        return []

    prayers_performed = PrayerRecord.objects.filter(
        user=user,
        status__in=[PrayerStatus.ON_TIME, PrayerStatus.LATE],
    ).count()
    congregation_prayers = PrayerRecord.objects.filter(
        user=user,
        status__in=[PrayerStatus.ON_TIME, PrayerStatus.LATE],
    ).filter(Q(in_congregation=True) | Q(in_mosque=True)).count()
    quran_pages = float(
        QuranRecord.objects.filter(
            user=user,
            status__in=[QuranRecord.Status.COMPLETED, QuranRecord.Status.PARTIAL],
        ).aggregate(s=Sum("pages_count"))["s"]
        or Decimal("0.00")
    )
    adhkar_completed = AdhkarRecord.objects.filter(
        user=user,
        status=AdhkarRecord.Status.COMPLETED,
    ).count()
    reviews_completed = DailyReview.objects.filter(
        user=user,
        status=DailyReview.Status.REVIEWED,
    ).count()
    total_activities = prayers_performed + adhkar_completed + reviews_completed + (
        1 if quran_pages > 0 else 0
    )

    metrics = {
        Badge.CriteriaType.FIRST_ACTIVITY: total_activities,
        Badge.CriteriaType.PRAYERS_LOGGED_COUNT: prayers_performed,
        Badge.CriteriaType.CONGREGATION_COUNT: congregation_prayers,
        Badge.CriteriaType.QURAN_TOTAL_PAGES: quran_pages,
        Badge.CriteriaType.ADHKAR_COMPLETED_COUNT: adhkar_completed,
        Badge.CriteriaType.DAILY_REVIEWS_COUNT: reviews_completed,
    }

    newly_awarded: list[UserBadge] = []
    today = get_local_today(
        getattr(getattr(user, "profile", None), "default_timezone", "Africa/Cairo")
    )
    from apps.notifications.services import create_notification

    for badge in candidate_badges:
        current_value = metrics.get(badge.criteria_type, 0)
        if current_value >= badge.criteria_threshold:
            user_badge, created = UserBadge.objects.get_or_create(user=user, badge=badge)
            if created:
                newly_awarded.append(user_badge)
                if badge.xp_reward > 0:
                    _upsert_or_void_transaction(
                        user=user,
                        idempotency_key=f"{user.id}:badge:{badge.code}",
                        should_be_active=True,
                        event_type=PointEventType.BADGE_EARNED,
                        points=badge.xp_reward,
                        activity_date=today,
                        reference_type="badge",
                        reference_id=str(badge.id),
                        description=f"شارة استمرارية: {badge.name}",
                    )
                create_notification(
                    recipient=user,
                    notification_type="badge_earned",
                    title=f"إنجاز جديد: {badge.name}",
                    body=f"{badge.description} — نسأل الله لك الثبات والقبول.",
                )

    return newly_awarded
