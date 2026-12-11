from rest_framework import serializers

from apps.daily_review.models import DailyReview


class CompleteDailyReviewInputSerializer(serializers.Serializer):
    review_date = serializers.DateField()
    group_id = serializers.UUIDField(required=False, allow_null=True)
    reflection_note = serializers.CharField(
        max_length=1500,
        required=False,
        allow_blank=True,
        default="",
    )


class DailyReviewHistorySerializer(serializers.ModelSerializer):
    status_display = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = DailyReview
        fields = [
            "id",
            "review_date",
            "timezone_used",
            "status",
            "status_display",
            "reflection_note",
            "completed_count",
            "partial_count",
            "not_performed_count",
            "unrecorded_count",
            "reviewed_at",
            "updated_at",
        ]
        read_only_fields = fields
