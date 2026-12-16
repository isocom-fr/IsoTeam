-- Lot C, étape C2 : préférences de rédaction et d'actions sur un message.
ALTER TABLE "User" ADD COLUMN "enterSends" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "User" ADD COLUMN "quickReactions" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "User" ADD COLUMN "skinTone" TEXT;
ALTER TABLE "User" ADD COLUMN "rightClickActions" BOOLEAN NOT NULL DEFAULT false;
