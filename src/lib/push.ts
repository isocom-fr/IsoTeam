import "server-only";
import { chosenPresence } from "@/lib/presence";
import type { Prisma } from "@prisma/client";
import webpush from "web-push";
import { db } from "@/lib/db";
import { badgeCount } from "@/lib/badge";
import { getDevicePolicies, wantsDevice } from "@/lib/device-policy";
import { isQuiet } from "@/lib/mail/quiet";
import { ACTIVE_WINDOW_MS, cameBack, obsoleteSources } from "@/lib/mail/outbox";
import { isPushEndpointAllowed } from "@/lib/push-endpoint";

/**
 * Web Push : clés VAPID dans VAPID_PUBLIC_KEY (variable) et VAPID_PRIVATE_KEY (secret).
 * Sans ces clés, le canal « Notifications système » est indisponible.
 */
export const vapidPublicKey = () => process.env.VAPID_PUBLIC_KEY ?? "";
export const pushConfigured = () => !!process.env.VAPID_PUBLIC_KEY && !!process.env.VAPID_PRIVATE_KEY;

let ready = false;
function setup() {
  if (ready || !pushConfigured()) return ready;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:contact@iso-com.fr", process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  ready = true;
  return ready;
}

export type PushNote = {
  userId: string;
  title: string;
  body: string;
  url: string;
  /** Regroupe les notifications d'une même conversation ou d'un même fil (la plus récente remplace l'ancienne). */
  tag?: string;
  /** Bouton « Marquer comme lu » de la notification : conversation, ou canal du fil. */
  read?: { type: "conversation" | "channel"; id: string };
  /** Message d'origine : relu avant un envoi différé */
  sourceId?: string;
};

type Payload = { title: string; body: string; url: string; tag?: string; badge?: number; read?: PushNote["read"] };

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

/**
 * Envoie les notifications système. Règles : canal actif pour la personne, pas si IsoTeams est ouvert et
 * utilisé (moins de 3 min), pas pendant sa période de tranquillité. Chaque push transporte aussi le nombre
 * de non-lus pour la pastille de l'icône (si ce canal est actif). Les abonnements expirés sont supprimés.
 */
export async function sendPush(notes: PushNote[], opts: { force?: boolean; /** Envoi différé : l'activité récente a déjà été vérifiée */ late?: boolean } = {}) {
  if (notes.length === 0 || !setup()) return 0;
  const now = new Date();
  const [policies, users] = await Promise.all([
    getDevicePolicies(),
    db.user.findMany({ where: { id: { in: [...new Set(notes.map((n) => n.userId))] }, active: true }, include: { pushSubscriptions: true } }),
  ]);
  const reachable = users
    .filter((u) => u.pushSubscriptions.length > 0 && wantsDevice(u, "push", policies))
    .filter((u) => opts.force || !isQuiet(now, u))
    // « Ne pas déranger » ou notifications suspendues : aucune notification système, comme dans Teams.
    .filter((u) => chosenPresence(u, now.getTime()) !== "dnd" && !(u.notifPausedUntil && u.notifPausedUntil > now));
  const usingNow = (u: (typeof users)[number]) => !opts.force && !opts.late && !!u.lastSeenAt && now.getTime() - u.lastSeenAt.getTime() < ACTIVE_WINDOW_MS;
  // IsoTeams utilisé il y a moins de 3 minutes : la notification attend, et part si la personne n'est pas revenue
  // (audit du 28/12/2026 : elle était perdue pour qui venait de quitter son poste).
  const waiting = new Set(reachable.filter(usingNow).map((u) => u.id));
  const later = notes.filter((n) => waiting.has(n.userId));
  if (later.length) await db.pendingPush.createMany({ data: later.map((n) => ({ userId: n.userId, note: n as unknown as Prisma.InputJsonValue, sendAt: new Date(now.getTime() + ACTIVE_WINDOW_MS) })) });
  const eligible = new Map(reachable.filter((u) => !waiting.has(u.id)).map((u) => [u.id, u]));
  // Nombre de non-lus calculé une fois par personne, en parallèle (et non une personne après l'autre).
  const badges = new Map(
    await Promise.all(
      [...eligible.values()].map(async (u) => [u.id, wantsDevice(u, "icon", policies) ? (await badgeCount(u)).total : undefined] as const),
    ),
  );
  const jobs: Promise<boolean>[] = [];
  for (const n of notes) {
    const u = eligible.get(n.userId);
    if (!u) continue;
    // Aperçu masqué (réglage, imposable par l'administrateur) : le titre seul (« Marine vous a écrit »).
    const body = wantsDevice(u, "preview", policies) ? clip(n.body, 240) : "";
    const payload: Payload = { title: clip(n.title, 120), body, url: n.url, tag: n.tag, badge: badges.get(u.id), read: n.read };
    for (const s of u.pushSubscriptions) jobs.push(deliver(s, payload));
  }
  return (await Promise.all(jobs)).filter(Boolean).length; // réellement acceptées par le service du navigateur
}

/** Notifications retenues dont le délai est passé : envoyées si la personne n'est pas revenue et n'a pas lu le message. */
export async function flushPendingPush(now = new Date()) {
  const due = await db.pendingPush.findMany({ where: { sendAt: { lte: now } }, include: { user: { select: { lastSeenAt: true } } }, orderBy: { createdAt: "asc" }, take: 200 });
  if (due.length === 0) return 0;
  const mine: typeof due = [];
  for (const p of due) if ((await db.pendingPush.deleteMany({ where: { id: p.id } })).count === 1) mine.push(p);
  const rows = mine.map((p) => ({ ...p, note: p.note as unknown as PushNote }));
  const obsolete = await obsoleteSources(rows.flatMap((p) => (p.note.sourceId ? [{ userId: p.userId, sourceId: p.note.sourceId }] : [])));
  const last = new Map<string, PushNote>(); // une seule par conversation ou par fil : la plus récente
  for (const p of rows) {
    if (cameBack(p.user.lastSeenAt, p.createdAt) || (p.note.sourceId && obsolete.has(`${p.userId}:${p.note.sourceId}`))) continue;
    last.set(`${p.userId}:${p.note.tag ?? p.id}`, p.note);
  }
  return sendPush([...last.values()], { late: true });
}

async function deliver(s: { id: string; endpoint: string; p256dh: string; auth: string }, payload: Payload): Promise<boolean> {
  // Abonnement enregistré avant la liste des services autorisés, ou altéré en base : on ne l'appelle pas.
  if (!isPushEndpointAllowed(s.endpoint)) {
    await db.pushSubscription.delete({ where: { id: s.id } }).catch(() => {});
    return false;
  }
  try {
    await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), {
      TTL: 24 * 3600,
      urgency: "high",
      topic: payload.tag ? payload.tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || undefined : undefined,
    });
    await db.pushSubscription.updateMany({ where: { id: s.id }, data: { lastSuccessAt: new Date() } });
    return true;
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode;
    // 404 / 410 : abonnement révoqué ou expiré (navigateur désinstallé, permission retirée).
    if (status === 404 || status === 410) await db.pushSubscription.delete({ where: { id: s.id } }).catch(() => {});
    else console.error("[push]", status ?? "", err instanceof Error ? err.message : err);
    return false;
  }
}
