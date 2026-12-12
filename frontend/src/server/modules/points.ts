import { and, desc, eq, gte, inArray, lte, ne, sql } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { addDays, getLocalToday } from "@/server/lib/timezones";
import { listUserActiveGroupTimezones } from "./groups";
import { createNotification } from "./notifications";

export const ETHICAL_DISCLAIMER =
  "النقاط والترتيب أدوات تحفيزية وتنظيمية فقط للتعاون على الاستمرار، ولا تمثل بأي حال مقياسًا للتقوى أو الإخلاص أو قبول العمل عند الله.";

export const XP_VALUES: Record<string, { label: string; points: number }> = {
  prayer_on_time: { label: "أداء الصلاة في وقتها", points: 20 },
  prayer_late: { label: "أداء الصلاة متأخرة", points: 10 },
  prayer_congregation_bonus: { label: "مكافأة صلاة الجماعة", points: 10 },
  quran_wird: { label: "إتمام الورد القرآني", points: 15 },
  quran_memorization: { label: "حفظ جديد من القرآن", points: 20 },
  quran_revision: { label: "مراجعة المحفوظ من القرآن", points: 15 },
  adhkar_completed: { label: "إتمام ورد الأذكار", points: 10 },
  habit_completed: { label: "إتمام هدف أو عادة إضافية", points: 10 },
  daily_review_completed: { label: "إتمام المراجعة اليومية", points: 15 },
  badge_earned: { label: "الحصول على شارة استمرارية", points: 25 },
};

export function getXpRulesCatalog() {
  return {
    principle: ETHICAL_DISCLAIMER,
    no_penalties_policy: "لا يتم خصم أي نقاط عقابًا على عدم أداء عبادة أو عدم تسجيلها.",
    rules: Object.entries(XP_VALUES).map(([event_type, info]) => ({
      event_type,
      label: info.label,
      points: info.points,
    })),
  };
}

export async function upsertOrVoidPointTx(params: {
  userId: string;
  idempotencyKey: string;
  shouldBeActive: boolean;
  eventType: string;
  points: number;
  activityDate: string;
  referenceType: string;
  referenceId: string;
  description: string;
}) {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(schema.pointTransactions)
    .where(eq(schema.pointTransactions.idempotencyKey, params.idempotencyKey))
    .limit(1);

  if (params.shouldBeActive) {
    if (existing) {
      if (
        existing.eventType !== params.eventType ||
        existing.points !== params.points ||
        existing.isVoided ||
        existing.description !== params.description
      ) {
        await db
          .update(schema.pointTransactions)
          .set({
            eventType: params.eventType,
            points: params.points,
            isVoided: false,
            description: params.description,
            updatedAt: new Date(),
          })
          .where(eq(schema.pointTransactions.id, existing.id));
      }
      return;
    }
    await db.insert(schema.pointTransactions).values({
      userId: params.userId,
      eventType: params.eventType,
      points: params.points,
      activityDate: params.activityDate,
      referenceType: params.referenceType,
      referenceId: params.referenceId,
      idempotencyKey: params.idempotencyKey,
      description: params.description,
      isVoided: false,
    });
    return;
  }

  if (existing && !existing.isVoided) {
    await db
      .update(schema.pointTransactions)
      .set({ isVoided: true, updatedAt: new Date() })
      .where(eq(schema.pointTransactions.id, existing.id));
  }
}

export async function evaluateAndAwardBadges(userId: string, fallbackTz = "Africa/Cairo") {
  const db = getDb();
  const earnedRows = await db
    .select({ badgeId: schema.userBadges.badgeId })
    .from(schema.userBadges)
    .where(eq(schema.userBadges.userId, userId));
  const earnedIds = new Set(earnedRows.map((r) => r.badgeId));

  const allBadges = await db
    .select()
    .from(schema.badges)
    .where(eq(schema.badges.isActive, true));
  const candidates = allBadges.filter((b) => !earnedIds.has(b.id));
  if (candidates.length === 0) return;

  const prayers = await db
    .select()
    .from(schema.prayerRecords)
    .where(
      and(
        eq(schema.prayerRecords.userId, userId),
        inArray(schema.prayerRecords.status, ["on_time", "late"])
      )
    );
  const prayersPerformed = prayers.length;
  const congregationCount = prayers.filter((p) => p.inCongregation || p.inMosque).length;

  const quranRows = await db
    .select({ pagesCount: schema.quranRecords.pagesCount })
    .from(schema.quranRecords)
    .where(
      and(
        eq(schema.quranRecords.userId, userId),
        inArray(schema.quranRecords.status, ["completed", "partial"])
      )
    );
  const quranPages = quranRows.reduce((acc, r) => acc + Number(r.pagesCount || 0), 0);

  const adhkarRows = await db
    .select({ id: schema.adhkarRecords.id })
    .from(schema.adhkarRecords)
    .where(
      and(eq(schema.adhkarRecords.userId, userId), eq(schema.adhkarRecords.status, "completed"))
    );

  const reviewRows = await db
    .select({ id: schema.dailyReviews.id })
    .from(schema.dailyReviews)
    .where(
      and(eq(schema.dailyReviews.userId, userId), eq(schema.dailyReviews.status, "reviewed"))
    );

  const totalActivities =
    prayersPerformed + adhkarRows.length + reviewRows.length + (quranPages > 0 ? 1 : 0);

  const metrics: Record<string, number> = {
    first_activity: totalActivities,
    prayers_logged_count: prayersPerformed,
    congregation_count: congregationCount,
    quran_total_pages: quranPages,
    adhkar_completed_count: adhkarRows.length,
    daily_reviews_count: reviewRows.length,
  };

  const today = getLocalToday(fallbackTz);

  for (const badge of candidates) {
    if ((metrics[badge.criteriaType] ?? 0) >= badge.criteriaThreshold) {
      const inserted = await db
        .insert(schema.userBadges)
        .values({ userId, badgeId: badge.id })
        .onConflictDoNothing()
        .returning();
      if (inserted.length > 0) {
        if (badge.xpReward > 0) {
          await upsertOrVoidPointTx({
            userId,
            idempotencyKey: `${userId}:badge:${badge.code}`,
            shouldBeActive: true,
            eventType: "badge_earned",
            points: badge.xpReward,
            activityDate: today,
            referenceType: "badge",
            referenceId: badge.id,
            description: `شارة استمرارية: ${badge.name}`,
          });
        }
        await createNotification({
          recipientId: userId,
          notificationType: "badge_earned",
          title: `إنجاز جديد: ${badge.name}`,
          body: `${badge.description} — نسأل الله لك الثبات والقبول.`,
        });
      }
    }
  }
}

export async function getUserPointsSummary(
  userId: string,
  showOnLeaderboard: boolean,
  fallbackTz: string
) {
  const db = getDb();
  const groupTzs = await listUserActiveGroupTimezones(userId);
  const effTz = groupTzs[0] || fallbackTz || "Africa/Cairo";
  const today = getLocalToday(effTz);
  const weekStart = addDays(today, -6);
  const monthStart = `${today.slice(0, 7)}-01`;

  const txs = await db
    .select()
    .from(schema.pointTransactions)
    .where(
      and(eq(schema.pointTransactions.userId, userId), eq(schema.pointTransactions.isVoided, false))
    )
    .orderBy(desc(schema.pointTransactions.activityDate), desc(schema.pointTransactions.createdAt));

  let totalXp = 0;
  let todayXp = 0;
  let weeklyXp = 0;
  let monthlyXp = 0;

  for (const tx of txs) {
    totalXp += tx.points;
    if (tx.activityDate === today) todayXp += tx.points;
    if (tx.activityDate >= weekStart && tx.activityDate <= today) weeklyXp += tx.points;
    if (tx.activityDate >= monthStart && tx.activityDate <= today) monthlyXp += tx.points;
  }

  const earnedRows = await db
    .select({
      earnedAt: schema.userBadges.earnedAt,
      badge: schema.badges,
    })
    .from(schema.userBadges)
    .innerJoin(schema.badges, eq(schema.userBadges.badgeId, schema.badges.id))
    .where(eq(schema.userBadges.userId, userId))
    .orderBy(desc(schema.userBadges.earnedAt));

  const earnedIds = new Set(earnedRows.map((r) => r.badge.id));
  const allBadges = await db
    .select()
    .from(schema.badges)
    .where(eq(schema.badges.isActive, true));

  return {
    total_xp: totalXp,
    today_xp: todayXp,
    weekly_xp: weeklyXp,
    monthly_xp: monthlyXp,
    show_on_leaderboard: showOnLeaderboard,
    earned_badges: earnedRows.map((r) => ({
      code: r.badge.code,
      name: r.badge.name,
      description: r.badge.description,
      icon: r.badge.icon,
      xp_reward: r.badge.xpReward,
      earned_at: r.earnedAt.toISOString(),
    })),
    available_badges: allBadges.map((b) => ({
      code: b.code,
      name: b.name,
      description: b.description,
      icon: b.icon,
      xp_reward: b.xpReward,
      is_earned: earnedIds.has(b.id),
    })),
    recent_transactions: txs.slice(0, 30).map((tx) => ({
      id: tx.id,
      event_type: tx.eventType,
      event_type_display: XP_VALUES[tx.eventType]?.label || tx.eventType,
      points: tx.points,
      activity_date: tx.activityDate,
      description: tx.description,
      created_at: tx.createdAt.toISOString(),
    })),
    ethical_notice: ETHICAL_DISCLAIMER,
  };
}

export async function buildGroupLeaderboard(params: {
  group: typeof schema.groups.$inferSelect;
  period: "daily" | "weekly" | "monthly";
  requestingUserId: string;
}) {
  const { group, period, requestingUserId } = params;
  if (!group.enableLeaderboard) {
    return {
      group_id: group.id,
      enabled: false,
      period,
      entries: [],
      ethical_notice: ETHICAL_DISCLAIMER,
      detail: "لوحة الترتيب غير مفعلة في هذه المجموعة.",
    };
  }

  const db = getDb();
  const today = getLocalToday(group.timezone);
  const startDate =
    period === "daily"
      ? today
      : period === "monthly"
      ? `${today.slice(0, 7)}-01`
      : addDays(today, -6);

  const memberRows = await db
    .select({
      membership: schema.groupMemberships,
      user: schema.users,
      profile: schema.userProfiles,
    })
    .from(schema.groupMemberships)
    .innerJoin(schema.users, eq(schema.groupMemberships.userId, schema.users.id))
    .leftJoin(schema.userProfiles, eq(schema.users.id, schema.userProfiles.userId))
    .where(
      and(
        eq(schema.groupMemberships.groupId, group.id),
        eq(schema.groupMemberships.isActive, true)
      )
    );

  const optedIn: typeof memberRows = [];
  let hiddenCount = 0;
  for (const row of memberRows) {
    const globalOpt = row.profile ? row.profile.showOnLeaderboard : true;
    if (globalOpt && row.membership.showInGroupLeaderboard) {
      optedIn.push(row);
    } else {
      hiddenCount += 1;
    }
  }

  const optedInIds = optedIn.map((r) => r.user.id);
  const xpMap: Record<string, number> = {};
  const badgeMap: Record<string, number> = {};

  if (optedInIds.length > 0) {
    const conditions = [
      inArray(schema.pointTransactions.userId, optedInIds),
      eq(schema.pointTransactions.isVoided, false),
      gte(schema.pointTransactions.activityDate, startDate),
      lte(schema.pointTransactions.activityDate, today),
    ];
    if (!group.enableCongregationBonus) {
      conditions.push(ne(schema.pointTransactions.eventType, "prayer_congregation_bonus"));
    }

    const xpRows = await db
      .select({
        userId: schema.pointTransactions.userId,
        total: sql<number>`coalesce(sum(${schema.pointTransactions.points}), 0)::int`,
      })
      .from(schema.pointTransactions)
      .where(and(...conditions))
      .groupBy(schema.pointTransactions.userId);
    for (const r of xpRows) xpMap[r.userId] = Number(r.total);

    const badgeRows = await db
      .select({
        userId: schema.userBadges.userId,
        cnt: sql<number>`count(*)::int`,
      })
      .from(schema.userBadges)
      .where(inArray(schema.userBadges.userId, optedInIds))
      .groupBy(schema.userBadges.userId);
    for (const r of badgeRows) badgeMap[r.userId] = Number(r.cnt);
  }

  const entries = optedIn
    .map((r) => ({
      rank: 0,
      user_id: r.user.id,
      username: r.user.username,
      full_name: r.user.fullName,
      is_me: r.user.id === requestingUserId,
      xp: xpMap[r.user.id] ?? 0,
      badges_count: badgeMap[r.user.id] ?? 0,
    }))
    .sort((a, b) => b.xp - a.xp || a.full_name.localeCompare(b.full_name, "ar"))
    .map((entry, idx) => ({ ...entry, rank: idx + 1 }));

  return {
    group_id: group.id,
    group_name: group.name,
    timezone: group.timezone,
    enabled: true,
    period,
    date_range: { start_date: startDate, end_date: today },
    participants_count: entries.length,
    hidden_members_count: hiddenCount,
    entries,
    ethical_notice: ETHICAL_DISCLAIMER,
  };
}
