import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb, schema } from "@/server/db";
import { requireAuth } from "@/server/lib/auth";
import { AppError, handleRouteError } from "@/server/lib/http";
import { generateGroupInviteCode, getMemberGroupOrThrow } from "@/server/modules/groups";

export async function POST(
  request: Request,
  ctx: { params: Promise<{ groupId: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { groupId } = await ctx.params;
    const { group, membership } = await getMemberGroupOrThrow(user.id, groupId);
    if (membership.role !== "admin") {
      throw new AppError("فقط مدير المجموعة يملك صلاحية تجديد رمز الدعوة.", 403);
    }
    const newCode = generateGroupInviteCode();
    const db = getDb();
    await db
      .update(schema.groups)
      .set({ inviteCode: newCode, updatedAt: new Date() })
      .where(eq(schema.groups.id, group.id));
    return NextResponse.json({ invite_code: newCode });
  } catch (err) {
    return handleRouteError(err);
  }
}
