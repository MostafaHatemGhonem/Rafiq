from decimal import Decimal

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models

from apps.common.models import UUIDTimeStampedModel


class PrayerName(models.TextChoices):
    FAJR = "fajr", "الفجر"
    DHUHR = "dhuhr", "الظهر"
    ASR = "asr", "العصر"
    MAGHRIB = "maghrib", "المغرب"
    ISHA = "isha", "العشاء"


class PrayerStatus(models.TextChoices):
    ON_TIME = "on_time", "أُديت في الوقت"
    LATE = "late", "أُديت متأخرة"
    MISSED = "missed", "لم أؤدِّها"
    NOT_RECORDED = "not_recorded", "لم يتم التسجيل"


class PrayerRecord(UUIDTimeStampedModel):
    """
    Personal record of one of the 5 daily prayers on a specific date (PRD §5.4, DB Design §7).

    Data ownership: Strictly owned by `user` (no `group_id` duplication).
    Absence of a record or `status == 'not_recorded'` is NEVER treated as `'missed'`.
    """

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="prayer_records",
        verbose_name="المستخدم",
    )
    date = models.DateField("التاريخ", db_index=True)
    prayer = models.CharField("الصلاة", max_length=16, choices=PrayerName.choices)
    status = models.CharField(
        "الحالة",
        max_length=16,
        choices=PrayerStatus.choices,
        default=PrayerStatus.NOT_RECORDED,
    )
    # Optional self-reported congregation details (no photo/evidence ever requested — PRD §5.4 & §7)
    in_congregation = models.BooleanField("في جماعة", default=False)
    in_mosque = models.BooleanField("في المسجد", default=False)
    first_row = models.BooleanField("في الصف الأول", default=False)
    notes = models.CharField("ملاحظات خاصة", max_length=255, blank=True, default="")

    class Meta:
        verbose_name = "سجل صلاة"
        verbose_name_plural = "سجلات الصلوات"
        constraints = [
            models.UniqueConstraint(
                fields=["user", "date", "prayer"],
                name="uq_prayer_record_user_date_prayer",
            ),
        ]
        indexes = [
            models.Index(fields=["user", "date"], name="idx_prayer_user_date"),
        ]
        ordering = ["-date", "created_at"]

    def clean(self) -> None:
        if self.status in (PrayerStatus.MISSED, PrayerStatus.NOT_RECORDED):
            self.in_congregation = False
            self.in_mosque = False
            self.first_row = False

    def __str__(self) -> str:
        return f"{self.user.username} | {self.date} | {self.get_prayer_display()}: {self.get_status_display()}"


class QuranRecord(UUIDTimeStampedModel):
    """Personal record of daily Quran wird, memorization, or revision (PRD §5.5, DB Design §7)."""

    class RecordType(models.TextChoices):
        READING = "reading", "الورد اليومي / تلاوة"
        MEMORIZATION = "memorization", "حفظ جديد"
        REVISION = "revision", "مراجعة محفوظ"

    class Status(models.TextChoices):
        COMPLETED = "completed", "مكتمل"
        PARTIAL = "partial", "إنجاز جزئي"
        NOT_PERFORMED = "not_performed", "لم أؤدِّه"
        NOT_RECORDED = "not_recorded", "لم يتم التسجيل"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="quran_records",
        verbose_name="المستخدم",
    )
    date = models.DateField("التاريخ", db_index=True)
    record_type = models.CharField(
        "نوع الورد",
        max_length=16,
        choices=RecordType.choices,
        default=RecordType.READING,
    )
    status = models.CharField(
        "الحالة",
        max_length=16,
        choices=Status.choices,
        default=Status.COMPLETED,
    )
    pages_count = models.DecimalField(
        "عدد الصفحات",
        max_digits=5,
        decimal_places=2,
        default=Decimal("0.00"),
    )
    juz_count = models.DecimalField(
        "عدد الأجزاء",
        max_digits=4,
        decimal_places=2,
        default=Decimal("0.00"),
    )
    from_surah = models.CharField("من سورة", max_length=64, blank=True, default="")
    from_ayah = models.PositiveSmallIntegerField("من آية", null=True, blank=True)
    to_surah = models.CharField("إلى سورة", max_length=64, blank=True, default="")
    to_ayah = models.PositiveSmallIntegerField("إلى آية", null=True, blank=True)
    notes = models.CharField("ملاحظات خاصة", max_length=255, blank=True, default="")

    class Meta:
        verbose_name = "سجل قرآن"
        verbose_name_plural = "سجلات القرآن"
        constraints = [
            models.UniqueConstraint(
                fields=["user", "date", "record_type"],
                name="uq_quran_record_user_date_type",
            ),
        ]
        indexes = [
            models.Index(fields=["user", "date"], name="idx_quran_user_date"),
        ]
        ordering = ["-date", "record_type"]

    def clean(self) -> None:
        if self.pages_count < 0 or self.juz_count < 0:
            raise ValidationError("لا يمكن أن تكون كمية القراءة سالبة.")
        if self.status in (self.Status.NOT_PERFORMED, self.Status.NOT_RECORDED):
            self.pages_count = Decimal("0.00")
            self.juz_count = Decimal("0.00")

    def __str__(self) -> str:
        return f"{self.user.username} | {self.date} | {self.get_record_type_display()}: {self.pages_count} صفحة"


class AdhkarCategory(models.TextChoices):
    MORNING = "morning", "أذكار الصباح"
    EVENING = "evening", "أذكار المساء"
    AFTER_PRAYER = "after_prayer", "أذكار ما بعد الصلاة"
    SLEEP = "sleep", "أذكار النوم"
    GENERAL = "general", "ذكر مطلق"


class AdhkarRecord(UUIDTimeStampedModel):
    """Personal record of daily Adhkar categories (PRD §5.5, DB Design §7)."""

    class Status(models.TextChoices):
        COMPLETED = "completed", "مكتمل"
        NOT_PERFORMED = "not_performed", "لم أؤدِّه"
        NOT_RECORDED = "not_recorded", "لم يتم التسجيل"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="adhkar_records",
        verbose_name="المستخدم",
    )
    date = models.DateField("التاريخ", db_index=True)
    category = models.CharField(
        "نوع الأذكار",
        max_length=24,
        choices=AdhkarCategory.choices,
    )
    status = models.CharField(
        "الحالة",
        max_length=16,
        choices=Status.choices,
        default=Status.COMPLETED,
    )
    repetitions_count = models.PositiveIntegerField("عدد المرات (اختياري)", null=True, blank=True)
    notes = models.CharField("ملاحظات خاصة", max_length=255, blank=True, default="")

    class Meta:
        verbose_name = "سجل أذكار"
        verbose_name_plural = "سجلات الأذكار"
        constraints = [
            models.UniqueConstraint(
                fields=["user", "date", "category"],
                name="uq_adhkar_record_user_date_category",
            ),
        ]
        indexes = [
            models.Index(fields=["user", "date"], name="idx_adhkar_user_date"),
        ]
        ordering = ["-date", "category"]

    def __str__(self) -> str:
        return f"{self.user.username} | {self.date} | {self.get_category_display()}: {self.get_status_display()}"


class HabitRecord(UUIDTimeStampedModel):
    """
    Personal record for additional/customizable worship habits & goals (PRD §5.6),
    such as Witr, Qiyam al-Layl, Voluntary Fasting, Sadaqah, Silat al-Rahim, and Islamic Knowledge.
    Owned by `user` + `goal_definition` + `date` without duplicating per group.
    """

    class Status(models.TextChoices):
        COMPLETED = "completed", "مكتمل"
        PARTIAL = "partial", "إنجاز جزئي"
        NOT_PERFORMED = "not_performed", "لم أؤدِّه"
        NOT_RECORDED = "not_recorded", "لم يتم التسجيل"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="habit_records",
        verbose_name="المستخدم",
    )
    goal_definition = models.ForeignKey(
        "goals.GoalDefinition",
        on_delete=models.PROTECT,
        related_name="habit_records",
        verbose_name="تعريف الهدف/العادة",
    )
    date = models.DateField("التاريخ", db_index=True)
    status = models.CharField(
        "الحالة",
        max_length=16,
        choices=Status.choices,
        default=Status.COMPLETED,
    )
    achieved_value = models.PositiveIntegerField("القيمة المنجزة", default=1)
    notes = models.CharField("ملاحظات خاصة", max_length=255, blank=True, default="")

    class Meta:
        verbose_name = "سجل عادة/هدف إضافي"
        verbose_name_plural = "سجلات العادات والأهداف الإضافية"
        constraints = [
            models.UniqueConstraint(
                fields=["user", "goal_definition", "date"],
                name="uq_habit_record_user_goaldef_date",
            ),
        ]
        indexes = [
            models.Index(fields=["user", "date"], name="idx_habit_user_date"),
        ]
        ordering = ["-date", "created_at"]

    def clean(self) -> None:
        if self.status in (self.Status.NOT_PERFORMED, self.Status.NOT_RECORDED):
            self.achieved_value = 0

    def __str__(self) -> str:
        return f"{self.user.username} | {self.date} | {self.goal_definition.name}: {self.get_status_display()}"
