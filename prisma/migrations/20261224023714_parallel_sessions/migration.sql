-- CreateEnum
CREATE TYPE "JobPriority" AS ENUM ('NORMAL', 'HIGH');

-- AlterTable
ALTER TABLE "jobs" ADD COLUMN     "priority" "JobPriority" NOT NULL DEFAULT 'NORMAL';

-- AlterTable
ALTER TABLE "workers" ADD COLUMN     "projectId" UUID;

-- CreateIndex
CREATE INDEX "workers_projectId_idx" ON "workers"("projectId");

-- AddForeignKey
ALTER TABLE "workers" ADD CONSTRAINT "workers_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;
