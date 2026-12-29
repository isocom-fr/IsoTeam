import "server-only";
import { db } from "@/lib/db";

const DAY = 86400_000;

/**
 * Lignes techniques sans intérêt passé un délai (audit du 28/12/2026 : ces tables grossissaient sans fin).
 * Aucune donnée de travail : Activité ne remonte pas à plus de 366 jours.
 */
export async function purgeOldRows(now = new Date()) {
  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  const done = await db.$transaction([
    db.activityState.deleteMany({ where: { updatedAt: { lt: ago(400) } } }),
    db.taskNotification.deleteMany({ where: { createdAt: { lt: ago(400) } } }),
    db.reminder.deleteMany({ where: { sentAt: { lt: ago(400) } } }),
    db.scheduledMessage.deleteMany({ where: { sentAt: { lt: ago(90) } } }),
    db.mcpProposal.deleteMany({ where: { decidedAt: { lt: ago(365) } } }),
    db.teamEvent.deleteMany({ where: { createdAt: { lt: ago(730) } } }),
    db.pendingPush.deleteMany({ where: { createdAt: { lt: ago(1) } } }),
  ]);
  return done.reduce((n, r) => n + r.count, 0);
}
