"use client";

import {
  type NetworkContextValue,
  useNetworkContext,
} from "@/lib/offline/network/network-provider";

export type NetworkStatus = NetworkContextValue;

/**
 * Public hook exposing live connectivity & Offline Sync Engine status (Plan §2 & §10):
 * - `isOnline`, `isSyncing`, `pendingCount`, `failedCount`, `lastSyncedAt`, `uiState`
 * - `triggerSync({ forceRetry: true })`
 */
export function useNetworkStatus(): NetworkStatus {
  return useNetworkContext();
}
