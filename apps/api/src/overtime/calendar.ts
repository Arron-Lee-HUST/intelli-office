export type OvertimeDayCategory = "WORKDAY" | "REST_DAY" | "HOLIDAY";

export function organizationLocalDateKey(date: Date, timeZone: string): string {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) throw new Error("加班日期无效");
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  if (!values.year || !values.month || !values.day) throw new Error("无法按组织时区计算日期");
  return values.year + "-" + values.month + "-" + values.day;
}

export function defaultOvertimeDayType(dateKey: string): OvertimeDayCategory {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) throw new Error("日期必须使用 YYYY-MM-DD 格式");
  const date = new Date(dateKey + "T00:00:00.000Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== dateKey) throw new Error("日期无效");
  const weekday = date.getUTCDay();
  return weekday === 0 || weekday === 6 ? "REST_DAY" : "WORKDAY";
}

export function resolveOvertimeDayType(dateKey: string, calendarOverride?: OvertimeDayCategory | null): OvertimeDayCategory {
  if (calendarOverride === "WORKDAY" || calendarOverride === "REST_DAY" || calendarOverride === "HOLIDAY") return calendarOverride;
  return defaultOvertimeDayType(dateKey);
}
