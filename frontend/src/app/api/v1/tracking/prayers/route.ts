import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/server/lib/auth";
import { handleRouteError, readJsonBody } from "@/server/lib/http";
import { getMemberGroupOrThrow } from "@/server/modules/groups";
import { upsertPrayerRecord } from "@/server/modules/tracking";

const prayerSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  group_id: z.string().uuid().nullable().optional(),
  prayer: z.enum(["fajr", "dhuhr", "asr", "maghrib", "isha"]),
  status: z.enum(["on_time", "late", "missed", "not_recorded"]),
  in_congregation: z.boolean().optional().default(false),
  in_mosque: z.boolean().optional().default(false),
  first_row: z.boolean().optional().default(false),
  notes: z.string().max(255).optional().default(""),
});

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    const raw = await readJsonBody(request);
    const data = prayerSchema.parse(raw);
    const group = data.group_id
      ? (await getMemberGroupOrThrow(user.id, data.group_id)).group
      : null;

    const record = await upsertPrayerRecord({
      userId: user.id,
      fallbackTz: user.profile.defaultTimezone,
      recordDate: data.date,
      prayer: data.prayer,
      status: data.status,
      inCongregation: data.in_congregation,
      inMosque: data.in_mosque,
      firstRow: data.first_row,
      notes: data.notes,
      group,
    });
    return NextResponse.json(record);
  } catch (err) {
    return handleRouteError(err);
  }
}
