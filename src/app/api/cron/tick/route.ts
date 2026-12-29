import { db } from "@/lib/db";
import { refreshDueSubscriptions } from "@/lib/ics-subscriptions";
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { processOutbox, purgeOutbox } from "@/lib/mail/outbox";
import { purgeDeleted } from "@/lib/deletion";
import { purgeAudit } from "@/lib/audit";
import { purgeMcp } from "@/lib/mcp/core";
import { revalidatePath } from "next/cache";
import { runDueReminders, runReminders, runScheduled, runWeeklyDigest } from "@/lib/cron";
import { runAckReminders } from "@/lib/ack-notify";
import { flushPendingPush } from "@/lib/push";
import { purgeOldRows } from "@/lib/purge";
import { ensureResponsibles } from "@/lib/succession";

/**
 * Réveil programmé : Cloud Scheduler appelle chaque minute
 *   POST /api/cron/tick  avec l'en-tête  Authorization: Bearer <CRON_SECRET>
 * Rappels de messages, rappels d'échéance, résumé du lundi, file d'e-mails ; purges une fois par heure.
 */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  const given = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  const ok = !!secret && given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret));
  if (!ok) return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  const now = new Date();
  const result: Record<string, unknown> = {};
  const step = async (name: string, fn: () => Promise<unknown>) => {
    try {
      result[name] = await fn();
    } catch (err) {
      console.error(`[cron:${name}]`, err);
      result[name] = "erreur";
    }
  };
  await step("planifies", () => runScheduled(now));
  await step("rappels", () => runReminders(now));
  await step("echeances", () => runDueReminders(now));
  await step("resume", () => runWeeklyDigest(now));
  await step("notifications", () => flushPendingPush(now));
  await step("emails", () => processOutbox(100));
  // Calendriers ICS relus ici toutes les 6 h, plus pendant l'affichage des pages (audit du 23/12/2026).
  await step("calendriers", () => refreshDueSubscriptions(now));
  // Toutes les 10 minutes : un message supprimé disparaît vraiment, avec ses fichiers, peu après le délai d'annulation.
  if (now.getUTCMinutes() % 10 === 0) await step("purgeMessages", () => purgeDeleted());
  if (now.getUTCMinutes() === 0) {
    await step("purgeEmails", () => purgeOutbox());
    await step("confirmations", () => runAckReminders(now));
    // Échecs de connexion : utiles 15 minutes pour la limite d'essais, gardés 30 jours dans le journal.
    await step("purgeConnexions", () => db.auditLog.deleteMany({ where: { action: "auth.fail", createdAt: { lt: new Date(now.getTime() - 30 * 86400_000) } } }).then((r) => r.count));
    // Journal d'audit : lignes de plus de 2 ans, une fois par jour (3 h UTC).
    if (now.getUTCHours() === 3) await step("purgeJournal", () => purgeAudit(now));
    if (now.getUTCHours() === 3) await step("purgeMcp", () => purgeMcp(now));
    if (now.getUTCHours() === 3) await step("purgeTables", () => purgeOldRows(now));
    if (now.getUTCHours() === 3) await step("responsables", () => ensureResponsibles());
  }
  if (Number(result.planifies) > 0) revalidatePath("/", "layout");
  return NextResponse.json(result);
}
