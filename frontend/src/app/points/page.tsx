"use client";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Award, BarChart3, Flame, ShieldCheck, Sparkles } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/context/AuthContext";
import { rafiqApi } from "@/lib/api";

export default function PointsAndStatsPage() {
  const { activeGroupId, user } = useAuth();
  const [days, setDays] = useState(7);

  const pointsQuery = useQuery({
    queryKey: ["points-me"],
    queryFn: rafiqApi.getMyPoints,
    enabled: Boolean(user),
  });

  const statsQuery = useQuery({
    queryKey: ["personal-stats", days, activeGroupId],
    queryFn: () => rafiqApi.getPersonalStats(days, activeGroupId || undefined),
    enabled: Boolean(user),
  });

  const pts = pointsQuery.data;
  const stats = statsQuery.data;

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold text-[#1A2623] flex items-center gap-2">
            <Award className="w-6 h-6 text-[#C89B3C]" />
            إنجازاتي وإحصائياتي الخاصة
          </h1>
          <p className="text-xs text-[#5D6C68] mt-1">
            لوحة تحفيز ومتابعة شخصية — لا توجد أي عقوبات أو خصم نقاط على التقصير.
          </p>
        </div>

        {pts && (
          <>
            {/* Ethical Disclaimer */}
            <div className="rafiq-card p-4 bg-[#F8F0DC]/75 border-[#E8D7AE] text-xs text-[#7D5B14] flex items-start gap-2.5">
              <Sparkles className="w-4 h-4 shrink-0 mt-0.5" />
              <p>{pts.ethical_notice}</p>
            </div>

            {/* XP Totals */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rafiq-card p-4">
                <div className="text-xs text-[#5D6C68]">إجمالي النقاط</div>
                <div className="text-2xl font-extrabold text-[#0F5E4C] mt-1">{pts.total_xp} XP</div>
              </div>
              <div className="rafiq-card p-4">
                <div className="text-xs text-[#5D6C68]">نقاط اليوم</div>
                <div className="text-2xl font-extrabold text-[#C89B3C] mt-1">+{pts.today_xp}</div>
              </div>
              <div className="rafiq-card p-4">
                <div className="text-xs text-[#5D6C68]">آخر 7 أيام</div>
                <div className="text-2xl font-extrabold text-[#1A2623] mt-1">{pts.weekly_xp}</div>
              </div>
              <div className="rafiq-card p-4">
                <div className="text-xs text-[#5D6C68]">هذا الشهر</div>
                <div className="text-2xl font-extrabold text-[#1A2623] mt-1">{pts.monthly_xp}</div>
              </div>
            </div>
          </>
        )}

        {/* Private Personal Stats (visible ONLY to user) */}
        {stats && (
          <section className="rafiq-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-[#1A2623] flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-[#0F5E4C]" />
                إحصائياتي الشخصية التفصيلية
              </h2>
              <div className="flex gap-1.5">
                {[7, 30].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDays(d)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                      days === d ? "bg-[#0F5E4C] text-white" : "bg-[#F3EFE6] text-[#495854]"
                    }`}
                  >
                    آخر {d} أيام
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="p-3 rounded-xl bg-[#E7F3EF]/60">
                <div className="text-xl font-extrabold text-[#0F5E4C]">
                  {stats.prayers.on_time_count}
                </div>
                <div className="text-[11px] font-semibold text-[#0F5E4C]">صلاة في الوقت</div>
              </div>
              <div className="p-3 rounded-xl bg-amber-50">
                <div className="text-xl font-extrabold text-amber-700">
                  {stats.prayers.late_count}
                </div>
                <div className="text-[11px] font-semibold text-amber-800">صلاة متأخرة</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-100">
                <div className="text-xl font-extrabold text-slate-700">
                  {stats.prayers.not_recorded_count}
                </div>
                <div className="text-[11px] font-semibold text-slate-700">لم يتم تسجيلها</div>
              </div>
              <div className="p-3 rounded-xl bg-rose-50">
                <div className="text-xl font-extrabold text-rose-700">
                  {stats.prayers.missed_count}
                </div>
                <div className="text-[11px] font-semibold text-rose-800">لم أؤدِّها</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EAE4D8] text-xs text-[#495854]">
              <span className="inline-flex items-center gap-1.5 font-bold text-[#0F5E4C]">
                <Flame className="w-4 h-4 text-[#C89B3C]" />
                سلسلة الأيام المكتملة للصلوات: {stats.prayers.current_full_prayer_streak_days} يوم
              </span>
              <span>إجمالي صفحات القرآن: {stats.quran.total_pages_read} صفحة</span>
              <span>أوراد الأذكار المكتملة: {stats.adhkar.completed_entries_count}</span>
            </div>

            <p className="text-[11px] text-[#5D6C68] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#0F5E4C]" />
              هذه الإحصائيات التفصيلية خاصة بك وحدك ولا تُشارك مع أي مجموعة.
            </p>
          </section>
        )}

        {/* Badges */}
        {pts && (
          <section className="rafiq-card p-5 space-y-3">
            <h2 className="text-base font-extrabold text-[#1A2623]">الشارات التحفيزية</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {pts.available_badges.map((badge) => (
                <div
                  key={badge.code}
                  className={`p-4 rounded-xl border ${
                    badge.is_earned
                      ? "bg-[#E7F3EF]/70 border-[#0F5E4C]"
                      : "bg-[#FAF8F4] border-[#E8E1D3] opacity-75"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-[#1A2623]">{badge.name}</span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white border border-[#E8E1D3] text-[#8A6518]">
                      +{badge.xp_reward} XP
                    </span>
                  </div>
                  <p className="text-xs text-[#5D6C68] mt-1.5">{badge.description}</p>
                  <div className="text-[11px] font-bold mt-2 text-[#0F5E4C]">
                    {badge.is_earned ? "مكتسبة ✓" : "قيد الإنجاز"}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Recent Points Ledger */}
        {pts && pts.recent_transactions.length > 0 && (
          <section className="rafiq-card p-5 space-y-3">
            <h2 className="text-base font-extrabold text-[#1A2623]">أحدث حركات النقاط</h2>
            <div className="space-y-2">
              {pts.recent_transactions.slice(0, 15).map((tx) => (
                <div
                  key={tx.id}
                  className="p-3 rounded-xl bg-[#FAF8F4] border border-[#E8E1D3] flex items-center justify-between text-xs"
                >
                  <div>
                    <div className="font-bold text-[#1A2623]">{tx.description}</div>
                    <div className="text-[#5D6C68]">{tx.activity_date}</div>
                  </div>
                  <span className="font-extrabold text-[#0F5E4C]">+{tx.points} XP</span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
}
