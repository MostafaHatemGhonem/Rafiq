import { NextResponse } from "next/server";
import { handleRouteError } from "@/server/lib/http";
import { listVerifiedReminders } from "@/server/modules/reminders";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const topic = url.searchParams.get("topic");
    const contentType = url.searchParams.get("content_type");
    return NextResponse.json(await listVerifiedReminders({ topic, contentType }));
  } catch (err) {
    return handleRouteError(err);
  }
}
