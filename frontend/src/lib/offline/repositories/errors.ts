export type OfflineErrorCode =
  | "SSR_UNAVAILABLE"
  | "INVALID_USER_SCOPE"
  | "CROSS_USER_ACCESS_DENIED"
  | "VALIDATION_ERROR"
  | "QUEUE_LIMIT_EXCEEDED"
  | "LOGOUT_BLOCKED_PENDING_SYNC"
  | "STORAGE_ERROR"
  | "CONTENT_INTEGRITY_FAILED"
  | "CONTENT_NOT_AVAILABLE_OFFLINE"
  | "AUDIO_AUTO_DOWNLOAD_FORBIDDEN"
  | "INSUFFICIENT_DEVICE_STORAGE"
  | "CONTENT_DOWNLOAD_FAILED";

export class OfflineRepositoryError extends Error {
  readonly code: OfflineErrorCode;
  readonly cause?: unknown;

  constructor(code: OfflineErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = "OfflineRepositoryError";
    this.code = code;
    this.cause = cause;
  }
}
