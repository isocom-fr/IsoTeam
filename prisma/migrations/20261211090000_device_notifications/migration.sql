-- AlterTable
ALTER TABLE "User" ADD COLUMN "notifTab" BOOLEAN;

-- CreateTable
CREATE TABLE "DevicePolicy" (
    "channel" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "defaultOn" BOOLEAN NOT NULL DEFAULT true,
    "locked" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "DevicePolicy_pkey" PRIMARY KEY ("channel")
);
