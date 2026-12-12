"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  HelpCircle,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/context/AuthContext";
import { ApiError, rafiqApi } from "@/lib/api";

export default function DailyReviewPage() {
  const queryClient = useQueryClient();
  const { activeGroupId, user } = useAuth();
  const [selectedDate, setSelectedDate] = useState("");
  const [reflectionNote, setReflectionNote] = useState("");
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const reviewQuery = useQuery({
    queryKey: ["daily-review", selectedDate, activeGroupId],
    queryFn: () =>
      rafiqApi.getDailyReview({
        date: selectedDate || undefined,
        groupId: activeGroupId || undefined,
      }),
    enabled: Boolean(user),
  });

  const historyQuery = useQuery({
    queryKey: ["daily-review-history"],
    queryFn: rafiqApi.getDailyReviewHistory,
    enabled: Boolean(user),
  });

  useEffect(() => {
    if (reviewQuery.data?.review_record.reflection_note !== undefined) {
      setReflectionNote(reviewQuery.data.review_record.reflection_note);
    }
  }, [reviewQuery.data?.review_date, reviewQuery.data?.review_record.reflection_note]);

  const completeMutation = useMutation({
    mutationFn: rafiqApi.completeDailyReview,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["daily-review"] });
      queryClient.invalidateQueries({ queryKey: ["daily-review-history"] });
      queryClient.invalidateQueries({ queryKey: ["points-me"] });
      setMessage({ type: "ok", text: "تم حفظ واعتماد مراجعتك اليومية الخاصة بنجاح." });
    },
    onError: (err) => {
      setMessage({
        type: "err",
        text: err instanceof ApiError ? err.message : "تعذر حفظ المراجعة اليومية.",
      });
    },
  });

  const data = reviewQuery.data;

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-[#1A2623] flex items-center gap-2">
              <ClipboardCheck className="w-6 h-6 text-[#0F5E4C]" />
              المراجعة اليومية الخاصة
            </h1>
            <p className="text-xs text-[#5D6C68] mt-1">
              وقفة صادقة لمراجعة إنجازات يومك وتذكّر ما لم تسجله خلال مهلة الـ 12 ساعة.
            </p>
          </div>
          <input
            type="date"
            value={data?.review_date ?? selectedDate}
            max={data?.window.local_today}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[#E8E1D3] bg-white text-xs font-bold"
          />
        </div>

        {/* Privacy & Grace Window Banner */}
        {data && (
          <div className="rafiq-card p-4 bg-[#E7F3EF]/60 border-[#CBE2DA] flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-start gap-2.5 text-[#0F5E4C] max-w-2xl">
              <ShieldCheck className="w-5 h-5 shrink-0 mt-0.5" />
              <p className="leading-relaxed">{data.guidance_note}</p>
            </div>
            {data.window.is_read_only ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-200 text-slate-800 font-bold">
                <Lock className="w-3.5 h-3.5" />
                للقراءة فقط
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white text-[#0F5E4C] font-bold border border-[#CBE2DA]">
                <Clock className="w-3.5 h-3.5" />
                {data.window.is_within_grace_period
                  ? "ضمن مهلة الـ 12 ساعة"
                  : `توقيت المجموعة: ${data.window.timezone}`}
              </span>
            )}
          </div>
        )}

        {reviewQuery.isLoading ? (
          <div className="rafiq-card p-8 text-center text-sm text-[#5D6C68]">
            جاري تجهيز ملخص المراجعة اليومية...
          </div>
        ) : (
          data && (
            <>
              {/* 3-State Summary Counters */}
              <div className="grid grid-cols-3 gap-2 sm:gap-3">
                <div className="rafiq-card p-2.5 sm:p-4 text-center min-w-0">
                  <div className="text-xl sm:text-2xl font-extrabold text-[#0F5E4C]">
                    {data.counts.completed + data.counts.partial}
                  </div>
                  <div className="text-[11px] sm:text-xs font-semibold text-[#5D6C68] mt-1">
                    أنشطة مكتملة
                  </div>
                </div>
                <div className="rafiq-card p-2.5 sm:p-4 text-center min-w-0">
                  <div className="text-xl sm:text-2xl font-extrabold text-amber-600">
                    {data.counts.unrecorded}
                  </div>
                  <div className="text-[11px] sm:text-xs font-semibold text-[#5D6C68] mt-1">
                    لم يتم تسجيلها
                  </div>
                </div>
                <div className="rafiq-card p-2.5 sm:p-4 text-center min-w-0">
                  <div className="text-xl sm:text-2xl font-extrabold text-rose-600">
                    {data.counts.not_performed}
                  </div>
                  <div className="text-[11px] sm:text-xs font-semibold text-[#5D6C68] mt-1">
                    لم أؤدِّها
                  </div>
                </div>
              </div>

              {/* Three Distinct Buckets */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="rafiq-card p-4 space-y-2.5">
                  <h2 className="text-sm font-extrabold text-[#0F5E4C] flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    المكتمل ({data.completed_items.length + data.partial_items.length})
                  </h2>
                  {data.completed_items.length + data.partial_items.length === 0 ? (
                    <p className="text-xs text-[#5D6C68]">لا توجد أنشطة مكتملة مسجلة لهذا اليوم.</p>
                  ) : (
                    <ul className="space-y-1.5 text-xs">
                      {[...data.completed_items, ...data.partial_items].map((it) => (
                        <li
                          key={`${it.category}-${it.key}`}
                          className="px-2.5 py-2 rounded-lg bg-[#E7F3EF]/60 text-[#0F5E4C] font-semibold"
                        >
                          {it.title}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rafiq-card p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-extrabold text-amber-700 flex items-center gap-1.5">
                      <HelpCircle className="w-4 h-4" />
                      لم يتم التسجيل ({data.unrecorded_items.length})
                    </h2>
                    {!data.window.is_read_only && data.unrecorded_items.length > 0 && (
                      <Link href="/" className="text-[11px] font-bold text-[#0F5E4C] underline">
                        استكمال التسجيل
                      </Link>
                    )}
                  </div>
                  {data.unrecorded_items.length === 0 ? (
                    <p className="text-xs text-[#5D6C68]">أحسنت! سجّلت جميع أنشطة هذا اليوم.</p>
                  ) : (
                    <ul className="space-y-1.5 text-xs">
                      {data.unrecorded_items.map((it) => (
                        <li
                          key={`${it.category}-${it.key}`}
                          className="px-2.5 py-2 rounded-lg bg-amber-50 text-amber-900 font-semibold"
                        >
                          {it.title}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rafiq-card p-4 space-y-2.5">
                  <h2 className="text-sm font-extrabold text-rose-700 flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4" />
                    لم أؤدِّها ({data.not_performed_items.length})
                  </h2>
                  {data.not_performed_items.length === 0 ? (
                    <p className="text-xs text-[#5D6C68]">لا توجد أنشطة مصرح بعدم أدائها.</p>
                  ) : (
                    <ul className="space-y-1.5 text-xs">
                      {data.not_performed_items.map((it) => (
                        <li
                          key={`${it.category}-${it.key}`}
                          className="px-2.5 py-2 rounded-lg bg-rose-50 text-rose-800 font-semibold"
                        >
                          {it.title}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* Private Reflection Form */}
              <section className="rafiq-card p-5 space-y-3">
                <h2 className="text-base font-extrabold text-[#1A2623]">
                  خاطرة ومحاسبة شخصية (خاصة بك وحدك)
                </h2>
                {message && (
                  <div
                    className={`p-3 rounded-xl text-xs font-semibold ${
                      message.type === "ok"
                        ? "bg-[#E7F3EF] text-[#0F5E4C]"
                        : "bg-rose-50 text-rose-800"
                    }`}
                  >
                    {message.text}
                  </div>
                )}
                <textarea
                  rows={3}
                  disabled={data.window.is_read_only}
                  value={reflectionNote}
                  onChange={(e) => setReflectionNote(e.target.value)}
                  placeholder="اكتب ملاحظة صادقة لنفسك عما وفقت فيه اليوم وما تنوي تداركه غدًا..."
                  className="w-full rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] p-3 text-sm focus:outline-none focus:border-[#0F5E4C] disabled:opacity-60"
                />
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <span className="text-xs text-[#5D6C68]">
                    {data.review_record.status === "reviewed"
                      ? "تم اعتماد المراجعة لهذا اليوم ✓"
                      : "يمكنك اعتماد المراجعة وتحديثها حتى انتهاء مهلة الـ 12 ساعة."}
                  </span>
                  <button
                    type="button"
                    disabled={data.window.is_read_only || completeMutation.isPending}
                    onClick={() =>
                      completeMutation.mutate({
                        review_date: data.review_date,
                        group_id: activeGroupId,
                        reflection_note: reflectionNote,
                      })
                    }
                    className="w-full sm:w-auto rafiq-btn-primary px-5 py-2.5 rounded-xl text-sm font-bold cursor-pointer disabled:opacity-50"
                  >
                    {completeMutation.isPending ? "جاري الحفظ..." : "اعتماد المراجعة اليومية"}
                  </button>
                </div>
              </section>
            </>
          )
        )}

        {/* Recent Private History */}
        {historyQuery.data && historyQuery.data.length > 0 && (
          <section className="rafiq-card p-5 space-y-3">
            <h2 className="text-base font-extrabold text-[#1A2623]">سجل المراجعات السابقة</h2>
            <div className="space-y-2">
              {historyQuery.data.slice(0, 7).map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-xl bg-[#FAF8F4] border border-[#E8E1D3] flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-bold text-[#1A2623]">{item.review_date}</span>
                    {item.reflection_note && (
                      <p className="text-[#5D6C68] mt-1">{item.reflection_note}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full bg-[#E7F3EF] text-[#0F5E4C] font-bold">
                      مكتمل: {item.completed_count}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 font-bold">
                      غير مسجل: {item.unrecorded_count}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
}
