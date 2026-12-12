import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb, schema } from "@/server/db";
import { requireAuth } from "@/server/lib/auth";
import { AppError, handleRouteError } from "@/server/lib/http";
import { getMemberGroupOrThrow } from "@/server/modules/groups";

export async function POST(
  request: Request,
  ctx: { params: Promise<{ groupId: string; invitationId: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { groupId, invitationId } = await ctx.params;
    const { group, membership } = await getMemberGroupOrThrow(user.id, groupId);
    if (membership.role !== "admin") {
      throw new AppError("فقط مدير المجموعة يملك صلاحية إلغاء الدعوة.", 403);
    }

    const db = getDb();
    const [updated] = await db
      .update(schema.groupInvitations)
      .set({ status: "revoked", updatedAt: new Date() })
      .where(
        and(
          eq(schema.groupInvitations.id, invitationId),
          eq(schema.groupInvitations.groupId, group.id)
        )
      )
      .returning();

    if (!updated) throw new AppError("الدعوة غير موجودة.", 404);
    return NextResponse.json({ id: updated.id, status: updated.status, is_valid: false });
  } catch (err) {
    return handleRouteError(err);
  }
}
