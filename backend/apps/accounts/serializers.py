from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers
from rest_framework_simplejwt.tokens import RefreshToken

from apps.accounts.models import User, UserProfile
from apps.accounts.selectors import find_user_by_identifier, get_or_create_user_profile
from apps.common.timezones import validate_timezone_name


def issue_jwt_pair_for_user(user: User) -> dict[str, str]:
    refresh = RefreshToken.for_user(user)
    return {
        "access": str(refresh.access_token),
        "refresh": str(refresh),
    }


class UserProfileSerializer(serializers.ModelSerializer):
    default_timezone = serializers.CharField(
        required=False,
        validators=[validate_timezone_name],
    )

    class Meta:
        model = UserProfile
        fields = [
            "bio",
            "avatar_url",
            "default_timezone",
            "show_on_leaderboard",
            "preferred_language",
            "daily_quran_target_pages",
            "updated_at",
        ]
        read_only_fields = ["updated_at"]


class UserPublicSummarySerializer(serializers.ModelSerializer):
    """Minimal safe representation of a group peer (never exposes private details or email)."""

    avatar_url = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ["id", "username", "full_name", "avatar_url"]

    def get_avatar_url(self, obj: User) -> str:
        profile = getattr(obj, "profile", None)
        return profile.avatar_url if profile else ""


class UserMeSerializer(serializers.ModelSerializer):
    profile = UserProfileSerializer(required=False)

    class Meta:
        model = User
        fields = [
            "id",
            "email",
            "username",
            "full_name",
            "date_joined",
            "profile",
        ]
        read_only_fields = ["id", "email", "date_joined"]

    def to_representation(self, instance: User):
        get_or_create_user_profile(instance)
        return super().to_representation(instance)


class RegisterSerializer(serializers.Serializer):
    email = serializers.EmailField()
    username = serializers.SlugField(max_length=50)
    full_name = serializers.CharField(max_length=120)
    password = serializers.CharField(write_only=True, min_length=8)
    default_timezone = serializers.CharField(
        required=False,
        default="Africa/Cairo",
        validators=[validate_timezone_name],
    )
    show_on_leaderboard = serializers.BooleanField(required=False, default=True)
    daily_quran_target_pages = serializers.IntegerField(
        required=False,
        default=2,
        min_value=1,
        max_value=604,
    )

    def validate_email(self, value: str) -> str:
        normalized = value.lower().strip()
        if User.objects.filter(email__iexact=normalized).exists():
            raise serializers.ValidationError("هذا البريد الإلكتروني مسجل بالفعل.")
        return normalized

    def validate_username(self, value: str) -> str:
        normalized = value.strip()
        if User.objects.filter(username__iexact=normalized).exists():
            raise serializers.ValidationError("اسم المستخدم مستخدم بالفعل.")
        return normalized

    def validate_password(self, value: str) -> str:
        validate_password(value)
        return value


class LoginSerializer(serializers.Serializer):
    identifier = serializers.CharField(
        help_text="البريد الإلكتروني أو اسم المستخدم",
    )
    password = serializers.CharField(write_only=True)

    def validate(self, attrs: dict) -> dict:
        user = find_user_by_identifier(attrs["identifier"])
        if user is None or not user.check_password(attrs["password"]):
            raise serializers.ValidationError(
                {"detail": "بيانات تسجيل الدخول غير صحيحة. تحقق من البريد/اسم المستخدم وكلمة المرور."}
            )
        attrs["user"] = user
        return attrs


class LogoutSerializer(serializers.Serializer):
    refresh = serializers.CharField()


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True, min_length=8)

    def validate_current_password(self, value: str) -> str:
        user: User = self.context["request"].user
        if not user.check_password(value):
            raise serializers.ValidationError("كلمة المرور الحالية غير صحيحة.")
        return value

    def validate_new_password(self, value: str) -> str:
        user: User = self.context["request"].user
        validate_password(value, user=user)
        return value
