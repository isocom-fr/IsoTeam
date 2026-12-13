-- Favoris, canaux masqués et dernière lecture par personne et par canal (lot 1 « navigation façon Teams »).
CREATE TABLE "ChannelState" (
    "userId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "favoriteAt" TIMESTAMP(3),
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "lastReadAt" TIMESTAMP(3),

    CONSTRAINT "ChannelState_pkey" PRIMARY KEY ("userId","channelId")
);

CREATE INDEX "ChannelState_channelId_idx" ON "ChannelState"("channelId");

ALTER TABLE "ChannelState" ADD CONSTRAINT "ChannelState_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ChannelState" ADD CONSTRAINT "ChannelState_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "Channel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Au déploiement, tous les canaux existants sont considérés comme lus par leurs membres (pas d'avalanche de gras).
INSERT INTO "ChannelState" ("userId", "channelId", "lastReadAt")
SELECT m."userId", c."id", CURRENT_TIMESTAMP
FROM "Membership" m
JOIN "Channel" c ON c."teamId" = m."teamId"
ON CONFLICT DO NOTHING;
