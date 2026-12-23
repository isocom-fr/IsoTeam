-- Lot K (audit du 23/12/2026)

-- Sessions révocables : version des sessions par compte (changement de mot de passe, « Déconnecter partout »).
ALTER TABLE "User" ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0;

-- Recherche « contient » indexée par trigrammes (messages, fichiers, tâches, mentions).
-- L'extension pg_trgm est fournie par Cloud SQL ; si le compte n'a pas le droit de la créer, la migration
-- passe quand même (les recherches restent correctes, seulement sans index).
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_trgm;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'pg_trgm indisponible : index de recherche non créés';
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm') THEN
    CREATE INDEX IF NOT EXISTS "Message_searchText_trgm" ON "Message" USING GIN ("searchText" gin_trgm_ops);
    CREATE INDEX IF NOT EXISTS "ChatMessage_searchText_trgm" ON "ChatMessage" USING GIN ("searchText" gin_trgm_ops);
    CREATE INDEX IF NOT EXISTS "File_searchText_trgm" ON "File" USING GIN ("searchText" gin_trgm_ops);
    CREATE INDEX IF NOT EXISTS "ChatFile_searchText_trgm" ON "ChatFile" USING GIN ("searchText" gin_trgm_ops);
    CREATE INDEX IF NOT EXISTS "TaskCard_searchText_trgm" ON "TaskCard" USING GIN ("searchText" gin_trgm_ops);
    CREATE INDEX IF NOT EXISTS "TaskComment_searchText_trgm" ON "TaskComment" USING GIN ("searchText" gin_trgm_ops);
    CREATE INDEX IF NOT EXISTS "TaskChecklistItem_searchText_trgm" ON "TaskChecklistItem" USING GIN ("searchText" gin_trgm_ops);
  END IF;
END $$;

-- « … est en train d'écrire » (toutes les 3 s) ne change plus la version de la conversation : sinon chaque membre
-- rechargeait sa page, où qu'il soit. La frappe est suivie seulement dans la conversation ouverte (lib/changes.ts).
CREATE OR REPLACE FUNCTION "iso_bump_conversation"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE "Conversation" SET "changeSeq" = nextval('iso_change_seq') WHERE "id" = NEW."conversationId";
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE "Conversation" SET "changeSeq" = nextval('iso_change_seq') WHERE "id" = OLD."conversationId";
  ELSE
    IF TG_TABLE_NAME = 'ConversationMember' AND (to_jsonb(NEW) - 'typingAt') = (to_jsonb(OLD) - 'typingAt') THEN
      RETURN NULL;
    END IF;
    UPDATE "Conversation" SET "changeSeq" = nextval('iso_change_seq') WHERE "id" IN (OLD."conversationId", NEW."conversationId");
  END IF;
  RETURN NULL;
END $$;
