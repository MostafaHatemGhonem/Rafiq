from datetime import date, datetime
from decimal import Decimal

from django.db import transaction
from rest_framework.exceptions import ValidationError

from apps.accounts.models import User
from apps.goals.models import GoalDefinition
from apps.groups.models import Group
from apps.tracking.models import (
    AdhkarRecord,
    HabitRecord,
    PrayerRecord,
    PrayerStatus,
    QuranRecord,
)
from apps.tracking.validators import assert_date_is_editable_for_user


@transaction.atomic
def upsert_prayer_record(
    *,
    user: User,
    record_date: date,
    prayer: str,
    status: str,
    in_congregation: bool = False,
    in_mosque: bool = False,
    first_row: bool = False,
    notes: str = "",
    group: Group | None = None,
    now_utc: datetime | None = None,
) -> PrayerRecord:
    """Create or update a personal PrayerRecord within the editable day + 12h grace window."""
    assert_date_is_editable_for_user(
        user=user,
        target_date=record_date,
        group=group,
        now_utc=now_utc,
    )

    if status in (PrayerStatus.MISSED, PrayerStatus.NOT_RECORDED):
        in_congregation = False
        in_mosque = False
        first_row = False
    elif first_row:
        in_congregation = True

    record, _ = PrayerRecord.objects.update_or_create(
        user=user,
        date=record_date,
        prayer=prayer,
        defaults={
            "status": status,
            "in_congregation": in_congregation,
            "in_mosque": in_mosque,
            "first_row": first_row,
            "notes": notes.strip(),
        },
    )
    record.full_clean()
    record.save()

    from apps.points.services import evaluate_and_award_badges, sync_points_for_prayer_record

    sync_points_for_prayer_record(record=record, group=group)
    evaluate_and_award_badges(user=user)
    return record


@transaction.atomic
def batch_upsert_prayer_records(
    *,
    user: User,
    record_date: date,
    items: list[dict],
    group: Group | None = None,
    now_utc: datetime | None = None,
) -> list[PrayerRecord]:
    """Batch-record multiple prayers for `record_date` in a single atomic request."""
    assert_date_is_editable_for_user(
        user=user,
        target_date=record_date,
        group=group,
        now_utc=now_utc,
    )
    records = []
    for item in items:
        records.append(
            upsert_prayer_record(
                user=user,
                record_date=record_date,
                prayer=item["prayer"],
                status=item["status"],
                in_congregation=item.get("in_congregation", False),
                in_mosque=item.get("in_mosque", False),
                first_row=item.get("first_row", False),
                notes=item.get("notes", ""),
                group=group,
                now_utc=now_utc,
            )
        )
    return records


@transaction.atomic
def upsert_quran_record(
    *,
    user: User,
    record_date: date,
    record_type: str = QuranRecord.RecordType.READING,
    status: str = QuranRecord.Status.COMPLETED,
    pages_count: Decimal = Decimal("0.00"),
    juz_count: Decimal = Decimal("0.00"),
    from_surah: str = "",
    from_ayah: int | None = None,
    to_surah: str = "",
    to_ayah: int | None = None,
    notes: str = "",
    group: Group | None = None,
    now_utc: datetime | None = None,
) -> QuranRecord:
    """Create or update a personal QuranRecord within the editable day + 12h grace window."""
    assert_date_is_editable_for_user(
        user=user,
        target_date=record_date,
        group=group,
        now_utc=now_utc,
    )

    if status in (QuranRecord.Status.NOT_PERFORMED, QuranRecord.Status.NOT_RECORDED):
        pages_count = Decimal("0.00")
        juz_count = Decimal("0.00")
    elif juz_count == Decimal("0.00") and pages_count > Decimal("0.00"):
        juz_count = (pages_count / Decimal("20.0")).quantize(Decimal("0.01"))

    record, _ = QuranRecord.objects.update_or_create(
        user=user,
        date=record_date,
        record_type=record_type,
        defaults={
            "status": status,
            "pages_count": pages_count,
            "juz_count": juz_count,
            "from_surah": from_surah.strip(),
            "from_ayah": from_ayah,
            "to_surah": to_surah.strip(),
            "to_ayah": to_ayah,
            "notes": notes.strip(),
        },
    )
    record.full_clean()
    record.save()

    from apps.points.services import evaluate_and_award_badges, sync_points_for_quran_record

    sync_points_for_quran_record(record=record)
    evaluate_and_award_badges(user=user)
    return record


@transaction.atomic
def upsert_adhkar_record(
    *,
    user: User,
    record_date: date,
    category: str,
    status: str = AdhkarRecord.Status.COMPLETED,
    repetitions_count: int | None = None,
    notes: str = "",
    group: Group | None = None,
    now_utc: datetime | None = None,
) -> AdhkarRecord:
    """Create or update a personal AdhkarRecord within the editable day + 12h grace window."""
    assert_date_is_editable_for_user(
        user=user,
        target_date=record_date,
        group=group,
        now_utc=now_utc,
    )

    record, _ = AdhkarRecord.objects.update_or_create(
        user=user,
        date=record_date,
        category=category,
        defaults={
            "status": status,
            "repetitions_count": repetitions_count,
            "notes": notes.strip(),
        },
    )
    record.full_clean()
    record.save()

    from apps.points.services import evaluate_and_award_badges, sync_points_for_adhkar_record

    sync_points_for_adhkar_record(record=record)
    evaluate_and_award_badges(user=user)
    return record


@transaction.atomic
def upsert_habit_record(
    *,
    user: User,
    record_date: date,
    goal_definition_id,
    status: str = HabitRecord.Status.COMPLETED,
    achieved_value: int = 1,
    notes: str = "",
    group: Group | None = None,
    now_utc: datetime | None = None,
) -> HabitRecord:
    """Create or update a personal HabitRecord for customizable worship goals."""
    assert_date_is_editable_for_user(
        user=user,
        target_date=record_date,
        group=group,
        now_utc=now_utc,
    )

    definition = GoalDefinition.objects.filter(id=goal_definition_id).first()
    if definition is None:
        raise ValidationError({"goal_definition_id": "تعريف الهدف غير موجود."})

    if status in (HabitRecord.Status.NOT_PERFORMED, HabitRecord.Status.NOT_RECORDED):
        achieved_value = 0

    record, _ = HabitRecord.objects.update_or_create(
        user=user,
        goal_definition=definition,
        date=record_date,
        defaults={
            "status": status,
            "achieved_value": achieved_value,
            "notes": notes.strip(),
        },
    )
    record.full_clean()
    record.save()

    from apps.points.services import evaluate_and_award_badges, sync_points_for_habit_record

    sync_points_for_habit_record(record=record)
    evaluate_and_award_badges(user=user)
    return record
