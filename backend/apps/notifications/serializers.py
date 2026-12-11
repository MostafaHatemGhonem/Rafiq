from rest_framework import serializers

from apps.notifications.models import Notification, NotificationPreference


class NotificationPreferenceSerializer(serializers.ModelSerializer):
    class Meta:
        model = NotificationPreference
        fields = [
            "enable_all",
            "daily_review_reminder",
            "daily_review_reminder_time",
            "grace_period_warning",
            "goal_reminders",
            "group_updates",
            "motivational_reminders",
            "updated_at",
        ]
        read_only_fields = ["updated_at"]


class NotificationSerializer(serializers.ModelSerializer):
    notification_type_display = serializers.CharField(
        source="get_notification_type_display",
        read_only=True,
    )

    class Meta:
        model = Notification
        fields = [
            "id",
            "notification_type",
            "notification_type_display",
            "title",
            "body",
            "group",
            "action_url",
            "is_read",
            "read_at",
            "created_at",
        ]
        read_only_fields = fields
