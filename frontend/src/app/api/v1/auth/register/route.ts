import { ilike, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, schema } from "@/server/db";
import {
  hashPassword,
  issueJwtPair,
  loadUserWithProfile,
  serializeUserMe,
} from "@/server/lib/auth";
import { AppError, handleRouteError, readJsonBody } from "@/server/lib/http";
import { assertValidTimezoneName } from "@/server/lib/timezones";
import { ensureNotificationPreferences } from "@/server/modules/notifications";

const registerSchema = z.object({
  email: z.string().email("يرجى إدخال بريد إلكتروني صحيح."),
  username: z
    .string()
    .min(2, "اسم المستخدم قصير جدًا.")
    .max(50)
    .regex(/^[a-zA-Z0-9_-]+$/, "اسم المستخدم يجب أن يحتوي على حروف وأرقام إنجليزية فقط."),
  full_name: z.string().min(1, "الاسم الكامل مطلوب.").max(120),
  password: z.string().min(8, "كلمة المرور يجب أن تكون 8 أحرف على الأقل."),
  default_timezone: z.string().optional().default("Africa/Cairo"),
  show_on_leaderboard: z.boolean().optional().default(true),
  daily_quran_target_pages: z.number().int().min(1).max(604).optional().default(2),
});

export async function POST(request: Request) {
  try {
    const raw = await readJsonBody(request);
    const data = registerSchema.parse(raw);
    const email = data.email.toLowerCase().trim();
    const username = data.username.trim();
    const tz = assertValidTimezoneName(data.default_timezone);

    const db = getDb();
    const existing = await db
      .select({ email: schema.users.email, username: schema.users.username })
      .from(schema.users)
      .where(or(ilike(schema.users.email, email), ilike(schema.users.username, username)))
      .limit(1);

    if (existing.length > 0) {
      if (existing[0].email.toLowerCase() === email) {
        throw new AppError("هذا البريد الإلكتروني مسجل بالفعل.", 400);
      }
      throw new AppError("اسم المستخدم مستخدم بالفعل.", 400);
    }

    const passwordHash = await hashPassword(data.password);
    const [created] = await db
      .insert(schema.users)
      .values({
        email,
        username,
        fullName: data.full_name.trim(),
        passwordHash,
      })
      .returning();

    await db.insert(schema.userProfiles).values({
      userId: created.id,
      defaultTimezone: tz,
      showOnLeaderboard: data.show_on_leaderboard,
      dailyQuranTargetPages: data.daily_quran_target_pages,
    });
    await ensureNotificationPreferences(created.id);

    const userMe = await loadUserWithProfile(created.id);
    if (!userMe) throw new AppError("تعذر تحميل الحساب بعد إنشائه.", 500);
    const tokens = await issueJwtPair(created.id);

    return NextResponse.json(
      { user: serializeUserMe(userMe), tokens },
      { status: 201 }
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
