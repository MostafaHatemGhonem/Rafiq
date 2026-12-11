from datetime import date

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.accounts.models import User
from apps.common.timezones import get_local_today
from apps.goals.models import GoalDefinition, GoalFrequency, GroupGoal, PersonalGoal
from apps.groups.models import Group
from apps.groups.selectors import is_group_admin, list_active_group_memberships


def _resolve_or_create_goal_definition(
    *,
    actor: User,
    goal_definition_id=None,
    custom_name: str = "",
    category: str = GoalDefinition.Category.HABIT,
    default_unit: str = "مرة",
    default_target_value: int = 1,
    description: str = "",
) -> GoalDefinition:
    if goal_definition_id:
        definition = GoalDefinition.objects.filter(id=goal_definition_id).first()
        if definition is None:
            raise ValidationError({"goal_definition_id": "تعريف الهدف غير موجود."})
        return definition

    cleaned_name = custom_name.strip()
    if not cleaned_name:
        raise ValidationError(
            {"detail": "يرجى اختيار تعريف هدف موجود (goal_definition_id) أو إدخال اسم هدف جديد (custom_name)."}
        )

    return GoalDefinition.objects.create(
        name=cleaned_name,
        category=category,
        tracking_type=GoalDefinition.TrackingType.CUSTOM,
        tracking_key="",
        default_unit=default_unit.strip() or "مرة",
        default_target_value=default_target_value,
        description=description.strip(),
        is_system=False,
        created_by=actor,
    )


@transaction.atomic
def create_group_goal(
    *,
    group: Group,
    actor: User,
    goal_definition_id=None,
    custom_name: str = "",
    category: str = GoalDefinition.Category.HABIT,
    default_unit: str = "مرة",
    custom_title: str = "",
    target_value: int | None = None,
    frequency: str = GoalFrequency.DAILY,
    effective_from: date | None = None,
) -> GroupGoal:
    """Add a shared mandatory tracking goal to a Group (Group Admin only — PRD §5.3.أ)."""
    if not is_group_admin(actor, group):
        raise PermissionDenied("فقط مدير المجموعة يملك صلاحية إضافة الأهداف المشتركة.")

    definition = _resolve_or_create_goal_definition(
        actor=actor,
        goal_definition_id=goal_definition_id,
        custom_name=custom_name,
        category=category,
        default_unit=default_unit,
        default_target_value=target_value or 1,
    )

    if GroupGoal.objects.filter(group=group, goal_definition=definition, is_active=True).exists():
        raise ValidationError({"detail": "هذا الهدف المشترك مفعل بالفعل في المجموعة."})

    group_today = get_local_today(group.timezone)
    goal = GroupGoal.objects.create(
        group=group,
        goal_definition=definition,
        custom_title=custom_title.strip(),
        target_value=target_value if target_value is not None else definition.default_target_value,
        frequency=frequency,
        is_mandatory=True,
        is_active=True,
        effective_from=effective_from or group_today,
        created_by=actor,
    )

    # Notify active group members of the new shared goal
    from apps.notifications.services import create_notification

    for membership in list_active_group_memberships(group):
        if membership.user_id != actor.id:
            create_notification(
                recipient=membership.user,
                notification_type="group_goal",
                title=f"هدف مشترك جديد في «{group.name}»",
                body=f"أضاف مدير المجموعة هدفًا مشتركًا جديدًا: {goal.display_title}.",
                group=group,
            )

    return goal


@transaction.atomic
def update_or_deactivate_group_goal(
    *,
    group_goal: GroupGoal,
    actor: User,
    custom_title: str | None = None,
    target_value: int | None = None,
    frequency: str | None = None,
    deactivate: bool = False,
) -> GroupGoal:
    if not is_group_admin(actor, group_goal.group):
        raise PermissionDenied("فقط مدير المجموعة يملك صلاحية تعديل أو حذف الأهداف المشتركة.")

    if deactivate:
        group_goal.is_active = False
        group_goal.deactivated_at = timezone.now()
        group_goal.save(update_fields=["is_active", "deactivated_at", "updated_at"])
        return group_goal

    if custom_title is not None:
        group_goal.custom_title = custom_title.strip()
    if target_value is not None:
        group_goal.target_value = target_value
    if frequency is not None:
        group_goal.frequency = frequency

    group_goal.full_clean()
    group_goal.save()
    return group_goal


@transaction.atomic
def create_personal_goal(
    *,
    user: User,
    goal_definition_id=None,
    custom_name: str = "",
    category: str = GoalDefinition.Category.HABIT,
    default_unit: str = "مرة",
    custom_title: str = "",
    target_value: int | None = None,
    frequency: str = GoalFrequency.DAILY,
    effective_from: date | None = None,
) -> PersonalGoal:
    """Create a private optional personal goal for `user` (PRD §5.3.ب)."""
    definition = _resolve_or_create_goal_definition(
        actor=user,
        goal_definition_id=goal_definition_id,
        custom_name=custom_name,
        category=category,
        default_unit=default_unit,
        default_target_value=target_value or 1,
    )

    if PersonalGoal.objects.filter(user=user, goal_definition=definition, is_active=True).exists():
        raise ValidationError({"detail": "هذا الهدف الشخصي مضاف لديك بالفعل."})

    user_tz = getattr(getattr(user, "profile", None), "default_timezone", "Africa/Cairo")
    today = get_local_today(user_tz)
    return PersonalGoal.objects.create(
        user=user,
        goal_definition=definition,
        custom_title=custom_title.strip(),
        target_value=target_value if target_value is not None else definition.default_target_value,
        frequency=frequency,
        is_active=True,
        effective_from=effective_from or today,
    )


@transaction.atomic
def update_or_deactivate_personal_goal(
    *,
    personal_goal: PersonalGoal,
    user: User,
    custom_title: str | None = None,
    target_value: int | None = None,
    frequency: str | None = None,
    deactivate: bool = False,
) -> PersonalGoal:
    if personal_goal.user_id != user.id:
        raise PermissionDenied("لا يمكنك تعديل هدف شخصي لمستخدم آخر.")

    if deactivate:
        personal_goal.is_active = False
        personal_goal.deactivated_at = timezone.now()
        personal_goal.save(update_fields=["is_active", "deactivated_at", "updated_at"])
        return personal_goal

    if custom_title is not None:
        personal_goal.custom_title = custom_title.strip()
    if target_value is not None:
        personal_goal.target_value = target_value
    if frequency is not None:
        personal_goal.frequency = frequency

    personal_goal.full_clean()
    personal_goal.save()
    return personal_goal
