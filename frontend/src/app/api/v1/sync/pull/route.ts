import { NextResponse } from "next/server";
import { requireAuth } from "@/server/lib/auth";
import { AppError, handleRouteError } from "@/server/lib/http";
import { pullUserSyncDeltas } from "@/server/modules/sync";

export async function GET(request: Request) {
  try {
    const user = await requireAuth(request);
    const { searchParams } = new URL(request.url);
    const rawSince = searchParams.get("since_revision") ?? "0";
    const sinceRevision = Number(rawSince);

    if (!Number.isFinite(sinceRevision) || sinceRevision < 0) {
      throw new AppError("قيمة since_revision غير صالحة.", 400);
    }

    const response = await pullUserSyncDeltas(user, sinceRevision);
    return NextResponse.json(response);
  } catch (err) {
    return handleRouteError(err);
  }
}
