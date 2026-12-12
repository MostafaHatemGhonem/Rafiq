import type {
  SyncPullResponse,
  SyncPushRequest,
  SyncPushResponse,
} from "@/lib/offline/sync/sync.types";
import type {
  AuthResponse,
  DailyReminderResponse,
  DailyReviewHistoryItem,
  DailyReviewSummary,
  DayTrackingSnapshot,
  GoalDefinition,
  GoalsChecklist,
  GroupDashboardSummary,
  GroupGoal,
  GroupInvitation,
  GroupItem,
  GroupLeaderboard,
  GroupMember,
  NotificationItem,
  NotificationPreference,
  PersonalGoal,
  PersonalStats,
  PointsSummary,
  ReminderItem,
  UserMe,
} from "@/types/api";

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || "/api/v1"
).replace(/\/+$/, "");

function normalizeApiPath(path: string): string {
  if (!API_BASE_URL.startsWith("/")) return path;

  const queryIndex = path.indexOf("?");
  const pathname = queryIndex === -1 ? path : path.slice(0, queryIndex);
  const search = queryIndex === -1 ? "" : path.slice(queryIndex);
  return `${pathname.replace(/\/+$/, "") || "/"}${search}`;
}

const ACCESS_KEY = "rafiq_access_token";
const REFRESH_KEY = "rafiq_refresh_token";

export class ApiError extends Error {
  status: number;
  data: unknown;

  constructor(message: string, status: number, data?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

export function getStoredTokens(): { access: string | null; refresh: string | null } {
  if (typeof window === "undefined") return { access: null, refresh: null };
  return {
    access: window.localStorage.getItem(ACCESS_KEY),
    refresh: window.localStorage.getItem(REFRESH_KEY),
  };
}

export function setStoredTokens(access: string, refresh: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(ACCESS_KEY, access);
  window.localStorage.setItem(REFRESH_KEY, refresh);
}

export function clearStoredTokens(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(ACCESS_KEY);
  window.localStorage.removeItem(REFRESH_KEY);
}

function extractErrorMessage(data: unknown, fallback: string): string {
  if (!data) return fallback;
  if (typeof data === "string") return data;
  if (typeof data === "object") {
    const obj = data as Record<string, unknown>;
    if (typeof obj.detail === "string") return obj.detail;
    if (Array.isArray(obj.detail) && typeof obj.detail[0] === "string") return obj.detail[0];
    for (const val of Object.values(obj)) {
      if (typeof val === "string") return val;
      if (Array.isArray(val) && typeof val[0] === "string") return val[0];
    }
  }
  return fallback;
}

let refreshPromise: Promise<string | null> | null = null;

async function tryRefreshAccessToken(): Promise<string | null> {
  const { refresh } = getStoredTokens();
  if (!refresh) return null;

  if (!refreshPromise) {
    refreshPromise = fetch(`${API_BASE_URL}/auth/token/refresh/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh }),
    })
      .then(async (res) => {
        if (!res.ok) {
          clearStoredTokens();
          return null;
        }
        const json = (await res.json()) as { access: string; refresh?: string };
        setStoredTokens(json.access, json.refresh || refresh);
        return json.access;
      })
      .catch(() => null)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { auth?: boolean } = {}
): Promise<T> {
  const { auth = true, headers, ...rest } = options;
  const requestUrl = `${API_BASE_URL}${normalizeApiPath(path)}`;
  const reqHeaders = new Headers(headers);
  if (!reqHeaders.has("Content-Type") && rest.body) {
    reqHeaders.set("Content-Type", "application/json");
  }

  if (auth) {
    const { access } = getStoredTokens();
    if (access) {
      reqHeaders.set("Authorization", `Bearer ${access}`);
    }
  }

  let response: Response;
  try {
    response = await fetch(requestUrl, {
      ...rest,
      headers: reqHeaders,
    });
  } catch {
    throw new ApiError(
      "تعذر الاتصال بالخادم حاليًا. قد يكون الخادم في وضع الاستيقاظ (Render Free)، يرجى المحاولة مجددًا بعد لحظات.",
      0
    );
  }

  if (response.status === 401 && auth) {
    const newAccess = await tryRefreshAccessToken();
    if (newAccess) {
      reqHeaders.set("Authorization", `Bearer ${newAccess}`);
      response = await fetch(requestUrl, {
        ...rest,
        headers: reqHeaders,
      });
    }
  }

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }

  if (!response.ok) {
    throw new ApiError(
      extractErrorMessage(parsed, "حدث خطأ غير متوقع أثناء تنفيذ الطلب."),
      response.status,
      parsed
    );
  }

  return parsed as T;
}

export const rafiqApi = {
  // Health (also wakes up Render Free cold start)
  health: () => apiRequest<{ status: string }>("/health/", { auth: false }),

  // Auth & Accounts
  register: (payload: {
    email: string;
    username: string;
    full_name: string;
    password: string;
    default_timezone?: string;
    show_on_leaderboard?: boolean;
    daily_quran_target_pages?: number;
  }) =>
    apiRequest<AuthResponse>("/auth/register/", {
      method: "POST",
      body: JSON.stringify(payload),
      auth: false,
    }),

  login: (payload: { identifier: string; password: string }) =>
    apiRequest<AuthResponse>("/auth/login/", {
      method: "POST",
      body: JSON.stringify(payload),
      auth: false,
    }),

  logout: (refresh: string) =>
    apiRequest<{ detail: string }>("/auth/logout/", {
      method: "POST",
      body: JSON.stringify({ refresh }),
    }),

  getMe: () => apiRequest<UserMe>("/accounts/me/"),

  updateMe: (
    payload: Partial<Omit<UserMe, "profile">> & { profile?: Partial<UserMe["profile"]> }
  ) =>
    apiRequest<UserMe>("/accounts/me/", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  changePassword: (payload: { current_password: string; new_password: string }) =>
    apiRequest<{ detail: string }>("/accounts/change-password/", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Groups
  listGroups: () => apiRequest<GroupItem[]>("/groups/"),

  createGroup: (payload: {
    name: string;
    description?: string;
    timezone: string;
    enable_leaderboard?: boolean;
    enable_congregation_bonus?: boolean;
  }) =>
    apiRequest<GroupItem>("/groups/", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getGroup: (groupId: string) => apiRequest<GroupItem>(`/groups/${groupId}/`),

  updateGroup: (groupId: string, payload: Partial<GroupItem>) =>
    apiRequest<GroupItem>(`/groups/${groupId}/`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  joinGroup: (code: string) =>
    apiRequest<{ detail: string; group: GroupItem }>("/groups/join/", {
      method: "POST",
      body: JSON.stringify({ code }),
    }),

  leaveGroup: (groupId: string) =>
    apiRequest<{ detail: string }>(`/groups/${groupId}/leave/`, { method: "POST" }),

  toggleGroupPrivacy: (groupId: string, show_in_group_leaderboard: boolean) =>
    apiRequest<{ group_id: string; show_in_group_leaderboard: boolean }>(
      `/groups/${groupId}/privacy/`,
      {
        method: "PATCH",
        body: JSON.stringify({ show_in_group_leaderboard }),
      }
    ),

  rotateInviteCode: (groupId: string) =>
    apiRequest<{ invite_code: string }>(`/groups/${groupId}/rotate-invite-code/`, {
      method: "POST",
    }),

  listGroupMembers: (groupId: string) =>
    apiRequest<GroupMember[]>(`/groups/${groupId}/members/`),

  updateGroupMemberRole: (groupId: string, membershipId: string, role: "admin" | "member") =>
    apiRequest<GroupMember>(`/groups/${groupId}/members/${membershipId}/`, {
      method: "PATCH",
      body: JSON.stringify({ role }),
    }),

  removeGroupMember: (groupId: string, membershipId: string) =>
    apiRequest<{ detail: string }>(`/groups/${groupId}/members/${membershipId}/`, {
      method: "DELETE",
    }),

  listGroupInvitations: (groupId: string) =>
    apiRequest<GroupInvitation[]>(`/groups/${groupId}/invitations/`),

  createGroupInvitation: (
    groupId: string,
    payload: { invited_email?: string; max_uses?: number | null; expires_in_hours?: number | null }
  ) =>
    apiRequest<GroupInvitation>(`/groups/${groupId}/invitations/`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  revokeGroupInvitation: (groupId: string, invitationId: string) =>
    apiRequest<GroupInvitation>(`/groups/${groupId}/invitations/${invitationId}/revoke/`, {
      method: "POST",
    }),

  getGroupDashboard: (groupId: string, date?: string) =>
    apiRequest<GroupDashboardSummary>(
      `/groups/${groupId}/dashboard/${date ? `?date=${encodeURIComponent(date)}` : ""}`
    ),

  getGroupLeaderboard: (groupId: string, period: "daily" | "weekly" | "monthly" = "weekly") =>
    apiRequest<GroupLeaderboard>(`/groups/${groupId}/leaderboard/?period=${period}`),

  // Goals
  listGoalDefinitions: () => apiRequest<GoalDefinition[]>("/goals/definitions/"),

  listGroupGoals: (groupId: string) => apiRequest<GroupGoal[]>(`/groups/${groupId}/goals/`),

  createGroupGoal: (
    groupId: string,
    payload: {
      goal_definition_id?: string;
      custom_name?: string;
      category?: string;
      default_unit?: string;
      custom_title?: string;
      target_value?: number;
      quran_from_page?: number;
      quran_to_page?: number;
      frequency?: "daily" | "weekly";
    }
  ) =>
    apiRequest<GroupGoal>(`/groups/${groupId}/goals/`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  deleteGroupGoal: (groupId: string, goalId: string) =>
    apiRequest<{ detail: string }>(`/groups/${groupId}/goals/${goalId}/`, {
      method: "DELETE",
    }),

  listPersonalGoals: () => apiRequest<PersonalGoal[]>("/goals/personal/"),

  createPersonalGoal: (payload: {
    goal_definition_id?: string;
    custom_name?: string;
    category?: string;
    default_unit?: string;
    custom_title?: string;
    target_value?: number;
    quran_from_page?: number;
    quran_to_page?: number;
    frequency?: "daily" | "weekly";
  }) =>
    apiRequest<PersonalGoal>("/goals/personal/", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  deletePersonalGoal: (goalId: string) =>
    apiRequest<{ detail: string }>(`/goals/personal/${goalId}/`, {
      method: "DELETE",
    }),

  getGoalsChecklist: (params?: { date?: string; groupId?: string }) => {
    const sp = new URLSearchParams();
    if (params?.date) sp.set("date", params.date);
    if (params?.groupId) sp.set("group_id", params.groupId);
    const qs = sp.toString();
    return apiRequest<GoalsChecklist>(`/goals/checklist/${qs ? `?${qs}` : ""}`);
  },

  // Tracking
  getDayTracking: (params?: { date?: string; groupId?: string }) => {
    const sp = new URLSearchParams();
    if (params?.date) sp.set("date", params.date);
    if (params?.groupId) sp.set("group_id", params.groupId);
    const qs = sp.toString();
    return apiRequest<DayTrackingSnapshot>(`/tracking/day/${qs ? `?${qs}` : ""}`);
  },

  upsertPrayer: (payload: {
    date: string;
    group_id?: string | null;
    prayer: string;
    status: string;
    in_congregation?: boolean;
    in_mosque?: boolean;
    first_row?: boolean;
    notes?: string;
  }) =>
    apiRequest("/tracking/prayers/", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  upsertQuran: (payload: {
    date: string;
    group_id?: string | null;
    record_type: "reading" | "memorization" | "revision";
    status: "completed" | "partial" | "not_performed" | "not_recorded";
    pages_count: number;
    from_surah?: string;
    to_surah?: string;
    from_page?: number | null;
    to_page?: number | null;
    notes?: string;
  }) =>
    apiRequest("/tracking/quran/", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  upsertAdhkar: (payload: {
    date: string;
    group_id?: string | null;
    category: string;
    status: "completed" | "not_performed" | "not_recorded";
    repetitions_count?: number | null;
    notes?: string;
  }) =>
    apiRequest("/tracking/adhkar/", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  upsertHabit: (payload: {
    date: string;
    group_id?: string | null;
    goal_definition_id: string;
    status: "completed" | "partial" | "not_performed" | "not_recorded";
    achieved_value?: number;
    notes?: string;
  }) =>
    apiRequest("/tracking/habits/", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getPersonalStats: (days = 7, groupId?: string) => {
    const sp = new URLSearchParams({ days: String(days) });
    if (groupId) sp.set("group_id", groupId);
    return apiRequest<PersonalStats>(`/tracking/me/stats/?${sp.toString()}`);
  },

  // Daily Review
  getDailyReview: (params?: { date?: string; groupId?: string }) => {
    const sp = new URLSearchParams();
    if (params?.date) sp.set("date", params.date);
    if (params?.groupId) sp.set("group_id", params.groupId);
    const qs = sp.toString();
    return apiRequest<DailyReviewSummary>(`/daily-review/${qs ? `?${qs}` : ""}`);
  },

  completeDailyReview: (payload: {
    review_date: string;
    group_id?: string | null;
    reflection_note?: string;
  }) =>
    apiRequest<DailyReviewSummary>("/daily-review/complete/", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getDailyReviewHistory: () =>
    apiRequest<DailyReviewHistoryItem[]>("/daily-review/history/"),

  // Points
  getMyPoints: () => apiRequest<PointsSummary>("/points/me/"),

  getPointsRules: () =>
    apiRequest<{
      principle: string;
      no_penalties_policy: string;
      rules: Array<{ event_type: string; label: string; points: number }>;
    }>("/points/rules/", { auth: false }),

  // Reminders
  getDailyReminder: (groupId?: string) =>
    apiRequest<DailyReminderResponse>(
      `/reminders/daily/${groupId ? `?group_id=${encodeURIComponent(groupId)}` : ""}`,
      { auth: Boolean(getStoredTokens().access) }
    ),

  listReminders: (topic?: string, contentType?: string) => {
    const sp = new URLSearchParams();
    if (topic) sp.set("topic", topic);
    if (contentType) sp.set("content_type", contentType);
    const qs = sp.toString();
    return apiRequest<ReminderItem[]>(`/reminders/${qs ? `?${qs}` : ""}`, { auth: false });
  },

  // Notifications
  listNotifications: (unreadOnly = false) =>
    apiRequest<{ unread_count: number; results: NotificationItem[] }>(
      `/notifications/${unreadOnly ? "?unread_only=true" : ""}`
    ),

  markNotificationRead: (id: string) =>
    apiRequest<NotificationItem>(`/notifications/${id}/read/`, { method: "POST" }),

  markAllNotificationsRead: () =>
    apiRequest<{ marked_read_count: number }>("/notifications/read-all/", { method: "POST" }),

  getNotificationPreferences: () =>
    apiRequest<NotificationPreference>("/notifications/preferences/"),

  updateNotificationPreferences: (payload: Partial<NotificationPreference>) =>
    apiRequest<NotificationPreference>("/notifications/preferences/", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  // Offline Sync Engine (Phase 3)
  syncPush: (payload: SyncPushRequest) =>
    apiRequest<SyncPushResponse>("/sync/push", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  syncPull: (sinceRevision = 0) =>
    apiRequest<SyncPullResponse>(
      `/sync/pull?since_revision=${encodeURIComponent(String(Math.max(0, Math.trunc(sinceRevision))))}`
    ),
};
