import "server-only";
import { db } from "@/lib/db";
import { accessToken, GMAIL_SCOPE, gmailEnabled } from "@/lib/google-calendar";

const API = () => process.env.GOOGLE_API_BASE?.replace(/\/$/, "") || "https://www.googleapis.com";
const TTL_MS = 2 * 60_000;

/** Cache mémoire par personne : on interroge Google au plus une fois toutes les 2 minutes. */
const g = globalThis as unknown as { __mailUnread?: Map<string, { value: number | null; at: number }> };
const cacheMap = (g.__mailUnread ??= new Map());

/**
 * Nombre de conversations non lues dans la boîte de réception Gmail (même chiffre que Gmail en mode conversations).
 * null = module inactif, compteur non autorisé par la personne, ou Google indisponible.
 * Seul le compteur du libellé INBOX est lu : aucun mail n'est consulté.
 */
export async function mailUnread(userId: string): Promise<number | null> {
  if (!gmailEnabled()) return null;
  const hit = cacheMap.get(userId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const value = await fetchUnread(userId).catch(() => null);
  cacheMap.set(userId, { value, at: Date.now() });
  return value;
}

async function fetchUnread(userId: string): Promise<number | null> {
  if (!(await hasGmailScope(userId))) return null;
  const token = await accessToken(userId);
  if (!token) return null;
  const res = await fetch(`${API()}/gmail/v1/users/me/labels/INBOX`, { headers: { authorization: `Bearer ${token}` }, cache: "no-store" });
  if (!res.ok) return null; // 401/403 : droit retiré ou API désactivée ; le jeton reste utilisable pour l'agenda.
  const body = (await res.json().catch(() => ({}))) as { threadsUnread?: number };
  return typeof body.threadsUnread === "number" && body.threadsUnread >= 0 ? body.threadsUnread : null;
}

export async function hasGmailScope(userId: string) {
  const t = await db.googleToken.findUnique({ where: { userId }, select: { scope: true } });
  return Boolean(t?.scope?.split(" ").includes(GMAIL_SCOPE));
}

export function forgetMailUnread(userId: string) {
  cacheMap.delete(userId);
}
