from django.conf import settings
from django.db import models

from apps.common.models import UUIDTimeStampedModel


class DailyReview(UUIDTimeStampedModel):
    """
    User's private end-of-day review state (PRD §5.7, §5.8; Architecture §8; DB Design §8).

    Does NOT duplicate ownership of worship records (which belong to `tracking`);
    stores the review workflow status, private reflection note, and summary snapshot counts.
    Strictly private to `user`.
    """

    class Status(models.TextChoices):
        PENDING = "pending", "قيد المراجعة"
        REVIEWED = "reviewed", "تمت المراجعة"
        LOCKED = "locked", "مغلقة (للقراءة فقط)"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="daily_reviews",
        verbose_name="المستخدم",
    )
    group = models.ForeignKey(
        "groups.Group",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="context_daily_reviews",
        verbose_name="سياق المجموعة (المنطقة الزمنية)",
    )
    review_date = models.DateField("تاريخ المراجعة", db_index=True)
    timezone_used = models.CharField("المنطقة الزمنية المعتمدة", max_length=64, default="Africa/Cairo")
    status = models.CharField(
        "حالة المراجعة",
        max_length=16,
        choices=Status.choices,
        default=Status.PENDING,
    )
    reflection_note = models.TextField(
        "خاطرة / محاسبة شخصية خاصة",
        blank=True,
        default="",
        help_text="ملاحظة خاصة بالمستخدم وحده لا تظهر لأي عضو في المجموعة.",
    )
    completed_count = models.PositiveSmallIntegerField("عدد المكتمل", default=0)
    partial_count = models.PositiveSmallIntegerField("عدد المنجز جزئيًا", default=0)
    not_performed_count = models.PositiveSmallIntegerField("عدد المصرح بعدم أدائه", default=0)
    unrecorded_count = models.PositiveSmallIntegerField("عدد غير المسجل", default=0)
    reviewed_at = models.DateTimeField("وقت إتمام المراجعة", null=True, blank=True)

    class Meta:
        verbose_name = "مراجعة يومية"
        verbose_name_plural = "المراجعات اليومية"
        constraints = [
            models.UniqueConstraint(
                fields=["user", "review_date"],
                name="uq_daily_review_user_date",
            ),
        ]
        ordering = ["-review_date"]

    def __str__(self) -> str:
        return f"مراجعة {self.user.username} ليوم {self.review_date}"
