import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/server/lib/auth";
import { handleRouteError, readJsonBody } from "@/server/lib/http";
import { completeDailyReview } from "@/server/modules/daily-review";
import { getMemberGroupOrThrow } from "@/server/modules/groups";

const completeSchema = z.object({
  review_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  group_id: z.string().uuid().nullable().optional(),
  reflection_note: z.string().max(1500).optional().default(""),
});

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    const raw = await readJsonBody(request);
    const data = completeSchema.parse(raw);
    const group = data.group_id
      ? (await getMemberGroupOrThrow(user.id, data.group_id)).group
      : null;

    const summary = await completeDailyReview({
      userId: user.id,
      reviewDate: data.review_date,
      fallbackTz: user.profile.defaultTimezone,
      reflectionNote: data.reflection_note,
      group,
    });
    return NextResponse.json(summary);
  } catch (err) {
    return handleRouteError(err);
  }
}
