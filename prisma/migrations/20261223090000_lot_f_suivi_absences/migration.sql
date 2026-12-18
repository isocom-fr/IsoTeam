-- Lot F : suivi explicite d'une publication, motif « Autre » et plage horaire des absences.
-- Ajouts uniquement : aucune donnée existante n'est modifiée.

-- AlterTable
ALTER TABLE "Absence" ADD COLUMN "reason" TEXT,
ADD COLUMN "startTime" TEXT,
ADD COLUMN "endTime" TEXT;

-- CreateTable
CREATE TABLE "ThreadFollow" (
    "userId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ThreadFollow_pkey" PRIMARY KEY ("userId","messageId")
);

-- CreateIndex
CREATE INDEX "ThreadFollow_messageId_idx" ON "ThreadFollow"("messageId");

-- AddForeignKey
ALTER TABLE "ThreadFollow" ADD CONSTRAINT "ThreadFollow_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ThreadFollow" ADD CONSTRAINT "ThreadFollow_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message"("id") ON DELETE CASCADE ON UPDATE CASCADE;
