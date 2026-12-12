import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/server/lib/auth";
import { handleRouteError, readJsonBody } from "@/server/lib/http";
import { createGroup, listUserActiveGroups } from "@/server/modules/groups";

const createGroupSchema = z.object({
  name: z.string().min(1, "اسم المجموعة مطلوب.").max(120),
  description: z.string().max(1000).optional().default(""),
  timezone: z.string().optional().default("Africa/Cairo"),
  enable_leaderboard: z.boolean().optional().default(true),
  enable_congregation_bonus: z.boolean().optional().default(true),
});

export async function GET(request: Request) {
  try {
    const user = await requireAuth(request);
    const list = await listUserActiveGroups(user.id);
    return NextResponse.json(list);
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    const raw = await readJsonBody(request);
    const data = createGroupSchema.parse(raw);
    const created = await createGroup({
      creatorId: user.id,
      name: data.name,
      description: data.description,
      timezone: data.timezone,
      enableLeaderboard: data.enable_leaderboard,
      enableCongregationBonus: data.enable_congregation_bonus,
    });
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
