import { and, eq, gte, inArray, lte, ne } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { AppError } from "@/server/lib/http";
import {
  addDays,
  type DateWindowStatus,
  getDateWindowStatus,
  getLocalToday,
} from "@/server/lib/timezones";
import { getActiveMembership, listUserActiveGroupTimezones } from "./groups";
import { evaluateAndAwardBadges, upsertOrVoidPointTx, XP_VALUES } from "./points";

export const ORDERED_PRAYERS = [
  { key: "fajr", label: "الفجر" },
  { key: "dhuhr", label: "الظهر" },
  { key: "asr", label: "العصر" },
  { key: "maghrib", label: "المغرب" },
  { key: "isha", label: "العشاء" },
] as const;

export const PRAYER_STATUS_LABELS: Record<string, string> = {
  on_time: "أُديت في الوقت",
  late: "أُديت متأخرة",
  missed: "لم أؤدِّها",
  not_recorded: "لم يتم التسجيل",
};

export const QURAN_TYPE_LABELS: Record<string, string> = {
  reading: "الورد اليومي / تلاوة",
  memorization: "حفظ جديد",
  revision: "مراجعة محفوظ",
};

export const QURAN_STATUS_LABELS: Record<string, string> = {
  completed: "مكتمل",
  partial: "إنجاز جزئي",
  not_performed: "لم أؤدِّه",
  not_recorded: "لم يتم التسجيل",
};

export const CORE_ADHKAR_CATEGORIES = [
  { key: "morning", label: "أذكار الصباح" },
  { key: "evening", label: "أذكار المساء" },
  { key: "after_prayer", label: "أذكار ما بعد الصلاة" },
  { key: "sleep", label: "أذكار النوم" },
] as const;

export const ADHKAR_LABELS: Record<string, string> = {
  morning: "أذكار الصباح",
  evening: "أذكار المساء",
  after_prayer: "أذكار ما بعد الصلاة",
  sleep: "أذكار النوم",
  general: "ذكر مطلق",
};

export const ADHKAR_STATUS_LABELS: Record<string, string> = {
  completed: "مكتمل",
  not_performed: "لم أؤدِّه",
  not_recorded: "لم يتم التسجيل",
};

export async function resolveUserDateWindow(params: {
  userId: string;
  targetDate: string;
  fallbackTz: string;
  group?: typeof schema.groups.$inferSelect | null;
  nowUtc?: Date;
}): Promise<DateWindowStatus> {
  const { userId, targetDate, fallbackTz, group, nowUtc } = params;

  if (group) {
    const member = await getActiveMembership(userId, group.id);
    if (!member) {
      throw new AppError("لست عضوًا نشطًا في المجموعة المحددة.", 403);
    }
    return getDateWindowStatus(targetDate, group.timezone, nowUtc);
  }

  const groupTzs = await listUserActiveGroupTimezones(userId);
  if (groupTzs.length > 0) {
    const statuses = groupTzs.map((tz) => getDateWindowStatus(targetDate, tz, nowUtc));
    const editable = statuses.filter((s) => s.is_editable);
    if (editable.length > 0) {
      return editable.sort((a, b) => b.remaining_grace_seconds - a.remaining_grace_seconds)[0];
    }
    return statuses[0];
  }

  return getDateWindowStatus(targetDate, fallbackTz || "Africa/Cairo", nowUtc);
}

export async function assertDateEditableForUser(params: {
  userId: string;
  targetDate: string;
  fallbackTz: string;
  group?: typeof schema.groups.$inferSelect | null;
  nowUtc?: Date;
}): Promise<DateWindowStatus> {
  const window = await resolveUserDateWindow(params);
  if (!window.is_editable) {
    throw new AppError(window.reason, 400, {
      target_date: params.targetDate,
      timezone: window.timezone,
      is_read_only: window.is_read_only,
      grace_deadline_at: window.grace_deadline_at,
    });
  }
  return window;
}

export async function resolveDefaultTodayForUser(
  userId: string,
  fallbackTz: string,
  group?: typeof schema.groups.$inferSelect | null
): Promise<string> {
  if (group) return getLocalToday(group.timezone);
  const groupTzs = await listUserActiveGroupTimezones(userId);
  return getLocalToday(groupTzs[0] || fallbackTz || "Africa/Cairo");
}

export async function buildUserDayTrackingSnapshot(params: {
  userId: string;
  targetDate: string;
  fallbackTz: string;
  group?: typeof schema.groups.$inferSelect | null;
  nowUtc?: Date;
}) {
  const db = getDb();
  const window = await resolveUserDateWindow(params);

  const [dbPrayers, dbQuran, dbAdhkar, dbHabits] = await Promise.all([
    db
      .select()
      .from(schema.prayerRecords)
      .where(
        and(
          eq(schema.prayerRecords.userId, params.userId),
          eq(schema.prayerRecords.date, params.targetDate)
        )
      ),
    db
      .select()
      .from(schema.quranRecords)
      .where(
        and(
          eq(schema.quranRecords.userId, params.userId),
          eq(schema.quranRecords.date, params.targetDate)
        )
      ),
    db
      .select()
      .from(schema.adhkarRecords)
      .where(
        and(
          eq(schema.adhkarRecords.userId, params.userId),
          eq(schema.adhkarRecords.date, params.targetDate)
        )
      ),
    db
      .select({
        rec: schema.habitRecords,
        def: schema.goalDefinitions,
      })
      .from(schema.habitRecords)
      .innerJoin(
        schema.goalDefinitions,
        eq(schema.habitRecords.goalDefinitionId, schema.goalDefinitions.id)
      )
      .where(
        and(
          eq(schema.habitRecords.userId, params.userId),
          eq(schema.habitRecords.date, params.targetDate)
        )
      ),
  ]);

  const prayerMap = new Map(dbPrayers.map((r) => [r.prayer, r]));
  const prayersByKey: Record<string, {
    id: string | null;
    prayer: string;
    prayer_display: string;
    status: string;
    status_display: string;
    in_congregation: boolean;
    in_mosque: boolean;
    first_row: boolean;
    notes: string;
    is_recorded: boolean;
    updated_at: string | null;
  }> = {};

  const prayers = ORDERED_PRAYERS.map(({ key, label }) => {
    const rec = prayerMap.get(key);
    const entry = rec
      ? {
          id: rec.id,
          prayer: key,
          prayer_display: label,
          status: rec.status,
          status_display: PRAYER_STATUS_LABELS[rec.status] || rec.status,
          in_congregation: rec.inCongregation,
          in_mosque: rec.inMosque,
          first_row: rec.firstRow,
          notes: rec.notes,
          is_recorded: rec.status !== "not_recorded",
          updated_at: rec.updatedAt.toISOString(),
        }
      : {
          id: null,
          prayer: key,
          prayer_display: label,
          status: "not_recorded",
          status_display: PRAYER_STATUS_LABELS.not_recorded,
          in_congregation: false,
          in_mosque: false,
          first_row: false,
          notes: "",
          is_recorded: false,
          updated_at: null,
        };
    prayersByKey[key] = entry;
    return entry;
  });

  const quranMap = new Map(dbQuran.map((r) => [r.recordType, r]));
  const quranByType: Record<string, {
    id: string | null;
    record_type: string;
    record_type_display: string;
    status: string;
    status_display: string;
    pages_count: number;
    juz_count: number;
    from_surah: string;
    from_ayah: number | null;
    to_surah: string;
    to_ayah: number | null;
    from_page: number | null;
    to_page: number | null;
    notes: string;
    is_recorded: boolean;
    updated_at: string | null;
  }> = {};

  const quran: (typeof quranByType)[string][] = [];
  for (const rType of ["reading", "memorization", "revision"] as const) {
    const rec = quranMap.get(rType);
    if (rec) {
      const entry = {
        id: rec.id,
        record_type: rType,
        record_type_display: QURAN_TYPE_LABELS[rType],
        status: rec.status,
        status_display: QURAN_STATUS_LABELS[rec.status] || rec.status,
        pages_count: Number(rec.pagesCount),
        juz_count: Number(rec.juzCount),
        from_surah: rec.fromSurah,
        from_ayah: rec.fromAyah,
        to_surah: rec.toSurah,
        to_ayah: rec.toAyah,
        from_page: rec.fromPage,
        to_page: rec.toPage,
        notes: rec.notes,
        is_recorded: rec.status !== "not_recorded",
        updated_at: rec.updatedAt.toISOString(),
      };
      quran.push(entry);
      quranByType[rType] = entry;
    } else if (rType === "reading") {
      const entry = {
        id: null,
        record_type: rType,
        record_type_display: QURAN_TYPE_LABELS[rType],
        status: "not_recorded",
        status_display: QURAN_STATUS_LABELS.not_recorded,
        pages_count: 0,
        juz_count: 0,
        from_surah: "",
        from_ayah: null,
        to_surah: "",
        to_ayah: null,
        from_page: null,
        to_page: null,
        notes: "",
        is_recorded: false,
        updated_at: null,
      };
      quran.push(entry);
      quranByType[rType] = entry;
    }
  }

  const adhkarMap = new Map(dbAdhkar.map((r) => [r.category, r]));
  const adhkarByCategory: Record<string, {
    id: string | null;
    category: string;
    category_display: string;
    status: string;
    status_display: string;
    repetitions_count: number | null;
    notes: string;
    is_recorded: boolean;
    updated_at: string | null;
  }> = {};

  const categoriesToEmit: string[] = CORE_ADHKAR_CATEGORIES.map((c) => c.key);
  if (adhkarMap.has("general")) categoriesToEmit.push("general");

  const adhkar = categoriesToEmit.map((cat) => {
    const rec = adhkarMap.get(cat);
    const entry = rec
      ? {
          id: rec.id,
          category: cat,
          category_display: ADHKAR_LABELS[cat] || cat,
          status: rec.status,
          status_display: ADHKAR_STATUS_LABELS[rec.status] || rec.status,
          repetitions_count: rec.repetitionsCount,
          notes: rec.notes,
          is_recorded: rec.status !== "not_recorded",
          updated_at: rec.updatedAt.toISOString(),
        }
      : {
          id: null,
          category: cat,
          category_display: ADHKAR_LABELS[cat] || cat,
          status: "not_recorded",
          status_display: ADHKAR_STATUS_LABELS.not_recorded,
          repetitions_count: null,
          notes: "",
          is_recorded: false,
          updated_at: null,
        };
    adhkarByCategory[cat] = entry;
    return entry;
  });

  const habitsByDefId: Record<string, {
    id: string;
    goal_definition_id: string;
    title: string;
    unit: string;
    status: string;
    status_display: string;
    achieved_value: number;
    notes: string;
    is_recorded: boolean;
    updated_at: string;
  }> = {};

  const habits = dbHabits.map(({ rec, def }) => {
    const entry = {
      id: rec.id,
      goal_definition_id: rec.goalDefinitionId,
      title: def.name,
      unit: def.defaultUnit,
      status: rec.status,
      status_display: QURAN_STATUS_LABELS[rec.status] || rec.status,
      achieved_value: rec.achievedValue,
      notes: rec.notes,
      is_recorded: rec.status !== "not_recorded",
      updated_at: rec.updatedAt.toISOString(),
    };
    habitsByDefId[rec.goalDefinitionId] = entry;
    return entry;
  });

  return {
    date: params.targetDate,
    window,
    prayers,
    prayersByKey,
    quran,
    quranByType,
    adhkar,
    adhkarByCategory,
    habits,
    habitsByDefId,
  };
}

export async function upsertPrayerRecord(params: {
  userId: string;
  fallbackTz: string;
  recordDate: string;
  prayer: string;
  status: string;
  inCongregation?: boolean;
  inMosque?: boolean;
  firstRow?: boolean;
  notes?: string;
  group?: typeof schema.groups.$inferSelect | null;
}) {
  await assertDateEditableForUser({
    userId: params.userId,
    targetDate: params.recordDate,
    fallbackTz: params.fallbackTz,
    group: params.group,
  });

  let inCongregation = Boolean(params.inCongregation);
  let inMosque = Boolean(params.inMosque);
  let firstRow = Boolean(params.firstRow);
  if (params.status === "missed" || params.status === "not_recorded") {
    inCongregation = false;
    inMosque = false;
    firstRow = false;
  } else if (firstRow) {
    inCongregation = true;
  }

  const db = getDb();
  const [record] = await db
    .insert(schema.prayerRecords)
    .values({
      userId: params.userId,
      date: params.recordDate,
      prayer: params.prayer,
      status: params.status,
      inCongregation,
      inMosque,
      firstRow,
      notes: (params.notes || "").trim(),
    })
    .onConflictDoUpdate({
      target: [schema.prayerRecords.userId, schema.prayerRecords.date, schema.prayerRecords.prayer],
      set: {
        status: params.status,
        inCongregation,
        inMosque,
        firstRow,
        notes: (params.notes || "").trim(),
        updatedAt: new Date(),
      },
    })
    .returning();

  const prayerLabel = ORDERED_PRAYERS.find((p) => p.key === record.prayer)?.label || record.prayer;
  const baseKey = `${record.userId}:prayer:${record.date}:${record.prayer}`;
  const congKey = `${record.userId}:prayer_cong:${record.date}:${record.prayer}`;

  if (record.status === "on_time") {
    await upsertOrVoidPointTx({
      userId: record.userId,
      idempotencyKey: baseKey,
      shouldBeActive: true,
      eventType: "prayer_on_time",
      points: XP_VALUES.prayer_on_time.points,
      activityDate: record.date,
      referenceType: "prayer_record",
      referenceId: record.id,
      description: `صلاة ${prayerLabel} في وقتها`,
    });
  } else if (record.status === "late") {
    await upsertOrVoidPointTx({
      userId: record.userId,
      idempotencyKey: baseKey,
      shouldBeActive: true,
      eventType: "prayer_late",
      points: XP_VALUES.prayer_late.points,
      activityDate: record.date,
      referenceType: "prayer_record",
      referenceId: record.id,
      description: `تسجيل صلاة ${prayerLabel}`,
    });
  } else {
    await upsertOrVoidPointTx({
      userId: record.userId,
      idempotencyKey: baseKey,
      shouldBeActive: false,
      eventType: "prayer_on_time",
      points: XP_VALUES.prayer_on_time.points,
      activityDate: record.date,
      referenceType: "prayer_record",
      referenceId: record.id,
      description: `صلاة ${prayerLabel}`,
    });
  }

  const earnedCong =
    (record.status === "on_time" || record.status === "late") &&
    (record.inCongregation || record.inMosque);
  await upsertOrVoidPointTx({
    userId: record.userId,
    idempotencyKey: congKey,
    shouldBeActive: earnedCong,
    eventType: "prayer_congregation_bonus",
    points: XP_VALUES.prayer_congregation_bonus.points,
    activityDate: record.date,
    referenceType: "prayer_record",
    referenceId: record.id,
    description: `صلاة ${prayerLabel} في جماعة`,
  });

  await evaluateAndAwardBadges(record.userId, params.fallbackTz);

  return {
    id: record.id,
    date: record.date,
    prayer: record.prayer,
    prayer_display: prayerLabel,
    status: record.status,
    status_display: PRAYER_STATUS_LABELS[record.status] || record.status,
    in_congregation: record.inCongregation,
    in_mosque: record.inMosque,
    first_row: record.firstRow,
    notes: record.notes,
    updated_at: record.updatedAt.toISOString(),
  };
}

export async function upsertQuranRecord(params: {
  userId: string;
  fallbackTz: string;
  recordDate: string;
  recordType: string;
  status: string;
  pagesCount: number;
  juzCount?: number;
  fromSurah?: string;
  fromAyah?: number | null;
  toSurah?: string;
  toAyah?: number | null;
  fromPage?: number | null;
  toPage?: number | null;
  notes?: string;
  group?: typeof schema.groups.$inferSelect | null;
}) {
  await assertDateEditableForUser({
    userId: params.userId,
    targetDate: params.recordDate,
    fallbackTz: params.fallbackTz,
    group: params.group,
  });

  let pages = params.pagesCount;
  let juz = params.juzCount ?? 0;
  let fromPage = params.fromPage ?? null;
  let toPage = params.toPage ?? null;
  if ((fromPage === null) !== (toPage === null)) {
    throw new AppError("يجب تحديد صفحة البداية والنهاية معًا.", 400);
  }
  if (
    fromPage !== null &&
    toPage !== null &&
    (fromPage < 1 || toPage > 604 || fromPage > toPage)
  ) {
    throw new AppError("نطاق صفحات القرآن غير صحيح.", 400);
  }
  if (params.status === "not_performed" || params.status === "not_recorded") {
    pages = 0;
    juz = 0;
    fromPage = null;
    toPage = null;
  } else if (fromPage !== null && toPage !== null) {
    pages = toPage - fromPage + 1;
    juz = 0;
  }
  if (juz === 0 && pages > 0) {
    juz = Math.round((pages / 20) * 100) / 100;
  }

  const db = getDb();
  const [record] = await db
    .insert(schema.quranRecords)
    .values({
      userId: params.userId,
      date: params.recordDate,
      recordType: params.recordType,
      status: params.status,
      pagesCount: pages.toFixed(2),
      juzCount: juz.toFixed(2),
      fromSurah: (params.fromSurah || "").trim(),
      fromAyah: params.fromAyah ?? null,
      toSurah: (params.toSurah || "").trim(),
      toAyah: params.toAyah ?? null,
      fromPage,
      toPage,
      notes: (params.notes || "").trim(),
    })
    .onConflictDoUpdate({
      target: [
        schema.quranRecords.userId,
        schema.quranRecords.date,
        schema.quranRecords.recordType,
      ],
      set: {
        status: params.status,
        pagesCount: pages.toFixed(2),
        juzCount: juz.toFixed(2),
        fromSurah: (params.fromSurah || "").trim(),
        fromAyah: params.fromAyah ?? null,
        toSurah: (params.toSurah || "").trim(),
        toAyah: params.toAyah ?? null,
        fromPage,
        toPage,
        notes: (params.notes || "").trim(),
        updatedAt: new Date(),
      },
    })
    .returning();

  const evType =
    record.recordType === "memorization"
      ? "quran_memorization"
      : record.recordType === "revision"
      ? "quran_revision"
      : "quran_wird";

  const active =
    (record.status === "completed" || record.status === "partial") &&
    (Number(record.pagesCount) > 0 || record.status === "completed");

  await upsertOrVoidPointTx({
    userId: record.userId,
    idempotencyKey: `${record.userId}:quran:${record.date}:${record.recordType}`,
    shouldBeActive: active,
    eventType: evType,
    points: XP_VALUES[evType].points,
    activityDate: record.date,
    referenceType: "quran_record",
    referenceId: record.id,
    description: QURAN_TYPE_LABELS[record.recordType] || record.recordType,
  });

  await evaluateAndAwardBadges(record.userId, params.fallbackTz);

  return {
    id: record.id,
    date: record.date,
    record_type: record.recordType,
    record_type_display: QURAN_TYPE_LABELS[record.recordType] || record.recordType,
    status: record.status,
    status_display: QURAN_STATUS_LABELS[record.status] || record.status,
    pages_count: Number(record.pagesCount),
    juz_count: Number(record.juzCount),
    from_surah: record.fromSurah,
    from_ayah: record.fromAyah,
    to_surah: record.toSurah,
    to_ayah: record.toAyah,
    from_page: record.fromPage,
    to_page: record.toPage,
    notes: record.notes,
    updated_at: record.updatedAt.toISOString(),
  };
}

export async function upsertAdhkarRecord(params: {
  userId: string;
  fallbackTz: string;
  recordDate: string;
  category: string;
  status: string;
  repetitionsCount?: number | null;
  notes?: string;
  group?: typeof schema.groups.$inferSelect | null;
}) {
  await assertDateEditableForUser({
    userId: params.userId,
    targetDate: params.recordDate,
    fallbackTz: params.fallbackTz,
    group: params.group,
  });

  const db = getDb();
  const [record] = await db
    .insert(schema.adhkarRecords)
    .values({
      userId: params.userId,
      date: params.recordDate,
      category: params.category,
      status: params.status,
      repetitionsCount: params.repetitionsCount ?? null,
      notes: (params.notes || "").trim(),
    })
    .onConflictDoUpdate({
      target: [
        schema.adhkarRecords.userId,
        schema.adhkarRecords.date,
        schema.adhkarRecords.category,
      ],
      set: {
        status: params.status,
        repetitionsCount: params.repetitionsCount ?? null,
        notes: (params.notes || "").trim(),
        updatedAt: new Date(),
      },
    })
    .returning();

  await upsertOrVoidPointTx({
    userId: record.userId,
    idempotencyKey: `${record.userId}:adhkar:${record.date}:${record.category}`,
    shouldBeActive: record.status === "completed",
    eventType: "adhkar_completed",
    points: XP_VALUES.adhkar_completed.points,
    activityDate: record.date,
    referenceType: "adhkar_record",
    referenceId: record.id,
    description: ADHKAR_LABELS[record.category] || record.category,
  });

  await evaluateAndAwardBadges(record.userId, params.fallbackTz);

  return {
    id: record.id,
    date: record.date,
    category: record.category,
    category_display: ADHKAR_LABELS[record.category] || record.category,
    status: record.status,
    status_display: ADHKAR_STATUS_LABELS[record.status] || record.status,
    repetitions_count: record.repetitionsCount,
    notes: record.notes,
    updated_at: record.updatedAt.toISOString(),
  };
}

export async function upsertHabitRecord(params: {
  userId: string;
  fallbackTz: string;
  recordDate: string;
  goalDefinitionId: string;
  status: string;
  achievedValue?: number;
  notes?: string;
  group?: typeof schema.groups.$inferSelect | null;
}) {
  await assertDateEditableForUser({
    userId: params.userId,
    targetDate: params.recordDate,
    fallbackTz: params.fallbackTz,
    group: params.group,
  });

  const db = getDb();
  const [def] = await db
    .select()
    .from(schema.goalDefinitions)
    .where(eq(schema.goalDefinitions.id, params.goalDefinitionId))
    .limit(1);
  if (!def) {
    throw new AppError("تعريف الهدف غير موجود.", 400);
  }

  const achieved =
    params.status === "not_performed" || params.status === "not_recorded"
      ? 0
      : params.achievedValue ?? 1;

  const [record] = await db
    .insert(schema.habitRecords)
    .values({
      userId: params.userId,
      goalDefinitionId: def.id,
      date: params.recordDate,
      status: params.status,
      achievedValue: achieved,
      notes: (params.notes || "").trim(),
    })
    .onConflictDoUpdate({
      target: [
        schema.habitRecords.userId,
        schema.habitRecords.goalDefinitionId,
        schema.habitRecords.date,
      ],
      set: {
        status: params.status,
        achievedValue: achieved,
        notes: (params.notes || "").trim(),
        updatedAt: new Date(),
      },
    })
    .returning();

  await upsertOrVoidPointTx({
    userId: record.userId,
    idempotencyKey: `${record.userId}:habit:${record.date}:${def.id}`,
    shouldBeActive: record.status === "completed",
    eventType: "habit_completed",
    points: XP_VALUES.habit_completed.points,
    activityDate: record.date,
    referenceType: "habit_record",
    referenceId: record.id,
    description: `إتمام هدف: ${def.name}`,
  });

  await evaluateAndAwardBadges(record.userId, params.fallbackTz);

  return {
    id: record.id,
    date: record.date,
    goal_definition: def.id,
    title: def.name,
    status: record.status,
    status_display: QURAN_STATUS_LABELS[record.status] || record.status,
    achieved_value: record.achievedValue,
    notes: record.notes,
    updated_at: record.updatedAt.toISOString(),
  };
}

export async function getUserPrivateStats(userId: string, endDate: string, days = 7) {
  const db = getDb();
  const clampedDays = Math.max(1, Math.min(days, 90));
  const startDate = addDays(endDate, -(clampedDays - 1));
  const totalExpected = clampedDays * 5;

  const [prayers, quranRows, adhkarRows, streakPrayers] = await Promise.all([
    db
      .select()
      .from(schema.prayerRecords)
      .where(
        and(
          eq(schema.prayerRecords.userId, userId),
          gte(schema.prayerRecords.date, startDate),
          lte(schema.prayerRecords.date, endDate)
        )
      ),
    db
      .select()
      .from(schema.quranRecords)
      .where(
        and(
          eq(schema.quranRecords.userId, userId),
          gte(schema.quranRecords.date, startDate),
          lte(schema.quranRecords.date, endDate),
          inArray(schema.quranRecords.status, ["completed", "partial"])
        )
      ),
    db
      .select()
      .from(schema.adhkarRecords)
      .where(
        and(
          eq(schema.adhkarRecords.userId, userId),
          gte(schema.adhkarRecords.date, startDate),
          lte(schema.adhkarRecords.date, endDate),
          eq(schema.adhkarRecords.status, "completed")
        )
      ),
    db
      .select({ date: schema.prayerRecords.date })
      .from(schema.prayerRecords)
      .where(
        and(
          eq(schema.prayerRecords.userId, userId),
          gte(schema.prayerRecords.date, addDays(endDate, -60)),
          lte(schema.prayerRecords.date, endDate),
          inArray(schema.prayerRecords.status, ["on_time", "late"])
        )
      ),
  ]);

  let onTime = 0;
  let late = 0;
  let missed = 0;
  let congregation = 0;
  for (const r of prayers) {
    if (r.status === "on_time") {
      onTime += 1;
      if (r.inCongregation || r.inMosque) congregation += 1;
    } else if (r.status === "late") {
      late += 1;
      if (r.inCongregation || r.inMosque) congregation += 1;
    } else if (r.status === "missed") {
      missed += 1;
    }
  }
  const notRecorded = Math.max(0, totalExpected - (onTime + late + missed));
  const totalPages = quranRows.reduce((s, r) => s + Number(r.pagesCount || 0), 0);

  const countByDate: Record<string, number> = {};
  for (const p of streakPrayers) {
    countByDate[p.date] = (countByDate[p.date] || 0) + 1;
  }
  let streak = 0;
  let cursor = endDate;
  for (let i = 0; i < 60; i++) {
    if ((countByDate[cursor] || 0) >= 5) {
      streak += 1;
      cursor = addDays(cursor, -1);
    } else {
      break;
    }
  }

  return {
    period: { start_date: startDate, end_date: endDate, days: clampedDays },
    prayers: {
      total_expected: totalExpected,
      on_time_count: onTime,
      late_count: late,
      performed_total: onTime + late,
      missed_count: missed,
      not_recorded_count: notRecorded,
      congregation_count: congregation,
      completion_rate_percent:
        totalExpected > 0 ? Math.round(((onTime + late) / totalExpected) * 1000) / 10 : 0,
      current_full_prayer_streak_days: streak,
    },
    quran: { total_pages_read: Math.round(totalPages * 100) / 100 },
    adhkar: { completed_entries_count: adhkarRows.length },
    privacy_scope: "private_only",
  };
}

export async function getGroupAggregateActivityMetrics(
  memberIds: string[],
  targetDate: string,
  startDate?: string
) {
  if (memberIds.length === 0) {
    return {
      active_recorders_count: 0,
      prayers_completion_rate_percent: 0,
      total_quran_pages: 0,
    };
  }
  const db = getDb();
  const effStart = startDate || targetDate;
  const daysCount =
    Math.round((Date.parse(`${targetDate}T00:00:00Z`) - Date.parse(`${effStart}T00:00:00Z`)) / 86_400_000) +
    1;

  const [pRows, qRows, aRows, hRows] = await Promise.all([
    db
      .select({ userId: schema.prayerRecords.userId, status: schema.prayerRecords.status })
      .from(schema.prayerRecords)
      .where(
        and(
          inArray(schema.prayerRecords.userId, memberIds),
          gte(schema.prayerRecords.date, effStart),
          lte(schema.prayerRecords.date, targetDate),
          ne(schema.prayerRecords.status, "not_recorded")
        )
      ),
    db
      .select({
        userId: schema.quranRecords.userId,
        status: schema.quranRecords.status,
        pagesCount: schema.quranRecords.pagesCount,
      })
      .from(schema.quranRecords)
      .where(
        and(
          inArray(schema.quranRecords.userId, memberIds),
          gte(schema.quranRecords.date, effStart),
          lte(schema.quranRecords.date, targetDate),
          ne(schema.quranRecords.status, "not_recorded")
        )
      ),
    db
      .select({ userId: schema.adhkarRecords.userId })
      .from(schema.adhkarRecords)
      .where(
        and(
          inArray(schema.adhkarRecords.userId, memberIds),
          gte(schema.adhkarRecords.date, effStart),
          lte(schema.adhkarRecords.date, targetDate),
          ne(schema.adhkarRecords.status, "not_recorded")
        )
      ),
    db
      .select({ userId: schema.habitRecords.userId })
      .from(schema.habitRecords)
      .where(
        and(
          inArray(schema.habitRecords.userId, memberIds),
          gte(schema.habitRecords.date, effStart),
          lte(schema.habitRecords.date, targetDate),
          ne(schema.habitRecords.status, "not_recorded")
        )
      ),
  ]);

  const activeSet = new Set<string>();
  let performedPrayers = 0;
  for (const r of pRows) {
    activeSet.add(r.userId);
    if (r.status === "on_time" || r.status === "late") performedPrayers += 1;
  }
  let totalPages = 0;
  for (const r of qRows) {
    activeSet.add(r.userId);
    if (r.status === "completed" || r.status === "partial") {
      totalPages += Number(r.pagesCount || 0);
    }
  }
  for (const r of aRows) activeSet.add(r.userId);
  for (const r of hRows) activeSet.add(r.userId);

  const possiblePrayers = memberIds.length * 5 * Math.max(1, daysCount);
  return {
    active_recorders_count: activeSet.size,
    prayers_completion_rate_percent:
      possiblePrayers > 0 ? Math.round((performedPrayers / possiblePrayers) * 1000) / 10 : 0,
    total_quran_pages: Math.round(totalPages * 100) / 100,
  };
}
