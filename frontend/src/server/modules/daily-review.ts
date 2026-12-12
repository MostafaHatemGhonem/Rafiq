import { and, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { addDays, getLocalParts } from "@/server/lib/timezones";
import { buildUserDailyGoalsChecklist } from "./goals";
import { listUserActiveGroupTimezones } from "./groups";
import { evaluateAndAwardBadges, upsertOrVoidPointTx, XP_VALUES } from "./points";
import {
  assertDateEditableForUser,
  buildUserDayTrackingSnapshot,
  resolveUserDateWindow,
} from "./tracking";

const STATUS_LABELS: Record<string, string> = {
  pending: "قيد المراجعة",
  reviewed: "تمت المراجعة",
  locked: "مغلقة (للقراءة فقط)",
};

export async function resolveDefaultReviewDate(
  userId: string,
  fallbackTz: string,
  group?: typeof schema.groups.$inferSelect | null
): Promise<string> {
  const effTz = group
    ? group.timezone
    : (await listUserActiveGroupTimezones(userId))[0] || fallbackTz || "Africa/Cairo";
  const parts = getLocalParts(effTz);
  if (parts.hour < 12) {
    const yesterday = addDays(parts.dateStr, -1);
    const db = getDb();
    const existing = await db
      .select({ id: schema.dailyReviews.id })
      .from(schema.dailyReviews)
      .where(
        and(
          eq(schema.dailyReviews.userId, userId),
          eq(schema.dailyReviews.reviewDate, yesterday),
          eq(schema.dailyReviews.status, "reviewed")
        )
      )
      .limit(1);
    if (existing.length === 0) return yesterday;
  }
  return parts.dateStr;
}

export async function buildDailyReviewSummary(params: {
  userId: string;
  reviewDate: string;
  fallbackTz: string;
  group?: typeof schema.groups.$inferSelect | null;
}) {
  const db = getDb();
  const [window, snapshot, checklist, reviewRows] = await Promise.all([
    resolveUserDateWindow({
      userId: params.userId,
      targetDate: params.reviewDate,
      fallbackTz: params.fallbackTz,
      group: params.group,
    }),
    buildUserDayTrackingSnapshot({
      userId: params.userId,
      targetDate: params.reviewDate,
      fallbackTz: params.fallbackTz,
      group: params.group,
    }),
    buildUserDailyGoalsChecklist({
      userId: params.userId,
      targetDate: params.reviewDate,
      fallbackTz: params.fallbackTz,
      group: params.group,
    }),
    db
      .select()
      .from(schema.dailyReviews)
      .where(
        and(
          eq(schema.dailyReviews.userId, params.userId),
          eq(schema.dailyReviews.reviewDate, params.reviewDate)
        )
      )
      .limit(1),
  ]);

  const completedItems: Record<string, unknown>[] = [];
  const partialItems: Record<string, unknown>[] = [];
  const unrecordedItems: Record<string, unknown>[] = [];
  const notPerformedItems: Record<string, unknown>[] = [];

  for (const p of snapshot.prayers) {
    const item = {
      category: "prayer",
      key: p.prayer,
      title: `صلاة ${p.prayer_display}`,
      status: p.status,
      status_display: p.status_display,
    };
    if (p.status === "on_time" || p.status === "late") completedItems.push(item);
    else if (p.status === "missed") notPerformedItems.push(item);
    else unrecordedItems.push(item);
  }

  for (const q of snapshot.quran) {
    const item = {
      category: "quran",
      key: q.record_type,
      title: q.record_type_display,
      status: q.status,
      status_display: q.status_display,
      pages_count: q.pages_count,
    };
    if (q.status === "completed") completedItems.push(item);
    else if (q.status === "partial") partialItems.push(item);
    else if (q.status === "not_performed") notPerformedItems.push(item);
    else unrecordedItems.push(item);
  }

  for (const a of snapshot.adhkar) {
    const item = {
      category: "adhkar",
      key: a.category,
      title: a.category_display,
      status: a.status,
      status_display: a.status_display,
    };
    if (a.status === "completed") completedItems.push(item);
    else if (a.status === "not_performed") notPerformedItems.push(item);
    else unrecordedItems.push(item);
  }

  const seenCustom = new Set<string>();
  for (const g of [...checklist.group_goals, ...checklist.personal_goals]) {
    if (g.tracking_type !== "custom" || seenCustom.has(g.goal_definition_id)) continue;
    seenCustom.add(g.goal_definition_id);
    const item = {
      category: "custom_goal",
      key: g.goal_definition_id,
      title: g.title,
      scope: g.scope,
      status: g.status,
      achieved_value: g.achieved_value,
      target_value: g.target_value,
    };
    if (g.status === "completed") completedItems.push(item);
    else if (g.status === "partial") partialItems.push(item);
    else if (g.status === "not_performed") notPerformedItems.push(item);
    else unrecordedItems.push(item);
  }

  const reviewRecord = reviewRows[0] ?? null;
  const effectiveStatus =
    window.is_read_only && (!reviewRecord || reviewRecord.status === "pending")
      ? "locked"
      : reviewRecord?.status ?? "pending";

  return {
    review_date: params.reviewDate,
    window,
    review_record: {
      id: reviewRecord ? reviewRecord.id : null,
      status: effectiveStatus,
      reflection_note: reviewRecord ? reviewRecord.reflectionNote : "",
      reviewed_at: reviewRecord?.reviewedAt ? reviewRecord.reviewedAt.toISOString() : null,
    },
    counts: {
      completed: completedItems.length,
      partial: partialItems.length,
      unrecorded: unrecordedItems.length,
      not_performed: notPerformedItems.length,
      total_items:
        completedItems.length +
        partialItems.length +
        unrecordedItems.length +
        notPerformedItems.length,
    },
    completed_items: completedItems,
    partial_items: partialItems,
    unrecorded_items: unrecordedItems,
    not_performed_items: notPerformedItems,
    goals_overview: checklist,
    guidance_note:
      "الأنشطة «غير المسجلة» لا تُحتسب تقصيرًا؛ يمكنك استكمال تسجيلها ما دامت مهلة الـ 12 ساعة مفتوحة. هذا الملخص خاص بك وحدك ولا يظهر لأي عضو في المجموعة.",
  };
}

export async function completeDailyReview(params: {
  userId: string;
  reviewDate: string;
  fallbackTz: string;
  reflectionNote?: string;
  group?: typeof schema.groups.$inferSelect | null;
}) {
  const window = await assertDateEditableForUser({
    userId: params.userId,
    targetDate: params.reviewDate,
    fallbackTz: params.fallbackTz,
    group: params.group,
  });

  const summary = await buildDailyReviewSummary(params);
  const db = getDb();
  const now = new Date();
  const [review] = await db
    .insert(schema.dailyReviews)
    .values({
      userId: params.userId,
      groupId: params.group?.id ?? null,
      reviewDate: params.reviewDate,
      timezoneUsed: window.timezone,
      status: "reviewed",
      reflectionNote: (params.reflectionNote || "").trim(),
      completedCount: summary.counts.completed,
      partialCount: summary.counts.partial,
      notPerformedCount: summary.counts.not_performed,
      unrecordedCount: summary.counts.unrecorded,
      reviewedAt: now,
    })
    .onConflictDoUpdate({
      target: [schema.dailyReviews.userId, schema.dailyReviews.reviewDate],
      set: {
        groupId: params.group?.id ?? null,
        timezoneUsed: window.timezone,
        status: "reviewed",
        reflectionNote: (params.reflectionNote || "").trim(),
        completedCount: summary.counts.completed,
        partialCount: summary.counts.partial,
        notPerformedCount: summary.counts.not_performed,
        unrecordedCount: summary.counts.unrecorded,
        reviewedAt: now,
        updatedAt: now,
      },
    })
    .returning();

  await upsertOrVoidPointTx({
    userId: params.userId,
    idempotencyKey: `${params.userId}:daily_review:${params.reviewDate}`,
    shouldBeActive: true,
    eventType: "daily_review_completed",
    points: XP_VALUES.daily_review_completed.points,
    activityDate: params.reviewDate,
    referenceType: "daily_review",
    referenceId: review.id,
    description: `إتمام المراجعة اليومية (${params.reviewDate})`,
  });

  await evaluateAndAwardBadges(params.userId, params.fallbackTz);
  return buildDailyReviewSummary(params);
}

export async function listDailyReviewHistory(userId: string) {
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.dailyReviews)
    .where(eq(schema.dailyReviews.userId, userId))
    .orderBy(desc(schema.dailyReviews.reviewDate))
    .limit(60);

  return rows.map((r) => ({
    id: r.id,
    review_date: r.reviewDate,
    timezone_used: r.timezoneUsed,
    status: r.status,
    status_display: STATUS_LABELS[r.status] || r.status,
    reflection_note: r.reflectionNote,
    completed_count: r.completedCount,
    partial_count: r.partialCount,
    not_performed_count: r.notPerformedCount,
    unrecorded_count: r.unrecordedCount,
    reviewed_at: r.reviewedAt ? r.reviewedAt.toISOString() : null,
  }));
}
