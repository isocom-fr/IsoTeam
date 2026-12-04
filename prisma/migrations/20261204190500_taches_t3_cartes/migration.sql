-- AlterTable
ALTER TABLE "TaskCard" ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "stopwatchStartedAt" TIMESTAMP(3),
ADD COLUMN     "stopwatchTotal" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "trashedAt" TIMESTAMP(3);

