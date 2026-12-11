from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import permissions
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.timezones import get_local_today
from apps.groups.selectors import get_member_group_by_id, list_user_active_group_timezones
from apps.reminders.models import Reminder
from apps.reminders.selectors import get_daily_reminder, list_verified_reminders
from apps.reminders.serializers import ReminderSerializer


class DailyReminderAPIView(APIView):
    """Return today's verified faith reminder (respecting group timezone if authenticated)."""

    permission_classes = [permissions.AllowAny]

    @extend_schema(
        tags=["Reminders"],
        summary="التذكير الإيماني الموثق لليوم",
        parameters=[
            OpenApiParameter("group_id", OpenApiTypes.UUID, OpenApiParameter.QUERY, required=False),
        ],
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request):
        tz_name = "Africa/Cairo"
        if request.user and request.user.is_authenticated:
            group_id = request.query_params.get("group_id")
            if group_id:
                group = get_member_group_by_id(request.user, group_id)
                if group is not None:
                    tz_name = group.timezone
            else:
                group_tzs = list_user_active_group_timezones(request.user)
                tz_name = (
                    group_tzs[0]
                    if group_tzs
                    else getattr(getattr(request.user, "profile", None), "default_timezone", "Africa/Cairo")
                )

        today = get_local_today(tz_name)
        reminder = get_daily_reminder(target_date=today)
        if reminder is None:
            return Response({"date": today.isoformat(), "reminder": None})
        return Response(
            {
                "date": today.isoformat(),
                "timezone": tz_name,
                "reminder": ReminderSerializer(reminder).data,
            }
        )


class ReminderListAPIView(APIView):
    """List verified Islamic reminders filtered optionally by `topic` and `content_type`."""

    permission_classes = [permissions.AllowAny]

    @extend_schema(
        tags=["Reminders"],
        summary="استعراض التذكيرات الإيمانية الموثقة",
        parameters=[
            OpenApiParameter(
                "topic",
                OpenApiTypes.STR,
                OpenApiParameter.QUERY,
                required=False,
                enum=[c.value for c in Reminder.Topic],
            ),
            OpenApiParameter(
                "content_type",
                OpenApiTypes.STR,
                OpenApiParameter.QUERY,
                required=False,
                enum=[c.value for c in Reminder.ContentType],
            ),
        ],
        responses={200: ReminderSerializer(many=True)},
    )
    def get(self, request):
        topic = request.query_params.get("topic")
        content_type = request.query_params.get("content_type")
        reminders = list_verified_reminders(topic=topic, content_type=content_type)
        return Response(ReminderSerializer(reminders, many=True).data)
