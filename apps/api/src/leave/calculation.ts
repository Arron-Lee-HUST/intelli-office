import { defaultOvertimeDayType, organizationLocalDateKey, resolveOvertimeDayType, OvertimeDayCategory } from "../overtime/calendar";

export type LeaveSchedule = {
  morningStartMinute: number;
  morningEndMinute: number;
  afternoonStartMinute: number;
  afternoonEndMinute: number;
};

export const DEFAULT_LEAVE_SCHEDULE: LeaveSchedule = {
  morningStartMinute: 9 * 60,
  morningEndMinute: 12 * 60,
  afternoonStartMinute: 13 * 60,
  afternoonEndMinute: 18 * 60
};

export type LeaveCalculationInput = {
  startAt: Date;
  endAt: Date;
  timeZone: string;
  schedule?: LeaveSchedule;
  calendarOverrides?: ReadonlyMap<string, OvertimeDayCategory>;
};

export type LeaveCalculationResult = {
  requestedMinutes: number;
  minutesByYear: Record<string, number>;
  days: Array<{ date: string; dayType: OvertimeDayCategory; minutes: number }>;
};

type ZonedParts = { year: number; month: number; day: number; hour: number; minute: number };

function zonedParts(instant: Date, timeZone: string): ZonedParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(instant);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour),
    minute: Number(values.minute)
  };
}

function localMinuteToInstant(dateKey: string, minuteOfDay: number, timeZone: string): Date {
  const [year, month, day] = dateKey.split("-").map(Number);
  const hour = Math.floor(minuteOfDay / 60);
  const minute = minuteOfDay % 60;
  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute);
  let candidate = targetAsUtc;

  // Iteratively correct the UTC candidate until it represents the requested wall-clock time.
  for (let attempt = 0; attempt < 6; attempt++) {
    const actual = zonedParts(new Date(candidate), timeZone);
    const representedAsUtc = Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute);
    const correction = targetAsUtc - representedAsUtc;
    if (correction === 0) break;
    candidate += correction;
  }

  const verified = zonedParts(new Date(candidate), timeZone);
  if (verified.year !== year || verified.month !== month || verified.day !== day || verified.hour !== hour || verified.minute !== minute) {
    throw new Error("组织工作时间落在时区不存在的本地时间，请检查排班规则");
  }
  return new Date(candidate);
}

function validateSchedule(schedule: LeaveSchedule): void {
  const values = [schedule.morningStartMinute, schedule.morningEndMinute, schedule.afternoonStartMinute, schedule.afternoonEndMinute];
  if (values.some(value => !Number.isInteger(value) || value < 0 || value > 1439)) {
    throw new Error("请假工作时段必须是 0 至 1439 的整数分钟");
  }
  if (!(schedule.morningStartMinute < schedule.morningEndMinute &&
        schedule.morningEndMinute <= schedule.afternoonStartMinute &&
        schedule.afternoonStartMinute < schedule.afternoonEndMinute)) {
    throw new Error("工作时段顺序无效：上午开始 < 上午结束 <= 下午开始 < 下午结束");
  }
}

function dateKeyOffset(dateKey: string, offset: number): string {
  const date = new Date(dateKey + "T00:00:00.000Z");
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function overlapMilliseconds(start: Date, end: Date, windowStart: Date, windowEnd: Date): number {
  return Math.max(0, Math.min(end.getTime(), windowEnd.getTime()) - Math.max(start.getTime(), windowStart.getTime()));
}

export function calculateLeaveMinutes(input: LeaveCalculationInput): LeaveCalculationResult {
  const { startAt, endAt, timeZone } = input;
  const schedule = input.schedule || DEFAULT_LEAVE_SCHEDULE;
  if (!(startAt instanceof Date) || !Number.isFinite(startAt.getTime()) ||
      !(endAt instanceof Date) || !Number.isFinite(endAt.getTime()) || endAt <= startAt) {
    throw new Error("请假时间范围无效");
  }
  validateSchedule(schedule);

  const startDateKey = organizationLocalDateKey(startAt, timeZone);
  const endDateKey = organizationLocalDateKey(endAt, timeZone);
  const startUtc = new Date(startDateKey + "T00:00:00.000Z").getTime();
  const endUtc = new Date(endDateKey + "T00:00:00.000Z").getTime();
  const dayCount = Math.floor((endUtc - startUtc) / 86400000) + 1;
  if (dayCount < 1 || dayCount > 366) throw new Error("单次请假最多支持 366 个组织本地自然日，请拆分申请");

  const minutesByYear: Record<string, number> = {};
  const days: LeaveCalculationResult["days"] = [];
  let requestedMinutes = 0;

  for (let offset = 0; offset < dayCount; offset++) {
    const date = dateKeyOffset(startDateKey, offset);
    const override = input.calendarOverrides?.get(date);
    const dayType = resolveOvertimeDayType(date, override);
    if (dayType !== "WORKDAY") {
      days.push({ date, dayType, minutes: 0 });
      continue;
    }

    const windows = [
      [schedule.morningStartMinute, schedule.morningEndMinute],
      [schedule.afternoonStartMinute, schedule.afternoonEndMinute]
    ] as const;
    let dailyMilliseconds = 0;
    for (const [fromMinute, toMinute] of windows) {
      const windowStart = localMinuteToInstant(date, fromMinute, timeZone);
      const windowEnd = localMinuteToInstant(date, toMinute, timeZone);
      dailyMilliseconds += overlapMilliseconds(startAt, endAt, windowStart, windowEnd);
    }
    const dailyMinutes = Math.floor(dailyMilliseconds / 60000);
    days.push({ date, dayType, minutes: dailyMinutes });
    requestedMinutes += dailyMinutes;
    if (dailyMinutes > 0) {
      const year = date.slice(0, 4);
      minutesByYear[year] = (minutesByYear[year] || 0) + dailyMinutes;
    }
  }

  if (requestedMinutes <= 0) throw new Error("申请时间内没有可计入的工作时段，请检查工作日历和起止时间");
  return { requestedMinutes, minutesByYear, days };
}
