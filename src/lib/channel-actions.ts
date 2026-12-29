"use server";

import { db } from "@/lib/db";
import { requireMember, requireUser } from "@/lib/session";
import { CHANNEL_NOTIF_LEVELS } from "@/lib/channel-notif";
import { assertChannelAccess, channelVisibleWhere, canAccessChannel } from "@/lib/channel-access";
import { refreshUi } from "@/lib/refresh-ui";
import { UserError } from "@/lib/user-error";

async function channelOf(channelId: string) {
  const user = await requireUser();
  const channel = await db.channel.findUnique({ where: { id: channelId }, select: { id: true, teamId: true } });
  if (!channel) throw new UserError("Ce canal n’existe plus.");
  await requireMember(channel.teamId, user.id);
  await assertChannelAccess(channel.id, user.id); // canal privé (lot C6)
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
  refreshUi();
}

/** Masquer un canal (rangé sous « Afficher tous les canaux ») ou le réafficher. */
export async function setChannelHidden(channelId: string, hidden: boolean) {
  const { user } = await channelOf(channelId);
  await db.channelState.upsert({
    where: key(user.id, channelId),
    create: { userId: user.id, channelId, hidden, lastReadAt: new Date() },
    update: { hidden },
  });
  refreshUi();
}

/** « Masquer tous les canaux » d'une équipe (lot D2) : chaque canal sauf Général passe sous « Afficher tous les canaux ». */
export async function hideAllChannels(teamId: string) {
  const user = await requireUser();
  await requireMember(teamId, user.id);
  // Canaux privés dont la personne n'est pas membre : laissés de côté (audit du 23/12/2026).
  const channels = await db.channel.findMany({ where: { teamId, isDefault: false, ...channelVisibleWhere(user.id) }, select: { id: true } });
  const now = new Date();
  await db.$transaction(
    channels.map((c) =>
      db.channelState.upsert({ where: key(user.id, c.id), create: { userId: user.id, channelId: c.id, hidden: true, lastReadAt: now }, update: { hidden: true } }),
    ),
  );
  refreshUi();
}

/**
 * Marque le canal comme lu jusqu'à maintenant. Renvoie true s'il y avait des non-lus,
 * pour que la page ne se rafraîchisse que lorsque c'est utile.
 */
export async function markChannelRead(channelId: string): Promise<boolean> {
  const { user } = await channelOf(channelId);
  const now = new Date();
  const prev = await db.channelState.findUnique({ where: key(user.id, channelId), select: { lastReadAt: true, markedUnread: true } });
  const since = prev?.lastReadAt ?? (await db.membership.findFirst({ where: { userId: user.id, team: { channels: { some: { id: channelId } } } }, select: { joinedAt: true } }))?.joinedAt ?? now;
  const hadUnread = Boolean(prev?.markedUnread) || Boolean(
    await db.message.findFirst({ where: { channelId, deletedAt: null, authorId: { not: user.id }, createdAt: { gt: since } }, select: { id: true } }),
  );
  await db.channelState.upsert({ where: key(user.id, channelId), create: { userId: user.id, channelId, lastReadAt: now }, update: { lastReadAt: now, markedUnread: false } });
  // Notifications de ce canal remises « non lues » à la main : lues elles aussi (sinon la pastille ne descendrait plus).
  const flagged = await db.activityState.findMany({ where: { userId: user.id, read: false, dismissed: false }, select: { key: true }, take: 500 });
  const ids = flagged.flatMap((f) => /^[mrp]-(.+)$/.exec(f.key)?.[1] ?? []);
  if (ids.length) {
    const here = new Set((await db.message.findMany({ where: { id: { in: ids }, channelId }, select: { id: true } })).map((m) => m.id));
    const keys = flagged.map((f) => f.key).filter((k) => here.has(k.slice(2)));
    if (keys.length) await db.activityState.updateMany({ where: { userId: user.id, key: { in: keys } }, data: { read: true } });
  }
  return hadUnread;
}

/** Notifications du canal : toutes les publications et réponses, publications seulement, mentions seulement, désactivé. */
export async function setChannelNotifLevel(channelId: string, level: string) {
  const { user, channel } = await channelOf(channelId);
  if (!CHANNEL_NOTIF_LEVELS.some((l) => l.id === level)) throw new UserError("Réglage inconnu.");
  const follows = (l: string | undefined) => l === "all" || l === "posts";
  const before = await db.channelState.findUnique({ where: { userId_channelId: { userId: user.id, channelId: channel.id } }, select: { notifLevel: true } });
  await db.channelState.upsert({
    where: { userId_channelId: { userId: user.id, channelId: channel.id } },
    create: { userId: user.id, channelId: channel.id, notifLevel: level, lastReadAt: new Date(), followedAt: follows(level) ? new Date() : null },
    // Suivi qui commence : seules les publications à venir comptent, pas les anciennes (audit du 28/12/2026).
    update: { notifLevel: level, muted: false, ...(follows(level) ? (follows(before?.notifLevel) ? {} : { followedAt: new Date() }) : { followedAt: null }) },
  });
  refreshUi();
}

/** Canal modéré : réservé aux propriétaires de l'équipe (et aux administrateurs). */
export async function setChannelPolicy(channelId: string, postPolicy: string, replyPolicy: string) {
  const user = await requireUser();
  const channel = await db.channel.findUnique({ where: { id: channelId }, select: { teamId: true } });
  if (!channel) return { error: "Ce canal n’existe plus." };
  const m = await db.membership.findUnique({ where: { userId_teamId: { userId: user.id, teamId: channel.teamId } }, select: { role: true } });
  if (m?.role !== "OWNER" && user.role !== "ADMIN") return { error: "Réservé aux propriétaires de l’équipe." };
  // Canal privé : seulement ses membres (audit du 23/12/2026).
  if (!(await canAccessChannel(channelId, user.id))) return { error: "Ce canal n’existe plus." };
  const ok = (v: string) => (v === "owners" ? "owners" : "all");
  await db.channel.update({ where: { id: channelId }, data: { postPolicy: ok(postPolicy), replyPolicy: ok(replyPolicy) } });
  refreshUi();
  return {};
}

/** « Publier dans plusieurs canaux » : autres canaux où la personne a le droit de publier. */
export async function crossPostTargets(channelId: string) {
  const user = await requireUser();
  const channels = await db.channel.findMany({
    where: { id: { not: channelId }, team: { memberships: { some: { userId: user.id } } }, ...channelVisibleWhere(user.id) },
    select: { id: true, name: true, isDefault: true, postPolicy: true, team: { select: { name: true, memberships: { where: { userId: user.id }, select: { role: true } } } } },
    orderBy: [{ team: { name: "asc" } }, { isDefault: "desc" }, { name: "asc" }],
  });
  return channels
    .filter((c) => c.postPolicy !== "owners" || c.team.memberships[0]?.role === "OWNER")
    .map((c) => ({ id: c.id, label: c.isDefault ? "Général" : c.name, team: c.team.name }));
}

/** Ordre des équipes dans la liste (glisser-déposer, lot H) : seulement pour la personne connectée. */
export async function reorderTeams(teamIds: string[]) {
  const user = await requireUser();
  const ids = [...new Set(teamIds.filter((t) => typeof t === "string"))].slice(0, 500);
  const mine = await db.membership.findMany({ where: { userId: user.id, teamId: { in: ids } }, select: { id: true, teamId: true } });
  const byTeam = new Map(mine.map((m) => [m.teamId, m.id]));
  await db.$transaction(ids.filter((t) => byTeam.has(t)).map((t, i) => db.membership.update({ where: { id: byTeam.get(t)! }, data: { position: (i + 1) * 1024 } })));
  refreshUi();
}
