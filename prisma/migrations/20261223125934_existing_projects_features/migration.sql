-- CreateEnum
CREATE TYPE "ProjectKind" AS ENUM ('NEW_PRODUCT', 'EXISTING');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "JobType" ADD VALUE 'ANALYZE_REPO';
ALTER TYPE "JobType" ADD VALUE 'FEATURE';
ALTER TYPE "JobType" ADD VALUE 'BUGFIX';

-- AlterTable
ALTER TABLE "jobs" ADD COLUMN     "branchName" TEXT,
ADD COLUMN     "prUrl" TEXT,
ADD COLUMN     "title" TEXT;

-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "kind" "ProjectKind" NOT NULL DEFAULT 'NEW_PRODUCT';

-- CreateTable
CREATE TABLE "project_profiles" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "summary" TEXT NOT NULL,
    "techStack" TEXT,
    "structure" TEXT,
    "conventions" TEXT,
    "buildCommand" TEXT,
    "testCommand" TEXT,
    "runCommand" TEXT,
    "defaultBranch" TEXT,
    "analyzedByJobId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "project_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "project_profiles_projectId_key" ON "project_profiles"("projectId");

-- AddForeignKey
ALTER TABLE "project_profiles" ADD CONSTRAINT "project_profiles_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
