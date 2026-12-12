import { OfflineRepositoryError } from "../repositories/errors";
import { getOfflineDb, type RafiqOfflineDatabase } from "./database";
import { GUEST_USER_ID } from "./schema";

export interface ResolvedUserScope {
  userId: string;
  isGuest: boolean;
}

/**
 * Resolve and validate user identity scope (Plan §8).
 * - Authenticated users pass their unique `userId`.
 * - Guests (no active session) fall back cleanly to `GUEST_USER_ID` (`"__guest__"`),
 *   persisting locally without ever enqueuing sync operations to another user's account.
 */
export function resolveUserScope(userId?: string | null): ResolvedUserScope {
  if (userId === undefined || userId === null || userId === "" || userId === GUEST_USER_ID) {
    return { userId: GUEST_USER_ID, isGuest: true };
  }
  const trimmed = userId.trim();
  if (!trimmed || trimmed.includes(":")) {
    throw new OfflineRepositoryError(
      "INVALID_USER_SCOPE",
      "معرّف المستخدم المحلي غير صالح."
    );
  }
  return { userId: trimmed, isGuest: false };
}

export function assertRecordBelongsToUser(
  recordUserId: string,
  expectedUserId: string
): void {
  if (recordUserId !== expectedUserId) {
    throw new OfflineRepositoryError(
      "CROSS_USER_ACCESS_DENIED",
      "لا يُسمح بالوصول إلى البيانات المحلية الخاصة بحساب مستخدم آخر على نفس الجهاز."
    );
  }
}

export interface UserLogoutInspection {
  userId: string;
  pendingCount: number;
  processingCount: number;
  failedCount: number;
  totalUnsyncedCount: number;
  hasUnsyncedChanges: boolean;
}

/**
 * Inspect whether `userId` has unsynced operations in `sync_queue` prior to logout (Plan §8).
 */
export async function inspectUserUnsyncedOperations(
  userId: string,
  db: RafiqOfflineDatabase = getOfflineDb()
): Promise<UserLogoutInspection> {
  const scope = resolveUserScope(userId);
  if (scope.isGuest) {
    return {
      userId: scope.userId,
      pendingCount: 0,
      processingCount: 0,
      failedCount: 0,
      totalUnsyncedCount: 0,
      hasUnsyncedChanges: false,
    };
  }

  const items = await db.syncQueue.where("userId").equals(scope.userId).toArray();
  let pendingCount = 0;
  let processingCount = 0;
  let failedCount = 0;
  for (const item of items) {
    if (item.status === "pending") pendingCount += 1;
    else if (item.status === "processing") processingCount += 1;
    else if (item.status === "failed") failedCount += 1;
  }
  const totalUnsyncedCount = pendingCount + processingCount + failedCount;
  return {
    userId: scope.userId,
    pendingCount,
    processingCount,
    failedCount,
    totalUnsyncedCount,
    hasUnsyncedChanges: totalUnsyncedCount > 0,
  };
}

export interface PurgeUserLocalDataOptions {
  /**
   * When `false` (default), throws `LOGOUT_BLOCKED_PENDING_SYNC` if unsynced queue items exist,
   * forcing the caller/UI to either sync first, keep local data isolated, or explicitly pass
   * `discardUnsyncedQueue: true` after user confirmation.
   */
  discardUnsyncedQueue?: boolean;
}

/**
 * Safely clear local data scoped to a single `userId` on logout (Plan §8):
 * - Never touches records belonging to other accounts on the same device.
 * - Never deletes shared static datasets (`appCacheMetadata`).
 */
export async function purgeUserScopedLocalData(
  userId: string,
  options: PurgeUserLocalDataOptions = {},
  db: RafiqOfflineDatabase = getOfflineDb()
): Promise<void> {
  const scope = resolveUserScope(userId);
  const inspection = await inspectUserUnsyncedOperations(scope.userId, db);

  if (inspection.hasUnsyncedChanges && !options.discardUnsyncedQueue) {
    throw new OfflineRepositoryError(
      "LOGOUT_BLOCKED_PENDING_SYNC",
      `يوجد ${inspection.totalUnsyncedCount} تغييرات محلية لم تتم مزامنتها بعد لهذا الحساب.`
    );
  }

  await db.transaction(
    "rw",
    [db.userData, db.habitEntries, db.syncMetadata, db.syncQueue],
    async () => {
      await db.userData.where("userId").equals(scope.userId).delete();
      await db.habitEntries.where("userId").equals(scope.userId).delete();
      await db.syncMetadata.where("userId").equals(scope.userId).delete();
      if (options.discardUnsyncedQueue) {
        await db.syncQueue.where("userId").equals(scope.userId).delete();
      }
    }
  );
}
