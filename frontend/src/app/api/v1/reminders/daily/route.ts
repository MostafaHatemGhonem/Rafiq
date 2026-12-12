import { NextResponse } from "next/server";
import { optionalAuth } from "@/server/lib/auth";
import { handleRouteError } from "@/server/lib/http";
import { getLocalToday } from "@/server/lib/timezones";
import { getMemberGroupOrThrow, listUserActiveGroupTimezones } from "@/server/modules/groups";
import { getDailyReminder } from "@/server/modules/reminders";

export async function GET(request: Request) {
  try {
    const user = await optionalAuth(request);
    const url = new URL(request.url);
    const groupId = url.searchParams.get("group_id");
    let tzName = "Africa/Cairo";

    if (user) {
      if (groupId) {
        try {
          const { group } = await getMemberGroupOrThrow(user.id, groupId);
          tzName = group.timezone;
        } catch {
          tzName = user.profile.defaultTimezone || "Africa/Cairo";
        }
      } else {
        const groupTzs = await listUserActiveGroupTimezones(user.id);
        tzName = groupTzs[0] || user.profile.defaultTimezone || "Africa/Cairo";
      }
    }

    const today = getLocalToday(tzName);
    const reminder = await getDailyReminder(today);
    return NextResponse.json({
      date: today,
      timezone: tzName,
      reminder,
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
