-- Lot L2 : blocs de l'Accueil choisis par chaque personne (ordre et blocs masqués).
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "homeLayout" JSONB;
