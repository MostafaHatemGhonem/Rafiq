import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { SignJWT, jwtVerify } from "jose";
import crypto from "node:crypto";
import { getDb, schema } from "@/server/db";
import { AppError } from "./http";

const ACCESS_TTL_SECONDS = 60 * 60 * 2; // 2 hours
const REFRESH_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days

function getJwtSecret(): Uint8Array {
  const secret =
    process.env.JWT_SECRET ||
    process.env.DJANGO_SECRET_KEY ||
    "rafiq-nextjs-dev-jwt-secret-change-in-production-9f8e7d6c5b4a";
  return new TextEncoder().encode(secret);
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function issueJwtPair(userId: string): Promise<{
  access: string;
  refresh: string;
}> {
  const secret = getJwtSecret();
  const accessJti = crypto.randomUUID();
  const refreshJti = crypto.randomUUID();

  const access = await new SignJWT({ type: "access" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setJti(accessJti)
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TTL_SECONDS}s`)
    .sign(secret);

  const refresh = await new SignJWT({ type: "refresh" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setJti(refreshJti)
    .setIssuedAt()
    .setExpirationTime(`${REFRESH_TTL_SECONDS}s`)
    .sign(secret);

  return { access, refresh };
}

export async function verifyJwt(
  token: string,
  expectedType: "access" | "refresh"
): Promise<{ userId: string; jti: string; exp: number }> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    if (payload.type !== expectedType || !payload.sub || !payload.jti || !payload.exp) {
      throw new AppError("رمز المصادقة غير صالح.", 401);
    }
    return {
      userId: payload.sub,
      jti: payload.jti,
      exp: payload.exp,
    };
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError("انتهت صلاحية الجلسة أو رمز المصادقة غير صالح.", 401);
  }
}

export async function isTokenRevoked(jti: string): Promise<boolean> {
  const db = getDb();
  const rows = await db
    .select({ id: schema.revokedTokens.id })
    .from(schema.revokedTokens)
    .where(eq(schema.revokedTokens.jti, jti))
    .limit(1);
  return rows.length > 0;
}

export async function revokeRefreshToken(token: string): Promise<void> {
  const verified = await verifyJwt(token, "refresh");
  const db = getDb();
  await db
    .insert(schema.revokedTokens)
    .values({
      jti: verified.jti,
      userId: verified.userId,
      expiresAt: new Date(verified.exp * 1000),
    })
    .onConflictDoNothing();
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  username: string;
  fullName: string;
  dateJoined: Date;
  profile: {
    bio: string;
    avatarUrl: string;
    defaultTimezone: string;
    showOnLeaderboard: boolean;
    preferredLanguage: string;
    dailyQuranTargetPages: number;
    updatedAt: Date;
  };
}

export async function loadUserWithProfile(userId: string): Promise<AuthenticatedUser | null> {
  const db = getDb();
  const [user] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .limit(1);
  if (!user || !user.isActive) return null;

  let [profile] = await db
    .select()
    .from(schema.userProfiles)
    .where(eq(schema.userProfiles.userId, user.id))
    .limit(1);

  if (!profile) {
    const [created] = await db
      .insert(schema.userProfiles)
      .values({ userId: user.id })
      .returning();
    profile = created;
  }

  return {
    id: user.id,
    email: user.email,
    username: user.username,
    fullName: user.fullName,
    dateJoined: user.dateJoined,
    profile: {
      bio: profile.bio,
      avatarUrl: profile.avatarUrl,
      defaultTimezone: profile.defaultTimezone,
      showOnLeaderboard: profile.showOnLeaderboard,
      preferredLanguage: profile.preferredLanguage,
      dailyQuranTargetPages: profile.dailyQuranTargetPages,
      updatedAt: profile.updatedAt,
    },
  };
}

export function serializeUserMe(u: AuthenticatedUser) {
  return {
    id: u.id,
    email: u.email,
    username: u.username,
    full_name: u.fullName,
    date_joined: u.dateJoined.toISOString(),
    profile: {
      bio: u.profile.bio,
      avatar_url: u.profile.avatarUrl,
      default_timezone: u.profile.defaultTimezone,
      show_on_leaderboard: u.profile.showOnLeaderboard,
      preferred_language: u.profile.preferredLanguage,
      daily_quran_target_pages: u.profile.dailyQuranTargetPages,
      updated_at: u.profile.updatedAt.toISOString(),
    },
  };
}

export async function optionalAuth(request: Request): Promise<AuthenticatedUser | null> {
  const header = request.headers.get("authorization") || "";
  if (!header.toLowerCase().startsWith("bearer ")) return null;
  const token = header.slice(7).trim();
  if (!token) return null;
  try {
    const verified = await verifyJwt(token, "access");
    return await loadUserWithProfile(verified.userId);
  } catch {
    return null;
  }
}

export async function requireAuth(request: Request): Promise<AuthenticatedUser> {
  const header = request.headers.get("authorization") || "";
  if (!header.toLowerCase().startsWith("bearer ")) {
    throw new AppError("يرجى تسجيل الدخول للوصول إلى هذه الصفحة.", 401);
  }
  const token = header.slice(7).trim();
  const verified = await verifyJwt(token, "access");
  const user = await loadUserWithProfile(verified.userId);
  if (!user) {
    throw new AppError("الحساب غير موجود أو غير نشط.", 401);
  }
  return user;
}
