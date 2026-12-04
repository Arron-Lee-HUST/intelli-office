export interface OvertimeCalculationInput {
  checkInAt: Date;
  checkOutAt: Date;
  approvedStartAt: Date;
  approvedEndAt: Date;
  expectedMinutes: number;
  breakDeductionMinutes: number;
  roundingUnitMinutes: number;
  multiplier: number;
}
export interface OvertimeCalculation {
  rawMinutes: number;
  actualMinutes: number;
  creditedMinutes: number;
}
export function calculateOvertimeMinutes(input: OvertimeCalculationInput): OvertimeCalculation {
  const { checkInAt, checkOutAt, approvedStartAt, approvedEndAt } = input;
  const values = [checkInAt, checkOutAt, approvedStartAt, approvedEndAt];
  if (values.some(value => !(value instanceof Date) || !Number.isFinite(value.getTime()))) throw new Error("无效的加班时间");
  if (checkOutAt <= checkInAt || approvedEndAt <= approvedStartAt) throw new Error("结束时间必须晚于开始时间");
  if (!Number.isInteger(input.expectedMinutes) || input.expectedMinutes <= 0) throw new Error("预计加班时长无效");
  if (!Number.isInteger(input.breakDeductionMinutes) || input.breakDeductionMinutes < 0) throw new Error("休息扣除分钟无效");
  if (!Number.isInteger(input.roundingUnitMinutes) || input.roundingUnitMinutes < 1) throw new Error("取整单位必须为正整数");
  if (!Number.isFinite(input.multiplier) || input.multiplier <= 0 || input.multiplier > 5) throw new Error("加班倍率必须在 0 到 5 之间");
  const start = Math.max(checkInAt.getTime(), approvedStartAt.getTime());
  const end = Math.min(checkOutAt.getTime(), approvedEndAt.getTime());
  const rawMinutes = Math.min(input.expectedMinutes, Math.max(0, Math.floor((end - start) / 60000)));
  const actualMinutes = Math.max(0, rawMinutes - input.breakDeductionMinutes);
  const multiplied = actualMinutes * input.multiplier;
  const creditedMinutes = Math.floor(multiplied / input.roundingUnitMinutes) * input.roundingUnitMinutes;
  return { rawMinutes, actualMinutes, creditedMinutes };
}

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const dLat = radians(lat2 - lat1);
  const dLon = radians(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function isWithinGeofence(latitude: number, longitude: number, centerLatitude: number, centerLongitude: number, radiusMeters: number): boolean {
  const coordinates = [latitude, longitude, centerLatitude, centerLongitude];
  if (coordinates.some(value => !Number.isFinite(value)) || Math.abs(latitude) > 90 || Math.abs(centerLatitude) > 90 || Math.abs(longitude) > 180 || Math.abs(centerLongitude) > 180 || !Number.isFinite(radiusMeters) || radiusMeters <= 0) return false;
  return haversineMeters(latitude, longitude, centerLatitude, centerLongitude) <= radiusMeters;
}
