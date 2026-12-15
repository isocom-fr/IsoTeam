-- Image des discussions de groupe.
ALTER TABLE "Conversation" ADD COLUMN "photoKey" TEXT;
ALTER TABLE "Conversation" ADD COLUMN "photoAt" TIMESTAMP(3);
