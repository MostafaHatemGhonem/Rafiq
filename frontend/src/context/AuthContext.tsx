"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  clearStoredTokens,
  getStoredTokens,
  rafiqApi,
  setStoredTokens,
} from "@/lib/api";
import type { UserMe } from "@/types/api";

interface AuthContextValue {
  user: UserMe | null;
  isLoading: boolean;
  isServerWaking: boolean;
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
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const ACTIVE_GROUP_KEY = "rafiq_active_group_id";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<UserMe | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isServerWaking, setIsServerWaking] = useState(false);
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
    const { access } = getStoredTokens();
    if (!access) {
      setUser(null);
      return;
    }
    try {
      const me = await rafiqApi.getMe();
      setUser(me);
    } catch {
      clearStoredTokens();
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
        const { access } = getStoredTokens();
        if (access) {
          const me = await rafiqApi.getMe();
          if (!cancelled) setUser(me);
        } else {
          // Gently ping health endpoint to wake up Render Free early while user views login
          rafiqApi.health().catch(() => undefined);
        }
      } catch {
        clearStoredTokens();
        if (!cancelled) setUser(null);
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
      setUser(res.user);
      queryClient.clear();
    },
    [queryClient]
  );

  const logout = useCallback(async () => {
    const { refresh } = getStoredTokens();
    if (refresh) {
      try {
        await rafiqApi.logout(refresh);
      } catch {
        // Ignore logout network failures and clear local session anyway
      }
    }
    clearStoredTokens();
    setUser(null);
    setActiveGroupId(null);
    queryClient.clear();
  }, [queryClient, setActiveGroupId]);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isServerWaking,
        activeGroupId,
        setActiveGroupId,
        login,
        register,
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
