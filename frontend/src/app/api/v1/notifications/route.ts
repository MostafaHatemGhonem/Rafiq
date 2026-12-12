import { NextResponse } from "next/server";
import { requireAuth } from "@/server/lib/auth";
import { handleRouteError } from "@/server/lib/http";
import { listUserNotifications } from "@/server/modules/notifications";

export async function GET(request: Request) {
  try {
    const user = await requireAuth(request);
    const url = new URL(request.url);
    const unreadOnly = ["1", "true", "yes"].includes(
      (url.searchParams.get("unread_only") || "").toLowerCase()
    );
    return NextResponse.json(await listUserNotifications(user.id, unreadOnly));
  } catch (err) {
    return handleRouteError(err);
  }
}
