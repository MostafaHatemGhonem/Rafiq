import { and, asc, eq, gt, sql } from "drizzle-orm";
import type {
  SyncedEntityRecordWire,
  SyncedHabitEntryWire,
  SyncedUserDataWire,
  SyncPullResponse,
  SyncPushItemResult,
  SyncPushOperationWire,
  SyncPushResponse,
} from "@/lib/offline/sync/sync.types";
import { getDb, schema } from "@/server/db";
import type { AuthenticatedUser } from "@/server/lib/auth";
import { AppError } from "@/server/lib/http";
import {
  upsertAdhkarRecord,
  upsertHabitRecord,
  upsertPrayerRecord,
} from "./tracking";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function getCurrentUserServerRevision(userId: string): Promise<number> {
  const db = getDb();
  const [row] = await db
    .select({ lastRevision: schema.userSyncCounters.lastRevision })
    .from(schema.userSyncCounters)
    .where(eq(schema.userSyncCounters.userId, userId))
    .limit(1);
  return row?.lastRevision ?? 0;
}

export async function nextUserServerRevision(userId: string): Promise<number> {
  const db = getDb();
  const [row] = await db
    .insert(schema.userSyncCounters)
    .values({
      userId,
      lastRevision: 1,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [schema.userSyncCounters.userId],
      set: {
        lastRevision: sql`${schema.userSyncCounters.lastRevision} + 1`,
        updatedAt: new Date(),
      },
    })
    .returning({ lastRevision: schema.userSyncCounters.lastRevision });

  return row.lastRevision;
}

async function recordSyncReceipt(params: {
  userId: string;
  op: SyncPushOperationWire;
  serverRevision: number;
  responseSnapshot?: SyncedEntityRecordWire | null;
}): Promise<void> {
  const db = getDb();
  await db
    .insert(schema.syncReceipts)
    .values({
      userId: params.userId,
      idempotencyKey: params.op.idempotencyKey.slice(0, 220),
      entity: String(params.op.entity).slice(0, 64),
      entityId: String(params.op.entityId).slice(0, 160),
      operation: String(params.op.operation).slice(0, 24),
      serverRevision: params.serverRevision,
      responseSnapshot: params.responseSnapshot ?? null,
    })
    .onConflictDoNothing();
}

async function maybeMirrorToMainHabitTracking(params: {
  user: AuthenticatedUser;
  goalKey: string;
  date: string;
  completed: boolean;
  achievedValue: number;
  notes: string;
}): Promise<void> {
  const db = getDb();
  const [def] = UUID_RE.test(params.goalKey)
    ? await db
        .select({ id: schema.goalDefinitions.id })
        .from(schema.goalDefinitions)
        .where(eq(schema.goalDefinitions.id, params.goalKey))
        .limit(1)
    : await db
        .select({ id: schema.goalDefinitions.id })
        .from(schema.goalDefinitions)
        .where(eq(schema.goalDefinitions.code, params.goalKey))
        .limit(1);

  if (!def) return;

  try {
    await upsertHabitRecord({
      userId: params.user.id,
      fallbackTz: params.user.profile.defaultTimezone,
      recordDate: params.date,
      goalDefinitionId: def.id,
      status: params.completed ? "completed" : "not_performed",
      achievedValue: params.completed ? Math.max(1, params.achievedValue) : 0,
      notes: params.notes,
    });
  } catch {
    // Keep offline habit entry synced even if main tracking XP window is already closed
  }
}

async function processSingleOperation(
  user: AuthenticatedUser,
  op: SyncPushOperationWire
): Promise<SyncPushItemResult> {
  const db = getDb();
  const idempotencyKey = op.idempotencyKey.trim();

  // 1. Strict Idempotency Check (Plan §5 & §6)
  const [existingReceipt] = await db
    .select()
    .from(schema.syncReceipts)
    .where(
      and(
        eq(schema.syncReceipts.userId, user.id),
        eq(schema.syncReceipts.idempotencyKey, idempotencyKey)
      )
    )
    .limit(1);

  if (existingReceipt) {
    return {
      id: op.id,
      idempotencyKey,
      entity: op.entity,
      entityId: op.entityId,
      status: "duplicate_ignored",
      serverRevision: existingReceipt.serverRevision,
      serverRecord:
        (existingReceipt.responseSnapshot as SyncedEntityRecordWire | null) ?? undefined,
    };
  }

  // 2. Entity-specific Conflict & Persistence Policies (Plan §6)
  if (op.entity === "user_data" || op.entity === "quran_progress") {
    const rawKey =
      typeof op.payload.key === "string" && op.payload.key.trim()
        ? op.payload.key.trim()
        : op.entity === "quran_progress"
          ? "quran-progress"
          : op.entityId.trim();

    if (!rawKey || rawKey.length > 160) {
      const currentRev = await getCurrentUserServerRevision(user.id);
      return {
        id: op.id,
        idempotencyKey,
        entity: op.entity,
        entityId: op.entityId,
        status: "rejected_permanent",
        serverRevision: currentRev,
        errorDetail: "مفتاح البيانات المحلية غير صالح.",
      };
    }

    const [existing] = await db
      .select()
      .from(schema.userDataEntries)
      .where(
        and(
          eq(schema.userDataEntries.userId, user.id),
          eq(schema.userDataEntries.key, rawKey)
        )
      )
      .limit(1);

    // Server-Issued Revision LWW Check (Plan §6):
    // If the server already holds a higher revision than what the client based its offline edit on,
    // protect the newer server revision from regressing (e.g., Laptop Ayah 35 rev 2 vs Mobile offline Ayah 20 rev 1).
    const clientBaseRev = op.baseServerRevision ?? 0;
    if (existing && clientBaseRev < existing.serverRevision) {
      const serverRecord: SyncedUserDataWire = {
        kind: "user_data",
        key: existing.key,
        value: existing.value,
        isDeleted: existing.isDeleted,
        serverRevision: existing.serverRevision,
        updatedAt: existing.updatedAt.getTime(),
      };

      await recordSyncReceipt({
        userId: user.id,
        op,
        serverRevision: existing.serverRevision,
        responseSnapshot: serverRecord,
      });

      return {
        id: op.id,
        idempotencyKey,
        entity: op.entity,
        entityId: op.entityId,
        status: "conflict_resolved",
        winner: "server",
        serverRevision: existing.serverRevision,
        serverRecord,
      };
    }

    const nextRevision = await nextUserServerRevision(user.id);
    const isDeleted = op.operation === "delete";
    const nextValue = isDeleted
      ? null
      : op.payload.value !== undefined
        ? op.payload.value
        : op.payload;
    const now = new Date();
    const clientTs =
      typeof op.clientUpdatedAt === "number" && Number.isFinite(op.clientUpdatedAt)
        ? new Date(op.clientUpdatedAt)
        : now;

    const [saved] = await db
      .insert(schema.userDataEntries)
      .values({
        userId: user.id,
        key: rawKey,
        value: nextValue,
        isDeleted,
        serverRevision: nextRevision,
        clientUpdatedAt: clientTs,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [schema.userDataEntries.userId, schema.userDataEntries.key],
        set: {
          value: nextValue,
          isDeleted,
          serverRevision: nextRevision,
          clientUpdatedAt: clientTs,
          updatedAt: now,
        },
      })
      .returning();

    const serverRecord: SyncedUserDataWire = {
      kind: "user_data",
      key: saved.key,
      value: saved.value,
      isDeleted: saved.isDeleted,
      serverRevision: saved.serverRevision,
      updatedAt: saved.updatedAt.getTime(),
    };

    await recordSyncReceipt({
      userId: user.id,
      op,
      serverRevision: nextRevision,
      responseSnapshot: serverRecord,
    });

    return {
      id: op.id,
      idempotencyKey,
      entity: op.entity,
      entityId: op.entityId,
      status: "applied",
      winner: "client",
      serverRevision: nextRevision,
      serverRecord,
    };
  }

  if (op.entity === "habit_entry") {
    const goalKey = String(op.payload.goalKey ?? "").trim();
    const date = String(op.payload.date ?? "").trim();
    const completed = Boolean(op.payload.completed);
    const achievedValue =
      typeof op.payload.achievedValue === "number" && Number.isFinite(op.payload.achievedValue)
        ? Math.max(0, Math.min(10_000, Math.trunc(op.payload.achievedValue)))
        : completed
          ? 1
          : 0;
    const notes = String(op.payload.notes ?? "").trim().slice(0, 255);

    if (!goalKey || goalKey.length > 120 || !ISO_DATE_RE.test(date)) {
      const currentRev = await getCurrentUserServerRevision(user.id);
      return {
        id: op.id,
        idempotencyKey,
        entity: op.entity,
        entityId: op.entityId,
        status: "rejected_permanent",
        serverRevision: currentRev,
        errorDetail: "بيانات إنجاز العادة غير صالحة (goalKey أو التاريخ).",
      };
    }

    const nextRevision = await nextUserServerRevision(user.id);
    const now = new Date();
    const clientTs =
      typeof op.clientUpdatedAt === "number" && Number.isFinite(op.clientUpdatedAt)
        ? new Date(op.clientUpdatedAt)
        : now;

    const [saved] = await db
      .insert(schema.offlineHabitEntries)
      .values({
        userId: user.id,
        goalKey,
        date,
        completed,
        achievedValue: completed ? achievedValue : 0,
        notes,
        serverRevision: nextRevision,
        clientUpdatedAt: clientTs,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [
          schema.offlineHabitEntries.userId,
          schema.offlineHabitEntries.goalKey,
          schema.offlineHabitEntries.date,
        ],
        set: {
          completed,
          achievedValue: completed ? achievedValue : 0,
          notes,
          serverRevision: nextRevision,
          clientUpdatedAt: clientTs,
          updatedAt: now,
        },
      })
      .returning();

    await maybeMirrorToMainHabitTracking({
      user,
      goalKey,
      date,
      completed,
      achievedValue,
      notes,
    });

    const serverRecord: SyncedHabitEntryWire = {
      kind: "habit_entry",
      goalKey: saved.goalKey,
      date: saved.date,
      completed: saved.completed,
      achievedValue: saved.achievedValue,
      notes: saved.notes,
      serverRevision: saved.serverRevision,
      updatedAt: saved.updatedAt.getTime(),
    };

    await recordSyncReceipt({
      userId: user.id,
      op,
      serverRevision: nextRevision,
      responseSnapshot: serverRecord,
    });

    return {
      id: op.id,
      idempotencyKey,
      entity: op.entity,
      entityId: op.entityId,
      status: "applied",
      winner: "client",
      serverRevision: nextRevision,
      serverRecord,
    };
  }

  if (op.entity === "dhikr_session") {
    const category = String(op.payload.category ?? "general").trim();
    const date = String(op.payload.date ?? "").trim();
    const completed = Boolean(op.payload.completed ?? true);
    const repetitionsCount =
      typeof op.payload.repetitionsCount === "number" ? op.payload.repetitionsCount : null;
    const notes = String(op.payload.notes ?? "").trim().slice(0, 255);

    if (!category || !ISO_DATE_RE.test(date)) {
      const currentRev = await getCurrentUserServerRevision(user.id);
      return {
        id: op.id,
        idempotencyKey,
        entity: op.entity,
        entityId: op.entityId,
        status: "rejected_permanent",
        serverRevision: currentRev,
        errorDetail: "بيانات جلسة الذكر غير صالحة.",
      };
    }

    try {
      await upsertAdhkarRecord({
        userId: user.id,
        fallbackTz: user.profile.defaultTimezone,
        recordDate: date,
        category,
        status: completed ? "completed" : "not_performed",
        repetitionsCount,
        notes,
      });
    } catch (err) {
      if (err instanceof AppError && err.status >= 400 && err.status < 500) {
        const currentRev = await getCurrentUserServerRevision(user.id);
        return {
          id: op.id,
          idempotencyKey,
          entity: op.entity,
          entityId: op.entityId,
          status: "rejected_permanent",
          serverRevision: currentRev,
          errorDetail: err.message,
        };
      }
      throw err;
    }

    const nextRevision = await nextUserServerRevision(user.id);
    await recordSyncReceipt({
      userId: user.id,
      op,
      serverRevision: nextRevision,
      responseSnapshot: null,
    });

    return {
      id: op.id,
      idempotencyKey,
      entity: op.entity,
      entityId: op.entityId,
      status: "applied",
      winner: "client",
      serverRevision: nextRevision,
    };
  }

  if (op.entity === "prayer_record") {
    const prayer = String(op.payload.prayer ?? "").trim();
    const date = String(op.payload.date ?? "").trim();
    const status = String(op.payload.status ?? "on_time").trim();

    if (!prayer || !ISO_DATE_RE.test(date)) {
      const currentRev = await getCurrentUserServerRevision(user.id);
      return {
        id: op.id,
        idempotencyKey,
        entity: op.entity,
        entityId: op.entityId,
        status: "rejected_permanent",
        serverRevision: currentRev,
        errorDetail: "بيانات سجل الصلاة غير صالحة.",
      };
    }

    try {
      await upsertPrayerRecord({
        userId: user.id,
        fallbackTz: user.profile.defaultTimezone,
        recordDate: date,
        prayer,
        status,
        inCongregation: Boolean(op.payload.inCongregation),
        inMosque: Boolean(op.payload.inMosque),
        firstRow: Boolean(op.payload.firstRow),
        notes: String(op.payload.notes ?? "").trim().slice(0, 255),
      });
    } catch (err) {
      if (err instanceof AppError && err.status >= 400 && err.status < 500) {
        const currentRev = await getCurrentUserServerRevision(user.id);
        return {
          id: op.id,
          idempotencyKey,
          entity: op.entity,
          entityId: op.entityId,
          status: "rejected_permanent",
          serverRevision: currentRev,
          errorDetail: err.message,
        };
      }
      throw err;
    }

    const nextRevision = await nextUserServerRevision(user.id);
    await recordSyncReceipt({
      userId: user.id,
      op,
      serverRevision: nextRevision,
      responseSnapshot: null,
    });

    return {
      id: op.id,
      idempotencyKey,
      entity: op.entity,
      entityId: op.entityId,
      status: "applied",
      winner: "client",
      serverRevision: nextRevision,
    };
  }

  const currentRev = await getCurrentUserServerRevision(user.id);
  return {
    id: op.id,
    idempotencyKey,
    entity: op.entity,
    entityId: op.entityId,
    status: "rejected_permanent",
    serverRevision: currentRev,
    errorDetail: `نوع الكيان (${op.entity}) غير مدعوم في محرك المزامنة.`,
  };
}

export async function processSyncPushBatch(
  user: AuthenticatedUser,
  operations: SyncPushOperationWire[]
): Promise<SyncPushResponse> {
  const results: SyncPushItemResult[] = [];

  // Process sequentially in logical creation order (Plan §5 rule 5)
  for (const op of operations) {
    const itemResult = await processSingleOperation(user, op);
    results.push(itemResult);
  }

  const latestServerRevision = await getCurrentUserServerRevision(user.id);
  return {
    results,
    latestServerRevision,
    serverTimestamp: Date.now(),
  };
}

export async function pullUserSyncDeltas(
  user: AuthenticatedUser,
  sinceRevisionRaw: number
): Promise<SyncPullResponse> {
  const db = getDb();
  const sinceRevision = Math.max(0, Math.trunc(sinceRevisionRaw || 0));

  const [userDataRows, habitRows, currentRev] = await Promise.all([
    db
      .select()
      .from(schema.userDataEntries)
      .where(
        and(
          eq(schema.userDataEntries.userId, user.id),
          gt(schema.userDataEntries.serverRevision, sinceRevision)
        )
      )
      .orderBy(asc(schema.userDataEntries.serverRevision)),
    db
      .select()
      .from(schema.offlineHabitEntries)
      .where(
        and(
          eq(schema.offlineHabitEntries.userId, user.id),
          gt(schema.offlineHabitEntries.serverRevision, sinceRevision)
        )
      )
      .orderBy(asc(schema.offlineHabitEntries.serverRevision)),
    getCurrentUserServerRevision(user.id),
  ]);

  const userData: SyncedUserDataWire[] = userDataRows
    // Fresh device bootstrap (`sinceRevision === 0`) doesn't need historical deleted tombstones
    .filter((row) => sinceRevision > 0 || !row.isDeleted)
    .map((row) => ({
      kind: "user_data",
      key: row.key,
      value: row.value,
      isDeleted: row.isDeleted,
      serverRevision: row.serverRevision,
      updatedAt: row.updatedAt.getTime(),
    }));

  const habitEntries: SyncedHabitEntryWire[] = habitRows.map((row) => ({
    kind: "habit_entry",
    goalKey: row.goalKey,
    date: row.date,
    completed: row.completed,
    achievedValue: row.achievedValue,
    notes: row.notes,
    serverRevision: row.serverRevision,
    updatedAt: row.updatedAt.getTime(),
  }));

  const maxRowRev = Math.max(
    currentRev,
    ...userDataRows.map((r) => r.serverRevision),
    ...habitRows.map((r) => r.serverRevision)
  );

  return {
    sinceRevision,
    latestServerRevision: maxRowRev,
    serverTimestamp: Date.now(),
    userData,
    habitEntries,
  };
}
