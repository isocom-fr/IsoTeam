/** Absences et télétravail : règles pures (testables), jours au format AAAA-MM-JJ en heure de Paris. */

export const ABSENCE_KINDS = {
  conges: { label: "Congés", color: "#e7711b" },
  absent: { label: "Absent", color: "#8a8a8a" },
  formation: { label: "Formation", color: "#7a3e8c" },
  deplacement: { label: "Déplacement", color: "#0e5e5a" },
  teletravail: { label: "Télétravail", color: "#4b4fb8" },
} as const;
export type AbsenceKind = keyof typeof ABSENCE_KINDS;

export const isAbsenceKind = (k: unknown): k is AbsenceKind => typeof k === "string" && k in ABSENCE_KINDS;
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

/** Contrôle d'une saisie : dates valides, fin après début, pas entièrement passée, un an au plus. */
export function validateAbsence(input: { kind: unknown; startDay: unknown; endDay: unknown }, today: string): string | null {
  if (!isAbsenceKind(input.kind)) return "Choisissez un type d’absence.";
  if (!isDayString(input.startDay) || !isDayString(input.endDay)) return "Dates invalides.";
  if (input.endDay < input.startDay) return "La date de fin doit être après la date de début.";
  if (input.endDay < today) return "Cette période est déjà passée.";
  if (daysBetween(input.startDay, input.endDay) > 365) return "Une absence ne peut pas dépasser un an.";
  return null;
}

/** La période couvre-t-elle ce jour ? */
export const covers = (a: { startDay: string; endDay: string }, day: string) => a.startDay <= day && day <= a.endDay;

const fmtDay = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
export const dayLabel = (day: string) => fmtDay.format(new Date(`${day}T12:00:00Z`));

/** « Congés jusqu’au ven. 2 janv. », « Formation aujourd’hui », « Télétravail du lun. 5 au mer. 7 janv. ». */
export function absenceLabel(a: { kind: string; startDay: string; endDay: string }, today: string) {
  const kind = isAbsenceKind(a.kind) ? ABSENCE_KINDS[a.kind].label : "Absent";
  if (covers(a, today)) return a.endDay === today ? `${kind} aujourd’hui` : `${kind} jusqu’au ${dayLabel(a.endDay)}`;
  if (a.startDay === a.endDay) return `${kind} le ${dayLabel(a.startDay)}`;
  return `${kind} du ${dayLabel(a.startDay)} au ${dayLabel(a.endDay)}`;
}
