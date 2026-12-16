-- Lot C, étape C4 : notifications, recherche, profil et réglages.
ALTER TABLE "User" ADD COLUMN "notifPreview" BOOLEAN;
ALTER TABLE "User" ADD COLUMN "notifPausedUntil" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "notifSound" TEXT NOT NULL DEFAULT 'carillon';
ALTER TABLE "User" ADD COLUMN "tabFlash" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "User" ADD COLUMN "statusShowOnWrite" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN "managerId" TEXT;
ALTER TABLE "User" ADD COLUMN "department" TEXT;
ALTER TABLE "User" ADD COLUMN "density" TEXT NOT NULL DEFAULT 'confortable';
ALTER TABLE "User" ADD CONSTRAINT "User_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "targetType" TEXT,
    "targetId" TEXT,
    "targetName" TEXT,
    "before" JSONB,
    "after" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");
CREATE INDEX "AuditLog_actorId_createdAt_idx" ON "AuditLog"("actorId", "createdAt");
CREATE INDEX "AuditLog_action_createdAt_idx" ON "AuditLog"("action", "createdAt");
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
