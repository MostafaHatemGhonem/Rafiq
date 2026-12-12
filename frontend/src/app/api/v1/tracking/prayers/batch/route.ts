import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/server/lib/auth";
import { handleRouteError, readJsonBody } from "@/server/lib/http";
import { getMemberGroupOrThrow } from "@/server/modules/groups";
import { upsertPrayerRecord } from "@/server/modules/tracking";

const batchSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  group_id: z.string().uuid().nullable().optional(),
  items: z
    .array(
      z.object({
        prayer: z.enum(["fajr", "dhuhr", "asr", "maghrib", "isha"]),
        status: z.enum(["on_time", "late", "missed", "not_recorded"]),
        in_congregation: z.boolean().optional().default(false),
        in_mosque: z.boolean().optional().default(false),
        first_row: z.boolean().optional().default(false),
        notes: z.string().max(255).optional().default(""),
      })
    )
    .min(1),
});

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    const raw = await readJsonBody(request);
    const data = batchSchema.parse(raw);
    const group = data.group_id
      ? (await getMemberGroupOrThrow(user.id, data.group_id)).group
      : null;

    const results = [];
    for (const item of data.items) {
      results.push(
        await upsertPrayerRecord({
          userId: user.id,
          fallbackTz: user.profile.defaultTimezone,
          recordDate: data.date,
          prayer: item.prayer,
          status: item.status,
          inCongregation: item.in_congregation,
          inMosque: item.in_mosque,
          firstRow: item.first_row,
          notes: item.notes,
          group,
        })
      );
    }
    return NextResponse.json(results);
  } catch (err) {
    return handleRouteError(err);
  }
}
