"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Lock,
  Minus,
  Plus,
  Sparkles,
  Sun,
  Target,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/context/AuthContext";
import { ApiError, rafiqApi } from "@/lib/api";
import type { PrayerDayEntry, PrayerStatus } from "@/types/api";

const PRAYER_STATUS_OPTIONS: Array<{
  value: PrayerStatus;
  label: string;
  activeClass: string;
}> = [
  {
    value: "on_time",
    label: "في الوقت",
    activeClass: "bg-[#0F5E4C] text-white border-[#0F5E4C]",
  },
  {
    value: "late",
    label: "متأخرة",
    activeClass: "bg-amber-600 text-white border-amber-600",
  },
  {
    value: "missed",
    label: "لم أؤدِّها",
    activeClass: "bg-rose-600 text-white border-rose-600",
  },
  {
    value: "not_recorded",
    label: "غير مسجلة",
    activeClass: "bg-slate-600 text-white border-slate-600",
  },
];

function formatRemainingHours(seconds: number): string {
  if (seconds <= 0) return "انتهت المهلة";
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  return `${hrs} س ${mins} د`;
}

export default function TodayDashboardPage() {
  const queryClient = useQueryClient();
  const { activeGroupId, user } = useAuth();
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [quranType, setQuranType] = useState<"reading" | "memorization" | "revision">("reading");
  const [quranPagesDraft, setQuranPagesDraft] = useState<number | null>(null);
  const [fromSurah, setFromSurah] = useState("");
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const dayQuery = useQuery({
    queryKey: ["tracking-day", selectedDate, activeGroupId],
    queryFn: () =>
      rafiqApi.getDayTracking({
        date: selectedDate || undefined,
        groupId: activeGroupId || undefined,
      }),
    enabled: Boolean(user),
  });

  const effectiveDate = dayQuery.data?.date ?? selectedDate;

  const checklistQuery = useQuery({
    queryKey: ["goals-checklist", effectiveDate, activeGroupId],
    queryFn: () =>
      rafiqApi.getGoalsChecklist({
        date: effectiveDate || undefined,
        groupId: activeGroupId || undefined,
      }),
    enabled: Boolean(user && effectiveDate),
  });

  const reminderQuery = useQuery({
    queryKey: ["daily-reminder", activeGroupId],
    queryFn: () => rafiqApi.getDailyReminder(activeGroupId || undefined),
    enabled: Boolean(user),
  });

  const invalidateDay = () => {
    queryClient.invalidateQueries({ queryKey: ["tracking-day"] });
    queryClient.invalidateQueries({ queryKey: ["goals-checklist"] });
    queryClient.invalidateQueries({ queryKey: ["daily-review"] });
    queryClient.invalidateQueries({ queryKey: ["points-me"] });
  };

  const showNotice = (type: "ok" | "err", text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 3500);
  };

  const prayerMutation = useMutation({
    mutationFn: rafiqApi.upsertPrayer,
    onSuccess: () => {
      invalidateDay();
      showNotice("ok", "تم حفظ حالة الصلاة بنجاح.");
    },
    onError: (err) => {
      showNotice("err", err instanceof ApiError ? err.message : "تعذر حفظ الصلاة.");
    },
  });

  const quranMutation = useMutation({
    mutationFn: rafiqApi.upsertQuran,
    onSuccess: () => {
      invalidateDay();
      setQuranPagesDraft(null);
      showNotice("ok", "تم تسجيل ورد القرآن الكريم بنجاح.");
    },
    onError: (err) => {
      showNotice("err", err instanceof ApiError ? err.message : "تعذر حفظ ورد القرآن.");
    },
  });

  const adhkarMutation = useMutation({
    mutationFn: rafiqApi.upsertAdhkar,
    onSuccess: () => {
      invalidateDay();
      showNotice("ok", "تم تحديث سجل الأذكار.");
    },
    onError: (err) => {
      showNotice("err", err instanceof ApiError ? err.message : "تعذر حفظ الأذكار.");
    },
  });

  const habitMutation = useMutation({
    mutationFn: rafiqApi.upsertHabit,
    onSuccess: () => {
      invalidateDay();
      showNotice("ok", "تم تحديث إنجاز الهدف.");
    },
    onError: (err) => {
      showNotice("err", err instanceof ApiError ? err.message : "تعذر تحديث الهدف.");
    },
  });

  const snapshot = dayQuery.data;
  const isReadOnly = Boolean(snapshot?.window.is_read_only);

  const yesterdayStr = useMemo(() => {
    if (!snapshot?.window.local_today) return "";
    const d = new Date(`${snapshot.window.local_today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
  }, [snapshot?.window.local_today]);

  const activeQuranEntry = snapshot?.quran.find((q) => q.record_type === quranType);
  const currentPagesValue =
    quranPagesDraft !== null
      ? quranPagesDraft
      : activeQuranEntry?.pages_count || user?.profile.daily_quran_target_pages || 2;

  const customGoals = useMemo(() => {
    const all = [
      ...(checklistQuery.data?.group_goals ?? []),
      ...(checklistQuery.data?.personal_goals ?? []),
    ];
    return all;
  }, [checklistQuery.data]);

  function handlePrayerUpdate(entry: PrayerDayEntry, patch: Partial<PrayerDayEntry>) {
    if (!effectiveDate || isReadOnly) return;
    const nextStatus = patch.status ?? entry.status;
    prayerMutation.mutate({
      date: effectiveDate,
      group_id: activeGroupId,
      prayer: entry.prayer,
      status: nextStatus,
      in_congregation: patch.in_congregation ?? entry.in_congregation,
      in_mosque: patch.in_mosque ?? entry.in_mosque,
      first_row: patch.first_row ?? entry.first_row,
    });
  }

  return (
    <AppShell>
      <div className="space-y-5">
        {/* Verified Daily Islamic Reminder */}
        {reminderQuery.data?.reminder && (
          <section className="rounded-2xl bg-gradient-to-l from-[#0F5E4C] to-[#15755F] text-white p-5 shadow-sm relative overflow-hidden">
            <div className="flex items-center justify-between gap-2 mb-2 text-xs text-[#F5ECD7]">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <Sparkles className="w-3.5 h-3.5 text-[#F5D37E]" />
                تذكير اليوم الموثّق — {reminderQuery.data.reminder.topic_display}
              </span>
              <Link href="/reminders" className="underline hover:text-white">
                المزيد
              </Link>
            </div>
            <p className="font-quran text-xl sm:text-2xl leading-loose text-[#FAF8F4] mb-2">
              {reminderQuery.data.reminder.content_type === "ayah"
                ? `﴿${reminderQuery.data.reminder.arabic_text}﴾`
                : reminderQuery.data.reminder.arabic_text}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#DDF0E9]">
              <span className="font-semibold">{reminderQuery.data.reminder.citation}</span>
              {reminderQuery.data.reminder.reflection_prompt && (
                <span className="opacity-95">{reminderQuery.data.reminder.reflection_prompt}</span>
              )}
            </div>
          </section>
        )}

        {/* Date & 12-Hour Grace Period Header */}
        <section className="rafiq-card p-3.5 sm:p-4 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setSelectedDate("")}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                !selectedDate || selectedDate === snapshot?.window.local_today
                  ? "bg-[#0F5E4C] text-white"
                  : "bg-[#F3EFE6] text-[#495854]"
              }`}
            >
              اليوم
            </button>
            {yesterdayStr && (
              <button
                type="button"
                onClick={() => setSelectedDate(yesterdayStr)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                  selectedDate === yesterdayStr
                    ? "bg-[#0F5E4C] text-white"
                    : "bg-[#F3EFE6] text-[#495854]"
                }`}
              >
                أمس (مهلة 12 ساعة)
              </button>
            )}
            <div className="relative flex items-center flex-1 sm:flex-initial min-w-[140px]">
              <Calendar className="w-3.5 h-3.5 text-[#5D6C68] absolute right-2.5 pointer-events-none" />
              <input
                type="date"
                aria-label="اختيار تاريخ"
                value={effectiveDate}
                max={snapshot?.window.local_today}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="w-full sm:w-auto pr-8 pl-2.5 py-1.5 rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] text-xs font-semibold text-[#1A2623]"
              />
            </div>
          </div>

          {snapshot && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {snapshot.window.is_read_only ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-700 font-bold max-w-full">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">للقراءة فقط — انتهت مهلة الـ 12 ساعة</span>
                </span>
              ) : snapshot.window.is_within_grace_period ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F8F0DC] text-[#8A6518] font-bold max-w-full">
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    مهلة السماح مفتوحة ({formatRemainingHours(snapshot.window.remaining_grace_seconds)})
                  </span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E7F3EF] text-[#0F5E4C] font-semibold max-w-full">
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">التوقيت: {snapshot.window.timezone}</span>
                </span>
              )}
            </div>
          )}
        </section>

        {feedback && (
          <div
            className={`p-3 rounded-xl text-sm font-semibold ${
              feedback.type === "ok"
                ? "bg-[#E7F3EF] text-[#0F5E4C] border border-[#CBE2DA]"
                : "bg-rose-50 text-rose-800 border border-rose-200"
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* 1. Five Daily Prayers Tracker */}
        <section className="rafiq-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-extrabold text-[#1A2623] flex items-center gap-2">
                <Sun className="w-5 h-5 text-[#C89B3C]" />
                الصلوات الخمس
              </h2>
              <p className="text-xs text-[#5D6C68]">
                التفاصيل الشخصية و«غير المسجلة» خاصة بك وحدك ولا تُعرض لأي عضو في مجموعتك.
              </p>
            </div>
            <Link
              href="/daily-review"
              className="text-xs font-bold text-[#0F5E4C] hover:underline shrink-0"
            >
              مراجعة نهاية اليوم ←
            </Link>
          </div>

          {dayQuery.isLoading ? (
            <div className="py-8 text-center text-sm text-[#5D6C68]">جاري تحميل سجل اليوم...</div>
          ) : (
            <div className="space-y-3">
              {snapshot?.prayers.map((entry) => {
                const performed = entry.status === "on_time" || entry.status === "late";
                return (
                  <div
                    key={entry.prayer}
                    className="p-3.5 rounded-2xl border border-[#E8E1D3] bg-[#FAF8F4]/70 space-y-2.5"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="flex items-center justify-between sm:justify-start gap-2 min-w-0">
                        <span className="font-bold text-sm sm:text-base text-[#1A2623]">
                          صلاة {entry.prayer_display}
                        </span>
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-white border border-[#E8E1D3] text-[#5D6C68] shrink-0">
                          {entry.status_display}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-1.5 w-full sm:w-auto">
                        {PRAYER_STATUS_OPTIONS.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            disabled={isReadOnly || prayerMutation.isPending}
                            onClick={() => handlePrayerUpdate(entry, { status: opt.value })}
                            className={`px-2.5 py-1.5 sm:py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer disabled:opacity-50 text-center ${
                              entry.status === opt.value
                                ? opt.activeClass
                                : "bg-white text-[#495854] border-[#E8E1D3] hover:border-[#0F5E4C]"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {performed && (
                      <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#EAE4D8]">
                        <span className="text-[11px] text-[#5D6C68]">تفاصيل اختيارية:</span>
                        <button
                          type="button"
                          disabled={isReadOnly}
                          onClick={() =>
                            handlePrayerUpdate(entry, {
                              in_congregation: !entry.in_congregation,
                            })
                          }
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer ${
                            entry.in_congregation
                              ? "bg-[#E7F3EF] text-[#0F5E4C] border-[#0F5E4C]"
                              : "bg-white text-[#5D6C68] border-[#E8E1D3]"
                          }`}
                        >
                          في جماعة
                        </button>
                        <button
                          type="button"
                          disabled={isReadOnly}
                          onClick={() =>
                            handlePrayerUpdate(entry, { in_mosque: !entry.in_mosque })
                          }
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer ${
                            entry.in_mosque
                              ? "bg-[#E7F3EF] text-[#0F5E4C] border-[#0F5E4C]"
                              : "bg-white text-[#5D6C68] border-[#E8E1D3]"
                          }`}
                        >
                          في المسجد
                        </button>
                        <button
                          type="button"
                          disabled={isReadOnly}
                          onClick={() =>
                            handlePrayerUpdate(entry, { first_row: !entry.first_row })
                          }
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer ${
                            entry.first_row
                              ? "bg-[#F8F0DC] text-[#8A6518] border-[#C89B3C]"
                              : "bg-white text-[#5D6C68] border-[#E8E1D3]"
                          }`}
                        >
                          الصف الأول
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 2. Quran & Adhkar Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Quran Wird */}
          <section className="rafiq-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-[#1A2623] flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-[#0F5E4C]" />
                القرآن الكريم
              </h2>
              {activeQuranEntry?.is_recorded && (
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#E7F3EF] text-[#0F5E4C]">
                  {activeQuranEntry.pages_count} صفحة ({activeQuranEntry.status_display})
                </span>
              )}
            </div>

            <div className="flex gap-1.5">
              {(
                [
                  ["reading", "الورد اليومي"],
                  ["memorization", "حفظ جديد"],
                  ["revision", "مراجعة"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setQuranType(key);
                    setQuranPagesDraft(null);
                  }}
                  className={`flex-1 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    quranType === key
                      ? "bg-[#0F5E4C] text-white"
                      : "bg-[#F3EFE6] text-[#495854]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#FAF8F4] border border-[#E8E1D3]">
              <span className="text-sm font-semibold">عدد الصفحات:</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isReadOnly}
                  onClick={() => setQuranPagesDraft(Math.max(0.5, currentPagesValue - 1))}
                  className="w-8 h-8 rounded-lg bg-white border border-[#E8E1D3] flex items-center justify-center cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={604}
                  disabled={isReadOnly}
                  value={currentPagesValue}
                  onChange={(e) => setQuranPagesDraft(Number(e.target.value))}
                  className="w-16 text-center font-bold bg-white border border-[#E8E1D3] rounded-lg py-1 text-sm"
                />
                <button
                  type="button"
                  disabled={isReadOnly}
                  onClick={() => setQuranPagesDraft(currentPagesValue + 1)}
                  className="w-8 h-8 rounded-lg bg-white border border-[#E8E1D3] flex items-center justify-center cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            <input
              type="text"
              disabled={isReadOnly}
              value={fromSurah}
              onChange={(e) => setFromSurah(e.target.value)}
              placeholder="اسم السورة (اختياري، مثل: البقرة أو الكهف)"
              className="w-full rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] px-3 py-2 text-xs focus:outline-none focus:border-[#0F5E4C]"
            />

            <button
              type="button"
              disabled={isReadOnly || quranMutation.isPending || !effectiveDate}
              onClick={() =>
                quranMutation.mutate({
                  date: effectiveDate,
                  group_id: activeGroupId,
                  record_type: quranType,
                  status: currentPagesValue > 0 ? "completed" : "not_performed",
                  pages_count: currentPagesValue,
                  from_surah: fromSurah,
                })
              }
              className="w-full rafiq-btn-primary rounded-xl py-2.5 text-sm font-bold cursor-pointer disabled:opacity-50"
            >
              {quranMutation.isPending ? "جاري الحفظ..." : "حفظ الورد القرآني"}
            </button>
          </section>

          {/* Adhkar */}
          <section className="rafiq-card p-5 space-y-4">
            <h2 className="text-base font-extrabold text-[#1A2623] flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-[#0F5E4C]" />
              الأذكار اليومية
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {snapshot?.adhkar.map((item) => {
                const done = item.status === "completed";
                return (
                  <button
                    key={item.category}
                    type="button"
                    disabled={isReadOnly || adhkarMutation.isPending}
                    onClick={() =>
                      adhkarMutation.mutate({
                        date: effectiveDate,
                        group_id: activeGroupId,
                        category: item.category,
                        status: done ? "not_recorded" : "completed",
                      })
                    }
                    className={`p-3.5 rounded-xl border text-right flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:opacity-50 ${
                      done
                        ? "bg-[#E7F3EF] border-[#0F5E4C] text-[#0F5E4C]"
                        : "bg-[#FAF8F4] border-[#E8E1D3] text-[#1A2623] hover:border-[#0F5E4C]"
                    }`}
                  >
                    <div>
                      <div className="font-bold text-sm">{item.category_display}</div>
                      <div className="text-[11px] opacity-80">{item.status_display}</div>
                    </div>
                    <div
                      className={`w-6 h-6 rounded-full flex items-center justify-center border ${
                        done
                          ? "bg-[#0F5E4C] border-[#0F5E4C] text-white"
                          : "bg-white border-[#D6CEBE]"
                      }`}
                    >
                      {done && <Check className="w-3.5 h-3.5" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* 3. Shared Group Goals + Private Personal Goals Checklist */}
        <section className="rafiq-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold text-[#1A2623] flex items-center gap-2">
              <Target className="w-5 h-5 text-[#C89B3C]" />
              قائمة الأهداف المشتركة والشخصية لليوم
            </h2>
            <Link href="/goals" className="text-xs font-bold text-[#0F5E4C] hover:underline">
              إدارة أهدافي ←
            </Link>
          </div>

          {customGoals.length === 0 ? (
            <p className="text-sm text-[#5D6C68]">
              لا توجد أهداف مضافة بعد. يمكنك إضافة أهدافك الشخصية (مثل الوتر وقيام الليل) من صفحة
              الأهداف.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {customGoals.map((goal) => {
                const isDone = goal.status === "completed";
                return (
                  <div
                    key={`${goal.scope}-${goal.id}`}
                    className="p-3.5 rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] flex flex-wrap sm:flex-nowrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-sm text-[#1A2623] break-words">{goal.title}</span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                            goal.scope === "group"
                              ? "bg-[#E7F3EF] text-[#0F5E4C]"
                              : "bg-[#F8F0DC] text-[#8A6518]"
                          }`}
                        >
                          {goal.scope === "group" ? `مشترك • ${goal.group_name}` : "شخصي خاص"}
                        </span>
                      </div>
                      <div className="text-xs text-[#5D6C68] mt-1">
                        الإنجاز: {goal.achieved_value} / {goal.target_value} {goal.unit}
                      </div>
                    </div>

                    {goal.tracking_type === "custom" ? (
                      <button
                        type="button"
                        disabled={isReadOnly || habitMutation.isPending}
                        onClick={() =>
                          habitMutation.mutate({
                            date: effectiveDate,
                            group_id: activeGroupId,
                            goal_definition_id: goal.goal_definition_id,
                            status: isDone ? "not_recorded" : "completed",
                            achieved_value: isDone ? 0 : goal.target_value,
                          })
                        }
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 ${
                          isDone
                            ? "bg-[#0F5E4C] text-white"
                            : "bg-white border border-[#0F5E4C] text-[#0F5E4C]"
                        }`}
                      >
                        {isDone ? "مكتمل ✓" : "تسجيل الإنجاز"}
                      </button>
                    ) : (
                      <span
                        className={`text-xs font-bold px-2.5 py-1 rounded-lg ${
                          isDone
                            ? "bg-[#E7F3EF] text-[#0F5E4C]"
                            : goal.status === "not_performed"
                            ? "bg-rose-50 text-rose-700"
                            : "bg-white text-[#5D6C68] border border-[#E8E1D3]"
                        }`}
                      >
                        {isDone
                          ? "مكتمل ✓"
                          : goal.status === "partial"
                          ? "جزئي"
                          : goal.status === "not_performed"
                          ? "لم أؤدِّه"
                          : "غير مسجل"}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
