from django.shortcuts import get_object_or_404
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.notifications.models import Notification
from apps.notifications.serializers import (
    NotificationPreferenceSerializer,
    NotificationSerializer,
)
from apps.notifications.services import (
    ensure_notification_preferences,
    mark_all_notifications_as_read,
    mark_notification_as_read,
)


class NotificationListAPIView(APIView):
    """List the authenticated user's notifications with unread counter."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Notifications"],
        summary="عرض إشعارات المستخدم",
        parameters=[
            OpenApiParameter("unread_only", OpenApiTypes.BOOL, OpenApiParameter.QUERY, required=False),
        ],
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request):
        unread_only = request.query_params.get("unread_only", "").lower() in ("1", "true", "yes")
        qs = Notification.objects.filter(recipient=request.user)
        unread_count = qs.filter(is_read=False).count()
        if unread_only:
            qs = qs.filter(is_read=False)
        items = qs[:50]
        return Response(
            {
                "unread_count": unread_count,
                "results": NotificationSerializer(items, many=True).data,
            }
        )


class NotificationMarkReadAPIView(APIView):
    """Mark a single notification as read."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Notifications"],
        summary="تعليم إشعار كمقروء",
        request=None,
        responses={200: NotificationSerializer},
    )
    def post(self, request, notification_id):
        notif = get_object_or_404(Notification, id=notification_id, recipient=request.user)
        updated = mark_notification_as_read(notification=notif, user=request.user)
        return Response(NotificationSerializer(updated).data)


class NotificationMarkAllReadAPIView(APIView):
    """Mark all unread notifications for the authenticated user as read."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Notifications"],
        summary="تعليم جميع الإشعارات كمقروءة",
        request=None,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request):
        count = mark_all_notifications_as_read(user=request.user)
        return Response({"marked_read_count": count}, status=status.HTTP_200_OK)


class NotificationPreferenceAPIView(APIView):
    """Retrieve or customize the authenticated user's notification preferences."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Notifications"],
        summary="عرض تفضيلات الإشعارات",
        responses={200: NotificationPreferenceSerializer},
    )
    def get(self, request):
        prefs = ensure_notification_preferences(user=request.user)
        return Response(NotificationPreferenceSerializer(prefs).data)

    @extend_schema(
        tags=["Notifications"],
        summary="تخصيص أو إيقاف تفضيلات الإشعارات",
        request=NotificationPreferenceSerializer,
        responses={200: NotificationPreferenceSerializer},
    )
    def patch(self, request):
        prefs = ensure_notification_preferences(user=request.user)
        serializer = NotificationPreferenceSerializer(prefs, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)
