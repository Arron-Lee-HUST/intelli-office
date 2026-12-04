export type BusinessType = "OVERTIME" | "LEAVE";
export type LeaveType = "ANNUAL" | "SICK" | "PERSONAL" | "COMP_TIME";
export type ApplicationStatus = "PENDING" | "APPROVED" | "REJECTED" | "WITHDRAWN" | "COMPLETED" | "REVIEW_REQUIRED";
export interface CompTimeBalance { totalMinutes: number; reservedMinutes: number; consumedMinutes: number; availableMinutes: number; }
export interface OvertimeSummary { id: string; startAt: string; endAt: string; expectedMinutes: number; actualMinutes: number | null; status: ApplicationStatus; }
