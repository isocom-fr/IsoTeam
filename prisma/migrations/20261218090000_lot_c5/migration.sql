-- Lot C5 : abonnements à des calendriers ICS (lecture seule).
-- userId vide = abonnement proposé par l'administrateur, affiché pour tout le monde (ex. jours fériés).
CREATE TABLE "CalendarSubscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#3e7c6b',
    "url" TEXT NOT NULL,
    "events" JSONB,
    "fetchedAt" TIMESTAMP(3),
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CalendarSubscription_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "CalendarSubscription_userId_idx" ON "CalendarSubscription"("userId");
ALTER TABLE "CalendarSubscription" ADD CONSTRAINT "CalendarSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
