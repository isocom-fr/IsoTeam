-- Ce qui ne regarde qu'une personne (lu, vu, non lu, sourdine, épinglage, masquage, section, frappe) n'avance plus la
-- version de la conversation pour tous ses membres : chaque « lu » faisait recalculer la page de toutes les personnes
-- connectées. L'empreinte (src/lib/changes.ts) suit à part mes propres réglages, et qui a vu mon dernier message.
CREATE OR REPLACE FUNCTION "iso_bump_conversation"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE perso CONSTANT TEXT[] := ARRAY['typingAt', 'lastReadAt', 'seenAt', 'markedUnread', 'mutedAt', 'pinnedAt', 'hiddenAt', 'sectionId'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE "Conversation" SET "changeSeq" = nextval('iso_change_seq') WHERE "id" = NEW."conversationId";
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE "Conversation" SET "changeSeq" = nextval('iso_change_seq') WHERE "id" = OLD."conversationId";
  ELSE
    IF TG_TABLE_NAME = 'ConversationMember' AND (to_jsonb(NEW) - perso) = (to_jsonb(OLD) - perso) THEN
      RETURN NULL;
    END IF;
    UPDATE "Conversation" SET "changeSeq" = nextval('iso_change_seq') WHERE "id" IN (OLD."conversationId", NEW."conversationId");
  END IF;
  RETURN NULL;
END $$;
