import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/server/lib/auth";
import { handleRouteError, readJsonBody } from "@/server/lib/http";
import { getMemberGroupOrThrow } from "@/server/modules/groups";
import { upsertHabitRecord } from "@/server/modules/tracking";

const habitSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  group_id: z.string().uuid().nullable().optional(),
  goal_definition_id: z.string().uuid(),
  status: z
    .enum(["completed", "partial", "not_performed", "not_recorded"])
    .optional()
    .default("completed"),
  achieved_value: z.number().int().min(0).max(10000).optional().default(1),
  notes: z.string().max(255).optional().default(""),
});

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    const raw = await readJsonBody(request);
    const data = habitSchema.parse(raw);
    const group = data.group_id
      ? (await getMemberGroupOrThrow(user.id, data.group_id)).group
      : null;

    const record = await upsertHabitRecord({
      userId: user.id,
      fallbackTz: user.profile.defaultTimezone,
      recordDate: data.date,
      goalDefinitionId: data.goal_definition_id,
      status: data.status,
      achievedValue: data.achieved_value,
      notes: data.notes,
      group,
    });
    return NextResponse.json(record);
  } catch (err) {
    return handleRouteError(err);
  }
}
