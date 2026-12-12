import { and, eq, ne } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb, schema } from "@/server/db";
import { requireAuth } from "@/server/lib/auth";
import { AppError, handleRouteError } from "@/server/lib/http";
import { getMemberGroupOrThrow } from "@/server/modules/groups";

export async function POST(
  request: Request,
  ctx: { params: Promise<{ groupId: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { groupId } = await ctx.params;
    const { group, membership } = await getMemberGroupOrThrow(user.id, groupId);

    const db = getDb();
    if (membership.role === "admin") {
      const otherMembers = await db
        .select({ id: schema.groupMemberships.id, role: schema.groupMemberships.role })
        .from(schema.groupMemberships)
        .where(
          and(
            eq(schema.groupMemberships.groupId, group.id),
            eq(schema.groupMemberships.isActive, true),
            ne(schema.groupMemberships.id, membership.id)
          )
        );
      const otherAdmins = otherMembers.filter((m) => m.role === "admin");
      if (otherAdmins.length === 0 && otherMembers.length > 0) {
        throw new AppError("أنت المدير الوحيد للمجموعة؛ يرجى تعيين مدير آخر قبل المغادرة.", 400);
      }
    }

    await db
      .update(schema.groupMemberships)
      .set({ isActive: false, leftAt: new Date(), updatedAt: new Date() })
      .where(eq(schema.groupMemberships.id, membership.id));

    return NextResponse.json({ detail: "تمت مغادرة المجموعة بنجاح." });
  } catch (err) {
    return handleRouteError(err);
  }
}
