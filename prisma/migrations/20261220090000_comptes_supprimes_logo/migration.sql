-- Suppression de compte (le compte reste en base pour garder ses messages et fichiers visibles)
ALTER TABLE "User" ADD COLUMN "deletedAt" TIMESTAMP(3);

-- Réglages généraux de l'application (logo de la barre du haut, …)
CREATE TABLE "AppSetting" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AppSetting_pkey" PRIMARY KEY ("key")
);
