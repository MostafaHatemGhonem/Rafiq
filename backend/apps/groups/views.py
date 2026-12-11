from datetime import date

from django.shortcuts import get_object_or_404
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import permissions, status
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.groups.models import GroupInvitation, GroupMembership
from apps.groups.selectors import (
    build_privacy_safe_group_dashboard,
    get_member_group_by_id,
    is_group_admin,
    list_active_group_memberships,
    list_user_active_groups,
)
from apps.groups.serializers import (
    GroupInvitationCreateSerializer,
    GroupInvitationSerializer,
    GroupMemberPrivacySerializer,
    GroupMemberRoleUpdateSerializer,
    GroupMembershipSerializer,
    GroupSerializer,
    JoinGroupSerializer,
)
from apps.groups.services import (
    create_group,
    create_group_invitation,
    deactivate_group,
    join_group_by_code,
    leave_group,
    manage_group_member,
    revoke_group_invitation,
    rotate_group_invite_code,
    update_group,
    update_member_group_privacy,
)


def _resolve_member_group_or_404(user, group_id):
    group = get_member_group_by_id(user, group_id)
    if group is None:
        raise NotFound("المجموعة غير موجودة أو ليس لديك صلاحية الوصول إليها.")
    return group


class GroupListCreateAPIView(APIView):
    """List the authenticated user's active private groups or create a new group."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Groups"],
        operation_id="groups_list",
        summary="عرض مجموعات المستخدم النشطة",
        responses={200: GroupSerializer(many=True)},
    )
    def get(self, request):
        groups = list_user_active_groups(request.user)
        serializer = GroupSerializer(groups, many=True, context={"request": request})
        return Response(serializer.data)

    @extend_schema(
        tags=["Groups"],
        operation_id="groups_create",
        summary="إنشاء مجموعة خاصة جديدة (مع تحديد المنطقة الزمنية)",
        request=GroupSerializer,
        responses={201: GroupSerializer},
    )
    def post(self, request):
        serializer = GroupSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        group = create_group(
            creator=request.user,
            name=serializer.validated_data["name"],
            description=serializer.validated_data.get("description", ""),
            timezone_name=serializer.validated_data.get("timezone", "Africa/Cairo"),
            enable_leaderboard=serializer.validated_data.get("enable_leaderboard", True),
            enable_congregation_bonus=serializer.validated_data.get("enable_congregation_bonus", True),
        )
        return Response(
            GroupSerializer(group, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class GroupDetailAPIView(APIView):
    """Retrieve, update (Admin only), or deactivate (Admin only) a private group."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Groups"],
        operation_id="groups_retrieve",
        summary="عرض بيانات مجموعة خاصة",
        responses={200: GroupSerializer},
    )
    def get(self, request, group_id):
        group = _resolve_member_group_or_404(request.user, group_id)
        return Response(GroupSerializer(group, context={"request": request}).data)

    @extend_schema(
        tags=["Groups"],
        operation_id="groups_partial_update",
        summary="تعديل إعدادات المجموعة والمنطقة الزمنية (مدير المجموعة فقط)",
        request=GroupSerializer,
        responses={200: GroupSerializer},
    )
    def patch(self, request, group_id):
        group = _resolve_member_group_or_404(request.user, group_id)
        serializer = GroupSerializer(
            group,
            data=request.data,
            partial=True,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        updated = update_group(
            group=group,
            actor=request.user,
            validated_data=serializer.validated_data,
        )
        return Response(GroupSerializer(updated, context={"request": request}).data)

    @extend_schema(
        tags=["Groups"],
        operation_id="groups_deactivate",
        summary="إغلاق المجموعة (مدير المجموعة فقط)",
        responses={200: OpenApiTypes.OBJECT},
    )
    def delete(self, request, group_id):
        group = _resolve_member_group_or_404(request.user, group_id)
        deactivate_group(group=group, actor=request.user)
        return Response({"detail": "تم إغلاق المجموعة بنجاح."}, status=status.HTTP_200_OK)


class GroupJoinAPIView(APIView):
    """Join a private group using an invitation code or token."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Groups"],
        summary="الانضمام إلى مجموعة خاصة عبر رمز دعوة",
        request=JoinGroupSerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request):
        serializer = JoinGroupSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        membership = join_group_by_code(
            user=request.user,
            code=serializer.validated_data["code"],
        )
        return Response(
            {
                "detail": f"تم الانضمام إلى مجموعة «{membership.group.name}» بنجاح.",
                "group": GroupSerializer(membership.group, context={"request": request}).data,
            },
            status=status.HTTP_200_OK,
        )


class GroupLeaveAPIView(APIView):
    """Leave a private group."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Groups"],
        summary="مغادرة المجموعة",
        request=None,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request, group_id):
        group = _resolve_member_group_or_404(request.user, group_id)
        leave_group(group=group, user=request.user)
        return Response({"detail": "تمت مغادرة المجموعة بنجاح."}, status=status.HTTP_200_OK)


class GroupRotateInviteCodeAPIView(APIView):
    """Rotate the group's quick invite code (Group Admin only)."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Groups"],
        summary="تجديد رمز الدعوة السريع للمجموعة (مدير المجموعة فقط)",
        request=None,
        responses={200: OpenApiTypes.OBJECT},
    )
    def post(self, request, group_id):
        group = _resolve_member_group_or_404(request.user, group_id)
        updated = rotate_group_invite_code(group=group, actor=request.user)
        return Response({"invite_code": updated.invite_code}, status=status.HTTP_200_OK)


class GroupMembersListAPIView(APIView):
    """List active members of a private group (minimal safe public profile fields only)."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Groups"],
        summary="عرض أعضاء المجموعة النشطين",
        responses={200: GroupMembershipSerializer(many=True)},
    )
    def get(self, request, group_id):
        group = _resolve_member_group_or_404(request.user, group_id)
        memberships = list_active_group_memberships(group)
        return Response(GroupMembershipSerializer(memberships, many=True).data)


class GroupMemberManageAPIView(APIView):
    """Promote/demote or remove a group member (Group Admin only)."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Groups"],
        summary="تغيير دور عضو في المجموعة (مدير المجموعة فقط)",
        request=GroupMemberRoleUpdateSerializer,
        responses={200: GroupMembershipSerializer},
    )
    def patch(self, request, group_id, membership_id):
        group = _resolve_member_group_or_404(request.user, group_id)
        target = get_object_or_404(GroupMembership, id=membership_id, group=group)
        serializer = GroupMemberRoleUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        updated = manage_group_member(
            group=group,
            actor=request.user,
            target_membership=target,
            new_role=serializer.validated_data["role"],
        )
        return Response(GroupMembershipSerializer(updated).data)

    @extend_schema(
        tags=["Groups"],
        summary="إزالة عضو من المجموعة (مدير المجموعة فقط)",
        responses={200: OpenApiTypes.OBJECT},
    )
    def delete(self, request, group_id, membership_id):
        group = _resolve_member_group_or_404(request.user, group_id)
        target = get_object_or_404(GroupMembership, id=membership_id, group=group)
        manage_group_member(
            group=group,
            actor=request.user,
            target_membership=target,
            remove=True,
        )
        return Response({"detail": "تمت إزالة العضو من المجموعة."}, status=status.HTTP_200_OK)


class GroupPrivacyToggleAPIView(APIView):
    """Allow a member to show or hide their participation in this group's leaderboard."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Groups"],
        summary="التحكم في الظهور داخل لوحة ترتيب هذه المجموعة",
        request=GroupMemberPrivacySerializer,
        responses={200: OpenApiTypes.OBJECT},
    )
    def patch(self, request, group_id):
        group = _resolve_member_group_or_404(request.user, group_id)
        serializer = GroupMemberPrivacySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        membership = update_member_group_privacy(
            group=group,
            user=request.user,
            show_in_group_leaderboard=serializer.validated_data["show_in_group_leaderboard"],
        )
        return Response(
            {
                "group_id": str(group.id),
                "show_in_group_leaderboard": membership.show_in_group_leaderboard,
            }
        )


class GroupInvitationListCreateAPIView(APIView):
    """List or create group invitation tokens (Group Admin only)."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Groups"],
        summary="عرض دعوات المجموعة (مدير المجموعة فقط)",
        responses={200: GroupInvitationSerializer(many=True)},
    )
    def get(self, request, group_id):
        group = _resolve_member_group_or_404(request.user, group_id)
        if not is_group_admin(request.user, group):
            raise PermissionDenied("فقط مدير المجموعة يمكنه استعراض رموز الدعوات.")
        invitations = group.invitations.select_related("created_by").all()
        return Response(GroupInvitationSerializer(invitations, many=True).data)

    @extend_schema(
        tags=["Groups"],
        summary="إنشاء رمز دعوة جديد للمجموعة (مدير المجموعة فقط)",
        request=GroupInvitationCreateSerializer,
        responses={201: GroupInvitationSerializer},
    )
    def post(self, request, group_id):
        group = _resolve_member_group_or_404(request.user, group_id)
        serializer = GroupInvitationCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        invitation = create_group_invitation(
            group=group,
            creator=request.user,
            invited_email=serializer.validated_data.get("invited_email", ""),
            max_uses=serializer.validated_data.get("max_uses"),
            expires_in_hours=serializer.validated_data.get("expires_in_hours"),
        )
        return Response(
            GroupInvitationSerializer(invitation).data,
            status=status.HTTP_201_CREATED,
        )


class GroupInvitationRevokeAPIView(APIView):
    """Revoke an active group invitation token (Group Admin only)."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Groups"],
        summary="إلغاء دعوة انضمام (مدير المجموعة فقط)",
        request=None,
        responses={200: GroupInvitationSerializer},
    )
    def post(self, request, group_id, invitation_id):
        group = _resolve_member_group_or_404(request.user, group_id)
        invitation = get_object_or_404(GroupInvitation, id=invitation_id, group=group)
        updated = revoke_group_invitation(invitation=invitation, actor=request.user)
        return Response(GroupInvitationSerializer(updated).data)


class GroupDashboardAPIView(APIView):
    """
    Aggregate group progress dashboard (Privacy by Design).
    Computes aggregate completion indicators using the group's timezone without exposing individual shortcomings.
    """

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(
        tags=["Groups"],
        summary="لوحة مؤشرات الإنجاز الجماعية المحمية بالخصوصية",
        parameters=[
            OpenApiParameter(
                name="date",
                type=OpenApiTypes.DATE,
                location=OpenApiParameter.QUERY,
                required=False,
                description="التاريخ بصيغة YYYY-MM-DD (افتراضيًا اليوم حسب المنطقة الزمنية للمجموعة).",
            ),
        ],
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request, group_id):
        group = _resolve_member_group_or_404(request.user, group_id)
        date_str = request.query_params.get("date")
        target_date = None
        if date_str:
            try:
                target_date = date.fromisoformat(date_str)
            except ValueError as exc:
                raise ValidationError({"date": "صيغة التاريخ غير صحيحة. استخدم YYYY-MM-DD."}) from exc

        summary = build_privacy_safe_group_dashboard(group=group, target_date=target_date)
        return Response(summary)
