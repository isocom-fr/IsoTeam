/** Calculs d'affichage de l'agenda (heure de Paris). Pur : testable sans base ni réseau. */
import { parisDay, parisMidnight, STATUS_TZ } from "@/lib/status";

export type AgendaView = "jour" | "semaine" | "mois";
export const VIEWS: [AgendaView, string][] = [
  ["jour", "Jour"],
  ["semaine", "Semaine"],
  ["mois", "Mois"],
];

const weekdayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: STATUS_TZ, weekday: "short" });
const WD = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function isDay(s: unknown): s is string {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T12:00:00Z`));
}

/** Midi UTC du jour donné : point de référence stable pour les calculs en heure de Paris. */
const noon = (day: string) => new Date(`${day}T12:00:00Z`);

export function addDays(day: string, n: number) {
  const d = noon(day);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Lundi de la semaine du jour donné. */
export function mondayOf(day: string) {
  return addDays(day, -WD.indexOf(weekdayFmt.format(noon(day))));
}

/** Jours affichés pour une vue. */
export function viewDays(day: string, view: AgendaView): string[] {
  if (view === "jour") return [day];
  if (view === "mois") return monthGrid(day).flat();
  const mon = mondayOf(day);
  return Array.from({ length: 7 }, (_, i) => addDays(mon, i));
}

/** Début (minuit à Paris) d'un jour AAAA-MM-JJ. */
export const dayStart = (day: string) => parisMidnight(noon(day), 0);

/** Jour précédent / suivant pour la navigation. */
export function shift(day: string, view: AgendaView, dir: -1 | 1) {
  if (view === "jour") return addDays(day, dir);
  if (view === "mois") return dir < 0 ? addDays(`${day.slice(0, 7)}-01`, -1).slice(0, 8) + "01" : addDays(`${day.slice(0, 7)}-28`, 7).slice(0, 8) + "01";
  return addDays(mondayOf(day), 7 * dir);
}

const clockFmt = new Intl.DateTimeFormat("en-GB", { timeZone: STATUS_TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** Minutes lues sur l'horloge de Paris (14 h = 840), même un jour de changement d'heure. */
export function clockMinutes(d: Date) {
  const [h, m] = clockFmt.format(d).split(":").map(Number);
  return h * 60 + m;
}

/** Événement avec horaire à annoncer : en cours (le dernier commencé), sinon le prochain. Un salon de 3 jours ne masque pas la réunion en cours. */
export function pickNext<E extends { start: Date; end: Date; allDay: boolean }>(events: E[], now: Date): E | null {
  const left = events.filter((e) => !e.allDay && e.end > now).sort((a, b) => a.start.getTime() - b.start.getTime());
  const live = left.filter((e) => e.start <= now);
  const next = left.find((e) => e.start > now);
  const current = live.at(-1);
  // Événement en cours commencé il y a plus de 12 h : la réunion suivante passe avant.
  if (current && next && now.getTime() - current.start.getTime() > 12 * 3600_000) return next;
  return current ?? next ?? null;
}

export type Timed = { id: string; start: Date; end: Date };
export type Placed<T> = T & { top: number; height: number; col: number; cols: number };

/**
 * Place les événements d'un jour en minutes depuis minuit (Paris) et répartit en colonnes
 * les événements qui se chevauchent.
 */
export function layoutDay<T extends Timed>(events: T[], day: string): Placed<T>[] {
  const from = dayStart(day).getTime();
  const to = dayStart(addDays(day, 1)).getTime();
  const items = events
    .filter((e) => e.end.getTime() > from && e.start.getTime() < to)
    .map((e) => {
      const top = e.start.getTime() <= from ? 0 : clockMinutes(e.start);
      const bottom = e.end.getTime() >= to ? 24 * 60 : clockMinutes(e.end);
      return { ...e, top, height: Math.max(bottom - top, 15), col: 0, cols: 1 };
    })
    .sort((a, b) => a.top - b.top || b.height - a.height);
  // Groupes d'événements qui se chevauchent : chaque groupe partage la largeur.
  let group: typeof items = [];
  let groupEnd = -1;
  const flush = () => {
    const ends: number[] = [];
    for (const e of group) {
      let c = ends.findIndex((end) => end <= e.top);
      if (c === -1) {
        c = ends.length;
        ends.push(0);
      }
      ends[c] = e.top + e.height;
      e.col = c;
    }
    for (const e of group) e.cols = ends.length;
    group = [];
  };
  for (const e of items) {
    if (e.top >= groupEnd && group.length) flush();
    group.push(e);
    groupEnd = Math.max(groupEnd, e.top + e.height);
  }
  if (group.length) flush();
  return items;
}

/** Plage horaire affichée : 7 h à 20 h, élargie si un événement en sort. */
export function hourRange(placed: { top: number; height: number }[]) {
  let first = 7;
  let last = 20;
  for (const e of placed) {
    first = Math.min(first, Math.floor(e.top / 60));
    last = Math.max(last, Math.ceil((e.top + e.height) / 60));
  }
  return [Math.max(first, 0), Math.min(last, 24)] as const;
}

export const today = () => parisDay(new Date());

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("fr-FR", { timeZone: STATUS_TZ, ...o });
export const fmtTime = fmt({ hour: "2-digit", minute: "2-digit" });
export const fmtWeekday = fmt({ weekday: "short" });
export const fmtDayNum = fmt({ day: "numeric" });
export const fmtDayLong = fmt({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
export const fmtMonthYear = fmt({ month: "long", year: "numeric" });
export const fmtDayMonth = fmt({ day: "numeric", month: "long" });

/** Titre de la période : « 1 – 5 décembre 2026 », « 29 décembre 2026 – 2 janvier 2027 »… */
export function periodTitle(days: string[]) {
  const a = noon(days[0]);
  const b = noon(days[days.length - 1]);
  if (days.length === 1) return fmtDayLong.format(a);
  const sameMonth = days[0].slice(0, 7) === days[days.length - 1].slice(0, 7);
  const sameYear = days[0].slice(0, 4) === days[days.length - 1].slice(0, 4);
  if (sameMonth) return `${fmtDayNum.format(a)} – ${fmtDayNum.format(b)} ${fmtMonthYear.format(b)}`;
  if (sameYear) return `${fmtDayMonth.format(a)} – ${fmtDayMonth.format(b)} ${b.getUTCFullYear()}`;
  return `${fmtDayMonth.format(a)} ${a.getUTCFullYear()} – ${fmtDayMonth.format(b)} ${b.getUTCFullYear()}`;
}

/** Grille du mini-calendrier : semaines (lundi → dimanche) du mois contenant `day`. */
export function monthGrid(day: string) {
  const first = `${day.slice(0, 7)}-01`;
  const start = mondayOf(first);
  const weeks: string[][] = [];
  let d = start;
  do {
    const w = Array.from({ length: 7 }, (_, i) => addDays(d, i));
    weeks.push(w);
    d = addDays(d, 7);
  } while (d.slice(0, 7) === day.slice(0, 7));
  return weeks;
}

export const noonOf = noon;

/** Vue mois : événements d'un jour (Paris), journée entière d'abord puis par heure de début. */
export function eventsOfDay<T extends { start: Date; end: Date; allDay: boolean }>(events: T[], day: string): T[] {
  const from = dayStart(day).getTime();
  const to = dayStart(addDays(day, 1)).getTime();
  return events
    .filter((e) => e.start.getTime() < to && e.end.getTime() > from)
    .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.getTime() - b.start.getTime());
}

/**
 * Un même événement présent dans plusieurs agendas (agenda personnel, agenda partagé, calendrier ajouté)
 * n'est affiché qu'une fois : même titre (casse et espaces ignorés), même début, même fin.
 * La première occurrence est gardée (agenda principal en premier), sauf si une copie permet de répondre à l'invitation ;
 * le lien Meet d'une copie est repris s'il manque.
 */
export function dedupeEvents<E extends { title: string; start: Date; end: Date; allDay: boolean; meetUrl: string | null; canRespond?: boolean }>(events: E[]): E[] {
  const index = new Map<string, number>();
  const out: E[] = [];
  for (const e of events) {
    const key = `${e.title.trim().replace(/\s+/g, " ").toLowerCase()}|${e.start.getTime()}|${e.end.getTime()}|${e.allDay}`;
    const i = index.get(key);
    if (i === undefined) {
      index.set(key, out.length);
      out.push(e);
    } else {
      // Copie où je peux répondre à l'invitation : préférée (boutons Accepter, Refuser…).
      const keep = !out[i].canRespond && e.canRespond ? e : out[i];
      out[i] = { ...keep, meetUrl: keep.meetUrl ?? out[i].meetUrl ?? e.meetUrl };
    }
  }
  return out;
}

/** Dimanche de Pâques (calendrier grégorien, méthode de Meeus). */
function easter(y: number) {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return `${y}-${String(Math.floor(n / 31)).padStart(2, "0")}-${String((n % 31) + 1).padStart(2, "0")}`;
}

/** Jour férié en France métropolitaine. */
export function isHoliday(day: string) {
  if (["01-01", "05-01", "05-08", "07-14", "08-15", "11-01", "11-11", "12-25"].includes(day.slice(5))) return true;
  const paques = easter(Number(day.slice(0, 4)));
  return [1, 39, 50].some((n) => addDays(paques, n) === day);
}

/** Dates d'un événement en toutes lettres, avec la date de fin s'il dure plusieurs jours. */
export function whenText(e: { start: Date; end: Date; allDay: boolean }) {
  const first = parisDay(e.start);
  const last = parisDay(new Date(e.end.getTime() - 1));
  if (e.allDay) return last > first ? `Du ${fmtDayLong.format(e.start)} au ${fmtDayLong.format(noon(last))}, toute la journée` : `${fmtDayLong.format(e.start)}, toute la journée`;
  if (last > first) return `Du ${fmtDayLong.format(e.start)}, ${fmtTime.format(e.start)}, au ${fmtDayLong.format(e.end)}, ${fmtTime.format(e.end)}`;
  return `${fmtDayLong.format(e.start)}, ${fmtTime.format(e.start)} – ${fmtTime.format(e.end)}`;
}

/** Jour ouvré suivant (lundi à vendredi, hors jours fériés) : vendredi ou samedi → lundi. */
export function nextWorkday(day: string): string {
  let d = addDays(day, 1);
  for (let i = 0; i < 10; i++) {
    const wd = new Date(`${d}T12:00:00Z`).getUTCDay();
    if (wd !== 0 && wd !== 6 && !isHoliday(d)) return d;
    d = addDays(d, 1);
  }
  return d;
}
