from django.db.models import Q

from apps.accounts.models import User, UserProfile


def get_or_create_user_profile(user: User) -> UserProfile:
    profile, _ = UserProfile.objects.get_or_create(user=user)
    return profile


def find_user_by_identifier(identifier: str) -> User | None:
    """Locate an active user by email or username (case-insensitive)."""
    cleaned = identifier.strip()
    if not cleaned:
        return None
    return (
        User.objects.select_related("profile")
        .filter(Q(email__iexact=cleaned) | Q(username__iexact=cleaned), is_active=True)
        .first()
    )
