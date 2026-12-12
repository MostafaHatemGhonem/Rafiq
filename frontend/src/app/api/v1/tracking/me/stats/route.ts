import { NextResponse } from "next/server";
import { requireAuth } from "@/server/lib/auth";
import { handleRouteError } from "@/server/lib/http";
import { getMemberGroupOrThrow } from "@/server/modules/groups";
import { getUserPrivateStats, resolveDefaultTodayForUser } from "@/server/modules/tracking";

export async function GET(request: Request) {
  try {
    const user = await requireAuth(request);
    const url = new URL(request.url);
    const groupId = url.searchParams.get("group_id");
    const days = Number(url.searchParams.get("days") || "7") || 7;
    const group = groupId ? (await getMemberGroupOrThrow(user.id, groupId)).group : null;
    const endDate = await resolveDefaultTodayForUser(user.id, user.profile.defaultTimezone, group);
    return NextResponse.json(await getUserPrivateStats(user.id, endDate, days));
  } catch (err) {
    return handleRouteError(err);
  }
}
