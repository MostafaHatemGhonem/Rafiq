from datetime import time

from django.conf import settings
from django.db import models

from apps.common.models import UUIDTimeStampedModel


class NotificationType(models.TextChoices):
    DAILY_REVIEW = "daily_review", "المراجعة اليومية"
    GRACE_PERIOD = "grace_period", "تنبيه مهلة التسجيل"
    GOAL_REMINDER = "goal_reminder", "تذكير بالأهداف والورد"
    GROUP_INVITE = "group_invite", "تحديثات المجموعات والدعوات"
    GROUP_GOAL = "group_goal", "هدف مشترك جديد"
    BADGE_EARNED = "badge_earned", "شارة استمرارية جديدة"
    ISLAMIC_REMINDER = "islamic_reminder", "تذكير إيماني"


class NotificationPreference(UUIDTimeStampedModel):
    """User-customizable notification settings (PRD §5.12, DB Design §4)."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="notification_preferences",
        verbose_name="المستخدم",
    )
    enable_all = models.BooleanField("تفعيل جميع الإشعارات", default=True)
    daily_review_reminder = models.BooleanField("تنبيه المراجعة اليومية", default=True)
    daily_review_reminder_time = models.TimeField(
        "موعد تنبيه المراجعة اليومية",
        default=time(21, 30),
    )
    grace_period_warning = models.BooleanField(
        "تنبيه قبل انتهاء مهلة الـ 12 ساعة",
        default=True,
    )
    goal_reminders = models.BooleanField("تذكيرات الأهداف والورد والأذكار", default=True)
    group_updates = models.BooleanField("تحديثات المجموعات والدعوات", default=True)
    motivational_reminders = models.BooleanField("التذكيرات الإيمانية والشارات", default=True)

    class Meta:
        verbose_name = "تفضيلات الإشعارات"
        verbose_name_plural = "تفضيلات الإشعارات"

    def allows_type(self, notification_type: str) -> bool:
        if not self.enable_all:
            return False
        mapping = {
            NotificationType.DAILY_REVIEW: self.daily_review_reminder,
            NotificationType.GRACE_PERIOD: self.grace_period_warning,
            NotificationType.GOAL_REMINDER: self.goal_reminders,
            NotificationType.GROUP_INVITE: self.group_updates,
            NotificationType.GROUP_GOAL: self.group_updates,
            NotificationType.BADGE_EARNED: self.motivational_reminders,
            NotificationType.ISLAMIC_REMINDER: self.motivational_reminders,
        }
        return mapping.get(notification_type, True)

    def __str__(self) -> str:
        return f"تفضيلات إشعارات {self.user.username}"


class Notification(UUIDTimeStampedModel):
    """In-app notification record delivered to a user."""

    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="notifications",
        verbose_name="المستلم",
    )
    notification_type = models.CharField(
        "نوع الإشعار",
        max_length=32,
        choices=NotificationType.choices,
        db_index=True,
    )
    title = models.CharField("العنوان", max_length=160)
    body = models.TextField("محتوى الإشعار")
    group = models.ForeignKey(
        "groups.Group",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="notifications",
        verbose_name="المجموعة المرتبطة",
    )
    action_url = models.CharField("رابط الإجراء", max_length=255, blank=True, default="")
    dedup_key = models.CharField(
        "مفتاح منع التكرار (اختياري)",
        max_length=160,
        blank=True,
        default="",
        db_index=True,
    )
    is_read = models.BooleanField("مقروء", default=False, db_index=True)
    read_at = models.DateTimeField("وقت القراءة", null=True, blank=True)

    class Meta:
        verbose_name = "إشعار"
        verbose_name_plural = "الإشعارات"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.recipient.username}: {self.title}"
