export function calculateQuranRangeGoalProgress(params: {
  targetFromPage: number;
  targetToPage: number;
  readFromPage: number | null;
  readToPage: number | null;
}) {
  const targetValue = params.targetToPage - params.targetFromPage + 1;
  const achievedValue =
    params.readFromPage === null || params.readToPage === null
      ? 0
      : Math.max(
          0,
          Math.min(params.readToPage, params.targetToPage) -
            Math.max(params.readFromPage, params.targetFromPage) +
            1
        );

  return {
    status:
      achievedValue >= targetValue
        ? "completed"
        : achievedValue > 0
          ? "partial"
          : "not_performed",
    achieved_value: achievedValue,
    target_value: targetValue,
  };
}
