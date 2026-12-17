-- Publications « À lire et confirmer » : bouton « J'ai lu », suivi des confirmations, rappels automatiques
ALTER TABLE "Message" ADD COLUMN "ackRequired" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Message" ADD COLUMN "ackReminders" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Message" ADD COLUMN "ackRemindedAt" TIMESTAMP(3);

CREATE TABLE "MessageAck" (
    "messageId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MessageAck_pkey" PRIMARY KEY ("messageId","userId")
);
CREATE INDEX "MessageAck_userId_idx" ON "MessageAck"("userId");
CREATE INDEX "Message_ackRequired_idx" ON "Message"("ackRequired") WHERE "ackRequired";
ALTER TABLE "MessageAck" ADD CONSTRAINT "MessageAck_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MessageAck" ADD CONSTRAINT "MessageAck_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
