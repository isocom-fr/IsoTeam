import "server-only";
import { db } from "@/lib/db";
import { canSeeChannel, channelVisibleWhere, isPrivate } from "@/lib/channel-access-rules";
import { UserError } from "@/lib/user-error";

export { canSeeChannel, channelVisibleWhere, isPrivate } from "@/lib/channel-access-rules";

/** Filtre Prisma des messages (et fichiers, liens) dont le canal est visible par la personne. */
export const messageVisibleWhere = (userId: string) => ({ channel: channelVisibleWhere(userId) });

/** La personne voit-elle ce canal (canal standard, ou membre du canal privé) ? */
export async function canAccessChannel(channelId: string, userId: string) {
  const c = await db.channel.findUnique({ where: { id: channelId }, select: { visibility: true, channelMembers: { where: { userId }, select: { userId: true } } } });
  return !!c && canSeeChannel(c, c.channelMembers.length > 0);
}

/** Refuse l'action si le canal est privé et la personne n'en est pas membre (même message que pour un canal inexistant). */
export async function assertChannelAccess(channelId: string, userId: string) {
  if (!(await canAccessChannel(channelId, userId))) throw new UserError("Ce canal n’existe plus.");
}

/** Membres d'un canal privé (identifiants), pour filtrer notifications et mentions collectives. */
export async function privateMemberIds(channel: { id: string; visibility?: string | null }) {
  if (!isPrivate(channel)) return null;
  return new Set((await db.channelMember.findMany({ where: { channelId: channel.id }, select: { userId: true } })).map((m) => m.userId));
}
