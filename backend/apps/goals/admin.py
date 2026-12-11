from django.contrib import admin

from apps.goals.models import GoalDefinition, GroupGoal, PersonalGoal


@admin.register(GoalDefinition)
class GoalDefinitionAdmin(admin.ModelAdmin):
    list_display = ["name", "code", "category", "tracking_type", "tracking_key", "default_target_value", "is_system"]
    list_filter = ["category", "tracking_type", "is_system"]
    search_fields = ["name", "code"]


@admin.register(GroupGoal)
class GroupGoalAdmin(admin.ModelAdmin):
    list_display = ["group", "goal_definition", "target_value", "frequency", "is_active", "effective_from"]
    list_filter = ["is_active", "frequency"]


@admin.register(PersonalGoal)
class PersonalGoalAdmin(admin.ModelAdmin):
    list_display = ["user", "goal_definition", "target_value", "frequency", "is_active", "effective_from"]
    list_filter = ["is_active", "frequency"]
