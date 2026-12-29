import "server-only";
import { db } from "@/lib/db";
import { isPrivate } from "@/lib/channel-access-rules";

/**
 * Publications « À lire et confirmer ».
 * Destinataires : les personnes actives qui voient le canal (membres de l'équipe, ou membres du canal privé),
 * sauf l'auteur. Chacune clique « J'ai lu » ; l'auteur et les propriétaires voient qui a confirmé.
 */
export const ACK_MAX_REMINDERS = 3;
export const ACK_REMIND_EVERY_MS = 24 * 3600_000;

const parisClock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", weekday: "short", hour: "2-digit", hourCycle: "h23" });

/** Heures d'envoi des rappels de lecture : du lundi au vendredi, de 9 h à 17 h 59 (heure de Paris). */
export function workingHours(now: Date) {
  const p = Object.fromEntries(parisClock.formatToParts(now).map((x) => [x.type, x.value]));
  return p.weekday !== "Sat" && p.weekday !== "Sun" && Number(p.hour) >= 9 && Number(p.hour) < 18;
}

export async function ackAudience(channel: { id: string; teamId: string; visibility?: string | null }, authorId: string): Promise<string[]> {
  const rows = isPrivate(channel)
    ? await db.channelMember.findMany({ where: { channelId: channel.id, user: { active: true } }, select: { userId: true } })
    : await db.membership.findMany({ where: { teamId: channel.teamId, user: { active: true } }, select: { userId: true } });
  return rows.map((r) => r.userId).filter((id) => id !== authorId);
}

export type AckSummary = {
  required: true;
  total: number;
  done: number;
  mine: boolean;
  /** Détail (auteur et propriétaires seulement) */
  confirmed?: { id: string; name: string; at: Date }[];
  pending?: { id: string; name: string }[];
};

/** Résumé des confirmations pour les publications affichées (une requête par canal, quelques publications). */
export async function ackSummaries(
  posts: { id: string; authorId: string; ackRequired: boolean }[],
  channel: { id: string; teamId: string; visibility?: string | null },
  viewer: { id: string; canSeeDetail: (authorId: string) => boolean },
): Promise<Map<string, AckSummary>> {
  const out = new Map<string, AckSummary>();
  const asked = posts.filter((p) => p.ackRequired);
  if (asked.length === 0) return out;
  const [acks, people] = await Promise.all([
    db.messageAck.findMany({ where: { messageId: { in: asked.map((p) => p.id) } }, select: { messageId: true, userId: true, at: true } }),
    (async () => {
      const rows = isPrivate(channel)
        ? await db.channelMember.findMany({ where: { channelId: channel.id, user: { active: true } }, select: { user: { select: { id: true, name: true } } } })
        : await db.membership.findMany({ where: { teamId: channel.teamId, user: { active: true } }, select: { user: { select: { id: true, name: true } } } });
      return rows.map((r) => r.user);
    })(),
  ]);
  for (const p of asked) {
    const audience = people.filter((u) => u.id !== p.authorId);
    const mineAcks = acks.filter((a) => a.messageId === p.id);
    const byUser = new Map(mineAcks.map((a) => [a.userId, a.at]));
    const done = audience.filter((u) => byUser.has(u.id)).length;
    const s: AckSummary = { required: true, total: audience.length, done, mine: byUser.has(viewer.id) };
    if (viewer.canSeeDetail(p.authorId)) {
      s.confirmed = audience.filter((u) => byUser.has(u.id)).map((u) => ({ id: u.id, name: u.name, at: byUser.get(u.id)! })).sort((a, b) => a.at.getTime() - b.at.getTime());
      s.pending = audience.filter((u) => !byUser.has(u.id)).sort((a, b) => a.name.localeCompare(b.name, "fr"));
    }
    out.set(p.id, s);
  }
  return out;
}

/** Publications que je dois encore confirmer (accueil), dans les canaux que je vois. */
export async function pendingAcksFor(userId: string, take = 10) {
  const posts = await db.message.findMany({
    where: {
      ackRequired: true,
      deletedAt: null,
      parentId: null,
      authorId: { not: userId },
      acks: { none: { userId } },
      channel: {
        team: { memberships: { some: { userId } } },
        OR: [{ visibility: { not: "private" } }, { channelMembers: { some: { userId } } }],
      },
    },
    orderBy: { createdAt: "desc" },
    take,
    select: { id: true, subject: true, headline: true, body: true, createdAt: true, author: { select: { id: true, name: true, avatarColor: true } }, channel: { select: { name: true, slug: true, isDefault: true, team: { select: { name: true, slug: true } } } } },
  });
  return posts;
}
