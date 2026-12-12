"use client";

import { AlertTriangle, CheckCircle2, RefreshCw, WifiOff } from "lucide-react";
import React from "react";
import { useNetworkStatus } from "@/hooks/use-network-status";

export function SyncStatusBadge({ compact = false }: { compact?: boolean }) {
  const { uiState, pendingCount, failedCount, triggerSync } = useNetworkStatus();
  const totalQueued = pendingCount + failedCount;

  if (uiState === "offline") {
    return (
      <div
        role="status"
        aria-live="polite"
        title="التغييرات تُحفظ محلياً وستُزامَن تلقائياً فور عودة الإنترنت"
        className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-bold bg-[#F8F0DC] text-[#8A6518] border border-[#E8D7B0] shrink-0"
      >
        <WifiOff className="w-3.5 h-3.5 shrink-0" />
        <span className={compact ? "hidden sm:inline" : ""}>بدون إنترنت • محفوظ محلياً</span>
        {totalQueued > 0 && (
          <span className="px-1.5 py-0.2 rounded-full bg-[#C89B3C] text-white text-[10px]">
            {totalQueued}
          </span>
        )}
      </div>
    );
  }

  if (uiState === "syncing") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-bold bg-[#E7F3EF] text-[#0F5E4C] border border-[#CBE2DA] shrink-0"
      >
        <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" />
        <span className={compact ? "hidden sm:inline" : ""}>جاري المزامنة...</span>
      </div>
    );
  }

  if (uiState === "sync_failed") {
    return (
      <button
        type="button"
        onClick={() => void triggerSync({ forceRetry: true })}
        title="اضغط لإعادة محاولة المزامنة الآن"
        className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-bold bg-rose-50 text-rose-800 border border-rose-200 hover:bg-rose-100 transition-colors cursor-pointer shrink-0"
      >
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        <span className={compact ? "hidden sm:inline" : ""}>تعذّرت المزامنة • أعد المحاولة</span>
        {totalQueued > 0 && (
          <span className="px-1.5 py-0.2 rounded-full bg-rose-700 text-white text-[10px]">
            {totalQueued}
          </span>
        )}
      </button>
    );
  }

  // Online & healthy
  return (
    <div
      role="status"
      title="متصل بالخادم وجميع البيانات المحلية متزامنة"
      className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold bg-white text-[#0F5E4C] border border-[#E8E1D3] shrink-0"
    >
      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#0F5E4C]" />
      <span className={compact ? "hidden lg:inline" : ""}>
        {pendingCount > 0 ? `بانتظار المزامنة (${pendingCount})` : "متصل ومتزامن"}
      </span>
    </div>
  );
}
