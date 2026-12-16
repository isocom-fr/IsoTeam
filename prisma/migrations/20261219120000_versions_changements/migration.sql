-- Audit C6 : numéro de version par conversation et par canal, tenu par des déclencheurs.
-- Le résumé des changements (/api/changements) lit ces numéros au lieu de compter tous les messages.
-- Fonctions PL/pgSQL standard : aucune extension.

CREATE SEQUENCE "iso_change_seq";

ALTER TABLE "Conversation" ADD COLUMN "changeSeq" BIGINT NOT NULL DEFAULT nextval('iso_change_seq');
ALTER TABLE "Channel" ADD COLUMN "changeSeq" BIGINT NOT NULL DEFAULT nextval('iso_change_seq');

-- Toute modification de la ligne elle-même (titre, image, nom, règles, visibilité) avance la version.
CREATE FUNCTION "iso_bump_self"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."changeSeq" = OLD."changeSeq" THEN
    NEW."changeSeq" := nextval('iso_change_seq');
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "Conversation_bump_self" BEFORE UPDATE ON "Conversation" FOR EACH ROW EXECUTE FUNCTION "iso_bump_self"();
CREATE TRIGGER "Channel_bump_self" BEFORE UPDATE ON "Channel" FOR EACH ROW EXECUTE FUNCTION "iso_bump_self"();

-- Messages et membres d'une conversation (colonne conversationId).
CREATE FUNCTION "iso_bump_conversation"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE "Conversation" SET "changeSeq" = nextval('iso_change_seq') WHERE "id" = NEW."conversationId";
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE "Conversation" SET "changeSeq" = nextval('iso_change_seq') WHERE "id" = OLD."conversationId";
  ELSE
    UPDATE "Conversation" SET "changeSeq" = nextval('iso_change_seq') WHERE "id" IN (OLD."conversationId", NEW."conversationId");
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER "ChatMessage_bump" AFTER INSERT OR UPDATE OR DELETE ON "ChatMessage" FOR EACH ROW EXECUTE FUNCTION "iso_bump_conversation"();
CREATE TRIGGER "ConversationMember_bump" AFTER INSERT OR UPDATE OR DELETE ON "ConversationMember" FOR EACH ROW EXECUTE FUNCTION "iso_bump_conversation"();

-- Publications et membres d'un canal privé (colonne channelId).
CREATE FUNCTION "iso_bump_channel"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE "Channel" SET "changeSeq" = nextval('iso_change_seq') WHERE "id" = NEW."channelId";
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE "Channel" SET "changeSeq" = nextval('iso_change_seq') WHERE "id" = OLD."channelId";
  ELSE
    UPDATE "Channel" SET "changeSeq" = nextval('iso_change_seq') WHERE "id" IN (OLD."channelId", NEW."channelId");
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER "Message_bump" AFTER INSERT OR UPDATE OR DELETE ON "Message" FOR EACH ROW EXECUTE FUNCTION "iso_bump_channel"();
CREATE TRIGGER "ChannelMember_bump" AFTER INSERT OR UPDATE OR DELETE ON "ChannelMember" FOR EACH ROW EXECUTE FUNCTION "iso_bump_channel"();

-- Réactions : on remonte au message pour trouver la conversation ou le canal.
CREATE FUNCTION "iso_bump_chat_reaction"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE mid TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN mid := OLD."messageId"; ELSE mid := NEW."messageId"; END IF;
  UPDATE "Conversation" SET "changeSeq" = nextval('iso_change_seq') WHERE "id" = (SELECT "conversationId" FROM "ChatMessage" WHERE "id" = mid);
  RETURN NULL;
END $$;

CREATE FUNCTION "iso_bump_reaction"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE mid TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN mid := OLD."messageId"; ELSE mid := NEW."messageId"; END IF;
  UPDATE "Channel" SET "changeSeq" = nextval('iso_change_seq') WHERE "id" = (SELECT "channelId" FROM "Message" WHERE "id" = mid);
  RETURN NULL;
END $$;

CREATE TRIGGER "ChatReaction_bump" AFTER INSERT OR UPDATE OR DELETE ON "ChatReaction" FOR EACH ROW EXECUTE FUNCTION "iso_bump_chat_reaction"();
CREATE TRIGGER "Reaction_bump" AFTER INSERT OR UPDATE OR DELETE ON "Reaction" FOR EACH ROW EXECUTE FUNCTION "iso_bump_reaction"();
