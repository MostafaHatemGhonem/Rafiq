from django.urls import path

from apps.notifications.views import (
    NotificationListAPIView,
    NotificationMarkAllReadAPIView,
    NotificationMarkReadAPIView,
    NotificationPreferenceAPIView,
)

urlpatterns = [
    path("", NotificationListAPIView.as_view(), name="notifications-list"),
    path("read-all/", NotificationMarkAllReadAPIView.as_view(), name="notifications-read-all"),
    path("<uuid:notification_id>/read/", NotificationMarkReadAPIView.as_view(), name="notification-read"),
    path("preferences/", NotificationPreferenceAPIView.as_view(), name="notification-preferences"),
]
