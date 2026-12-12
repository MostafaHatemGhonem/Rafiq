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
  quran_from_page: z.number().int().min(1).max(604).nullable().optional(),
  quran_to_page: z.number().int().min(1).max(604).nullable().optional(),
  frequency: z.enum(["daily", "weekly"]).optional().default("daily"),
  effective_from: z.string().optional(),
}).superRefine((data, context) => {
  const fromPage = data.quran_from_page ?? null;
  const toPage = data.quran_to_page ?? null;
  if ((fromPage === null) !== (toPage === null)) {
    context.addIssue({
      code: "custom",
      message: "يجب تحديد صفحة البداية والنهاية معًا.",
      path: [fromPage !== null ? "quran_to_page" : "quran_from_page"],
    });
  } else if (
    fromPage !== null &&
    toPage !== null &&
    fromPage > toPage
  ) {
    context.addIssue({
      code: "custom",
      message: "صفحة البداية يجب أن تسبق صفحة النهاية.",
      path: ["quran_to_page"],
    });
  }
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
      quranFromPage: data.quran_from_page,
      quranToPage: data.quran_to_page,
      frequency: data.frequency,
      effectiveFrom: data.effective_from,
    });
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
