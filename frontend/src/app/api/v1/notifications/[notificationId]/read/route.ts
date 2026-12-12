import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb, schema } from "@/server/db";
import { requireAuth } from "@/server/lib/auth";
import { AppError, handleRouteError } from "@/server/lib/http";
import { serializeNotification } from "@/server/modules/notifications";

export async function POST(
  request: Request,
  ctx: { params: Promise<{ notificationId: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { notificationId } = await ctx.params;
    const db = getDb();
    const [updated] = await db
      .update(schema.notifications)
      .set({ isRead: true, readAt: new Date() })
      .where(
        and(
          eq(schema.notifications.id, notificationId),
          eq(schema.notifications.recipientId, user.id)
        )
      )
      .returning();
    if (!updated) throw new AppError("الإشعار غير موجود.", 404);
    return NextResponse.json(serializeNotification(updated));
  } catch (err) {
    return handleRouteError(err);
  }
}
