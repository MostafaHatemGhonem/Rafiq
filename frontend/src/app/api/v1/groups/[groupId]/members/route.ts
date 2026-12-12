import { and, asc, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb, schema } from "@/server/db";
import { requireAuth } from "@/server/lib/auth";
import { handleRouteError } from "@/server/lib/http";
import { getMemberGroupOrThrow } from "@/server/modules/groups";

export async function GET(
  request: Request,
  ctx: { params: Promise<{ groupId: string }> }
) {
  try {
    const user = await requireAuth(request);
    const { groupId } = await ctx.params;
    const { group } = await getMemberGroupOrThrow(user.id, groupId);

    const db = getDb();
    const rows = await db
      .select({
        membership: schema.groupMemberships,
        user: schema.users,
        profile: schema.userProfiles,
      })
      .from(schema.groupMemberships)
      .innerJoin(schema.users, eq(schema.groupMemberships.userId, schema.users.id))
      .leftJoin(schema.userProfiles, eq(schema.users.id, schema.userProfiles.userId))
      .where(
        and(
          eq(schema.groupMemberships.groupId, group.id),
          eq(schema.groupMemberships.isActive, true)
        )
      )
      .orderBy(desc(schema.groupMemberships.role), asc(schema.groupMemberships.joinedAt));

    return NextResponse.json(
      rows.map((r) => ({
        id: r.membership.id,
        user: {
          id: r.user.id,
          username: r.user.username,
          full_name: r.user.fullName,
          avatar_url: r.profile?.avatarUrl ?? "",
        },
        role: r.membership.role,
        is_active: r.membership.isActive,
        joined_at: r.membership.joinedAt.toISOString(),
      }))
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
