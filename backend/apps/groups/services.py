from datetime import timedelta

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.accounts.models import User
from apps.common.timezones import validate_timezone_name
from apps.groups.models import (
    Group,
    GroupInvitation,
    GroupMembership,
    generate_group_invite_code,
)
from apps.groups.selectors import get_active_membership, is_group_admin


def _generate_unique_group_code() -> str:
    for _ in range(10):
        candidate = generate_group_invite_code()
        if not Group.objects.filter(invite_code=candidate).exists():
            return candidate
    raise RuntimeError("تعذر توليد رمز دعوة فريد للمجموعة.")


@transaction.atomic
def create_group(
    *,
    creator: User,
    name: str,
    description: str = "",
    timezone_name: str = "Africa/Cairo",
    enable_leaderboard: bool = True,
    enable_congregation_bonus: bool = True,
) -> Group:
    """Create a private Group and assign its creator as Group Admin (PRD §4)."""
    validate_timezone_name(timezone_name)
    group = Group.objects.create(
        name=name.strip(),
        description=description.strip(),
        timezone=timezone_name,
        invite_code=_generate_unique_group_code(),
        enable_leaderboard=enable_leaderboard,
        enable_congregation_bonus=enable_congregation_bonus,
        created_by=creator,
    )
    GroupMembership.objects.create(
        user=creator,
        group=group,
        role=GroupMembership.Role.ADMIN,
        is_active=True,
    )
    return group


@transaction.atomic
def update_group(*, group: Group, actor: User, validated_data: dict) -> Group:
    if not is_group_admin(actor, group):
        raise PermissionDenied("فقط مدير المجموعة يملك صلاحية تعديل بيانات وإعدادات المجموعة.")

    for field in (
        "name",
        "description",
        "timezone",
        "enable_leaderboard",
        "enable_congregation_bonus",
    ):
        if field in validated_data:
            setattr(group, field, validated_data[field])

    group.full_clean()
    group.save()
    return group


@transaction.atomic
def deactivate_group(*, group: Group, actor: User) -> Group:
    if not is_group_admin(actor, group):
        raise PermissionDenied("فقط مدير المجموعة يملك صلاحية إغلاق المجموعة.")
    group.is_active = False
    group.save(update_fields=["is_active", "updated_at"])
    return group


@transaction.atomic
def rotate_group_invite_code(*, group: Group, actor: User) -> Group:
    if not is_group_admin(actor, group):
        raise PermissionDenied("فقط مدير المجموعة يملك صلاحية تجديد رمز الدعوة.")
    group.invite_code = _generate_unique_group_code()
    group.save(update_fields=["invite_code", "updated_at"])
    return group


@transaction.atomic
def create_group_invitation(
    *,
    group: Group,
    creator: User,
    invited_email: str = "",
    max_uses: int | None = None,
    expires_in_hours: int | None = 168,
) -> GroupInvitation:
    if not is_group_admin(creator, group):
        raise PermissionDenied("فقط مدير المجموعة يملك صلاحية إنشاء دعوات الانضمام.")

    expires_at = (
        timezone.now() + timedelta(hours=expires_in_hours)
        if expires_in_hours
        else None
    )
    invitation = GroupInvitation.objects.create(
        group=group,
        invited_email=invited_email.lower().strip() if invited_email else "",
        created_by=creator,
        max_uses=max_uses,
        expires_at=expires_at,
    )
    return invitation


@transaction.atomic
def revoke_group_invitation(*, invitation: GroupInvitation, actor: User) -> GroupInvitation:
    if not is_group_admin(actor, invitation.group):
        raise PermissionDenied("فقط مدير المجموعة يملك صلاحية إلغاء الدعوة.")
    invitation.status = GroupInvitation.Status.REVOKED
    invitation.save(update_fields=["status", "updated_at"])
    return invitation


@transaction.atomic
def join_group_by_code(*, user: User, code: str) -> GroupMembership:
    """
    Join a private Group via either a GroupInvitation token or the Group's quick `invite_code`.
    Cleanly reactivates prior inactive membership if the user had left previously (DB Design §5.1).
    """
    cleaned = code.strip()
    if not cleaned:
        raise ValidationError({"code": "يرجى إدخال رمز الدعوة."})

    invitation = (
        GroupInvitation.objects.select_related("group")
        .select_for_update()
        .filter(code=cleaned)
        .first()
    )
    target_group: Group | None = None

    if invitation is not None:
        if not invitation.is_currently_valid():
            if invitation.expires_at and timezone.now() >= invitation.expires_at:
                invitation.status = GroupInvitation.Status.EXPIRED
                invitation.save(update_fields=["status", "updated_at"])
            raise ValidationError({"code": "هذه الدعوة منتهية الصلاحية أو غير نشطة."})
        if invitation.invited_email and invitation.invited_email.lower() != user.email.lower():
            raise ValidationError({"code": "هذه الدعوة مخصصة لبريد إلكتروني آخر."})
        target_group = invitation.group
    else:
        target_group = Group.objects.filter(invite_code__iexact=cleaned, is_active=True).first()
        if target_group is None:
            raise ValidationError({"code": "رمز الدعوة غير صحيح أو المجموعة غير نشطة."})

    existing = (
        GroupMembership.objects.select_for_update()
        .filter(user=user, group=target_group)
        .first()
    )
    if existing is not None:
        if existing.is_active:
            raise ValidationError({"detail": "أنت عضو بالفعل في هذه المجموعة."})
        # Reactivate previous membership cleanly without duplicating rows
        existing.is_active = True
        existing.role = GroupMembership.Role.MEMBER
        existing.left_at = None
        existing.save(update_fields=["is_active", "role", "left_at", "updated_at"])
        membership = existing
    else:
        membership = GroupMembership.objects.create(
            user=user,
            group=target_group,
            role=GroupMembership.Role.MEMBER,
            is_active=True,
        )

    if invitation is not None:
        invitation.uses_count += 1
        if invitation.max_uses is not None and invitation.uses_count >= invitation.max_uses:
            invitation.status = GroupInvitation.Status.EXPIRED
        invitation.save(update_fields=["uses_count", "status", "updated_at"])

    from apps.notifications.services import create_notification

    create_notification(
        recipient=user,
        notification_type="group_invite",
        title=f"مرحبًا بك في مجموعة «{target_group.name}»",
        body="تعاونوا على البر والتقوى؛ يمكنك الآن الاطلاع على الأهداف المشتركة ومتابعة عباداتك اليومية.",
        group=target_group,
    )
    return membership


@transaction.atomic
def manage_group_member(
    *,
    group: Group,
    actor: User,
    target_membership: GroupMembership,
    new_role: str | None = None,
    remove: bool = False,
) -> GroupMembership:
    if not is_group_admin(actor, group):
        raise PermissionDenied("فقط مدير المجموعة يملك صلاحية إدارة الأعضاء.")
    if target_membership.group_id != group.id or not target_membership.is_active:
        raise ValidationError({"detail": "العضوية المحددة غير نشطة في هذه المجموعة."})

    active_admins_count = GroupMembership.objects.filter(
        group=group,
        role=GroupMembership.Role.ADMIN,
        is_active=True,
    ).count()

    if remove:
        if (
            target_membership.role == GroupMembership.Role.ADMIN
            and active_admins_count <= 1
        ):
            raise ValidationError(
                {"detail": "لا يمكن إزالة المدير الوحيد للمجموعة؛ عيّن مديرًا آخر أولًا."}
            )
        target_membership.is_active = False
        target_membership.left_at = timezone.now()
        target_membership.save(update_fields=["is_active", "left_at", "updated_at"])
        return target_membership

    if new_role:
        if new_role not in GroupMembership.Role.values:
            raise ValidationError({"role": "دور العضوية غير صالح."})
        if (
            target_membership.role == GroupMembership.Role.ADMIN
            and new_role != GroupMembership.Role.ADMIN
            and active_admins_count <= 1
        ):
            raise ValidationError(
                {"detail": "لا يمكن خفض صلاحية المدير الوحيد للمجموعة؛ عيّن مديرًا آخر أولًا."}
            )
        target_membership.role = new_role
        target_membership.save(update_fields=["role", "updated_at"])

    return target_membership


@transaction.atomic
def leave_group(*, group: Group, user: User) -> GroupMembership:
    membership = get_active_membership(user, group)
    if membership is None:
        raise ValidationError({"detail": "لست عضوًا نشطًا في هذه المجموعة."})

    if membership.role == GroupMembership.Role.ADMIN:
        other_admins_exist = (
            GroupMembership.objects.filter(
                group=group,
                role=GroupMembership.Role.ADMIN,
                is_active=True,
            )
            .exclude(id=membership.id)
            .exists()
        )
        other_members_exist = (
            GroupMembership.objects.filter(group=group, is_active=True)
            .exclude(id=membership.id)
            .exists()
        )
        if not other_admins_exist and other_members_exist:
            raise ValidationError(
                {"detail": "أنت المدير الوحيد للمجموعة؛ يرجى تعيين مدير آخر قبل المغادرة."}
            )

    membership.is_active = False
    membership.left_at = timezone.now()
    membership.save(update_fields=["is_active", "left_at", "updated_at"])
    return membership


@transaction.atomic
def update_member_group_privacy(
    *,
    group: Group,
    user: User,
    show_in_group_leaderboard: bool,
) -> GroupMembership:
    membership = get_active_membership(user, group)
    if membership is None:
        raise PermissionDenied("لست عضوًا في هذه المجموعة.")
    membership.show_in_group_leaderboard = show_in_group_leaderboard
    membership.save(update_fields=["show_in_group_leaderboard", "updated_at"])
    return membership
