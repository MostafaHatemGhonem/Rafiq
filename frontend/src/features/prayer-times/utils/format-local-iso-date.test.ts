import { describe, expect, it } from "vitest";
import { formatLocalIsoDate } from "./format-local-iso-date";

describe("formatLocalIsoDate", () => {
  it("uses the requested location timezone rather than the device UTC date", () => {
    expect(
      formatLocalIsoDate(
        new Date("2026-12-11T22:30:00.000Z"),
        "Africa/Cairo"
      )
    ).toBe("2026-12-12");
  });

  it("rejects invalid dates and timezones", () => {
    expect(() => formatLocalIsoDate(new Date(Number.NaN), "UTC")).toThrow(
      RangeError
    );
    expect(() =>
      formatLocalIsoDate(new Date("2026-12-12T00:00:00Z"), "Not/A_Timezone")
    ).toThrow(RangeError);
  });
});
