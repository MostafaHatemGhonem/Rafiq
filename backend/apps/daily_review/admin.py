from django.contrib import admin

from apps.daily_review.models import DailyReview


@admin.register(DailyReview)
class DailyReviewAdmin(admin.ModelAdmin):
    list_display = [
        "user",
        "review_date",
        "timezone_used",
        "status",
        "completed_count",
        "unrecorded_count",
        "not_performed_count",
        "reviewed_at",
    ]
    list_filter = ["status", "timezone_used", "review_date"]
    search_fields = ["user__username", "user__email"]
