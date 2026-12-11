from django.db import transaction

from apps.accounts.models import User, UserProfile
from apps.accounts.selectors import get_or_create_user_profile


@transaction.atomic
def register_user(
    *,
    email: str,
    username: str,
    full_name: str,
    password: str,
    default_timezone: str = "Africa/Cairo",
    show_on_leaderboard: bool = True,
    daily_quran_target_pages: int = 2,
) -> User:
    """
    Register a new user, initialize their UserProfile, and ensure default NotificationPreferences.
    Explicit service layer instead of hidden model signals (Architecture §9).
    """
    user = User.objects.create_user(
        email=email,
        username=username,
        full_name=full_name.strip(),
        password=password,
    )
    UserProfile.objects.create(
        user=user,
        default_timezone=default_timezone,
        show_on_leaderboard=show_on_leaderboard,
        daily_quran_target_pages=daily_quran_target_pages,
    )
    # Initialize notification preferences via notifications service boundary
    from apps.notifications.services import ensure_notification_preferences

    ensure_notification_preferences(user=user)
    return user


@transaction.atomic
def update_user_account_and_profile(*, user: User, validated_data: dict) -> User:
    """Update editable fields on User and UserProfile atomically."""
    profile = get_or_create_user_profile(user)

    user_fields = ("full_name", "username")
    user_changed = False
    for field in user_fields:
        if field in validated_data:
            setattr(user, field, validated_data[field])
            user_changed = True
    if user_changed:
        user.full_clean()
        user.save()

    profile_data = validated_data.get("profile", {})
    for p_field in (
        "bio",
        "avatar_url",
        "default_timezone",
        "show_on_leaderboard",
        "preferred_language",
        "daily_quran_target_pages",
    ):
        if p_field in profile_data:
            setattr(profile, p_field, profile_data[p_field])
        elif p_field in validated_data:
            setattr(profile, p_field, validated_data[p_field])

    profile.full_clean()
    profile.save()
    return user
