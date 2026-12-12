import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, schema } from "@/server/db";
import { requireAuth } from "@/server/lib/auth";
import { AppError, handleRouteError, readJsonBody } from "@/server/lib/http";
import { assertValidTimezoneName } from "@/server/lib/timezones";
import { getMemberGroupOrThrow, serializeGroupForUser } from "@/server/modules/groups";

const updateGroupSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  description: z.string().max(1000).optional(),
  timezone: z.string().optional(),
  enable_leaderboard: z.boolean().optional(),
  enable_congregation_bonus: z.boolean().optional(),
});

export async function GET(
  request: Request,
  ctx: { params: Promise<{ groupId: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { groupId } = await ctx.params;
    const { group } = await getMemberGroupOrThrow(user.id, groupId);
    return NextResponse.json(await serializeGroupForUser(group, user.id));
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function PATCH(
  request: Request,
  ctx: { params: Promise<{ groupId: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { groupId } = await ctx.params;
    const { group, membership } = await getMemberGroupOrThrow(user.id, groupId);
    if (membership.role !== "admin") {
      throw new AppError("فقط مدير المجموعة يملك صلاحية تعديل بيانات وإعدادات المجموعة.", 403);
    }

    const raw = await readJsonBody(request);
    const data = updateGroupSchema.parse(raw);
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (data.name !== undefined) patch.name = data.name.trim();
    if (data.description !== undefined) patch.description = data.description.trim();
    if (data.timezone !== undefined) patch.timezone = assertValidTimezoneName(data.timezone);
    if (data.enable_leaderboard !== undefined) patch.enableLeaderboard = data.enable_leaderboard;
    if (data.enable_congregation_bonus !== undefined) {
      patch.enableCongregationBonus = data.enable_congregation_bonus;
    }

    const db = getDb();
    const [updated] = await db
      .update(schema.groups)
      .set(patch)
      .where(eq(schema.groups.id, group.id))
      .returning();

    return NextResponse.json(await serializeGroupForUser(updated, user.id));
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function DELETE(
  request: Request,
  ctx: { params: Promise<{ groupId: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { groupId } = await ctx.params;
    const { group, membership } = await getMemberGroupOrThrow(user.id, groupId);
    if (membership.role !== "admin") {
      throw new AppError("فقط مدير المجموعة يملك صلاحية إغلاق المجموعة.", 403);
    }
    const db = getDb();
    await db
      .update(schema.groups)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(schema.groups.id, group.id));
    return NextResponse.json({ detail: "تم إغلاق المجموعة بنجاح." });
  } catch (err) {
    return handleRouteError(err);
  }
}
