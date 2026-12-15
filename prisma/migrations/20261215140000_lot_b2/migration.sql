-- Lot B (corrections) : épingler et masquer une conversation, durée d'un état de présence.
ALTER TABLE "ConversationMember" ADD COLUMN "pinnedAt" TIMESTAMP(3);
ALTER TABLE "ConversationMember" ADD COLUMN "hiddenAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "presenceExpiresAt" TIMESTAMP(3);
