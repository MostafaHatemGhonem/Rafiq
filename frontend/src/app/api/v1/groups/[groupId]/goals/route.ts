import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/server/lib/auth";
import { AppError, handleRouteError, readJsonBody } from "@/server/lib/http";
import { createGroupGoal, listActiveGroupGoals } from "@/server/modules/goals";
import { getMemberGroupOrThrow } from "@/server/modules/groups";

const createGoalSchema = z.object({
  goal_definition_id: z.string().uuid().nullable().optional(),
  custom_name: z.string().max(140).optional().default(""),
  category: z.enum(["prayer", "quran", "adhkar", "habit"]).optional().default("habit"),
  default_unit: z.string().max(32).optional().default("مرة"),
  custom_title: z.string().max(140).optional().default(""),
  target_value: z.number().int().min(1).max(10000).optional(),
  frequency: z.enum(["daily", "weekly"]).optional().default("daily"),
  effective_from: z.string().optional(),
});

export async function GET(
  request: Request,
  ctx: { params: Promise<{ groupId: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { groupId } = await ctx.params;
    const { group } = await getMemberGroupOrThrow(user.id, groupId);
    const goals = await listActiveGroupGoals(group.id);
    return NextResponse.json(goals);
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function POST(
  request: Request,
  ctx: { params: Promise<{ groupId: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { groupId } = await ctx.params;
    const { group, membership } = await getMemberGroupOrThrow(user.id, groupId);
    if (membership.role !== "admin") {
      throw new AppError("فقط مدير المجموعة يملك صلاحية إضافة الأهداف المشتركة.", 403);
    }

    const raw = await readJsonBody(request);
    const data = createGoalSchema.parse(raw);
    const created = await createGroupGoal({
      group,
      actorId: user.id,
      goalDefinitionId: data.goal_definition_id,
      customName: data.custom_name,
      category: data.category,
      defaultUnit: data.default_unit,
      customTitle: data.custom_title,
      targetValue: data.target_value,
      frequency: data.frequency,
      effectiveFrom: data.effective_from,
    });
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
