import "server-only";
import { addDays, dayStart, dedupeEvents, nextWorkday, today } from "@/lib/agenda";
import { calendarEnabled, CalendarAuthError, loadCalendar, type CalendarEvent } from "@/lib/google-calendar";
import { loadSubscriptions } from "@/lib/ics-subscriptions";

/**
 * Événements à venir pour l'accueil et la barre du haut (agenda Google + calendriers ajoutés).
 * Cache mémoire de 3 minutes par personne et par période : la page d'accueil et la barre se recalculent
 * souvent (rechargement intelligent), Google n'est interrogé qu'une fois par période de cache.
 */
const TTL_MS = 3 * 60_000;
const MAX_ENTRIES = 500;

/** google : agenda Google connecté ; connected : au moins une source (Google ou calendrier ajouté). */
/** calendars : agendas lus (Google et calendriers ajoutés), pour choisir ceux de l'Accueil (lot G). */
export type AgendaFeed = { connected: boolean; google: boolean; events: CalendarEvent[]; calendars: { id: string; name: string; color: string }[] };

const g = globalThis as unknown as { __agendaFeed?: Map<string, { value: AgendaFeed; at: number }> };
const cacheMap = (g.__agendaFeed ??= new Map());

async function load(userId: string, from: Date, to: Date): Promise<AgendaFeed> {
  const [google, ics] = await Promise.all([
    calendarEnabled()
      ? loadCalendar(userId, from, to).catch((e) => {
          if (!(e instanceof CalendarAuthError)) console.error("[agenda-feed:google]", e);
          return null;
        })
      : null,
    loadSubscriptions(userId, from, to).catch((e) => {
      console.error("[agenda-feed:ics]", e);
      return { events: [] as CalendarEvent[], subscriptions: [] };
    }),
  ]);
  const events = dedupeEvents([...(google?.events ?? []), ...ics.events].sort((a, b) => a.start.getTime() - b.start.getTime()));
  const calendars = [
    ...(google?.calendars ?? []).map((c) => ({ id: c.id, name: c.primary ? `${c.name} (principal)` : c.name, color: c.color })),
    ...ics.subscriptions.map((c) => ({ id: `ics:${c.id}`, name: c.name, color: c.color })),
  ];
  return { connected: Boolean(google) || ics.subscriptions.length > 0, google: Boolean(google), events, calendars };
}

/** Événements entre deux instants, avec cache. */
export async function agendaFeed(userId: string, from: Date, to: Date): Promise<AgendaFeed> {
  const key = `${userId}|${from.getTime()}|${to.getTime()}`;
  const hit = cacheMap.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const value = await load(userId, from, to);
  if (cacheMap.size >= MAX_ENTRIES) cacheMap.clear();
  cacheMap.set(key, { value, at: Date.now() });
  return value;
}

/** Après une création de réunion ou une réponse à une invitation : on relit l'agenda au prochain affichage. */
export function forgetAgendaFeed(userId: string) {
  for (const key of cacheMap.keys()) if (key.startsWith(`${userId}|`)) cacheMap.delete(key);
}

/** Événements d'aujourd'hui et du jour ouvré suivant (vendredi → lundi). */
export async function upcomingAgenda(userId: string) {
  const day = today();
  const next = nextWorkday(day);
  return { next, ...(await agendaFeed(userId, dayStart(day), dayStart(addDays(next, 1)))) };
}

/**
 * Prochain événement avec horaire : celui en cours, sinon le suivant, sur 7 jours.
 * Les journées entières (jours fériés, congés) sont ignorées : elles n'ont pas d'heure à annoncer.
 */
export async function nextEvent(userId: string, now = new Date(), hidden: string[] = []): Promise<CalendarEvent | null> {
  const day = today();
  const feed = await agendaFeed(userId, dayStart(day), dayStart(addDays(day, 7)));
  // Agendas masqués de l'Accueil (lot G) : masqués aussi dans la barre du haut (audit du 23/12/2026).
  const off = new Set(hidden);
  return feed.events.find((e) => !e.allDay && !off.has(e.calendarId) && e.end.getTime() > now.getTime()) ?? null;
}
