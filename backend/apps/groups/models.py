import secrets
import string

from django.conf import settings
from django.db import models
from django.utils import timezone

from apps.common.models import UUIDTimeStampedModel
from apps.common.timezones import validate_timezone_name

ALPHABET = string.ascii_uppercase + string.digits


def generate_group_invite_code() -> str:
    """Generate a readable 10-char invite code (e.g. RFQ-8K4M2P)."""
    suffix = "".join(secrets.choice(ALPHABET) for _ in range(6))
    return f"RFQ-{suffix}"


def generate_invitation_token() -> str:
    """Generate a unique 20-char token for GroupInvitation links/codes."""
    return secrets.token_urlsafe(15)[:20]


class Group(UUIDTimeStampedModel):
    """
    Private group for righteous companionship (الصحبة الصالحة).

    Each Group defines its own `timezone` which governs day boundaries, group statistics,
    leaderboards, and the 12-hour Daily Review grace period for the group.
    """

    name = models.CharField("اسم المجموعة", max_length=120)
    description = models.TextField("وصف المجموعة", blank=True, default="")
    timezone = models.CharField(
        "المنطقة الزمنية للمجموعة",
        max_length=64,
        default="Africa/Cairo",
        validators=[validate_timezone_name],
        help_text="تحدد بداية ونهاية اليوم ومهلة الـ 12 ساعة للمراجعة اليومية وإحصائيات المجموعة.",
    )
    invite_code = models.CharField(
        "رمز الدعوة السريع",
        max_length=16,
        unique=True,
        db_index=True,
        default=generate_group_invite_code,
    )
    enable_leaderboard = models.BooleanField(
        "تفعيل لوحة الترتيب الاختيارية",
        default=True,
    )
    enable_congregation_bonus = models.BooleanField(
        "نقاط إضافية لصلاة الجماعة",
        default=True,
    )
    is_active = models.BooleanField("نشطة", default=True, db_index=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="created_groups",
        verbose_name="منشئ المجموعة",
    )

    class Meta:
        verbose_name = "مجموعة"
        verbose_name_plural = "المجموعات"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.name} ({self.timezone})"


class GroupMembership(UUIDTimeStampedModel):
    """Many-to-many link between User and Group with role, lifecycle, and privacy controls."""

    class Role(models.TextChoices):
        ADMIN = "admin", "مدير المجموعة"
        MEMBER = "member", "عضو"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="group_memberships",
        verbose_name="المستخدم",
    )
    group = models.ForeignKey(
        Group,
        on_delete=models.CASCADE,
        related_name="memberships",
        verbose_name="المجموعة",
    )
    role = models.CharField(
        "الدور",
        max_length=16,
        choices=Role.choices,
        default=Role.MEMBER,
    )
    show_in_group_leaderboard = models.BooleanField(
        "الظهور في ترتيب هذه المجموعة",
        default=True,
    )
    is_active = models.BooleanField("عضوية نشطة", default=True, db_index=True)
    joined_at = models.DateTimeField("تاريخ الانضمام", auto_now_add=True)
    left_at = models.DateTimeField("تاريخ المغادرة", null=True, blank=True)

    class Meta:
        verbose_name = "عضوية مجموعة"
        verbose_name_plural = "عضويات المجموعات"
        constraints = [
            models.UniqueConstraint(
                fields=["user", "group"],
                name="uq_group_membership_user_group",
            ),
        ]
        ordering = ["joined_at"]

    def __str__(self) -> str:
        return f"{self.user} -> {self.group.name} ({self.role})"


class GroupInvitation(UUIDTimeStampedModel):
    """Manageable invitation token/code for joining a private Group."""

    class Status(models.TextChoices):
        ACTIVE = "active", "نشطة"
        REVOKED = "revoked", "ملغاة"
        EXPIRED = "expired", "منتهية"

    group = models.ForeignKey(
        Group,
        on_delete=models.CASCADE,
        related_name="invitations",
        verbose_name="المجموعة",
    )
    code = models.CharField(
        "رمز الدعوة",
        max_length=32,
        unique=True,
        db_index=True,
        default=generate_invitation_token,
    )
    invited_email = models.EmailField(
        "بريد المدعو (اختياري)",
        blank=True,
        default="",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="created_invitations",
        verbose_name="أنشئت بواسطة",
    )
    max_uses = models.PositiveIntegerField("الحد الأقصى للاستخدام", null=True, blank=True)
    uses_count = models.PositiveIntegerField("عدد مرات الاستخدام", default=0)
    expires_at = models.DateTimeField("تاريخ الانتهاء", null=True, blank=True)
    status = models.CharField(
        "الحالة",
        max_length=16,
        choices=Status.choices,
        default=Status.ACTIVE,
    )

    class Meta:
        verbose_name = "دعوة مجموعة"
        verbose_name_plural = "دعوات المجموعات"
        ordering = ["-created_at"]

    def is_currently_valid(self) -> bool:
        if self.status != self.Status.ACTIVE:
            return False
        if not self.group.is_active:
            return False
        if self.expires_at and timezone.now() >= self.expires_at:
            return False
        if self.max_uses is not None and self.uses_count >= self.max_uses:
            return False
        return True
