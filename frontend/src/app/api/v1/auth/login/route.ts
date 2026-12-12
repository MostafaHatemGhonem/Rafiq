import { and, eq, ilike, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, schema } from "@/server/db";
import {
  issueJwtPair,
  loadUserWithProfile,
  serializeUserMe,
  verifyPassword,
} from "@/server/lib/auth";
import { AppError, handleRouteError, readJsonBody } from "@/server/lib/http";

const loginSchema = z.object({
  identifier: z.string().min(1, "يرجى إدخال البريد الإلكتروني أو اسم المستخدم."),
  password: z.string().min(1, "يرجى إدخال كلمة المرور."),
});

export async function POST(request: Request) {
  try {
    const raw = await readJsonBody(request);
    const data = loginSchema.parse(raw);
    const idf = data.identifier.trim();

    const db = getDb();
    const [user] = await db
      .select()
      .from(schema.users)
      .where(
        and(
          eq(schema.users.isActive, true),
          or(ilike(schema.users.email, idf), ilike(schema.users.username, idf))
        )
      )
      .limit(1);

    if (!user || !(await verifyPassword(data.password, user.passwordHash))) {
      throw new AppError(
        "بيانات تسجيل الدخول غير صحيحة. تحقق من البريد/اسم المستخدم وكلمة المرور.",
        400
      );
    }

    const userMe = await loadUserWithProfile(user.id);
    if (!userMe) throw new AppError("الحساب غير نشط.", 401);
    const tokens = await issueJwtPair(user.id);

    return NextResponse.json({ user: serializeUserMe(userMe), tokens });
  } catch (err) {
    return handleRouteError(err);
  }
}
