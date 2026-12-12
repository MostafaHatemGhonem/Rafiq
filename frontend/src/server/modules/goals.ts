import { and, asc, desc, eq, lte, or } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { AppError } from "@/server/lib/http";
import { getLocalToday } from "@/server/lib/timezones";
import { createNotification } from "./notifications";
import { calculateQuranRangeGoalProgress } from "./quran-goal-range";
import { buildUserDayTrackingSnapshot } from "./tracking";

export function serializeGoalDefinition(def: typeof schema.goalDefinitions.$inferSelect) {
  return {
    id: def.id,
    code: def.code,
    name: def.name,
    category: def.category,
    tracking_type: def.trackingType,
    tracking_key: def.trackingKey,
    default_unit: def.defaultUnit,
    default_target_value: def.defaultTargetValue,
    description: def.description,
    is_system: def.isSystem,
  };
}

function resolveQuranPageRange(params: {
  trackingType: string;
  fromPage?: number | null;
  toPage?: number | null;
}) {
  const fromPage = params.fromPage ?? null;
  const toPage = params.toPage ?? null;
  if (fromPage === null && toPage === null) {
    return { fromPage: null, toPage: null };
  }
  if (
    params.trackingType !== "quran" ||
    fromPage === null ||
    toPage === null ||
    !Number.isInteger(fromPage) ||
    !Number.isInteger(toPage) ||
    fromPage < 1 ||
    toPage > 604 ||
    fromPage > toPage
  ) {
    throw new AppError("نطاق الصفحات يجب أن يكون صحيحًا ومرتبطًا بهدف قرآن.", 400);
  }
  return { fromPage, toPage };
}

function getGoalTargetValue(
  requestedValue: number | undefined,
  defaultValue: number,
  pageRange: { fromPage: number | null; toPage: number | null }
) {
  if (pageRange.fromPage !== null && pageRange.toPage !== null) {
    return pageRange.toPage - pageRange.fromPage + 1;
  }
  return requestedValue ?? defaultValue;
}

export async function listAvailableGoalDefinitions(userId: string) {
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.goalDefinitions)
    .where(
      or(eq(schema.goalDefinitions.isSystem, true), eq(schema.goalDefinitions.createdById, userId))
    )
    .orderBy(
      desc(schema.goalDefinitions.isSystem),
      asc(schema.goalDefinitions.category),
      asc(schema.goalDefinitions.name)
    );
  return rows.map(serializeGoalDefinition);
}

export async function listActiveGroupGoals(groupId: string, onDate?: string) {
  const db = getDb();
  const conditions = [eq(schema.groupGoals.groupId, groupId), eq(schema.groupGoals.isActive, true)];
  if (onDate) conditions.push(lte(schema.groupGoals.effectiveFrom, onDate));

  const rows = await db
    .select({ goal: schema.groupGoals, def: schema.goalDefinitions })
    .from(schema.groupGoals)
    .innerJoin(
      schema.goalDefinitions,
      eq(schema.groupGoals.goalDefinitionId, schema.goalDefinitions.id)
    )
    .where(and(...conditions))
    .orderBy(asc(schema.groupGoals.createdAt));

  return rows.map(({ goal, def }) => ({
    id: goal.id,
    group: goal.groupId,
    goal_definition: serializeGoalDefinition(def),
    display_title: goal.customTitle || def.name,
    custom_title: goal.customTitle,
    target_value: goal.targetValue,
    quran_from_page: goal.quranFromPage,
    quran_to_page: goal.quranToPage,
    frequency: goal.frequency,
    is_mandatory: goal.isMandatory,
    is_active: goal.isActive,
    effective_from: goal.effectiveFrom,
    created_at: goal.createdAt.toISOString(),
  }));
}

export async function listActivePersonalGoals(userId: string, onDate?: string) {
  const db = getDb();
  const conditions = [
    eq(schema.personalGoals.userId, userId),
    eq(schema.personalGoals.isActive, true),
  ];
  if (onDate) conditions.push(lte(schema.personalGoals.effectiveFrom, onDate));

  const rows = await db
    .select({ goal: schema.personalGoals, def: schema.goalDefinitions })
    .from(schema.personalGoals)
    .innerJoin(
      schema.goalDefinitions,
      eq(schema.personalGoals.goalDefinitionId, schema.goalDefinitions.id)
    )
    .where(and(...conditions))
    .orderBy(asc(schema.personalGoals.createdAt));

  return rows.map(({ goal, def }) => ({
    id: goal.id,
    goal_definition: serializeGoalDefinition(def),
    display_title: goal.customTitle || def.name,
    custom_title: goal.customTitle,
    target_value: goal.targetValue,
    quran_from_page: goal.quranFromPage,
    quran_to_page: goal.quranToPage,
    frequency: goal.frequency,
    is_active: goal.isActive,
    effective_from: goal.effectiveFrom,
    created_at: goal.createdAt.toISOString(),
  }));
}

async function resolveOrCreateGoalDefinition(params: {
  actorId: string;
  goalDefinitionId?: string | null;
  customName?: string;
  category?: string;
  defaultUnit?: string;
  defaultTargetValue?: number;
}) {
  const db = getDb();
  if (params.goalDefinitionId) {
    const [def] = await db
      .select()
      .from(schema.goalDefinitions)
      .where(eq(schema.goalDefinitions.id, params.goalDefinitionId))
      .limit(1);
    if (!def) throw new AppError("تعريف الهدف غير موجود.", 400);
    return def;
  }

  const name = (params.customName || "").trim();
  if (!name) {
    throw new AppError(
      "يرجى اختيار تعريف هدف موجود (goal_definition_id) أو إدخال اسم هدف جديد (custom_name).",
      400
    );
  }
  const [created] = await db
    .insert(schema.goalDefinitions)
    .values({
      name,
      category: params.category || "habit",
      trackingType: "custom",
      trackingKey: "",
      defaultUnit: (params.defaultUnit || "مرة").trim() || "مرة",
      defaultTargetValue: params.defaultTargetValue ?? 1,
      isSystem: false,
      createdById: params.actorId,
    })
    .returning();
  return created;
}

export async function createGroupGoal(params: {
  group: typeof schema.groups.$inferSelect;
  actorId: string;
  goalDefinitionId?: string | null;
  customName?: string;
  category?: string;
  defaultUnit?: string;
  customTitle?: string;
  targetValue?: number;
  quranFromPage?: number | null;
  quranToPage?: number | null;
  frequency?: string;
  effectiveFrom?: string;
}) {
  const db = getDb();
  const def = await resolveOrCreateGoalDefinition({
    actorId: params.actorId,
    goalDefinitionId: params.goalDefinitionId,
    customName: params.customName,
    category: params.category,
    defaultUnit: params.defaultUnit,
    defaultTargetValue: params.targetValue ?? 1,
  });
  const pageRange = resolveQuranPageRange({
    trackingType: def.trackingType,
    fromPage: params.quranFromPage,
    toPage: params.quranToPage,
  });
  const targetValue = getGoalTargetValue(
    params.targetValue,
    def.defaultTargetValue,
    pageRange
  );

  const existing = await db
    .select({ id: schema.groupGoals.id })
    .from(schema.groupGoals)
    .where(
      and(
        eq(schema.groupGoals.groupId, params.group.id),
        eq(schema.groupGoals.goalDefinitionId, def.id),
        eq(schema.groupGoals.isActive, true)
      )
    )
    .limit(1);
  if (existing.length > 0) {
    throw new AppError("هذا الهدف المشترك مفعل بالفعل في المجموعة.", 400);
  }

  const groupToday = getLocalToday(params.group.timezone);
  const [goal] = await db
    .insert(schema.groupGoals)
    .values({
      groupId: params.group.id,
      goalDefinitionId: def.id,
      customTitle: (params.customTitle || "").trim(),
      targetValue,
      quranFromPage: pageRange.fromPage,
      quranToPage: pageRange.toPage,
      frequency: params.frequency || "daily",
      isMandatory: true,
      isActive: true,
      effectiveFrom: params.effectiveFrom || groupToday,
      createdById: params.actorId,
    })
    .returning();

  const members = await db
    .select({ userId: schema.groupMemberships.userId })
    .from(schema.groupMemberships)
    .where(
      and(
        eq(schema.groupMemberships.groupId, params.group.id),
        eq(schema.groupMemberships.isActive, true)
      )
    );
  const displayTitle = goal.customTitle || def.name;
  for (const m of members) {
    if (m.userId !== params.actorId) {
      await createNotification({
        recipientId: m.userId,
        notificationType: "group_goal",
        title: `هدف مشترك جديد في «${params.group.name}»`,
        body: `أضاف مدير المجموعة هدفًا مشتركًا جديدًا: ${displayTitle}.`,
        groupId: params.group.id,
      });
    }
  }

  return {
    id: goal.id,
    group: goal.groupId,
    goal_definition: serializeGoalDefinition(def),
    display_title: displayTitle,
    custom_title: goal.customTitle,
    target_value: goal.targetValue,
    quran_from_page: goal.quranFromPage,
    quran_to_page: goal.quranToPage,
    frequency: goal.frequency,
    is_mandatory: goal.isMandatory,
    is_active: goal.isActive,
    effective_from: goal.effectiveFrom,
    created_at: goal.createdAt.toISOString(),
  };
}

export async function createPersonalGoal(params: {
  userId: string;
  fallbackTz: string;
  goalDefinitionId?: string | null;
  customName?: string;
  category?: string;
  defaultUnit?: string;
  customTitle?: string;
  targetValue?: number;
  quranFromPage?: number | null;
  quranToPage?: number | null;
  frequency?: string;
  effectiveFrom?: string;
}) {
  const db = getDb();
  const def = await resolveOrCreateGoalDefinition({
    actorId: params.userId,
    goalDefinitionId: params.goalDefinitionId,
    customName: params.customName,
    category: params.category,
    defaultUnit: params.defaultUnit,
    defaultTargetValue: params.targetValue ?? 1,
  });
  const pageRange = resolveQuranPageRange({
    trackingType: def.trackingType,
    fromPage: params.quranFromPage,
    toPage: params.quranToPage,
  });
  const targetValue = getGoalTargetValue(
    params.targetValue,
    def.defaultTargetValue,
    pageRange
  );

  const existing = await db
    .select({ id: schema.personalGoals.id })
    .from(schema.personalGoals)
    .where(
      and(
        eq(schema.personalGoals.userId, params.userId),
        eq(schema.personalGoals.goalDefinitionId, def.id),
        eq(schema.personalGoals.isActive, true)
      )
    )
    .limit(1);
  if (existing.length > 0) {
    throw new AppError("هذا الهدف الشخصي مضاف لديك بالفعل.", 400);
  }

  const today = getLocalToday(params.fallbackTz || "Africa/Cairo");
  const [goal] = await db
    .insert(schema.personalGoals)
    .values({
      userId: params.userId,
      goalDefinitionId: def.id,
      customTitle: (params.customTitle || "").trim(),
      targetValue,
      quranFromPage: pageRange.fromPage,
      quranToPage: pageRange.toPage,
      frequency: params.frequency || "daily",
      isActive: true,
      effectiveFrom: params.effectiveFrom || today,
    })
    .returning();

  return {
    id: goal.id,
    goal_definition: serializeGoalDefinition(def),
    display_title: goal.customTitle || def.name,
    custom_title: goal.customTitle,
    target_value: goal.targetValue,
    quran_from_page: goal.quranFromPage,
    quran_to_page: goal.quranToPage,
    frequency: goal.frequency,
    is_active: goal.isActive,
    effective_from: goal.effectiveFrom,
    created_at: goal.createdAt.toISOString(),
  };
}

type DaySnapshot = Awaited<ReturnType<typeof buildUserDayTrackingSnapshot>>;

export function evaluateGoalStatusFromSnapshot(params: {
  trackingType: string;
  trackingKey: string;
  goalDefinitionId: string;
  targetValue: number;
  quranFromPage?: number | null;
  quranToPage?: number | null;
  snapshot: DaySnapshot;
}) {
  const { trackingType, trackingKey, goalDefinitionId, targetValue, snapshot } = params;

  if (trackingType === "prayer") {
    const prayers = Object.values(snapshot.prayersByKey);
    if (trackingKey === "all_five" || trackingKey === "all_five_on_time") {
      const achieved = prayers.filter((p) =>
        trackingKey === "all_five_on_time"
          ? p.status === "on_time"
          : p.status === "on_time" || p.status === "late"
      ).length;
      if (achieved >= 5) return { status: "completed", achieved_value: 5, target_value: 5 };
      if (prayers.every((p) => p.status === "not_recorded"))
        return { status: "not_recorded", achieved_value: 0, target_value: 5 };
      if (prayers.every((p) => p.status === "missed"))
        return { status: "not_performed", achieved_value: 0, target_value: 5 };
      if (achieved > 0) return { status: "partial", achieved_value: achieved, target_value: 5 };
      if (prayers.some((p) => p.status === "not_recorded"))
        return { status: "not_recorded", achieved_value: 0, target_value: 5 };
      return { status: "not_performed", achieved_value: 0, target_value: 5 };
    }
    if (trackingKey === "congregation") {
      const cong = prayers.filter(
        (p) => (p.status === "on_time" || p.status === "late") && (p.in_congregation || p.in_mosque)
      ).length;
      if (cong >= targetValue) return { status: "completed", achieved_value: cong, target_value: targetValue };
      if (cong > 0) return { status: "partial", achieved_value: cong, target_value: targetValue };
      if (prayers.every((p) => p.status === "not_recorded"))
        return { status: "not_recorded", achieved_value: 0, target_value: targetValue };
      return { status: "not_performed", achieved_value: 0, target_value: targetValue };
    }
    const single = snapshot.prayersByKey[trackingKey];
    if (!single || single.status === "not_recorded")
      return { status: "not_recorded", achieved_value: 0, target_value: 1 };
    if (single.status === "on_time" || single.status === "late")
      return { status: "completed", achieved_value: 1, target_value: 1 };
    return { status: "not_performed", achieved_value: 0, target_value: 1 };
  }

  if (trackingType === "quran") {
    const entry = snapshot.quranByType[trackingKey || "reading"];
    if (!entry || entry.status === "not_recorded")
      return { status: "not_recorded", achieved_value: 0, target_value: targetValue };
    if (entry.status === "not_performed")
      return { status: "not_performed", achieved_value: 0, target_value: targetValue };
    if (params.quranFromPage != null && params.quranToPage != null) {
      return calculateQuranRangeGoalProgress({
        targetFromPage: params.quranFromPage,
        targetToPage: params.quranToPage,
        readFromPage: entry.from_page,
        readToPage: entry.to_page,
      });
    }
    if (entry.pages_count >= targetValue || entry.status === "completed") {
      return {
        status: "completed",
        achieved_value: entry.pages_count > 0 ? entry.pages_count : targetValue,
        target_value: targetValue,
      };
    }
    return { status: "partial", achieved_value: entry.pages_count, target_value: targetValue };
  }

  if (trackingType === "adhkar") {
    const entry = snapshot.adhkarByCategory[trackingKey || "morning"];
    if (!entry || entry.status === "not_recorded")
      return { status: "not_recorded", achieved_value: 0, target_value: targetValue };
    if (entry.status === "not_performed")
      return { status: "not_performed", achieved_value: 0, target_value: targetValue };
    return { status: "completed", achieved_value: targetValue, target_value: targetValue };
  }

  const hEntry = snapshot.habitsByDefId[goalDefinitionId];
  if (!hEntry || hEntry.status === "not_recorded")
    return { status: "not_recorded", achieved_value: 0, target_value: targetValue };
  if (hEntry.status === "not_performed")
    return { status: "not_performed", achieved_value: 0, target_value: targetValue };
  if (hEntry.status === "completed" || hEntry.achieved_value >= targetValue) {
    return {
      status: "completed",
      achieved_value: Math.max(hEntry.achieved_value, targetValue),
      target_value: targetValue,
    };
  }
  return { status: "partial", achieved_value: hEntry.achieved_value, target_value: targetValue };
}

export async function buildUserDailyGoalsChecklist(params: {
  userId: string;
  targetDate: string;
  fallbackTz: string;
  group?: typeof schema.groups.$inferSelect | null;
}) {
  const db = getDb();
  const snapshot = await buildUserDayTrackingSnapshot(params);

  let targetGroups: Array<{ id: string; name: string }> = [];
  if (params.group) {
    targetGroups = [{ id: params.group.id, name: params.group.name }];
  } else {
    const rows = await db
      .select({ id: schema.groups.id, name: schema.groups.name })
      .from(schema.groupMemberships)
      .innerJoin(schema.groups, eq(schema.groupMemberships.groupId, schema.groups.id))
      .where(
        and(
          eq(schema.groupMemberships.userId, params.userId),
          eq(schema.groupMemberships.isActive, true),
          eq(schema.groups.isActive, true)
        )
      );
    targetGroups = rows;
  }

  const groupGoalsItems = [];
  for (const grp of targetGroups) {
    const activeGoals = await listActiveGroupGoals(grp.id, params.targetDate);
    for (const g of activeGoals) {
      const evalRes = evaluateGoalStatusFromSnapshot({
        trackingType: g.goal_definition.tracking_type,
        trackingKey: g.goal_definition.tracking_key,
        goalDefinitionId: g.goal_definition.id,
        targetValue: g.target_value,
        quranFromPage: g.quran_from_page,
        quranToPage: g.quran_to_page,
        snapshot,
      });
      groupGoalsItems.push({
        id: g.id,
        scope: "group" as const,
        group_id: grp.id,
        group_name: grp.name,
        goal_definition_id: g.goal_definition.id,
        title: g.display_title,
        category: g.goal_definition.category,
        tracking_type: g.goal_definition.tracking_type,
        tracking_key: g.goal_definition.tracking_key,
        unit: g.goal_definition.default_unit,
        frequency: g.frequency,
        quran_from_page: g.quran_from_page,
        quran_to_page: g.quran_to_page,
        is_mandatory: g.is_mandatory,
        ...evalRes,
      });
    }
  }

  const activePersonal = await listActivePersonalGoals(params.userId, params.targetDate);
  const personalGoalsItems = activePersonal.map((p) => {
    const evalRes = evaluateGoalStatusFromSnapshot({
      trackingType: p.goal_definition.tracking_type,
      trackingKey: p.goal_definition.tracking_key,
      goalDefinitionId: p.goal_definition.id,
      targetValue: p.target_value,
      quranFromPage: p.quran_from_page,
      quranToPage: p.quran_to_page,
      snapshot,
    });
    return {
      id: p.id,
      scope: "personal" as const,
      goal_definition_id: p.goal_definition.id,
      title: p.display_title,
      category: p.goal_definition.category,
      tracking_type: p.goal_definition.tracking_type,
      tracking_key: p.goal_definition.tracking_key,
      unit: p.goal_definition.default_unit,
      frequency: p.frequency,
      quran_from_page: p.quran_from_page,
      quran_to_page: p.quran_to_page,
      ...evalRes,
    };
  });

  return {
    date: params.targetDate,
    group_goals: groupGoalsItems,
    personal_goals: personalGoalsItems,
  };
}

export async function evaluateGroupGoalsAggregateProgress(params: {
  group: typeof schema.groups.$inferSelect;
  memberIds: string[];
  targetDate: string;
}) {
  const activeGoals = await listActiveGroupGoals(params.group.id, params.targetDate);
  const totalMembers = params.memberIds.length;
  if (activeGoals.length === 0 || totalMembers === 0) {
    return { goals: [], overall_completion_percent: 0 };
  }

  const snapshots = await Promise.all(
    params.memberIds.map((uid) =>
      buildUserDayTrackingSnapshot({
        userId: uid,
        targetDate: params.targetDate,
        fallbackTz: params.group.timezone,
        group: params.group,
      })
    )
  );

  const summaries = activeGoals.map((g) => {
    let completedMembers = 0;
    for (const snap of snapshots) {
      const res = evaluateGoalStatusFromSnapshot({
        trackingType: g.goal_definition.tracking_type,
        trackingKey: g.goal_definition.tracking_key,
        goalDefinitionId: g.goal_definition.id,
        targetValue: g.target_value,
        quranFromPage: g.quran_from_page,
        quranToPage: g.quran_to_page,
        snapshot: snap,
      });
      if (res.status === "completed") completedMembers += 1;
    }
    const rate = Math.round((completedMembers / totalMembers) * 1000) / 10;
    return {
      group_goal_id: g.id,
      goal_definition_id: g.goal_definition.id,
      title: g.display_title,
      category: g.goal_definition.category,
      target_value: g.target_value,
      unit: g.goal_definition.default_unit,
      quran_from_page: g.quran_from_page,
      quran_to_page: g.quran_to_page,
      completed_members_count: completedMembers,
      total_members_count: totalMembers,
      completion_rate_percent: rate,
    };
  });

  const overall =
    summaries.length > 0
      ? Math.round(
          (summaries.reduce((acc, s) => acc + s.completion_rate_percent, 0) / summaries.length) * 10
        ) / 10
      : 0;

  return { goals: summaries, overall_completion_percent: overall };
}
