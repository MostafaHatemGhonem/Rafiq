from datetime import date

from django.db.models import Q, QuerySet

from apps.accounts.models import User
from apps.goals.models import GoalDefinition, GroupGoal, PersonalGoal
from apps.groups.models import Group


def list_available_goal_definitions(user: User) -> QuerySet[GoalDefinition]:
    """Return all system GoalDefinitions plus custom definitions created by `user`."""
    return GoalDefinition.objects.filter(Q(is_system=True) | Q(created_by=user)).order_by(
        "-is_system", "category", "name"
    )


def list_active_group_goals(group: Group, on_date: date | None = None) -> QuerySet[GroupGoal]:
    qs = GroupGoal.objects.select_related("goal_definition", "created_by").filter(
        group=group,
        is_active=True,
    )
    if on_date is not None:
        qs = qs.filter(effective_from__lte=on_date)
    return qs.order_by("created_at")


def list_active_personal_goals(user: User, on_date: date | None = None) -> QuerySet[PersonalGoal]:
    qs = PersonalGoal.objects.select_related("goal_definition").filter(
        user=user,
        is_active=True,
    )
    if on_date is not None:
        qs = qs.filter(effective_from__lte=on_date)
    return qs.order_by("created_at")


def evaluate_goal_status_from_snapshot(
    *,
    goal_definition: GoalDefinition,
    target_value: int,
    day_snapshot: dict,
) -> dict:
    """
    Evaluate a single goal's status (`completed`, `partial`, `not_performed`, `not_recorded`)
    against a user's `day_snapshot` from `apps.tracking.selectors`.

    Crucial PRD invariant (§5.4, §5.7):
    Absence of a record is ALWAYS `'not_recorded'`, NEVER `'not_performed'`.
    """
    t_type = goal_definition.tracking_type
    t_key = goal_definition.tracking_key

    if t_type == GoalDefinition.TrackingType.PRAYER:
        prayers: dict[str, dict] = day_snapshot["prayers_by_key"]
        if t_key in ("all_five", "all_five_on_time"):
            statuses = [p["status"] for p in prayers.values()]
            if t_key == "all_five_on_time":
                achieved = sum(1 for s in statuses if s == "on_time")
            else:
                achieved = sum(1 for s in statuses if s in ("on_time", "late"))
            if achieved >= 5:
                return {"status": "completed", "achieved_value": 5, "target_value": 5}
            if all(s == "not_recorded" for s in statuses):
                return {"status": "not_recorded", "achieved_value": 0, "target_value": 5}
            if all(s == "missed" for s in statuses):
                return {"status": "not_performed", "achieved_value": 0, "target_value": 5}
            if achieved > 0:
                return {"status": "partial", "achieved_value": achieved, "target_value": 5}
            # Mix of missed and not_recorded -> still has unrecorded prayers unless user recorded all
            if any(s == "not_recorded" for s in statuses):
                return {"status": "not_recorded", "achieved_value": 0, "target_value": 5}
            return {"status": "not_performed", "achieved_value": 0, "target_value": 5}

        if t_key == "congregation":
            cong_count = sum(
                1
                for p in prayers.values()
                if p["status"] in ("on_time", "late") and (p["in_congregation"] or p["in_mosque"])
            )
            if cong_count >= target_value:
                return {"status": "completed", "achieved_value": cong_count, "target_value": target_value}
            if cong_count > 0:
                return {"status": "partial", "achieved_value": cong_count, "target_value": target_value}
            if all(p["status"] == "not_recorded" for p in prayers.values()):
                return {"status": "not_recorded", "achieved_value": 0, "target_value": target_value}
            return {"status": "not_performed", "achieved_value": 0, "target_value": target_value}

        # Specific single prayer (e.g. 'fajr')
        prayer_entry = prayers.get(t_key)
        if not prayer_entry or prayer_entry["status"] == "not_recorded":
            return {"status": "not_recorded", "achieved_value": 0, "target_value": 1}
        if prayer_entry["status"] in ("on_time", "late"):
            return {"status": "completed", "achieved_value": 1, "target_value": 1}
        return {"status": "not_performed", "achieved_value": 0, "target_value": 1}

    if t_type == GoalDefinition.TrackingType.QURAN:
        q_key = t_key or "reading"
        q_entry = day_snapshot["quran_by_type"].get(q_key)
        if not q_entry or q_entry["status"] == "not_recorded":
            return {"status": "not_recorded", "achieved_value": 0, "target_value": target_value}
        if q_entry["status"] == "not_performed":
            return {"status": "not_performed", "achieved_value": 0, "target_value": target_value}
        pages = float(q_entry.get("pages_count", 0))
        if pages >= target_value or q_entry["status"] == "completed":
            return {
                "status": "completed",
                "achieved_value": pages if pages > 0 else target_value,
                "target_value": target_value,
            }
        return {"status": "partial", "achieved_value": pages, "target_value": target_value}

    if t_type == GoalDefinition.TrackingType.ADHKAR:
        a_key = t_key or "morning"
        a_entry = day_snapshot["adhkar_by_category"].get(a_key)
        if not a_entry or a_entry["status"] == "not_recorded":
            return {"status": "not_recorded", "achieved_value": 0, "target_value": target_value}
        if a_entry["status"] == "not_performed":
            return {"status": "not_performed", "achieved_value": 0, "target_value": target_value}
        return {"status": "completed", "achieved_value": target_value, "target_value": target_value}

    # Custom habit / additional goal (linked via goal_definition.id in habit_by_goal_def_id)
    h_entry = day_snapshot["habits_by_def_id"].get(str(goal_definition.id))
    if not h_entry or h_entry["status"] == "not_recorded":
        return {"status": "not_recorded", "achieved_value": 0, "target_value": target_value}
    if h_entry["status"] == "not_performed":
        return {"status": "not_performed", "achieved_value": 0, "target_value": target_value}
    achieved_val = int(h_entry.get("achieved_value", 0))
    if h_entry["status"] == "completed" or achieved_val >= target_value:
        return {
            "status": "completed",
            "achieved_value": max(achieved_val, target_value),
            "target_value": target_value,
        }
    return {"status": "partial", "achieved_value": achieved_val, "target_value": target_value}


def build_user_daily_goals_checklist(
    *,
    user: User,
    target_date: date,
    group: Group | None = None,
) -> dict:
    """
    Build the user's unified daily checklist for `target_date`:
    - Mandatory shared GroupGoals (either for a specific `group` or across all active groups of `user`)
    - Private PersonalGoals (visible strictly to `user` alone)
    """
    from apps.groups.selectors import list_user_active_groups
    from apps.tracking.selectors import build_user_day_tracking_snapshot

    day_snapshot = build_user_day_tracking_snapshot(user=user, target_date=target_date)

    groups_to_check = [group] if group is not None else list(list_user_active_groups(user))
    group_goals_items = []
    for grp in groups_to_check:
        for g_goal in list_active_group_goals(grp, on_date=target_date):
            eval_res = evaluate_goal_status_from_snapshot(
                goal_definition=g_goal.goal_definition,
                target_value=g_goal.target_value,
                day_snapshot=day_snapshot,
            )
            group_goals_items.append(
                {
                    "id": str(g_goal.id),
                    "scope": "group",
                    "group_id": str(grp.id),
                    "group_name": grp.name,
                    "goal_definition_id": str(g_goal.goal_definition_id),
                    "title": g_goal.display_title,
                    "category": g_goal.goal_definition.category,
                    "tracking_type": g_goal.goal_definition.tracking_type,
                    "tracking_key": g_goal.goal_definition.tracking_key,
                    "unit": g_goal.goal_definition.default_unit,
                    "frequency": g_goal.frequency,
                    "is_mandatory": g_goal.is_mandatory,
                    **eval_res,
                }
            )

    personal_goals_items = []
    for p_goal in list_active_personal_goals(user, on_date=target_date):
        eval_res = evaluate_goal_status_from_snapshot(
            goal_definition=p_goal.goal_definition,
            target_value=p_goal.target_value,
            day_snapshot=day_snapshot,
        )
        personal_goals_items.append(
            {
                "id": str(p_goal.id),
                "scope": "personal",
                "goal_definition_id": str(p_goal.goal_definition_id),
                "title": p_goal.display_title,
                "category": p_goal.goal_definition.category,
                "tracking_type": p_goal.goal_definition.tracking_type,
                "tracking_key": p_goal.goal_definition.tracking_key,
                "unit": p_goal.goal_definition.default_unit,
                "frequency": p_goal.frequency,
                **eval_res,
            }
        )

    return {
        "date": target_date.isoformat(),
        "group_goals": group_goals_items,
        "personal_goals": personal_goals_items,
    }


def evaluate_group_goals_aggregate_progress(
    *,
    group: Group,
    member_users: list[User],
    target_date: date,
) -> dict:
    """
    Compute aggregate group-level completion rates for each active GroupGoal on `target_date`.
    Strictly privacy-preserving: exposes ONLY counts and percentages, NEVER per-user failures.
    """
    from apps.tracking.selectors import build_user_day_tracking_snapshot

    active_goals = list(list_active_group_goals(group, on_date=target_date))
    total_members = len(member_users)
    if not active_goals or total_members == 0:
        return {"goals": [], "overall_completion_percent": 0.0}

    snapshots_by_user_id = {
        u.id: build_user_day_tracking_snapshot(user=u, target_date=target_date)
        for u in member_users
    }

    goal_summaries = []
    completion_rates = []
    for g_goal in active_goals:
        completed_members = 0
        for u in member_users:
            res = evaluate_goal_status_from_snapshot(
                goal_definition=g_goal.goal_definition,
                target_value=g_goal.target_value,
                day_snapshot=snapshots_by_user_id[u.id],
            )
            if res["status"] == "completed":
                completed_members += 1

        rate = round((completed_members / total_members) * 100, 1)
        completion_rates.append(rate)
        goal_summaries.append(
            {
                "group_goal_id": str(g_goal.id),
                "goal_definition_id": str(g_goal.goal_definition_id),
                "title": g_goal.display_title,
                "category": g_goal.goal_definition.category,
                "target_value": g_goal.target_value,
                "unit": g_goal.goal_definition.default_unit,
                "completed_members_count": completed_members,
                "total_members_count": total_members,
                "completion_rate_percent": rate,
            }
        )

    overall = round(sum(completion_rates) / len(completion_rates), 1) if completion_rates else 0.0
    return {
        "goals": goal_summaries,
        "overall_completion_percent": overall,
    }
