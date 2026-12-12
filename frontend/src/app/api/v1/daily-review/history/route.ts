import { NextResponse } from "next/server";
import { requireAuth } from "@/server/lib/auth";
import { handleRouteError } from "@/server/lib/http";
import { listDailyReviewHistory } from "@/server/modules/daily-review";

export async function GET(request: Request) {
  try {
    const user = await requireAuth(request);
    return NextResponse.json(await listDailyReviewHistory(user.id));
  } catch (err) {
    return handleRouteError(err);
  }
}
