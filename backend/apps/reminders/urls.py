from django.urls import path

from apps.reminders.views import DailyReminderAPIView, ReminderListAPIView

urlpatterns = [
    path("", ReminderListAPIView.as_view(), name="reminders-list"),
    path("daily/", DailyReminderAPIView.as_view(), name="reminders-daily"),
]
