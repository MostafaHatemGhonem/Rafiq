import { NextResponse } from "next/server";
import { z } from "zod";
import {
  isTokenRevoked,
  issueJwtPair,
  loadUserWithProfile,
  revokeRefreshToken,
  verifyJwt,
} from "@/server/lib/auth";
import { AppError, handleRouteError, readJsonBody } from "@/server/lib/http";

const refreshSchema = z.object({
  refresh: z.string().min(1),
});

export async function POST(request: Request) {
  try {
    const raw = await readJsonBody(request);
    const { refresh } = refreshSchema.parse(raw);
    const verified = await verifyJwt(refresh, "refresh");
    if (await isTokenRevoked(verified.jti)) {
      throw new AppError("رمز التحديث ملغى أو تم استخدامه مسبقًا.", 401);
    }
    const user = await loadUserWithProfile(verified.userId);
    if (!user) throw new AppError("الحساب غير موجود.", 401);

    await revokeRefreshToken(refresh);
    const tokens = await issueJwtPair(user.id);
    return NextResponse.json(tokens);
  } catch (err) {
    return handleRouteError(err);
  }
}
