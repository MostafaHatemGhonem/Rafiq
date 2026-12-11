from django.urls import path

from apps.goals.views import GroupGoalDetailAPIView, GroupGoalListCreateAPIView
from apps.groups.views import (
    GroupDashboardAPIView,
    GroupDetailAPIView,
    GroupInvitationListCreateAPIView,
    GroupInvitationRevokeAPIView,
    GroupJoinAPIView,
    GroupLeaveAPIView,
    GroupListCreateAPIView,
    GroupMemberManageAPIView,
    GroupMembersListAPIView,
    GroupPrivacyToggleAPIView,
    GroupRotateInviteCodeAPIView,
)
from apps.points.views import GroupLeaderboardAPIView

urlpatterns = [
    path("", GroupListCreateAPIView.as_view(), name="group-list-create"),
    path("join/", GroupJoinAPIView.as_view(), name="group-join"),
    path("<uuid:group_id>/", GroupDetailAPIView.as_view(), name="group-detail"),
    path("<uuid:group_id>/leave/", GroupLeaveAPIView.as_view(), name="group-leave"),
    path("<uuid:group_id>/privacy/", GroupPrivacyToggleAPIView.as_view(), name="group-privacy"),
    path(
        "<uuid:group_id>/rotate-invite-code/",
        GroupRotateInviteCodeAPIView.as_view(),
        name="group-rotate-invite-code",
    ),
    path("<uuid:group_id>/members/", GroupMembersListAPIView.as_view(), name="group-members"),
    path(
        "<uuid:group_id>/members/<uuid:membership_id>/",
        GroupMemberManageAPIView.as_view(),
        name="group-member-manage",
    ),
    path(
        "<uuid:group_id>/invitations/",
        GroupInvitationListCreateAPIView.as_view(),
        name="group-invitations",
    ),
    path(
        "<uuid:group_id>/invitations/<uuid:invitation_id>/revoke/",
        GroupInvitationRevokeAPIView.as_view(),
        name="group-invitation-revoke",
    ),
    path("<uuid:group_id>/dashboard/", GroupDashboardAPIView.as_view(), name="group-dashboard"),
    # Shared Group Goals & Optional Group Leaderboard scoped under /api/v1/groups/<group_id>/
    path("<uuid:group_id>/goals/", GroupGoalListCreateAPIView.as_view(), name="group-goals"),
    path(
        "<uuid:group_id>/goals/<uuid:goal_id>/",
        GroupGoalDetailAPIView.as_view(),
        name="group-goal-detail",
    ),
    path(
        "<uuid:group_id>/leaderboard/",
        GroupLeaderboardAPIView.as_view(),
        name="group-leaderboard",
    ),
]
