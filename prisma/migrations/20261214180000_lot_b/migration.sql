-- Lot B : présence, prise en main, résumé hebdomadaire, sourdine, « en train d'écrire », rappels, suivi des fils, rappel d'échéance.
ALTER TABLE "User" ADD COLUMN "presence" TEXT;
ALTER TABLE "User" ADD COLUMN "onboardedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "weeklyDigest" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "User" ADD COLUMN "weeklyDigestAt" TIMESTAMP(3);

-- Les comptes existants ne revoient pas la prise en main (elle reste accessible depuis Mon compte).
UPDATE "User" SET "onboardedAt" = CURRENT_TIMESTAMP;

ALTER TABLE "ConversationMember" ADD COLUMN "mutedAt" TIMESTAMP(3);
ALTER TABLE "ConversationMember" ADD COLUMN "typingAt" TIMESTAMP(3);
ALTER TABLE "ChannelState" ADD COLUMN "muted" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "TaskCard" ADD COLUMN "dueRemindedAt" TIMESTAMP(3);

CREATE TABLE "Reminder" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "messageId" TEXT,
    "chatMessageId" TEXT,
    "remindAt" TIMESTAMP(3) NOT NULL,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Reminder_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Reminder_sentAt_remindAt_idx" ON "Reminder"("sentAt", "remindAt");
CREATE INDEX "Reminder_userId_sentAt_idx" ON "Reminder"("userId", "sentAt");
ALTER TABLE "Reminder" ADD CONSTRAINT "Reminder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Reminder" ADD CONSTRAINT "Reminder_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Reminder" ADD CONSTRAINT "Reminder_chatMessageId_fkey" FOREIGN KEY ("chatMessageId") REFERENCES "ChatMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ThreadMute" (
    "userId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ThreadMute_pkey" PRIMARY KEY ("userId","messageId")
);
CREATE INDEX "ThreadMute_messageId_idx" ON "ThreadMute"("messageId");
ALTER TABLE "ThreadMute" ADD CONSTRAINT "ThreadMute_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ThreadMute" ADD CONSTRAINT "ThreadMute_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message"("id") ON DELETE CASCADE ON UPDATE CASCADE;
