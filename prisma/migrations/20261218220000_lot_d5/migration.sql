-- Lot D5 : « Afficher les noms d'application » dans la barre de gauche (désactivé par défaut, comme dans Teams).
ALTER TABLE "User" ADD COLUMN "showAppNames" BOOLEAN NOT NULL DEFAULT false;
