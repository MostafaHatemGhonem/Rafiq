"use client";

import { AlertTriangle, RefreshCw, ShieldAlert, Trash2, X } from "lucide-react";
import React, { useState } from "react";
import { useNetworkStatus } from "@/hooks/use-network-status";

interface PendingLogoutModalProps {
  unsyncedCount: number;
  onCancel: () => void;
  onKeepIsolatedAndLogout: () => Promise<void>;
  onDiscardAndLogout: () => Promise<void>;
  onSyncedAndReadyToLogout: () => Promise<void>;
}

export function PendingLogoutModal({
  unsyncedCount,
  onCancel,
  onKeepIsolatedAndLogout,
  onDiscardAndLogout,
  onSyncedAndReadyToLogout,
}: PendingLogoutModalProps) {
  const { isOnline, triggerSync } = useNetworkStatus();
  const [busyAction, setBusyAction] = useState<"sync" | "keep" | "discard" | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  async function handleSyncThenLogout() {
    setBusyAction("sync");
    setSyncError(null);
    try {
      const summary = await triggerSync({ forceRetry: true });
      if (summary.executed && summary.failedCount === 0) {
        await onSyncedAndReadyToLogout();
        return;
      }
      setSyncError("تعذّر إتمام المزامنة مع الخادم حالياً؛ يمكنك الاحتفاظ بالبيانات محلياً أو المحاولة لاحقاً.");
    } catch {
      setSyncError("تعذّر الاتصال بالخادم لإتمام المزامنة قبل الخروج.");
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pending-logout-title"
    >
      <div className="rafiq-card w-full max-w-md p-5 sm:p-6 space-y-4 bg-white shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#F8F0DC] text-[#C89B3C] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2 id="pending-logout-title" className="text-base font-extrabold text-[#1A2623]">
                تغييرات محلية بانتظار المزامنة ({unsyncedCount})
              </h2>
              <p className="text-xs text-[#5D6C68]">حماية بياناتك قبل تسجيل الخروج</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busyAction !== null}
            aria-label="إغلاق"
            className="p-1.5 rounded-lg text-[#5D6C68] hover:bg-[#F3EFE6] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs sm:text-sm text-[#495854] leading-relaxed">
          لديك <strong>{unsyncedCount}</strong> عملية محفوظة على هذا الجهاز لم تُرفع إلى السحابة بعد.
          بياناتك معزولة تماماً برقم حسابك ولن تظهر لأي مستخدم آخر يسجل الدخول على نفس الجهاز.
        </p>

        {syncError && (
          <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
            {syncError}
          </div>
        )}

        <div className="space-y-2 pt-1">
          {isOnline && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleSyncThenLogout}
              className="w-full rafiq-btn-primary py-2.5 px-4 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${busyAction === "sync" ? "animate-spin" : ""}`} />
              <span>
                {busyAction === "sync" ? "جاري المزامنة..." : "مزامنة التغييرات الآن ثم تسجيل الخروج"}
              </span>
            </button>
          )}

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={async () => {
              setBusyAction("keep");
              try {
                await onKeepIsolatedAndLogout();
              } finally {
                setBusyAction(null);
              }
            }}
            className="w-full py-2.5 px-4 rounded-xl text-xs font-bold bg-[#E7F3EF] text-[#0F5E4C] hover:bg-[#D8ECE5] inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>الخروج مع الاحتفاظ بالتغييرات معزولة لحين عودتي</span>
          </button>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={async () => {
              setBusyAction("discard");
              try {
                await onDiscardAndLogout();
              } finally {
                setBusyAction(null);
              }
            }}
            className="w-full py-2.5 px-4 rounded-xl text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Trash2 className="w-4 h-4 shrink-0" />
            <span>حذف التغييرات المحلية غير المتزامنة والخروج</span>
          </button>
        </div>
      </div>
    </div>
  );
}
