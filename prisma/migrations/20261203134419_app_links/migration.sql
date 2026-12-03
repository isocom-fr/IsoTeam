-- CreateTable
CREATE TABLE "AppLink" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "icon" TEXT NOT NULL DEFAULT 'link',
    "iconUrl" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AppLink_position_idx" ON "AppLink"("position");

-- Raccourcis par défaut (modifiables dans Administration > Barre latérale)
INSERT INTO "AppLink" ("id", "label", "url", "icon", "position", "enabled", "createdAt") VALUES
  ('applink_mail', 'Mail', 'https://mail.google.com/a/iso-com.fr', 'mail', 1, true, CURRENT_TIMESTAMP),
  ('applink_taches', 'Tâches', 'https://task.iso-com.fr', 'tasks', 2, true, CURRENT_TIMESTAMP),
  ('applink_production', 'Production', 'https://isocom26.github.io/stockbadge/?v=2', 'factory', 3, true, CURRENT_TIMESTAMP);
