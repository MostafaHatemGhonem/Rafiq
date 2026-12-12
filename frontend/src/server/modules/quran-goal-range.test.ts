import { describe, expect, it } from "vitest";
import { calculateQuranRangeGoalProgress } from "./quran-goal-range";

describe("calculateQuranRangeGoalProgress", () => {
  const target = {
    targetFromPage: 10,
    targetToPage: 20,
  };

  it("completes when the recorded reading covers the full target range", () => {
    expect(
      calculateQuranRangeGoalProgress({
        ...target,
        readFromPage: 8,
        readToPage: 22,
      })
    ).toEqual({
      status: "completed",
      achieved_value: 11,
      target_value: 11,
    });
  });

  it("counts only pages shared by the target and recorded ranges", () => {
    expect(
      calculateQuranRangeGoalProgress({
        ...target,
        readFromPage: 18,
        readToPage: 25,
      })
    ).toEqual({
      status: "partial",
      achieved_value: 3,
      target_value: 11,
    });
  });

  it("does not award progress for a non-overlapping reading range", () => {
    expect(
      calculateQuranRangeGoalProgress({
        ...target,
        readFromPage: 1,
        readToPage: 9,
      })
    ).toEqual({
      status: "not_performed",
      achieved_value: 0,
      target_value: 11,
    });
  });
});
