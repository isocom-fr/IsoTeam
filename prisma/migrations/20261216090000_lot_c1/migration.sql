-- Lot C, étape C1 : liste des conversations et des canaux.

-- Réglages personnels de la liste
ALTER TABLE "User" ADD COLUMN "listMutedSection" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "User" ADD COLUMN "listPreview" BOOLEAN NOT NULL DEFAULT true;

-- Équipe masquée
ALTER TABLE "Membership" ADD COLUMN "hidden" BOOLEAN NOT NULL DEFAULT false;

-- Sections personnelles
CREATE TABLE "ConversationSection" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ConversationSection_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ConversationSection_userId_position_idx" ON "ConversationSection"("userId", "position");
ALTER TABLE "ConversationSection" ADD CONSTRAINT "ConversationSection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ConversationMember" ADD COLUMN "sectionId" TEXT;
CREATE INDEX "ConversationMember_sectionId_idx" ON "ConversationMember"("sectionId");
ALTER TABLE "ConversationMember" ADD CONSTRAINT "ConversationMember_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "ConversationSection"("id") ON DELETE SET NULL ON UPDATE CASCADE;
