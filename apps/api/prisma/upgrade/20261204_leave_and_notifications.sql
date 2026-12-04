-- Upgrade an existing Intelli Office PostgreSQL database for leave policies, annual leave and notifications.
-- Run once before deploying the matching API version. New dev databases can use pnpm db:push.

DO $$ BEGIN
  CREATE TYPE "AnnualLeaveLedgerType" AS ENUM ('CREDIT', 'RESERVE', 'RELEASE', 'DEBIT', 'ADJUST');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE "NotificationDeliveryStatus" AS ENUM ('PENDING', 'PROCESSING', 'SENT', 'FAILED', 'SKIPPED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "LeaveApplication" ADD COLUMN IF NOT EXISTS "calculation" JSONB;
ALTER TABLE "Employee" ADD COLUMN IF NOT EXISTS "wechatOpenId" TEXT;
ALTER TABLE "Employee" ADD COLUMN IF NOT EXISTS "wechatSubscribeGrantedAt" TIMESTAMP(3);
CREATE UNIQUE INDEX IF NOT EXISTS "Employee_wechatOpenId_key" ON "Employee"("wechatOpenId");

CREATE TABLE IF NOT EXISTS "LeavePolicy" (
  "id" TEXT NOT NULL, "organizationId" TEXT NOT NULL,
  "morningStartMinute" INTEGER NOT NULL DEFAULT 540, "morningEndMinute" INTEGER NOT NULL DEFAULT 720,
  "afternoonStartMinute" INTEGER NOT NULL DEFAULT 780, "afternoonEndMinute" INTEGER NOT NULL DEFAULT 1080,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LeavePolicy_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "LeavePolicy_organizationId_key" ON "LeavePolicy"("organizationId");
DO $$ BEGIN
  ALTER TABLE "LeavePolicy" ADD CONSTRAINT "LeavePolicy_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "AnnualLeaveBalance" (
  "id" TEXT NOT NULL, "employeeId" TEXT NOT NULL, "year" INTEGER NOT NULL,
  "totalMinutes" INTEGER NOT NULL DEFAULT 0, "reservedMinutes" INTEGER NOT NULL DEFAULT 0,
  "consumedMinutes" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AnnualLeaveBalance_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "AnnualLeaveBalance_employeeId_year_key" ON "AnnualLeaveBalance"("employeeId", "year");
CREATE INDEX IF NOT EXISTS "AnnualLeaveBalance_year_employeeId_idx" ON "AnnualLeaveBalance"("year", "employeeId");
DO $$ BEGIN
  ALTER TABLE "AnnualLeaveBalance" ADD CONSTRAINT "AnnualLeaveBalance_employeeId_fkey"
    FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "AnnualLeaveLedger" (
  "id" TEXT NOT NULL, "employeeId" TEXT NOT NULL, "balanceId" TEXT NOT NULL, "leaveId" TEXT,
  "type" "AnnualLeaveLedgerType" NOT NULL, "minutes" INTEGER NOT NULL, "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AnnualLeaveLedger_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "AnnualLeaveLedger_employeeId_createdAt_idx" ON "AnnualLeaveLedger"("employeeId", "createdAt");
CREATE INDEX IF NOT EXISTS "AnnualLeaveLedger_balanceId_createdAt_idx" ON "AnnualLeaveLedger"("balanceId", "createdAt");
CREATE INDEX IF NOT EXISTS "AnnualLeaveLedger_leaveId_type_idx" ON "AnnualLeaveLedger"("leaveId", "type");
DO $$ BEGIN
  ALTER TABLE "AnnualLeaveLedger" ADD CONSTRAINT "AnnualLeaveLedger_employeeId_fkey"
    FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "AnnualLeaveLedger" ADD CONSTRAINT "AnnualLeaveLedger_balanceId_fkey"
    FOREIGN KEY ("balanceId") REFERENCES "AnnualLeaveBalance"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "AnnualLeaveLedger" ADD CONSTRAINT "AnnualLeaveLedger_leaveId_fkey"
    FOREIGN KEY ("leaveId") REFERENCES "LeaveApplication"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "Notification" (
  "id" TEXT NOT NULL, "employeeId" TEXT NOT NULL, "type" TEXT NOT NULL,
  "title" TEXT NOT NULL, "content" TEXT NOT NULL, "businessType" "BusinessType",
  "businessId" TEXT, "metadata" JSONB, "readAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "Notification_employeeId_readAt_createdAt_idx" ON "Notification"("employeeId", "readAt", "createdAt");
CREATE INDEX IF NOT EXISTS "Notification_businessType_businessId_idx" ON "Notification"("businessType", "businessId");
DO $$ BEGIN
  ALTER TABLE "Notification" ADD CONSTRAINT "Notification_employeeId_fkey"
    FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "NotificationDelivery" (
  "id" TEXT NOT NULL, "notificationId" TEXT NOT NULL,
  "status" "NotificationDeliveryStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0, "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processingAt" TIMESTAMP(3), "sentAt" TIMESTAMP(3), "lastError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "NotificationDelivery_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "NotificationDelivery_status_nextAttemptAt_createdAt_idx"
  ON "NotificationDelivery"("status", "nextAttemptAt", "createdAt");
DO $$ BEGIN
  ALTER TABLE "NotificationDelivery" ADD CONSTRAINT "NotificationDelivery_notificationId_fkey"
    FOREIGN KEY ("notificationId") REFERENCES "Notification"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
