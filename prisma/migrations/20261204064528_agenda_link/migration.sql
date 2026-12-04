-- Raccourci Agenda (Google Agenda du domaine) sous Mail dans la barre latérale.
-- Décale les raccourcis suivants d'un cran ; ne touche pas un raccourci « Agenda » déjà créé à la main.
UPDATE "AppLink" SET "position" = "position" + 1 WHERE "position" >= 2
  AND NOT EXISTS (SELECT 1 FROM "AppLink" WHERE "id" = 'applink_agenda' OR "icon" = 'calendar');
INSERT INTO "AppLink" ("id", "label", "url", "icon", "position", "enabled", "createdAt")
SELECT 'applink_agenda', 'Agenda', 'https://calendar.google.com/a/iso-com.fr', 'calendar', 2, true, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "AppLink" WHERE "id" = 'applink_agenda' OR "icon" = 'calendar');
