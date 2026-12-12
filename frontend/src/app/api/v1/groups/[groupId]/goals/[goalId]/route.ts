import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, schema } from "@/server/db";
import { requireAuth } from "@/server/lib/auth";
import { AppError, handleRouteError, readJsonBody } from "@/server/lib/http";
import { getMemberGroupOrThrow } from "@/server/modules/groups";

const updateSchema = z.object({
  custom_title: z.string().max(140).optional(),
  target_value: z.number().int().min(1).max(10000).optional(),
  frequency: z.enum(["daily", "weekly"]).optional(),
});

export async function PATCH(
  request: Request,
  ctx: { params: Promise<{ groupId: string; goalId: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { groupId, goalId } = await ctx.params;
    const { group, membership } = await getMemberGroupOrThrow(user.id, groupId);
    if (membership.role !== "admin") {
      throw new AppError("فقط مدير المجموعة يملك صلاحية تعديل الأهداف المشتركة.", 403);
    }

    const raw = await readJsonBody(request);
    const data = updateSchema.parse(raw);
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (data.custom_title !== undefined) patch.customTitle = data.custom_title.trim();
    if (data.target_value !== undefined) patch.targetValue = data.target_value;
    if (data.frequency !== undefined) patch.frequency = data.frequency;

    const db = getDb();
    const [updated] = await db
      .update(schema.groupGoals)
      .set(patch)
      .where(
        and(
          eq(schema.groupGoals.id, goalId),
          eq(schema.groupGoals.groupId, group.id),
          eq(schema.groupGoals.isActive, true)
        )
      )
      .returning();
    if (!updated) throw new AppError("الهدف المشترك غير موجود.", 404);
    return NextResponse.json({ id: updated.id, target_value: updated.targetValue });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function DELETE(
  request: Request,
  ctx: { params: Promise<{ groupId: string; goalId: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { groupId, goalId } = await ctx.params;
    const { group, membership } = await getMemberGroupOrThrow(user.id, groupId);
    if (membership.role !== "admin") {
      throw new AppError("فقط مدير المجموعة يملك صلاحية حذف الأهداف المشتركة.", 403);
    }

    const db = getDb();
    const [updated] = await db
      .update(schema.groupGoals)
      .set({ isActive: false, deactivatedAt: new Date(), updatedAt: new Date() })
      .where(
        and(
          eq(schema.groupGoals.id, goalId),
          eq(schema.groupGoals.groupId, group.id),
          eq(schema.groupGoals.isActive, true)
        )
      )
      .returning();
    if (!updated) throw new AppError("الهدف المشترك غير موجود.", 404);
    return NextResponse.json({ detail: "تم حذف الهدف المشترك من المجموعة." });
  } catch (err) {
    return handleRouteError(err);
  }
}
