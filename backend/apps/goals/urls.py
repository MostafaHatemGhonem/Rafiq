from django.urls import path

from apps.goals.views import (
    GoalDefinitionListAPIView,
    PersonalGoalDetailAPIView,
    PersonalGoalListCreateAPIView,
    TodayGoalsChecklistAPIView,
)

urlpatterns = [
    path("definitions/", GoalDefinitionListAPIView.as_view(), name="goal-definitions"),
    path("personal/", PersonalGoalListCreateAPIView.as_view(), name="personal-goals"),
    path("personal/<uuid:goal_id>/", PersonalGoalDetailAPIView.as_view(), name="personal-goal-detail"),
    path("checklist/", TodayGoalsChecklistAPIView.as_view(), name="goals-checklist"),
]
