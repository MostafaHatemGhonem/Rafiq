"use client";

import React, { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Award,
  Check,
  Copy,
  Eye,
  EyeOff,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Target,
  Trash2,
  Users,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/context/AuthContext";
import { ApiError, rafiqApi } from "@/lib/api";

type GroupTab = "dashboard" | "goals" | "leaderboard" | "members";

export default function GroupDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const groupId = params.id;

  const [tab, setTab] = useState<GroupTab>("dashboard");
  const [period, setPeriod] = useState<"daily" | "weekly" | "monthly">("weekly");
  const [selectedDefId, setSelectedDefId] = useState("");
  const [targetValue, setTargetValue] = useState(1);
  const [quranFromPage, setQuranFromPage] = useState<number | null>(null);
  const [quranToPage, setQuranToPage] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const groupQuery = useQuery({
    queryKey: ["group", groupId],
    queryFn: () => rafiqApi.getGroup(groupId),
  });

  const dashboardQuery = useQuery({
    queryKey: ["group-dashboard", groupId],
    queryFn: () => rafiqApi.getGroupDashboard(groupId),
    enabled: tab === "dashboard",
  });

  const groupGoalsQuery = useQuery({
    queryKey: ["group-goals", groupId],
    queryFn: () => rafiqApi.listGroupGoals(groupId),
    enabled: tab === "goals",
  });

  const definitionsQuery = useQuery({
    queryKey: ["goal-definitions"],
    queryFn: rafiqApi.listGoalDefinitions,
    enabled: tab === "goals" && groupQuery.data?.my_role === "admin",
  });
  const selectedGoalDefinition = definitionsQuery.data?.find(
    (definition) => definition.id === selectedDefId
  );
  const isQuranGoal = selectedGoalDefinition?.tracking_type === "quran";
  const hasQuranPageRange = quranFromPage !== null || quranToPage !== null;
  const isInvalidQuranPageRange =
    hasQuranPageRange &&
    (quranFromPage === null ||
      quranToPage === null ||
      quranFromPage > quranToPage);
  const quranRangePageCount =
    isQuranGoal &&
    quranFromPage !== null &&
    quranToPage !== null &&
    quranFromPage <= quranToPage
      ? quranToPage - quranFromPage + 1
      : null;

  const leaderboardQuery = useQuery({
    queryKey: ["group-leaderboard", groupId, period],
    queryFn: () => rafiqApi.getGroupLeaderboard(groupId, period),
    enabled: tab === "leaderboard",
  });

  const membersQuery = useQuery({
    queryKey: ["group-members", groupId],
    queryFn: () => rafiqApi.listGroupMembers(groupId),
    enabled: tab === "members",
  });

  const addGoalMutation = useMutation({
    mutationFn: (payload: {
      goal_definition_id: string;
      target_value: number;
      quran_from_page?: number;
      quran_to_page?: number;
    }) => rafiqApi.createGroupGoal(groupId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["group-goals", groupId] });
      queryClient.invalidateQueries({ queryKey: ["group-dashboard", groupId] });
      setSelectedDefId("");
      setQuranFromPage(null);
      setQuranToPage(null);
      setFeedback({ type: "ok", text: "تمت إضافة الهدف المشترك لجميع أعضاء المجموعة." });
    },
    onError: (err) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "تعذر إضافة الهدف.",
      });
    },
  });

  const deleteGoalMutation = useMutation({
    mutationFn: (goalId: string) => rafiqApi.deleteGroupGoal(groupId, goalId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["group-goals", groupId] });
      queryClient.invalidateQueries({ queryKey: ["group-dashboard", groupId] });
      setFeedback({ type: "ok", text: "تم حذف الهدف المشترك." });
    },
  });

  const privacyMutation = useMutation({
    mutationFn: (show: boolean) => rafiqApi.toggleGroupPrivacy(groupId, show),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["group", groupId] });
      queryClient.invalidateQueries({ queryKey: ["group-leaderboard", groupId] });
      setFeedback({ type: "ok", text: "تم تحديث إعداد الظهور في لوحة الترتيب." });
    },
  });

  const rotateCodeMutation = useMutation({
    mutationFn: () => rafiqApi.rotateInviteCode(groupId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["group", groupId] });
      setFeedback({ type: "ok", text: "تم تجديد رمز الدعوة السريع." });
    },
  });

  const leaveMutation = useMutation({
    mutationFn: () => rafiqApi.leaveGroup(groupId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["groups"] });
      router.replace("/groups");
    },
    onError: (err) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "تعذر مغادرة المجموعة.",
      });
    },
  });

  const updateMemberRoleMutation = useMutation({
    mutationFn: ({
      membershipId,
      role,
    }: {
      membershipId: string;
      role: "admin" | "member";
    }) => rafiqApi.updateGroupMemberRole(groupId, membershipId, role),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["group-members", groupId] });
      queryClient.invalidateQueries({ queryKey: ["group", groupId] });
      setFeedback({
        type: "ok",
        text:
          variables.role === "admin"
            ? "تمت ترقية العضو إلى مدير للمجموعة."
            : "تم تغيير صلاحية العضو إلى عضو.",
      });
    },
    onError: (err) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "تعذر تحديث صلاحية العضو.",
      });
    },
  });

  const removeMemberMutation = useMutation({
    mutationFn: (membershipId: string) =>
      rafiqApi.removeGroupMember(groupId, membershipId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["group-members", groupId] });
      queryClient.invalidateQueries({ queryKey: ["group", groupId] });
      queryClient.invalidateQueries({ queryKey: ["group-dashboard", groupId] });
      queryClient.invalidateQueries({ queryKey: ["groups"] });
      setFeedback({ type: "ok", text: "تمت إزالة العضو من المجموعة." });
    },
    onError: (err) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "تعذرت إزالة العضو.",
      });
    },
  });

  const group = groupQuery.data;
  const isAdmin = group?.my_role === "admin";

  return (
    <AppShell>
      <div className="space-y-5">
        {group && (
          <div className="rafiq-card p-4 sm:p-5 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-extrabold text-[#1A2623] break-words">
                  {group.name}
                </h1>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#E7F3EF] text-[#0F5E4C] shrink-0">
                  {group.timezone}
                </span>
              </div>
              {group.description && (
                <p className="text-xs text-[#5D6C68] mt-1 break-words">{group.description}</p>
              )}
            </div>

            {group.invite_code && (
              <div className="flex items-center justify-between sm:justify-start gap-2 bg-[#FAF8F4] border border-[#E8E1D3] rounded-xl px-3 py-2 w-full sm:w-auto">
                <span className="text-xs text-[#5D6C68] shrink-0">رمز الدعوة:</span>
                <code className="font-mono font-bold text-sm text-[#0F5E4C] truncate">
                  {group.invite_code}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(group.invite_code || "");
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  }}
                  className="p-1 text-[#0F5E4C] hover:bg-[#E7F3EF] rounded-lg cursor-pointer shrink-0"
                  title="نسخ الرمز"
                >
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
            )}
          </div>
        )}

        {feedback && (
          <div
            className={`p-3 rounded-xl text-xs font-semibold ${
              feedback.type === "ok"
                ? "bg-[#E7F3EF] text-[#0F5E4C]"
                : "bg-rose-50 text-rose-800"
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
          {(
            [
              ["dashboard", "مؤشرات الإنجاز"],
              ["goals", "الأهداف المشتركة"],
              ["leaderboard", "لوحة الترتيب"],
              ["members", "الأعضاء والإعدادات"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold cursor-pointer transition-colors text-center ${
                tab === key
                  ? "bg-[#0F5E4C] text-white"
                  : "bg-white border border-[#E8E1D3] text-[#495854] hover:border-[#0F5E4C]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* TAB 1: Privacy-Safe Aggregate Group Dashboard */}
        {tab === "dashboard" && dashboardQuery.data && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rafiq-card p-4">
                <div className="text-xs text-[#5D6C68]">أعضاء المجموعة</div>
                <div className="text-2xl font-extrabold text-[#1A2623] mt-1">
                  {dashboardQuery.data.members_count}
                </div>
              </div>
              <div className="rafiq-card p-4">
                <div className="text-xs text-[#5D6C68]">المشاركون اليوم</div>
                <div className="text-2xl font-extrabold text-[#0F5E4C] mt-1">
                  {dashboardQuery.data.participation_rate_percent}%
                </div>
              </div>
              <div className="rafiq-card p-4">
                <div className="text-xs text-[#5D6C68]">إنجاز الصلوات الجماعي</div>
                <div className="text-2xl font-extrabold text-[#0F5E4C] mt-1">
                  {dashboardQuery.data.aggregate_prayers_completed_rate_percent}%
                </div>
              </div>
              <div className="rafiq-card p-4">
                <div className="text-xs text-[#5D6C68]">صفحات القرآن اليوم</div>
                <div className="text-2xl font-extrabold text-[#C89B3C] mt-1">
                  {dashboardQuery.data.aggregate_quran_pages_today}
                </div>
              </div>
            </div>

            <div className="rafiq-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-extrabold text-[#1A2623]">
                  تقدّم الأهداف المشتركة اليوم
                </h2>
                <span className="text-xs font-bold text-[#0F5E4C]">
                  الإجمالي: {dashboardQuery.data.overall_shared_goals_completion_percent}%
                </span>
              </div>

              {dashboardQuery.data.shared_goals_progress.length === 0 ? (
                <p className="text-xs text-[#5D6C68]">
                  لم تُضف أهداف مشتركة بعد. يمكن لمدير المجموعة إضافتها من تبويب «الأهداف المشتركة».
                </p>
              ) : (
                <div className="space-y-3">
                  {dashboardQuery.data.shared_goals_progress.map((g) => (
                    <div key={g.group_goal_id} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span>{g.title}</span>
                        <span className="text-[#0F5E4C]">
                          {g.completed_members_count} / {g.total_members_count} ({g.completion_rate_percent}%)
                        </span>
                      </div>
                      {g.quran_from_page !== null && g.quran_to_page !== null && (
                        <p className="text-[11px] text-[#5D6C68]">
                          صفحات القرآن: {g.quran_from_page}–{g.quran_to_page}
                        </p>
                      )}
                      <div className="h-2.5 rounded-full bg-[#EFECE3] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#0F5E4C] transition-all"
                          style={{ width: `${Math.min(100, g.completion_rate_percent)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rafiq-card p-4 bg-[#E7F3EF]/60 border-[#CBE2DA] flex items-start gap-2.5 text-xs text-[#0F5E4C]">
              <ShieldCheck className="w-5 h-5 shrink-0 mt-0.5" />
              <p>{dashboardQuery.data.privacy_notice}</p>
            </div>
          </div>
        )}

        {/* TAB 2: Shared Mandatory Group Goals */}
        {tab === "goals" && (
          <div className="space-y-4">
            <div className="rafiq-card p-5 space-y-3">
              <h2 className="text-base font-extrabold text-[#1A2623] flex items-center gap-2">
                <Target className="w-5 h-5 text-[#0F5E4C]" />
                الأهداف المشتركة في المجموعة
              </h2>
              <p className="text-xs text-[#5D6C68]">
                أهداف متابعة مشتركة تظهر لجميع الأعضاء في قائمة اليوم، ويضيفها أو يحذفها مدير
                المجموعة فقط.
              </p>

              {groupGoalsQuery.data && groupGoalsQuery.data.length > 0 ? (
                <div className="space-y-2.5">
                  {groupGoalsQuery.data.map((g) => (
                    <div
                      key={g.id}
                      className="p-3.5 rounded-xl bg-[#FAF8F4] border border-[#E8E1D3] flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="font-bold text-sm text-[#1A2623]">{g.display_title}</div>
                        <div className="text-xs text-[#5D6C68]">
                          المستهدف: {g.target_value} {g.goal_definition.default_unit} (
                          {g.frequency === "daily" ? "يومي" : "أسبوعي"})
                        </div>
                        {g.quran_from_page !== null && g.quran_to_page !== null && (
                          <div className="mt-1 text-xs font-semibold text-[#0F5E4C]">
                            صفحات القرآن: {g.quran_from_page}–{g.quran_to_page}
                          </div>
                        )}
                      </div>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => deleteGoalMutation.mutate(g.id)}
                          className="p-2 rounded-lg text-rose-700 hover:bg-rose-50 cursor-pointer"
                          title="حذف الهدف المشترك"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-[#5D6C68]">لا توجد أهداف مشتركة حاليًا.</p>
              )}
            </div>

            {isAdmin && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!selectedDefId || isInvalidQuranPageRange) return;
                  addGoalMutation.mutate({
                    goal_definition_id: selectedDefId,
                    target_value: quranRangePageCount ?? targetValue,
                    quran_from_page:
                      quranRangePageCount !== null
                        ? quranFromPage ?? undefined
                        : undefined,
                    quran_to_page:
                      quranRangePageCount !== null
                        ? quranToPage ?? undefined
                        : undefined,
                  });
                }}
                className="rafiq-card p-5 space-y-3.5"
              >
                <h3 className="text-sm font-extrabold text-[#1A2623] flex items-center gap-1.5">
                  <Plus className="w-4 h-4 text-[#0F5E4C]" />
                  إضافة هدف مشترك جديد (صلاحية المدير)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <select
                    required
                    value={selectedDefId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedDefId(val);
                      setQuranFromPage(null);
                      setQuranToPage(null);
                      const def = definitionsQuery.data?.find((d) => d.id === val);
                      if (def) setTargetValue(def.default_target_value);
                    }}
                    className="sm:col-span-2 rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] px-3 py-2 text-sm"
                  >
                    <option value="">اختر هدفًا من القائمة...</option>
                    {definitionsQuery.data?.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.default_unit})
                      </option>
                    ))}
                  </select>
                  {isQuranGoal && (
                    <div className="sm:col-span-3 space-y-2 rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] p-3">
                      <p className="text-xs font-semibold text-[#34423E]">
                        نطاق صفحات القرآن المشترك (اختياري)
                      </p>
                      <div className="grid grid-cols-2 gap-3">
                        <label className="space-y-1 text-xs text-[#5D6C68]">
                          <span>من صفحة</span>
                          <input
                            type="number"
                            min={1}
                            max={604}
                            value={quranFromPage ?? ""}
                            onChange={(event) =>
                              setQuranFromPage(
                                event.target.value === ""
                                  ? null
                                  : Number(event.target.value)
                              )
                            }
                            className="w-full rounded-xl border border-[#E8E1D3] bg-white px-3 py-2 text-sm"
                          />
                        </label>
                        <label className="space-y-1 text-xs text-[#5D6C68]">
                          <span>إلى صفحة</span>
                          <input
                            type="number"
                            min={1}
                            max={604}
                            value={quranToPage ?? ""}
                            onChange={(event) =>
                              setQuranToPage(
                                event.target.value === ""
                                  ? null
                                  : Number(event.target.value)
                              )
                            }
                            className="w-full rounded-xl border border-[#E8E1D3] bg-white px-3 py-2 text-sm"
                          />
                        </label>
                      </div>
                      {isInvalidQuranPageRange ? (
                        <p role="alert" className="text-xs text-rose-700">
                          أدخل صفحتي البداية والنهاية، وتأكد أن البداية لا تتجاوز النهاية.
                        </p>
                      ) : quranRangePageCount !== null ? (
                        <p className="text-xs text-[#5D6C68]">
                          مستهدف كل عضو: {quranRangePageCount} صفحة.
                        </p>
                      ) : (
                        <label className="block space-y-1 text-xs text-[#5D6C68]">
                          <span>أو حدد عدد الصفحات المستهدف لكل عضو</span>
                          <input
                            type="number"
                            min={1}
                            max={1000}
                            value={targetValue}
                            onChange={(event) =>
                              setTargetValue(Number(event.target.value) || 1)
                            }
                            className="w-full rounded-xl border border-[#E8E1D3] bg-white px-3 py-2 text-sm"
                          />
                        </label>
                      )}
                    </div>
                  )}
                  {!isQuranGoal && (
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      value={targetValue}
                      onChange={(e) => setTargetValue(Number(e.target.value) || 1)}
                      className="rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] px-3 py-2 text-sm"
                      placeholder="المستهدف"
                    />
                  )}
                </div>
                <button
                  type="submit"
                  disabled={
                    addGoalMutation.isPending ||
                    (isQuranGoal && isInvalidQuranPageRange)
                  }
                  className="rafiq-btn-primary px-5 py-2 rounded-xl text-sm font-bold cursor-pointer"
                >
                  {addGoalMutation.isPending ? "جاري الإضافة..." : "إضافة للمجموعة"}
                </button>
              </form>
            )}
          </div>
        )}

        {/* TAB 3: Optional Group Leaderboard */}
        {tab === "leaderboard" && leaderboardQuery.data && (
          <div className="space-y-4">
            <div className="rafiq-card p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex gap-1.5">
                {(
                  [
                    ["daily", "يومي"],
                    ["weekly", "أسبوعي"],
                    ["monthly", "شهري"],
                  ] as const
                ).map(([p, label]) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPeriod(p)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                      period === p ? "bg-[#0F5E4C] text-white" : "bg-[#F3EFE6] text-[#495854]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {group && (
                <button
                  type="button"
                  disabled={privacyMutation.isPending}
                  onClick={() =>
                    privacyMutation.mutate(!(group.my_show_in_leaderboard ?? true))
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border border-[#E8E1D3] bg-[#FAF8F4] text-[#1A2623] cursor-pointer"
                >
                  {group.my_show_in_leaderboard ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      إخفاء مشاركتي من الترتيب
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      إظهار مشاركتي في الترتيب
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="rafiq-card p-4 bg-[#F8F0DC]/70 border-[#E8D7AE] text-xs text-[#7D5B14]">
              {leaderboardQuery.data.ethical_notice}
            </div>

            <div className="rafiq-card p-5 space-y-3">
              {!leaderboardQuery.data.enabled ? (
                <p className="text-sm text-[#5D6C68]">{leaderboardQuery.data.detail}</p>
              ) : leaderboardQuery.data.entries.length === 0 ? (
                <p className="text-sm text-[#5D6C68]">لا يوجد مشاركون ظاهرون في الترتيب حاليًا.</p>
              ) : (
                <div className="space-y-2">
                  {leaderboardQuery.data.entries.map((entry) => (
                    <div
                      key={entry.user_id}
                      className={`p-3.5 rounded-xl border flex items-center justify-between ${
                        entry.is_me
                          ? "bg-[#E7F3EF] border-[#0F5E4C]"
                          : "bg-[#FAF8F4] border-[#E8E1D3]"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="w-7 h-7 rounded-full bg-[#0F5E4C] text-white text-xs font-extrabold flex items-center justify-center">
                          {entry.rank}
                        </span>
                        <div>
                          <div className="font-bold text-sm text-[#1A2623]">
                            {entry.full_name} {entry.is_me && "(أنت)"}
                          </div>
                          <div className="text-[11px] text-[#5D6C68]">
                            @{entry.username} • {entry.badges_count} شارات
                          </div>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 font-extrabold text-sm text-[#0F5E4C]">
                        <Award className="w-4 h-4 text-[#C89B3C]" />
                        {entry.xp} XP
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {(leaderboardQuery.data.hidden_members_count ?? 0) > 0 && (
                <p className="text-[11px] text-[#5D6C68] pt-2">
                  يوجد {leaderboardQuery.data.hidden_members_count} عضو/أعضاء اختاروا عدم الظهور في
                  لوحة الترتيب حفاظًا على خصوصيتهم.
                </p>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: Members & Group Actions */}
        {tab === "members" && (
          <div className="space-y-4">
            <div className="rafiq-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-extrabold text-[#1A2623] flex items-center gap-2">
                  <Users className="w-5 h-5 text-[#0F5E4C]" />
                  الأعضاء النشطون
                </h2>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => rotateCodeMutation.mutate()}
                    className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl bg-[#F3EFE6] text-[#1A2623] cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    تجديد رمز الدعوة
                  </button>
                )}
              </div>

              <div className="space-y-2">
                {membersQuery.isPending && (
                  <p className="text-xs text-[#5D6C68]">جاري تحميل الأعضاء...</p>
                )}
                {membersQuery.error && (
                  <p role="alert" className="text-xs text-rose-700">
                    تعذر تحميل أعضاء المجموعة.
                  </p>
                )}
                {membersQuery.data?.map((m) => (
                  <div
                    key={m.id}
                    className="p-3 rounded-xl bg-[#FAF8F4] border border-[#E8E1D3] flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <div className="font-bold text-sm text-[#1A2623]">{m.user.full_name}</div>
                      <div className="text-xs text-[#5D6C68]">@{m.user.username}</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-white border border-[#E8E1D3] text-[#0F5E4C]">
                        {m.role === "admin" ? "مدير المجموعة" : "عضو"}
                      </span>
                      {isAdmin && m.user.id !== user?.id && (
                        <>
                          <button
                            type="button"
                            disabled={
                              updateMemberRoleMutation.isPending ||
                              removeMemberMutation.isPending
                            }
                            onClick={() => {
                              const role = m.role === "admin" ? "member" : "admin";
                              const action =
                                role === "admin" ? "ترقية هذا العضو إلى مدير" : "تغيير دوره إلى عضو";
                              if (confirm(`هل تريد ${action}؟`)) {
                                updateMemberRoleMutation.mutate({
                                  membershipId: m.id,
                                  role,
                                });
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#CBE2DA] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F5E4C] disabled:opacity-50"
                          >
                            <ShieldCheck className="h-3.5 w-3.5" />
                            {m.role === "admin" ? "تخفيض إلى عضو" : "جعله مديراً"}
                          </button>
                          <button
                            type="button"
                            disabled={
                              updateMemberRoleMutation.isPending ||
                              removeMemberMutation.isPending
                            }
                            onClick={() => {
                              if (
                                confirm(
                                  `هل أنت متأكد من إزالة ${m.user.full_name} من المجموعة؟`
                                )
                              ) {
                                removeMemberMutation.mutate(m.id);
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-700 disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            إزالة
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
                {membersQuery.data?.length === 0 && (
                  <p className="text-xs text-[#5D6C68]">لا يوجد أعضاء نشطون.</p>
                )}
              </div>
            </div>

            <button
              type="button"
              disabled={leaveMutation.isPending}
              onClick={() => {
                if (confirm("هل أنت متأكد من رغبتك في مغادرة هذه المجموعة؟")) {
                  leaveMutation.mutate();
                }
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              مغادرة المجموعة
            </button>
          </div>
        )}
      </div>
    </AppShell>
  );
}
