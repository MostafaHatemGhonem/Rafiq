const activeInMemoryLocks = new Set<string>();

export type SyncLockResult<T> =
  | { acquired: true; value: T }
  | { acquired: false };

/**
 * Per-account Sync Worker mutex (Plan §5 rule 7):
 * Guarantees at most ONE Sync Worker runs for a given `(dbName, userId)` at any time.
 *
 * - Uses an in-memory lock set to serialize concurrent calls inside the same JS runtime
 *   (and in Vitest / Node test environments).
 * - Additionally coordinates across multiple browser tabs via the Web Locks API
 *   (`navigator.locks.request(..., { ifAvailable: true })`) when supported.
 */
export async function withUserSyncLock<T>(
  lockKey: string,
  task: () => Promise<T>
): Promise<SyncLockResult<T>> {
  const normalizedKey = `rafiq-sync:${lockKey}`;
  if (activeInMemoryLocks.has(normalizedKey)) {
    return { acquired: false };
  }

  activeInMemoryLocks.add(normalizedKey);
  try {
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.locks?.request === "function"
    ) {
      return await navigator.locks.request(
        normalizedKey,
        { ifAvailable: true, mode: "exclusive" },
        async (lock) => {
          if (!lock) {
            return { acquired: false };
          }
          const value = await task();
          return { acquired: true, value };
        }
      );
    }

    const value = await task();
    return { acquired: true, value };
  } finally {
    activeInMemoryLocks.delete(normalizedKey);
  }
}

export function isUserSyncLocked(lockKey: string): boolean {
  return activeInMemoryLocks.has(`rafiq-sync:${lockKey}`);
}
