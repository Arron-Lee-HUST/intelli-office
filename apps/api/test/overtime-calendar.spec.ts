import test from "node:test";
import assert from "node:assert/strict";
import { defaultOvertimeDayType, organizationLocalDateKey, resolveOvertimeDayType } from "../src/overtime/calendar";

test("classifies default weekends and weekdays", () => {
  assert.equal(defaultOvertimeDayType("2026-12-05"), "REST_DAY");
  assert.equal(defaultOvertimeDayType("2026-12-06"), "REST_DAY");
  assert.equal(defaultOvertimeDayType("2026-12-07"), "WORKDAY");
});

test("work calendar overrides default classification for statutory holidays and make-up workdays", () => {
  assert.equal(resolveOvertimeDayType("2026-12-07", "HOLIDAY"), "HOLIDAY");
  assert.equal(resolveOvertimeDayType("2026-12-05", "WORKDAY"), "WORKDAY");
  assert.equal(resolveOvertimeDayType("2026-12-05", null), "REST_DAY");
});

test("uses the organization's timezone to derive the local work date", () => {
  const instant = new Date("2026-12-04T17:00:00.000Z");
  assert.equal(organizationLocalDateKey(instant, "Asia/Shanghai"), "2026-12-05");
  assert.equal(organizationLocalDateKey(instant, "America/Los_Angeles"), "2026-12-04");
});

test("rejects invalid calendar dates and timezones", () => {
  assert.throws(() => defaultOvertimeDayType("2026-02-30"));
  assert.throws(() => organizationLocalDateKey(new Date("invalid"), "Asia/Shanghai"));
  assert.throws(() => organizationLocalDateKey(new Date(), "Not/A_Real_Zone"));
});
