-- Photos de profil des personnes et images des équipes (facultatives : à défaut, initiales sur fond de couleur).
ALTER TABLE "User" ADD COLUMN "photoKey" TEXT, ADD COLUMN "photoAt" TIMESTAMP(3);
ALTER TABLE "Team" ADD COLUMN "photoKey" TEXT, ADD COLUMN "photoAt" TIMESTAMP(3);
