/** Statut personnel : message avec expiration et lieu de travail du jour (heure de Paris). */
export const STATUS_TZ = "Europe/Paris";

const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: STATUS_TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const partsFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: STATUS_TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", weekday: "short",
});

/** Jour calendaire à Paris, au format AAAA-MM-JJ. */
export function parisDay(d = new Date()) {
  return dayFmt.format(d);
}

/** Décalage de Paris par rapport à UTC à cet instant, en millisecondes. */
function parisOffset(d: Date) {
  const p = Object.fromEntries(partsFmt.formatToParts(d).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second));
  return asUtc - Math.floor(d.getTime() / 1000) * 1000;
}

/** Minuit (heure de Paris) dans `days` jours. */
export function parisMidnight(now: Date, days: number) {
  return parisAt(now, days, 0);
}

/** `hour` h (heure de Paris) dans `days` jours, juste même un jour de changement d'heure (audit du 23/12/2026). */
export function parisAt(now: Date, days: number, hour: number) {
  const [y, m, d] = parisDay(now).split("-").map(Number);
  return parisWallClock(y, m, d + days, hour);
}

/** Début (minuit, heure de Paris) du jour « AAAA-MM-JJ » saisi, plus `plus` jours ; null si la date est illisible. */
export function parisDayStart(day: string, plus = 0): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return null;
  const t = parisWallClock(Number(m[1]), Number(m[2]), Number(m[3]) + plus, 0);
  return Number.isNaN(t.getTime()) ? null : t;
}

/** « AAAA-MM-JJ » et « HH:MM » en heure de Paris → instant, juste aussi les jours de changement d'heure. */
export function parisWallTime(day: string, time: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, h, min);
  const first = guess - parisOffset(new Date(guess));
  return new Date(guess - parisOffset(new Date(first)));
}

/** Heure murale de Paris → instant (deux passes : le décalage peut changer à la date visée). */
function parisWallClock(y: number, m: number, d: number, hour: number) {
  const guess = Date.UTC(y, m - 1, d, hour);
  let t = guess - parisOffset(new Date(guess));
  t = guess - parisOffset(new Date(t));
  return new Date(t);
}

export const STATUS_DURATIONS = [
  ["never", "Ne pas effacer"],
  ["1h", "1 heure"],
  ["4h", "4 heures"],
  ["today", "Aujourd’hui"],
  ["week", "Cette semaine"],
] as const;
export type StatusDuration = (typeof STATUS_DURATIONS)[number][0];

export function statusExpiry(duration: string, now = new Date()): Date | null {
  switch (duration) {
    case "1h":
      return new Date(now.getTime() + 3600_000);
    case "4h":
      return new Date(now.getTime() + 4 * 3600_000);
    case "today":
      return parisMidnight(now, 1);
    case "week": {
      // Jusqu'au lundi suivant à minuit.
      const wd = Object.fromEntries(partsFmt.formatToParts(now).map((x) => [x.type, x.value])).weekday;
      const idx = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(wd);
      return parisMidnight(now, 7 - Math.max(idx, 0));
    }
    default:
      return null;
  }
}

export const WORK_LOCATIONS = { bureau: "Au bureau", distance: "À distance" } as const;
export type WorkLocation = keyof typeof WORK_LOCATIONS;

type StatusFields = { statusMessage: string | null; statusExpiresAt: Date | null; workLocation: string | null; workLocationDay: string | null };

/** Statut réellement affiché à cet instant (message expiré ou lieu d'un autre jour = rien). */
export function currentStatus(u: StatusFields, now = new Date()) {
  const message = u.statusMessage && (!u.statusExpiresAt || u.statusExpiresAt > now) ? u.statusMessage : null;
  const loc = u.workLocation && u.workLocationDay === parisDay(now) && u.workLocation in WORK_LOCATIONS ? (u.workLocation as WorkLocation) : null;
  return { message, location: loc, locationLabel: loc ? WORK_LOCATIONS[loc] : null };
}
