import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, schema } from "@/server/db";
import { requireAuth } from "@/server/lib/auth";
import { AppError, handleRouteError, readJsonBody } from "@/server/lib/http";
import { generateInvitationToken, getMemberGroupOrThrow } from "@/server/modules/groups";

const createInvSchema = z.object({
  invited_email: z.string().email().or(z.literal("")).optional().default(""),
  max_uses: z.number().int().min(1).nullable().optional().default(null),
  expires_in_hours: z.number().int().min(1).max(8760).nullable().optional().default(168),
});

export async function GET(
  request: Request,
  ctx: { params: Promise<{ groupId: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { groupId } = await ctx.params;
    const { group, membership } = await getMemberGroupOrThrow(user.id, groupId);
    if (membership.role !== "admin") {
      throw new AppError("فقط مدير المجموعة يمكنه استعراض رموز الدعوات.", 403);
    }

    const db = getDb();
    const rows = await db
      .select()
      .from(schema.groupInvitations)
      .where(eq(schema.groupInvitations.groupId, group.id))
      .orderBy(desc(schema.groupInvitations.createdAt));

    const now = new Date();
    return NextResponse.json(
      rows.map((inv) => ({
        id: inv.id,
        code: inv.code,
        invited_email: inv.invitedEmail,
        max_uses: inv.maxUses,
        uses_count: inv.usesCount,
        expires_at: inv.expiresAt ? inv.expiresAt.toISOString() : null,
        status: inv.status,
        is_valid:
          inv.status === "active" &&
          (!inv.expiresAt || now < inv.expiresAt) &&
          (inv.maxUses === null || inv.usesCount < inv.maxUses),
        created_at: inv.createdAt.toISOString(),
      }))
    );
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function POST(
  request: Request,
  ctx: { params: Promise<{ groupId: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { groupId } = await ctx.params;
    const { group, membership } = await getMemberGroupOrThrow(user.id, groupId);
    if (membership.role !== "admin") {
      throw new AppError("فقط مدير المجموعة يملك صلاحية إنشاء دعوات الانضمام.", 403);
    }

    const raw = await readJsonBody(request);
    const data = createInvSchema.parse(raw);
    const expiresAt = data.expires_in_hours
      ? new Date(Date.now() + data.expires_in_hours * 3_600_000)
      : null;

    const db = getDb();
    const [inv] = await db
      .insert(schema.groupInvitations)
      .values({
        groupId: group.id,
        code: generateInvitationToken(),
        invitedEmail: data.invited_email.toLowerCase().trim(),
        createdById: user.id,
        maxUses: data.max_uses,
        expiresAt,
      })
      .returning();

    return NextResponse.json(
      {
        id: inv.id,
        code: inv.code,
        invited_email: inv.invitedEmail,
        max_uses: inv.maxUses,
        uses_count: inv.usesCount,
        expires_at: inv.expiresAt ? inv.expiresAt.toISOString() : null,
        status: inv.status,
        is_valid: true,
        created_at: inv.createdAt.toISOString(),
      },
      { status: 201 }
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
