import "server-only";
import { db } from "@/lib/db";
import { UserError } from "@/lib/user-error";

/**
 * Canal modéré (lot C3) : « Qui peut publier » et « Qui peut répondre » (tout le monde ou propriétaires de l'équipe).
 * Contrôlé ici côté serveur pour toutes les voies d'écriture (publication, réponse, fichiers, planification, transfert, copies).
 */
export type ChannelPolicy = { postPolicy: string; replyPolicy: string };

export function canWrite(policy: ChannelPolicy, role: string | null | undefined, isReply: boolean) {
  const rule = isReply ? policy.replyPolicy : policy.postPolicy;
  return rule !== "owners" || role === "OWNER";
}

export const policyError = (isReply: boolean) =>
  isReply ? "Dans ce canal, seuls les propriétaires de l’équipe peuvent répondre." : "Dans ce canal, seuls les propriétaires de l’équipe peuvent publier.";

/** Lève une erreur si la personne ne peut pas écrire dans le canal (publication ou réponse). */
export async function assertCanWrite(channelId: string, userId: string, isReply: boolean) {
  const channel = await db.channel.findUnique({ where: { id: channelId }, select: { teamId: true, postPolicy: true, replyPolicy: true } });
  if (!channel) throw new UserError("Ce canal n’existe plus.");
  const m = await db.membership.findUnique({ where: { userId_teamId: { userId, teamId: channel.teamId } }, select: { role: true } });
  if (!m) throw new UserError("Rejoignez l’équipe pour écrire dans ce canal.");
  if (!canWrite(channel, m.role, isReply)) throw new UserError(policyError(isReply));
}
