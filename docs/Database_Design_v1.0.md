# رفيق (Rafiq) — Database Design v1.0 & ERD

توثق هذه الوثيقة التصميم التفصيلي المنفّذ لقاعدة البيانات في مشروع **رفيق (Rafiq)**، استكمالًا لوثيقة `Rafiq_Database_Design_v0.1.docx` وبناءً على `Rafiq_PRD_v1.0.docx` و `Rafiq_System_Architecture_v1.0.docx`.

---

## 1. القرارات التصميمية المحسومة في الإصدار v1.0

| القرار | السياسة المعتمدة والمنفذة |
| --- | --- |
| **محرك قاعدة البيانات** | **PostgreSQL** عبر `DATABASE_URL` و Docker Compose، مع بديل محلي تلقائي **SQLite** للتطوير الفوري. |
| **المفاتيح الأساسية (PKs)** | `UUID v4` لجميع الكيانات لمنع تخمين المعرفات وحماية الخصوصية في روابط REST API. |
| **المنطقة الزمنية ومهلة الـ 12 ساعة** | تُحدَّد المنطقة الزمنية على مستوى المجموعة (`Group.timezone` بمعرف IANA مثل `Africa/Cairo` أو `Asia/Riyadh`)، وتضبط بداية اليوم ونهاية مهلة السماح (12:00 ظهر اليوم التالي). أما للمستخدم المنفرد غير المنضم لأي مجموعة فيُستخدم `UserProfile.default_timezone`. |
| **ملكية سجلات العبادات** | جميع سجلات `tracking` (`PrayerRecord`, `QuranRecord`, `AdhkarRecord`, `HabitRecord`) شخصية ومملوكة للمستخدم (`user_id`) بدون `group_id` لمنع تكرار السجل عند الانضمام لأكثر من مجموعة. |
| **فصل عدم التسجيل عن التقصير** | غياب السجل أو الحالة `not_recorded` يُترجَم دائمًا إلى **«لم يتم التسجيل»** ولا يُعامل أبدًا كحالة `missed` / `not_performed` (**«لم أؤدِّها»**). |
| **خصائص الأهداف القابلة للتخصيص** | `GoalDefinition` يحمل التعريف القابل لإعادة الاستخدام، بينما يخزّن كل من `GroupGoal` و `PersonalGoal` القيمة المستهدفة (`target_value`) والدورية (`frequency`) والعنوان المخصص (`custom_title`). |
| **سجل النقاط (Points Ledger)** | `PointTransaction` محمي بقيد قاعدة بيانات `points > 0` (لا توجد عقوبات أو خصم نقاط أبدًا) ومفتاح فريد `idempotency_key` لمنع احتساب النشاط مرتين. |

---

## 2. مخطط العلاقات بين الكيانات (ERD)

```mermaid
erDiagram
    USER ||--|| USER_PROFILE : "1:1 profile"
    USER ||--|| NOTIFICATION_PREFERENCE : "1:1 prefs"
    USER ||--o{ GROUP_MEMBERSHIP : "joins"
    GROUP ||--o{ GROUP_MEMBERSHIP : "has members"
    GROUP ||--o{ GROUP_INVITATION : "issues invites"

    GOAL_DEFINITION ||--o{ GROUP_GOAL : "reused by"
    GROUP ||--o{ GROUP_GOAL : "shared goals"
    GOAL_DEFINITION ||--o{ PERSONAL_GOAL : "reused by"
    USER ||--o{ PERSONAL_GOAL : "private goals"

    USER ||--o{ PRAYER_RECORD : "owns"
    USER ||--o{ QURAN_RECORD : "owns"
    USER ||--o{ ADHKAR_RECORD : "owns"
    USER ||--o{ HABIT_RECORD : "owns"
    GOAL_DEFINITION ||--o{ HABIT_RECORD : "defines habit"

    USER ||--o{ DAILY_REVIEW : "private review"
    GROUP |o--o{ DAILY_REVIEW : "timezone context"

    USER ||--o{ POINT_TRANSACTION : "ledger"
    USER ||--o{ USER_BADGE : "earns"
    BADGE ||--o{ USER_BADGE : "awarded"

    REMINDER_SOURCE ||--o{ REMINDER : "authenticates"
    USER ||--o{ NOTIFICATION : "receives"
```

---

## 3. الجداول والقيود حسب كل Django App

### 3.1 `apps.accounts`
- **`User`**: `id (UUID PK)`, `email (UNIQUE)`, `username (UNIQUE)`, `full_name`, `password`, `is_active`, `is_staff`, `date_joined`.
- **`UserProfile`**: `id (UUID PK)`, `user_id (1:1 FK)`, `bio`, `avatar_url`, `default_timezone`, `show_on_leaderboard`, `preferred_language`, `daily_quran_target_pages`.

### 3.2 `apps.groups`
- **`Group`**: `id (UUID PK)`, `name`, `description`, `timezone (IANA validated)`, `invite_code (UNIQUE)`, `enable_leaderboard`, `enable_congregation_bonus`, `is_active`, `created_by_id (FK)`.
- **`GroupMembership`**: `id (UUID PK)`, `user_id (FK)`, `group_id (FK)`, `role (admin|member)`, `show_in_group_leaderboard`, `is_active`, `joined_at`, `left_at`.
  - **قيد فريد**: `uq_group_membership_user_group` على `(user_id, group_id)` مع إعادة تفعيل العضوية تلقائيًا عند المغادرة ثم العودة.
- **`GroupInvitation`**: `id (UUID PK)`, `group_id (FK)`, `code (UNIQUE)`, `invited_email`, `created_by_id (FK)`, `max_uses`, `uses_count`, `expires_at`, `status (active|revoked|expired)`.

### 3.3 `apps.goals`
- **`GoalDefinition`**: `id (UUID PK)`, `code (UNIQUE nullable)`, `name`, `category (prayer|quran|adhkar|habit)`, `tracking_type (prayer|quran|adhkar|custom)`, `tracking_key`, `default_unit`, `default_target_value`, `description`, `is_system`, `created_by_id`.
- **`GroupGoal`**: `id (UUID PK)`, `group_id (FK)`, `goal_definition_id (FK)`, `custom_title`, `target_value`, `frequency (daily|weekly)`, `is_mandatory`, `is_active`, `effective_from`, `deactivated_at`, `created_by_id`.
  - **قيد جزئي فريد**: `uq_active_group_goal_definition` على `(group_id, goal_definition_id)` عندما `is_active = True`.
- **`PersonalGoal`**: `id (UUID PK)`, `user_id (FK)`, `goal_definition_id (FK)`, `custom_title`, `target_value`, `frequency`, `is_active`, `effective_from`, `deactivated_at`.
  - **قيد جزئي فريد**: `uq_active_personal_goal_definition` على `(user_id, goal_definition_id)` عندما `is_active = True`.

### 3.4 `apps.tracking`
- **`PrayerRecord`**: `id`, `user_id`, `date`, `prayer (fajr|dhuhr|asr|maghrib|isha)`, `status (on_time|late|missed|not_recorded)`, `in_congregation`, `in_mosque`, `first_row`, `notes`.
  - **قيد فريد**: `uq_prayer_record_user_date_prayer` على `(user_id, date, prayer)`.
- **`QuranRecord`**: `id`, `user_id`, `date`, `record_type (reading|memorization|revision)`, `status (completed|partial|not_performed|not_recorded)`, `pages_count`, `juz_count`, `from_surah`, `from_ayah`, `to_surah`, `to_ayah`, `notes`.
  - **قيد فريد**: `uq_quran_record_user_date_type` على `(user_id, date, record_type)`.
- **`AdhkarRecord`**: `id`, `user_id`, `date`, `category (morning|evening|after_prayer|sleep|general)`, `status (completed|not_performed|not_recorded)`, `repetitions_count`, `notes`.
  - **قيد فريد**: `uq_adhkar_record_user_date_category` على `(user_id, date, category)`.
- **`HabitRecord`**: `id`, `user_id`, `goal_definition_id`, `date`, `status (completed|partial|not_performed|not_recorded)`, `achieved_value`, `notes`.
  - **قيد فريد**: `uq_habit_record_user_goaldef_date` على `(user_id, goal_definition_id, date)`.

### 3.5 `apps.daily_review`
- **`DailyReview`**: `id`, `user_id`, `group_id (nullable)`, `review_date`, `timezone_used`, `status (pending|reviewed|locked)`, `reflection_note`, `completed_count`, `partial_count`, `not_performed_count`, `unrecorded_count`, `reviewed_at`.
  - **قيد فريد**: `uq_daily_review_user_date` على `(user_id, review_date)`.

### 3.6 `apps.points`
- **`PointTransaction`**: `id`, `user_id`, `event_type`, `points`, `activity_date`, `reference_type`, `reference_id`, `idempotency_key (UNIQUE)`, `description`, `is_voided`.
  - **قيد فحص**: `chk_point_transaction_strictly_positive` يضمن `points > 0`.
- **`Badge`** & **`UserBadge`** (قيد فريد `uq_user_badge` على `(user_id, badge_id)`).

### 3.7 `apps.reminders` & `apps.notifications`
- **`ReminderSource`** & **`Reminder`** (تحقق إلزامي من السورة ورقم الآية للقرآن، ومرجع الحديث ودرجته للسنة).
- **`NotificationPreference`** & **`Notification`** (مع `dedup_key` لمنع تكرار تنبيهات مهلة الـ 12 ساعة).
