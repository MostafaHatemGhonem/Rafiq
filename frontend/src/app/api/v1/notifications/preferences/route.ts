import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, schema } from "@/server/db";
import { requireAuth } from "@/server/lib/auth";
import { handleRouteError, readJsonBody } from "@/server/lib/http";
import {
  ensureNotificationPreferences,
  serializeNotificationPrefs,
} from "@/server/modules/notifications";

const prefsSchema = z.object({
  enable_all: z.boolean().optional(),
  daily_review_reminder: z.boolean().optional(),
  daily_review_reminder_time: z.string().max(8).optional(),
  grace_period_warning: z.boolean().optional(),
  goal_reminders: z.boolean().optional(),
  group_updates: z.boolean().optional(),
  motivational_reminders: z.boolean().optional(),
});

export async function GET(request: Request) {
  try {
    const user = await requireAuth(request);
    const prefs = await ensureNotificationPreferences(user.id);
    return NextResponse.json(serializeNotificationPrefs(prefs));
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireAuth(request);
    const prefs = await ensureNotificationPreferences(user.id);
    const raw = await readJsonBody(request);
    const data = prefsSchema.parse(raw);

    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (data.enable_all !== undefined) patch.enableAll = data.enable_all;
    if (data.daily_review_reminder !== undefined) {
      patch.dailyReviewReminder = data.daily_review_reminder;
    }
    if (data.daily_review_reminder_time !== undefined) {
      patch.dailyReviewReminderTime = data.daily_review_reminder_time;
    }
    if (data.grace_period_warning !== undefined) {
      patch.gracePeriodWarning = data.grace_period_warning;
    }
    if (data.goal_reminders !== undefined) patch.goalReminders = data.goal_reminders;
    if (data.group_updates !== undefined) patch.groupUpdates = data.group_updates;
    if (data.motivational_reminders !== undefined) {
      patch.motivationalReminders = data.motivational_reminders;
    }

    const db = getDb();
    const [updated] = await db
      .update(schema.notificationPreferences)
      .set(patch)
      .where(eq(schema.notificationPreferences.id, prefs.id))
      .returning();

    return NextResponse.json(serializeNotificationPrefs(updated));
  } catch (err) {
    return handleRouteError(err);
  }
}
