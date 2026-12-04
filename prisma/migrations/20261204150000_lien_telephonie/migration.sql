-- Raccourci Téléphonie (3CX) dans la barre latérale, modifiable ensuite dans Administration > Barre latérale.
INSERT INTO "AppLink" ("id", "label", "url", "icon", "position", "enabled", "createdAt")
SELECT 'lien-telephonie-3cx', 'Téléphonie', 'https://3cx-isocom.intuidis.com:5001/', 'phone', 5, true, now()
WHERE NOT EXISTS (SELECT 1 FROM "AppLink" WHERE "url" LIKE 'https://3cx-isocom.intuidis.com%');
