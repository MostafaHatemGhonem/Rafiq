import { NextResponse } from "next/server";
import { requireAuth } from "@/server/lib/auth";
import { AppError, handleRouteError } from "@/server/lib/http";
import { isValidIsoDate } from "@/server/lib/timezones";
import { getMemberGroupOrThrow } from "@/server/modules/groups";
import {
  buildUserDayTrackingSnapshot,
  resolveDefaultTodayForUser,
} from "@/server/modules/tracking";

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
    const targetDate =
      dateParam || (await resolveDefaultTodayForUser(user.id, user.profile.defaultTimezone, group));

    const snap = await buildUserDayTrackingSnapshot({
      userId: user.id,
      targetDate,
      fallbackTz: user.profile.defaultTimezone,
      group,
    });

    return NextResponse.json({
      date: snap.date,
      window: snap.window,
      prayers: snap.prayers,
      quran: snap.quran,
      adhkar: snap.adhkar,
      habits: snap.habits,
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
