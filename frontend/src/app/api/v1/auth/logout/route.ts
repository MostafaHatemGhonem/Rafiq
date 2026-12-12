import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, revokeRefreshToken } from "@/server/lib/auth";
import { handleRouteError, readJsonBody } from "@/server/lib/http";

const logoutSchema = z.object({
  refresh: z.string().min(1),
});

export async function POST(request: Request) {
  try {
    await requireAuth(request);
    const raw = await readJsonBody(request);
    const { refresh } = logoutSchema.parse(raw);
    await revokeRefreshToken(refresh);
    return NextResponse.json({ detail: "تم تسجيل الخروج بنجاح." });
  } catch (err) {
    return handleRouteError(err);
  }
}
