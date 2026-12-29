import "server-only";
import { db } from "@/lib/db";

/**
 * Traces personnelles laissées dans des canaux qu'on ne voit plus (audit du 23/12/2026) : état du canal
 * (favori, notifications, lu), suivis, sourdines de fils, rappels en attente et éléments enregistrés.
 * Appelé quand une personne quitte ou perd une équipe, ou un canal privé.
 */
export async function forgetChannelsFor(userId: string, scope: { teamId: string } | { channelId: string }) {
  const channel = "teamId" in scope ? { teamId: scope.teamId } : { id: scope.channelId };
  const inScope = { message: { is: { channel } } };
  // Équipe publique : ses canaux ordinaires restent lisibles sans en être membre, les éléments enregistrés aussi (audit du 28/12/2026).
  const team = "teamId" in scope ? await db.team.findUnique({ where: { id: scope.teamId }, select: { visibility: true } }) : null;
  const savedChannel = team?.visibility === "PUBLIC" ? { ...channel, visibility: "private" } : channel;
  await db.$transaction([
    db.channelState.deleteMany({ where: { userId, channel } }),
    db.channelFollow.deleteMany({ where: { userId, channel } }),
    db.threadFollow.deleteMany({ where: { userId, ...inScope } }),
    db.threadMute.deleteMany({ where: { userId, ...inScope } }),
    db.reminder.deleteMany({ where: { userId, sentAt: null, ...inScope } }),
    db.savedItem.deleteMany({ where: { userId, message: { is: { channel: savedChannel } } } }),
  ]);
}
