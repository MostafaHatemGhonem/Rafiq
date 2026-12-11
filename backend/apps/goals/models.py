from django.conf import settings
from django.db import models
from django.db.models import Q

from apps.common.models import UUIDTimeStampedModel


class GoalDefinition(UUIDTimeStampedModel):
    """
    Reusable goal definition template (Database Design §6).
    Separates what a goal is from its binding to a Group (`GroupGoal`) or User (`PersonalGoal`).
    """

    class Category(models.TextChoices):
        PRAYER = "prayer", "الصلاة"
        QURAN = "quran", "القرآن الكريم"
        ADHKAR = "adhkar", "الأذكار"
        HABIT = "habit", "عادات وطاعات إضافية"

    class TrackingType(models.TextChoices):
        PRAYER = "prayer", "مرتبط بسجل الصلاة"
        QURAN = "quran", "مرتبط بسجل القرآن"
        ADHKAR = "adhkar", "مرتبط بسجل الأذكار"
        CUSTOM = "custom", "سجل عادة/هدف مخصص"

    code = models.SlugField(
        "الرمز المرجعي",
        max_length=64,
        unique=True,
        null=True,
        blank=True,
    )
    name = models.CharField("اسم الهدف", max_length=140)
    category = models.CharField(
        "التصنيف",
        max_length=24,
        choices=Category.choices,
        default=Category.HABIT,
    )
    tracking_type = models.CharField(
        "نوع المتابعة",
        max_length=24,
        choices=TrackingType.choices,
        default=TrackingType.CUSTOM,
    )
    tracking_key = models.CharField(
        "مفتاح الربط بسجلات المتابعة",
        max_length=64,
        blank=True,
        default="",
        help_text="مثال: all_five, fajr, reading, memorization, morning, evening أو فارغ للأهداف المخصصة.",
    )
    default_unit = models.CharField("وحدة القياس", max_length=32, default="مرة")
    default_target_value = models.PositiveIntegerField("القيمة الافتراضية المستهدفة", default=1)
    description = models.TextField("الوصف", blank=True, default="")
    is_system = models.BooleanField("تعريف أساسي من النظام", default=False, db_index=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="created_goal_definitions",
        verbose_name="أنشئ بواسطة",
    )

    class Meta:
        verbose_name = "تعريف هدف"
        verbose_name_plural = "تعريفات الأهداف"
        ordering = ["-is_system", "category", "name"]

    def __str__(self) -> str:
        return f"{self.name} ({self.get_category_display()})"


class GoalFrequency(models.TextChoices):
    DAILY = "daily", "يومي"
    WEEKLY = "weekly", "أسبوعي"


class GroupGoal(UUIDTimeStampedModel):
    """
    Shared mandatory tracking goal within a private Group (PRD §5.3.أ).
    Managed exclusively by Group Admins; tracked independently per member via `tracking` records.
    """

    group = models.ForeignKey(
        "groups.Group",
        on_delete=models.CASCADE,
        related_name="group_goals",
        verbose_name="المجموعة",
    )
    goal_definition = models.ForeignKey(
        GoalDefinition,
        on_delete=models.PROTECT,
        related_name="group_goals",
        verbose_name="تعريف الهدف",
    )
    custom_title = models.CharField("عنوان مخصص للمجموعة", max_length=140, blank=True, default="")
    target_value = models.PositiveIntegerField("القيمة المستهدفة", default=1)
    frequency = models.CharField(
        "الدورية",
        max_length=16,
        choices=GoalFrequency.choices,
        default=GoalFrequency.DAILY,
    )
    is_mandatory = models.BooleanField(
        "هدف متابعة مشترك إلزامي",
        default=True,
        help_text="إلزامي كهدف متابعة مشترك داخل المجموعة، وليس فرضًا قسريًا.",
    )
    is_active = models.BooleanField("نشط", default=True, db_index=True)
    effective_from = models.DateField("يسري اعتبارًا من")
    deactivated_at = models.DateTimeField("تاريخ الإيقاف", null=True, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="created_group_goals",
        verbose_name="أضيف بواسطة",
    )

    class Meta:
        verbose_name = "هدف مجموعة مشترك"
        verbose_name_plural = "أهداف المجموعات المشتركة"
        constraints = [
            models.UniqueConstraint(
                fields=["group", "goal_definition"],
                condition=Q(is_active=True),
                name="uq_active_group_goal_definition",
            ),
        ]
        ordering = ["created_at"]

    @property
    def display_title(self) -> str:
        return self.custom_title or self.goal_definition.name

    def __str__(self) -> str:
        return f"{self.group.name}: {self.display_title}"


class PersonalGoal(UUIDTimeStampedModel):
    """
    Optional private personal goal managed solely by the user (PRD §5.3.ب).
    Strictly private — never exposed to group peers or admins.
    """

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="personal_goals",
        verbose_name="المستخدم",
    )
    goal_definition = models.ForeignKey(
        GoalDefinition,
        on_delete=models.PROTECT,
        related_name="personal_goals",
        verbose_name="تعريف الهدف",
    )
    custom_title = models.CharField("عنوان مخصص", max_length=140, blank=True, default="")
    target_value = models.PositiveIntegerField("القيمة المستهدفة", default=1)
    frequency = models.CharField(
        "الدورية",
        max_length=16,
        choices=GoalFrequency.choices,
        default=GoalFrequency.DAILY,
    )
    is_active = models.BooleanField("نشط", default=True, db_index=True)
    effective_from = models.DateField("يسري اعتبارًا من")
    deactivated_at = models.DateTimeField("تاريخ الإيقاف", null=True, blank=True)

    class Meta:
        verbose_name = "هدف شخصي"
        verbose_name_plural = "الأهداف الشخصية"
        constraints = [
            models.UniqueConstraint(
                fields=["user", "goal_definition"],
                condition=Q(is_active=True),
                name="uq_active_personal_goal_definition",
            ),
        ]
        ordering = ["created_at"]

    @property
    def display_title(self) -> str:
        return self.custom_title or self.goal_definition.name

    def __str__(self) -> str:
        return f"{self.user.username}: {self.display_title}"
