import "server-only";
import { db } from "@/lib/db";
import { quietUntil, type QuietPrefs } from "./quiet";
import { chosenPresence } from "@/lib/presence";
import { renderDigest } from "./template";
import { deliver, mailDriver } from "./transport";

export const MAX_ATTEMPTS = 12;
const BATCH = 20;

export type QueuedMail = {
  userId: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  kind: string;
  dedupeKey?: string;
  href?: string;
  /** Message d'origine, relu avant l'envoi */
  sourceId?: string;
};

/** Une personne est « active » si IsoTeams est ouvert et visible chez elle depuis moins de 3 minutes. */
export const ACTIVE_WINDOW_MS = 3 * 60_000;

/**
 * « Ne pas déranger » : les e-mails attendent la fin de l'état (sa durée choisie, sinon 24 heures),
 * comme pendant la période de tranquillité ; la sortie de l'état les libère en un récapitulatif (releaseDeferredMail).
 */
function dndUntil(now: Date, u: { presence: string | null; presenceExpiresAt: Date | null; notifPausedUntil?: Date | null } & QuietPrefs) {
  // Notifications suspendues (lot C4) : e-mails différés jusqu'à la reprise, comme pendant la tranquillité.
  if (u.notifPausedUntil && u.notifPausedUntil > now && chosenPresence(u, now.getTime()) !== "dnd") return quietUntil(u.notifPausedUntil, u) ?? u.notifPausedUntil;
  if (chosenPresence(u, now.getTime()) !== "dnd") return null;
  // Sans durée : un récapitulatif par jour, pour que rien ne reste retenu un mois (audit du 28/12/2026).
  const end = u.presenceExpiresAt ?? new Date(now.getTime() + 24 * 3600_000);
  // À la fin de l'état, on respecte encore la période de tranquillité.
  return quietUntil(end, u) ?? end;
}

/** Sortie de « Ne pas déranger » : les e-mails différés partent maintenant (ou à la fin de la période de tranquillité). */
export async function releaseDeferredMail(user: { id: string } & QuietPrefs) {
  const now = new Date();
  await db.emailOutbox.updateMany({
    where: { userId: user.id, sentAt: null, deferred: true, nextAttemptAt: { gt: now } },
    data: { nextAttemptAt: quietUntil(now, user) ?? now },
  });
}

/** Enregistre les e-mails dans la file avant tout envoi : rien n'est perdu si le serveur s'arrête. */
export async function enqueue(mails: QueuedMail[]) {
  if (mails.length === 0 || mailDriver() === "off") return 0;
  const now = new Date();
  const users = new Map(
    (await db.user.findMany({ where: { id: { in: [...new Set(mails.map((m) => m.userId))] } } })).map((u) => [u.id, u]),
  );
  const rows = [];
  const quietCache = new Map<string, Date | null>();
  for (const m of mails) {
    const u = users.get(m.userId);
    if (!u) continue;
    // Devant l'application il y a moins de 3 minutes : l'e-mail attend, et ne part que si la personne n'est pas revenue
    // (audit du 28/12/2026 : quitter son poste juste avant un message, c'était n'être prévenu de rien).
    const onlyIfAway = u.emailSkipWhenActive && !!u.lastSeenAt && now.getTime() - u.lastSeenAt.getTime() < ACTIVE_WINDOW_MS;
    if (!quietCache.has(u.id)) quietCache.set(u.id, dndUntil(now, u) ?? quietUntil(now, u));
    const until = quietCache.get(u.id);
    rows.push({ ...m, onlyIfAway, ...(until ? { nextAttemptAt: until, deferred: true } : onlyIfAway ? { nextAttemptAt: new Date(now.getTime() + ACTIVE_WINDOW_MS) } : {}) });
  }
  if (rows.length === 0) return 0;
  const r = await db.emailOutbox.createMany({ data: rows });
  return r.count;
}

/** Est-elle revenue ? Le signal d'un onglet inactif date l'activité de 3 minutes plus tôt : d'où la marge d'une minute. */
export const cameBack = (lastSeenAt: Date | null, since: Date) => !!lastSeenAt && lastSeenAt.getTime() > since.getTime() + 65_000;

/**
 * Messages dont l'avis n'a plus lieu d'être : supprimés, ou déjà lus par la personne. Renvoie les clés « personne:message ».
 * Lu : même règle que les compteurs (position de lecture de la conversation ou du canal).
 */
export async function obsoleteSources(refs: { userId: string; sourceId: string }[]): Promise<Set<string>> {
  const out = new Set<string>();
  if (refs.length === 0) return out;
  const ids = [...new Set(refs.map((r) => r.sourceId))];
  const userIds = [...new Set(refs.map((r) => r.userId))];
  const [posts, chats] = await Promise.all([
    db.message.findMany({ where: { id: { in: ids } }, select: { id: true, channelId: true, createdAt: true, deletedAt: true, kind: true, ackRequired: true } }),
    db.chatMessage.findMany({ where: { id: { in: ids } }, select: { id: true, conversationId: true, createdAt: true, deletedAt: true } }),
  ]);
  const [states, members] = await Promise.all([
    db.channelState.findMany({ where: { userId: { in: userIds }, channelId: { in: posts.map((p) => p.channelId) } }, select: { userId: true, channelId: true, lastReadAt: true } }),
    db.conversationMember.findMany({ where: { userId: { in: userIds }, conversationId: { in: chats.map((c) => c.conversationId) } }, select: { userId: true, conversationId: true, lastReadAt: true } }),
  ]);
  const read = new Map([...states.map((s) => [`${s.userId}:${s.channelId}`, s.lastReadAt] as const), ...members.map((m) => [`${m.userId}:${m.conversationId}`, m.lastReadAt] as const)]);
  const byId = new Map<string, { place: string; at: Date; gone: boolean; keep: boolean }>([
    ...posts.map((p) => [p.id, { place: p.channelId, at: p.createdAt, gone: !!p.deletedAt || p.kind === "deleted", keep: p.ackRequired }] as const),
    ...chats.map((c) => [c.id, { place: c.conversationId, at: c.createdAt, gone: !!c.deletedAt, keep: false }] as const),
  ]);
  for (const r of refs) {
    const m = byId.get(r.sourceId);
    const last = m && read.get(`${r.userId}:${m.place}`);
    // Conversation quittée : plus de position de lecture, l'avis n'a plus de sens.
    const left = m && !last && chats.some((c) => c.id === r.sourceId);
    if (!m || m.gone || left || (last && last >= m.at && !m.keep)) out.add(`${r.userId}:${r.sourceId}`);
  }
  return out;
}

/** Durée de conservation des e-mails envoyés ou abandonnés : ils contiennent des extraits de messages. */
const RETENTION_DAYS = 30;

/** Supprime de la file les e-mails envoyés ou abandonnés depuis plus de RETENTION_DAYS jours. */
export async function purgeOutbox() {
  const before = new Date(Date.now() - RETENTION_DAYS * 24 * 3600_000);
  const r = await db.emailOutbox.deleteMany({
    where: { createdAt: { lt: before }, OR: [{ sentAt: { not: null } }, { attempts: { gte: MAX_ATTEMPTS } }] },
  });
  return r.count;
}

/**
 * Envoie les e-mails en attente. Chaque ligne est réservée par une mise à jour conditionnelle
 * (nextAttemptAt repoussé), ce qui évite un double envoi si deux processus tournent en même temps.
 * Échec : nouvel essai avec un délai croissant (1, 4, 9… min, puis toutes les 3 h), abandon après 12 tentatives, soit
 * plus d'une journée : une panne d'une demi-heure du service d'envoi ne fait plus rien perdre (audit du 28/12/2026).
 */
const retryAt = (attempts: number) => new Date(Date.now() + Math.min(attempts <= 5 ? attempts * attempts : 180, 180) * 60_000);

export async function processOutbox(limit = BATCH) {
  const now = new Date();
  const due = await db.emailOutbox.findMany({
    where: { sentAt: null, attempts: { lt: MAX_ATTEMPTS }, nextAttemptAt: { lte: now } },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  // Compte désactivé, supprimé ou adresse changée depuis la mise en file (audit du 23/12/2026) : l'e-mail n'est
  // plus envoyé (un e-mail différé peut attendre des jours) ; il est marqué abandonné.
  const owners = new Map(
    (await db.user.findMany({ where: { id: { in: [...new Set(due.map((m) => m.userId))] } }, select: { id: true, email: true, active: true, deletedAt: true, lastSeenAt: true } })).map((u) => [u.id, u]),
  );
  const stale = due.filter((m) => {
    const u = owners.get(m.userId);
    return !u || !u.active || u.deletedAt || u.email.toLowerCase() !== m.to.toLowerCase();
  });
  // Message supprimé ou lu entre-temps, ou personne revenue dans IsoTeams : l'e-mail n'a plus lieu d'être, et le texte
  // d'un message supprimé ne doit pas partir le lendemain matin (audit du 28/12/2026).
  const obsolete = await obsoleteSources(due.flatMap((m) => (m.sourceId ? [{ userId: m.userId, sourceId: m.sourceId }] : [])));
  const useless = due.filter((m) => !stale.includes(m) && ((m.sourceId && obsolete.has(`${m.userId}:${m.sourceId}`)) || (m.onlyIfAway && cameBack(owners.get(m.userId)?.lastSeenAt ?? null, m.createdAt))));
  if (stale.length || useless.length) {
    if (stale.length) await db.emailOutbox.updateMany({ where: { id: { in: stale.map((m) => m.id) }, sentAt: null }, data: { attempts: MAX_ATTEMPTS, lastError: "Compte désactivé, supprimé ou adresse changée : e-mail abandonné." } });
    if (useless.length) await db.emailOutbox.deleteMany({ where: { id: { in: useless.map((m) => m.id) }, sentAt: null } });
    const gone = new Set([...stale, ...useless].map((m) => m.id));
    due.splice(0, due.length, ...due.filter((m) => !gone.has(m.id)));
  }
  let sent = 0;
  // Récapitulatif : plusieurs e-mails différés pour la même personne partent en un seul.
  const deferredByUser = new Map<string, typeof due>();
  for (const m of due) if (m.deferred) deferredByUser.set(m.userId, [...(deferredByUser.get(m.userId) ?? []), m]);
  const digested = new Set<string>();
  for (const group of deferredByUser.values()) {
    if (group.length < 2) continue;
    const ids = group.map((m) => m.id);
    group.forEach((m) => digested.add(m.id));
    const claimed = await db.emailOutbox.updateMany({
      where: { id: { in: ids }, sentAt: null, nextAttemptAt: { lte: now } },
      data: { nextAttemptAt: new Date(Date.now() + 5 * 60_000), attempts: { increment: 1 } },
    });
    if (claimed.count !== ids.length) continue; // un autre processus s'en occupe déjà
    try {
      await deliver({ to: group[0].to, ...renderDigest(group) });
      await db.emailOutbox.updateMany({ where: { id: { in: ids } }, data: { sentAt: new Date(), lastError: null } });
      sent += ids.length;
    } catch (err) {
      const attempts = Math.max(...group.map((m) => m.attempts)) + 1;
      await db.emailOutbox.updateMany({
        where: { id: { in: ids } },
        data: { lastError: String(err instanceof Error ? err.message : err).slice(0, 500), nextAttemptAt: retryAt(attempts) },
      });
      console.error(`[mail] échec du récapitulatif pour ${group[0].to}`, err);
    }
  }
  for (const m of due) {
    if (digested.has(m.id)) continue;
    const lease = new Date(Date.now() + 5 * 60_000);
    const claimed = await db.emailOutbox.updateMany({
      where: { id: m.id, sentAt: null, nextAttemptAt: m.nextAttemptAt },
      data: { nextAttemptAt: lease, attempts: { increment: 1 } },
    });
    if (claimed.count === 0) continue;
    try {
      await deliver(m);
      await db.emailOutbox.update({ where: { id: m.id }, data: { sentAt: new Date(), lastError: null } });
      sent++;
    } catch (err) {
      const attempts = m.attempts + 1;
      await db.emailOutbox.update({
        where: { id: m.id },
        data: {
          lastError: String(err instanceof Error ? err.message : err).slice(0, 500),
          nextAttemptAt: retryAt(attempts),
        },
      });
      console.error(`[mail] échec ${attempts}/${MAX_ATTEMPTS} pour ${m.to}`, err);
    }
  }
  return { sent, pending: due.length - sent };
}
