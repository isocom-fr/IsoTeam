-- Équipes privées par défaut (décision du 30/12/2026) : qui n'est pas membre d'une équipe ne la voit pas et ne télécharge rien.
ALTER TABLE "Team" ALTER COLUMN "visibility" SET DEFAULT 'PRIVATE';

-- Trace dans le journal d'administration : permet de savoir lesquelles étaient publiques, et de revenir en arrière.
INSERT INTO "AuditLog" ("id", "action", "targetType", "targetId", "targetName", "before", "after")
SELECT 'equipe-privee-' || "id", 'team.visibility', 'team', "id", "name", '"PUBLIC"'::jsonb, '"PRIVATE"'::jsonb
FROM "Team" WHERE "visibility" = 'PUBLIC';

UPDATE "Team" SET "visibility" = 'PRIVATE' WHERE "visibility" = 'PUBLIC';
