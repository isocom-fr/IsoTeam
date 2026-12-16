-- Lot C, étape C3 : canaux et groupes.

-- Annonces et publication dans plusieurs canaux
ALTER TABLE "Message" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'post';
ALTER TABLE "Message" ADD COLUMN "headline" TEXT;
ALTER TABLE "Message" ADD COLUMN "subheadline" TEXT;
ALTER TABLE "Message" ADD COLUMN "bannerColor" TEXT;
ALTER TABLE "Message" ADD COLUMN "bannerFileId" TEXT;
ALTER TABLE "Message" ADD COLUMN "crossPostId" TEXT;
CREATE INDEX "Message_crossPostId_idx" ON "Message"("crossPostId");

-- Canal modéré
ALTER TABLE "Channel" ADD COLUMN "postPolicy" TEXT NOT NULL DEFAULT 'all';
ALTER TABLE "Channel" ADD COLUMN "replyPolicy" TEXT NOT NULL DEFAULT 'all';

-- Notifications du canal à 3 niveaux (+ désactivé) : suivi → publications, sourdine → mentions
ALTER TABLE "ChannelState" ADD COLUMN "notifLevel" TEXT NOT NULL DEFAULT 'mentions';
INSERT INTO "ChannelState" ("userId", "channelId", "notifLevel")
  SELECT "userId", "channelId", 'posts' FROM "ChannelFollow"
  ON CONFLICT ("userId", "channelId") DO UPDATE SET "notifLevel" = 'posts';

-- Ordre des publications
ALTER TABLE "User" ADD COLUMN "channelOldestFirst" BOOLEAN NOT NULL DEFAULT false;

-- Messages système et historique partagé dans les groupes
ALTER TABLE "ChatMessage" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'message';
ALTER TABLE "ConversationMember" ADD COLUMN "historyFrom" TIMESTAMP(3);

-- Liens partagés
CREATE TABLE "MessageLink" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "title" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MessageLink_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "MessageLink_channelId_createdAt_idx" ON "MessageLink"("channelId", "createdAt");
CREATE INDEX "MessageLink_messageId_idx" ON "MessageLink"("messageId");
ALTER TABLE "MessageLink" ADD CONSTRAINT "MessageLink_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MessageLink" ADD CONSTRAINT "MessageLink_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "Channel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Journal des membres d'une équipe
CREATE TABLE "TeamEvent" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "actorId" TEXT,
    "targetId" TEXT,
    "kind" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TeamEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "TeamEvent_teamId_createdAt_idx" ON "TeamEvent"("teamId", "createdAt");
ALTER TABLE "TeamEvent" ADD CONSTRAINT "TeamEvent_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TeamEvent" ADD CONSTRAINT "TeamEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TeamEvent" ADD CONSTRAINT "TeamEvent_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
