import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb, schema } from "@/server/db";
import { requireAuth } from "@/server/lib/auth";
import { AppError, handleRouteError } from "@/server/lib/http";
import {
  addDays,
  getDateWindowStatus,
  getLocalToday,
  isValidIsoDate,
} from "@/server/lib/timezones";
import { evaluateGroupGoalsAggregateProgress } from "@/server/modules/goals";
import { getMemberGroupOrThrow } from "@/server/modules/groups";
import { getGroupAggregateActivityMetrics } from "@/server/modules/tracking";

export async function GET(
  request: Request,
  ctx: { params: Promise<{ groupId: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { groupId } = await ctx.params;
    const { group } = await getMemberGroupOrThrow(user.id, groupId);

    const url = new URL(request.url);
    const dateParam = url.searchParams.get("date");
    if (dateParam && !isValidIsoDate(dateParam)) {
      throw new AppError("صيغة التاريخ غير صحيحة. استخدم YYYY-MM-DD.", 400);
    }
    const effectiveDate = dateParam || getLocalToday(group.timezone);
    const window = getDateWindowStatus(effectiveDate, group.timezone);

    const db = getDb();
    const memberRows = await db
      .select({ userId: schema.groupMemberships.userId })
      .from(schema.groupMemberships)
      .where(
        and(
          eq(schema.groupMemberships.groupId, group.id),
          eq(schema.groupMemberships.isActive, true)
        )
      );
    const memberIds = memberRows.map((m) => m.userId);
    const totalMembers = memberIds.length;
    const weekStart = addDays(effectiveDate, -6);

    const [sharedGoalsSummary, activityMetrics, weeklyMetrics] = await Promise.all([
      evaluateGroupGoalsAggregateProgress({ group, memberIds, targetDate: effectiveDate }),
      getGroupAggregateActivityMetrics(memberIds, effectiveDate),
      getGroupAggregateActivityMetrics(memberIds, effectiveDate, weekStart),
    ]);

    return NextResponse.json({
      group_id: group.id,
      group_name: group.name,
      timezone: group.timezone,
      date: effectiveDate,
      window,
      members_count: totalMembers,
      active_recorders_today: activityMetrics.active_recorders_count,
      participation_rate_percent:
        totalMembers > 0
          ? Math.round((activityMetrics.active_recorders_count / totalMembers) * 1000) / 10
          : 0,
      aggregate_prayers_completed_rate_percent: activityMetrics.prayers_completion_rate_percent,
      aggregate_quran_pages_today: activityMetrics.total_quran_pages,
      shared_goals_progress: sharedGoalsSummary.goals,
      overall_shared_goals_completion_percent: sharedGoalsSummary.overall_completion_percent,
      weekly_summary: {
        start_date: weekStart,
        end_date: effectiveDate,
        prayers_completion_rate_percent: weeklyMetrics.prayers_completion_rate_percent,
        total_quran_pages: weeklyMetrics.total_quran_pages,
      },
      privacy_notice:
        "تُعرض مؤشرات الإنجاز بصورة جماعية فقط تحفيزًا على الطاعة، دون إظهار أي تفاصيل عن الصلوات غير المسجلة أو جوانب التقصير الفردية لأي عضو.",
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
