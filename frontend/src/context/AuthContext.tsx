"use client";

import { useQueryClient } from "@tanstack/react-query";
import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  ApiError,
  clearStoredTokens,
  getStoredTokens,
  rafiqApi,
  setStoredTokens,
} from "@/lib/api";
import {
  inspectUserUnsyncedOperations,
  isIndexedDbAvailable,
  purgeUserScopedLocalData,
  type UserLogoutInspection,
} from "@/lib/offline";
import type { UserMe } from "@/types/api";

export interface LogoutExecutionOptions {
  /** If `true`, deletes this user's local IndexedDB records upon logout (preserving static Azkar/Quran). */
  purgeLocalData?: boolean;
  /** Required when `purgeLocalData` is `true` and unsynced operations exist. */
  discardUnsyncedQueue?: boolean;
}

interface AuthContextValue {
  user: UserMe | null;
  isLoading: boolean;
  isServerWaking: boolean;
  isOfflineSession: boolean;
  activeGroupId: string | null;
  setActiveGroupId: (groupId: string | null) => void;
  login: (identifier: string, password: string) => Promise<void>;
  register: (payload: {
    email: string;
    username: string;
    full_name: string;
    password: string;
    show_on_leaderboard?: boolean;
    daily_quran_target_pages?: number;
  }) => Promise<void>;
  inspectBeforeLogout: () => Promise<UserLogoutInspection | null>;
  logout: (options?: LogoutExecutionOptions) => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const ACTIVE_GROUP_KEY = "rafiq_active_group_id";
const CACHED_SESSION_USER_KEY = "rafiq_cached_session_user";

function readCachedSessionUser(): UserMe | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(CACHED_SESSION_USER_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as UserMe;
    if (parsed && typeof parsed.id === "string" && parsed.id.trim()) {
      return parsed;
    }
  } catch {
    // Ignore malformed cache
  }
  return null;
}

function writeCachedSessionUser(me: UserMe | null): void {
  if (typeof window === "undefined") return;
  if (!me) {
    window.localStorage.removeItem(CACHED_SESSION_USER_KEY);
    return;
  }
  window.localStorage.setItem(CACHED_SESSION_USER_KEY, JSON.stringify(me));
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<UserMe | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isServerWaking, setIsServerWaking] = useState(false);
  const [isOfflineSession, setIsOfflineSession] = useState(false);
  const [activeGroupId, setActiveGroupIdState] = useState<string | null>(null);

  const setActiveGroupId = useCallback((groupId: string | null) => {
    setActiveGroupIdState(groupId);
    if (typeof window !== "undefined") {
      if (groupId) {
        window.localStorage.setItem(ACTIVE_GROUP_KEY, groupId);
      } else {
        window.localStorage.removeItem(ACTIVE_GROUP_KEY);
      }
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const { access, refresh } = getStoredTokens();
    if (!access && !refresh) {
      writeCachedSessionUser(null);
      setIsOfflineSession(false);
      setUser(null);
      return;
    }

    try {
      const me = await rafiqApi.getMe();
      writeCachedSessionUser(me);
      setIsOfflineSession(false);
      setUser(me);
    } catch (err) {
      // Plan §8: Only revoke local session when the server explicitly rejects auth (401/403).
      // On network unreachability (`status === 0`), allow previously signed-in users to work Offline!
      if (err instanceof ApiError && err.status === 0) {
        const cachedUser = readCachedSessionUser();
        if (cachedUser) {
          setIsOfflineSession(true);
          setUser(cachedUser);
          return;
        }
      }
      clearStoredTokens();
      writeCachedSessionUser(null);
      setIsOfflineSession(false);
      setUser(null);
    }
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedGroup = window.localStorage.getItem(ACTIVE_GROUP_KEY);
      if (savedGroup) setActiveGroupIdState(savedGroup);
    }

    let cancelled = false;
    const wakeTimer = setTimeout(() => {
      if (!cancelled) setIsServerWaking(true);
    }, 2200);

    (async () => {
      try {
        const { access, refresh } = getStoredTokens();
        if (access || refresh) {
          const me = await rafiqApi.getMe();
          if (!cancelled) {
            writeCachedSessionUser(me);
            setIsOfflineSession(false);
            setUser(me);
          }
        } else {
          writeCachedSessionUser(null);
          rafiqApi.health().catch(() => undefined);
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 0) {
          const cachedUser = readCachedSessionUser();
          if (cachedUser && !cancelled) {
            setIsOfflineSession(true);
            setUser(cachedUser);
          }
        } else {
          clearStoredTokens();
          writeCachedSessionUser(null);
          if (!cancelled) {
            setIsOfflineSession(false);
            setUser(null);
          }
        }
      } finally {
        clearTimeout(wakeTimer);
        if (!cancelled) {
          setIsServerWaking(false);
          setIsLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      clearTimeout(wakeTimer);
    };
  }, []);

  const login = useCallback(
    async (identifier: string, password: string) => {
      const res = await rafiqApi.login({ identifier, password });
      setStoredTokens(res.tokens.access, res.tokens.refresh);
      writeCachedSessionUser(res.user);
      setIsOfflineSession(false);
      setUser(res.user);
      queryClient.clear();
    },
    [queryClient]
  );

  const register = useCallback(
    async (payload: {
      email: string;
      username: string;
      full_name: string;
      password: string;
      show_on_leaderboard?: boolean;
      daily_quran_target_pages?: number;
    }) => {
      const res = await rafiqApi.register(payload);
      setStoredTokens(res.tokens.access, res.tokens.refresh);
      writeCachedSessionUser(res.user);
      setIsOfflineSession(false);
      setUser(res.user);
      queryClient.clear();
    },
    [queryClient]
  );

  const inspectBeforeLogout = useCallback(async (): Promise<UserLogoutInspection | null> => {
    if (!user?.id || !isIndexedDbAvailable()) return null;
    try {
      return await inspectUserUnsyncedOperations(user.id);
    } catch {
      return null;
    }
  }, [user?.id]);

  const logout = useCallback(
    async (options: LogoutExecutionOptions = {}) => {
      const currentUserId = user?.id;

      if (options.purgeLocalData && currentUserId && isIndexedDbAvailable()) {
        await purgeUserScopedLocalData(currentUserId, {
          discardUnsyncedQueue: options.discardUnsyncedQueue ?? false,
        });
      }

      const { refresh } = getStoredTokens();
      if (refresh) {
        try {
          await rafiqApi.logout(refresh);
        } catch {
          // Ignore logout network failures and clear local session anyway
        }
      }
      clearStoredTokens();
      writeCachedSessionUser(null);
      setIsOfflineSession(false);
      setUser(null);
      setActiveGroupId(null);
      queryClient.clear();
    },
    [queryClient, setActiveGroupId, user?.id]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isServerWaking,
        isOfflineSession,
        activeGroupId,
        setActiveGroupId,
        login,
        register,
        inspectBeforeLogout,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
