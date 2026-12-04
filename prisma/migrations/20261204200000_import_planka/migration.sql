-- CreateTable
CREATE TABLE "ImportMap" (
    "source" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImportMap_pkey" PRIMARY KEY ("source","sourceId")
);

