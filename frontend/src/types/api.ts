export interface UserProfile {
  bio: string;
  avatar_url: string;
  default_timezone: string;
  show_on_leaderboard: boolean;
  preferred_language: string;
  daily_quran_target_pages: number;
  updated_at?: string;
}

export interface UserMe {
  id: string;
  email: string;
  username: string;
  full_name: string;
  date_joined: string;
  profile: UserProfile;
}

export interface AuthResponse {
  user: UserMe;
  tokens: {
    access: string;
    refresh: string;
  };
}

export interface UserPublicSummary {
  id: string;
  username: string;
  full_name: string;
  avatar_url: string;
}

export interface DateWindowStatus {
  target_date: string;
  timezone: string;
  local_now: string;
  local_today: string;
  grace_deadline_at: string;
  is_editable: boolean;
  is_read_only: boolean;
  is_within_grace_period: boolean;
  is_future: boolean;
  remaining_grace_seconds: number;
  reason: string;
}

export interface GroupItem {
  id: string;
  name: string;
  description: string;
  timezone: string;
  invite_code: string | null;
  enable_leaderboard: boolean;
  enable_congregation_bonus: boolean;
  is_active: boolean;
  created_by: UserPublicSummary;
  my_role: "admin" | "member" | null;
  my_show_in_leaderboard: boolean | null;
  members_count: number;
  created_at: string;
  updated_at: string;
}

export interface GroupMember {
  id: string;
  user: UserPublicSummary;
  role: "admin" | "member";
  is_active: boolean;
  joined_at: string;
}

export interface GroupInvitation {
  id: string;
  code: string;
  invited_email: string;
  created_by: UserPublicSummary;
  max_uses: number | null;
  uses_count: number;
  expires_at: string | null;
  status: "active" | "revoked" | "expired";
  is_valid: boolean;
  created_at: string;
}

export interface GroupDashboardSummary {
  group_id: string;
  group_name: string;
  timezone: string;
  date: string;
  window: DateWindowStatus;
  members_count: number;
  active_recorders_today: number;
  participation_rate_percent: number;
  aggregate_prayers_completed_rate_percent: number;
  aggregate_quran_pages_today: number;
  shared_goals_progress: Array<{
    group_goal_id: string;
    goal_definition_id: string;
    title: string;
    category: string;
    target_value: number;
    unit: string;
    quran_from_page: number | null;
    quran_to_page: number | null;
    completed_members_count: number;
    total_members_count: number;
    completion_rate_percent: number;
  }>;
  overall_shared_goals_completion_percent: number;
  weekly_summary: {
    start_date: string;
    end_date: string;
    prayers_completion_rate_percent: number;
    total_quran_pages: number;
  };
  privacy_notice: string;
}

export interface GoalDefinition {
  id: string;
  code: string | null;
  name: string;
  category: "prayer" | "quran" | "adhkar" | "habit";
  tracking_type: "prayer" | "quran" | "adhkar" | "custom";
  tracking_key: string;
  default_unit: string;
  default_target_value: number;
  description: string;
  is_system: boolean;
}

export interface GroupGoal {
  id: string;
  group: string;
  goal_definition: GoalDefinition;
  display_title: string;
  custom_title: string;
  target_value: number;
  quran_from_page: number | null;
  quran_to_page: number | null;
  frequency: "daily" | "weekly";
  is_mandatory: boolean;
  is_active: boolean;
  effective_from: string;
  created_at: string;
}

export interface PersonalGoal {
  id: string;
  goal_definition: GoalDefinition;
  display_title: string;
  custom_title: string;
  target_value: number;
  quran_from_page: number | null;
  quran_to_page: number | null;
  frequency: "daily" | "weekly";
  is_active: boolean;
  effective_from: string;
  created_at: string;
}

export interface ChecklistGoalItem {
  id: string;
  scope: "group" | "personal";
  group_id?: string;
  group_name?: string;
  goal_definition_id: string;
  title: string;
  category: string;
  tracking_type: "prayer" | "quran" | "adhkar" | "custom";
  tracking_key: string;
  unit: string;
  frequency: string;
  is_mandatory?: boolean;
  status: "completed" | "partial" | "not_performed" | "not_recorded";
  achieved_value: number;
  target_value: number;
  quran_from_page: number | null;
  quran_to_page: number | null;
}

export interface GoalsChecklist {
  date: string;
  group_goals: ChecklistGoalItem[];
  personal_goals: ChecklistGoalItem[];
}

export type PrayerKey = "fajr" | "dhuhr" | "asr" | "maghrib" | "isha";
export type PrayerStatus = "on_time" | "late" | "missed" | "not_recorded";

export interface PrayerDayEntry {
  id: string | null;
  prayer: PrayerKey;
  prayer_display: string;
  status: PrayerStatus;
  status_display: string;
  in_congregation: boolean;
  in_mosque: boolean;
  first_row: boolean;
  notes: string;
  is_recorded: boolean;
  updated_at: string | null;
}

export interface QuranDayEntry {
  id: string | null;
  record_type: "reading" | "memorization" | "revision";
  record_type_display: string;
  status: "completed" | "partial" | "not_performed" | "not_recorded";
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
}

export interface AdhkarDayEntry {
  id: string | null;
  category: "morning" | "evening" | "after_prayer" | "sleep" | "general";
  category_display: string;
  status: "completed" | "not_performed" | "not_recorded";
  status_display: string;
  repetitions_count: number | null;
  notes: string;
  is_recorded: boolean;
  updated_at: string | null;
}

export interface HabitDayEntry {
  id: string;
  goal_definition_id: string;
  title: string;
  unit: string;
  status: "completed" | "partial" | "not_performed" | "not_recorded";
  status_display: string;
  achieved_value: number;
  notes: string;
  is_recorded: boolean;
  updated_at: string;
}

export interface DayTrackingSnapshot {
  date: string;
  window: DateWindowStatus;
  prayers: PrayerDayEntry[];
  quran: QuranDayEntry[];
  adhkar: AdhkarDayEntry[];
  habits: HabitDayEntry[];
}

export interface PersonalStats {
  period: { start_date: string; end_date: string; days: number };
  prayers: {
    total_expected: number;
    on_time_count: number;
    late_count: number;
    performed_total: number;
    missed_count: number;
    not_recorded_count: number;
    congregation_count: number;
    completion_rate_percent: number;
    current_full_prayer_streak_days: number;
  };
  quran: { total_pages_read: number };
  adhkar: { completed_entries_count: number };
  privacy_scope: string;
}

export interface DailyReviewItem {
  category: "prayer" | "quran" | "adhkar" | "custom_goal";
  key: string;
  title: string;
  status: string;
  status_display?: string;
  scope?: string;
  pages_count?: number;
  achieved_value?: number;
  target_value?: number;
}

export interface DailyReviewSummary {
  review_date: string;
  window: DateWindowStatus;
  review_record: {
    id: string | null;
    status: "pending" | "reviewed" | "locked";
    reflection_note: string;
    reviewed_at: string | null;
  };
  counts: {
    completed: number;
    partial: number;
    unrecorded: number;
    not_performed: number;
    total_items: number;
  };
  completed_items: DailyReviewItem[];
  partial_items: DailyReviewItem[];
  unrecorded_items: DailyReviewItem[];
  not_performed_items: DailyReviewItem[];
  goals_overview: GoalsChecklist;
  guidance_note: string;
}

export interface DailyReviewHistoryItem {
  id: string;
  review_date: string;
  timezone_used: string;
  status: string;
  status_display: string;
  reflection_note: string;
  completed_count: number;
  partial_count: number;
  not_performed_count: number;
  unrecorded_count: number;
  reviewed_at: string | null;
}

export interface PointsSummary {
  total_xp: number;
  today_xp: number;
  weekly_xp: number;
  monthly_xp: number;
  show_on_leaderboard: boolean;
  earned_badges: Array<{
    code: string;
    name: string;
    description: string;
    icon: string;
    xp_reward: number;
    earned_at: string;
  }>;
  available_badges: Array<{
    code: string;
    name: string;
    description: string;
    icon: string;
    xp_reward: number;
    is_earned: boolean;
  }>;
  recent_transactions: Array<{
    id: string;
    event_type: string;
    event_type_display: string;
    points: number;
    activity_date: string;
    description: string;
    created_at: string;
  }>;
  ethical_notice: string;
}

export interface GroupLeaderboard {
  group_id: string;
  group_name?: string;
  timezone?: string;
  enabled: boolean;
  period: "daily" | "weekly" | "monthly";
  date_range?: { start_date: string; end_date: string };
  participants_count?: number;
  hidden_members_count?: number;
  entries: Array<{
    rank: number;
    user_id: string;
    username: string;
    full_name: string;
    is_me: boolean;
    xp: number;
    badges_count: number;
  }>;
  ethical_notice: string;
  detail?: string;
}

export interface ReminderItem {
  id: string;
  code: string;
  content_type: "ayah" | "hadith";
  content_type_display: string;
  topic: string;
  topic_display: string;
  arabic_text: string;
  citation: string;
  surah_name: string;
  ayah_number: string;
  hadith_reference: string;
  hadith_grade: string;
  reflection_prompt: string;
  source: {
    id: string;
    code: string;
    name: string;
    source_type: string;
    source_type_display: string;
    authenticity_note: string;
  };
}

export interface DailyReminderResponse {
  date: string;
  timezone?: string;
  reminder: ReminderItem | null;
}

export interface NotificationItem {
  id: string;
  notification_type: string;
  notification_type_display: string;
  title: string;
  body: string;
  group: string | null;
  action_url: string;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface NotificationPreference {
  enable_all: boolean;
  daily_review_reminder: boolean;
  daily_review_reminder_time: string;
  grace_period_warning: boolean;
  goal_reminders: boolean;
  group_updates: boolean;
  motivational_reminders: boolean;
  updated_at?: string;
}
