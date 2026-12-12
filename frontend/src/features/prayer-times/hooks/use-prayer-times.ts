"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { useNetworkStatus } from "@/hooks/use-network-status";
import { PrayerTimesRepository } from "../repositories/prayer-times.repository";
import {
  fetchAndCachePrayerTimes,
  isPrayerTimesCacheStale,
  normalizePrayerTimesRequest,
} from "../services/prayer-times.service";
import type { PrayerTimesCacheKey } from "../repositories/prayer-times.repository";
import type {
  PrayerTimesRecord,
  PrayerTimesRequest,
} from "../types/prayer-times.types";

export type PrayerTimesQueryKey = readonly [
  "prayer-times",
  string,
  number,
  number,
  number,
  number,
];

export interface UsePrayerTimesResult {
  data: PrayerTimesRecord | undefined;
  isLoading: boolean;
  isFetching: boolean;
  error: Error | null;
  refreshError: Error | null;
  isUnavailableOffline: boolean;
  refetch: () => Promise<unknown>;
}

function createQueryKey(key: PrayerTimesCacheKey): PrayerTimesQueryKey {
  return [
    "prayer-times",
    key.date,
    key.latitude,
    key.longitude,
    key.method,
    key.school,
  ];
}

export function usePrayerTimes(
  request: PrayerTimesRequest | null
): UsePrayerTimesResult {
  const { isOnline } = useNetworkStatus();
  const queryClient = useQueryClient();
  const normalizedRequest = useMemo(
    () => (request ? normalizePrayerTimesRequest(request) : null),
    [
      request?.date,
      request?.latitude,
      request?.longitude,
      request?.method,
      request?.school,
    ]
  );
  const queryKey = useMemo(
    () =>
      normalizedRequest
        ? createQueryKey(normalizedRequest)
        : (["prayer-times", "", 0, 0, 0, 0] as const),
    [normalizedRequest]
  );
  const localQuery = useQuery({
    queryKey,
    enabled: normalizedRequest !== null,
    queryFn: async () => {
      if (!normalizedRequest) {
        throw new Error("Prayer-times request parameters are required.");
      }
      return (
        (await new PrayerTimesRepository().getForRequest(normalizedRequest)) ??
        null
      );
    },
    staleTime: 0,
    refetchOnWindowFocus: false,
  });

  const refreshQuery = useQuery({
    queryKey: [...queryKey, "refresh"],
    enabled:
      normalizedRequest !== null &&
      isOnline &&
      localQuery.isSuccess &&
      isPrayerTimesCacheStale(localQuery.data),
    queryFn: async ({ signal }) => {
      if (!normalizedRequest) {
        throw new Error("Prayer-times request parameters are required.");
      }
      if (!isOnline) {
        throw new Error("Prayer times cannot be refreshed while offline.");
      }
      return fetchAndCachePrayerTimes(
        normalizedRequest,
        new PrayerTimesRepository(),
        { signal }
      );
    },
    staleTime: 0,
    refetchOnWindowFocus: false,
  });

  const data = useMemo(() => {
    const local = localQuery.data;
    const refreshed = refreshQuery.data;
    if (!local) return refreshed;
    if (!refreshed) return local;
    return refreshed.fetchedAt >= local.fetchedAt ? refreshed : local;
  }, [localQuery.data, refreshQuery.data]);

  useEffect(() => {
    const refreshed = refreshQuery.data;
    if (!refreshed) return;
    queryClient.setQueryData<PrayerTimesRecord | null>(
      queryKey,
      (current) =>
        !current || refreshed.fetchedAt >= current.fetchedAt
          ? refreshed
          : current
    );
  }, [queryClient, queryKey, refreshQuery.data]);

  return {
    data,
    isLoading:
      normalizedRequest !== null &&
      data === undefined &&
      (localQuery.isPending || refreshQuery.isFetching),
    isFetching: localQuery.isFetching || refreshQuery.isFetching,
    error: localQuery.error ?? refreshQuery.error,
    refreshError: refreshQuery.error,
    isUnavailableOffline:
      normalizedRequest !== null &&
      !isOnline &&
      localQuery.isSuccess &&
      localQuery.data === null,
    refetch: refreshQuery.refetch,
  };
}
