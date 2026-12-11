from django.contrib import admin

from apps.tracking.models import AdhkarRecord, HabitRecord, PrayerRecord, QuranRecord


@admin.register(PrayerRecord)
class PrayerRecordAdmin(admin.ModelAdmin):
    list_display = ["user", "date", "prayer", "status", "in_congregation", "in_mosque", "updated_at"]
    list_filter = ["status", "prayer", "in_congregation", "date"]
    search_fields = ["user__username", "user__email"]


@admin.register(QuranRecord)
class QuranRecordAdmin(admin.ModelAdmin):
    list_display = ["user", "date", "record_type", "status", "pages_count", "juz_count", "updated_at"]
    list_filter = ["record_type", "status", "date"]
    search_fields = ["user__username", "user__email"]


@admin.register(AdhkarRecord)
class AdhkarRecordAdmin(admin.ModelAdmin):
    list_display = ["user", "date", "category", "status", "repetitions_count", "updated_at"]
    list_filter = ["category", "status", "date"]
    search_fields = ["user__username", "user__email"]


@admin.register(HabitRecord)
class HabitRecordAdmin(admin.ModelAdmin):
    list_display = ["user", "date", "goal_definition", "status", "achieved_value", "updated_at"]
    list_filter = ["status", "date"]
    search_fields = ["user__username", "goal_definition__name"]
