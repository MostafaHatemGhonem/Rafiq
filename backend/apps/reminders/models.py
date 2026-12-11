from django.core.exceptions import ValidationError
from django.db import models

from apps.common.models import UUIDTimeStampedModel


class ReminderSource(UUIDTimeStampedModel):
    """
    Verified Islamic reference source (PRD §5.9, Database Design §4).
    Ensures no Ayah or Hadith is published without attribution to an authentic source.
    """

    class SourceType(models.TextChoices):
        QURAN = "quran", "القرآن الكريم"
        HADITH_COLLECTION = "hadith_collection", "كتب السنة النبوية المعتمدة"

    code = models.SlugField("الرمز المرجعي", max_length=64, unique=True)
    name = models.CharField("اسم المصدر", max_length=150)
    source_type = models.CharField(
        "نوع المصدر",
        max_length=32,
        choices=SourceType.choices,
    )
    authenticity_note = models.CharField("ملاحظة التوثيق", max_length=220, blank=True, default="")
    is_verified = models.BooleanField("موثق ومعتمد", default=True, db_index=True)

    class Meta:
        verbose_name = "مصدر تذكير"
        verbose_name_plural = "مصادر التذكيرات"
        ordering = ["name"]

    def __str__(self) -> str:
        return self.name


class Reminder(UUIDTimeStampedModel):
    """
    Short verified faith reminder encouraging mindfulness of the Hereafter and consistency (PRD §5.9).
    Strictly validates attribution fields (Surah + Ayah number for Quran, Reference + Grade for Hadith).
    """

    class ContentType(models.TextChoices):
        AYAH = "ayah", "آية قرآنية"
        HADITH = "hadith", "حديث نبوي شريف"

    class Topic(models.TextChoices):
        PRAYER = "prayer", "المحافظة على الصلاة"
        TIME = "time", "اغتنام الوقت"
        DHIKR = "dhikr", "الذكر"
        REPENTANCE = "repentance", "التوبة والاستغفار"
        HEREAFTER = "hereafter", "الاستعداد للآخرة"
        COMPANIONSHIP = "companionship", "الصحبة الصالحة والتعاون على البر"

    code = models.SlugField("رمز التذكير", max_length=64, unique=True)
    content_type = models.CharField(
        "نوع المحتوى",
        max_length=16,
        choices=ContentType.choices,
        db_index=True,
    )
    topic = models.CharField(
        "الموضوع",
        max_length=24,
        choices=Topic.choices,
        db_index=True,
    )
    arabic_text = models.TextField("النص الشرعي الموثق")
    source = models.ForeignKey(
        ReminderSource,
        on_delete=models.PROTECT,
        related_name="reminders",
        verbose_name="المصدر الموثق",
    )
    surah_name = models.CharField("اسم السورة", max_length=64, blank=True, default="")
    ayah_number = models.CharField("رقم الآية", max_length=32, blank=True, default="")
    hadith_reference = models.CharField("مرجع الحديث ورقمه", max_length=160, blank=True, default="")
    hadith_grade = models.CharField("درجة الحديث", max_length=80, blank=True, default="")
    reflection_prompt = models.TextField("رسالة عملية قصيرة", blank=True, default="")
    is_verified = models.BooleanField("تم التحقق من المصدر", default=True, db_index=True)
    is_active = models.BooleanField("نشط", default=True, db_index=True)
    display_order = models.PositiveIntegerField("ترتيب العرض", default=0)

    class Meta:
        verbose_name = "تذكير إيماني"
        verbose_name_plural = "التذكيرات الإيمانية"
        ordering = ["display_order", "created_at"]

    def clean(self) -> None:
        if self.content_type == self.ContentType.AYAH:
            if not self.surah_name.strip() or not self.ayah_number.strip():
                raise ValidationError("يجب تحديد اسم السورة ورقم الآية لكل آية قرآنية.")
        elif self.content_type == self.ContentType.HADITH:
            if not self.hadith_reference.strip() or not self.hadith_grade.strip():
                raise ValidationError("يجب تحديد مصدر الحديث وبيان درجته لكل حديث نبوي.")

    def __str__(self) -> str:
        if self.content_type == self.ContentType.AYAH:
            return f"سورة {self.surah_name} ({self.ayah_number})"
        return f"حديث: {self.hadith_reference}"
