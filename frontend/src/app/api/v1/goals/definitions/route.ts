import { NextResponse } from "next/server";
import { requireAuth } from "@/server/lib/auth";
import { handleRouteError } from "@/server/lib/http";
import { listAvailableGoalDefinitions } from "@/server/modules/goals";

export async function GET(request: Request) {
  try {
    const user = await requireAuth(request);
    return NextResponse.json(await listAvailableGoalDefinitions(user.id));
  } catch (err) {
    return handleRouteError(err);
  }
}
