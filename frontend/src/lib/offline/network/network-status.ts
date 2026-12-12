import { ApiError } from "@/lib/api";
import { DEFAULT_STATIC_CONTENT_CATALOG } from "../content/content-registry";
import {
  getDefaultContentDownloadManager,
  type OfflineContentDownloadManager,
} from "../content/download-manager";
import { requestPersistentStorage } from "../db/database";
import { GUEST_USER_ID } from "../db/schema";
import {
  emitOutboxChanged,
  type OutboxChangedListener,
  onOutboxChanged,
} from "../sync/outbox-events";
import { getDefaultSyncEngine, type SyncEngine } from "../sync/sync-engine";
import type {
  SyncEngineSnapshot,
  SyncRunSummary,
  SyncSessionInfo,
} from "../sync/sync.types";

/**
 * The 4 canonical Offline UX states defined in Plan §10.
 */
export type SyncUiState = "online" | "offline" | "syncing" | "sync_failed";

export interface NetworkStatusSnapshot {
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  failedCount: number;
  lastSyncedAt: number | null;
  lastServerRevision: number;
  lastError: string | null;
  uiState: SyncUiState;
}

export { emitOutboxChanged, onOutboxChanged, type OutboxChangedListener };

export function deriveSyncUiState(params: {
  isOnline: boolean;
  isSyncing: boolean;
  failedCount: number;
  lastError: string | null;
}): SyncUiState {
  if (!params.isOnline) {
    return "offline";
  }
  if (params.isSyncing) {
    return "syncing";
  }
  if (params.failedCount > 0 || Boolean(params.lastError)) {
    return "sync_failed";
  }
  return "online";
}

function readBrowserOnlineHint(): boolean {
  if (typeof navigator === "undefined" || typeof navigator.onLine !== "boolean") {
    return true;
  }
  return navigator.onLine;
}

export interface NetworkSyncCoordinatorOptions {
  syncEngine?: SyncEngine;
  contentManager?: OfflineContentDownloadManager;
  initialOnline?: boolean;
  autoPrefetchStaticCatalog?: boolean;
  debounceMutationSyncMs?: number;
  onOnlineVerified?: () => void | Promise<void>;
}

/**
 * Orchestrates Sync Triggers (App Startup + Online Event + User Actions — Plan §15 ADR)
 * and combines browser connectivity hints with actual server HTTP outcomes (Plan §5).
 */
export class NetworkSyncCoordinator {
  private readonly syncEngine: SyncEngine;
  private readonly contentManager: OfflineContentDownloadManager;
  private readonly autoPrefetchStaticCatalog: boolean;
  private readonly debounceMutationSyncMs: number;
  private readonly onOnlineVerified?: () => void | Promise<void>;

  private isOnline: boolean;
  private engineSnapshot: SyncEngineSnapshot;
  private readonly listeners = new Set<(state: NetworkStatusSnapshot) => void>();

  private unsubEngine: (() => void) | null = null;
  private unsubOutbox: (() => void) | null = null;
  private mutationTimer: ReturnType<typeof setTimeout> | null = null;
  private started = false;

  constructor(options: NetworkSyncCoordinatorOptions = {}) {
    this.syncEngine = options.syncEngine ?? getDefaultSyncEngine();
    this.contentManager = options.contentManager ?? getDefaultContentDownloadManager();
    this.autoPrefetchStaticCatalog = options.autoPrefetchStaticCatalog ?? true;
    this.debounceMutationSyncMs = options.debounceMutationSyncMs ?? 120;
    this.onOnlineVerified = options.onOnlineVerified;

    this.isOnline = options.initialOnline ?? readBrowserOnlineHint();
    this.engineSnapshot = this.syncEngine.getSnapshot();
  }

  getSnapshot(): NetworkStatusSnapshot {
    const uiState = deriveSyncUiState({
      isOnline: this.isOnline,
      isSyncing: this.engineSnapshot.isSyncing,
      failedCount: this.engineSnapshot.failedCount,
      lastError: this.engineSnapshot.lastError,
    });

    return {
      isOnline: this.isOnline,
      isSyncing: this.engineSnapshot.isSyncing,
      pendingCount: this.engineSnapshot.pendingCount,
      failedCount: this.engineSnapshot.failedCount,
      lastSyncedAt: this.engineSnapshot.lastSyncedAt,
      lastServerRevision: this.engineSnapshot.lastServerRevision,
      lastError: this.engineSnapshot.lastError,
      uiState,
    };
  }

  subscribe(listener: (state: NetworkStatusSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  private readonly handleBrowserOnline = () => {
    this.isOnline = true;
    this.emit();
    Promise.resolve(this.onOnlineVerified?.()).catch(() => undefined);
    void this.triggerSync({ forceRetry: true }).catch(() => undefined);
    if (this.autoPrefetchStaticCatalog) {
      void this.contentManager
        .prefetchAllowedCatalog(DEFAULT_STATIC_CONTENT_CATALOG)
        .catch(() => undefined);
    }
  };

  private readonly handleBrowserOffline = () => {
    this.isOnline = false;
    this.emit();
  };

  private readonly handleVisibilityChange = () => {
    if (
      typeof document !== "undefined" &&
      document.visibilityState === "visible" &&
      this.isOnline
    ) {
      void this.triggerSync().catch(() => undefined);
    }
  };

  start(): void {
    if (this.started) return;
    this.started = true;

    this.unsubEngine = this.syncEngine.subscribe((snap) => {
      this.engineSnapshot = snap;
      this.emit();
    });

    this.unsubOutbox = onOutboxChanged((mutatedUserId) => {
      if (
        !mutatedUserId ||
        mutatedUserId === GUEST_USER_ID ||
        mutatedUserId !== this.engineSnapshot.userId
      ) {
        return;
      }

      void this.syncEngine.refreshSnapshot().catch(() => undefined);

      if (!this.isOnline) {
        return;
      }

      if (this.mutationTimer) {
        clearTimeout(this.mutationTimer);
      }
      this.mutationTimer = setTimeout(() => {
        this.mutationTimer = null;
        if (!this.started) return;
        void this.triggerSync().catch(() => undefined);
      }, this.debounceMutationSyncMs);
    });

    if (typeof window !== "undefined") {
      this.isOnline = readBrowserOnlineHint();
      window.addEventListener("online", this.handleBrowserOnline);
      window.addEventListener("offline", this.handleBrowserOffline);
      document.addEventListener("visibilitychange", this.handleVisibilityChange);

      // Request persistent storage protection quietly on startup (Plan §11)
      void requestPersistentStorage();

      // Background prefetch of core static datasets (Azkar & Quran index — never audio!)
      if (this.isOnline && this.autoPrefetchStaticCatalog) {
        void this.contentManager
          .prefetchAllowedCatalog(DEFAULT_STATIC_CONTENT_CATALOG)
          .catch(() => undefined);
      }
    }

    this.emit();
  }

  stop(): void {
    if (!this.started) return;
    this.started = false;

    if (this.mutationTimer) {
      clearTimeout(this.mutationTimer);
      this.mutationTimer = null;
    }

    this.unsubEngine?.();
    this.unsubEngine = null;

    this.unsubOutbox?.();
    this.unsubOutbox = null;

    if (typeof window !== "undefined") {
      window.removeEventListener("online", this.handleBrowserOnline);
      window.removeEventListener("offline", this.handleBrowserOffline);
      document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    }
  }

  async updateSession(session: SyncSessionInfo): Promise<void> {
    await this.syncEngine.setSession(session);
    if (session.isAuthenticated && session.userId && this.isOnline) {
      await this.triggerSync({ forceRetry: true });
    }
  }

  setOnlineStateForTests(online: boolean): void {
    if (online && !this.isOnline) {
      this.handleBrowserOnline();
    } else if (!online && this.isOnline) {
      this.handleBrowserOffline();
    }
  }

  async triggerSync(options: { forceRetry?: boolean } = {}): Promise<SyncRunSummary> {
    try {
      const summary = await this.syncEngine.syncNow({
        ignoreRetrySchedule: options.forceRetry ?? false,
      });

      const latestEngineSnap = this.syncEngine.getSnapshot();
      if (summary.executed && summary.failedCount === 0 && !latestEngineSnap.lastError) {
        // Actual HTTP exchange succeeded -> confirms real server reachability (Plan §5)
        if (!this.isOnline) {
          this.isOnline = true;
          this.emit();
        }
      } else if (!readBrowserOnlineHint()) {
        this.isOnline = false;
        this.emit();
      }

      return summary;
    } catch (err) {
      if (err instanceof ApiError && err.status === 0 && !readBrowserOnlineHint()) {
        this.isOnline = false;
        this.emit();
      }
      throw err;
    }
  }
}
