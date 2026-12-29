-- Lot M : corrections de l'audit du 28/12/2026. Colonnes nouvelles toutes facultatives : l'ancien code continue de
-- fonctionner entre l'application de cette migration et la mise en ligne.

-- 1. Colonnes et table
ALTER TABLE "Message" ADD COLUMN "sourceChannelId" TEXT, ADD COLUMN "clientKey" TEXT;
ALTER TABLE "ChatMessage" ADD COLUMN "sourceChannelId" TEXT, ADD COLUMN "clientKey" TEXT;
ALTER TABLE "TaskCard" ADD COLUMN "sourceChannelId" TEXT;
ALTER TABLE "EmailOutbox" ADD COLUMN "sourceId" TEXT, ADD COLUMN "onlyIfAway" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "McpToken" ADD COLUMN "rotatedAt" TIMESTAMP(3);

CREATE TABLE "PendingPush" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "note" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sendAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PendingPush_pkey" PRIMARY KEY ("id")
);

-- 2. Index
CREATE UNIQUE INDEX "Message_authorId_clientKey_key" ON "Message"("authorId", "clientKey");
CREATE UNIQUE INDEX "ChatMessage_authorId_clientKey_key" ON "ChatMessage"("authorId", "clientKey");
CREATE INDEX "File_messageId_idx" ON "File"("messageId");
CREATE INDEX "PendingPush_sendAt_idx" ON "PendingPush"("sendAt");
CREATE INDEX "PendingPush_userId_idx" ON "PendingPush"("userId");
ALTER TABLE "PendingPush" ADD CONSTRAINT "PendingPush_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 3. Cartes créées depuis un message de canal : canal d'origine retrouvé par le lien (les cartes d'un message effacé restent sans).
UPDATE "TaskCard" t SET "sourceChannelId" = m."channelId"
FROM "Message" m
WHERE t."sourceUrl" LIKE '/t/%/fil/%' AND m."id" = substring(t."sourceUrl" from '/fil/([a-z0-9]+)');

-- 4. Déclencheurs « par ordre » au lieu de « par ligne » : fusionner ou supprimer un canal de 20 000 messages mettait
--    à jour le canal 20 000 fois.
DROP TRIGGER "Message_bump" ON "Message";
DROP TRIGGER "ChatMessage_bump" ON "ChatMessage";
DROP TRIGGER message_touch_root ON "Message";

CREATE FUNCTION "iso_bump_messages"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE "Channel" SET "changeSeq" = nextval('iso_change_seq') WHERE "id" IN (SELECT DISTINCT "channelId" FROM apres);
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE "Channel" SET "changeSeq" = nextval('iso_change_seq') WHERE "id" IN (SELECT DISTINCT "channelId" FROM avant);
  ELSE
    UPDATE "Channel" SET "changeSeq" = nextval('iso_change_seq') WHERE "id" IN (SELECT "channelId" FROM avant UNION SELECT "channelId" FROM apres);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER "Message_bump_ins" AFTER INSERT ON "Message" REFERENCING NEW TABLE AS apres FOR EACH STATEMENT EXECUTE FUNCTION "iso_bump_messages"();
CREATE TRIGGER "Message_bump_upd" AFTER UPDATE ON "Message" REFERENCING OLD TABLE AS avant NEW TABLE AS apres FOR EACH STATEMENT EXECUTE FUNCTION "iso_bump_messages"();
CREATE TRIGGER "Message_bump_del" AFTER DELETE ON "Message" REFERENCING OLD TABLE AS avant FOR EACH STATEMENT EXECUTE FUNCTION "iso_bump_messages"();

CREATE FUNCTION "iso_bump_chat_messages"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE "Conversation" SET "changeSeq" = nextval('iso_change_seq') WHERE "id" IN (SELECT DISTINCT "conversationId" FROM apres);
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE "Conversation" SET "changeSeq" = nextval('iso_change_seq') WHERE "id" IN (SELECT DISTINCT "conversationId" FROM avant);
  ELSE
    UPDATE "Conversation" SET "changeSeq" = nextval('iso_change_seq') WHERE "id" IN (SELECT "conversationId" FROM avant UNION SELECT "conversationId" FROM apres);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER "ChatMessage_bump_ins" AFTER INSERT ON "ChatMessage" REFERENCING NEW TABLE AS apres FOR EACH STATEMENT EXECUTE FUNCTION "iso_bump_chat_messages"();
CREATE TRIGGER "ChatMessage_bump_upd" AFTER UPDATE ON "ChatMessage" REFERENCING OLD TABLE AS avant NEW TABLE AS apres FOR EACH STATEMENT EXECUTE FUNCTION "iso_bump_chat_messages"();
CREATE TRIGGER "ChatMessage_bump_del" AFTER DELETE ON "ChatMessage" REFERENCING OLD TABLE AS avant FOR EACH STATEMENT EXECUTE FUNCTION "iso_bump_chat_messages"();

-- Dernière activité des publications dont une réponse a été ajoutée, modifiée, supprimée, restaurée ou déplacée.
CREATE FUNCTION "iso_touch_roots"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE roots TEXT[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT array_agg(DISTINCT "parentId") INTO roots FROM apres WHERE "parentId" IS NOT NULL;
  ELSIF TG_OP = 'DELETE' THEN
    SELECT array_agg(DISTINCT "parentId") INTO roots FROM avant WHERE "parentId" IS NOT NULL;
  ELSE
    SELECT array_agg(DISTINCT x.p) INTO roots FROM (
      SELECT unnest(ARRAY[a."parentId", b."parentId"]) AS p
      FROM avant a JOIN apres b ON b."id" = a."id"
      WHERE (a."deletedAt", a."editedAt", a."parentId") IS DISTINCT FROM (b."deletedAt", b."editedAt", b."parentId")
    ) x WHERE x.p IS NOT NULL;
  END IF;
  IF roots IS NOT NULL THEN
    UPDATE "Message" r SET "lastActivityAt" = GREATEST(
      r."createdAt",
      COALESCE((SELECT max(COALESCE(m."editedAt", m."createdAt")) FROM "Message" m WHERE m."parentId" = r."id" AND m."deletedAt" IS NULL), r."createdAt")
    ) WHERE r."id" = ANY(roots);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER message_touch_root_ins AFTER INSERT ON "Message" REFERENCING NEW TABLE AS apres FOR EACH STATEMENT EXECUTE FUNCTION "iso_touch_roots"();
CREATE TRIGGER message_touch_root_upd AFTER UPDATE ON "Message" REFERENCING OLD TABLE AS avant NEW TABLE AS apres FOR EACH STATEMENT EXECUTE FUNCTION "iso_touch_roots"();
CREATE TRIGGER message_touch_root_del AFTER DELETE ON "Message" REFERENCING OLD TABLE AS avant FOR EACH STATEMENT EXECUTE FUNCTION "iso_touch_roots"();
DROP FUNCTION isoteams_message_touch_root();
DROP FUNCTION isoteams_refresh_thread(TEXT);

-- 5. Sondages, votes et « J'ai lu » : visibles aussitôt chez les autres.
CREATE FUNCTION "iso_bump_of_message"(mid TEXT, cid TEXT) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF mid IS NOT NULL THEN
    UPDATE "Channel" SET "changeSeq" = nextval('iso_change_seq') WHERE "id" = (SELECT "channelId" FROM "Message" WHERE "id" = mid);
  END IF;
  IF cid IS NOT NULL THEN
    UPDATE "Conversation" SET "changeSeq" = nextval('iso_change_seq') WHERE "id" = (SELECT "conversationId" FROM "ChatMessage" WHERE "id" = cid);
  END IF;
END $$;

CREATE FUNCTION "iso_bump_poll"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM "iso_bump_of_message"(NEW."messageId", NEW."chatMessageId");
  RETURN NULL;
END $$;
CREATE TRIGGER "Poll_bump" AFTER INSERT OR UPDATE ON "Poll" FOR EACH ROW EXECUTE FUNCTION "iso_bump_poll"();

CREATE FUNCTION "iso_bump_poll_vote"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p RECORD;
BEGIN
  SELECT "messageId", "chatMessageId" INTO p FROM "Poll" WHERE "id" = CASE WHEN TG_OP = 'DELETE' THEN OLD."pollId" ELSE NEW."pollId" END;
  IF FOUND THEN PERFORM "iso_bump_of_message"(p."messageId", p."chatMessageId"); END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER "PollVote_bump" AFTER INSERT OR UPDATE OR DELETE ON "PollVote" FOR EACH ROW EXECUTE FUNCTION "iso_bump_poll_vote"();

CREATE FUNCTION "iso_bump_ack"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM "iso_bump_of_message"(NEW."messageId", NULL);
  RETURN NULL;
END $$;
CREATE TRIGGER "MessageAck_bump" AFTER INSERT ON "MessageAck" FOR EACH ROW EXECUTE FUNCTION "iso_bump_ack"();

-- Recherche : le titre d'une annonce n'était pas cherché (seuls l'objet et le texte l'étaient). La colonne est calculée
-- par la base : elle est recréée, avec son index quand pg_trgm est présent.
DROP INDEX IF EXISTS "Message_searchText_trgm";
ALTER TABLE "Message" DROP COLUMN "searchText";
ALTER TABLE "Message" ADD COLUMN "searchText" TEXT GENERATED ALWAYS AS (isoteams_norm(COALESCE("headline", '') || ' ' || COALESCE("subheadline", '') || ' ' || COALESCE("subject", '') || ' ' || "body")) STORED;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm') THEN
    CREATE INDEX IF NOT EXISTS "Message_searchText_trgm" ON "Message" USING GIN ("searchText" gin_trgm_ops);
  END IF;
END $$;

-- Journal des agents IA : nom du jeton gardé avec l'appel (le jeton est purgé après 30 jours, le journal après 12 mois).
ALTER TABLE "McpAuditLog" ADD COLUMN "tokenName" TEXT;
UPDATE "McpAuditLog" l SET "tokenName" = t."name" FROM "McpToken" t WHERE t."id" = l."tokenId";

-- Suivi d'un canal : date de début, pour ne pas remonter les anciennes publications dans Activité.
ALTER TABLE "ChannelState" ADD COLUMN "followedAt" TIMESTAMP(3);
