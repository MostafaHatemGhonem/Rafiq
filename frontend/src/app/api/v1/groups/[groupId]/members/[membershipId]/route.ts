import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, schema } from "@/server/db";
import { requireAuth } from "@/server/lib/auth";
import { AppError, handleRouteError, readJsonBody } from "@/server/lib/http";
import { getMemberGroupOrThrow } from "@/server/modules/groups";

const roleSchema = z.object({
  role: z.enum(["admin", "member"]),
});

export async function PATCH(
  request: Request,
  ctx: { params: Promise<{ groupId: string; membershipId: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { groupId, membershipId } = await ctx.params;
    const { group, membership } = await getMemberGroupOrThrow(user.id, groupId);
    if (membership.role !== "admin") {
      throw new AppError("فقط مدير المجموعة يملك صلاحية إدارة الأعضاء.", 403);
    }

    const raw = await readJsonBody(request);
    const { role } = roleSchema.parse(raw);

    const db = getDb();
    const [target] = await db
      .select()
      .from(schema.groupMemberships)
      .where(
        and(
          eq(schema.groupMemberships.id, membershipId),
          eq(schema.groupMemberships.groupId, group.id),
          eq(schema.groupMemberships.isActive, true)
        )
      )
      .limit(1);
    if (!target) throw new AppError("العضوية غير نشطة في هذه المجموعة.", 404);

    if (target.role === "admin" && role !== "admin") {
      const admins = await db
        .select({ id: schema.groupMemberships.id })
        .from(schema.groupMemberships)
        .where(
          and(
            eq(schema.groupMemberships.groupId, group.id),
            eq(schema.groupMemberships.role, "admin"),
            eq(schema.groupMemberships.isActive, true)
          )
        );
      if (admins.length <= 1) {
        throw new AppError("لا يمكن خفض صلاحية المدير الوحيد للمجموعة؛ عيّن مديرًا آخر أولًا.", 400);
      }
    }

    const [updated] = await db
      .update(schema.groupMemberships)
      .set({ role, updatedAt: new Date() })
      .where(eq(schema.groupMemberships.id, target.id))
      .returning();

    return NextResponse.json({ id: updated.id, role: updated.role, is_active: updated.isActive });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function DELETE(
  request: Request,
  ctx: { params: Promise<{ groupId: string; membershipId: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { groupId, membershipId } = await ctx.params;
    const { group, membership } = await getMemberGroupOrThrow(user.id, groupId);
    if (membership.role !== "admin") {
      throw new AppError("فقط مدير المجموعة يملك صلاحية إزالة الأعضاء.", 403);
    }

    const db = getDb();
    const [target] = await db
      .select()
      .from(schema.groupMemberships)
      .where(
        and(
          eq(schema.groupMemberships.id, membershipId),
          eq(schema.groupMemberships.groupId, group.id),
          eq(schema.groupMemberships.isActive, true)
        )
      )
      .limit(1);
    if (!target) throw new AppError("العضوية غير نشطة.", 404);

    if (target.role === "admin") {
      const admins = await db
        .select({ id: schema.groupMemberships.id })
        .from(schema.groupMemberships)
        .where(
          and(
            eq(schema.groupMemberships.groupId, group.id),
            eq(schema.groupMemberships.role, "admin"),
            eq(schema.groupMemberships.isActive, true)
          )
        );
      if (admins.length <= 1) {
        throw new AppError("لا يمكن إزالة المدير الوحيد للمجموعة؛ عيّن مديرًا آخر أولًا.", 400);
      }
    }

    await db
      .update(schema.groupMemberships)
      .set({ isActive: false, leftAt: new Date(), updatedAt: new Date() })
      .where(eq(schema.groupMemberships.id, target.id));

    return NextResponse.json({ detail: "تمت إزالة العضو من المجموعة." });
  } catch (err) {
    return handleRouteError(err);
  }
}
