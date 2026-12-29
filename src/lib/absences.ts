import "server-only";
import { db } from "@/lib/db";
import { parisDay, WORK_LOCATIONS } from "@/lib/status";
import { absenceLabel, coversTime, isAway } from "@/lib/absence-rules";

export type AbsenceRow = {
  id: string;
  userId: string;
  kind: string;
  startDay: string;
  endDay: string;
  message: string | null;
  reason: string | null;
  startTime: string | null;
  endTime: string | null;
};

const parisClock = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hour12: false });
/** Heure de Paris au format HH:MM. */
const parisTime = (d = new Date()) => parisClock.format(d).replace(/\s/g, "").replace("h", ":");

/** Absence ou télétravail en cours aujourd'hui pour ces personnes (la plus longue si plusieurs). */
export async function todayAbsences(userIds: string[], day = parisDay()): Promise<Map<string, AbsenceRow>> {
  if (userIds.length === 0) return new Map();
  const rows = await db.absence.findMany({
    where: { userId: { in: userIds }, startDay: { lte: day }, endDay: { gte: day } },
    select: { id: true, userId: true, kind: true, startDay: true, endDay: true, message: true, reason: true, startTime: true, endTime: true },
    orderBy: { endDay: "desc" },
  });
  const out = new Map<string, AbsenceRow>();
  // Plage horaire (lot F) : aujourd'hui, l'absence ne compte que pendant ses heures.
  const now = day === parisDay() ? parisTime() : null;
  // Une absence (congés, formation…) passe avant le télétravail le même jour.
  for (const r of rows) {
    if (now && !coversTime(r, now)) continue;
    const cur = out.get(r.userId);
    if (!cur || (cur.kind === "teletravail" && r.kind !== "teletravail")) out.set(r.userId, r);
  }
  return out;
}

/**
 * Statut affiché en tenant compte des absences du jour : une absence remplace le lieu du jour par son libellé
 * (« Congés jusqu'au … ») et son message sert de statut à défaut ; le télétravail donne « À distance » si
 * la personne n'a pas choisi de lieu.
 */
export function withAbsence(status: { message: string | null; locationLabel: string | null }, a: AbsenceRow | undefined, day = parisDay()) {
  if (!a) return { ...status, away: false, absenceLabel: null as string | null };
  if (!isAway(a.kind)) return { ...status, locationLabel: status.locationLabel ?? WORK_LOCATIONS.distance, away: false, absenceLabel: null };
  // Le message de l'absence en cours passe avant un ancien message de statut (audit du 28/12/2026).
  return { message: a.message ?? status.message, locationLabel: absenceLabel(a, day), away: true, absenceLabel: absenceLabel(a, day) };
}
