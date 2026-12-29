import "server-only";
import { db } from "@/lib/db";

/**
 * Limite des essais de connexion par mot de passe (audit du 23/12/2026), sans table dédiée :
 * chaque échec est une ligne « auth.fail » du journal d'audit (cible : adresse e-mail, nom : adresse IP).
 * Sur 15 minutes (revu le 28/12/2026 : n'importe qui pouvait bloquer un collègue, ou tout le bureau) :
 * - pause croissante à partir de 5 échecs pour l'adresse e-mail ou pour l'adresse IP ;
 * - refus à 10 échecs pour cette adresse e-mail DEPUIS cette adresse IP ;
 * - refus à 50 pour l'adresse e-mail, toutes adresses IP confondues (attaque répartie). Une adresse IP seule n'est
 *   jamais refusée : tout le bureau partage la même.
 */
const WINDOW_MS = 15 * 60_000;
export const MAX_PER_PAIR = 10;
export const MAX_PER_EMAIL = 50;
const SLOW_FROM = 5;
/** Adresses sans compte : au-delà de ce nombre par heure, plus rien n'est écrit (un inconnu remplirait le journal). */
const MAX_UNKNOWN_PER_HOUR = 200;

/**
 * Adresse du client : les deux DERNIERS éléments de x-forwarded-for, ajoutés par Google (client, puis répartiteur).
 * Les premiers sont écrits par l'appelant, qui changeait d'adresse à volonté.
 */
export function clientIp(req: Request | undefined): string {
  const hops = (req?.headers.get("x-forwarded-for") ?? "").split(",").map((h) => h.trim()).filter(Boolean);
  return hops.slice(-2).join(" ").slice(0, 64) || "inconnue";
}

/** Pause à appliquer avant de répondre (ms), selon le nombre d'échecs récents. */
export function slowdownMs(fails: number) {
  return fails < SLOW_FROM ? 0 : Math.min(8000, 500 * 2 ** (fails - SLOW_FROM));
}

export async function recentFailures(email: string, ip: string) {
  const since = new Date(Date.now() - WINDOW_MS);
  const [byEmail, byIp, byPair] = await Promise.all([
    db.auditLog.count({ where: { action: "auth.fail", targetId: email, createdAt: { gte: since } } }),
    db.auditLog.count({ where: { action: "auth.fail", targetName: ip, createdAt: { gte: since } } }),
    db.auditLog.count({ where: { action: "auth.fail", targetId: email, targetName: ip, createdAt: { gte: since } } }),
  ]);
  return { byEmail, byIp, blocked: byPair >= MAX_PER_PAIR || byEmail >= MAX_PER_EMAIL };
}

export async function recordFailure(email: string, ip: string, known: boolean) {
  if (!known && (await db.auditLog.count({ where: { action: "auth.fail", targetType: "inconnu", createdAt: { gte: new Date(Date.now() - 3600_000) } } })) >= MAX_UNKNOWN_PER_HOUR) return;
  await db.auditLog
    .create({ data: { action: "auth.fail", targetType: known ? "login" : "inconnu", targetId: email.slice(0, 200), targetName: ip } })
    .catch((e) => console.error("[login-guard]", e));
}
