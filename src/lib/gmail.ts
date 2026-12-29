import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { senderName } from "@/lib/mail-sender";
import { accessToken, googleFetch, GMAIL_METADATA_SCOPE, GMAIL_SCOPE, gmailEnabled } from "@/lib/google-calendar";

const API = () => process.env.GOOGLE_API_BASE?.replace(/\/$/, "") || "https://www.googleapis.com";
const TTL_MS = 2 * 60_000;

/** Réponse de labels.get (seul le compteur est utilisé). */
const InboxLabel = z.object({ threadsUnread: z.number().int().nonnegative() });

/** Cache mémoire par personne : on interroge Google au plus une fois toutes les 2 minutes. */
const g = globalThis as unknown as { __mailUnread?: Map<string, { value: number | null; at: number }> };
const cacheMap = (g.__mailUnread ??= new Map());

/** Dernière lecture en échec (Google lent ou en panne) : on garde l'ancienne valeur et on réessaie 30 s plus tard. */
const RETRY_MS = 30_000;
const down = new Set<string>();
/** Google n'a pas répondu à la dernière lecture des mails de cette personne. */
export const mailDown = (userId: string) => down.has(userId);

/**
 * Nombre de conversations non lues dans la boîte de réception Gmail (même chiffre que Gmail en mode conversations).
 * null = module inactif, compteur non autorisé par la personne, ou Google indisponible.
 * Seul le compteur du libellé INBOX est lu : aucun mail n'est consulté.
 */
export async function mailUnread(userId: string): Promise<number | null> {
  if (!gmailEnabled()) return null;
  const hit = cacheMap.get(userId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  try {
    const value = await fetchUnread(userId);
    cacheMap.set(userId, { value, at: Date.now() });
    down.delete(userId);
    return value;
  } catch {
    const value = hit?.value ?? null;
    cacheMap.set(userId, { value, at: Date.now() - TTL_MS + RETRY_MS });
    down.add(userId);
    return value;
  }
}

async function fetchUnread(userId: string): Promise<number | null> {
  if (!(await hasGmailScope(userId))) return null;
  const token = await accessToken(userId);
  if (!token) return null;
  const res = await googleFetch(`${API()}/gmail/v1/users/me/labels/INBOX`, { headers: { authorization: `Bearer ${token}` } });
  if (res.status === 429 || res.status >= 500) throw new Error("Gmail indisponible");
  if (!res.ok) return null; // 401/403 : droit retiré ou API désactivée ; le jeton reste utilisable pour l'agenda.
  const parsed = InboxLabel.safeParse(await res.json().catch(() => null));
  return parsed.success ? parsed.data.threadsUnread : null;
}

export async function hasGmailScope(userId: string) {
  const t = await db.googleToken.findUnique({ where: { userId }, select: { scope: true } });
  return Boolean(t?.scope?.split(" ").includes(GMAIL_SCOPE));
}

export function forgetMailUnread(userId: string) {
  cacheMap.delete(userId);
  previewMap.delete(userId);
  down.delete(userId);
}

/* ---------- Aperçu des mails non lus (accueil) ---------- */

/** `unread` : mails non lus de la même conversation (une ligne par conversation, comme Gmail). */
export type MailPreview = { id: string; threadId: string; from: string; subject: string; date: Date | null; unread: number };

const MessageList = z.object({ messages: z.array(z.object({ id: z.string(), threadId: z.string() })).optional() });
const MessageMeta = z.object({
  id: z.string(),
  threadId: z.string(),
  internalDate: z.string().optional(),
  payload: z.object({ headers: z.array(z.object({ name: z.string(), value: z.string() })).optional() }).optional(),
});

const gp = globalThis as unknown as { __mailPreview?: Map<string, { value: MailPreview[] | null; at: number }> };
const previewMap = (gp.__mailPreview ??= new Map());

export async function hasMailPreviewScope(userId: string) {
  const t = await db.googleToken.findUnique({ where: { userId }, select: { scope: true } });
  return Boolean(t?.scope?.split(" ").includes(GMAIL_METADATA_SCOPE));
}

/**
 * Derniers mails non lus de la boîte de réception (expéditeur, objet, date), cache de 2 minutes.
 * null = aperçu non autorisé ou Google indisponible. Le contenu des mails n'est jamais lu.
 */
export async function mailPreview(userId: string, max = 5): Promise<MailPreview[] | null> {
  if (!gmailEnabled()) return null;
  const hit = previewMap.get(userId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  try {
    const value = await fetchPreview(userId, max);
    previewMap.set(userId, { value, at: Date.now() });
    return value;
  } catch {
    const value = hit?.value ?? null;
    previewMap.set(userId, { value, at: Date.now() - TTL_MS + RETRY_MS });
    down.add(userId);
    return value;
  }
}

async function fetchPreview(userId: string, max: number): Promise<MailPreview[] | null> {
  if (!(await hasMailPreviewScope(userId))) return null;
  const token = await accessToken(userId);
  if (!token) return null;
  const headers = { authorization: `Bearer ${token}` };
  // Le droit gmail.metadata n'accepte pas la recherche (q) : filtrage par libellés INBOX et UNREAD.
  // Plus de mails que de lignes : ceux d'une même conversation sont regroupés.
  const list = await googleFetch(`${API()}/gmail/v1/users/me/messages?labelIds=INBOX&labelIds=UNREAD&maxResults=${max * 5}`, { headers });
  if (list.status === 429 || list.status >= 500) throw new Error("Gmail indisponible");
  if (!list.ok) return null;
  const ids = MessageList.safeParse(await list.json().catch(() => null));
  if (!ids.success) return null;
  const threads = new Map<string, { id: string; n: number }>();
  for (const m of ids.data.messages ?? []) {
    const t = threads.get(m.threadId);
    if (t) t.n++;
    else threads.set(m.threadId, { id: m.id, n: 1 });
  }
  const metas = await Promise.all(
    [...threads.values()].slice(0, max).map(async (m) => {
      const r = await googleFetch(`${API()}/gmail/v1/users/me/messages/${encodeURIComponent(m.id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`, { headers }).catch(() => null);
      if (!r?.ok) return null;
      const p = MessageMeta.safeParse(await r.json().catch(() => null));
      if (!p.success) return null;
      const h = (name: string) => p.data.payload?.headers?.find((x) => x.name.toLowerCase() === name)?.value ?? "";
      const ms = Number(p.data.internalDate);
      return { id: p.data.id, threadId: p.data.threadId, from: senderName(h("from")) || "(Expéditeur inconnu)", subject: h("subject").trim() || "(Sans objet)", date: Number.isFinite(ms) && ms > 0 ? new Date(ms) : null, unread: m.n };
    }),
  );
  return metas.filter((m): m is MailPreview => m !== null);
}
