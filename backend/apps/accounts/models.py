from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.contrib.auth.models import PermissionsMixin
from django.db import models

from apps.common.models import UUIDTimeStampedModel
from apps.common.timezones import validate_timezone_name


class UserManager(BaseUserManager):
    """Custom manager for Rafiq User model with email as primary login identifier."""

    def create_user(
        self,
        email: str,
        username: str,
        password: str | None = None,
        **extra_fields,
    ):
        if not email:
            raise ValueError("البريد الإلكتروني مطلوب لإنشاء الحساب.")
        if not username:
            raise ValueError("اسم المستخدم مطلوب لإنشاء الحساب.")

        normalized_email = self.normalize_email(email).lower().strip()
        normalized_username = username.strip()
        user = self.model(
            email=normalized_email,
            username=normalized_username,
            **extra_fields,
        )
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save(using=self._db)
        return user

    def create_superuser(
        self,
        email: str,
        username: str,
        password: str | None = None,
        **extra_fields,
    ):
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("is_active", True)
        extra_fields.setdefault("full_name", username)

        if extra_fields.get("is_staff") is not True:
            raise ValueError("Superuser must have is_staff=True.")
        if extra_fields.get("is_superuser") is not True:
            raise ValueError("Superuser must have is_superuser=True.")

        user = self.create_user(email=email, username=username, password=password, **extra_fields)
        UserProfile.objects.get_or_create(user=user)
        return user


class User(AbstractBaseUser, PermissionsMixin, UUIDTimeStampedModel):
    """Custom User model for Rafiq (per Database Design §5.1)."""

    email = models.EmailField("البريد الإلكتروني", unique=True, db_index=True)
    username = models.CharField("اسم المستخدم", max_length=50, unique=True, db_index=True)
    full_name = models.CharField("الاسم الكامل", max_length=120)
    is_active = models.BooleanField("نشط", default=True)
    is_staff = models.BooleanField("عضو إدارة النظام", default=False)
    date_joined = models.DateTimeField("تاريخ الانضمام", auto_now_add=True)

    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["username", "full_name"]

    class Meta:
        verbose_name = "مستخدم"
        verbose_name_plural = "المستخدمون"
        ordering = ["-date_joined"]

    def __str__(self) -> str:
        return f"{self.full_name} (@{self.username})"


class UserProfile(UUIDTimeStampedModel):
    """
    User profile & personal privacy preferences.

    Note on timezones:
    - Group boundaries & the 12-hour grace period are determined at the Group level (`Group.timezone`).
    - `default_timezone` serves strictly as a fallback when an individual user is not in any group.
    """

    user = models.OneToOneField(
        User,
        on_delete=models.CASCADE,
        related_name="profile",
        verbose_name="المستخدم",
    )
    bio = models.CharField("نبذة شخصية", max_length=280, blank=True, default="")
    avatar_url = models.URLField("رابط الصورة الرمزية", blank=True, default="")
    default_timezone = models.CharField(
        "المنطقة الزمنية الاحتياطية (للمستخدم المنفرد)",
        max_length=64,
        default="Africa/Cairo",
        validators=[validate_timezone_name],
    )
    show_on_leaderboard = models.BooleanField(
        "إظهار مشاركتي في لوحة الترتيب",
        default=True,
        help_text="يمكن للمستخدم إخفاء اسمه ومشاركته من لوحة الترتيب في أي وقت.",
    )
    preferred_language = models.CharField("اللغة المفضلة", max_length=10, default="ar")
    daily_quran_target_pages = models.PositiveSmallIntegerField(
        "الورد القرآني اليومي المستهدف (بالصفحات)",
        default=2,
    )

    class Meta:
        verbose_name = "ملف المستخدم"
        verbose_name_plural = "ملفات المستخدمين"

    def __str__(self) -> str:
        return f"ملف {self.user.username}"
