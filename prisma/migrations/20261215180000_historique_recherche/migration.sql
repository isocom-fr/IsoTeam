-- Lot A : historique complet et recherche insensible aux accents (sans extension Postgres).

-- 1. Dernière activité d'une publication racine (dernière réponse visible, ou création), tenue à jour par déclencheur.
ALTER TABLE "Message" ADD COLUMN "lastActivityAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE "Message" r SET "lastActivityAt" = GREATEST(
  r."createdAt",
  COALESCE((SELECT max(COALESCE(m."editedAt", m."createdAt")) FROM "Message" m WHERE m."parentId" = r.id AND m."deletedAt" IS NULL), r."createdAt")
);

CREATE INDEX "Message_channelId_parentId_lastActivityAt_id_idx" ON "Message"("channelId", "parentId", "lastActivityAt", "id");

CREATE OR REPLACE FUNCTION isoteams_refresh_thread(root TEXT) RETURNS void LANGUAGE sql AS $$
  UPDATE "Message" r SET "lastActivityAt" = GREATEST(
    r."createdAt",
    COALESCE((SELECT max(COALESCE(m."editedAt", m."createdAt")) FROM "Message" m WHERE m."parentId" = r.id AND m."deletedAt" IS NULL), r."createdAt")
  ) WHERE r.id = root;
$$;

-- Publication racine créée : son activité part de sa date de création (utile pour un import daté).
CREATE OR REPLACE FUNCTION isoteams_message_before_insert() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."parentId" IS NULL THEN NEW."lastActivityAt" := NEW."createdAt"; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER message_before_insert BEFORE INSERT ON "Message" FOR EACH ROW EXECUTE FUNCTION isoteams_message_before_insert();

-- Réponse ajoutée, modifiée, supprimée, restaurée ou déplacée : la publication racine est recalculée.
CREATE OR REPLACE FUNCTION isoteams_message_touch_root() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'DELETE' AND NEW."parentId" IS NOT NULL THEN PERFORM isoteams_refresh_thread(NEW."parentId"); END IF;
  IF TG_OP <> 'INSERT' AND OLD."parentId" IS NOT NULL AND (TG_OP = 'DELETE' OR OLD."parentId" IS DISTINCT FROM NEW."parentId") THEN
    PERFORM isoteams_refresh_thread(OLD."parentId");
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER message_touch_root AFTER INSERT OR DELETE OR UPDATE OF "deletedAt", "editedAt", "parentId" ON "Message"
  FOR EACH ROW EXECUTE FUNCTION isoteams_message_touch_root();

-- 2. Recherche : texte normalisé (minuscules, sans accents), calculé par Postgres dans des colonnes générées.
CREATE OR REPLACE FUNCTION isoteams_norm(t TEXT) RETURNS TEXT LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT translate(lower(t), 'àáâãäåçèéêëìíîïñòóôõöùúûüýÿāăąćĉċčďēĕėęěĝğġģĥĩīĭįĵķĺļľńņňōŏőŕŗřśŝşšţťũūŭůűųŵŷźżžơưǎǐǒǔǖǘǚǜǟǡǧǩǫǭǰǵǹǻȁȃȅȇȉȋȍȏȑȓȕȗșțȟȧȩȫȭȯȱȳøłđħıŧ', 'aaaaaaceeeeiiiinooooouuuuyyaaaccccdeeeeegggghiiiijklllnnnooorrrssssttuuuuuuwyzzzouaiouuuuuaagkoojgnaaaeeiioorruusthaeooooyoldhit')
$$;

ALTER TABLE "Message" ADD COLUMN "searchText" TEXT GENERATED ALWAYS AS (isoteams_norm(COALESCE("subject", '') || ' ' || "body")) STORED;
ALTER TABLE "ChatMessage" ADD COLUMN "searchText" TEXT GENERATED ALWAYS AS (isoteams_norm("body")) STORED;
ALTER TABLE "File" ADD COLUMN "searchText" TEXT GENERATED ALWAYS AS (isoteams_norm("name")) STORED;
ALTER TABLE "ChatFile" ADD COLUMN "searchText" TEXT GENERATED ALWAYS AS (isoteams_norm("name")) STORED;
ALTER TABLE "TaskCard" ADD COLUMN "searchText" TEXT GENERATED ALWAYS AS (isoteams_norm("name" || ' ' || COALESCE("description", ''))) STORED;
ALTER TABLE "TaskComment" ADD COLUMN "searchText" TEXT GENERATED ALWAYS AS (isoteams_norm("text")) STORED;
ALTER TABLE "TaskChecklistItem" ADD COLUMN "searchText" TEXT GENERATED ALWAYS AS (isoteams_norm("name")) STORED;
