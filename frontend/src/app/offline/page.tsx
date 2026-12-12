"use client";

import { CheckCircle2, Home, RefreshCw, ShieldCheck, WifiOff } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

export default function OfflineFallbackPage() {
  const [isOnlineHint, setIsOnlineHint] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setIsOnlineHint(window.navigator.onLine);

    const handleOnline = () => setIsOnlineHint(true);
    const handleOffline = () => setIsOnlineHint(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const handleRetry = () => {
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  return (
    <main className="min-h-dvh flex items-center justify-center px-4 py-10">
      <section className="rafiq-card w-full max-w-lg p-6 sm:p-8 text-center space-y-6">
        <div
          className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl"
          style={{
            backgroundColor: isOnlineHint ? "var(--primary-soft)" : "var(--gold-soft)",
            color: isOnlineHint ? "var(--primary)" : "var(--gold)",
          }}
        >
          {isOnlineHint ? (
            <CheckCircle2 className="h-8 w-8" />
          ) : (
            <WifiOff className="h-8 w-8" />
          )}
        </div>

        <div className="space-y-2">
          <h1 className="text-2xl font-bold" style={{ color: "var(--ink)" }}>
            {isOnlineHint ? "عاد الاتصال بالإنترنت" : "أنت تعمل الآن بدون اتصال"}
          </h1>
          <p className="text-sm sm:text-base leading-relaxed" style={{ color: "var(--ink-muted)" }}>
            {isOnlineHint
              ? "يبدو أن الشبكة عادت للعمل. يمكنك إعادة المحاولة لفتح الصفحة المطلوبة أو العودة للرئيسية."
              : "تعذّر تحميل هذه الصفحة لأنها غير محفوظة مسبقاً على جهازك، لكن بياناتك المحلية وتقدّمك في العبادات محفوظان بأمان."}
          </p>
        </div>

        <div
          className="rounded-xl p-4 text-right text-sm space-y-2"
          style={{
            backgroundColor: "var(--bg-subtle)",
            border: "1px solid var(--border-sand)",
          }}
        >
          <div className="flex items-center gap-2 font-semibold" style={{ color: "var(--primary)" }}>
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>طُمأنينة العمل دون إنترنت في رفيق</span>
          </div>
          <p className="leading-relaxed text-xs sm:text-sm" style={{ color: "var(--ink-muted)" }}>
            جميع التغييرات والإنجازات التي تسجّلها محلياً تُحفظ على جهازك وتُزامَن تلقائياً في الخلفية
            فور استعادة الاتصال دون فقدان أي سجل.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-1">
          <button
            type="button"
            onClick={handleRetry}
            className="rafiq-btn-primary inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" />
            <span>إعادة المحاولة</span>
          </button>

          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold transition-colors"
            style={{
              backgroundColor: "var(--bg-subtle)",
              color: "var(--ink)",
              border: "1px solid var(--border-sand)",
            }}
          >
            <Home className="h-4 w-4" />
            <span>العودة للصفحة الرئيسية</span>
          </Link>
        </div>
      </section>
    </main>
  );
}
