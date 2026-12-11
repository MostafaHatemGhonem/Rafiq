from django.urls import path

from apps.tracking.views import (
    AdhkarTrackingUpsertAPIView,
    DayTrackingSnapshotAPIView,
    HabitTrackingUpsertAPIView,
    PersonalStatsDashboardAPIView,
    PrayerBatchTrackingUpsertAPIView,
    PrayerTrackingUpsertAPIView,
    QuranTrackingUpsertAPIView,
)

urlpatterns = [
    path("day/", DayTrackingSnapshotAPIView.as_view(), name="tracking-day-snapshot"),
    path("prayers/", PrayerTrackingUpsertAPIView.as_view(), name="tracking-prayers-upsert"),
    path("prayers/batch/", PrayerBatchTrackingUpsertAPIView.as_view(), name="tracking-prayers-batch"),
    path("quran/", QuranTrackingUpsertAPIView.as_view(), name="tracking-quran-upsert"),
    path("adhkar/", AdhkarTrackingUpsertAPIView.as_view(), name="tracking-adhkar-upsert"),
    path("habits/", HabitTrackingUpsertAPIView.as_view(), name="tracking-habits-upsert"),
    path("me/stats/", PersonalStatsDashboardAPIView.as_view(), name="tracking-personal-stats"),
]
