"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useAuth } from "@/context/AuthContext";
import type { SyncRunSummary } from "../sync/sync.types";
import {
  type NetworkStatusSnapshot,
  NetworkSyncCoordinator,
} from "./network-status";

export interface NetworkContextValue extends NetworkStatusSnapshot {
  triggerSync: (options?: { forceRetry?: boolean }) => Promise<SyncRunSummary>;
}

const DEFAULT_SNAPSHOT: NetworkStatusSnapshot = {
  isOnline: true,
  isSyncing: false,
  pendingCount: 0,
  failedCount: 0,
  lastSyncedAt: null,
  lastServerRevision: 0,
  lastError: null,
  uiState: "online",
};

const NetworkContext = createContext<NetworkContextValue>({
  ...DEFAULT_SNAPSHOT,
  triggerSync: async () => ({
    executed: false,
    skippedReason: "ssr_unavailable",
    pushedCount: 0,
    appliedCount: 0,
    conflictCount: 0,
    duplicateCount: 0,
    rejectedCount: 0,
    failedCount: 0,
    pulledCount: 0,
    latestServerRevision: 0,
  }),
});

export function NetworkProvider({ children }: { children: React.ReactNode }) {
  const { user, isLoading, refreshUser } = useAuth();
  const [snapshot, setSnapshot] = useState<NetworkStatusSnapshot>(DEFAULT_SNAPSHOT);
  const coordinatorRef = useRef<NetworkSyncCoordinator | null>(null);
  const refreshUserRef = useRef(refreshUser);
  refreshUserRef.current = refreshUser;

  useEffect(() => {
    const coordinator = new NetworkSyncCoordinator({
      onOnlineVerified: () => refreshUserRef.current(),
    });
    coordinatorRef.current = coordinator;

    const unsubscribe = coordinator.subscribe((next) => {
      setSnapshot(next);
    });
    coordinator.start();

    return () => {
      unsubscribe();
      coordinator.stop();
      coordinatorRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (isLoading) return;
    const coordinator = coordinatorRef.current;
    if (!coordinator) return;

    void coordinator.updateSession({
      userId: user?.id ?? null,
      isAuthenticated: Boolean(user?.id),
    });
  }, [user?.id, isLoading]);

  const triggerSync = useCallback(
    async (options?: { forceRetry?: boolean }): Promise<SyncRunSummary> => {
      if (!coordinatorRef.current) {
        return {
          executed: false,
          skippedReason: "ssr_unavailable",
          pushedCount: 0,
          appliedCount: 0,
          conflictCount: 0,
          duplicateCount: 0,
          rejectedCount: 0,
          failedCount: 0,
          pulledCount: 0,
          latestServerRevision: 0,
        };
      }
      return coordinatorRef.current.triggerSync(options);
    },
    []
  );

  const value = useMemo<NetworkContextValue>(
    () => ({
      ...snapshot,
      triggerSync,
    }),
    [snapshot, triggerSync]
  );

  return <NetworkContext.Provider value={value}>{children}</NetworkContext.Provider>;
}

export function useNetworkContext(): NetworkContextValue {
  return useContext(NetworkContext);
}
