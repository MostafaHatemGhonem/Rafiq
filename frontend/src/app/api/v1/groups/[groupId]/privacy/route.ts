import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, schema } from "@/server/db";
import { requireAuth } from "@/server/lib/auth";
import { handleRouteError, readJsonBody } from "@/server/lib/http";
import { getMemberGroupOrThrow } from "@/server/modules/groups";

const privacySchema = z.object({
  show_in_group_leaderboard: z.boolean(),
});

export async function PATCH(
  request: Request,
  ctx: { params: Promise<{ groupId: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { groupId } = await ctx.params;
    const { group, membership } = await getMemberGroupOrThrow(user.id, groupId);
    const raw = await readJsonBody(request);
    const { show_in_group_leaderboard } = privacySchema.parse(raw);

    const db = getDb();
    await db
      .update(schema.groupMemberships)
      .set({ showInGroupLeaderboard: show_in_group_leaderboard, updatedAt: new Date() })
      .where(eq(schema.groupMemberships.id, membership.id));

    return NextResponse.json({
      group_id: group.id,
      show_in_group_leaderboard,
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
