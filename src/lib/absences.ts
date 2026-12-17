import "server-only";
import { db } from "@/lib/db";
import { parisDay, WORK_LOCATIONS } from "@/lib/status";
import { absenceLabel, isAway } from "@/lib/absence-rules";

export type AbsenceRow = { id: string; userId: string; kind: string; startDay: string; endDay: string; message: string | null };

/** Absence ou télétravail en cours aujourd'hui pour ces personnes (la plus longue si plusieurs). */
export async function todayAbsences(userIds: string[], day = parisDay()): Promise<Map<string, AbsenceRow>> {
  if (userIds.length === 0) return new Map();
  const rows = await db.absence.findMany({
    where: { userId: { in: userIds }, startDay: { lte: day }, endDay: { gte: day } },
    select: { id: true, userId: true, kind: true, startDay: true, endDay: true, message: true },
    orderBy: { endDay: "desc" },
  });
  const out = new Map<string, AbsenceRow>();
  // Une absence (congés, formation…) passe avant le télétravail le même jour.
  for (const r of rows) {
    const cur = out.get(r.userId);
    if (!cur || (cur.kind === "teletravail" && r.kind !== "teletravail")) out.set(r.userId, r);
  }
  return out;
}

/** Absences qui touchent une période (planning de l'équipe). */
export async function absencesBetween(from: string, to: string) {
  return db.absence.findMany({
    where: { endDay: { gte: from }, startDay: { lte: to }, user: { active: true } },
    select: { id: true, userId: true, kind: true, startDay: true, endDay: true, message: true },
    orderBy: { startDay: "asc" },
  });
}

/**
 * Statut affiché en tenant compte des absences du jour : une absence remplace le lieu du jour par son libellé
 * (« Congés jusqu'au … ») et son message sert de statut à défaut ; le télétravail donne « À distance » si
 * la personne n'a pas choisi de lieu.
 */
export function withAbsence(status: { message: string | null; locationLabel: string | null }, a: AbsenceRow | undefined, day = parisDay()) {
  if (!a) return { ...status, away: false, absenceLabel: null as string | null };
  if (!isAway(a.kind)) return { ...status, locationLabel: status.locationLabel ?? WORK_LOCATIONS.distance, away: false, absenceLabel: null };
  return { message: status.message ?? a.message, locationLabel: absenceLabel(a, day), away: true, absenceLabel: absenceLabel(a, day) };
}
