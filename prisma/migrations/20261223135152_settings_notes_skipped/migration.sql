-- CreateEnum
CREATE TYPE "AutonomyLevel" AS ENUM ('CAUTIOUS', 'STANDARD', 'HANDS_OFF');

-- AlterEnum
ALTER TYPE "TaskStatus" ADD VALUE 'SKIPPED';

-- CreateTable
CREATE TABLE "project_settings" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "autonomy" "AutonomyLevel" NOT NULL DEFAULT 'STANDARD',
    "maxFixAttempts" INTEGER NOT NULL DEFAULT 2,
    "featureBranchPrefix" TEXT NOT NULL DEFAULT 'feature',
    "bugfixBranchPrefix" TEXT NOT NULL DEFAULT 'fix',
    "baseBranch" TEXT,
    "guidelines" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "project_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notes" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "taskId" UUID,
    "authorType" "ActorType" NOT NULL,
    "authorName" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "deliveredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "project_settings_projectId_key" ON "project_settings"("projectId");

-- CreateIndex
CREATE INDEX "notes_projectId_createdAt_idx" ON "notes"("projectId", "createdAt");

-- CreateIndex
CREATE INDEX "notes_taskId_createdAt_idx" ON "notes"("taskId", "createdAt");

-- CreateIndex
CREATE INDEX "notes_projectId_authorType_deliveredAt_idx" ON "notes"("projectId", "authorType", "deliveredAt");

-- AddForeignKey
ALTER TABLE "project_settings" ADD CONSTRAINT "project_settings_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notes" ADD CONSTRAINT "notes_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notes" ADD CONSTRAINT "notes_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
