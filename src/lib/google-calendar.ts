import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { parisMidnight } from "@/lib/status";
import { UserError } from "@/lib/user-error";

/** Google injoignable, trop lent ou en limite d'usage : à ne pas confondre avec « agenda non connecté ». */
export class GoogleDownError extends UserError {}
const DOWN = "Google ne répond pas pour le moment. Réessayez dans quelques minutes.";

/** Appel à Google avec un délai maximal (5 s en lecture) : une page ne l'attend jamais plus longtemps (audit du 28/12/2026). */
export async function googleFetch(url: string, init: RequestInit = {}, ms = 5000): Promise<Response> {
  try {
    return await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(ms) });
  } catch (e) {
    console.error("[google]", e instanceof Error ? e.name : e);
    throw new GoogleDownError(DOWN);
  }
}

const GError = z.object({ error: z.object({ errors: z.array(z.object({ reason: z.string().optional() })).optional() }) });

/** Un refus 403 veut dire « droit manquant » ou « trop de demandes » : le motif renvoyé par Google tranche. */
async function overQuota(res: Response) {
  const parsed = GError.safeParse(await res.json().catch(() => null));
  return parsed.success && !!parsed.data.error.errors?.some((e) => /rateLimitExceeded|quotaExceeded|dailyLimitExceeded/i.test(e.reason ?? ""));
}

/** Agenda Google en lecture seule (actif si GOOGLE_CALENDAR=true et SSO Google configuré). */
// Droits réduits le 29/12/2026 : lire les événements et la liste des agendas, au lieu de tout l'agenda (réglages, partages…).
export const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events.readonly";
export const CALENDAR_LIST_SCOPE = "https://www.googleapis.com/auth/calendar.calendarlist.readonly";
/** Anciens droits, plus larges : encore valables pour qui a connecté son agenda avant. */
const OLD_CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.readonly";
const OLD_EVENTS_SCOPE = "https://www.googleapis.com/auth/calendar.events";
export const calendarEnabled = () =>
  process.env.GOOGLE_CALENDAR === "true" && Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);

/**
 * Agenda en écriture (lot C6) : répondre aux invitations et créer des réunions Google Meet.
 * Droit calendar.events.owned (seulement les agendas dont la personne est propriétaire), demandé seulement si GOOGLE_CALENDAR_WRITE=true (apphosting.yaml) ; chacun l'accorde une fois.
 */
export const CALENDAR_EVENTS_SCOPE = "https://www.googleapis.com/auth/calendar.events.owned";
export const calendarWriteEnabled = () => calendarEnabled() && process.env.GOOGLE_CALENDAR_WRITE === "true";

/** Compteur de mails non lus (droit gmail.labels, non sensible : libellés et compteurs, aucun contenu de mail). */
export const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.labels";
/**
 * Aperçu des mails non lus sur l'accueil : expéditeur, objet, date (droit gmail.metadata : en-têtes et libellés,
 * jamais le contenu ni les pièces jointes). Demandé seulement par le bouton de l'accueil, jamais à la connexion.
 */
export const GMAIL_METADATA_SCOPE = "https://www.googleapis.com/auth/gmail.metadata";
export const gmailEnabled = () =>
  process.env.GOOGLE_GMAIL === "true" && Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);

/** Droits Google supplémentaires demandés selon les modules actifs (agenda, compteur de mails). */
export function extraScopes(withWrite = false, withMailPreview = false) {
  return [
    calendarEnabled() ? CALENDAR_SCOPE : null,
    calendarEnabled() ? CALENDAR_LIST_SCOPE : null,
    withWrite && calendarWriteEnabled() ? CALENDAR_EVENTS_SCOPE : null,
    gmailEnabled() ? GMAIL_SCOPE : null,
    withMailPreview && gmailEnabled() ? GMAIL_METADATA_SCOPE : null,
  ].filter((s): s is string => Boolean(s));
}

/** Paramètres d'autorisation Google pour obtenir un accès hors ligne aux modules actifs. */
/**
 * withWrite : ajoute le droit d'écriture de l'agenda (lot C6). Il n'est demandé que depuis l'agenda (« Autoriser »),
 * jamais à la connexion, pour qu'un écran de consentement incomplet ne bloque pas la connexion Google de tous.
 * include_granted_scopes garde ensuite le droit accordé lors des connexions suivantes.
 */
export function offlineParams(withWrite = false, withMailPreview = false): Record<string, string> {
  const extra = extraScopes(withWrite, withMailPreview);
  return extra.length ? { scope: ["openid", "email", "profile", ...extra].join(" "), access_type: "offline", include_granted_scopes: "true" } : {};
}

// Adresses surchargeables pour les tests (faux serveur Google).
const API = () => process.env.GOOGLE_API_BASE?.replace(/\/$/, "") || "https://www.googleapis.com";
const TOKEN_URL = () => process.env.GOOGLE_TOKEN_URL || "https://oauth2.googleapis.com/token";

function key() {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET manquant.");
  return createHash("sha256").update(`isoteams:google-token:${secret}`).digest();
}

export function encrypt(plain: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64url")).join(".");
}

export function decrypt(value: string): string | null {
  try {
    const [iv, tag, enc] = value.split(".").map((p) => Buffer.from(p, "base64url"));
    const d = createDecipheriv("aes-256-gcm", key(), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
  } catch {
    return null; // AUTH_SECRET changé ou valeur abîmée : il faudra reconnecter l'agenda.
  }
}

type GoogleAccount = { refresh_token?: string; access_token?: string; expires_at?: number; scope?: string };

/** Appelé à la connexion Google : garde le jeton si l'accès à l'agenda a été accordé. */
export async function storeGoogleToken(userId: string, account: GoogleAccount) {
  const scope = account.scope ?? "";
  const granted = scope.split(" ");
  if (![CALENDAR_SCOPE, OLD_CALENDAR_SCOPE, GMAIL_SCOPE, CALENDAR_EVENTS_SCOPE, OLD_EVENTS_SCOPE].some((s) => granted.includes(s))) return;
  const expiresAt = account.expires_at ? new Date(account.expires_at * 1000) : null;
  const existing = await db.googleToken.findUnique({ where: { userId } });
  if (account.refresh_token) {
    const data = { refreshEnc: encrypt(account.refresh_token), accessToken: account.access_token ? encrypt(account.access_token) : null, expiresAt, scope };
    await db.googleToken.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  } else if (existing) {
    // Google ne renvoie le jeton de rafraîchissement qu'au premier consentement : on garde l'ancien.
    await db.googleToken.update({ where: { userId }, data: { accessToken: account.access_token ? encrypt(account.access_token) : null, expiresAt, scope } });
  }
}

export class CalendarAuthError extends Error {}

export async function accessToken(userId: string): Promise<string | null> {
  const t = await db.googleToken.findUnique({ where: { userId } });
  if (!t) return null;
  // Jeton d'accès chiffré lui aussi (audit du 28/12/2026) ; une ancienne valeur en clair ne se déchiffre pas et est renouvelée.
  const current = t.accessToken && t.expiresAt && t.expiresAt.getTime() > Date.now() + 60_000 ? decrypt(t.accessToken) : null;
  if (current) return current;
  const refresh = decrypt(t.refreshEnc);
  if (!refresh) {
    await db.googleToken.deleteMany({ where: { userId } });
    return null;
  }
  const res = await googleFetch(TOKEN_URL(), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.AUTH_GOOGLE_ID ?? "",
      client_secret: process.env.AUTH_GOOGLE_SECRET ?? "",
      refresh_token: refresh,
      grant_type: "refresh_token",
    }),
  });
  const parsed = TokenResponse.safeParse(await res.json().catch(() => ({})));
  const body = parsed.success ? parsed.data : {};
  if (!res.ok || !body.access_token) {
    // invalid_grant : accès révoqué par la personne ou par l'administrateur Workspace.
    if (body.error === "invalid_grant") {
      // deleteMany : plusieurs lectures simultanées peuvent constater la révocation en même temps.
      await db.googleToken.deleteMany({ where: { userId, refreshEnc: t.refreshEnc } });
      return null;
    }
    throw new GoogleDownError(DOWN);
  }
  await db.googleToken.updateMany({
    where: { userId },
    data: { accessToken: encrypt(body.access_token), expiresAt: new Date(Date.now() + (body.expires_in ?? 3600) * 1000) },
  });
  return body.access_token;
}

/** Réponse du serveur de jetons Google (champs utilisés seulement). */
const TokenResponse = z.object({ access_token: z.string().optional(), expires_in: z.number().optional(), error: z.string().optional() });

async function gget<S extends z.ZodType>(userId: string, token: string, path: string, params: Record<string, string>, schema: S): Promise<z.infer<S>> {
  const res = await googleFetch(`${API()}${path}?${new URLSearchParams(params)}`, { headers: { authorization: `Bearer ${token}` } });
  if (res.status === 401) await db.googleToken.updateMany({ where: { userId }, data: { accessToken: null, expiresAt: null } });
  if (res.status === 401 || (res.status === 403 && !(await overQuota(res)))) throw new CalendarAuthError("Accès à l'agenda refusé par Google.");
  if (!res.ok) throw new GoogleDownError(DOWN);
  const parsed = schema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new GoogleDownError("Réponse inattendue de Google. Réessayez dans quelques minutes.");
  return parsed.data;
}

export type CalendarInfo = { id: string; name: string; color: string; primary: boolean };
export type CalendarEvent = {
  id: string;
  calendarId: string;
  title: string;
  start: Date;
  end: Date;
  allDay: boolean;
  location: string | null;
  meetUrl: string | null;
  htmlLink: string | null;
  color: string;
  /** Identifiant Google de l'événement (agenda Google seulement) */
  eventId?: string;
  /** Ma réponse à l'invitation (accepted, declined, tentative, needsAction) ; absente si je ne suis pas invité */
  myResponse?: string | null;
  /** Je suis invité sans être l'organisateur : je peux répondre (lot C6) */
  canRespond?: boolean;
};

// Réponses de l'API Google Agenda, vérifiées à la réception (champs utilisés seulement, les autres sont ignorés).
const GCalList = z.object({
  items: z
    .array(
      z.object({
        id: z.string(),
        summary: z.string().optional(),
        summaryOverride: z.string().optional(),
        backgroundColor: z.string().optional(),
        primary: z.boolean().optional(),
        selected: z.boolean().optional(),
        hidden: z.boolean().optional(),
      }),
    )
    .optional(),
});
const GDate = z.object({ date: z.string().optional(), dateTime: z.string().optional() });
const GEvents = z.object({
  items: z
    .array(
      z.object({
        id: z.string(),
        status: z.string().optional(),
        summary: z.string().optional(),
        location: z.string().optional(),
        htmlLink: z.string().optional(),
        hangoutLink: z.string().optional(),
        visibility: z.string().optional(),
        start: GDate.optional(),
        end: GDate.optional(),
        conferenceData: z.object({ entryPoints: z.array(z.object({ entryPointType: z.string().optional(), uri: z.string().optional() })).optional() }).optional(),
        attendees: z.array(z.object({ self: z.boolean().optional(), responseStatus: z.string().optional() })).optional(),
        organizer: z.object({ self: z.boolean().optional() }).optional(),
      }),
    )
    .optional(),
});
type GEvents = z.infer<typeof GEvents>;

const MAX_CALENDARS = 10;

/** Date « journée entière » (AAAA-MM-JJ) : minuit à Paris. */
function allDayDate(s: string) {
  return parisMidnight(new Date(`${s}T12:00:00Z`), 0);
}

/** Événements entre deux instants, pour les agendas cochés dans Google Agenda. null = agenda non connecté. */
export async function loadCalendar(userId: string, from: Date, to: Date) {
  const token = await accessToken(userId);
  if (!token) return null;
  const list = await gget(userId, token, "/calendar/v3/users/me/calendarList", { minAccessRole: "reader" }, GCalList);
  const calendars: CalendarInfo[] = (list.items ?? [])
    .filter((c) => c.primary || (c.selected && !c.hidden))
    .sort((a, b) => Number(Boolean(b.primary)) - Number(Boolean(a.primary)))
    .slice(0, MAX_CALENDARS)
    .map((c) => ({ id: c.id, name: c.summaryOverride || c.summary || c.id, color: c.backgroundColor || "#3d5a99", primary: Boolean(c.primary) }));
  const failed: string[] = []; // agendas secondaires illisibles : signalés à l'écran
  const results = await Promise.all(
    calendars.map(async (cal) => {
      const data = await gget(userId, token, `/calendar/v3/calendars/${encodeURIComponent(cal.id)}/events`, {
        timeMin: from.toISOString(),
        timeMax: to.toISOString(),
        singleEvents: "true",
        orderBy: "startTime",
        maxResults: "250",
        timeZone: "Europe/Paris",
      }, GEvents).catch((e) => {
        // Agenda principal illisible : l'erreur est montrée. Un agenda vide ferait croire à une journée libre.
        if (cal.primary) throw e;
        failed.push(cal.name);
        return { items: [] } as GEvents; // un agenda secondaire en erreur n'empêche pas l'affichage des autres
      });
      return (data.items ?? [])
        .filter((e) => e.status !== "cancelled" && !e.attendees?.some((a) => a.self && a.responseStatus === "declined"))
        .map((e): CalendarEvent | null => {
          const allDay = Boolean(e.start?.date);
          const start = e.start?.dateTime ? new Date(e.start.dateTime) : e.start?.date ? allDayDate(e.start.date) : null;
          const end = e.end?.dateTime ? new Date(e.end.dateTime) : e.end?.date ? allDayDate(e.end.date) : null;
          if (!start || !end || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
          const meet = e.hangoutLink || e.conferenceData?.entryPoints?.find((p) => p.entryPointType === "video")?.uri || null;
          return {
            id: `${cal.id}:${e.id}`,
            calendarId: cal.id,
            title: e.summary?.trim() || (e.visibility === "private" ? "Occupé" : "(Sans titre)"),
            start,
            end,
            allDay,
            location: e.location ?? null,
            meetUrl: meet && /^https:\/\//.test(meet) ? meet : null,
            htmlLink: e.htmlLink && /^https:\/\/(www\.)?google\.com\//.test(e.htmlLink) ? e.htmlLink : null,
            color: cal.color,
            eventId: e.id,
            myResponse: e.attendees?.find((a) => a.self)?.responseStatus ?? null,
            canRespond: !!e.attendees?.some((a) => a.self) && !e.organizer?.self,
          };
        })
        .filter((e): e is CalendarEvent => e !== null);
    }),
  );
  return { calendars, failed, events: results.flat().sort((a, b) => a.start.getTime() - b.start.getTime()) };
}

export async function disconnectCalendar(userId: string) {
  const t = await db.googleToken.findUnique({ where: { userId } });
  if (!t) return;
  const refresh = decrypt(t.refreshEnc);
  await db.googleToken.deleteMany({ where: { userId } });
  if (refresh && !process.env.GOOGLE_TOKEN_URL) {
    // Révocation côté Google (best effort).
    await googleFetch("https://oauth2.googleapis.com/revoke", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token: refresh }),
    }).catch(() => {});
  }
}

/** Droit d'écriture accordé par la personne (lot C6). */
export async function hasCalendarWrite(userId: string) {
  const t = await db.googleToken.findUnique({ where: { userId }, select: { scope: true } });
  return !!t?.scope?.split(" ").some((s) => s === CALENDAR_EVENTS_SCOPE || s === OLD_EVENTS_SCOPE);
}

async function gsend(userId: string, method: "POST" | "PATCH", path: string, params: Record<string, string>, body: unknown): Promise<unknown> {
  const token = await accessToken(userId);
  if (!token) throw new CalendarAuthError("Agenda Google non connecté.");
  const res = await googleFetch(`${API()}${path}?${new URLSearchParams(params)}`, {
    method,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  }, 15_000);
  if (res.status === 403 && (await overQuota(res))) throw new UserError("Google reçoit trop de demandes pour le moment. Réessayez dans quelques minutes.");
  if (res.status === 401 || res.status === 403) throw new CalendarAuthError("Google refuse cette action : autorisez IsoTeams à modifier votre agenda.");
  if (!res.ok) throw new UserError("Google n’a pas accepté la demande. Réessayez.");
  return (await res.json().catch(() => ({}))) as unknown;
}

const GEvent = z.object({
  attendees: z.array(z.object({ email: z.string().optional(), self: z.boolean().optional(), responseStatus: z.string().optional(), comment: z.string().optional() }).passthrough()).optional(),
});

/** Répond à une invitation : accepte, refuse ou « provisoire », avec un message facultatif (l'organisateur est prévenu). */
export async function respondToEvent(userId: string, calendarId: string, eventId: string, response: "accepted" | "declined" | "tentative", comment?: string) {
  const token = await accessToken(userId);
  if (!token) throw new CalendarAuthError("Agenda Google non connecté.");
  const path = `/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`;
  const ev = await gget(userId, token, path, { fields: "attendees" }, GEvent);
  const attendees = ev.attendees ?? [];
  if (!attendees.some((a) => a.self)) throw new UserError("Vous n’êtes pas invité à cet événement.");
  const next = attendees.map((a) => (a.self ? { ...a, responseStatus: response, ...(comment ? { comment: comment.slice(0, 300) } : {}) } : a));
  await gsend(userId, "PATCH", path, { sendUpdates: "all" }, { attendees: next });
}

/** Crée une réunion dans l'agenda principal avec un lien Google Meet automatique et invite les participants. */
export async function createMeeting(userId: string, m: { title: string; start: Date; minutes: number; emails: string[]; description?: string }) {
  const end = new Date(m.start.getTime() + m.minutes * 60_000);
  const data = (await gsend(userId, "POST", "/calendar/v3/calendars/primary/events", { conferenceDataVersion: "1", sendUpdates: "all" }, {
    summary: m.title,
    description: m.description,
    start: { dateTime: m.start.toISOString(), timeZone: "Europe/Paris" },
    end: { dateTime: end.toISOString(), timeZone: "Europe/Paris" },
    attendees: m.emails.map((email) => ({ email })),
    conferenceData: { createRequest: { requestId: randomBytes(12).toString("hex"), conferenceSolutionKey: { type: "hangoutsMeet" } } },
  })) as { hangoutLink?: string; htmlLink?: string };
  return { meetUrl: data.hangoutLink ?? null, htmlLink: data.htmlLink ?? null };
}
