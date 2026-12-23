-- Lot G : choix des agendas affichés dans « Mes événements à venir » (Accueil). Ajout seulement.

-- AlterTable
ALTER TABLE "User" ADD COLUMN "homeHiddenCalendars" TEXT[] DEFAULT ARRAY[]::TEXT[];
