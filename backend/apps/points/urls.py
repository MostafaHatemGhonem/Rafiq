from django.urls import path

from apps.points.views import MyPointsSummaryAPIView, PointsRulesAPIView

urlpatterns = [
    path("me/", MyPointsSummaryAPIView.as_view(), name="points-me"),
    path("rules/", PointsRulesAPIView.as_view(), name="points-rules"),
]
