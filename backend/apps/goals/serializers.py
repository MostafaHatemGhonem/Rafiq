from rest_framework import serializers

from apps.goals.models import GoalDefinition, GoalFrequency, GroupGoal, PersonalGoal


class GoalDefinitionSerializer(serializers.ModelSerializer):
    class Meta:
        model = GoalDefinition
        fields = [
            "id",
            "code",
            "name",
            "category",
            "tracking_type",
            "tracking_key",
            "default_unit",
            "default_target_value",
            "description",
            "is_system",
        ]
        read_only_fields = fields


class GoalCreateInputSerializer(serializers.Serializer):
    goal_definition_id = serializers.UUIDField(required=False, allow_null=True)
    custom_name = serializers.CharField(max_length=140, required=False, allow_blank=True, default="")
    category = serializers.ChoiceField(
        choices=GoalDefinition.Category.choices,
        required=False,
        default=GoalDefinition.Category.HABIT,
    )
    default_unit = serializers.CharField(max_length=32, required=False, default="مرة")
    custom_title = serializers.CharField(max_length=140, required=False, allow_blank=True, default="")
    target_value = serializers.IntegerField(required=False, min_value=1, max_value=10000)
    frequency = serializers.ChoiceField(
        choices=GoalFrequency.choices,
        required=False,
        default=GoalFrequency.DAILY,
    )
    effective_from = serializers.DateField(required=False)


class GoalUpdateInputSerializer(serializers.Serializer):
    custom_title = serializers.CharField(max_length=140, required=False, allow_blank=True)
    target_value = serializers.IntegerField(required=False, min_value=1, max_value=10000)
    frequency = serializers.ChoiceField(choices=GoalFrequency.choices, required=False)


class GroupGoalSerializer(serializers.ModelSerializer):
    goal_definition = GoalDefinitionSerializer(read_only=True)
    display_title = serializers.CharField(read_only=True)

    class Meta:
        model = GroupGoal
        fields = [
            "id",
            "group",
            "goal_definition",
            "display_title",
            "custom_title",
            "target_value",
            "frequency",
            "is_mandatory",
            "is_active",
            "effective_from",
            "created_at",
        ]
        read_only_fields = fields


class PersonalGoalSerializer(serializers.ModelSerializer):
    goal_definition = GoalDefinitionSerializer(read_only=True)
    display_title = serializers.CharField(read_only=True)

    class Meta:
        model = PersonalGoal
        fields = [
            "id",
            "goal_definition",
            "display_title",
            "custom_title",
            "target_value",
            "frequency",
            "is_active",
            "effective_from",
            "created_at",
        ]
        read_only_fields = fields
