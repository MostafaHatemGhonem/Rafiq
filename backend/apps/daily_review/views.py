from datetime import date, timedelta

from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import permissions, status
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.timezones import get_local_now
from apps.daily_review.models import DailyReview
from apps.daily_review.selectors import build_daily_review_summary
from apps.daily_review.serializers import (
    CompleteDailyReviewInputSerializer,
    DailyReviewHistorySerializer,
)
from apps.daily_review.services import complete_daily_review
from apps.groups.selectors import get_member_group_by_id, list_user_active_group_timezones


def _resolve_optional_group(user, group_id):
    if not group_id:
        return None
    group = get_member_group_by_id(user, group_id)
    if group is None:
        raise NotFound("المجموعة غير موجودة أو ليس لديك صلاحية الوصول إليها.")
    return group


def _resolve_default_review_date(user, group=None) -> date:
    if group is not None:
        eff_tz = group.timezone
    else:
        tzs = list_user_active_group_timezones(user)
        eff_tz = (
            tzs[0]
            if tzs
            else getattr(getattr(user, "profile", None), "default_timezone", "Africa/Cairo")
        )
    local_now = get_local_now(eff_tz)
    local_today = local_now.date()
    if local_now.hour < 12:
        yesterday = local_today - timedelta(days=1)
        yesterday_reviewed = DailyReview.objects.filter(
            user=user,
            review_date=yesterday,
            status=DailyReview.Status.REVIEWED,
        ).exists()
        if not yesterday_reviewed:
            return yesterday
    return local_today


class DailyReviewSummaryAPIView(APIView):
    """Retrieve the authenticated user's private Daily Review summary for a date."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Daily Review"],
        summary="عرض ملخص المراجعة اليومية الخاص ومهلة الـ 12 ساعة",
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
                review_date = date.fromisoformat(date_str)
            except ValueError as exc:
                raise ValidationError({"date": "صيغة التاريخ غير صحيحة. استخدم YYYY-MM-DD."}) from exc
        else:
            review_date = _resolve_default_review_date(request.user, group=group)

        summary = build_daily_review_summary(
            user=request.user,
            review_date=review_date,
            group=group,
        )
        return Response(summary)


class CompleteDailyReviewAPIView(APIView):
    """Mark a day's private Daily Review as completed (within the day or 12-hour grace period)."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Daily Review"],
        summary="اعتماد إتمام المراجعة اليومية ضمن المهلة المسموحة",
        request=CompleteDailyReviewInputSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request):
        serializer = CompleteDailyReviewInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        group = _resolve_optional_group(request.user, data.get("group_id"))
        _, summary = complete_daily_review(
            user=request.user,
            review_date=data["review_date"],
            reflection_note=data.get("reflection_note", ""),
            group=group,
        )
        return Response(summary, status=status.HTTP_200_OK)


class DailyReviewHistoryAPIView(APIView):
    """List the authenticated user's private historical Daily Reviews."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Daily Review"],
        summary="عرض سجل المراجعات اليومية السابقة الخاصة بالمستخدم",
        responses={200: DailyReviewHistorySerializer(many=True)},
    )
    def get(self, request):
        reviews = DailyReview.objects.filter(user=request.user).order_by("-review_date")[:60]
        return Response(DailyReviewHistorySerializer(reviews, many=True).data)
