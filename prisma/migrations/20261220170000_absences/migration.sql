-- Absences et télétravail planifiés (jours en heure de Paris, AAAA-MM-JJ, bornes incluses)
CREATE TABLE "Absence" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'conges',
    "startDay" TEXT NOT NULL,
    "endDay" TEXT NOT NULL,
    "message" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Absence_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Absence_userId_endDay_idx" ON "Absence"("userId", "endDay");
CREATE INDEX "Absence_endDay_startDay_idx" ON "Absence"("endDay", "startDay");
ALTER TABLE "Absence" ADD CONSTRAINT "Absence_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
