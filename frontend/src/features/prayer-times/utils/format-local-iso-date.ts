export function formatLocalIsoDate(date: Date, timeZone: string): string {
  if (!Number.isFinite(date.getTime())) {
    throw new RangeError("Cannot format an invalid date.");
  }

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    calendar: "gregory",
    numberingSystem: "latn",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes): string => {
    const part = parts.find((item) => item.type === type)?.value;
    if (!part) {
      throw new RangeError(`Could not format the local ${type} value.`);
    }
    return part;
  };

  return `${value("year")}-${value("month")}-${value("day")}`;
}
