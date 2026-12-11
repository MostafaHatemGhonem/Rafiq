"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MoonStar, UserPlus } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { ApiError } from "@/lib/api";

export default function RegisterPage() {
  const router = useRouter();
  const { user, register } = useAuth();
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [dailyQuranPages, setDailyQuranPages] = useState(2);
  const [showOnLeaderboard, setShowOnLeaderboard] = useState(true);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) router.replace("/");
  }, [user, router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await register({
        full_name: fullName.trim(),
        username: username.trim(),
        email: email.trim(),
        password,
        daily_quran_target_pages: dailyQuranPages,
        show_on_leaderboard: showOnLeaderboard,
      });
      router.replace("/");
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "تعذر إنشاء الحساب. تأكد من صحة البيانات وكلمة المرور (8 أحرف على الأقل)."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-dvh flex items-center justify-center p-4 bg-[#FAF8F4]">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center space-y-1.5">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#0F5E4C] text-[#F5ECD7] flex items-center justify-center shadow-md">
            <MoonStar className="w-7 h-7" />
          </div>
          <h1 className="text-2xl font-extrabold text-[#0F5E4C]">انضم إلى رفيق</h1>
          <p className="text-xs text-[#5D6C68]">ابدأ رحلة الاستمرار على الطاعة مع الصحبة الصالحة</p>
        </div>

        <form onSubmit={handleSubmit} className="rafiq-card p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
              {error}
            </div>
          )}

          <div className="space-y-1">
            <label className="block text-sm font-semibold">الاسم الكامل</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="مثال: مصطفى حاتم"
              className="w-full rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#0F5E4C]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-sm font-semibold">اسم المستخدم</label>
              <input
                type="text"
                required
                dir="ltr"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="mostafa"
                className="w-full rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#0F5E4C]"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-sm font-semibold">الورد اليومي (صفحات)</label>
              <input
                type="number"
                min={1}
                max={604}
                value={dailyQuranPages}
                onChange={(e) => setDailyQuranPages(Number(e.target.value) || 2)}
                className="w-full rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#0F5E4C]"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-sm font-semibold">البريد الإلكتروني</label>
            <input
              type="email"
              required
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#0F5E4C]"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-sm font-semibold">كلمة المرور (8 أحرف على الأقل)</label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#0F5E4C]"
            />
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#FAF8F4] border border-[#E8E1D3] cursor-pointer">
            <input
              type="checkbox"
              checked={showOnLeaderboard}
              onChange={(e) => setShowOnLeaderboard(e.target.checked)}
              className="mt-1 accent-[#0F5E4C]"
            />
            <span className="text-xs text-[#495854] leading-relaxed">
              السماح بظهور مشاركتي في لوحة الترتيب الاختيارية للمجموعات (يمكنك تغيير هذا الإعداد في
              أي وقت).
            </span>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rafiq-btn-primary rounded-xl py-2.5 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <UserPlus className="w-4 h-4" />
            {submitting ? "جاري إنشاء الحساب..." : "إنشاء الحساب"}
          </button>

          <p className="text-center text-sm text-[#5D6C68]">
            لديك حساب بالفعل؟{" "}
            <Link href="/login" className="font-bold text-[#0F5E4C] hover:underline">
              تسجيل الدخول
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}
