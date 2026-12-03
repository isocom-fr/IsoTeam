-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "movedFrom" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "emailOnChat" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "emailOnMention" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "emailOnReply" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "emailOnTeamAdded" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "ChannelAlias" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChannelAlias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailOutbox" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "html" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "dedupeKey" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),

    CONSTRAINT "EmailOutbox_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ChannelAlias_teamId_slug_key" ON "ChannelAlias"("teamId", "slug");

-- CreateIndex
CREATE INDEX "EmailOutbox_sentAt_nextAttemptAt_idx" ON "EmailOutbox"("sentAt", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "EmailOutbox_userId_kind_dedupeKey_createdAt_idx" ON "EmailOutbox"("userId", "kind", "dedupeKey", "createdAt");

-- AddForeignKey
ALTER TABLE "ChannelAlias" ADD CONSTRAINT "ChannelAlias_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "Channel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
