/**
 * Règles du canal privé (lot C6), sans base de données : partagées par le serveur et les tests.
 * Un canal « private » n'est visible que de ses membres (ChannelMember) ; « standard » suit les droits de l'équipe.
 */
export const PRIVATE = "private";

export function isPrivate(c: { visibility?: string | null }) {
  return c.visibility === PRIVATE;
}

/** Peut voir le canal : canal standard, ou membre du canal privé. Les droits de l'équipe sont vérifiés à part. */
export function canSeeChannel(c: { visibility?: string | null }, isChannelMember: boolean) {
  return !isPrivate(c) || isChannelMember;
}

/** Filtre Prisma des canaux visibles par une personne (à combiner avec le filtre d'équipe existant). */
export function channelVisibleWhere(userId: string) {
  return { OR: [{ visibility: { not: PRIVATE } }, { channelMembers: { some: { userId } } }] };
}

/** Fusion permise : aucun des deux canaux n'est privé (les membres choisis ne se fusionnent pas). */
export function canMerge(source: { visibility?: string | null }, target: { visibility?: string | null }) {
  return !isPrivate(source) && !isPrivate(target);
}

/** @canal et @équipe dans un canal privé : seuls ses membres sont notifiés. */
export function mentionAudience<T extends { id: string }>(channel: { visibility?: string | null }, teamMembers: T[], channelMemberIds: Set<string>) {
  return isPrivate(channel) ? teamMembers.filter((u) => channelMemberIds.has(u.id)) : teamMembers;
}
