from django.contrib import admin

from apps.points.models import Badge, PointTransaction, UserBadge


@admin.register(PointTransaction)
class PointTransactionAdmin(admin.ModelAdmin):
    list_display = [
        "user",
        "event_type",
        "points",
        "activity_date",
        "is_voided",
        "idempotency_key",
        "created_at",
    ]
    list_filter = ["event_type", "is_voided", "activity_date"]
    search_fields = ["user__username", "user__email", "idempotency_key", "description"]


@admin.register(Badge)
class BadgeAdmin(admin.ModelAdmin):
    list_display = ["name", "code", "criteria_type", "criteria_threshold", "xp_reward", "is_active"]
    list_filter = ["criteria_type", "is_active"]


@admin.register(UserBadge)
class UserBadgeAdmin(admin.ModelAdmin):
    list_display = ["user", "badge", "earned_at"]
    search_fields = ["user__username", "badge__name"]
