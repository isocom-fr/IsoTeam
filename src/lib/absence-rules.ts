/** Absences et télétravail : règles pures (testables), jours au format AAAA-MM-JJ en heure de Paris. */

export const ABSENCE_KINDS = {
  conges: { label: "Congés", color: "#e7711b" },
  absent: { label: "Absent", color: "#8a8a8a" },
  formation: { label: "Formation", color: "#7a3e8c" },
  deplacement: { label: "Déplacement", color: "#0e5e5a" },
  teletravail: { label: "Télétravail", color: "#4b4fb8" },
  autre: { label: "Autre", color: "#5b6b7a" },
} as const;
export type AbsenceKind = keyof typeof ABSENCE_KINDS;

export const isAbsenceKind = (k: unknown): k is AbsenceKind => typeof k === "string" && Object.hasOwn(ABSENCE_KINDS, k);
/** Télétravail : la personne travaille (à distance), ce n'est pas une absence. */
export const isAway = (kind: string) => kind !== "teletravail";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export function isDayString(s: unknown): s is string {
  if (typeof s !== "string" || !DAY.test(s)) return false;
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Nombre de jours entre deux dates (b - a). */
export function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export const isTimeString = (s: unknown): s is string => typeof s === "string" && TIME.test(s);

/**
 * Contrôle d'une saisie : dates valides, fin après début, pas entièrement passée, un an au plus ;
 * « Autre » demande un motif ; une plage horaire (début et fin) n'est possible que sur une seule journée (lot F).
 */
export function validateAbsence(
  input: { kind: unknown; startDay: unknown; endDay: unknown; reason?: unknown; startTime?: unknown; endTime?: unknown },
  today: string,
): string | null {
  if (!isAbsenceKind(input.kind)) return "Choisissez un type d’absence.";
  if (!isDayString(input.startDay) || !isDayString(input.endDay)) return "Dates invalides.";
  if (input.endDay < input.startDay) return "La date de fin doit être après la date de début.";
  if (input.endDay < today) return "Cette période est déjà passée.";
  if (daysBetween(input.startDay, input.endDay) > 365) return "Une absence ne peut pas dépasser un an.";
  if (input.kind === "autre" && !(typeof input.reason === "string" && input.reason.trim())) return "Précisez le motif de l’absence.";
  const hasTime = !!input.startTime || !!input.endTime;
  if (hasTime) {
    if (input.startDay !== input.endDay) return "Une plage horaire n’est possible que sur une seule journée.";
    if (!isTimeString(input.startTime) || !isTimeString(input.endTime)) return "Indiquez l’heure de début et l’heure de fin.";
    if (input.endTime <= input.startTime) return "L’heure de fin doit être après l’heure de début.";
  }
  return null;
}

/** « 09:00 » → « 9 h », « 16:30 » → « 16 h 30 ». */
const hourLabel = (t: string) => {
  const [h, m] = t.split(":");
  return `${Number(h)} h${m === "00" ? "" : ` ${m}`}`;
};

type Labelled = { kind: string; startDay: string; endDay: string; reason?: string | null; startTime?: string | null; endTime?: string | null };

/** Nom affiché du type : le motif libre pour « Autre ». */
export const kindLabel = (a: { kind: string; reason?: string | null }) =>
  a.kind === "autre" && a.reason?.trim() ? a.reason.trim() : isAbsenceKind(a.kind) ? ABSENCE_KINDS[a.kind].label : "Absent";

/** Une absence avec plage horaire couvre-t-elle cette heure (HH:MM, Paris) ? Sans plage : toute la journée. */
export const coversTime = (a: { startTime?: string | null; endTime?: string | null }, hhmm: string) =>
  !a.startTime || !a.endTime || (a.startTime <= hhmm && hhmm < a.endTime);

/** La période couvre-t-elle ce jour ? */
export const covers = (a: { startDay: string; endDay: string }, day: string) => a.startDay <= day && day <= a.endDay;

const fmtDay = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
export const dayLabel = (day: string) => fmtDay.format(new Date(`${day}T12:00:00Z`));

/**
 * « Congés jusqu’au ven. 2 janv. », « Formation aujourd’hui », « Télétravail du lun. 5 au mer. 7 janv. »,
 * « Rendez-vous médical aujourd’hui de 14:00 à 16:00 » (motif libre et plage horaire, lot F).
 */
export function absenceLabel(a: Labelled, today: string) {
  const kind = kindLabel(a);
  const hours = a.startTime && a.endTime ? ` de ${hourLabel(a.startTime)} à ${hourLabel(a.endTime)}` : "";
  if (covers(a, today)) return a.endDay === today ? `${kind} aujourd’hui${hours}` : `${kind} jusqu’au ${dayLabel(a.endDay)}`;
  if (a.startDay === a.endDay) return `${kind} le ${dayLabel(a.startDay)}${hours}`;
  return `${kind} du ${dayLabel(a.startDay)} au ${dayLabel(a.endDay)}`;
}
