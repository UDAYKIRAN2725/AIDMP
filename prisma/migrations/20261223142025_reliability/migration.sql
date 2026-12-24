-- AlterTable
ALTER TABLE "jobs" ADD COLUMN     "attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "pauseReason" TEXT,
ADD COLUMN     "recoveryNote" TEXT,
ADD COLUMN     "runBaselineAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "project_settings" ADD COLUMN     "maxRunMinutes" INTEGER;

-- AlterTable
ALTER TABLE "workers" ADD COLUMN     "heartbeatSec" INTEGER;
