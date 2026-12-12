import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

// ============================================================================
// 1. ACCOUNTS DOMAIN (User, UserProfile, RevokedToken)
// ============================================================================

export const users = pgTable("rafiq_users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: varchar("email", { length: 254 }).notNull().unique(),
  username: varchar("username", { length: 50 }).notNull().unique(),
  fullName: varchar("full_name", { length: 120 }).notNull(),
  passwordHash: text("password_hash").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  isStaff: boolean("is_staff").notNull().default(false),
  dateJoined: timestamp("date_joined", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const userProfiles = pgTable("rafiq_user_profiles", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  bio: varchar("bio", { length: 280 }).notNull().default(""),
  avatarUrl: varchar("avatar_url", { length: 500 }).notNull().default(""),
  defaultTimezone: varchar("default_timezone", { length: 64 })
    .notNull()
    .default("Africa/Cairo"),
  showOnLeaderboard: boolean("show_on_leaderboard").notNull().default(true),
  preferredLanguage: varchar("preferred_language", { length: 10 }).notNull().default("ar"),
  dailyQuranTargetPages: integer("daily_quran_target_pages").notNull().default(2),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const revokedTokens = pgTable(
  "rafiq_revoked_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    jti: varchar("jti", { length: 128 }).notNull().unique(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_rafiq_revoked_jti").on(table.jti)]
);

// ============================================================================
// 2. GROUPS DOMAIN (Group, GroupMembership, GroupInvitation)
// ============================================================================

export const groups = pgTable("rafiq_groups", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 120 }).notNull(),
  description: text("description").notNull().default(""),
  timezone: varchar("timezone", { length: 64 }).notNull().default("Africa/Cairo"),
  inviteCode: varchar("invite_code", { length: 16 }).notNull().unique(),
  enableLeaderboard: boolean("enable_leaderboard").notNull().default(true),
  enableCongregationBonus: boolean("enable_congregation_bonus").notNull().default(true),
  isActive: boolean("is_active").notNull().default(true),
  createdById: uuid("created_by_id")
    .notNull()
    .references(() => users.id, { onDelete: "restrict" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const groupMemberships = pgTable(
  "rafiq_group_memberships",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    role: varchar("role", { length: 16 }).notNull().default("member"), // 'admin' | 'member'
    showInGroupLeaderboard: boolean("show_in_group_leaderboard").notNull().default(true),
    isActive: boolean("is_active").notNull().default(true),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
    leftAt: timestamp("left_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_rafiq_group_membership_user_group").on(table.userId, table.groupId),
    index("idx_rafiq_membership_group_active").on(table.groupId, table.isActive),
  ]
);

export const groupInvitations = pgTable("rafiq_group_invitations", {
  id: uuid("id").defaultRandom().primaryKey(),
  groupId: uuid("group_id")
    .notNull()
    .references(() => groups.id, { onDelete: "cascade" }),
  code: varchar("code", { length: 32 }).notNull().unique(),
  invitedEmail: varchar("invited_email", { length: 254 }).notNull().default(""),
  createdById: uuid("created_by_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  maxUses: integer("max_uses"),
  usesCount: integer("uses_count").notNull().default(0),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  status: varchar("status", { length: 16 }).notNull().default("active"), // 'active' | 'revoked' | 'expired'
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ============================================================================
// 3. GOALS DOMAIN (GoalDefinition, GroupGoal, PersonalGoal)
// ============================================================================

export const goalDefinitions = pgTable("rafiq_goal_definitions", {
  id: uuid("id").defaultRandom().primaryKey(),
  code: varchar("code", { length: 64 }).unique(),
  name: varchar("name", { length: 140 }).notNull(),
  category: varchar("category", { length: 24 }).notNull().default("habit"), // 'prayer' | 'quran' | 'adhkar' | 'habit'
  trackingType: varchar("tracking_type", { length: 24 }).notNull().default("custom"), // 'prayer' | 'quran' | 'adhkar' | 'custom'
  trackingKey: varchar("tracking_key", { length: 64 }).notNull().default(""),
  defaultUnit: varchar("default_unit", { length: 32 }).notNull().default("مرة"),
  defaultTargetValue: integer("default_target_value").notNull().default(1),
  description: text("description").notNull().default(""),
  isSystem: boolean("is_system").notNull().default(false),
  createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const groupGoals = pgTable(
  "rafiq_group_goals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    goalDefinitionId: uuid("goal_definition_id")
      .notNull()
      .references(() => goalDefinitions.id, { onDelete: "restrict" }),
    customTitle: varchar("custom_title", { length: 140 }).notNull().default(""),
    targetValue: integer("target_value").notNull().default(1),
    quranFromPage: integer("quran_from_page"),
    quranToPage: integer("quran_to_page"),
    frequency: varchar("frequency", { length: 16 }).notNull().default("daily"), // 'daily' | 'weekly'
    isMandatory: boolean("is_mandatory").notNull().default(true),
    isActive: boolean("is_active").notNull().default(true),
    effectiveFrom: date("effective_from").notNull(),
    deactivatedAt: timestamp("deactivated_at", { withTimezone: true }),
    createdById: uuid("created_by_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_rafiq_active_group_goal_def")
      .on(table.groupId, table.goalDefinitionId)
      .where(sql`${table.isActive} = true`),
    check(
      "chk_rafiq_group_goal_quran_page_range",
      sql`(${table.quranFromPage} is null and ${table.quranToPage} is null) or (${table.quranFromPage} is not null and ${table.quranToPage} is not null and ${table.quranFromPage} between 1 and 604 and ${table.quranToPage} between 1 and 604 and ${table.quranFromPage} <= ${table.quranToPage})`
    ),
  ]
);

export const personalGoals = pgTable(
  "rafiq_personal_goals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    goalDefinitionId: uuid("goal_definition_id")
      .notNull()
      .references(() => goalDefinitions.id, { onDelete: "restrict" }),
    customTitle: varchar("custom_title", { length: 140 }).notNull().default(""),
    targetValue: integer("target_value").notNull().default(1),
    quranFromPage: integer("quran_from_page"),
    quranToPage: integer("quran_to_page"),
    frequency: varchar("frequency", { length: 16 }).notNull().default("daily"),
    isActive: boolean("is_active").notNull().default(true),
    effectiveFrom: date("effective_from").notNull(),
    deactivatedAt: timestamp("deactivated_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_rafiq_active_personal_goal_def")
      .on(table.userId, table.goalDefinitionId)
      .where(sql`${table.isActive} = true`),
    check(
      "chk_rafiq_personal_goal_quran_page_range",
      sql`(${table.quranFromPage} is null and ${table.quranToPage} is null) or (${table.quranFromPage} is not null and ${table.quranToPage} is not null and ${table.quranFromPage} between 1 and 604 and ${table.quranToPage} between 1 and 604 and ${table.quranFromPage} <= ${table.quranToPage})`
    ),
  ]
);

// ============================================================================
// 4. TRACKING DOMAIN (Personal, NO group_id duplication!)
// ============================================================================

export const prayerRecords = pgTable(
  "rafiq_prayer_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    prayer: varchar("prayer", { length: 16 }).notNull(), // fajr | dhuhr | asr | maghrib | isha
    status: varchar("status", { length: 16 }).notNull().default("not_recorded"), // on_time | late | missed | not_recorded
    inCongregation: boolean("in_congregation").notNull().default(false),
    inMosque: boolean("in_mosque").notNull().default(false),
    firstRow: boolean("first_row").notNull().default(false),
    notes: varchar("notes", { length: 255 }).notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_rafiq_prayer_user_date_prayer").on(table.userId, table.date, table.prayer),
    index("idx_rafiq_prayer_user_date").on(table.userId, table.date),
  ]
);

export const quranRecords = pgTable(
  "rafiq_quran_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    recordType: varchar("record_type", { length: 16 }).notNull().default("reading"), // reading | memorization | revision
    status: varchar("status", { length: 16 }).notNull().default("completed"),
    pagesCount: numeric("pages_count", { precision: 5, scale: 2 }).notNull().default("0.00"),
    juzCount: numeric("juz_count", { precision: 4, scale: 2 }).notNull().default("0.00"),
    fromSurah: varchar("from_surah", { length: 64 }).notNull().default(""),
    fromAyah: integer("from_ayah"),
    toSurah: varchar("to_surah", { length: 64 }).notNull().default(""),
    toAyah: integer("to_ayah"),
    fromPage: integer("from_page"),
    toPage: integer("to_page"),
    notes: varchar("notes", { length: 255 }).notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_rafiq_quran_user_date_type").on(table.userId, table.date, table.recordType),
    index("idx_rafiq_quran_user_date").on(table.userId, table.date),
    check(
      "chk_rafiq_quran_record_page_range",
      sql`(${table.fromPage} is null and ${table.toPage} is null) or (${table.fromPage} is not null and ${table.toPage} is not null and ${table.fromPage} between 1 and 604 and ${table.toPage} between 1 and 604 and ${table.fromPage} <= ${table.toPage})`
    ),
  ]
);

export const adhkarRecords = pgTable(
  "rafiq_adhkar_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    category: varchar("category", { length: 24 }).notNull(), // morning | evening | after_prayer | sleep | general
    status: varchar("status", { length: 16 }).notNull().default("completed"),
    repetitionsCount: integer("repetitions_count"),
    notes: varchar("notes", { length: 255 }).notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_rafiq_adhkar_user_date_cat").on(table.userId, table.date, table.category),
    index("idx_rafiq_adhkar_user_date").on(table.userId, table.date),
  ]
);

export const habitRecords = pgTable(
  "rafiq_habit_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    goalDefinitionId: uuid("goal_definition_id")
      .notNull()
      .references(() => goalDefinitions.id, { onDelete: "restrict" }),
    date: date("date").notNull(),
    status: varchar("status", { length: 16 }).notNull().default("completed"),
    achievedValue: integer("achieved_value").notNull().default(1),
    notes: varchar("notes", { length: 255 }).notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_rafiq_habit_user_def_date").on(
      table.userId,
      table.goalDefinitionId,
      table.date
    ),
    index("idx_rafiq_habit_user_date").on(table.userId, table.date),
  ]
);

// ============================================================================
// 5. DAILY REVIEW DOMAIN
// ============================================================================

export const dailyReviews = pgTable(
  "rafiq_daily_reviews",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    groupId: uuid("group_id").references(() => groups.id, { onDelete: "set null" }),
    reviewDate: date("review_date").notNull(),
    timezoneUsed: varchar("timezone_used", { length: 64 }).notNull().default("Africa/Cairo"),
    status: varchar("status", { length: 16 }).notNull().default("pending"), // pending | reviewed | locked
    reflectionNote: text("reflection_note").notNull().default(""),
    completedCount: integer("completed_count").notNull().default(0),
    partialCount: integer("partial_count").notNull().default(0),
    notPerformedCount: integer("not_performed_count").notNull().default(0),
    unrecordedCount: integer("unrecorded_count").notNull().default(0),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_rafiq_daily_review_user_date").on(table.userId, table.reviewDate),
  ]
);

// ============================================================================
// 6. POINTS & BADGES DOMAIN (Strictly positive XP — ZERO penalties)
// ============================================================================

export const pointTransactions = pgTable(
  "rafiq_point_transactions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    eventType: varchar("event_type", { length: 40 }).notNull(),
    points: integer("points").notNull(),
    activityDate: date("activity_date").notNull(),
    referenceType: varchar("reference_type", { length: 50 }).notNull(),
    referenceId: varchar("reference_id", { length: 64 }).notNull(),
    idempotencyKey: varchar("idempotency_key", { length: 160 }).notNull().unique(),
    description: varchar("description", { length: 200 }).notNull(),
    isVoided: boolean("is_voided").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("chk_rafiq_points_strictly_positive", sql`${table.points} > 0`),
    index("idx_rafiq_points_user_date_void").on(
      table.userId,
      table.activityDate,
      table.isVoided
    ),
  ]
);

export const badges = pgTable("rafiq_badges", {
  id: uuid("id").defaultRandom().primaryKey(),
  code: varchar("code", { length: 64 }).notNull().unique(),
  name: varchar("name", { length: 120 }).notNull(),
  description: text("description").notNull(),
  icon: varchar("icon", { length: 64 }).notNull().default("sparkles"),
  criteriaType: varchar("criteria_type", { length: 40 }).notNull(),
  criteriaThreshold: integer("criteria_threshold").notNull().default(1),
  xpReward: integer("xp_reward").notNull().default(25),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const userBadges = pgTable(
  "rafiq_user_badges",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    badgeId: uuid("badge_id")
      .notNull()
      .references(() => badges.id, { onDelete: "cascade" }),
    earnedAt: timestamp("earned_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("uq_rafiq_user_badge").on(table.userId, table.badgeId)]
);

// ============================================================================
// 7. VERIFIED ISLAMIC REMINDERS DOMAIN
// ============================================================================

export const reminderSources = pgTable("rafiq_reminder_sources", {
  id: uuid("id").defaultRandom().primaryKey(),
  code: varchar("code", { length: 64 }).notNull().unique(),
  name: varchar("name", { length: 150 }).notNull(),
  sourceType: varchar("source_type", { length: 32 }).notNull(), // 'quran' | 'hadith_collection'
  authenticityNote: varchar("authenticity_note", { length: 220 }).notNull().default(""),
  isVerified: boolean("is_verified").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const reminders = pgTable("rafiq_reminders", {
  id: uuid("id").defaultRandom().primaryKey(),
  code: varchar("code", { length: 64 }).notNull().unique(),
  contentType: varchar("content_type", { length: 16 }).notNull(), // 'ayah' | 'hadith'
  topic: varchar("topic", { length: 24 }).notNull(),
  arabicText: text("arabic_text").notNull(),
  sourceId: uuid("source_id")
    .notNull()
    .references(() => reminderSources.id, { onDelete: "restrict" }),
  surahName: varchar("surah_name", { length: 64 }).notNull().default(""),
  ayahNumber: varchar("ayah_number", { length: 32 }).notNull().default(""),
  hadithReference: varchar("hadith_reference", { length: 160 }).notNull().default(""),
  hadithGrade: varchar("hadith_grade", { length: 80 }).notNull().default(""),
  reflectionPrompt: text("reflection_prompt").notNull().default(""),
  isVerified: boolean("is_verified").notNull().default(true),
  isActive: boolean("is_active").notNull().default(true),
  displayOrder: integer("display_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ============================================================================
// 8. NOTIFICATIONS DOMAIN
// ============================================================================

export const notificationPreferences = pgTable("rafiq_notification_preferences", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  enableAll: boolean("enable_all").notNull().default(true),
  dailyReviewReminder: boolean("daily_review_reminder").notNull().default(true),
  dailyReviewReminderTime: varchar("daily_review_reminder_time", { length: 8 })
    .notNull()
    .default("21:30:00"),
  gracePeriodWarning: boolean("grace_period_warning").notNull().default(true),
  goalReminders: boolean("goal_reminders").notNull().default(true),
  groupUpdates: boolean("group_updates").notNull().default(true),
  motivationalReminders: boolean("motivational_reminders").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const notifications = pgTable(
  "rafiq_notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    recipientId: uuid("recipient_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    notificationType: varchar("notification_type", { length: 32 }).notNull(),
    title: varchar("title", { length: 160 }).notNull(),
    body: text("body").notNull(),
    groupId: uuid("group_id").references(() => groups.id, { onDelete: "cascade" }),
    actionUrl: varchar("action_url", { length: 255 }).notNull().default(""),
    dedupKey: varchar("dedup_key", { length: 160 }).notNull().default(""),
    isRead: boolean("is_read").notNull().default(false),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_rafiq_notif_recipient_read").on(table.recipientId, table.isRead)]
);

// ============================================================================
// 9. OFFLINE SYNC ENGINE DOMAIN (Monotonic Revisions, Outbox Receipts, Synced State)
// ============================================================================

export const userSyncCounters = pgTable("rafiq_user_sync_counters", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  lastRevision: integer("last_revision").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const userDataEntries = pgTable(
  "rafiq_user_data_entries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    key: varchar("key", { length: 160 }).notNull(),
    value: jsonb("value"),
    isDeleted: boolean("is_deleted").notNull().default(false),
    serverRevision: integer("server_revision").notNull(),
    clientUpdatedAt: timestamp("client_updated_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_rafiq_user_data_user_key").on(table.userId, table.key),
    index("idx_rafiq_user_data_user_rev").on(table.userId, table.serverRevision),
  ]
);

export const offlineHabitEntries = pgTable(
  "rafiq_offline_habit_entries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    goalKey: varchar("goal_key", { length: 120 }).notNull(),
    date: date("date").notNull(),
    completed: boolean("completed").notNull().default(false),
    achievedValue: integer("achieved_value").notNull().default(0),
    notes: varchar("notes", { length: 255 }).notNull().default(""),
    serverRevision: integer("server_revision").notNull(),
    clientUpdatedAt: timestamp("client_updated_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_rafiq_offline_habit_user_goal_date").on(
      table.userId,
      table.goalKey,
      table.date
    ),
    index("idx_rafiq_offline_habit_user_rev").on(table.userId, table.serverRevision),
  ]
);

export const syncReceipts = pgTable(
  "rafiq_sync_receipts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    idempotencyKey: varchar("idempotency_key", { length: 220 }).notNull(),
    entity: varchar("entity", { length: 64 }).notNull(),
    entityId: varchar("entity_id", { length: 160 }).notNull(),
    operation: varchar("operation", { length: 24 }).notNull(),
    serverRevision: integer("server_revision").notNull(),
    responseSnapshot: jsonb("response_snapshot"),
    processedAt: timestamp("processed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_rafiq_sync_receipt_user_idem").on(table.userId, table.idempotencyKey),
    index("idx_rafiq_sync_receipt_processed").on(table.userId, table.processedAt),
  ]
);
