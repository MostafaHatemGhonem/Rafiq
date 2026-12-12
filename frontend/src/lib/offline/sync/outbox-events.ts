export type OutboxChangedListener = (userId: string) => void;

const outboxListeners = new Set<OutboxChangedListener>();

/**
 * Zero-dependency Outbox notification bus so Repositories remain 100% decoupled
 * from `SyncEngine` and `NetworkSyncCoordinator` (no circular imports).
 */
export function emitOutboxChanged(userId: string): void {
  for (const listener of outboxListeners) {
    try {
      listener(userId);
    } catch {
      // Never allow observer errors to disrupt repository callers
    }
  }
}

export function onOutboxChanged(listener: OutboxChangedListener): () => void {
  outboxListeners.add(listener);
  return () => {
    outboxListeners.delete(listener);
  };
}
