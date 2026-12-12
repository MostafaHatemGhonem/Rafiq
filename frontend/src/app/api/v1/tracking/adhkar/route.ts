import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/server/lib/auth";
import { handleRouteError, readJsonBody } from "@/server/lib/http";
import { getMemberGroupOrThrow } from "@/server/modules/groups";
import { upsertAdhkarRecord } from "@/server/modules/tracking";

const adhkarSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  group_id: z.string().uuid().nullable().optional(),
  category: z.enum(["morning", "evening", "after_prayer", "sleep", "general"]),
  status: z.enum(["completed", "not_performed", "not_recorded"]).optional().default("completed"),
  repetitions_count: z.number().int().min(1).nullable().optional(),
  notes: z.string().max(255).optional().default(""),
});

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    const raw = await readJsonBody(request);
    const data = adhkarSchema.parse(raw);
    const group = data.group_id
      ? (await getMemberGroupOrThrow(user.id, data.group_id)).group
      : null;

    const record = await upsertAdhkarRecord({
      userId: user.id,
      fallbackTz: user.profile.defaultTimezone,
      recordDate: data.date,
      category: data.category,
      status: data.status,
      repetitionsCount: data.repetitions_count,
      notes: data.notes,
      group,
    });
    return NextResponse.json(record);
  } catch (err) {
    return handleRouteError(err);
  }
}
