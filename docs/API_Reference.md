# Rafiq — REST API Reference (v2.0 — Next.js Route Handlers)

All API endpoints are served under `/api/v1` by Next.js App Router Route Handlers (`frontend/src/app/api/v1/`).

---

## 1. Authentication & Conventions

### Headers
- Request body format: `Content-Type: application/json`
- Protected endpoints require a Bearer JWT access token:
  ```http
  Authorization: Bearer <access_token>
  ```
- **Token lifetimes**:
  - `access` token: **2 hours** (`HS256`, signed via `jose` with `JWT_SECRET`)
  - `refresh` token: **14 days** (rotated on refresh; old token `jti` is recorded in `rafiq_revoked_tokens` on refresh and logout)

### Unified Error Format
All error responses return an HTTP status (`400`, `401`, `403`, `404`, `500`) and a JSON object containing a localized `detail` message (plus optional context fields):
```json
{
  "detail": "انتهت مهلة التسجيل (12 ساعة بعد نهاية اليوم)؛ أصبحت سجلات هذا اليوم للقراءة فقط.",
  "target_date": "2026-12-10",
  "timezone": "Asia/Riyadh",
  "is_read_only": true,
  "grace_deadline_at": "2026-12-11T12:00:00"
}
```

---

## 2. Health Check

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/health` | Public | Executes `SELECT 1` against Neon PostgreSQL and returns service metadata. |

---

## 3. Authentication & Accounts (`Auth & Accounts`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/v1/auth/register` | Public | Creates user, profile, and notification preferences; returns `{ user, tokens }`. |
| `POST` | `/api/v1/auth/login` | Public | Authenticates via email or username (`identifier` + `password`); returns `{ user, tokens }`. |
| `POST` | `/api/v1/auth/token/refresh` | Public | Validates `{ refresh }`, revokes used `jti`, and issues rotated `{ access, refresh }`. |
| `POST` | `/api/v1/auth/logout` | Bearer | Blacklists `{ refresh }` token `jti` in `rafiq_revoked_tokens`. |
| `GET` | `/api/v1/accounts/me` | Bearer | Returns the authenticated user and nested `profile`. |
| `PATCH` | `/api/v1/accounts/me` | Bearer | Partially updates `full_name`, `username`, and nested `profile` fields. |
| `POST` | `/api/v1/accounts/change-password` | Bearer | Verifies `current_password` and updates hash to `new_password` (min 8 chars). |

#### Example — `POST /api/v1/auth/register`
```json
{
  "email": "user@example.com",
  "username": "ahmed",
  "full_name": "أحمد المنصور",
  "password": "StrongPassword123!",
  "show_on_leaderboard": true,
  "daily_quran_target_pages": 2
}
```

---

## 4. Private Groups (`Groups`)

| Method | Path | Permission | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/groups` | Authenticated | Lists active private groups where the user is an active member. |
| `POST` | `/api/v1/groups` | Authenticated | Creates a private group (with validated IANA `timezone`) and assigns creator as `admin`. |
| `POST` | `/api/v1/groups/join` | Authenticated | Joins a group using `{ "code": "RFQ-XXXXXX" }` or an invitation token. |
| `GET` | `/api/v1/groups/{groupId}` | Group Member | Retrieves group details (returns `404` for non-members to enforce isolation). |
| `PATCH` | `/api/v1/groups/{groupId}` | Group Admin | Updates `name`, `description`, `timezone`, `enable_leaderboard`, or `enable_congregation_bonus`. |
| `DELETE` | `/api/v1/groups/{groupId}` | Group Admin | Soft-deactivates (`is_active = false`) the group. |
| `POST` | `/api/v1/groups/{groupId}/leave` | Group Member | Leaves the group (blocks if caller is the sole active admin while other members remain). |
| `PATCH` | `/api/v1/groups/{groupId}/privacy` | Group Member | Toggles `{ "show_in_group_leaderboard": boolean }` for this group. |
| `POST` | `/api/v1/groups/{groupId}/rotate-invite-code` | Group Admin | Generates a new quick `invite_code` and invalidates the previous one. |
| `GET` | `/api/v1/groups/{groupId}/members` | Group Member | Lists active members with public-safe profile summaries only. |
| `PATCH` | `/api/v1/groups/{groupId}/members/{membershipId}` | Group Admin | Updates member `{ "role": "admin" \| "member" }` (protects sole admin). |
| `DELETE` | `/api/v1/groups/{groupId}/members/{membershipId}` | Group Admin | Removes a member from the group (protects sole admin). |
| `GET` | `/api/v1/groups/{groupId}/invitations` | Group Admin | Lists invitation tokens and validity status. |
| `POST` | `/api/v1/groups/{groupId}/invitations` | Group Admin | Creates a managed invitation (`invited_email?`, `max_uses?`, `expires_in_hours?`). |
| `POST` | `/api/v1/groups/{groupId}/invitations/{invitationId}/revoke` | Group Admin | Revokes an active invitation token. |
| `GET` | `/api/v1/groups/{groupId}/dashboard?date=YYYY-MM-DD` | Group Member | Returns **privacy-safe aggregate group metrics** (no individual shortcomings exposed). |
| `GET` | `/api/v1/groups/{groupId}/leaderboard?period=daily\|weekly\|monthly` | Group Member | Returns optional leaderboard of opted-in members + `hidden_members_count`. |

---

## 5. Shared & Personal Goals (`Goals`)

| Method | Path | Permission | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/goals/definitions` | Authenticated | Lists the 17 system `GoalDefinition` items plus user-created custom definitions. |
| `GET` | `/api/v1/groups/{groupId}/goals` | Group Member | Lists active mandatory shared `GroupGoal` items. |
| `POST` | `/api/v1/groups/{groupId}/goals` | Group Admin | Adds a shared `GroupGoal` (from `goal_definition_id` or inline `custom_name`) and notifies members. |
| `PATCH` | `/api/v1/groups/{groupId}/goals/{goalId}` | Group Admin | Updates `custom_title`, `target_value`, or `frequency`. |
| `DELETE` | `/api/v1/groups/{groupId}/goals/{goalId}` | Group Admin | Soft-deletes (`is_active = false`) a shared group goal. |
| `GET` | `/api/v1/goals/personal` | Owner Only | Lists the authenticated user's private `PersonalGoal` items. |
| `POST` | `/api/v1/goals/personal` | Owner Only | Creates a strictly private `PersonalGoal` (never visible to group peers/admins). |
| `PATCH / DELETE` | `/api/v1/goals/personal/{goalId}` | Owner Only | Updates or soft-deletes a personal goal. |
| `GET` | `/api/v1/goals/checklist?date=YYYY-MM-DD&group_id=...` | Authenticated | Evaluates live completion status across shared `group_goals` and private `personal_goals`. |

---

## 6. Worship Tracking (`Tracking`)

All `POST` mutations enforce the **12-hour grace period** (`assertDateEditableForUser`), synchronize XP transactions idempotently, and evaluate milestone badges:

| Method | Path | Request / Query Parameters |
| --- | --- | --- |
| `GET` | `/api/v1/tracking/day` | Query: `date?`, `group_id?`. Returns all 5 prayers (synthesizing `not_recorded` for unlogged prayers), Quran records, Adhkar categories, custom habits, and `window` lock metadata. |
| `POST` | `/api/v1/tracking/prayers` | Body: `{ date, group_id?, prayer: "fajr"\|"dhuhr"\|"asr"\|"maghrib"\|"isha", status: "on_time"\|"late"\|"missed"\|"not_recorded", in_congregation?, in_mosque?, first_row?, notes? }` |
| `POST` | `/api/v1/tracking/prayers/batch` | Body: `{ date, group_id?, items: [ ...prayerObjects ] }` |
| `POST` | `/api/v1/tracking/quran` | Body: `{ date, group_id?, record_type: "reading"\|"memorization"\|"revision", status: "completed"\|"partial"\|"not_performed"\|"not_recorded", pages_count, juz_count?, from_surah?, to_surah?, notes? }` |
| `POST` | `/api/v1/tracking/adhkar` | Body: `{ date, group_id?, category: "morning"\|"evening"\|"after_prayer"\|"sleep"\|"general", status: "completed"\|"not_performed"\|"not_recorded", repetitions_count?, notes? }` |
| `POST` | `/api/v1/tracking/habits` | Body: `{ date, group_id?, goal_definition_id, status: "completed"\|"partial"\|"not_performed"\|"not_recorded", achieved_value?, notes? }` |
| `GET` | `/api/v1/tracking/me/stats` | Query: `days=7` (1..90), `group_id?`. Returns strictly private personal prayer breakdown (`on_time`, `late`, `missed`, `not_recorded`, `congregation`, `streak`), Quran pages, and Adhkar counts. |

---

## 7. Private Daily Review (`Daily Review`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/daily-review?date=YYYY-MM-DD&group_id=...` | Bearer | Returns 3 distinct buckets (`completed_items`, `unrecorded_items`, `not_performed_items`), counts, review record, and `window` countdown. |
| `POST` | `/api/v1/daily-review/complete` | Bearer | Body: `{ review_date, group_id?, reflection_note? }`. Marks review as `reviewed` (within editable window) and awards `+15 XP` idempotently. |
| `GET` | `/api/v1/daily-review/history` | Bearer | Lists the user's 60 most recent private daily review snapshots. |

---

## 8. Points, Verified Reminders & Notifications

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/points/me` | Bearer | Returns `total_xp`, `today_xp`, `weekly_xp`, `monthly_xp`, `earned_badges`, `available_badges`, `recent_transactions`, and `ethical_notice`. |
| `GET` | `/api/v1/points/rules` | Public | Returns transparent XP values, no-penalties policy, and ethical disclaimer. |
| `GET` | `/api/v1/reminders/daily?group_id=...` | Optional | Returns deterministic verified Reminder of the Day for the effective timezone's calendar date. |
| `GET` | `/api/v1/reminders?topic=...&content_type=ayah\|hadith` | Public | Lists verified Quranic verses and authentic Prophetic Hadiths with full citations. |
| `GET` | `/api/v1/notifications?unread_only=true` | Bearer | Returns `{ unread_count, results }` for the authenticated user. |
| `POST` | `/api/v1/notifications/{notificationId}/read` | Bearer | Marks a single notification as read. |
| `POST` | `/api/v1/notifications/read-all` | Bearer | Marks all unread notifications for the user as read. |
| `GET / PATCH` | `/api/v1/notifications/preferences` | Bearer | Retrieves or updates per-category notification toggles (`enable_all`, `daily_review_reminder`, `grace_period_warning`, `goal_reminders`, `group_updates`, `motivational_reminders`). |
