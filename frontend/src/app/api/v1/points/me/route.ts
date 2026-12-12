import { NextResponse } from "next/server";
import { requireAuth } from "@/server/lib/auth";
import { handleRouteError } from "@/server/lib/http";
import { getUserPointsSummary } from "@/server/modules/points";

export async function GET(request: Request) {
  try {
    const user = await requireAuth(request);
    return NextResponse.json(
      await getUserPointsSummary(
        user.id,
        user.profile.showOnLeaderboard,
        user.profile.defaultTimezone
      )
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
