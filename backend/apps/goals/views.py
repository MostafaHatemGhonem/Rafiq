from datetime import date

from django.shortcuts import get_object_or_404
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import permissions, status
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.timezones import get_local_today
from apps.goals.models import GroupGoal, PersonalGoal
from apps.goals.selectors import (
    build_user_daily_goals_checklist,
    list_active_group_goals,
    list_active_personal_goals,
    list_available_goal_definitions,
)
from apps.goals.serializers import (
    GoalCreateInputSerializer,
    GoalDefinitionSerializer,
    GoalUpdateInputSerializer,
    GroupGoalSerializer,
    PersonalGoalSerializer,
)
from apps.goals.services import (
    create_group_goal,
    create_personal_goal,
    update_or_deactivate_group_goal,
    update_or_deactivate_personal_goal,
)
from apps.groups.selectors import get_member_group_by_id, list_user_active_group_timezones


class GoalDefinitionListAPIView(APIView):
    """List reusable system GoalDefinitions plus the authenticated user's custom definitions."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Goals"],
        summary="عرض تعريفات الأهداف القياسية والمخصصة",
        responses={200: GoalDefinitionSerializer(many=True)},
    )
    def get(self, request):
        definitions = list_available_goal_definitions(request.user)
        return Response(GoalDefinitionSerializer(definitions, many=True).data)


class GroupGoalListCreateAPIView(APIView):
    """List shared mandatory GroupGoals (any member) or add one (Group Admin only)."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Goals"],
        operation_id="group_goals_list",
        summary="عرض الأهداف المشتركة للمجموعة",
        responses={200: GroupGoalSerializer(many=True)},
    )
    def get(self, request, group_id):
        group = get_member_group_by_id(request.user, group_id)
        if group is None:
            raise NotFound("المجموعة غير موجودة أو ليس لديك صلاحية الوصول إليها.")
        goals = list_active_group_goals(group)
        return Response(GroupGoalSerializer(goals, many=True).data)

    @extend_schema(
        tags=["Goals"],
        operation_id="group_goals_create",
        summary="إضافة هدف مشترك إلزامي للمجموعة (مدير المجموعة فقط)",
        request=GoalCreateInputSerializer,
        responses={201: GroupGoalSerializer},
    )
    def post(self, request, group_id):
        group = get_member_group_by_id(request.user, group_id)
        if group is None:
            raise NotFound("المجموعة غير موجودة أو ليس لديك صلاحية الوصول إليها.")
        serializer = GoalCreateInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        goal = create_group_goal(
            group=group,
            actor=request.user,
            **serializer.validated_data,
        )
        return Response(GroupGoalSerializer(goal).data, status=status.HTTP_201_CREATED)


class GroupGoalDetailAPIView(APIView):
    """Update or deactivate a shared GroupGoal (Group Admin only)."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Goals"],
        operation_id="group_goals_partial_update",
        summary="تعديل هدف مشترك في المجموعة (مدير المجموعة فقط)",
        request=GoalUpdateInputSerializer,
        responses={200: GroupGoalSerializer},
    )
    def patch(self, request, group_id, goal_id):
        group = get_member_group_by_id(request.user, group_id)
        if group is None:
            raise NotFound("المجموعة غير موجودة أو ليس لديك صلاحية الوصول إليها.")
        group_goal = get_object_or_404(GroupGoal, id=goal_id, group=group, is_active=True)
        serializer = GoalUpdateInputSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        updated = update_or_deactivate_group_goal(
            group_goal=group_goal,
            actor=request.user,
            **serializer.validated_data,
        )
        return Response(GroupGoalSerializer(updated).data)

    @extend_schema(
        tags=["Goals"],
        operation_id="group_goals_delete",
        summary="حذف هدف مشترك من المجموعة (مدير المجموعة فقط)",
        responses={200: OpenApiTypes.OBJECT},
    )
    def delete(self, request, group_id, goal_id):
        group = get_member_group_by_id(request.user, group_id)
        if group is None:
            raise NotFound("المجموعة غير موجودة أو ليس لديك صلاحية الوصول إليها.")
        group_goal = get_object_or_404(GroupGoal, id=goal_id, group=group, is_active=True)
        update_or_deactivate_group_goal(
            group_goal=group_goal,
            actor=request.user,
            deactivate=True,
        )
        return Response({"detail": "تم حذف الهدف المشترك من المجموعة."}, status=status.HTTP_200_OK)


class PersonalGoalListCreateAPIView(APIView):
    """List or create strictly private PersonalGoals for the authenticated user."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Goals"],
        operation_id="personal_goals_list",
        summary="عرض الأهداف الشخصية الخاصة بالمستخدم",
        responses={200: PersonalGoalSerializer(many=True)},
    )
    def get(self, request):
        goals = list_active_personal_goals(request.user)
        return Response(PersonalGoalSerializer(goals, many=True).data)

    @extend_schema(
        tags=["Goals"],
        operation_id="personal_goals_create",
        summary="إضافة هدف شخصي اختياري خاص",
        request=GoalCreateInputSerializer,
        responses={201: PersonalGoalSerializer},
    )
    def post(self, request):
        serializer = GoalCreateInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        goal = create_personal_goal(user=request.user, **serializer.validated_data)
        return Response(PersonalGoalSerializer(goal).data, status=status.HTTP_201_CREATED)


class PersonalGoalDetailAPIView(APIView):
    """Update or remove a private PersonalGoal owned by the authenticated user."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Goals"],
        operation_id="personal_goals_partial_update",
        summary="تعديل هدف شخصي خاص",
        request=GoalUpdateInputSerializer,
        responses={200: PersonalGoalSerializer},
    )
    def patch(self, request, goal_id):
        personal_goal = get_object_or_404(
            PersonalGoal,
            id=goal_id,
            user=request.user,
            is_active=True,
        )
        serializer = GoalUpdateInputSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        updated = update_or_deactivate_personal_goal(
            personal_goal=personal_goal,
            user=request.user,
            **serializer.validated_data,
        )
        return Response(PersonalGoalSerializer(updated).data)

    @extend_schema(
        tags=["Goals"],
        operation_id="personal_goals_delete",
        summary="حذف هدف شخصي خاص",
        responses={200: OpenApiTypes.OBJECT},
    )
    def delete(self, request, goal_id):
        personal_goal = get_object_or_404(
            PersonalGoal,
            id=goal_id,
            user=request.user,
            is_active=True,
        )
        update_or_deactivate_personal_goal(
            personal_goal=personal_goal,
            user=request.user,
            deactivate=True,
        )
        return Response({"detail": "تم حذف الهدف الشخصي."}, status=status.HTTP_200_OK)


class TodayGoalsChecklistAPIView(APIView):
    """Unified daily checklist combining shared GroupGoals + private PersonalGoals with live tracking status."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Goals"],
        summary="قائمة المتابعة اليومية الموحدة (الأهداف المشتركة والشخصية)",
        parameters=[
            OpenApiParameter("date", OpenApiTypes.DATE, OpenApiParameter.QUERY, required=False),
            OpenApiParameter("group_id", OpenApiTypes.UUID, OpenApiParameter.QUERY, required=False),
        ],
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request):
        group = None
        group_id = request.query_params.get("group_id")
        if group_id:
            group = get_member_group_by_id(request.user, group_id)
            if group is None:
                raise NotFound("المجموعة غير موجودة أو ليس لديك صلاحية الوصول إليها.")

        date_str = request.query_params.get("date")
        if date_str:
            try:
                target_date = date.fromisoformat(date_str)
            except ValueError as exc:
                raise ValidationError({"date": "صيغة التاريخ غير صحيحة. استخدم YYYY-MM-DD."}) from exc
        else:
            if group is not None:
                eff_tz = group.timezone
            else:
                group_tzs = list_user_active_group_timezones(request.user)
                eff_tz = (
                    group_tzs[0]
                    if group_tzs
                    else getattr(
                        getattr(request.user, "profile", None),
                        "default_timezone",
                        "Africa/Cairo",
                    )
                )
            target_date = get_local_today(eff_tz)

        checklist = build_user_daily_goals_checklist(
            user=request.user,
            target_date=target_date,
            group=group,
        )
        return Response(checklist)
