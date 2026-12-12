import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/server/lib/auth";
import { handleRouteError, readJsonBody } from "@/server/lib/http";
import { joinGroupByCode } from "@/server/modules/groups";

const joinSchema = z.object({
  code: z.string().min(1, "يرجى إدخال رمز الدعوة.").max(64),
});

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    const raw = await readJsonBody(request);
    const { code } = joinSchema.parse(raw);
    const res = await joinGroupByCode(user.id, user.email, code);
    return NextResponse.json(res);
  } catch (err) {
    return handleRouteError(err);
  }
}
