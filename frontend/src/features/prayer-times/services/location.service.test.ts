import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_GEOLOCATION_OPTIONS,
  getCurrentLocation,
  LocationServiceError,
} from "./location.service";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("getCurrentLocation", () => {
  it("requests a low-accuracy location with the configured cache and timeout", async () => {
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      success({
        coords: { latitude: 30.0444, longitude: 31.2357 },
      } as GeolocationPosition);
    });
    vi.stubGlobal("navigator", {
      geolocation: { getCurrentPosition },
    });

    await expect(getCurrentLocation()).resolves.toEqual({
      latitude: 30.0444,
      longitude: 31.2357,
    });
    expect(getCurrentPosition).toHaveBeenCalledWith(
      expect.any(Function),
      expect.any(Function),
      DEFAULT_GEOLOCATION_OPTIONS
    );
  });

  it("returns a distinct permission-denied error for the manual-location fallback", async () => {
    const permissionError = {
      code: 1,
      message: "Permission denied",
    } as GeolocationPositionError;
    const getCurrentPosition = vi.fn(
      (_success: PositionCallback, error: PositionErrorCallback) => {
        error(permissionError);
      }
    );
    vi.stubGlobal("navigator", {
      geolocation: { getCurrentPosition },
    });

    await expect(getCurrentLocation()).rejects.toMatchObject({
      name: "LocationServiceError",
      code: "PERMISSION_DENIED",
      cause: permissionError,
    });
  });

  it.each([
    { geolocationCode: 2, serviceCode: "POSITION_UNAVAILABLE" },
    { geolocationCode: 3, serviceCode: "TIMEOUT" },
  ])(
    "maps geolocation error $geolocationCode to $serviceCode",
    async ({ geolocationCode, serviceCode }) => {
      const getCurrentPosition = vi.fn(
        (_success: PositionCallback, error: PositionErrorCallback) => {
          error({
            code: geolocationCode,
            message: "Location error",
          } as GeolocationPositionError);
        }
      );
      vi.stubGlobal("navigator", {
        geolocation: { getCurrentPosition },
      });

      await expect(getCurrentLocation()).rejects.toMatchObject({
        code: serviceCode,
      });
    }
  );

  it("reports unsupported geolocation and invalid coordinates explicitly", async () => {
    vi.stubGlobal("navigator", {});
    await expect(getCurrentLocation()).rejects.toMatchObject({
      code: "UNSUPPORTED",
    });

    vi.stubGlobal("navigator", {
      geolocation: {
        getCurrentPosition: (success: PositionCallback) => {
          success({
            coords: { latitude: 91, longitude: 31.2357 },
          } as GeolocationPosition);
        },
      },
    });
    await expect(getCurrentLocation()).rejects.toBeInstanceOf(LocationServiceError);
    await expect(getCurrentLocation()).rejects.toMatchObject({
      code: "INVALID_POSITION",
    });
  });
});
