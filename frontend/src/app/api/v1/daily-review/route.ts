import { NextResponse } from "next/server";
import { requireAuth } from "@/server/lib/auth";
import { AppError, handleRouteError } from "@/server/lib/http";
import { isValidIsoDate } from "@/server/lib/timezones";
import {
  buildDailyReviewSummary,
  resolveDefaultReviewDate,
} from "@/server/modules/daily-review";
import { getMemberGroupOrThrow } from "@/server/modules/groups";

export async function GET(request: Request) {
  try {
    const user = await requireAuth(request);
    const url = new URL(request.url);
    const groupId = url.searchParams.get("group_id");
    const dateParam = url.searchParams.get("date");

    const group = groupId ? (await getMemberGroupOrThrow(user.id, groupId)).group : null;
    if (dateParam && !isValidIsoDate(dateParam)) {
      throw new AppError("صيغة التاريخ غير صحيحة. استخدم YYYY-MM-DD.", 400);
    }
    const reviewDate =
      dateParam || (await resolveDefaultReviewDate(user.id, user.profile.defaultTimezone, group));

    return NextResponse.json(
      await buildDailyReviewSummary({
        userId: user.id,
        reviewDate,
        fallbackTz: user.profile.defaultTimezone,
        group,
      })
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
