import { and, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/server/db";

const TYPE_LABELS: Record<string, string> = {
  daily_review: "المراجعة اليومية",
  grace_period: "تنبيه مهلة التسجيل",
  goal_reminder: "تذكير بالأهداف والورد",
  group_invite: "تحديثات المجموعات والدعوات",
  group_goal: "هدف مشترك جديد",
  badge_earned: "شارة استمرارية جديدة",
  islamic_reminder: "تذكير إيماني",
};

export async function ensureNotificationPreferences(userId: string) {
  const db = getDb();
  let [prefs] = await db
    .select()
    .from(schema.notificationPreferences)
    .where(eq(schema.notificationPreferences.userId, userId))
    .limit(1);
  if (!prefs) {
    [prefs] = await db
      .insert(schema.notificationPreferences)
      .values({ userId })
      .returning();
  }
  return prefs;
}

function prefAllowsType(
  prefs: typeof schema.notificationPreferences.$inferSelect,
  notificationType: string
): boolean {
  if (!prefs.enableAll) return false;
  switch (notificationType) {
    case "daily_review":
      return prefs.dailyReviewReminder;
    case "grace_period":
      return prefs.gracePeriodWarning;
    case "goal_reminder":
      return prefs.goalReminders;
    case "group_invite":
    case "group_goal":
      return prefs.groupUpdates;
    case "badge_earned":
    case "islamic_reminder":
      return prefs.motivationalReminders;
    default:
      return true;
  }
}

export async function createNotification(params: {
  recipientId: string;
  notificationType: string;
  title: string;
  body: string;
  groupId?: string | null;
  actionUrl?: string;
  dedupKey?: string;
}) {
  const db = getDb();
  const prefs = await ensureNotificationPreferences(params.recipientId);
  if (!prefAllowsType(prefs, params.notificationType)) return null;

  if (params.dedupKey) {
    const existing = await db
      .select({ id: schema.notifications.id })
      .from(schema.notifications)
      .where(
        and(
          eq(schema.notifications.recipientId, params.recipientId),
          eq(schema.notifications.dedupKey, params.dedupKey)
        )
      )
      .limit(1);
    if (existing.length > 0) return null;
  }

  const [created] = await db
    .insert(schema.notifications)
    .values({
      recipientId: params.recipientId,
      notificationType: params.notificationType,
      title: params.title,
      body: params.body,
      groupId: params.groupId ?? null,
      actionUrl: params.actionUrl ?? "",
      dedupKey: params.dedupKey ?? "",
    })
    .returning();
  return created;
}

export function serializeNotification(row: typeof schema.notifications.$inferSelect) {
  return {
    id: row.id,
    notification_type: row.notificationType,
    notification_type_display: TYPE_LABELS[row.notificationType] || row.notificationType,
    title: row.title,
    body: row.body,
    group: row.groupId,
    action_url: row.actionUrl,
    is_read: row.isRead,
    read_at: row.readAt ? row.readAt.toISOString() : null,
    created_at: row.createdAt.toISOString(),
  };
}

export function serializeNotificationPrefs(
  row: typeof schema.notificationPreferences.$inferSelect
) {
  return {
    enable_all: row.enableAll,
    daily_review_reminder: row.dailyReviewReminder,
    daily_review_reminder_time: row.dailyReviewReminderTime,
    grace_period_warning: row.gracePeriodWarning,
    goal_reminders: row.goalReminders,
    group_updates: row.groupUpdates,
    motivational_reminders: row.motivationalReminders,
    updated_at: row.updatedAt.toISOString(),
  };
}

export async function listUserNotifications(userId: string, unreadOnly = false) {
  const db = getDb();
  const allRows = await db
    .select()
    .from(schema.notifications)
    .where(eq(schema.notifications.recipientId, userId))
    .orderBy(desc(schema.notifications.createdAt))
    .limit(50);

  const unreadCount = allRows.filter((r) => !r.isRead).length;
  const filtered = unreadOnly ? allRows.filter((r) => !r.isRead) : allRows;
  return {
    unread_count: unreadCount,
    results: filtered.map(serializeNotification),
  };
}
