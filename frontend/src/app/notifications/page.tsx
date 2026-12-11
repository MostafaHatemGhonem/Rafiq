"use client";

import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/context/AuthContext";
import { rafiqApi } from "@/lib/api";

export default function NotificationsPage() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const notifQuery = useQuery({
    queryKey: ["notifications"],
    queryFn: () => rafiqApi.listNotifications(false),
    enabled: Boolean(user),
  });

  const prefsQuery = useQuery({
    queryKey: ["notification-preferences"],
    queryFn: rafiqApi.getNotificationPreferences,
    enabled: Boolean(user),
  });

  const markReadMutation = useMutation({
    mutationFn: rafiqApi.markNotificationRead,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const markAllMutation = useMutation({
    mutationFn: rafiqApi.markAllNotificationsRead,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const prefsMutation = useMutation({
    mutationFn: rafiqApi.updateNotificationPreferences,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notification-preferences"] });
    },
  });

  const prefs = prefsQuery.data;

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-extrabold text-[#1A2623] flex items-center gap-2">
            <Bell className="w-6 h-6 text-[#0F5E4C]" />
            الإشعارات والتنبيهات
          </h1>
          {(notifQuery.data?.unread_count ?? 0) > 0 && (
            <button
              type="button"
              onClick={() => markAllMutation.mutate()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#E7F3EF] text-[#0F5E4C] cursor-pointer"
            >
              <CheckCheck className="w-4 h-4" />
              تعليم الكل كمقروء
            </button>
          )}
        </div>

        {/* Notifications List */}
        <section className="rafiq-card p-5 space-y-3">
          {notifQuery.data && notifQuery.data.results.length > 0 ? (
            notifQuery.data.results.map((item) => (
              <div
                key={item.id}
                onClick={() => {
                  if (!item.is_read) markReadMutation.mutate(item.id);
                }}
                className={`p-3.5 rounded-xl border transition-colors cursor-pointer ${
                  item.is_read
                    ? "bg-[#FAF8F4] border-[#E8E1D3]"
                    : "bg-[#E7F3EF]/70 border-[#0F5E4C]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm text-[#1A2623]">{item.title}</span>
                  <span className="text-[11px] text-[#5D6C68]">
                    {item.notification_type_display}
                  </span>
                </div>
                <p className="text-xs text-[#495854] mt-1">{item.body}</p>
              </div>
            ))
          ) : (
            <p className="text-sm text-[#5D6C68] text-center py-4">لا توجد إشعارات حاليًا.</p>
          )}
        </section>

        {/* Customizable Notification Preferences */}
        {prefs && (
          <section className="rafiq-card p-5 space-y-3.5">
            <h2 className="text-base font-extrabold text-[#1A2623]">تخصيص تفضيلات الإشعارات</h2>
            <div className="space-y-2.5 text-sm">
              {(
                [
                  ["enable_all", "تفعيل جميع الإشعارات"],
                  ["daily_review_reminder", "تنبيه المراجعة اليومية في نهاية اليوم"],
                  ["grace_period_warning", "تنبيه صباحي قبل انتهاء مهلة الـ 12 ساعة"],
                  ["goal_reminders", "تذكيرات الأهداف والورد والأذكار"],
                  ["group_updates", "تحديثات المجموعات والأهداف المشتركة الجديدة"],
                  ["motivational_reminders", "التذكيرات الإيمانية والشارات"],
                ] as const
              ).map(([field, label]) => (
                <label
                  key={field}
                  className="flex items-center justify-between p-3 rounded-xl bg-[#FAF8F4] border border-[#E8E1D3] cursor-pointer"
                >
                  <span className="text-xs sm:text-sm font-semibold text-[#1A2623]">{label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs[field])}
                    onChange={(e) => prefsMutation.mutate({ [field]: e.target.checked })}
                    className="w-4 h-4 accent-[#0F5E4C]"
                  />
                </label>
              ))}
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
}
