from django.urls import path

from apps.daily_review.views import (
    CompleteDailyReviewAPIView,
    DailyReviewHistoryAPIView,
    DailyReviewSummaryAPIView,
)

urlpatterns = [
    path("", DailyReviewSummaryAPIView.as_view(), name="daily-review-summary"),
    path("complete/", CompleteDailyReviewAPIView.as_view(), name="daily-review-complete"),
    path("history/", DailyReviewHistoryAPIView.as_view(), name="daily-review-history"),
]
