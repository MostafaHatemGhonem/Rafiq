import { NextResponse } from "next/server";
import { requireAuth } from "@/server/lib/auth";
import { AppError, handleRouteError } from "@/server/lib/http";
import { getMemberGroupOrThrow } from "@/server/modules/groups";
import { buildGroupLeaderboard } from "@/server/modules/points";

export async function GET(
  request: Request,
  ctx: { params: Promise<{ groupId: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { groupId } = await ctx.params;
    const { group } = await getMemberGroupOrThrow(user.id, groupId);

    const url = new URL(request.url);
    const period = (url.searchParams.get("period") || "weekly").toLowerCase();
    if (period !== "daily" && period !== "weekly" && period !== "monthly") {
      throw new AppError("الفترة يجب أن تكون إحدى القيم: daily أو weekly أو monthly.", 400);
    }

    const data = await buildGroupLeaderboard({
      group,
      period,
      requestingUserId: user.id,
    });
    return NextResponse.json(data);
  } catch (err) {
    return handleRouteError(err);
  }
}
