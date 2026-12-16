import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { expandIcs, parseIcs, type IcsEvent } from "@/lib/ics";
import type { CalendarEvent } from "@/lib/google-calendar";

/** Abonnements ICS de l'agenda (lot C5) : lecture seule, relus au plus toutes les 6 h, https uniquement. */

export const ICS_REFRESH_MS = 6 * 3600_000;
const MAX_BYTES = 5 * 1024 * 1024;
export const MAX_SUBSCRIPTIONS = 10;

/** Abonnement proposé à l'administrateur (données publiques Etalab, jours fériés de métropole 2021 à 2031 au 16/12/2026). */
export const HOLIDAYS_FR = { name: "Jours fériés France", url: "https://etalab.github.io/jours-feries-france-data/ics/jours_feries_metropole.ics", color: "#b9403b" };

export const ICS_COLORS = ["#3e7c6b", "#2b6cb0", "#7a4e9c", "#e7711b", "#b9403b", "#1e304f", "#8a6d1f", "#4a5568"];

/** Adresse privée, locale ou réservée : refusée (le serveur ne doit pas servir à atteindre le réseau interne). */
function privateAddress(ip: string) {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith("::ffff:")) return privateAddress(v.slice(7));
  return v === "::" || v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe8") || v.startsWith("fe9") || v.startsWith("fea") || v.startsWith("feb") || v.startsWith("ff");
}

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
  const host = u.hostname.replace(/^\[|\]$/g, "");
  try {
    const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
    if (addrs.length === 0 || addrs.some((a) => privateAddress(a.address))) return "Cette adresse n’est pas accessible depuis IsoTeams.";
  } catch {
    return "Serveur introuvable.";
  }
  return null;
}

/** https:// à partir d'une adresse saisie (webcal:// accepté). */
export function normalizeIcsUrl(raw: string) {
  return raw.trim().replace(/^webcal:\/\//i, "https://");
}

/** Télécharge le fichier (10 s, 5 Mo, 3 redirections https au plus, chacune revérifiée). */
async function download(url: string): Promise<string> {
  let current = url;
  for (let hop = 0; hop < 4; hop++) {
    const bad = await checkIcsUrl(current);
    if (bad) throw new Error(bad);
    const res = await fetch(current, { redirect: "manual", signal: AbortSignal.timeout(10_000), headers: { Accept: "text/calendar, text/plain;q=0.5", "User-Agent": "IsoTeams-agenda" }, cache: "no-store" });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) throw new Error("Redirection sans adresse.");
      current = new URL(loc, current).toString();
      continue;
    }
    if (!res.ok || !res.body) throw new Error(`Le serveur du calendrier a répondu ${res.status}.`);
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) {
        await reader.cancel();
        throw new Error("Calendrier trop volumineux (5 Mo au plus).");
      }
      chunks.push(value);
    }
    const text = new TextDecoder("utf-8").decode(Buffer.concat(chunks));
    if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error("Ce n’est pas un fichier de calendrier (ICS).");
    return text;
  }
  throw new Error("Trop de redirections.");
}

/** Télécharge et lit un calendrier (utilisé à l'ajout pour vérifier l'adresse). */
export async function fetchIcs(url: string): Promise<IcsEvent[]> {
  return parseIcs(await download(url));
}

type Sub = { id: string; url: string; events: Prisma.JsonValue | null; fetchedAt: Date | null };

/** Relit un abonnement s'il date de plus de 6 h ; en cas d'erreur, garde les derniers événements lus. */
async function refresh(sub: Sub, now: Date): Promise<IcsEvent[]> {
  const cached = Array.isArray(sub.events) ? (sub.events as unknown as IcsEvent[]) : [];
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

/** Abonnements visibles (les siens et ceux de l'administrateur) et leurs événements sur [from, to[. */
export async function loadSubscriptions(userId: string, from: Date, to: Date) {
  const subs = await db.calendarSubscription.findMany({ where: { OR: [{ userId }, { userId: null }] }, orderBy: [{ userId: "asc" }, { createdAt: "asc" }] });
  const now = new Date();
  const lists = await Promise.all(subs.map((s) => refresh(s, now).catch(() => [] as IcsEvent[])));
  const events: CalendarEvent[] = subs.flatMap((s, i) =>
    expandIcs(lists[i], from, to).map((o) => ({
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
