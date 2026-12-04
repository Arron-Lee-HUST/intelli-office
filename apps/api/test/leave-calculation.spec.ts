import test from "node:test";
import assert from "node:assert/strict";
import { calculateLeaveMinutes, DEFAULT_LEAVE_SCHEDULE } from "../src/leave/calculation";

test("counts the configured working windows and excludes the lunch break", () => {
  const result = calculateLeaveMinutes({
    startAt: new Date("2026-12-07T00:00:00+08:00"),
    endAt: new Date("2026-12-07T23:59:00+08:00"),
    timeZone: "Asia/Shanghai"
  });
  assert.equal(result.requestedMinutes, 480);
  assert.deepEqual(result.minutesByYear, { "2026": 480 });
  assert.equal(result.days[0].dayType, "WORKDAY");
});

test("calculates partial-day leave by intersection with working windows", () => {
  const result = calculateLeaveMinutes({
    startAt: new Date("2026-12-07T10:00:00+08:00"),
    endAt: new Date("2026-12-07T14:00:00+08:00"),
    timeZone: "Asia/Shanghai"
  });
  assert.equal(result.requestedMinutes, 180);
});

test("excludes weekends and holidays but respects make-up workdays", () => {
  const result = calculateLeaveMinutes({
    startAt: new Date("2026-12-05T00:00:00+08:00"),
    endAt: new Date("2026-12-08T00:00:00+08:00"),
    timeZone: "Asia/Shanghai",
    calendarOverrides: new Map([
      ["2026-12-05", "WORKDAY"],
      ["2026-12-07", "HOLIDAY"]
    ])
  });
  assert.equal(result.requestedMinutes, 480);
  assert.deepEqual(result.days.map(day => [day.date, day.dayType, day.minutes]), [
    ["2026-12-05", "WORKDAY", 480],
    ["2026-12-06", "REST_DAY", 0],
    ["2026-12-07", "HOLIDAY", 0],
    ["2026-12-08", "WORKDAY", 0]
  ]);
});

test("uses the organization's timezone when crossing daylight-saving changes", () => {
  const result = calculateLeaveMinutes({
    startAt: new Date("2026-03-09T07:00:00.000Z"),
    endAt: new Date("2026-03-10T07:00:00.000Z"),
    timeZone: "America/Los_Angeles"
  });
  assert.equal(result.requestedMinutes, 480);
  assert.equal(result.days[0].date, "2026-03-09");
});

test("supports a custom schedule and validates its ordering", () => {
  const result = calculateLeaveMinutes({
    startAt: new Date("2026-12-07T00:00:00+08:00"),
    endAt: new Date("2026-12-07T23:59:00+08:00"),
    timeZone: "Asia/Shanghai",
    schedule: { morningStartMinute: 8 * 60, morningEndMinute: 12 * 60, afternoonStartMinute: 13 * 60, afternoonEndMinute: 17 * 60 }
  });
  assert.equal(result.requestedMinutes, 480);
  assert.throws(() => calculateLeaveMinutes({
    startAt: new Date("2026-12-07T00:00:00+08:00"),
    endAt: new Date("2026-12-07T23:59:00+08:00"),
    timeZone: "Asia/Shanghai",
    schedule: { ...DEFAULT_LEAVE_SCHEDULE, afternoonStartMinute: 11 * 60 }
  }));
});

test("splits annual leave minutes by organization-local calendar year", () => {
  const result = calculateLeaveMinutes({
    startAt: new Date("2026-12-31T00:00:00+08:00"),
    endAt: new Date("2027-01-01T23:59:00+08:00"),
    timeZone: "Asia/Shanghai"
  });
  assert.equal(result.requestedMinutes, 960);
  assert.deepEqual(result.minutesByYear, { "2026": 480, "2027": 480 });
});

test("rejects an interval that contains no configured working minutes", () => {
  assert.throws(() => calculateLeaveMinutes({
    startAt: new Date("2026-12-05T00:00:00+08:00"),
    endAt: new Date("2026-12-06T23:59:00+08:00"),
    timeZone: "Asia/Shanghai"
  }), /没有可计入的工作时段/);
});
