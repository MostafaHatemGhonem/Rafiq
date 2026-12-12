import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, schema } from "@/server/db";
import { loadUserWithProfile, requireAuth, serializeUserMe } from "@/server/lib/auth";
import { handleRouteError, readJsonBody } from "@/server/lib/http";
import { assertValidTimezoneName } from "@/server/lib/timezones";

const updateMeSchema = z.object({
  full_name: z.string().min(1).max(120).optional(),
  username: z.string().min(2).max(50).optional(),
  profile: z
    .object({
      bio: z.string().max(280).optional(),
      avatar_url: z.string().max(500).optional(),
      default_timezone: z.string().optional(),
      show_on_leaderboard: z.boolean().optional(),
      preferred_language: z.string().max(10).optional(),
      daily_quran_target_pages: z.number().int().min(1).max(604).optional(),
    })
    .optional(),
});

export async function GET(request: Request) {
  try {
    const user = await requireAuth(request);
    return NextResponse.json(serializeUserMe(user));
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireAuth(request);
    const raw = await readJsonBody(request);
    const data = updateMeSchema.parse(raw);
    const db = getDb();

    if (data.full_name || data.username) {
      await db
        .update(schema.users)
        .set({
          ...(data.full_name ? { fullName: data.full_name.trim() } : {}),
          ...(data.username ? { username: data.username.trim() } : {}),
          updatedAt: new Date(),
        })
        .where(eq(schema.users.id, user.id));
    }

    if (data.profile) {
      const p = data.profile;
      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (p.bio !== undefined) patch.bio = p.bio.trim();
      if (p.avatar_url !== undefined) patch.avatarUrl = p.avatar_url.trim();
      if (p.default_timezone !== undefined) {
        patch.defaultTimezone = assertValidTimezoneName(p.default_timezone);
      }
      if (p.show_on_leaderboard !== undefined) patch.showOnLeaderboard = p.show_on_leaderboard;
      if (p.preferred_language !== undefined) patch.preferredLanguage = p.preferred_language;
      if (p.daily_quran_target_pages !== undefined) {
        patch.dailyQuranTargetPages = p.daily_quran_target_pages;
      }
      await db
        .update(schema.userProfiles)
        .set(patch)
        .where(eq(schema.userProfiles.userId, user.id));
    }

    const refreshed = await loadUserWithProfile(user.id);
    return NextResponse.json(serializeUserMe(refreshed!));
  } catch (err) {
    return handleRouteError(err);
  }
}
