-- Lot D4 : à l'ouverture d'une conversation (dernier message lu ou plus récent) ; suivi automatique des fils.
ALTER TABLE "User" ADD COLUMN "openAt" TEXT NOT NULL DEFAULT 'lastRead';
ALTER TABLE "User" ADD COLUMN "followStarted" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "User" ADD COLUMN "followReplied" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "User" ADD COLUMN "followMentioned" BOOLEAN NOT NULL DEFAULT true;
