import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/server/lib/auth";
import { handleRouteError, readJsonBody } from "@/server/lib/http";
import { getMemberGroupOrThrow } from "@/server/modules/groups";
import { upsertQuranRecord } from "@/server/modules/tracking";

const quranSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  group_id: z.string().uuid().nullable().optional(),
  record_type: z.enum(["reading", "memorization", "revision"]).optional().default("reading"),
  status: z
    .enum(["completed", "partial", "not_performed", "not_recorded"])
    .optional()
    .default("completed"),
  pages_count: z.coerce.number().min(0).max(604).optional().default(0),
  juz_count: z.coerce.number().min(0).max(30).optional().default(0),
  from_surah: z.string().max(64).optional().default(""),
  from_ayah: z.number().int().min(1).max(286).nullable().optional(),
  to_surah: z.string().max(64).optional().default(""),
  to_ayah: z.number().int().min(1).max(286).nullable().optional(),
  from_page: z.number().int().min(1).max(604).nullable().optional(),
  to_page: z.number().int().min(1).max(604).nullable().optional(),
  notes: z.string().max(255).optional().default(""),
}).superRefine((data, context) => {
  const fromPage = data.from_page ?? null;
  const toPage = data.to_page ?? null;
  if ((fromPage === null) !== (toPage === null)) {
    context.addIssue({
      code: "custom",
      message: "يجب تحديد صفحة البداية والنهاية معًا.",
      path: [fromPage !== null ? "to_page" : "from_page"],
    });
  } else if (
    fromPage !== null &&
    toPage !== null &&
    fromPage > toPage
  ) {
    context.addIssue({
      code: "custom",
      message: "صفحة البداية يجب أن تسبق صفحة النهاية.",
      path: ["to_page"],
    });
  }
});

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    const raw = await readJsonBody(request);
    const data = quranSchema.parse(raw);
    const group = data.group_id
      ? (await getMemberGroupOrThrow(user.id, data.group_id)).group
      : null;

    const record = await upsertQuranRecord({
      userId: user.id,
      fallbackTz: user.profile.defaultTimezone,
      recordDate: data.date,
      recordType: data.record_type,
      status: data.status,
      pagesCount: data.pages_count,
      juzCount: data.juz_count,
      fromSurah: data.from_surah,
      fromAyah: data.from_ayah,
      toSurah: data.to_surah,
      toAyah: data.to_ayah,
      fromPage: data.from_page,
      toPage: data.to_page,
      notes: data.notes,
      group,
    });
    return NextResponse.json(record);
  } catch (err) {
    return handleRouteError(err);
  }
}
