"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, LogOut, Save, Settings, ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { OfflinePilotAndStorageCard } from "@/components/offline/OfflinePilotAndStorageCard";
import { PendingLogoutModal } from "@/components/offline/PendingLogoutModal";
import { useAuth } from "@/context/AuthContext";
import { usePwa } from "@/components/PwaRegistrar";
import { ApiError, rafiqApi } from "@/lib/api";

export default function SettingsPage() {
  const router = useRouter();
  const { user, refreshUser, inspectBeforeLogout, logout } = useAuth();
  const { canInstall, isStandalone, promptInstall } = usePwa();

  const [fullName, setFullName] = useState("");
  const [bio, setBio] = useState("");
  const [dailyQuranPages, setDailyQuranPages] = useState(2);
  const [showOnLeaderboard, setShowOnLeaderboard] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [pendingLogoutCount, setPendingLogoutCount] = useState<number | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  useEffect(() => {
    if (user) {
      setFullName(user.full_name);
      setBio(user.profile.bio || "");
      setDailyQuranPages(user.profile.daily_quran_target_pages || 2);
      setShowOnLeaderboard(user.profile.show_on_leaderboard);
    }
  }, [user]);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      await rafiqApi.updateMe({
        full_name: fullName.trim(),
        profile: {
          bio: bio.trim(),
          daily_quran_target_pages: dailyQuranPages,
          show_on_leaderboard: showOnLeaderboard,
        },
      });
      await refreshUser();
      setNotice({ type: "ok", text: "تم حفظ إعدادات ملفك الشخصي وخصوصيتك بنجاح." });
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof ApiError ? err.message : "تعذر حفظ الإعدادات.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    try {
      const res = await rafiqApi.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setNotice({ type: "ok", text: res.detail });
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof ApiError ? err.message : "تعذر تحديث كلمة المرور.",
      });
    }
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <h1 className="text-2xl font-extrabold text-[#1A2623] flex items-center gap-2">
          <Settings className="w-6 h-6 text-[#0F5E4C]" />
          إعدادات الحساب والخصوصية
        </h1>

        {notice && (
          <div
            className={`p-3 rounded-xl text-xs font-semibold ${
              notice.type === "ok"
                ? "bg-[#E7F3EF] text-[#0F5E4C]"
                : "bg-rose-50 text-rose-800"
            }`}
          >
            {notice.text}
          </div>
        )}

        {/* PWA Installation Card */}
        <section className="rafiq-card p-5 flex flex-wrap items-center justify-between gap-3 bg-[#E7F3EF]/50 border-[#CBE2DA]">
          <div className="space-y-1">
            <h2 className="text-sm font-extrabold text-[#0F5E4C]">
              تثبيت رفيق كتطبيق على جهازك (PWA)
            </h2>
            <p className="text-xs text-[#495854]">
              {isStandalone
                ? "أنت تستخدم رفيق الآن كتطبيق مثبّت بنجاح ✓"
                : "ثبّت الموقع على الشاشة الرئيسية لهاتفك ليفتح مباشرة بدون شريط المتصفح."}
            </p>
          </div>
          {canInstall && (
            <button
              type="button"
              onClick={promptInstall}
              className="rafiq-btn-primary px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              تثبيت الآن
            </button>
          )}
        </section>

        {/* Offline Data Layer Pilot & Device Storage Controls */}
        <OfflinePilotAndStorageCard />

        {/* Profile & Privacy Form */}
        <form onSubmit={handleSaveProfile} className="rafiq-card p-5 space-y-4">
          <h2 className="text-base font-extrabold text-[#1A2623]">الملف الشخصي والخصوصية</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1">
              <label className="text-xs font-bold">الاسم الكامل</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] px-3 py-2 text-sm"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold">الورد القرآني الافتراضي (صفحات/يوم)</label>
              <input
                type="number"
                min={1}
                max={604}
                value={dailyQuranPages}
                onChange={(e) => setDailyQuranPages(Number(e.target.value) || 2)}
                className="w-full rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold">نبذة قصيرة</label>
            <input
              type="text"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="نسأل الله الإخلاص والثبات..."
              className="w-full rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] px-3 py-2 text-sm"
            />
          </div>

          <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#FAF8F4] border border-[#E8E1D3] cursor-pointer">
            <input
              type="checkbox"
              checked={showOnLeaderboard}
              onChange={(e) => setShowOnLeaderboard(e.target.checked)}
              className="mt-1 accent-[#0F5E4C]"
            />
            <span className="text-xs text-[#495854] leading-relaxed">
              <strong className="text-[#1A2623] block mb-0.5">
                إظهار مشاركتي في لوحات الترتيب الاختيارية
              </strong>
              عند إلغاء التفعيل، يُخفى اسمك تلقائيًا من لوحة الترتيب في جميع المجموعات مع استمرار
              استفادتك الكاملة من المتابعة الشخصية.
            </span>
          </label>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
            <span className="text-[11px] text-[#5D6C68] inline-flex items-center gap-1 min-w-0 break-all">
              <ShieldCheck className="w-4 h-4 text-[#0F5E4C] shrink-0" />
              {user?.email}
            </span>
            <button
              type="submit"
              disabled={saving}
              className="w-full sm:w-auto rafiq-btn-primary px-5 py-2.5 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? "جاري الحفظ..." : "حفظ التعديلات"}
            </button>
          </div>
        </form>

        {/* Change Password */}
        <form onSubmit={handleChangePassword} className="rafiq-card p-5 space-y-3.5">
          <h2 className="text-base font-extrabold text-[#1A2623]">تغيير كلمة المرور</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="كلمة المرور الحالية"
              className="rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] px-3 py-2 text-sm"
            />
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="كلمة المرور الجديدة (8 أحرف على الأقل)"
              className="rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2 rounded-xl text-xs font-bold bg-[#F3EFE6] text-[#1A2623] hover:bg-[#E8E1D3] cursor-pointer"
          >
            تحديث كلمة المرور
          </button>
        </form>

        {/* Logout (Mobile convenience) */}
        <button
          type="button"
          onClick={async () => {
            const inspection = await inspectBeforeLogout();
            if (inspection?.hasUnsyncedChanges) {
              setPendingLogoutCount(inspection.totalUnsyncedCount);
              return;
            }
            await logout();
            router.replace("/login");
          }}
          className="md:hidden w-full py-3 rounded-xl text-sm font-bold text-rose-700 bg-rose-50 border border-rose-200 flex items-center justify-center gap-2 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          تسجيل الخروج
        </button>

        {pendingLogoutCount !== null && (
          <PendingLogoutModal
            unsyncedCount={pendingLogoutCount}
            onCancel={() => setPendingLogoutCount(null)}
            onSyncedAndReadyToLogout={async () => {
              setPendingLogoutCount(null);
              await logout();
              router.replace("/login");
            }}
            onKeepIsolatedAndLogout={async () => {
              setPendingLogoutCount(null);
              await logout({ purgeLocalData: false });
              router.replace("/login");
            }}
            onDiscardAndLogout={async () => {
              setPendingLogoutCount(null);
              await logout({ purgeLocalData: true, discardUnsyncedQueue: true });
              router.replace("/login");
            }}
          />
        )}
      </div>
    </AppShell>
  );
}
