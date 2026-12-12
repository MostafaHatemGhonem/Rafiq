import type { PrayerTimesLocation } from "../types/prayer-times.types";

export const DEFAULT_GEOLOCATION_OPTIONS: PositionOptions = {
  enableHighAccuracy: false,
  timeout: 10_000,
  maximumAge: 60 * 60 * 1_000,
};

export type LocationServiceErrorCode =
  | "UNSUPPORTED"
  | "PERMISSION_DENIED"
  | "POSITION_UNAVAILABLE"
  | "TIMEOUT"
  | "INVALID_POSITION"
  | "UNKNOWN";

export class LocationServiceError extends Error {
  readonly code: LocationServiceErrorCode;
  readonly cause?: unknown;

  constructor(
    code: LocationServiceErrorCode,
    message: string,
    cause?: unknown
  ) {
    super(message);
    this.name = "LocationServiceError";
    this.code = code;
    this.cause = cause;
  }
}

function mapGeolocationError(error: GeolocationPositionError): LocationServiceError {
  switch (error.code) {
    case 1:
      return new LocationServiceError(
        "PERMISSION_DENIED",
        "Location permission was denied.",
        error
      );
    case 2:
      return new LocationServiceError(
        "POSITION_UNAVAILABLE",
        "The current location is unavailable.",
        error
      );
    case 3:
      return new LocationServiceError(
        "TIMEOUT",
        "The location request timed out.",
        error
      );
    default:
      return new LocationServiceError(
        "UNKNOWN",
        "An unexpected error occurred while getting the location.",
        error
      );
  }
}

export function getCurrentLocation(
  options: PositionOptions = DEFAULT_GEOLOCATION_OPTIONS
): Promise<PrayerTimesLocation> {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return Promise.reject(
      new LocationServiceError(
        "UNSUPPORTED",
        "Geolocation is not available in this browser."
      )
    );
  }

  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        if (
          !Number.isFinite(latitude) ||
          latitude < -90 ||
          latitude > 90 ||
          !Number.isFinite(longitude) ||
          longitude < -180 ||
          longitude > 180
        ) {
          reject(
            new LocationServiceError(
              "INVALID_POSITION",
              "The browser returned invalid location coordinates."
            )
          );
          return;
        }
        resolve({ latitude, longitude });
      },
      (error) => reject(mapGeolocationError(error)),
      options
    );
  });
}
