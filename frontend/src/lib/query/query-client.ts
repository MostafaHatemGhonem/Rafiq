import { QueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";

/**
 * Shared TanStack Query Client factory (Plan §1 & §2).
 *
 * Strictly manages Server State (account profile, groups, leaderboards, server snapshots)
 * while Dexie.js owns Offline-First Local Database persistence.
 * Avoids redundant retry loops when the device is offline (`ApiError.status === 0`).
 */
export function createAppQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 20_000,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) => {
          if (error instanceof ApiError && (error.status === 0 || error.status === 401)) {
            return false;
          }
          return failureCount < 1;
        },
      },
    },
  });
}
