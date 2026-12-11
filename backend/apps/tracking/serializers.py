from decimal import Decimal

from rest_framework import serializers

from apps.tracking.models import (
    AdhkarCategory,
    AdhkarRecord,
    HabitRecord,
    PrayerName,
    PrayerRecord,
    PrayerStatus,
    QuranRecord,
)


class PrayerUpsertSerializer(serializers.Serializer):
    date = serializers.DateField()
    group_id = serializers.UUIDField(required=False, allow_null=True)
    prayer = serializers.ChoiceField(choices=PrayerName.choices)
    status = serializers.ChoiceField(choices=PrayerStatus.choices)
    in_congregation = serializers.BooleanField(required=False, default=False)
    in_mosque = serializers.BooleanField(required=False, default=False)
    first_row = serializers.BooleanField(required=False, default=False)
    notes = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")


class PrayerBatchItemSerializer(serializers.Serializer):
    prayer = serializers.ChoiceField(choices=PrayerName.choices)
    status = serializers.ChoiceField(choices=PrayerStatus.choices)
    in_congregation = serializers.BooleanField(required=False, default=False)
    in_mosque = serializers.BooleanField(required=False, default=False)
    first_row = serializers.BooleanField(required=False, default=False)
    notes = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")


class PrayerBatchUpsertSerializer(serializers.Serializer):
    date = serializers.DateField()
    group_id = serializers.UUIDField(required=False, allow_null=True)
    items = PrayerBatchItemSerializer(many=True, allow_empty=False)


class PrayerRecordSerializer(serializers.ModelSerializer):
    prayer_display = serializers.CharField(source="get_prayer_display", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = PrayerRecord
        fields = [
            "id",
            "date",
            "prayer",
            "prayer_display",
            "status",
            "status_display",
            "in_congregation",
            "in_mosque",
            "first_row",
            "notes",
            "updated_at",
        ]


class QuranUpsertSerializer(serializers.Serializer):
    date = serializers.DateField()
    group_id = serializers.UUIDField(required=False, allow_null=True)
    record_type = serializers.ChoiceField(
        choices=QuranRecord.RecordType.choices,
        required=False,
        default=QuranRecord.RecordType.READING,
    )
    status = serializers.ChoiceField(
        choices=QuranRecord.Status.choices,
        required=False,
        default=QuranRecord.Status.COMPLETED,
    )
    pages_count = serializers.DecimalField(
        max_digits=5,
        decimal_places=2,
        required=False,
        default=Decimal("0.00"),
        min_value=Decimal("0.00"),
        max_value=Decimal("604.00"),
    )
    juz_count = serializers.DecimalField(
        max_digits=4,
        decimal_places=2,
        required=False,
        default=Decimal("0.00"),
        min_value=Decimal("0.00"),
        max_value=Decimal("30.00"),
    )
    from_surah = serializers.CharField(max_length=64, required=False, allow_blank=True, default="")
    from_ayah = serializers.IntegerField(required=False, allow_null=True, min_value=1, max_value=286)
    to_surah = serializers.CharField(max_length=64, required=False, allow_blank=True, default="")
    to_ayah = serializers.IntegerField(required=False, allow_null=True, min_value=1, max_value=286)
    notes = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")


class QuranRecordSerializer(serializers.ModelSerializer):
    record_type_display = serializers.CharField(source="get_record_type_display", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = QuranRecord
        fields = [
            "id",
            "date",
            "record_type",
            "record_type_display",
            "status",
            "status_display",
            "pages_count",
            "juz_count",
            "from_surah",
            "from_ayah",
            "to_surah",
            "to_ayah",
            "notes",
            "updated_at",
        ]


class AdhkarUpsertSerializer(serializers.Serializer):
    date = serializers.DateField()
    group_id = serializers.UUIDField(required=False, allow_null=True)
    category = serializers.ChoiceField(choices=AdhkarCategory.choices)
    status = serializers.ChoiceField(
        choices=AdhkarRecord.Status.choices,
        required=False,
        default=AdhkarRecord.Status.COMPLETED,
    )
    repetitions_count = serializers.IntegerField(required=False, allow_null=True, min_value=1)
    notes = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")


class AdhkarRecordSerializer(serializers.ModelSerializer):
    category_display = serializers.CharField(source="get_category_display", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = AdhkarRecord
        fields = [
            "id",
            "date",
            "category",
            "category_display",
            "status",
            "status_display",
            "repetitions_count",
            "notes",
            "updated_at",
        ]


class HabitUpsertSerializer(serializers.Serializer):
    date = serializers.DateField()
    group_id = serializers.UUIDField(required=False, allow_null=True)
    goal_definition_id = serializers.UUIDField()
    status = serializers.ChoiceField(
        choices=HabitRecord.Status.choices,
        required=False,
        default=HabitRecord.Status.COMPLETED,
    )
    achieved_value = serializers.IntegerField(required=False, default=1, min_value=0, max_value=10000)
    notes = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")


class HabitRecordSerializer(serializers.ModelSerializer):
    title = serializers.CharField(source="goal_definition.name", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = HabitRecord
        fields = [
            "id",
            "date",
            "goal_definition",
            "title",
            "status",
            "status_display",
            "achieved_value",
            "notes",
            "updated_at",
        ]
