from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import permissions
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.groups.selectors import get_member_group_by_id
from apps.points.selectors import (
    build_group_leaderboard,
    get_user_points_summary,
    get_xp_rules_catalog,
)


class MyPointsSummaryAPIView(APIView):
    """Return the authenticated user's XP totals, earned badges, available badges, and recent ledger."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Points & Badges"],
        summary="عرض رصيد النقاط والشارات وسجل الحركات",
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request):
        return Response(get_user_points_summary(request.user))


class PointsRulesAPIView(APIView):
    """Return transparent XP rules and ethical principles."""

    permission_classes = [permissions.AllowAny]

    @extend_schema(
        tags=["Points & Badges"],
        summary="قواعد احتساب النقاط والمبادئ الأخلاقية",
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request):
        return Response(get_xp_rules_catalog())


class GroupLeaderboardAPIView(APIView):
    """
    Return the optional Group Leaderboard (`?period=daily|weekly|monthly`),
    respecting group settings, group timezone, and each member's opt-in privacy preference.
    """

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Points & Badges"],
        summary="لوحة ترتيب المجموعة الاختيارية (للأعضاء الموافقين على الظهور فقط)",
        parameters=[
            OpenApiParameter(
                name="period",
                type=OpenApiTypes.STR,
                location=OpenApiParameter.QUERY,
                required=False,
                enum=["daily", "weekly", "monthly"],
            ),
        ],
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request, group_id):
        group = get_member_group_by_id(request.user, group_id)
        if group is None:
            raise NotFound("المجموعة غير موجودة أو ليس لديك صلاحية الوصول إليها.")

        period = request.query_params.get("period", "weekly").lower()
        if period not in ("daily", "weekly", "monthly"):
            raise ValidationError({"period": "الفترة يجب أن تكون إحدى القيم: daily أو weekly أو monthly."})

        data = build_group_leaderboard(
            group=group,
            period=period,
            requesting_user=request.user,
        )
        return Response(data)
