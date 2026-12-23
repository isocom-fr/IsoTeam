import "server-only";
import { db } from "@/lib/db";

/**
 * Limite des essais de connexion par mot de passe (audit du 23/12/2026), sans table dédiée :
 * chaque échec est une ligne « auth.fail » du journal d'audit (cible : adresse e-mail, nom : adresse IP).
 * Sur 15 minutes : pause croissante à partir de 5 échecs, refus à 10 pour une adresse e-mail ou à 30 pour une IP.
 */
const WINDOW_MS = 15 * 60_000;
export const MAX_PER_EMAIL = 10;
export const MAX_PER_IP = 30;
const SLOW_FROM = 5;

/** Adresse IP du client derrière App Hosting (premier élément de x-forwarded-for). */
export function clientIp(req: Request | undefined): string {
  const xff = req?.headers.get("x-forwarded-for") ?? "";
  return xff.split(",")[0]?.trim().slice(0, 64) || "inconnue";
}

/** Pause à appliquer avant de répondre (ms), selon le nombre d'échecs récents. */
export function slowdownMs(fails: number) {
  return fails < SLOW_FROM ? 0 : Math.min(8000, 500 * 2 ** (fails - SLOW_FROM));
}

export async function recentFailures(email: string, ip: string) {
  const since = new Date(Date.now() - WINDOW_MS);
  const [byEmail, byIp] = await Promise.all([
    db.auditLog.count({ where: { action: "auth.fail", targetId: email, createdAt: { gte: since } } }),
    db.auditLog.count({ where: { action: "auth.fail", targetName: ip, createdAt: { gte: since } } }),
  ]);
  return { byEmail, byIp, blocked: byEmail >= MAX_PER_EMAIL || byIp >= MAX_PER_IP };
}

export async function recordFailure(email: string, ip: string) {
  await db.auditLog
    .create({ data: { action: "auth.fail", targetType: "login", targetId: email.slice(0, 200), targetName: ip } })
    .catch((e) => console.error("[login-guard]", e));
}
