import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { processOutbox, purgeOutbox } from "@/lib/mail/outbox";
import { purgeDeleted } from "@/lib/deletion";

/**
 * Relance les e-mails en attente (échecs temporaires, serveur arrêté avant l'envoi).
 * À appeler toutes les 5 à 15 minutes, par exemple avec Cloud Scheduler :
 *   POST /api/cron/mail  avec l'en-tête  Authorization: Bearer <CRON_SECRET>
 */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  const given = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  const ok = !!secret && given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret));
  if (!ok) return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  const result = await processOutbox(100);
  return NextResponse.json({ ...result, purged: await purgeOutbox(), deletedMessages: await purgeDeleted() });
}
