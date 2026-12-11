from django.contrib import admin

from apps.reminders.models import Reminder, ReminderSource


@admin.register(ReminderSource)
class ReminderSourceAdmin(admin.ModelAdmin):
    list_display = ["name", "code", "source_type", "is_verified"]
    list_filter = ["source_type", "is_verified"]


@admin.register(Reminder)
class ReminderAdmin(admin.ModelAdmin):
    list_display = ["code", "content_type", "topic", "source", "is_verified", "is_active", "display_order"]
    list_filter = ["content_type", "topic", "is_verified", "is_active"]
    search_fields = ["arabic_text", "surah_name", "hadith_reference"]
