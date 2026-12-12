import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, schema } from "@/server/db";
import { hashPassword, requireAuth, verifyPassword } from "@/server/lib/auth";
import { AppError, handleRouteError, readJsonBody } from "@/server/lib/http";

const changePasswordSchema = z.object({
  current_password: z.string().min(1),
  new_password: z.string().min(8, "كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل."),
});

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    const raw = await readJsonBody(request);
    const data = changePasswordSchema.parse(raw);

    const db = getDb();
    const [row] = await db
      .select({ passwordHash: schema.users.passwordHash })
      .from(schema.users)
      .where(eq(schema.users.id, user.id))
      .limit(1);

    if (!row || !(await verifyPassword(data.current_password, row.passwordHash))) {
      throw new AppError("كلمة المرور الحالية غير صحيحة.", 400);
    }

    const newHash = await hashPassword(data.new_password);
    await db
      .update(schema.users)
      .set({ passwordHash: newHash, updatedAt: new Date() })
      .where(eq(schema.users.id, user.id));

    return NextResponse.json({ detail: "تم تحديث كلمة المرور بنجاح." });
  } catch (err) {
    return handleRouteError(err);
  }
}
