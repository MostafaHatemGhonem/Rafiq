"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  Award,
  Bell,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Download,
  LogOut,
  MoonStar,
  Settings,
  Sparkles,
  Sun,
  Target,
  Users,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { usePwa } from "@/components/PwaRegistrar";
import { PendingLogoutModal } from "@/components/offline/PendingLogoutModal";
import { SyncStatusBadge } from "@/components/offline/SyncStatusBadge";
import { rafiqApi } from "@/lib/api";

const NAV_ITEMS = [
  { href: "/", label: "يومي", icon: CheckCircle2 },
  { href: "/daily-review", label: "المراجعة", icon: ClipboardCheck },
  { href: "/prayer-times", label: "المواقيت", icon: Sun },
  { href: "/quran", label: "القرآن", icon: BookOpen },
  { href: "/groups", label: "المجموعات", icon: Users },
  { href: "/goals", label: "الأهداف", icon: Target },
  { href: "/points", label: "الإنجازات", icon: Award },
  { href: "/reminders", label: "التذكيرات", icon: BookMarked },
  { href: "/notifications", label: "الإشعارات", icon: Bell },
  { href: "/settings", label: "حسابي", icon: Settings },
];

const MOBILE_NAV = [
  { href: "/", label: "يومي", icon: CheckCircle2 },
  { href: "/prayer-times", label: "المواقيت", icon: Sun },
  { href: "/quran", label: "القرآن", icon: BookOpen },
  { href: "/daily-review", label: "المراجعة", icon: ClipboardCheck },
  { href: "/groups", label: "المجموعات", icon: Users },
  { href: "/points", label: "الإنجازات", icon: Award },
  { href: "/settings", label: "حسابي", icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    user,
    isLoading,
    isServerWaking,
    activeGroupId,
    setActiveGroupId,
    inspectBeforeLogout,
    logout,
  } = useAuth();
  const { canInstall, promptInstall } = usePwa();
  const [pendingLogoutCount, setPendingLogoutCount] = React.useState<number | null>(null);

  const handleSafeLogoutClick = async () => {
    const inspection = await inspectBeforeLogout();
    if (inspection?.hasUnsyncedChanges) {
      setPendingLogoutCount(inspection.totalUnsyncedCount);
      return;
    }
    await logout();
    router.replace("/login");
  };

  const { data: groups = [] } = useQuery({
    queryKey: ["groups"],
    queryFn: rafiqApi.listGroups,
    enabled: Boolean(user),
  });

  const { data: notifData } = useQuery({
    queryKey: ["notifications", "badge"],
    queryFn: () => rafiqApi.listNotifications(true),
    enabled: Boolean(user),
    refetchInterval: 60_000,
  });

  useEffect(() => {
    if (!isLoading && !user) {
      router.replace("/login");
    }
  }, [isLoading, user, router]);

  useEffect(() => {
    if (groups.length > 0 && !activeGroupId) {
      setActiveGroupId(groups[0].id);
    } else if (
      activeGroupId &&
      groups.length > 0 &&
      !groups.some((g) => g.id === activeGroupId)
    ) {
      setActiveGroupId(groups[0].id);
    }
  }, [groups, activeGroupId, setActiveGroupId]);

  if (isLoading || !user) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center p-6 text-center bg-[#FAF8F4]">
        <div className="w-16 h-16 rounded-2xl bg-[#0F5E4C] text-[#F5ECD7] flex items-center justify-center mb-4 shadow-md">
          <MoonStar className="w-8 h-8" />
        </div>
        <h1 className="text-xl font-bold text-[#0F5E4C] mb-2">رفيق</h1>
        <p className="text-sm text-[#5D6C68] max-w-sm">
          {isServerWaking
            ? "جاري إيقاظ الخادم وتجهيز بياناتك، قد يستغرق ذلك بضع ثوانٍ..."
            : "جاري تحميل مساحتك الإيمانية..."}
        </p>
      </div>
    );
  }

  const unreadCount = notifData?.unread_count ?? 0;

  return (
    <div className="min-h-dvh w-full max-w-full overflow-x-clip flex flex-col md:flex-row bg-[#FAF8F4]">
      {/* Desktop Sidebar (RTL Right Side) */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 md:right-0 bg-white border-l border-[#E8E1D3] z-30">
        <div className="p-5 border-b border-[#E8E1D3] flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#0F5E4C] text-[#F5ECD7] flex items-center justify-center shrink-0">
            <MoonStar className="w-5 h-5" />
          </div>
          <div>
            <div className="font-extrabold text-lg leading-tight text-[#0F5E4C]">رفيق</div>
            <div className="text-xs text-[#5D6C68]">الصحبة الصالحة والمتابعة</div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                  active
                    ? "bg-[#E7F3EF] text-[#0F5E4C]"
                    : "text-[#495854] hover:bg-[#F5F2EB]"
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4" />
                  {item.label}
                </span>
                {item.href === "/notifications" && unreadCount > 0 && (
                  <span className="px-2 py-0.5 text-xs rounded-full bg-[#C89B3C] text-white">
                    {unreadCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#E8E1D3] space-y-2">
          {canInstall && (
            <button
              onClick={promptInstall}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-bold bg-[#F8F0DC] text-[#8A6518] hover:bg-[#F1E4C3] transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
              تثبيت رفيق كتطبيق
            </button>
          )}
          <div className="px-2 py-1 space-y-1.5">
            <div className="text-sm font-bold text-[#1A2623] truncate">{user.full_name}</div>
            <div className="text-xs text-[#5D6C68] truncate">@{user.username}</div>
            <div className="pt-1">
              <SyncStatusBadge />
            </div>
          </div>
          <button
            onClick={handleSafeLogoutClick}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            تسجيل الخروج
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 w-full flex flex-col md:pr-64 min-h-dvh">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 w-full bg-[#FAF8F4]/95 backdrop-blur border-b border-[#E8E1D3] px-3 sm:px-5 py-2.5 sm:py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 shrink-0 md:hidden">
            <div className="w-8 h-8 rounded-lg bg-[#0F5E4C] text-[#F5ECD7] flex items-center justify-center shrink-0">
              <MoonStar className="w-4 h-4" />
            </div>
            <span className="font-extrabold text-sm sm:text-base text-[#0F5E4C]">رفيق</span>
          </div>

          {/* Active Group Selector (determines Group Timezone context) */}
          <div className="flex items-center gap-2 flex-1 min-w-0 md:flex-initial">
            {groups.length > 0 ? (
              <select
                aria-label="المجموعة النشطة"
                value={activeGroupId ?? ""}
                onChange={(e) => setActiveGroupId(e.target.value || null)}
                className="w-full max-w-[175px] sm:max-w-[260px] min-w-0 text-xs sm:text-sm font-semibold bg-white border border-[#E8E1D3] rounded-xl px-2.5 sm:px-3 py-1.5 text-[#1A2623] focus:outline-none focus:border-[#0F5E4C] truncate"
              >
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.timezone})
                  </option>
                ))}
              </select>
            ) : (
              <Link
                href="/groups"
                className="text-[11px] sm:text-xs font-semibold px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#E7F3EF] text-[#0F5E4C] inline-flex items-center gap-1.5 truncate max-w-full"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">أنشئ أو انضم لمجموعة</span>
              </Link>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <SyncStatusBadge compact />
            {canInstall && (
              <button
                onClick={promptInstall}
                className="md:hidden flex items-center gap-1 px-2 py-1.5 rounded-xl text-[11px] font-bold bg-[#F8F0DC] text-[#8A6518] shrink-0"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>تثبيت</span>
              </button>
            )}
            <Link
              href="/notifications"
              className="relative p-2 rounded-xl bg-white border border-[#E8E1D3] text-[#1A2623] hover:border-[#0F5E4C] shrink-0"
              aria-label="الإشعارات"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -left-1 min-w-[18px] h-[18px] px-1 text-[10px] font-bold rounded-full bg-[#C89B3C] text-white flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </Link>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 w-full min-w-0 max-w-5xl mx-auto px-3 sm:px-5 py-4 sm:py-6 pb-24 md:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 w-full z-30 bg-white/95 backdrop-blur border-t border-[#E8E1D3] pb-safe">
        <div className="grid grid-cols-7 px-1 pt-1.5">
          {MOBILE_NAV.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center justify-center gap-0.5 py-1 min-w-0 rounded-lg text-[10px] sm:text-[11px] font-semibold ${
                  active ? "text-[#0F5E4C]" : "text-[#5D6C68]"
                }`}
              >
                <Icon className={`w-5 h-5 shrink-0 ${active ? "stroke-[2.4]" : ""}`} />
                <span className="truncate max-w-full px-0.5">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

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
  );
}
