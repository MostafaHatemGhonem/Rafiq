from rest_framework import serializers

from apps.reminders.models import Reminder, ReminderSource


class ReminderSourceSerializer(serializers.ModelSerializer):
    source_type_display = serializers.CharField(source="get_source_type_display", read_only=True)

    class Meta:
        model = ReminderSource
        fields = [
            "id",
            "code",
            "name",
            "source_type",
            "source_type_display",
            "authenticity_note",
        ]


class ReminderSerializer(serializers.ModelSerializer):
    content_type_display = serializers.CharField(source="get_content_type_display", read_only=True)
    topic_display = serializers.CharField(source="get_topic_display", read_only=True)
    source = ReminderSourceSerializer(read_only=True)
    citation = serializers.SerializerMethodField()

    class Meta:
        model = Reminder
        fields = [
            "id",
            "code",
            "content_type",
            "content_type_display",
            "topic",
            "topic_display",
            "arabic_text",
            "citation",
            "surah_name",
            "ayah_number",
            "hadith_reference",
            "hadith_grade",
            "reflection_prompt",
            "source",
        ]

    def get_citation(self, obj: Reminder) -> str:
        if obj.content_type == Reminder.ContentType.AYAH:
            return f"سورة {obj.surah_name} — الآية {obj.ayah_number}"
        return f"{obj.hadith_reference} ({obj.hadith_grade})"
