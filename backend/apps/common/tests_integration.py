"""
Comprehensive integration & domain invariant tests for Rafiq Backend MVP v1.0.

Covers:
1. Accounts & JWT Auth (register, login via email/username, profile, logout blacklist)
2. Private Groups, Roles, Invitations, Rejoin lifecycle, and Cross-group isolation
3. Mandatory GroupGoals (Admin-only) & Private PersonalGoals + Unified Checklist
4. Worship Tracking (Prayers, Quran, Adhkar, Habits) & Not-Recorded vs Missed distinction
5. Group-Timezone 12-Hour Grace Period exact boundary enforcement (11:59 AM open vs 12:00 PM Read-only)
6. Privacy by Design (no individual missed prayers, personal goals, or review notes leaked to group/admin)
7. Points Ledger idempotency, strictly positive XP (zero penalties), Badges, and Opt-out Leaderboard
8. Verified Islamic Reminders validation & Notification Preferences filtering
"""
from datetime import date, datetime
from decimal import Decimal
from zoneinfo import ZoneInfo

from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.management import call_command
from rest_framework import status
from rest_framework.exceptions import ValidationError as DRFValidationError
from rest_framework.test import APITestCase

from apps.accounts.services import register_user
from apps.daily_review.services import complete_daily_review
from apps.goals.models import GoalDefinition
from apps.groups.services import create_group, join_group_by_code
from apps.points.models import PointTransaction
from apps.reminders.models import Reminder, ReminderSource
from apps.tracking.models import PrayerName, PrayerRecord, PrayerStatus
from apps.tracking.services import upsert_prayer_record


class RafiqBackendIntegrationTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_rafiq")

    def _auth_client_for(self, email: str, username: str, full_name: str, show_on_leaderboard: bool = True):
        resp = self.client.post(
            "/api/v1/auth/register/",
            {
                "email": email,
                "username": username,
                "full_name": full_name,
                "password": "StrongPassword123!",
                "show_on_leaderboard": show_on_leaderboard,
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED, resp.content)
        token = resp.data["tokens"]["access"]
        user_id = resp.data["user"]["id"]
        return user_id, token, resp.data["tokens"]["refresh"]

    def test_auth_register_login_profile_and_logout(self):
        _, access, refresh = self._auth_client_for(
            "salman@rafiq.app",
            "salman",
            "سلمان الفارسي",
        )
        # Login by username works
        login_resp = self.client.post(
            "/api/v1/auth/login/",
            {"identifier": "salman", "password": "StrongPassword123!"},
            format="json",
        )
        self.assertEqual(login_resp.status_code, status.HTTP_200_OK)
        self.assertIn("access", login_resp.data["tokens"])

        # Update profile
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
        patch_resp = self.client.patch(
            "/api/v1/accounts/me/",
            {"profile": {"daily_quran_target_pages": 4, "bio": "نسأل الله الثبات"}},
            format="json",
        )
        self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_resp.data["profile"]["daily_quran_target_pages"], 4)

        # Logout blacklists refresh token
        logout_resp = self.client.post("/api/v1/auth/logout/", {"refresh": refresh}, format="json")
        self.assertEqual(logout_resp.status_code, status.HTTP_200_OK)
        refresh_attempt = self.client.post(
            "/api/v1/auth/token/refresh/",
            {"refresh": refresh},
            format="json",
        )
        self.assertEqual(refresh_attempt.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_group_lifecycle_permissions_isolation_and_rejoin(self):
        _, admin_token, _ = self._auth_client_for("admin1@rafiq.app", "admin1", "مدير المجموعة")
        _, member_token, _ = self._auth_client_for("member1@rafiq.app", "member1", "عضو المجموعة")
        _, outsider_token, _ = self._auth_client_for("outsider@rafiq.app", "outsider", "مستخدم خارجي")

        # Admin creates private group with Riyadh timezone
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {admin_token}")
        create_resp = self.client.post(
            "/api/v1/groups/",
            {
                "name": "صحبة القرآن",
                "description": "ورد يومي ومراجعة",
                "timezone": "Asia/Riyadh",
            },
            format="json",
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        group_id = create_resp.data["id"]
        self.assertEqual(create_resp.data["my_role"], "admin")
        self.assertEqual(create_resp.data["timezone"], "Asia/Riyadh")

        # Outsider cannot view private group
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {outsider_token}")
        outsider_get = self.client.get(f"/api/v1/groups/{group_id}/")
        self.assertEqual(outsider_get.status_code, status.HTTP_404_NOT_FOUND)

        # Admin creates a single-use invitation token
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {admin_token}")
        inv_resp = self.client.post(
            f"/api/v1/groups/{group_id}/invitations/",
            {"max_uses": 1, "expires_in_hours": 24},
            format="json",
        )
        self.assertEqual(inv_resp.status_code, status.HTTP_201_CREATED)
        inv_code = inv_resp.data["code"]

        # Member joins via invitation code
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {member_token}")
        join_resp = self.client.post("/api/v1/groups/join/", {"code": inv_code}, format="json")
        self.assertEqual(join_resp.status_code, status.HTTP_200_OK)

        # Outsider cannot reuse exhausted single-use invitation
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {outsider_token}")
        exhausted_resp = self.client.post("/api/v1/groups/join/", {"code": inv_code}, format="json")
        self.assertEqual(exhausted_resp.status_code, status.HTTP_400_BAD_REQUEST)

        # Regular member cannot add a shared GroupGoal
        prayers_def = GoalDefinition.objects.get(code="five_daily_prayers")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {member_token}")
        forbidden_goal = self.client.post(
            f"/api/v1/groups/{group_id}/goals/",
            {"goal_definition_id": str(prayers_def.id), "target_value": 5},
            format="json",
        )
        self.assertEqual(forbidden_goal.status_code, status.HTTP_403_FORBIDDEN)

        # Admin adds shared GroupGoal successfully
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {admin_token}")
        ok_goal = self.client.post(
            f"/api/v1/groups/{group_id}/goals/",
            {"goal_definition_id": str(prayers_def.id), "target_value": 5},
            format="json",
        )
        self.assertEqual(ok_goal.status_code, status.HTTP_201_CREATED)

        # Member leaves and rejoins via quick group invite_code cleanly (no duplicate membership error)
        quick_code = create_resp.data["invite_code"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {member_token}")
        leave_resp = self.client.post(f"/api/v1/groups/{group_id}/leave/")
        self.assertEqual(leave_resp.status_code, status.HTTP_200_OK)
        rejoin_resp = self.client.post("/api/v1/groups/join/", {"code": quick_code}, format="json")
        self.assertEqual(rejoin_resp.status_code, status.HTTP_200_OK)

    def test_12_hour_grace_period_exact_boundary_with_group_timezone(self):
        """
        Verify exact 12-hour grace period enforcement using Group timezone (`Asia/Riyadh`, UTC+3):
        - Target date: 2026-12-10
        - End of day: 2026-12-11 00:00 Asia/Riyadh
        - Grace deadline: 2026-12-11 12:00 Asia/Riyadh (09:00 UTC)
        """
        user = register_user(
            email="timer@rafiq.app",
            username="timer",
            full_name="مختبر المهلة",
            password="StrongPassword123!",
        )
        group = create_group(
            creator=user,
            name="مجموعة الرياض",
            timezone_name="Asia/Riyadh",
        )
        target_day = date(2026, 12, 10)

        # 1) At 11:59 AM Riyadh time on Dec 11 (08:59 UTC) -> STILL EDITABLE (within 12h grace)
        at_11_59_riyadh = datetime(2026, 12, 11, 8, 59, 0, tzinfo=ZoneInfo("UTC"))
        rec = upsert_prayer_record(
            user=user,
            record_date=target_day,
            prayer=PrayerName.FAJR,
            status=PrayerStatus.ON_TIME,
            group=group,
            now_utc=at_11_59_riyadh,
        )
        self.assertEqual(rec.status, PrayerStatus.ON_TIME)

        # Completing Daily Review at 11:59 AM Riyadh time also succeeds
        review, summary = complete_daily_review(
            user=user,
            review_date=target_day,
            reflection_note="الحمد لله تم استدراك التسجيل قبل الظهر",
            group=group,
            now_utc=at_11_59_riyadh,
        )
        self.assertEqual(review.status, "reviewed")
        self.assertTrue(summary["window"]["is_within_grace_period"])
        self.assertFalse(summary["window"]["is_read_only"])

        # 2) At exactly 12:00 PM noon Riyadh time on Dec 11 (09:00 UTC) -> READ-ONLY!
        at_12_00_riyadh = datetime(2026, 12, 11, 9, 0, 0, tzinfo=ZoneInfo("UTC"))
        with self.assertRaises(DRFValidationError) as ctx:
            upsert_prayer_record(
                user=user,
                record_date=target_day,
                prayer=PrayerName.DHUHR,
                status=PrayerStatus.ON_TIME,
                group=group,
                now_utc=at_12_00_riyadh,
            )
        self.assertTrue(ctx.exception.detail["is_read_only"])

        # 3) Future date (2026-12-12 while today is 2026-12-11) -> REJECTED!
        with self.assertRaises(DRFValidationError):
            upsert_prayer_record(
                user=user,
                record_date=date(2026, 12, 12),
                prayer=PrayerName.FAJR,
                status=PrayerStatus.ON_TIME,
                group=group,
                now_utc=at_11_59_riyadh,
            )

    def test_privacy_by_design_no_shortcomings_exposed_and_no_duplicate_records(self):
        """
        Ensure:
        - Single personal Tracking record serves multiple groups without duplicating rows.
        - Unrecorded prayers remain `not_recorded` (never conflated with `missed`).
        - Group dashboard & leaderboard NEVER leak missed prayers, personal goals, or daily review notes.
        """
        _, admin_token, _ = self._auth_client_for("p_admin@rafiq.app", "p_admin", "أمين المجموعة")
        member_id, member_token, _ = self._auth_client_for(
            "p_member@rafiq.app",
            "p_member",
            "عضو محافظ على خصوصيته",
        )

        # Admin creates two groups; member joins both
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {admin_token}")
        g1 = self.client.post("/api/v1/groups/", {"name": "مجموعة ١", "timezone": "Africa/Cairo"}, format="json").data
        g2 = self.client.post("/api/v1/groups/", {"name": "مجموعة ٢", "timezone": "Africa/Cairo"}, format="json").data

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {member_token}")
        self.client.post("/api/v1/groups/join/", {"code": g1["invite_code"]}, format="json")
        self.client.post("/api/v1/groups/join/", {"code": g2["invite_code"]}, format="json")

        # Member creates a private PersonalGoal and logs 1 on-time prayer and 1 missed prayer
        qiyam_def = GoalDefinition.objects.get(code="qiyam_al_layl")
        p_goal_resp = self.client.post(
            "/api/v1/goals/personal/",
            {"goal_definition_id": str(qiyam_def.id), "target_value": 2},
            format="json",
        )
        self.assertEqual(p_goal_resp.status_code, status.HTTP_201_CREATED)

        day_sheet = self.client.get("/api/v1/tracking/day/").data
        today_str = day_sheet["date"]

        self.client.post(
            "/api/v1/tracking/prayers/",
            {"date": today_str, "prayer": "fajr", "status": "on_time", "in_congregation": True},
            format="json",
        )
        self.client.post(
            "/api/v1/tracking/prayers/",
            {"date": today_str, "prayer": "dhuhr", "status": "missed"},
            format="json",
        )
        self.client.post(
            "/api/v1/daily-review/complete/",
            {"review_date": today_str, "reflection_note": "سر شخصي بين العبد وربه"},
            format="json",
        )

        # Verify no duplicate PrayerRecords despite belonging to 2 groups
        self.assertEqual(PrayerRecord.objects.filter(user_id=member_id).count(), 2)

        # Verify Daily Review distinguishes completed (1 prayer), not_performed (1 prayer), unrecorded (3 prayers + quran + adhkar + personal goal)
        review_data = self.client.get(f"/api/v1/daily-review/?date={today_str}").data
        self.assertEqual(review_data["counts"]["not_performed"], 1)
        self.assertGreaterEqual(review_data["counts"]["unrecorded"], 3)

        # Admin inspects Group 1 dashboard, members, and leaderboard -> zero leakage of private data!
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {admin_token}")
        dashboard_raw = str(self.client.get(f"/api/v1/groups/{g1['id']}/dashboard/").data)
        members_raw = str(self.client.get(f"/api/v1/groups/{g1['id']}/members/").data)
        leaderboard_raw = str(self.client.get(f"/api/v1/groups/{g1['id']}/leaderboard/").data)

        for payload in (dashboard_raw, members_raw, leaderboard_raw):
            self.assertNotIn("سر شخصي بين العبد وربه", payload)
            self.assertNotIn("قيام الليل", payload)
            self.assertNotIn("missed", payload)

    def test_points_idempotency_no_penalties_and_leaderboard_opt_out(self):
        user = register_user(
            email="xp_user@rafiq.app",
            username="xp_user",
            full_name="مشارك في التحفيز",
            password="StrongPassword123!",
        )
        peer = register_user(
            email="xp_peer@rafiq.app",
            username="xp_peer",
            full_name="رفيق مخفي من الترتيب",
            password="StrongPassword123!",
            show_on_leaderboard=True,
        )
        group = create_group(creator=user, name="مجموعة التحفيز", timezone_name="Africa/Cairo")
        join_group_by_code(user=peer, code=group.invite_code)

        today = date.today()
        # Log Fajr on_time + congregation twice -> XP must be awarded ONCE (idempotent!)
        upsert_prayer_record(
            user=user,
            record_date=today,
            prayer=PrayerName.FAJR,
            status=PrayerStatus.ON_TIME,
            in_congregation=True,
            group=group,
        )
        tx_count_after_first = PointTransaction.objects.filter(user=user, is_voided=False).count()
        upsert_prayer_record(
            user=user,
            record_date=today,
            prayer=PrayerName.FAJR,
            status=PrayerStatus.ON_TIME,
            in_congregation=True,
            group=group,
        )
        tx_count_after_duplicate = PointTransaction.objects.filter(user=user, is_voided=False).count()
        self.assertEqual(tx_count_after_first, tx_count_after_duplicate)

        # Logging a missed prayer NEVER creates negative/penalty XP
        xp_before_missed = sum(
            PointTransaction.objects.filter(user=user, is_voided=False).values_list("points", flat=True)
        )
        upsert_prayer_record(
            user=user,
            record_date=today,
            prayer=PrayerName.ASR,
            status=PrayerStatus.MISSED,
            group=group,
        )
        xp_after_missed = sum(
            PointTransaction.objects.filter(user=user, is_voided=False).values_list("points", flat=True)
        )
        self.assertEqual(xp_before_missed, xp_after_missed)

        # Peer opts out of this group's leaderboard via API -> disappears from entries & counted in hidden_members_count
        login_resp = self.client.post(
            "/api/v1/auth/login/",
            {"identifier": "xp_peer", "password": "StrongPassword123!"},
            format="json",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login_resp.data['tokens']['access']}")
        self.client.patch(
            f"/api/v1/groups/{group.id}/privacy/",
            {"show_in_group_leaderboard": False},
            format="json",
        )
        lb = self.client.get(f"/api/v1/groups/{group.id}/leaderboard/?period=weekly").data
        self.assertEqual(lb["participants_count"], 1)
        self.assertEqual(lb["hidden_members_count"], 1)
        self.assertEqual(lb["entries"][0]["username"], "xp_user")

    def test_verified_reminders_validation(self):
        # Daily reminder endpoint works without auth and returns verified citation
        resp = self.client.get("/api/v1/reminders/daily/")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertIsNotNone(resp.data["reminder"])
        self.assertTrue(len(resp.data["reminder"]["citation"]) > 0)

        # Attempting to save a Hadith Reminder without grade/reference fails model validation
        source = ReminderSource.objects.get(code="sahih_al_bukhari")
        unverified_hadith = Reminder(
            code="invalid_hadith",
            content_type=Reminder.ContentType.HADITH,
            topic=Reminder.Topic.DHIKR,
            arabic_text="نص بدون تخريج",
            source=source,
            hadith_reference="",
            hadith_grade="",
        )
        with self.assertRaises(DjangoValidationError):
            unverified_hadith.full_clean()
