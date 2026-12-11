from django.contrib import admin

from apps.groups.models import Group, GroupInvitation, GroupMembership


@admin.register(Group)
class GroupAdmin(admin.ModelAdmin):
    list_display = ["name", "timezone", "invite_code", "enable_leaderboard", "is_active", "created_by", "created_at"]
    list_filter = ["is_active", "timezone", "enable_leaderboard"]
    search_fields = ["name", "invite_code"]


@admin.register(GroupMembership)
class GroupMembershipAdmin(admin.ModelAdmin):
    list_display = ["user", "group", "role", "show_in_group_leaderboard", "is_active", "joined_at"]
    list_filter = ["role", "is_active", "show_in_group_leaderboard"]
    search_fields = ["user__email", "user__username", "group__name"]


@admin.register(GroupInvitation)
class GroupInvitationAdmin(admin.ModelAdmin):
    list_display = ["code", "group", "status", "uses_count", "max_uses", "expires_at", "created_at"]
    list_filter = ["status"]
    search_fields = ["code", "group__name", "invited_email"]
