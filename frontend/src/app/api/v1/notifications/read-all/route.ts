import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb, schema } from "@/server/db";
import { requireAuth } from "@/server/lib/auth";
import { handleRouteError } from "@/server/lib/http";

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    const db = getDb();
    const updated = await db
      .update(schema.notifications)
      .set({ isRead: true, readAt: new Date() })
      .where(
        and(eq(schema.notifications.recipientId, user.id), eq(schema.notifications.isRead, false))
      )
      .returning({ id: schema.notifications.id });
    return NextResponse.json({ marked_read_count: updated.length });
  } catch (err) {
    return handleRouteError(err);
  }
}
