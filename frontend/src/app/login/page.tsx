"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Lock, LogIn, MoonStar, ShieldCheck } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { ApiError } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const { user, login } = useAuth();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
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
      await login(identifier.trim(), password);
      router.replace("/");
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "تعذر تسجيل الدخول. يرجى التحقق من البيانات والمحاولة مرة أخرى."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-dvh flex items-center justify-center p-4 bg-[#FAF8F4]">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-[#0F5E4C] text-[#F5ECD7] flex items-center justify-center shadow-md">
            <MoonStar className="w-8 h-8" />
          </div>
          <h1 className="text-3xl font-extrabold text-[#0F5E4C]">رفيق</h1>
          <p className="text-sm text-[#5D6C68]">
            «نتعاون على الطاعة، ونذكر بعضنا بالآخرة، ونساعد بعضنا على الاستمرار»
          </p>
        </div>

        <form onSubmit={handleSubmit} className="rafiq-card p-6 space-y-4">
          <h2 className="text-lg font-bold text-[#1A2623]">تسجيل الدخول</h2>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-sm font-semibold text-[#1A2623]">
              البريد الإلكتروني أو اسم المستخدم
            </label>
            <input
              type="text"
              required
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="مثال: ahmed@rafiq.app"
              className="w-full rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#0F5E4C]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-semibold text-[#1A2623]">كلمة المرور</label>
            <div className="relative">
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-[#E8E1D3] bg-[#FAF8F4] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#0F5E4C]"
              />
              <Lock className="w-4 h-4 text-[#5D6C68] absolute left-3.5 top-3" />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rafiq-btn-primary rounded-xl py-2.5 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <LogIn className="w-4 h-4" />
            {submitting ? "جاري الدخول..." : "دخول"}
          </button>

          <p className="text-center text-sm text-[#5D6C68]">
            ليس لديك حساب بعد؟{" "}
            <Link href="/register" className="font-bold text-[#0F5E4C] hover:underline">
              أنشئ حسابًا جديدًا
            </Link>
          </p>
        </form>

        <div className="rafiq-card p-4 bg-[#E7F3EF]/60 border-[#CBE2DA] flex items-start gap-3 text-xs text-[#0F5E4C]">
          <ShieldCheck className="w-5 h-5 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            خصوصيتك مصونة افتراضيًا: لا تُعرض صلواتك غير المسجلة أو أهدافك الشخصية أو مراجعتك
            اليومية لأي عضو في مجموعاتك.
          </p>
        </div>
      </div>
    </div>
  );
}
