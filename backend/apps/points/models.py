from django.conf import settings
from django.db import models
from django.db.models import Q

from apps.common.models import UUIDTimeStampedModel


class PointEventType(models.TextChoices):
    PRAYER_ON_TIME = "prayer_on_time", "أداء الصلاة في وقتها"
    PRAYER_LATE = "prayer_late", "أداء الصلاة متأخرة"
    PRAYER_CONGREGATION_BONUS = "prayer_congregation_bonus", "مكافأة صلاة الجماعة"
    QURAN_WIRD = "quran_wird", "إتمام الورد القرآني"
    QURAN_MEMORIZATION = "quran_memorization", "حفظ جديد من القرآن"
    QURAN_REVISION = "quran_revision", "مراجعة المحفوظ من القرآن"
    ADHKAR_COMPLETED = "adhkar_completed", "إتمام ورد الأذكار"
    HABIT_COMPLETED = "habit_completed", "إتمام هدف أو عادة إضافية"
    DAILY_REVIEW_COMPLETED = "daily_review_completed", "إتمام المراجعة اليومية"
    BADGE_EARNED = "badge_earned", "الحصول على شارة استمرارية"


XP_VALUES: dict[str, int] = {
    PointEventType.PRAYER_ON_TIME: 20,
    PointEventType.PRAYER_LATE: 10,
    PointEventType.PRAYER_CONGREGATION_BONUS: 10,
    PointEventType.QURAN_WIRD: 15,
    PointEventType.QURAN_MEMORIZATION: 20,
    PointEventType.QURAN_REVISION: 15,
    PointEventType.ADHKAR_COMPLETED: 10,
    PointEventType.HABIT_COMPLETED: 10,
    PointEventType.DAILY_REVIEW_COMPLETED: 15,
}


class PointTransaction(UUIDTimeStampedModel):
    """
    Auditable server-side Points Ledger (Database Design §9, PRD §5.10).

    - Enforces `points > 0` at the database constraint level: penalties / point deductions for
      missed worship are architecturally impossible.
    - Uses `idempotency_key` (`UNIQUE`) to guarantee an activity is never double-counted.
    - Supports `is_voided` if a user corrects an accidental entry back to `not_recorded` within
      the 12-hour grace window.
    """

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="point_transactions",
        verbose_name="المستخدم",
    )
    event_type = models.CharField(
        "نوع الحدث التحفيزي",
        max_length=40,
        choices=PointEventType.choices,
        db_index=True,
    )
    points = models.PositiveIntegerField("النقاط المكتسبة (XP)")
    activity_date = models.DateField("تاريخ النشاط", db_index=True)
    reference_type = models.CharField("نوع المرجع", max_length=50)
    reference_id = models.CharField("معرف المرجع", max_length=64)
    idempotency_key = models.CharField(
        "مفتاح منع التكرار",
        max_length=160,
        unique=True,
        db_index=True,
    )
    description = models.CharField("الوصف", max_length=200)
    is_voided = models.BooleanField("ملغاة لتعديل السجل", default=False, db_index=True)

    class Meta:
        verbose_name = "حركة نقاط"
        verbose_name_plural = "سجل حركات النقاط"
        constraints = [
            models.CheckConstraint(
                condition=Q(points__gt=0),
                name="chk_point_transaction_strictly_positive",
            ),
        ]
        indexes = [
            models.Index(
                fields=["user", "activity_date", "is_voided"],
                name="idx_points_user_date_active",
            ),
        ]
        ordering = ["-activity_date", "-created_at"]

    def __str__(self) -> str:
        state = " (ملغاة)" if self.is_voided else ""
        return f"{self.user.username} +{self.points} XP [{self.get_event_type_display()}]{state}"


class Badge(UUIDTimeStampedModel):
    """Motivational badge definition for consistency and goal milestones (PRD §5.10, DB Design §9)."""

    class CriteriaType(models.TextChoices):
        FIRST_ACTIVITY = "first_activity", "أول تسجيل عبادة"
        PRAYERS_LOGGED_COUNT = "prayers_logged_count", "عدد الصلوات المسجلة"
        CONGREGATION_COUNT = "congregation_count", "عدد الصلوات في جماعة"
        QURAN_TOTAL_PAGES = "quran_total_pages", "إجمالي صفحات القرآن المقروءة"
        ADHKAR_COMPLETED_COUNT = "adhkar_completed_count", "عدد أوراد الأذكار المكتملة"
        DAILY_REVIEWS_COUNT = "daily_reviews_count", "عدد المراجعات اليومية المكتملة"

    code = models.SlugField("الرمز", max_length=64, unique=True)
    name = models.CharField("اسم الشارة", max_length=120)
    description = models.TextField("وصف الشارة")
    icon = models.CharField("الأيقونة", max_length=64, default="sparkles")
    criteria_type = models.CharField(
        "نوع الشرط",
        max_length=40,
        choices=CriteriaType.choices,
    )
    criteria_threshold = models.PositiveIntegerField("القيمة المطلوبة", default=1)
    xp_reward = models.PositiveIntegerField("مكافأة النقاط", default=25)
    is_active = models.BooleanField("نشطة", default=True)

    class Meta:
        verbose_name = "شارة تحفيزية"
        verbose_name_plural = "الشارات التحفيزية"
        ordering = ["criteria_threshold", "name"]

    def __str__(self) -> str:
        return self.name


class UserBadge(UUIDTimeStampedModel):
    """Link recording a Badge earned by a User (Database Design §9)."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="earned_badges",
        verbose_name="المستخدم",
    )
    badge = models.ForeignKey(
        Badge,
        on_delete=models.CASCADE,
        related_name="user_badges",
        verbose_name="الشارة",
    )
    earned_at = models.DateTimeField("تاريخ الحصول عليها", auto_now_add=True)

    class Meta:
        verbose_name = "شارة مستخدم"
        verbose_name_plural = "شارات المستخدمين"
        constraints = [
            models.UniqueConstraint(
                fields=["user", "badge"],
                name="uq_user_badge",
            ),
        ]
        ordering = ["-earned_at"]

    def __str__(self) -> str:
        return f"{self.user.username} -> {self.badge.name}"
