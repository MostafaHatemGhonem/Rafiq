from datetime import date, timedelta
from decimal import Decimal

from django.db.models import Sum

from apps.accounts.models import User
from apps.groups.models import Group
from apps.tracking.models import (
    AdhkarCategory,
    AdhkarRecord,
    HabitRecord,
    PrayerName,
    PrayerRecord,
    PrayerStatus,
    QuranRecord,
)
from apps.tracking.validators import resolve_user_date_window

ORDERED_PRAYERS = [
    PrayerName.FAJR,
    PrayerName.DHUHR,
    PrayerName.ASR,
    PrayerName.MAGHRIB,
    PrayerName.ISHA,
]

CORE_ADHKAR_CATEGORIES = [
    AdhkarCategory.MORNING,
    AdhkarCategory.EVENING,
    AdhkarCategory.AFTER_PRAYER,
    AdhkarCategory.SLEEP,
]


def build_user_day_tracking_snapshot(
    *,
    user: User,
    target_date: date,
    group: Group | None = None,
) -> dict:
    """
    Build a complete personal day sheet for `user` on `target_date`.
    Explicitly synthesizes `'not_recorded'` (`لم يتم التسجيل`) for any unlogged item so the system
    never falsely infers `'missed'` / `'not_performed'` from missing records (PRD §5.4 & §5.7).
    """
    window = resolve_user_date_window(user=user, target_date=target_date, group=group)

    # 1. Prayers (all 5 obligatory prayers in chronological order)
    db_prayers = {
        rec.prayer: rec
        for rec in PrayerRecord.objects.filter(user=user, date=target_date)
    }
    prayers_list = []
    prayers_by_key = {}
    for p_key in ORDERED_PRAYERS:
        rec = db_prayers.get(p_key)
        if rec is not None:
            entry = {
                "id": str(rec.id),
                "prayer": p_key.value,
                "prayer_display": p_key.label,
                "status": rec.status,
                "status_display": rec.get_status_display(),
                "in_congregation": rec.in_congregation,
                "in_mosque": rec.in_mosque,
                "first_row": rec.first_row,
                "notes": rec.notes,
                "is_recorded": rec.status != PrayerStatus.NOT_RECORDED,
                "updated_at": rec.updated_at.isoformat(),
            }
        else:
            entry = {
                "id": None,
                "prayer": p_key.value,
                "prayer_display": p_key.label,
                "status": PrayerStatus.NOT_RECORDED.value,
                "status_display": PrayerStatus.NOT_RECORDED.label,
                "in_congregation": False,
                "in_mosque": False,
                "first_row": False,
                "notes": "",
                "is_recorded": False,
                "updated_at": None,
            }
        prayers_list.append(entry)
        prayers_by_key[p_key.value] = entry

    # 2. Quran records
    db_quran = {
        rec.record_type: rec
        for rec in QuranRecord.objects.filter(user=user, date=target_date)
    }
    quran_list = []
    quran_by_type = {}
    for q_type in QuranRecord.RecordType:
        rec = db_quran.get(q_type)
        if rec is not None:
            q_entry = {
                "id": str(rec.id),
                "record_type": q_type.value,
                "record_type_display": q_type.label,
                "status": rec.status,
                "status_display": rec.get_status_display(),
                "pages_count": float(rec.pages_count),
                "juz_count": float(rec.juz_count),
                "from_surah": rec.from_surah,
                "from_ayah": rec.from_ayah,
                "to_surah": rec.to_surah,
                "to_ayah": rec.to_ayah,
                "notes": rec.notes,
                "is_recorded": rec.status != QuranRecord.Status.NOT_RECORDED,
                "updated_at": rec.updated_at.isoformat(),
            }
            quran_list.append(q_entry)
            quran_by_type[q_type.value] = q_entry
        elif q_type == QuranRecord.RecordType.READING:
            q_entry = {
                "id": None,
                "record_type": q_type.value,
                "record_type_display": q_type.label,
                "status": QuranRecord.Status.NOT_RECORDED.value,
                "status_display": QuranRecord.Status.NOT_RECORDED.label,
                "pages_count": 0.0,
                "juz_count": 0.0,
                "from_surah": "",
                "from_ayah": None,
                "to_surah": "",
                "to_ayah": None,
                "notes": "",
                "is_recorded": False,
                "updated_at": None,
            }
            quran_list.append(q_entry)
            quran_by_type[q_type.value] = q_entry

    # 3. Adhkar records
    db_adhkar = {
        rec.category: rec
        for rec in AdhkarRecord.objects.filter(user=user, date=target_date)
    }
    adhkar_list = []
    adhkar_by_category = {}
    all_categories = list(CORE_ADHKAR_CATEGORIES)
    if AdhkarCategory.GENERAL in db_adhkar:
        all_categories.append(AdhkarCategory.GENERAL)

    for cat in all_categories:
        rec = db_adhkar.get(cat)
        if rec is not None:
            a_entry = {
                "id": str(rec.id),
                "category": cat.value,
                "category_display": cat.label,
                "status": rec.status,
                "status_display": rec.get_status_display(),
                "repetitions_count": rec.repetitions_count,
                "notes": rec.notes,
                "is_recorded": rec.status != AdhkarRecord.Status.NOT_RECORDED,
                "updated_at": rec.updated_at.isoformat(),
            }
        else:
            a_entry = {
                "id": None,
                "category": cat.value,
                "category_display": cat.label,
                "status": AdhkarRecord.Status.NOT_RECORDED.value,
                "status_display": AdhkarRecord.Status.NOT_RECORDED.label,
                "repetitions_count": None,
                "notes": "",
                "is_recorded": False,
                "updated_at": None,
            }
        adhkar_list.append(a_entry)
        adhkar_by_category[cat.value] = a_entry

    # 4. Custom habits / additional goals
    habit_qs = HabitRecord.objects.select_related("goal_definition").filter(
        user=user,
        date=target_date,
    )
    habits_list = []
    habits_by_def_id = {}
    for rec in habit_qs:
        h_entry = {
            "id": str(rec.id),
            "goal_definition_id": str(rec.goal_definition_id),
            "title": rec.goal_definition.name,
            "unit": rec.goal_definition.default_unit,
            "status": rec.status,
            "status_display": rec.get_status_display(),
            "achieved_value": rec.achieved_value,
            "notes": rec.notes,
            "is_recorded": rec.status != HabitRecord.Status.NOT_RECORDED,
            "updated_at": rec.updated_at.isoformat(),
        }
        habits_list.append(h_entry)
        habits_by_def_id[str(rec.goal_definition_id)] = h_entry

    return {
        "date": target_date.isoformat(),
        "window": window.to_dict(),
        "prayers": prayers_list,
        "prayers_by_key": prayers_by_key,
        "quran": quran_list,
        "quran_by_type": quran_by_type,
        "adhkar": adhkar_list,
        "adhkar_by_category": adhkar_by_category,
        "habits": habits_list,
        "habits_by_def_id": habits_by_def_id,
    }


def get_user_private_stats(
    *,
    user: User,
    end_date: date,
    days: int = 7,
) -> dict:
    """
    Personal analytics strictly private to `user` (PRD §5.11).
    Clearly separates `on_time`, `late`, `missed` (`لم أؤدِّها`), and `not_recorded` (`لم يتم التسجيل`).
    """
    start_date = end_date - timedelta(days=max(1, days) - 1)
    total_days = (end_date - start_date).days + 1
    total_expected_prayers = total_days * 5

    prayer_qs = PrayerRecord.objects.filter(user=user, date__range=(start_date, end_date))
    on_time_count = 0
    late_count = 0
    missed_count = 0
    congregation_count = 0
    explicit_not_recorded_rows = 0

    for rec in prayer_qs:
        if rec.status == PrayerStatus.ON_TIME:
            on_time_count += 1
            if rec.in_congregation or rec.in_mosque:
                congregation_count += 1
        elif rec.status == PrayerStatus.LATE:
            late_count += 1
            if rec.in_congregation or rec.in_mosque:
                congregation_count += 1
        elif rec.status == PrayerStatus.MISSED:
            missed_count += 1
        else:
            explicit_not_recorded_rows += 1

    recorded_non_empty = on_time_count + late_count + missed_count
    not_recorded_count = max(0, total_expected_prayers - recorded_non_empty)

    quran_agg = QuranRecord.objects.filter(
        user=user,
        date__range=(start_date, end_date),
        status__in=[QuranRecord.Status.COMPLETED, QuranRecord.Status.PARTIAL],
    ).aggregate(total_pages=Sum("pages_count"))
    total_quran_pages = float(quran_agg["total_pages"] or Decimal("0.00"))

    adhkar_completed_count = AdhkarRecord.objects.filter(
        user=user,
        date__range=(start_date, end_date),
        status=AdhkarRecord.Status.COMPLETED,
    ).count()

    # Consecutive full-prayer days streak ending at `end_date` (no penalty reset message)
    streak_days = 0
    cursor = end_date
    for _ in range(60):
        performed_on_day = PrayerRecord.objects.filter(
            user=user,
            date=cursor,
            status__in=[PrayerStatus.ON_TIME, PrayerStatus.LATE],
        ).count()
        if performed_on_day >= 5:
            streak_days += 1
            cursor -= timedelta(days=1)
        else:
            break

    return {
        "period": {
            "start_date": start_date.isoformat(),
            "end_date": end_date.isoformat(),
            "days": total_days,
        },
        "prayers": {
            "total_expected": total_expected_prayers,
            "on_time_count": on_time_count,
            "late_count": late_count,
            "performed_total": on_time_count + late_count,
            "missed_count": missed_count,
            "not_recorded_count": not_recorded_count,
            "congregation_count": congregation_count,
            "completion_rate_percent": round(
                ((on_time_count + late_count) / total_expected_prayers) * 100, 1
            )
            if total_expected_prayers > 0
            else 0.0,
            "current_full_prayer_streak_days": streak_days,
        },
        "quran": {
            "total_pages_read": total_quran_pages,
        },
        "adhkar": {
            "completed_entries_count": adhkar_completed_count,
        },
        "privacy_scope": "private_only",
    }


def get_group_aggregate_activity_metrics(
    *,
    member_users: list[User],
    target_date: date,
    start_date: date | None = None,
) -> dict:
    """
    Privacy-safe group-wide aggregate metrics across `[start_date..target_date]`.
    Returns ONLY group totals, NEVER individual member shortcomings or unrecorded counts.
    """
    if not member_users:
        return {
            "active_recorders_count": 0,
            "prayers_completion_rate_percent": 0.0,
            "total_quran_pages": 0.0,
        }

    eff_start = start_date or target_date
    days_count = (target_date - eff_start).days + 1
    user_ids = [u.id for u in member_users]

    prayer_users = set(
        PrayerRecord.objects.filter(
            user_id__in=user_ids,
            date__range=(eff_start, target_date),
        )
        .exclude(status=PrayerStatus.NOT_RECORDED)
        .values_list("user_id", flat=True)
    )
    quran_users = set(
        QuranRecord.objects.filter(
            user_id__in=user_ids,
            date__range=(eff_start, target_date),
        )
        .exclude(status=QuranRecord.Status.NOT_RECORDED)
        .values_list("user_id", flat=True)
    )
    adhkar_users = set(
        AdhkarRecord.objects.filter(
            user_id__in=user_ids,
            date__range=(eff_start, target_date),
        )
        .exclude(status=AdhkarRecord.Status.NOT_RECORDED)
        .values_list("user_id", flat=True)
    )
    habit_users = set(
        HabitRecord.objects.filter(
            user_id__in=user_ids,
            date__range=(eff_start, target_date),
        )
        .exclude(status=HabitRecord.Status.NOT_RECORDED)
        .values_list("user_id", flat=True)
    )
    active_recorders = len(prayer_users | quran_users | adhkar_users | habit_users)

    performed_prayers_total = PrayerRecord.objects.filter(
        user_id__in=user_ids,
        date__range=(eff_start, target_date),
        status__in=[PrayerStatus.ON_TIME, PrayerStatus.LATE],
    ).count()
    possible_prayers_total = len(user_ids) * 5 * days_count
    prayers_rate = (
        round((performed_prayers_total / possible_prayers_total) * 100, 1)
        if possible_prayers_total > 0
        else 0.0
    )

    quran_pages_agg = QuranRecord.objects.filter(
        user_id__in=user_ids,
        date__range=(eff_start, target_date),
        status__in=[QuranRecord.Status.COMPLETED, QuranRecord.Status.PARTIAL],
    ).aggregate(total=Sum("pages_count"))
    total_pages = float(quran_pages_agg["total"] or Decimal("0.00"))

    return {
        "active_recorders_count": active_recorders,
        "prayers_completion_rate_percent": prayers_rate,
        "total_quran_pages": total_pages,
    }
