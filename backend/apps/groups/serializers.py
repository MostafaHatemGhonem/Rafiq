from rest_framework import serializers

from apps.accounts.serializers import UserPublicSummarySerializer
from apps.common.timezones import validate_timezone_name
from apps.groups.models import Group, GroupInvitation, GroupMembership
from apps.groups.selectors import get_active_membership


class GroupSerializer(serializers.ModelSerializer):
    timezone = serializers.CharField(
        required=False,
        default="Africa/Cairo",
        validators=[validate_timezone_name],
    )
    created_by = UserPublicSummarySerializer(read_only=True)
    my_role = serializers.SerializerMethodField()
    my_show_in_leaderboard = serializers.SerializerMethodField()
    members_count = serializers.SerializerMethodField()
    invite_code = serializers.SerializerMethodField()

    class Meta:
        model = Group
        fields = [
            "id",
            "name",
            "description",
            "timezone",
            "invite_code",
            "enable_leaderboard",
            "enable_congregation_bonus",
            "is_active",
            "created_by",
            "my_role",
            "my_show_in_leaderboard",
            "members_count",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "invite_code",
            "is_active",
            "created_by",
            "my_role",
            "my_show_in_leaderboard",
            "members_count",
            "created_at",
            "updated_at",
        ]

    def _get_membership(self, obj: Group) -> GroupMembership | None:
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return None
        return get_active_membership(request.user, obj)

    def get_my_role(self, obj: Group) -> str | None:
        membership = self._get_membership(obj)
        return membership.role if membership else None

    def get_my_show_in_leaderboard(self, obj: Group) -> bool | None:
        membership = self._get_membership(obj)
        return membership.show_in_group_leaderboard if membership else None

    def get_members_count(self, obj: Group) -> int:
        return obj.memberships.filter(is_active=True).count()

    def get_invite_code(self, obj: Group) -> str | None:
        """Expose quick invite code to active members (or restrict if needed)."""
        membership = self._get_membership(obj)
        if membership is None:
            return None
        return obj.invite_code


class GroupMembershipSerializer(serializers.ModelSerializer):
    user = UserPublicSummarySerializer(read_only=True)

    class Meta:
        model = GroupMembership
        fields = [
            "id",
            "user",
            "role",
            "is_active",
            "joined_at",
        ]
        read_only_fields = fields


class GroupMemberRoleUpdateSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=GroupMembership.Role.choices)


class GroupMemberPrivacySerializer(serializers.Serializer):
    show_in_group_leaderboard = serializers.BooleanField()


class GroupInvitationCreateSerializer(serializers.Serializer):
    invited_email = serializers.EmailField(required=False, allow_blank=True, default="")
    max_uses = serializers.IntegerField(required=False, allow_null=True, min_value=1, default=None)
    expires_in_hours = serializers.IntegerField(
        required=False,
        allow_null=True,
        min_value=1,
        max_value=8760,
        default=168,
    )


class GroupInvitationSerializer(serializers.ModelSerializer):
    created_by = UserPublicSummarySerializer(read_only=True)
    is_valid = serializers.SerializerMethodField()

    class Meta:
        model = GroupInvitation
        fields = [
            "id",
            "code",
            "invited_email",
            "created_by",
            "max_uses",
            "uses_count",
            "expires_at",
            "status",
            "is_valid",
            "created_at",
        ]
        read_only_fields = fields

    def get_is_valid(self, obj: GroupInvitation) -> bool:
        return obj.is_currently_valid()


class JoinGroupSerializer(serializers.Serializer):
    code = serializers.CharField(max_length=64)
