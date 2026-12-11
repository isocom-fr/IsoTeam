import "server-only";
import webpush from "web-push";
import { db } from "@/lib/db";
import { badgeCount } from "@/lib/badge";
import { getDevicePolicies, wantsDevice } from "@/lib/device-policy";
import { isQuiet } from "@/lib/mail/quiet";
import { ACTIVE_WINDOW_MS } from "@/lib/mail/outbox";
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
};

type Payload = { title: string; body: string; url: string; tag?: string; badge?: number };

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

/**
 * Envoie les notifications système. Règles : canal actif pour la personne, pas si IsoTeams est ouvert et
 * utilisé (moins de 3 min), pas pendant sa période de tranquillité. Chaque push transporte aussi le nombre
 * de non-lus pour la pastille de l'icône (si ce canal est actif). Les abonnements expirés sont supprimés.
 */
export async function sendPush(notes: PushNote[], opts: { force?: boolean } = {}) {
  if (notes.length === 0 || !setup()) return 0;
  const now = new Date();
  const [policies, users] = await Promise.all([
    getDevicePolicies(),
    db.user.findMany({ where: { id: { in: [...new Set(notes.map((n) => n.userId))] }, active: true }, include: { pushSubscriptions: true } }),
  ]);
  const byId = new Map(users.map((u) => [u.id, u]));
  const badges = new Map<string, number | undefined>();
  const jobs: Promise<void>[] = [];
  for (const n of notes) {
    const u = byId.get(n.userId);
    if (!u || u.pushSubscriptions.length === 0 || !wantsDevice(u, "push", policies)) continue;
    if (!opts.force) {
      if (u.lastSeenAt && now.getTime() - u.lastSeenAt.getTime() < ACTIVE_WINDOW_MS) continue;
      if (isQuiet(now, u)) continue;
    }
    if (!badges.has(u.id)) badges.set(u.id, wantsDevice(u, "icon", policies) ? (await badgeCount(u)).total : undefined);
    const payload: Payload = { title: clip(n.title, 120), body: clip(n.body, 240), url: n.url, tag: n.tag, badge: badges.get(u.id) };
    for (const s of u.pushSubscriptions) jobs.push(deliver(s, payload));
  }
  await Promise.all(jobs);
  return jobs.length;
}

async function deliver(s: { id: string; endpoint: string; p256dh: string; auth: string }, payload: Payload) {
  // Abonnement enregistré avant la liste des services autorisés, ou altéré en base : on ne l'appelle pas.
  if (!isPushEndpointAllowed(s.endpoint)) {
    await db.pushSubscription.delete({ where: { id: s.id } }).catch(() => {});
    return;
  }
  try {
    await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), {
      TTL: 24 * 3600,
      urgency: "high",
      topic: payload.tag ? payload.tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || undefined : undefined,
    });
    await db.pushSubscription.update({ where: { id: s.id }, data: { lastSuccessAt: new Date() } });
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode;
    // 404 / 410 : abonnement révoqué ou expiré (navigateur désinstallé, permission retirée).
    if (status === 404 || status === 410) await db.pushSubscription.delete({ where: { id: s.id } }).catch(() => {});
    else console.error("[push]", status ?? "", err instanceof Error ? err.message : err);
  }
}
