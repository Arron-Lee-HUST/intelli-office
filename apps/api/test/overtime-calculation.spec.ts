import test from "node:test";
import assert from "node:assert/strict";
import { calculateOvertimeMinutes, isWithinGeofence } from "../src/overtime/calculation";

test("clips elapsed time to the approved window and applies break, multiplier and rounding", () => {
  const result = calculateOvertimeMinutes({
    checkInAt: new Date("2026-12-04T17:45:00Z"),
    checkOutAt: new Date("2026-12-04T21:30:00Z"),
    approvedStartAt: new Date("2026-12-04T18:00:00Z"),
    approvedEndAt: new Date("2026-12-04T21:00:00Z"),
    expectedMinutes: 180,
    breakDeductionMinutes: 15,
    roundingUnitMinutes: 15,
    multiplier: 1.5
  });
  assert.deepEqual(result, { rawMinutes: 180, actualMinutes: 165, creditedMinutes: 240 });
});

test("does not award overtime when punch does not overlap the approved window", () => {
  const result = calculateOvertimeMinutes({
    checkInAt: new Date("2026-12-04T16:00:00Z"),
    checkOutAt: new Date("2026-12-04T17:00:00Z"),
    approvedStartAt: new Date("2026-12-04T18:00:00Z"),
    approvedEndAt: new Date("2026-12-04T20:00:00Z"),
    expectedMinutes: 120,
    breakDeductionMinutes: 0,
    roundingUnitMinutes: 1,
    multiplier: 1
  });
  assert.deepEqual(result, { rawMinutes: 0, actualMinutes: 0, creditedMinutes: 0 });
});

test("validates time windows and duration policy", () => {
  assert.throws(() => calculateOvertimeMinutes({
    checkInAt: new Date("2026-12-04T20:00:00Z"),
    checkOutAt: new Date("2026-12-04T19:00:00Z"),
    approvedStartAt: new Date("2026-12-04T18:00:00Z"),
    approvedEndAt: new Date("2026-12-04T21:00:00Z"),
    expectedMinutes: 180,
    breakDeductionMinutes: 0,
    roundingUnitMinutes: 1,
    multiplier: 1
  }));
});

test("checks geofence radius using earth-surface distance", () => {
  assert.equal(isWithinGeofence(31.2304, 121.4737, 31.2304, 121.4737, 100), true);
  assert.equal(isWithinGeofence(31.2404, 121.4737, 31.2304, 121.4737, 100), false);
  assert.equal(isWithinGeofence(100, 0, 0, 0, 100), false);
});
