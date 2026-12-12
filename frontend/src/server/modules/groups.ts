import crypto from "node:crypto";
import { and, asc, desc, eq, ilike } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { AppError } from "@/server/lib/http";
import { assertValidTimezoneName } from "@/server/lib/timezones";
import { createNotification } from "./notifications";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

export function generateGroupInviteCode(): string {
  const bytes = crypto.randomBytes(6);
  let suffix = "";
  for (let i = 0; i < 6; i++) {
    suffix += ALPHABET[bytes[i] % ALPHABET.length];
  }
  return `RFQ-${suffix}`;
}

export function generateInvitationToken(): string {
  return crypto.randomBytes(15).toString("base64url").slice(0, 20);
}

export async function getActiveMembership(userId: string, groupId: string) {
  const db = getDb();
  const [row] = await db
    .select()
    .from(schema.groupMemberships)
    .where(
      and(
        eq(schema.groupMemberships.userId, userId),
        eq(schema.groupMemberships.groupId, groupId),
        eq(schema.groupMemberships.isActive, true)
      )
    )
    .limit(1);
  return row ?? null;
}

export async function getMemberGroupOrThrow(userId: string, groupId: string) {
  const db = getDb();
  const [group] = await db
    .select()
    .from(schema.groups)
    .where(and(eq(schema.groups.id, groupId), eq(schema.groups.isActive, true)))
    .limit(1);
  if (!group) {
    throw new AppError("المجموعة غير موجودة أو ليس لديك صلاحية الوصول إليها.", 404);
  }
  const membership = await getActiveMembership(userId, groupId);
  if (!membership) {
    throw new AppError("المجموعة غير موجودة أو ليس لديك صلاحية الوصول إليها.", 404);
  }
  return { group, membership };
}

export async function listUserActiveGroupTimezones(userId: string): Promise<string[]> {
  const db = getDb();
  const rows = await db
    .select({ timezone: schema.groups.timezone })
    .from(schema.groupMemberships)
    .innerJoin(schema.groups, eq(schema.groupMemberships.groupId, schema.groups.id))
    .where(
      and(
        eq(schema.groupMemberships.userId, userId),
        eq(schema.groupMemberships.isActive, true),
        eq(schema.groups.isActive, true)
      )
    )
    .orderBy(asc(schema.groupMemberships.joinedAt));

  const unique: string[] = [];
  for (const r of rows) {
    if (!unique.includes(r.timezone)) unique.push(r.timezone);
  }
  return unique;
}

export async function serializeGroupForUser(
  group: typeof schema.groups.$inferSelect,
  userId: string
) {
  const db = getDb();
  const [creator] = await db
    .select({
      id: schema.users.id,
      username: schema.users.username,
      fullName: schema.users.fullName,
    })
    .from(schema.users)
    .where(eq(schema.users.id, group.createdById))
    .limit(1);

  const [creatorProfile] = await db
    .select({ avatarUrl: schema.userProfiles.avatarUrl })
    .from(schema.userProfiles)
    .where(eq(schema.userProfiles.userId, group.createdById))
    .limit(1);

  const memberships = await db
    .select()
    .from(schema.groupMemberships)
    .where(
      and(
        eq(schema.groupMemberships.groupId, group.id),
        eq(schema.groupMemberships.isActive, true)
      )
    );

  const myMembership = memberships.find((m) => m.userId === userId) ?? null;

  return {
    id: group.id,
    name: group.name,
    description: group.description,
    timezone: group.timezone,
    invite_code: myMembership ? group.inviteCode : null,
    enable_leaderboard: group.enableLeaderboard,
    enable_congregation_bonus: group.enableCongregationBonus,
    is_active: group.isActive,
    created_by: creator
      ? {
          id: creator.id,
          username: creator.username,
          full_name: creator.fullName,
          avatar_url: creatorProfile?.avatarUrl ?? "",
        }
      : null,
    my_role: myMembership ? myMembership.role : null,
    my_show_in_leaderboard: myMembership ? myMembership.showInGroupLeaderboard : null,
    members_count: memberships.length,
    created_at: group.createdAt.toISOString(),
    updated_at: group.updatedAt.toISOString(),
  };
}

export async function listUserActiveGroups(userId: string) {
  const db = getDb();
  const rows = await db
    .select({ group: schema.groups })
    .from(schema.groupMemberships)
    .innerJoin(schema.groups, eq(schema.groupMemberships.groupId, schema.groups.id))
    .where(
      and(
        eq(schema.groupMemberships.userId, userId),
        eq(schema.groupMemberships.isActive, true),
        eq(schema.groups.isActive, true)
      )
    )
    .orderBy(desc(schema.groups.createdAt));

  return Promise.all(rows.map((r) => serializeGroupForUser(r.group, userId)));
}

export async function createGroup(params: {
  creatorId: string;
  name: string;
  description?: string;
  timezone?: string;
  enableLeaderboard?: boolean;
  enableCongregationBonus?: boolean;
}) {
  const db = getDb();
  const tz = assertValidTimezoneName(params.timezone || "Africa/Cairo");
  const [group] = await db
    .insert(schema.groups)
    .values({
      name: params.name.trim(),
      description: (params.description || "").trim(),
      timezone: tz,
      inviteCode: generateGroupInviteCode(),
      enableLeaderboard: params.enableLeaderboard ?? true,
      enableCongregationBonus: params.enableCongregationBonus ?? true,
      createdById: params.creatorId,
    })
    .returning();

  await db.insert(schema.groupMemberships).values({
    userId: params.creatorId,
    groupId: group.id,
    role: "admin",
    isActive: true,
  });

  return serializeGroupForUser(group, params.creatorId);
}

export async function joinGroupByCode(userId: string, userEmail: string, code: string) {
  const db = getDb();
  const cleaned = code.trim();
  if (!cleaned) {
    throw new AppError("يرجى إدخال رمز الدعوة.", 400);
  }

  let targetGroup: typeof schema.groups.$inferSelect | null = null;
  let invitation: typeof schema.groupInvitations.$inferSelect | null = null;

  const [inv] = await db
    .select()
    .from(schema.groupInvitations)
    .where(eq(schema.groupInvitations.code, cleaned))
    .limit(1);

  if (inv) {
    const now = new Date();
    const expired = inv.expiresAt ? now >= inv.expiresAt : false;
    const exhausted = inv.maxUses !== null && inv.usesCount >= inv.maxUses;
    if (inv.status !== "active" || expired || exhausted) {
      if (expired && inv.status === "active") {
        await db
          .update(schema.groupInvitations)
          .set({ status: "expired", updatedAt: now })
          .where(eq(schema.groupInvitations.id, inv.id));
      }
      throw new AppError("هذه الدعوة منتهية الصلاحية أو غير نشطة.", 400);
    }
    if (inv.invitedEmail && inv.invitedEmail.toLowerCase() !== userEmail.toLowerCase()) {
      throw new AppError("هذه الدعوة مخصصة لبريد إلكتروني آخر.", 400);
    }
    const [grp] = await db
      .select()
      .from(schema.groups)
      .where(and(eq(schema.groups.id, inv.groupId), eq(schema.groups.isActive, true)))
      .limit(1);
    if (!grp) {
      throw new AppError("المجموعة غير نشطة.", 400);
    }
    targetGroup = grp;
    invitation = inv;
  } else {
    const [grp] = await db
      .select()
      .from(schema.groups)
      .where(and(ilike(schema.groups.inviteCode, cleaned), eq(schema.groups.isActive, true)))
      .limit(1);
    if (!grp) {
      throw new AppError("رمز الدعوة غير صحيح أو المجموعة غير نشطة.", 400);
    }
    targetGroup = grp;
  }

  const [existing] = await db
    .select()
    .from(schema.groupMemberships)
    .where(
      and(
        eq(schema.groupMemberships.userId, userId),
        eq(schema.groupMemberships.groupId, targetGroup.id)
      )
    )
    .limit(1);

  if (existing) {
    if (existing.isActive) {
      throw new AppError("أنت عضو بالفعل في هذه المجموعة.", 400);
    }
    await db
      .update(schema.groupMemberships)
      .set({ isActive: true, role: "member", leftAt: null, updatedAt: new Date() })
      .where(eq(schema.groupMemberships.id, existing.id));
  } else {
    await db.insert(schema.groupMemberships).values({
      userId,
      groupId: targetGroup.id,
      role: "member",
      isActive: true,
    });
  }

  if (invitation) {
    const nextUses = invitation.usesCount + 1;
    const nextStatus =
      invitation.maxUses !== null && nextUses >= invitation.maxUses ? "expired" : "active";
    await db
      .update(schema.groupInvitations)
      .set({ usesCount: nextUses, status: nextStatus, updatedAt: new Date() })
      .where(eq(schema.groupInvitations.id, invitation.id));
  }

  await createNotification({
    recipientId: userId,
    notificationType: "group_invite",
    title: `مرحبًا بك في مجموعة «${targetGroup.name}»`,
    body: "تعاونوا على البر والتقوى؛ يمكنك الآن الاطلاع على الأهداف المشتركة ومتابعة عباداتك اليومية.",
    groupId: targetGroup.id,
  });

  return {
    detail: `تم الانضمام إلى مجموعة «${targetGroup.name}» بنجاح.`,
    group: await serializeGroupForUser(targetGroup, userId),
  };
}
