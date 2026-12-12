import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/server/lib/auth";
import { handleRouteError, readJsonBody } from "@/server/lib/http";
import { createPersonalGoal, listActivePersonalGoals } from "@/server/modules/goals";

const createPersonalSchema = z.object({
  goal_definition_id: z.string().uuid().nullable().optional(),
  custom_name: z.string().max(140).optional().default(""),
  category: z.enum(["prayer", "quran", "adhkar", "habit"]).optional().default("habit"),
  default_unit: z.string().max(32).optional().default("مرة"),
  custom_title: z.string().max(140).optional().default(""),
  target_value: z.number().int().min(1).max(10000).optional(),
  frequency: z.enum(["daily", "weekly"]).optional().default("daily"),
  effective_from: z.string().optional(),
});

export async function GET(request: Request) {
  try {
    const user = await requireAuth(request);
    return NextResponse.json(await listActivePersonalGoals(user.id));
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    const raw = await readJsonBody(request);
    const data = createPersonalSchema.parse(raw);
    const created = await createPersonalGoal({
      userId: user.id,
      fallbackTz: user.profile.defaultTimezone,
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
