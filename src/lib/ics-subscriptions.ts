import "server-only";
import { lookup } from "node:dns/promises";
import { request } from "node:https";
import type { LookupFunction } from "node:net";
import { isIP } from "node:net";
import { privateAddress } from "@/lib/net-guard";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { expandIcs, parseIcs, type IcsEvent } from "@/lib/ics";
import type { CalendarEvent } from "@/lib/google-calendar";
import { UserError } from "@/lib/user-error";

/** Abonnements ICS de l'agenda (lot C5) : lecture seule, relus au plus toutes les 6 h, https uniquement. */

export const ICS_REFRESH_MS = 6 * 3600_000;
const MAX_BYTES = 5 * 1024 * 1024;
export const MAX_SUBSCRIPTIONS = 10;

/** Abonnement proposé à l'administrateur (données publiques Etalab, jours fériés de métropole 2021 à 2031 au 16/12/2026). */
export const HOLIDAYS_FR = { name: "Jours fériés France", url: "https://etalab.github.io/jours-feries-france-data/ics/jours_feries_metropole.ics", color: "#b9403b" };

export const ICS_COLORS = ["#3e7c6b", "#2b6cb0", "#7a4e9c", "#e7711b", "#b9403b", "#1e304f", "#8a6d1f", "#4a5568"];

/** Vérifie une adresse d'abonnement : https, sans identifiants, hôte public. Renvoie un message d'erreur ou null. */
export async function checkIcsUrl(raw: string): Promise<string | null> {
  let u: URL;
  try {
    u = new URL(raw.trim().replace(/^webcal:\/\//i, "https://"));
  } catch {
    return "Adresse invalide.";
  }
  if (u.protocol !== "https:") return "Seules les adresses https:// sont acceptées.";
  if (u.username || u.password) return "L’adresse ne doit pas contenir d’identifiant ni de mot de passe.";
  if (u.port && u.port !== "443") return "Port non autorisé.";
  try {
    await publicAddresses(u.hostname);
  } catch (e) {
    return e instanceof Error ? e.message : "Serveur introuvable.";
  }
  return null;
}

/** Adresses IP publiques d'un hôte ; lève une erreur si l'hôte est introuvable ou si une adresse est privée. */
async function publicAddresses(hostname: string): Promise<{ address: string; family: number }[]> {
  const host = hostname.replace(/^\[|\]$/g, "");
  let addrs: { address: string; family: number }[];
  try {
    addrs = isIP(host) ? [{ address: host, family: isIP(host) }] : await lookup(host, { all: true });
  } catch {
    throw new UserError("Serveur introuvable.");
  }
  if (addrs.length === 0 || addrs.some((a) => privateAddress(a.address))) throw new UserError("Cette adresse n’est pas accessible depuis IsoTeams.");
  return addrs;
}

/**
 * Résolution DNS utilisée au moment de la connexion : elle revérifie les adresses, donc l'IP contactée est
 * forcément une IP contrôlée (pas de second tirage DNS entre la vérification et le téléchargement).
 */
const checkedLookup: LookupFunction = (hostname, options, callback) => {
  publicAddresses(hostname).then(
    (addrs) => {
      if (options.all) (callback as unknown as (e: null, a: { address: string; family: number }[]) => void)(null, addrs);
      else callback(null, addrs[0].address, addrs[0].family);
    },
    (e: Error) => callback(Object.assign(e, { code: "EBLOCKED" }), "", 0),
  );
};

type Fetched = { status: number; location: string | null; body: Buffer | null };

/** Une requête GET https (10 s, 5 Mo), sans suivre les redirections, connectée via checkedLookup. */
function get(url: string): Promise<Fetched> {
  return new Promise((resolve, reject) => {
    // Délai total (et non d'inactivité) : un serveur qui envoie un octet toutes les 3 s est coupé aussi.
    const total = setTimeout(() => req.destroy(new Error("Le serveur du calendrier est trop lent.")), 20_000);
    const req = request(url, { method: "GET", lookup: checkedLookup, timeout: 10_000, headers: { Accept: "text/calendar, text/plain;q=0.5", "User-Agent": "IsoTeams-agenda" } }, (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400) {
        res.resume();
        return resolve({ status, location: res.headers.location ?? null, body: null });
      }
      if (status < 200 || status >= 300) {
        res.resume();
        return resolve({ status, location: null, body: null });
      }
      const chunks: Buffer[] = [];
      let size = 0;
      res.on("data", (c: Buffer) => {
        size += c.byteLength;
        if (size > MAX_BYTES) {
          req.destroy(new Error("Calendrier trop volumineux (5 Mo au plus)."));
          return;
        }
        chunks.push(c);
      });
      res.on("end", () => resolve({ status, location: null, body: Buffer.concat(chunks) }));
      res.on("error", reject);
    });
    req.on("timeout", () => req.destroy(new Error("Le serveur du calendrier ne répond pas.")));
    req.on("error", reject);
    req.on("close", () => clearTimeout(total));
    req.end();
  });
}

/** https:// à partir d'une adresse saisie (webcal:// accepté). */
export function normalizeIcsUrl(raw: string) {
  return raw.trim().replace(/^webcal:\/\//i, "https://");
}

/** Télécharge le fichier (10 s, 5 Mo, 3 redirections https au plus, chacune revérifiée, IP contrôlée à la connexion). */
async function download(url: string): Promise<string> {
  let current = url;
  for (let hop = 0; hop < 4; hop++) {
    const bad = await checkIcsUrl(current);
    if (bad) throw new UserError(bad);
    const res = await get(current);
    if (res.status >= 300 && res.status < 400) {
      if (!res.location) throw new UserError("Redirection sans adresse.");
      current = new URL(res.location, current).toString();
      continue;
    }
    if (!res.body) throw new UserError(`Le serveur du calendrier a répondu ${res.status}.`);
    const text = new TextDecoder("utf-8").decode(res.body);
    if (!/BEGIN:VCALENDAR/i.test(text)) throw new UserError("Ce n’est pas un fichier de calendrier (ICS).");
    return text;
  }
  throw new UserError("Trop de redirections.");
}

/** Télécharge et lit un calendrier (utilisé à l'ajout pour vérifier l'adresse). */
export async function fetchIcs(url: string): Promise<IcsEvent[]> {
  return parseIcs(await download(url));
}

type Sub = { id: string; url: string; events: Prisma.JsonValue | null; fetchedAt: Date | null };

const cachedEvents = (sub: Sub) => (Array.isArray(sub.events) ? (sub.events as unknown as IcsEvent[]) : []);

/** Relit un abonnement s'il date de plus de 6 h ; en cas d'erreur, garde les derniers événements lus. */
async function refresh(sub: Sub, now: Date): Promise<IcsEvent[]> {
  const cached = cachedEvents(sub);
  if (sub.fetchedAt && now.getTime() - sub.fetchedAt.getTime() < ICS_REFRESH_MS) return cached;
  try {
    const events = await fetchIcs(sub.url);
    await db.calendarSubscription.update({ where: { id: sub.id }, data: { events: events as unknown as Prisma.InputJsonValue, fetchedAt: now, error: null } });
    return events;
  } catch (e) {
    // Échec : on réessaie au plus tôt dans 6 h (pas de requête à chaque affichage), les anciens événements restent.
    await db.calendarSubscription.update({ where: { id: sub.id }, data: { fetchedAt: now, error: e instanceof Error ? e.message.slice(0, 200) : "Lecture impossible." } });
    return cached;
  }
}

export type SubscriptionInfo = { id: string; name: string; color: string; shared: boolean; error: string | null; mine: boolean };

/**
 * Relecture des calendriers par la tâche planifiée (audit du 23/12/2026), plus pendant l'affichage d'une page :
 * au plus `limit` abonnements de plus de 6 h par passage, chacun réservé avant lecture (pas de double lecture
 * quand deux instances tournent). Les pages lisent les événements déjà enregistrés.
 */
export async function refreshDueSubscriptions(now = new Date(), limit = 5) {
  const stale = new Date(now.getTime() - ICS_REFRESH_MS);
  const due = await db.calendarSubscription.findMany({ where: { OR: [{ fetchedAt: null }, { fetchedAt: { lt: stale } }] }, orderBy: { fetchedAt: "asc" }, take: limit });
  let done = 0;
  for (const sub of due) {
    const claimed = await db.calendarSubscription.updateMany({ where: { id: sub.id, OR: [{ fetchedAt: null }, { fetchedAt: { lt: stale } }] }, data: { fetchedAt: now } });
    if (claimed.count !== 1) continue;
    await refresh({ ...sub, fetchedAt: null }, now).catch((e) => console.error("[ics:refresh]", e));
    done++;
  }
  return done;
}

/** Abonnements visibles (les siens et ceux de l'administrateur) et leurs événements sur [from, to[. */
export async function loadSubscriptions(userId: string, from: Date, to: Date) {
  const subs = await db.calendarSubscription.findMany({ where: { OR: [{ userId }, { userId: null }] }, orderBy: [{ userId: "asc" }, { createdAt: "asc" }] });
  const now = new Date();
  // Lecture pendant l'affichage seulement pour un calendrier jamais lu ; sinon les événements enregistrés
  // (la tâche planifiée les relit toutes les 6 h).
  const lists = await Promise.all(subs.map((s) => (s.fetchedAt ? Promise.resolve(cachedEvents(s)) : refresh(s, now).catch(() => [] as IcsEvent[]))));
  // Un calendrier illisible n'enlève que ses propres événements (audit du 28/12/2026).
  const expand = (s: { id: string }, list: IcsEvent[]) => {
    try {
      return expandIcs(list, from, to);
    } catch (e) {
      console.error("[ics:expand]", s.id, e);
      return [];
    }
  };
  const events: CalendarEvent[] = subs.flatMap((s, i) =>
    expand(s, lists[i]).map((o) => ({
      id: `ics:${s.id}:${o.uid}`,
      calendarId: `ics:${s.id}`,
      title: o.title,
      start: o.start,
      end: o.end,
      allDay: o.allDay,
      location: o.location,
      meetUrl: null,
      htmlLink: o.url,
      color: s.color,
    })),
  );
  const infos: SubscriptionInfo[] = subs.map((s) => ({ id: s.id, name: s.name, color: s.color, shared: s.userId === null, error: s.error, mine: s.userId === userId }));
  return { events, subscriptions: infos };
}
