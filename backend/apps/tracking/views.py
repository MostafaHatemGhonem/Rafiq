from datetime import date

from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import permissions, status
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.timezones import get_local_today
from apps.groups.selectors import get_member_group_by_id, list_user_active_group_timezones
from apps.tracking.selectors import build_user_day_tracking_snapshot, get_user_private_stats
from apps.tracking.serializers import (
    AdhkarRecordSerializer,
    AdhkarUpsertSerializer,
    HabitRecordSerializer,
    HabitUpsertSerializer,
    PrayerBatchUpsertSerializer,
    PrayerRecordSerializer,
    PrayerUpsertSerializer,
    QuranRecordSerializer,
    QuranUpsertSerializer,
)
from apps.tracking.services import (
    batch_upsert_prayer_records,
    upsert_adhkar_record,
    upsert_habit_record,
    upsert_prayer_record,
    upsert_quran_record,
)


def _resolve_optional_group(user, group_id):
    if not group_id:
        return None
    group = get_member_group_by_id(user, group_id)
    if group is None:
        raise NotFound("المجموعة غير موجودة أو ليس لديك صلاحية الوصول إليها.")
    return group


def _resolve_default_today(user, group=None) -> date:
    if group is not None:
        return get_local_today(group.timezone)
    group_tzs = list_user_active_group_timezones(user)
    eff_tz = (
        group_tzs[0]
        if group_tzs
        else getattr(getattr(user, "profile", None), "default_timezone", "Africa/Cairo")
    )
    return get_local_today(eff_tz)


class DayTrackingSnapshotAPIView(APIView):
    """
    Return the authenticated user's complete day sheet (Prayers, Quran, Adhkar, Habits)
    plus the 12-hour grace window status (`is_editable`, `is_read_only`, `grace_deadline_at`).
    """

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Tracking"],
        summary="عرض ورقة المتابعة اليومية الشاملة وحالة مهلة الـ 12 ساعة",
        parameters=[
            OpenApiParameter("date", OpenApiTypes.DATE, OpenApiParameter.QUERY, required=False),
            OpenApiParameter("group_id", OpenApiTypes.UUID, OpenApiParameter.QUERY, required=False),
        ],
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request):
        group = _resolve_optional_group(request.user, request.query_params.get("group_id"))
        date_str = request.query_params.get("date")
        if date_str:
            try:
                target_date = date.fromisoformat(date_str)
            except ValueError as exc:
                raise ValidationError({"date": "صيغة التاريخ غير صحيحة. استخدم YYYY-MM-DD."}) from exc
        else:
            target_date = _resolve_default_today(request.user, group=group)

        snapshot = build_user_day_tracking_snapshot(
            user=request.user,
            target_date=target_date,
            group=group,
        )
        return Response(
            {
                "date": snapshot["date"],
                "window": snapshot["window"],
                "prayers": snapshot["prayers"],
                "quran": snapshot["quran"],
                "adhkar": snapshot["adhkar"],
                "habits": snapshot["habits"],
            }
        )


class PrayerTrackingUpsertAPIView(APIView):
    """Record or update one of the 5 daily prayers (enforcing the 12-hour grace period)."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Tracking"],
        summary="تسجيل أو تحديث حالة صلاة مفروضة",
        request=PrayerUpsertSerializer,
        responses={200: PrayerRecordSerializer},
    )
    def post(self, request):
        serializer = PrayerUpsertSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        group = _resolve_optional_group(request.user, data.get("group_id"))
        record = upsert_prayer_record(
            user=request.user,
            record_date=data["date"],
            prayer=data["prayer"],
            status=data["status"],
            in_congregation=data.get("in_congregation", False),
            in_mosque=data.get("in_mosque", False),
            first_row=data.get("first_row", False),
            notes=data.get("notes", ""),
            group=group,
        )
        return Response(PrayerRecordSerializer(record).data, status=status.HTTP_200_OK)


class PrayerBatchTrackingUpsertAPIView(APIView):
    """Batch-record multiple prayers for a date in one step."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Tracking"],
        summary="تسجيل عدة صلوات في خطوة واحدة",
        request=PrayerBatchUpsertSerializer,
        responses={200: PrayerRecordSerializer(many=True)},
    )
    def post(self, request):
        serializer = PrayerBatchUpsertSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        group = _resolve_optional_group(request.user, data.get("group_id"))
        records = batch_upsert_prayer_records(
            user=request.user,
            record_date=data["date"],
            items=data["items"],
            group=group,
        )
        return Response(PrayerRecordSerializer(records, many=True).data, status=status.HTTP_200_OK)


class QuranTrackingUpsertAPIView(APIView):
    """Record or update daily Quran wird, memorization, or revision."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Tracking"],
        summary="تسجيل أو تحديث الورد القرآني / الحفظ / المراجعة",
        request=QuranUpsertSerializer,
        responses={200: QuranRecordSerializer},
    )
    def post(self, request):
        serializer = QuranUpsertSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        group = _resolve_optional_group(request.user, data.get("group_id"))
        record = upsert_quran_record(
            user=request.user,
            record_date=data["date"],
            record_type=data["record_type"],
            status=data["status"],
            pages_count=data["pages_count"],
            juz_count=data["juz_count"],
            from_surah=data.get("from_surah", ""),
            from_ayah=data.get("from_ayah"),
            to_surah=data.get("to_surah", ""),
            to_ayah=data.get("to_ayah"),
            notes=data.get("notes", ""),
            group=group,
        )
        return Response(QuranRecordSerializer(record).data, status=status.HTTP_200_OK)


class AdhkarTrackingUpsertAPIView(APIView):
    """Record or update daily Adhkar (morning, evening, after-prayer, sleep, general)."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Tracking"],
        summary="تسجيل أو تحديث ورد الأذكار",
        request=AdhkarUpsertSerializer,
        responses={200: AdhkarRecordSerializer},
    )
    def post(self, request):
        serializer = AdhkarUpsertSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        group = _resolve_optional_group(request.user, data.get("group_id"))
        record = upsert_adhkar_record(
            user=request.user,
            record_date=data["date"],
            category=data["category"],
            status=data["status"],
            repetitions_count=data.get("repetitions_count"),
            notes=data.get("notes", ""),
            group=group,
        )
        return Response(AdhkarRecordSerializer(record).data, status=status.HTTP_200_OK)


class HabitTrackingUpsertAPIView(APIView):
    """Record or update additional/customizable worship habits (Witr, Qiyam, Sadaqah, etc.)."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Tracking"],
        summary="تسجيل أو تحديث عادة أو هدف إيماني إضافي",
        request=HabitUpsertSerializer,
        responses={200: HabitRecordSerializer},
    )
    def post(self, request):
        serializer = HabitUpsertSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        group = _resolve_optional_group(request.user, data.get("group_id"))
        record = upsert_habit_record(
            user=request.user,
            record_date=data["date"],
            goal_definition_id=data["goal_definition_id"],
            status=data["status"],
            achieved_value=data.get("achieved_value", 1),
            notes=data.get("notes", ""),
            group=group,
        )
        return Response(HabitRecordSerializer(record).data, status=status.HTTP_200_OK)


class PersonalStatsDashboardAPIView(APIView):
    """
    Personal dashboard statistics visible ONLY to the authenticated user (PRD §5.11).
    Includes detailed personal breakdown (`on_time`, `late`, `missed`, `not_recorded`) without exposing to groups.
    """

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Tracking"],
        summary="إحصائيات المستخدم الشخصية الخاصة",
        parameters=[
            OpenApiParameter("days", OpenApiTypes.INT, OpenApiParameter.QUERY, required=False),
            OpenApiParameter("group_id", OpenApiTypes.UUID, OpenApiParameter.QUERY, required=False),
        ],
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request):
        group = _resolve_optional_group(request.user, request.query_params.get("group_id"))
        end_date = _resolve_default_today(request.user, group=group)
        try:
            days = int(request.query_params.get("days", "7"))
        except ValueError as exc:
            raise ValidationError({"days": "قيمة عدد الأيام يجب أن تكون رقمًا صحيحًا."}) from exc
        days = max(1, min(days, 90))
        stats = get_user_private_stats(user=request.user, end_date=end_date, days=days)
        return Response(stats)
