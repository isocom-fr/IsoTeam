-- Lot D2 : « Supprimer » une notification de ma liste Activité ; « Marquer comme non lu » sur mes propres publications de canal.
ALTER TABLE "ActivityState" ADD COLUMN "dismissed" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ChannelState" ADD COLUMN "markedUnread" BOOLEAN NOT NULL DEFAULT false;
