"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireMember, requireUser } from "@/lib/session";

async function channelOf(channelId: string) {
  const user = await requireUser();
  const channel = await db.channel.findUnique({ where: { id: channelId }, select: { id: true, teamId: true } });
  if (!channel) throw new Error("Ce canal n’existe plus.");
  await requireMember(channel.teamId, user.id);
  return { user, channel };
}

const key = (userId: string, channelId: string) => ({ userId_channelId: { userId, channelId } });

/** Ajouter un canal aux favoris (en fin de liste) ou l'en retirer. */
export async function setChannelFavorite(channelId: string, favorite: boolean) {
  const { user } = await channelOf(channelId);
  const favoriteAt = favorite ? new Date() : null;
  await db.channelState.upsert({
    where: key(user.id, channelId),
    create: { userId: user.id, channelId, favoriteAt, lastReadAt: new Date() },
    update: { favoriteAt },
  });
  revalidatePath("/", "layout");
}

/** Masquer un canal (rangé sous « Afficher tous les canaux ») ou le réafficher. */
export async function setChannelHidden(channelId: string, hidden: boolean) {
  const { user } = await channelOf(channelId);
  await db.channelState.upsert({
    where: key(user.id, channelId),
    create: { userId: user.id, channelId, hidden, lastReadAt: new Date() },
    update: { hidden },
  });
  revalidatePath("/", "layout");
}

/**
 * Marque le canal comme lu jusqu'à maintenant. Renvoie true s'il y avait des non-lus,
 * pour que la page ne se rafraîchisse que lorsque c'est utile.
 */
export async function markChannelRead(channelId: string): Promise<boolean> {
  const { user } = await channelOf(channelId);
  const now = new Date();
  const prev = await db.channelState.findUnique({ where: key(user.id, channelId), select: { lastReadAt: true } });
  const since = prev?.lastReadAt ?? (await db.membership.findFirst({ where: { userId: user.id, team: { channels: { some: { id: channelId } } } }, select: { joinedAt: true } }))?.joinedAt ?? now;
  const hadUnread = Boolean(
    await db.message.findFirst({ where: { channelId, deletedAt: null, authorId: { not: user.id }, createdAt: { gt: since } }, select: { id: true } }),
  );
  await db.channelState.upsert({ where: key(user.id, channelId), create: { userId: user.id, channelId, lastReadAt: now }, update: { lastReadAt: now } });
  return hadUnread;
}
