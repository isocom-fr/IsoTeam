"use server";

import { db } from "@/lib/db";
import { requireMember, requireUser } from "@/lib/session";
import { assertChannelAccess } from "@/lib/channel-access";
import { revalidatePath } from "next/cache";

/** « J'ai lu » sur une publication « À lire et confirmer ». */
export async function acknowledgeMessage(messageId: string): Promise<{ error?: string }> {
  const user = await requireUser();
  const msg = await db.message.findUnique({ where: { id: messageId }, select: { id: true, ackRequired: true, deletedAt: true, authorId: true, channelId: true, channel: { select: { teamId: true } } } });
  if (!msg || msg.deletedAt) return { error: "Cette publication n’existe plus." };
  if (!msg.ackRequired) return { error: "Cette publication ne demande pas de confirmation." };
  if (msg.authorId === user.id) return { error: "Vous êtes l’auteur de cette publication." };
  await requireMember(msg.channel.teamId, user.id);
  await assertChannelAccess(msg.channelId, user.id);
  await db.messageAck.upsert({ where: { messageId_userId: { messageId, userId: user.id } }, update: {}, create: { messageId, userId: user.id } });
  revalidatePath("/", "layout");
  return {};
}
