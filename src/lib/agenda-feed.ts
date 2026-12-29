import "server-only";
import { addDays, dayStart, dedupeEvents, nextWorkday, pickNext, today } from "@/lib/agenda";
import { calendarEnabled, CalendarAuthError, loadCalendar, type CalendarEvent } from "@/lib/google-calendar";
import { loadSubscriptions } from "@/lib/ics-subscriptions";

/**
 * Événements à venir pour l'accueil et la barre du haut (agenda Google + calendriers ajoutés).
 * Cache mémoire de 3 minutes par personne et par période : la page d'accueil et la barre se recalculent
 * souvent (rechargement intelligent), Google n'est interrogé qu'une fois par période de cache.
 */
const TTL_MS = 3 * 60_000;
const MAX_ENTRIES = 500;

/**
 * google : agenda Google connecté ; connected : au moins une source (Google ou calendrier ajouté).
 * calendars : agendas lus (Google et calendriers ajoutés), pour choisir ceux de l'Accueil (lot G).
 * down : Google connecté mais injoignable (les derniers événements connus restent affichés) ;
 * failed : agendas secondaires illisibles. Les doublons sont retirés à l'affichage, après le filtre des agendas masqués.
 */
export type AgendaFeed = { connected: boolean; google: boolean; down: boolean; failed: string[]; events: CalendarEvent[]; calendars: { id: string; name: string; color: string }[] };

const RETRY_MS = 30_000; // après une panne ou un refus, on réessaie vite
const WAIT_MS = 1500; // relecture : au-delà, on affiche les derniers événements connus

const g = globalThis as unknown as { __agendaFeed?: Map<string, { value: AgendaFeed; until: number }>; __agendaLoads?: Map<string, Promise<AgendaFeed>> };
const cacheMap = (g.__agendaFeed ??= new Map());
const loads = (g.__agendaLoads ??= new Map());

async function load(userId: string, from: Date, to: Date, old: AgendaFeed | undefined): Promise<{ value: AgendaFeed; ttl: number }> {
  let down = false;
  let refused = false;
  const [google, ics] = await Promise.all([
    calendarEnabled()
      ? loadCalendar(userId, from, to).catch((e) => {
          if (e instanceof CalendarAuthError) refused = true;
          else {
            down = true;
            console.error("[agenda-feed:google]", e);
          }
          return null;
        })
      : null,
    loadSubscriptions(userId, from, to).catch((e) => {
      console.error("[agenda-feed:ics]", e);
      return { events: [] as CalendarEvent[], subscriptions: [] };
    }),
  ]);
  const isIcs = (id: string) => id.startsWith("ics:");
  const googleEvents = google?.events ?? (down ? (old?.events.filter((e) => !isIcs(e.calendarId)) ?? []) : []);
  const googleCalendars = google?.calendars.map((c) => ({ id: c.id, name: c.primary ? `${c.name} (principal)` : c.name, color: c.color })) ?? (down ? (old?.calendars.filter((c) => !isIcs(c.id)) ?? []) : []);
  const events = [...googleEvents, ...ics.events].sort((a, b) => a.start.getTime() - b.start.getTime());
  const calendars = [...googleCalendars, ...ics.subscriptions.map((c) => ({ id: `ics:${c.id}`, name: c.name, color: c.color }))];
  return {
    value: { connected: Boolean(google) || down || ics.subscriptions.length > 0, google: Boolean(google) || down, down, failed: google?.failed ?? [], events, calendars },
    ttl: down || refused || google?.failed.length ? RETRY_MS : TTL_MS,
  };
}

/** Événements entre deux instants, avec cache. */
export async function agendaFeed(userId: string, from: Date, to: Date): Promise<AgendaFeed> {
  const key = `${userId}|${from.getTime()}|${to.getTime()}`;
  const hit = cacheMap.get(key);
  if (hit && Date.now() < hit.until) return hit.value;
  let running = loads.get(key);
  if (!running) {
    running = load(userId, from, to, hit?.value)
      .then(({ value, ttl }) => {
        // Oublié entre-temps (réunion créée, calendrier retiré) : le résultat ne remplace pas une lecture plus récente.
        if (loads.get(key) === running) {
          if (cacheMap.size >= MAX_ENTRIES) cacheMap.clear();
          cacheMap.set(key, { value, until: Date.now() + ttl });
        }
        return value;
      })
      .finally(() => {
        if (loads.get(key) === running) loads.delete(key);
      });
    loads.set(key, running);
  }
  if (!hit) return running;
  // Google lent : la page n'attend pas, elle montre les derniers événements connus (audit du 28/12/2026).
  running.catch(() => {});
  return Promise.race([running, new Promise<AgendaFeed>((ok) => setTimeout(() => ok(hit.value), WAIT_MS))]);
}

/** Événements des agendas affichés, sans doublon (le filtre passe avant : la copie d'un agenda masqué ne compte pas). */
export const shownEvents = (feed: AgendaFeed, hidden: Set<string>) => dedupeEvents(feed.events.filter((e) => !hidden.has(e.calendarId)));

/** Après une création de réunion ou une réponse à une invitation : on relit l'agenda au prochain affichage. */
export function forgetAgendaFeed(userId: string) {
  for (const map of [cacheMap, loads]) for (const key of map.keys()) if (key.startsWith(`${userId}|`)) map.delete(key);
}

/** Calendrier ajouté ou retiré pour tout le monde. */
export function forgetAllAgendaFeeds() {
  cacheMap.clear();
  loads.clear();
}

/** Événements d'aujourd'hui et du jour ouvré suivant (vendredi → lundi). */
export async function upcomingAgenda(userId: string) {
  const day = today();
  const next = nextWorkday(day);
  return { next, ...(await agendaFeed(userId, dayStart(day), dayStart(addDays(next, 1)))) };
}

/**
 * Prochain événement avec horaire : celui en cours (le dernier commencé), sinon le suivant, sur 7 jours.
 * Les journées entières (jours fériés, congés) sont ignorées : elles n'ont pas d'heure à annoncer.
 */
export async function nextEvent(userId: string, now = new Date(), hidden: string[] = []): Promise<CalendarEvent | null> {
  const day = today();
  const feed = await agendaFeed(userId, dayStart(day), dayStart(addDays(day, 7)));
  // Agendas masqués de l'Accueil (lot G) : masqués aussi dans la barre du haut (audit du 23/12/2026).
  return pickNext(shownEvents(feed, new Set(hidden)), now);
}
