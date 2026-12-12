# Rafiq — Database Design & ERD (v2.0 — Drizzle ORM & Neon PostgreSQL)

This document specifies the relational database schema implemented in [`frontend/src/server/db/schema.ts`](../frontend/src/server/db/schema.ts) on **Neon PostgreSQL 16** using **Drizzle ORM**.

---

## 1. Core Database Decisions

| Aspect | Decision |
| --- | --- |
| **Database Engine & Driver** | **Neon PostgreSQL 16** accessed via `@neondatabase/serverless` (pooled `DATABASE_URL` over HTTPS for runtime queries; direct `DATABASE_URL_UNPOOLED` for `drizzle-kit` migrations). |
| **Table Namespace** | All application tables are prefixed with `rafiq_` and isolated via `tablesFilter: ["rafiq_*"]` in `drizzle.config.ts`. |
| **Primary Keys** | `uuid` (`defaultRandom()`) across all entities to prevent ID enumeration in REST URLs. |
| **Timezone Governance** | `rafiq_groups.timezone` stores a validated IANA timezone string governing day boundaries and the 12-hour grace period (`rafiq_user_profiles.default_timezone` acts solely as a fallback for solo users). |
| **Tracking Ownership** | Worship records (`prayer`, `quran`, `adhkar`, `habit`) reference `user_id` only (no `group_id`) so multi-group membership never duplicates records. |
| **Points Ledger Integrity** | Database-level `CHECK (points > 0)` constraint (`chk_rafiq_points_strictly_positive`) combined with `UNIQUE (idempotency_key)`. |

---

## 2. Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
    rafiq_users ||--|| rafiq_user_profiles : "1:1"
    rafiq_users ||--|| rafiq_notification_preferences : "1:1"
    rafiq_users ||--o{ rafiq_revoked_tokens : "revokes"

    rafiq_users ||--o{ rafiq_group_memberships : "joins"
    rafiq_groups ||--o{ rafiq_group_memberships : "has members"
    rafiq_groups ||--o{ rafiq_group_invitations : "issues"

    rafiq_goal_definitions ||--o{ rafiq_group_goals : "defines"
    rafiq_groups ||--o{ rafiq_group_goals : "mandates"
    rafiq_goal_definitions ||--o{ rafiq_personal_goals : "defines"
    rafiq_users ||--o{ rafiq_personal_goals : "owns privately"

    rafiq_users ||--o{ rafiq_prayer_records : "logs"
    rafiq_users ||--o{ rafiq_quran_records : "logs"
    rafiq_users ||--o{ rafiq_adhkar_records : "logs"
    rafiq_users ||--o{ rafiq_habit_records : "logs"
    rafiq_goal_definitions ||--o{ rafiq_habit_records : "tracks"

    rafiq_users ||--o{ rafiq_daily_reviews : "reviews"
    rafiq_groups |o--o{ rafiq_daily_reviews : "tz context"

    rafiq_users ||--o{ rafiq_point_transactions : "earns XP"
    rafiq_users ||--o{ rafiq_user_badges : "unlocks"
    rafiq_badges ||--o{ rafiq_user_badges : "awarded"

    rafiq_reminder_sources ||--o{ rafiq_reminders : "verifies"
    rafiq_users ||--o{ rafiq_notifications : "receives"
```

---

## 3. Table Specifications (19 Tables Across 8 Domains)

### 3.1 Accounts & Authentication Domain
1. **`rafiq_users`**
   - Columns: `id (uuid PK)`, `email (varchar 254 UNIQUE NOT NULL)`, `username (varchar 50 UNIQUE NOT NULL)`, `full_name (varchar 120 NOT NULL)`, `password_hash (text NOT NULL)`, `is_active (boolean default true)`, `is_staff (boolean default false)`, `date_joined (timestamptz)`, `created_at`, `updated_at`.
2. **`rafiq_user_profiles`**
   - Columns: `id (uuid PK)`, `user_id (uuid UNIQUE FK -> rafiq_users ON DELETE CASCADE)`, `bio (varchar 280)`, `avatar_url (varchar 500)`, `default_timezone (varchar 64 default 'Africa/Cairo')`, `show_on_leaderboard (boolean default true)`, `preferred_language (varchar 10 default 'ar')`, `daily_quran_target_pages (integer default 2)`, `created_at`, `updated_at`.
3. **`rafiq_revoked_tokens`**
   - Columns: `id (uuid PK)`, `jti (varchar 128 UNIQUE NOT NULL)`, `user_id (uuid FK -> rafiq_users ON DELETE CASCADE)`, `expires_at (timestamptz NOT NULL)`, `created_at`.
   - Indexes: `idx_rafiq_revoked_jti` on `(jti)` for fast refresh-token blacklist lookups.

### 3.2 Private Groups Domain
4. **`rafiq_groups`**
   - Columns: `id (uuid PK)`, `name (varchar 120 NOT NULL)`, `description (text)`, `timezone (varchar 64 default 'Africa/Cairo')`, `invite_code (varchar 16 UNIQUE NOT NULL)`, `enable_leaderboard (boolean default true)`, `enable_congregation_bonus (boolean default true)`, `is_active (boolean default true)`, `created_by_id (uuid FK -> rafiq_users ON DELETE RESTRICT)`, `created_at`, `updated_at`.
5. **`rafiq_group_memberships`**
   - Columns: `id (uuid PK)`, `user_id (uuid FK CASCADE)`, `group_id (uuid FK CASCADE)`, `role (varchar 16 default 'member': 'admin' | 'member')`, `show_in_group_leaderboard (boolean default true)`, `is_active (boolean default true)`, `joined_at (timestamptz)`, `left_at (timestamptz nullable)`, `created_at`, `updated_at`.
   - Constraints & Indexes:
     - `uq_rafiq_group_membership_user_group`: `UNIQUE (user_id, group_id)` — leaving sets `is_active = false` and rejoining reactivates the existing row cleanly.
     - `idx_rafiq_membership_group_active`: index on `(group_id, is_active)`.
6. **`rafiq_group_invitations`**
   - Columns: `id (uuid PK)`, `group_id (uuid FK CASCADE)`, `code (varchar 32 UNIQUE NOT NULL)`, `invited_email (varchar 254)`, `created_by_id (uuid FK CASCADE)`, `max_uses (integer nullable)`, `uses_count (integer default 0)`, `expires_at (timestamptz nullable)`, `status (varchar 16 default 'active': 'active' | 'revoked' | 'expired')`, `created_at`, `updated_at`.

### 3.3 Goals Domain
7. **`rafiq_goal_definitions`**
   - Columns: `id (uuid PK)`, `code (varchar 64 UNIQUE nullable)`, `name (varchar 140 NOT NULL)`, `category ('prayer' | 'quran' | 'adhkar' | 'habit')`, `tracking_type ('prayer' | 'quran' | 'adhkar' | 'custom')`, `tracking_key (varchar 64)`, `default_unit (varchar 32)`, `default_target_value (integer default 1)`, `description (text)`, `is_system (boolean default false)`, `created_by_id (uuid FK SET NULL nullable)`, `created_at`, `updated_at`.
8. **`rafiq_group_goals`**
   - Columns: `id (uuid PK)`, `group_id (uuid FK CASCADE)`, `goal_definition_id (uuid FK RESTRICT)`, `custom_title (varchar 140)`, `target_value (integer default 1)`, `frequency ('daily' | 'weekly')`, `is_mandatory (boolean default true)`, `is_active (boolean default true)`, `effective_from (date NOT NULL)`, `deactivated_at (timestamptz nullable)`, `created_by_id (uuid FK RESTRICT)`, `created_at`, `updated_at`.
   - Partial Unique Index: `uq_rafiq_active_group_goal_def` on `(group_id, goal_definition_id) WHERE is_active = true`.
9. **`rafiq_personal_goals`**
   - Columns: `id (uuid PK)`, `user_id (uuid FK CASCADE)`, `goal_definition_id (uuid FK RESTRICT)`, `custom_title (varchar 140)`, `target_value (integer default 1)`, `frequency ('daily' | 'weekly')`, `is_active (boolean default true)`, `effective_from (date NOT NULL)`, `deactivated_at (timestamptz nullable)`, `created_at`, `updated_at`.
   - Partial Unique Index: `uq_rafiq_active_personal_goal_def` on `(user_id, goal_definition_id) WHERE is_active = true`.

### 3.4 Worship Tracking Domain
10. **`rafiq_prayer_records`**
    - Columns: `id (uuid PK)`, `user_id (uuid FK CASCADE)`, `date (date NOT NULL)`, `prayer ('fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha')`, `status ('on_time' | 'late' | 'missed' | 'not_recorded')`, `in_congregation (boolean)`, `in_mosque (boolean)`, `first_row (boolean)`, `notes (varchar 255)`, `created_at`, `updated_at`.
    - Constraints & Indexes: `uq_rafiq_prayer_user_date_prayer` `UNIQUE (user_id, date, prayer)` + `idx_rafiq_prayer_user_date` on `(user_id, date)`.
11. **`rafiq_quran_records`**
    - Columns: `id (uuid PK)`, `user_id (uuid FK CASCADE)`, `date (date NOT NULL)`, `record_type ('reading' | 'memorization' | 'revision')`, `status ('completed' | 'partial' | 'not_performed' | 'not_recorded')`, `pages_count (numeric(5,2))`, `juz_count (numeric(4,2))`, `from_surah (varchar 64)`, `from_ayah (integer nullable)`, `to_surah (varchar 64)`, `to_ayah (integer nullable)`, `notes (varchar 255)`, `created_at`, `updated_at`.
    - Constraints & Indexes: `uq_rafiq_quran_user_date_type` `UNIQUE (user_id, date, record_type)` + `idx_rafiq_quran_user_date` on `(user_id, date)`.
12. **`rafiq_adhkar_records`**
    - Columns: `id (uuid PK)`, `user_id (uuid FK CASCADE)`, `date (date NOT NULL)`, `category ('morning' | 'evening' | 'after_prayer' | 'sleep' | 'general')`, `status ('completed' | 'not_performed' | 'not_recorded')`, `repetitions_count (integer nullable)`, `notes (varchar 255)`, `created_at`, `updated_at`.
    - Constraints & Indexes: `uq_rafiq_adhkar_user_date_cat` `UNIQUE (user_id, date, category)` + `idx_rafiq_adhkar_user_date` on `(user_id, date)`.
13. **`rafiq_habit_records`**
    - Columns: `id (uuid PK)`, `user_id (uuid FK CASCADE)`, `goal_definition_id (uuid FK RESTRICT)`, `date (date NOT NULL)`, `status ('completed' | 'partial' | 'not_performed' | 'not_recorded')`, `achieved_value (integer default 1)`, `notes (varchar 255)`, `created_at`, `updated_at`.
    - Constraints & Indexes: `uq_rafiq_habit_user_def_date` `UNIQUE (user_id, goal_definition_id, date)` + `idx_rafiq_habit_user_date` on `(user_id, date)`.

### 3.5 Daily Review Domain
14. **`rafiq_daily_reviews`**
    - Columns: `id (uuid PK)`, `user_id (uuid FK CASCADE)`, `group_id (uuid FK SET NULL nullable)`, `review_date (date NOT NULL)`, `timezone_used (varchar 64)`, `status ('pending' | 'reviewed' | 'locked')`, `reflection_note (text)`, `completed_count (integer)`, `partial_count (integer)`, `not_performed_count (integer)`, `unrecorded_count (integer)`, `reviewed_at (timestamptz nullable)`, `created_at`, `updated_at`.
    - Constraints: `uq_rafiq_daily_review_user_date` `UNIQUE (user_id, review_date)`.

### 3.6 Points & Badges Domain
15. **`rafiq_point_transactions`**
    - Columns: `id (uuid PK)`, `user_id (uuid FK CASCADE)`, `event_type (varchar 40)`, `points (integer NOT NULL)`, `activity_date (date NOT NULL)`, `reference_type (varchar 50)`, `reference_id (varchar 64)`, `idempotency_key (varchar 160 UNIQUE NOT NULL)`, `description (varchar 200)`, `is_voided (boolean default false)`, `created_at`, `updated_at`.
    - Constraints & Indexes:
      - `chk_rafiq_points_strictly_positive`: `CHECK (points > 0)` — makes negative point penalties impossible at the storage layer.
      - `idx_rafiq_points_user_date_void`: composite index on `(user_id, activity_date, is_voided)`.
16. **`rafiq_badges`**
    - Columns: `id (uuid PK)`, `code (varchar 64 UNIQUE NOT NULL)`, `name (varchar 120)`, `description (text)`, `icon (varchar 64)`, `criteria_type (varchar 40)`, `criteria_threshold (integer)`, `xp_reward (integer default 25)`, `is_active (boolean default true)`, `created_at`, `updated_at`.
17. **`rafiq_user_badges`**
    - Columns: `id (uuid PK)`, `user_id (uuid FK CASCADE)`, `badge_id (uuid FK CASCADE)`, `earned_at (timestamptz)`.
    - Constraints: `uq_rafiq_user_badge` `UNIQUE (user_id, badge_id)`.

### 3.7 Verified Islamic Reminders & Notifications Domains
18. **`rafiq_reminder_sources`** & **`rafiq_reminders`**
    - Stores verified sources (`quran`, `hadith_collection`) and authenticated reminders (`ayah` with `surah_name` + `ayah_number`; `hadith` with `hadith_reference` + `hadith_grade`), indexed by unique `code`.
19. **`rafiq_notification_preferences`** & **`rafiq_notifications`**
    - Per-user 1:1 notification category toggles and in-app notification inbox indexed by `idx_rafiq_notif_recipient_read` on `(recipient_id, is_read)` with optional `dedup_key`.
